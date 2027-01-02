import {screenTime} from '../content-clock.mjs';
import {picturePass} from './picture-pass.mjs';
import {inspectAssembly,repeatedAction} from './plan.mjs';

const room=document.querySelector('[data-as-room]');
const get=k=>room.querySelector('[data-as-'+k+']');
const limits=JSON.parse(room.dataset.limits);
const select=get('file'),movie=get('movie'),start=get('start'),end=get('end'),tip=get('tip');
const title=get('title'),add=get('add'),save=get('save'),order=get('order'),review=get('review');
const pass=get('pass'),status=get('status');
const files=new Map(Array.from(select.options,o=>[o.value,{
  media:o.dataset.media,title:o.dataset.title,label:o.textContent,size:Number(o.dataset.size)
}]));
const labels=JSON.parse(room.dataset.logged||'{}');
const logged=shot=>shot?.length===5?labels[shot.slice(3).join('/')]:null;
const undo=[];
let shots=[],editing=-1,active,viewing,stopPass,frame;
const seconds=ms=>(ms/1000).toFixed(3);
const read=input=>input.validity.valid?Math.round(input.valueAsNumber*1000):NaN;
function point(){
  const item=[select.value,read(start),read(end)];
  const prior=shots[editing],record=logged(prior);
  if(record&&prior[0]===item[0]&&item[1]>=record.start&&item[2]<=record.end)
    item.push(prior[3],prior[4]);
  return item;
}
const at=()=>Math.round(movie.currentTime*1000);
const plan=list=>inspectAssembly(list,files,limits);
const setStatus=value=>{status.textContent=value;};

function interrupt(){
  viewing=false;
  cancelAnimationFrame(frame);
  get('check').textContent='Play trim';
}
function stop(){
  interrupt();
  movie.pause();
}
function trim(){
  const item=point();
  const cut=plan([item]);
  const attempt=plan(editing<0?[...shots,item]:shots.with(editing,item));
  const ready=!!active?.duration;
  for(const key of ['in','out','all'])get(key).disabled=!ready;
  get('check').disabled=!ready||!!cut.error;
  add.disabled=!ready||!!attempt.error;
  if(!ready)return;
  tip.textContent=attempt.error??seconds(cut.total)+' s selected'+(editing<0?'':' · Editing shot '+(editing+1));
  if(!attempt.error&&logged(shots[editing])&&!logged(item))
    tip.textContent+=' · Saving outside the logged take or changing the source will remove the take link.';
  start.setAttribute('aria-invalid',String(!Number.isInteger(item[1])||item[1]<0||item[1]>=item[2]));
  end.setAttribute('aria-invalid',String(!Number.isInteger(item[2])||item[2]>active.duration||item[2]-item[1]<100));
}
let loading;
async function source(id,values,whole=false){
  stop();
  loading?.abort();
  const request=loading=new AbortController();
  active=null;
  status.textContent='';
  get('retry').hidden=true;
  tip.textContent='Checking the picture length…';
  select.value=id;
  const file=files.get(id);
  start.value=end.value='';
  start.disabled=end.disabled=true;
  get('duration').textContent=get('current').textContent='';
  trim();
  movie.src=file.media;
  movie.load();
  try{
    if(!file.duration){
      const response=await fetch(room.dataset.home+'/assembly?measure',{method:'POST',redirect:'error',signal:request.signal,
        headers:{Accept:'application/json'},body:new URLSearchParams({id})});
      const data=await response.json();
      if(loading!==request)return;
      if(!response.ok||!Number.isInteger(data.duration))throw Error(data.error||'Could not check this picture.');
      file.duration=data.duration;
      file.fps=data.fps;
    }
    if(loading!==request||movie.error)return;
    active=file;
    start.disabled=end.disabled=false;
    start.max=seconds(file.duration-100);
    end.max=seconds(file.duration);
    start.value=seconds(values?.[1]??0);
    end.value=seconds(values?.[2]??(whole?file.duration:Math.min(file.duration,3000)));
    get('duration').textContent=(file.fps?file.fps+' fps · ':'')+seconds(file.duration)+' s';
    movie.currentTime=read(start)/1000;
    trim();
  }catch(error){
    if(loading!==request)return;
    get('retry').hidden=false;
    tip.textContent=error instanceof SyntaxError||error instanceof TypeError?
      'Unable to check the picture. Check your connection and reopen the video.':error.message;
  }
}
function unavailable(){
  loading?.abort();
  stop();
  active=null;
  start.disabled=end.disabled=true;
  trim();
  get('retry').hidden=false;
  tip.textContent='Unable to open that video. Check the pinned version and this browser’s video support.';
}
movie.onerror=()=>{if(movie.error)unavailable();};
select.onchange=()=>source(select.value);
get('retry').onclick=()=>{
  files.get(select.value).duration=undefined;
  source(select.value,shots[editing]?.[0]===select.value?shots[editing]:undefined);
};
function clock(){
  get('current').textContent=seconds(at())+' s';
  if(!viewing)return;
  if(!movie.seeking&&at()>=read(end)){
    stop();
    movie.currentTime=read(start)/1000;
  }else frame=requestAnimationFrame(clock);
}
movie.ontimeupdate=()=>{if(!viewing)clock();};
movie.onended=movie.onpause=interrupt;
get('check').onclick=async()=>{
  if(viewing)return stop();
  movie.currentTime=read(start)/1000;
  viewing=true;
  get('check').textContent='Stop trim';
  try{await movie.play();if(viewing)clock();}
  catch{if(viewing){stop();tip.textContent='Use the player controls to check this trim.';}}
};
for(const [key,input] of [['in',start],['out',end]]){
  get(key).onclick=()=>{
    stop();
    input.value=seconds(at());
    trim();
  };
  input.oninput=()=>{stop();trim();};
  input.onchange=()=>{
    const ms=read(input);
    if(Number.isInteger(ms))movie.currentTime=ms/1000;
  };
}
get('all').onclick=()=>{
  stop();
  start.value='0.000';
  end.value=seconds(active.duration);
  movie.currentTime=0;
  trim();
};

function closePass(){
  stopPass?.();
  stopPass=null;
  get('source').hidden=false;
  pass.hidden=true;
  review.textContent='Watch sequence';
}
const fingerprint=()=>JSON.stringify([shots,title.value.trim(),get('format').value]);
let baseline;
function controls(){
  save.disabled=editing>=0||!shots.length||!title.value.trim();
  get('draft').disabled=save.disabled||fingerprint()===baseline;
  get('undo').disabled=editing>=0||!undo.length;
  review.disabled=editing>=0||!shots.length;
  get('cancel').hidden=editing<0;
  add.textContent=editing<0?'Add shot':'Update shot '+(editing+1);
}
function openEdit(i){
  closePass();
  editing=i;
  draw();
  source(shots[i][0],shots[i]);
  select.focus();
}
function checkAction(){
  const list=get('repeats');
  const items=repeatedAction(shots);
  list.hidden=items.length===0;
  get('repeat-count').textContent=items.length+' '+(items.length===1?'repeat':'repeats')+' between shots';
  get('matches').replaceChildren(...items.map(({i,start,end,first,second,join,repairs})=>{
    const row=document.createElement('li');
    const text=document.createElement('p');
    text.textContent='Shots '+i+' and '+(i+1)+' both use '+seconds(start)+' – '+seconds(end)+' s of the same video.';
    row.append(text);
    function button(label,action){
      const el=document.createElement('button');
      el.type='button';el.className='quiet';el.textContent=label;
      el.setAttribute('aria-label',label+' · Shots '+i+' and '+(i+1));
      el.disabled=editing>=0;el.onclick=action;
      row.append(el);
    }
    button('First use',()=>watch(first));
    button('Second use',()=>watch(second));
    button('Watch join',()=>watch(Math.max(0,join-750)));
    for(const {i:j,shot} of repairs){
      const label=shot?'Trim '+seconds(end-start)+' s from shot '+(j+1):'Remove shot '+(j+1);
      button(label,()=>{
        const list=shot?shots.with(j,shot):shots.toSpliced(j,1);
        change(list,(shot?'Trimmed':'Removed')+' shot '+(j+1)+'. Undo to restore it.',j);
      });
    }
    return row;
  }));
}
function draw(){
  const state=plan(shots);
  get('empty').hidden=!!shots.length;
  get('count').textContent=shots.length?shots.length+' / '+limits.maxClips+' · '+screenTime(state.total):'';
  order.replaceChildren(...shots.map(([id,a,b],i)=>{
    const item=document.createElement('li'),name=document.createElement('strong'),duration=document.createElement('span');
    const group=document.createElement('div');
    if(i===editing)item.setAttribute('aria-current','true');
    const record=logged(shots[i]);
    name.textContent=(i+1)+'. '+files.get(id).label+(record?' · '+record.label:'');
    duration.textContent=seconds(a)+' → '+seconds(b)+' s';
    function button(text,description,disabled,action){
      const el=document.createElement('button');
      el.type='button';el.className='quiet';el.textContent=text;
      el.setAttribute('aria-label',description+' shot '+(i+1));
      el.disabled=editing>=0||disabled;
      el.onclick=action;
      group.append(el);
    }
    const move=j=>{
      const copy=shots.slice();
      [copy[i],copy[j]]=[copy[j],copy[i]];
      change(copy,'Moved shot '+(i+1)+' to '+(j+1)+'.',j);
    };
    button('Edit','Edit',false,()=>openEdit(i));
    button('↑','Move up',!i,()=>move(i-1));
    button('↓','Move down',i===shots.length-1,()=>move(i+1));
    button('Remove','Remove',false,()=>change(shots.filter((_,n)=>n!==i),'Removed shot '+(i+1)+'.',i));
    item.append(name,duration,group);
    return item;
  }));
  checkAction();
  controls();
  trim();
}
function change(list,text,focus){
  closePass();
  undo.push(shots);
  if(undo.length>48)undo.shift();
  shots=list;
  editing=-1;
  draw();
  setStatus(text);
  if(focus!==undefined){
    const el=order.children[Math.min(focus,shots.length-1)]?.querySelector('button');
    (el??get('undo')).focus();
  }
}
get('undo').onclick=()=>{
  closePass();
  shots=undo.pop();
  draw();
  setStatus('Last change undone.');
};
add.onclick=()=>{
  stop();
  const item=point();
  const list=editing<0?[...shots,item]:shots.with(editing,item);
  if(plan(list).error)return trim();
  if(!title.value.trim()&&!shots.length)title.value=active.title.slice(0,100).toWellFormed();
  const n=editing<0?list.length:editing+1;
  const detached=logged(shots[editing])&&!logged(item);
  change(list,(editing<0?'Added':'Updated')+' shot '+n+'.'+(detached?' Take link removed. Undo to restore it.':''));
  if(!add.disabled)add.focus();
};
get('cancel').onclick=()=>{stop();setStatus('');editing=-1;draw();select.focus();};
title.oninput=get('format').onchange=controls;

get('back').onclick=()=>{closePass();select.focus();};
review.onclick=()=>{
  if(stopPass){closePass();return;}
  watch(0);
};
function watch(initial){
  closePass();
  stop();
  const list=pass.querySelector('.cs-takes');
  list.replaceChildren(...shots.map(([id,start,end],i)=>{
    const el=document.createElement('button'),file=files.get(id);
    el.type='button';el.textContent=i+1;
    const record=logged(shots[i]);
    Object.assign(el.dataset,{csShot:'',start,end,name:file.title+(record?' · '+record.label:''),media:file.media});
    el.setAttribute('aria-label','Shot '+(i+1)+' · '+file.title);
    return el;
  }));
  pass.querySelector('[data-cs-seek]').max=plan(shots).total-1;
  get('source').hidden=true;
  pass.hidden=false;
  review.textContent='Back to trimming';
  setStatus('');
  stopPass=picturePass(pass,initial);
  const play=pass.querySelector('[data-cs-play]');
  play.focus();
  play.scrollIntoView({block:'center'});
}
get('draft').onclick=()=>send(true);
save.onclick=()=>send(false);
async function send(draft){
  stop();
  closePass();
  const request=draft?room.dataset.draftRequest:room.dataset.request;
  const body=new URLSearchParams({request,format:get('format').value,title:title.value,shots:JSON.stringify(shots)});
  if(draft)body.set('parent',room.dataset.parent??'');
  if(draft&&room.dataset.combined)body.set('origin',room.dataset.combined);
  get('desk').disabled=true;
  setStatus('Checking the selected videos…');
  try{
    const response=await fetch(room.dataset.home+'/assembly'+(draft?'?draft':''),{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
    const result=await response.json();
    if(!response.ok||result.id!==request)throw Error(result.error||'Review this sequence before saving.');
    if(draft){
      location.replace(room.dataset.home+'/assembly?draft='+request);
      return;
    }
    location.assign(room.dataset.home+'?cut='+result.id+'#current-cut');
  }catch(error){
    get('desk').disabled=false;
    setStatus(error instanceof TypeError||error instanceof SyntaxError?
      'Check your connection. Retry with the same title and shots to reopen this '+(draft?'draft.':'cut.'):error.message);
  }
}
window.addEventListener('pagehide',()=>{stop();closePass();});
window.addEventListener('pageshow',()=>{get('desk').disabled=false;});
if(room.dataset.selection){
  shots=JSON.parse(room.dataset.selection);
  if(room.hasAttribute('data-combined'))baseline=null;
  else if(room.dataset.parent)baseline=fingerprint();
  else title.value=files.get(shots[0][0]).title.slice(0,100).toWellFormed();
}
draw();
source(select.value,shots[0],room.hasAttribute('data-whole'));
