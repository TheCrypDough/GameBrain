import {connect,registered,suggest} from './flights.mjs';
import {landingMap,section} from './landing-map.mjs';
import {walkView} from './location-view.mjs';

const root=document.querySelector('[data-location-editor]'),path=root.dataset.path;
const $=name=>root.querySelector('[data-'+name+']');
const initial=JSON.parse($('initial').value),plans=new Map(),loaded=new Map();
const past=[],future=[];
let {current,options}=initial;
const survey=initial.survey;
if(survey){
  for(const row of survey.floors){
    loaded.set(row.id,row);
    plans.set(row.id,row.plan);
  }
  for(const key of ['from','to','rise','to-east','to-north'])$(key).disabled=true;
  for(const key of ['refresh','add','remove','match','from-edit','to-edit'])$(key).hidden=true;
  $('agree').onchange=setDirty;
}
let draft=current?.saved??survey?.draft,index=0,stage,busy=false,ticket=null;
let baseline=JSON.stringify(draft),typing=false;
window.addEventListener('beforeunload',e=>{
  if(!(busy&&ticket)&&JSON.stringify(draft)===baseline)return;
  e.preventDefault();e.returnValue='';
});
const notice=t=>{$('message').textContent=t;};
const view=walkView($,notice);
function newId(){
  const b=crypto.getRandomValues(new Uint8Array(16));
  b[6]=b[6]&15|64;b[8]=b[8]&63|128;
  const hex=[...b].map(v=>v.toString(16).padStart(2,'0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
}
async function fetchData(url,body){
  const r=await fetch(url,body?{method:'POST',body:new URLSearchParams(body)}:{});
  if(!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Check your sign-in and reopen the saved plans.');
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'Check the saved plans.');
  return data;
}
async function load(id){
  if(plans.has(id))return;
  const row=await fetchData(path+'/plan/'+id);
  if(!row.plan.floors.length)throw Error('Draw and save a floor before connecting it.');
  loaded.set(id,row);
  plans.set(id,row.plan);
}
function action(fn){
  if(busy)return;
  busy=true;notice('');
  $('editor').inert=true;$('refresh').disabled=true;
  Promise.resolve().then(fn).catch(e=>{notice(e.message);if(draft&&draft.levels.every(id=>plans.has(id)))render();})
    .finally(()=>{busy=false;$('editor').inert=false;$('refresh').disabled=false;});
}
function setDirty(){
  const dirty=JSON.stringify(draft)!==JSON.stringify(current?.saved);
  $('saved').textContent=current?'Location v'+current.version+(dirty?' · Changed':' · Saved'):'Private draft';
  $('save').disabled=!stage||!dirty||!draft.name.trim()||Boolean(survey&&!$('agree').checked);
  $('direct').hidden=dirty||!current;
  if(current)$('direct').href=path+'/'+current.id+'/direct';
  $('copy').hidden=!current;$('copy').disabled=!stage||!draft.name.trim();
}
function draw(side,n,next){
  const list=$(side),id=draft.levels[n],source=loaded.get(id),flight=draft.stairs[index];
  const available=options.some(row=>row.id===id)?options:[source,...options];
  list.replaceChildren(...available.map(row=>new Option(survey?row.name:row.name+' · v'+row.revision+(row.place?' · '+row.place:''),row.id)));
  list.value=id;
  $(side+'-label').textContent='Floor '+(n+1)+(side==='from'?' · Lower':' · Upper');
  if(!survey)$(side+'-edit').href=path.slice(0,-7)+'/'+source.space+'/layout?floor='+id;
  const center=flight[side];
  $(side+'-point').textContent=center.map(v=>v.toFixed(2)).join(', ')+' m';
  const prior=next&&{...next,center:next[side==='from'?'to':'from']};
  landingMap($(side+'-map'),plans.get(id),{...flight,center},prior,point=>{
    if(!busy)edit(v=>{
      if(survey)v.stairs[index].from=point;
      else v.stairs[index][side]=point;
    });
  },source.marks);
  for(const [i,axis] of ['east','north'].entries()){
    const el=$(side+'-'+axis);
    el.value=Number(center[i].toFixed(4));
  }
}
function render(){
  view.clear();
  if(survey)$('agree').checked=false;
  $('storage').textContent='';
  if(!draft){$('empty').hidden=false;$('editor').hidden=true;return;}
  $('empty').hidden=true;$('editor').hidden=false;
  const {levels,stairs,name}=draft,s=stairs[index];
  $('name').value=name;
  $('flight').replaceChildren(...stairs.map((_,i)=>new Option('Floors '+(i+1)+' and '+(i+2),i)));
  $('flight').value=index;
  draw('from',index,stairs[index-1]);
  draw('to',index+1,stairs[index+1]);
  section($('section'),s);
  for(const key of ['rise','run','heading'])$(key).value=s[key];
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;
  $('add').disabled=levels.length>=5;$('remove').disabled=levels.length<=2;
  stage=null;
  try{
    stage=connect(draft,plans);
    $('status').textContent='Ready to walk · '+levels.length+' floors';
    $('hint').textContent=survey?'Try both directions.':levels[index]===levels[index+1]?'Both floors use the same plan. Choose another version to change one.':
      'Start at either end and try the route before saving.';
  }catch(e){
    $('status').textContent='Check the fit';$('hint').textContent=e.message;
  }
  $('status').parentElement.toggleAttribute('data-issue',!stage);
  $('walk').disabled=!stage;
  setDirty();
}
function remember(stack){
  stack.push({draft,index});
  if(stack.length>60)stack.shift();
}
function edit(change){
  notice('');
  const next=structuredClone(draft),focus=change(next);
  if(survey)for(const s of next.stairs)s.to=[...s.from];
  if(JSON.stringify(draft)===JSON.stringify(next)){render();return;}
  remember(past);future.length=0;
  draft=next;
  if(Number.isInteger(focus))index=focus;
  render();
}
function restore(stack,other){
  if(!stack.length)return;
  remember(other);
  ({draft,index}=stack.pop());notice('');render();
}

function fit(v,i,keep=false){
  const [a,b]=v.levels.slice(i,i+2).map(id=>plans.get(id));
  const match=keep?v.stairs[i]:null;
  v.stairs[i]=survey?registered(a,b,survey.floors[i].rise,v.stairs[i-1],v.stairs[i+1],match,survey.floors[i].marks)
    :suggest(a,b,v.stairs[i-1],match);
}

async function refresh(reload){
  if(reload)options=await fetchData(path+'/options');
  if(draft){
    for(const id of new Set(draft.levels))await load(id);
  }else if(options.length){
    const id=initial.first??options[0].id;
    await load(id);
    draft={name:'New location',levels:[id,id],stairs:[]};
    fit(draft,0);baseline=JSON.stringify(draft);
  }
  render();
  if(reload)$('storage').textContent='Plan list refreshed. Saved choices stay in place until you change them.';
}

function changePlan(side,n){
  const id=$(side).value;
  action(async()=>{
    await load(id);
    edit(v=>{
      v.levels[n]=id;
      if(!current&&!past.length&&v.levels.length===2)fit(v,0);
    });
  });
}

function historyLinks(rows){
  $('history').replaceChildren(...rows.map(row=>{
    const a=document.createElement('a');
    a.href=path+'/'+row.id;
    if(row.id===current.id)a.setAttribute('aria-current','page');
    a.textContent=row.name+' · v'+row.version+' · '+row.floors+' floors';
    return a;
  }));
}
function save(copy=false){
  if(!stage)return;
  action(async()=>{
    const parent=copy?'':current?.id??'',record=JSON.stringify(draft);
    if(!ticket||parent!==ticket.parent||record!==ticket.record)ticket={id:newId(),parent,record};
    const data=survey?await fetchData(path+'?scan='+survey.origin.id+'&review='+survey.origin.review,
      {...ticket,consent:$('agree').checked?'yes':'no'}):await fetchData(path,ticket);
    current=data.current;ticket=null;draft=current.saved;baseline=JSON.stringify(draft);
    if(survey){
      window.location.replace(path+'/'+current.id);
      return;
    }
    $('name').value=draft.name;
    history.replaceState(null,'',path+'/'+current.id);
    historyLinks(data.history);setDirty();
    $('storage').textContent='Saved '+draft.name+' · v'+current.version+'. Copy the address to reopen this version after signing in.';
  });
}

$('from').onchange=()=>changePlan('from',index);
$('to').onchange=()=>changePlan('to',index+1);
$('flight').onchange=()=>{index=Number($('flight').value);notice('');render();};
$('find').onclick=()=>edit(v=>fit(v,index,true));
$('fit').onclick=()=>edit(v=>fit(v,index));
$('match').onclick=()=>edit(v=>{v.stairs[index].to=[...v.stairs[index].from];});
$('rotate').onclick=()=>edit(v=>{const s=v.stairs[index];s.heading=(s.heading+450)%360;});
$('add').onclick=()=>edit(v=>{
  if(v.levels.length>=5)return;
  v.levels.push(v.levels.at(-1));fit(v,v.stairs.length);return v.stairs.length-1;
});
$('remove').onclick=()=>edit(v=>{
  if(v.levels.length<=2)return;
  v.levels.pop();v.stairs.pop();return Math.min(index,v.stairs.length-1);
});
function field(key,update){
  const el=$(key);
  el.onchange=()=>{
    if(!Number.isFinite(el.valueAsNumber)||el.valueAsNumber<Number(el.min)||el.valueAsNumber>Number(el.max)){
      render();notice('Use a value between '+el.min+' and '+el.max+'.');return;
    }
    edit(v=>{update(v.stairs[index],el.valueAsNumber);});
  };
}
for(const key of ['rise','run','heading'])field(key,(s,n)=>{s[key]=n;});
for(const side of ['from','to'])for(const [j,axis] of ['east','north'].entries())
  field(side+'-'+axis,(s,n)=>{s[side][j]=n;});
$('name').oninput=()=>{
  if(!typing){remember(past);future.length=0;typing=true;}
  if(survey)$('agree').checked=false;
  draft={...draft,name:$('name').value};
  $('undo').disabled=false;$('redo').disabled=true;
  setDirty();
};
$('name').onblur=()=>{
  typing=false;
  if(draft.name.trim()&&!stage)render();
};
$('undo').onclick=()=>restore(past,future);
$('redo').onclick=()=>restore(future,past);
$('save').onclick=()=>save();
$('copy').onclick=()=>save(true);
$('walk').onclick=()=>{
  if(!stage)return;
  notice('');view.open(stage,index);
  const preview=$('stage').parentElement;
  if(preview.getBoundingClientRect().bottom+122>innerHeight)preview.scrollIntoView({block:'start'});
};
$('plan').onclick=()=>{view.clear();$('plan').scrollIntoView({block:'nearest'});};
$('refresh').onclick=()=>action(()=>refresh(true));
action(()=>refresh(false));
