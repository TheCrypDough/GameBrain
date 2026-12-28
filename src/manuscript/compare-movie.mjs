import {frameTime} from '../frame-notes/notes.mjs';

// Video playback owns the clock while footage is visible. The separate
// directions player takes over only when the creator switches to it.
export function linkFootage({movie,display,script,find,clock,syncTransfer}){
  const failure=find('[data-film-error]'),toggle=find('[data-toggle-print]');
  const play=find('[data-film-play]'),hint=find('[data-film-hint]');
  const form=find('[data-miniature-set]');
  if(form)downloadSet(form,movie,clock);
  const silent=hint.textContent;
  const guide='Use the frame controls to pause on a detail. The shot buttons jump to the first frame.';
  hint.textContent=guide;
  let pending,task;
  function seek(){
    if(pending===undefined||!movie.readyState||movie.error||display.hidden)return;
    movie.currentTime=frameTime({fps:24,duration:movie.duration},pending);
    pending=undefined;
  }
  function setFrame(frame){
    movie.pause();
    pending=frame;
    seek();
    syncTransfer();
  }
  function follow(){
    cancelAnimationFrame(task);
    if(display.hidden||pending!==undefined||movie.seeking||movie.error)return;
    const frame=Math.floor(movie.currentTime*24+.0001);
    if(frame!==clock.frame())clock.seek(frame);
    if(!movie.paused&&!movie.ended)task=requestAnimationFrame(follow);
  }
  movie.addEventListener('loadedmetadata',seek);
  for(const name of ['play','pause','ended','seeked'])movie.addEventListener(name,follow);
  movie.onerror=()=>{failure.hidden=false};
  if(movie.error)failure.hidden=false;
  toggle.onclick=()=>{
    movie.pause();
    clock.stop();
    display.hidden=!display.hidden;
    script.hidden=play.hidden=!display.hidden;
    if(display.hidden){
      cancelAnimationFrame(task);
      clock.seek(pending??(movie.error?clock.frame():Math.floor(movie.currentTime*24+.0001)));
      pending=undefined;
      toggle.textContent='Show movie here';
      hint.textContent=silent;
    }else{
      setFrame(clock.frame());
      toggle.textContent='Show directions here';
      hint.textContent=guide;
    }
    syncTransfer();
  };
  return setFrame;
}

function downloadSet(form,movie,clock){
  const button=form.querySelector('button'),report=form.querySelector('[role=status]');
  form.onsubmit=async event=>{
    event.preventDefault();
    if(button.disabled)return;
    button.disabled=true;
    movie.pause();
    clock.stop();
    report.textContent='Building the editable set on the Studio host…';
    try{
      const reply=await fetch(form.action,{method:'POST',body:new URLSearchParams(),headers:{Accept:'application/json'}});
      if(reply.status!==200||reply.headers.get('Content-Type')!=='application/zip'){
        const result=await reply.json().catch(()=>null);
        report.textContent=result?.error||'Check Blender and sign in again if needed.';
        return;
      }
      const link=document.createElement('a');
      link.download=form.dataset.miniatureSet;
      link.href=URL.createObjectURL(await reply.blob());
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      report.textContent='Open the ZIP and choose '+form.dataset.projectFile+'. Try frame '+form.dataset.tryFrame+'.';
    }catch{
      report.textContent='Could not fetch the set. Check the Studio connection and retry.';
    }finally{button.disabled=false}
  };
}
