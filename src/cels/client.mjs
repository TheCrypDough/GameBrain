import {offerSettings} from '../workspace/guide-settings.mjs';
import {readClip,newClip,exposures,reframe,formats} from './model.mjs';
import {firstAction} from './study.mjs';
import {renderer,setSize} from './paint.mjs';
import {drawingPad,putMarks,marksAt} from './draw.mjs';
import {projectPanel} from './project.mjs';
import {timeline} from './timeline.mjs';

const root=document.querySelector('[data-cels]');
const info=JSON.parse(root.dataset.cels);
const get=key=>root.querySelector(`[data-cel="${key}"]`);
const pad=get('pad'),draw=renderer();
const notice=text=>{get('notice').textContent=text;get('notice').toggleAttribute('data-alert',!/^Drawing [0-9]+ · /u.test(text));};
let clip=info.saved?.clip??(info.study?firstAction(info.study):newClip()),clock=exposures(clip);
let index=0,time=0,running=false,raf;
let layer='ink',tool='pen';
const view={paper:true,ghost:!info.study,guides:false,hidden:new Set()};
get('ghost').setAttribute('aria-pressed',String(view.ghost));
const undo=[],redo=[];
const state=()=>({clip,clock,index,time,running});
offerSettings(root,()=>[
  ['Animation',clip.poses.length+(clip.poses.length===1?' drawing, ':' drawings, ')+clock.frames+(clock.frames===1?' frame at ':' frames at ')+clip.fps+' fps'],
  ['Drawing '+(index+1),'Hold '+clip.poses[index].hold+(clip.poses[index].hold===1?' frame':' frames')+', starts on frame '+(clock.poses[index].start+1)],
  ['Canvas',formats[clip.size].join(' × ')+(clip.transparent?', transparent':', paper '+clip.paper)]
]);
const onDesk=projectPanel({root,get,info,state,apply,importClip,notice,stop,seek,drawing:()=>padInput.active()});
const strip=timeline({get,state,seek,apply,notice,stop,play});
const padInput=drawingPad(pad,{get(){
  stop();
  return {index,clip,layer,tool,hidden:view.hidden,color:get('color').value,width:Number(get('width').value)};
},notice,apply,preview,refresh:()=>preview()});

get('focus').setAttribute('aria-pressed','false');
get('focus').onclick=function(){
  const active=root.classList.toggle('ce-focus');
  this.setAttribute('aria-pressed',active);
  this.title=active?'Restore navigation':'Focus on the desk';
  window.scrollTo(0,0);
};

function preview(drawing=clip){
  draw(pad,drawing,index,running?{paper:true,hidden:view.hidden}:view);
}
function seek(at){
  padInput.cancel();
  time=at;onDesk.frameChange();
  const next=clock.poses.find(row=>row.end>time).index;
  const changed=next!==index;
  index=next;
  if(changed){preview();if(!running)onDesk.previewPlace();}
  strip.update();
}
function stop(){
  padInput.cancel();
  if(!running)return;
  cancelAnimationFrame(raf);
  running=false;preview();onDesk.previewPlace();strip.update();
}
function play(){
  if(running)return stop();
  padInput.cancel();
  if(time===clock.frames-1)seek(0);
  running=true;
  const start=performance.now(),from=time;
  preview();strip.update();
  function tick(now){
    const next=from+Math.floor(Math.max(0,now-start)*clip.fps/1000);
    if(!get('loop').checked&&next>=clock.frames){seek(clock.frames-1);stop();return;}
    if(next%clock.frames!==time)seek(next%clock.frames);
    raf=requestAnimationFrame(tick);
  }
  raf=requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
function show(next,i){
  clip=next;index=i;clock=exposures(clip);time=clock.poses[i].start;
  setSize(pad,clip.size);
  strip.set('fps',clip.fps);strip.set('name',clip.name);
  get('size').value=clip.size;get('paper').value=clip.paper;
  get('transparent').checked=clip.transparent;
  get('undo').disabled=!undo.length;get('redo').disabled=!redo.length;
  preview();strip.update();onDesk.update();
}
function apply(next,i=index){
  stop();
  try{readClip(next);}
  catch(error){notice(error.message);show(clip,index);return;}
  undo.push({clip,index});
  if(undo.length>60)undo.shift();
  redo.length=0;
  notice('Drawing '+(i+1)+' · '+(layer==='back'?'Backdrop changes every pose.':'Changes stay in this action until you save.'));
  show(next,i);
}
function recall(from,to){
  stop();
  if(!from.length)return;
  const prior=from.pop();
  to.push({clip,index});
  show(prior.clip,prior.index);
  notice(from===undo?'Undid the last edit.':'Restored the edit.');
}
function importClip(file){
  stop();undo.length=redo.length=0;
  clearReference();
  show(file,0);
}
get('undo').onclick=()=>recall(undo,redo);
get('redo').onclick=()=>recall(redo,undo);
for(const k of ['paper','transparent','name','fps','size'])get(k).onchange=function(){
  const value=k==='transparent'?this.checked:k==='fps'?Number(this.value):this.value;
  if(value!==clip[k])apply(k==='size'?reframe(clip,value):{...clip,[k]:value});
};
root.addEventListener('focusin',event=>{
  if(event.target.matches('input,select,textarea')&&event.target!==get('seek'))stop();
});
get('clear').onclick=()=>{
  if(!marksAt(clip,index,layer).length)return notice('This layer is already clear.');
  apply(putMarks(clip,index,layer,[]));
};
for(const btn of root.querySelectorAll('[data-tool]'))btn.onclick=()=>{
  stop();
  tool=btn.dataset.tool;
  for(const b of root.querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',b===btn);
  get('brush').textContent=btn.title.split(' (')[0];
  pad.dataset.mode=tool;
  if(tool==='move')notice('Drag anywhere to shift the active layer. Duplicate first to keep its starting position.');
};
for(const btn of root.querySelectorAll('[data-layer]'))btn.onclick=()=>{
  stop();layer=btn.dataset.layer;
  for(const b of root.querySelectorAll('[data-layer]'))b.setAttribute('aria-pressed',b===btn);
  notice(layer==='back'?'Backdrop is shared across every drawing.':'Editing the '+btn.firstChild.textContent.toLowerCase()+' layer of this drawing.');
};
for(const box of root.querySelectorAll('[data-visible]'))box.onchange=()=>{
  stop();
  view.hidden[box.checked?'delete':'add'](box.dataset.visible);
  preview();
};
for(const [k,prop] of [['ghost','ghost'],['grid','guides']])get(k).onclick=function(){
  stop();view[prop]=!view[prop];this.setAttribute('aria-pressed',view[prop]);preview();
};
get('width').oninput=()=>{get('widthText').textContent=get('width').value+' px';};
get('width').oninput();
for(const chip of root.querySelectorAll('[data-color]')){
  const ctx=chip.firstChild.getContext('2d');
  ctx.fillStyle=chip.dataset.color;ctx.fillRect(0,0,40,40);
  chip.onclick=()=>{get('color').value=chip.dataset.color;};
}

let trace=0;
function clearReference(){
  trace++;
  view.reference?.close();
  delete view.reference;
  get('trace').value='';
}
get('trace').onchange=async function(){
  const file=this.files[0],serial=++trace;
  if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){
    this.value='';return notice('Choose a PNG, JPEG or WebP reference under 8 MB.');
  }
  try{
    const image=await createImageBitmap(file,{resizeWidth:1280});
    if(trace!==serial||image.height>4096){
      image.close();
      if(trace===serial)notice('Choose a less vertical reference.');
      return;
    }
    view.reference?.close();view.reference=image;preview();
  }catch{notice('Choose an image this browser can open.');}
};
get('forget').onclick=()=>{clearReference();preview();};
root.addEventListener('keydown',event=>{
  if(event.key==='Escape'){if(!padInput.active()&&!running&&root.classList.contains('ce-focus'))get('focus').click();stop();return;}
  if(onDesk.locked()||padInput.active()||event.altKey||event.target.matches('input,textarea,select'))return;
  const key=event.key.toLowerCase();
  if(event.metaKey||event.ctrlKey){
    if(key!=='z'&&key!=='y'&&key!=='s')return;
    event.preventDefault();get(key==='s'?'save':event.shiftKey||key==='y'?'redo':'undo').click();
    return;
  }
  if(key===' '&&event.target===pad){event.preventDefault();play();}
  if(key==='arrowleft'||key==='arrowright'){event.preventDefault();strip.jump(key==='arrowright'?1:-1);}
  if(key==='['||key===']'){
    get('width').value=Number(get('width').value)+(key===']'?2:-2);get('width').oninput();
  }
  const match={b:'pen',e:'eraser',v:'move',l:'line'}[key];
  if(match)root.querySelector(`[data-tool="${match}"]`).click();
});
show(clip,index);
if(info.study)notice('Editable stand-in · Play to check the motion. Select a drawing to change its lines or hold.');
if(info.saved)notice(info.saved.latest!==info.saved.id?'Earlier version. Your next save makes a separate action.':'Saved action · draw to continue this version.');
if(info.crew?.suggestions[0]?.pair)notice('Try the team performance to see both actors. Crew notes lists completed takes.');
else if(info.crew?.suggestions.length)notice('Cel Animator proposed timing. Open Crew notes to review the sheet before adding poses.');

const variation=root.querySelector('[data-try-change]');
if(variation){
  const {key,index:i,value}=JSON.parse(variation.dataset.tryChange);
  if(key==='hold'){
    const poses=clip.poses.map((pose,j)=>i===j?{...pose,hold:value}:pose);
    apply({...clip,poses},i);
  }else apply({...clip,[key]:value});
  notice('Trying one setting from Before. Play to check it or use Undo to return.');
}
