export function reviewForm(el,base,mode,comparison,ready){
  const form=el(mode+'-form'),submit=el(mode+'-send'),status=el(mode+'-sent');
  const seats=form?[...form.querySelectorAll('[data-fs-'+mode+'-seat]')]:[];
  let sent=false;
  function refresh(){
    const {changed,busy}=ready();
    if(submit)submit.disabled=changed||busy||sent||!seats.some(s=>s.checked);
  }
  if(form){
    form.onchange=refresh;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled||sent)return;
      const fields=new URLSearchParams(new FormData(form));
      fields.set('brief',el(mode+'-brief').textContent);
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
        results.href='?'+mode+'='+comparison.subject+'&discussion=mission.'+data.id+'#'+mode+'-team';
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
