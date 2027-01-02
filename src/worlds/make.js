const movie=document.querySelector('[data-preview]');
const load=document.querySelector('[data-load]');
const note=document.querySelector('[data-note]');
const form=document.querySelector('[data-make]');
const result=form.querySelector('[data-result]');
const submit=form.querySelector('button');
let job;
async function request(download){
  if(job)return;
  const output=download?result:note;
  const url=download?form.action:movie.dataset.preview;
  const body=new URLSearchParams(download?new FormData(form):{mode:'preview'});
  const controller=job=new AbortController();
  const changed=()=>controller.abort();
  if(download)form.addEventListener('input',changed);
  load.disabled=submit.disabled=true;
  if(download)movie.pause();
  output.textContent=download?'Building your copy…':'Preparing the trim…';
  try{
    const reply=await fetch(url,{method:'POST',mode:'same-origin',redirect:'error',body,signal:controller.signal});
    if(!reply.ok||!reply.headers.get('Content-Type')?.startsWith(download?'application/octet-stream':'video/mp4'))throw Error();
    const blob=await reply.blob();
    if(job!==controller||controller.signal.aborted)return;
    const link=URL.createObjectURL(blob);
    if(download){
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
    if(job===controller)output.textContent='Could not prepare this story. Check the pin, scene approval, plain text, Studio sign-in and FFmpeg. One trim can render at a time.';
  }finally{
    form.removeEventListener('input',changed);
    if(job===controller){
      if(controller.signal.aborted)output.textContent='The story changed. Check your new selection before downloading.';
      job=null;
      load.disabled=submit.disabled=false;
    }
  }
}
load.onclick=()=>request(false);
form.onsubmit=event=>{event.preventDefault();request(true)};
window.addEventListener('pagehide',()=>{
  job?.abort();
  job=null;
  movie.pause();
  if(movie.src)URL.revokeObjectURL(movie.src);
  movie.removeAttribute('src');
  movie.hidden=true;
  load.hidden=load.disabled=submit.disabled=false;
  result.textContent=note.textContent='';
});
