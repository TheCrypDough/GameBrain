import {renderer,surface} from '../cels/paint.mjs';
import {exposures} from '../cels/model.mjs';
import {directTeam} from '../figure/crew-client.mjs';
import {actionNames,drawPlayerActions} from './player-actions.mjs';
import {paintStage} from './player-stage.mjs';

const root=document.querySelector('[data-player-desk]');
const {data,parent,workflow,offers,credits,protect}=JSON.parse(root.dataset.playerDesk);
const path=root.dataset.project+'/levels',el=k=>root.querySelector('[data-pd-'+k+']');
const canvas=root.querySelector('[data-ac-canvas]'),name=el('name'),edit=el('edit');
const choices=[...root.querySelectorAll('[data-pd-choice]')];
const shots=[...root.querySelectorAll('[data-pd-shot]')];
const slider=el('frame'),clock=el('time'),sequence=el('sequence');
const draw=renderer(),layer=surface(720,720);
const order=Object.keys(actionNames),indices={idle:3,run:0,jump:2,fall:2};
const advice={
  idle:'Watch the eyes before the first input. Can you tell what the character wants?',
  run:'Check the feet as the cycle repeats. A quick stride takes fewer frames, even at the same travel speed.',
  jump:'Scrub from push-off to the last pose. The player should read as rising even without the floor moving.',
  fall:'Compare the last pose with the jump. On a phone, the arms and legs should still show which way the character is moving.'
};
let clips,key='idle',tick=0,frameId,origin,playing=false,all=false,active=null;
let leaving=false,busy=false,pending=null;
const team=directTeam({root,data,saved:credits,offers,refresh});
if(protect.length)team.restore?.(credits,protect);
const state=()=>JSON.stringify({name:name.value,data,workflow,parent,sources:team.selected()});
const initial=state();
const changed=()=>state()!==initial;
function status(){
  const dirty=changed();
  el('links').hidden=!edit||dirty;
  el('save').disabled=!!edit&&!dirty;
  el('status').textContent=dirty?'Unsaved directions':edit?'Four actions saved privately':'Private preview · Save to edit or play';
}
function thumbnail(button){
  const id=button.dataset.pdShot;
  const thumb=button.querySelector('canvas'),g=thumb.getContext('2d');
  draw(layer,clips[id],indices[id]);
  paintStage(g,thumb.width,thumb.height,layer,id,0,data.palette,true);
}
function render(){
  const clip=clips[key],{frames,poses}=exposures(clip);
  tick=Math.min(frames-1,Math.max(0,tick));
  const i=poses.findIndex(row=>row.end>tick);
  if(active!==key+':'+i){
    draw(layer,clip,i);
    active=key+':'+i;
  }
  paintStage(canvas.getContext('2d'),canvas.width,canvas.height,layer,key,tick,data.palette,false);
  clock.textContent=(tick+1)+' / '+frames+' · 24 fps';
  slider.max=frames;slider.value=tick+1;
  slider.setAttribute('aria-valuetext',actionNames[key]+', frame '+(tick+1)+' of '+frames);
}
function focusShot(id){
  key=id;tick=0;
  for(const b of shots)b.setAttribute('aria-pressed',String(b.dataset.pdShot===key));
  el('tip').textContent=advice[key];
  if(edit){
    edit.href=root.dataset.project+'/cels/'+JSON.parse(edit.dataset.pdEdit)[key];
    edit.textContent='Edit '+actionNames[key].toLowerCase()+' in Cel Studio →';
  }
}
function stop(){
  cancelAnimationFrame(frameId);playing=false;all=false;
  el('play').textContent='Play';sequence.setAttribute('aria-pressed','false');sequence.textContent='Watch all four';
}
function advance(now){
  if(!playing||document.hidden){stop();return;}
  const at=Math.floor((now-origin)*.024);
  let left=at;
  if(all){
    const id=order.find(move=>{
      const count=exposures(clips[move]).frames;
      if(left<count)return true;
      left-=count;
      return false;
    });
    if(!id){tick=exposures(clips[key]).frames-1;stop();render();return;}
    if(id!==key)focusShot(id);
  }else left%=exposures(clips[key]).frames;
  if(left!==tick||active?.split(':')[0]!==key){tick=left;render();}
  frameId=requestAnimationFrame(advance);
}
function play(sequenceMode){
  if(playing&&sequenceMode===all){stop();return;}
  stop();playing=true;all=sequenceMode;
  if(all){focusShot(order[0]);render();sequence.textContent='Stop sequence';}
  origin=performance.now()-tick/.024;
  sequence.setAttribute('aria-pressed',String(all));
  el('play').textContent=all?'Loop this action':'Pause';
  frameId=requestAnimationFrame(advance);
}
function refresh(){
  stop();active=null;
  for(const control of choices)control.value=data[control.dataset.pdChoice];
  clips=drawPlayerActions(data,'Preview');
  for(const item of shots)thumbnail(item);
  focusShot(key);tick=exposures(clips[key]).poses[indices[key]].start;
  render();status();
}
for(const item of shots)item.onclick=()=>{
  stop();focusShot(item.dataset.pdShot);tick=exposures(clips[key]).poses[indices[key]].start;render();
};
for(const field of choices)field.onchange=()=>{
  const control=field.dataset.pdChoice;
  data[control]=field.value;
  key=({gesture:'idle',stride:'run',takeoff:'jump',descent:'fall'})[control]??key;
  team.changed();refresh();
};
if(el('group'))el('group').onclick=()=>{
  root.querySelector('[data-ac-group]').click();
  const detail=root.querySelector('[data-ac-team]');
  detail.open=true;
};
name.oninput=status;
slider.oninput=()=>{stop();tick=Number(slider.value)-1;render();};
el('play').onclick=()=>play(false);sequence.onclick=()=>play(true);
canvas.onkeydown=e=>{
  if(['ArrowLeft','ArrowRight','Space'].includes(e.code)){
    e.preventDefault();
    if(e.code==='Space'){if(!e.repeat)play(false);return;}
    stop();tick+=e.code==='ArrowRight'?1:-1;render();
  }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted&&busy)location.reload();});
window.addEventListener('beforeunload',event=>{
  if(!leaving&&(busy||changed())){event.preventDefault();event.returnValue=true;}
});
async function request(query,body){
  const response=await fetch(path+query,{redirect:'error',headers:{accept:'application/json'},
    ...(body&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})})});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Reopen the player.');
  return result;
}
el('save').onclick=async()=>{
  if(busy)return;
  const draft=state();
  if(pending?.draft!==draft)pending={id:crypto.randomUUID(),draft};
  busy=true;root.inert=true;stop();
  el('error').textContent='';el('status').textContent='Saving four editable actions…';
  try{
    const result=await request('?designer=new',{id:pending.id,...JSON.parse(draft)});
    if(result?.id!==pending.id)throw new Error('The save receipt did not match. Keep this draft and try again.');
    leaving=true;location.assign(path+'?designer='+result.id);
  }catch(error){
    busy=false;root.inert=false;status();el('error').textContent=error.message;
    el('save').focus();
  }
};
const more=el('more');
if(more)more.onclick=async()=>{
  more.disabled=true;
  try{
    const batch=await request('?morePlayers='+more.dataset.pdMore);
    for(const item of batch.rows){
      const a=document.createElement('a'),li=document.createElement('li');
      a.href=path+'?designer='+item.id;a.textContent=item.name;li.append(a);el('history').append(li);
    }
    if(batch.before)more.dataset.pdMore=batch.before;
    else more.hidden=true;
  }catch(error){el('error').textContent=error.message;}
  finally{more.disabled=false;}
};
refresh();root.inert=false;
