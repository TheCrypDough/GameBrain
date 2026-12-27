import {frameTime} from '../frame-notes/notes.mjs';

// Loading a note only reads the selected local file. Display the text as
// supplied. A matching pair locates a frame, it cannot authenticate a writer.
export function readListeningNote(text,pair,frames){
  const note=JSON.parse(text);
  if(!pair||!note||note.kind!=='gamebrain-listening-note'||note.version!==1||
    note.pair!==pair||!['A','B'].includes(note.mix)||!Number.isInteger(note.frame)||
    note.frame<0||note.frame>=frames||typeof note.body!=='string'||note.body.length>800||
    !note.body.trim()||Object.keys(note).length!==6)throw new Error('Check this listening note.');
  return note;
}

export function noteReader(panel,deck,pair,show){
  const get=selector=>panel.querySelector(selector);
  const input=get('[data-note-file]');
  const status=get('[data-note-status]'),body=get('[data-note-text]'),jump=get('[data-note-frame]');
  let generation=0;
  function reset(){
    generation++;
    input.value='';
    body.textContent=status.textContent='';
    jump.hidden=true;
    jump.onclick=null;
  }
  input.onchange=async()=>{
    const [file]=input.files;
    reset();
    if(!file)return;
    const now=generation,key=pair();
    try{
      if(file.size>8192)throw new Error('File too large');
      const note=readListeningNote(await file.text(),key,Number(panel.dataset.frames));
      if(generation!==now||key!==pair())return;
      body.textContent=note.body;
      jump.textContent='Show '+note.mix+' · F'+note.frame;
      jump.hidden=false;
      status.textContent='Listening note · unsaved';
      jump.onclick=()=>{
        if(key!==pair())return reset();
        deck.current().pause();
        deck.switchTo(note.mix==='A'?0:1);
        deck.seek(note.frame);
        show();
      };
    }catch{
      if(generation===now)status.textContent='Choose a note file for these exact movies in the original A and B order.';
    }
  };
  return reset;
}

// The private comparison dialog and an offline listening copy share one
// clock and switch logic. Both players use the exact two rendered movies.
export function listeningDeck(panel,enabled,update){
  const get=selector=>panel.querySelector(selector);
  const stage=get('.ms-listen-stage');
  const position=get('[data-position]'),status=get('[data-mix-status]');
  const buttons=[...panel.querySelectorAll('[data-mix]')];
  const length=Number(panel.dataset.frames);
  const clock={fps:24,duration:length/24};
  const frame=video=>!video.readyState&&pending.has(video)?pending.get(video):
    Math.min(length-1,Math.floor(video.currentTime*24+.001));
  let movies=[],active=0;
  const pending=new WeakMap();
  const current=()=>movies[active];

  function show(){
    const video=current();
    if(!video)return;
    const at=frame(video);
    position.textContent=(active?'B':'A')+' · F'+at+' / '+(length-1);
    update?.(active,at,video);
    if(video.error)status.textContent='Cannot play this rehearsal here. Try another saved mix or download the MP4.';
  }
  function load(i,url){
    if(movies[i])discard(movies[i]);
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
      if(!enabled()||video!==current()||document.hidden)video.pause();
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
      if(current()===video&&enabled()&&!video.error&&error.name!=='AbortError')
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
  buttons.forEach((button,i)=>button.onclick=()=>switchTo(i));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)current()?.pause()});
  function release(){
    for(const movie of movies)discard(movie);
    movies=[];
    active=0;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===0)));
  }
  return {
    load,current,switchTo,release,
    position:()=>({mix:active?'B':'A',frame:frame(current())}),
    seek(at,play=false){
      if(!play)current().pause();
      cue(current(),Math.min(length-1,Math.max(0,at)),play);
    },
    sync(video){
      current().muted=video.muted;
      current().volume=video.volume;
      current().playbackRate=video.playbackRate;
      cue(current(),frame(video),false);
    }
  };
}

// Only the two saved movies play. Leave the editor's source, draft and
// storyboard form on the original rehearsal even after switching mixes.
export function wireSoundComparison(lab){
  const dialog=lab.querySelector('[data-reel-listen]');
  if(!dialog||!dialog.showModal)return;
  const get=selector=>dialog.querySelector(selector);
  const open=lab.querySelector('[data-compare-sound]');
  const source=lab.querySelector('[data-film-output] video');
  const select=get('[data-compare-with]');
  const crew=get('[data-mix-crew]');
  const notes=get('[data-mix-notes]');
  function anchor(i,at){
    if(!crew)return;
    const option=select.selectedOptions[0];
    const ok=option.hasAttribute('data-pinned')&&Number.isInteger(at);
    crew.parentElement.hidden=!ok;
    if(!ok)return crew.removeAttribute('href');
    crew.href=crew.dataset.base+[option.dataset.version,option.dataset.pair,i?'B':'A',at].join('.');
  }
  const deck=listeningDeck(dialog,()=>dialog.open,anchor);
  for(const step of dialog.querySelectorAll('[data-mix-step]')){
    step.onclick=()=>deck.seek(deck.position().frame+Number(step.dataset.mixStep));
  }
  if(crew)crew.onclick=()=>{
    deck.current().pause();
    const {mix,frame}=deck.position();
    anchor(mix==='B',frame);
  };
  const {load,current,seek,release,switchTo,sync}=deck;
  const resetNote=noteReader(dialog,deck,()=>select.selectedOptions[0].dataset.pair,()=>{
    current().focus({preventScroll:true});
    dialog.scrollTop=0;
  });
  const download=get('[data-listening-copy]');
  if(notes){
    function playMark(at,play=false){
      if(notes.hidden||notes.dataset.key!==select.selectedOptions[0].dataset.pair)return;
      current().pause();
      switchTo(Number(notes.dataset.side==='B'));
      seek(at,play);
      current().focus({preventScroll:true});
      dialog.scrollTop=0;
    }
    get('[data-return-mark]').onclick=()=>playMark(Number(notes.dataset.frame));
    for(const button of notes.querySelectorAll('[data-try-mix]'))
      button.onclick=()=>playMark(Number(button.dataset.tryMix),true);
  }
  function alternative(){
    resetNote();
    const option=select.selectedOptions[0];
    if(notes)notes.hidden=notes.dataset.key!==option.dataset.pair;
    get('[data-mix="1"] span').textContent=option.textContent;
    if(download){
      download.elements.b.value=option.dataset.version;
      download.querySelector('[data-save-copy]').disabled=!option.dataset.downloadable;
      get('[data-copy-hint]').textContent=option.dataset.downloadable?
        'Anyone with the file can watch both movies and save a frame note. Check what’s visible and audible before sharing.':
        'Keep the sources and both movies pinned. Use HD if the two files together exceed 96 MiB.';
    }
    load(1,option.value);
    anchor(0,deck.position().frame);
    const changes=get('[data-differences]');
    changes.replaceChildren();
    for(const {shot,frame:at,a,b} of JSON.parse(option.dataset.changes)){
      const row=document.createElement('div'),button=document.createElement('button');
      button.type='button';
      button.className='quiet';
      button.textContent='Replay shot '+shot+' · F'+at;
      button.onclick=()=>seek(at-12,true);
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
  open.hidden=false;
  open.onclick=()=>{
    if(current())return;
    for(const item of lab.querySelectorAll('video,audio'))item.pause();
    load(0,source.src);
    alternative();
    dialog.showModal();
    sync(source);
  };
  function dismiss(){
    if(!dialog.open)return;
    // The browser queues 'close' after it returns focus. Stop the sound
    // before the editor becomes usable, including a quick Escape and reopen.
    resetNote();
    release();
    dialog.close();
    open.focus({preventScroll:true});
  }
  get('[data-back]').onclick=dismiss;
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
  dialog.addEventListener('close',()=>{if(!dialog.open){resetNote();release()}});
  window.addEventListener('pagehide',dismiss);
  if(notes){
    open.click();
    get('[data-return-mark]').click();
    get('[data-back]').focus({preventScroll:true});
  }
}
