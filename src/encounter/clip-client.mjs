import {clipTime,clipFormats,readClip,tickAt,focusMoment} from './clip.mjs';
import {clipAudio,cues,sampleRate,soundEvents,wave} from './clip-sound.mjs';
import {replay} from './replay.mjs';

const root=document.querySelector('[data-highlight]');
const setup=JSON.parse(root.dataset.highlight);
const {clip:original,config,data,id,url,base,printing}=setup;
const run=replay(config,data);
const get=k=>root.querySelector('[data-hl-'+k+']');
const all=k=>root.querySelectorAll('[data-hl-'+k+']');
const canvas=get('view'),time=get('time'),go=get('play'),error=get('error'),video=get('video');
let clip={...original},clock=clipTime(clip),frame=clock.keyFrame,draw;
let playing=false,raf,voice,soundtrack,context,job=0;
let film=setup.film,dirty=false,busy='',invalid='',pending,leaving=false;

function availability(){
  const blocked=!!busy||!!invalid;
  go.disabled=blocked||!draw;
  time.disabled=blocked||!draw;
  get('save').disabled=blocked||!!id&&!dirty;
  get('settings').disabled=!!busy;
  get('wav').disabled=blocked||clip.sound==='none';
  get('frame').disabled=blocked||!draw;
  get('prev').disabled=blocked||frame===0;
  get('next').disabled=blocked||frame>=clock.frames-1;
  for(const button of all('mark'))button.disabled=blocked;
  get('jump').disabled=blocked;
  get('info').textContent=invalid||(busy==='save'?'Saving…':
    `${dirty?'Unsaved · ':''}${clock.width} × ${clock.height} · ${clock.frames} frames · 30 fps · ${(clock.frames/30).toFixed(2)} s`);
  get('export').hidden=!id||dirty;
  const pinned=film?.pinned;
  get('render').hidden=!!film||!printing;
  get('pin').hidden=!film||!!pinned;
  get('cut').hidden=!pinned||!!film.cut;
  get('edit').hidden=!pinned||!film.cut;
  get('download').hidden=!pinned;
  get('output').hidden=dirty||!pinned;
  for(const key of ['render','pin','cut'])get(key).disabled=blocked;
  get('meter').hidden=busy!=='print';
  get('status').textContent=busy==='print'?'Rendering on the Studio host…':busy?'Checking the saved movie…':
    pinned?'Your MP4 is pinned in the project Library.':film?'Pin the saved MP4 to use it again.':
    printing?'Render the saved clip locally and pin the MP4 in this project.':
      'Enable the Library and local movie rendering on this Studio host to finish the MP4.';
  if(pinned){
    const asset='/studio/library/assets/'+film.asset+'/versions/'+film.id;
    get('download').href=asset+'/download';
    if(film.cut)get('edit').href=base+'/content/cuts/'+film.cut;
    if(video.getAttribute('src')!==asset+'/preview')video.src=asset+'/preview';
  }
}
function show(n){
  frame=Math.max(0,Math.min(n,clock.frames-1));
  const tick=tickAt(clip,frame);
  if(draw)draw(frame,clip);
  time.value=String(frame);
  get('position').textContent=`Frame ${frame+1} / ${clock.frames} · tick ${tick}${tick===clip.beat?' · Highlight':''}`;
  get('prev').disabled=frame===0||!!busy;
  get('next').disabled=frame===clock.frames-1||!!busy;
}
function stop(){
  job++;playing=false;cancelAnimationFrame(raf);
  if(voice){voice.stop();voice.disconnect();voice=null;}
  go.textContent='Play';
}
function seek(index){
  if(busy||invalid)return;
  stop();video.pause();show(index);
}
function syncFields(){
  for(const node of all('opt'))node.value=clip[node.dataset.hlOpt];
  for(const node of all('bound'))node.value=clip[node.dataset.hlBound];
}
function update(reset){
  stop();video.pause();soundtrack=null;
  error.textContent='';invalid='';
  if(reset)syncFields();
  try{
    const input={};
    for(const node of all('bound'))input[node.dataset.hlBound]=node.valueAsNumber;
    for(const node of all('opt')){
      const key=node.dataset.hlOpt;
      input[key]=key==='freeze'?Number(node.value):node.value;
    }
    clip=readClip(input,data.last);
    clock=clipTime(clip);
    get('source').href=setup.replay+'?tick='+clip.beat;
    get('source').textContent='← Run '+setup.no+' · tick '+clip.beat;
    if(clock.over)invalid='Use up to 32 seconds. Shorten the range or choose a faster speed.';
  }catch(e){invalid=e.message;}
  dirty=!!invalid||JSON.stringify(clip)!==JSON.stringify(original);
  time.max=clock.frames-1;
  const list=get('cues');
  list.replaceChildren();
  const events=invalid||clip.sound==='none'?[]:soundEvents(clip,run,config);
  get('count').textContent=clip.sound==='none'?'Silent':events.length+' sound cues';
  for(const event of events){
    const button=document.createElement('button');
    button.textContent=cues[event.name]+' · '+(event.frame+1);
    button.onclick=()=>seek(event.frame);
    list.append(button);
  }
  if(!invalid)show(clock.keyFrame);
  availability();
}
function mix(){
  return soundtrack??=clipAudio(clip,run,config);
}
async function play(){
  if(playing)return stop();
  if(busy||invalid||!draw)return;
  video.pause();stop();playing=true;
  const ticket=job;
  go.textContent='Pause';
  if(frame===clock.frames-1)show(0);
  const first=frame;
  let now=()=>performance.now()/1000;
  if(clip.sound!=='none'){
    try{
      context??=new AudioContext();
      await context.resume();
      if(ticket!==job)return;
      const samples=mix(),buffer=context.createBuffer(1,samples.length,sampleRate);
      const out=buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++)out[i]=samples[i]/32768;
      voice=context.createBufferSource();voice.buffer=buffer;
      voice.connect(context.destination);voice.start(0,first/clock.fps);
      now=()=>context.currentTime;
    }catch{
      if(ticket!==job)return;
      error.textContent='Audio preview unavailable. Use Effects WAV to hear this mix.';
    }
  }
  const start=now();
  function step(){
    if(ticket!==job)return;
    const index=first+Math.floor((now()-start)*clock.fps);
    if(index>=clock.frames){show(clock.frames-1);stop();return;}
    if(index!==frame)show(index);
    raf=requestAnimationFrame(step);
  }
  step();
}
go.onclick=play;
time.oninput=()=>seek(Number(time.value));
get('prev').onclick=()=>seek(frame-1);
get('next').onclick=()=>seek(frame+1);
get('jump').onclick=()=>seek(clock.keyFrame);
for(const node of all('mark'))node.onclick=()=>{
  const key=node.dataset.hlMark,value=tickAt(clip,frame);
  clip[key]=value;
  clip.beat=Math.min(clip.last,Math.max(clip.first,clip.beat));
  update(true);
};
for(const node of [...all('opt'),...all('bound')])node.oninput=()=>update(false);
get('reset').onclick=()=>{clip={...original};update(true);};
get('round').onclick=()=>{Object.assign(clip,focusMoment(run,clip.beat));update(true);};
get('whole').onclick=()=>{clip.first=0;clip.last=data.last;update(true);};

function download(blob,name){
  if(!blob){error.textContent='Could not save this file. Try again.';return;}
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1600);
}
get('frame').onclick=()=>{stop();canvas.toBlob(blob=>download(blob,'highlight.png'),'image/png');};
get('wav').onclick=()=>download(new Blob([wave(mix())],{type:'audio/wav'}),'highlight-effects.wav');

async function request(path,values){
  const response=await fetch(path,{headers:{accept:'application/json'},
    ...(values&&{method:'POST',body:new URLSearchParams(values)})});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again to continue.');
  const result=await response.json();
  if(!response.ok)throw new Error(result.error??'Reopen the recording and try again.');
  return result;
}
function fail(e){
  error.textContent=e.message;error.scrollIntoView({block:'nearest'});
}
get('save').onclick=async()=>{
  if(busy||invalid)return;
  stop();video.pause();busy='save';root.inert=true;error.textContent='';availability();
  try{
    const key=JSON.stringify(clip);
    if(pending?.key!==key)pending={key,id:crypto.randomUUID()};
    const result=await request(url,{data:JSON.stringify({clip,id:pending.id})});
    leaving=true;
    location.assign(url+'/'+result.id);
  }catch(err){
    busy='';root.inert=false;availability();fail(err);
  }
};
async function finish(action){
  if(!id||busy||dirty)return;
  stop();video.pause();busy=action;error.textContent='';availability();
  const path=url+'/'+id,meter=get('meter');
  meter.removeAttribute('value');
  let timer,running=true;
  async function watch(){
    try{
      const progress=await request(path,{action:'progress'});
      if(running&&progress.total){meter.max=progress.total;meter.value=progress.done;
        get('status').textContent=`Rendering frame ${progress.done} of ${progress.total}…`;}
    }catch{/* The render response owns the result. */}
    if(running)timer=setTimeout(watch,1300);
  }
  try{
    if(action==='print')timer=setTimeout(watch,700);
    const result=await request(path,{action});
    if(result.clip!==id)throw new Error('Reopen the saved clip.');
    film=result;
  }catch(e){fail(e);}
  finally{clearTimeout(timer);running=false;busy='';availability();}
}
for(const [name,action] of [['render','print'],['pin','pin'],['cut','cut']])get(name).onclick=()=>finish(action);
const more=get('more');
if(more)more.onclick=async()=>{
  more.disabled=true;
  try{
    const {rows,before}=await request(url+'?before='+more.dataset.hlMore);
    for(const row of rows){
      const link=document.createElement('a'),item=document.createElement('li');
      link.href=url+'/'+row.id;
      link.textContent=`Clip ${row.number} · tick ${row.beat} · ${clipFormats[row.format][0]}${row.printed?' · MP4':''}`;
      item.append(link);get('list').append(item);
    }
    if(before)more.dataset.hlMore=before;
    else more.hidden=true;
  }catch(e){fail(e);}
  finally{more.disabled=false;}
};
video.onplay=stop;
window.addEventListener('beforeunload',event=>{
  if(dirty&&!leaving){event.preventDefault();event.returnValue=true;}
});
window.addEventListener('pagehide',event=>{
  stop();video.pause();
  if(!event.persisted){draw?.close();context?.close();}
});
window.addEventListener('pageshow',event=>{if(event.persisted&&(busy||leaving))location.reload();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
try{
  draw=(await import('./clip-frame.mjs')).setup(setup,canvas);
  draw(frame);
}catch{
  draw?.close();draw=null;
  get('no-preview').hidden=false;canvas.hidden=true;
}
update(true);root.inert=false;
