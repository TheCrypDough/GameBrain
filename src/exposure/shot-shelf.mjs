import {requestId} from '../studio-request.mjs';

export function projectShots(at,{busy,inspect,prepare,remember,dismiss}){
  const save=at('save-shot');
  if(!save)return;
  const name=at('shot-name'),picker=at('versions-shot'),open=at('open-shot'),more=at('more-shot');
  const note=at('shot-status'),error=at('message'),panel=at('shot-panel');
  let previous,nextPage;
  const call=async(action,init={})=>{
    const response=await fetch(location.pathname+'?shot='+action,
      {redirect:'error',cache:'no-store',signal:AbortSignal.timeout(90000),...init});
    if(!response.ok){
      const info=await response.json().catch(()=>null);
      throw new Error(info?.error||'Studio could not open the saved shot. Refresh the versions.');
    }
    return response;
  };
  function update(){
    const draft=inspect();
    const label=name.value.trim()||name.placeholder;
    const identical=draft&&previous?.saved&&previous.state===draft.state&&previous.label===label;
    save.textContent=identical?'Saved in project':draft?.both?'Save both timings in project':'Save editable version in project';
    save.disabled=!draft||!!identical;
    if(previous?.saved)note.textContent=identical?'This version is saved with its drawings.':'';
  }
  async function load(before,selected){
    const {items}=await (await call('list'+(before?'&before='+before:''))).json();
    if(!before)picker.replaceChildren();
    for(const row of items){
      const label='v'+row.edition+' · '+row.name+' · '+row.frames+' frames at '+row.fps+' fps'+(row.side?' · A + B':'');
      picker.add(new Option(label,row.id));
    }
    if(selected&&items.some(row=>row.id===selected))picker.value=selected;
    nextPage=items.length&&items.at(-1).edition>1?items.at(-1).edition:null;
    more.hidden=!nextPage;
    open.disabled=!picker.length;
    at('shot-list').hidden=!picker.length;
    at('empty-shot').hidden=!!picker.length;
  }
  const reload=before=>busy(async()=>{
    error.textContent='';
    await load(before,picker.value);
  });
  panel.ontoggle=()=>{if(panel.open&&!picker.length)reload();};
  at('refresh-shot').onclick=()=>reload();
  more.onclick=()=>{if(nextPage)reload(nextPage);};
  name.oninput=update;
  save.onclick=()=>busy(async()=>{
    const draft=inspect(),label=name.value.trim()||name.placeholder;
    if(!draft)return;
    if(!previous||draft.state!==previous.state||label!==previous.label)
      previous={id:requestId(),label,state:draft.state};
    const {id}=previous;
    error.textContent='';
    note.textContent='Saving a private version…';
    try{
      const response=await call('save',{method:'POST',body:draft.file(),headers:{
        accept:'application/json','content-type':'application/octet-stream',
        'x-gamebrain-shot':encodeURIComponent(JSON.stringify({id,name:label}))
      }});
      if((await response.json())?.id!==id)throw new Error('Studio did not confirm this save.');
      previous.saved=true;
      if(inspect()?.state===draft.state)remember(draft.other,id);
      update();
    }catch(failure){
      note.textContent='Save unconfirmed. Retry unchanged or refresh versions.';
      throw failure;
    }
    await load(undefined,id).catch(()=>{error.textContent='Saved. Refresh the list to see the new version.';});
  });
  picker.onchange=dismiss;
  open.onclick=()=>busy(async()=>{
    dismiss();
    const selected=picker.selectedOptions[0];
    if(!selected)return;
    error.textContent='Opening '+selected.text+'…';
    const response=await call(encodeURIComponent(selected.value));
    await prepare(await response.blob(),selected.text,selected.value);
  });
  return {update,read:async id=>(await call(encodeURIComponent(id))).blob()};
}
