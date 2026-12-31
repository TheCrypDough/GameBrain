import {newRequest} from '../workspace/setting-client.mjs';

function notesFor({name,notes}){
  const card=document.createElement('details');
  const title=document.createElement('summary');
  title.textContent=name;
  card.append(title);
  for(const [label,value] of notes){
    const line=document.createElement('p'),head=document.createElement('strong');
    head.textContent=label+' ';
    line.append(head,value);
    card.append(line);
  }
  return card;
}

// Reuse the same request when a save times out. Reset aborts both kinds
// of request and prevents earlier replies from reaching a new comparison.
export function crewAssignment(get,{query,subject,ready,pause=()=>{},receive}){
  const panel=get('team'),preview=get('brief'),link=get('assignment'),save=get('ask');
  const check=get('replies'),status=get('feedback'),decision=get('decision'),advice=get('advice');
  const base=location.pathname.match(/^\/studio\/projects\/[a-f0-9-]{36}\//u)?.[0]+'workspace/';
  const template=JSON.parse(decodeURIComponent(panel.dataset.plan));
  let saved,job,request;
  function clear(){
    job?.abort();
    job=request=saved=null;
    save.disabled=save.hidden=check.disabled=false;
    link.hidden=check.hidden=decision.hidden=true;
    link.removeAttribute('href');
    status.textContent=preview.textContent='';
    advice.replaceChildren();
  }
  save.onclick=async()=>{
    if(job||!ready()||saved)return;
    pause();
    const task=job=new AbortController();
    request??=newRequest();
    save.disabled=true;
    status.textContent='Saving the brief…';
    try{
      const plan={...template,brief:preview.textContent};
      const data=JSON.stringify({plan,request,parent:null});
      const res=await fetch(base+'save',{method:'POST',redirect:'error',signal:task.signal,
        headers:{Accept:'application/json'},body:new URLSearchParams({data})});
      const {id}=await res.json();
      if(!res.ok||!/^[a-f0-9-]{36}$/u.test(id))throw Error();
      if(job!==task)return;
      saved=id;link.href=base+id;
      link.hidden=check.hidden=false;
      save.hidden=true;
      status.textContent='Open the assignment to prepare a connected handoff. Once it runs, check for advice here. Keep this '+subject+' open.';
      if(panel.open)link.focus({preventScroll:true});
    }catch{
      if(job===task)status.textContent='Check your connection and retry this same request.';
    }finally{if(job===task){job=null;save.disabled=false;}}
  };
  check.onclick=async()=>{
    if(job||!saved)return;
    pause();
    const task=job=new AbortController();
    check.disabled=true;
    status.textContent='Checking the handoff…';
    try{
      const res=await fetch(base+saved+'?'+query+'=1',{redirect:'error',cache:'no-store',
        headers:{Accept:'application/json'},signal:task.signal});
      if(!res.ok)throw Error();
      const result=await res.json();
      if(job!==task)return;
      if(!result.ready){
        status.textContent='No complete connected handoff yet. Check the assignment in Workspace.';
        return;
      }
      receive(result);
      advice.replaceChildren(...result.notes.map(notesFor));
      decision.hidden=false;
      status.textContent='Run '+result.mission.slice(0,8)+' · Original '+subject+' unchanged.';
    }catch{
      if(job===task)status.textContent='Check your connection or read the replies in Workspace.';
    }finally{if(job===task){job=null;check.disabled=false;}}
  };
  return {clear};
}
