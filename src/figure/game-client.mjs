import {playEvents,move,screening} from '../levels/film.mjs';
import {visitState} from './game-visit.mjs';
import {stageProfile} from './stage-style.mjs';
import {moves} from './recipe.mjs';
import {advance,start,markers,gesture,movement,islands,radius} from './game-motion.mjs';

const root=document.querySelector('[data-actor-game]');
const figure=JSON.parse(root.dataset.actorGame);
const spec=root.dataset.visitor&&JSON.parse(root.dataset.visitor);
const get=key=>root.querySelector('[data-game-'+key+']');
const all=key=>[...root.querySelectorAll('[data-game-'+key+']')];
const signal=root.dataset.gesture?JSON.parse(root.dataset.gesture):null;
const clips=movement(figure,signal);
const screen=get('screen'),count=get('count'),info=get('state'),metres=get('metres');
const map=get('map').getContext('2d');
const keys=new Set(),pointers=new Map();
let tapDirection='',tapRemaining=0;
const picker=root.querySelector('[data-gesture-menu] select');
if(picker){
  const film=root.querySelector('[data-film-gesture]');
  const moves=root.querySelector('[data-include-moves]');
  const showSelection=()=>{
    const option=picker.selectedOptions[0];
    const pending=picker.value!==(picker.querySelector('option[selected]')?.value??'');
    get('fit').textContent=(option?.dataset.fit||'Built-in move')+
      (pending?' · Use this action to update play and exports.':'');
    if(film){
      film.disabled=pending;
      get('keep').textContent=moves.checked?
        'Save every movement clip with this actor. In Film Stage, save the scene and choose Make it playable.':
        'Save only the gesture on this actor. Film Stage opens a new shot.';
    }
  };
  picker.onchange=showSelection;
  if(moves)moves.onchange=showSelection;
  window.addEventListener('pageshow',showSelection);
}
let state=start(),stage,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
let sprint=figure.motion==='run',frame,last,dirty=true,failed=false;
const codes={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowRight:'right',
  KeyD:'right',ArrowLeft:'left',KeyA:'left',ShiftLeft:'run',ShiftRight:'run'};
const actions={KeyE:'greet',Space:'jump',KeyQ:'guard'};

const events=[];
function startVisit(){
  events.length=0;
  return spec&&visitState(spec,state,id=>events.push(id));
}
let visit=startVisit(),shown='';
const panel=root.querySelector('[data-visit-panel]');
function speak(id){
  if(!visit||failed||screening()||events.length)return;
  clear();
  visit.action(id);
  move(id,visit.status().text);
  resume();redraw();
}
function conversation(){
  const {text,line,hint,options,remembered,notice}=visit.status();
  const signature=JSON.stringify({line,hint,options,remembered,notice});
  if(signature!==shown){
    shown=signature;
    const replies=panel.querySelector('[data-visit-replies]');
    const old=replies.contains(document.activeElement)?document.activeElement.dataset.visitAction:null;
    panel.querySelector('[data-visit-line]').textContent=line||hint;
    const memory=panel.querySelector('[data-visit-memory]');
    memory.textContent=notice||'Choice remembered';
    memory.hidden=!remembered&&!notice;
    const buttons=options.map(({id,label})=>{
      const button=document.createElement('button');
      button.dataset.visitAction=id;
      button.dir='auto';button.textContent=label;
      button.onclick=()=>speak(id);
      return button;
    });
    replies.replaceChildren(...buttons);
    if(old)(buttons.find(b=>b.dataset.visitAction===old)||buttons[0])?.focus({preventScroll:true});
  }
  return text;
}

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
  if(visit)dot(visit.guest.x,visit.guest.z,.6,'#ffcd63');
  if(state.visitTarget){
    map.save();
    map.translate(state.visitTarget.x,state.visitTarget.z);map.rotate(Math.PI/4);
    map.fillStyle='#fff2a3';map.fillRect(-.62,-.62,1.24,1.24);
    map.restore();
  }
  const goal=!visit&&markers(state.view)[state.marked];
  if(goal)dot(goal[0],goal[1],.56,'#ffca49');
  map.translate(state.x,state.z);map.rotate(-state.yaw);
  map.beginPath();map.moveTo(0,.86);map.lineTo(-.5,-.5);map.lineTo(.5,-.5);map.closePath();
  map.fillStyle='#fff';map.fill();
}
function readout(){
  const complete=state.marked===markers(state.view).length;
  const status=visit&&conversation();
  const label=paused?'Paused':status?status:complete?'Course complete':`Gold markers · ${state.marked} / 5`;
  if(count.textContent!==label)count.textContent=label;
  const action=(signal&&state.motion==='greet'?'Gesture':moves[state.motion][0])+(state.blocked?' · Blocked':'');
  if(info.textContent!==action){
    info.textContent=action;
    for(const li of root.querySelectorAll('[data-move-row]'))li.toggleAttribute('data-on',state.motion===li.dataset.moveRow);
  }
  const length=state.distance.toFixed(1)+' m';
  if(length!==metres.textContent)metres.textContent=length;
  radar();
}
function held(key){
  return (key===tapDirection&&tapRemaining>0)||[...keys].some(k=>codes[k]===key)||[...pointers.values()].some(press=>press.key===key);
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
  get('problem').textContent=spec?'Meeting this character needs WebGL 2. Try another browser or download the offline game.':'The playable preview needs WebGL 2. Reopen in a compatible browser or download the six moves above.';
  get('problem').hidden=false;count.textContent='Preview unavailable';
  for(const el of root.querySelectorAll('button:not([type=submit])'))el.disabled=true;
}
let look=null,reapply='';
const palette=get('look');
function selectLook(){
  const option=palette.selectedOptions[0];
  look=option.dataset.profile?JSON.parse(option.dataset.profile):stageProfile(option.value);
  if(option.value)reapply=option.value;
  get('compare').disabled=!reapply;
  get('compare').textContent=option.value||!reapply?'Original':'Reapply';
  const key=option.dataset.key??option.value;
  get('rate').textContent=look?.step>1?'Poses at '+24/look.step+' fps · full-speed controls':
    look?'Continuous motion · film finish':'Continuous motion · original lighting';
  for(const link of [get('kit'),get('stage'),...all('recast')]){
    if(!link)continue;
    const url=new URL(link.href);
    if(key)url.searchParams.set('fitting',key);else url.searchParams.delete('fitting');
    link.href=url.pathname+url.search;
  }
  if(get('stage'))get('stage').textContent=look?'Film this look →':'Open Film stage →';
  const preserved=get('keep-look');
  if(preserved){preserved.value=key;preserved.disabled=!key;}
  redraw();
}
if(palette){
  get('compare').onclick=()=>{
    palette.value=palette.value?'':reapply;
    selectLook();
  };
  palette.onchange=selectLook;
  selectLook();
  window.addEventListener('pageshow',selectLook);
}
function draw(now){
  frame=null;
  if(document.hidden||failed||!stage||screening())return;
  const dt=last?Math.min(.08,(now-last)/1000):0;
  last=now;
  if(!paused){
    const dx=Number(held('right'))-Number(held('left')),dz=Number(held('down'))-Number(held('up'));
    const run=sprint||held('run');
    for(const press of pointers.values())press.elapsed+=dt;
    if(visit){
      const prior=state.distance;
      visit.update(dx,dz,run,dt,clips);
      if((dx||dz)&&state.distance>prior)move(run?'Run':'Walk',visit.status().text);
    }else advance(state,clips,dx,dz,run,dt);
  }
  if(tapRemaining>0){
    tapRemaining-=dt;
    if(tapRemaining<=0)pad();
  }
  if(!paused||dirty){
    try{stage.draw(state,paused?0:dt,visit?.guest,look);readout();dirty=false;}
    catch{problem();return;}
  }
  // The scene sees the committed state. Suspend steering and the clock
  // until the whole queue has finished, including skipped and failed clips.
  if(events.length&&playEvents(events.splice(0),()=>{last=null;redraw();})){
    clear();
    return;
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
  state=start(view);
  visit=startVisit();clear();last=null;
  for(const b of all('dir'))b.disabled=view==='lane'&&['up','down'].includes(b.dataset.gameDir);
  redraw();
}
get('pause').onclick=()=>{
  if(paused)resume();
  else{paused=true;clear();redraw();}
};
function perform(verb){
  if(signal&&verb==='greet'&&state.motion==='greet'){
    state.motion='still';state.phase=0;return;
  }
  if(gesture(state,verb)&&visit)move(moves[verb][0],visit.status().text);
}
get('reset').onclick=()=>{
  reset(state.view);
  if(visit)move('Restart',visit.status().text);
};
get('run').onclick=()=>{sprint=!sprint;pad();};
for(const button of all('act'))button.onclick=()=>{perform(button.dataset.gameAct);resume();};
for(const button of all('view'))button.onclick=()=>{
  if(!visit)return reset(button.dataset.gameView);
  state.view=button.dataset.gameView;clear();redraw();
};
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
    tapRemaining=0;pointers.set(event.pointerId,{key,elapsed:0});resume();
  };
  const release=event=>{
    const press=pointers.get(event.pointerId);
    if(!press)return;
    pointers.delete(event.pointerId);
    // A quick tap can finish before the next frame, especially when resuming.
    // Only complete a deliberate press. Cancel and lost capture stop immediately.
    if(event.type==='pointerup'&&press.elapsed<.1&&!paused){
      tapDirection=press.key;tapRemaining=.1-press.elapsed;
    }
    pad();
  };
  button.onlostpointercapture=button.onpointercancel=button.onpointerup=release;
}
function input(event){
  if(failed||screening()||event.defaultPrevented||event.isComposing||event.altKey||event.metaKey||event.ctrlKey||
    event.target.closest('dialog,input,textarea,select,[contenteditable=true]')||
    (!root.contains(event.target)&&event.target!==document.body))return;
  if(event.code==='Space'&&event.target.closest('button,a,summary'))return;
  if(palette&&event.code==='KeyG'&&reapply){
    event.preventDefault();
    if(!event.repeat)get('compare').click();
    return;
  }
  if(visit&&(event.code==='KeyF'||event.code==='Escape')){
    const options=visit.status().options;
    const allowed=event.code==='KeyF'?['talk','beacon','return','resume']:['cancel','leave'];
    const option=options.find(c=>allowed.includes(c.id));
    if(option){
      event.preventDefault();
      if(!event.repeat)speak(option.id);
    }
    return;
  }
  if(!Object.hasOwn(codes,event.code)&&!Object.hasOwn(actions,event.code))return;
  if(state.view==='lane'&&['up','down'].includes(codes[event.code]))return;
  event.preventDefault();
  if(event.repeat)return;
  if(actions[event.code])perform(actions[event.code]);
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
  stage=playStage(screen,figure,spec,signal);redraw();
}catch{problem();}
