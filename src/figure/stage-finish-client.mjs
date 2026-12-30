export function finishDesk(el,{base,comparison,ready,tryLook,showPair}){
  if(!comparison)return;
  const form=el('finish-form'),submit=el('finish-send'),status=el('finish-sent');
  const seats=form?[...form.querySelectorAll('[data-fs-finish-seat]')]:[];
  const a=el('finish-try="A"'),b=el('finish-try="B"'),compare=el('finish-replay');
  let sent=false;
  for(const [side,look] of [['A',comparison.left],['B',comparison.right]]){
    const palette=el('finish-swatches="'+side+'"');
    palette.style.background=look?.mix?'linear-gradient(90deg,'+look.palette.join(',')+')':'#9ca39f';
  }
  el('finish-undo').onclick=()=>el('undo').click();
  function refresh(){
    const {canShow,changed,busy}=ready();
    el('finish-undo').hidden=!changed;
    el('finish-undo').disabled=!!busy;
    compare.disabled=!canShow||changed||busy;
    a.disabled=b.disabled=changed||busy;
    if(submit)submit.disabled=changed||busy||sent||!seats.some(s=>s.checked);
    el('finish-current').textContent=changed?'Your scene has edits. Undo to return to this comparison, or save your new scene.':
      !canShow?'Load the scene preview to see the two finishes.':'Try either finish on the saved shot. Undo restores it.';
  }
  a.onclick=()=>tryLook(comparison.left);
  b.onclick=()=>tryLook(comparison.right);
  compare.onclick=showPair;
  if(form){
    form.onchange=refresh;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled||sent)return;
      const fields=new URLSearchParams(new FormData(form));
      fields.set('brief',el('finish-brief').textContent);
      sent=true;
      for(const seat of seats)seat.disabled=true;
      refresh();
      status.textContent='Preparing mission…';
      try{
        const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body:fields});
        const data=await response.json();
        if(!response.ok||!data.id)throw Error(data.error||'Check the team settings in Studio.');
        const mission=document.createElement('a'),results=document.createElement('a');
        mission.href=base+'/missions/'+data.id;
        mission.target='_blank';mission.rel='noopener';
        mission.textContent=comparison.auto?'Open mission ↗':'Review and approve ↗';
        results.href='?finish='+comparison.subject+'&discussion=mission.'+data.id+'#finish-team';
        results.textContent='Check for replies';
        status.replaceChildren(mission,' · ',results);
      }catch(error){
        status.textContent=error instanceof TypeError||error instanceof SyntaxError?
          'Check Canvas for this request before retrying.':error.message;
        sent=false;
        for(const seat of seats)seat.disabled=false;
        refresh();
      }
    };
  }
  return refresh;
}
