// Compare the same decoded pixels at the camera solution's resolution.
// The display difference includes lighting and lens error. It cannot be
// interpreted as a confidence value for the surface or camera.
export const zones=['Top left','Top inner left','Top inner right','Top right',
  'Middle left','Centre left','Centre right','Middle right',
  'Bottom left','Bottom inner left','Bottom inner right','Bottom right'];

export function differences(photo,model,heat){
  const {width:w,height:h}=photo;
  const a=photo.data,b=model.data,p=heat.data;
  const boxes=[];
  for(let j=0;j<3;j++)for(let i=0;i<4;i++){
    const x0=Math.floor(w*i/4),x1=Math.floor(w*(i+1)/4),y0=Math.floor(h*j/3),y1=Math.floor(h*(j+1)/3);
    let sum=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const k=(y*w+x)*4;
      const d=(Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2]))/3;
      sum+=d;
      p[k]=12+Math.min(243,3*d);
      p[k+1]=27+Math.min(196,d);
      p[k+2]=33+Math.max(0,d-105)*.71;
      p[k+3]=255;
    }
    const width=x1-x0,height=y1-y0;
    boxes.push({x:x0,y:y0,width,height,difference:sum/(width*height)});
  }
  return boxes;
}

export function closer(by,plate,image,paint){
  const panel=by('differences');
  if(!panel)return;
  const {width,height}=plate;
  const canvas=()=>{
    const c=document.createElement('canvas');c.width=width;c.height=height;return c;
  };
  const photo=canvas(),heat=canvas();
  const ctx=photo.getContext('2d');
  ctx.drawImage(image,0,0,width,height);
  const map=ctx.createImageData(width,height);
  const list=differences(ctx.getImageData(0,0,width,height),plate.getContext('2d').getImageData(0,0,width,height),map);
  heat.getContext('2d').putImageData(map,0,0);
  const highest=list.reduce((best,box,i)=>box.difference>list[best].difference?i:best,0);
  const region=by('region'),button=by('heat');
  const divider=by('wipe');
  const split=location.hash.match(/^#detail=(\d{1,2}),(\d{1,3}),([01])$/u);
  const previous=split&&Number(split[1])<list.length&&Number(split[2])<=100;
  function show(pressed){
    button.setAttribute('aria-pressed',String(pressed));
    button.textContent=pressed?'Back to split':'Show differences';
    by('detail-help').hidden=!pressed;
  }
  function updateLinks(){
    const hash='detail='+[region.selectedIndex,divider.value,button.getAttribute('aria-pressed')==='true'?1:0].join(',');
    for(const link of document.querySelectorAll('[data-same-angle][data-surface]'))link.hash=hash;
  }
  function detail(){
    const i=region.selectedIndex;
    const {x,y,width:w,height:h,difference}=list[i];
    for(const [name,source] of [['photo-detail',photo],['render-detail',plate]]){
      const part=by(name);
      part.width=w;part.height=h;
      part.getContext('2d').drawImage(source,x,y,w,h,0,0,w,h);
    }
    by('difference-note').textContent=zones[i]+' · Mean colour difference '+difference.toFixed(1)+' out of 255'+
      (i===highest&&difference>=.1?' · Largest average change.':'');
    updateLinks();
  }
  region.replaceChildren(...zones.map((label,i)=>new Option(label,String(i))));
  region.selectedIndex=previous?Number(split[1]):highest;
  if(previous)divider.value=split[2];
  show(!!previous&&split[3]==='1');
  region.onchange=()=>{detail();paint();};
  button.onclick=()=>{
    show(button.getAttribute('aria-pressed')!=='true');
    updateLinks();paint();
  };
  divider.addEventListener('input',updateLinks);
  panel.hidden=false;
  detail();
  return {
    draw(ctx){
      if(button.getAttribute('aria-pressed')!=='true')return false;
      ctx.drawImage(heat,0,0);
      const {x,y,width:w,height:h}=list[region.selectedIndex];
      ctx.save();
      for(const [size,color] of [[6,'#071719'],[3,'#a7f4e0']]){
        ctx.lineWidth=size;ctx.strokeStyle=color;ctx.strokeRect(x+3,y+3,w-6,h-6);
      }
      ctx.restore();
      return true;
    },
    pick(u,v){
      const i=list.findIndex(b=>u*width>=b.x&&u*width<b.x+b.width&&v*height>=b.y&&v*height<b.y+b.height);
      if(i<0||i===region.selectedIndex)return;
      region.selectedIndex=i;detail();paint();
    }
  };
}
