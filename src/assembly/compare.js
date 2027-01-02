import {inspect} from '../register/inspect.js';
import {playback} from '../register/transport.mjs';

// A stays in this tab when the creator changes bins, search or page.
// Only the explicit second choice opens media. Filing a side uses its
// own version, even when the list behind the dialog is filtered to B.
export function compare(get,bins,clearPreview,small){
  const dialog=get('pair');
  if(!dialog)return ()=>{};
  const hold=get('compare'),match=get('match');
  const cards=[...dialog.querySelectorAll('[data-side]')];
  const sides=cards.map(el=>({movie:el.querySelector('video'),listen:el.querySelector('[data-listen]'),
    name:el.querySelector('[data-clip-name]'),file:el.querySelector('[data-file-side]'),start:0,offset:0}));
  const lens=inspect(dialog),{stop,seek,setAudio}=playback(dialog,sides);
  const clock=dialog.querySelector('[data-scrub]'),status=dialog.querySelector('[data-monitor-status]');
  const controls=[...dialog.querySelectorAll('.tk-transport button,[data-shift],[data-listen]'),clock];
  const label=file=>file.title+' · '+file.label;
  let a,current,aligned=false;
  function setFirst(file){
    a=file;
    get('anchor').hidden=!a;
    get('held').textContent=a?'A · '+label(a)+' — Choose a different clip to compare.':'';
    offer(current);
    if(a&&small.matches)get('back').click();
  }
  function offer(file){
    current=file;
    hold.textContent=!a?'Hold as A':file===a?'Release A':'Compare with A';
  }
  function disable(value){
    for(const el of controls)el.disabled=value;
    match.disabled=value;
  }
  function release(){
    stop();
    setAudio(null);
    for(const s of sides){
      s.enabled=false;
      s.movie.onerror=s.movie.onloadedmetadata=null;
      s.movie.removeAttribute('src');
      s.movie.load();
      s.clip=null;
    }
    lens.reset(false);
  }
  function align(marks){
    stop();
    aligned=marks;
    const times=sides.map(s=>marks?s.at:0);
    const start=Math.min(...times);
    for(const [i,s] of sides.entries())s.offset=times[i]-start;
    clock.max=Math.min(...sides.map(s=>s.end-s.offset))-1;
    seek(start);
    match.textContent=marks?'Align starts':'Match review frames';
    status.textContent=marks?'The two marked frames line up. Playback stops at the end of the overlap.':
      'Starting together. Playback stops at the end of the shorter clip.';
  }
  function open(b){
    clearPreview();
    disable(true);
    status.textContent='Opening the two clips…';
    match.hidden=true;
    clock.value=0;
    dialog.querySelector('[data-clock]').textContent='0.000 s';
    lens.reset(true);
    dialog.showModal();
    dialog.scrollTop=0;
    for(const [i,s] of sides.entries()){
      const clip=s.clip=i?b:a;
      const {movie}=s;
      s.enabled=false;
      s.name.textContent=label(clip);
      movie.setAttribute('aria-label',(i?'B':'A')+' · '+label(clip));
      s.file.onclick=()=>{
        stop();
        bins.file(clip,message=>{
          if(dialog.open&&s.clip===clip)status.textContent=(i?'B':'A')+' · '+message;
        });
      };
      movie.onerror=()=>{
        if(!dialog.open||s.clip!==clip)return;
        s.enabled=false;
        stop();
        disable(true);
        status.textContent='Check clip '+(i?'B':'A')+' in the Library. This copy could not be played.';
      };
      movie.onloadedmetadata=()=>{
        if(!dialog.open||s.clip!==clip)return;
        s.end=Math.floor(movie.duration*1000);
        if(!Number.isSafeInteger(s.end)||s.end<1){movie.onerror();return}
        const m=clip.mark;
        s.at=m&&Math.abs(movie.duration-m.frames/m.fps)<=.11?Math.floor((m.frame+.25)*1000/m.fps):-1;
        s.enabled=true;
        if(sides.every(side=>side.enabled)){
          disable(false);
          match.hidden=!sides.every(side=>side.at>=0&&side.at<side.end);
          align(false);
        }
      };
      movie.src='/studio/library/assets/'+clip.asset+'/versions/'+clip.id+'/preview';
    }
  }
  hold.onclick=()=>{
    if(!a||a===current)setFirst(a?null:current);
    else open(current);
  };
  get('release').onclick=()=>{
    setFirst(null);
    (small.matches?get('search'):hold).focus();
  };
  match.onclick=()=>align(!aligned);
  get('dismiss').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&event.target.hasAttribute('data-focus-area'))event.preventDefault();
  });
  dialog.onclose=()=>{
    if(!dialog.open){
      release();
      if(!hold.getClientRects().length)get('bin').focus();
    }
  };
  window.addEventListener('pagehide',()=>{if(dialog.open){dialog.close();release()}});
  return offer;
}
