import {frameTime} from '../frame-notes/notes.mjs';

// Only the two saved movies play. The editor's source, timeline, draft,
// download and storyboard form keep their original rehearsal throughout.
export function wireSoundComparison(lab){
  const dialog=lab.querySelector('[data-reel-listen]');
  if(!dialog||!dialog.showModal)return;
  const get=selector=>dialog.querySelector(selector);
  const open=lab.querySelector('[data-compare-sound]');
  const source=lab.querySelector('[data-film-output] video');
  const select=get('[data-compare-with]'),stage=get('.ms-listen-stage');
  const position=get('[data-position]'),status=get('[data-mix-status]');
  const buttons=[...dialog.querySelectorAll('[data-mix]')];
  const length=Number(dialog.dataset.frames);
  const clock={fps:24,duration:length/24};
  const frame=video=>!video.readyState&&pending.has(video)?pending.get(video):
    Math.min(length-1,Math.floor(video.currentTime*24+.001));
  let movies=[],active=0;
  const pending=new WeakMap();
  const current=()=>movies[active];

  function show(){
    const video=current();
    if(!video)return;
    position.textContent=(active?'B':'A')+' · F'+frame(video)+' / '+(length-1);
    if(video.error)status.textContent='Cannot play this rehearsal here. Try another saved mix or download the MP4.';
  }
  function load(i,url){
    const video=document.createElement('video');
    video.setAttribute('aria-label',buttons[i].textContent.trim());
    video.hidden=i!==active;
    video.controls=video.playsInline=true;
    video.preload=i===active?'auto':'metadata';
    video.src=url;
    for(const type of ['loadedmetadata','timeupdate','pause','seeked','error']){
      video.addEventListener(type,()=>{if(video===current())show()});
    }
    video.addEventListener('play',()=>{
      if(!dialog.open||video!==current()||document.hidden)video.pause();
    });
    stage.append(video);
    movies[i]=video;
  }
  function discard(movie){
    movie.pause();
    movie.removeAttribute('src');
    movie.load();
    movie.remove();
  }
  function cue(video,at,keepPlaying){
    status.textContent='';
    pending.set(video,at);
    video.currentTime=frameTime(clock,at);
    show();
    if(keepPlaying)video.play().catch(error=>{
      if(current()===video&&dialog.open&&!video.error&&error.name!=='AbortError')
        status.textContent='Press Play on the video to listen from this frame.';
    });
  }
  function switchTo(i){
    const out=current(),next=movies[i];
    if(out===next)return;
    const playing=!out.paused&&!out.ended;
    const at=frame(out);
    out.pause();
    out.hidden=true;
    next.hidden=false;
    next.preload='auto';
    next.muted=out.muted;
    next.volume=out.volume;
    next.playbackRate=out.playbackRate;
    active=i;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    cue(next,at,playing);
  }
  function alternative(){
    const option=select.selectedOptions[0];
    buttons[1].querySelector('span').textContent=option.textContent;
    if(movies[1])discard(movies[1]);
    load(1,option.value);
    const changes=get('[data-differences]');
    changes.replaceChildren();
    for(const {shot,frame:at,a,b} of JSON.parse(option.dataset.changes)){
      const row=document.createElement('div'),button=document.createElement('button');
      button.type='button';
      button.className='quiet';
      button.textContent='Replay shot '+shot+' · F'+at;
      button.onclick=()=>cue(current(),Math.max(at-12,0),true);
      const details=document.createElement('span');
      details.textContent='A   '+a+'\nB   '+b;
      row.append(button,details);
      changes.append(row);
    }
  }
  select.onchange=()=>{
    current().pause();
    switchTo(0);
    alternative();
  };
  buttons.forEach((button,i)=>button.onclick=()=>switchTo(i));
  open.hidden=false;
  open.onclick=()=>{
    if(movies.length)return;
    for(const item of lab.querySelectorAll('video,audio'))item.pause();
    active=0;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===0)));
    load(0,source.src);
    current().muted=source.muted;
    current().volume=source.volume;
    current().playbackRate=source.playbackRate;
    alternative();
    dialog.showModal();
    cue(current(),frame(source),false);
  };
  function release(){
    for(const movie of movies)discard(movie);
    movies=[];
  }
  function dismiss(){
    if(!dialog.open)return;
    // The browser queues 'close' after it returns focus. Stop the sound
    // before the editor becomes usable, including a quick Escape and reopen.
    release();
    dialog.close();
    open.focus({preventScroll:true});
  }
  get('[data-back]').onclick=dismiss;
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
  dialog.addEventListener('close',()=>{if(!dialog.open)release()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)current()?.pause()});
  window.addEventListener('pagehide',dismiss);
}
