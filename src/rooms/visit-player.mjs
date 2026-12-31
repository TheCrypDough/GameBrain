import { unpack } from './portable-data.mjs';
import { clear,compile,walk,follow } from './navigation.mjs';
import { movement } from './visit-input.mjs';
import { layers } from './visit-view.mjs';

const $=id=>document.getElementById(id);
const config=JSON.parse(new TextDecoder().decode(unpack('visit.json')));
const {plan,label,scan,credit}=config;
if(scan){document.body.dataset.capture='yes';$('scan-info').hidden=false;}
const model=compile(plan),frames=follow(plan);
const entrance=()=>({...plan.start,height:1.63,fov:72});
const hasFilm=frames.length>0;
const state={walking:!hasFilm,pose:entrance()};
const controls=movement($,state,{refresh,toggle,switchMode,reset,pause});
const views=layers($,config,frames,refresh,notice,()=>{
  if(playing){pause();notice('Frame held. Change views or press Play to compare motion.');}
});
const edge=config.coast?Math.max(plan.start.north,...plan.stops.map(s=>s.north),
  ...plan.floors.flatMap(f=>f.points.map(p=>p[1])),...plan.props.map(v=>v.at[1]),...plan.walls.flatMap(w=>[w.a[1],w.b[1]]))+1.7:Infinity;
let queued=false,dirty=true,playing=false,frame=0,previous=0,since=0;
let skipped=0;
let music=false,ctx,buffer,source,origin;

function stopMusic(){
  if(!source)return;
  source.stop();source.disconnect();source=null;
}
function startMusic(){
  if(!music)return;
  try{
    if(!ctx)ctx=new AudioContext();
    if(!buffer){
      const data=unpack('sound.bin');
      const bytes=new DataView(data.buffer,data.byteOffset+44,data.byteLength-44);
      buffer=ctx.createBuffer(1,bytes.byteLength/2,48000);
      const samples=buffer.getChannelData(0);
      for(let j=0;j<samples.length;j++)samples[j]=bytes.getInt16(j*2,true)/32768;
    }
    ctx.resume().catch(unavailable);
    source=ctx.createBufferSource();source.buffer=buffer;
    source.connect(ctx.destination);origin=ctx.currentTime-frame/24;
    source.start(0,frame/24);
  }catch{unavailable();}
}
function unavailable(){
  stopMusic();music=false;
  $('sound').setAttribute('aria-pressed','false');
  since=performance.now()-frame*1000/24;
  notice('Music is unavailable on this device.');
}

function notice(text){
  $('hint').textContent=text;
}
function ui(){
  const {walking}=state;
  document.body.dataset.mode=walking?'walk':'film';
  if(!walking)$('gap').hidden=true;
  $('timeline').hidden=$('play').hidden=$('sound').hidden=walking;
  $('reset').hidden=$('position').hidden=$('walk-tools').hidden=!walking;
  $('marks').hidden=walking;
  $('switch').hidden=!hasFilm;
  $('switch').textContent=walking?'To film':'Walk here';
  $('play').textContent=playing?'Pause':frame===frames.length-1?'Replay':'Play';
  $('sound').setAttribute('aria-pressed',String(music));
  $('stage').tabIndex=walking?0:-1;
}
function pause(){
  playing=false;
  stopMusic();ui();
  refresh();
}
function toggle(){
  if(state.walking||!hasFilm)return;
  if(playing){pause();return;}
  if(frame===frames.length-1)frame=0;
  playing=true;skipped=0;notice('');
  since=performance.now()-frame*1000/24;
  startMusic();ui();refresh();
}
function switchMode(){
  if(!hasFilm)return;
  pause();controls.release();
  if(!state.walking){
    const pose=frames[frame];
    if(!clear(model,pose.east,pose.north)){
      notice('No room to stand. Choose another frame.');return;
    }
    state.walking=true;state.pose={...pose};
    notice('Drag to look. Use the pad or WASD to move.');
  }else{
    state.walking=false;
    notice('Back at frame '+(frame+1)+'.');
  }
  ui();refresh();
}
function reset(){
  pause();controls.release();
  if(state.walking)state.pose=entrance();
  else frame=0;
  notice(state.walking?'Back at the entrance.':'At the first frame.');
  ui();refresh();
}
function refresh(){dirty=true;schedule();}
function schedule(){
  if(!queued){queued=true;requestAnimationFrame(draw);}
}
function draw(now){
  queued=false;
  const changed=dirty;
  dirty=false;
  const dt=Math.min(.08,Math.max(0,(now-previous)/1000));
  previous=now;
  let moving=false;
  if(state.walking){
    const {forward,right,active}=controls.motion(dt);
    if(active){
      const after=walk(model,state.pose,forward,right);
      if(after.north<=edge)state.pose=after;
      moving=true;
    }
    const distance=Math.hypot(state.pose.east-plan.start.east,state.pose.north-plan.start.north);
    $('bearing').style.transform='rotate('+state.pose.heading+'deg)';
    $('distance').textContent=(scan&&!scan.metric?'≈ ':'')+distance.toFixed(1)+' m from start';
    if(!clear(model,state.pose.east,state.pose.north))notice('Start is blocked. Move the start in the original plan.');
  }else if(playing){
    const elapsed=source&&ctx.state==='running'?ctx.currentTime-origin:(now-since)/1000;
    const index=Math.max(0,Math.floor(elapsed*24));
    if($('layer').value==='photo'&&!views.preview.ready)
      skipped+=Math.max(0,Math.min(index,frames.length)-frame-1);
    if(index>=frames.length){
      frame=frames.length-1;playing=false;stopMusic();ui();
      if(skipped>=4&&$('layer').value==='photo')notice('Motion skipping? Open ⓘ and choose Prepare playback.');
    }else if(index===frame&&!changed){
      // The film has 24 distinct frames each second even if the screen
      // can show many more. Poll the clock without drawing duplicates.
      schedule();return;
    }else frame=index;
  }
  if(!state.walking){
    if($('seek').valueAsNumber!==frame)$('seek').value=frame;
    const mark=frame===frames.length-1?plan.stops.length-1:frames[frame].leg;
    for(const [i,btn] of [...$('marks').children].entries())
      if(btn.getAttribute('aria-current')!==String(i===mark))btn.setAttribute('aria-current',String(i===mark));
    $('counter').textContent=(frame+1)+' / '+frames.length;
  }
  const pose=state.walking?state.pose:frames[frame];
  views.draw(pose,playing||moving,playing?frame:null);
  const chapter=(state.walking?'Explore':$('preview').hidden?'Camera pass':'Film preview')+views.sky();
  if($('chapter').textContent!==chapter)$('chapter').textContent=chapter;
  document.body.dataset.ready='yes';
  document.body.dataset.north=pose.north;
  document.body.dataset.frame=frame+1;
  if(playing||moving)schedule();
}
if(hasFilm)for(let i=0;i<plan.stops.length;i++){
  const jump=document.createElement('button');
  jump.textContent=i+1;jump.title='Mark '+(i+1);
  jump.setAttribute('aria-label','Camera mark '+(i+1));
  const at=i===plan.stops.length-1?frames.length-1:frames.findIndex(f=>f.leg===i);
  jump.onclick=()=>{frame=at;pause();notice('Mark '+(i+1)+' · '+Math.round(frames[frame].fov)+'° lens');};
  $('marks').append(jump);
}
$('play').onclick=toggle;
$('switch').onclick=switchMode;
$('reset').onclick=reset;
$('face-model').onclick=()=>{
  if(!state.walking||$('gap').hidden)return;
  controls.release();
  const target=views.face(state.pose);
  if(target){
    Object.assign(state.pose,target);
    notice('Turned toward the scene. Your position is unchanged.');
  }else{
    $('layer').value='plan';
    notice('No photo view here. Walk on the plan.');
  }
  $('stage').focus({preventScroll:true});refresh();
};
$('position').onclick=()=>{
  if(!state.walking)return;
  controls.release();
  state.pose.heading=(state.pose.heading+180)%360;
  notice('Turned around in place.');
  refresh();
};
$('seek').max=Math.max(0,frames.length-1);
$('seek').oninput=()=>{
  frame=$('seek').valueAsNumber;
  pause();notice('');refresh();
};
$('sound').onclick=()=>{
  music=!music;stopMusic();
  if(playing){
    since=performance.now()-frame*1000/24;
    startMusic();
  }
  ui();notice(music?'Original score on.':'Music off.');
};
$('info').onclick=()=>{
  pause();controls.release();
  views.preview.describe();
  $('metrics').textContent=views.report();
  $('notes').showModal();
};
$('close').onclick=()=>$('notes').close();
$('use-preview').onclick=()=>{
  if(!views.preview.ready)return;
  $('notes').close();
  toggle();
};
$('save-stats').onclick=views.save;
$('title').textContent=document.title=label;
$('directions').hidden=!hasFilm;
$('directions').textContent='Play the film, then choose Walk here. To film returns to the same frame. Use F to switch and Space to play or pause. The speaker turns on an original score.';
$('limits').textContent='Estimates cover model buffers and base textures, plan pixels or stored preview frames. Intervals include browser work between draws. The film advances at 24 fps. These figures exclude driver overhead and other applications.'+
  (scan?' Only the drawn shapes stop you. '+(scan.metric?'Scale uses a supplied distance.':'Scale is estimated.'):'');
if(credit){$('thanks').hidden=false;$('credit').textContent=credit;}
window.addEventListener('pagehide',e=>{
  playing=false;stopMusic();controls.release();ui();
  if(!e.persisted){views.dispose();ctx?.close();}
});
window.addEventListener('resize',refresh);
window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
ui();
notice(hasFilm?'Play the film or step in at any frame.':'Drag to look. Use the pad or WASD to move.');
refresh();
