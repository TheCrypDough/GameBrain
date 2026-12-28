import {lookBrief} from './profiles.mjs';

const panel=document.querySelector('[data-saved-look]');
const guidance=lookBrief(JSON.parse(panel.dataset.savedLook));
const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('p');
summary.textContent='Read direction';
body.textContent=guidance;
details.append(summary,body);panel.append(details);
for(const prompt of document.querySelectorAll('main form textarea[name=prompt]')){
  const add=document.createElement('button'),status=document.createElement('p');
  status.setAttribute('role','status');
  add.type='button';add.className='quiet';add.textContent='Add project look';
  add.onclick=()=>{
    const next=[prompt.value,guidance].filter(Boolean).join('\n\n');
    if(prompt.value.includes(guidance))status.textContent='Already included.';
    else if(next.length>prompt.maxLength)status.textContent='Shorten the prompt by '+(next.length-prompt.maxLength)+' characters first.';
    else {
      prompt.value=next;
      prompt.dispatchEvent(new Event('input',{bubbles:true}));
      status.textContent='Direction added. Check the complete prompt before drafting.';
      prompt.focus();
    }
  };
  prompt.closest('label').after(add,status);
}
