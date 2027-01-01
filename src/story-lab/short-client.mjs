import {bindCanvasLines} from './canvas-lines-client.mjs';
import {coachMoment} from '../workspace/guide-settings.mjs';
import {filmShots} from '../manuscript/film.mjs';
import {reel,prepareFilm} from '../manuscript/film-client.mjs';
import {scenePanel} from '../manuscript/crew-client.mjs';

// Keep a long render beside the unsaved draft. Opening the result is
// a separate action so the browser never replaces the creator's writing.
function prepareListening(form){
  const submit=form.querySelector('[type=submit]'),cue=form.elements.cue;
  const [stop,listen,status]=['button[type=button]','a','[role=status]'].map(name=>form.querySelector(name));
  let active;
  function reset(){
    listen.hidden=true;
    listen.removeAttribute('href');
    status.textContent='';
  }
  cue.addEventListener('change',reset);
  stop.onclick=()=>active?.abort();
  window.addEventListener('pagehide',()=>active?.abort());
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(active)return;
    reset();
    const body=new URLSearchParams(new FormData(form));
    const run=new AbortController();
    active=run;
    const focused=submit===document.activeElement;
    stop.hidden=false;
    if(focused)stop.focus({preventScroll:true});
    submit.disabled=cue.disabled=true;
    status.textContent='Preparing both mixes. You can keep writing here.';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},signal:run.signal,body});
      const result=response.ok&&!response.redirected&&await response.json();
      if(!result.saved||typeof result.location!=='string'||run.signal.aborted)throw Error();
      const target=new URL(result.location,location.origin);
      const path=new URL('../../content/storyboards/',form.action).pathname;
      if(target.origin!==location.origin||!target.pathname.startsWith(path)||
        !target.pathname.endsWith('/1/reel')||!target.searchParams.get('listen'))throw Error();
      listen.href=target.href;
      listen.hidden=false;
      status.textContent='Both mixes are ready. Compare the sound on the same frame.';
    }catch{
      status.textContent=run.signal.aborted?'Stopped waiting. A completed mix stays in Rehearsals.':
        'Could not prepare both mixes. Check the latest discussion, pins and local renderer, then try again.';
    }finally{
      active=null;
      submit.disabled=cue.disabled=false;
      if(stop===document.activeElement)(listen.hidden?submit:listen).focus({preventScroll:true});
      stop.hidden=true;
    }
  });
}
const audition=document.querySelector('[data-sound-check] form');
if(audition)prepareListening(audition);

const form=document.querySelector('[data-short-form]');
const at=k=>form.elements.namedItem(k);
const seed=JSON.parse(form.dataset.linesFromOpening);
if(seed)for(const [key,value] of Object.entries(seed)){
  at(key).value=value;
  at(key).dataset.fromOpening='true';
}
const monitor=document.querySelector('[data-short-monitor]'),hint=monitor.querySelector('[data-short-hint]');
const player=reel(monitor),next=document.querySelector('[data-short-next]');
next.onclick=()=>at('picture'+next.dataset.shot).focus();
const rehearsal=form.querySelector('[data-reel-open]'),status=form.querySelector('[data-board-status]');
const save=form.querySelector('button[type=submit]');
let dirty=false,saving=false,saved=false,loaded=false;
const start=document.querySelector('[data-choice-start]');
const original=start&&JSON.parse(start.dataset.choiceStart);
const untouched=()=>original&&Object.keys(original).every(key=>at(key).value===at(key).defaultValue)&&
  [1,2,3].every(n=>!at('notes'+n).value);
form.closest('main')?.addEventListener('gamebrain:guide',player.stop);
coachMoment(form,()=>{
  if(monitor.querySelector('[data-film-player]').hidden||!loaded)return;
  const shot=player.shot(),frame=player.frame();
  const fromGame=untouched();
  const durations=filmShots.map((_,i)=>fromGame?original['frames'+(i+1)]:at('frames'+(i+1)).valueAsNumber);
  const start=durations.slice(0,shot-1).reduce((a,b)=>a+b,0);
  const missing=!fromGame&&!at('picture'+shot).value.trim();
  return {role:missing?'storyboard-artist':shot===2?'editor':'film-director',
    mark:'Shot '+shot+' · Timeline F'+frame+' · '+(frame-start+1)+' of '+durations[shot-1]+' frames at 24 fps',
    hint:missing?'This shot is using a rehearsal prompt. Describe one thing the audience can see change before the cut.':
      shot===2?'Watch the cut on either side. The middle shot should make the last image feel like a consequence.':
      shot===1?'Freeze the opening. What should the audience notice before the camera moves?':
        'Try a silent screening. Look for a visible answer to the question raised by the first shot.',
    question:missing?'How can I plan a clear action and a readable silhouette for this shot in a three-shot film?':
      'Give me a hands-on timing check for this shot in a three-shot film. Explain what to look for at the cut.'};
});
function update(field){
  const fromGame=untouched();
  const frames=filmShots.map((_,i)=>fromGame?original['frames'+(i+1)]:at('frames'+(i+1)).valueAsNumber);
  const valid=frames.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=1440);
  const shots=filmShots.map(({name,hint},i)=>{
    const n=i+1;
    if(fromGame)return {title:original['name'+n],picture:original['picture'+n],notes:''};
    return {title:at('name'+n).value.trim()||name,picture:at('picture'+n).value.trim()||hint,
      notes:at('notes'+n).value.trim()};
  });
  const empty=filmShots.findIndex((_,i)=>!at('picture'+(i+1)).value.trim());
  next.hidden=!!fromGame||empty<0;
  next.dataset.shot=String(empty+1);
  next.textContent=empty<0?'':'Write shot '+(empty+1)+' ↓';
  if(!valid){
    player.stop();
    monitor.querySelector('[data-film-player]').hidden=true;
    hint.textContent='Use 1 to 1,440 whole frames for each shot to try the timing.';
    return;
  }
  monitor.querySelector('[data-film-player]').hidden=false;
  player.load({board:{shots,format:at('format').value},frames},loaded);
  loaded=true;
  const n=Number(/^(?:frames|name|picture|notes)([123])$/u.exec(field)?.[1]);
  if(n&&n!==player.shot())player.seek(frames.slice(0,n-1).reduce((a,b)=>a+b,0));
  hint.textContent=fromGame?'Playing the take’s timing. Choose Start with these lines to use it in your draft.':empty<0?'Check the cut. If the reveal feels early, give shot 1 more frames.':
    'Shot '+(empty+1)+' needs a picture. The prompts are for rehearsal only.';
}
const editShot=monitor.querySelector('[data-edit-shot]');
// Freeze the visible shot before a long press or keyboard activation
// can carry playback across a cut.
editShot.addEventListener('pointerdown',player.stop);
editShot.addEventListener('focus',player.stop);
editShot.onclick=()=>{
  player.stop();
  at('picture'+player.shot()).focus();
};
form.addEventListener('focusin',event=>{
  if(/^picture[123]$/u.test(event.target.name))update(event.target.name);
});
form.addEventListener('input',event=>{
  if(!event.target.name)return;
  dirty=true;
  status.textContent='';
  update(event.target.name);
});
form.addEventListener('timingchange',()=>update());
const screen=prepareFilm(form,rehearsal);
const crew=scenePanel(form,null,()=>{
  dirty=true;
  status.textContent='';
  update();
},waiting=>{
  form.inert=waiting;
  if(waiting)player.stop();
},(button,selection)=>{
  player.stop();
  screen(button,selection);
});

bindCanvasLines(form,crew);
const invite=document.querySelector('[data-script-invite]');
if(invite){
  invite.onclick=()=>{
    const panel=form.querySelector('[data-crew]');
    panel.open=true;
    panel.querySelector('summary').focus();
    panel.scrollIntoView({block:'start'});
  };
  const lines=document.querySelector('[data-shot-lines]'),note=document.querySelector('[data-shot-note]');
  const target=document.querySelector('[data-shot-target]');
  document.querySelector('[data-shot-copy]').onclick=()=>{
    if(saving||form.inert||save.disabled)return;
    const field=at(target.value);
    const fragment=lines.value.slice(lines.selectionStart,lines.selectionEnd).trim();
    const combined=(field.value.trimEnd()?field.value.trimEnd()+'\n':'')+fragment;
    if(!fragment||!fragment.isWellFormed()||combined.length>field.maxLength){
      note.textContent='Select a line that fits. This field has '+Math.max(0,field.maxLength-combined.length+fragment.length)+' characters left.';
      lines.focus();
      return;
    }
    field.value=combined;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    note.textContent='Added to '+target.selectedOptions[0].textContent+'. Review it below or copy another line.';
    lines.setSelectionRange(lines.selectionEnd,lines.selectionEnd);
  };
}

if(start){
  const note=document.querySelector('[data-choice-note]');
  const assignments=form.querySelector('[data-crew]');
  document.querySelector('[data-choice-invite]').onclick=()=>{
    assignments.open=true;
    assignments.querySelector('summary').focus();
    assignments.scrollIntoView({block:'start'});
  };
  start.onclick=()=>{
    if(saving||form.inert||save.disabled)return;
    const fields=original;
    // Respect edits and anything filled by the crew. The starting timing
    // is part of the take, so only apply it on an untouched storyboard.
    if(!untouched()){
      note.textContent='Your draft has edits. The three lines are still above for comparison.';
      return;
    }
    for(const [key,value] of Object.entries(fields)){
      at(key).value=value;
      at(key).dataset.fromOpening='true';
    }
    dirty=true;
    player.stop();
    update();
    player.seek(0);
    monitor.querySelector('[data-film-play]').focus({preventScroll:true});
    note.textContent='The three pictures and their timing are in your draft. Edit any shot or try another cut with the crew.';
    monitor.scrollIntoView({block:'start'});
  };
}
const copy=form.querySelector('[data-crew-copy-opening]');
if(copy)copy.onclick=()=>{
  const ending=!!document.querySelector('[data-ending-source]');
  const pictures=[at('picture1'),at('picture2')];
  if(ending)pictures.push(at('picture3'));
  const empty=pictures.find(field=>!field.value.trim());
  const note=form.querySelector('[data-crew-copy-note]');
  if(empty){
    note.textContent=ending?'Finish all three pictures, or write a separate brief.':'Write both pictures first, or type a film brief above.';
    empty.focus();
    return;
  }
  const text=pictures.slice(0,2).map(field=>field.value.trim()).join('\n\n');
  if(ending){
    const aim=seed.intent+' Show this change in the final shot. Keep the action and its reaction distinct.';
    if(crew.copy(text,aim,pictures[2].value.trim()))
      note.textContent='Copied this path only. Check the brief, direction and last picture before sending.';
  }else if(crew.copy(text))note.textContent='Copied two pictures. Check the brief before sending it.';
};
rehearsal.disabled=false;
rehearsal.addEventListener('click',player.stop);
update();
monitor.hidden=false;

window.addEventListener('beforeunload',event=>{
  if(!saved&&(dirty||crew?.leaving())){event.preventDefault();event.returnValue=true}
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(saving||form.inert||save.disabled)return;
  const warning=crew?.leaving();
  if(warning&&!confirm(warning+' Save the storyboard and leave this desk?'))return;
  const body=new URLSearchParams(new FormData(form));
  player.stop();
  form.inert=saving=true;
  save.disabled=true;
  status.textContent='Saving storyboard…';
  try{
    const response=await fetch(form.action,{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
    const result=await response.json();
    if(!response.ok){
      status.textContent=(body.has('path')&&response.status===409?'The source or storyboard changed. Reopen the source before saving.':response.status===409?'This board already has a different first version.':result.error||'Check the film fields.')+
        ' Your edits are still here.';
      return;
    }
    const expected=new URL('../content/storyboards/'+at('id').value+'/1#film-timing',form.action);
    if(result.location!==expected.pathname+expected.hash)throw new Error('Check destination.');
    dirty=false;
    saved=true;
    const done=document.querySelector('[data-ending-saved]');
    if(done){
      done.querySelector('[data-direct-board]').href=result.location;
      done.querySelector('[data-direct-print]').href=expected.pathname+'/reel';
      const back=done.querySelector('[data-direct-return]');
      const mark=new URLSearchParams({side:back.dataset.directReturn,board:at('id').value});
      const keep=location.hash.slice(1);
      if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(keep))mark.set('keep',keep);
      back.hash='filmed-endings?'+mark;
      form.closest('.ms-desk').hidden=next.hidden=true;
      done.hidden=false;
      done.focus();
      return;
    }
    location.assign(result.location);
  }catch{status.textContent='Save was not confirmed. Check Storyboards in another tab. Your edits are still here.'}
  finally{
    form.inert=saving=false;
    save.disabled=false;
    if(dirty)status.focus();
  }
});
