import {firstAction} from './study.mjs';
import {renderer,setSize} from './paint.mjs';
import {exposures} from './model.mjs';

const host=document.querySelector('[data-motion]');
const clip=firstAction(JSON.parse(host.dataset.motion)),paint=renderer();
const canvas=host.querySelector('canvas'),bar=host.querySelector('input');
const button=host.querySelector('button'),clock=host.querySelector('output');
const {frames,poses}=exposures(clip);
setSize(canvas,clip.size);
bar.max=String(frames-1);
let job,at;
function show(n){
  at=n;
  const pose=poses.find(p=>n<p.end).index;
  paint(canvas,clip,pose);
  bar.value=String(n);
  clock.textContent=(n+1)+' / '+frames;
  bar.setAttribute('aria-valuetext','Pose '+(pose+1)+' · Frame '+clock.textContent);
  button.textContent=job?'Pause':at===frames-1?'Replay':'Play';
}
function stop(){
  cancelAnimationFrame(job);
  job=0;
  show(at);
}
button.onclick=()=>{
  if(job)return stop();
  if(at===frames-1)show(0);
  const start=performance.now()-at*1000/clip.fps;
  function next(now){
    const n=Math.max(at,Math.floor((now-start)*clip.fps/1000));
    if(n>=frames){job=0;show(frames-1);return;}
    if(n!==at)show(n);
    job=requestAnimationFrame(next);
  }
  job=requestAnimationFrame(next);
  button.textContent='Pause';
};
bar.oninput=()=>{const n=bar.valueAsNumber;stop();show(n)};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('pagehide',stop);
show(0);
