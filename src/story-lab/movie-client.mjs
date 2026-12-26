// Rendering belongs to this tab. An aborted connection is checked before
// every segment, between frames, and again before the revision is kept.
export function movieControls(lab){
  const form=lab.querySelector('[data-print-movie]');
  if(!form)return;
  const start=form.querySelector('[data-make-movie]'),stop=form.querySelector('[data-stop-movie]');
  const bar=form.querySelector('progress'),message=form.querySelector('[role=status]');
  const progress=new URL('./movie-progress',form.action);
  let active;
  window.addEventListener('pagehide',()=>active?.abort());
  stop.onclick=()=>active?.abort();
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(active)return;
    const controller=new AbortController(),signal=controller.signal;
    active=controller;
    bar.value=0;
    bar.hidden=stop.hidden=false;
    start.disabled=true;
    message.textContent='Preparing the opening and both endings. Keep this page open.';
    let timer;
    async function report(){
      if(signal.aborted)return;
      try{
        const reply=await fetch(progress,{signal,cache:'no-store'});
        const status=reply.ok&&await reply.json();
        if(!signal.aborted&&status&&status.total===bar.max){
          bar.value=status.done;
          message.textContent=status.done===status.total?'Checking the finished movie…':
            'Rendering frame '+(status.done+1)+' of '+status.total+'. Keep this page open.';
        }
      }catch{/* Only the original request confirms a saved revision. */}
      if(!signal.aborted)timer=setTimeout(report,700);
    }
    try{
      const response=fetch(form.action,{method:'POST',signal,body:new URLSearchParams(new FormData(form))});
      report();
      const result=await response;
      const target=new URL(result.url);
      const root=new URL('../../',form.action).pathname;
      if(!result.ok||!result.redirected||target.origin!==location.origin||
         !target.pathname.startsWith(root+'revisions/')||!target.pathname.endsWith('/play'))throw Error('Check the revision');
      message.textContent='Opening the private movie…';
      location.assign(target);
    }catch{
      message.textContent=signal.aborted?'Stop requested. Reopen this take to check whether the movie had already finished.':
        'The movie was not confirmed. Reopen this take to check its approval and try again when the renderer is free.';
    }finally{
      clearTimeout(timer);
      controller.abort();
      stop.hidden=bar.hidden=true;
      start.disabled=false;
      active=null;
    }
  });
}
