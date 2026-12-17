import { submitReview } from './send-stage-note.mjs';

const form=document.getElementById('input-note');
const snapshot=document.getElementById('capture-input');
const block=document.getElementById('input-details');
const note=form.elements.note;
const send=block.querySelector('[type=submit]');
const status=document.getElementById('input-status');
const summary=document.getElementById('selected-input');
const prompt=document.getElementById('input-instructions');
const button=document.createElement('button');
let busy=false, ready=false;
button.id='input-mark';
button.type='button';
button.textContent='Mark this moment for the crew';
button.hidden=true;
document.querySelector('.actions').after(button);

function enable(value) {
  ready=value;
  button.hidden=!ready;
  button.disabled=snapshot.disabled=busy || !ready;
  if(ready) prompt.textContent=block.hidden?'Mark your wait or turn to ask the crew.':'Your selected moment stays the same until you replace it.';
  else prompt.textContent='Choose Watch & play, then mark a wait or turn after you have control.';
}
snapshot.addEventListener('availability',event=>enable(event.detail));
button.onclick=()=>snapshot.click();
snapshot.addEventListener('marked',event=>{
  if(busy) return;
  const {cause,handover,turn,through}=event.detail;
  for(const [key,value] of Object.entries({cause,handover,through,turn:turn??'wait'})) form.elements[key].value=String(value);
  summary.textContent='Film cue · Frame 54 at 24 fps\nControl · Frame '+handover+(cause==='skip'?' by Skip':' on the bell')+
    (turn===null?'\nNo turn through frame '+through:'\nTurn · Frame '+turn+(turn===handover?' on a separate press':''));
  block.hidden=false;
  status.textContent='';
  snapshot.textContent='Replace selected moment';
  prompt.textContent='Review this moment before you send it.';
  block.scrollIntoView({block:'nearest'});
  note.focus({preventScroll:true});
});

submitReview(form,note,status,value=>{
  busy=value;
  send.disabled=busy;
  for(const element of [note,form.elements.film,form.elements.play]) element.readOnly=busy;
  button.disabled=snapshot.disabled=busy || !ready;
},()=>!block.hidden);
