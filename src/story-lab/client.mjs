import {player} from './player.mjs';
import {filmControls} from '../film-print/controls.mjs';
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

filmControls(lab,'The film was not confirmed. Reopen this take to check its approval, or try again when the renderer is free.');
