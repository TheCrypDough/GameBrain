import { sourceSample } from './spec.mjs';
import { keyPixel } from './key.mjs';

export function illustrate(root,base){
  const canvas=root.querySelector('[data-wick]'),ctx=canvas.getContext('2d'),demo=root.querySelector('[data-demo]');
  const image=new Image();
  ctx.imageSmoothingEnabled=false;
  image.onload=()=>{
    let tick=0;
    const flight=()=>{
      if(demo.hidden||document.hidden)return;
      const action=[0,1,1,2,3][Math.floor(tick/4)%5];
      ctx.clearRect(0,0,256,256);
      ctx.drawImage(image,(tick++%4)*64,action*64,64,64,0,0,256,256);
    };
    flight();if(!matchMedia('(prefers-reduced-motion:reduce)').matches)setInterval(flight,165);
  };
  image.src=base+'/example.png';
}

export function sheetStage(form){
  const q=s=>form.querySelector(s);
  const grid=q('[data-grid]'),canvas=q('[data-preview]'),ctx=canvas.getContext('2d');
  const poster=q('[data-image]'),video=q('[data-clip]'),scrub=q('[data-scrub]');
  const play=q('[data-play]'),action=q('[data-action]'),pause=q('[data-pause]'),repeat=q('[data-repeat]');
  const work=document.createElement('canvas'),pic=work.getContext('2d',{willReadFrequently:true});
  let sheet,frame=1,active,mark=0,handle,last=-1,scroll=0;
  let stopped=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const partAt=()=>sheet.parts.find(p=>p.cell===frame);
  const input=()=>sheet.media.kind==='video'?video:poster;
  const ready=()=>input()===video?video.readyState>=2:poster.complete&&poster.naturalWidth;
  const mode=()=>sheet.plan.mode;
  function sourceFrame(){
    if(!sheet?.available)return 0;
    return Math.min(sheet.available-1,Math.max(0,Math.floor(video.currentTime*sheet.plan.fps+.001)));
  }
  function paintGrid(){
    const gc=grid.getContext('2d');
    const {width:w,height:h}=grid;
    gc.clearRect(0,0,w,h);
    gc.imageSmoothingEnabled=sheet.media.kind==='video';
    if(ready())gc.drawImage(input(),0,0,w,h);
    const draw=mode()==='flipbook'?[partAt()]:sheet.parts;
    for(const part of draw){
      const {x,y,w:cw,h:ch}=part.rect;
      const left=x*w/sheet.media.width,top=y*h/sheet.media.height;
      const width=cw*w/sheet.media.width,height=ch*h/sheet.media.height;
      const highlight=part.cell===frame;
      if(!highlight){gc.fillStyle='rgba(4,12,25,.32)';gc.fillRect(left,top,width,height)}
      gc.lineWidth=highlight?5:1;
      gc.strokeStyle=highlight?'#a9ffe5':'rgba(234,245,255,.65)';
      gc.strokeRect(left+2.5,top+2.5,Math.max(1,width-5),Math.max(1,height-5));
      if(width>50&&height>39){
        gc.fillStyle=highlight?'#a9ffe5':'#0c1424';
        gc.fillRect(left,top,35,29);
        gc.fillStyle=highlight?'#0e1724':'#f5fafc';
        gc.font='600 18px system-ui';gc.fillText(String(part.cell),left+7,top+20);
      }
    }
  }
  function paintCell(){
    if(!ready())return;
    const {rect:r}=partAt(),{plan}=sheet;
    const ratio=Math.min(1,512/Math.max(r.w,r.h));
    work.width=Math.max(1,Math.round(r.w*ratio));
    work.height=Math.max(1,Math.round(r.h*ratio));
    pic.imageSmoothingEnabled=mode()!=='sprites';
    pic.drawImage(input(),r.x,r.y,r.w,r.h,0,0,work.width,work.height);
    if(plan.key&&plan.key!=='keep'){
      const layer=pic.getImageData(0,0,work.width,work.height),{data}=layer;
      for(let i=0;i<data.length;i+=4)data.set(keyPixel([data[i],data[i+1],data[i+2],data[i+3]],plan.key),i);
      pic.putImageData(layer,0,0);
    }
    still();
  }
  function still(){
    if(!work.width||!sheet)return;
    const {width:w,height:h}=canvas;
    ctx.clearRect(0,0,w,h);
    ctx.imageSmoothingEnabled=mode()!=='sprites';
    if(repeat.checked&&mode()!=='panels'){
      const width=Math.max(10,Math.round(work.width/work.height*h));
      for(let x=-scroll%width;x<w;x+=width)ctx.drawImage(work,x,0,width,h);
    }else{
      const ratio=Math.min((w-22)/work.width,(h-22)/work.height);
      const width=work.width*ratio,height=work.height*ratio;
      const x=(w-width)/2,y=(h-height)/2;
      ctx.drawImage(work,x,y,width,height);
      if(mode()!=='panels'){
        const px=x+sheet.plan.pivotX*width/100,py=y+sheet.plan.pivotY*height/100;
        ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);ctx.lineWidth=3;ctx.strokeStyle='#f6cc7a';ctx.stroke();
        ctx.fillStyle='#111825';ctx.fillRect(px-2,py-2,4,4);
      }
    }
    canvas.dataset.cell=String(frame);
  }
  function render(){
    if(!sheet)return;
    const c=partAt();
    q('[data-cell]').textContent=`Cell ${frame} · ${c.rect.w} × ${c.rect.h}`;
    q('[data-active]').textContent=c.label||'';
    q('[data-info]').textContent=mode()==='panels'?`${c.frames} frames · ${(c.frames/sheet.plan.fps).toFixed(2)} s`:
      `${sheet.atlas.cellWidth} × ${sheet.atlas.cellHeight} px per cel · ${c.frame!==undefined?'Frame '+c.frame:'Gold ring marks pivot'}`;
    for(const b of q('[data-index]').children)b.setAttribute('aria-pressed',String(Number(b.value)===frame));
    for(const row of form.querySelectorAll('[data-cell-row]'))row.toggleAttribute('data-active-row',Number(row.dataset.cellRow)===frame);
    paintGrid();paintCell();
  }
  function seek(n){
    if(video.readyState&&sheet.available&&Math.abs(video.currentTime-n/sheet.plan.fps)>.001){
      video.currentTime=n/sheet.plan.fps;
    }
  }
  function select(cell){
    if(!sheet)return;
    frame=cell;
    const part=partAt();
    if(mode()==='sprites'||mode()==='flipbook'){
      stopped=true;
      pause.textContent='Play';
      if(part.frame!==undefined)seek(part.frame);
    }else{video.pause();seek(part.from)}
    render();
  }
  function playback(time){
    if(!sheet)return;
    if(!document.hidden&&!stopped&&mode()!=='panels'){
      const sample=sourceSample(sheet,active,(time-mark)/1000);
      if(frame!==sample){
        frame=sample;
        if(mode()==='flipbook')seek(partAt().frame);
        render();
      }
    }
    if(!document.hidden&&video.readyState&&sheet.available){
      const n=sourceFrame();
      if(n!==last){
        scrub.value=String(n);
        q('[data-at]').textContent='Frame '+n+' of '+sheet.available;
        if(mode()==='panels')render();
        last=n;
      }
    }
    if(!document.hidden&&repeat.checked&&Math.floor(time/30)!==scroll&&mode()!=='panels'){
      scroll=Math.floor(time/30);still();
    }
    handle=requestAnimationFrame(playback);
  }
  function choose(){
    active=action.value;mark=performance.now();stopped=false;pause.textContent='Pause';
    const instant=sourceSample(sheet,active,0);
    frame=instant;
    if(mode()==='flipbook')seek(partAt().frame);
    render();
  }
  grid.onclick=e=>{
    if(!sheet)return;
    const r=grid.getBoundingClientRect(),scale=Math.min(r.width/grid.width,r.height/grid.height);
    const x=((e.clientX-r.left-(r.width-grid.width*scale)/2)/(grid.width*scale))*sheet.media.width;
    const y=((e.clientY-r.top-(r.height-grid.height*scale)/2)/(grid.height*scale))*sheet.media.height;
    const part=sheet.parts.find(({rect:r})=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h);
    if(part&&mode()!=='flipbook')select(part.cell);
  };
  action.onchange=choose;
  pause.onclick=()=>{
    if(!sheet)return;
    if(stopped)return choose();
    stopped=true;pause.textContent='Play';
  };
  q('[data-step]').onclick=()=>{
    const s=sheet?.plan.states?.find(s=>s.name===active);
    if(s)select(frame>=s.last||frame<s.first?s.first:frame+1);
  };
  repeat.onchange=()=>{if(sheet)render()};
  video.onseeked=video.onloadeddata=()=>{if(sheet?.available)render()};
  video.onpause=()=>play.textContent='Play source';
  video.onplay=()=>play.textContent='Pause source';
  play.onclick=()=>{
    if(!sheet)return;
    if(mode()==='flipbook')pauseStop();
    if(video.paused)video.play().catch(()=>{q('[data-at]').textContent='Preview unavailable in this browser.'});
    else video.pause();
  };
  function pauseStop(){stopped=true;pause.textContent='Play'}
  scrub.oninput=()=>{if(sheet){pauseStop();video.pause();seek(Number(scrub.value))}};
  function reset(){
    cancelAnimationFrame(handle);last=-1;
    video.pause();
    sheet=null;
    grid.getContext('2d').clearRect(0,0,grid.width,grid.height);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    q('[data-index]').replaceChildren();
    for(const key of ['at','cell','active','info'])q('[data-'+key+']').textContent='';
    for(const row of form.querySelectorAll('[data-active-row]'))row.removeAttribute('data-active-row');
  }
  function update(value){
    reset();
    sheet=value;
    if(!sheet)return;
    if(!sheet.parts.some(p=>p.cell===frame))frame=sheet.parts[0].cell;
    const {width,height}=sheet.media,ratio=Math.min(1280/width,825/height);
    grid.width=Math.round(width*ratio)||1;grid.height=Math.round(height*ratio)||1;
    const choices=q('[data-index]');
    for(const part of sheet.parts){
      const b=document.createElement('button');
      b.className='quiet';b.type='button';b.value=String(part.cell);b.textContent=b.value;
      b.setAttribute('aria-label','Preview cell '+b.value);
      b.onclick=()=>select(part.cell);choices.append(b);
    }
    scrub.max=String(sheet.available-1);
    q('[data-dims]').textContent=`${width} × ${height} · ${mode()==='panels'?'Source':'Sheet'}`;
    if(mode()!=='panels'){
      action.replaceChildren();
      for(const s of sheet.plan.states)action.append(new Option(s.name+' · '+s.speed+' fps',s.name));
      if(sheet.plan.states.some(s=>s.name===active))action.value=active;
      active=action.value;mark=performance.now();
      pause.textContent=stopped?'Play':'Pause';
      if(mode()==='flipbook')seek(partAt().frame);
    }
    render();
    handle=requestAnimationFrame(playback);
  }
  return {update,reset,select};
}
