import { world } from './world.mjs';
import { mapView } from './map.mjs';
import { local } from './geometry.mjs';
import { findItem } from './plan.mjs';
import { follow } from './navigation.mjs';

const root=document.querySelector('[data-compare]');
const $=key=>root.querySelector('[data-'+key+']');
const {source,candidate,job}=JSON.parse($('pair').value);
const canvas=$('diff'),ctx=canvas.getContext('2d');
const frames=follow(source);
const {item,wall}=findItem(source,job.target);
const focus={center:wall?local(wall,item.center):item.at,
  extent:Math.max(1.5,1.66*Math.max(item.width,item.depth||0,job.width))};
let mode='split',pending=false,active=false;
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
  const a='Before · '+Number(item.width.toFixed(4))+' m',b='After · '+Number(job.width.toFixed(4))+' m';
  if(single)label(mode==='before'?a:b,false);
  else{
    if(x/width>.32)label(a,false);
    if(x/width<.68)label(b,true);
  }
}
function draw(){
  pending=false;
  const width=Math.max(640,Math.min(1440,Math.round(canvas.clientWidth*1.4)));
  const height=Math.round(width*9/16);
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
    active=true;paint();
    root.dataset.rendered=mode;
    $('note').textContent=mode==='plan'?'The selected shape is gold on the plan. Move the split to see both widths.':
      'The light, lens and position match. The saved angle is the review view. Use Highlight to find the selected object.';
  }catch(e){
    dispose();
    if(mode!=='plan'){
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
for(const b of show)b.onclick=()=>change(b.dataset.show);
$('comparison-angle').onchange=schedule;
$('frame-number').oninput=schedule;
$('split').oninput=()=>{if(active)paint();};
$('tint').onchange=()=>{dispose();schedule();};
window.addEventListener('pagehide',e=>{if(!e.persisted)dispose();});
new ResizeObserver(schedule).observe(canvas);
schedule();
