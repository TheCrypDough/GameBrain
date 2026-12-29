import {studies,defaults,verify} from './checks.mjs';
import {draw,el} from './visuals.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';

function start(root){
  const info=JSON.parse(root.dataset.ruleLab);
  const {key,role,saved,fields,existing,lockLimit}=info,study=studies[key];
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const input=name=>root.querySelector(`[data-rl-input="${name}"]`);
  const initial=saved?.settings??defaults(key);
  const values=()=>Object.fromEntries(study.fields.map(f=>[f.name,f.min===undefined?input(f.name).value:input(f.name).valueAsNumber]));
  const share=get('share'),wire=get('wire'),replace=get('replace'),save=get('save'),answer=get('answer');
  let trial,position,packet,dirty=false,retry,saving=false;
  const notice=get('notice'),feedback=get('error');
  function review(){
    packet=null;
    get('facts').replaceChildren();
    get('other').replaceChildren();
    get('replacement').hidden=true;
    notice.textContent='';
    save.disabled=true;
    if(!trial?.ok){
      notice.textContent=trial?'Choose a reachable goal that takes at least one move.':'Correct the settings to continue.';
      return;
    }
    const facts={...trial.facts},solution=!!share?.checked;
    if(!solution)delete facts.solution;
    const changed=[],rest=[];
    let tooLong;
    for(const [field,value] of Object.entries(facts)){
      const {label,limit}=fields.find(f=>f.field===field);
      const old=existing.find(r=>r.role===role&&r.key===field);
      const line=el('div','rl-fact');
      line.append(el('strong','',label),el('p','',value));
      if(value.length>limit)tooLong=label;
      if(old&&old.value!==value){
        line.append(el('small','','Previously · '+old.value));
        changed.push(field);
      }
      get('facts').append(line);
    }
    for(const item of existing){
      if(item.role===role&&Object.hasOwn(facts,item.key))continue;
      rest.push(item);
      get('other').append(el('small','','Kept · '+item.author+' · '+item.label+' · '+item.value));
    }
    get('replacement').hidden=!changed.length;
    if(key==='puzzle'&&!solution&&info.inputs.some(r=>r.field==='solution')){
      notice.textContent='This assignment carries an earlier solution. Remove that input on the assignment first or explicitly share the solution.';
    }else if(key==='puzzle'&&rest.some(r=>r.role===role&&r.key==='solution')){
      notice.textContent='This version already includes a shared solution. Check the sharing box or remove the fixed solution on the assignment first.';
    }else if(tooLong)notice.textContent='Shorten the settings for '+tooLong+'.';
    else if(rest.length+Object.keys(facts).length>lockLimit)notice.textContent='Remove a fixed field on the assignment first. You can keep up to '+lockLimit+'.';
    else if(changed.length&&!replace.checked)notice.textContent='Compare the changes above, then confirm to save.';
    else{
      packet={settings:trial.settings,facts,solution,replace:!!(replace.checked&&changed.length),wire:!!wire?.checked};
      save.disabled=false;
    }
  }
  function show(at){
    const {timeline}=trial,last=timeline.length-1;
    position=Math.min(last,Math.max(0,at));
    const pos=get('position');
    get('transport').hidden=last===0;
    pos.max=last;
    pos.value=position;
    pos.setAttribute('aria-valuetext',timeline[position].label+' · '+(position+1)+' of '+(last+1));
    get('step').value=(position+1)+' / '+(last+1);
    get('back').disabled=!position;
    get('next').disabled=position===last;
    get('caption').textContent=draw(trial,position,get('demo'),get('actions'));
  }
  function refresh(at){
    replace.checked=false;
    feedback.textContent='';
    const stats=get('stats');
    stats.replaceChildren();
    try{trial=verify(key,values());}
    catch(error){
      trial=null;
      get('demo').replaceChildren(el('p','','Your preview will return when all settings are valid.'));
      get('verdict').textContent='Check settings';
      get('actions').replaceChildren();
      get('transport').hidden=true;
      get('caption').textContent='';
      get('result').textContent='';
      if(answer)answer.hidden=true;
      feedback.textContent=error.message;
      return review();
    }
    const {title,result,stats:rows,proof}=trial;
    get('verdict').textContent=title;
    get('result').textContent=result;
    for(const [label,value] of rows){
      const item=el('div');
      item.append(el('small','',label),el('strong','',value));
      stats.append(item);
    }
    if(answer){
      answer.hidden=!proof;
      get('solution').textContent=proof;
    }
    show(at??(['puzzle','racing'].includes(key)?trial.timeline.length-1:0));
    review();
  }
  function restore(){
    for(const [name,value] of Object.entries(initial))input(name).value=value;
    if(share)share.checked=false;
    if(wire)wire.checked=true;
    if(answer)answer.open=false;
    dirty=false;
    refresh();
  }
  function change(field,value){
    const target=input(field);
    if(value.length>target.maxLength){
      feedback.textContent='Shorten '+study.fields.find(f=>f.name===field).label+' before adding more.';
      return;
    }
    const at=field==='blocked'?position:undefined;
    target.value=value;
    dirty=true;
    refresh(at);
  }
  function interact(event){
    const b=event.target.closest('button[data-task]');
    if(!b||saving||!trial||b.disabled)return;
    const {task,param}=b.dataset;
    if(task==='go')return show(Number(param));
    const {settings}=trial;
    if(task==='tile'){
      const walls=new Set(settings.blocked.split(' ').filter(Boolean));
      if(walls.has(param))walls.delete(param);
      else walls.add(param);
      return change('blocked',[...walls].sort().join(' '));
    }
    const puzzle=key==='puzzle';
    const moves=(puzzle?settings.attempt.replaceAll(' ','').split(''):settings.events.split(' ')).slice(0,position);
    if(task==='undo')moves.pop();
    if(task==='clear')moves.length=0;
    if(task==='press'||task==='cross')moves.push(param);
    change(puzzle?'attempt':'events',moves.join(' '));
  }
  get('demo').onclick=interact;
  get('actions').onclick=interact;
  get('position').oninput=e=>show(Number(e.target.value));
  get('back').onclick=()=>show(position-1);
  get('next').onclick=()=>show(position+1);
  get('restore').onclick=restore;
  if(answer)get('try').onclick=()=>change('attempt',trial.proof);
  for(const f of study.fields)input(f.name).oninput=()=>{dirty=true;refresh();};
  for(const node of [share,wire,replace])if(node)node.onchange=()=>{
    if(node!==replace)replace.checked=false;
    dirty=true;
    review();
  };
  save.onclick=async()=>{
    if(!packet||saving)return;
    const text=JSON.stringify(packet);
    if(retry?.text!==text)retry={text,request:crypto.randomUUID()};
    saving=true;
    get('shell').disabled=true;
    notice.textContent='Saving a private assignment…';
    try{
      const {request}=retry;
      const response=await fetch(location.pathname,{method:'POST',redirect:'error',
        body:new URLSearchParams({data:JSON.stringify({...packet,request})}),
        headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
      const record=await response.json();
      if(!response.ok)throw new Error(typeof record?.error==='string'?record.error:'Check the assignment and try again.');
      if(record?.request!==request||typeof record.id!=='string'||record.id===info.id||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(record.id))throw new Error('No matching receipt. Try again to check for this save.');
      dirty=false;
      location.assign(root.dataset.back.slice(0,-info.id.length)+record.id);
    }catch(error){
      notice.textContent=error instanceof TypeError||error.name==='SyntaxError'||error.name==='TimeoutError'?
        'Could not confirm the save. Try again with the same settings.':error.message;
      saving=false;
      get('shell').disabled=false;
      save.focus({preventScroll:true});
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted){saving=false;get('shell').disabled=false;review();}
  });
  offerSettings(root,()=>trial?[[study.title,trial.stats.map(([label,value])=>label+' '+value).join(' · ')]]:[]);
  restore();
  get('shell').disabled=false;
}
const root=document.querySelector('[data-rule-lab]');
if(root)start(root);
