import {phrases,omitLine,compareWords} from './wording.mjs';

// A linked draft is a private reference. Send only the new text to the
// shared question. The host verifies the reference in the source workflow.
export function correctBrief(root,path,request){
  const section=root.querySelector('[data-correction-editor]');
  if(!section)return;
  const el=name=>section.querySelector('[data-correct-'+name+']');
  const form=section.querySelector('[data-ws-correct]'),field=form.elements.correction;
  const exclusions=form.elements.omit,quote=el('quote');
  let excerpt='';
  const read=()=>exclusions.value.trim()?phrases(exclusions.value.split(',').map(v=>v.trim())):[];
  const submit=form.querySelector('button[type=submit]');
  const original=form.dataset.reference??null;
  let task=original,stamp=form.dataset.sourceStamp??null,saved=false;
  let initialTask=original;
  const changed=()=>task!==initialTask||field.value.trim()!==field.defaultValue||exclusions.value!==exclusions.defaultValue;
  function highlight(){
    if(!excerpt)return;
    const parts=compareWords(excerpt,form.dataset.sourceBrief,read()??[]);
    quote.replaceChildren(...parts.map(({text,kind})=>{
      if(!kind)return document.createTextNode(text);
      const node=document.createElement(kind==='shared'?'mark':'s');
      node.textContent=text;
      return node;
    }));
  }
  function count(){
    const omit=read();
    const cost=omit?.length?omitLine(omit).length+1:0;
    const room=Math.min(field.maxLength,Number(form.dataset.capacity)-cost)-field.value.trim().length;
    el('room').textContent=!omit?'Use up to six different phrases, 48 characters each.':
      room<0?'Shorten by '+(-room)+' characters.':room+' characters left';
    submit.disabled=!field.value.trim()||!changed()||!omit||room<0;
  }
  function pick(button){
    selected='';
    task=button?.dataset.correctTask??null;
    stamp=button?.dataset.correctStamp??null;
    el('private').hidden=!task;
    el('author').textContent=button?.dataset.correctAuthor??'';
    excerpt=button?.dataset.correctQuote??'';
    el('matches').hidden=!excerpt;
    quote.replaceChildren();
    highlight();
    count();
    section.open=true;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
  }
  for(const link of root.querySelectorAll('a[href="#correct-brief"]'))link.onclick=()=>{section.open=true;};
  // Replies can be replaced by Refresh while the private form stays mounted.
  root.addEventListener('change',event=>{
    if(event.target.matches('[data-draft-phrase]'))
      event.target.closest('[data-draft-words]').querySelector('[data-draft-exclude]').disabled=!event.target.value;
  });
  root.addEventListener('click',event=>{
    if(form.inert)return;
    const button=event.target.closest('[data-correct-task]');
    if(button){pick(button);return;}
    const rewrite=event.target.closest('[data-draft-reword]');
    if(rewrite){
      const origin=rewrite.closest('[data-delivery]').querySelector('[data-correct-task]');
      if(!origin)return;
      if(changed()||field.value.trim()||exclusions.value.trim()){
        section.open=true;
        field.focus();
        el('state').textContent='Your existing correction is still here. Review it before starting another.';
        return;
      }
      pick(origin);
      const text=rewrite.dataset.draftReword||'Rephrase the shared draft in different words. Keep the meaning and any fixed wording.';
      if(text.length<=Math.min(field.maxLength,Number(form.dataset.capacity))){
        field.value=text;
        field.select();
        count();
      }
      el('state').textContent='Describe how you want the wording to change before saving.';
      return;
    }
    const open=event.target.closest('[data-draft-exclude]');
    if(!open)return;
    const value=open.closest('[data-draft-words]').querySelector('[data-draft-phrase]').value;
    const origin=open.closest('[data-delivery]').querySelector('[data-correct-task]');
    if(!value||!origin)return;
    pick(origin);
    exclude(value);
  });
  for(const link of root.querySelectorAll('[data-edit-question]')){
    const target=[...root.querySelectorAll('[data-correct-task]')].find(button=>
      link.dataset.editQuestion===button.dataset.correctTask+'.'+button.dataset.correctStamp);
    if(!target)continue;
    link.hidden=false;
    link.onclick=()=>target.click();
  }
  el('clear').onclick=()=>{initialTask=original;pick(null);};
  field.oninput=count;
  exclusions.oninput=()=>{count();highlight();};
  const use=el('use');
  let selected='';
  document.addEventListener('selectionchange',()=>{
    const selection=getSelection();
    if(!selection?.rangeCount||selection.isCollapsed)return;
    const range=selection.getRangeAt(0);
    selected=quote.contains(range.commonAncestorContainer)?selection.toString().trim().replace(/\s+/gu,' '):'';
  });
  use.onclick=()=>exclude(selected);
  function exclude(phrase){
    const previous=read();
    if(!previous||!phrase||!excerpt.includes(phrase)||!phrases([...previous,phrase])){
      el('state').textContent='Select one new phrase of up to 48 characters in this reply first.';
      return;
    }
    exclusions.value=[...previous,phrase].join(', ');
    selected='';
    el('state').textContent='Check the exclusion before saving.';
    count();
    highlight();
  }
  count();
  // A comparison can open the matching answer for a private correction.
  // Never substitute another draft if that answer changed or left history.
  if(location.hash.startsWith('#recheck-')){
    const match=[...root.querySelectorAll('[data-correct-task]')].find(button=>
      location.hash==='#recheck-'+button.dataset.correctTask+'.'+button.dataset.correctStamp);
    if(match){
      initialTask=match.dataset.correctTask;
      pick(match);
      el('state').textContent='Check whether the reason supports the recommendation. Only your correction goes into the new request.';
    }else{
      section.open=true;
      el('state').textContent='That exact answer is no longer here. Return to Crew replies for a fresh comparison.';
      section.scrollIntoView({block:'center'});
    }
  }
  window.addEventListener('beforeunload',event=>{
    if(!saved&&changed()){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{if(event.persisted&&saved)location.reload();});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.inert||submit.disabled)return;
    form.inert=true;
    el('state').textContent='Saving a private version…';
    try{
      const result=await request(path+'/save',{request:root.dataset.wsId,parent:form.dataset.wsCorrect,
        plan:{key:'correct',task,stamp,text:field.value,omit:read()}});
      if(typeof result?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(result.id))
        throw new Error('Could not confirm the new version. Try again.');
      saved=true;
      location.assign(path+'/'+result.id);
    }catch(error){
      form.inert=false;
      el('state').textContent=error.message||'Try saving again.';
    }
  };
}
