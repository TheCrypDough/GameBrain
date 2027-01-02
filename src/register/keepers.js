import {screenCheck} from './screen-check.js';

const root=document.querySelector('[data-keepers]');
const get=selector=>root.querySelector(selector);
const screen=get('[data-screen]'),pause=get('[data-pause]'),sound=get('[data-sound]');
const next=get('[data-next]'),play=get('[data-play]'),range=get('[type=range]');
const clock=get('output'),now=get('[role=status]'),slots=[...root.querySelectorAll('[data-slot]')];
let queue=[],index=-1,muted=true,session;
const chosen=row=>row.querySelector('input')?.checked;
const selection=()=>slots.filter(r=>r.dataset.src&&(r.dataset.kind==='board'||chosen(r)));
const seconds=ms=>+(ms/1000).toFixed(3)+' s';
function update(){
  const chosenRows=selection(),tests=chosenRows.filter(r=>r.hasAttribute('data-test')).length;
  const run=chosenRows.reduce((n,r)=>n+Number(r.dataset.out)-Number(r.dataset.in),0);
  play.disabled=!chosenRows.length;
  get('[data-count]').textContent=chosenRows.length+' of '+slots.length+' shots · '+seconds(run)+
    (tests?' · Motion tests included · '+tests:'')+(slots.length>chosenRows.length?' · Skips empty and unselected shots.':'');
  const form=get('[data-place]');
  if(form){
    const picks=slots.filter(chosen).map(r=>r.querySelector('input').value);
    form.elements.selected.value=picks.join(',');
    const action=form.querySelector('button');
    action.disabled=!picks.length;
    action.textContent=picks.length?'Place '+picks.length+' keeper'+(picks.length===1?'':'s')+' on a new version':'Place selected keepers';
  }
  screenCheck(root,slots,chosenRows,watch);
  const tape=get('.kr-tape');
  tape.replaceChildren();
  for(const row of slots){
    const mark=document.createElement('span');
    const on=chosenRows.includes(row);
    mark.textContent=row.dataset.slot;
    if(on)mark.dataset.on=row.dataset.kind;
    mark.setAttribute('aria-label','Shot '+row.dataset.slot+(on?' included':' skipped'));
    tape.append(mark);
  }
}
function close(){
  if(session){
    session.abort();
    session=undefined;
    const video=screen.firstElementChild;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  range.disabled=pause.disabled=sound.disabled=next.disabled=true;
  clock.value='';
  range.value=0;
  pause.textContent='Pause';
  for(const item of root.querySelectorAll('[aria-current]'))item.removeAttribute('aria-current');
}
function reset(){
  close();
  update();
  const label=document.createElement('span');
  label.textContent=play.disabled?'Pin footage to play the sequence':'Choose a shot or press “'+play.textContent+'”';
  screen.replaceChildren(label);
  now.textContent='No clips loaded';
  queue=[];
}
function run(rows,i=0,mark=0){
  close();
  queue=rows;
  index=i;
  const row=rows[i],start=+row.dataset.in,end=+row.dataset.out;
  row.setAttribute('aria-current','true');
  get('.kr-tape').children[slots.indexOf(row)].setAttribute('aria-current','true');
  const label='Shot '+row.dataset.slot+' · '+row.querySelector('[data-name]').textContent;
  const video=document.createElement('video');
  session=new AbortController();
  const {signal}=session;
  video.muted=muted;
  video.playsInline=true;
  video.setAttribute('aria-label',label);
  screen.replaceChildren(video);
  next.disabled=i===rows.length-1;
  range.max=end-start-1;
  range.value=mark;
  let done=false,frame;
  const listen=(event,fn)=>video.addEventListener(event,fn,{signal});
  const rewind=()=>{video.currentTime=(start+mark)/1000};
  function fail(){
    if(signal.aborted||done)return;
    done=true;
    video.pause();
    now.textContent=label+' · Could not play this trim. Check the pin or choose another shot.';
    range.disabled=pause.disabled=sound.disabled=true;
  }
  function advance(){
    if(signal.aborted||done)return;
    if(!next.disabled)return run(rows,i+1);
    done=true;
    video.pause();
    pause.disabled=range.disabled=sound.disabled=true;
    video.currentTime=(end-1)/1000;
    range.value=range.max;
    range.setAttribute('aria-valuetext',seconds(end-start));
    clock.value=seconds(end-start);
    now.textContent=label+' · Finished';
  }
  function progress(){
    if(done||signal.aborted||video.seeking||video.readyState<1)return;
    const ms=video.currentTime*1000;
    if(ms>=end-.01)return advance();
    range.value=Math.max(0,Math.floor(ms-start));
    clock.value=(+range.value/1000).toFixed(2)+' s';
    range.setAttribute('aria-valuetext',seconds(+range.value)+' of '+seconds(end-start));
  }
  function tick(){
    progress();
    if(!signal.aborted&&!done&&!video.paused)frame=requestAnimationFrame(tick);
  }
  signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
  listen('error',fail);
  listen('loadedmetadata',()=>{
    if(done)return;
    if(!Number.isFinite(video.duration)||video.duration*1000+1<end)return fail();
    rewind();
    range.disabled=sound.disabled=pause.disabled=false;
    now.textContent=label+' · '+seconds(end-start);
  });
  listen('playing',()=>{
    if(done)return video.pause();
    cancelAnimationFrame(frame);
    pause.textContent='Pause';
    tick();
  });
  listen('timeupdate',progress);
  listen('ended',()=>video.currentTime*1000+1>=end?advance():fail());
  listen('pause',()=>{
    if(done)return;
    pause.textContent='Resume';
    if(video.currentTime*1000+1>=end)advance();
  });
  now.textContent='Loading '+label;
  video.src=row.dataset.src+'#t='+((start+mark)/1000)+','+(end/1000);
  video.play().catch(error=>{
    if(signal.aborted||done)return;
    if(error.name==='NotAllowedError'){
      pause.disabled=false;
      pause.textContent='Resume';
      now.textContent=label+' · Press Resume to play';
    }else if(error.name!=='AbortError')fail();
  });
}
pause.addEventListener('click',()=>{
  const v=get('video');
  if(v.paused)v.play().catch(()=>{if(get('video')===v)now.textContent='Press Play on the shot to try again.'});
  else v.pause();
});
sound.addEventListener('click',()=>{
  muted=!muted;
  get('video').muted=muted;
  sound.textContent=muted?'Unmute':'Mute';
});
range.addEventListener('input',()=>{get('video').currentTime=(+queue[index].dataset.in+Number(range.value))/1000});
next.addEventListener('click',()=>run(queue,index+1));
play.addEventListener('click',()=>run(selection()));
function watch(rows,mark=0){
  run(rows,0,mark);
  if(screen.getBoundingClientRect().top<0)screen.scrollIntoView({block:'start'});
}
for(const row of slots){
  const solo=mark=>watch([row],mark);
  row.querySelector('[data-solo]')?.addEventListener('click',()=>solo(0));
  const jump=row.querySelector('[data-mark]');
  jump?.addEventListener('click',()=>solo(+jump.dataset.mark));
  row.querySelector('input')?.addEventListener('change',reset);
}
get('[data-full]')?.addEventListener('click',()=>{
  for(const box of root.querySelectorAll('[data-kind=finish] input'))box.checked=true;
  reset();
});
get('[data-clear]')?.addEventListener('click',()=>{
  for(const box of root.querySelectorAll('li input'))box.checked=false;
  reset();
});
get('[data-place]')?.addEventListener('submit',event=>{
  if(!event.currentTarget.elements.selected.value)return event.preventDefault();
  close();
  event.currentTarget.querySelector('button').disabled=true;
  now.textContent='Checking the selected files…';
});
window.addEventListener('pageshow',reset);
reset();
