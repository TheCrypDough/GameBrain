import {mountDesk} from './moment-desk.mjs';
import {openingDesk} from './first-client.mjs';
import {scenePanel} from '../manuscript/crew-client.mjs';
import {momentDraft,momentScene} from './sketch.mjs';
import {downloadDraft} from './draft-file.mjs';

// A comparison belongs to the specific discussion we saw. Never add the
// inputs to FormData, the next brief, a different proposal or model context.
function editReading(form,el,outcomes,sync){
  const panel=el('rewrite'),note=el('edit-note'),reset=el('reset');
  const inputs=[...panel.querySelectorAll('[data-rewrite]')];
  const copies=new Map();
  let current,source;
  const read=()=>Object.fromEntries(inputs.map(field=>[field.dataset.rewrite,field.value.trim()]));
  const revise=(words,film)=>outcomes({...words,title:'',actor:'',want:'',film});
  const revised=()=>revise(read(),source.film);
  const draft=()=>({...revised(),setting:form.elements.setting.value});
  function download(lines,status){
    try{
      downloadDraft(lines,'gamebrain-my-version.json');
      status.textContent='Check Downloads for gamebrain-my-version.json. Open it on either writing desk.';
    }catch(error){status.textContent=error.message}
  }
  function refresh(){
    let message='';
    el('file').disabled=true;
    try{
      const lines=momentDraft(draft());
      el('file').disabled=false;
      if(inputs.some(field=>!field.value.trim()))throw new Error('Finish the opening, both actions and both outcomes to play. You can save a draft copy now.');
      momentScene(lines);
    }catch(error){message=error.message}
    note.toggleAttribute('data-invalid',!!message);
    note.textContent=message||'Film follows '+(source.film==='left'?'A':'B')+'. Try both choices after Skip.';
    reset.disabled=!copies.has(current);
  }
  function show(){
    const copy=copies.get(current)?.words||source;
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
    else copies.set(current,{words,film:source.film,setting:form.elements.setting.value});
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
  el('file').onclick=()=>download(draft(),note);
  const keyFor=data=>data.id+'/'+data.reviewed;
  return {
    // Local words must stay recoverable even when the crew's permission or
    // evidence has changed. No replay, fill or fresh request from this list.
    recover(data){
      const list=el('copies');
      list.replaceChildren();
      for(const [key,{words,film,setting}] of copies){
        if(data?.proposal&&key===keyFor(data))continue;
        const details=document.createElement('details'),summary=document.createElement('summary');
        summary.textContent='Earlier copy · '+(words.opening||words.left||'Unfinished opening');
        const body=document.createElement('p'),button=document.createElement('button'),status=document.createElement('p');
        body.className='prose';
        body.textContent=['left','right'].map((path,i)=>'AB'[i]+' · '+words[path]+' → '+words[path+'Value']).join('\n');
        button.type='button';
        button.className='quiet';
        button.textContent='Save earlier draft copy';
        status.setAttribute('role','status');
        button.onclick=()=>download({...revise(words,film),setting},status);
        details.append(summary,body,button,status);
        list.append(details);
      }
      list.hidden=!list.children.length;
    },
    display(data,visible){
      panel.hidden=!visible;
      if(!visible)return;
      const key=keyFor(data);
      if(key===current)return;
      current=key;
      source=data.proposal.fields;
      show();
    },
    invalid:()=>note.hasAttribute('data-invalid'),
    revised,
    unfilled:()=>[...copies.values()].some(({words})=>Object.entries(words).some(([key,text])=>
      form.elements.namedItem(key).value.trim()!==text))
  };
}

mountDesk(()=>import('../rooms/story-stage.mjs').then(module=>module.stageWalk),
  (...args)=>scenePanel(...args,editReading),openingDesk);
