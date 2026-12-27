import {frameTime} from '../frame-notes/notes.mjs';
import {movieControls} from './movie-client.mjs';
import {choiceControls} from './cut-choice.mjs';
import {cutChecks} from './cut-check.mjs';

const root=document.querySelector('[data-chapter-cut]');
const video=root.querySelector('video'),button=root.querySelector('[data-see-opening]');
const message=root.querySelector('[data-last-picture]');
const choices=root.querySelector('[data-timings]'),both=choices.querySelector('[data-both]');
const times=[...choices.querySelectorAll('[data-timing]')];
const frames=times.map(b=>Number(b.dataset.timing));
const sound=root.querySelector('[data-opening-sound]');
const form=root.querySelector('[data-print-movie]');
const render=form?.querySelector('[data-make-movie]');
const menu=root.querySelector('[data-select-endings]');
const pairing=menu?.querySelector('form');
if(pairing){
  const [first,second]=pairing.querySelectorAll('select');
  const status=pairing.querySelector('[role=status]');
  const validate=()=>{
    const repeated=first.value!==''&&first.value===second.value;
    status.textContent=repeated?'Choose a different rehearsal for each path.':'';
    second.setCustomValidity(status.textContent);
  };
  pairing.addEventListener('change',validate);
  pairing.addEventListener('input',validate);
  validate();
}
const fps=24;
// Give both trials exactly the same lead-in. Long openings only need
// the two seconds around the change. A short opening starts at zero.
const from=Math.max(0,Math.min(...frames)+1-2*fps);
let index=0,timer,delay,attempt=0,playing=false,pair=false;
const rehearsal=choiceControls(root,()=>{if(playing||pair)hold()});

let audible=false,listening=false;
if(sound){
  const showSound=()=>{
    sound.setAttribute('aria-pressed',String(!video.muted));
    sound.textContent=video.muted?'Sound off':'Sound on';
  };
  sound.onclick=()=>{audible=video.muted;video.muted=!audible;showSound()};
  video.addEventListener('volumechange',showSound);
  showSound();
}

function stop(){
  attempt++;
  cancelAnimationFrame(timer);
  clearTimeout(delay);
  playing=pair=false;
  video.pause();
  if(listening){
    listening=false;
    video.muted=!sound||sound.hidden||!audible;
  }
  both.textContent='Replay both';
  button.textContent='Watch opening';
}
function show(i){
  if(i!==index)rehearsal.reset();
  index=i;
  times.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  for(const label of root.querySelectorAll('[data-timing-label]'))
    label.hidden=Number(label.dataset.timingLabel)!==frames[i];
  for(const part of root.querySelectorAll('[data-at-held]'))part.hidden=i!==0;
  root.querySelector('[data-at-trial]').hidden=i===0;
  if(sound){
    sound.hidden=video.error||!video.readyState||times[i].dataset.audio!=='true';
    video.muted=sound.hidden||!audible;
  }
}
function hold(i=index){
  stop();
  show(i);
  if(!video.readyState||video.error)return;
  // At 24 fps a seek to the exact boundary may round into the previous
  // picture. Use the same interior point as a pinned frame note.
  video.currentTime=frameTime({fps,duration:video.duration},frames[i]);
  message.textContent='Paused at F'+frames[i];
}
function finish(){
  if(!playing)return;
  const next=pair&&index===0;
  hold();
  if(next){
    pair=true;
    both.textContent='Stop replay';
    message.textContent='First stop · F'+frames[0];
    delay=setTimeout(()=>play(1,true),1050);
  }
}
function refresh(){
  if(video.currentTime>=(frames[index]+1)/fps||video.ended)return finish();
  timer=requestAnimationFrame(refresh);
}
function play(i,together=false,listen=false){
  rehearsal.reset();
  stop();
  show(i);
  const current=attempt;
  pair=together;
  playing=true;
  if(pair)both.textContent='Stop replay';
  button.textContent='Show final frame';
  if(listen){
    listening=true;
    // The creator explicitly asked to listen. Check up to two seconds
    // of this shot, then restore their playback preference.
    video.muted=false;
    video.currentTime=Math.max(Number(root.dataset.shotStart),frames[0]+1-2*fps)/fps;
  }else video.currentTime=pair?from/fps:0;
  message.textContent=(pair?(i?'2 of 2':'1 of 2')+' · ':'')+'Playing up to F'+frames[i];
  video.play().catch(()=>{
    if(current!==attempt)return;
    if(video.error)return unavailable();
    hold();
    message.textContent='Could not play. Paused at F'+frames[i]+'. Try again or open the original movie.';
  });
  timer=requestAnimationFrame(refresh);
}
function ready(){
  video.controls=false;
  choices.hidden=button.hidden=false;
  hold(0);
}
function unavailable(){
  rehearsal.stop();
  stop();
  show(0);
  choices.hidden=button.hidden=true;
  if(sound)sound.hidden=true;
  message.textContent='Could not preview the opening here. Check the original movie.';
}
button.onclick=()=>playing||pair?hold():play(index);
times.forEach((b,i)=>b.onclick=()=>{if(!render?.disabled){rehearsal.stop();hold(i)}});
both.onclick=()=>{if(!render?.disabled)pair?hold():play(0,true)};
// A trial is strictly for playback. Reviewing it opens its own pinned
// URL. The original form, discussion and crew links are never retargeted.
form?.addEventListener('submit',event=>{
  if(index!==0||menu?.open){event.preventDefault();event.stopImmediatePropagation();return}
  rehearsal.stop();
  hold(0);
});
video.addEventListener('ended',()=>{if(video.ended)finish()});
video.addEventListener('error',unavailable);
if(video.error)unavailable();
else if(video.readyState>0)ready();
else video.addEventListener('loadedmetadata',ready,{once:true});
root.closest('main').addEventListener('gamebrain:guide',()=>hold(0));
window.addEventListener('pagehide',()=>hold(0));
document.addEventListener('visibilitychange',()=>{if(document.hidden)hold()});
cutChecks(root,{frames,hold,play,rehearsal,busy:()=>render?.disabled});
movieControls(root);
