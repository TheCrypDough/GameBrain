import {openPrint} from './surface-open.mjs';
import {surfaceEditor} from './surface-editor.mjs';

const root=document.querySelector('[data-print-open]');
const picker=root.querySelector('[data-print-picker]');
const input=picker.querySelector('input'),status=picker.querySelector('[role=status]');
const cancel=picker.querySelector('button');
const editor=surfaceEditor(root,()=>{
  picker.hidden=false;input.focus();
});
let active;
function stop(){
  active?.abort();active=null;
  cancel.hidden=true;input.disabled=false;
}
cancel.onclick=()=>{stop();status.textContent='Canceled.';input.focus();};
input.onchange=async()=>{
  const file=input.files[0];
  input.value='';
  if(!file||active)return;
  const task=active=new AbortController();
  input.disabled=true;cancel.hidden=false;
  status.textContent='Checking the stored footage, print and settings…';
  try{
    const bundle=await openPrint(file,task.signal);
    if(task!==active)return;
    picker.hidden=true;
    editor.resume(bundle);
    status.textContent='';
  }catch{
    if(task!==active)return;
    editor.reset();
    picker.hidden=false;
    status.textContent='Use the original editable print ZIP from GameBrain. Check the media and keep the archive intact.';
  }finally{if(task===active)stop();}
};
window.addEventListener('pagehide',()=>{stop();editor.reset();picker.hidden=false;status.textContent='';});
