import {testDesk} from './reader-reply.mjs';
import {reviewForm} from '../figure/stage-invite-client.mjs';

function invite(ready){
  const el=k=>document.querySelector('[data-au-'+k+']');
  const form=el('pitch-form');
  if(!form)return ()=>{};
  const root=new URL(form.action).pathname.slice(0,-'/canvas'.length);
  const id=form.elements.studioWork.value.split('.')[1];
  const attach=el('include'),brief=el('pitch-brief'),original=brief.textContent;
  const compare={auto:form.dataset.auto==='true'};
  const refresh=reviewForm(el,root,'pitch',compare,ready,
    mission=>'?draft='+id+'&discussion=mission.'+mission+'#audience-team');
  const update=()=>{
    brief.textContent=attach.checked?brief.dataset.full:original;
    el('dirty').hidden=!ready().changed;
    refresh();
  };
  attach.onchange=update;
  return update;
}

const reader=testDesk(document.querySelector('[data-au-test]'));
const form=document.querySelector('[data-au-editor]');
if(form){
  const keys=['audience','positioning','goal'];
  const read=()=>Object.fromEntries(keys.map(k=>[k,form.elements[k].value]));
  const history=[];
  const undo=form.querySelector('[data-au-undo]');
  const status=form.querySelector('[data-au-status]');
  const submit=form.querySelector('[type=submit]');
  const switcher=document.querySelector('[data-au-transfer]');
  const paused=document.querySelector('[data-au-paused]');
  const buttons=document.querySelectorAll('[data-au-pick]');
  let leaving=false,picks={};
  const changed=()=>Object.keys(picks).length>0||keys.some(k=>form.elements[k].value!==form.elements[k].defaultValue);
  const refreshInvite=invite(()=>({changed:changed(),busy:form.inert}));
  function refresh(){
    const edited=changed();
    reader(edited||form.inert);
    if(switcher){
      switcher.querySelector('button').disabled=edited||form.inert;
      paused.hidden=!edited;
    }
    for(const key of keys){
      const credit=form.querySelector('[data-au-credit="'+key+'"]');
      credit.textContent=picks[key]?'From '+picks[key].author+' · Editing this line removes the credit.':'';
    }
    for(const button of buttons)button.disabled=form.inert;
    refreshInvite();
    undo.disabled=!history.length;
  }
  function remember(field){
    history.push({data:read(),credits:{...picks},field});
    if(history.length>20)history.shift();
  }
  function fill({data,credits},message){
    picks=credits;
    for(const key of keys)form.elements[key].value=data[key]??'';
    status.textContent=message;
    refresh();
  }
  for(const button of buttons)button.onclick=()=>{
    if(form.inert)return;
    const pick=JSON.parse(button.dataset.auPick);
    remember(pick.field);
    picks[pick.field]=pick;
    const field=form.elements[pick.field];
    field.value=pick.suggestion;
    status.textContent='Trying one answer from '+pick.author+'. Edit it, undo or save a new draft.';
    refresh();
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
  };
  for(const button of form.querySelectorAll('[data-au-angle]'))button.addEventListener('click',()=>{
    const angle=JSON.parse(button.dataset.auAngle);
    remember();
    fill({data:angle,credits:{}},angle.name?'Trying “'+angle.name+'”. Edit any line or undo.':'Starting over. Undo brings back the previous text.');
  });
  undo.onclick=()=>{
    const previous=history.pop();
    if(!previous)return;
    const {field,data,credits}=previous;
    if(!field)return fill(previous,'Previous draft restored.');
    if(credits[field])picks[field]=credits[field];
    else delete picks[field];
    form.elements[field].value=data[field];
    status.textContent='Previous answer restored.';
    refresh();
  };
  form.querySelector('[data-au-tools]').hidden=false;
  form.addEventListener('input',event=>{
    delete picks[event.target.name];
    status.textContent='';
    refresh();
  });
  window.addEventListener('beforeunload',event=>{
    if(changed()&&!leaving){event.preventDefault();event.returnValue=true;}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(keys.some(k=>!form.elements[k].value.trim())){
      status.textContent='Give each question an answer before saving.';
      return;
    }
    if(form.inert)return;
    const body=new URLSearchParams(new FormData(form));
    for(const [key,pick] of Object.entries(picks)){
      if(body.get(key)===pick.suggestion)body.set(key+'Task',pick.task);
    }
    form.inert=true;
    refresh();
    status.textContent='Saving…';
    try{
      const res=await fetch(form.action,{method:'POST',headers:{accept:'application/json'},body,redirect:'error'});
      if(res.ok){
        const {url}=await res.json();
        leaving=true;
        location.assign(url);
        return;
      }
      status.textContent=res.status===409?'The plan or draft changed. Open this piece in another tab to compare. Your words are still here.':
        'Review your answers. If your session expired, sign in again in another tab.';
    }catch{status.textContent='Could not confirm the save. Check your connection and try again.'}
    form.inert=false;
    refresh();
    submit.focus();
  });
  window.addEventListener('pageshow',()=>{leaving=false;form.inert=false;refresh()});
  refresh();
}
