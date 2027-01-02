import {viewFrame} from './view-frame.js';

const form=document.querySelector('[data-first-picture]');
const get=name=>form.querySelector('[data-ip-'+name+']');
const choice=get('choice'),host=get('frame'),controls=get('controls'),status=get('message');
const play=get('play'),scrub=get('scrub'),clock=get('clock');
let controller,view,frame=0,tick=0;

function pause(){
  cancelAnimationFrame(tick);
  tick=0;
  play.textContent='Play';
}

function unavailable(){
  pause();
  controller?.abort();
  host.hidden=controls.hidden=true;
  host.replaceChildren();
  view=null;
  status.textContent='Preview unavailable. Save the plan to try this setup in the editor.';
}

function draw(n){
  if(!view)return;
  try{
    frame=n;
    const cue=view.draw(n,view.pan?n:0);
    clock.textContent=view.frames?(n+1)+' / '+view.frames:cue;
    scrub.value=String(n);
    scrub.setAttribute('aria-valuetext',view.frames?cue+' · Frame '+clock.textContent:cue);
    play.textContent=tick?'Pause':n===view.frames-1?'Replay':'Play';
  }catch{unavailable()}
}

async function select(){
  pause();
  controller?.abort();
  controller=new AbortController();
  const {signal}=controller;
  view=null;
  const {picture,label,summary,tip}=JSON.parse(choice.selectedOptions[0].dataset.setup);
  get('summary').textContent=summary;
  get('tip').textContent=tip;
  const canvas=document.createElement('canvas');
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',label+' preview. '+summary);
  canvas.addEventListener('webglcontextlost',unavailable,{once:true,signal});
  host.replaceChildren(canvas);
  host.hidden=false;
  controls.hidden=true;
  status.textContent='Preparing preview…';
  try{
    if(picture.kind==='drawing'){
      const {firstAction}=await import('../cels/study.mjs');
      signal.throwIfAborted();
      picture.clip=firstAction(picture.study);
    }
    const next=await viewFrame(picture,canvas,signal);
    if(signal.aborted)return;
    view=next;
    const steps=view.frames?view.frames-1:view.pan??0;
    scrub.max=String(steps);
    scrub.setAttribute('aria-label',view.frames?'Preview frame':'Explore map');
    controls.hidden=steps===0;
    play.hidden=!view.frames;
    status.textContent='';
    draw(0);
  }catch{if(!signal.aborted)unavailable()}
}

play.onclick=()=>{
  if(!view?.frames)return;
  if(tick){pause();return;}
  const rate=view.fps,count=view.frames;
  if(frame===count-1)draw(0);
  if(!view)return;
  const start=performance.now()-frame*1000/rate;
  const advance=now=>{
    const next=Math.max(frame,Math.floor((now-start)*rate/1000));
    if(next>=count){
      pause();
      draw(count-1);
      return;
    }
    if(next!==frame)draw(next);
    if(tick)tick=requestAnimationFrame(advance);
  };
  play.textContent='Pause';
  tick=requestAnimationFrame(advance);
};
scrub.oninput=()=>{pause();draw(scrub.valueAsNumber)};
choice.onchange=select;
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('pagehide',event=>{
  pause();
  if(!event.persisted)controller?.abort();
});
window.addEventListener('pageshow',event=>{if(event.persisted)select()});
select();
