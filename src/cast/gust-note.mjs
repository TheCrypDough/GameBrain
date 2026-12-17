import { offsetLabel } from './gust-clock.mjs';

const form=document.getElementById('return-crew');
const pick=document.getElementById('choose-turns');
const summary=document.getElementById('pair-summary');
const reminder=document.getElementById('pair-prompt');
const review=document.getElementById('pair-review');
const status=document.getElementById('review-status');
const submit=review.querySelector('button');
let pending=false;
let leaving=false;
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
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (pending || review.hidden) return;
  if (!form.elements.observation.value.trim()) {
    status.textContent='Write a short observation before asking the crew.';
    form.elements.observation.focus();
    return;
  }
  const body=new URLSearchParams(new FormData(form));
  lock(true);
  status.textContent='Saving your review…';
  try {
    const response=await fetch(location.pathname,{
      method:'POST',body,mode:'same-origin',redirect:'error',headers:{Accept:'application/json'},
      signal:AbortSignal.timeout?.(30000)
    });
    if (response.status===401) {
      status.textContent='Your note is still here. Sign in to Studio in another tab and try again.';
      return;
    }
    if (response.status===409) {
      status.textContent='Studio settings or the saved request changed. Copy your note, then reopen the handoff and check Missions.';
      return;
    }
    if (response.status===400) {
      status.textContent='Check your two turns and note, then try again.';
      return;
    }
    if (!response.ok) throw new Error();
    const {id}=await response.json();
    if (typeof id!=='string' || !/^[a-f0-9-]{36}$/u.test(id)) throw new Error();
    leaving=true;
    location.assign('../'+id);
  } catch {
    leaving=false;
    status.textContent='Studio could not confirm the review. Your note is still here. Retry with the same details to avoid a second request.';
  } finally {
    if (!leaving) lock(false);
  }
});
window.addEventListener('pageshow',()=>{
  leaving=false;
  lock(false);
  status.textContent='';
});
window.addEventListener('beforeunload',event=>{
  if(!leaving && form.elements.observation.value.trim()){
    event.preventDefault();
    event.returnValue=true;
  }
});
