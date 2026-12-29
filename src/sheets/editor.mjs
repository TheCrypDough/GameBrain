import {subjects,size,startLines} from './subjects.mjs';
import {blank,occupied,paper,point,paint,treatment,view,sheet,picture} from './paper.mjs';
import {prepare,png} from '../light-table/pictures.mjs';
import {pose} from '../light-table/sequence.mjs';
import {pack,unpack,maxFile} from '../light-table/file.mjs';
import {startingLook} from '../look/profiles.mjs';
import {versions} from './project.mjs';
import {motionDesk} from './motion.mjs';

const desk=document.querySelector('[data-design-desk]');
const find=k=>desk.querySelector('[data-ds-'+k+']');
const {artists,crew,active,performers,archive}=JSON.parse(desk.dataset.designDesk);
const canvas=find('paper'),board=desk.querySelector('.ds-work'),tabs=[...desk.querySelectorAll('[data-ds-pick]')];
const history=[],future=[],positions=['x','y','zoom'];
const note=text=>{find('msg').textContent=text;};
const surface=()=>subjects[find('study').value];
const mode=()=>find('look').value;
const look=()=>mode()==='pinned'?archive.pinned:mode()==='active'?active:!['original','silhouette','values'].includes(mode())?startingLook(mode()):null;
const current=()=>lanes[slot];
let lanes=tabs.map(blank),slot=0,lines=[...startLines],tool=0,gesture=null,busy=false,dirty=false;
const keep=()=>{dirty=true;project.changed();};
window.addEventListener('beforeunload',event=>{
  if(dirty||motion.dirty()){event.preventDefault();event.returnValue=true;}
});
const states=(withStudy=false)=>({lanes,lines,slot,study:withStudy?find('study').value:null});
function memory(){
  const seen=new Set();let bytes=0;
  for(const state of history)for(const lane of state.lanes)for(const art of [lane.image,lane.ink]){
    if(!art||seen.has(art))continue;
    seen.add(art);bytes+=art.width*art.height*4;
  }
  return bytes;
}
function undoable(previous){
  history.push(previous);
  while(history.length>1&&(history.length>20||memory()>40*1024*1024))history.shift();
  future.length=0;keep();
}
function restore(from,to){
  if(busy||gesture||!from.length)return;
  const restored=from.pop();
  to.push(states(!!restored.study));
  if(restored.study){find('study').value=restored.study;team();}
  lanes=restored.lanes.map((r,i)=>({...r,note:lanes[i].note}));
  lines=restored.lines;slot=restored.slot;
  keep();refresh();
}
function replace(row){
  lanes=lanes.map((item,i)=>i===slot?row:item);
}
function patch(fields){
  undoable(states());replace({...current(),...fields});refresh();
}
const previousArt=[],scratch=paper(),tracing=paper();
function image(i){
  const row=lanes[i],key=mode();
  const value=previousArt[i];
  if(value?.row===row&&value.key===key)return value.drawing;
  const drawing=treatment(paint(row),key,look());
  previousArt[i]={row,key,drawing};
  return drawing;
}
function traceDrawing(){
  const index=Number(find('under').value);
  return find('ghost').checked&&index!==slot&&occupied(lanes[index])?paint(lanes[index],tracing):null;
}
function redraw(){
  const ghost=traceDrawing();
  const rulers=find('guides').checked?lines:null;
  lanes.forEach((row,i)=>{
    const drawing=image(i);
    view(tabs[i].querySelector('canvas'),drawing,null,rulers,!occupied(row));
    if(i===slot)view(canvas,drawing,ghost,rulers,!occupied(row));
  });
}
function settings(){
  for(const key of positions){
    find(key).value=current()[key];find(key+'-value').value=current()[key]+'%';
  }
  lines.forEach((v,i)=>{
    find('line'+i).value=v;find('line'+i+'-value').value=v+'%';
  });
  find('flip').setAttribute('aria-pressed',String(current().flip));
}
function refresh(){
  const labels=surface()[1],trace=find('under');
  const previous=Number(trace.value);
  trace.replaceChildren();
  for(const [i,t] of tabs.entries()){
    t.setAttribute('aria-pressed',String(slot===i));
    t.querySelector('b').textContent=labels[i];
    if(i!==slot)trace.add(new Option(labels[i],String(i)));
  }
  const sources=[previous,(slot+2)%3,(slot+1)%3].filter(i=>i!==slot);
  trace.value=String(sources.find(i=>occupied(lanes[i]))??sources[0]);
  find('ghost').disabled=!occupied(lanes[Number(trace.value)]);
  find('ghost').parentElement.title=find('ghost').disabled?'Draw in a second view to trace it.':'Trace '+labels[Number(trace.value)];
  find('slot').textContent='0'+(slot+1)+' · '+labels[slot];
  find('caption').textContent=labels[slot]+' note';
  find('note').value=current().note;
  canvas.setAttribute('aria-label',labels[slot]+' drawing');
  find('tip').textContent=surface()[3];
  find('undo').disabled=!history.length;find('redo').disabled=!future.length;
  find('wipe').disabled=!occupied(current());find('copy').disabled=!occupied(current());
  find('still').disabled=!occupied(current());
  find('bake').disabled=!occupied(current())||(!current().x&&!current().y&&!current().flip&&current().zoom===100);
  for(const k of ['export','frames','clean','animate'])find(k).disabled=!lanes.some(occupied);
  settings();redraw();
}
function compare(on){
  board.classList.toggle('ds-compare',on);
  find('all').textContent=on?'Edit view':'Compare all';
  find('all').setAttribute('aria-pressed',String(on));
  desk.querySelector('.ds-tools').hidden=on;
}
function select(i){
  if(busy||gesture)return;
  slot=i;compare(false);refresh();
}
for(const [i,t] of tabs.entries())t.onclick=()=>select(i);
// Finish a stroke before a second finger or keyboard action changes the drawing.
desk.addEventListener('pointerdown',event=>{
  if(gesture&&event.pointerId!==gesture.id&&event.target!==canvas)finishActive();
},true);
find('all').onclick=()=>{finishActive();compare(!board.classList.contains('ds-compare'));};
find('undo').onclick=()=>restore(history,future);
find('redo').onclick=()=>restore(future,history);
find('fit').onclick=()=>patch({zoom:100,x:0,y:0,flip:false});
find('flip').onclick=()=>patch({flip:!current().flip});
find('bake').onclick=()=>{
  const row=current();
  patch({...blank(),note:row.note,image:row.image&&paint({...row,ink:null}),
    ink:row.ink&&paint({...row,image:null})});
  note('Framing applied. Draw anywhere on the paper. Undo restores the cropped edges.');
};
find('wipe').onclick=()=>patch({...blank(),note:current().note});
find('copy').onclick=()=>{
  const dest=(slot+1)%3;
  const row=current();
  undoable(states());
  lanes=lanes.map((old,i)=>i===dest?{...row,note:old.note}:old);
  select(dest);note('Copied the picture. You can draw on either copy or undo.');
};
find('title').oninput=keep;
find('note').oninput=()=>{replace({...current(),note:find('note').value});keep();};
for(const k of ['guides','ghost'])find(k).onchange=redraw;
find('under').onchange=refresh;
for(const k of [...positions,'line0','line1','line2']){
  const input=find(k);
  let old;
  input.oninput=()=>{
    old??=states();
    const value=Number(input.value);
    if(k.startsWith('line'))lines=lines.map((v,i)=>k==='line'+i?value:v);
    else replace({...current(),[k]:value});
    settings();redraw();
  };
  input.onchange=()=>{if(old)undoable(old);old=null;refresh();};
}

function pen(index){
  tool=index;
  for(const button of desk.querySelectorAll('[data-ds-tool]'))
    button.setAttribute('aria-pressed',String(Number(button.dataset.dsTool)===tool));
  canvas.classList.toggle('ds-position',tool===2);
}
for(const button of desk.querySelectorAll('[data-ds-tool]'))button.onclick=()=>pen(Number(button.dataset.dsTool));
const relative=event=>{
  const r=canvas.getBoundingClientRect();
  return [(event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height];
};
const clamp=n=>Math.min(100,Math.max(-100,Math.round(n)));
function move(event){
  const a=gesture;
  if(!a||a.id!==event.pointerId)return;
  const [x,y]=relative(event);
  if(a.tool===2){
    const src=a.previous.lanes[slot];
    replace({...src,x:clamp(src.x+(x-a.x)*100),y:clamp(src.y+(y-a.y)*100)});
    settings();
  }else{
    const next=point(current(),x,y),g=a.ctx;
    const last=a.last??next;
    g.lineWidth=a.width*(event.pointerType==='pen'&&event.pressure?(.22+.95*event.pressure):1);
    g.beginPath();g.moveTo(...last);g.lineTo(next[0]+.01,next[1]);g.stroke();
    a.last=next;
  }
  if(!a.frame)a.frame=requestAnimationFrame(()=>{
    if(a!==gesture)return;
    a.frame=null;
    view(canvas,paint(current(),scratch),a.ghost,find('guides').checked?lines:null,false);
  });
}
canvas.onpointerdown=event=>{
  if(busy||gesture||event.button!==0||!event.isPrimary)return;
  const row=current(),[x,y]=relative(event);
  if(tool===1&&!row.ink)return note('The eraser removes drawn ink. Clear view removes a picture.');
  if(tool===2&&!occupied(row))return note('Add a picture or draw before positioning it.');
  if(tool!==2&&point(row,x,y).some(v=>v<0||v>=size)){
    note('Outside the moved drawing. Open Align drawings and guides and apply the framing to extend the paper.');
    return;
  }
  gesture={id:event.pointerId,previous:states(),tool,x,y,ghost:traceDrawing(),width:Number(find('width').value)*100/row.zoom};
  if(tool!==2){
    const ink=paper(),g=ink.getContext('2d');
    if(row.ink)g.drawImage(row.ink,0,0);
    replace({...row,ink});gesture.ctx=g;
    g.globalCompositeOperation=tool===1?'destination-out':'source-over';
    g.lineCap='round';g.lineJoin='round';g.strokeStyle=find('ink').value;
  }
  canvas.setPointerCapture(event.pointerId);move(event);
};
canvas.onpointermove=move;
function finish(event,cancel=false){
  if(!gesture||gesture.id!==event.pointerId)return;
  if(!cancel&&event.type==='pointerup')move(event);
  const a=gesture;gesture=null;
  if(a.frame)cancelAnimationFrame(a.frame);
  if(cancel)lanes=a.previous.lanes;else undoable(a.previous);
  refresh();
}
function finishActive(){
  if(gesture)finish({pointerId:gesture.id});
}
canvas.onpointerup=event=>finish(event);
canvas.onlostpointercapture=event=>finish(event,true);
canvas.onpointercancel=event=>finish(event,true);

document.addEventListener('keydown',e=>{
  if(e.key==='Tab'||e.key==='Enter'||e.key===' ')finishActive();
  if(picker.open||motion.active()||e.defaultPrevented||!(e.ctrlKey||e.metaKey)||e.altKey||e.target.closest('input,textarea,select,[contenteditable]'))return;
  const key=e.key.toLowerCase();
  if(!['z','y'].includes(key))return;
  e.preventDefault();
  if(key==='y'||e.shiftKey)restore(future,history);else restore(history,future);
});

function swatches(){
  const colors=look()?.palette??['#1a3038','#3c6876','#bd4c3a','#e9a235','#fffdf4'];
  find('swatches').replaceChildren(...colors.map(color=>{
    const b=document.createElement('button');
    b.type='button';b.title='Draw with '+color;
    b.setAttribute('aria-label',b.title);
    const dot=document.createElement('canvas');dot.width=dot.height=30;
    const ctx=dot.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,30,30);
    b.append(dot);b.onclick=()=>{find('ink').value=color;pen(0);};return b;
  }));
}
find('ink').oninput=()=>pen(0);
find('look').onchange=()=>{keep();swatches();redraw();};
find('study').onchange=()=>{keep();refresh();team();};

function explain(text){
  const p=document.createElement('p');
  p.textContent=text;p.dir='auto';return p;
}
function team(){
  const host=find('people'),run=crew?.runs[Number(find('run').value)];
  const focus=surface()[2];host.replaceChildren();
  const list=[...artists].sort((a,b)=>Number(b.role===focus)-Number(a.role===focus));
  for(const {role,name,job} of list){
    const reply=run?.people.find(p=>p.role===role);
    const card=document.createElement('details');
    const title=document.createElement('summary');title.textContent=name;
    card.open=role===focus;
    card.append(title,explain(job));
    for(const received of reply?.received??[]){
      const line=explain('Fixed by you · '+received.author+' · '+received.label);
      line.className='ds-fixed';
      card.append(line,explain(received.value));
    }
    for(const {label,value,fixed} of reply?.fields??[]){
      const mark=explain((fixed?'Fixed by you':'Proposal')+' · '+label);
      mark.className=fixed?'ds-fixed':'ds-field';
      card.append(mark,explain(value));
      if(value.length<=find('note').maxLength){
        const use=document.createElement('button');use.type='button';
        use.textContent='Add to view note';
        use.onclick=()=>{
          const existing=find('note'),next=[existing.value,value].filter(Boolean).join(' ');
          if(next.length>existing.maxLength){
            note('Shorten the note before adding this detail. Your existing words are unchanged.');return;
          }
          existing.value=next;existing.oninput();existing.focus();
        };
        card.append(use);
      }
    }
    const link=document.createElement('a');
    link.href=desk.dataset.project+'/team/'+role;link.textContent='Ask '+name+' ↗';
    link.target='_blank';link.rel='noopener';card.append(link);
    host.append(card);
  }
}
if(crew?.runs.length){
  find('run-row').hidden=false;
  crew.runs.forEach((run,i)=>find('run').add(new Option(
    (i?'Earlier run '+(i+1):'Latest run')+' · '+run.people.length+' of 5',String(i))));
  find('run').onchange=()=>{keep();team();};
}

async function attempt(task){
  if(busy||gesture||picker.open||motion.active())return;
  const focus=document.activeElement;
  busy=true;desk.inert=true;
  try{await task();}
  catch(err){note(err.message||'Could not finish that edit.');}
  finally{busy=false;desk.inert=false;focus?.focus({preventScroll:true});}
}

async function importFrames(file){
  if(file.size>maxFile)throw new Error('Choose a smaller picture set.');
  const {plan,pictures}=await unpack(file);
  if(plan.rows.length!==3||plan.screen!=='square')
    throw new Error('Choose a square three-frame study or open this file in the Light table.');
  const ready=[];
  for(const pic of pictures)ready.push(await prepare(pic.png,pic));
  return plan.rows.map(row=>{
    const frame=paper(),src=ready[row.source];
    const w=src.width,h=src.height;
    const factor=(plan.fit==='cover'?Math.max(size/w,size/h):Math.min(size/w,size/h))*row.zoom/100;
    frame.getContext('2d').drawImage(src.canvas,(size-w*factor)/2+size*row.x/100,
      (size-h*factor)/2+size*row.y/100,w*factor,h*factor);
    return frame;
  });
}
async function loadPictures(files){
  if(!files.length)return;
  if(files.length>3)throw new Error('Choose up to three pictures together.');
  const frames=files.length===1&&files[0].name?.toLowerCase().endsWith('.gbframes');
  if(!frames&&files.length+slot>3)
    throw new Error('Select the first view before adding this many pictures.');
  const images=frames?await importFrames(files[0]):[];
  if(!frames)for(const blob of files)images.push((await prepare(blob)).canvas);
  const start=frames?0:slot;
  undoable(states());
  lanes=lanes.map((row,i)=>images[i-start]?{...blank(),image:images[i-start],note:row.note}:row);
  slot=start;
  refresh();pen(2);note('Drag to position the picture. Choose Draw to sketch over it.');
}
find('open').onclick=()=>find('file').click();
find('file').onchange=event=>{
  const files=[...event.target.files];event.target.value='';
  attempt(()=>loadPictures(files));
};
if(find('library'))find('library').onchange=event=>{
  const url=event.target.value;event.target.value='';
  if(url)attempt(async()=>{
    const res=await fetch(url,{redirect:'error',cache:'no-store'});
    if(!res.ok)throw new Error('Open this picture in the project Library first.');
    await loadPictures([await res.blob()]);
  });
};
board.ondragover=event=>event.preventDefault();
board.ondrop=event=>{
  event.preventDefault();const files=[...event.dataTransfer.files];
  const target=event.target.closest('[data-ds-pick]');
  if(target)select(Number(target.dataset.dsPick));
  attempt(()=>loadPictures(files));
};
document.addEventListener('paste',event=>{
  if(picker.open||motion.active()||event.target.closest('input,textarea,[contenteditable]'))return;
  const files=[...event.clipboardData.files];
  if(files.length){event.preventDefault();attempt(()=>loadPictures(files));}
});

function reveal(){
  const board=desk.querySelector('.ds-board');
  board.scrollIntoView({block:'start'});
  find('slot').focus({preventScroll:true});
}
find('return').onclick=reveal;
const picker=find('pick-actor');
const pickMode=()=>{
  const moving=find('angles').value==='pose';
  find('pose-row').hidden=moving;
  find('move-row').hidden=!moving;
  find('moments').hidden=!moving;
  const take=find('source').value.includes('-');
  find('move').options[0].disabled=!take;
  if(!take&&find('move').value==='take')find('move').value='greet';
};
function casts(list){
  for(const row of list.rows)find('saved-actors').append(new Option(row.name+' · v'+row.version,row.id));
  performers.before=list.before;
  find('earlier').hidden=!list.before;
  find('saved-actors').hidden=!find('saved-actors').children.length;
}
casts(performers);
if(performers.rows.length)find('source').value=performers.rows[0].id;
async function local(query){
  const response=await fetch(desk.dataset.project+'/look/sheets?'+query,{redirect:'error',cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('application/json'))
    throw new Error('Open a saved performance in this project.');
  return response.json();
}
find('angles').onchange=pickMode;
const moments=[0,1,2].map(i=>find('moment'+i));
moments.forEach((input,i)=>input.oninput=()=>{find('moment'+i+'-value').value=input.value+'%';});
find('source').onchange=()=>{
  find('move').value='take';pickMode();
};
find('actor').onclick=()=>{
  find('issue').textContent='';
  find('angles').value=find('study').value==='pose'?'pose':'turn';
  pickMode();picker.showModal();
};
find('cancel').onclick=()=>picker.close();
let picking=false;
picker.oncancel=event=>{if(picking)event.preventDefault();};
async function pick(action){
  if(picking||gesture||busy)return;
  picking=true;
  const focus=document.activeElement;
  const controls=[...picker.querySelectorAll('button,select,input')];
  for(const control of controls)control.disabled=true;
  find('issue').textContent='Preparing…';
  try{await action();find('issue').textContent='';}
  catch(error){find('issue').textContent=error.message;}
  finally{
    picking=false;
    for(const control of controls)control.disabled=false;
    if(picker.open)focus?.focus({preventScroll:true});
  }
}
find('earlier').onclick=()=>pick(async()=>{
  const more=await local('earlier='+performers.before);
  casts(more);
  if(more.rows.length)find('source').value=more.rows[0].id;
  find('source').onchange();
  find('source').focus();
});
find('place').onclick=()=>pick(async()=>{
  const source=find('source').value,pose=find('pose').value;
  const angles=find('angles').value,move=find('move').value;
  const marks=moments.map(input=>Number(input.value));
  if(angles==='pose'&&(marks[0]>=marks[1]||marks[1]>=marks[2]))
    throw new Error('Move the three moments into time order.');
  const data=source.includes('-')?(await local('actor='+encodeURIComponent(source))).data:null;
  const {projections}=await import('./actor.mjs');
  const images=await projections(data,{source,pose,angles,move,marks});
  undoable(states(true));
  lanes=lanes.map((row,i)=>({...blank(),image:images[i],note:row.note}));
  find('study').value=angles;
  picker.close();slot=0;compare(false);team();pen(0);refresh();reveal();
  note('Three views rendered. Draw on a view or compare the silhouettes. The performance stays unchanged.');
});

function download(blob,name){
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='GameBrain-'+name;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
for(const action of ['still','clean','export','frames'])find(action).onclick=()=>attempt(async()=>{
  if(action==='still')download(await png(image(slot)),'view-'+(slot+1)+'.png');
  else{
    const frames=lanes.map((_,i)=>image(i));
    if(action==='frames'){
      const rows=frames.map((_,i)=>({...pose(i),hold:12}));
      const pictures=await Promise.all(frames.map(picture));
      download(pack({plan:{fps:24,screen:'square',fit:'contain',rows},pictures}),'study.gbframes');
    }else{
      const clean=action==='clean';
      const result=sheet(frames,find('title').value.trim(),surface(),lanes.map(row=>row.note),clean);
      download(await png(result),clean?'strip.png':'design.png');
    }
  }
  note('Prepared a download with the current preview. Use Save version to keep editable layers where available.');
});

function capture(){
  if(!lanes.some(occupied))throw new Error('Add a drawing or a picture before saving.');
  const treatment=mode(),pinned=treatment==='pinned'||treatment==='active';
  return {lanes,lines,name:find('title').value.trim(),study:find('study').value,
    mode:pinned?'active':treatment,look:pinned?look().id:null,
    workflow:crew?.id??null,mission:crew?.runs[Number(find('run').value)]?.id??null};
}
function recover({name,settings,mission},views){
  lanes=views;lines=settings.lines;
  find('study').value=settings.study;
  find('title').value=name;
  find('look').value=settings.mode==='active'&&archive.pinned.id!==active?.id?'pinned':settings.mode;
  if(mission&&crew?.runs.length){
    const selected=crew.runs.findIndex(r=>r.id===mission);
    if(selected>=0)find('run').value=String(selected);
  }
}
const motion=motionDesk({desk,find,download,snapshot:()=>({
  subject:surface(),art:lanes.map((row,i)=>occupied(row)?image(i):null),
  name:find('title').value.trim()
})});
const project=versions({root:desk.dataset.project+'/look/sheets',archive,find,attempt,restore:recover,capture,
  mark(message,saved=false){if(saved)dirty=false;note(message);}});
desk.inert=true;
const ready=await project.start();
if(ready){
  swatches();team();refresh();desk.dataset.ready='';
}else{
  desk.querySelector('.ds-body').hidden=true;
  desk.querySelector('.ds-head').hidden=true;
}
desk.inert=false;
