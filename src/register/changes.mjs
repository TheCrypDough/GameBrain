// Small RGB previews on the creator's device. A moving object can produce
// the same signal as an unintended jump, so return pictures to check.
const width=90,height=54,step=9;
export const areas=['upper left','upper middle','upper right','middle left','center','middle right','lower left','lower middle','lower right'];

export function beats(last,at){
  const start=Math.max(0,at-500),end=Math.min(last,at+500);
  const times=new Set([start,at,end]);
  for(let i=-14;i<=14;i++){
    const ms=at+Math.round(i*1000/30);
    if(ms>start&&ms<end)times.add(ms);
  }
  return [...times].sort((a,b)=>a-b);
}

function compare(a,b,c,counts){
  counts.fill(0);
  for(let y=0,i=0;y<height;y++){
    const row=Math.floor(y*step/height)*step;
    for(let x=0;x<width;x++,i+=4){
      const before=Math.abs(b[i]-a[i])+Math.abs(b[i+1]-a[i+1])+Math.abs(b[i+2]-a[i+2]);
      const after=Math.abs(b[i]-c[i])+Math.abs(b[i+1]-c[i+1])+Math.abs(b[i+2]-c[i+2]);
      const drift=Math.abs(a[i]-c[i])+Math.abs(a[i+1]-c[i+1])+Math.abs(a[i+2]-c[i+2]);
      counts[row+Math.floor(x*step/width)]+=Math.max(0,Math.min(before,after)-drift);
    }
  }
}

// Compare the middle picture with both neighbors. Discount a steady
// movement or lasting cut by the amount those neighbors already differ.
// Keep the best time and 1/9 by 1/9 region in each third of the picture.
export function findChanges(pictures,times,at){
  const best=Array(9).fill(null),counts=new Int32Array(step*step);
  const limit=18*3*(width/step)*(height/step);
  for(let gap=1;gap<=6;gap++){
    for(let i=gap;i<pictures.length-gap;i++){
      compare(pictures[i-gap],pictures[i],pictures[i+gap],counts);
      let widespread=0;
      for(const value of counts)if(value>=limit)widespread++;
      for(let j=0;j<counts.length;j++){
        const score=counts[j];
        if(score<limit)continue;
        const x=j%step,y=Math.floor(j/step),area=3*Math.floor(y/3)+Math.floor(x/3);
        const previous=best[area];
        if(previous&&(previous.score>score||previous.score===score&&
          Math.abs(times[previous.i]-at)<=Math.abs(times[i]-at)))continue;
        best[area]={i,gap,x,y,score,area,broad:widespread>=60};
      }
    }
  }
  const all=best.filter(Boolean).sort((a,b)=>b.score-a.score||Math.abs(times[a.i]-at)-Math.abs(times[b.i]-at))[0];
  return [all??null,...best];
}

export function changes(stills,times,at){
  const sample=document.createElement('canvas');
  sample.width=width;sample.height=height;
  const ctx=sample.getContext('2d',{alpha:false,willReadFrequently:true});
  return findChanges(stills.map(picture=>{
    ctx.drawImage(picture,0,0,width,height);
    return ctx.getImageData(0,0,width,height).data;
  }),times,at);
}

function pointOut(picture,found,zoom){
  const canvas=document.createElement('canvas');
  const w=canvas.width=picture.width,h=canvas.height=picture.height;
  const ctx=canvas.getContext('2d',{alpha:false});
  const span=zoom?3:step;
  const first=k=>zoom?Math.max(0,Math.min(step-span,k-1)):0;
  const left=first(found.x),top=first(found.y);
  ctx.drawImage(picture,left*w/step,top*h/step,w*span/step,h*span/step,0,0,w,h);
  const x=(found.x-left)*w/span,y=(found.y-top)*h/span;
  ctx.lineWidth=4;ctx.strokeStyle='#111';ctx.strokeRect(x,y,w/span,h/span);
  ctx.lineWidth=2;ctx.strokeStyle='#ffe76d';ctx.strokeRect(x,y,w/span,h/span);
  canvas.setAttribute('aria-hidden','true');
  return canvas;
}

function element(parent,tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(tag==='button'){
    node.type='button';
    node.className='quiet';
  }
  parent.append(node);
  return node;
}

export function renderChange(parent,{lane,side,frames,times,result},index,move,prepare){
  const group=element(parent,'section');
  const match=result[index],name=side?'B':'A';
  element(group,'h3',name+' · '+lane.code);
  if(!match){
    element(group,'p','No clear reversal in these samples. Check the take in motion too.');
    return;
  }
  const {i,area,gap,broad}=match;
  const tag=broad?'Much of the frame':areas[area][0].toUpperCase()+areas[area].slice(1);
  element(group,'p',tag+' · Compare the yellow boxes.');
  const zoom=element(group,'button','Look closer');
  zoom.dataset.detailZoom=name;
  zoom.setAttribute('aria-pressed','false');
  const strip=element(group,'div');
  strip.className='tk-beat';
  const seconds=n=>((lane.offset+times[n])/1000).toFixed(3)+' s';
  const views=[];
  for(const [label,n] of [['Before',i-gap],['Check',i],['After',i+gap]]){
    const button=element(strip,'button');
    button.dataset.beat=times[n];
    views.push({button,n});
    button.append(pointOut(frames[n],match,false));
    element(button,'b',label);
    element(button,'span',seconds(n));
    button.onclick=()=>move(times[n]);
  }
  zoom.onclick=()=>{
    const on=zoom.getAttribute('aria-pressed')==='false';
    zoom.setAttribute('aria-pressed',String(on));
    zoom.textContent=on?'Full picture':'Look closer';
    for(const {button,n} of views)button.firstChild.replaceWith(pointOut(frames[n],match,on));
  };
  const note='Check '+(broad?'the whole frame':'the '+areas[area])+' at '+seconds(i)+
    '. Compare '+seconds(i-gap)+' and '+seconds(i+gap)+'. Is this brief change intentional?';
  const add=element(group,'button','Draft check for '+name+' at '+seconds(i));
  add.dataset.draftCheck=name;
  add.onclick=()=>prepare(lane.id,lane.offset+times[i],note);
  element(group,'small','Adds a mark and text to your review form. You choose what to save.');
}
