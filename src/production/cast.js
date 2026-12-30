import {viewer} from '../figure/viewer.mjs';
import {timing} from '../figure/recipe.mjs';

const canvas=document.querySelector('[data-cast-view]');
const actions=document.querySelector('.pp-cast-controls');
const notice=document.querySelector('[data-cast-fallback]');
const play=actions.querySelector('[data-reel]');
const zoom=actions.querySelector('[data-closeup]');
const turn=actions.querySelector('[data-turn]');
const actor=JSON.parse(canvas.dataset.castView);
const audition=document.querySelector('.pp-audition');
if(audition){
  const focus=audition.elements.direction;
  function changeDirection(){
    const sample=focus.selectedOptions[0].dataset.direction;
    const brief=audition.querySelector('[data-direction-share]');
    brief.textContent=sample;
    brief.hidden=!sample;
    audition.elements.note.required=!sample;
  }
  focus.addEventListener('change',changeDirection);
  window.addEventListener('pageshow',changeDirection);
  changeDirection();
}
const {seconds}=timing(actor);
let reel,observer,playing=false,time=0,last=0,frame;

function stop(){
  playing=false;
  play.textContent='Play';
  cancelAnimationFrame(frame);
}
function close(){
  stop();
  observer?.disconnect();
  reel?.close();
  reel=null;
}
function paint(){
  if(!reel)return;
  reel.draw(actor,{time,pitch:5,yaw:Number(turn.value),zoom:1,portrait:zoom.getAttribute('aria-pressed')==='true',guides:false});
}
function run(now){
  if(!playing)return;
  time=(time+(now-last)/1000)%seconds;
  last=now;
  paint();
  frame=requestAnimationFrame(run);
}
function open(){
  try{
    canvas.hidden=false;
    reel=viewer(canvas);
    reel.build(actor);
    paint();
    observer=new ResizeObserver(paint);
    observer.observe(canvas);
    actions.hidden=false;
    notice.hidden=true;
  }catch{
    close();
    canvas.hidden=true;
    actions.hidden=true;
    notice.hidden=false;
  }
}
play.onclick=()=>{
  if(playing)return stop();
  playing=true;
  play.textContent='Pause';
  last=performance.now();
  frame=requestAnimationFrame(run);
};
zoom.onclick=()=>{
  zoom.setAttribute('aria-pressed',String(zoom.getAttribute('aria-pressed')!=='true'));
  paint();
};
turn.oninput=paint;
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
window.addEventListener('pagehide',close);
window.addEventListener('pageshow',e=>{if(e.persisted)open();});
open();
