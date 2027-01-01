import {unpack} from '../portable-data.mjs';
import {viewer} from './renderer.mjs';
import {course,guidance,playerTake} from './trail.mjs';
import {movement} from '../rooms/visit-input.mjs';
import {trek,rideTo} from './foot.mjs';
import {compass} from './map.mjs';
import {fps} from '../scout/plan.mjs';

const $=id=>document.getElementById(id);
const canvas=$('screen'),stage=$('stage'),map=$('map');
const say=text=>{$('message').textContent=text;};
const failure=()=>{
  $('error').textContent='This walk needs WebGL 2. Open the complete file in a browser with hardware acceleration and reload.';
  $('error').hidden=false;
  for(const b of document.querySelectorAll('main button,main input'))if(b!==$('help'))b.disabled=true;
};
const help=$('notes');
$('close').onclick=()=>help.close();

function begin({title,plan,clues,renderer,degree,axes,credit,rights}){
  document.title=title;
  document.querySelector('h1').textContent=title;
  $('credit').textContent=credit||'No credit supplied.';
  $('rights').textContent=rights||'Check rights with the creator before sharing.';
  const route=course(plan);
  const {path,goals,world}=route;
  const shots=[goals[0]];
  let mine,playing=path;
  const end=path.images.length-1;
  const gpu=viewer(canvas,renderer);
  gpu.use(new Float32Array(unpack('points').buffer),degree?{degree,axes,values:new Float32Array(unpack('color').buffer)}:null);
  const showMap=compass(map);
  const state={pose:{...goals[0]},walking:true};
  const count=goals.length-1;
  let next=1,frame=0,last,request,clock=null,broken=false;
  const controls=movement($,state,{refresh,pause,reset,switchMode,toggle:()=>state.walking?capture():play()});
  const done=()=>next===goals.length;
  const target=()=>guidance(world,state.pose,goals[next]);
  const focus=()=>stage.focus({preventScroll:true});
  function pause(){
    controls.release();
    clock=null;last=null;
    $('play').textContent=frame===end?'Replay':'Play';
    cancelAnimationFrame(request);
    request=undefined;
  }
  function lost(){
    if(broken)return;
    broken=true;
    pause();
    gpu.dispose();
    failure();
  }
  function refresh(){
    if(request===undefined&&!broken&&!document.hidden)request=requestAnimationFrame(tick);
  }
  let fitted;
  function size(framing=state.walking&&!done()&&target().near){
    fitted=state.walking&&!framing;
    const {width,height}=stage.getBoundingClientRect();
    const scale=Math.min(960/Math.max(1,width),960/Math.max(1,height),devicePixelRatio||1);
    const w=fitted?Math.max(1,Math.round(width*scale)):960;
    const h=fitted?Math.max(1,Math.round(height*scale)):540;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  }
  function objective(){
    $('count').textContent=done()?'Route complete':`Shot ${next} of ${count}`;
    $('clue').textContent=done()?'Every view matched.':clues[next-1]||'Find the next camera mark.';
    $('stops').replaceChildren(...Array.from({length:count},(_,i)=>{
      const item=document.createElement('span');
      if(i+1<next)item.className='found';
      return item;
    }));
    $('capture').textContent=done()?'Play again':'Capture';
    $('aim').hidden=done();
    $('compare').hidden=!done();
    $('takes').hidden=!done();
    $('reset').textContent=done()?'Last shot':'Reset';
  }
  function display(){
    const hint=state.walking&&!done()?target():null;
    const framing=!!hint?.near;
    if(fitted!==(state.walking&&!framing))size(framing);
    // See the actual camera height, focal length and 16:9 gate *before*
    // capturing, even when approaching from a portrait view or another lens.
    const pose=framing?{...state.pose,up:goals[next].up,fov:goals[next].fov}:
      state.walking?state.pose:playing.images[frame];
    if(!map.hidden){
      showMap(plan,state.walking?path:playing,pose,[]);
      if(!done()&&state.walking){
        const goal=goals[next],ctx=map.getContext('2d'),scale=map.width/14;
        ctx.strokeStyle='#ffcc7b';ctx.lineWidth=6;ctx.beginPath();
        ctx.arc(map.width/2+(goal.east-pose.east)*scale,map.height/2-(goal.north-pose.north)*scale,22,0,2*Math.PI);
        ctx.stroke();
      }
    }
    if(state.walking){
      $('hint').textContent=hint?.hint??'Explore or watch the film';
      $('arrow').style.transform=`rotate(${hint?.turn??0}deg)`;
      $('aim').textContent=hint?.link?'Take lift':hint?.near?'Match angle':'Face mark';
      $('capture').disabled=!!hint&&!hint.ready;
      document.body.classList.toggle('ready',!!hint?.ready);
      document.body.classList.toggle('framing',framing);
    }else{
      $('walk').disabled=!!pose.riding;
      $('frame').textContent=`${frame} / ${end}`;
      $('seek').value=frame;
    }
    const empty='Outside the picture. Turn around or reset.';
    if(!gpu.draw(pose))say(empty);
    else if($('message').textContent===empty)say('');
  }
  function move(forward,right){
    if(!forward&&!right)return;
    const prior=state.pose;
    state.pose=trek(world,plan.climbs,prior,forward,right);
    const distance=Math.hypot(prior.east-state.pose.east,prior.north-state.pose.north);
    say(distance<.01*Math.hypot(forward,right)?'Blocked. Check the map and try another direction.':'');
  }
  function tick(time){
    request=undefined;
    if(broken)return;
    if(state.walking){
      const dt=last===null||last===undefined?1/60:Math.min(.08,(time-last)/1000);
      const {active,forward,right}=controls.motion(dt);
      move(forward,right);
      last=active?time:null;
      if(active)refresh();
    }else if(clock!==null){
      frame=Math.min(end,Math.max(0,Math.floor((time-clock)*fps/1000)));
      if(frame===end)pause();
      else refresh();
    }
    try{display();}catch{lost();}
  }
  function reset(){
    if(broken||!state.walking)return;
    pause();
    state.pose={...goals[next-1]};
    say('');refresh();
  }
  function capture(){
    if(!state.walking||broken)return;
    if(done()){
      next=1;
      shots.length=1;
      mine=undefined;
      choose(path);
      objective();reset();focus();return;
    }
    if(!target().ready)return;
    shots.push({...state.pose});
    next++;
    if(done())mine=playerTake(route,shots);
    objective();
    reset();
    if(done())say('Compare your take with the director’s.');
    focus();
  }
  function play(){
    if(state.walking||broken)return;
    if(clock!==null){pause();return;}
    if(frame===end)frame=0;
    clock=performance.now()-frame*1000/fps;
    $('play').textContent='Pause';refresh();
  }
  function choose(take){
    playing=take;
    $('original').setAttribute('aria-pressed',String(take===path));
    $('mine').setAttribute('aria-pressed',String(take!==path));
    say(take.anglesOnly?'Using your angles on the director’s path to keep the walk clear.':'');
    refresh();
  }
  function hold(n){
    frame=n;pause();refresh();
  }
  function switchMode(compare=false){
    if(broken)return;
    pause();
    const film=state.walking;
    state.walking=!film;
    $('timeline').hidden=!film;
    $('walking').hidden=film;
    document.body.classList.toggle('film',film);
    $('view').textContent=film?'Return to walk':'Watch film';
    say('');
    if(film){
      const comparing=compare===true&&done();
      choose(comparing?mine:path);
      if(comparing)hold(path.stops[1]);
      else{frame=0;play();}
    }
    else refresh();
    size();focus();
  }
  $('view').onclick=()=>switchMode();
  $('compare').onclick=()=>switchMode(true);
  $('original').onclick=()=>choose(path);
  $('mine').onclick=()=>choose(mine);
  $('next').onclick=()=>hold(path.stops.find(n=>n>frame)??path.stops[1]);
  $('play').onclick=play;
  $('walk').onclick=()=>{
    if(playing.images[frame].riding)return;
    state.pose={...playing.images[frame]};
    switchMode();
  };
  $('seek').max=end;
  $('seek').oninput=()=>hold($('seek').valueAsNumber);
  $('step').onclick=()=>{move(.29,0);refresh();};
  $('reset').onclick=reset;
  $('capture').onclick=capture;
  $('aim').onclick=()=>{
    if(done())return;
    const hint=target();
    if(hint.link){
      state.pose=rideTo(plan.climbs,state.pose,hint.link.to);
      say('Lift arrived. Match the view.');refresh();return;
    }
    state.pose.heading=(state.pose.heading+hint.turn+360)%360;
    state.pose.pitch=hint.near?goals[next].pitch:0;
    say('');refresh();
  };
  $('plan').onclick=()=>{
    map.hidden=!map.hidden;
    $('plan').setAttribute('aria-pressed',String(!map.hidden));
    refresh();
  };
  $('help').onclick=()=>{pause();help.showModal();};
  help.onclose=refresh;
  window.addEventListener('keydown',e=>{
    if(broken||help.open||e.altKey||e.metaKey||e.ctrlKey||e.target.closest?.('input'))return;
    const key=e.key.toLowerCase();
    if(key==='m'&&!e.repeat)$('plan').click();
    if(state.walking&&(key==='i'||key==='k')){
      state.pose.pitch=Math.min(85,Math.max(-85,state.pose.pitch+(key==='i'?3:-3)));
      refresh();
    }
  });
  canvas.addEventListener('webglcontextlost',lost);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('resize',()=>{size();refresh();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  new ResizeObserver(()=>{size();refresh();}).observe(stage);
  size();objective();say('');refresh();
}

$('help').onclick=()=>help.showModal();
try{begin(JSON.parse(new TextDecoder().decode(unpack('settings'))));}
catch{failure();}
