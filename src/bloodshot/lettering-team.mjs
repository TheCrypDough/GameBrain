import {newRequest} from '../workspace/setting-client.mjs';
import {measureTitle,tryTitle} from './lettering-study.mjs';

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

export function titleTeam(get,{current,replay,accept,pause}){
  const panel=get('team'),preview=get('brief'),link=get('assignment'),save=get('ask');
  const purpose=get('purpose'),reserve=get('reserve'),check=get('replies'),status=get('feedback');
  const decision=get('decision'),advice=get('advice'),mine=get('mine'),theirs=get('theirs'),keep=get('accept');
  const base=location.pathname.match(/^\/studio\/projects\/[a-f0-9-]{36}\//u)?.[0]+'workspace/';
  const template=JSON.parse(decodeURIComponent(panel.dataset.plan));
  let saved,job,request,identity,proposal,treatment;
  function clear(){
    job?.abort();
    job=identity=request=saved=proposal=treatment=null;
    save.disabled=save.hidden=check.disabled=false;
    link.hidden=check.hidden=decision.hidden=true;
    link.removeAttribute('href');
    status.textContent=preview.textContent='';
    advice.replaceChildren();
  }
  function compare(){
    if(!treatment)return;
    const {row,scene,ctx}=current();
    const look=tryTitle(ctx,row,scene,reserve.value,treatment);
    proposal=look.proposal;
    mine.hidden=theirs.hidden=keep.hidden=!proposal;
    get('comparison').textContent=look.message;
  }
  function refresh(){
    const data=current();
    if(!data){clear();return;}
    const {scene,row,ctx}=data;
    // The private identity stays in this closure. Even a wording change
    // that has the same length cannot reuse an earlier approval.
    // The marked area stays local. Refit the stored advice without asking again.
    const key=JSON.stringify([row.text,row.first,row.until,row.style,row.place,row.motion,row.pace,scene,purpose.value,reserve.value]);
    if(identity===key){compare();return;}
    clear();
    if(!panel.open)return;
    try{
      preview.textContent=measureTitle(ctx,row,scene,purpose.value,reserve.value);
      identity=key;
    }catch{
      preview.textContent='Write a line that fits the picture to prepare the brief.';
      save.disabled=true;
    }
  }
  panel.ontoggle=()=>{pause();refresh();};
  purpose.oninput=reserve.oninput=()=>{pause();refresh();};
  save.onclick=async()=>{
    if(job||!identity||saved)return;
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
      status.textContent='Open the assignment to prepare a connected handoff. Once it runs, check for advice here. Keep this line open.';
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
      const res=await fetch(base+saved+'?title-advice=1',{redirect:'error',cache:'no-store',
        headers:{Accept:'application/json'},signal:task.signal});
      if(!res.ok)throw Error();
      const result=await res.json();
      if(job!==task)return;
      if(!result.ready){
        status.textContent='No complete connected handoff yet. Check the assignment in Workspace.';
        return;
      }
      treatment=result.look;
      compare();
      const sidecar=result.master!=='Captioned MP4';
      get('delivery').textContent='Delivery suggestion · '+result.master+
        (sidecar?'. The viewer controls subtitle styling.':'. The words stay on the picture.');
      advice.replaceChildren(...result.notes.map(notesFor));
      decision.hidden=false;
      status.textContent='Run '+result.mission.slice(0,8)+' · Original line unchanged.';
    }catch{
      if(job===task)status.textContent='Check your connection or read the replies in Workspace.';
    }finally{if(job===task){job=null;check.disabled=false;}}
  };
  mine.onclick=()=>{if(proposal)replay();};
  theirs.onclick=()=>{if(proposal)replay(proposal);};
  keep.onclick=()=>{if(proposal)accept(proposal);};
  return {
    refresh,
    reset(){
      clear();
      panel.open=false;
      purpose.selectedIndex=reserve.selectedIndex=0;
    }
  };
}
