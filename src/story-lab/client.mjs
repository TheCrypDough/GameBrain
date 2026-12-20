import {player} from './player.mjs';
import {publicScene,sceneFields,storyChecks} from './scene.mjs';

const lab=document.querySelector('[data-lab]');
const initial=JSON.parse(lab.dataset.lab),form=lab.querySelector('[data-scene-form]');
const theater=lab.querySelector('[data-theater]');
let preview;
function show(scene){
  theater.hidden=false;
  lab.querySelector('[data-empty]').hidden=true;
  preview??=player(theater);
  preview.setup(scene);
}
if(initial&&!theater.hidden)show(initial);
if(form){
  const facts=JSON.parse(lab.dataset.facts),source=form.querySelector('[data-source-line]');
  const notice=form.querySelector('[data-draft-note]');
  function describe(){
    const match=facts.find(f=>form.elements.fact.value===f.id+'.'+f.version);
    source.hidden=!match;
    source.textContent=match?.direction||'';
  }
  describe();
  form.addEventListener('invalid',event=>{
    const section=event.target.closest('details');
    if(section)section.open=true;
  },true);
  form.addEventListener('input',()=>{
    describe();
    notice.textContent='Draft changed. Choose Try changes to update the rehearsal.';
  });
  const tryChanges=form.querySelector('[data-preview]');
  tryChanges.onclick=()=>{
    if(!form.reportValidity())return;
    const data=new FormData(form);
    const scene=Object.fromEntries(Object.entries(sceneFields).map(([key,[,type]])=>
      [key,Array.isArray(type)?Number(data.get(key)):data.get(key).trim()]));
    const checks=storyChecks(scene);
    if(checks.blocks.length){notice.textContent=checks.blocks.join(' ');return}
    show(publicScene(scene));
    notice.textContent='Rehearsing unsaved changes. '+checks.warnings.join(' ');
    theater.scrollIntoView({block:'start'});
  };
  tryChanges.disabled=false;
}

const render=lab.querySelector('[data-print-film]');
if(render){
  const progress=render.querySelector('[data-film-progress]');
  const bar=progress.querySelector('progress'),status=progress.querySelector('p');
  let working=false;
  function finish(){
    working=false;
    render.querySelector('button').disabled=false;
    progress.hidden=true;
  }
  window.addEventListener('pageshow',finish);
  render.addEventListener('submit',async event=>{
    event.preventDefault();
    if(working)return;
    working=true;
    progress.hidden=false;
    render.querySelector('button').disabled=true;
    const url=new URL(render.action);
    const base=url.pathname.slice(0,-'/render'.length);
    async function refresh(){
      try{
        const response=await fetch(base+'/progress',{cache:'no-store'});
        if(response.ok){
          const tick=await response.json();
          if(tick&&working){
            bar.value=tick.done;
            status.textContent=tick.done===tick.total?'Checking picture and sound…':
              'Rendering frame '+(tick.done+1)+' of '+tick.total+'. Keep this page open.';
          }
        }
      }catch{/* Only the render response confirms a saved film. */}
      if(working)setTimeout(refresh,640);
    }
    try{
      const result=fetch(url,{method:'POST',body:new URLSearchParams(new FormData(render))});
      refresh();
      const reply=await result;
      if(!reply.ok||!reply.redirected||new URL(reply.url).pathname!==base)throw Error('Not saved');
      working=false;
      history.replaceState(null,'',base+'#film');
      location.reload();
    }catch{
      finish();
      progress.hidden=false;
      status.textContent='The film was not confirmed. Reopen this take to check its approval, or try again when the renderer is free.';
    }
  });
}

const output=lab.querySelector('[data-film-output] video');
if(output){
  const buttons=[...lab.querySelectorAll('[data-film-frame]')];
  function markShot(){
    const frame=Math.floor(output.currentTime*24+.001);
    const selected=buttons.findLast(b=>Number(b.dataset.filmFrame)<=frame);
    for(const button of buttons)button.setAttribute('aria-pressed',String(button===selected));
    for(const row of lab.querySelectorAll('[data-quote]'))row.hidden=!output.paused||row.dataset.quote!==selected?.dataset.filmFrame;
  }
  for(const event of ['loadedmetadata','timeupdate','play','pause','seeked'])output.addEventListener(event,markShot);
  markShot();
  for(const button of buttons){
    button.onclick=()=>{
      output.pause();
      output.currentTime=Number(button.dataset.filmFrame)/24;
    };
    button.disabled=false;
  }
}
