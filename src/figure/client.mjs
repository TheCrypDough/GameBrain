import {requestPose} from './pose-crew-client.mjs';
import {appliedSettings,canDirect,applyPose} from './pose-focus.mjs';
import {editPoses} from './pose-client.mjs';
import {comparisons} from './study-client.mjs';
import {directTeam} from './crew-client.mjs';
import {fittingSheet} from './fitting-sheet.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';
import {readFigure,timing,moves,draped,bodies,suits,weaves,lights,faces} from './recipe.mjs';

const root=document.querySelector('[data-performance]');
const $=key=>root.querySelector('[data-ac-'+key+']');
const control=key=>root.querySelector('[data-actor="'+key+'"]');
const {data,design,workflow,previous,credits,offers,canFit,source,reference,focus}=JSON.parse(root.dataset.performance);
const {studio}=root.dataset;
const original=structuredClone(data);
const baseTake=reference??original;
offerSettings(root,()=>[
  ['Performance',bodies[data.body][0]+', '+moves[data.motion][0]+', '+faces[data.face]],
  ['Pose keys',(data.poses?.[data.motion]?.keys.length??0)+' set in this action'],
  ['Timing',timing(data).frames+' frames at 24 fps, tempo '+data.tempo+'%, intensity '+data.power+'%'],
  ['Costume',suits[data.suit]+(draped(data.suit)?', '+weaves[data.weave]+', crosswind '+data.breeze+'%':'')],
  ['Wardrobe colors',[data.fabric,data.trim,data.pants].join(' ')],
  ['Light',lights[data.light]]
]);
let pair,onPair=false,makeViewer,other,referenceTime;
function fitReference(){
  if(!onPair||!pair)return;
  other=structuredClone(baseTake);
  if($('sync').checked){
    for(const key of ['motion','power','travel','tempo','face','light'])other[key]=data[key];
    if(data.poses)other.poses=structuredClone(data.poses);
    else delete other.poses;
  }
  pair.build(other);
  referenceTime=timing(other).seconds;
  $('left').dataset.acLeft=camera.ink?'ink':other.light;
}
function hidePair(){
  onPair=false;
  $('stage').classList.remove('ac-split');
  $('left').hidden=$('right').hidden=$('pair').hidden=true;
  $('compare-take').setAttribute('aria-pressed','false');
}
$('compare-take').onclick=()=>{
  if(!stage)return;
  if(onPair){hidePair();show();return;}
  try{
    pair??=makeViewer($('reference'));
    onPair=true;fitReference();
    $('stage').classList.add('ac-split');
    $('left').hidden=$('right').hidden=$('pair').hidden=false;
    $('compare-take').setAttribute('aria-pressed','true');
    show();
  }catch{
    hidePair();show();issue(new Error('A second 3D view is unavailable. Close another preview and retry.'));
  }
};
$('sync').onchange=()=>{fitReference();show();};
if($('choose'))$('choose').onclick=()=>{
  const tab=root.querySelector('[data-ac-tab="history"]');
  tab.click();
  const target=$('list').querySelector('[data-ac-use]');
  target?.focus();target?.scrollIntoView({block:'center'});
};
const camera={yaw:24,pitch:6,zoom:1,guides:true,ink:false};
const canvas=$('canvas'),slider=$('time');
let clock=timing(data),index=0,stage,playing=false,frame,drag,dirty=false,saving=false,pending;
const travel=()=>!!clock.stride;
const status=text=>{$('status').textContent=text;};
const issue=error=>{$('error').textContent=error?.message||'';};
const ask=requestPose({root,data,studio,previous,request,stop,now:()=>index});
function describe(key,value){
  if(key.startsWith('pose.'))return value===undefined?'No key':String(value);
  if(key==='travel')return value?'Forward':'In place';
  if(key==='motion')return moves[value][0];
  const field=control(key);
  const option=field?.options&&[...field.options].find(node=>node.value===value);
  return option?.textContent??String(value);
}
function usable(item,candidates){
  if(focus)return canDirect(data,focus);
  if(!['weave','breeze'].includes(item.control))return true;
  return draped(candidates.find(row=>row.control==='suit')?.value??data.suit);
}
const team=directTeam({root,data,saved:credits,offers,usable,describe,...(focus&&{
  readControl:key=>appliedSettings(data,focus)[key],
  keepOnOpen:Object.entries(appliedSettings(data,focus))
    .filter(([,value])=>value!==0&&value!=='smooth').map(([key])=>key),
  writeControl:option=>applyPose(data,focus,option),
  blockedReason:'return to the reviewed action'
}),refresh(){
  if(focus){
    stop();poses.discardHistory(focus.motion);
    if(canDirect(data,focus))index=focus.frame;
  }
  for(const field of root.querySelectorAll('[data-actor]')){
    const key=field.dataset.actor;
    if(Object.hasOwn(camera,key))continue;
    const value=key.startsWith('look.')?data.look[key.slice(5)]:data[key];
    if(field.type==='checkbox')field.checked=value;
    else field.value=value;
    readout(field);
  }
  update('crew');
}});
function changed(){
  dirty=team.dirty()||JSON.stringify(data)!==JSON.stringify(original);
  ask.show(dirty);
  if(focus){
    root.querySelector('[data-pt-blocked]').textContent=canDirect(data,focus)?'':
      data.motion!==focus.motion||data.tempo!==focus.tempo?'Restore this action and speed to try settings.':
        'All twelve keys are in use. Remove a key first.';
    root.querySelector('[data-pt-return]').disabled=data.motion!==focus.motion||data.tempo!==focus.tempo;
  }
  status(dirty?'Unsaved changes':previous?'Saved version':'Private draft');
  if(previous)$('film').textContent=dirty?'Film saved take →':'Film shot →';
  if(previous)$('outdoors').textContent=dirty?'Take saved actor outside →':'Play outdoors →';
  if(previous)$('game').textContent=dirty?'Play saved take →':'Play →';
  if(previous)$('sprites').textContent=dirty?'Saved take sprites →':'Sprites →';
  if(previous)$('model').textContent=(dirty?'Saved GLB':'GLB')+' · v'+$('model').dataset.acModel+' ↓';
  if(previous)$('export').textContent=dirty?'The GLB is still the saved version. Save your changes before exporting a new GLB.':
    'The GLB uses the saved actor and motion. Camera, guides and lighting are preview tools.';
}
function readout(input){
  const label=root.querySelector('[data-read="'+input.dataset.actor+'"]');
  if(label)label.textContent=input.value+input.dataset.unit;
}
function display(){
  for(const node of root.querySelectorAll('[data-ac-move]'))node.setAttribute('aria-pressed',node.dataset.acMove===data.motion);
  $('weave').hidden=!draped(data.suit);
  $('static').hidden=draped(data.suit);
  $('tip').textContent=moves[data.motion][2];
  $('mark').textContent=moves[data.motion][0]+'   /   24 fps';
  $('travel').hidden=!travel();
  $('distance').hidden=!travel();
  $('distance').textContent=data.travel?'Forward travel · '+clock.stride.toFixed(2)+' m per cycle.':'In place · move at '+(clock.stride/clock.seconds).toFixed(2)+' m/s in your game.';
  control('power').closest('label').hidden=['greet','still'].includes(data.motion);
  $('duration').textContent=clock.seconds.toFixed(2)+' s · '+clock.frames+' frames';
  $('stage').dataset.acStage=camera.ink?'ink':data.light;
  $('focus').setAttribute('aria-pressed',camera.zoom>1.5);
  $('ink').setAttribute('aria-pressed',camera.ink);
  slider.max=clock.frames;
}
const poses=editPoses({root,data,names:moves,now:()=>({index,frames:clock.frames}),stop,seek,
  refresh:()=>{team.changed();update('poses');}});
function show(){
  ask.show(dirty);
  poses.display();
  slider.value=index+1;
  $('code').textContent=String(index+1).padStart(2,'0')+' / '+clock.frames;
  stage?.draw(data,{...camera,time:index/24});
  if(onPair&&pair){
    $('left').dataset.acLeft=camera.ink?'ink':other.light;
    pair.draw(other,{...camera,time:index/clock.frames*referenceTime});
  }
}
function stop(){
  playing=false;
  cancelAnimationFrame(frame);
  $('play').textContent='Play';
}
function play(){
  if(!stage)return;
  const start=performance.now()-1000*index/24;
  playing=true;
  $('play').textContent='Pause';
  function tick(now){
    if(!playing)return;
    const next=Math.max(0,Math.floor((now-start)*.024))%clock.frames;
    if(next!==index){index=next;show();}
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
}
function update(change,reset=false){
  const resume=playing;
  stop();
  const progress=index/clock.frames;
  clock=timing(data);
  index=reset?0:Math.min(clock.frames-1,Math.round(progress*clock.frames));
  if(['tempo','power','face','motion','travel','weave','breeze','poses'].includes(change))stage?.retime(data);
  else if(change!=='light')stage?.build(data);
  if(onPair)fitReference();
  changed();display();show();
  if(resume)play();
}
function view(options){
  Object.assign(camera,options);
  for(const key of ['zoom','yaw','pitch']){
    const input=control(key);
    input.value=Math.round(camera[key]*(key==='zoom'?100:1));
    readout(input);
  }
  display();show();
}
function seek(n){
  stop();
  index=(n+clock.frames)%clock.frames;
  show();
}

for(const tab of root.querySelectorAll('[data-ac-tab]'))tab.onclick=()=>{
  for(const other of root.querySelectorAll('[data-ac-tab]'))other.setAttribute('aria-pressed',other===tab);
  for(const section of root.querySelectorAll('[data-ac-panel]'))section.hidden=section.id!=='ac-'+tab.dataset.acTab;
  if(tab.dataset.acTab==='poses')poses.open();
};
if(focus){
  if(canDirect(data,focus))index=focus.frame;
  root.querySelector('[data-pt-return]').onclick=()=>{
    seek(focus.frame);
    canvas.focus({preventScroll:true});
    canvas.scrollIntoView({block:'center'});
  };
}
for(const node of root.querySelectorAll('[data-ac-move]'))node.onclick=()=>{
  data.motion=node.dataset.acMove;
  team.changed();
  update('motion',true);
  if(!playing&&!matchMedia('(prefers-reduced-motion: reduce)').matches)play();
};
$('calm').onclick=()=>{
  const input=control('breeze');
  input.value='0';input.dispatchEvent(new Event('input'));
};
for(const input of root.querySelectorAll('[data-actor]')){
  const key=input.dataset.actor;
  input.addEventListener(input.type==='color'?'change':'input',()=>{
    const v=input.type==='checkbox'?input.checked:input.type==='range'?input.valueAsNumber:input.value;
    readout(input);
    if(Object.hasOwn(camera,key)){view({[key]:key==='zoom'?v/100:v});return;}
    if(key.startsWith('look.'))data.look[key.slice(5)]=v;
    else data[key]=v;
    team.changed();
    if(key==='name')changed();
    else update(key);
  });
}
$('reset').onclick=()=>{
  for(const key of ['fabric','trim','pants'])control(key).value=data[key]=original[key];
  team.changed();update();
};
$('reset-view').onclick=()=>view({yaw:24,pitch:6,zoom:1});
$('home').onclick=()=>view({yaw:0,pitch:4,zoom:1});
$('side').onclick=()=>view({yaw:90,pitch:3,zoom:1});
$('focus').onclick=()=>view({zoom:camera.zoom>1.5?1:2.64});
$('ink').onclick=()=>view({ink:!camera.ink});
$('play').onclick=()=>playing?stop():play();
$('sub').onclick=()=>seek(index-1);
$('add').onclick=()=>seek(index+1);
slider.oninput=()=>seek(slider.valueAsNumber-1);
const tilt=value=>Math.max(-18,Math.min(34,value));
const turn=value=>value-360*Math.floor((value+180)/360);
canvas.onpointerdown=event=>{
  if(!event.isPrimary||event.button!==0)return;
  canvas.setPointerCapture(event.pointerId);
  drag={x:event.clientX,y:event.clientY,yaw:camera.yaw,pitch:camera.pitch,id:event.pointerId};
};
canvas.onlostpointercapture=()=>{drag=null;};
canvas.onpointermove=event=>{
  if(!drag||drag.id!==event.pointerId)return;
  view({yaw:turn(drag.yaw+(drag.x-event.clientX)*.57),pitch:tilt(drag.pitch+(event.clientY-drag.y)*.26)});
};
canvas.onkeydown=event=>{
  const arrows={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,4],ArrowDown:[0,-4]};
  const delta=arrows[event.key];
  if(!delta)return;
  event.preventDefault();
  view({yaw:turn(camera.yaw+delta[0]),pitch:tilt(camera.pitch+delta[1])});
};
$('fit').onclick=()=>{
  if(!stage)return;
  stop();issue();
  try{
    const sheet=fittingSheet(stage,canvas,data,index);
    const a=document.createElement('a');
    a.download='gamebrain-fitting-'+(index+1)+'.png';
    a.href=sheet.toDataURL('image/png');
    a.click();
  }catch{issue(new Error('Could not prepare the costume sheet. Check graphics memory.'));}
  finally{show();}
};
comparisons(root,(g,w,h)=>{
  if(!stage||!$('fallback').hidden)return;
  stop();
  try{
    stage.draw(data,{...camera,time:index/24},{w,h});
    g.fillStyle=camera.ink?'#f7f4df':({amber:'#b27f5a',frost:'#526882',graphic:'#91adba'})[data.light]??'#8fa7a5';
    g.fillRect(0,0,w,h);
    g.drawImage(canvas,0,0);
    return [moves[data.motion][0],'f '+(index+1)+'/'+clock.frames,'24 fps',
      faces[data.face],data.look.expression,Math.round(camera.yaw)+'°',Math.round(camera.zoom*100)+'%'+(camera.ink?' silhouette':'')].join(' · ');
  }finally{show();}
});

$('still').onclick=()=>{
  if(!stage)return;
  stop();
  const scale=1600/Math.max(canvas.height,canvas.width*.5);
  const h=Math.round(canvas.height*scale),w=Math.round(canvas.width*scale);
  try{
    stage.draw(data,{...camera,time:index/24},{w:Math.min(3200,w),h},true);
    const link=document.createElement('a');
    link.download='gamebrain-'+data.motion+'-'+(index+1)+'.png';
    link.href=canvas.toDataURL('image/png');
    link.click();
  }catch{issue(new Error('Could not export this frame. Check graphics memory.'));}
  finally{show();}
};

async function request(url,body){
  const response=await fetch(url,{headers:{accept:'application/json'},...(body&&{
    method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})})});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in to Studio in another tab, then retry.');
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Review this take and try again.');
  return result;
}
async function save(fork){
  if(saving||!control('name').reportValidity())return;
  saving=true;
  root.inert=true;
  stop();issue(null);
  try{
    const payload={data:readFigure(data),previous:fork?null:previous,...(source?{fittedFrom:source}:{copyOf:fork?previous:null}),
      workflow,design,sources:team.selected()};
    const key=JSON.stringify(payload);
    if(pending?.key!==key)pending={id:crypto.randomUUID(),key};
    const result=await request(studio,{id:pending.id,...payload});
    if(result?.id!==pending.id)throw new Error('No matching take receipt. Try saving again.');
    dirty=false;
    // Preserve unsent intent on this tab. A save never sends the question.
    ask.carry?.(result.id);
    location.assign(studio+'/'+result.id);
  }catch(error){
    saving=false;root.inert=false;
    issue(error);$('error').scrollIntoView({block:'nearest'});
  }
}
$('save').onclick=()=>save(false);
if($('fork'))$('fork').onclick=()=>save(true);
const more=$('more');
if(more)more.onclick=async()=>{
  more.disabled=true;issue(null);
  try{
    const {rows,before}=await request(studio+'/history/'+more.dataset.acMore);
    for(const row of rows){
      const item=document.createElement('li'),a=document.createElement('a');
      a.textContent=row.name+' · v'+row.version;a.href=studio+'/'+row.id;
      item.append(a);$('list').append(item);
      if(canFit){
        const apply=document.createElement('a');
        apply.className='ac-ref-use';apply.dataset.acUse=row.id;
        apply.href=studio+'?from='+workflow+'&fit='+row.id;
        apply.textContent='Try this actor with the team →';
        item.append(apply);
      }
    }
    if(before)more.dataset.acMore=before;
    else more.hidden=true;
  }catch(error){issue(error);}
  finally{more.disabled=false;}
};

window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true;}});
window.addEventListener('pageshow',event=>{if(event.persisted&&saving)location.reload();});
window.addEventListener('pagehide',event=>{stop();if(!event.persisted){pair?.close();stage?.close();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
ask.restore?.(seek);
display();show();
try{
  const {viewer}=await import('./viewer.mjs');
  makeViewer=viewer;stage=viewer(canvas);
  stage.build(data);
  show();
  $('fallback').hidden=true;
  new ResizeObserver(show).observe(canvas);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();stop();$('fallback').hidden=false;
    $('fallback').textContent='Preview interrupted. Save the settings before reloading.';});
  canvas.addEventListener('webglcontextrestored',()=>{show();$('fallback').hidden=true;});
}catch{
  stage?.close();stage=null;
  $('fallback').textContent='The preview needs WebGL 2. You can still edit, save and export the animated GLB.';
  for(const key of ['play','still','fit','compare-take'])$(key).disabled=true;
}
