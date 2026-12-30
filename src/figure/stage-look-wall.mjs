import {techniques} from '../look/profiles.mjs';
import {stageStyles,stageProfile,finishOnly,shotStyle,finishName,finishKey,finishCode,surfaceModes} from './stage-style.mjs';

const craft={
  comic:{
    shape:'Check the silhouette as a single patch of ink. Leave a sliver of space between the arm and torso.',
    surface:'Keep your midtones open so the dots read on skin. Check the eyes at the final screen size.',
    motion:'Pose the windup and impact as separate panels. For a fast hit, use a single frame of stretched action.'
  },
  neon:{
    shape:'Reserve the brightest edge for the subject. Watch whether a bright sign draws attention away from the face.',
    surface:'Try a cool edge on the coat and a warmer reflection in the eyes. Leave a dark area around the hands.',
    motion:'Hold the skyline still while the performer turns across a light. Let the bright edge describe the turn.'
  },
  project:{
    shape:'Silhouette the cast against your lightest swatch. Make sure you can still tell who is who.',
    surface:'Check the darkest costume and the brightest background against your approved project palette.',
    motion:'Follow one gesture across the cut. Keep the same hand, eye line and direction clear on both sides.'
  },
  natural:{
    shape:'Check the outline of the pose against the set. Give the leading hand a clear space of its own.',
    surface:'Follow the light source on the set. Look for readable faces and contact shadows under the feet.',
    motion:'Watch when the feet make contact. A good shift of body weight often sells the movement before the step.'
  }
};
function drawAdvice(el,choice,kind){
  const key=choice.look?.source??'natural';
  el('craft').textContent=(craft[key]??techniques[key])[kind];
  for(const id of ['shape','surface','motion'])el('learn-'+id).setAttribute('aria-pressed',String(kind===id));
}
function copy(target,source){
  target.width=source.width;
  target.height=source.height;
  target.getContext('2d').drawImage(source,0,0);
}

// Use the same renderer and pose clock as the stage. Keep a small, bounded
// contact sheet in memory only while comparing finishes.
export function lookWall(el,{plan,frame,index,project,earlier,render,restore,apply,pair,ask,needsSave}){
  const box=el('wall'),grid=el('options'),numbers=el('on-shots'),status=el('color-progress');
  const left=el('before'),right=el('after'),wipe=el('wipe'),keep=el('apply-color');
  const original=shotStyle(plan,plan.shots[index]);
  const pinned=new Map();
  for(const style of [project,...earlier,pair?.left,pair?.right]){
    if(style?.source==='project')pinned.set(finishCode(style),style);
  }
  const choices=[{title:'Current · '+finishName(original),look:finishOnly(original)},
    ...[...pinned.values()].map(style=>({title:finishName(style)+(style.mix===100?'':' · '+style.mix+'%'),look:finishOnly(style)})),
    {title:'Original light',look:null},...Object.entries(stageStyles).map(([key,title])=>({title,look:finishOnly(stageProfile(key))}))];
  const trial=structuredClone(plan),targets=new Set([index]);
  const code=x=>x===choices[0]?'current':finishCode(x.look);
  let requested=pair&&[pair.a,pair.b].map(id=>choices.find(x=>code(x)===id));
  let lesson=pair?.lesson??'shape',active,anchor=choices[0],handle,closed=false,complete=false;
  function update(){
    const same=!active||finishKey(anchor.look)===finishKey(active.look);
    el('ask-color').disabled=!ask||same;
    el('ask-color').textContent=needsSave?'Save scene and ask the art team':'Ask the art team';
    el('ask-why').textContent=!ask?'Finish the current work before preparing another comparison.':
      same?'Choose two different treatments to ask the crew.':
      'Compare this frame’s settings. The pictures stay here. Review the questions before sending.';
    keep.disabled=!active||!targets.size;
    keep.textContent=active?'Apply '+finishName(active.look):'Choose a finish';
    el('anchor').disabled=!active||anchor===active;
    el('anchor').textContent=active&&anchor===active?'Current reference':'Use as reference';
    el('start-over').disabled=anchor===choices[0];
    wipe.disabled=!active;
    for(const x of choices)x.button.setAttribute('aria-pressed',String(x===active));
  }
  function position(){
    const at=wipe.value;
    wipe.parentNode.style.setProperty('--split',at+'%');
    wipe.setAttribute('aria-valuetext',at+'% reference, '+(100-Number(at))+'% selected');
  }
  function setAnchor(choice){
    anchor=choice;
    copy(left,choice.view);
    el('before-label').textContent=choice.title;
    update();
  }
  function pick(choice){
    active=choice;
    copy(right,choice.view);
    el('after-label').textContent=choice.title;
    drawAdvice(el,choice,lesson);
    el('after-label').parentNode.title='Left is the reference. Right is the selected finish.';
    if(wipe.value==='100')wipe.value=48;
    position();update();
  }
  function release(){
    if(closed)return;
    closed=true;box.oncancel=null;el('ask-color').onclick=null;
    cancelAnimationFrame(handle);
    if(!complete)restore();
    left.width=right.width=0;
    for(const choice of choices)choice.view.width=0;
    grid.replaceChildren();
    numbers.replaceChildren(numbers.querySelector('legend'));
    for(const node of [el('wall-close'),el('anchor'),el('start-over'),keep])node.onclick=null;
    for(const kind of ['shape','surface','motion'])el('learn-'+kind).onclick=null;
    wipe.oninput=null;
  }
  function preview(i){
    if(closed||!box.open)return;
    const choice=choices[i];
    try{
      trial.shots[index].look=choice.look;
      copy(choice.view,render(trial));
      choice.button.disabled=false;
      if(!i){
        setAnchor(choice);pick(choice);
        const ratio=left.width/left.height;
        wipe.parentNode.style.setProperty('--ratio',String(ratio));
      }
      if(requested?.every(x=>x&&!x.button.disabled)){
        setAnchor(requested[0]);pick(requested[1]);requested=null;
      }
      if(i+1<choices.length){
        status.textContent='Previewing '+(i+1)+' of '+choices.length+' finishes…';
        handle=requestAnimationFrame(()=>preview(i+1));
      }else{
        status.textContent='Drag across the picture to compare. Only color and surface change.';
        complete=true;
        restore();
      }
    }catch{
      if(!complete){complete=true;restore();}
      status.textContent='Some previews could not be drawn. Close this view to check the stage.';
    }
  }

  for(const x of choices){
    const button=x.button=document.createElement('button');
    button.type='button';button.disabled=true;
    button.dataset.fsOption=x===choices[0]?'current':x.look?.source??'natural';
    if(x.look?.source==='project'){
      button.dataset.fsProject=finishCode(x.look);
      button.title=x.title+' · '+surfaceModes[x.look.texture];
      button.setAttribute('aria-label',button.title);
    }
    button.setAttribute('aria-pressed','false');
    x.view=document.createElement('canvas');
    x.view.setAttribute('aria-hidden','true');
    button.append(x.view,x.title);
    button.onclick=()=>{requested=null;pick(x);};
    grid.append(button);
  }
  for(const [i,s] of plan.shots.entries()){
    const label=document.createElement('label'),check=document.createElement('input');
    check.type='checkbox';check.checked=i===index;check.dataset.fsTarget=i;
    const title='Shot '+(i+1)+' · '+finishName(shotStyle(plan,s));
    label.title=title;check.setAttribute('aria-label',title);
    check.onchange=()=>{if(check.checked)targets.add(i);else targets.delete(i);update();};
    label.append(check,String(i+1));numbers.append(label);
  }
  el('wall-title').textContent='Compare looks · Shot '+(index+1)+' · Frame '+(frame+1);
  el('wall-close').onclick=()=>box.close();
  el('anchor').onclick=()=>{requested=null;setAnchor(active);};
  el('ask-color').onclick=()=>{
    if(!ask||!active||finishKey(active.look)===finishKey(anchor.look))return;
    const intent=[frame,lesson,code(anchor),code(active)].join('.');
    box.close();release();ask(intent);
  };
  el('start-over').onclick=()=>{requested=null;setAnchor(choices[0]);};
  for(const kind of ['shape','surface','motion'])el('learn-'+kind).onclick=()=>{
    if(!active)return;
    lesson=kind;drawAdvice(el,active,lesson);
  };
  wipe.value=48;wipe.oninput=position;
  keep.onclick=()=>{
    if(!active||!targets.size)return;
    const look=active.look;
    box.close();
    release();
    apply(targets,look);
  };
  box.addEventListener('close',release,{once:true});
  box.oncancel=release;
  box.showModal();
  box.scrollTop=0;grid.scrollLeft=0;
  preview(0);
}
