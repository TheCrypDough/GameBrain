import {tickRate} from './rules.mjs';
import {encounterPicture} from './paint.mjs';
import {briefAt,describe,replay,coaching,guardTrial,guardProof} from './replay.mjs';

const root=document.querySelector('[data-replay]');
const {config,data,player,tick,url,base}=JSON.parse(root.dataset.replay);
const run=replay(config,data);
const el=name=>root.querySelector('[data-er-'+name+']');
const scene=el('scene'),draw=encounterPicture(scene),time=el('time'),go=el('play'),rate=el('rate');
const error=el('error'),team=el('team'),prepare=el('prepare'),image=el('image'),buttons=new Map();
let current=tick,playing=false,writing=false,layer,cue,animation,stamp=0;

function clear(){
  stamp++;
  if(image.href)URL.revokeObjectURL(image.href);
  image.removeAttribute('href');image.hidden=true;
}
function pausedImage(){
  clear();
  const target=stamp;
  scene.toBlob(blob=>{
    if(blob&&target===stamp){
      image.href=URL.createObjectURL(blob);image.hidden=false;
      image.download='playtest-'+current+'.png';
    }
  },'image/png');
}
function fallback(){
  layer?.close();layer=null;el('fallback').hidden=false;
}
const trial=el('trial'),guard=el('guard');
function compare(n){
  const {result,hearts,opening,contact,extended}=guardTrial(config,run,current,n);
  guard.value=n;el('press').textContent=n;
  el('earlier').disabled=n===opening;el('later').disabled=n===contact-1;
  el('outcome').textContent=result+' · '+hearts+' hearts'+(extended?' · extended':'');
}
function experiments(){
  const frame=run.frames[current],proof=guardProof(config,run,current);
  guard.min=frame.opening;guard.max=proof.contact-1;
  el('proof').textContent=proof.text;
  compare(proof.first);
}
guard.oninput=()=>compare(Number(guard.value));
el('earlier').onclick=()=>compare(Number(guard.value)-1);
el('later').onclick=()=>compare(Number(guard.value)+1);
el('first').onclick=()=>compare(guardProof(config,run,current).first);
trial.ontoggle=()=>{if(trial.open){if(playing)seek(current);else experiments();}};
function present(value){
  current=Math.max(0,Math.min(run.last,value));
  const state=run.frames[current],text=describe(state);
  let actor;
  if(layer)try{actor=layer.draw(player,state);}catch{fallback();}
  draw(state,config,actor);
  time.value=current;
  el('tick').textContent='Tick '+current;
  el('seconds').textContent=(current/tickRate).toFixed(2)+' s';
  el('moment').textContent=text.moment;
  el('lane').textContent=text.lane+' · '+state.health+' hearts';
  el('coach').textContent=coaching(config,state);
  el('note').textContent=state.message;
  el('action').textContent=state.attempts.length?'Input · '+text.detail:'';
  el('back').disabled=current===0;
  el('step').disabled=current===run.last;
  go.disabled=run.last===0;
  go.textContent=playing?'Pause':current===run.last?'Replay':'Play';
  const target=run.cues.findLast(n=>n<=current);
  if(cue!==target){
    buttons.get(cue)?.removeAttribute('aria-current');
    cue=target;
    const node=buttons.get(cue);
    node.setAttribute('aria-current','true');
    const box=el('cues');
    if(!box.matches(':focus-within')){
      const {top,bottom}=node.getBoundingClientRect(),rect=box.getBoundingClientRect();
      if(top<rect.top||bottom>rect.bottom)box.scrollTop+=top-rect.top-box.clientHeight/3;
    }
  }
  if(!playing){
    if(trial.open)experiments();
    el('brief').textContent=briefAt(config,run,current,team.value);
    el('highlight').href=url+'/clips?tick='+current;
    el('link').href=url+'?tick='+current;
    el('link').textContent='Link to tick '+current;
    pausedImage();
  }
}
function seek(next){
  playing=false;cancelAnimationFrame(animation);
  prepare.disabled=false;
  el('link').hidden=el('highlight').hidden=false;
  present(next);
}
function start(){
  if(!run.last)return;
  trial.open=false;clear();playing=true;prepare.disabled=true;el('link').hidden=el('highlight').hidden=true;
  el('brief').textContent='Pause to prepare a brief at the selected tick.';
  const first=current===run.last?0:current,began=performance.now(),speed=Number(rate.value);
  present(first);
  function move(now){
    if(!playing)return;
    const next=first+Math.floor(Math.max(0,now-began)*tickRate*speed/1000);
    if(next>=run.last)return seek(run.last);
    if(next!==current)present(next);
    animation=requestAnimationFrame(move);
  }
  animation=requestAnimationFrame(move);
}
for(const n of run.cues){
  const state=run.frames[n],text=describe(state),button=document.createElement('button');
  const num=document.createElement('strong'),what=document.createElement('span');
  num.textContent=n;
  what.textContent=text.moment+(state.attempts.length?' · '+text.detail:state.hit?' · Hit':'');
  button.append(num,what);
  button.dataset.erCue=String(n);
  button.onclick=()=>seek(n);
  el('cues').append(button);buttons.set(n,button);
}
time.oninput=()=>seek(Number(time.value));
go.onclick=()=>playing?seek(current):start();
el('back').onclick=()=>seek(current-1);
el('step').onclick=()=>seek(current+1);
team.oninput=()=>seek(current);
rate.oninput=()=>{if(playing){cancelAnimationFrame(animation);start();}};
prepare.onclick=async()=>{
  if(playing||writing)return;
  writing=true;root.inert=true;error.textContent='';
  try{
    const response=await fetch(url+'/brief',{method:'POST',headers:{accept:'application/json'},
      body:new URLSearchParams({data:JSON.stringify({tick:current,team:team.value})})});
    if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again to continue.');
    const result=await response.json();
    if(!response.ok)throw new Error(result.error??'Could not save this brief.');
    location.assign(base+'/workspace/'+result.id);
  }catch(e){
    error.textContent=e.message;writing=false;root.inert=false;error.scrollIntoView({block:'nearest'});
  }
};
window.addEventListener('pagehide',event=>{
  playing=false;cancelAnimationFrame(animation);clear();
  if(!event.persisted)layer?.close();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted){if(writing)location.reload();else seek(current);}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)seek(current);});
try{layer=(await import('./player.mjs')).actorLayer();}catch{fallback();}
seek(tick);
root.inert=false;
if(location.hash==='#guard-trial'){
  trial.open=true;
  trial.scrollIntoView({block:'nearest'});
}
