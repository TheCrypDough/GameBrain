import {canDirect,poseTarget,poseBaseline,poseBrief} from './pose-focus.mjs';
import {timing} from './recipe.mjs';

// A question prepares a private workflow. Only the owner can subsequently
// review the roles, provider and shared message and authorize dispatch.
export function requestPose({root,data,studio,previous,request,stop,now}){
  const box=root.querySelector('[data-pt-ask]');
  if(!box)return {show(){}};
  const get=k=>box.querySelector('[data-pt-'+k+']');
  const crew=get('crew'),goal=get('question'),share=get('share'),button=get('prepare'),error=get('error');
  let pending,unsaved=false,busy=false,leaving=false;
  // Transfer an unsent question only to the newly saved take in this
  // tab. Never put the draft in a URL, request payload or actor settings.
  const keyFor=id=>'gb-pose-question:'+studio+'/'+id;
  function carry(id,fitting,where){
    if(!goal.value.trim())return;
    const key=keyFor(id);
    try{
      const body=JSON.stringify({text:goal.value,crew:crew.value,frame:now(),fitting,where,until:Date.now()+120000});
      sessionStorage.setItem(key,body);
      if(sessionStorage.getItem(key)!==body)throw new Error();
      leaving=true;
      return true;
    }catch{
      box.open=true;
      const saved=get('saved');
      saved.href=studio+'/'+id;saved.hidden=false;
      error.textContent='Take saved. Browser storage is unavailable. Keep a copy of your question before opening it.';
      throw new Error('Take saved. Your unsent pose question is still on this page. See Ask the pose crew.');
    }
  }
  function restore(seek){
    let item;
    try{
      const key=keyFor(previous);
      const raw=sessionStorage.getItem(key);
      if(!raw)return;
      sessionStorage.removeItem(key);
      item=JSON.parse(raw);
    }catch{return;}
    if(!Number.isFinite(item?.until)||item.until<Date.now()||!Number.isInteger(item.frame)||
      item.frame<0||item.frame>=timing(data).frames||typeof item.text!=='string'||item.text.length>420)return;
    goal.value=item.text;
    if(typeof item.fitting==='string'&&/^[a-z0-9-]{1,36}$/u.test(item.fitting)){
      const film=get('film');
      const play=item.where==='game';
      if(play)film.textContent='Play this fitting ↗';
      film.href=studio+'/'+previous+(play?'/game':'/stage')+'?fitting='+encodeURIComponent(item.fitting);
      film.hidden=false;
    }
    if(item.crew==='facekey')crew.value=item.crew;
    root.querySelector('[data-ac-tab="poses"]').click();
    seek(item.frame);box.open=true;
    show(false);goal.focus({preventScroll:true});
  }
  window.addEventListener('beforeunload',event=>{
    if(!leaving&&goal.value.trim()){event.preventDefault();event.returnValue=true;}
  });
  function preview(){
    const t=poseTarget(data,now());
    const baseline=poseBaseline(data,t);
    const prompt=poseBrief(baseline,goal.value);
    return {t,baseline,prompt};
  }
  function show(dirty){
    unsaved=dirty;
    if(!box.open)return;
    const {t,prompt,baseline}=preview();
    const face=crew.value==='facekey';
    get('face').hidden=!face;
    get('whole').hidden=face;
    goal.placeholder=face?'She recognizes him. Let it show in her eyes before she smiles.':'She notices something to her left. Keep both hands quiet.';
    const reason=dirty?'Save this performance to ask about the edited version.':
      !canDirect(data,t)?'Choose an existing key. All twelve are in use.':
      prompt.length>420?'Shorten the request by '+(prompt.length-420)+' characters.':'';
    get('note').textContent=reason||'Frame and direction · '+prompt.length+' / 420';
    share.textContent=dirty?'':'Included with your direction · '+baseline;
    button.disabled=busy||!!reason||!goal.value.trim();
  }
  box.ontoggle=()=>{if(box.open){stop();show(unsaved);}};
  goal.oninput=()=>{error.textContent='';show(unsaved);};
  goal.onfocus=stop;
  crew.onchange=()=>{stop();error.textContent='';show(unsaved);};
  button.onclick=async()=>{
    stop();show(unsaved);
    if(button.disabled)return;
    const {t,baseline,prompt}=preview();
    if(pending?.prompt!==prompt||pending.crew!==crew.value)pending={request:crypto.randomUUID(),prompt,crew:crew.value};
    busy=true;root.inert=true;error.textContent='';
    try{
      const reply=await request(studio+'/'+previous+'/pose-brief',{
        request:pending.request,frame:t.frame,baseline,question:goal.value.trim(),
        ...(pending.crew==='facekey'&&{crew:pending.crew})
      });
      if(reply?.request!==pending.request||typeof reply?.id!=='string'||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(reply.id))
        throw new Error('Missing crew receipt. Retry to reopen the same request.');
      leaving=true;
      location.assign(studio.slice(0,-'/actors'.length)+'/workspace/'+reply.id);
    }catch(e){
      error.textContent=e.message;busy=false;leaving=false;root.inert=false;show(unsaved);
    }
  };
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&leaving){goal.value='';pending=null;leaving=false;}
    if(event.persisted&&busy){root.inert=false;busy=false;show(unsaved);}
  });
  return {show,carry,restore,hasDraft:()=>!!goal.value.trim()};
}
