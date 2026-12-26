import {filmClock} from '../director/clock.mjs';
import {filmScript,filmShots} from './film.mjs';

const seconds=frames=>+(frames/24).toFixed(3)+' s';

function reel(root){
  const find=s=>root.querySelector(s);
  const slider=find('[data-scrub]'),play=find('[data-film-play]'),steps=[...root.querySelectorAll('[data-step]')];
  const buttons=[...root.querySelectorAll('[data-cut]')],edit=find('[data-edit-shot]');
  let timing,shots,frame,index,last,start,task;
  function show(value){
    frame=Math.max(0,Math.min(value,last));
    const i=timing.findIndex(t=>frame<t.end);
    const n=i+1,offset=frame-timing[i].start;
    if(i!==index){
      if(index!==undefined)buttons[index].removeAttribute('aria-current');
      index=i;
      buttons[i].setAttribute('aria-current','true');
      const shot=shots[i];
      find('[data-shot-title]').textContent='0'+n+' · '+shot.title;
      find('[data-shot-line]').textContent=shot.picture;
      find('[data-shot-sound]').textContent=shot.notes?'↳ '+shot.notes:'';
      if(edit)edit.textContent='Edit shot '+n;
    }
    find('[data-clock]').textContent='F'+frame+' / '+last+' · +'+offset;
    slider.value=String(frame);
    slider.setAttribute('aria-valuetext',`Frame ${frame}, shot ${n}, offset ${offset}`);
    steps[0].disabled=frame===0;
    steps[1].disabled=frame===last;
  }
  function stop(){
    if(task!=null)cancelAnimationFrame(task);
    task=null;
    play.textContent=frame===last?'Replay':'Play';
  }
  function seek(at){show(at);stop()}
  slider.oninput=()=>seek(Number(slider.value));
  steps.forEach(b=>b.onclick=()=>seek(frame+Number(b.dataset.step)));
  buttons.forEach((b,i)=>b.onclick=()=>seek(timing[i].start));
  function tick(now){
    const value=Math.floor(Math.max(0,now-start)*24/1000);
    if(value!==frame)show(value);
    if(value>last)return stop();
    task=requestAnimationFrame(tick);
  }
  play.onclick=()=>{
    if(task!=null)return stop();
    if(frame===last)show(0);
    start=performance.now()-frame*1000/24;
    play.textContent='Pause';
    task=requestAnimationFrame(tick);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  window.addEventListener('pagehide',stop);
  function load({board,frames}){
    timing=filmClock(frames);
    shots=board.shots;
    index=undefined;
    last=timing.at(-1).end-1;
    slider.max=String(last);
    buttons.forEach((b,i)=>{
      b.textContent='0'+(i+1)+' · '+seconds(frames[i]);
      b.setAttribute('aria-label',`Shot ${i+1}, ${shots[i].title}, frames ${timing[i].start} to ${timing[i].end-1}`);
    });
    const shape=board.format==='portrait'?'9:16':'16:9';
    find('[data-duration]').textContent=shape+' · '+seconds(last+1)+' · 24 fps';
    find('[data-film-hint]').textContent='Silent picture and sound directions. Frames start at zero.'+
      (timing.some(t=>t.endMs-t.startMs<100)?' Shots under 0.1 s need longer footage for the rough cut.':'');
    seek(0);
  }
  return {stop,load,shot:()=>index+1};
}

export function prepareFilm(form,trigger){
  const dialog=document.querySelector('[data-film-dialog]');
  const screen=reel(dialog);
  const status=form.querySelector('[role=status]');
  const total=form.querySelector('[data-film-total]');
  function count(){
    const list=filmShots.map((_,i)=>form.elements.namedItem('frames'+(i+1)).valueAsNumber);
    const length=list.reduce((a,b)=>a+b,0);
    total.textContent=list.every(n=>Number.isInteger(n)&&n>=1&&n<=1440)?
      length+' frames · '+seconds(length)+' · 24 frames make one second.':'Use 1–1,440 whole frames per shot.';
  }
  form.addEventListener('input',count);
  count();
  trigger.onclick=()=>{
    if(!form.reportValidity())return;
    let script;
    try{script=filmScript(Object.fromEntries(new FormData(form)))}catch(error){
      status.textContent=error.message;
      return;
    }
    status.textContent='';
    dialog.querySelector('h2').textContent=script.board.title;
    screen.load(script);
    dialog.showModal();
    dialog.scrollTop=0;
  };
  function close(target){
    screen.stop();
    dialog.close();
    target.focus();
  }
  dialog.querySelector('[data-edit-shot]').onclick=()=>close(form.elements.namedItem('picture'+screen.shot()));
  dialog.querySelector('[data-dismiss]').onclick=()=>close(trigger);
  dialog.oncancel=event=>{event.preventDefault();close(trigger)};
}

const saved=document.querySelector('[data-saved-film]');
if(saved){
  const cues=[...saved.querySelectorAll('[data-film-cue]')];
  const shots=cues.map(el=>({title:el.querySelector('b').textContent,picture:el.querySelector('p').textContent,
    notes:el.querySelector('span').textContent}));
  const screen=reel(saved);
  screen.load({board:{format:saved.dataset.format,shots},frames:cues.map(el=>Number(el.dataset.frames))});
  const jump=()=>{if(location.hash==='#film-timing')saved.open=true};
  jump();
  window.addEventListener('hashchange',jump);
  saved.ontoggle=()=>{if(!saved.open)screen.stop()};
}
