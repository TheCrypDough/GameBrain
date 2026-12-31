import {colorLine,lightLine} from './reference-lines.mjs';
import {reviewLight} from './light-review.mjs';
import {acceptLight} from './light-channel.mjs';
import {stillDirection} from './still-direction.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';
import {techniques,startingLook,readLook,mixGrade,visualPlan,lookBrief,worlds} from './profiles.mjs';
import {colorCube} from './grade.mjs';
import {sampleColors} from './sample-colors.mjs';
import {monitor} from './monitor.mjs';
import {tryDirection} from './try.mjs';
import {direct} from './direct.mjs';
import {askArtists} from './ask.mjs';

const root=document.querySelector('[data-look-studio]');
const get=key=>root.querySelector('[data-'+key+']');
const buttons=key=>[...root.querySelectorAll('[data-'+key+']')];
const endpoint=root.dataset.root;
let {selected,active,base,history:historyPage}=JSON.parse(root.dataset.lookStudio);
const look=startingLook();
offerSettings(root,()=>{
  const g=look.grade;
  return [
    ['Style',techniques[look.primary].name+(look.mix?' with '+look.mix+'% '+techniques[look.accent].name:'')+', '+worlds[look.world][0]],
    ['Palette',look.palette.join(' ')],
    ['Light','Exposure '+g.light+', contrast '+g.contrast+', glow '+g.glow],
    ['Color','Warmth '+g.warmth+', saturation '+g.color+'%, palette influence '+g.tint+'%'],
    ['Surface','Cel shading '+g.bands+'%, ink '+g.ink+'%, grain '+g.grain+'%, pixel size '+g.grid]
  ];
});
const {render,frame,still}=monitor(root,get,look,download);
const message=text=>{get('notice').textContent=text;};
const names=['name','direction','avoid','primary','accent','world'];
let dirty=false,waiting=false;
const label=rec=>rec?'v'+rec.version+' · '+(rec.look?.name??rec.name):'';
function download(blob,filename){
  const a=document.createElement('a');
  a.download=filename;
  a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function displayText(){
  const v=visualPlan(look);
  get('shape').textContent=[v.shape,v.context].filter(Boolean).join(' ');
  get('prompt').value=lookBrief(look);
  get('plan').replaceChildren();
  for(const [title,body] of [['Shape',v.shape],['Surface & light',v.surface],['Accent',v.accent],['Movement',v.motion],['World',v.context]]){
    if(!body)continue;
    const h=document.createElement('strong'),p=document.createElement('p');
    h.textContent=title;p.textContent=body;get('plan').append(h,p);
  }
}
function populate(){
  for(const k of names)get(k).value=look[k];
  get('mix').value=look.mix;
  get('percent').value=look.mix+'%';
  get('mix').disabled=look.primary===look.accent;
  for(const node of buttons('preset'))node.setAttribute('aria-pressed',node.dataset.preset===look.primary);
  const chosen=root.querySelector('[data-preset][aria-pressed=true]');
  const rail=chosen.parentNode;
  const left=chosen.getBoundingClientRect().left-rail.getBoundingClientRect().left;
  if(left<0 || left+chosen.offsetWidth>rail.clientWidth)rail.scrollLeft+=left-(rail.clientWidth-chosen.offsetWidth)/2;
  for(const node of buttons('grade')){
    const k=node.dataset.grade;
    node.value=look.grade[k];
    root.querySelector('[data-value="'+k+'"]').value=look.grade[k];
  }
  buttons('swatch').forEach((node,i)=>{node.value=look.palette[i];});
  displayText();
  render();
}
function status(){
  get('current').textContent=active?'Project · '+label(active):'No project look';
  get('current').disabled=!active;
  get('save').disabled=!!selected&&!dirty;
  get('use').disabled=!!active&&selected?.id===active.id&&!dirty;
  get('use').textContent=selected&&!dirty?'Use version':'Use for project';
  get('clear').disabled=!active;
  get('generate').textContent=active?'Generate with '+label(active):'Open artwork generation';
  revise(dirty?null:selected);
}
function changed(manual=true){
  if(manual)art.edited();
  if(!dirty){dirty=true;status();message('Unsaved changes');}
}
function reset(){
  const old=techniques[look.primary].name;
  const rename=look.name===old || !look.name;
  look.primary=get('primary').value;
  if(rename)look.name=techniques[look.primary].name;
  look.accent=get('accent').value;
  look.mix=look.primary===look.accent?0:Number(get('mix').value);
  Object.assign(look,mixGrade(look.primary,look.accent,look.mix));
  changed();populate();revise(null);
}
function versions(){
  const list=get('versions');
  list.replaceChildren(new Option('New look',''));
  const options=new Map(historyPage.rows.map(r=>[r.id,label(r)]));
  if(selected)options.set(selected.id,label(selected));
  if(active)options.set(active.id,label(active));
  for(const [id,text] of options)list.add(new Option(text,id));
  if(historyPage.before)list.add(new Option('Earlier versions…','older'));
  list.value=selected?.id??'';
}
function show(record,local){
  selected=record;
  Object.assign(look,structuredClone(local??record?.look??startingLook()));
  if(!look.name)look.name=techniques[look.primary].name;
  dirty=!!local;
  art.restore(record);
  versions();status();populate();
  message(local?'Imported on this device. Save to keep a copy here.':record?
    label(record)+(active?.id===record.id?' · Project look':' · Saved version'):
    'Try a style, then drag the slider under the frame to compare.');
}
function mayLeave(){
  return !dirty||confirm('Discard your unsaved look changes?');
}
window.addEventListener('beforeunload',event=>{
  if(dirty||waiting||ask.pending()){event.preventDefault();event.returnValue=true;}
});

async function request(path,data){
  const response=await fetch(endpoint+path,{headers:{accept:'application/json'},
    ...(data?{method:'POST',body:new URLSearchParams({data:JSON.stringify(data)})}:{})});
  if(response.redirected||response.status===401)throw new Error('Sign in again before saving. You can export the look file first.');
  if(!response.ok)throw new Error(response.status===409?'The project look changed elsewhere. Export your look file and reopen the project.':
    'Could not open or save this look. Check the project, connection and fields.');
  return response.json();
}
async function attempt(work){
  if(waiting)return;
  const focus=document.activeElement;
  waiting=true;
  root.inert=true;
  try{await work();}
  catch(error){message(error.message);}
  finally{
    waiting=false;root.inert=false;
    if(focus?.isConnected && !focus.disabled)focus.focus({preventScroll:true});
  }
}
function address(){
  const value=(selected?endpoint+'/'+selected.id:endpoint)+location.search;
  if(location.pathname+location.search!==value)history.replaceState(null,'',value);
}
function switchTo(id){
  get('versions').value=selected?.id??'';
  if(id==='older'){
    return attempt(async()=>{
      const more=await request('/history/'+historyPage.before);
      historyPage={rows:[...historyPage.rows,...more.rows],before:more.before};
      versions();message('Earlier looks added to Versions.');
    });
  }
  if(!mayLeave())return;
  return attempt(async()=>{
    const next=id?await request('/version/'+id):null;
    show(next);address();
  });
}
function save(action,source=selected?.id??null){
  return attempt(async()=>{
    const payload={action,source,base};
    if(action!=='choose'){
      look.name=look.name.trim();
      payload.look=readLook(look);
      const team=art.choices();
      if(team)payload.team=team;
    }
    message('Saving…');
    const reply=await request('',payload);
    active=reply.active;base=reply.base;historyPage=reply.history;
    if(!reply.selected){
      status();versions();message('Project look cleared. Saved versions are still here.');return;
    }
    show(reply.selected);address();
  });
}

get('current').onclick=()=>switchTo(active?.id);
get('versions').onchange=()=>switchTo(get('versions').value);
get('save').onclick=()=>save('save');
get('use').onclick=()=>save(selected&&!dirty?'choose':'adopt');
get('clear').onclick=()=>{
  if(confirm('Clear the project direction? All saved versions will remain.'))save('choose',null);
};
for(const node of buttons('pane')){
  node.onclick=()=>{
    for(const button of buttons('pane'))button.setAttribute('aria-pressed',button===node);
    for(const panel of buttons('panel'))panel.hidden=panel.dataset.panel!==node.dataset.pane;
    // Move the same five inputs so Style and Color always edit one palette.
    const swatches=root.querySelector('.lk-stops');
    if(node.dataset.pane==='grade')root.querySelector('.lk-controls').before(swatches);
    else get('shape').before(swatches);
  };
}
for(const node of buttons('preset')){
  node.onclick=()=>{get('primary').value=node.dataset.preset;reset();};
}
for(const k of ['name','direction','avoid','world'])get(k).oninput=()=>{
  look[k]=get(k).value;changed();displayText();
  if(k==='world')revise(null);
};
for(const k of ['primary','accent','mix'])get(k).oninput=reset;
get('reset').onclick=reset;
for(const node of buttons('grade')){
  node.oninput=()=>{
    const key=node.dataset.grade;
    look.grade[key]=Number(node.value);
    root.querySelector('[data-value="'+key+'"]').value=node.value;
    changed();render();
  };
}
for(const node of buttons('swatch')){
  node.oninput=()=>{look.palette[Number(node.dataset.swatch)]=node.value;changed();displayText();render();};
}
get('cube').onclick=()=>download(new Blob([colorCube(look)],{type:'text/plain'}),'gamebrain-color.cube');
get('recipe').onclick=()=>{
  try{
    const data={format:'gamebrain-look-1',look:readLook(look)};
    download(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}),'gamebrain-look.json');
  }catch(error){message(error.message);}
};
get('read').onclick=()=>get('recipe-file').click();
get('recipe-file').onchange=async event=>{
  const item=event.target.files[0];event.target.value='';
  if(!item || waiting)return;
  await attempt(async()=>{
    if(item.size>16384)throw new Error('Choose a GameBrain look file up to 16 KB.');
    let parsed;
    try{parsed=JSON.parse(await item.text());}catch{}
    if(parsed?.format!=='gamebrain-look-1')throw new Error('Choose a GameBrain look file.');
    const local=readLook(parsed.look);
    if(mayLeave()){show(null,local);address();}
  });
};
get('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(get('prompt').value);message('Direction copied.');}
  catch{get('prompt').select();message('Copy the selected text.');}
};
const revise=direct(root,get,look,download);
const art=tryDirection(root,get,look,()=>{
  changed(false);populate();revise(null);
  message('Preview only. Save a version to keep the settings or use the look for this project.');
});
const ask=askArtists(root,get,art,attempt);
sampleColors({get,look,frame,notify:message,apply(palette,tint){
  look.palette=palette;
  look.grade.tint=tint;
  get('wipe').value='0';
  changed();populate();revise(null);
  message('Palette applied to this draft. Save a version to keep it.');
}});
get('lk-light').onclick=()=>addToBrief(
  lightLine(look.grade),
  'This light check is already in the brief.',
  'Only the light check and two settings were added. Review before preparing the brief.');
get('lk-colors').onclick=()=>addToBrief(
  colorLine(look),
  'These colors are already in the brief.',
  'Only the five colors and their influence were added. Check the brief before preparing it.');
function addToBrief(line,duplicate,success){
  const text=get('lk-brief').elements.namedItem('brief');
  const proposal=[text.value,line].filter(Boolean).join('\n');
  const note=get('lk-request');
  if(text.value.includes(line))note.textContent=duplicate;
  else if(proposal.length>text.maxLength)note.textContent='Shorten the brief by '+(proposal.length-text.maxLength)+' characters to add this.';
  else{
    text.value=proposal;text.dispatchEvent(new Event('input',{bubbles:true}));
    text.focus();text.selectionStart=text.selectionEnd=text.value.length;
    note.textContent=success;
  }
}
get('save-crew').onclick=()=>save('save');
reviewLight({root,get,frame,look,message,add:addToBrief,keep(values){
  Object.assign(look.grade,values);
  changed();populate();revise(null);
  message('Light updated in this draft. Save a version to keep the change.');
}});
show(selected);
const pendingFrame=acceptLight(endpoint,trial=>{
  const raw=still(trial.image,trial.number).data;
  if(trial.version){
    get('wipe').value='50';
    populate();
    root.querySelector('[data-pane="grade"]').click();
    message('Original B on the left. This version includes its full treatment. Save any changes as another version.');
    return;
  }
  const draft=stillDirection(raw,trial);
  get('wipe').value='50';
  show(null,draft);
  root.querySelector('[data-pane="grade"]').click();
  message('Original B on the left. Choose Save version to keep the trial settings and five colors. The picture stays in this tab.');
},selected?.id);
if(pendingFrame){
  root.inert=true;
  message('Opening the frame from your other tab…');
  pendingFrame.catch(error=>message(error.message)).finally(()=>{root.inert=false;});
}
