import {moves} from './recipe.mjs';
import {advance,start,markers,gesture,movement,islands,radius} from './game-motion.mjs';

const root=document.querySelector('[data-actor-game]');
const figure=JSON.parse(root.dataset.actorGame);
const get=key=>root.querySelector('[data-game-'+key+']');
const all=key=>[...root.querySelectorAll('[data-game-'+key+']')];
const clips=movement(figure);
const screen=get('screen'),count=get('count'),info=get('state'),metres=get('metres');
const map=get('map').getContext('2d');
const keys=new Set(),pointers=new Map();
let tapDirection='',tapRemaining=0;
let state=start(),stage,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
let sprint=figure.motion==='run',frame,last,dirty=true,failed=false;
const codes={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowRight:'right',
  KeyD:'right',ArrowLeft:'left',KeyA:'left',ShiftLeft:'run',ShiftRight:'run'};
const actions={KeyE:'greet',Space:'jump',KeyQ:'guard'};

function radar(){
  map.setTransform(1,0,0,1,0,0);
  map.clearRect(0,0,288,198);
  map.fillStyle='#15221fe0';map.fillRect(0,0,288,198);
  map.translate(144,99);map.scale(18,18);
  const dot=(x,z,r,fill)=>{
    map.beginPath();map.arc(x,z,r,0,2*Math.PI);map.fillStyle=fill;map.fill();
  };
  if(state.view==='lane'){
    map.fillStyle='#819189';map.fillRect(-7,-.04,14,.08);
  }else for(const [x,z] of islands)dot(x,z,radius,'#62886d');
  const goal=markers(state.view)[state.marked];
  if(goal)dot(goal[0],goal[1],.56,'#ffca49');
  map.translate(state.x,state.z);map.rotate(-state.yaw);
  map.beginPath();map.moveTo(0,.86);map.lineTo(-.5,-.5);map.lineTo(.5,-.5);map.closePath();
  map.fillStyle='#fff';map.fill();
}
function readout(){
  const complete=state.marked===markers(state.view).length;
  const label=paused?'Paused':complete?'Course complete':`Gold markers · ${state.marked} / 5`;
  if(count.textContent!==label)count.textContent=label;
  const action=moves[state.motion][0]+(state.blocked?' · Blocked':'');
  if(info.textContent!==action){
    info.textContent=action;
    for(const li of root.querySelectorAll('[data-move-row]'))li.toggleAttribute('data-on',state.motion===li.dataset.moveRow);
  }
  const length=state.distance.toFixed(1)+' m';
  if(length!==metres.textContent)metres.textContent=length;
  radar();
}
function held(key){
  return (key===tapDirection&&tapRemaining>0)||[...keys].some(k=>codes[k]===key)||[...pointers.values()].includes(key);
}
function pad(){
  for(const button of all('dir'))button.toggleAttribute('data-on',held(button.dataset.gameDir));
  get('run').setAttribute('aria-pressed',sprint);
  get('run').toggleAttribute('data-on',held('run'));
  get('pause').textContent=paused?'Resume':'Pause';
  for(const button of all('view'))button.setAttribute('aria-pressed',button.dataset.gameView===state.view);
}
function clear(){
  keys.clear();pointers.clear();tapRemaining=0;pad();
}
function problem(){
  failed=true;cancelAnimationFrame(frame);clear();
  get('problem').textContent='The playable preview needs WebGL 2. Reopen in a compatible browser or download the six moves above.';
  get('problem').hidden=false;count.textContent='Preview unavailable';
  for(const el of root.querySelectorAll('button'))el.disabled=true;
}
function draw(now){
  frame=null;
  if(document.hidden||failed||!stage)return;
  const dt=last?Math.min(.08,(now-last)/1000):0;
  last=now;
  if(!paused)advance(state,clips,Number(held('right'))-Number(held('left')),
    Number(held('down'))-Number(held('up')),sprint||held('run'),dt);
  if(tapRemaining>0){
    tapRemaining-=dt;
    if(tapRemaining<=0)pad();
  }
  if(!paused||dirty){
    try{stage.draw(state,paused?0:dt);readout();dirty=false;}
    catch{problem();return;}
  }
  if(!paused)frame=requestAnimationFrame(draw);
}
function redraw(){
  dirty=true;
  if(stage&&!failed&&!frame)frame=requestAnimationFrame(draw);
}
function resume(){
  if(paused){paused=false;last=null;redraw();}
  pad();
}
function reset(view){
  state=start(view);clear();last=null;
  for(const b of all('dir'))b.disabled=view==='lane'&&['up','down'].includes(b.dataset.gameDir);
  redraw();
}
get('pause').onclick=()=>{
  if(paused)resume();
  else{paused=true;clear();redraw();}
};
get('reset').onclick=()=>reset(state.view);
get('run').onclick=()=>{sprint=!sprint;pad();};
for(const button of all('act'))button.onclick=()=>{gesture(state,button.dataset.gameAct);resume();};
for(const button of all('view'))button.onclick=()=>reset(button.dataset.gameView);
for(const button of all('dir')){
  const key=button.dataset.gameDir;
  button.oncontextmenu=e=>e.preventDefault();
  // Screen readers and keyboard activation issue a click without a pointer.
  button.onclick=e=>{
    if(!e.detail){tapDirection=key;tapRemaining=.18;resume();}
  };
  button.onpointerdown=event=>{
    if(event.button!==0||button.disabled)return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    tapRemaining=0;pointers.set(event.pointerId,key);resume();
  };
  const release=event=>{pointers.delete(event.pointerId);pad();};
  button.onlostpointercapture=button.onpointercancel=button.onpointerup=release;
}
function input(event){
  if(failed||event.defaultPrevented||event.isComposing||event.altKey||event.metaKey||event.ctrlKey||
    event.target.closest('dialog,input,textarea,select,[contenteditable=true]')||
    (!root.contains(event.target)&&event.target!==document.body))return;
  if(event.code==='Space'&&event.target.closest('button,a,summary'))return;
  if(!Object.hasOwn(codes,event.code)&&!Object.hasOwn(actions,event.code))return;
  if(state.view==='lane'&&['up','down'].includes(codes[event.code]))return;
  event.preventDefault();
  if(event.repeat)return;
  if(actions[event.code])gesture(state,actions[event.code]);
  else keys.add(event.code);
  resume();
}
document.addEventListener('keydown',input);
document.addEventListener('keyup',event=>{if(keys.delete(event.code))pad();});
window.addEventListener('blur',clear);
window.addEventListener('pagehide',event=>{
  clear();cancelAnimationFrame(frame);frame=null;last=null;
  if(!event.persisted)stage?.close();
});
window.addEventListener('pageshow',redraw);
document.addEventListener('visibilitychange',()=>{
  clear();last=null;
  if(document.hidden){cancelAnimationFrame(frame);frame=null;}
  else redraw();
});
new ResizeObserver(redraw).observe(screen);
screen.addEventListener('webglcontextlost',problem);
pad();
try{
  const {playStage}=await import('./game-scene.mjs');
  stage=playStage(screen,figure);redraw();
}catch{problem();}
