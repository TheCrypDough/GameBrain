import {readTitles,readMovie} from './lettering-open.mjs';
import {lettering} from './lettering-editor.mjs';

const root=document.querySelector('[data-title-open]'),picker=root.querySelector('[data-title-picker]');
const input=picker.querySelector('input'),movie=root.querySelector('[data-title-source] input');
const status=picker.querySelector('[role=status]');
const cancel=picker.querySelector('[data-title-cancel]'),resume=picker.querySelector('[data-title-resume]');
const dialog=root.querySelector('dialog'),editor=lettering(dialog);
let active,saved;
function stop(){
  active?.abort();active=null;
  cancel.hidden=true;movie.disabled=input.disabled=resume.disabled=false;
}
function forget(){
  if(saved)URL.revokeObjectURL(saved.url);
  saved=null;resume.hidden=true;
}

// Do not replace a working edit until this browser can show the new picture.
function playable(url,signal){
  return new Promise((resolve,reject)=>{
    const video=document.createElement('video');
    const fail=()=>finish(false),timer=setTimeout(fail,15000);
    function finish(ok){
      clearTimeout(timer);
      signal.removeEventListener('abort',fail);
      video.onloadeddata=video.onerror=null;
      video.removeAttribute('src');video.load();
      if(ok)resolve();else reject();
    }
    signal.addEventListener('abort',fail,{once:true});
    video.onloadeddata=()=>finish(true);
    video.onerror=fail;
    video.preload='auto';
    video.muted=video.playsInline=true;
    video.src=url;
  });
}

resume.onclick=()=>{if(saved)editor.open(saved);};
dialog.onclose=()=>{if(saved)resume.focus();};
async function choose(control,read,error){
  const file=control.files[0];
  control.value='';
  if(!file||active)return;
  const task=active=new AbortController();
  movie.disabled=input.disabled=resume.disabled=true;
  cancel.hidden=false;
  cancel.onclick=()=>{stop();status.textContent='Canceled.';control.focus();};
  status.textContent='Checking the picture and timing…';
  let url;
  try{
    const {cards,...take}=await read(file,task.signal);
    if(task!==active)return;
    url=URL.createObjectURL(take.clip);
    await playable(url,task.signal);
    if(task!==active)return;
    forget();
    saved={...take,url};url=null;
    resume.hidden=false;
    editor.open(saved,cards);
    status.textContent='Save your title ZIP before choosing another file. A new file replaces this edit.';
  }catch{
    if(task!==active)return;
    status.textContent=error+(saved?' You can resume the previous edit.':'');
  }finally{
    if(url)URL.revokeObjectURL(url);
    if(task===active)stop();
  }
}
input.onchange=()=>choose(input,readTitles,'Choose an intact title ZIP saved in GameBrain.');
movie.onchange=()=>choose(movie,readMovie,'Choose a playable H.264 MP4 up to 30 seconds and 96 MiB. Check the frame rate and sound under “Which movies fit?”');
window.addEventListener('pagehide',()=>{
  stop();editor.close();forget();status.textContent='';
});
