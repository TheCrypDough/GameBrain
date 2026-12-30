import {blankTrims,limits,trimmed,trackWarning} from './timing.mjs';
import {askEditors,compareTiming} from './crew-client.mjs';
import {screening} from './screening.mjs';

const room=document.querySelector('[data-jt]');
const find=(key,root=room)=>root.querySelector('[data-jt-'+key+']');
const model=JSON.parse(room.dataset.jt);
const {request,stamp,clips,rate,tracks,maxDuration,rehearsalId}=model;
const saved=model.review?.item;
const choose=find('choose'),title=find('title'),extra=find('tracks'),form=find('form');
const zero=blankTrims(clips),before=trimmed(clips,zero,rate),totals=find('total');
const url=c=>'/studio/library/assets/'+c.asset_id+'/versions/'+c.version_id+'/preview';
const second=ms=>(ms/1000).toFixed(3)+' s';
const changed=([a,b])=>Boolean(a||b);
const pair=n=>'Clips '+(n+1)+' → '+(n+2);
const history=[];
const start=saved?.trims??zero;
let edits=start,index=saved?.index??0,after=before,saving=false,slide,leaving=false;
const intent=()=>({
  aim:find('aim').value,note:find('note').value,lock:[...room.querySelectorAll('[data-jt-lock]')].map(el=>el.checked)
});
const originalIntent=JSON.stringify(intent());
const modified=()=>edits.some((v,i)=>v.some((n,at)=>n!==start[i][at]))||title.value!==title.defaultValue||
  extra?.checked!==extra?.defaultChecked||JSON.stringify(intent())!==originalIntent;

const panels=Array.from(room.querySelectorAll('[data-jt-side]'),(node,side)=>{
  const video=node.querySelector('video'),input=find('step',node),range=find('range',node);
  const back=find('back',node),ahead=find('ahead',node);
  let key,at=0;
  function seek(){
    if(video.readyState<1)return;
    video.currentTime=at;
  }
  video.addEventListener('loadedmetadata',seek);
  video.addEventListener('error',()=>{if(video.getAttribute('src'))find('loading').textContent='This browser could not open a clip. Check it in Library.';});
  function draw(max){
    const value=edits[index][side],c=after.shots[index+side];
    input.max=range.max=max;
    if(document.activeElement!==input||Number(input.value)!==value)input.value=value;
    range.value=value;
    back.disabled=value===0;
    ahead.disabled=value===max;
    range.disabled=!max;
    const n=index+side+1;
    find('label',node).textContent=n+' · '+c.title+' · '+c.label;
    const time=side?c.start_ms:c.end_ms;
    find('at',node).textContent=(side?'In ':'Out ')+second(time);
    const src=url(c);
    // Seek inside the frame, away from a boundary rounded to milliseconds.
    at=(time+(side?1:-1)*500/rate)/1000;
    if(key!==src){
      key=src;video.src=src;
    }else if(video.readyState>=1&&Math.abs(video.currentTime-at)>0.0002)seek();
  }
  function step(n,group=false){
    const value=Math.max(0,Math.min(Math.round(n),Number(input.max)));
    const values=edits[index].slice();
    if(values[side]===value){input.value=value;return;}
    values[side]=value;
    change(values,group?node:null);
  }
  input.oninput=()=>{if(input.value&&Number.isFinite(input.valueAsNumber))step(input.valueAsNumber,true);};
  input.onblur=()=>{input.value=edits[index][side];slide=null;};
  range.oninput=()=>step(range.valueAsNumber,true);
  range.onchange=()=>{slide=null;};
  range.onblur=()=>{slide=null;};
  back.onclick=()=>step(edits[index][side]-1);
  ahead.onclick=()=>step(edits[index][side]+1);
  return draw;
});

function review(){
  const warning=after.time>maxDuration?'Keep the edit within 20 minutes.':
    extra?.checked?trackWarning(tracks,after.time):'';
  find('error').textContent=warning;
  find('save').disabled=saving||!edits.some(changed)||!title.value.trim()||!!warning;
}
function refresh(){
  after=trimmed(clips,edits,rate);
  const max=limits(clips,edits,rate,index);
  panels.forEach((draw,i)=>draw(max[i]));
  choose.value=index;
  find('focus').textContent=pair(index);
  find('prev').disabled=!index;
  find('next').disabled=index===edits.length-1;
  find('reset').disabled=!changed(edits[index]);
  find('undo').disabled=!history.length;
  const list=find('list');
  const rows=[];
  edits.forEach((v,i)=>{
    choose.options[i].textContent=pair(i)+(changed(v)?' · edited':'');
    if(!changed(v))return;
    const li=document.createElement('li'),link=document.createElement('button');
    link.className='quiet';
    link.textContent=pair(i)+' · '+v.map(n=>n?'−'+n+'f':'0f').join(' / ');
    link.onclick=()=>{go(i);choose.focus();};
    li.append(link);rows.push(li);
  });
  list.replaceChildren(...rows);
  const saved=before.frames-after.frames;
  totals.textContent=after.frames+' frames · '+second(after.time)+(saved?' · '+saved+' frames shorter':'');
  review();
}
function go(i){
  index=i;slide=null;
  find('loading').textContent='';
  refresh();
}
function change(values,group){
  if(!group||group!==slide){
    history.push({edits,index});
    if(history.length>100)history.shift();
  }
  slide=group;
  edits=edits.with(index,values);
  refresh();
}
choose.onchange=()=>go(Number(choose.value));
find('prev').onclick=()=>go(index-1);
find('next').onclick=()=>go(index+1);
find('reset').onclick=()=>change([0,0]);
find('undo').onclick=()=>{
  const prior=history.pop();
  if(prior){edits=prior.edits;go(prior.index);}
};
const play=screening(find,url);
find('before').onclick=()=>play(index,before,after,false);
find('after').onclick=()=>play(index,before,after,true);
title.oninput=review;
if(extra)extra.onchange=review;
askEditors({room,find,model,preview(item,pick,author){
  const result=compareTiming({clips,rate,edits,item,pick});
  const label=find('result');
  if(!result){
    label.textContent='One of the protected or neighboring trims changed. Undo that trim or reopen the rehearsal first.';
    return;
  }
  go(item.index);
  const same=edits[index].every((n,i)=>n===result.choice[i]);
  if(!same)change(result.choice,null);
  label.textContent=author+(same?' picked the timing already on your desk.':' · Trying this timing. Undo returns to yours.');
  play(index,result.baseline,result.trial,true,['Rehearsal','Proposal']);
}});
form.onsubmit=event=>{event.preventDefault();submit(false);};
find('rehearse').onclick=()=>submit(true);
async function submit(practice){
  if(saving||(!practice&&find('save').disabled))return;
  if(!title.value.trim()){title.reportValidity();title.focus();return;}
  const choices={stamp,rate,title:title.value,trims:edits,copyTracks:extra?.checked??false};
  const fields=practice?
    {rehearsal:JSON.stringify({...choices,request:rehearsalId,index,...intent()})}:
    {edit:JSON.stringify({...choices,request,rehearsal:saved?.id})};
  const controls=[...room.querySelectorAll('button,input,select')].filter(el=>!el.disabled);
  saving=true;
  for(const control of controls)control.disabled=true;
  try{
    const response=await fetch(form.action,{method:'POST',redirect:'error',headers:{Accept:'application/json'},body:new URLSearchParams(fields)});
    const responseData=await response.json();
    if(!response.ok||!responseData.path)throw new Error(responseData.error||'Open the source timeline and check its clips.');
    leaving=true;
    location.assign(responseData.path);
  }catch(error){
    saving=leaving=false;
    for(const control of controls)control.disabled=false;
    refresh();
    find(practice?'issue':'error').textContent=error instanceof SyntaxError||error instanceof TypeError?
      'Check the Studio connection and retry this edit.':error.message;
  }
}
window.addEventListener('beforeunload',event=>{
  if(!leaving&&modified()){event.preventDefault();event.returnValue='';}
});
window.addEventListener('pagehide',()=>{if(find('player').open)find('player').close();});
window.addEventListener('pageshow',event=>{
  if(event.persisted&&leaving){location.reload();return;}
  refresh();
});
refresh();

// A long module load must never discard the first choice.
choose.disabled=false;
room.querySelector('.jt-work').inert=false;
