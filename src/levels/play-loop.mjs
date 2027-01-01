import {stepWithFilm,screening} from './film.mjs';
export function playLoop(root,data,leave,{layout,problem,begin,step,hz,actionKey,actions,displayGame,explain,inputFor,aim}){
  const el=key=>root.querySelector('[data-lv-'+key+']');
  const screen=el('screen'),controls=el('input'),info=el('stats');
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
    taps.set(action,action===actionKey?10:6);
    if(action===actionKey)pressed=true;
    refreshPads();
  }
  let replayTicks=0,latest,run,running=false,raf,last,accumulator=0,pressed=false,demo=null,target;
  if(aim)screen.addEventListener('pointerdown',event=>{
    if(!running||demo||event.button!==0)return;
    event.preventDefault();screen.focus({preventScroll:true});
    target=aim(event,screen);pressed=true;
  });
  const ended=()=>run?.won||demo&&run.tick>=demo.length;
  function trial(controls){
    demo=controls;
    if(el('trial'))el('trial').hidden=!demo;
    if(el('padbar'))el('padbar').hidden=!!demo;
    if(demo)el('seek').max=demo.length;
  }
  function release(){keys.clear();pointers.clear();taps.clear();target=undefined;pressed=false;refreshPads();}
  function display(){
    const {tally,note}=displayGame({screen,el,data,run,running,demo,ended:ended()});
    latest=tally;
    if(info.textContent!==tally)info.textContent=tally;
    if(demo){
      el('seek').value=run.tick;
      const input=demo[run.tick];
      const move=input?explain(input):'End';
      const count='Tick '+run.tick+' / '+demo.length+' · Next · '+move;
      if(el('tick').textContent!==count)el('tick').textContent=count;
      el('take').disabled=run.won;
    }
    if(el('signal').textContent!==note)el('signal').textContent=note;
    const label=ended()?demo?'Watch again':'Play again':running?'Pause':'Resume';
    if(el('pause').textContent!==label)el('pause').textContent=label;
  }
  let resumeAfterCut=false;
  function pause(){
    resumeAfterCut=false;
    cancelAnimationFrame(raf);running=false;release();last=null;accumulator=0;
    if(run)display();
  }
  function backFromFilm(){
    const allowed=resumeAfterCut;
    resumeAfterCut=false;
    if(allowed&&!document.hidden&&document.hasFocus())resume();
  }
  function advance(now){
    if(!run||!running)return;
    if(last!=null)accumulator+=Math.min(120,now-last);
    last=now;
    while(accumulator>=1000/hz&&!ended()){
      let input;
      if(demo)input=demo[run.tick];
      else{
        const held=refreshPads();
        for(const [action,count] of taps)if(count>1)taps.set(action,count-1);else taps.delete(action);
        input=inputFor(held,pressed,target);
        target=undefined;
        pressed=false;
      }
      accumulator-=1000/hz;
      if(stepWithFilm(step,run,input,backFromFilm,demo)){
        // Arm after the dialog takes focus. Later interruptions win.
        pause();resumeAfterCut=true;return;
      }
    }
    if(ended()){pause();return;}
    display();raf=requestAnimationFrame(advance);
  }
  function resume(){
    if(!run||ended()||running||screening())return;
    if(window.parent===window||document.hasFocus())screen.focus({preventScroll:true});
    running=true;last=null;display();raf=requestAnimationFrame(advance);
  }
  function start(controlsToWatch=null){
    const world=layout(data);
    if(problem(world))return false;
    pause();
    replayTicks=0;trial(controlsToWatch);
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
      pause();replayTicks=run.tick;trial(null);resume();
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
      if(button.dataset.lvPad===actionKey)pressed=true;
    };
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>pointers.delete(e.pointerId);
  }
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
    if(actions[e.code]===actionKey&&!e.repeat)pressed=true;
  }
  root.addEventListener('keydown',key);
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',pause);
  root.addEventListener('focusout',e=>{if(running&&e.relatedTarget&&!root.contains(e.relatedTarget))pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  function readout(){
    if(!run)return null;
    const label=demo?'Route replay':replayTicks?'Assisted playtest':'Playtest';
    const prefix=replayTicks?'First '+replayTicks+' ticks replayed · ':'';
    return [label,prefix+latest+(run.won?' · Gate reached':'')];
  }
  return {start,pause,stop,active:()=>!!run,readout};
}
