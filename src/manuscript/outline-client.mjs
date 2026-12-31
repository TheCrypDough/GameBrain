import {writingDesk} from './writer-client.mjs';
import {selectRange,orderCard} from './order-client.mjs';
import {knowledgeDesk} from './knowledge-client.mjs';
import {coachMoment} from '../workspace/guide-settings.mjs';
import {requestId} from '../studio-request.mjs';
import {checkOrder,compareOrder} from './outline-order.mjs';

const panel=document.querySelector('[data-outline]');
const {catalog,current,compare,limit,links,guidance,url,next}=JSON.parse(panel.dataset.outline);
const base=url.slice(0,url.lastIndexOf('/'));
const get=name=>panel.querySelector('[data-ol-'+name+']');
const form=get('form'),field=name=>form.elements.namedItem(name);
const groups=new Map(catalog.flatMap(group=>group.map(v=>[v.id,group])));
const versions=new Map(catalog.flat().map(v=>[v.id,v]));
const list=get('list'),needs=get('needs'),revision=get('revision'),status=get('status');
const savedKeys=new Set(current?.steps.map(s=>s.key));
const blank=()=>({key:requestId(),title:'',detail:'',revision:null,needs:null});
let steps=current?.steps??[blank()],index=0,dirty=false,sending=false,previous,trial;
function offerLink(){
  const match=trial&&field('medium').value===current.medium&&trial.keys.every((key,i)=>steps[trial.start+i]?.key===key);
  get('credit').hidden=!match;
  if(match)get('by').textContent='Keep a link to '+trial.reader+' for beats '+(trial.start+1)+'–'+(trial.start+trial.keys.length);
  return match&&get('link').checked?{mission:trial.mission,seat:trial.seat}:undefined;
}
const active=()=>steps[index];
const knowledge=knowledgeDesk(panel,{current,compare,guidance,edit,base,active,rows:()=>steps,medium:()=>field('medium').value});
coachMoment(panel,()=>{
  const first=steps.findIndex(step=>step.key===active().needs);
  const mark='Beat '+(index+1)+' of '+steps.length;
  if(first>index){
    return {role:'narrative-continuity-specialist',mark:mark+' · Setup in beat '+(first+1),
      hint:'The reader sees the result before its setup. If that’s intentional, leave a question they can recognize when the answer arrives.',
      question:'How do I test whether this reads as a deliberate mystery or a missing cause? Give me one test for each order.'};
  }
  const issues=checkOrder(steps,links,field('medium').value)[index].length;
  if(issues)return {role:'narrative-continuity-specialist',mark:mark+' · '+issues+' continuity '+(issues===1?'check':'checks'),
    hint:'Open the flagged reference. Check what the viewpoint character can know here before revising the beat or moving a chapter.',
    question:'Help me check the viewpoint, the order of clues and the chapter version before I change this beat.'};
  return {role:'storyline-specialist',mark:mark+(first<0?'':' · Setup in beat '+(first+1)),
    hint:first<0?'Identify the decision that changes what can happen next. Try an alternate order before settling on this one.':
      'Read the two beats together, then hide the setup. Which action no longer makes sense?',
    question:'Give me a short exercise to test whether this beat follows from character motivation and changes a later payoff.'};
});
const label=step=>step.title.trim()||'Untitled beat';
function node(tag,value,where){
  const element=document.createElement(tag);
  element.textContent=value;
  where.append(element);
  return element;
}
function anchor(where,text,url){
  const link=node('a',text,where);
  link.href=url;
  link.target='_blank';
  link.rel='noopener';
  return link;
}
function edit(){
  dirty=true;
  status.textContent='';
}
window.addEventListener('beforeunload',event=>{
  if(dirty){
    event.preventDefault();
    event.returnValue=true;
  }
});
function navigate(select,makeUrl){
  if(!select)return;
  const original=select.value;
  select.onchange=()=>{
    if(sending||dirty&&!window.confirm('Leave this unsaved outline?')){
      select.value=original;
      return;
    }
    dirty=false;
    location.assign(makeUrl(select.value));
  };
}
navigate(get('open'),value=>value||url);
navigate(get('compare'),value=>url+'?plan='+current.id+(value?'&against='+value:''));

function titleOf(id){
  const item=versions.get(id);
  return item?item.title+' · v'+item.version:'No linked chapter';
}
function inspect(compareWith){
  const box=get('prior');
  box.hidden=!compareWith;
  if(!compareWith)return;
  box.replaceChildren();
  const {prior,position,labels}=compareWith;
  node('strong',prior?'Before · '+position+' · '+label(prior):'New in this direction',box);
  if(prior){
    node('p',prior.detail,box).dir='auto';
    if(prior.revision)anchor(box,titleOf(prior.revision)+' ↗',base+'/'+prior.revision);
    if(prior.needs)node('small','After '+label(compare.steps.find(v=>v.key===prior.needs)),box);
  }
  if(labels.length)node('small',labels.join(' · '),box);
}
function chapter(){
  const source=get('source');
  if(!source)return;
  source.replaceChildren();
  const id=active().revision;
  if(!id)return;
  const row=versions.get(id),latest=groups.get(id)[0];
  anchor(source,'Read v'+row.version+' ↗',base+'/'+id);
  if(id!==latest.id)anchor(source,'Compare with v'+latest.version+' ↗',base+'/'+id+'/drafts?with='+latest.id);
}
function focusStep(i,focus=false){
  index=i;
  const step=active();
  get('title').value=step.title;
  get('detail').value=step.detail;
  if(revision)revision.value=step.revision??'';
  chapter();
  needs.replaceChildren(new Option('No required setup',''));
  for(const [j,s] of steps.entries())if(i!==j)needs.add(new Option((j+1)+' · '+label(s),s.key));
  needs.value=step.needs??'';
  needs.disabled=steps.length===1;
  get('total').textContent=steps.length+(steps.length===1?' beat':' beats');
  const position=get('position');
  get('jump').hidden=steps.length<2;
  position.replaceChildren(...steps.map((s,j)=>new Option((j+1)+' · '+label(s),String(j))));
  position.value=String(index);
  const write=get('write');
  write.hidden=!savedKeys.has(step.key);
  if(!write.hidden)write.href=base+'/'+current.id+'/drafts?with=beat.'+step.key;
  get('current').textContent='Beat '+(index+1)+' of '+steps.length;
  get('up').disabled=index===0;
  get('down').disabled=index===steps.length-1;
  get('remove').disabled=steps.length===1;
  get('insert').disabled=get('add').disabled=steps.length>=limit;
  get('undo').disabled=!previous;
  draw();
  const row=list.children[index];
  if(focus)row.firstElementChild.focus({preventScroll:true});
  if(row.offsetTop<list.scrollTop||row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
    list.scrollTop=row.offsetTop-8;
}
function draw(){
  knowledge.refresh();
  offerLink();
  const flags=checkOrder(steps,links,field('medium').value);
  const diff=compare&&compareOrder(steps,compare.steps,catalog);
  const prior=diff?.changes.get(active().key);
  list.replaceChildren();
  let changed=0;
  for(const [i,step] of steps.entries()){
    const labels=diff?.changes.get(step.key).labels;
    if(labels?.length)changed++;
    const li=node('li','',list),button=node('button','',li);
    button.type='button';
    button.setAttribute('aria-pressed',String(index===i));
    button.onclick=()=>focusStep(i,true);
    node('span',String(i+1).padStart(2,'0'),button);
    const text=node('span',label(step),button);
    text.dir='auto';
    const info=[step.revision?'Chapter v'+versions.get(step.revision).version:null,...(labels??[])].filter(Boolean);
    if(info.length)node('small',info.join(' · '),text);
    if(flags[i].length)node('em','Check',button);
  }
  if(diff){
    const count=diff.omitted.length;
    get('counts').textContent=changed+' added or changed · '+count+' left out';
    const area=get('omitted');
    area.replaceChildren();
    if(count)node('p','Left out · '+diff.omitted.map(label).join(' · '),area);
  }
  inspect(prior);
  const checks=get('flags'),warning=get('warning');
  checks.replaceChildren();
  warning.replaceChildren();
  for(const {label,ref} of flags[index]){
    node('p',label,warning);
    if(ref)anchor(warning,'Check in Continuity ↗',base+'/continuity?ref='+ref);
  }
  const total=flags.filter(notes=>notes.length).length;
  if(total){
    node('p',total+(total===1?' beat needs':' beats need')+' a look. Keep an intentional reveal or put its setup first.',checks);
    const next=node('button','Next check →',checks);
    next.type='button';next.className='quiet';
    next.onclick=()=>{
      const i=flags.findIndex((items,j)=>items.length&&j>index);
      focusStep(i<0?flags.findIndex(items=>items.length):i,true);
      warning.scrollIntoView({block:'nearest'});
    };
  }
  if(get('collect')){
    const included=new Set(steps.map(s=>versions.get(s.revision)?.chapter));
    get('collect').disabled=!catalog.some(group=>!included.has(group[0].chapter))||steps.length>=limit;
  }
}

field('title').oninput=field('note').oninput=edit;
field('medium').onchange=()=>{edit();draw();};
get('title').oninput=()=>{
  active().title=get('title').value;
  get('position').options[index].textContent=(index+1)+' · '+label(active());
  edit();
  draw();
};
get('detail').oninput=()=>{
  active().detail=get('detail').value;
  edit();
  if(compare)draw();
  else knowledge.refresh();
};
needs.onchange=()=>{active().needs=needs.value||null;edit();draw();};
if(revision)revision.onchange=()=>{
  const item=versions.get(revision.value);
  if(item&&steps.some((s,i)=>i!==index&&versions.get(s.revision)?.chapter===item.chapter)){
    revision.value=active().revision??'';
    status.textContent='This chapter is already in the outline. Change its version on that beat.';
    return;
  }
  active().revision=item?.id??null;
  if(item&&!active().title.trim()){
    get('title').value=active().title=item.title;
    get('position').options[index].textContent=(index+1)+' · '+item.title;
  }
  edit();
  chapter();
  draw();
};

function remember(message){
  previous={steps:steps.slice(),index,trial,link:get('link').checked};
  get('undo').textContent=message;
  edit();
}
function insert(at){
  if(steps.length>=limit)return;
  remember('Undo insert');
  steps.splice(at,0,blank());
  focusStep(at);
  get('title').focus();
}
get('add').onclick=()=>insert(steps.length);
get('insert').onclick=()=>insert(index+1);
get('remove').onclick=()=>{
  if(knowledge.uses(active().key)){
    status.textContent='A fact in Who knows what? uses this beat. Change the timing or remove the observation first.';
    return;
  }
  const i=steps.findIndex(s=>s.needs===active().key);
  if(i>=0){
    status.textContent='Beat '+(i+1)+' needs this one. Change its setup before removing this beat.';
    return;
  }
  remember('Undo removal');
  steps.splice(index,1);
  focusStep(Math.min(index,steps.length-1),true);
};
function move(delta){
  const at=index+delta;
  if(!steps[at])return;
  remember('Undo move');
  steps.splice(at,0,...steps.splice(index,1));
  focusStep(at);
}
get('position').onchange=event=>move(Number(event.target.value)-index);
get('up').onclick=()=>move(-1);
get('down').onclick=()=>move(1);
get('undo').onclick=()=>{
  if(!previous)return;
  const {steps:original,index:to}=previous;
  const retained=new Set(original.map(x=>x.key));
  if(steps.some(s=>!retained.has(s.key)&&knowledge.uses(s.key))){
    status.textContent='A fact in Who knows what? uses the new beat. Change its timing before undoing the insertion.';
    return;
  }
  const linked=original.filter(x=>x.revision).map(x=>versions.get(x.revision).chapter);
  if(new Set(linked).size!==linked.length){
    status.textContent='Unlink the chapter you reassigned before undoing its removal.';
    return;
  }
  if(original.some(x=>x.needs&&!retained.has(x.needs))){
    status.textContent='Clear links to the new beat before undoing its insertion.';
    return;
  }
  if(steps.some(s=>!retained.has(s.key)&&(s.title||s.detail||s.revision))&&
     !window.confirm('Remove the inserted beats and their unsaved text?'))return;
  steps=original;
  trial=previous.trial;
  get('link').checked=previous.link;
  previous=null;
  edit();
  focusStep(to,true);
};
function empty(step){
  return !step.title.trim()&&!step.detail.trim()&&!step.revision&&!step.needs;
}
if(get('collect'))get('collect').onclick=()=>{
  const chapters=new Set(steps.map(s=>versions.get(s.revision)?.chapter));
  const add=catalog.map(group=>group[0]).filter(c=>!chapters.has(c.chapter));
  const clean=steps.length===1&&empty(steps[0])&&!knowledge.uses(steps[0].key);
  if(steps.length+add.length-Number(clean)>limit){
    status.textContent='Choose individual chapters. An outline holds up to '+limit+' beats.';
    return;
  }
  remember('Undo insert');
  if(clean)steps=[];
  const at=steps.length;
  for(const row of add)steps.push({...blank(),title:row.title.slice(0,100).toWellFormed(),revision:row.id});
  focusStep(at,true);
};
form.onsubmit=async event=>{
  event.preventDefault();
  if(sending)return;
  const unnamed=steps.findIndex(s=>!s.title.trim());
  if(unnamed!==-1){
    focusStep(unnamed);
    get('title').focus();
    status.textContent='Give beat '+(unnamed+1)+' a title or remove it.';
    return;
  }
  if(!knowledge.check())return;
  const reading=offerLink();
  const data=JSON.stringify({id:next,reading,knowledge:knowledge.facts,parent:current?.id??null,fork:event.submitter?.value==='fork',
    title:field('title').value,medium:field('medium').value,note:field('note').value,steps});
  sending=get('edit').disabled=true;
  status.textContent='Saving this order…';
  try{
    const r=await fetch(url,{method:'POST',body:new URLSearchParams({data}),headers:{Accept:'application/json'}});
    if(!r.ok){
      const problem=await r.json().catch(()=>null);
      if(problem?.error){status.textContent=problem.error;return;}
      status.textContent=r.status===409?'Another version was saved. Keep your work as an alternative.':
        reading?'Check your reader and chapter links. You can also save without the link to the reader.':
        'Check the title and selected chapters, and make sure you are signed in.';
      return;
    }
    const saved=await r.json();
    if(!saved.path?.startsWith(url+'?plan='))throw Error();
    dirty=false;
    location.assign(saved.path);
  }catch{
    status.textContent='Could not confirm the save. Keep this page open and retry.';
  }finally{
    sending=get('edit').disabled=false;
  }
};
const requested=steps.findIndex(step=>location.hash==='#beat-'+step.key);
focusStep(Math.max(0,requested));
if(requested>=0)get('title').scrollIntoView({block:'center'});
if(current&&current.steps.length>1){
  const reference=structuredClone(current.steps);
  function apply(start,indices,pin){
    if(sending)return 'Wait for this save to finish.';
    if(pin.fact&&!knowledge.matches(pin.fact))
      return 'This fact has changed in your draft. Save it separately or reopen the original outline before trying this order.';
    const original=reference.slice(start,start+indices.length);
    const shown=steps.slice(start,start+indices.length);
    const byKey=new Map(shown.map(row=>[row.key,row]));
    const previousTrial=trial?.start===start&&trial.keys.length===shown.length&&
      trial.keys.every((key,i)=>shown[i].key===key);
    if(!previousTrial&&original.some((row,i)=>shown[i]?.key!==row.key))
      return 'The order changed in your draft. Save it separately or undo the change before trying a team order.';
    if(field('medium').value!==current.medium||original.length!==indices.length||
      original.some(row=>JSON.stringify(byKey.get(row.key))!==JSON.stringify(row)))
      return 'The sequence has changed in your draft. Save those edits or open the original version separately to try a different order.';
    const selected=indices.map(i=>byKey.get(original[i].key));
    const unchanged=selected.every((row,i)=>row.key===shown[i].key);
    remember(unchanged?'Undo proposal link':'Undo team order');
    trial={...pin,start,keys:selected.map(row=>row.key)};
    get('link').checked=true;
    steps.splice(start,selected.length,...selected);
    focusStep(pin.inspect-1,true);
    if(pin.fact)knowledge.follow(pin.fact);
    else get('list').scrollIntoView({block:'center'});
    status.textContent=unchanged?'This order already matches. You can keep a private link to this reader on save.':'Trying a team proposal. Check the setups, undo the move or save an alternative.';
    return 'Tried in your draft. No changes saved.';
  }
  writingDesk(panel,[],null,null,{selectRange:(room,ui)=>selectRange(room,ui,reference,current),
    orderCard,apply,onFact:knowledge.onFact});
}
get('edit').disabled=false;
