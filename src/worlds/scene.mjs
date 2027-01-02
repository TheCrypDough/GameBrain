import {decisionKeys} from './decision-keys.mjs';

function openings(form,text){
  const crew=form.querySelector('.story-crew');
  const buttons=crew?.querySelectorAll('[data-try-line]');
  if(!buttons?.length)return;
  const {first}=crew.dataset;
  const restore=crew.querySelector('[data-original-line]');
  const label=crew.querySelector('[data-trial-note]');
  const original=text.defaultValue;
  let last=original;
  function refresh(){
    const clean=text.value===original;
    if(clean)last=original;
    const changed=text.value!==last||!original.startsWith(first);
    for(const button of buttons){
      button.disabled=changed;
      const active=!changed&&!clean&&text.value===button.dataset.tryLine+original.slice(first.length);
      button.setAttribute('aria-pressed',String(active));
      button.textContent=active?'In the draft':'Try this opening';
    }
    restore.hidden=clean||changed;
    label.textContent=changed?'Your opening has edits. Save a new version to ask about them.':
      clean?'Try a suggestion here before deciding what to keep.':'Trying a suggestion. Save a new version to keep it.';
  }
  function show(line){
    if(text.disabled||text.value!==last||!original.startsWith(first))return;
    last=line+original.slice(first.length);
    text.value=last;
    text.dispatchEvent(new Event('input',{bubbles:true}));
    text.focus();
    text.setSelectionRange(0,line.length);
    text.scrollTop=0;
    text.scrollIntoView({block:'center'});
  }
  for(const button of buttons)button.onclick=()=>show(button.dataset.tryLine);
  restore.onclick=()=>show(first);
  text.addEventListener('input',refresh);
  window.addEventListener('pageshow',refresh);
  refresh();
}

const select=document.querySelector('[data-choice]');
if(select){
  const form=select.form;
  const route=form.querySelector('[data-route]');
  const fields=route.querySelector('dl');
  const note=form.querySelector('[data-cue]');
  const train=form.querySelector('[data-train]');
  const reading=form.querySelector('[data-reading]');
  const bring=reading.querySelector('[data-insert]'),undo=reading.querySelector('[data-undo]');
  const text=form.elements.passage;
  let request,before,initial=select.dataset.initial;
  function insert(value){
    text.value=value;
    text.dispatchEvent(new Event('input',{bubbles:true}));
    text.focus();
    text.scrollIntoView({block:'center'});
  }
  undo.onclick=()=>{
    if(!undo.hidden&&before!==undefined)insert(before);
  };
  text.addEventListener('input',()=>{undo.hidden=true;form.elements.consent.checked=false});
  openings(form,text);
  bring.onclick=async()=>{
    const current=request;
    const original=text.value;
    bring.disabled=true;
    try{
      const url=new URL(form.action);
      url.searchParams.set('choice',select.value);
      url.searchParams.set('passage',form.elements.decision.value);
      const response=await fetch(url,{signal:current.signal,mode:'same-origin',redirect:'error'});
      if(!response.ok)throw Error();
      const source=await response.json();
      if(current!==request)return;
      if(text.disabled||text.value!==original){
        note.textContent='The opening changed. Your edits are still here.';
        return;
      }
      before=original;
      insert(source.text);
      undo.hidden=false;
      note.textContent='Copied the approved passage into the opening. Check it before sharing.';
    }catch{
      if(current===request)note.textContent='Open Story Lab and check the chapter and approval again.';
    }finally{
      if(current===request)bring.disabled=false;
    }
  };
  function reset(){
    request?.abort();
    request=null;
    reading.hidden=undo.hidden=true;
    bring.disabled=false;
    fields.replaceChildren();
    route.hidden=route.disabled=true;
    train.hidden=train.disabled=Boolean(select.value);
    form.elements.decision.value='';
    form.elements.includeChoices.checked=false;
    form.elements.consent.checked=false;
    select.setCustomValidity(select.value?'Wait for the approval check.':'');
    note.textContent=select.value?'Checking the current scene…':'';
  }
  async function change(){
    reset();
    if(!select.value)return;
    if(select.value==='expired'){
      note.textContent='Choose a new scene or Signal Keeper.';
      select.setCustomValidity(note.textContent);
      return;
    }
    const controller=request=new AbortController();
    try{
      const url=new URL(form.action);
      url.searchParams.set('choice',select.value);
      const response=await fetch(url,{signal:controller.signal,mode:'same-origin',redirect:'error'});
      if(!response.ok)throw Error();
      const {decision,scene,chapter}=await response.json();
      if(request!==controller)return;
      if(initial===select.value&&select.dataset.review!==decision)throw Error();
      reading.hidden=!chapter;
      for(const [key,title] of decisionKeys){
        const term=document.createElement('dt');
        term.textContent=title+(key===scene.film?' · Film route':'');
        const value=document.createElement('dd');
        value.dir='auto';
        value.textContent=scene[key];
        fields.append(term,value);
      }
      form.elements.decision.value=decision;
      route.hidden=route.disabled=false;
      select.setCustomValidity('');
      note.textContent='Watch follows the film route. Play lets the visitor decide. The opening above is the text they read.';
    }catch{
      if(request!==controller)return;
      note.textContent='Check your sign-in and the approval in Story Lab, then choose the scene again.';
      select.setCustomValidity('Choose an approved scene or Signal Keeper.');
    }
  }
  select.onchange=()=>{initial='';change()};
  window.addEventListener('pageshow',event=>{if(event.persisted)change()});
  window.addEventListener('pagehide',reset);
  select.disabled=false;
  if(select.value)change();
}
