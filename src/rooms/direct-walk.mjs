import {filmControls} from './direct-film.mjs';
import {world} from './world.mjs';
import {movement} from './visit-input.mjs';
import {travel} from './stair-walk.mjs';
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
  panel.hidden=state.walking||changes();
  crew.hidden=play!==null;
  panel.querySelector('[data-pause-crew]').hidden=!crew.hidden;
  if(panel.hidden||crew.hidden)return;
  crew.href=crew.dataset.root+(index+1);
  crew.textContent='Ask the location team · Picture '+(index+1);
}
const board=$('stage'),state={walking:false};
let engine,frames=[],index=0,previous=null;
let tick=0,play=null,recording=null,rehearsal=null;
const controls=movement($,state,{within:root,refresh:paint,pause:hold});
const keep=$('keep'),button=keep.querySelector('button');
let pauseFilms;
const changes=()=>JSON.stringify(data)!==original;
const over=$('look-before-image'),wipe=$('look-wipe');
const sameMove=()=>initial.fields&&data.flight===initial.fields.flight&&data.down===initial.fields.down&&data.input===initial.fields.input;
const trial=()=>!recording&&sameMove()&&(data.lens!==initial.fields.lens||data.light!==initial.fields.light);
const before=document.createElement('canvas');
let cached=null;
function nameOf({lens,light}){
  const label=Array.from($('light').options).find(o=>o.value===light).textContent;
  return lens+'° · '+label;
}
function reveal(){
  if(!wipe||!trial()||play!==null||!cached){over.hidden=true;return;}
  const percent=Number(wipe.value),w=before.width,h=before.height,edge=Math.round(w*percent/100);
  if(over.width!==w||over.height!==h){over.width=w;over.height=h;}
  const g=over.getContext('2d');
  g.clearRect(0,0,w,h);
  if(edge)g.drawImage(before,0,0,edge,h,0,0,edge,h);
  if(percent>0&&percent<100){
    const size=Math.max(1,Math.round(w/560));
    g.fillStyle='#20170d88';g.fillRect(edge-size,0,3*size,h);
    g.fillStyle='#ffdc9c';g.fillRect(edge,0,size,h);
  }
  over.hidden=!percent;
  wipe.setAttribute('aria-valuetext',percent+'% saved, '+(100-percent)+'% new');
  for(const [key,value] of [['before',100],['split',50],['after',0]])
    $('look-'+key).setAttribute('aria-pressed',String(percent===value));
}
function drawLook(pose,width,height){
  if(rehearsal){
    engine.relight(rehearsal.look.light);
    engine.draw(pose,width,height);
    return;
  }
  if(trial()&&play===null){
    // Keep one small raster of this exact pose. Moving the divider never
    // recreates the renderer, replays the route or resamples the camera.
    const stamp=index+'/'+Math.round(width)+'/'+Math.round(height);
    if(cached!==stamp){
      engine.relight(initial.fields.light);
      engine.draw({...pose,fov:initial.fields.lens},width,height);
      before.width=board.width;before.height=board.height;
      before.getContext('2d').drawImage(board,0,0);
      cached=stamp;
    }
  }
  engine.relight(data.light);
  engine.draw(pose,width,height);
  reveal();
}
function compare(){
  if(!wipe)return;
  const visible=trial();
  $('look-match').hidden=!visible||!!rehearsal;
  if(rehearsal){over.hidden=true;return;}
  button.textContent=visible?'Save new look':'Save route';
  if(!visible){
    cached=null;over.hidden=true;wipe.value=50;
    before.width=over.width=1;
    return;
  }
  $('look-left').textContent='Saved · '+nameOf(initial.fields);
  $('look-right').textContent='New · '+nameOf(data);
  if(wipe.value==='100')wipe.value=50;
}
if(wipe){
  wipe.oninput=()=>{if(play!==null){hold();paint();}else reveal();};
  for(const [key,value] of [['before',100],['split',50],['after',0]])
    $('look-'+key).onclick=()=>{wipe.value=value;wipe.oninput();};
  $('look-reset').onclick=()=>{
    hold();data=initial.fields;setup(index);
    $('lens').focus({preventScroll:true});
  };
}
for(const option of root.querySelectorAll('[data-trial]')){
  option.onclick=()=>{
    if(changes()||recording)return;
    hold();
    const value=option.dataset.trial;
    const key=Number(value)?'lens':'light';
    data={...data,[key]:key==='lens'?Number(value):value};
    setup(Number(option.dataset.atPicture)-1);
    board.scrollIntoView({block:'center'});
    wipe.focus({preventScroll:true});
  };
}

function message(text){$('cue').textContent=text;}
function sync(){
  const newer=changes(),active=state.walking;
  root.classList.toggle('lw-recording',!!recording);
  root.classList.toggle('lw-rehearsing',!!rehearsal);
  $('step-in').hidden=active;
  $('walk-now').disabled=active;
  $('walk-now').textContent=trial()?'Walk new look':'Take control';
  $('walk-saved').hidden=!trial();
  $('cut').textContent=rehearsal?'Back to shot':'Stop';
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
  compare();invite();
}
let routed=null;
function setup(picture=0){
  for(const k of keys)$(k).value=k==='down'?data.down?'down':'up':data[k];
  if(routed&&routed.input===data.input&&routed.flight===data.flight&&routed.down===data.down){
    if(routed.lens!==data.lens)frames=frames.map(p=>({...p,fov:data.lens}));
  }else ({frames}=route(stage,data));
  routed=data;
  index=Math.min(picture,frames.length-1);state.pose={...frames[index]};
  $('scrub').max=frames.length-1;$('scrub').value=index;
  $('watch').textContent=index>0&&index<frames.length-1?'Continue':'Play route';
  if(!engine){
    const quality=innerWidth<720?'fast':'full';
    engine=world(board,stagePlan(stage),{quality,time:data.light,geometry:architecture(stage,quality)});
  }
  sync();paint();
  message(trial()?'Drag to compare. Playback shows the new look. Save to keep it as a separate route.':(data.input?'Recorded walk':'Automatic move')+' · '+frames.length+' frames at 24 fps. Try a different lens or light.');
}
function paint(){
  if(!tick&&!document.hidden&&engine)tick=requestAnimationFrame(draw);
}
function hold(){
  if(recording){finish();return;}
  play=null;invite();$('watch').textContent=index>0&&index<frames.length-1?'Continue':'Play route';
}

function stepIn(look){
  if(state.walking||!engine)return;
  hold();
  controls.release();
  rehearsal={look,divider:wipe?.value,last:performance.now(),note:$('cue').textContent};
  state.pose={...frames[index],fov:look.lens};
  state.walking=true;
  sync();paint();
  board.focus({preventScroll:true});
  board.scrollIntoView({block:'center'});
  message(nameOf(look)+'. Drag to look. Walk with the pad or W A S D. Back to shot returns without recording.');
}
$('walk-now').onclick=()=>stepIn(data);
$('walk-saved').onclick=()=>{if(trial())stepIn(initial.fields);};
function finish(){
  if(rehearsal){
    const {note,divider}=rehearsal;
    rehearsal=null;state.walking=false;controls.release();
    state.pose={...frames[index]};
    sync();
    if(wipe)wipe.value=divider;
    paint();message(note);
    $('walk-now').focus({preventScroll:true});
    return;
  }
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
  if(rehearsal){
    const dt=Math.max(0,Math.min(.08,(time-rehearsal.last)/1000));
    const motion=controls.motion(dt);
    rehearsal.last=time;
    if(motion.active){
      state.pose=travel(stage,state.pose,motion.forward,motion.right);
      paint();
    }
  }else if(recording){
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
  $('clock').textContent=rehearsal?'From picture '+(at+1):'Frame '+(at+1)+' · '+(at/fps).toFixed(2)+' s';
  const width=board.clientWidth,h=board.clientHeight;
  if(width&&h){
    const ratio=Math.min(devicePixelRatio,1280/width,900/h);
    drawLook(state.pose,width*ratio,h*ratio);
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
  setup(k==='lens'||k==='light'?index:0);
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
keep.addEventListener('submit',()=>{
  keep.elements.picture.disabled=!trial();
  keep.elements.picture.value=String(index+1);
  submitting=true;
});
window.addEventListener('pageshow',()=>{submitting=false;paint();});
window.addEventListener('pagehide',e=>{if(!e.persisted)engine?.dispose();});
new ResizeObserver(paint).observe(board);
document.addEventListener('visibilitychange',paint);
window.addEventListener('keydown',e=>{
  if(!state.walking||e.altKey||e.ctrlKey||e.metaKey||e.target!==board)return;
  if(e.key==='Escape'||e.code==='Space'){e.preventDefault();finish();return;}
  const k=e.key.toLowerCase();
  if(k==='i'||k==='k'){
    state.pose.pitch=Math.min(85,Math.max(-85,state.pose.pitch+(k==='i'?3:-3)));
    paint();
  }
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
  if(picture&&initial.fields&&Number(picture[1])<=frames.length&&!state.walking&&!changes())matchFrame(Number(picture[1])-1);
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
