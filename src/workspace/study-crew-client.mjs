import {requestId} from '../studio-request.mjs';
import {preciseJob} from './precise.mjs';
import {alternatives} from './study-options.mjs';

// Leaving a motion editor would discard artwork that lives only in the tab.
export function visitAssignment(root,info,record,notice,label){
  const url=root.dataset.back.slice(0,-info.id.length)+record.id;
  if(!root.hasAttribute('data-xs-pictures')){
    location.assign(url);
    return;
  }
  const link=document.createElement('a');
  link.href=url;
  link.target='_blank';
  link.rel='noopener';
  link.textContent=label+' ↗';
  notice.replaceChildren('Saved privately. Your artwork stays here. ',link);
  return link;
}

const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
function label(container,id,name,checked){
  const row=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';
  box.value=id;
  box.checked=checked;
  row.className='rl-check';
  row.append(box,' '+name);
  container.append(row);
  return box;
}
function selected(group){
  return [...group.querySelectorAll('input:checked')].map(b=>b.value);
}
export async function submit(body){
  const response=await fetch(location.pathname,{method:'POST',redirect:'error',
    body:new URLSearchParams({data:JSON.stringify(body)}),
    headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
  const record=await response.json();
  if(!response.ok)throw new Error(typeof record?.error==='string'?record.error:'Review the comparison and try again.');
  return record;
}

// Only available in a project. The offline editor never imports this file.
export function reviewCrew(root,info,markSaved){
  const group=root.querySelector('[data-study-crew]');
  const shell=root.querySelector('[data-rl=shell]');
  const at=k=>group.querySelector('[data-ask="'+k+'"]');
  const open=at('open'),save=at('save'),notice=at('status'),question=at('brief');
  const cast=at('cast'),facts=at('facts'),extra=at('extra'),setup=at('setup'),saved=at('saved');
  const lineup=root.dataset.back.slice(0,-info.id.length)+'lineups';
  const note=root.querySelector('[data-rc-state]');
  const restored=info.reopen,original=JSON.stringify(restored?.pair);
  // Editing a comparison question or invitation is independent of the
  // controls. Reverting a take must not mark an unsaved message as safe.
  let dirty=false;
  let offer,pair,view,previous,reference=original,retry,packet,busy=false,kept;
  function active(yes){
    setup.hidden=!yes;
    open.hidden=at('privacy').hidden=yes;
    if(!yes)packet=null;
  }
  function update(value,editable,side){
    const snapshot=JSON.stringify(value);
    const unchanged=!!value&&editable&&reference===snapshot;
    offer=value&&editable&&original===snapshot?info.offers?.[side]:undefined;
    if(note){
      note.textContent=value&&editable&&original===snapshot?'Viewing '+side+'. Save keeps this version.':
        restored?.history?'You are editing a separate draft. Your saved choice stays on the assignment.':
        restored?.proposal?'You are editing a separate draft. The original controls stay with your assignment.':
        'You are editing a separate draft. The original comparison stays in Crew desk.';
    }
    if(!value||!editable||snapshot!==previous){
      saved.hidden=true;
      notice.textContent=setup.hidden?'':'The settings changed. Review both versions again.';
      active(false);
    }
    group.hidden=!value||!editable;
    previous=snapshot;
    pair=value;
    return unchanged;
  }
  function plan(){
    const choices=selected(facts),people=selected(cast);
    const options=alternatives(view.rows,choices),brief=question.value.trim();
    at('A').textContent=options.optionA||'Select a setting';
    at('B').textContent=options.optionB||'Select a setting';
    let issue='';
    if(!preciseJob(options))issue=Math.max(options.optionA.length,options.optionB.length)>view.optionLimit?
      'Choose fewer details. Each line can be up to '+view.optionLimit+' characters.':'Choose a detail that distinguishes A from B.';
    else if(!brief)issue='Enter the question you want the crew to answer.';
    else if(!people.length)issue='Invite at least one person.';
    notice.textContent=issue;
    save.disabled=!!issue;
    packet=issue?null:{kind:'study-crew',pair,selected:choices,options,people,question:brief};
  }
  function invite(id){
    const box=[...cast.querySelectorAll('input')].find(check=>check.value===id);
    if(box)return box.checked=true;
    const person=view.roster.flatMap(group=>group.people).find(r=>r.id===id);
    label(cast,id,person.name,true);
  }
  function fill(){
    facts.replaceChildren();
    for(const row of view.rows)label(facts,row.name,row.label+(row.personal?' · includes your words':''),!row.personal);
    if(!cast.children.length){
      question.maxLength=view.briefLimit;
      question.value=view.question;
      const all=view.roster.flatMap(group=>group.people);
      for(const id of view.team)label(cast,id,all.find(r=>r.id===id).name,view.selected.includes(id));
      extra.append(new Option('Choose from any department…',''));
      for(const {name,people} of view.roster){
        const list=document.createElement('optgroup');
        list.label=name;
        for(const person of people)list.append(new Option(person.name,person.id));
        extra.append(list);
      }
    }
    active(true);
    plan();
  }
  setup.oninput=()=>{dirty=true;plan();};
  extra.onchange=()=>{
    if(extra.value){invite(extra.value);dirty=true;}
    extra.value='';
    plan();
  };
  at('close').onclick=()=>{
    active(false);
    notice.textContent='';
    open.focus({preventScroll:true});
  };
  async function perform(button,job){
    if(busy||shell.disabled||!pair)return;
    busy=shell.disabled=true;
    saved.hidden=true;
    notice.textContent=button===save?'Saving privately…':'Checking both versions…';
    let focus=button;
    try{focus=await job();}
    catch(error){
      notice.textContent=error instanceof TypeError||error.name==='SyntaxError'||error.name==='TimeoutError'?
        'Could not confirm the result. Try again with the same settings.':error.message;
    }finally{
      busy=shell.disabled=false;
      focus.focus();
    }
  }
  open.onclick=()=>perform(open,async()=>{
    view=await submit({kind:'study-preview',pair});
    fill();
    return facts.querySelector('input');
  });
  save.onclick=()=>perform(save,async()=>{
    if(!packet)return save;
    const text=JSON.stringify(packet);
    if(retry?.text!==text)retry={text,request:requestId()};
    const {request}=retry;
    const reply=await submit({...packet,request});
    if(reply?.request!==request||!uuid(reply.id))throw new Error('No matching receipt. Try again with the same settings.');
    reference=JSON.stringify(pair);
    active(false);
    at('call').href=lineup+'?call='+reply.id;
    at('desk').href=lineup+'?desk='+reply.id;
    saved.hidden=false;
    notice.textContent='Saved both versions privately. No agents have run.';
    dirty=false;
    markSaved();
    kept?.();
    return at('call');
  });
  return {restored,update,adoption:()=>offer,dirty:()=>dirty,busy:()=>busy,onSaved(fn){kept=fn;}};
}
