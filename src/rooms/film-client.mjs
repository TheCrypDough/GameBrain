import {pictureFrame} from '../bloodshot/follow-window.mjs';

function credits(movie){
  const sound=movie.sound==='silent'?'Silent.':'Original GameBrain score and sound.';
  return ['Layout v'+movie.layout+' · Film '+movie.version,sound,
    movie.terms||'GameBrain · Editable set','Private study. Verify picture and location rights before sharing.'].join('\n');
}

export function screenings($,path,enter,pause){
  const panel=$('screening'),player=$('screen'),menu=$('film-list'),note=$('screen-note');
  let movie,request,at=0,ready=false,asking=false;
  // currentTime can change while the decoder still shows the prior frame.
  const visible=()=>ready&&!player.seeking&&player.readyState>=2;
  function controls(){
    const pending=!visible();
    $('prev-frame').disabled=pending||at===0;
    $('next-frame').disabled=pending||at===movie.frames-1;
    $('to-frame').disabled=pending;
    $('film-edit').disabled=pending;
    $('film-ask').disabled=pending||asking;
    const link=$('frame-notes-link');
    if(pending)link.removeAttribute('href');
    else link.href=path.split('/places/')[0]+'/content/frame-notes/'+movie.media.split('/').at(-1)+'#frame-'+at;
  }
  function loading(){
    player.onloadedmetadata=null;
    ready=false;player.pause();
    controls();
    $('film-frame').textContent='Loading…';
  }
  const cap=n=>Math.max(0,Math.min(movie.frames-1,n));
  function read(){
    if(!visible()){
      controls();
      if(ready)$('film-frame').textContent='Loading…';
      return;
    }
    at=cap(pictureFrame(player.currentTime,24));
    $('film-frame').textContent='Frame '+(at+1)+' / '+movie.frames;
    controls();
  }
  function jump(n){
    player.pause();
    player.currentTime=(cap(n)+.25)/24;
    read();
  }
  function show(record,mark=0){
    request?.abort();request=null;
    loading();pause();movie=record;
    const {id,version,layout,mode,sound,media}=movie;
    const name='Layout v'+layout+' · Film '+version;
    if(![...menu.options].some(item=>item.value===id))menu.add(new Option(name,id),1);
    menu.value=id;panel.hidden=false;panel.open=true;
    $('screen-box').hidden=false;note.textContent='';
    $('film-terms').textContent=credits(record);
    $('save-movie').href=media+'/download';
    $('screen-facts').textContent={pair:'Two photo models',photo:'Photo model',set:'Editable set'}[mode]+
      ' · '+{steps:'Score with footsteps',score:'Score and room tone',silent:'Silent'}[sound]+' · 24 fps';
    $('to-frame').textContent='Open v'+layout+' at this frame in Film';
    player.onloadedmetadata=()=>{
      if(movie!==record)return;
      ready=true;jump(mark);
    };
    player.src=media+'/preview';
    player.scrollIntoView({block:'center'});
  }
  async function load(id,mark){
    request?.abort();
    const job=new AbortController();request=job;
    loading();movie=null;$('screen-box').hidden=true;note.textContent='';
    if(!id)return;
    panel.hidden=false;panel.open=true;
    try{
      const res=await fetch(path+'/film/'+id,{signal:job.signal,redirect:'error',cache:'no-store'});
      if(!res.ok)throw Error();
      const item=await res.json();
      if(request===job)show(item,mark);
    }catch{if(request===job)note.textContent='Choose a saved film from this layout history.';}
  }
  menu.onchange=()=>load(menu.value);
  for(const event of ['timeupdate','pause','seeking','seeked','loadeddata','canplay','waiting'])
    player.addEventListener(event,read);
  player.onplay=()=>pause();
  player.onerror=()=>{
    if(!movie)return;
    loading();$('film-frame').textContent='Unavailable';
    note.textContent='The film is unavailable. Check the saved movie in the Library.';
  };
  panel.ontoggle=()=>{if(!panel.open)player.pause();};
  $('prev-frame').onclick=()=>jump(at-1);
  $('next-frame').onclick=()=>jump(at+1);
  $('frame-notes-link').onclick=e=>{
    player.pause();read();
    if(!visible())e.preventDefault();
  };
  $('film-cut').onsubmit=e=>{
    player.pause();read();
    if(!visible())return e.preventDefault();
    const form=e.currentTarget;
    form.action=path+'/film/'+movie.id+'/cut';
    form.elements.at.value=String(at);
  };
  $('to-frame').onclick=async()=>{
    player.pause();read();
    if(!visible())return;
    const item=movie,frame=at,active=()=>movie===item&&frame===at&&visible()&&player.paused;
    try{await enter(item,frame,active);if(active())note.textContent='';}
    catch(e){if(active())note.textContent=e.message;}
  };
  $('save-terms').onclick=()=>{
    const url=URL.createObjectURL(new Blob([credits(movie)],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;link.download='walkthrough-credits.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  $('film-ask').onclick=async()=>{
    player.pause();read();
    if(!visible())return;
    const item=movie,frame=at,focus=$('film-topic').value;
    asking=true;controls();
    try{
      const res=await fetch(path+'/film/'+item.id+'/ask',{method:'POST',redirect:'error',
        body:new URLSearchParams({at:String(frame),focus})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||'Check the frame.');
      if(!visible()||!player.paused||movie!==item||frame!==at||focus!==$('film-topic').value)return;
      location.assign(path.split('/places/')[0]+'/canvas?studioWork='+encodeURIComponent(result.subject));
    }catch(e){if(movie===item)note.textContent=e.message;}
    finally{asking=false;controls();}
  };
  const match=/^#film-([0-9a-f-]{36})-(\d{1,3})$/.exec(location.hash);
  if(match)load(match[1],Number(match[2]));
  return show;
}

export async function printMovie($,path,fields,show){
  const job=new AbortController(),progress=$('film-progress'),stop=$('stop-film'),row=$('printing');
  stop.onclick=()=>job.abort();row.hidden=false;progress.removeAttribute('value');
  let timer,done=false;
  async function poll(){
    try{
      const res=await fetch(path+'/film/'+fields.source+'/progress',{signal:job.signal,cache:'no-store',redirect:'error'});
      const work=res.ok&&await res.json();
      if(work&&!done){progress.max=work.total;progress.value=work.done;}
    }catch{}
    if(!done)timer=setTimeout(poll,850);
  }
  try{
    timer=setTimeout(poll,500);
    const r=await fetch(path+'/kit',{method:'POST',signal:job.signal,body:new URLSearchParams(fields),redirect:'error'});
    if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Check your Studio connection and sign in again.');
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'Could not render this movie.');
    show(data.movie);
  }catch(e){
    if(job.signal.aborted)throw Error('Stopped the request. A completed movie may already appear under Saved movies after a reload.');
    throw e;
  }finally{
    done=true;clearTimeout(timer);stop.onclick=null;row.hidden=true;
  }
}
