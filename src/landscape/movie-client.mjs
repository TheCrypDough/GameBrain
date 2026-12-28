export function movieControls(root,ref,snapshot,hold){
  const panel=root.querySelector('[data-ls-movie]');
  if(!panel)return;
  const el=name=>panel.querySelector('[data-movie-'+name+']');
  const base=root.dataset.project;
  const url=base+'/landscape/'+ref.id+'/movie';
  const video=el('player'),state=el('state');
  let film=JSON.parse(panel.dataset.lsMovie),busy=false;

  function display(){
    if(el('print'))el('print').hidden=!!film;
    el('pin').hidden=!film||!!film.pinned;
    video.hidden=el('download').hidden=!film?.pinned;
    el('cut').hidden=!film?.pinned||!!film.cut;
    el('edit').hidden=!film?.pinned||!film.cut;
    if(film?.pinned){
      const asset='/studio/library/assets/'+film.asset+'/versions/'+film.id;
      if(video.getAttribute('src')!==asset+'/preview')video.src=asset+'/preview';
      el('download').href=asset+'/download';
      if(film.cut)el('edit').href=base+'/content/cuts/'+film.cut;
    }
  }
  async function call(action){
    const res=await fetch(url,{method:'POST',redirect:'error',headers:{accept:'application/json'},body:new URLSearchParams({action})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Reopen the saved landscape.');
    return data;
  }
  async function run(action){
    if(busy)return;
    hold();
    if(action==='print'&&JSON.stringify(snapshot().data)!==JSON.stringify(ref.data)){
      state.textContent='The landscape has changed. Save a version to render these settings or reopen this one.';
      return;
    }
    busy=true;
    for(const button of panel.querySelectorAll('button'))button.disabled=true;
    state.textContent=action==='print'?'Rendering saved shots locally. Keep this page open.':'Updating your project…';
    let active=true,timer;
    async function progress(){
      try{
        const info=await call('progress');
        if(active&&info.total)state.textContent=`Rendering · ${info.done} / ${info.total} frames`;
      }catch{/* The render response reports any error. */}
      if(active)timer=setTimeout(progress,1200);
    }
    if(action==='print')timer=setTimeout(progress,1200);
    try{
      const result=await call(action);
      if(!result?.asset||!result.id)throw new Error('Reopen this version to confirm the movie.');
      film=result;
      display();
      state.textContent=film.cut?'The original cut is ready. Open it to edit each shot.':
        film.pinned?'Saved in the Library and pinned to this project.':'Pin the saved movie to use it here.';
    }catch(error){
      state.textContent=error instanceof TypeError?'Could not confirm the render. Reopen this version before trying again.':error.message;
    }finally{
      active=false;
      clearTimeout(timer);
      busy=false;
      for(const button of panel.querySelectorAll('button'))button.disabled=false;
    }
  }
  video.onplay=hold;
  for(const name of ['print','cut','pin'])if(el(name))el(name).onclick=()=>run(name);
  display();
}
