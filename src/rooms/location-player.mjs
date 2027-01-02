import {unpack} from './portable-data.mjs';
import {world} from './world.mjs';
import {movement} from './visit-input.mjs';
import {architecture,stagePlan} from './stair-mesh.mjs';
import {travel} from './stair-walk.mjs';
import {fromDrawings,fps,route,trail,target} from './location-route.mjs';

const $=id=>document.getElementById(id);
const {clean,fields,title,goal}=JSON.parse(new TextDecoder().decode(unpack('route.json')));
const set=fromDrawings(clean),{frames}=route(set,fields),marks=trail(frames);
const board=$('stage'),state={walking:false,pose:{...frames[0]}};
let index=0,mode='menu',stamp=0,shown=0,tick=0,last=0,engine=null,canResume=false;
const controls=movement($,state,{refresh:paint,reset:restart,pause:hidden});

function paint(){
  if(!tick&&!document.hidden&&engine)tick=requestAnimationFrame(draw);
}
function draw(now){
  tick=0;
  const dt=Math.max(0,Math.min(.08,(now-last)/1000));
  last=now;
  let playing=false;
  if(mode==='watch'){
    const frame=Math.max(0,Math.floor((now-stamp)*fps/1000));
    if(frame>=frames.length){
      restart();
      $('status').textContent='Your turn. Repeat the route.';
    }else{
      shown=frame;state.pose={...frames[frame]};
      playing=true;
    }
  }else if(state.walking){
    const m=controls.motion(dt);
    if(m.active){
      state.pose=travel(set,state.pose,m.forward,m.right);
      playing=true;
    }
    guide();
  }
  const ratio=Math.min(1.75,devicePixelRatio,1440/innerWidth,1080/innerHeight);
  engine.draw(state.pose,Math.max(1,innerWidth*ratio),Math.max(1,innerHeight*ratio));
  if(playing)paint();
}
function stepName(){
  return (index+1)+' / '+marks.length+' · '+(state.pose.climb!==null?'Stairs':'Floor '+(state.pose.level+1));
}
function guide(){
  while(index<marks.length-1&&target(state.pose,marks[index],false).complete){
    index++;$('status').textContent='Next mark · '+stepName();
  }
  const final=index===marks.length-1;
  const next=target(state.pose,marks[index],final);
  $('mode').textContent=stepName();
  const direction=Math.abs(next.yaw)<12?'Ahead':(next.yaw>0?'Right ':'Left ')+Math.round(Math.abs(next.yaw))+'°';
  let hint=direction+' · '+next.range.toFixed(1)+' m';
  if(final&&next.near){
    hint=next.facing?'In position · Capture the view':
      Math.abs(next.yaw)>12?direction:(next.pitch>0?'Tilt up ':'Tilt down ')+Math.round(Math.abs(next.pitch))+'°';
  }
  $('tip').textContent=hint;
  $('capture').hidden=!next.complete;
  $('face').textContent=final&&next.near?'Match angle':'Face next';
  $('face').hidden=next.complete;
}
function change(next){
  controls.release();mode=next;state.walking=next==='play';
  document.body.dataset.mode=next;
  $('start').hidden=state.walking||next==='watch';
  $('menu').hidden=!$('start').hidden;
  $('take').hidden=next!=='watch';
  $('pilot').hidden=$('pad').hidden=$('sight').hidden=!state.walking;
  $('mode').textContent=next==='watch'?'Camera route':next==='won'?'View matched':'Location study';
  if(state.walking){
    guide();
    board.focus({preventScroll:true});
  }else if(next==='watch')$('take').focus();
  paint();
}
function restart(){
  index=0;state.pose={...frames[0]};canResume=false;
  change('play');
}
function menu(){
  canResume=state.walking;
  change('menu');
  $('intro').textContent='Find the last view';
  $('goal').textContent=goal;
  $('rules').hidden=false;
  $('resume').hidden=!canResume;
  $('startRun').textContent=canResume?'Restart':'Play';
  $(canResume?'resume':'startRun').focus();
}
function hidden(){
  if(mode==='watch'||mode==='play')menu();
}
function win(){
  if(!state.walking||index!==marks.length-1||!target(state.pose,marks[index],true).complete)return;
  change('won');canResume=false;
  $('intro').textContent=marks.length+' of '+marks.length+' marks · View matched';
  $('goal').textContent='You found the last frame. Watch the original route or try it again.';
  $('rules').hidden=true;$('resume').hidden=true;
  $('startRun').textContent='Play again';$('startRun').focus();
  $('status').textContent='Final view matched.';
}
$('menu').onclick=menu;
$('startRun').onclick=restart;
$('resume').onclick=()=>{if(canResume)change('play');};
$('demo').onclick=()=>{
  stamp=performance.now();shown=0;canResume=false;index=0;
  state.pose={...frames[0]};change('watch');
};
$('take').onclick=()=>{
  if(mode!=='watch')return;
  // Use only the route played so far. Skip past intermediate marks the
  // camera has actually reached, then require a deliberate final capture.
  for(let i=0;i<=shown&&index<marks.length-1;i++)
    if(frames[i]===marks[index])index++;
  change('play');
};
$('face').onclick=()=>{
  if(!state.walking)return;
  const goal=marks[index],next=target(state.pose,goal,index===marks.length-1);
  state.pose.heading+=next.yaw;
  if(next.near)state.pose.pitch=goal.pitch;
  guide();paint();board.focus();
};
$('capture').onclick=win;
window.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'&&(state.walking||mode==='watch')){menu();return;}
  if(!state.walking||e.target!==board)return;
  if(e.key==='Enter'){e.preventDefault();win();return;}
  const k=e.key.toLowerCase();
  if(k==='i'||k==='k'){
    state.pose.pitch=Math.max(-85,Math.min(85,state.pose.pitch+(k==='i'?3:-3)));
    paint();
  }
});
new ResizeObserver(paint).observe(board);
window.addEventListener('pageshow',paint);
window.addEventListener('pagehide',e=>{if(!e.persisted)engine?.dispose();});
document.title=$('title').textContent=title;
$('goal').textContent=goal;
document.body.dataset.mode='menu';
try{
  const quality=innerWidth<780?'fast':'full';
  engine=world(board,stagePlan(set),{quality,time:fields.light,geometry:architecture(set,quality)});
  $('startRun').disabled=$('demo').disabled=false;
  paint();
}catch{
  $('goal').textContent='Open this page in a browser with WebGL 2 to explore the location.';
  $('rules').hidden=true;
}
