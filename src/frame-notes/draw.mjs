import {markLimit,pointLimit} from './notes.mjs';

const unit=n=>Math.min(1,Math.max(0,n));
const origin=()=>({x:.5,y:.5});
const ink='#ffdd73';
export function trace(ctx,{kind,points,color},width,height){
  const [a,b]=points.map(p=>({x:p.x*width,y:p.y*height}));
  ctx.beginPath();
  if(kind==='point')ctx.arc(a.x,a.y,6,0,2*Math.PI);
  else if(kind==='box')ctx.rect(a.x,a.y,b.x-a.x,b.y-a.y);
  else if(kind==='circle')ctx.ellipse((a.x+b.x)/2,(a.y+b.y)/2,Math.abs(a.x-b.x)/2,Math.abs(a.y-b.y)/2,0,0,2*Math.PI);
  else if(kind==='arrow'){
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
    for(const offset of [-.48,.48]){
      ctx.moveTo(b.x,b.y);
      ctx.lineTo(b.x-13*Math.cos(angle+offset),b.y-13*Math.sin(angle+offset));
    }
  }else points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p.x*width,p.y*height));
  ctx.lineJoin=ctx.lineCap='round';
  for(const [weight,tint] of [[5,'#10131d'],[2.75,color||ink]]){
    ctx.strokeStyle=tint;ctx.lineWidth=weight;ctx.stroke();
  }
}
export function drawing(root,events,limit=markLimit){
  const q=k=>root.querySelector('[data-'+k+']'),canvas=q('draw'),ctx=canvas.getContext('2d');
  let marks=[],cursor=origin(),active=null,pointer=null,held=false;
  const room=()=>pointLimit-marks.reduce((n,m)=>n+m.points.length,0);
  function paint(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const canDraw=!!w&&!!h&&events.enabled();
    canvas.toggleAttribute('data-ready',canDraw);
    q('undo').disabled=!canDraw||!marks.length&&!active;
    q('centre').disabled=q('tool').disabled=!canDraw||!!active||marks.length>=limit;
    q('count').textContent=marks.length?marks.length+(marks.length===1?' mark':' marks'):'';
    if(!w||!h)return;
    const scale=Math.min(2,window.devicePixelRatio||1);
    const pixels=Math.round(w*scale),lines=Math.round(h*scale);
    if(canvas.width!==pixels||canvas.height!==lines){canvas.width=pixels;canvas.height=lines;}
    ctx.setTransform(pixels/w,0,0,lines/h,0,0);ctx.clearRect(0,0,w,h);
    if(!events.visible())return;
    for(const mark of marks)trace(ctx,mark,w,h);
    if(active)trace(ctx,active,w,h);
    if(canDraw&&held)trace(ctx,{kind:'point',points:[cursor],color:'#ffffff'},w,h);
  }
  function begin(kind){
    if(marks.length>=limit||room()<(kind==='point'?1:2)){
      events.alert('This drawing is full. Undo a mark or start another note.');return false;
    }
    active={kind,points:kind==='point'?[cursor]:[cursor,cursor]};
    events.change();return true;
  }
  function move(at){
    cursor=at;
    if(active){
      const line=active.points;
      if(active.kind==='freehand'&&line.length<room())line.push(at);
      else line[line.length-1]=at;
    }
    paint();
  }
  function finish(){
    if(!active)return;
    const [a,b]=active.points;
    if(b&&active.kind!=='freehand'&&Math.hypot(a.x-b.x,a.y-b.y)<.01)
      active={kind:'point',points:[cursor]};
    if(active.kind==='freehand'&&active.points.every(p=>p.x===a.x&&p.y===a.y))
      active={kind:'point',points:[a]};
    marks.push(active);
    cancel();
  }
  function cancel(){
    pointer=active=null;
    events.change();
  }
  function position(e){
    const box=canvas.getBoundingClientRect();
    return {x:unit((e.clientX-box.left)/box.width),y:unit((e.clientY-box.top)/box.height)};
  }
  canvas.onpointerdown=e=>{
    if(!events.enabled()||active||!e.isPrimary||e.button!==0)return;
    held=false;cursor=position(e);
    if(!begin(q('tool').value))return;
    pointer=e.pointerId;canvas.setPointerCapture(pointer);
  };
  canvas.onpointermove=e=>{if(pointer===e.pointerId)move(position(e));};
  canvas.onpointerup=e=>{if(pointer===e.pointerId){move(position(e));finish();}};
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(pointer===e.pointerId)cancel();};
  canvas.onfocus=()=>{held=canvas.matches(':focus-visible');paint();};
  canvas.onblur=()=>{held=false;if(active&&pointer===null)cancel();else paint();};
  const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]};
  canvas.onkeydown=e=>{
    if(!events.enabled()||pointer!==null||e.metaKey||e.altKey||e.ctrlKey)return;
    if(Object.hasOwn(arrows,e.key)){
      e.preventDefault();held=true;
      const [dx,dy]=arrows[e.key],step=e.shiftKey?.1:.01;
      move({x:unit(cursor.x+dx*step),y:unit(cursor.y+dy*step)});
      events.say(Math.round(cursor.x*100)+'% from left · '+Math.round(cursor.y*100)+'% from top.');
    }else if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      if(e.repeat)return;
      if(active)finish();
      else if(begin(q('tool').value)&&active.kind==='point')finish();
    }else if(e.key==='Escape'&&active)cancel();
  };
  q('centre').onclick=()=>{if(begin('point'))finish();};
  q('undo').onclick=()=>{if(!active)marks.pop();cancel();};
  new ResizeObserver(paint).observe(canvas);
  return {paint,set(list){marks=[...list];active=pointer=null;cursor=origin();paint();},
    get value(){return marks;},get active(){return !!active;}};
}
