// The phone scrubber and the offline film worker use the same integer clock.
// Keep the pinned picture unscaled. A mask reveals it without redrawing type.
export const moves={fade:'Fade through black',iris:'Projector iris',edge:'Light sweep',slats:'Sliding panels',hold:'Hold picture'};
export const durations=[2,3,4,6,8];
export const fps=24;
export function recipe(move,seconds){
  if(typeof move!=='string'||!Object.hasOwn(moves,move)||!durations.includes(seconds))return null;
  return {move,seconds,frames:seconds*fps,fps,width:1280,height:720};
}

export function reveal(plan,index){
  const {frames,move}=plan;
  const ramp=Math.min(fps,Math.floor(frames/4));
  return move==='hold'?1:Math.max(0,Math.min(index,frames-1-index,ramp)/ramp);
}
export function exposures(plan){
  const result=[];
  for(let i=0;i<plan.frames;i++){
    const last=result.at(-1);
    if(last&&reveal(plan,i)===1&&reveal(plan,last.index)===1)last.end++;
    else result.push({index:i,start:i,end:i+1});
  }
  return result;
}

export function drawMotion(c,image,plan,index){
  const {move,width:w,height:h}=plan;
  const u=reveal(plan,index);
  if(u===1){c.drawImage(image,0,0);return;}
  c.fillStyle='#000';c.fillRect(0,0,w,h);
  if(u===0)return;
  const p=u*u*(3-2*u);
  c.save();
  if(move==='fade'){
    c.globalAlpha=p;c.drawImage(image,0,0);
  }else if(move==='iris'){
    const radius=Math.hypot(w,h)*.51*p;
    c.beginPath();c.arc(w/2,h/2,radius,0,2*Math.PI);
    c.clip();c.drawImage(image,0,0);
    const vignette=c.createRadialGradient(w/2,h/2,radius*.78,w/2,h/2,radius);
    vignette.addColorStop(0,'#0000');vignette.addColorStop(1,'rgba(0,0,0,'+Math.min(1,(1-p)*10)+')');
    c.fillStyle=vignette;c.fillRect(0,0,w,h);
  }else if(move==='edge'){
    const x=(w+290)*p-50;
    c.drawImage(image,0,0);
    const light=c.createLinearGradient(x-212,0,x+50,0);
    light.addColorStop(0,'#ffeeaa00');light.addColorStop(.67,'#ffca6866');
    light.addColorStop(.8,'#ffe8bd');light.addColorStop(.83,'#874436');light.addColorStop(1,'#000');
    c.fillStyle=light;c.fillRect(0,0,w,h);
  }else{
    c.beginPath();
    for(let i=0;i<8;i++){
      const t=Math.max(0,Math.min(1,1.4*u-.4*i/7));
      const size=t*t*(3-2*t)*h;
      c.rect(i*w/8,i%2?h-size:0,w/8,size);
    }
    c.clip();c.drawImage(image,0,0);
  }
  c.restore();
}

export function setup(plan){
  const canvas=document.createElement('canvas');
  canvas.width=plan.width;canvas.height=plan.height;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  let picture;
  function frame(index){
    drawMotion(c,picture,plan,index);
    return canvas;
  }
  frame.loadImage=async url=>{
    const response=await fetch(url);
    if(!response.ok)throw Error('Missing title');
    picture=await createImageBitmap(await response.blob());
    if(picture.width!==plan.width||picture.height!==plan.height)throw Error('Wrong title size');
  };
  return frame;
}
