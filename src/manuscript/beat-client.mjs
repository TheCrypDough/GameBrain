import {writingDesk} from './writer-client.mjs';

const desk=document.querySelector('[data-beat-desk]');
const find=name=>desk.querySelector('[data-beat-'+name+']');
const form=find('save'),fields=form.querySelector('fieldset');
const title=form.elements.namedItem('title'),body=form.elements.namedItem('body');
const undo=find('undo'),message=find('message'),result=find('result');
const original={title:title.value,body:body.value};
let last,saved=false,busy=false;

function count(){
  find('length').textContent=body.value.length.toLocaleString()+' of '+body.maxLength.toLocaleString()+' characters';
}
function changed(){
  last=null;
  undo.disabled=true;
  count();
}
window.addEventListener('beforeunload',event=>{
  if(!saved&&(busy||title.value!==original.title||body.value!==original.body)){
    event.preventDefault();
    event.returnValue=true;
  }
});
body.oninput=changed;
undo.onclick=()=>{
  if(!last||body.value!==last.after||busy||saved)return;
  body.value=last.before;
  body.focus();
  body.setSelectionRange(last.start,last.end);
  changed();
  message.textContent='Restored your previous text.';
};
function append(text,by){
  if(saved||busy)return false;
  const before=body.value;
  const after=before+(before.trim()?'\n\n':'')+text;
  if(after.length>body.maxLength)return false;
  last={before,after,start:body.selectionStart,end:body.selectionEnd};
  body.value=after;
  body.focus();
  body.setSelectionRange(after.length-text.length,after.length);
  body.scrollTop=body.scrollHeight;
  count();
  undo.disabled=false;
  message.textContent='Added '+by+' to this draft. Editing the text ends this undo.';
  return true;
}

form.onsubmit=async event=>{
  event.preventDefault();
  if(busy||saved||!event.submitter)return;
  const input=new URLSearchParams(new FormData(form));
  input.set('fork',event.submitter.value);
  desk.setAttribute('aria-busy','true');
  busy=fields.disabled=true;
  message.textContent='Saving the chapter and its place in your outline…';
  try{
    const r=await fetch(location.pathname+location.search,{method:'POST',body:input,
      headers:{Accept:'application/json'},redirect:'error'});
    if(!r.ok){
      message.textContent=r.status===409?'Another save came first. Keep your text here and save separately.':
        'Check the chapter title and text. Your draft is still here.';
      return;
    }
    const row=await r.json();
    if(row.chapter!==input.get('chapter')||row.plan!==input.get('plan'))throw Error();
    saved=true;
    find('chapter').href=desk.dataset.base+'/'+row.chapter;
    find('outline').href=desk.dataset.base+'/outlines?plan='+row.plan;
    message.textContent='Draft saved and linked. Review it before adapting the scene.';
    result.hidden=false;
    find('chapter').focus();
  }catch{
    message.textContent='Could not confirm the save. Keep this tab open and check your outlines before trying again.';
  }finally{
    busy=false;
    desk.removeAttribute('aria-busy');
    fields.disabled=saved;
    if(saved)desk.dataset.finished='yes';
  }
};
writingDesk(desk,[],append);
count();
fields.disabled=false;
