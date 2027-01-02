import {cameraFrames,fps,lenses} from './shots.mjs';
import {clamp} from './traversal.mjs';

// The cut and skip paths share a single landing. A meeting has an
// established arrival spot and framing. Never move it to a cliff or tree.
export function arrivalView(site,{view,second},meeting){
  if(meeting)return {second};
  const {east,north,up,heading,pitch}=view;
  const ground=site.ground(east,north),water=site.water;
  const eye=Math.max(ground+1.68,water+1.1);
  const flying=Math.abs(up-eye)>.08||!site.clear(east,north,.38);
  return {second,lens:lenses.indexOf(view.lens),
    pose:{east,north,heading,pitch,flying,swimming:!flying&&ground<water-.88,
      up:flying?clamp(up,Math.max(ground,water)+1.4,360):eye}};
}

export function openingPlayer(root,paint,release){
  const panel=root.querySelector('[data-tr-opening]');
  if(!panel)return;
  const toggle=panel.querySelector('button'),skip=panel.querySelector('[data-tr-skip]');
  const counter=panel.querySelector('span');
  const scrub=panel.querySelector('[data-tr-frame]'),take=panel.querySelector('[data-tr-step]');
  let frames,frame,tick=0,epoch=0,custom=false;
  function pause(){
    if(!frames)return;
    epoch++;
    cancelAnimationFrame(tick);
    tick=0;
    toggle.textContent='Play opening';
  }
  function cancel(){
    pause();
    frames=null;
    epoch++;
    panel.hidden=true;
    root.classList.remove('tr-opening');
  }
  function finish(){
    if(!frames)return;
    const last=frames.at(-1);
    const index=custom?frames.length-1:undefined;
    cancel();
    release(last,index);
  }
  function show(index){
    frame=index;
    const item=frames[frame];
    paint(item);
    scrub.value=String(frame+1);
    counter.textContent='Shot '+(item.index+1)+' · '+(frame+1)+' / '+frames.length;
    scrub.setAttribute('aria-valuetext',counter.textContent);
  }
  function play(){
    const key=++epoch;
    const start=performance.now()-frame*1000/fps;
    toggle.textContent='Pause opening';
    function advance(now){
      if(key!==epoch||!frames)return;
      const index=Math.max(frame,Math.floor((now-start)*fps/1000));
      if(index>=frames.length){finish();return;}
      if(frame!==index)show(index);
      tick=requestAnimationFrame(advance);
    }
    tick=requestAnimationFrame(advance);
  }
  toggle.onclick=()=>{if(frames){if(tick)pause();else play()}};
  skip.onclick=finish;
  scrub.oninput=()=>{
    if(!frames)return;
    pause();
    show(scrub.valueAsNumber-1);
  };
  take.onclick=()=>{
    if(!frames||take.hidden)return;
    const selected=frames[frame];
    cancel();
    release(selected,frame);
  };
  function start(file,site,back=null){
    cancel();
    custom=!!file.handoff;
    frames=custom?file.handoff:cameraFrames(file,site);
    if(!frames.length){cancel();return false;}
    scrub.max=String(frames.length);
    take.hidden=!!file.guest||!!file.race;
    panel.querySelector('p').textContent=custom?'Take control on picture '+frames.length+' or choose an earlier picture. Skip takes you to the planned handoff.':
      file.race?'Watch or skip to the starting line. Hold Go or W to follow the gates.':
      file.guest?'The last shot cuts to your meeting. Choose a reply or move to explore.':
      'Slide to a picture and take control, or wait for the cut. Use W A S D or touch to move.';
    panel.hidden=false;
    root.classList.add('tr-opening');
    root.scrollTop=0;
    show(back??0);
    toggle.focus({preventScroll:true});
    if(back!==null||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)pause();
    else play();
    return true;
  }
  return {start,pause,cancel,active:()=>!!frames};
}
