import {stepWithFilm,screening} from '../levels/film.mjs';
import {layout,problem} from './track.mjs';
import {begin,hz,accuracy,step} from './physics.mjs';
import {scene} from './scene.mjs';
import {overlay} from './art.mjs';
import {inputs} from './input.mjs';

export function playtest(root,data,leave){
  const el=key=>root.querySelector('[data-lv-'+key+']');
  const screen=el('screen'),view=root.querySelector('[data-rg-view]'),hud=screen.getContext('2d');
  const active=()=>!!run,ended=()=>run?.won||demo&&run.tick>=demo.length;
  const write=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  let replayTicks=0,latest,state,run=null,running=false,frame=null,last=null,lag=0,demo=null;
  const driver=inputs({root,screen,data,active,canPlay:()=>!!run&&running&&!demo,toggle,pause,leave});
  function display(){
    if(!run)return;
    state.draw(run);overlay(hud,run,driver.steady.checked||!!demo);
    const status=run.won?'Course complete':ended()?'End of attempt':!running?'Paused':
      demo?'Practice run':run.lit.size===run.world.total?'Reach the green exit':run.cool?'Charging':'Ready';
    write(el('signal'),status);
    latest=run.lit.size+' / '+run.world.total+' lit · '+run.shots+' pulses · '+
      accuracy(run)+'% · '+(run.tick/hz).toFixed(1)+' s';
    write(el('stats'),latest);
    write(el('pause'),ended()?demo?'Watch again':'Play again':running?'Pause':'Resume');
    driver.track.disabled=!running;
    if(!demo)return;
    el('seek').value=run.tick;
    const move=demo[run.tick];
    write(el('tick'),'Tick '+run.tick+' / '+demo.length+' · '+(!move?'End':move.fire?'Pulse':move.forward?'Walk':'Aim'));
    el('take').disabled=run.won;
  }
  let resumeAfterCut=false;
  function pause(){
    resumeAfterCut=false;
    if(frame!=null)cancelAnimationFrame(frame);
    frame=null;last=null;running=false;lag=0;driver.release();
    display();
  }
  function backFromFilm(){
    const allowed=resumeAfterCut;
    resumeAfterCut=false;
    if(allowed&&!document.hidden&&document.hasFocus())resume();
  }
  function advance(now){
    if(!running||!run)return;
    if(last!=null)lag+=Math.min(135,now-last);
    last=now;
    while(lag>=1000/hz&&!ended()){
      const input=demo?demo[run.tick]:driver.input();
      lag-=1000/hz;
      if(stepWithFilm(step,run,input,backFromFilm,demo)){
        // Arm after the dialog takes focus. Later interruptions win.
        pause();resumeAfterCut=true;return;
      }
    }
    if(ended()){pause();return;}
    display();frame=requestAnimationFrame(advance);
  }
  function resume(){
    if(!run||running||ended()||screening())return;
    if(window.parent===window||document.hasFocus())driver.focus();
    running=true;last=null;display();frame=requestAnimationFrame(advance);
  }
  function trial(list){
    demo=list;
    el('padbar').hidden=!!demo;driver.track.hidden=!!demo||!screen.requestPointerLock||!!driver.track.dataset.denied;
    if(el('trial'))el('trial').hidden=!demo;
    if(demo)el('seek').max=demo.length;
  }
  function start(list=null){
    const world=layout(data);
    if(problem(world))return false;
    pause();
    const issue=root.querySelector('[data-rg-error]');
    try{
      state??=scene(view);
      run=begin(data,world);state.draw(run);
    }catch{
      run=null;
      issue.textContent='This course needs WebGL 2. Enable graphics acceleration and reopen the game.';
      return false;
    }
    issue.textContent='';
    replayTicks=0;trial(list);view.hidden=false;el('input').hidden=false;
    resume();return true;
  }
  function stop(){
    pause();trial(null);run=null;
    view.hidden=true;el('input').hidden=true;state?.close();
  }
  function toggle(){if(ended())start(demo);else if(running)pause();else resume();}
  el('pause').onclick=toggle;
  el('restart').onclick=()=>start(demo);
  if(leave)el('back').onclick=leave;
  if(el('seek')){
    el('seek').oninput=event=>{
      if(!demo)return;
      const at=event.target.valueAsNumber;
      pause();run=begin(data,run.world);
      for(let i=0;i<at;i++)step(run,demo[i]);
      display();
    };
    el('take').onclick=()=>{
      if(!demo||run.won)return;
      pause();replayTicks=run.tick;trial(null);resume();
    };
  }
  view.addEventListener('webglcontextlost',event=>{
    event.preventDefault();pause();
    root.querySelector('[data-rg-error]').textContent='Graphics paused. Wait for the view to return, then resume.';
  });
  view.addEventListener('webglcontextrestored',()=>{
    root.querySelector('[data-rg-error]').textContent='';display();
  });
  window.addEventListener('blur',pause);
  window.addEventListener('pagehide',e=>{
    pause();if(!e.persisted)state?.dispose();
  });
  root.addEventListener('focusout',e=>{if(running&&e.relatedTarget&&!root.contains(e.relatedTarget))pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  function readout(){
    if(!run)return null;
    const label=demo?'Route replay':replayTicks?'Assisted playtest':'Playtest';
    const prefix=replayTicks?'First '+replayTicks+' ticks replayed · ':'';
    return [label,prefix+latest+(run.won?' · Exit reached':'')];
  }
  return {active,start,stop,pause,readout};
}
