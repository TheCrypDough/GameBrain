import {movieControls} from './movie-client.mjs';

const root=document.querySelector('[data-chapter-cut]');
const video=root.querySelector('video'),button=root.querySelector('[data-see-opening]');
const message=root.querySelector('[data-last-picture]');
const frame=Number(root.dataset.chapterCut);
const start=frame/24,end=(frame+1)/24;
const sound=root.querySelector('[data-opening-sound]');
if(sound){
  const showSound=()=>{
    sound.setAttribute('aria-pressed',String(!video.muted));
    sound.textContent=video.muted?'Sound off':'Sound on';
  };
  sound.onclick=()=>{video.muted=!video.muted;showSound()};
  video.addEventListener('volumechange',showSound);
  showSound();
}
let timer,attempt=0;
function stop(){
  attempt++;
  cancelAnimationFrame(timer);
  video.pause();
  button.textContent='Watch opening';
}
function last(){
  stop();
  if(!video.readyState||video.error)return;
  video.currentTime=start;
  message.textContent='Paused at F'+frame;
}
function refresh(){
  if(video.currentTime>=end||video.ended)return last();
  timer=requestAnimationFrame(refresh);
}
function ready(){
  video.controls=false;
  button.hidden=false;
  if(sound)sound.hidden=false;
  last();
}
function unavailable(){
  stop();
  button.hidden=true;
  if(sound)sound.hidden=true;
  message.textContent='Could not preview the opening here. Check the original movie.';
}
button.onclick=()=>{
  if(!video.paused)return last();
  const current=++attempt;
  video.currentTime=0;
  button.textContent='Show final frame';
  message.textContent='Playing up to F'+frame;
  video.play().catch(()=>{
    if(current!==attempt)return;
    if(video.error)return unavailable();
    last();
    message.textContent='Could not play. Paused at F'+frame+'. Try again or open the original movie.';
  });
  timer=requestAnimationFrame(refresh);
};
video.addEventListener('ended',last);
video.addEventListener('error',unavailable);
if(video.error)unavailable();
else if(video.readyState>0)ready();
else video.addEventListener('loadedmetadata',ready,{once:true});
root.closest('main').addEventListener('gamebrain:guide',last);
window.addEventListener('pagehide',last);
document.addEventListener('visibilitychange',()=>{if(document.hidden)last()});
movieControls(root);
