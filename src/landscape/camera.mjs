import {angle} from './scene.mjs';

export function cameraControl(root,redraw){
  const canvas=root.querySelector('[data-ls-screen]');
  const buttons=root.querySelectorAll('[data-ls-view]');
  const points=new Map();
  let view=angle('vista');
  function adjust(dx,dy,zoom=1){
    view.turn=(view.turn+dx)%360;
    view.tilt=Math.max(2,Math.min(89,view.tilt+dy));
    view.distance=Math.max(55,Math.min(850,view.distance*zoom));
    for(const b of buttons)b.setAttribute('aria-pressed','false');
    redraw();
  }
  function reset(name='vista'){
    view=angle(name);
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.lsView===name));
    redraw();
  }
  for(const b of buttons)b.onclick=()=>reset(b.dataset.lsView);
  canvas.onkeydown=event=>{
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    const move={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,5],ArrowDown:[0,-5],
      '-':[0,0,1.12],'+':[0,0,.88],'=':[0,0,.88]};
    if(Object.hasOwn(move,event.key)){
      event.preventDefault();
      adjust(...move[event.key]);
    }
  };
  canvas.onpointerdown=e=>{
    if(e.button!==0||points.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,[e.clientX,e.clientY]);
  };
  canvas.onpointermove=e=>{
    if(!points.has(e.pointerId))return;
    const [x,y]=points.get(e.pointerId);
    points.set(e.pointerId,[e.clientX,e.clientY]);
    if(points.size===2){
      const [ox,oy]=points.get([...points.keys()].find(id=>id!==e.pointerId));
      adjust(0,0,Math.max(8,Math.hypot(ox-x,oy-y))/Math.max(8,Math.hypot(ox-e.clientX,oy-e.clientY)));
    }else adjust((x-e.clientX)*.39,(e.clientY-y)*.22);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>points.delete(e.pointerId);
  function restore(position){
    if(!position)return reset();
    view=position;
    for(const b of buttons){
      const ref=angle(b.dataset.lsView);
      b.setAttribute('aria-pressed',String(['turn','tilt','distance'].every(key=>view[key]===ref[key])));
    }
    redraw();
  }
  return {restore,current:()=>view};
}
