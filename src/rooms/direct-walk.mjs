import {filmControls} from './direct-film.mjs';
import {world} from './world.mjs';
import {movement} from './visit-input.mjs';
import {architecture,stagePlan} from './stair-mesh.mjs';
import {fromDrawings,route,advance,cue,fps,limit} from './location-route.mjs';

const root=document.querySelector('[data-route-editor]');
const $=id=>document.getElementById(id);
const initial=JSON.parse(root.querySelector('[data-state]').value);
const versions=root.querySelector('[data-versions]'),version=versions.value;
const stage=fromDrawings(initial.clean);
const keys=['flight','down','lens','light'];
let data=initial.fields??{flight:0,down:false,light:'afternoon',lens:81,input:null};
const original=JSON.stringify(data);
const crew=root.querySelector('[data-picture-crew]');
function invite(){
  if(!crew)return;
  const panel=$('location-team');
  panel.hidden=!!recording||changes();
  crew.hidden=play!==null;
  panel.querySelector('[data-pause-crew]').hidden=!crew.hidden;
  if(panel.hidden||crew.hidden)return;
  crew.href=crew.dataset.root+(index+1);
  crew.textContent='Ask the location team · Picture '+(index+1);
}
const board=$('stage'),state={walking:false};
let light,engine,frames=[],index=0,previous=null;
let tick=0,play=null,recording=null;
const controls=movement($,state,{within:root,refresh:paint,pause:hold});
const keep=$('keep'),button=keep.querySelector('button');
let pauseFilms;
const changes=()=>JSON.stringify(data)!==original;
function message(text){$('cue').textContent=text;}
function sync(){
  const newer=changes(),active=!!recording;
  root.classList.toggle('lw-recording',active);
  $('deliver').hidden=newer||active;
  if($('deliver').hidden)pauseFilms?.();
  if($('earlier'))$('earlier').hidden=!$('deliver').hidden;
  for(const k of keys)$(k).disabled=active;
  $('auto').hidden=active||data.input===null;
  $('restore').hidden=active||previous===null;
  $('record').disabled=active;
  $('cut').hidden=$('pad').hidden=!active;
  $('watch').disabled=$('scrub').disabled=active;
  button.disabled=active||!!initial.fields&&!newer;
  keep.elements.record.value=JSON.stringify(data);
  versions.disabled=active;
  invite();
}
function setup(){
  for(const k of keys)$(k).value=k==='down'?data.down?'down':'up':data[k];
  ({frames}=route(stage,data));
  index=0;state.pose={...frames[0]};
  $('scrub').max=frames.length-1;$('scrub').value=0;
  if(!engine||light!==data.light){
    engine?.dispose();
    light=data.light;
    const quality=innerWidth<720?'fast':'full';
    engine=world(board,stagePlan(stage),{quality,time:light,geometry:architecture(stage,quality)});
  }
  sync();paint();
  message((data.input?'Recorded walk':'Automatic move')+' · '+frames.length+' frames at 24 fps. Try a different lens or light.');
}
function paint(){
  if(!tick&&!document.hidden&&engine)tick=requestAnimationFrame(draw);
}
function hold(){
  if(recording){finish();return;}
  play=null;invite();$('watch').textContent=index>0&&index<frames.length-1?'Continue':'Play route';
}

function finish(){
  if(!recording)return;
  const {input}=recording;
  recording=null;state.walking=false;controls.release();
  if(input.length){
    previous=data;
    data={...data,input};setup();
    message('Recorded '+frames.length+' frames. Play the route, then save to keep this take.');
  }else{
    sync();paint();message('No steps recorded. Try again from the landing.');
  }
}
function draw(time){
  tick=0;
  if(recording){
    const r=recording;
    // Limit background catch-up. The same quantised movement is used
    // for the live view, server replay and independent playable file.
    const now=Math.max(r.last,time);
    r.remaining+=Math.min(now-r.last,250)*fps/1000;r.last=now;
    while(r.remaining>=1&&r.input.length<limit-1){
      r.remaining--;
      const next=cue(state.pose,controls.motion(1/fps));
      r.input.push(next);
      state.pose=advance(stage,state.pose,next);
    }
    if(r.input.length>=limit-1){finish();return;}
  }else{
    if(play!==null){
      index=Math.min(frames.length-1,Math.max(0,Math.floor((time-play)*fps/1000)));
      $('scrub').value=index;
      if(index===frames.length-1)hold();
    }
    state.pose={...frames[index]};
  }
  const {level,climb}=state.pose;
  const at=recording?recording.input.length:index;
  $('at').textContent=(recording?'● Recording · ':'')+(climb===null?'Floor '+(level+1):'Stairs '+(climb+1));
  $('clock').textContent='Frame '+(at+1)+' · '+(at/fps).toFixed(2)+' s';
  const width=board.clientWidth,h=board.clientHeight;
  if(width&&h){
    const ratio=Math.min(devicePixelRatio,1280/width,900/h);
    engine.draw(state.pose,width*ratio,h*ratio);
  }
  if(recording||play!==null)paint();
}
$('record').onclick=()=>{
  hold();index=0;state.pose={...frames[0]};
  state.walking=true;recording={last:performance.now(),remaining:0,input:[]};
  sync();paint();board.focus({preventScroll:true});board.scrollIntoView({block:'center'});
  message('Recording from this landing. Choose Stop at the view you want players to find.');
};
$('cut').onclick=finish;
$('watch').onclick=()=>{
  pauseFilms?.();
  if(play!==null){hold();return;}
  if(index===frames.length-1)index=0;
  play=performance.now()-1000*index/fps;
  $('watch').textContent='Pause';invite();paint();
};
$('scrub').oninput=()=>{
  index=Number($('scrub').value);hold();paint();
};
$('restore').onclick=()=>{
  hold();[previous,data]=[data,previous];setup();
  $('restore').textContent=$('restore').textContent==='Undo recording'?'Redo recording':'Undo recording';
};
function automatic(){
  if(data.input){previous=data;$('restore').textContent='Undo recording';}
  data={...data,input:null};
}
$('auto').onclick=()=>{hold();automatic();setup();};
for(const k of keys)$(k).onchange=()=>{
  hold();
  if(k==='flight'||k==='down')automatic();
  data={...data,[k]:k==='down'?$(k).value==='down':k==='light'?$(k).value:Number($(k).value)};
  setup();
};
versions.onchange=()=>{
  const id=versions.value;versions.value=version;
  location.assign(root.dataset.path+(id?'/'+id:''));
};
const kit=root.querySelector('[data-set-kit] form');
if(kit)kit.addEventListener('change',e=>{
  if(e.target!==kit.elements.confirm)kit.elements.confirm.checked=false;
});
let submitting=false;
window.addEventListener('beforeunload',e=>{
  if(!submitting&&(recording||changes())){e.preventDefault();e.returnValue='';}
});
keep.addEventListener('submit',()=>{submitting=true;});
window.addEventListener('pageshow',()=>{submitting=false;paint();});
window.addEventListener('pagehide',e=>{if(!e.persisted)engine?.dispose();});
new ResizeObserver(paint).observe(board);
document.addEventListener('visibilitychange',paint);
window.addEventListener('keydown',e=>{
  if(!recording||e.altKey||e.ctrlKey||e.metaKey||e.target!==board)return;
  if(e.key==='Escape'||e.code==='Space'){e.preventDefault();finish();return;}
  const k=e.key.toLowerCase();
  if(k==='i'||k==='k')state.pose.pitch=Math.min(85,Math.max(-85,state.pose.pitch+(k==='i'?3:-3)));
});
function matchFrame(frame){
  if(!engine){message('Use a browser with WebGL 2 to match this frame.');return;}
  $('scrub').value=frame;
  $('scrub').oninput();
  $('scrub').focus({preventScroll:true});
  board.scrollIntoView({block:'center'});
}
if(initial.fields){
  const count=route(stage,data).frames.length;
  pauseFilms=filmControls(root,count,matchFrame,hold);
}
try{setup();}catch{
  message('Use a browser with WebGL 2 to preview and record this route. Your saved work is unchanged.');
  for(const k of keys)$(k).disabled=true;
  $('scrub').disabled=true;
}
for(const button of root.querySelectorAll('[data-picture]'))button.onclick=()=>matchFrame(Number(button.dataset.picture)-1);
function returnToPicture(){
  const picture=/^#picture-([1-9]\d{0,2})$/u.exec(location.hash);
  if(picture&&initial.fields&&Number(picture[1])<=frames.length&&!recording&&!changes())matchFrame(Number(picture[1])-1);
}
if(crew){
  window.addEventListener('hashchange',returnToPicture);
  returnToPicture();
}
const fromNotes=/^#view-(silent|steps)-(\d{1,3})$/.exec(location.hash);
if(fromNotes&&initial.fields&&Number(fromNotes[2])<frames.length){
  const frame=Number(fromNotes[2]),movie=$('movie-'+fromNotes[1])?.querySelector('video');
  if(movie){matchFrame(frame);movie.currentTime=(frame+.25)/fps;}
}
