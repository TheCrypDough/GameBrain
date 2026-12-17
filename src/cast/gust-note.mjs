import { submitReview } from './send-stage-note.mjs';
import { offsetLabel } from './gust-clock.mjs';

const form=document.getElementById('return-crew');
const pick=document.getElementById('choose-turns');
const summary=document.getElementById('pair-summary');
const reminder=document.getElementById('pair-prompt');
const review=document.getElementById('pair-review');
const status=document.getElementById('review-status');
const submit=review.querySelector('button');
let pending=false;
let recent=[];
let selected=0;
const records=document.getElementById('records');
const link=document.createElement('a');
link.href='#return';
link.textContent='Review with this crew';
link.hidden=true;
records.after(link);
records.addEventListener('turns',event=>{
  recent=event.detail;
  pick.disabled=pending || recent.length<2;
  if(!pick.disabled) {
    link.hidden=false;
    reminder.textContent=review.hidden?'Select both turns to prepare a question.':
      'You played again. Your selected turns are unchanged until you replace them.';
  }
});
pick.addEventListener('click',()=>{
  if (recent.length!==2) return;
  selected=recent[1].number;
  status.textContent='';
  const notes=recent.map(({number,frame,secured},i)=>{
    const suffix=i?'B':'A';
    form.elements['frame'+suffix].value=String(frame);
    const fit=secured?'secured':'loose';
    form.elements['fit'+suffix].value=fit;
    return 'Turn '+number+' · '+fit+' · '+offsetLabel(frame);
  });
  summary.textContent=notes.join('\n');
  if (recent[0].secured!==recent[1].secured && recent[0].frame!==recent[1].frame) {
    summary.textContent+='\n\nBoth timing and fit changed. To compare just the fit, pause one replay and switch the hood.';
  }
  review.hidden=false;
  pick.textContent='Replace with last two turns';
  pick.disabled=true;
  reminder.textContent='Selected turns relative to the second bell';
  form.elements.observation.focus();
});
function lock(value) {
  pending=value;
  submit.disabled=value;
  form.elements.observation.readOnly=value;
  pick.disabled=value || recent.length<2 || recent[1].number===selected;
}
submitReview(form,form.elements.observation,status,lock,()=>!review.hidden);
