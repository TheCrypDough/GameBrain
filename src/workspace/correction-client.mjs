// A linked draft is a private reference. Send only the new text to the
// shared question. The host verifies the reference in the source workflow.
export function correctBrief(root,path,request){
  const section=root.querySelector('[data-correction-editor]');
  if(!section)return;
  const el=name=>section.querySelector('[data-correct-'+name+']');
  const form=section.querySelector('[data-ws-correct]'),field=form.elements.correction;
  const submit=form.querySelector('button[type=submit]');
  const original=form.dataset.reference??null;
  let task=original,stamp=form.dataset.sourceStamp??null,saved=false;
  const changed=()=>task!==original||field.value.trim()!==field.defaultValue;
  function count(){
    el('room').textContent=field.maxLength-field.value.length+' characters left';
    submit.disabled=!field.value.trim()||!changed();
  }
  function pick(button){
    task=button?.dataset.correctTask??null;
    stamp=button?.dataset.correctStamp??null;
    el('private').hidden=!task;
    el('author').textContent=button?.dataset.correctAuthor??'';
    el('quote').textContent=button?.dataset.correctQuote??'';
    count();
    section.open=true;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
  }
  for(const link of root.querySelectorAll('a[href="#correct-brief"]'))link.onclick=()=>{section.open=true;};
  for(const button of root.querySelectorAll('[data-correct-task]'))button.onclick=()=>{if(!form.inert)pick(button);};
  el('clear').onclick=()=>pick(null);
  field.oninput=count;
  count();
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
        plan:{key:'correct',task,stamp,text:field.value}});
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
