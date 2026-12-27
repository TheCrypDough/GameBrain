// Rendering belongs to this tab. An aborted connection is checked before
// every segment, between frames, and again before the revision is kept.
export function movieControls(lab){
  const form=lab.querySelector('[data-print-movie], [data-route-film]');
  if(!form)return;
  const route=form.hasAttribute('data-route-film');
  const inputs=route?[...lab.querySelectorAll('[data-route-film] select, [data-use-route], [data-path-form] select, [data-path-preview], [data-reuse-paths]')]:[];
  const start=form.querySelector('[data-make-movie]'),stop=form.querySelector('[data-stop-movie]');
  const bar=form.querySelector('progress'),message=form.querySelector('[role=status]');
  const progress=new URL(route?'?progress=1':'./movie-progress',form.action);
  let active;
  window.addEventListener('pagehide',()=>active?.abort());
  stop.onclick=()=>active?.abort();
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(active||form.hidden)return;
    const body=new URLSearchParams(new FormData(form));
    const locked=inputs.filter(element=>!element.disabled);
    for(const element of locked)element.disabled=true;
    const controller=new AbortController(),signal=controller.signal;
    active=controller;
    bar.value=0;
    bar.hidden=stop.hidden=false;
    start.disabled=true;
    message.textContent=route?'Rendering only the selected route. Keep this page open.':
      'Preparing the opening and both endings. Keep this page open.';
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
      const response=fetch(form.action,{method:'POST',signal,body});
      report();
      const result=await response;
      const target=new URL(result.url);
      const root=new URL('../../',form.action).pathname;
      const expected=route?target.pathname===new URL(form.action).pathname&&
        /^\?version=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(target.search):
        target.pathname.startsWith(root+'revisions/')&&target.pathname.endsWith('/play');
      if(!result.ok||!result.redirected||target.origin!==location.origin||!expected)throw Error('Check the revision');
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
      for(const element of locked)element.disabled=false;
      active=null;
    }
  });
}
