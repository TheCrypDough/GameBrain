import {begin,tick,skip,fps} from '../story-lab/rehearsal.mjs';
import {tile} from './atlas.mjs';

// Only the opening is timed. Reaching the boundary or skipping never
// spends an action. Inventory, XP and the player's path stay in rules.
export function interlude(el,map,done){
  const box=el('screening'),pause=el('pause'),pass=el('skip');
  const cut=el('cut'),ctx=cut.getContext('2d'),meter=el('time');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let words,state,at,start,offset,paused,timer;
  function picture(){
    const t=state.frame/words.handoff;
    const r=reduced.matches ? .55:t*t*(3-2*t);
    const w=map.width*(1-.62*r),h=w*cut.height/cut.width;
    const left=Math.max(0,Math.min(map.width-w,at[0]*tile-w/2));
    const top=Math.max(0,Math.min(map.height-h,(at[1]-.35)*tile-h/2));
    ctx.drawImage(map,left,top,w,h,0,0,cut.width,cut.height);
    const x=(at[0]*tile-left)*cut.width/w,y=(at[1]*tile-top)*cut.height/h;
    const light=ctx.createRadialGradient(x,y,38,x,y,cut.width*.52);
    light.addColorStop(0,'#10181b00');light.addColorStop(1,'#061517cb');
    ctx.fillStyle=light;ctx.fillRect(0,0,cut.width,cut.height);
    meter.value=state.frame;
    const reveal=state.frame>=words.reveal,caption=el('caption');
    const line=reveal?words.line:words.opening;
    if(caption.textContent!==line)caption.textContent=line;
    el('hint').hidden=!reveal;
  }
  function finish(){
    cancelAnimationFrame(timer);
    box.close();
    done(state.skipped);
  }
  function advance(now){
    if(paused||!box.open)return;
    const target=Math.max(0,Math.floor((now-start)*fps/1000)+offset);
    state=tick(words,state,Math.max(0,target-state.frame));
    if(state.frame===words.handoff)return finish();
    picture();
    timer=requestAnimationFrame(advance);
  }
  function hold(wait){
    cancelAnimationFrame(timer);
    paused=wait;
    pause.textContent=paused?'Continue':'Pause';
    if(!paused){
      offset=state.frame;start=performance.now();
      timer=requestAnimationFrame(advance);
    }
  }
  function skipNow(){
    if(!box.open)return;
    state=skip(words,state);
    finish();
  }
  box.oncancel=e=>{e.preventDefault();skipNow();};
  pass.onclick=skipNow;
  pause.onclick=()=>hold(!paused);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&box.open)hold(true);});
  return {
    active:()=>box.open,
    pause(){if(box.open)hold(true);},
    start(data){
      if(box.open||!data.interlude)return;
      words=data.interlude;
      at=data.points[5];
      state=begin(words,'play');
      meter.max=words.handoff;
      el('cut-place').textContent=data.tower;
      el('hint').textContent=words.clue;
      picture();
      box.showModal();
      pass.focus();
      hold(document.hidden);
    }
  };
}
