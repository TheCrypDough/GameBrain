// Render immutable saved versions only. The creator can keep drawing while
// a print runs, so never attribute a late reply to the current canvas.
export function filmPanel({root,get,info,state,selection,dirty,stop,desk='cels'}){
  const base=root.dataset.root;
  let active=info.film,running=null,shown=null;
  const caption=get('film-status'),area=get('film');
  function update(){
    const saved=selection();
    if(active?.source!==saved?.id)active=null;
    const wait=running===saved?.id;
    const film=active?.pinned?active:null;
    const old=dirty();
    const allowed=saved&&saved.frames*10>=saved.fps&&saved.frames<=1200*saved.fps;
    area.hidden=!info.printing&&!active;
    get('host').hidden=!area.hidden;
    get('print').hidden=!!active||!info.printing;
    get('print').disabled=!saved||old||!!running;
    get('repin').hidden=!active||!!active.pinned;
    get('repin').disabled=!!running;
    get('film-cut').hidden=!film||!!film.cut||!allowed;
    get('film-cut').disabled=!!running;
    get('cut-link').hidden=!film?.cut;
    if(film?.cut)get('cut-link').href=base+'/content/cuts/'+film.cut;
    get('mp4').hidden=!film;
    get('screen').hidden=!film;
    if(shown!==film?.id){
      shown=film?.id;
      if(film){
        const path='/studio/library/assets/'+film.asset+'/versions/'+film.id;
        get('screen').src=path+'/preview';
        get('mp4').href=path+'/download';
      }else{
        get('screen').removeAttribute('src');get('screen').load();
      }
    }
    const label=saved?'Version '+saved.version+' · '+saved.frames+' frames at '+saved.fps+' fps. ':'';
    caption.textContent=wait?'Working on version '+saved.version+'…':!saved?'Save a version to make an MP4.':
      label+(old?'Save edits to include them. ':'')+
      (film?allowed?(film.cut?'The linked cut keeps its own edits.':'Start a separate cut to add sound or other shots.'):
      'The editor accepts clips from 0.1 seconds to 20 minutes.':active?'The movie is no longer pinned.':
      'Printed with the paper color and visible layers, without guides or sound.');
    get('film-format').textContent=['square','scope','sprite'].includes(state().clip.size)?
      'MP4 keeps the frame size. The film editor uses a landscape timeline for this shape.':'';
  }
  async function run(action){
    const saved=selection();
    if(!saved||running||action==='print'&&dirty())return;
    stop();
    running=saved.id;update();
    let failure='';
    try{
      const response=await fetch(base+'/'+desk+'/'+saved.id+'/movie',{method:'POST',headers:{accept:'application/json'},
        body:new URLSearchParams({action}),signal:AbortSignal.timeout(390000)});
      if(response.redirected||response.status===401)throw new Error('Sign in again before making a movie.');
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Check the movie and Studio host.');
      if(result.source!==saved.id)throw new Error('Open the saved version to see its movie.');
      if(selection()?.id===saved.id)active=result;
    }catch(err){failure=err.message;}
    finally{
      running=null;update();
      if(failure&&selection()?.id===saved.id)caption.textContent=failure;
    }
  }
  get('print').onclick=()=>run('print');
  get('repin').onclick=()=>run('pin');
  get('film-cut').onclick=()=>run('cut');
  return {update};
}
