import {frameColors,pixelAt,routes} from './frame-colors.mjs';
import {gradePixels} from './grade.mjs';
import {stops} from './profiles.mjs';

function scaled(image,edge){
  const size=Math.min(1,edge/Math.max(image.width,image.height));
  if(size===1)return image;
  const canvas=document.createElement('canvas'),dest=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  canvas.getContext('2d').putImageData(image,0,0);
  dest.width=Math.max(1,Math.round(image.width*size));dest.height=Math.max(1,Math.round(image.height*size));
  const ctx=dest.getContext('2d');
  ctx.drawImage(canvas,0,0,dest.width,dest.height);
  return ctx.getImageData(0,0,dest.width,dest.height);
}
async function localReference(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>32*1024*1024)throw Error();
  const url=URL.createObjectURL(file),image=new Image();
  try{
    image.src=url;
    await image.decode();
    const {naturalWidth:w,naturalHeight:h}=image;
    if(!w||!h||w*h>64000000)throw Error();
    const scale=Math.min(1,1920/Math.max(w,h),Math.sqrt(2073600/(w*h)));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return ctx.getImageData(0,0,canvas.width,canvas.height);
  }finally{URL.revokeObjectURL(url);}
}

export function sampleColors({get,look,frame,apply,notify}){
  const box=get('palette-dialog'),ref=get('lp-sample'),result=get('lp-result');
  const read=get('lp-read'),mix=get('lp-mix'),note=get('lp-note'),file=get('lp-file');
  const ctx=ref.getContext('2d'),out=result.getContext('2d');
  const ways=[...box.querySelectorAll('[data-lp-route]')];
  const swatches=[...box.querySelectorAll('[data-lp-stop]')];
  const undo=get('lp-undo'),take=get('lp-take'),compare=get('lp-compare');
  let source,scene,preview,options,mode,slot,history,palette,x,y,before,reading=false,draw=0,version=0;

  function fit(){
    if(!box.open||!source)return;
    for(const canvas of [ref,result]){
      const holder=canvas.parentElement;
      const scale=Math.min(holder.clientWidth/canvas.width,holder.clientHeight/canvas.height);
      canvas.style.width=(scale*canvas.width)+'px';
      canvas.style.height=(scale*canvas.height)+'px';
    }
    cursor();
  }
  const observe=new ResizeObserver(fit);
  observe.observe(ref.parentElement);observe.observe(result.parentElement);
  function cursor(){
    ctx.putImageData(source,0,0);
    const color=pixelAt(source,x,y);
    read.value=color??'Transparent';
    const width=Math.max(1,source.width/Math.max(1,ref.getBoundingClientRect().width));
    for(const [ink,size] of [['#141914',4],['#fff',2]]){
      ctx.strokeStyle=ink;ctx.lineWidth=width*size;
      ctx.beginPath();ctx.arc(x+.5,y+.5,8*width,0,Math.PI*2);ctx.stroke();
    }
  }
  function render(){
    if(draw)return;
    draw=requestAnimationFrame(()=>{
      draw=0;
      if(!box.open)return;
      const {width,height,data}=preview;
      const style=before?look:{...look,palette,grade:{...look.grade,tint:Number(mix.value)}};
      out.putImageData(new ImageData(gradePixels(data,width,height,style),width,height),0,0);
    });
  }
  function update(){
    palette=(options?.[mode]??look.palette).slice();
    const pinned=new Set();
    for(const [stop,color] of history.at(-1)??[]){palette[stop]=color;pinned.add(stop);}
    for(const [i,b] of swatches.entries()){
      const canvas=b.querySelector('canvas'),brush=canvas.getContext('2d');
      brush.fillStyle=palette[i];brush.fillRect(0,0,canvas.width,canvas.height);
      b.querySelector('b').textContent=palette[i];
      b.querySelector('small').hidden=!pinned.has(i);
      b.setAttribute('aria-pressed',String(slot===i));
    }
    get('lp-reason').textContent=routes[mode][1];
    for(const btn of ways){
      btn.disabled=!options;
      btn.setAttribute('aria-pressed',String(btn.dataset.lpRoute===mode));
    }
    get('lp-level').value=mix.value+'%';
    compare.setAttribute('aria-pressed',String(before));
    compare.textContent=before?'Show new palette':'Show current look';
    take.disabled=!options||before||reading;
    undo.disabled=!history.length;
    render();
  }
  function reset(image){
    reading=false;source=image;
    ref.width=image.width;ref.height=image.height;
    get('lp-label').textContent=image===scene?'Original frame':'Reference';
    get('lp-source').hidden=image===scene;
    options=frameColors(image);
    note.textContent=options?'':'No visible pixels here. Open a reference image.';
    before=false;
    x=Math.floor(image.width/2);y=Math.floor(image.height/2);
    update();fit();
  }
  function pick(){
    const color=pixelAt(source,x,y);
    if(!color){note.textContent='Pick a visible part of the reference.';return;}
    if(history.length===50)history.shift();
    history.push(new Map(history.at(-1)).set(slot,color));
    note.textContent=stops[slot]+' · '+color+' stays in each option.';
    before=false;update();
  }
  function point(event){
    const rect=ref.getBoundingClientRect();
    const px=Math.round((event.clientX-rect.left)/rect.width*ref.width-.5);
    const py=Math.round((event.clientY-rect.top)/rect.height*ref.height-.5);
    x=Math.max(0,Math.min(ref.width-1,px));y=Math.max(0,Math.min(ref.height-1,py));cursor();
  }
  ref.onpointermove=e=>{if(e.pointerType==='mouse')point(e);};
  ref.onclick=e=>{if(e.detail)point(e);pick();};
  ref.onkeydown=e=>{
    const step=e.shiftKey?10:1;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();pick();return;}
    if(e.key==='ArrowUp')y=Math.max(0,y-step);
    else if(e.key==='ArrowDown')y=Math.min(ref.height-1,y+step);
    else if(e.key==='ArrowLeft')x=Math.max(0,x-step);
    else if(e.key==='ArrowRight')x=Math.min(ref.width-1,x+step);
    else return;
    e.preventDefault();cursor();
  };
  for(const way of ways)way.onclick=()=>{before=false;mode=way.dataset.lpRoute;update();};
  swatches.forEach((b,i)=>{b.onclick=()=>{
    slot=i;note.textContent='Pick '+stops[i].toLowerCase()+' on the reference.';update();
  };});
  undo.onclick=()=>{
    history.pop();before=false;note.textContent='Undid the last pick.';update();
  };
  mix.oninput=()=>{before=false;update();};
  compare.onclick=()=>{before=!before;update();};
  get('lp-cancel').onclick=()=>box.close();
  take.onclick=()=>{
    if(!options||before||reading||!box.open)return;
    box.close();apply(palette.slice(),Number(mix.value));
  };
  get('lp-other').onclick=()=>file.click();
  get('lp-source').onclick=()=>{++version;reset(scene);};
  file.onchange=async()=>{
    const image=file.files[0];file.value='';
    if(!image||!box.open)return;
    const run=++version;
    reading=take.disabled=true;
    note.textContent='Reading reference…';
    try{
      const local=await localReference(image);
      if(run===version&&box.open)reset(local);
    }catch{
      if(run===version&&box.open){
        reading=false;
        note.textContent='Choose a PNG, JPEG or WebP up to 32 MB and 64 megapixels.';
        update();
      }
    }
  };
  get('find-colors').onclick=()=>{
    scene=frame();
    if(!scene){notify('Wait until the frame has loaded.');return;}
    preview=scaled(scene,800);
    result.width=preview.width;result.height=preview.height;
    slot=2;history=[];mode='scene';mix.value=Math.max(55,look.grade.tint);
    box.showModal();box.scrollTop=0;reset(scene);
  };
  box.onclose=()=>{
    if(box.open)return;
    ++version;
    cancelAnimationFrame(draw);draw=0;
    source=scene=preview=options=history=palette=null;
    ref.width=result.width=1;ref.height=result.height=1;
  };
}
