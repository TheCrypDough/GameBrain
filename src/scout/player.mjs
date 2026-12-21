import { atStop, fps, frames, poseAt } from './plan.mjs';
import { moveFoot } from './field.mjs';
import { chart } from './map.mjs';
import { soundtrack } from './music.mjs';
import { preview } from './view.mjs';

export function navigatorView(root,scene,field,plan,edit) {
  const by=k=>root.querySelector('[data-'+k+']');
  const canvas=by('view'), map=chart(by('map'),scene,field);
  const status=value=>{by('status').textContent=value;};
  const held=new Set();
  const audio=!edit&&soundtrack(by('sound'),plan);
  let returning=null;
  if(audio){
    by('sound').hidden=false;
    by('sound').onclick=()=>{
      audio.toggle(mode==='play',time);
      // Account for first-time synthesis of a long route on a slow device.
      if(mode==='play')start=performance.now()-time*1000/fps;
    };
  }
  let live,fallback,chosen=0,p,mode='stop',time=0,raf,start,previous,gesture;
  let fallbackMessage='';
  function useMap(){
    if(fallback)return;
    cancelAnimationFrame(raf);
    live=null;
    const backup=document.createElement('canvas');
    backup.width=960;backup.height=540;
    canvas.parentNode.insertBefore(backup,canvas);
    canvas.hidden=true;
    fallback=chart(backup,scene,field);
    fallbackMessage='3D unavailable. Showing the route from above. ';
  }
  canvas.addEventListener('webglcontextlost',()=>{useMap(); stop(chosen);});
  try{live=preview(canvas,scene,field);}
  catch{useMap();}
  const frame=by('frame');
  const selected=()=>plan.stops[chosen];
  const clampTime=n=>Math.max(0,Math.min(frames(plan)-1,n));
  function render(){
    if(live)live.draw(p);
    const current=mode==='stop'?chosen:-1;
    fallback?.draw(plan.stops,current,p);
    map.draw(plan.stops,current,p);
    by('pose').textContent=`${p.east.toFixed(1)} E · ${p.north.toFixed(1)} N · ${p.heading.toFixed()}°`;
    const clock=`${String(Math.floor(time/fps)).padStart(2,'0')}.${String(time%fps).padStart(2,'0')}`;
    by('clock').textContent=clock+' / 24';
    by('time').textContent=`Frame ${time} / ${frames(plan)-1}`;
    frame.value=time;
    by('mode').textContent={play:'Preview',pause:'Paused',walk:'On foot',look:'Looking',stop:'Stop '+(chosen+1)}[mode];
  }
  function enter(next) {
    cancelAnimationFrame(raf);previous=null;
    if(audio)audio.halt();
    mode=next;held.clear();gesture=null;
    by('enter').hidden=!['pause','play'].includes(next);
    by('return').hidden=next!=='walk'||returning===null;
    by('play').hidden=next==='walk'&&returning!==null;
    by('play').textContent=mode==='play'?'Pause':mode==='pause'&&time<frames(plan)-1?'Resume':'Preview route';
    by('foot').hidden=mode!=='walk';
    by('grip').hidden=!['walk','look','pause'].includes(mode);
    by('walk').disabled=mode==='walk';
    const message={
      play:'Playing at 24 fps. The map follows your lens.',
      stop:'Drag the picture to look around, or start on foot at this stop.',
      pause:'Drag the playhead to inspect a frame.',
      walk:'Walk with WASD, arrow keys or the controls. Drag to look around.',
      look:'Return to stop to restore the saved framing.'
    };
    status(fallbackMessage+(fallback&&mode==='stop'?'Choose a stop or explore on foot.':message[mode]));
  }
  function stop(index) {
    returning=null;
    chosen=index;
    enter('stop');
    frame.max=frames(plan)-1;
    p=atStop(selected(),field);
    time=clampTime(plan.stops.slice(0,index).reduce((n,s)=>n+s.seconds*fps,0));
    render();
  }
  function seek(n) {
    time=clampTime(n);
    enter('pause');
    p=poseAt(plan,field,time);
    render();
    if(!field.clear(p.east,p.north,p.up))status('Obstruction at this frame. Raise a stop or change the path.');
  }
  function play(now) {
    time=clampTime(Math.floor((now-start)*fps/1000));
    p=poseAt(plan,field,time);
    if(time===frames(plan)-1)enter('pause');
    render();
    if(mode==='play')raf=requestAnimationFrame(play);
  }
  by('play').onclick=()=>{
    if(mode==='play')return seek(time);
    if(mode!=='pause'||time>=frames(plan)-1)time=0;
    enter('play');
    if(audio)audio.begin(time);
    start=performance.now()-time*1000/fps;
    raf=requestAnimationFrame(play);
  };
  frame.oninput=()=>seek(frame.valueAsNumber);
  by('reset').onclick=()=>stop(chosen);
  function walk(now) {
    const dt=previous?Math.min(.06,(now-previous)/1000):0;
    previous=now;
    const axis=(plus,minus)=>Number(held.has(plus))-Number(held.has(minus));
    const turn=axis('right','left');
    if(turn)p.heading=(p.heading+360+turn*dt*84)%360;
    const x=axis('d','a'),z=axis('up','down');
    if(x||z){
      const pace=dt*3/Math.hypot(x,z);
      p=moveFoot(field,p,z*pace,x*pace);
    }
    if(x||z||turn)render();
    if(mode==='walk')raf=requestAnimationFrame(walk);
  }
  function walkFrom(s,fromShot){
    const level=field.walk(s.east,s.north);
    if(!Number.isFinite(level)) {
      if(fromShot)seek(time);
      status('No clear footing here. Choose open ground away from roofs and steep edges.');
      return;
    }
    if(fromShot)returning=time;else stop(chosen);
    enter('walk');
    p={...s,up:level+1.65,pitch:fromShot?Math.max(-25,Math.min(35,s.pitch)):0};
    render();
    (fallback?by('walk'):canvas).focus({preventScroll:true});
    raf=requestAnimationFrame(walk);
  }
  by('walk').onclick=()=>walkFrom(atStop(selected(),field),false);
  by('enter').onclick=()=>walkFrom(poseAt(plan,field,time),true);
  by('return').onclick=()=>{
    if(returning===null)return;
    seek(returning);
    returning=null;
    frame.focus({preventScroll:true});
  };
  const controls={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',w:'up',s:'down',a:'a',d:'d'};
  window.addEventListener('keydown',event=>{
    if(mode!=='walk'||event.altKey||event.ctrlKey||event.metaKey||event.target.closest('input,textarea,select,[contenteditable]'))return;
    if(event.key==='Escape')return returning!==null?by('return').click():stop(chosen);
    if(Object.hasOwn(controls,event.key)){
      held.add(controls[event.key]);event.preventDefault();
    }
  });
  window.addEventListener('keyup',event=>held.delete(controls[event.key]));
  window.addEventListener('blur',()=>held.clear());
  document.addEventListener('visibilitychange',()=>{
    held.clear();
    if(document.hidden&&mode==='play')seek(time);
  });
  for(const button of root.querySelectorAll('[data-drive]')){
    const key=button.dataset.drive;
    button.onpointerdown=event=>{
      button.setPointerCapture(event.pointerId);held.add(key);
    };
    button.onlostpointercapture=()=>held.delete(key);
    button.onclick=event=>{
      if(event.detail!==0||mode!=='walk')return;
      if(['up','down'].includes(key))p=moveFoot(field,p,key==='up'?.4:-.4,0);
      else p.heading=(p.heading+(key==='right'?12:348))%360;
      render();
    };
  }
  canvas.onpointerdown=event=>{
    if(mode==='play'||!event.isPrimary)return;
    if(mode!=='walk')enter('look');
    canvas.setPointerCapture(event.pointerId);
    gesture={x:event.clientX,y:event.clientY,heading:p.heading,pitch:p.pitch};
  };
  canvas.onlostpointercapture=()=>{gesture=null;};
  canvas.onpointermove=event=>{
    if(!gesture||!event.isPrimary)return;
    p.heading=((gesture.heading+(event.clientX-gesture.x)*.25)%360+360)%360;
    p.pitch=Math.max(-85,Math.min(85,gesture.pitch-(event.clientY-gesture.y)*.25));
    render();
  };
  if(edit)by('use').onclick=()=>{
    const height=p.up-field.ground(p.east,p.north);
    if(!Number.isFinite(height)||height<.5||height>10000){
      status('Choose another frame with at least 0.5 m above the ground.');
      return;
    }
    edit({east:p.east,north:p.north,height,heading:Math.round(p.heading),fov:Math.round(p.fov),pitch:Math.round(p.pitch)});
  };
  new ResizeObserver(()=>{if(p)render();}).observe(canvas.parentNode);
  return {map,stop,seek,status};
}
