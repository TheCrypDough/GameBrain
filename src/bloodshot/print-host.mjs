// The project ZIP, texture, tracking grid, question and endings stay here.
export async function printedUpload(file,clock,kind='pin'){
  const body=new FormData();
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
  body.set('digest',Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''));
  body.set('clock',clock.join('/'));
  const name=kind==='first'?'first-pass':'replay';
  const clip=name+(file.type==='video/webm'?'.webm':'.mp4');
  body.set('media',file,kind==='replay'||kind==='first'?clip:kind==='titles'?'captioned.mp4':'printed.mp4');
  return body;
}

export function printLibrary(get,kind='pin',projectPath=location.pathname){
  const root=projectPath.match(/^\/studio\/projects\/[a-f0-9-]{36}\//u)?.[0];
  const panel=get('library'),button=get('retain'),title=get('name'),note=get('kept');
  const next=['assembly','link','take','film','play'];
  let job,movie,clock;
  function reset(clear){
    job?.abort();job=null;
    movie=clock=null;
    get('pin-fields').hidden=false;
    panel.open=false;
    panel.hidden=true;
    note.textContent='';
    title.disabled=button.disabled=false;
    if(clear)title.value='';
    for(const key of next){
      const link=get('open-'+key);
      link.hidden=true;
      link.removeAttribute('href');
    }
  }
  button.onclick=async()=>{
    if(job||!movie)return;
    const name=title.value.trim();
    if(!name){note.textContent='Give this shot a title first.';title.focus();return;}
    const task=job=new AbortController();
    title.disabled=button.disabled=true;
    note.textContent='Checking and pinning the finished movie…';
    try{
      const body=await printedUpload(movie,clock,kind);
      if(task!==job)return;
      body.set('title',name);
      const response=await fetch(root+'content/prints/'+kind,{method:'POST',body,signal:task.signal,
        headers:{Accept:'application/json'},redirect:'error'});
      const {saved,error}=await response.json();
      if(task!==job)return;
      if(!response.ok||!saved?.link)throw Error(error||'Check the Library before retrying.');
      for(const key of next)if(saved[key]){
        const link=get('open-'+key);
        link.href=saved[key];
        link.hidden=false;
      }
      get('pin-fields').hidden=true;
      get('open-'+(saved.assembly?'assembly':'link')).focus();
      note.textContent='Pinned “'+name+'”. These links open in a new tab.'+
        (clock[1]/clock[0]<.1?' A rough cut needs at least 0.1 seconds.':'')+
        (kind==='titles'&&![24,30].includes(clock[0])?' Reframe and Follow a detail open on an exact frame at 24 or 30 fps.':'');
    }catch(error){
      if(task!==job)return;
      job=null;
      title.disabled=button.disabled=false;
      note.textContent=error instanceof SyntaxError||error instanceof TypeError?
        'Check your sign-in and the Library. Retrying this shot with the same title is safe.':error.message;
    }
  };
  return {reset,start(file,timing){
    movie=file;clock=timing;
    panel.hidden=!root||!crypto.subtle;
  }};
}
