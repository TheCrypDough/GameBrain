export function finishPanel({$,url,info,request,stop,dirty}){
  const {film,printing}=info;
  if(!film)return null;
  const path=url+'?film='+film;
  const video=$('movie'),message=$('render-status'),meter=$('progress');
  let movie=info.movie,running='',watch=null,error='';
  function update(){
    const pinned=movie&&movie.pinned;
    $('print').hidden=!!movie||!printing;
    $('print').disabled=!!running||dirty();
    $('pin').hidden=!movie||!!pinned;$('pin').disabled=!!running;
    $('cut').hidden=!pinned||!!movie.cut;$('cut').disabled=!!running||dirty();
    $('edit').hidden=!pinned||!movie.cut;
    $('download').hidden=!pinned;video.hidden=!pinned;
    $('save').disabled||=!!running;
    if(pinned){
      const base='/studio/library/assets/'+movie.asset+'/versions/'+movie.id;
      if(video.getAttribute('src')!==base+'/preview')video.src=base+'/preview';
      $('download').href=base+'/download';
      if(movie.cut)$('edit').href=info.base+'/content/cuts/'+movie.cut;
    }
    meter.hidden=running!=='print';
    message.textContent=error||(running==='print'?'Rendering the saved film on the Studio host…':
      running?'Checking the saved movie…':dirty()?'Save a new film to include edits. Any available movie belongs to the saved version.':
      pinned?'The exact silent MP4 is pinned in your Library.':movie?'Pin the original movie to use it again.':
      printing?'Render this saved film at 24 fps and keep a private copy in your Library.':
        'Enable the Library and local film renderer on this Studio host for MP4 output.');
  }
  function send(action){
    return request(path,{method:'POST',body:new URLSearchParams({action}),signal:AbortSignal.timeout(action==='print'?300000:20000)});
  }
  async function poll(){
    if(running!=='print')return;
    try{
      const progress=await send('progress');
      if(running!=='print')return;
      if(progress.total){
        meter.max=progress.total;meter.value=progress.done;
        message.textContent='Rendering frame '+progress.done+' of '+progress.total+'…';
      }
    }catch{/* The render response is authoritative. */}
    if(running==='print')watch=setTimeout(poll,1200);
  }
  async function run(action){
    if(running||(action!=='pin'&&dirty()))return;
    stop();video.pause();
    running=action;error='';meter.removeAttribute('value');update();
    if(action==='print')watch=setTimeout(poll,600);
    try{
      const next=await send(action);
      if(next?.film!==film)throw new Error('Reopen the saved version.');
      movie=next;
    }catch(err){error=err.message||'Check the movie and Studio connection.';}
    finally{
      clearTimeout(watch);running='';
      $('save').disabled=!!$('issue').textContent||!dirty();
      update();
    }
  }
  for(const key of ['pin','print','cut'])$(key).onclick=()=>run(key);
  video.onplay=stop;
  return {update,busy:()=>!!running};
}
