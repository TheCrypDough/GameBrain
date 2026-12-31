import {pictureFrame} from './follow-window.mjs';
import {framePicker} from './study.mjs';
import {watchPreview} from './watch.mjs';
import {pictureDesk,savedCamera} from './picture-client.mjs';
import {compareCut} from './compare.mjs';

const desk=document.querySelector('[data-bloodshot]');
const ui=key=>desk.querySelector('[data-bs-'+key+']');
const rate=Number(ui('deck').dataset.rate);
const video=ui('screen'),seek=ui('frame'),play=ui('play');
const buttons=Array.from(desk.querySelectorAll('[data-bs-shot]'));
const rows=Array.from(desk.querySelectorAll('[data-bs-row]'));
const camera=ui('camera'),room=ui('room'),where=ui('location');
let start,first,end,selected,tick=0,run=0;
if(room)room.onclick=stop;
const seconds=n=>(first+n-start)/rate;
function head(frame){
  seek.value=String(Math.min(end,Math.max(start,frame)));
  const n=Number(seek.value);
  ui('clock').textContent='Cut f'+n+' · Source f'+(first+n-start);
  if(camera)savedCamera(camera,room,where,selected,n,rate);
  ui('back').disabled=n<=start;
  ui('next').disabled=n>=end;
}
function stop(){
  run++;
  cancelAnimationFrame(tick);
  video.pause();
  play.textContent='Play trim';
}
function move(frame){
  stop();
  head(frame);
  if(video.readyState>=1)video.currentTime=seconds(Number(seek.value));
}
function select(i){
  stop();
  selected=buttons[i].dataset;
  const {bsPath,start:at,in:source,length}=selected;
  start=Number(at);
  first=Number(source);
  end=start+Number(length)-1;
  for(const [n,button] of buttons.entries()){
    button.setAttribute('aria-pressed',String(n===i));
    rows[n].classList.toggle('bs-current',n===i);
  }
  ui('heading').textContent='Shot '+(i+1)+' of '+buttons.length;
  ui('title').textContent=rows[i].querySelector('strong').textContent;
  ui('error').textContent='';
  seek.min=String(start);
  seek.max=String(end);
  if(video.getAttribute('src')!==bsPath||video.error){
    play.disabled=true;
    video.src=bsPath;
    video.load();
  }
  move(start);
}
function update(){
  const frame=pictureFrame(video.currentTime,rate)-first+start;
  if(video.ended||frame>end){move(end);return;}
  if(video.paused){stop();return;}
  head(frame);
  tick=requestAnimationFrame(update);
}
play.onclick=async()=>{
  if(!video.paused){stop();return;}
  if(Number(seek.value)===end)move(start);
  const current=++run;
  try{
    await video.play();
    if(current!==run)return;
    play.textContent='Pause';
    update();
  }catch{
    if(current===run)ui('error').textContent='Preview stopped. Check this clip in the Library.';
  }
};
video.onloadedmetadata=()=>{
  play.disabled=false;
  move(Number(seek.value));
};
video.onended=()=>move(end);
video.onerror=()=>{
  stop();play.disabled=true;
  ui('error').textContent='This browser could not preview the source. Check it in the Library.';
};
seek.oninput=()=>move(Number(seek.value));
ui('back').onclick=()=>move(Number(seek.value)-1);
ui('next').onclick=()=>move(Number(seek.value)+1);
for(const [i,b] of buttons.entries())b.onclick=()=>select(i);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
window.addEventListener('pagehide',stop);
select(0);
compareCut(desk,buttons,rows,stop);
pictureDesk(desk,buttons,()=>{stop();return Number(seek.value);});
framePicker(desk.querySelector('[data-study-picker]'),()=>{
  stop();
  const shot=buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true')+1;
  const frame=Number(seek.value);
  return ['c',rate,shot,start,end,frame,first+frame-start];
});
watchPreview(desk.querySelector('[data-watch]'),{stop,playhead:()=>Number(seek.value),goToFrame(frame){
  const i=buttons.findIndex(({dataset:d})=>frame>=+d.start&&frame<Number(d.start)+Number(d.length));
  if(i<0)return;
  select(i);
  move(frame);
  seek.focus({preventScroll:true});
  ui('deck').scrollIntoView({block:'center'});
}});


// A placement and an offset within it disambiguate two uses of the same
// source. Each visit just positions the tools. Rendering is a separate act.
const focus=/^#(shot|sound|play|color|room|titles)-(\d{1,2})-(\d{1,7})-([0-9a-f]{64})$/u.exec(location.hash);
if(focus&&focus[4]!==desk.querySelector('form[data-bs-export] [name=stamp]').value){
  ui('error').textContent='The cut changed. Pick the moment again on this timeline.';
}else if(focus&&+focus[2]<buttons.length){
  const [,purpose,index,offset]=focus;
  select(+index);
  const frame=Math.min(end,start+Math.floor(Number(offset)*rate/1000));
  move(frame);
  let panel=ui('deck');
  if(purpose==='room'&&camera&&!camera.hidden){
    panel=camera;
  }else if(purpose==='color'||purpose==='room'){
    const pair=desk.querySelector('[data-pair]');
    if(pair&&!pair.hidden){
      panel=pair;
      pair.open=true;
      const join=pair.querySelector('[data-pair-join]');
      if(join)join.value='';
      const a=pair.querySelector('[data-pair-a]');
      const b=pair.querySelector('[data-pair-b]');
      a.value=frame===0?1:frame===start?frame-1:start;
      b.value=frame;
      b.dispatchEvent(new Event('input'));
      if(purpose==='room'&&pair.querySelector('[data-pair-room]')){
        pair.querySelector('[data-pair-status]').textContent='Your moment is frame B. Choose Compare, then match B in a room.';
        pair.querySelector('[data-pair-room-tools]').open=true;
      }
    }
  }else if(['sound','play','titles'].includes(purpose)){
    const watch=desk.querySelector('[data-watch]');
    if(watch){
      panel=watch;
      watch.open=true;
      watch.dispatchEvent(new CustomEvent('position-preview',{detail:{frame,purpose}}));
    }
  }
  panel.scrollIntoView({block:'start'});
}
