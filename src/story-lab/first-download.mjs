import {openingFilm} from './first-cut.mjs';
import {filmCaptions} from './film-times.mjs';
import {seconds} from './first-look.mjs';

export function filmDownload(root,form,panel){
  const box=root.querySelector('[data-opening-export]').content.firstElementChild.cloneNode(true);
  panel.querySelector('.look-editor').append(box);
  const get=k=>box.querySelector('[data-print-'+k+']');
  const start=get('start'),cancel=get('stop'),status=get('note'),bar=get('bar');
  if(!start)return;
  const movie=get('link'),captions=get('cues');
  const url=new URL('./moment/film',form.action);
  let current,plan,job;
  function release(){
    for(const a of [movie,captions]){
      if(a.hasAttribute('href'))URL.revokeObjectURL(a.href);
      a.removeAttribute('href');
      a.hidden=true;
    }
  }
  function finish(note){
    if(job){
      clearTimeout(job.timer);
      job.controller.abort();
      job=null;
    }
    start.hidden=false;
    start.disabled=!plan;
    cancel.hidden=bar.hidden=true;
    status.textContent=note;
  }
  function reset(draft,valid){
    const pending=!!job;
    current=draft;
    plan=valid?openingFilm(draft):null;
    release();
    finish(pending?'The preview changed. Render the new cut when ready.':
      plan?'Duration '+seconds(plan.frames)+' · '+plan.frames+' frames':'Write two short lines to enable the film.');
  }
  function stop(){
    release();
    finish('');
  }
  cancel.onclick=()=>{finish('Stopped. Your opening is still here.');start.focus()};
  async function progress(work){
    if(job!==work)return;
    try{
      const response=await fetch(url+'?progress='+work.id,{cache:'no-store',redirect:'error',signal:work.controller.signal});
      const result=response.ok&&await response.json();
      if(job===work&&result&&result.total===plan.frames){
        bar.value=result.done;
        status.textContent=result.done===result.total?'Checking the film…':'Rendering '+result.done+' of '+result.total+' frames…';
      }
    }catch{/* Only the download response can confirm the render. */}
    if(job===work)work.timer=setTimeout(()=>progress(work),760);
  }
  start.onclick=async()=>{
    if(job||!plan)return;
    if(typeof crypto.randomUUID!=='function'){
      status.textContent='Open Studio through localhost or HTTPS on this device to make a film.';
      return;
    }
    const work=job={id:crypto.randomUUID(),controller:new AbortController()};
    start.disabled=true;
    cancel.hidden=bar.hidden=false;
    bar.max=plan.frames;
    bar.value=0;
    status.textContent='Rendering on this Studio host…';
    work.timer=setTimeout(()=>progress(work),500);
    const {opening,clue,look,frames}=current;
    try{
      const response=await fetch(url,{method:'POST',redirect:'error',cache:'no-store',signal:work.controller.signal,
        body:new URLSearchParams({id:work.id,opening,clue,look,frames})});
      if(job!==work)return;
      if(!response.ok){
        finish(response.status===401?'Sign in to Studio again in a new tab.':
          response.status===409?'The film worker is busy or cannot finish. Check local rendering and try again.':
          'Check the two lines and try again. Your edits are still here.');
        return;
      }
      const size=Number(response.headers.get('Content-Length'));
      if(response.headers.get('Content-Type')!=='video/mp4'||Number(response.headers.get('X-GameBrain-Frames'))!==plan.frames||
        !Number.isSafeInteger(size)||size<1||size>64*1024*1024)throw Error('Incomplete receipt');
      const file=await response.blob();
      if(job!==work)return;
      if(file.size!==size)throw Error('Incomplete file');
      const focus=panel.querySelector(':focus');
      movie.href=URL.createObjectURL(file);
      captions.href=URL.createObjectURL(new Blob([filmCaptions(plan)],{type:'text/vtt;charset=utf-8'}));
      finish('Ready · '+seconds(plan.frames)+' · '+plan.frames+' frames. Download before editing or closing.');
      start.hidden=true;
      movie.hidden=captions.hidden=false;
      if(!focus||focus===cancel||focus===start)movie.focus();
    }catch{
      if(job===work){
        release();
        finish('Could not finish the download. Your edits are still here. Try again.');
      }
    }
  };
  return {reset,stop};
}
