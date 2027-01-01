const room=document.querySelector('[data-shot-matches]');
const choose=room.querySelector('#sources form');
if(choose){
  const results=room.querySelector('[data-mc-results]');
  const warn=room.querySelector('[data-stale]');
  const fields=Array.from(choose.querySelectorAll('select'));
  function changed(){
    const dirty=fields.some(f=>!f.selectedOptions[0]?.defaultSelected);
    warn.hidden=!dirty;
    results.inert=dirty;
    room.querySelectorAll('[data-selection]').forEach(el=>{el.hidden=dirty});
  }
  choose.onchange=changed;
  window.addEventListener('pageshow',changed);
  changed();
  const dirty=new Set();
  room.addEventListener('input',event=>{
    const form=event.target.closest('[data-mc-form] form');
    if(form)dirty.add(form);
  });
  window.addEventListener('beforeunload',e=>{
    if(dirty.size){e.preventDefault();e.returnValue=true}
  });
  // A decision saves one comparison. Keep other in-progress notes and
  // the current scroll position even in a long sequence.
  let busy=false;
  room.addEventListener('submit',async event=>{
    const form=event.target.closest('[data-mc-form] form');
    if(!form)return;
    event.preventDefault();
    const status=form.querySelector('output');
    if(busy||results.inert){status.textContent='Finish the current selection first.';return}
    const card=form.closest('.mc-change');
    const fields=new URLSearchParams(new FormData(form));
    busy=true;
    for(const el of form.elements)el.disabled=true;
    try{
      const response=await fetch(form.action,{method:'POST',body:fields,mode:'same-origin'});
      if(!response.ok||!response.redirected)throw new Error();
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      const updated=doc.getElementById(card.id),saved=doc.getElementById('decision-'+fields.get('request'));
      if(!saved||!updated?.contains(saved))throw new Error();
      const history=doc.querySelector('[data-mc-history]');
      if(history)room.querySelector('[data-mc-history]').replaceWith(history);
      room.querySelector('.mc-tally').replaceWith(doc.querySelector('.mc-tally'));
      room.querySelector('#shoot').replaceWith(doc.querySelector('#shoot'));
      changed();
      card.replaceWith(updated);
      dirty.delete(form);
      updated.querySelector('[data-mc-form] summary').focus({preventScroll:true});
      saved.setAttribute('role','status');
      saved.prepend('Saved · ');
    }catch{
      status.textContent='Could not confirm this decision. Your text is here. Check the latest comparison before retrying.';
    }finally{
      busy=false;
      for(const el of form.elements)el.disabled=false;
    }
  });
}
