import {board,frameAt,layoutPlan,score,timeline,formats} from './board.mjs';
import {loadType,setup} from './picture.mjs';

const root=document.querySelector('[data-launch-clip]');
const el=selector=>root.querySelector(selector);
const stage=el('[data-mg-stage]'),canvas=el('[data-mg-screen]');
const {fields,base,old}=JSON.parse(stage.dataset.mgStage);
const form=el('[data-mg-form]'),save=el('[data-mg-save]'),approve=el('[data-mg-approve]');
const format=el('[data-mg-format]'),status=el('[data-mg-status]'),warning=el('[data-mg-warn]');
const scrub=el('[data-mg-time]'),play=el('[data-mg-play]'),hear=el('[data-mg-sound]');
const output=el('[data-mg-clock]'),renders=el('[data-mg-print]');
const shots=[...root.querySelectorAll('[data-mg-go]')];
const choices=[...root.querySelectorAll('[data-mg-side]')];
let ticket=0,layout,draw,pictures={},n=36,started=0,playing=false,raf,sound,mixer,track,pcm;
let startOver=true,playTicket=0,draft=false,side='new';
const active=Object.create(null);
function stop(){
  playTicket++;
  playing=false;
  cancelAnimationFrame(raf);
  if(track){track.onended=null;track.stop();track.disconnect();track=null}
  delete stage.dataset.playing;
  play.textContent='Play';
}
function show(frame){
  n=Math.max(0,Math.min(layout.frames-1,frame));
  const state=frameAt(layout.plan,n);
  const image=draw(n);
  canvas.getContext('2d').drawImage(image,0,0);
  output.textContent='F'+n;
  scrub.value=n;
  for(let i=0;i<shots.length;i++)shots[i].setAttribute('aria-pressed',String(i+1===state.shot));
  canvas.setAttribute('aria-label',timeline(layout.plan)[state.shot-1].copy);
}
function step(){
  if(!playing)return;
  const seconds=track?mixer.currentTime:performance.now()/1000;
  const at=Math.floor((seconds-started)*24);
  if(at>=layout.frames){show(layout.frames-1);stop();return}
  if(at!==n)show(at);
  raf=requestAnimationFrame(step);
}
async function listen(){
  if(!draw)return;
  if(playing)return stop();
  if(startOver||n>=layout.frames-1)show(0);
  startOver=false;
  const attempt=++playTicket;
  const request=ticket;
  playing=true;
  try{
    if(hear.checked){
      mixer??=new AudioContext();
      await mixer.resume();
      if(!playing||request!==ticket||attempt!==playTicket)return;
      if(!sound){
        pcm=score(layout.plan,'mix');
        sound=mixer.createBuffer(1,pcm.length,48000);
        const samples=sound.getChannelData(0);
        for(let k=0;k<pcm.length;k++)samples[k]=pcm[k]/32768;
      }
      track=mixer.createBufferSource();track.buffer=sound;track.connect(mixer.destination);
      const from=mixer.currentTime;
      started=from-n/24;
      track.start(from,n/24);
    }else started=performance.now()/1000-n/24;
    stage.dataset.playing=track?'mix':'silent';
    play.textContent='Pause';
    raf=requestAnimationFrame(step);
  }catch{
    status.textContent='Sound is unavailable. Uncheck the score to watch silently.';
    stop();
  }
}
function changeFrame(at){
  if(!draw)return;
  startOver=false;stop();show(at);
}
scrub.oninput=()=>changeFrame(scrub.valueAsNumber);
play.onclick=listen;
hear.onchange=()=>{const resume=playing;stop();if(resume)listen()};
for(const b of root.querySelectorAll('[data-mg-shift]'))b.onclick=()=>changeFrame(n+Number(b.dataset.mgShift));
for(const b of shots)b.onclick=()=>changeFrame(Number(b.dataset.start));
for(const b of choices)b.onclick=()=>{
  if(!draw)return;
  startOver=false;
  stop();side=b.dataset.mgSide;
  if(approve)approve.elements.storyboard.checked=false;
  if(renders)renders.elements.confirm.checked=false;
  lock(false);
  const value=side==='old'?old:Number(fields.counter);
  layout=layoutPlan({...layout.plan,counter:value},format.value);
  draw=setup(layout,pictures);
  for(const choice of choices)choice.setAttribute('aria-pressed',String(b===choice));
  storyboard(layout.plan);
  status.textContent='Previewing shot 2 with '+value+'. The saved board still uses '+fields.counter+'.';
  show(frameAt(layout.plan,n).shot===2?n:layout.plan.opening+layout.plan.settle+7);
};
function revoke(pics){
  for(const image of Object.values(pics))image.close();
}
async function load(plan,signal){
  const result={};
  try{
    await loadType();
    for(const key of ['art','logo'])if(plan[key]){
      signal.throwIfAborted();
      const res=await fetch(base+'/images/'+plan[key],{signal,redirect:'error'});
      if(!res.ok||!['image/png','image/jpeg'].includes(res.headers.get('content-type')))
        throw Error('Check the image pins, file size and dimensions.');
      result[key]=await createImageBitmap(await res.blob());
    }
    signal.throwIfAborted();
    return result;
  }catch(e){revoke(result);throw e}
}
function storyboard(plan){
  const movements=timeline(plan);
  shots.forEach((button,k)=>{
    const {start,end}=movements[k],frame=k===1?start+plan.settle+7:start+Math.floor((end-start)*.63);
    const still=button.querySelector('canvas'),ctx=still.getContext('2d');
    const img=draw(frame),w=still.width,h=still.height;
    const scale=Math.min(w/img.width,h/img.height);
    const a=img.width*scale,b=img.height*scale;
    ctx.clearRect(0,0,w,h);ctx.drawImage(img,(w-a)/2,(h-b)/2,a,b);
    if(renders){
      const proof=renders.querySelectorAll('canvas')[k];
      const h=Math.round(proof.width*img.height/img.width);
      proof.height=h;proof.getContext('2d').drawImage(img,0,0,proof.width,h);
    }
    button.dataset.start=frame;
    button.querySelector('small').textContent='F'+start+'–'+(end-1);
  });
}
function lock(disabled){
  format.disabled=disabled||!!active.render;
  if(save)save.disabled=disabled;
  if(approve){
    approve.querySelector('button').disabled=disabled||side==='old';
    approve.elements.storyboard.disabled=disabled||side==='old';
  }
  if(renders){
    const held=disabled||!!active.render||side==='old';
    renders.querySelector('[type=submit]').disabled=held;
    renders.elements.confirm.disabled=held;
    renders.elements.format.disabled=held;
    renders.elements.sound.disabled=held;
  }
  for(const control of [scrub,play,hear,...choices,...shots])control.disabled=disabled;
}
function source(){
  const result={...fields};
  if(form)for(const key of Object.keys(fields))result[key]=form.elements.namedItem(key).value;
  return result;
}
function update(focus=null){
  const seq=++ticket;
  startOver=true;
  lock(true);stop();
  delete stage.dataset.ready;
  delete stage.dataset.shape;
  clearTimeout(active.timer);
  active.controller?.abort();
  active.controller=new AbortController();
  if(warning)warning.textContent='';
  status.textContent='Preparing the preview…';
  const [w,h]=formats[format.value];
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  if(renders){
    for(const proof of renders.querySelectorAll('canvas'))proof.height=Math.round(proof.width*h/w);
  }
  active.timer=setTimeout(async()=>{
    let fresh;
    try{
      const plan=board(source());
      if(side==='old')plan.counter=old;
      const identity=[plan.art,plan.logo].join('.');
      if(!draw||active.asset!==identity)fresh=await load(plan,active.controller.signal);
      if(seq!==ticket){if(fresh)revoke(fresh);return}
      const next=layoutPlan(plan,format.value);
      const paint=setup(next,fresh||pictures);
      if(fresh){revoke(pictures);pictures=fresh;fresh=null;active.asset=identity}
      layout=next;draw=paint;
      sound=null;pcm=null;
      canvas.width=layout.width;canvas.height=layout.height;
      scrub.max=layout.frames-1;
      el('[data-mg-length]').textContent=(layout.frames/24).toFixed(2)+' s · 24 fps';
      storyboard(plan);
      if(focus)n=Number(shots[focus-1].dataset.start);
      show(n);
      const small=Math.min(...Object.values(draw.sizes))<20;
      status.textContent=small?'Some type is under 20 output pixels. Try shorter wording and inspect on a phone.':
        side==='old'?'Showing the earlier number. The saved version stays the same.':'';
      stage.dataset.shape=format.value;
      stage.dataset.ready=layout.frames;
      lock(false);
    }catch(error){
      if(fresh)revoke(fresh);
      if(seq!==ticket)return;
      draw=null;
      format.disabled=false;
      const message=error.name==='Error'?error.message:'Check your image, font or connection to the Studio host.';
      if(warning)warning.textContent=message;
      status.textContent=message+' Preview on hold.';
      canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
      for(const shot of shots)shot.querySelector('canvas').getContext('2d').clearRect(0,0,216,124);
    }
  },focus?100:12);
}

if(form){
  form.addEventListener('input',event=>{
    draft=true;
    const key=event.target.name;
    update(['counter','unit','rise','settle','demo'].includes(key)?2:
      ['title','action','closing'].includes(key)?3:1);
  });
  form.addEventListener('submit',event=>{if(save.disabled)event.preventDefault();else draft=false});
}
if(approve)approve.addEventListener('submit',event=>{
  if(side!=='new'||!draw||!stage.dataset.ready)event.preventDefault();
});
format.onchange=()=>{
  if(renders){
    renders.elements.format.value=format.value;
    renders.elements.confirm.checked=false;
  }
  if(approve)approve.elements.storyboard.checked=false;
  update();
};
if(renders){
  const message=el('[data-mg-job]'),cancel=el('[data-mg-stop]');
  const submit=renders.querySelector('[type=submit]');
  renders.elements.format.onchange=()=>{
    format.value=renders.elements.format.value;
    format.onchange();
  };
  renders.elements.sound.onchange=()=>{renders.elements.confirm.checked=false};
  cancel.onclick=()=>active.render?.abort();
  renders.onsubmit=async event=>{
    event.preventDefault();
    if(active.render||!draw||!stage.dataset.ready||stage.dataset.shape!==format.value||submit.disabled||side!=='new'||renders.elements.format.value!==format.value)return;
    stop();
    const here=renders.action.slice(0,-'/print'.length);
    const controller=new AbortController();
    const {signal}=controller;
    active.render=controller;
    const data=new URLSearchParams(new FormData(renders));
    const freeze=[format,submit,renders.elements.format,renders.elements.sound,renders.elements.confirm,...choices];
    for(const input of freeze)input.disabled=true;
    message.textContent='Checking existing shots…';
    cancel.hidden=false;
    let waiting=false;
    const poll=setInterval(async()=>{
      if(waiting)return;
      waiting=true;
      try{
        const status=await(await fetch(here+'/progress',{signal,redirect:'error'})).json();
        if(status?.total&&active.render===controller)message.textContent=status.done===status.total?
          'Checking picture, sound and saved shots…':status.done+' / '+status.total+' frames on the local host';
      }catch{}finally{waiting=false}
    },800);
    try{
      const result=await fetch(renders.action,{method:'POST',body:data,signal});
      if(!result.ok||!result.redirected||!result.url.startsWith(here))throw Error('Render not confirmed.');
      message.textContent='Opening the finished clip…';
      history.replaceState(null,'',here+'#out-'+data.get('format')+'-'+data.get('sound'));
      location.reload();
    }catch{
      message.textContent=signal.aborted?'Stop requested. Reopen the board to see which shots finished.':
        'Could not confirm the render. Check the board, local host tools and pins. Run again to reuse finished shots.';
    }finally{
      clearInterval(poll);
      active.render=null;
      controller.abort();
      cancel.hidden=true;
      renders.elements.confirm.checked=false;
      for(const input of freeze)input.disabled=false;
      lock(!draw||!stage.dataset.ready);
    }
  };
}
window.addEventListener('beforeunload',event=>{
  if(!draft&&!active.render)return;
  event.preventDefault();event.returnValue='';
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('pagehide',()=>{stop();active.controller?.abort();active.render?.abort()});
window.addEventListener('pageshow',event=>{if(event.persisted)update()});
update();
