import {filmShots} from '../manuscript/film.mjs';
import {reel,prepareFilm} from '../manuscript/film-client.mjs';
import {scenePanel} from '../manuscript/crew-client.mjs';

const form=document.querySelector('[data-short-form]');
const at=k=>form.elements.namedItem(k);
const seed=JSON.parse(form.dataset.linesFromOpening);
if(seed)for(const [key,value] of Object.entries(seed)){
  at(key).value=value;
  at(key).dataset.fromOpening='true';
}
const monitor=document.querySelector('[data-short-monitor]'),hint=monitor.querySelector('[data-short-hint]');
const player=reel(monitor),next=document.querySelector('[data-short-next]');
next.onclick=()=>at('picture'+next.dataset.shot).focus();
const rehearsal=form.querySelector('[data-reel-open]'),status=form.querySelector('[data-board-status]');
const save=form.querySelector('button[type=submit]');
let dirty=false,saving=false,saved=false,loaded=false;
function update(field){
  const frames=filmShots.map((_,i)=>at('frames'+(i+1)).valueAsNumber);
  const valid=frames.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=1440);
  const shots=filmShots.map(({name,hint},i)=>{
    const n=i+1;
    return {title:at('name'+n).value.trim()||name,picture:at('picture'+n).value.trim()||hint,
      notes:at('notes'+n).value.trim()};
  });
  const empty=filmShots.findIndex((_,i)=>!at('picture'+(i+1)).value.trim());
  next.hidden=empty<0;
  next.dataset.shot=String(empty+1);
  next.textContent=empty<0?'':'Write shot '+(empty+1)+' ↓';
  if(!valid){
    player.stop();
    monitor.querySelector('[data-film-player]').hidden=true;
    hint.textContent='Use 1 to 1,440 whole frames for each shot to try the timing.';
    return;
  }
  monitor.querySelector('[data-film-player]').hidden=false;
  player.load({board:{shots,format:at('format').value},frames},loaded);
  loaded=true;
  const n=Number(/^(?:frames|name|picture|notes)([123])$/u.exec(field)?.[1]);
  if(n&&n!==player.shot())player.seek(frames.slice(0,n-1).reduce((a,b)=>a+b,0));
  hint.textContent=empty<0?'Check the cut. If the reveal feels early, give shot 1 more frames.':
    'Shot '+(empty+1)+' needs a picture. The prompts are for rehearsal only.';
}
const editShot=monitor.querySelector('[data-edit-shot]');
// Freeze the visible shot before a long press or keyboard activation
// can carry playback across a cut.
editShot.addEventListener('pointerdown',player.stop);
editShot.addEventListener('focus',player.stop);
editShot.onclick=()=>{
  player.stop();
  at('picture'+player.shot()).focus();
};
form.addEventListener('focusin',event=>{
  if(/^picture[123]$/u.test(event.target.name))update(event.target.name);
});
form.addEventListener('input',event=>{
  if(!event.target.name)return;
  dirty=true;
  status.textContent='';
  update(event.target.name);
});
form.addEventListener('timingchange',()=>update());
const screen=prepareFilm(form,rehearsal);
const crew=scenePanel(form,null,()=>{
  dirty=true;
  status.textContent='';
  update();
},waiting=>{
  form.inert=waiting;
  if(waiting)player.stop();
},(button,selection)=>{
  player.stop();
  screen(button,selection);
});
const copy=form.querySelector('[data-crew-copy-opening]');
if(copy)copy.onclick=()=>{
  const pictures=[at('picture1'),at('picture2')];
  const empty=pictures.find(field=>!field.value.trim());
  const note=form.querySelector('[data-crew-copy-note]');
  if(empty){
    note.textContent='Write both pictures first, or type a film brief above.';
    empty.focus();
  }else if(crew.copy(pictures.map(field=>field.value.trim()).join('\n\n'))){
    note.textContent='Copied two pictures. Check the brief before sending it.';
  }
};
rehearsal.disabled=false;
rehearsal.addEventListener('click',player.stop);
update();
monitor.hidden=false;

window.addEventListener('beforeunload',event=>{
  if(!saved&&(dirty||crew?.leaving())){event.preventDefault();event.returnValue=true}
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(saving||form.inert||save.disabled)return;
  const warning=crew?.leaving();
  if(warning&&!confirm(warning+' Save the storyboard and leave this desk?'))return;
  const body=new URLSearchParams(new FormData(form));
  player.stop();
  form.inert=saving=true;
  save.disabled=true;
  status.textContent='Saving storyboard…';
  try{
    const response=await fetch(form.action,{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
    const result=await response.json();
    if(!response.ok){
      status.textContent=(response.status===409?'This board already has a different first version.':result.error||'Check the film fields.')+
        ' Your edits are still here.';
      return;
    }
    const expected=new URL('../content/storyboards/'+at('id').value+'/1#film-timing',form.action);
    if(result.location!==expected.pathname+expected.hash)throw new Error('Check destination.');
    dirty=false;
    saved=true;
    location.assign(result.location);
  }catch{status.textContent='Save was not confirmed. Check Storyboards in another tab. Your edits are still here.'}
  finally{
    form.inert=saving=false;
    save.disabled=false;
    if(dirty)status.focus();
  }
});
