// The history is private. A save neither starts a crew discussion nor
// creates a distributable build. A retry of the same request is safe.
export function keepWork(spec,el,{collect,saved,busy,mark}){
  const button=el('save-draft'),status=el('kept'),versions=el('versions');
  const note=el('invite').elements.namedItem('note'),department=el('department');
  let parent=spec.draft?.id??null,number=spec.draft?.number,stamp,id,active=false;
  if(spec.draft){
    note.value=spec.draft.note;
    if(department)department.value=spec.draft.department;
  }
  note.addEventListener('input',mark);
  department?.addEventListener('change',mark);
  function saveData(){
    return JSON.stringify({...collect(),parent,fromRevision:parent===null?spec.fromRevision:undefined,
      note:note.value,department:department?.value??'film'});
  }
  button.onclick=async()=>{
    if(active||busy())return;
    let before;
    try{before=saveData();}catch(e){status.textContent=e.message;return;}
    if(stamp!==before){id=crypto.randomUUID();stamp=before;}
    active=button.disabled=true;
    status.textContent='Saving this rehearsal…';
    try{
      const response=await fetch(location.pathname+'?rehearsal=save',{method:'POST',redirect:'error',
        headers:{accept:'application/json'},body:new URLSearchParams({data:JSON.stringify({...JSON.parse(before),id})})});
      if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Check your Studio connection and sign in again.');
      const item=await response.json();
      if(!response.ok||item.id!==id)throw Error(item.error??'Could not save. Your changes are still here.');
      const url=location.pathname+'?rehearsal='+id;
      const line=document.createElement('li'),link=document.createElement('a');
      const {name,at}=JSON.parse(before).settings;
      link.href=url;link.target='_blank';link.rel='noopener';
      link.textContent='v'+item.number+(number?' from v'+number:'')+' · '+(name||'Untitled')+' · After frame '+(at+1)+(item.incomplete?' · In progress':'')+' ↗';
      line.append(link);versions.prepend(line);
      el('total').textContent=versions.childElementCount;
      let same=false;
      try{same=saveData()===before;}catch{}
      parent=item.id;number=item.number;
      history.replaceState(null,'',url);
      status.textContent='Saved v'+item.number+(same?(item.incomplete?' · In progress':' · Private'):' · Later edits are still unsaved');
      if(same)saved();
    }catch(e){status.textContent=e.message;}
    finally{active=button.disabled=false;}
  };
  return ()=>active;
}
