// On a linked storyboard only. The frame picker is separate from a return
// note so changing the rehearsal never moves an unfinished review.
const root=document.querySelector('[data-link-panel]');
const el=k=>root.querySelector('[data-link-'+k+']');
const choice=el('choice'),slider=document.querySelector('[data-dr-frame]');
const {endpoint,board,version,revision,digest}=root.dataset;
if(choice){
  const save=el('save'),hold=el('hold'),status=el('status');
  let pin,request,busy=false;
  function ready(){
    request=null;
    save.disabled=!pin||!choice.value;
    status.textContent='';
  }
  hold.onclick=()=>{
    if(busy)return;
    slider.dispatchEvent(new Event('input'));
    const shot=document.querySelector('[data-dr-shot][aria-current="true"]');
    const frame=Number(slider.value),offset=frame-Number(shot.dataset.start);
    pin={board,version:Number(version),revision,sha256:digest,placement:shot.dataset.id,shot:shot.dataset.linkShot,
      native:shot.dataset.native,offset,frame};
    el('held').textContent='Frame '+frame+' · '+shot.querySelector('b').textContent+' · Offset '+offset+
      '. Scrubbing keeps this mark until you choose again.';
    hold.textContent='Use the current frame instead';
    ready();
  };
  choice.onchange=ready;
  save.onclick=async()=>{
    if(!pin||!choice.value||busy)return;
    const [take,review]=choice.value.split('.');
    const title=choice.selectedOptions[0].textContent;
    busy=save.disabled=choice.disabled=hold.disabled=true;
    status.textContent='Saving the mark…';
    try{
      request??={id:crypto.randomUUID(),...pin,take,review};
      const response=await fetch(endpoint+'/director-cue',{method:'POST',redirect:'error',headers:{accept:'application/json'},
        body:new URLSearchParams({data:JSON.stringify(request)})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'Reopen the original timing.');
      const target=endpoint+'/'+result.id+'/director-cue';
      const list=el('list');
      let link=Array.from(list.querySelectorAll('a')).find(a=>a.getAttribute('href')===target);
      if(!link){
        const item=document.createElement('li');
        link=document.createElement('a');
        link.href=target;
        link.target='_blank';link.rel='noopener';
        link.textContent='Frame '+pin.frame+' · '+title+' ↗';
        item.append(link);list.prepend(item);
      }
      root.querySelector('summary').textContent='Connect a playable choice · '+list.children.length+' linked';
      status.textContent='Saved privately. Open the rehearsal below.';
      link.focus();
    }catch(error){
      status.textContent=error.message||'Could not confirm the mark. Try again.';
    }finally{busy=save.disabled=choice.disabled=hold.disabled=false;}
  };
}
