// Preview the same approved shot as the isolated renderer, locally. Never
// ask the host to render or save a picture while the creator is exploring.
export function cameraView(form){
  const get=key=>form.querySelector('['+key+']');
  const panel=form.closest('details'),screen=form.querySelector('.ms-camera-screen');
  const note=get('data-view-status'),counter=get('data-counter'),controls=form.querySelector('.ms-view-controls');
  const play=get('data-run-shot'),first=get('data-bookend=first'),last=get('data-bookend=last');
  const {take,shot}=form.elements;
  let range,active,failed,raf=0,started=null,frame;
  function pause(){
    cancelAnimationFrame(raf);
    started=null;
    play.textContent='Play shot';
  }
  function clear(){
    pause();
    const current=active;
    active=null;
    current?.controller.abort();
    if(current?.canvas){
      const {canvas,stage,observer}=current;
      observer?.disconnect();
      canvas.remove();
      stage?.dispose?.();
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    frame=undefined;
    controls.hidden=counter.hidden=true;
    note.hidden=false;
  }
  function fallback(){
    failed=take.value;
    clear();
    note.textContent='3D preview unavailable on this device. You can still film on the Studio host.';
  }
  function show(n){
    if(!active?.stage||!panel.open||!range)return;
    const {stage,plan}=active;
    screen.classList.remove('ms-camera-blank');
    frame=n;
    const view=plan.shots.find(s=>n<s.end).stage;
    try{
      stage.draw({frame:n,scene:plan,view,branch:n<plan.handoff?null:plan.branch,reduced:false});
    }catch{return fallback()}
    counter.textContent='Game F'+n+'  ·  Film F'+(range.start+n-range.from);
    counter.hidden=controls.hidden=false;
    note.hidden=true;
    first.setAttribute('aria-pressed',String(n===range.from));
    last.setAttribute('aria-pressed',String(n===range.last));
    play.disabled=range.from===range.last;
  }
  function tick(now){
    if(started===null||!range||document.hidden||form.querySelector('fieldset').disabled)return pause();
    const n=Math.min(range.last,range.from+Math.max(0,Math.floor((now-started)*24/1000)));
    if(n!==frame)show(n);
    if(n===range.last||started===null)return pause();
    raf=requestAnimationFrame(tick);
  }
  first.onclick=()=>{pause();show(range.from)};
  last.onclick=()=>{pause();show(range.last)};
  play.onclick=()=>{
    if(started!==null)return pause();
    for(const movie of form.closest('[data-reel]').querySelectorAll('video'))movie.pause();
    started=performance.now();
    play.textContent='Pause';
    show(range.from);
    if(started!==null)raf=requestAnimationFrame(tick);
  };
  async function load(){
    clear();
    failed=null;
    if(!panel.open)return;
    if(!range){
      screen.classList.add('ms-camera-blank');
      note.textContent='Choose a range that fits in this scene.';
      return;
    }
    const controller=new AbortController();
    const request=active={take:take.value,controller};
    const url=new URL(form.action);
    url.pathname=url.pathname.slice(0,-'camera'.length)+'view';
    const body=new URLSearchParams({take:take.value,review:take.selectedOptions[0].dataset.review});
    note.textContent='Opening the camera…';
    try{
      const response=await fetch(url,{method:'POST',headers:{Accept:'application/json'},body,signal:controller.signal});
      if(!response.ok||response.redirected){
        if(request!==active)return;
        failed=take.value;
        clear();
        note.textContent='Check your sign-in and the approval for this take. Reopen the board to refresh it.';
        return;
      }
      const plan=await response.json();
      if(request!==active)return;
      const create=plan.set?(await import('../rooms/story-stage.mjs')).stageCamera:
        (await import('../story-lab/room.mjs')).signalRoom;
      if(request!==active||!panel.open)return;
      const canvas=request.canvas=document.createElement('canvas');
      canvas.setAttribute('aria-label','Live game camera');
      canvas.setAttribute('role','img');
      screen.prepend(canvas);
      request.plan=plan;
      request.stage=plan.set?create(canvas,plan.set,768):create(canvas);
      request.observer=new ResizeObserver(()=>{if(request===active&&range&&started===null)show(frame??range.from)});
      request.observer.observe(screen);
      canvas.addEventListener('webglcontextlost',()=>{if(request===active)fallback()});
      if(range)show(range.from);
    }catch{
      if(request===active)fallback();
    }
  }
  panel.addEventListener('toggle',load);
  form.closest('main').addEventListener('gamebrain:guide',pause);
  form.closest('[data-reel]').addEventListener('play',pause,true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('pagehide',()=>{failed=null;clear()});
  return (from,count)=>{
    pause();
    range=Number.isSafeInteger(from)?{from,last:from+count-1,start:Number(shot.selectedOptions[0].dataset.start)}:null;
    const cues=form.closest('[data-reel]').querySelectorAll('[data-picture] blockquote');
    get('data-board-cue').textContent=cues[Number(shot.value)-1].textContent;
    if(failed===take.value)return;
    if(take.value!==active?.take)return load();
    if(!range){
      controls.hidden=counter.hidden=true;
      note.hidden=false;
      note.textContent='Choose a range that fits in this scene.';
      screen.classList.add('ms-camera-blank');
    }else if(active.stage)raf=requestAnimationFrame(()=>show(range.from));
  };
}
