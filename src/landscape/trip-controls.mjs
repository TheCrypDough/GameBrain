const keys={KeyW:'forward',KeyS:'back',KeyA:'left',KeyD:'right',KeyQ:'down',KeyE:'up',
  ArrowLeft:'panL',ArrowRight:'panR',ArrowUp:'panU',ArrowDown:'panD',ShiftLeft:'boost',ShiftRight:'boost'};
export function tripControls(root,canvas,{live,play,turn,flight,toggle,nudge}){
  const pressed=new Map(),held=new Set();
  let pointer;
  const active=key=>held.has(key)||Array.from(pressed.values()).includes(key);
  function reset(){pressed.clear();held.clear();pointer=null;}
  const axis=(a,b)=>Number(active(a))-Number(active(b));
  const shortcuts={KeyF:flight,KeyP:toggle};
  root.addEventListener('keydown',event=>{
    if(!live()||event.target.closest('input,select,textarea')||event.altKey||event.ctrlKey||event.metaKey)return;
    const {code}=event;
    if(Object.hasOwn(keys,code)){
      event.preventDefault();
      if(event.repeat&&!held.has(keys[code]))return;
      held.add(keys[code]);
      play();
    }else if(Object.hasOwn(shortcuts,code)){
      event.preventDefault();
      if(!event.repeat)shortcuts[code]();
    }
  });
  root.addEventListener('keyup',event=>held.delete(keys[event.code]));
  root.addEventListener('focusout',event=>{if(!root.contains(event.relatedTarget))reset();});
  for(const b of root.querySelectorAll('[data-tr-go],[data-ride-go]')){
    const name=b.dataset.trGo??b.dataset.rideGo;
    b.onpointerdown=event=>{
      if(event.button!==0||!live())return;
      event.preventDefault();
      b.setPointerCapture(event.pointerId);
      pressed.set(event.pointerId,name);
      play();
      // One step for short taps, then continuous travel for a held direction.
      nudge(name);
    };
    b.onlostpointercapture=b.onpointerup=b.onpointercancel=event=>pressed.delete(event.pointerId);
    b.onclick=event=>{if(!event.detail&&live()){play();nudge(name);}};
    b.oncontextmenu=event=>event.preventDefault();
  }
  canvas.onpointerdown=event=>{
    if(!live()||pointer||event.button!==0)return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
  };
  canvas.onpointermove=event=>{
    if(pointer?.id!==event.pointerId)return;
    const scale=100/Math.max(180,canvas.clientWidth);
    turn((event.clientX-pointer.x)*scale,(pointer.y-event.clientY)*scale);
    pointer.x=event.clientX;
    pointer.y=event.clientY;
  };
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=event=>{
    if(pointer?.id===event.pointerId)pointer=null;
  };
  return {reset,read(){
    return {forward:axis('forward','back'),right:axis('right','left'),lift:axis('up','down'),
      pan:axis('panR','panL'),tilt:axis('panU','panD'),boost:active('boost')};
  }};
}
