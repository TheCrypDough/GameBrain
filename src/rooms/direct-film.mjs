import {pictureFrame} from '../bloodshot/follow-window.mjs';

export function filmControls(root,frames,jump,hold){
  const $=id=>root.querySelector('#'+id);
  let panel=root.querySelector('[data-walk-film]');
  const row=$('printing'),progress=row.querySelector('progress'),status=$('movie-status');
  let job;
  function init(){
    for(const item of panel.querySelectorAll('[data-movie]')){
      const video=item.querySelector('video'),back=item.querySelector('[data-view]');
      const link=item.querySelector('[data-annotate]'),cue=item.querySelector('[data-where]');
      const visible=()=>video.paused&&video.readyState>=2&&!video.seeking&&!video.error;
      const frame=()=>Math.min(frames-1,Math.max(0,pictureFrame(video.currentTime,24)));
      function update(){
        const paused=visible();
        back.disabled=!paused;
        if(link){
          if(paused)link.href=link.dataset.annotate+'#frame-'+frame();
          else link.removeAttribute('href');
        }
        cue.textContent=video.error?'Check the movie in your Library.':
          paused?'Frame '+(frame()+1)+' of '+frames+' · '+(frame()/24).toFixed(2)+' s':
            'Pause at the moment you want to inspect.';
      }
      for(const event of ['seeking','seeked','playing','play','pause','ended','loadeddata','canplay','error'])
        video.addEventListener(event,update);
      video.addEventListener('play',()=>{
        hold();
        for(const other of panel.querySelectorAll('video'))if(other!==video)other.pause();
      });
      back.onclick=()=>{if(visible())jump(frame());};
      link?.addEventListener('click',e=>{update();if(!visible())e.preventDefault();});
      update();
    }
    const form=panel.querySelector('[data-render]');
    if(form)form.elements.sound.onchange=()=>{form.elements.confirm.checked=false;};
    for(const f of panel.querySelectorAll('form'))f.addEventListener('submit',send);
  }
  async function send(e){
    e.preventDefault();
    if(job)return;
    const form=e.currentTarget,body=new URLSearchParams(new FormData(form));
    const task=new AbortController(),{signal}=task;
    let timer;
    const restore=body.has('restore');
    const area=panel.closest('.lw-outputs');
    const locks=[root.querySelector('.fl-main'),root.querySelector('.fl-title'),panel,area.querySelector('.lw-game')];
    async function poll(){
      try{
        const res=await fetch(form.action.replace(/movie$/,'progress'),{signal,cache:'no-store',redirect:'error'});
        const work=res.ok&&await res.json();
        if(work&&task===job){progress.max=work.total;progress.value=work.done;}
      }catch{}
      if(task===job&&!signal.aborted)timer=setTimeout(poll,900);
    }
    job=task;
    hold();
    status.textContent=restore?'Pinning the saved movie…':'Rendering locally. Keep this page open.';
    for(const player of panel.querySelectorAll('video'))player.pause();
    for(const element of locks)element.inert=true;
    row.hidden=restore;
    if(!restore){
      progress.removeAttribute('value');
      $('cancel-render').focus({preventScroll:true});
      timer=setTimeout(poll,550);
    }
    try{
      const type='text/vnd.gamebrain.movie';
      const res=await fetch(form.action,{method:'POST',body,signal,headers:{accept:type},redirect:'error'});
      if(!res.ok||!res.headers.get('content-type')?.startsWith(type)){
        if(res.status===409)throw Error('Check the Library and whether another render is running, then try again.');
        throw Error('Check your Studio connection, sign-in and render settings.');
      }
      const doc=document.createElement('template');
      doc.innerHTML=await res.text();
      const next=doc.content.querySelector('[data-walk-film]'),target=next?.querySelector('#movie-'+body.get('sound'));
      if(!target)throw Error('Reopen the saved route to check for this movie.');
      panel.replaceWith(next);
      panel=next;
      init();
      status.textContent='Saved in the Library and pinned to this project.';
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest'});
    }catch(error){
      status.textContent=signal.aborted?'Request stopped. Reopen this route to check for a completed movie.':
        error instanceof TypeError?'Reopen this route and check your Studio connection.':error.message;
    }finally{
      clearTimeout(timer);
      job=null;
      row.hidden=true;
      for(const element of locks)element.inert=false;
      if(form.isConnected)form.querySelector('button').focus({preventScroll:true});
    }
  }
  $('cancel-render').onclick=()=>job?.abort();
  window.addEventListener('pagehide',()=>job?.abort());
  window.addEventListener('beforeunload',e=>{if(job){e.preventDefault();e.returnValue='';}});
  init();
  return ()=>{for(const video of panel.querySelectorAll('video'))video.pause();};
}
