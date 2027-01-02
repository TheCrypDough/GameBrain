import {pictureFrame} from '../bloodshot/follow-window.mjs';
import {fps,totalFrames} from './shots.mjs';

// The slider and counter use picture numbers starting at one. The
// renderer, the clock and the game use a zero-based index throughout.
function matchControls(el,video,shots,enter,base,pinned){
  const count=totalFrames(shots);
  const clamp=value=>Math.max(0,Math.min(value,count-1));
  const seek=el('seek'),position=el('position'),step=el('enter');
  const notes=el('notes');
  const visible=()=>!video.error&&!video.seeking&&video.readyState>=2;
  const current=()=>clamp(pictureFrame(video.currentTime,fps));
  let tick=0;
  function read(){
    const valid=visible(),index=current();
    step.disabled=!valid;
    const id=pinned()?.id;
    notes.hidden=!valid||!video.paused||!id;
    if(notes.hidden)notes.removeAttribute('href');
    else{
      notes.href=base+'/content/frame-notes/'+id+'#landscape-'+index;
      notes.textContent='Review frame '+index+' in Frame notes ↗';
      notes.title='Picture '+(index+1)+' is frame '+index+' in review. Notes start at frame 0. Opens a new tab.';
    }
    seek.disabled=video.readyState<1||!!video.error;
    el('prev').disabled=!valid||!index;
    el('next').disabled=!valid||index===count-1;
    if(!valid){
      position.textContent=video.error?'Reopen this movie to try again.':video.seeking?'Seeking…':'Play or select a frame.';
      return;
    }
    let shot=0,last=shots[0].frames;
    while(index>=last&&shot+1<shots.length)last+=shots[++shot].frames;
    seek.value=String(index+1);
    position.textContent=`Shot ${shot+1} · Picture ${index+1} / ${count}`;
    seek.setAttribute('aria-valuetext',position.textContent);
  }
  function jump(index){
    if(seek.disabled)return;
    video.pause();
    video.currentTime=(clamp(index)+.25)/fps;
    read();
  }
  function update(){
    cancelAnimationFrame(tick);
    read();
    if(!video.paused&&!video.ended&&!document.hidden)tick=requestAnimationFrame(update);
  }
  for(const event of ['play','pause','ended','loadedmetadata','loadeddata','seeking','seeked','emptied','error','canplay'])
    video.addEventListener(event,update);
  document.addEventListener('visibilitychange',update);
  seek.oninput=()=>jump(seek.valueAsNumber-1);
  el('prev').onclick=()=>jump(current()-1);
  el('next').onclick=()=>jump(current()+1);
  function revisit(){
    const match=/^#movie-([0-9a-f-]{36})-(0|[1-9]\d{0,2})$/.exec(location.hash);
    if(!match)return;
    const index=Number(match[2]);
    if(pinned()?.id!==match[1]||index>=count){
      el('state').textContent='Reopen the pinned movie for this note. The requested picture was not selected.';
      return;
    }
    if(video.readyState<1)return;
    jump(index);
    video.scrollIntoView({block:'center'});
  }
  video.addEventListener('loadedmetadata',revisit);
  window.addEventListener('hashchange',revisit);
  if(location.hash.startsWith('#movie-')&&!pinned())revisit();
  step.onclick=()=>{
    video.pause();
    read();
    if(!visible())return;
    const index=current();
    try{
      enter(index);
    }catch{el('state').textContent='Could not enter this frame. Close another 3D view and try again.'}
  };
  read();
}

export function movieControls(root,ref,snapshot,hold,enter){
  const panel=root.querySelector('[data-ls-movie]');
  if(!panel)return;
  const el=name=>panel.querySelector('[data-movie-'+name+']');
  const base=root.dataset.project;
  const url=base+'/landscape/'+ref.id+'/movie';
  const video=el('player'),state=el('state');
  let film=JSON.parse(panel.dataset.lsMovie),busy=false;

  matchControls(el,video,ref.data.shots,index=>{hold();enter(index);},base,()=>film?.pinned?film:null);

  function display(){
    if(el('print'))el('print').hidden=!!film;
    el('pin').hidden=!film||!!film.pinned;
    el('match').hidden=video.hidden=el('download').hidden=!film?.pinned;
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
