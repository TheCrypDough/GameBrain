import {frameTime} from '../frame-notes/notes.mjs';

// Both editors keep the command, frame clock and verification on the Studio host.
export function filmControls(lab,retry){
  const render=lab.querySelector('[data-print-film]');
  if(render){
    const progress=render.querySelector('[data-film-progress]');
    const bar=progress.querySelector('progress'),status=progress.querySelector('p');
    const submit=render.querySelector('[data-create]')??render.querySelector('button[type=submit]')??render.querySelector('button');
    let locked=[],working=false;
    function finish(){
      working=false;
      for(const field of locked)field.disabled=false;
      locked=[];
      submit.disabled=submit.hasAttribute('data-create')&&!render.elements.confirm?.checked;
      progress.hidden=true;
    }
    window.addEventListener('pageshow',finish);
    render.addEventListener('submit',async event=>{
      event.preventDefault();
      if(working)return;
      working=true;
      progress.hidden=false;
      status.textContent='Preparing pictures…';
      bar.value=0;
      submit.disabled=true;
      const url=new URL(render.action);
      const base=url.pathname.slice(0,-'/render'.length);
      async function refresh(){
        try{
          const response=await fetch(base+'/progress',{cache:'no-store'});
          if(response.ok){
            const tick=await response.json();
            if(tick&&working){
              bar.value=tick.done;
              status.textContent=tick.done===tick.total?'Checking picture and sound…':
                'Rendering frame '+(tick.done+1)+' of '+tick.total+'. Keep this page open.';
            }
          }
        }catch{/* Only the render response confirms a saved film. */}
        if(working)setTimeout(refresh,640);
      }
      try{
        const result=fetch(url,{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams(new FormData(render))});
        locked=[...render.querySelectorAll('[data-lock]:enabled')];
        for(const field of locked)field.disabled=true;
        refresh();
        const reply=await result;
        if(!reply.ok&&reply.headers.get('content-type')?.startsWith('application/json')){
          const {error}=await reply.json();
          finish();
          progress.hidden=false;
          status.textContent=typeof error==='string'&&error.length?error:retry;
          return;
        }
        if(!reply.ok||!reply.redirected||new URL(reply.url).pathname!==base)throw Error('Not saved');
        working=false;
        const resultUrl=new URL(reply.url);
        if(resultUrl.search&&resultUrl.search!==location.search){
          location.replace(base+resultUrl.search+'#film');
          return;
        }
        history.replaceState(null,'',base+resultUrl.search+'#film');
        location.reload();
      }catch{
        finish();
        progress.hidden=false;
        status.textContent=retry;
      }
    });
  }

  const output=lab.querySelector('[data-film-output] video');
  if(output){
    const buttons=[...lab.querySelectorAll('[data-film-frame]')];
    function markShot(){
      const frame=Math.floor(output.currentTime*24+.001);
      const selected=buttons.findLast(b=>Number(b.dataset.filmFrame)<=frame);
      for(const button of buttons)button.setAttribute('aria-pressed',String(button===selected));
      for(const row of lab.querySelectorAll('[data-quote]'))row.hidden=!output.paused||row.dataset.quote!==selected?.dataset.filmFrame;
    }
    for(const event of ['loadedmetadata','timeupdate','play','pause','seeked'])output.addEventListener(event,markShot);
    markShot();
    for(const button of buttons){
      button.onclick=()=>{
        output.pause();
        output.currentTime=frameTime({fps:24,duration:output.duration||Infinity},Number(button.dataset.filmFrame));
        markShot();
      };
      button.disabled=false;
    }
  }
}
