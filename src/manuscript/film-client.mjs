import {filmClock} from '../director/clock.mjs';
import {filmFields,filmScript,filmShots} from './film.mjs';

const seconds=frames=>+(frames/24).toFixed(3)+' s';

export function reel(root,onShot,onScrub){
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
      onShot?.(n);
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
  function scrub(at){seek(at);onScrub?.(frame)}
  slider.oninput=()=>scrub(Number(slider.value));
  steps.forEach(b=>b.onclick=()=>scrub(frame+Number(b.dataset.step)));
  buttons.forEach((b,i)=>b.onclick=()=>scrub(timing[i].start));
  function tick(now){
    const value=Math.floor(Math.max(0,now-start)*24/1000);
    if(value!==frame)show(value);
    if(value>last)return stop();
    task=requestAnimationFrame(tick);
  }
  function resume(){
    if(task!=null)return;
    if(frame===last)show(0);
    start=performance.now()-frame*1000/24;
    play.textContent='Pause';
    task=requestAnimationFrame(tick);
  }
  play.onclick=()=>task!=null?stop():resume();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  window.addEventListener('pagehide',stop);
  function load({board,frames},retain=false){
    const previous=retain?{index,offset:frame-timing[index].start}:null;
    stop();
    timing=filmClock(frames);
    shots=board.shots;
    index=undefined;
    last=timing.at(-1).end-1;
    slider.max=String(last);
    buttons.forEach((b,i)=>{
      b.textContent='0'+(i+1)+' · '+seconds(frames[i]).replace(' ','\u00a0');
      b.setAttribute('aria-label',`Shot ${i+1}, ${shots[i].title}, frames ${timing[i].start} to ${timing[i].end-1}`);
    });
    const shape=board.format==='portrait'?'9:16':'16:9';
    find('[data-duration]').textContent=(find('[data-print-screen]')?'':shape+' · ')+seconds(last+1)+' · 24 fps';
    find('[data-film-hint]').textContent='Silent cues · Frames start at zero.'+
      (timing.some(t=>t.endMs-t.startMs<100)?' Shots under 0.1 s need longer footage for the rough cut.':'');
    seek(previous?timing[previous.index].start+Math.min(previous.offset,frames[previous.index]-1):0);
  }
  return {stop,load,resume,seek,frame:()=>frame,shot:()=>index+1,
    mark:()=>({frame,shot:index+1,offset:frame-timing[index].start})};
}

export function prepareFilm(form,trigger){
  const dialog=document.querySelector('[data-film-dialog]');
  const el=s=>dialog.querySelector(s);
  const use=el('[data-use-shot]'),versions=el('[data-versions]'),credit=el('[data-reel-credit]');
  const switches=[...versions.querySelectorAll('button')];
  const pair=el('[data-sound-pair]'),swap=el('[data-switch-sound]'),addSound=el('[data-use-sound]');
  let crew,proposal,mine,current,back;
  const screen=reel(dialog,explain);
  const status=form.querySelector('[role=status]');
  const total=form.querySelector('[data-film-total]');
  function count(){
    const list=filmShots.map((_,i)=>form.elements.namedItem('frames'+(i+1)).valueAsNumber);
    const length=list.reduce((a,b)=>a+b,0);
    total.textContent=list.every(n=>Number.isInteger(n)&&n>=1&&n<=1440)?
      length+' frames · '+seconds(length)+' · 24 frames make one second.':'Use 1–1,440 whole frames per shot.';
  }
  form.addEventListener('input',count);
  form.addEventListener('timingchange',count);
  count();
  function explain(n){
    if(!crew)return;
    if(crew.sound){
      const cue='notes'+n,other=crew.sound.alternate();
      const authored=current===mine&&!crew.canFill(cue);
      el('[data-sound-owner]').textContent=authored?'Your sound direction':crew.replies[other?5:3];
      swap.textContent=other?'Try original cues':'Try one sound';
      addSound.textContent='Use cue '+n;
      addSound.hidden=!crew.canFill(cue);
      el('[data-listen-for]').textContent=authored?'Your sound stays here. Choose Crew proposal to compare the two sets of cues.':crew.sound.listen;
    }
    const k='picture'+n;
    const own=current.board.shots[n-1].picture!==crew.proposed[k];
    const kept=n===3&&crew.kept||n===2&&crew.keptAction;
    el('[data-reel-role]').textContent=own?'Your picture':kept?(n===2?'Approved action and reaction':'Your last picture'):crew.replies[2];
    el('[data-reel-lesson]').textContent=(n===3?crew.replies[5]+' · '+crew.check:crew.replies[4]+' · '+crew.reason);
    use.hidden=own||!crew.canFill(k);
    use.textContent=kept?'Use my picture':'Use picture '+n;
  }
  function select(key,retain){
    current=key==='crew'?proposal:mine;
    switches.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.version===key)));
    el('[data-reel-origin]').textContent=!crew?'Timing rehearsal · Unsaved':
      key==='crew'?(crew.keptAction?'Film crew · Your action':'Film crew · Proposal'):'Your edits · Unsaved';
    el('h2').textContent=current.board.title;
    screen.load(current,retain);
  }
  switches.forEach(b=>b.onclick=()=>select(b.dataset.version,true));
  function close(target){
    screen.stop();
    dialog.close();
    target.focus();
  }
  // Keep the displayed shot through pointer release and keyboard activation.
  const edit=el('[data-edit-shot]');
  for(const button of [use,edit,swap,addSound]){
    button.addEventListener('pointerdown',screen.stop);
    button.addEventListener('focus',screen.stop);
  }
  use.onclick=()=>{
    const k='picture'+screen.shot(),source=crew;
    close(back);
    source.useLine(k,source.proposed[k]);
  };
  addSound.onclick=()=>{
    const k='notes'+screen.shot(),source=crew;
    close(back);
    source.useLine(k,source.proposed[k]);
  };
  swap.onclick=()=>{
    const key=current===mine?'mine':'crew';
    crew.proposed=crew.sound.switchCues();
    views();
    select(key==='mine'&&!switches[1].disabled?key:'crew',true);
  };
  edit.onclick=()=>close(form.elements.namedItem('picture'+screen.shot()));
  el('[data-dismiss]').onclick=()=>close(back);
  dialog.oncancel=event=>{event.preventDefault();close(back)};
  function views(){
    const values=Object.fromEntries(new FormData(form));
    const data=crew?{...crew.proposed,format:values.format}:values;
    try{proposal=filmScript(data)}catch(error){
      status.textContent=error.message;
      return;
    }
    status.textContent='';
    versions.hidden=credit.hidden=!crew;
    pair.hidden=!crew?.sound;
    if(crew){
      const overlay=Object.fromEntries(filmFields.map(k=>[k,crew.canFill(k)?data[k]:values[k]]));
      let text;
      try{
        mine=filmScript(overlay);
        const same=JSON.stringify(mine)===JSON.stringify(proposal);
        switches[1].disabled=same;
        text=same?'Edit any shot in the form to compare it here.':'Same shot. Crew cues fill the gaps.';
      }catch(error){
        switches[1].disabled=true;
        text='To try your edits, '+error.message[0].toLowerCase()+error.message.slice(1);
      }
      el('[data-what-changed]').textContent=text;
    }
    return true;
  }
  function open(button,suggestion){
    if(dialog.open)return;
    back=button;
    crew=suggestion;
    if(!views())return;
    select('crew',false);
    dialog.showModal();
    dialog.scrollTop=0;
  }
  trigger.onclick=()=>{if(form.reportValidity())open(trigger)};
  return open;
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
