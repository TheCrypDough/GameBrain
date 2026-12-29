import {compare,summary,instant} from './timing.mjs';
import {drawStrip} from './timing-strip.mjs';
import {localClip} from './timing-clip.mjs';

const root=document.querySelector('[data-qt]');
const get=k=>root.querySelector('[data-qt-'+k+']');
const source=JSON.parse(root.dataset.qt);
const {frames,proposed,fps}=source;
const mode=get('mode'),cue=get('cue'),tap=get('tap'),buffer=get('buffer'),skip=get('skip');
const scrub=get('scrub'),play=get('play'),speed=get('speed'),strip=get('strip');
const record=get('record'),note=get('note'),question=get('question');
const clip=localClip(get,pause,refresh);
let current=proposed,playing=null,frameCall=null,dirty=false,saving=false,sent=false;

function read(){
  if(!cue.validity.valid||mode.value==='input'&&(!tap.validity.valid||!buffer.validity.valid))return;
  return {...source,mode:mode.value,cue:cue.valueAsNumber,tap:tap.valueAsNumber,
    buffer:buffer.valueAsNumber,skip:skip.checked};
}
function step(position){
  current=Math.min(frames-1,Math.max(0,position));
  scrub.value=current;
  get('now').textContent=current;
  get('time').textContent=instant(current,fps).toFixed(4)+' s';
  get('prev').disabled=current===0;
  get('next').disabled=current===frames-1;
  clip(current,fps);
  const state=read();
  strip.hidden=!state;
  if(!state){
    get('phase').textContent='Check the frame values to compare cues.';
    return;
  }
  const result=compare(state);
  drawStrip(strip,current,state,result);
  const phase=(mark,trial)=>{
    const stage=current===mark?'cue':current<mark?'before':'after';
    return stage+(trial?.trigger===current?' · act once':'');
  };
  get('phase').textContent='A '+phase(proposed,result.input?.a)+'     B '+phase(state.cue,result.input?.b)+
    (result.input&&current===state.tap?'     ↓ press':'');
}

function pause(){
  cancelAnimationFrame(frameCall);
  playing=null;
  play.textContent='Play around cue';
}
function move(to){pause();step(to);}
function playWindow(){
  if(playing){pause();return;}
  const state=read();
  if(!state)return;
  const pad=Math.ceil(.6*fps);
  const close=Math.abs(state.cue-proposed)<=2*fps;
  const center=close?proposed:state.cue;
  const start=Math.max(0,Math.min(state.cue,center)-pad);
  const end=Math.min(frames-1,Math.max(state.cue,center)+pad);
  step(start);
  play.textContent='Pause';
  playing=performance.now();
  const animate=now=>{
    if(playing===null)return;
    const frame=start+Math.floor(Math.max(0,now-playing)*fps*Number(speed.value)/1000);
    if(Math.min(frame,end)!==current)step(Math.min(frame,end));
    if(frame>=end)pause();
    else frameCall=requestAnimationFrame(animate);
  };
  frameCall=requestAnimationFrame(animate);
}

function prepare(state){
  const ask=state.mode==='film'?'Which cue would you choose? Give me one detail to look or listen for.':
    'Keep these frames fixed. What could miss or repeat the action? Give one check. No build or device is specified.';
  question.value=ask;
  dirty=false;
}
function refresh(){
  pause();
  const input=mode.value==='input';
  get('controls').hidden=!input;
  const state=read();
  get('valid').hidden=play.disabled=!state;
  get('error').hidden=!!state;
  get('error').textContent=state?'':'Enter whole frames from 0 to '+(frames-1)+'.';
  if(state){
    const result=compare(state);
    get('a').textContent='A · '+proposed;
    get('b').textContent='B · '+state.cue;
    get('first').textContent=result.a;
    get('second').textContent=result.b;
    get('gap').textContent=result.change;
    get('guide').textContent=input?'↓ marks your press. White dots show the simulated action. Try a tap just before each cue. Verify the real result in your engine.':
      'A is the proposal. Scrub to a frame and choose Set here for B. Step through both cues to judge whether the movement or cut reads.';
    get('facts').textContent=summary(state);
    get('reference').value=summary(state);
    get('contents').textContent=input?'Markers and timing tests for JavaScript, Godot, C# and C++. Includes no reference video or project text.':
      'Blender marker script, CSV and WebVTT. Includes no reference video or project text.';
    if(!dirty)prepare(state);
    get('stale').hidden=!dirty;
    get('saved').hidden=true;
  }
  step(current);
}
function setFrame(field){
  field.value=current;
  refresh();
}
get('prev').onclick=()=>move(current-1);
get('next').onclick=()=>move(current+1);
get('a').onclick=()=>move(proposed);
get('b').onclick=()=>move(cue.valueAsNumber);
get('mark').onclick=()=>setFrame(cue);
get('press').onclick=()=>setFrame(tap);
get('reset').onclick=()=>{
  for(const field of [cue,tap,buffer])field.value=field.defaultValue;
  skip.checked=false;
  move(proposed);
  refresh();
};
scrub.oninput=()=>move(scrub.valueAsNumber);
mode.onchange=skip.onchange=cue.oninput=tap.oninput=buffer.oninput=refresh;
speed.onchange=pause;
play.onclick=playWindow;
document.addEventListener('visibilitychange',pause);
new ResizeObserver(()=>step(current)).observe(get('scrub'));
question.oninput=()=>{dirty=true;get('stale').hidden=false;};
note.oninput=()=>{get('saved').hidden=true;};
get('fresh').onclick=()=>{if(read()){prepare(read());get('stale').hidden=true;}};
get('brief').onsubmit=event=>{
  if(saving||!read()||!question.value.trim())event.preventDefault();
  else sent=!note.value.trim();
};
get('download').onclick=async()=>{
  const state=read(),target=get('download'),status=get('failed');
  if(!state||target.disabled)return;
  pause();
  const {mode,cue,tap,buffer,skip}=state;
  const data={mode,cue,...(mode==='input'&&{tap,buffer,skip})};
  status.textContent='';
  target.disabled=true;
  try{
    const res=await fetch(location.href,{method:'POST',redirect:'error',
      body:new URLSearchParams({data:JSON.stringify(data)})});
    if(!res.ok||res.headers.get('content-type')!=='application/zip')throw Error();
    const zip=await res.blob();
    const a=document.createElement('a');
    a.href=URL.createObjectURL(zip);
    a.download='GameBrain-timing.zip';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch{
    status.textContent='Could not download these cues. Check your connection and reopen the reply if it changed.';
  }finally{
    target.disabled=false;
  }
};
record.onsubmit=async event=>{
  event.preventDefault();
  const state=read(),out=get('problem');
  get('saved').hidden=true;
  if(!state||saving)return;
  if(!note.value.trim()){out.textContent='Add one thing you noticed.';return;}
  pause();
  saving=root.inert=true;
  out.textContent='';
  try{
    const data={base:record.dataset.qtRecord||null,state:get('decision').value,revisionId:null,
      result:summary(state)+'\n'+note.value.trim()};
    const res=await fetch(location.pathname+'/decide',{method:'POST',redirect:'error',headers:{accept:'application/json'},
      body:new URLSearchParams({data:JSON.stringify(data)})});
    const body=await res.json();
    if(!res.ok)throw Error(body?.error||'Reopen the question to check what was saved.');
    if(typeof body?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(body.id)||
      body.id===data.base||body.state!==data.state||body.result!==data.result)
      throw Error('Could not confirm this save. Check the result in the original workflow. Your drafts are still here.');
    if(dirty){
      saving=root.inert=false;
      note.value='';
      record.dataset.qtRecord=body.id;
      get('saved').hidden=false;
    }else{
      sent=true;
      location.assign(location.pathname+'#creator-decision');
    }
  }catch(error){
    out.textContent=error.name==='SyntaxError'?'Reopen Studio to check the save.':error.message;
    saving=root.inert=false;
  }
};
window.addEventListener('beforeunload',event=>{
  if(!sent&&(dirty||note.value.trim())){event.preventDefault();event.returnValue=true;}
});
window.addEventListener('pagehide',pause);
window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  sent=false;
  saving=root.inert=false;
  refresh();
});
refresh();
