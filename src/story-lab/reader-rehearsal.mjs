import {begin,choose,endFrame,fps,readScene,skip,tick} from './rehearsal.mjs';
import {editReading} from './reading-edit.mjs';

const room=document.querySelector('[data-reading-room]');
const {scene,moment}=JSON.parse(room.dataset.readingRoom);
const find=key=>room.querySelector('[data-reading-'+key+']');
const {reveal,handoff,reaction}=scene,later=handoff+reaction;
const still=frame=>tick(scene,begin(scene,'play'),frame);
const control=still(handoff),after=skip(scene,begin(scene,'play'));
const action=arm=>choose(scene,control,arm);
const left=action('left'),right=action('right');
const marks={
  first:['Opening',still(0),reveal-1],
  before:['Before clue',still(reveal-1)],
  reveal:['Reveal',still(reveal),handoff-1],
  last:['Last shot',still(handoff-1)],
  control:['Watched',control],skip:['After Skip',after],
  film:['Film choice',action(scene.film),later-1],
  a:['A · Reaction',left,later-1],b:['B · Reaction',right,later-1],
  holdA:['A · Last beat',tick(scene,left,reaction-1)],holdB:['B · Last beat',tick(scene,right,reaction-1)],
  laterA:['A · Later',tick(scene,left,reaction),endFrame(scene)-1],
  laterB:['B · Later',tick(scene,right,reaction),endFrame(scene)-1]
};
const stops={
  passage:['first','before','control','skip'],
  film:['first','before','reveal','last','control','film'],
  handoff:['reveal','last','control','skip'],
  choice:['control','skip','a','b','holdA','holdB','laterA','laterB']
}[moment];
const start={passage:'first',film:'before',handoff:'skip',choice:'a'};
const choices={
  passage:{'gameplay-designer':'control'},
  film:{'gameplay-designer':'last','narrative-continuity-specialist':'last'},
  handoff:{'film-director':'last','narrative-continuity-specialist':'control'},
  choice:{screenwriter:'control','narrative-continuity-specialist':'laterA'}
};

const canvas=room.querySelector('canvas'),mask=find('mask'),run=find('run');
const screen=find('screen'),frame=find('frame');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const buttons=new Map();
let key,pose,timer=0,renderer,loading,failed=false;
const edit=editReading(room,scene,id=>{
  mask.setAttribute('aria-pressed','false');
  find('caption').hidden=false;
  if(key===id&&pose.frame===marks[id][1].frame&&!timer)paint(false);
  else jump(id);
},()=>paint(false));

function describe(){
  const action=pose.branch;
  if(find('caption').hidden)return 'Picture only · Show the words to check the scene.';
  if(action)return (action==='left'?'A · ':'B · ')+scene[action]+(pose.frame>=later?' → '+pose.value:'');
  if(pose.frame===handoff)return 'A · '+scene.left+'   /   B · '+scene.right;
  return 'Control at F'+handoff+' · '+(handoff-pose.frame)+(pose.frame===handoff-1?' frame':' frames')+' away';
}
function paint(picture=true){
  const working=edit.view();
  const shown=readScene(working,pose);
  const show=(el,text)=>{if(el.textContent!==text)el.textContent=text};
  frame.textContent='F'+pose.frame;
  const label=pose.frame===marks[key][1].frame?marks[key][0]:
    pose.frame===reveal-1?'Before clue':pose.frame===handoff-1?'Last shot':
    pose.frame===later-1?(pose.branch==='left'?'A':'B')+' · Last beat':marks[key][0];
  const original=working===scene?shown:readScene(scene,pose);
  const changed=shown.line!==original.line||shown.clue!==original.clue;
  show(find('label'),label+(changed?' · My line':''));
  show(find('line'),shown.line);
  show(find('clue'),shown.clue);
  if(picture&&renderer){
    try{
      canvas.hidden=false;
      renderer.draw({frame:pose.frame,scene,view:shown.stage,branch:pose.branch,reduced:reduced.matches});
      mask.hidden=false;
    }catch{
      renderer.dispose();
      renderer=null;
      fallback();
    }
  }
  if(!timer)show(find('status'),(failed?'Picture unavailable. Showing scene text. ':'')+describe());
}
function fallback(){
  failed=true;
  canvas.hidden=mask.hidden=true;
  find('caption').hidden=false;
  mask.setAttribute('aria-pressed','false');
}
async function picture(){
  if(scene.set){
    const {stageCamera}=await import('../rooms/story-stage.mjs');
    return stageCamera(canvas,scene.set,960);
  }
  const {signalRoom}=await import('./room.mjs');
  return signalRoom(canvas);
}
function pause(){
  cancelAnimationFrame(timer);
  timer=0;
}
function transport(){
  const end=marks[key][2];
  run.hidden=!end||end===marks[key][1].frame;
  if(run.hidden)return;
  run.textContent=timer?'Pause':pose.frame===end?'Replay beat':pose.frame!==marks[key][1].frame?'Continue':'Play to F'+end;
}
function jump(next){
  pause();
  key=next;
  pose=marks[key][1];
  for(const [id,button] of buttons)button.setAttribute('aria-pressed',String(id===key));
  transport();
  paint();
}
for(const id of stops){
  const [label,state]=marks[id],button=document.createElement('button');
  button.type='button';
  button.dataset.readingPoint=id;
  button.append(label);
  const time=document.createElement('span');
  time.textContent='F'+state.frame;
  button.append(time);
  button.onclick=()=>jump(id);
  find('points').append(button);
  buttons.set(id,button);
}
run.onclick=()=>{
  if(timer){pause();transport();paint();return}
  const [,first,end]=marks[key];
  const from=pose.frame===end?first:pose;
  const start=performance.now();
  function advance(now){
    const due=Math.max(0,Math.floor((now-start)*fps/1000));
    const next=tick(scene,from,Math.min(due,end-from.frame));
    if(next.frame!==pose.frame){pose=next;paint()}
    timer=pose.frame<end?requestAnimationFrame(advance):0;
    if(!timer){transport();paint()}
  }
  advance(start);
  transport();
};
mask.onclick=()=>{
  const caption=find('caption');
  caption.hidden=!caption.hidden;
  mask.setAttribute('aria-pressed',String(caption.hidden));
  paint();
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&room.open){pause();transport();paint()}});
room.addEventListener('close',()=>{if(!room.open)pause()});
new ResizeObserver(()=>{if(room.open&&renderer&&!timer)paint()}).observe(screen);

for(const button of document.querySelectorAll('[data-open-rehearsal]')){
  button.onclick=()=>{
    const note=button.closest('[data-scene-note]');
    // The saved assignment selects the starting point. A reply is text only.
    const heading={passage:'From page to screen',film:'Find the clue',handoff:'Taking control',choice:'Compare choices'};
    room.querySelector('h2').textContent=note?.querySelector('summary').textContent||heading[moment];
    find('task').textContent=note?note.querySelector('[data-reading-advice]').textContent:
      button.closest('.first-response').querySelector('[data-reading-tip]').textContent;
    mask.setAttribute('aria-pressed','false');
    find('caption').hidden=false;
    const page=room.querySelector('details');
    if(page)page.open=false;
    // Reserve the stage before the first paint. Late 3D imports must
    // never move a button out from under the creator’s finger.
    if(!loading&&(scene.set||scene.style==='door')){
      canvas.hidden=false;
      screen.setAttribute('aria-busy','true');
      loading=picture().then(view=>{renderer=view}).catch(fallback).then(()=>{
        screen.removeAttribute('aria-busy');
        if(room.open)paint();
      });
    }
    room.showModal();
    room.scrollTop=0;
    edit.open(button,room.querySelector('h2').textContent);
    jump(choices[moment][button.dataset.openRehearsal]??start[moment]);
  };
  button.hidden=false;
}
