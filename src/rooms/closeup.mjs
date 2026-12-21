// Use a small readback to locate changed pixels in the matched camera views.
// This is a viewing aid. Do not change the camera, mark or exported frame.
export function changedArea(a,b,w,h){
  const columns=new Uint32Array(w),rows=new Uint32Array(h);
  let count=0;
  for(let i=0;i<w*h;i++){
    const at=i*4;
    const diff=Math.abs(a[at]-b[at])+Math.abs(a[at+1]-b[at+1])+Math.abs(a[at+2]-b[at+2]);
    if(diff>32){columns[i%w]++;rows[Math.floor(i/w)]++;count++;}
  }
  if(count<4)return null;
  function quantile(bins,q){
    let sum=0;
    for(let i=0;i<bins.length;i++){
      sum+=bins[i];
      if(sum>=q*count)return i;
    }
    return bins.length-1;
  }
  // Ignore a few remote reflections or shadow samples when framing the detail.
  const left=quantile(columns,.025),right=quantile(columns,.975);
  const top=quantile(rows,.025),bottom=quantile(rows,.975);
  const size=Math.min(1,Math.max(.16,1.35*(right-left+1)/w,1.35*(bottom-top+1)/h));
  const start=c=>Math.min(1-size,Math.max(0,c-size/2));
  const split=Math.round(100*(quantile(columns,.5)+.5)/w);
  return {split:Math.max(3,Math.min(97,split)),size,
    x:start((left+right+1)/(2*w)),y:start((top+bottom+1)/(2*h))};
}

export function closeup($,scenes){
  const detail=$('closeup'),pair=$('crops'),caption=$('crop-note');
  const read=document.createElement('canvas');
  read.width=192;read.height=108;
  const ctx=read.getContext('2d',{willReadFrequently:true});
  const crops=Array.from(pair.querySelectorAll('canvas'));
  function locate(){
    if(!ctx)return null;
    const [a,b]=scenes.map(entry=>{
      ctx.drawImage(entry.canvas,0,0,read.width,read.height);
      return ctx.getImageData(0,0,read.width,read.height).data;
    });
    return changedArea(a,b,read.width,read.height);
  }
  function show(area){
    pair.hidden=!area;
    if(!area){
      caption.textContent='No clear difference here. Try another frame, Highlight or Plan.';
      return;
    }
    const {x,y,size}=area;
    for(const [i,crop] of crops.entries()){
      const source=scenes[i].canvas;
      crop.getContext('2d').drawImage(source,x*source.width,y*source.height,size*source.width,size*source.height,
        0,0,crop.width,crop.height);
    }
    caption.textContent='Same area around the change. Mark the full frame above.';
  }
  let area;
  detail.ontoggle=()=>{if(detail.open&&!detail.hidden)show(area??locate());};
  return (enabled,auto)=>{
    detail.hidden=!enabled;
    if(!enabled)return;
    area=auto||detail.open?locate():null;
    if(detail.open)show(area);
    if(auto)$('split').value=area?.split??50;
  };
}
