import {player} from './player.mjs';
import {signalRoom} from './room.mjs';
import {movieControls} from './movie-client.mjs';
import {filmControls} from '../film-print/controls.mjs';
import {publicScene,sceneFields,storyChecks} from './scene.mjs';
import {compareCues} from './compare.mjs';
import {coachMoment} from '../workspace/guide-settings.mjs';
import {begin,skip,tick,fps} from './rehearsal.mjs';

const lab=document.querySelector('[data-lab]');
const initial=JSON.parse(lab.dataset.lab),form=lab.querySelector('[data-scene-form]');
const theater=lab.querySelector('[data-theater]');
// The camera form can be used while the optional 3D modules are loading.
const staging=lab.querySelector('[data-stage-form]');
if(staging)setupCamera(staging);
const makeSet=initial?.set?(await import('../rooms/story-stage.mjs')).stageWalk:null;
let preview,rehearsed,pending=false;
lab.closest('main')?.addEventListener('gamebrain:guide',()=>preview?.stop());
coachMoment(lab,()=>{
  if(pending||(!rehearsed&&form)){
    return {role:'narrative-systems-designer',mark:'Scene draft · before rehearsal',
      hint:'Try changes to bring the draft into the player. Compare the clue after watching with the reminder after Skip.',
      question:'How can I test a change to the motive all the way through a clue, a skipped opening and two different consequences?'};
  }
  if(!rehearsed||theater.hidden)return;
  const {reveal,handoff,reaction}=rehearsed;
  const state=preview.position();
  if(state?.branch){
    const side=state.branch==='left'?'A':'B';
    const path=state.mode==='film'?'Film':state.skipped?'After Skip':'Played';
    return {role:'narrative-continuity-specialist',
      mark:path+' · Path '+side+' at F'+state.frame+' · Payoff at F'+(handoff+reaction)+' · '+fps+' fps',
      hint:'Replay the other path. Look for one lasting change caused by the decision, even if both paths reach the same place.',
      question:'Suggest a playtest for whether the later consequence feels earned and players remember what caused it.'};
  }
  if(state?.skipped){
    return {role:'playability-specialist',mark:'After Skip · Control at F'+handoff+' · '+fps+' fps',
      hint:'Cover the choice buttons. Can a new player tell what just happened and what they can do, without being told which choice to make?',
      question:'Give me a short test for whether the clue and recovery line explain the stakes without giving away the choice.'};
  }
  const frames=handoff-reveal;
  return {role:frames<fps?'input-and-readability-specialist':'playable-film-assembly-specialist',
    mark:'Clue at F'+reveal+' · Control at F'+handoff+' · '+fps+' fps',
    hint:'The clue has '+frames+' frame'+(frames===1?'':'s')+' before control. '+(frames<fps?
      'That’s under one second. Try showing it earlier, then check without sound.':
      'Compare watching and skipping. Both should leave the player able to act.'),
    question:'How can I test clue timing on a small screen and make the handoff feel deliberate on both routes?'};
});
function show(scene,pose){
  theater.hidden=false;
  lab.querySelector('[data-empty]').hidden=true;
  preview??=player(theater,makeSet,{signalRoom});
  preview.setup(scene,pose);
  rehearsed=scene;
  pending=false;
}
if(initial&&!theater.hidden)show(initial);
const rehearsal=lab.querySelector('[data-rehearse-control]');
if(rehearsal&&preview){
  rehearsal.hidden=false;
  const back=document.createElement('a');
  back.href='#consequences';
  back.textContent='Return to the choice review';
  back.hidden=true;
  theater.append(back);
  for(const button of rehearsal.querySelectorAll('[data-handoff]')){
    button.onclick=()=>{
      const start=begin(initial,'play');
      const pose=button.dataset.handoff==='skip'?skip(initial,start):tick(initial,start,initial.handoff);
      show(initial,pose);
      back.hidden=false;
      const choice=theater.querySelector('[data-choice]');
      choice.focus({preventScroll:true});
      choice.scrollIntoView({block:'center'});
    };
  }
  back.addEventListener('click',()=>rehearsal.querySelector('button').focus({preventScroll:true}));
}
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
    pending=true;
    describe();
    notice.textContent='Draft changed. Choose Try changes to update the rehearsal.';
  });
  const tryChanges=form.querySelector('[data-preview]');
  function updatedScene(){
    if(!form.reportValidity())return null;
    const data=new FormData(form);
    const scene=Object.fromEntries(Object.entries(sceneFields).map(([key,[,type]])=>
      [key,Array.isArray(type)?Number(data.get(key)):data.get(key).trim()]));
    const checks=storyChecks(scene);
    if(checks.blocks.length){notice.textContent=checks.blocks.join(' ');return null}
    notice.textContent='Rehearsing unsaved changes. '+checks.warnings.join(' ');
    return publicScene(scene,initial?.set?{set:initial.set}:null);
  }
  tryChanges.onclick=()=>{
    const scene=updatedScene();
    if(!scene)return;
    show(scene);
    theater.scrollIntoView({block:'start'});
  };
  if(lab.querySelector('[data-compare-cue]'))compareCues({lab,form,initial,updatedScene,show});
  tryChanges.disabled=false;
  if(lab.querySelector('[data-trial]')){
    const {tryGuidance}=await import('./what-if.mjs');
    tryGuidance({lab,form,updatedScene,show,start:mode=>preview.start(mode),stop:()=>preview?.stop()});
  }
}

function setupCamera(form){
  const {source,control,left,right}=form.elements;
  const status=form.querySelector('[role=status]');
  const submit=form.querySelector('button');
  function marks(reset){
    const effect=form.elements.event;
    effect.closest('label').hidden=effect.disabled=source.value!=='tide';
    const lighting=form.elements.light;
    const measured=lighting.querySelector('option[value="measured"]');
    if(measured){
      const available=source.selectedOptions[0].hasAttribute('data-sky');
      measured.disabled=measured.hidden=!available;
      if(reset&&available)lighting.value='measured';
      if(!available&&lighting.value==='measured')lighting.value='afternoon';
    }
    const count=Number(source.selectedOptions[0].dataset.marks);
    for(const field of [control,left,right])for(const option of field.options)
      option.disabled=Number(option.value)>count;
    if(reset||[control,left,right].some(field=>Number(field.value)>count)){
      const handoff=count>=4?3:2;
      control.value=String(handoff);
      left.value=String(handoff+1);
      right.value=String(handoff-1);
    }
  }
  source.addEventListener('change',()=>marks(true));
  marks(false);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    if(new Set([control.value,left.value,right.value]).size!==3){
      status.textContent='Choose three different marks for control and the two outcomes.';
      return;
    }
    const body=new URLSearchParams(new FormData(form));
    const fields=[...form.elements].filter(field=>!field.disabled);
    for(const field of fields)field.disabled=true;
    status.textContent='Checking camera and walking routes…';
    try{
      const result=await fetch(form.action,{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
      const data=await result.json();
      if(!result.ok){
        status.textContent=(data.error||'Open the latest take before continuing.')+' Your marks are still here.';
        return;
      }
      location.assign(new URL('../'+data.id+new URL(form.action).search,form.action));
    }catch{status.textContent='Could not confirm the take. Check saved scenes before trying again.'}
    finally{for(const field of fields)field.disabled=false}
  });
  submit.disabled=false;
  submit.hidden=false;
}
filmControls(lab,'The film was not confirmed. Reopen this take to check its approval, or try again when the renderer is free.');
movieControls(lab);
