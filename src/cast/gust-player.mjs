import { deck } from './gust-stage.mjs';
import { timing, caption, offsetLabel } from './gust-clock.mjs';
import { soundDesk, score } from './gust-sound.mjs';
import { firstBell, secondBell, fps } from './gust-motion.mjs';

const el=id=>document.getElementById(id);
const canvas=document.querySelector('canvas');
const label=(id,text)=>{ if(el(id).textContent!==text) el(id).textContent=text; };
const now=()=>performance.now();
const player=timing();
let stage, frameRequest, previous, secured=true;
const audio=soundDesk(()=>{
  el('sound').hidden=true;
  el('audio-note').hidden=false;
});
function fallback(){
  canvas.hidden=true;
  el('fallback').hidden=false;
  el('secured').disabled=el('loose').disabled=true;
  label('tip','Follow the captions to compare the film cue with your own timing.');
}
try { stage=deck(canvas); } catch { fallback(); }
// Compute the tracks outside the first touch. No device or sound starts here.
score();
function showFit(fit) {
  secured=fit;
  el('secured').setAttribute('aria-pressed',String(fit));
  el('loose').setAttribute('aria-pressed',String(!fit));
}
const stamp=n=>String(n).padStart(2,'0');
function draw({mode,state,cue,frame,length},force=false){
  const running=state==='running';
  const ready=state==='ready', end=state==='ended';
  const waiting=cue===null;
  const changed=!previous || previous.mode!==mode || previous.cue!==cue || previous.state!==state;
  if (!changed && frame===previous.frame && !force) return;
  if(stage) stage.draw(frame,cue,secured);
  label('caption',caption(frame,cue));
  label('clock',stamp(Math.floor(frame/fps))+':'+stamp(frame%fps));
  const rail=el('position');
  if (length!==previous?.length || cue!==previous.cue){
    rail.max=String(length-1);
    el('one').style.left=100*firstBell/(length-1)+'%';
    el('two').style.left=100*secondBell/(length-1)+'%';
    el('cut').hidden=waiting;
    if(!waiting) el('cut').style.left=100*cue/(length-1)+'%';
  }
  rail.value=String(frame);
  rail.setAttribute('aria-valuetext',Math.floor(frame/fps)+' seconds, frame '+(frame%fps));
  if(changed){
    label('mode',ready?'Blocking · 24 fps':(mode==='film'?'Film':mode==='game'?'Play':'Replay')+' · '+
      (running?'24 fps':end?'End of take':'Paused'));
    label('prompt',ready?'Who calls the turn?':waiting?'You choose the moment.':mode==='film'?'On the second bell':offsetLabel(cue));
    label('guide',ready?'In the film, Mina turns on the second bell. Play the same scene and choose her moment.':
      waiting?(running?'Press Turn now or wait. Mina turns only when you ask.':'Resume to take the turn. Mina is waiting for you.'):
      mode==='film'?'Listen for two bells. The second starts Mina’s turn, 2.25 seconds into the shot.':
      'Your turn is marked with a triangle. The time difference is from the second bell.');
    label('pause',end?'Replay':running || ready?'Pause':'Resume');
    label('play',mode==='game' || mode==='replay'?'Play again':'Play scene');
    el('play').hidden=!ready && waiting;
    el('turn').hidden=!waiting;
    el('turn').disabled=!running;
    el('pause').disabled=ready;
    rail.disabled=waiting;
    if(end) audio.stop();
  }
  previous={mode,cue,state,length,frame};
}
function tick(){
  const view=player.at(now());
  draw(view);
  if(view.state==='running') frameRequest=requestAnimationFrame(tick);
}
function start(view) {
  cancelAnimationFrame(frameRequest);
  audio.start(view);
  tick();
}
function pause(){
  cancelAnimationFrame(frameRequest);
  audio.stop();
  draw(player.pause(now()));
}
function renderTakes() {
  const records=el('records');
  const [a,b]=player.takes;
  if (el('return-crew')) records.dispatchEvent(new CustomEvent('turns',{detail:player.takes.map(take=>({...take}))}));
  records.replaceChildren();
  for(const take of player.takes){
    const button=document.createElement('button');
    button.type='button';
    const title=document.createElement('small');
    title.textContent='Replay '+take.number+' · '+(take.secured?'Secured':'Loose');
    button.append(title,offsetLabel(take.frame));
    button.addEventListener('click',()=>{
      showFit(take.secured);
      start(player.play(now(),'replay',take));
      draw(player.at(now()),true);
    });
    records.append(button);
  }
  label('advice',!b ? (a.frame<secondBell?'Now let both bells ring before you turn.':'Now try turning before the second bell.') :
    (a.frame<secondBell && b.frame>secondBell || b.frame<secondBell && a.frame>secondBell) ?
      'You turned on both sides of the second bell. Replay each take. Does the gust follow you?' :
      'Try one turn before the second bell and one after. Your two latest turns stay here.');
}
el('watch').onclick=()=>start(player.play(now(),'film'));
el('play').onclick=()=>{
  start(player.play(now(),'game'));
  el('turn').focus({preventScroll:true});
};
el('turn').onclick=()=>{
  const current=player.at(now());
  if (current.state!=='running' || current.cue!==null) return;
  const view=player.turn(now(),secured);
  audio.turn();
  draw(view);
  el('pause').focus({preventScroll:true});
  renderTakes();
};
el('sound').onclick=()=>{
  const audible=audio.toggle();
  label('sound',audible?'Sound on':'Sound off');
  el('sound').setAttribute('aria-pressed',String(audible));
};
el('pause').onclick=()=>{
  if(player.at(now()).state==='running') pause();
  else {
    start(player.resume(now()));
    if(!el('turn').hidden) el('turn').focus({preventScroll:true});
  }
};
el('position').oninput=event=>{
  const frame=event.target.valueAsNumber;
  pause();
  draw(player.seek(now(),frame));
};
for(const id of ['loose','secured']) el(id).onclick=()=>{
  showFit(id==='secured');
  draw(player.at(now()),true);
};
for (const button of document.querySelectorAll('[data-inspect]')){
  button.onclick=()=>{
    pause();
    player.play(now(),'film');
    showFit(button.dataset.fit!=='loose');
    draw(player.seek(now(),Number(button.dataset.inspect)),true);
    el('position').focus({preventScroll:true});
    document.querySelector('figure').scrollIntoView({block:'start'});
  };
}
const observer=new ResizeObserver(()=>draw(player.at(now()),true));
canvas.addEventListener('webglcontextlost',()=>{
  pause();
  stage=undefined;
  fallback();
});
document.addEventListener('visibilitychange',()=>{ if(document.hidden) pause(); });
window.addEventListener('pagehide',event=>{
  pause();
  if(!event.persisted){
    observer.disconnect();
    stage?.dispose();
    audio.close();
  }
});
draw(player.at(now()));
observer.observe(canvas);
