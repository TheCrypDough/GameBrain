import {followEditor} from './detail-editor.mjs';

const root=document.querySelector('[data-crop-setup]');
const form=root.querySelector('form');
const result=root.querySelector('[data-crop-result]');
const stop=root.querySelector('[data-crop-stop]');
const submit=form.querySelector('[type="submit"]');
const editor=followEditor(root,form);
let job;
function controls(){
  stop.hidden=!job;
  for(const el of form.elements)if(el!==stop)el.disabled=!!job;
}
stop.onclick=()=>{
  job?.abort();
  job=null;
  controls();
  result.textContent='Canceled. Pick a path and try again.';
  submit.focus();
};
form.onsubmit=async event=>{
  event.preventDefault();
  if(job||form.hidden)return;
  const body=new URLSearchParams(new FormData(form));
  const task=job=new AbortController();
  controls();
  result.textContent='Rendering the saved crop and checking every position…';
  try{
    const response=await fetch(form.action,{method:'POST',body,signal:task.signal,
      headers:{Accept:'application/json'},redirect:'error'});
    const data=await response.json();
    if(job!==task)return;
    if(!response.ok)throw Error(data.error||'Could not prepare the scene. Reopen the camera take.');
    if(!data.proof||data.stats?.kind!==body.get('start')||data.points?.length!==data.frames||
      data.path?.length!==data.frames)throw Error('Check the saved framing and open the shot again.');
    editor.fromClip(data,body);
    form.hidden=true;
    const {lost,count,kind}=data.stats;
    result.textContent=data.width+' × '+data.height+(data.sound?' · Clip sound. ':' · Silent. ')+
      (kind==='original'?'Copied the original choice. ':'')+
      (lost?lost+' marked '+(lost===1?'position fell':'positions fell')+' outside the crop. ':'')+
      (count?'Check the ring before saving. The source stays unchanged.':'Tap a visible clue to begin.');
    const title=root.querySelector('[data-dt-title]');
    title.textContent='Check the choice';
    if(!count)root.querySelector('[data-dt-status]').textContent='';
    title.focus({preventScroll:true});
    result.scrollIntoView({block:'nearest'});
  }catch(error){
    if(job===task)result.textContent=error.message;
  }finally{
    if(job===task){job=null;controls();}
  }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)editor.quiet();});
window.addEventListener('pagehide',()=>{job?.abort();editor.quiet();});
