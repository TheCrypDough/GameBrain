import {frameAt,stageTime,sceneModels} from './stage.mjs';
import {directHelp} from './inside-guide.mjs';
import {voiceDesk} from './inside-recordings.mjs';
import {characterLines} from './inside-cast.mjs';
import {spokenFields,viewpointNotes,showViewpoint} from './inside-talk.mjs';
import {insideTeam} from './inside-team.mjs';
import {followsStory} from './inside-story.mjs';
import {keepWork} from './inside-drafts.mjs';
import {readPlay,readRehearsal,firstPlay,sides,displayClock,reactions,fixedMotion} from './inside-rules.mjs';
import {recordings} from './stage-cues.mjs';
import {analyze,voiceMix} from './stage-voice.mjs';
import {loadPicture,playPicture} from './inside-player.mjs';

const root=document.querySelector('[data-ip-editor]');
const spec=JSON.parse(root.dataset.ip);
const {plan,source,base,figures}=spec;
const el=k=>root.querySelector('[data-ip-'+k+']');
const edit=k=>root.querySelector('[data-edit="'+k+'"]');
const field=(side,k)=>root.querySelector('[data-ip-side="'+side+'"] [data-field="'+k+'"]');
const clock=stageTime(plan);
let player,valid=true,generation=0,dirty=false,packing=false;
window.addEventListener('beforeunload',event=>{
  if(!dirty)return;
  event.preventDefault();
  event.returnValue=true;
});

const story=key=>root.querySelector('[data-dialogue="'+key+'"]');
const lines=[...Object.keys(spokenFields),'gate'];
const include=edit('speak');
function words(talk){
  include.checked=!!talk;
  for(const key of lines)story(key).value=talk?.[key]??(key==='gate'?'none':'');
}
const casting=characterLines(spec,{el,story,include,words});
const booth=voiceDesk(spec,{el,pause:()=>player?.pause(),busy:()=>packing,
  changed(){generation++;dirty=true;refresh();}
});
if(include)el('example').onclick=()=>{
  if(Object.keys(spokenFields).some(k=>story(k).value))return;
  words({name:'June',greeting:'You have my brother’s coat. Did you see him?',
    choice:'I’ll keep looking until I find him.',fallback:'I’ve told enough strangers about him.',
    return:'Take this key. He slept in the old signal room.',gate:story('gate').value});
  include.dispatchEvent(new Event('input',{bubbles:true}));
  story('name').focus();
};

function display(data){
  if(include)words(data.talk);
  for(const key of ['name','slot','at','question'])edit(key).value=data[key];
  for(const side of sides)for(const [key,value] of Object.entries(data[side]))field(side,key).value=value;
  refresh();
}

function fields(){
  const raw={};
  for(const key of ['name','slot','question'])raw[key]=edit(key).value;
  raw.at=edit('at').valueAsNumber;
  for(const side of sides){
    raw[side]={};
    for(const key of ['label','gesture','reply'])raw[side][key]=field(side,key).value;
    for(const key of ['first','last'])raw[side][key]=Number(field(side,key).value);
  }
  if(include?.checked)raw.talk=Object.fromEntries(lines.map(key=>[key,story(key).value]));
  return raw;
}
function read(){
  return readPlay(fields(),plan,figures.length===2);
}

// Only suggest a literal action match. Irony and ambiguous choices can
// be deliberate, so a note never changes a gesture without a click.
function checkDirection(settings,custom,labels){
  const notes=el('notes');
  notes.replaceChildren();
  function hint(text,side,gesture){
    const line=document.createElement('p');
    line.textContent=text;
    notes.append(line);
    if(!side)return;
    const accept=document.createElement('button');
    accept.type='button';
    accept.textContent='Try '+labels[gesture]+' on the '+side;
    accept.onclick=()=>{
      const control=field(side,'gesture');
      control.value=gesture;
      control.dispatchEvent(new Event('input',{bubbles:true}));
      control.focus();
    };
    notes.append(accept);
  }
  if(settings){
    showViewpoint(notes,viewpointNotes(settings),({side,field:key,phrase})=>{
      const question=key==='question';
      if(!side&&!question)el('visits').open=true;
      const input=side?field(side,'reply'):question?edit(key):story(key);
      input.focus();input.scrollIntoView({block:'center'});
      const at=input.value.indexOf(phrase);
      if(at>=0)input.setSelectionRange(at,at+phrase.length);
    });
    if(!custom)for(const side of sides){
      const {label,gesture}=settings[side];
      const verb=label.split(/\s/u,1)[0].toLowerCase();
      const literal=Object.keys(labels).find(key=>labels[key].toLowerCase()===verb);
      if(literal&&literal!==gesture)
        hint('“'+label+'” currently plays '+labels[gesture]+'. Is that contrast intentional?',side,literal);
    }
    if(settings.left.reply.toLowerCase()===settings.right.reply.toLowerCase())
      hint('Both endings say the same thing. Could a different consequence make the choice clearer?');
  }
  notes.hidden=!notes.childElementCount;
}

function refresh(){
  const n=edit('at').valueAsNumber;
  const {interval}=frameAt(plan,n);
  for(const button of root.querySelectorAll('[data-ip-select]')){
    button.setAttribute('aria-pressed',String(Number(button.dataset.ipSelect)===interval.index));
  }
  el('at').textContent=(n+1)+' · '+displayClock(n);
  edit('at').setAttribute('aria-valuetext','After frame '+(n+1)+' at '+displayClock(n));
  el('shot').value=n===interval.end-1?n:-1;
  if(include){
    const letter=edit('slot').value==='a'?'B':'A';
    el('cast').textContent='· '+letter+(include.checked?' · On':'');
    el('words').hidden=!include.checked;
    el('example').hidden=Object.keys(spokenFields).some(k=>story(k).value);
  }
  casting.sync();
  const avatar=plan[edit('slot').value].avatar;
  const custom=fixedMotion(avatar);
  const labels=avatar?.controls?{...reactions,greet:'Captured gesture'}:reactions;
  el('moves').hidden=!avatar?.controls;
  el('animated').hidden=!custom;
  for(const side of sides){
    const select=field(side,'gesture');
    select.disabled=custom;
    const greet=select.querySelector('option[value="greet"]');
    if(greet.textContent!==labels.greet)greet.textContent=labels.greet;
    field(side,'last').disabled=field(side,'first').value==='-1';
  }
  let next;
  try{next=read();el('info').textContent='';}
  catch(e){el('info').textContent=e.message;}
  checkDirection(next,custom,labels);
  booth.sync(next);
  valid=!!next;
  if(spec.captions&&el('caption-notice')){
    const usable=valid&&followsStory(spec.cues,clock,next);
    el('caption-notice').textContent=usable?'':'Your actions, results or timing changed. Restore them to include captions.';
    const option=el('build').elements.namedItem('includeCaptions');
    option.disabled=!usable&&!option.checked;
  }
  if(!valid){player?.pause();el('story').hidden=true;}
  for(const k of ['play','skip','restart','back','save'])el(k).disabled=!valid||k!=='save'&&!player;
  if(next){
    spec.settings=next;
    player?.audition(next,n,booth.sounds());
  }
}

root.querySelector('.ip-fields').addEventListener('input',event=>{
  const input=event.target;
  if(!input.matches('[data-field],[data-edit],[data-dialogue],[data-ip-shot]'))return;
  generation++;dirty=true;
  if(input===el('shot')&&input.value!=='-1')edit('at').value=input.value;
  if(input.dataset.field==='first'||input.dataset.field==='last'){
    const key=input.closest('[data-ip-side]').dataset.ipSide;
    const a=field(key,'first'),b=field(key,'last');
    if(input===a&&(a.value==='-1'||Number(b.value)<Number(a.value)))b.value=a.value;
    if(input===b&&Number(a.value)>Number(b.value))a.value=b.value;
  }
  refresh();
  credit('edited');
});
el('open').onclick=()=>el('file').click();
el('file').onchange=async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file)return;
  const opening=++generation;
  try{
    if(file.size>16384)throw Error();
    const input=JSON.parse(await file.text());
    if(opening!==generation)return;
    if(input?.format!=='gamebrain-choices-v1')throw Error();
    const next=readPlay(input.settings,plan,figures.length===2);
    if(dirty&&!confirm('Replace the changes you have not saved?'))return;
    casting.clear();booth.clear();display(next);credit('clear');
    dirty=privateEdits();
    el('info').textContent='Choices loaded. Check each shot against this scene.';
  }catch{if(opening===generation)el('info').textContent='Choose a GameBrain choices file with matching actors and shot numbers.';}
};
el('save').onclick=()=>{
  const data=JSON.stringify({format:'gamebrain-choices-v1',settings:read()},null,2);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  link.download='scene-choices.json';link.click();
  dirty=privateEdits()||!!booth.changed?.();
  el('info').textContent=dirty?'Choices downloaded. Save a rehearsal to keep private edits and recordings.':
    'Check your downloads for scene-choices.json.';
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
async function soundFor(){
  if(!plan.sound&&!plan.cues)return null;
  const sources=new Map();
  for(const {version} of recordings(plan.sound,plan.cues)){
    if(sources.has(version))continue;
    const response=await fetch(source+'?voice='+version);
    if(!response.ok||response.headers.get('content-type')!=='application/octet-stream')throw Error();
    sources.set(version,analyze(new Int16Array(await response.arrayBuffer()),response.headers.get('X-GameBrain-Mouth')));
  }
  return voiceMix(plan.sound,sources,clock.frames,plan.balance,plan.cues);
}
function shotStrip(draw,sound){
  const strip=el('strip');
  for(const {start,end,index} of clock.shots){
    const button=document.createElement('button');
    const thumb=document.createElement('canvas');
    thumb.width=Math.round(Math.min(176,142*clock.width/clock.height));
    thumb.height=Math.round(thumb.width*clock.height/clock.width);
    const n=Math.floor((start+end-1)/2);
    const frame=draw(n,plan,thumb.width/clock.width,false,sound?.mouths);
    thumb.getContext('2d').drawImage(frame,0,0,thumb.width,thumb.height);
    button.append(thumb,'Shot '+(index+1));
    button.dataset.ipSelect=index;
    button.setAttribute('aria-pressed',String(spec.settings.at>=start&&spec.settings.at<end));
    button.setAttribute('aria-label','Hand over after shot '+(index+1));
    button.onclick=()=>{
      if(packing)return;
      edit('at').value=end-1;
      edit('at').dispatchEvent(new Event('input',{bubbles:true}));
    };
    strip.append(button);
  }
}
function packaging(){
  const form=el('build');
  if(!form)return;
  const label=form.elements.namedItem('label'),include=form.elements.namedItem('include');
  const desk=root.querySelector('.ip-fields');
  const panel=el('package');
  let previous,token;
  el('prepare').onclick=()=>{
    if(packing)return;
    panel.open=true;panel.scrollIntoView({block:'nearest'});
    (el('download')??label).focus();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(packing)return;
    const message=el('progress');
    if(saving()){message.textContent='Let this rehearsal finish saving first.';return;}
    let settings;
    try{settings=read();}catch(e){message.textContent=e.message;return;}
    let lines;
    try{lines=booth.lines();}catch(e){message.textContent=e.message;return;}
    const body={label:label.value,settings,include:!!include?.checked,crew:credit('read'),speaker:casting.source(),lines,
      ...(lines&&{includeLines:form.elements.namedItem('includeLines').checked})};
    if(form.elements.namedItem('includeCaptions')?.checked){
      if(!spec.captions||!followsStory(spec.cues,clock,settings)){
        message.textContent='Restore the original choice or uncheck story captions first.';
        return;
      }
      body.captions=spec.captions;
      body.includeCaptions=true;
    }
    if(privateEdits()&&!confirm('Your unsaved crew brief or inactive conversation will stay out of this build. Leave without saving a rehearsal?'))return;
    booth.silence();
    const stamp=JSON.stringify(body);
    if(previous!==stamp){token=crypto.randomUUID();previous=stamp;}
    packing=true;
    generation++;
    player?.pause();
    el('open').disabled=true;
    desk.inert=true;
    message.textContent='Packaging this scene for offline play…';
    try{
      const response=await fetch(location.pathname,{method:'POST',redirect:'error',headers:{accept:'application/json'},
        body:new URLSearchParams({data:JSON.stringify({...body,request:token})})});
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Reopen the scene and sign in again.');
      const answer=await response.json();
      if(!response.ok||!answer.id)throw Error(answer.error??'Review this revision and try again.');
      dirty=false;
      location.assign(location.pathname+'?revision='+encodeURIComponent(answer.id));
    }catch(error){
      packing=false;desk.inert=false;el('open').disabled=false;
      message.textContent=error.message;
      form.querySelector('button').focus();
    }
  };
}
function privateFields(){
  const parked=include&&!include.checked&&Object.fromEntries(lines.map(key=>[key,story(key).value.trim()]))||undefined;
  return {parked,note:el('invite').elements.namedItem('note').value,department:el('department')?.value??'film'};
}
function privateStamp(){
  const {parked,note,department}=privateFields();
  return JSON.stringify([parked&&Object.keys(spokenFields).some(k=>parked[k])?parked:null,note,department]);
}
let storedPrivate;
const privateEdits=()=>storedPrivate!==privateStamp();
const saving=keepWork(spec,el,{
  mark(){dirty=true;generation++;},saved(){storedPrivate=privateStamp();dirty=false;}, busy:()=>packing,
  collect(){
    const settings=readRehearsal(fields(),plan,figures.length===2);
    const {parked}=privateFields();
    return {settings,parked,lines:booth.lines(parked?{...settings,talk:parked}:settings),
      speaker:casting.source(),crew:credit('read',settings)};
  }
});
const credit=insideTeam(root,spec,{
  read,display,source:casting.source,recordings:booth.lines,busy:()=>packing||saving(),
  changed(){generation++;dirty=true;},
  leave(url){dirty=false;location.assign(url);}
});
packaging();
directHelp(root,()=>valid?player?.observation():undefined);
root.closest('main').addEventListener('gamebrain:guide',()=>{
  player?.pause();
  booth.silence();
});

async function start(){
  const initial=spec.settings;
  display(initial);
  if(spec.draft?.parked){
    for(const key of lines)story(key).value=spec.draft.parked[key];
    refresh();
  }
  storedPrivate=privateStamp();
  if(!valid)spec.settings=firstPlay(plan);
  await booth.restore();
  const media={};
  if(plan.plate)media.plate=base+'/content/launch-clips/images/'+plan.plate.version;
  for(const [key,model] of sceneModels(plan))media[key]=source+'?model='+model.version;
  const sound=await soundFor();
  const draw=await loadPicture(spec,el('stage'),media);
  shotStrip(draw,sound);
  player=playPicture(root,spec,draw,sound,{lines:booth.sounds()});
  if(!valid)refresh();
}
start().catch(()=>{
  el('state').textContent='Rehearsal unavailable';
  el('problem').textContent='Check WebGL 2 and the pinned cast, set and sound on Film stage. Your choices can still be saved.';
});
