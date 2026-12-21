import { decodeScene } from './unpack.mjs';
import { filmControls } from '../film-print/controls.mjs';
import { groundField } from './field.mjs';
import { mark, route, measure, streetLink, worldPoint, sitePoint } from './plan.mjs';
import { navigatorView } from './player.mjs';

const root=document.querySelector('[data-scout]');
const by=k=>root.querySelector('[data-'+k+']');
filmControls(root,'Check the local renderer, the source pins and the duration. Reopen this version to see if the host finished.');
const info=JSON.parse(root.dataset.info);
const {edit,photos}=info;
const number=k=>root.querySelector('[data-num="'+k+'"]');
const note=by('note'),photo=by('photo'),verdict=by('verdict');
const reviews=[...root.querySelectorAll('[data-review]')];
const poseKeys=['east','north','height','heading','pitch','fov','seconds'];
function loadPhoto(s,plan,i){
  const target=by('still'),img=target.querySelector('img');
  const current=photos.find(item=>item.id===s.photo);
  target.hidden=!current;
  if(current) {
    img.src='/studio/library/assets/'+current.asset_id+'/versions/'+current.id+'/preview';
    target.querySelector('figcaption').textContent=`Stop ${i+1} · ${current.title} · ${current.label} · ${current.credit} · ${current.rights}`;
  } else img.removeAttribute('src');
  if(edit) {
    const needs=plan.stops.some(stop=>stop.photo);
    by('permit').parentNode.hidden=!needs;
    by('permit').required=needs;
    if(!needs)by('permit').checked=false;
  }
}
function describe(scene) {
  const c=scene.counts;
  const height=c.authored?c.authored+' authored':`${c.reported} reported heights, ${c.floors} from floors, ${c.fallback} fallback`;
  by('model').textContent=`${c.placed} buildings · ${height}. ${scene.generated?'Some or all geometry is generated. ':''}Window patterns and materials are illustrative.`;
  for(const item of scene.credits) {
    const li=document.createElement('li');
    li.textContent=[item.credit,item.rights].filter(Boolean).join(' · ');
    by('credit').append(li);
  }
}
function budget(review) {
  const out=by('budget');
  const diff=review.allowance-review.requests;
  out.textContent=!review.requests&&!review.allowance?'No external request count recorded.':
    diff<0?'Above the planned allowance by '+(-diff)+'. Stop the external test and review costs.':
    diff===0?'The planned allowance is used up. Stop and review costs.':diff+' left in your recorded allowance.';
  out.classList.toggle('gs-alert',diff<=0&&review.requests>0);
}
function open(scene) {
  describe(scene);
  const field=groundField(scene);
  const plan=route(info.plan??scene.plan,field);
  const player=navigatorView(root,scene,field,plan,edit?revise:null);
  let active=0,undo=null;
  const s=()=>plan.stops[active];
  const tell=message=>{by('map-guide').textContent=message;};
  const zoom=()=>root.querySelector('.gs-view').scrollIntoView({block:'nearest'});
  function metrics(){
    const report=measure(plan,field);
    const n=report.walkable.filter(Boolean).length;
    by('metrics').textContent=`${report.length} m · ${report.frames/24} s · ${n} of ${plan.stops.length} stops on open ground`;
    by('result').textContent=report.blocked?
      `${report.blocked} obstructed frames. Check frame ${report.firstFailure} first.`:
      `All ${report.frames} camera positions clear the ground and roofs. Check the sight lines yourself.`;
    by('issue').hidden=report.firstFailure===null;
    by('issue').onclick=()=>{player.seek(report.firstFailure);zoom();};
    by('result').classList.toggle('gs-alert',report.blocked>0);
    budget(plan.review);
  }
  function select(index) {
    active=index;
    const stop=s();
    const geo=scene.anchor?worldPoint(scene.anchor,stop):null;
    const ground=field.ground(stop.east,stop.north);
    const roof=field.roof(stop.east,stop.north);
    const onFoot=Number.isFinite(field.walk(stop.east,stop.north));
    by('active').textContent='Stop '+(active+1);
    by('step').textContent=(active+1)+' of '+plan.stops.length;
    by('floor').textContent=`Ground ${ground.toFixed(2)} m · ${Number.isFinite(roof)?'Roof '+roof.toFixed(2)+' m':onFoot?'Walkable start':'Check footing'}`;
    by('marks').replaceChildren(...plan.stops.map((_,i)=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=i+1;
      button.setAttribute('aria-label','Stop '+(i+1));
      button.setAttribute('aria-pressed',i===active);
      button.onclick=()=>{select(i);by('marks').children[i].focus({preventScroll:true});};
      return button;
    }));
    for(const key of poseKeys)number(key).value=String(Number(stop[key].toFixed(5)));
    number('seconds').parentElement.hidden=active===plan.stops.length-1;
    if(geo) {
      for(const key of ['latitude','longitude'])number(key).value=geo[key].toFixed(7);
      by('make-place').href=info.base.replace(/\/scout$/u,'/places')+'#scout='+
        [geo.latitude.toFixed(7),geo.longitude.toFixed(7),stop.heading,stop.pitch,stop.fov].join(',');
      by('street').onclick=()=>window.open(streetLink(scene.anchor,stop),'_blank','noopener,noreferrer');
    }
    if(edit){
      by('add').disabled=plan.stops.length>=8;
      by('remove').disabled=plan.stops.length<=2;
      by('undo').disabled=!undo;
    }
    verdict.value=stop.verdict;
    note.value=stop.note;
    photo.value=stop.photo;
    loadPhoto(stop,plan,index);
    player.stop(active);
  }
  function remember() {
    undo={stops:structuredClone(plan.stops),review:{...plan.review},active};
    // A live comparison applies only to the run that produced it.
    for(const key of ['requests','returns','loading','check']){
      plan.review[key]=key==='requests'?0:'';
    }
    for(const item of reviews)item.value=plan.review[item.dataset.review];
    by('permit').checked=false;
  }
  function revise(changes){
    if(!edit)return;
    let next;
    try {
      next=mark({...s(),...changes},field);
    }catch(error){
      select(active);
      tell(error.message);
      player.status(error.message);
      return;
    }
    if(!poseKeys.some(k=>next[k]!==s()[k]))return;
    remember();
    const moved=poseKeys.some(k=>k!=='seconds'&&next[k]!==s()[k]);
    if(moved)Object.assign(next,{photo:'',verdict:'open',note:''});
    plan.stops[active]=next;
    select(active);
    metrics();
    tell(moved?'Moved. Compare the new view and repeat any service checks.':'Timing changed. Repeat the route checks.');
  }
  by('map').onclick=event=>{
    const hit=player.map.point(event,plan.stops);
    if(hit.chosen!==undefined)return select(hit.chosen);
    if(edit)revise(hit);
  };
  for(const item of reviews) {
    const k=item.dataset.review;
    item.value=plan.review[k];
    if(edit)item.oninput=()=>{
      plan.review[k]=item.type==='number'?item.valueAsNumber:item.value;
      if(item.type==='number'&&item.validity.valid)budget(plan.review);
    };
  }
  if(edit) {
    by('title').value=plan.name;
    for(const k of poseKeys)number(k).onchange=()=>revise({[k]:number(k).valueAsNumber});
    if(scene.anchor) by('locate').onclick=()=>{
      try{revise(sitePoint(scene.anchor,{latitude:number('latitude').valueAsNumber,longitude:number('longitude').valueAsNumber}));}
      catch(error){tell(error.message);}
    };
    by('add').onclick=()=>{
      const a=s(),b=plan.stops[active+1]??plan.stops[active-1];
      const insert=active===plan.stops.length-1?active:active+1;
      remember();
      plan.stops.splice(insert,0,{...a,east:(a.east+b.east)*.5,north:(a.north+b.north)*.5,note:'',photo:'',verdict:'open'});
      select(insert);metrics();tell('Added a midpoint. Tap the map to place it.');
    };
    by('remove').onclick=()=>{
      remember();
      plan.stops.splice(active,1);
      select(Math.min(active,plan.stops.length-1));metrics();tell('Removed. Undo will bring it back.');
    };
    by('undo').onclick=()=>{
      const last=undo;
      undo=null;
      Object.assign(plan,{stops:last.stops,review:last.review});
      for(const item of reviews)item.value=plan.review[item.dataset.review];
      by('permit').checked=false;
      select(last.active);metrics();tell('Previous view restored.');
    };
    note.oninput=()=>{s().note=note.value;};
    verdict.onchange=()=>{s().verdict=verdict.value;};
    photo.onchange=()=>{
      Object.assign(s(),{photo:photo.value,note:'',verdict:'open'});
      note.value='';verdict.value='open';
      by('permit').checked=false;loadPhoto(s(),plan,active);
    };
    by('save').onsubmit=event=>{
      try{
        plan.name=by('title').value;
        by('save').elements.namedItem('plan').value=JSON.stringify(route(plan,field));
        by('save').elements.namedItem('permissions').value=by('permit').checked?'yes':'';
      }catch(error){event.preventDefault();player.status(error.message);zoom();}
    };
    by('submit').disabled=false;
  }
  select(0);metrics();
}

async function start() {
  const query=new URLSearchParams({site:info.key,stamp:info.stamp});
  const response=await fetch(info.base+'/geometry?'+query,{cache:'no-store'});
  if(!response.ok)throw new Error('Scene unavailable');
  open(decodeScene(await response.json()));
}
start().catch(()=>{
  by('mode').textContent='Preview unavailable';
  by('status').textContent='Check your session and the pinned kits. Retry when the host is free, or choose one smaller tile under 350,000 triangles.';
});
