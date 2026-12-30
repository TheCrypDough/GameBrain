import {focusMode,focusReadout} from './stage-focus.mjs';
import {listener} from './stage-listen.mjs';
import {effectPoints} from './stage-effects.mjs';
import {listeningPoints} from './stage-voice.mjs';
import {dubSettings,dubControl} from './stage-dialogue.mjs';
import {shotStyle,colorScope} from './stage-style.mjs';
import {designSettings,sceneControl} from './stage-design.mjs';
import {focusReview,labelFor,limitReason,proposal,timingChange} from './stage-options.mjs';
import {stageTime,frameAt,sceneModels} from './stage.mjs';

const root=document.querySelector('[data-camera-review]');
const {current,design,dubbing,effects,survey,link,runs,url,stage}=JSON.parse(root.dataset.cameraReview);
const el=name=>root.querySelector('[data-sc-'+name+']');
const original=current.plan,clock=stageTime(original),selected=new Map();
const time=el('time'),play=el('play'),error=el('error');
let index=link?.shot??0,round=0,alternate=original,preview=false;
let frame=clock.shots[index].start,raf,draw,playing=false,busy=false,pending,leaving=false;
const lines=listener(stage,show);
const display=()=>preview?alternate:original;
const currentRound=()=>runs[round]?.people??[];
const valid=()=>currentRound().flatMap(p=>p.settings).filter(v=>!limitReason(current,index,v));
const cues=[];
const existing=k=>k==='focus'?focusMode(original.shots[index]):k==='point'||k==='bearing'?original.site[k]:dubControl(k)?dubSettings(original)[k]:sceneControl(k)?designSettings(original,index)[k]:original.shots[index][k];

function show(){
  const plan=display(),{frames}=stageTime(plan);
  frame=Math.max(0,Math.min(frame,frames-1));
  const {interval,local}=frameAt(plan,frame);
  el('frame').textContent=`Frame ${frame+1} of ${frames} · Shot ${interval.index+1} +${local}`;
  el('prev').disabled=frame===0;
  el('next').disabled=frame===frames-1;
  time.max=frames;time.value=frame+1;
  if(draw){
    const mixed=lines.needed(plan.sound,frames,plan.balance,plan.cues);
    play.disabled=el('replay').disabled=!!lines.message();
    if(effects){
      el('hear-original').disabled=!!lines.message();
      el('hear-mix').disabled=!!lines.message()||!selected.has('noise');
    }
    if(dubbing){
      el('hear-original').disabled=!!lines.message()||!(original.sound||original.cues);
      el('hear-mix').disabled=el('hear-original').disabled||!selected.size;
    }
    if((effects||dubbing)&&!playing){
        const cue=effects&&selected.has('noise')?alternate.cues.at(-1):null;
        const points=effects?effectPoints(original,index,cue):listeningPoints(plan,lines.sources,frames);
        for(const {btn,point} of cues){
          const n=points[point];
          btn.disabled=n===undefined||!!lines.message();
          btn.textContent=point+(n===undefined?(effects?' · Choose a sound':' · No signal here'):' · Hear frame '+(n+1));
          btn.onclick=()=>{
            const start=Math.max(0,Math.min(n-12,frames-24));
            animate(start,Math.min(start+24,frames));
          };
        }
    }
    if(lines.message())error.textContent=lines.message();
    else if(error.dataset.line)error.textContent='';
    error.dataset.line=lines.message();
    try{
      draw(frame,plan,undefined,false,mixed?.mouths);
      const readout=el('plane');
      readout.hidden=!draw.focus?.a||plan.set==='key';
      readout.textContent=readout.hidden?'':focusReadout(draw.focus,focusMode(plan.shots[interval.index]));
    }catch{draw.close();draw=null;unavailable();}
  }
}
function unavailable(){
  stop();play.disabled=el('replay').disabled=true;
  if(dubbing||effects)el('hear-original').disabled=el('hear-mix').disabled=true;
  el('off').hidden=false;el('monitor').hidden=true;
}
function stop(){
  playing=false;lines.stop();cancelAnimationFrame(raf);play.textContent='Play';
}
function seek(n){
  stop();frame=n;show();
}
function animate(n,end=stageTime(display()).frames){
  stop();
  if(lines.message())return;
  let tick;
  try{tick=lines.clock(n,end);}
  catch{error.textContent='Enable sound in this browser to hear the line.';return;}
  playing=true;play.textContent='Pause';
  function step(){
    if(!playing)return;
    const f=Math.floor(tick());
    if(!Number.isFinite(f)){stop();error.textContent='Enable sound and press Play again.';return;}
    if(f>=end){seek(end-1);return;}
    if(frame!==f){frame=f;show();}
    raf=requestAnimationFrame(step);
  }
  raf=requestAnimationFrame(step);
}
play.onclick=()=>{
  if(playing)stop();
  else animate(frame>=stageTime(display()).frames-1?0:frame);
};
function dialogueStart(){
  if(effects)return Math.max(0,(selected.has('noise')?alternate.cues.at(-1).at:clock.shots[index].start)-6);
  const cue=plan=>Object.values(plan.sound??{}).map(v=>v.at);
  return Math.max(0,Math.min(clock.frames,...cue(original),...cue(alternate))-6);
}
if(dubbing||effects)for(const [name,change] of [['hear-original',false],['hear-mix',true]]){
  el(name).onclick=()=>{
    if(!draw||lines.message())return;
    preview=change;frame=dialogueStart();
    refresh();animate(frame);
  };
}
el('replay').onclick=()=>animate(dubbing||effects?dialogueStart():design?0:Math.max(0,clock.shots[index].start-12));
el('prev').onclick=()=>seek(frame-1);el('next').onclick=()=>seek(frame+1);
time.oninput=()=>seek(time.valueAsNumber-1);

const switches=[];
function refresh(){
  stop();
  alternate=proposal(current,index,[...selected.values()]);
  el('original').setAttribute('aria-pressed',String(!preview));
  el('compare').setAttribute('aria-pressed',String(preview));
  groupControls();
  const playable=effects?selected.has('noise'):selected.size>0;
  el('compare').disabled=el('save').disabled=!playable;
  if(effects){
    const cue=playable?alternate.cues.at(-1):null;
    const cut=clock.shots[index].start;
    el('cut-frame').textContent='Shot '+(index+1)+' · f'+(cut+1);
    el('cut-frame').onclick=()=>seek(cut);
    const onset=el('onset');
    onset.hidden=!cue;
    if(cue){
      onset.textContent='Effect · f'+(cue.at+1);
      onset.onclick=()=>seek(cue.at);
    }
    for(const b of el('events').querySelectorAll('[data-sc-voice-frame]'))b.onclick=()=>seek(Number(b.dataset.scVoiceFrame));
    el('effect').textContent=cue?
      labelFor('noise',cue.kind)+' · f'+(cue.at+1)+'–'+Math.min(clock.frames,cue.at+cue.length)+
      ' · '+cue.volume+'% · Fades '+cue.fadeIn+'f in, '+cue.fadeOut+'f out'+(cue.duck?' · Lower under speech':''):
      'Select the effect itself to hear or save it. You can choose timing and levels in any order.';
  }
  if(el('clear'))el('clear').disabled=!selected.size;
  if(design||dubbing){
    for(const btn of el('cues').querySelectorAll('[data-sc-cue]')){
      const key=btn.dataset.scCue,offset=dubbing?display().sound?.[key]?.at:display()[key].delay;
      btn.hidden=offset===undefined;
      if(btn.hidden)continue;
      const inside=offset<clock.frames;
      btn.textContent=key.toUpperCase()+' · '+(inside?'frame '+(offset+1):'after scene');
      btn.disabled=!inside;
      btn.onclick=()=>seek(offset);
    }
    el('start').textContent='Shot '+(index+1)+' · frame '+(clock.shots[index].start+1);
    el('start').onclick=()=>seek(clock.shots[index].start);
  }
  const names=new Set([...selected.values()].map(x=>x.held?'Creator':x.name));
  const change=timingChange(original,index,alternate.shots[index].frames);
  el('change').hidden=!change;
  if(change){
    el('delta').textContent=change.text;
    el('difference').hidden=change.jump===null;
    if(change.jump!==null){
      el('difference').textContent='Compare at frame '+(change.jump+1);
      el('difference').onclick=()=>seek(change.jump);
    }
  }
  el('length').textContent='Shot '+(index+1)+' · '+display().shots[index].frames+'f';
  el('status').textContent=(preview?'With choices':'Original')+' · '+(selected.size?
    selected.size+' selected · '+[...names].join(', '):'Choose a suggestion to compare');
  let note=selected.has('light')&&alternate.light!==original.light?'The lighting changes throughout the scene. ':'';
  if(change)note+='The actors keep their timing. ';
  if(design){
    note=colorScope(original,index)+' Staging, lighting and timing cover the scene. A delay of 0 starts on frame 1. ';
    if(!shotStyle(original,original.shots[index])&&!selected.has('finish')&&(selected.has('mix')||selected.has('texture')))
      note+='The preview uses Feature animation as its base color. ';
    if(shotStyle(alternate,alternate.shots[index])?.mix===0&&(selected.has('finish')||selected.has('texture')))note+='Choose a strength to see the color. ';
  }
  if(survey){
    const {point,bearing}=display().site;
    const {label,height,pier,heading}=survey[point];
    el('survey').textContent=label+' · '+(pier?'Landing':'Ground')+' '+height+' m above water · Facing '+
      bearing+'° · Most open view '+heading+'°';
    note='Route stop, set direction and actor light affect every shot. Framing, lens and movement affect shot '+(index+1)+' only. ';
  }
  if(effects)note='Choices add one cue. Other settings use the sound’s starting values. Existing voices, effects and camera cuts stay in place. ';
  if(dubbing)note='The creator can hear one second at each suggested cue. Cues are estimated from signal levels. Manual shapes stay in place. A positive line shift starts later. A positive lip lead moves the mouth earlier. ';
  el('note').textContent=note+'Switch views on the same frame. Saving keeps both versions.';
  for(const {btn,choice} of switches)btn.setAttribute('aria-pressed',String(selected.get(choice.control)?.token===choice.token));
  show();
}
function audition(){
  if(!dubbing&&frameAt(display(),frame).interval.index!==index)frame=clock.shots[index].start;
  preview=effects?selected.has('noise'):selected.size>0;
  refresh();
}
function element(tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  return node;
}
function people(){
  const host=el('people');
  if(!host)return;
  host.replaceChildren();switches.length=0;cues.length=0;
  for(const person of currentRound()){
    const card=element('section'),heading=element('h3',person.name);
    card.append(heading);
    if(survey){
      const comments=element('details');
      comments.append(element('summary','Specialist suggestions'));
      for(const {label,text} of person.notes)comments.append(element('p',label+' · '+text));
      card.append(comments);
    }else if(person.settings.some(c=>c.control==='frames')){
      const length=person.settings.find(c=>c.control==='frames');
      const change=timingChange(original,index,length.value);
      card.append(element('p',change?'Stage timing · '+change.text:'The crew kept the original duration.'));
      const advice=element('details');
      advice.append(element('summary','Editing advice'));
      for(const {text} of person.notes)advice.append(element('p',text));
      card.append(advice);
    }else for(const {label,text} of person.notes){
      if((dubbing||effects)&&label==='Listen at'){
        const btn=element('button',text);
        btn.disabled=true;btn.dataset.scPoint=text;
        cues.push({btn,point:text});card.append(btn);
        card.append(element('p',person.check));
      }else card.append(element('p',text));
    }
    for(const choice of person.settings){
      const {label,held,control:k,value}=choice;
      const before=existing(k),why=limitReason(current,index,choice);
      const btn=element('button');
      const read=labelFor(k,value);
      const valueText=effects?read:before===value?'Keep '+read:labelFor(k,before)+' → '+read;
      btn.append(element('span',held?label+' · Creator':label),element('strong',valueText));
      if(why){btn.disabled=true;btn.append(element('span',why));}
      btn.onclick=()=>{
        if(selected.get(k)?.token===choice.token)selected.delete(k);else selected.set(k,choice);
        audition();
      };
      switches.push({btn,choice});card.append(btn);
    }
    const detail=element('details');
    if(dubbing)detail.append(element('summary','Handoff'),element('p',person.handoff));
    else detail.append(element('summary','Check and handoff'),element('p',person.check),element('p',person.handoff));
    card.append(detail);host.append(card);
  }
}

function groupControls(){
  const people=currentRound().flatMap(p=>p.settings);
  const info=focusReview(original.shots[index],people),all=valid();
  const options=all.filter(c=>c.control!=='focus'||!info?.protect);
  const box=el('attention');
  box.hidden=!info;
  if(info){
    const {focus}=info,toggle=el('switch-focus');
    const active=selected.get('focus')?.token===focus.token;
    const locked=limitReason(current,index,focus);
    el('attention-why').textContent=info.text+(locked?' '+locked:'');
    toggle.hidden=!!locked;
    toggle.textContent=active?'Keep saved focus':'Try '+labelFor('focus',focus.value);
    toggle.setAttribute('aria-pressed',String(active));
    toggle.onclick=()=>{
      if(active)selected.delete('focus');
      else selected.set('focus',focus);
      audition();
    };
    el('check-gaze').onclick=()=>seek(stageTime(display()).shots[index].end-1);
  }
  const group=el('all');
  group.disabled=!options.length;
  group.textContent=info?.protect?'Try other choices':'Try crew choices';
  group.onclick=()=>{
    const keep=info?.protect&&selected.get('focus');
    selected.clear();
    for(const option of options)selected.set(option.control,option);
    if(keep)selected.set('focus',keep);
    audition();
  };
}
if(el('clear'))el('clear').onclick=()=>{selected.clear();preview=false;refresh();};
if(el('run'))el('run').onchange=e=>{round=Number(e.target.value);people();refresh();};
if(el('target'))el('target').onchange=e=>{
  index=Number(e.target.value);selected.clear();preview=false;
  frame=clock.shots[index].start;people();refresh();
};
el('original').onclick=()=>{preview=false;refresh();};
el('compare').onclick=()=>{preview=true;refresh();};
el('save').onclick=async()=>{
  if(busy||!selected.size||effects&&!selected.has('noise'))return;
  stop();busy=true;root.inert=true;
  const sources=[...selected.values()].map(v=>v.token);
  el('status').textContent='Saving a new scene…';
  error.textContent='';
  try{
    const key=JSON.stringify([index,sources]);
    if(pending?.key!==key)pending={key,id:crypto.randomUUID()};
    const res=await fetch(url,{method:'POST',headers:{accept:'application/json'},
      body:new URLSearchParams({data:JSON.stringify({id:pending.id,index,sources})})});
    if(!res.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again to continue.');
    const result=await res.json();
    if(!res.ok)throw new Error(result.error??'Reopen the film crew.');
    leaving=true;location.assign(stage+'/'+result.id);
  }catch(e){
    busy=false;root.inert=false;refresh();
    error.textContent=e.message;error.scrollIntoView({block:'nearest'});
  }
};
window.addEventListener('beforeunload',e=>{
  if(!leaving&&(selected.size||busy)){e.preventDefault();e.returnValue=true;}
});
window.addEventListener('pageshow',e=>{if(e.persisted&&busy)location.reload();});
window.addEventListener('pagehide',e=>{stop();if(!e.persisted){lines.close();draw?.close();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
try{
  const {setup}=await import('./stage-frame.mjs');
  draw=setup({figures:current.cast.map(r=>r.data),plan:original},el('monitor'),.75);
  if(original.plate||sceneModels(original).length){
    const project=stage.split('/actors/')[0];
    try{
      if(original.plate)await draw.loadImage(project+'/content/launch-clips/images/'+original.plate.version);
      for(const [key,model] of sceneModels(original))await draw.loadModel(stage+'?model='+model.version,key);
    }catch{
      draw.close();draw=null;
      el('off').textContent='Pin the original background or model to this project again to compare the pictures.';
      unavailable();
    }
  }
}catch{unavailable();}
people();refresh();root.inert=false;
