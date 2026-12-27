// Rendering belongs to this tab. An aborted connection is checked before
// every segment, between frames, and again before the revision is kept.
export function movieControls(lab){
  const pairing=lab.querySelector('[data-select-endings] form');
  if(pairing)checkPair(pairing);
  for(const form of lab.querySelectorAll('[data-print-movie], [data-route-film], [data-linked-movie]'))connect(lab,form);
}

function checkPair(pairing){
  const [first,second]=pairing.querySelectorAll('select');
  const status=pairing.querySelector('[role=status]');
  const validate=()=>{
    const repeated=first.value!==''&&first.value===second.value;
    status.textContent=repeated?'Choose a different rehearsal for each path.':'';
    second.setCustomValidity(status.textContent);
  };
  pairing.addEventListener('change',validate);
  pairing.addEventListener('input',validate);
  validate();
}

function connect(lab,form){
  const filmed=form.hasAttribute('data-finished-films');
  const route=form.hasAttribute('data-route-film');
  const linked=form.hasAttribute('data-linked-movie');
  const inputs=route||linked?[...lab.querySelectorAll('[data-route-film] select, [data-use-route], [data-route-blender], [data-path-form] select, [data-path-preview], [data-reuse-paths], [data-path-build], [data-make-movie], [data-linked-make]')]:[];
  const start=form.querySelector('[data-make-movie], [data-linked-make]'),stop=form.querySelector('[data-stop-movie], [data-stop-linked]');
  if(!start)return;
  const bar=form.querySelector('progress'),message=form.querySelector('[role=status]');
  const progress=new URL(route||linked?'?progress=1':'./movie-progress',form.action);
  let active;
  window.addEventListener('pagehide',()=>active?.abort());
  stop.onclick=()=>active?.abort();
  form.addEventListener('submit',async event=>{
    if(route&&event.submitter?.value==='blender')return;
    event.preventDefault();
    if(active||start.disabled||form.closest('[hidden]'))return;
    const body=new URLSearchParams(new FormData(form));
    if(route)body.set('intent','render');
    const locked=inputs.filter(element=>!element.disabled);
    for(const element of locked)element.disabled=true;
    const controller=new AbortController(),signal=controller.signal;
    active=controller;
    if(filmed)bar.removeAttribute('value');
    else bar.value=0;
    bar.hidden=stop.hidden=false;
    start.disabled=true;
    message.textContent=filmed?'Checking the opening and both filmed endings. Keep this page open.':route?'Rendering only the selected route. Keep this page open.':
      linked?'Rendering every connected ending. Keep this page open.':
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
      const response=fetch(form.action,{method:'POST',signal,body,headers:{Accept:'application/json'}});
      if(!filmed)report();
      const result=await response;
      if(!result.ok||result.redirected)throw Error('Check the render');
      const receipt=await result.json();
      if(receipt.saved!==true||typeof receipt.location!=='string'||signal.aborted)throw Error('Check the save');
      const target=new URL(receipt.location,location.origin);
      const root=new URL('../../',form.action).pathname;
      const expected=route?target.pathname===new URL(form.action).pathname&&
        /^\?version=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(target.search):
        target.pathname.startsWith(root+'revisions/')&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/play$/u.test(target.pathname.slice((root+'revisions/').length))&&!target.search;
      if(target.origin!==location.origin||target.hash||!expected)throw Error('Check the revision');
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
