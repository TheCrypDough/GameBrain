import {playDetail} from '../bloodshot/detail-player.mjs';
import {screenChoice,playChoice} from './choice-player.mjs';

const root=document.querySelector('[data-film-desk]');
const form=root.querySelector('[data-film-editor]'),play=root.querySelector('[data-film-play]');
const status=root.querySelector('[data-film-status]'),screen=root.querySelector('[data-film-screen]');
const choices=[...form.querySelectorAll('select')];
const submit=form.querySelector('[type=submit]');
const available=!!root.querySelector('.gbc-opening video')&&(choices.length>0||root.querySelectorAll('.gbc-clip video[src]').length===2);
let busy=false;
function update(){
  play.disabled=busy||!available||choices.some(el=>!el.value);
  for(const el of form.elements)if(el!==play)el.disabled=busy||(el===submit&&!available);
}
for(const ctrl of choices)ctrl.onchange=()=>{
  const movie=ctrl.closest('.gbc-clip').querySelector('video');
  const source=ctrl.selectedOptions[0]?.dataset.url;
  movie.pause();
  if(source)movie.src=source;
  else movie.removeAttribute('src');
  movie.hidden=!source;
  movie.load();
  status.textContent='';
  update();
};
play.onclick=async()=>{
  if(busy||play.disabled)return;
  const body=new URLSearchParams(new FormData(form));
  body.set('action','play');
  if(body.has('title')&&!body.get('title').trim())body.set('title','Rehearsal');
  busy=true;
  update();
  for(const video of root.querySelectorAll('video'))video.pause();
  status.textContent='Checking the three clips…';
  try{
    const response=await fetch(form.getAttribute('action'),{method:'POST',headers:{Accept:'application/json'},body,redirect:'error'});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Check the film clips and try again.');
    status.textContent='';
    const {event,reason}=await screenChoice(screen,data,playChoice,playDetail);
    status.textContent=reason==='error'?'Check the video files and your browser’s codec support.':
      reason==='cancelled'?'Movie closed.':event+' · '+(reason==='ended'?'Reached the end':'Skipped the ending')+' · Back in the editor';
  }catch(error){
    status.textContent=error.message;
  }finally{
    busy=false;
    update();
    play.focus({preventScroll:true});
  }
};
update();
