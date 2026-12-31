import {readTitles} from './lettering-open.mjs';
import {lettering} from './lettering-editor.mjs';

const root=document.querySelector('[data-title-open]'),picker=root.querySelector('[data-title-picker]');
const input=picker.querySelector('input'),status=picker.querySelector('[role=status]');
const cancel=picker.querySelector('[data-title-cancel]'),resume=picker.querySelector('[data-title-resume]');
const dialog=root.querySelector('dialog'),editor=lettering(dialog);
let active,saved;
function stop(){
  active?.abort();active=null;
  cancel.hidden=true;input.disabled=resume.disabled=false;
}
function forget(){
  if(saved)URL.revokeObjectURL(saved.url);
  saved=null;resume.hidden=true;
}
cancel.onclick=()=>{stop();status.textContent='Canceled.';input.focus();};
resume.onclick=()=>{if(saved)editor.open(saved);};
dialog.onclose=()=>{if(saved)resume.focus();};
input.onchange=async()=>{
  const file=input.files[0];
  input.value='';
  if(!file||active)return;
  const task=active=new AbortController();
  input.disabled=resume.disabled=true;cancel.hidden=false;
  status.textContent='Checking the picture, timing and text…';
  try{
    const {cards,...take}=await readTitles(file,task.signal);
    if(task!==active)return;
    const url=URL.createObjectURL(take.clip);
    forget();
    saved={...take,url};
    resume.hidden=false;
    editor.open(saved,cards);
    status.textContent='Your edit stays in this tab. Save a new title ZIP before choosing another file.';
  }catch{
    if(task!==active)return;
    status.textContent='Choose an intact title ZIP saved in GameBrain.'+(saved?' You can resume the previous edit.':'');
  }finally{
    if(task===active)stop();
  }
};
window.addEventListener('pagehide',()=>{
  stop();editor.close();forget();status.textContent='';
});
