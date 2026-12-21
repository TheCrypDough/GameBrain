import { world } from './world.mjs';
import { mapView } from './map.mjs';
import { local } from './geometry.mjs';
import { findItem } from './plan.mjs';
import { follow } from './navigation.mjs';
import { annotations } from './mark-client.mjs';

const root=document.querySelector('[data-compare]');
const $=key=>root.querySelector('[data-'+key+']');
const {source,candidate,job,marks,revision}=JSON.parse($('pair').value);
const canvas=$('diff'),ctx=canvas.getContext('2d');
const frames=follow(source);
const {item,wall}=findItem(source,job.target);
const moved=job.placement;
const focus=moved?{
  center:item.at.map((v,i)=>(v+moved.at[i])/2),
  extent:Math.max(1.5,1.25*(Math.hypot(item.width,item.depth)+Math.hypot(item.at[0]-moved.at[0],item.at[1]-moved.at[1])))
}:{
  center:wall?local(wall,item.center):item.at,
  extent:Math.max(1.5,1.66*Math.max(item.width,item.depth||0,job.width))
};
if(moved&&Number.isInteger(job.focus)){
  $('comparison-angle').value='film';
  $('frame-number').value=String(job.focus+1);
}
let mode='split',pending=false,active=false;
let findEdit=!!moved&&!location.hash;
const scenes=[source,candidate].map(plan=>({plan,canvas:document.createElement('canvas'),
  overhead:document.createElement('canvas'),engine:null}));
const show=[...root.querySelectorAll('[data-show]')];

function dispose(){
  for(const entry of scenes){entry.engine?.dispose();entry.engine=null;}
}
function label(text,right){
  const x=right?canvas.width-17:17,y=18;
  ctx.font='600 '+Math.max(18,canvas.width*.021)+'px system-ui';
  ctx.textBaseline='top';ctx.textAlign=right?'right':'left';
  const w=ctx.measureText(text).width;
  ctx.fillStyle='#0e1923db';ctx.fillRect(right?x-w-7:x-7,y-6,w+14,Math.max(34,canvas.width*.034));
  ctx.fillStyle='#fff2e1';ctx.fillText(text,x,y);
}
function paint(){
  const width=canvas.width,height=canvas.height;
  const x=Math.round(width*Number($('split').value)/100);
  const src=scenes.map(v=>mode==='plan'?v.overhead:v.canvas);
  const single=mode==='before'||mode==='after';
  ctx.clearRect(0,0,width,height);
  ctx.drawImage(src[mode==='after'?1:0],0,0,width,height);
  if(!single){
    ctx.save();ctx.beginPath();ctx.rect(x,0,width-x,height);ctx.clip();
    ctx.drawImage(src[1],0,0,width,height);ctx.restore();
    ctx.fillStyle='#ffda91';ctx.fillRect(x-1,0,2,height);
  }
  const a=moved?'Before':'Before · '+Number(item.width.toFixed(4))+' m';
  const b=moved?'After':'After · '+Number(job.width.toFixed(4))+' m';
  if(single)label(mode==='before'?a:b,false);
  else{
    if(x/width>.32)label(a,false);
    if(x/width<.68)label(b,true);
  }
  markup.overlay();
}
// Find the first comparison split on the changed pixels, including a
// placement near the edge of a held frame. Never move a creator's split.
function splitOnEdit(){
  const c=document.createElement('canvas');
  c.width=192;c.height=108;
  const read=c.getContext('2d',{willReadFrequently:true});
  if(!read)return 50;
  const [a,b]=scenes.map(entry=>{
    read.drawImage(entry.canvas,0,0,c.width,c.height);
    return read.getImageData(0,0,c.width,c.height).data;
  });
  const bins=new Uint16Array(c.width);
  let count=0;
  for(let i=0;i<a.length;i+=4){
    const diff=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
    if(diff>32){bins[i/4%c.width]++;count++;}
  }
  if(count<4)return 50;
  let left=0;
  for(let x=0;x<c.width;x++){
    left+=bins[x];
    if(left*2>=count)return Math.max(3,Math.min(97,Math.round((x+.5)*100/c.width)));
  }
  return 50;
}
function draw(){
  pending=false;
  // One drawing surface preserves the map zoom, aspect and label scale
  // across desktop and phone. CSS alone resizes the preview.
  const width=1280,height=720;
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const angle=$('comparison-angle').value;
  const n=Number($('frame-number').value);
  const film=angle==='film';
  $('comparison-frame').hidden=!film||mode==='plan';
  $('current').textContent='Frame '+n+' of '+frames.length;
  const pose=film?frames[n-1]:angle==='start'?{...source.start,height:1.63,fov:72}:job.camera;
  try{
    for(const entry of scenes){
      const {plan}=entry;
      if(mode==='plan'){
        const map=mapView(entry.overhead);
        map.draw({plan,id:job.target,dots:[],tool:'select',viewport:[width,height],focus});
        continue;
      }
      if(!entry.engine)entry.engine=world(entry.canvas,plan,{...job,highlight:$('tint').checked?job.target:null});
      entry.engine.draw(pose,width,height);
    }
    if(findEdit&&mode==='split')$('split').value=splitOnEdit();
    findEdit=false;
    active=true;paint();markup.painted();
    root.dataset.rendered=mode;
    $('note').textContent=mode==='plan'?'The selected shape is gold on the plan. Move the split to see both versions.':
      'The light, lens and position match. The saved angle is the review view. Use Highlight to find the selected object.';
  }catch(e){
    dispose();
    if(mode!=='plan'){
      markup.pending('Camera unavailable. Only drawings made on the plan can be shown here.');
      change('plan');
      $('note').textContent='WebGL is unavailable. Check both shapes on the plan.';
    }else $('note').textContent='This comparison could not be drawn. '+e.message;
  }
}
function schedule(){if(!pending){pending=true;requestAnimationFrame(draw);}}
function change(next){
  mode=next;active=false;
  for(const b of show)b.setAttribute('aria-pressed',String(mode===b.dataset.show));
  $('divider').hidden=mode==='before'||mode==='after';
  $('comparison-angle').parentElement.hidden=$('mark-target').hidden=mode==='plan';
  schedule();
}
function view(){
  const angle=mode==='plan'?'submitted':$('comparison-angle').value;
  return {mode,angle,frame:angle==='film'?Number($('frame-number').value)-1:null,
    split:mode==='split'||mode==='plan'?Number($('split').value):50,tint:mode!=='plan'&&$('tint').checked};
}
function restore(r){
  findEdit=false;
  $('comparison-angle').value=r.angle;
  if(r.frame!==null)$('frame-number').value=r.frame+1;
  $('split').value=r.split;
  if(r.tint!==$('tint').checked){dispose();$('tint').checked=r.tint;}
  change(r.mode);
}
const markup=annotations({root,$,canvas,ctx,marks,revision,paint,view,restore});
for(const b of show)b.onclick=()=>{
  markup.pending();
  if(moved&&b.dataset.show==='plan'&&mode!=='plan')$('split').value=50;
  change(b.dataset.show);
};
$('comparison-angle').onchange=()=>{markup.pending();schedule();};
$('frame-number').oninput=()=>{markup.pending();schedule();};
$('split').oninput=()=>{findEdit=false;markup.pending();if(active&&!pending){paint();markup.painted();}else schedule();};
$('tint').onchange=()=>{markup.pending();dispose();schedule();};
window.addEventListener('pagehide',e=>{if(!e.persisted)dispose();});
schedule();
