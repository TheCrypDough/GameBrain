import {inputLimit,lastTick,ruleVersion} from './replay.mjs';
import {ended} from './rules.mjs';

export function capture({root,get,game,hooks,request,url}){
  const launch=get('record'),keep=get('keep-run'),cancel=get('discard'),notice=get('notice');
  const counter=get('length');
  let draft=null,submitting=false,sealed=false,available=true;
  const frozen=[root.querySelector('.ec-inspector'),root.querySelector('.ac-save'),
    root.querySelector('.ec-deliver'),root.querySelector('.ec-alternate'),get('reset')].filter(Boolean);

  function controls(){
    launch.hidden=!!draft||!available;
    keep.hidden=cancel.hidden=counter.hidden=!draft;
    for(const node of frozen)node.inert=!!draft;
    get('reset').disabled=!!draft;
    get('opt-in').hidden=!!draft;
    if(!draft)notice.textContent=available?'':'Save the changes before recording a new run.';
  }
  function limit(state){
    return !!draft&&(sealed||state.total>=lastTick||draft.data.actions.length>=inputLimit);
  }
  hooks.limit=limit;
  hooks.input=(state,key)=>{
    if(draft)draft.data.actions.push([state.total,key]);
  };
  hooks.frame=(state,running)=>{
    if(!draft)return;
    if(sealed){
      get('start').disabled=get('step').disabled=true;
      for(const button of root.querySelectorAll('[data-ec-play]'))button.disabled=true;
      return;
    }
    draft.data.last=state.total;
    const stopped=limit(state)||ended(state);
    get('start').disabled=stopped;
    if(stopped)get('step').disabled=true;
    if(stopped)for(const node of root.querySelectorAll('[data-ec-play]'))node.disabled=true;
    counter.textContent=`${(state.total/60).toFixed(2)} s · ${draft.data.actions.length} moves`;
    const text=limit(state)?'Recording limit reached.':ended(state)?'Run finished.':
      running?'Recording game controls…':'Paused. Move, step or resume.';
    if(!submitting&&notice.textContent!==text)notice.textContent=text;
  };
  launch.onclick=()=>{
    if(draft||!available)return;
    game.reset();
    draft={id:crypto.randomUUID(),data:{rules:ruleVersion,last:0,actions:[]}};
    controls();
    game.toggle();
    root.querySelector('.ec-action').scrollIntoView({block:'nearest'});
    get('start').focus({preventScroll:true});
  };
  cancel.onclick=()=>{
    if(submitting)return;
    draft=null;sealed=false;get('start').disabled=false;game.reset();controls();
    launch.focus({preventScroll:true});
  };
  keep.onclick=async()=>{
    if(!draft||submitting)return;
    game.stop();sealed=true;submitting=true;root.inert=true;
    notice.textContent='Saving this run…';
    try{
      const {id}=await request(url,draft);
      draft=null;
      location.assign(url+'/'+id);
    }catch(e){
      submitting=false;root.inert=false;
      for(const node of [get('start'),get('step'),...root.querySelectorAll('[data-ec-play]')])node.disabled=true;
      notice.textContent=e.message+' Retry keeping the run or discard it.';
    }
  };
  const earlier=get('older-runs');
  if(earlier)earlier.onclick=async()=>{
    earlier.disabled=true;
    try{
      const {rows,before}=await request(url+'?before='+earlier.dataset.older);
      for(const item of rows){
        const a=document.createElement('a'),li=document.createElement('li');
        a.href=url+'/'+item.id;a.textContent='Run '+item.number+' · '+item.result;
        li.append(a);get('runs').append(li);
      }
      if(before)earlier.dataset.older=before;
      else earlier.remove();
    }catch(e){notice.textContent=e.message;}
    finally{earlier.disabled=false;}
  };
  window.addEventListener('beforeunload',event=>{
    if(draft){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',e=>{if(e.persisted&&submitting)location.reload();});
  controls();
  return clean=>{available=clean;controls();};
}
