// Both editors keep the command, frame clock and verification on the Studio host.
export function filmControls(lab,retry){
  const render=lab.querySelector('[data-print-film]');
  if(render){
    const progress=render.querySelector('[data-film-progress]');
    const bar=progress.querySelector('progress'),status=progress.querySelector('p');
    let working=false;
    function finish(){
      working=false;
      render.querySelector('button').disabled=false;
      progress.hidden=true;
    }
    window.addEventListener('pageshow',finish);
    render.addEventListener('submit',async event=>{
      event.preventDefault();
      if(working)return;
      working=true;
      progress.hidden=false;
      render.querySelector('button').disabled=true;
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
        const result=fetch(url,{method:'POST',body:new URLSearchParams(new FormData(render))});
        refresh();
        const reply=await result;
        if(!reply.ok||!reply.redirected||new URL(reply.url).pathname!==base)throw Error('Not saved');
        working=false;
        history.replaceState(null,'',base+'#film');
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
        output.currentTime=Number(button.dataset.filmFrame)/24;
        markShot();
      };
      button.disabled=false;
    }
  }
}
