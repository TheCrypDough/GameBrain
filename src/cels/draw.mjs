import {moveMarks,maxPoints} from './model.mjs';

function point(canvas,event){
  const rect=canvas.getBoundingClientRect();
  const limit=x=>Math.max(-20000,Math.min(30000,Math.round(10000*x)));
  return [limit((event.clientX-rect.left)/rect.width),limit((event.clientY-rect.top)/rect.height)];
}

export function marksAt(clip,i,layer){
  return layer==='back'?clip.back:clip.poses[i][layer];
}
export function putMarks(clip,i,layer,marks){
  if(layer==='back')return {...clip,back:marks};
  const poses=clip.poses.slice();
  poses[i]={...poses[i],[layer]:marks};
  return {...clip,poses};
}

export function drawingPad(canvas,{get,notice,preview,apply,refresh}){
  let drag=null,raf;
  function result(){
    const {clip,layer,index,tool,mark,marks,end}=drag;
    const {xy}=mark;
    const value=tool==='move'?moveMarks(marks,end[0]-xy[0],end[1]-xy[1]):
      [...marks,tool==='pen'||tool==='eraser'?mark:{...mark,xy:xy.concat(end)}];
    return putMarks(clip,index,layer,value);
  }
  function sample(event){
    const d=drag;
    d.end=point(canvas,event);
    if(d.tool!=='pen'&&d.tool!=='eraser')return;
    const {xy}=d.mark;
    if(d.end[0]===xy.at(-2)&&d.end[1]===xy.at(-1))return;
    if(xy.length/2>maxPoints)return;
    xy.push(...d.end);
  }
  function move(event){
    if(event.pointerId!==drag?.id)return;
    const samples=event.getCoalescedEvents?.();
    if(samples?.length)for(const e of samples)sample(e);
    else sample(event);
    if(!raf)raf=requestAnimationFrame(()=>{raf=null;if(drag)preview(result());});
  }
  function finish(event){
    if(event.pointerId!==drag?.id)return;
    sample(event);
    const clip=result();
    drag=null;
    apply(clip);
  }
  function cancel(event){
    if(!drag||(event&&event.pointerId!==drag.id))return;
    drag=null;
    refresh();
  }
  canvas.addEventListener('pointerdown',event=>{
    if(drag||event.button!==0||!event.isPrimary)return;
    const {clip,index,layer,hidden,tool,color,width}=get();
    if(hidden.has(layer))return notice('Show the active layer before drawing.');
    const marks=marksAt(clip,index,layer);
    if((tool==='move'||tool==='eraser')&&!marks.length)return notice('Select a layer with marks first.');
    const start=point(canvas,event);
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,clip,index,layer,marks,tool,mark:{tool,color,width,xy:start.slice()},end:start};
    preview(result());
  });
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerup',finish);
  canvas.addEventListener('pointercancel',cancel);
  canvas.addEventListener('lostpointercapture',cancel);
  return {cancel,active:()=>!!drag};
}
