import {viewer} from '../figure/viewer.mjs';
import {timing} from '../figure/recipe.mjs';

const canvas=document.querySelector('[data-cast-view]');
const actions=document.querySelector('.pp-cast-controls');
const notice=document.querySelector('[data-cast-fallback]');
const play=actions.querySelector('[data-reel]');
const zoom=actions.querySelector('[data-closeup]');
const turn=actions.querySelector('[data-turn]');
const actor=JSON.parse(canvas.dataset.castView);
const audition=document.querySelector('.pp-audition');
if(audition){
  auditionGuidance(audition);
  const focus=audition.elements.direction;
  function changeDirection(){
    const sample=focus.selectedOptions[0].dataset.direction;
    const brief=audition.querySelector('[data-direction-share]');
    brief.textContent=sample;
    brief.hidden=!sample;
    audition.elements.note.required=!sample;
  }
  focus.addEventListener('change',changeDirection);
  window.addEventListener('pageshow',changeDirection);
  changeDirection();
}
const {seconds}=timing(actor);
let reel,observer,playing=false,time=0,last=0,frame;

function stop(){
  playing=false;
  play.textContent='Play';
  cancelAnimationFrame(frame);
}
function close(){
  stop();
  observer?.disconnect();
  reel?.close();
  reel=null;
}
function paint(){
  if(!reel)return;
  reel.draw(actor,{time,pitch:5,yaw:Number(turn.value),zoom:1,portrait:zoom.getAttribute('aria-pressed')==='true',guides:false});
}
function run(now){
  if(!playing)return;
  time=(time+(now-last)/1000)%seconds;
  last=now;
  paint();
  frame=requestAnimationFrame(run);
}
function open(){
  try{
    canvas.hidden=false;
    reel=viewer(canvas);
    reel.build(actor);
    paint();
    observer=new ResizeObserver(paint);
    observer.observe(canvas);
    actions.hidden=false;
    notice.hidden=true;
  }catch{
    close();
    canvas.hidden=true;
    actions.hidden=true;
    notice.hidden=false;
  }
}
play.onclick=()=>{
  if(playing)return stop();
  playing=true;
  play.textContent='Pause';
  last=performance.now();
  frame=requestAnimationFrame(run);
};
zoom.onclick=()=>{
  zoom.setAttribute('aria-pressed',String(zoom.getAttribute('aria-pressed')!=='true'));
  paint();
};
turn.oninput=paint;
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
window.addEventListener('pagehide',close);
window.addEventListener('pageshow',e=>{if(e.persisted)open();});
open();

function auditionGuidance(form){
  const box=form.querySelector('[data-audition-guide]');
  if(!box)return;
  const project=form.elements.storyProject,pick=form.elements.storyPick;
  const preview=form.querySelector('[data-guide-preview]'),label=form.querySelector('[data-guide-choice]');
  const full=form.querySelector('[data-guide-link]'),home=full.getAttribute('href');
  const focus=form.elements.direction;
  const none=pick.options[0].textContent;
  const media={all:'Shared',film:'Film',game:'Game'};
  const scope=()=>focus.selectedOptions[0].dataset.accepts.split(' ');
  const allowed=row=>scope().includes(row.medium);
  let notes=JSON.parse(box.dataset.notes),fetching;
  function update(){
    const current=notes.find(row=>row.pick===pick.value);
    const path=project?'/studio/projects/'+project.value+'/manuscript/continuity':home;
    full.href=path+(current?'?ref='+current.id:'');
    label.textContent=current?'· '+current.topic+' v'+current.version:'· Optional';
    preview.textContent=current?media[current.medium]+' · '+current.topic+' · '+current.guidance:
      !notes.length?'No active guidance here.':
      notes.some(allowed)?'Choose one note to see the exact words before you share them.':'No notes match this direction. Try Shared guidance.';
  }
  function populate(){
    const old=pick.value;
    const available=notes.filter(allowed);
    pick.replaceChildren(new Option(none,''));
    for(const row of available)pick.add(new Option(media[row.medium]+' · '+row.name+' · '+row.topic+' v'+row.version,row.pick));
    if(available.some(row=>row.pick===old))pick.value=old;
    update();
    if(old&&!pick.value){
      box.open=true;
      preview.textContent='The new direction uses different guidance. Choose again or continue without a note.';
    }
  }
  async function load(){
    cancel();
    const local=project.selectedIndex===0;
    const current=new AbortController();
    fetching=current;
    pick.value='';
    notes=[];
    populate();
    pick.disabled=true;
    preview.textContent='Opening story notes…';
    try{
      if(local)notes=JSON.parse(box.dataset.notes);
      else{
        const url=new URL(form.action);
        url.searchParams.set('guides',project.value);
        const res=await fetch(url,{signal:current.signal,redirect:'error',headers:{accept:'application/json'}});
        if(!res.ok)throw new Error();
        const rows=await res.json();
        if(fetching!==current)return;
        notes=rows;
      }
      populate();
    }catch{
      if(fetching===current)preview.textContent='Could not open the notes. Check the current production or choose another project.';
    }finally{
      if(fetching===current){pick.disabled=false;fetching=null;}
    }
  }
  function cancel(){
    fetching?.abort();
    fetching=null;
  }
  if(project){
    project.selectedIndex=0;
    project.onchange=load;
  }
  form.addEventListener('submit',event=>{
    if(fetching){event.preventDefault();box.open=true;preview.textContent='Wait for the notes to open before preparing the audition.';}
  });
  window.addEventListener('pagehide',cancel);
  window.addEventListener('pageshow',event=>{if(event.persisted&&pick.disabled&&project)load();});
  focus.addEventListener('change',populate);
  pick.onchange=update;
  populate();
}
