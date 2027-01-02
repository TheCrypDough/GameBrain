import {movement} from './visit-input.mjs';
import {travel,ride,landing,distance} from './stair-walk.mjs';
import {architecture,stagePlan} from './stair-mesh.mjs';

export function walkView($,fail){
  const board=$('stage'),state={walking:false};
  let set,i=0,down=false,engine,play=null,previous=0,handle=0,request=0;
  const controls=movement($,state,{within:$('view'),refresh:()=>{pause();paint();},pause,reset});
  function pause(){
    play=null;
    $('preview').textContent=down?'Watch descent':'Watch climb';
  }
  function reset(){
    pause();controls.release();
    if(set)state.pose=landing(set,i,down);
    board.focus({preventScroll:true});paint();
  }
  function paint(){
    if(engine&&!handle&&!document.hidden)handle=requestAnimationFrame(draw);
  }
  function draw(now){
    handle=0;
    if(!engine)return;
    const dt=previous?Math.max(0,Math.min(.08,(now-previous)/1000)):.02;
    previous=now;
    const motion=controls.motion(dt);
    if(play!==null){
      const t=(now-play)/(distance(set.flights[i])*730);
      state.pose=ride(set,i,down,t);
      if(t>=1)pause();
    }else if(motion.active)state.pose=travel(set,state.pose,motion.forward,motion.right);
    const {height,level,climb}=state.pose;
    $('at').textContent=(climb===null?'Floor '+(level+1):'Stairs '+(climb+1))+' · '+Math.max(0,height-1.63).toFixed(2)+' m';
    const {width,height:h}=board.getBoundingClientRect();
    const ratio=Math.min(devicePixelRatio,1280/width,900/h);
    engine.draw(state.pose,width*ratio,h*ratio);
    if(motion.active||play!==null)paint();
  }
  function clear(){
    request++;
    controls.release();pause();
    state.walking=false;
    cancelAnimationFrame(handle);handle=0;
    engine?.dispose();engine=null;
    $('view').hidden=true;$('drawing').hidden=false;
    $('walk').setAttribute('aria-pressed','false');$('plan').setAttribute('aria-pressed','true');
  }
  async function open(next,index,keep=false){
    const old=state.pose;
    clear();
    if(!next)return;
    const job=request;
    if(!keep)down=false;
    set=next;i=index;
    $('view').hidden=false;$('drawing').hidden=true;
    $('walk').setAttribute('aria-pressed','true');$('plan').setAttribute('aria-pressed','false');
    $('at').textContent='Lighting the set…';
    $('reverse').textContent=down?'Start downstairs':'Start upstairs';
    $('preview').disabled=$('reverse').disabled=$('restart').disabled=true;
    try{
      const {world}=await import('./world.mjs');
      if(request!==job)return;
      const quality=matchMedia('(max-width:600px)').matches?'light':'full';
      engine=world(board,stagePlan(set),{quality,geometry:architecture(set,quality),time:$('time').value});
      state.walking=true;
      state.pose=keep&&old?old:landing(set,i,down);
      $('preview').disabled=$('reverse').disabled=$('restart').disabled=false;
      pause();paint();board.focus({preventScroll:true});
    }catch{
      if(job===request){clear();fail('The 3D view needs WebGL 2. The plans and save controls still work.');}
    }
  }
  $('time').onchange=()=>{if(engine){engine.relight($('time').value);paint();}};
  $('reverse').onclick=()=>{
    down=!down;
    $('reverse').textContent=down?'Start downstairs':'Start upstairs';
    reset();
  };
  $('preview').onclick=()=>{
    if(play!==null){pause();board.focus({preventScroll:true});return;}
    reset();play=performance.now();
    $('preview').textContent='Take control';
  };
  $('restart').onclick=reset;
  board.addEventListener('webglcontextlost',e=>{
    e.preventDefault();clear();fail('The 3D view was interrupted. Your plan stays here. Try reopening Walk.');
  });
  new ResizeObserver(paint).observe(board);
  document.addEventListener('visibilitychange',paint);
  window.addEventListener('pagehide',e=>{if(!e.persisted)clear();});
  return {open,clear};
}
