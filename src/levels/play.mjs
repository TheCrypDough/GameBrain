import {layout,problem} from './track.mjs';
import {begin,step,hz} from './physics.mjs';
import {mapStrip,paint} from './art.mjs';

export function playtest(root,data,leave){
  const el=key=>root.querySelector('[data-lv-'+key+']');
  const screen=el('screen'),strip=el('map'),controls=el('input'),info=el('stats');
  const keys=new Map(),pointers=new Map(),taps=new Map();
  const pads=[...root.querySelectorAll('[data-lv-pad]')];
  const refreshPads=()=>{
    const down=new Set([...keys.values(),...pointers.values(),...taps.keys()]);
    for(const button of pads){
      const state=String(down.has(button.dataset.lvPad));
      if(button.getAttribute('aria-pressed')!==state)button.setAttribute('aria-pressed',state);
    }
    return down;
  };
  function tap(action){
    taps.set(action,action==='jump'?10:6);
    if(action==='jump')pressed=true;
    refreshPads();
  }
  let run,running=false,raf,last,accumulator=0,pressed=false,demo=null;
  const ended=()=>run?.won||demo&&run.tick>=demo.length;
  function trial(controls){
    demo=controls;
    if(el('trial'))el('trial').hidden=!demo;
    if(el('padbar'))el('padbar').hidden=!!demo;
    if(demo)el('seek').max=demo.length;
  }
  function release(){keys.clear();pointers.clear();taps.clear();pressed=false;refreshPads();}
  function display(){
    paint(screen,data,run.world,run.camera,{run,trace:el('trace')?.checked});
    if(strip)mapStrip(strip,data,run.world,run.camera,run);
    const tally=run.stars.size+' / '+run.world.total+' sparks · '+run.retries+' retries · '+(run.tick/hz).toFixed(1)+' s';
    if(info.textContent!==tally)info.textContent=tally;
    if(demo){
      el('seek').value=run.tick;
      const input=demo[run.tick];
      const move=!input?'End':(input.axis>0?'Right':input.axis<0?'Left':'Still')+
        (input.press?' + Jump':input.held?' + Hold':'');
      const count='Tick '+run.tick+' / '+demo.length+' · Next · '+move;
      if(el('tick').textContent!==count)el('tick').textContent=count;
      el('take').disabled=run.won;
    }
    const note=demo?run.won?'Gate reached':ended()?'Last safe point':running?'Watching route':'Route paused':run.won?'Gate reached. Try for every spark.':!running?'Paused':run.flash?
      (run.flag===data.start?'Back at the start':'Back at your flag'):run.flag===data.start?'Reach the gate':'Flag reached';
    if(el('signal').textContent!==note)el('signal').textContent=note;
    const label=ended()?demo?'Watch again':'Play again':running?'Pause':'Resume';
    if(el('pause').textContent!==label)el('pause').textContent=label;
  }
  function pause(){
    cancelAnimationFrame(raf);running=false;release();last=null;accumulator=0;
    if(run)display();
  }
  function advance(now){
    if(!run||!running)return;
    if(last!=null)accumulator+=Math.min(120,now-last);
    last=now;
    while(accumulator>=1000/hz&&!ended()){
      if(demo){step(run,demo[run.tick]);accumulator-=1000/hz;continue;}
      const held=refreshPads();
      const axis=Number(held.has('right'))-Number(held.has('left'));
      for(const [action,count] of taps)if(count>1)taps.set(action,count-1);else taps.delete(action);
      step(run,{axis,press:pressed,held:held.has('jump')});
      pressed=false;accumulator-=1000/hz;
    }
    if(ended()){pause();return;}
    display();raf=requestAnimationFrame(advance);
  }
  function resume(){
    if(!run||ended()||running)return;
    screen.focus({preventScroll:true});
    running=true;last=null;display();raf=requestAnimationFrame(advance);
  }
  function start(controlsToWatch=null){
    const world=layout(data);
    if(problem(world))return false;
    pause();
    trial(controlsToWatch);
    run=begin(data,world);
    controls.hidden=false;
    resume();
    return true;
  }
  function stop(){
    pause();trial(null);run=null;controls.hidden=true;
    el('signal').textContent='';info.textContent='';
  }
  function toggle(){if(ended())start(demo);else if(running)pause();else resume();}
  el('pause').onclick=toggle;
  el('restart').onclick=()=>start(demo);
  if(el('seek')){
    el('seek').oninput=event=>{
      if(!demo)return;
      const at=event.target.valueAsNumber;
      pause();
      run=begin(data,run.world);
      for(let i=0;i<at;i++)step(run,demo[i]);
      display();
    };
    el('take').onclick=()=>{
      if(!demo||run.won)return;
      pause();trial(null);resume();
    };
  }
  if(el('trace'))el('trace').onchange=()=>{if(run)display();};
  if(leave)el('back').onclick=leave;
  for(const button of pads){
    // Native keyboard activation and switch clicks have no pointer ID.
    // Give even a quick activation time to reach a simulation step.
    button.onclick=e=>{if(running&&e.detail===0)tap(button.dataset.lvPad);};
    button.onpointerdown=e=>{
      if(!running||e.button!==0)return;
      e.preventDefault();button.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,button.dataset.lvPad);
      if(button.dataset.lvPad==='jump')pressed=true;
    };
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>pointers.delete(e.pointerId);
  }
  const actions={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',KeyW:'jump',ArrowUp:'jump',Space:'jump'};
  function key(e){
    if(!run||e.altKey||e.ctrlKey||e.metaKey||!root.contains(e.target)||e.target.closest('input,textarea,select,summary,a'))return;
    if(e.code==='Escape'&&!e.repeat){e.preventDefault();if(running)pause();else leave?.();return;}
    if(e.code==='KeyP'&&!e.repeat){e.preventDefault();toggle();return;}
    if(demo)return;
    if(e.code==='Space'||e.code==='Enter'||e.code==='NumpadEnter'){
      const button=e.target.closest('button');
      if(button){
        if(running&&button.hasAttribute('data-lv-pad')){
          e.preventDefault();
          if(!e.repeat){
            const action=button.dataset.lvPad;
            keys.set(e.code,action);tap(action);
          }
        }
        return;
      }
    }
    if(!running||!Object.hasOwn(actions,e.code))return;
    e.preventDefault();
    keys.set(e.code,actions[e.code]);
    if(actions[e.code]==='jump'&&!e.repeat)pressed=true;
  }
  root.addEventListener('keydown',key);
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',pause);
  root.addEventListener('focusout',e=>{if(run&&e.relatedTarget&&!root.contains(e.relatedTarget))pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  return {start,pause,stop,active:()=>!!run};
}
