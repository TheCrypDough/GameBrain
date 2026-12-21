import { printedTargets } from './target-client.mjs';
import { pane } from './photo.mjs';
import { intersect } from './frame.mjs';
import { compareSpan,gapLabel,lengthLabel,relative,solveSpan,suggestedPair } from './span.mjs';

const root=document.querySelector('[data-distance]');
const $=key=>root.querySelector('[data-'+key+']');
const all=key=>[...root.querySelectorAll('[data-'+key+']')];
const {record,urls,example,check}=JSON.parse($('state').value);
const {report}=record,fixed=record.options.baseline!==null;
const available=report.poses.map(p=>p.index).filter(i=>urls[i]);
const first=available.length>=2?available.slice(0,2):report.poses.slice(0,2).map(p=>p.index);
const points=all('point'),tabs=all('role');
function editable(value){
  return {kind:value?.kind??'detail',actual:value?.actual??null,indices:value?.indices??null,
    pairs:value?.pairs??[[null,null],[null,null]]};
}
let fields,role,step,display=first,busy=false,dirty=false,current;
const part=()=>fields[role];
const input=()=>({reference:fixed?null:fields.reference,sample:fields.sample,tolerance:$('tolerance').valueAsNumber});
const marked=()=>part().pairs[step];
const isCamera=()=>part().kind==='cameras';
function edit(){
  if(busy)return;
  dirty=true;
  if($('recorded'))$('recorded').hidden=true;
  if($('tutorial'))$('tutorial').hidden=true;
  $('keep-note').textContent='';
  draw();
}
function changeView(i,side){
  if(busy)return;
  if(display[1-side]===i){$('match').textContent='Choose two different photos.';return;}
  display[side]=i;
  if(isCamera()){part().indices=display.slice();edit();}
  else draw();
}
function markPoint(m,side){
  if(busy||isCamera())return;
  const pair=marked();
  let k=pair.findIndex(v=>v?.index===m.index);
  if(k<0){
    const keep=pair.findIndex(v=>v?.index===display[1-side]);
    if(keep>=0)k=1-keep;
    else if(pair.every(Boolean)){
      $('match').textContent='Show the marked views or clear one mark before replacing it.';return;
    }else k=pair[side]?1-side:side;
  }
  pair[k]=m;edit();
}

const viewers=all('pane').map((node,i)=>pane(node,record,urls,{
  select:index=>changeView(index,i),
  clear(index){
    if(busy||isCamera())return;
    const pair=marked(),k=pair.findIndex(v=>v?.index===index);
    if(k>=0){pair[k]=null;edit();}
  },
  place:m=>markPoint(m,i),
  active:index=>isCamera()?null:marked().find(m=>m?.index===index)
}));

const showTargets=printedTargets($,{
  digest:record.digest,
  current:()=>isCamera()?null:{
    label:'AB'[step],slot:step+(!fixed&&role==='sample'?2:0),pairs:part().pairs,index:step
  },
  apply(pair){part().pairs[step]=pair;choosePoint(step);edit();}
});
function choosePoint(n){
  step=n;
  const current=marked().filter(Boolean).map(m=>m.index);
  if(isCamera()){
    const suggestion=part().indices??suggestedPair(record,role==='reference'?null:fields.reference);
    if(part().indices||suggestion?.every(i=>urls[i]))display=suggestion.slice();
    else display=first.slice();
    part().indices=display.slice();
  }else if(current.length===2)display=current;
  else if(current.length&&!display.includes(current[0]))display[0]=current[0];
  else if(!current.length&&display.some(i=>!urls[i]))display=first.slice();
  draw();
}
function choose(name){
  role=name;
  $('metre').value=part().actual??'';
  $('kind').value=part().kind;
  choosePoint(0);
}
function setup(values){
  fields={reference:editable(values?.reference),sample:editable(values?.sample)};
  $('tolerance').value=values?.tolerance??5;
  choose(fixed||values?'sample':'reference');
}
function showResult(){
  $('save').disabled=true;
  $('lengths').textContent='';$('advice').textContent='';
  current=null;
  try{
    current=compareSpan(record,input());
  }catch(e){
    $('outcome').textContent=e.message;
    return;
  }
  const {pass,expected,estimate,difference,value}=current;
  $('outcome').textContent=(pass?'Within ':'Outside ')+value.tolerance+'% · '+relative(current)+' difference';
  $('lengths').textContent=lengthLabel(estimate)+' estimated · '+lengthLabel(expected)+' measured'+
    (Math.abs(difference)>1e-8?' · '+gapLabel(Math.abs(difference))+(difference>0?' longer':' shorter'):'');
  $('advice').textContent='Allowed at this length · '+gapLabel(expected*value.tolerance/100)+'. '+(pass?
    'Does your shot or doorway need a tighter fit? Test a feature farther away.':
    'Before training, check the lengths, matching details and order of the cameras. Repeating patterns can put a camera on the wrong wall.');
  const allPinned=[value.reference,value.sample].filter(Boolean).every(span=>
    (span.indices??span.pairs.flat().map(m=>m.index)).every(i=>urls[i]));
  if(!record.pinned||!allPinned)$('advice').textContent+=' Pin the check and the original photos to save another version.';
  else $('save').disabled=busy||check&&!dirty;
}
function draw(){
  showTargets();
  const positions=isCamera(),{pairs}=part(),setting=role==='reference';
  root.classList.toggle('sv-cameras',positions);
  tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.role===role)));
  $('label').textContent=setting?'Reference length · m':'Independent length · m';
  $('how').textContent=positions?
    'Choose the two photos taken from the measured positions. Use the straight distance between lenses.':
    'Mark the same end in both views. Switch to B and mark the other end. Try a door width or a post.';
  $('progress').textContent=setting?'This length sets the scale for the comparison only.':
    'Use a different length to test the result.';
  $('next').hidden=!setting;
  const match=pairs.map(pair=>{
    if(!pair.every(Boolean))return null;
    try{return intersect(report,pair);}
    catch(e){return {errorMessage:e.message};}
  });
  const valid=match[step];
  $('marker').hidden=positions;
  $('return').hidden=positions||marked().every(m=>!m||display.includes(m.index));
  points.forEach((b,i)=>{
    b.setAttribute('aria-pressed',String(i===step));
    b.textContent=(i?'B · Other end':'A · First end')+(match[i]?.point?' ✓':match[i]?' !':'');
  });
  $('match').textContent=positions?'Photo '+(display[0]+1)+' to photo '+(display[1]+1):
    valid?.errorMessage||(valid?valid.error.toFixed(2)+' px miss · '+valid.angle.toFixed(1)+'° apart':
      marked().some(Boolean)?'Find the same detail along the gold line.':'Choose two views with a shared detail.');
  const guides=positions?{step:-1,pairs:[],edges:[],predictions:[]}:
    {step,pairs,pair:marked(),predictions:match.map(m=>m?.point),
      edges:match.every(m=>m?.point)?[match.map(m=>m.point)]:[]};
  viewers.forEach((photo,i)=>{photo.show(display[i]);photo.draw(guides);});
  try{
    solveSpan(report,part());
    $('next').disabled=false;
    $('help').textContent=setting?'Next, choose a separate length.':'Review the estimate below.';
  }catch(e){$('next').disabled=true;$('help').textContent=e.message;}
  showResult();
}
for(const b of tabs)b.onclick=()=>choose(b.dataset.role);
for(const b of points)b.onclick=()=>choosePoint(Number(b.dataset.point));
$('return').onclick=()=>choosePoint(step);
$('next').onclick=()=>{choose('sample');$('progress').scrollIntoView({block:'start'});};
$('kind').onchange=()=>{
  part().kind=$('kind').value;
  part().actual=null;
  $('metre').value='';
  choosePoint(step);edit();
};
$('metre').oninput=()=>{part().actual=$('metre').valueAsNumber;edit();};
$('tolerance').oninput=edit;
if(example&&$('try'))$('try').onclick=()=>{setup(structuredClone(example));edit();};
$('save').onclick=async()=>{
  if(!current||busy)return;
  busy=true;$('save').disabled=true;
  $('inputs').disabled=true;
  const path=root.dataset.path;
  try{
    const response=await fetch(path,{method:'POST',redirect:'error',cache:'no-store',
      body:new URLSearchParams({digest:record.digest,measurement:JSON.stringify(current.value)})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Could not save this check.');
    dirty=false;
    location.assign(path+'?check='+result.id);
  }catch(e){
    busy=false;$('inputs').disabled=false;
    $('keep-note').textContent=e instanceof SyntaxError||e instanceof TypeError?'Check your connection and sign-in.':e.message;
    draw();
  }
};
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
for(const select of all('camera'))select.disabled=available.length<2;
setup(check);
$('inputs').disabled=false;
addEventListener('pageshow',event=>{
  if(!event.persisted||!busy)return;
  busy=false;$('inputs').disabled=false;draw();
});
