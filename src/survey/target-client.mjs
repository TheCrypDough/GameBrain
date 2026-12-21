// Keep suggestions in this page. Only accepted image coordinates enter the
// ordinary mark editor and its existing, separately confirmed save action.
export function printedTargets($,{digest,current,apply}){
  const panel=$('targets'),read=$('read');
  if(!read)return ()=>{};
  const select=$('target'),grant=$('grant'),status=$('scan-status'),fill=$('fill');
  let found=[],controller,previous;
  const target=()=>found[select.selectedIndex];
  const control=()=>{
    read.disabled=!!controller||!grant.checked;
    $('cancel-read').hidden=!controller;
  };
  function update(){
    const point=current();
    panel.hidden=!point;
    if(!point||!found.length)return;
    const {label,slot,pairs,index}=point;
    const occupied=(row,k)=>row.some(m=>m&&
      k.pair.some(v=>m.index===v.index&&Math.hypot(m.u-v.u,m.v-v.v)<.00001));
    const used=t=>pairs.some((row,i)=>i!==index&&occupied(row,t));
    if(previous!==slot){
      const hit=found.find(t=>occupied(pairs[index],t))||
        found.find(t=>t.id===slot&&!used(t))||found.find(t=>!used(t))||found[0];
      select.value=String(hit.id);
      previous=slot;
    }
    const {id,pair,error}=target(),taken=used(target());
    const marked=pairs[index].some(Boolean);
    fill.textContent='Use #'+id+' for '+label;
    fill.disabled=marked||taken||!!controller;
    $('placement').textContent=marked?'This point already has marks. Clear both to replace them.':
      taken?(found.every(used)?'All markers are in use. Mark this point by hand in the two photos.':
        'Choose a different marker for this point.'):'';
    $('target-note').textContent='Photos '+(pair[0].index+1)+' and '+(pair[1].index+1)+
      ' · worst miss '+error.toFixed(2)+' px across all usable views.';
  }
  function stop(){
    controller?.abort();
    controller=null;
    status.textContent='Stopped. Your marks are unchanged.';
    control();update();
  }
  $('cancel-read').onclick=stop;
  grant.onchange=()=>{if(!grant.checked&&controller)stop();else control();};
  select.onchange=update;
  fill.onclick=()=>{
    update();
    if(!fill.disabled&&current())apply(structuredClone(target().pair));
  };
  read.onclick=async()=>{
    if(controller||!grant.checked)return;
    const job=new AbortController();
    controller=job;previous=null;
    status.textContent='Looking for stable marker centres…';
    $('options').hidden=true;found=[];control();
    try{
      const response=await fetch(panel.dataset.url,{method:'POST',cache:'no-store',redirect:'error',
        body:new URLSearchParams({digest,cleared:'yes'}),signal:job.signal});
      const data=await response.json();
      if(job!==controller)return;
      if(!response.ok)throw Error(data.error||'Check the marker tools and pinned photos.');
      found=data.targets;
      const count=found.length;
      status.textContent=count?(count===1?'1 marker ready.':count+' markers ready.'):
        'No stable markers. Try larger, clearer views with more sideways movement, or mark the photos by hand.';
      if(data.skipped)status.textContent+=' Skipped '+data.skipped+' weak, repeated or inconsistent IDs.';
      select.replaceChildren(...found.map(t=>new Option('#'+t.id+' · '+t.views+' views',String(t.id))));
      $('options').hidden=!count;
      if(count){
        $('target-help').hidden=true;
        $('reader').hidden=true;
        if(panel.open&&!panel.hidden&&($('reader').contains(document.activeElement)||document.activeElement===document.body))
          select.focus({preventScroll:true});
      }
    }catch(error){
      if(job===controller)status.textContent=error instanceof TypeError||error instanceof SyntaxError?
        'Check your Studio connection and sign-in.':error.message;
    }finally{
      if(job===controller){controller=null;control();update();}
    }
  };
  addEventListener('pagehide',()=>{if(controller)stop();});
  control();
  return update;
}
