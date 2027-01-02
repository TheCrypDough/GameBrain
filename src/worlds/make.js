const movie=document.querySelector('[data-preview]');
const load=document.querySelector('[data-load]');
const note=document.querySelector('[data-note]');
const form=document.querySelector('[data-make]');
const result=form.querySelector('[data-result]');
const submit=form.querySelector('[data-download]');
const keep=form.querySelector('[data-keep-story]');
const screen=form.querySelector('[data-screen-story]');
const stage=document.querySelector('dialog.story-screen');
let job;
function controls(){
  load.disabled=!!job;
  keep.disabled=!!job||form.dataset.pinned!=='true';
  submit.disabled=screen.disabled=!!job||form.dataset.print!=='true';
}
async function request(mode){
  if(job||mode!=='clip'&&form.elements.choice.disabled)return;
  const save=mode==='save',preview=mode==='clip';
  const output=preview?note:result;
  const url=preview?movie.dataset.preview:form.action+(save?'?keep=draft':'');
  const body=new URLSearchParams(preview?{mode:'preview'}:new FormData(form));
  if(save){
    body.delete('consent');
    body.delete('includeChoices');
    body.set('previous',form.dataset.previous);
    body.set('latest',form.dataset.latest);
  }
  const controller=job=new AbortController();
  const changed=()=>{if(!save)controller.abort()};
  if(!preview)form.addEventListener('input',changed);
  const locked=save?[...form.querySelectorAll('input:enabled,textarea:enabled,select:enabled,button:enabled')]:[];
  for(const el of locked)el.disabled=true;
  controls();
  if(!preview)movie.pause();
  output.textContent=preview?'Preparing the trim…':save?'Saving a private version…':'Building your copy…';
  try{
    const reply=await fetch(url,{method:'POST',mode:'same-origin',redirect:'error',body,signal:controller.signal});
    const type=save?'application/json':preview?'video/mp4':'application/octet-stream';
    if(!reply.ok||!reply.headers.get('Content-Type')?.startsWith(type))throw Error();
    if(save){
      const {id}=await reply.json();
      if(job===controller){
        output.textContent='Private version saved.';
        location.assign(form.action+'?draft='+encodeURIComponent(id));
      }
      return;
    }
    const blob=await reply.blob();
    if(job!==controller||controller.signal.aborted)return;
    const link=URL.createObjectURL(blob);
    if(!preview){
      const a=document.createElement('a');
      a.href=link;
      a.download='offline-story.html';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(link),30000);
      output.textContent='Download requested. Open the HTML file to read, watch and play.';
    }else{
      movie.src=link;
      movie.hidden=false;
      load.hidden=true;
      output.textContent='Check the picture and sound. The game will open with this trim.';
      movie.focus();
    }
  }catch{
    if(job===controller)output.textContent=save?
      'Could not save. Keep your words here. Check the latest version, current approval, pin and sign-in in another tab.':
      'Could not prepare this story. Check the pin, scene approval, plain text, Studio sign-in and FFmpeg. One trim can render at a time.';
  }finally{
    form.removeEventListener('input',changed);
    for(const el of locked)el.disabled=false;
    if(job===controller){
      if(controller.signal.aborted)output.textContent='The story changed. Check your selection before downloading.';
      job=null;
      controls();
    }
  }
}
// A native form POST targets only this short-lived, sandboxed screen.
// Nothing is written to the Library or to a URL containing the draft.
function stop(){
  stage.querySelector('iframe')?.remove();
  if(stage.open)stage.close();
}
screen.onclick=()=>{
  if(job||stage.open||form.elements.choice.disabled||!form.reportValidity())return;
  movie.pause();
  const status=stage.querySelector('[data-screen-status]');
  status.textContent='Preparing…';
  const frame=document.createElement('iframe');
  frame.setAttribute('sandbox','allow-scripts');
  frame.name='screen-'+crypto.getRandomValues(new Uint32Array(4)).join('-');
  frame.title='Read, watch and play the draft';
  stage.append(frame);
  stage.showModal();
  frame.onload=()=>{if(frame.isConnected)status.textContent='Private rehearsal'};
  const projection=document.createElement('form');
  projection.method='post';
  projection.target=frame.name;
  projection.action=form.action+'?screen=private';
  for(const [name,value] of new FormData(form)){
    const field=document.createElement('input');
    field.type='hidden';
    field.name=name;
    field.value=value;
    projection.append(field);
  }
  document.body.append(projection);
  projection.submit();
  projection.remove();
};
stage.querySelector('[data-end-story]').onclick=stop;
stage.oncancel=event=>{event.preventDefault();stop()};
window.addEventListener('pagehide',stop);
load.onclick=()=>request('clip');
keep.onclick=()=>{
  for(const field of ['title','passage','choice'])if(!form.elements[field].reportValidity())return;
  request('save');
};
form.onsubmit=event=>{event.preventDefault();request('download')};
window.addEventListener('pagehide',()=>{
  job?.abort();
  job=null;
  movie.pause();
  if(movie.src)URL.revokeObjectURL(movie.src);
  movie.removeAttribute('src');
  movie.hidden=true;
  load.hidden=form.dataset.print!=='true';
  result.textContent=note.textContent='';
  controls();
});
controls();
