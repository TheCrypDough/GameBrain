import {captionText} from '../workspace/caption-text.mjs';
import {newRequest} from '../workspace/setting-client.mjs';
import {replaceSubtitles} from './caption-copy.mjs';

export function subtitleCut(get,form,snapshot){
  const panel=get('cut');
  if(!panel)return {clear(){}};
  const compare=get('compare'),create=get('create'),edit=get('track-edit');
  const status=get('created'),link=get('copy');
  const title=get('version'),language=get('language'),label=get('label');
  let job,review;

  function busy(active){
    compare.disabled=create.disabled=title.disabled=label.disabled=language.disabled=active;
  }
  function clear(){
    job?.abort();job=review=null;
    busy(false);
    edit.hidden=link.hidden=true;
    compare.hidden=false;
    get('original').value=get('proposal').value='';
    status.textContent='';
    link.removeAttribute('href');
  }
  async function post(mode,body,signal){
    const response=await fetch(form.action+'?subtitles='+mode,{method:'POST',redirect:'error',signal,
      headers:{Accept:'application/json'},body:new URLSearchParams(body)});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Reopen this edit and review its current captions.');
    return result;
  }

  compare.onclick=async()=>{
    if(job)return;
    clear();
    const shot=snapshot();
    if(!shot){status.textContent='Check the text and timing of each line first.';return;}
    const {start:first,end:until,fps,cards}=shot;
    const origin={stamp:form.elements.stamp.value,rate:String(fps)};
    const task=job=new AbortController();
    busy(true);status.textContent='Reading the original cut…';
    try{
      const source=await post('source',origin,task.signal);
      if(task!==job)return;
      const lines=cards.map(c=>[c.first,c.until,c.text.trim()]);
      const {inside,replacement,next}=replaceSubtitles(source,{first,until,fps,lines});
      review={...origin,first,until,lines:JSON.stringify(lines),request:newRequest()};
      get('range').textContent='Replace f'+first+'–'+(until-1)+' at '+fps+' fps · '+next.length+' in the full track';
      get('original').value=captionText(inside)||'No captions here';
      get('proposal').value=captionText(replacement);
      title.value=source.title;
      language.value=source.language;
      label.value=source.label;
      compare.hidden=true;edit.hidden=false;
      status.textContent='';
      if(panel.open)get('proposal').focus();
    }catch(error){
      if(task===job)status.textContent=error.message;
    }finally{if(job===task){job=null;busy(false);}}
  };
  create.onclick=async()=>{
    if(!review||job)return;
    if(![title,label,language].every(el=>el.reportValidity()))return;
    const task=job=new AbortController();
    busy(true);status.textContent='Saving a separate cut…';
    try{
      const {id}=await post('copy',{...review,title:title.value,label:label.value,language:language.value},task.signal);
      if(task!==job)return;
      if(!/^[a-f0-9-]{36}$/u.test(id))throw Error('Check the cut list in Content Studio.');
      link.href=new URL('../'+id+'#captions',form.action).href;
      link.hidden=false;edit.hidden=true;review=null;
      status.textContent='New cut saved. The original is unchanged.';
      if(panel.open)link.focus();
    }catch(error){
      if(task===job)status.textContent=error.message+' Check the cut list if the connection was interrupted.';
    }finally{if(job===task){job=null;busy(false);}}
  };
  return {clear};
}
