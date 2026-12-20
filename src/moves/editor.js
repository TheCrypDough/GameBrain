import { newMove, readMove, insertKey, poseAt, retime, shapes, presets } from './path.mjs';
import { frameView,stage } from './stage.mjs';

const room=document.querySelector('[data-camera-editor]');
const $=selector=>room.querySelector(selector);
const all=selector=>[...room.querySelectorAll(selector)];
const form=$('#cm-save'),spec=form.elements.spec;
const original=readMove(JSON.parse(spec.value)),previous=JSON.parse(room.dataset.prior);
const saved=$('[data-status]').textContent;
const version=Number(saved.match(/v(\d+)$/u)?.[1]||0);
const preview=$('#move-preview'),ctx=preview.getContext('2d',{alpha:false});
const scrub=$('[data-scrub]'),meter=$('[data-frame]'),keys=$('.cm-keys');
const history=[],future=[];
let move=original,world=stage(move),frame=Number(room.dataset.at),view='lens',playing=0;
const crew=$('[data-camera-question]');
const firstWorld=world,oldWorld=previous&&stage(previous);
const label=$('[name=title]');
const text0=[label.value,form.elements.notes.value];
const status=(text,error=false)=>{
  $('[data-status]').textContent=text;
  $('[data-status]').toggleAttribute('data-error',error);
};
const edited=()=>JSON.stringify(move)!==JSON.stringify(original);
function dirty(){
  const modified=edited()||label.value!==text0[0]||form.elements.notes.value!==text0[1];
  if(crew)crew.hidden=modified;
  status(modified?
    'Unsaved changes · Exports keep the saved version.':saved);
}
function writeBox(key,name,el,value) {
  if(document.activeElement!==el||el.value!==String(value)) el.value=value;
  el.disabled=!key;
}
function controls() {
  const index=move.keys.findIndex(k=>k.frame===frame);
  const key=move.keys[index];
  const sampled=key||poseAt(move,frame);
  $('[data-key-name]').textContent=key?'Key '+(index+1)+' of '+move.keys.length:'Add a key to edit this frame';
  const lens=$('[data-key=lens]'),position=$('[data-key=frame]');
  writeBox(key,'lens',lens,sampled.lens);
  writeBox(key&&index>0&&(move.loop||index<move.keys.length-1),'frame',position,frame);
  position.max=move.frames-1;
  const curve=$('[data-field=curve]');
  curve.value=(key||move.keys.findLast(k=>k.frame<=frame)).curve;
  curve.disabled=!key||!move.loop&&index===move.keys.length-1;
  for(const el of all('[data-vector]'))writeBox(key,el.dataset.vector,el,sampled[el.dataset.vector][el.dataset.axis]);
  $('[data-insert]').disabled=!!key||move.keys.length===16;
  $('[data-delete]').disabled=position.disabled||move.keys.length<=(move.loop?3:2);
  for(const el of keys.children) {
    if(Number(el.dataset.jump)===frame) el.setAttribute('aria-current','true');
    else el.removeAttribute('aria-current');
  }
}

function fit(x,y,w,h,spec){
  const [a,b]=shapes[spec.shape],ratio=a/b;
  const width=Math.max(1,Math.round(Math.min(w,h*ratio))),height=Math.max(1,Math.round(Math.min(h,w/ratio)));
  return {x:Math.round(x+(w-width)/2),y:Math.round(y+(h-height)/2),width,height};
}
function picture(spec,set,n,box){
  const {width,height,x,y}=box;
  const shot=frameView(set,poseAt(spec,n),width,height);
  ctx.putImageData(new ImageData(shot.pixels,width,height),x,y);
  return spec.actor==='none'?'No stand-in':!shot.visible?'Subject hidden':
    'Subject '+(100*shot.visible/(width*height)).toFixed(1)+'%';
}

let map;
const colours={eye:'#f3bf67',aim:'#b6c8f9',subject:'#8ce1bd'};
function overhead(w,h) {
  const pose=poseAt(move,frame);
  if(!drag) {
    const points=move.keys.flatMap(k=>[k.eye,k.aim,k.subject]);
    const bounds=d=>[Math.min(-2,...points.map(p=>p[d])),Math.max(2,...points.map(p=>p[d]))];
    const [u,v]=bounds(0),[a,b]=bounds(1);
    const scale=Math.min((w-114)/(v-u),(h-110)/(b-a));
    map={scale,ox:w*.5-(u+v)*scale*.5,oy:h*.5+(a+b)*scale*.5};
  }
  const {scale,ox,oy}=map;
  const pix=([x,y])=>[x*scale+ox,oy-y*scale];
  function line(points,colour,size){
    ctx.beginPath();
    for(const p of points)ctx.lineTo(...pix(p));
    ctx.lineWidth=size;ctx.strokeStyle=colour;ctx.stroke();
  }
  ctx.fillStyle='#111c21';ctx.fillRect(0,0,w,h);
  const step=scale<10?5:1;
  for(let i=-65;i<=65;i+=step){
    line([[i,-65],[i,65]],i===0?'#405454':'#1c3035',1);
    line([[-65,i],[65,i]],i===0?'#405454':'#1c3035',1);
  }
  const samples=Array.from({length:101},(_,i)=>poseAt(move,i*(move.loop?move.frames:move.frames-1)/100));
  line(samples.map(p=>p.subject),'#467964',3);
  line(samples.map(p=>p.eye),'#bc995a',3);
  line([pose.eye,pose.aim],'#d9e2ed',1.7);
  for(const k of move.keys) {
    ctx.beginPath();ctx.arc(...pix(k.eye),5,0,Math.PI*2);ctx.fillStyle='#f3bf67';ctx.fill();
  }
  const joint=Math.hypot(pose.aim[0]-pose.subject[0],pose.aim[1]-pose.subject[1])*scale<32;
  for(const [name,text] of [['subject','Subject'],['aim','Aim'],['eye','Camera']]){
    const [x,y]=pix(pose[name]);
    ctx.strokeStyle=ctx.fillStyle=colours[name];
    ctx.beginPath();ctx.arc(x,y,joint&&name==='subject'?16:9,0,Math.PI*2);
    if(joint&&name==='subject'){ctx.lineWidth=3;ctx.stroke()}else ctx.fill();
    ctx.font='600 18px system-ui';ctx.textAlign='center';
    ctx.fillText(text,x,y+(name==='subject'?37:-22));
  }
}
function paint(){
  const at=poseAt(move,frame);
  const comparing=view==='compare',top=view==='over';
  const phone=matchMedia('(max-width:600px)').matches;
  const w=phone?640:896,h=top?Math.round(w*.6):comparing?phone?720:324:
    Math.round(w*Math.max(.46,Math.min(1.25,shapes[move.shape][1]/shapes[move.shape][0])));
  if(preview.width!==w||preview.height!==h){preview.width=w;preview.height=h}
  ctx.fillStyle='#080a0b';ctx.fillRect(0,0,w,h);
  preview.toggleAttribute('data-over',top);
  $('.cm-captions').hidden=!comparing;
  $('.cm-captions').classList.toggle('cm-vertical',phone);
  let text;
  if(top){
    overhead(w,h);
    text=move.keys.some(k=>k.frame===frame)?'Drag a marker or enter its position below.':'Add a key to move these markers.';
  } else if(comparing){
    const earlier=previous&&!edited();
    const a=earlier?previous:original;
    const n=Math.min(a.frames-1,Math.round(frame*a.fps/move.fps));
    const halfW=phone?w:w/2-1,halfH=phone?h/2-1:h;
    const left=picture(a,earlier?oldWorld:firstWorld,n,fit(0,0,halfW,halfH,a));
    const right=picture(move,world,frame,fit(phone?0:w/2+1,phone?h/2+1:0,halfW,halfH,move));
    $('[data-a]').textContent=(version?'v'+(earlier?version-1:version):'Start')+' · '+n;
    $('[data-b]').textContent=(earlier?'v'+version:'Draft')+' · '+frame;
    text=left+' / '+right+(frame/a.fps>0&&(frame/move.fps)>(a.frames-1)/a.fps?' · Earlier take held':' · Same time');
  }else text=picture(move,world,frame,fit(0,0,w,h,move))+' · '+(move.loop?'Loop':'One pass');
  $('[data-monitor]').textContent=Number(at.lens.toFixed(1))+' mm · '+move.fps+' fps';
  $('[data-readout]').textContent=text;
  $('[data-count]').textContent='of '+(move.frames-1)+' · '+(frame/move.fps).toFixed(2)+' s';
  scrub.value=meter.value=frame;
  if(crew&&!crew.hidden){
    const url=new URL(crew.href);
    url.searchParams.set('frame',frame);
    crew.href=url.href;crew.textContent='Review frame '+frame+' with the crew';
  }
  if(!playing)controls();
}
function refresh(){
  for(const el of all('[data-field]:not([data-field=curve])'))el.value=move[el.dataset.field];
  $('[data-loop]').checked=move.loop;
  $('[data-undo]').disabled=!history.length;
  $('[data-redo]').disabled=!future.length;
  scrub.max=meter.max=move.frames-1;
  keys.replaceChildren(...move.keys.map(k=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=k.frame;button.dataset.jump=k.frame;
    button.setAttribute('aria-label','Key at frame '+k.frame);
    return button;
  }));
  $('[data-tip]').textContent=presets[move.preset][1];
  spec.value=JSON.stringify(move);
  dirty();paint();
}
function stop(){
  if(playing){cancelAnimationFrame(playing);playing=0;$('[data-play]').textContent='Play';controls()}
}
function seek(n) {
  stop();
  frame=Math.min(move.frames-1,Math.max(0,Math.round(Number.isFinite(n)?n:frame)));
  paint();
}
function play() {
  if(playing)return stop();
  if(frame>=move.frames-1)frame=0;
  const start=performance.now()-frame*1000/move.fps;
  function tick(t) {
    const next=Math.floor((t-start)*move.fps/1000);
    if(next>=move.frames&&!move.loop)return seek(move.frames-1);
    if(next>=0&&next%move.frames!==frame){frame=next%move.frames;paint()}
    playing=requestAnimationFrame(tick);
  }
  $('[data-play]').textContent='Pause';playing=requestAnimationFrame(tick);
}
const remember=()=>({move,frame,title:label.value});
function restore(state){
  move=state.move;frame=state.frame;label.value=state.title;
  world=stage(move);refresh();
}
function change(fn){
  stop();
  const before=remember();
  try{
    const next=fn(structuredClone(move));
    const updated=readMove(next);
    history.push(before);
    if(history.length>60)history.shift();
    future.length=0;
    restore({move:updated,frame,title:label.value});
  } catch(e) {
    restore(before);
    status(e.message,true);
    $('[data-readout]').textContent=e.message;
  }
}
function editKey(spec,update){
  const key=spec.keys.find(k=>k.frame===frame);
  if(!key) throw Error('Add a key at this frame first.');
  update(key);
  return spec;
}
function changeLength(spec,count,fps) {
  const next=retime(spec,count,fps);
  frame=Math.min(count-1,Math.round(frame*(count-(spec.loop?0:1))/(spec.frames-(spec.loop?0:1))));
  return next;
}
function setting(spec,el){
  const field=el.dataset.field;
  if(field==='preset'){
    const fresh=newMove(el.value);
    if(label.value===presets[spec.preset][0])label.value=presets[el.value][0];
    frame=0;
    return {...fresh,place:spec.place,shape:spec.shape};
  }
  if(field==='frames')return changeLength(spec,el.valueAsNumber,spec.fps);
  if(field==='fps')return changeLength(spec,Math.round(spec.frames*Number(el.value)/spec.fps),Number(el.value));
  if(field==='curve')return editKey(spec,key=>key.curve=el.value);
  spec[field]=el.value;
  return spec;
}

for(const el of all('[data-field]'))el.onchange=()=>change(spec=>setting(spec,el));
for(const el of all('[data-key],[data-vector]'))el.onchange=()=>change(spec=>editKey(spec,key=>{
  if(el.dataset.vector)key[el.dataset.vector][el.dataset.axis]=el.valueAsNumber;
  else {
    key[el.dataset.key]=el.valueAsNumber;
    if(el.dataset.key==='frame')frame=key.frame;
  }
}));
$('[data-loop]').onchange=e=>change(spec=>{
  const key=spec.keys.at(-1);
  if(e.target.checked){
    if(spec.keys.length<3)throw Error('Add a third key before looping.');
    const end=Math.round(spec.frames*(spec.keys.length-1)/spec.keys.length);
    const scaled=spec.keys.map(k=>Math.round(k.frame*end/(spec.frames-1)));
    for(let i=0;i<spec.keys.length;i++)spec.keys[i].frame=scaled[i];
  }else key.frame=spec.frames-1;
  frame=0;spec.loop=e.target.checked;
  return spec;
});
$('[data-insert]').onclick=()=>change(spec=>insertKey(spec,frame));
$('[data-delete]').onclick=()=>change(spec=>{
  const i=spec.keys.findIndex(k=>k.frame===frame);
  spec.keys.splice(i,1);frame=spec.keys[i-1].frame;
  return spec;
});
for(const [selector,from,to] of [['[data-undo]',history,future],['[data-redo]',future,history]])$(selector).onclick=()=>{
  stop();if(!from.length)return;to.push(remember());restore(from.pop());
};
scrub.oninput=()=>seek(scrub.valueAsNumber);
meter.onchange=()=>seek(meter.valueAsNumber);
keys.onclick=e=>{if(e.target.dataset.jump)seek(Number(e.target.dataset.jump))};
for(const el of all('[data-step]'))el.onclick=()=>seek(frame+Number(el.dataset.step));
$('[data-play]').onclick=play;
for(const el of all('[data-view]'))el.onclick=()=>{
  stop();view=el.dataset.view;
  for(const tab of all('[data-view]'))tab.setAttribute('aria-pressed',tab===el);
  paint();
};
form.oninput=dirty;
form.onsubmit=e=>{
  stop();
  if(e.submitter?.hasAttribute('data-copy'))form.elements.parent.value='';
  spec.value=JSON.stringify(move);
};
for(const el of all('input,select,textarea'))el.addEventListener('focus',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('resize',()=>{if(!playing) paint()});

let drag=null;
function pointer(e) {
  const bounds=preview.getBoundingClientRect();
  const scale=Math.min(bounds.width/preview.width,bounds.height/preview.height);
  const x=preview.width/2+(e.clientX-bounds.left-bounds.width/2)/scale;
  const y=preview.height/2+(e.clientY-bounds.top-bounds.height/2)/scale;
  return [(x-map.ox)/map.scale,(map.oy-y)/map.scale];
}
preview.onpointerdown=e=>{
  if(view!=='over'||drag||e.button!==0)return;
  stop();
  const key=move.keys.find(k=>k.frame===frame);
  if(!key)return;
  const [x,y]=pointer(e);
  const distance=name=>Math.hypot(x-key[name][0],y-key[name][1])*map.scale;
  const fields=['eye','aim','subject'].sort((a,b)=>distance(a)-distance(b));
  if(distance(fields[0])>30)return;
  const target=distance('subject')===distance('aim')&&distance('aim')>11&&fields[0]==='aim'?'subject':fields[0];
  drag={id:e.pointerId,target,source:move};
  preview.setPointerCapture(e.pointerId);
};
preview.onpointermove=e=>{
  if(e.pointerId!==drag?.id)return;
  const [x,y]=pointer(e).map(n=>Math.max(-60,Math.min(60,Math.round(n*100)/100)));
  move=editKey(structuredClone(drag.source),key=>key[drag.target]=[x,y,key[drag.target][2]]);
  paint();
};
preview.onpointerup=preview.onpointercancel=preview.onlostpointercapture=e=>{
  if(e.pointerId!==drag?.id)return;
  const next=move;
  move=drag.source;drag=null;
  if(e.type==='pointerup'&&move!==next)change(()=>next);
  else paint();
};
if(location.hash==='#shelf')$('#shelf').open=true;
const generate=$('[data-export]');
if(generate)generate.onsubmit=()=>{
  stop();generate.querySelector('button').disabled=true;
  generate.querySelector('[role=status]').textContent='Preparing saved files on this host…';
};
window.addEventListener('pageshow',()=>{
  if(generate){generate.querySelector('button').disabled=false;generate.querySelector('[role=status]').textContent=''}
});
window.addEventListener('hashchange',()=>{if(location.hash==='#shelf')$('#shelf').open=true});
refresh();
