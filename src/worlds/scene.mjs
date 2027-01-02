import {decisionKeys} from './decision-keys.mjs';

const select=document.querySelector('[data-choice]');
if(select){
  const form=select.form;
  const route=form.querySelector('[data-route]');
  const fields=route.querySelector('dl');
  const note=form.querySelector('[data-cue]');
  const train=form.querySelector('[data-train]');
  let request;
  function reset(){
    request?.abort();
    request=null;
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
    const controller=request=new AbortController();
    try{
      const url=new URL(form.action);
      url.searchParams.set('choice',select.value);
      const response=await fetch(url,{signal:controller.signal,mode:'same-origin',redirect:'error'});
      if(!response.ok)throw Error();
      const {decision,scene}=await response.json();
      if(request!==controller)return;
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
  select.onchange=change;
  window.addEventListener('pageshow',()=>{if(select.value)change()});
  window.addEventListener('pagehide',reset);
  select.disabled=false;
  if(select.value)change();
}
