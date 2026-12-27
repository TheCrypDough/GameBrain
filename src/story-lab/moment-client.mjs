import {mountDesk} from './moment-desk.mjs';
import {scenePanel} from '../manuscript/crew-client.mjs';
import {momentScene} from './sketch.mjs';
import {downloadDraft} from './draft-file.mjs';

// A comparison belongs to the specific discussion we saw. Never add the
// inputs to FormData, the next brief, a different proposal or model context.
function editReading(form,el,outcomes,sync){
  const panel=el('rewrite'),note=el('edit-note'),reset=el('reset');
  const inputs=[...panel.querySelectorAll('[data-rewrite]')];
  const copies=new Map();
  let current,source;
  const read=()=>Object.fromEntries(inputs.map(field=>[field.dataset.rewrite,field.value.trim()]));
  const revised=()=>outcomes({...read(),title:'',actor:'',want:'',film:source.film});
  const draft=()=>({...revised(),setting:form.elements.setting.value});
  function refresh(){
    let message='';
    try{
      if(inputs.some(field=>!field.value.trim()))throw new Error('Complete the opening, both actions and both outcomes.');
      momentScene(draft());
    }catch(error){message=error.message}
    note.toggleAttribute('data-invalid',!!message);
    note.textContent=message||'Film follows '+(source.film==='left'?'A':'B')+'. Try both choices after Skip.';
    el('file').disabled=!!message;
    reset.disabled=!copies.has(current);
  }
  function show(){
    const copy=copies.get(current)||source;
    for(const field of inputs)field.value=copy[field.dataset.rewrite];
    refresh();
  }
  panel.onkeydown=event=>{
    if(event.key!=='Enter'||event.isComposing||event.target.tagName!=='INPUT')return;
    event.preventDefault();
    inputs[inputs.indexOf(event.target)+1].focus();
  };
  panel.oninput=()=>{
    const words=read();
    if(Object.keys(words).every(key=>source[key]===words[key]))copies.delete(current);
    else copies.set(current,words);
    refresh();
    sync();
  };
  reset.onclick=()=>{
    if(!copies.has(current)||!confirm('Discard your changes to this version? The writing desk stays as it is.'))return;
    copies.delete(current);
    show();
    sync();
    inputs[0].focus();
  };
  el('file').onclick=()=>{
    try{
      downloadDraft(draft(),'gamebrain-my-version.json');
      note.textContent='Check Downloads for gamebrain-my-version.json. Open it on either writing desk.';
    }catch(error){note.textContent=error.message}
  };
  return {
    display(data,visible){
      panel.hidden=!visible;
      if(!visible)return;
      const key=data.id+'/'+data.reviewed;
      if(key===current)return;
      current=key;
      source=data.proposal.fields;
      show();
    },
    invalid:()=>note.hasAttribute('data-invalid'),
    revised,
    unfilled:()=>[...copies.values()].some(words=>Object.entries(words).some(([key,text])=>
      form.elements.namedItem(key).value.trim()!==text))
  };
}

mountDesk(()=>import('../rooms/story-stage.mjs').then(module=>module.stageWalk),
  (...args)=>scenePanel(...args,editReading));
