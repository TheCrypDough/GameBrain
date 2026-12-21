import { intersect,fromGround,onGround } from './frame.mjs';
import { traceFurniture } from './object-client.mjs';
import { measure } from './draft.mjs';
import { printedTargets } from './target-client.mjs';
import { pane } from './photo.mjs';
import { plot } from './plot.mjs';
import { inspection } from '../rooms/navigation.mjs';

const root=document.querySelector('[data-survey]');
const $=key=>root.querySelector('[data-'+key+']');
const {record,urls,anchor,parent,example,arrival}=JSON.parse($('state').value);
const {capture,digest,report}=record;
const available=report.poses.map(p=>p.index).filter(i=>urls[i]);
const pairs=anchor?.pairs??Array.from({length:3},()=>[null,null]);
const edges=anchor?.edges??[],bases=anchor?.footprints??[];
const trace=traceFurniture($,record,bases,edit,marks=>{
  const views=[...new Set(marks.map(m=>m.index))].filter(i=>urls[i]);
  display=[...new Set([...views,...display])].slice(0,2);
});
const marks=[...root.querySelectorAll('[data-mark]')];
const prompts=['A · Mark a fixed detail at ground level.','B · Mark a second detail along the ground, ideally a known distance away.',
  'C · Choose a third point off the line, on the same flat ground.'];
let step=0,display=available.slice(0,2),end=null,ready=false,draft,busy=false,changed=false;
const fixed=x=>x.toFixed(2);
$('area').value=anchor?.area??(record.view.selected.length?'path':'markers');
$('span').value=anchor?.span??'';
const estimate=$('fit-height');
if(estimate&&anchor?.previewHeight){
  estimate.checked=true;
  $('eye').value=anchor.previewHeight;
}
const emptySpan=()=>$('span').value===''&&!$('span').validity.badInput;
const input=()=>({capture,digest,area:$('area').value,span:emptySpan()?null:$('span').valueAsNumber,
  pairs,edges,footprints:bases,...(estimate?.checked&&emptySpan()&&{previewHeight:$('eye').valueAsNumber})});
const photos=[...root.querySelectorAll('[data-pane]')].map((element,side)=>pane(element,record,urls,{
  select(i){
    if(display[1-side]===i){$('match').textContent='Choose two different photos.';return;}
    display[side]=i;paint();
  },
  clear(index){
    const pair=pairs[step];
    if(!pair)return;
    const k=pair.findIndex(p=>p?.index===index);
    if(k>=0){pair[k]=null;edit();}
  },
  active:index=>step===4?trace.active(index):pairs[step]?.find(m=>m?.index===index),
  place(m,moving){
    if(busy)return;
    if(step===4)return trace.place(draft?.frame,m,moving);
    if(step===3){
      if(!draft)return;
      try{
        onGround(report,draft.frame,m);
        if(end){
          measure(record,{...input(),edges:[...edges,[end,m]]});
          edges.push([end,m]);end=null;
        }else end=m;
      }catch(e){$('match').textContent=e.message;return;}
    }else{
      const pair=pairs[step];
      let k=pair.findIndex(v=>v?.index===m.index);
      if(k===-1){
        const keep=pair.findIndex(v=>v?.index===display[1-side]);
        if(keep>=0)k=1-keep;
        else if(pair.every(Boolean)){
          $('match').textContent='Show a marked view or clear one point first. This protects your existing pair.';return;
        }else k=pair[side]?1-side:side;
      }
      pair[k]=m;
    }
    edit();
  }
}));
const showTargets=printedTargets($,{
  digest,
  current:()=>step>=3?null:{label:'ABC'[step],slot:step,pairs,index:step},
  apply(pair){pairs[step]=pair;focus(step);edit();}
});
function edit(){
  if(example)$('tutorial').hidden=true;
  changed=true;$('confirm').checked=false;
  $('saving').textContent='';paint();
}
function paint(){
  if(estimate){
    $('approx').hidden=!emptySpan();
    $('estimate').hidden=!estimate.checked;
  }
  const pair=pairs[step];
  const matches=pairs.map(values=>{
    if(!values.every(Boolean))return null;
    try{return intersect(report,values);}
    catch(e){return {errorMessage:e.message};}
  });
  const current=matches[step];
  showTargets();
  marks.forEach((b,i)=>{
    b.setAttribute('aria-pressed',String(i===step));
    b.textContent='ABC'[i]+(matches[i]?.point?' ✓':matches[i]?' !':'');
  });
  $('edge').setAttribute('aria-pressed',String(step===3));
  $('object').setAttribute('aria-pressed',String(step===4));
  $('task').textContent=step===4?trace.prompt():step===3?(end?'Mark the other end. You can use another view.':'Tap the two ends of a wall where it touches the floor.'):prompts[step];
  $('return').hidden=!pair?.some(m=>m&&!display.includes(m.index));
  $('next').hidden=step>=3;
  $('next').disabled=!current?.point;
  $('next').textContent=step===2?'Check area ↓':'Next point →';
  $('remove').hidden=step===4?!trace.pending()&&!bases.length:!(end||edges.length);
  $('remove').textContent=step===4?(trace.pending()?'Cancel object':'Undo object'):end?'Cancel wall':'Undo wall';
  $('match').textContent=available.length<2?'Pin two matched photos in this project.':
    step===4?trace.prompt():step===3?'Wall positions are estimates from this floor.':current?.errorMessage||
    (current?fixed(current.error)+' px miss · '+current.angle.toFixed(1)+'° apart':
    (pair.some(Boolean)?'Find the same point along the gold line.':'Choose a detail visible in both photos.'));
  ready=false;draft=null;
  $('size').textContent='';$('check').textContent='';
  if(matches.every(m=>m?.point)){
    try{
      draft=measure(record,input());
      const {plan,frame,width,depth,scale}=draft;
      $('size').textContent=scale+' · '+fixed(width)+' × '+fixed(depth)+' m · worst miss '+
        fixed(Math.max(...frame.matches.map(v=>v.error)))+' px. '+(plan.stops.length?plan.stops.length+' editable camera marks.':
        $('area').value==='path'?'Camera path outside the editor range. Add standing marks in Walk.':'Add camera marks in Walk.');
      const test=inspection(plan);
      if(test.issues.length||test.walkHit)
        $('check').textContent='The new layout blocks the path. Adjust the traces or try a different boundary.';
      else if(trace.pending())$('check').textContent='Add or cancel the current object before saving.';
      else if(end)$('check').textContent='Finish the wall or cancel it.';
      else ready=true;
    }catch(e){$('check').textContent=e.message;}
  }else $('check').textContent='Match A, B and C to preview the floor.';
  $('wall-info').textContent=edges.length?edges.length+' traced · Changing the marks moves these walls.':'';
  $('edge').disabled=!draft&&!edges.length;
  $('object').disabled=!draft&&!bases.length&&!trace.pending();
  const shown=trace.preview(step===4,draft,input());
  $('preview').hidden=!shown;
  if(shown)plot($('plot'),shown);
  const guides={step,pairs,pair,end,...trace.lines(shown?.frame),pending:trace.points,predictions:matches.map(m=>m?.point),
    edges:draft?.frame.edges.map(edge=>edge.map(p=>fromGround(draft.frame,p)))??[]};
  photos.forEach((photo,i)=>{photo.show(display[i]);photo.draw(guides);});
  $('save').disabled=busy||!ready||!$('confirm').checked;
}
function focus(i){
  if(trace.pending()&&i!==4){
    $('match').textContent='Add or cancel the current object first.';
    return;
  }
  step=i;end=null;
  if(pairs[step]){
    const shots=pairs[step].filter(Boolean).map(m=>m.index);
    if(shots.length===2)display=shots;
    else if(shots.length&&!display.includes(shots[0]))display[0]=shots[0];
  }
  paint();
}
if(example)$('example').onclick=()=>{
  if(changed||busy)return;
  pairs.splice(0,3,...example.pairs);
  $('span').value=example.span;
  focus(0);edit();
};
marks.forEach((b,i)=>b.onclick=()=>focus(i));
$('edge').onclick=()=>focus(3);
$('object').onclick=()=>focus(4);
$('remove').onclick=()=>{
  if(step===4)return trace.remove();
  else if(end)end=null;
  else edges.pop();
  edit();
};
$('next').onclick=()=>step<2?focus(step+1):$('result').scrollIntoView({block:'start'});
$('return').onclick=()=>focus(step);
$('area').onchange=edit;
$('span').oninput=()=>{if(estimate&&!emptySpan())estimate.checked=false;edit();};
if(estimate)estimate.onchange=$('eye').oninput=edit;
$('confirm').onchange=paint;
$('save').onclick=async()=>{
  if(!ready||busy||!$('confirm').checked)return;
  const anchor=JSON.stringify(input());
  busy=true;
  root.inert=true;
  $('saving').textContent='Checking the route and saving your plan…';
  try{
    const reply=await fetch(root.dataset.path+'/floor',{method:'POST',body:new URLSearchParams({anchor,parent,checked:'yes',...(arrival&&{at:arrival.key})})});
    if(!reply.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in to Studio again before saving.');
    const result=await reply.json();
    if(!reply.ok)throw new Error(result.error||'Check your marks and try again.');
    changed=false;busy=false;location.assign(result.url);
  }catch(e){
    busy=false;root.inert=false;
    $('saving').textContent=e.message;paint();
  }
};
window.addEventListener('beforeunload',e=>{if(changed||busy){e.preventDefault();e.returnValue='';}});
focus(0);
for(const camera of root.querySelectorAll('[data-camera]'))camera.disabled=false;
$('floor-tools').disabled=false;
