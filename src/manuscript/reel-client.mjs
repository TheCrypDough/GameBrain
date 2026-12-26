import {filmControls} from '../film-print/controls.mjs';

const lab=document.querySelector('[data-reel]');
window.addEventListener('pageshow',event=>{
  if(!event.persisted&&location.hash==='#film')lab.querySelector('#film')?.scrollIntoView({block:'start'});
});
const form=lab.querySelector('[data-print-film]');
if(form){
  const controls=[...form.querySelectorAll('select')];
  function refresh(select){
    const panel=select.closest('[data-picture]'),img=panel.querySelector('img');
    const card=panel.querySelector('blockquote');
    const message=panel.querySelector('[data-warning]');
    const file=select.selectedOptions[0].dataset.preview;
    message.textContent='';
    img.hidden=true;
    card.hidden=!!file;
    img.onload=()=>{if(img.getAttribute('src')===file)img.hidden=false};
    img.onerror=()=>{if(img.getAttribute('src')===file)message.textContent='Cannot preview this still. Check its Library pin or choose another picture.'};
    if(file)img.src=file;
    else img.removeAttribute('src');
  }
  for(const select of controls){
    select.onchange=()=>refresh(select);
    refresh(select);
  }
  window.addEventListener('pageshow',()=>controls.forEach(refresh));
}
filmControls(lab,'Could not confirm this rehearsal. Check the chapter approval, pinned stills and local rendering. Your choices are still here.');
