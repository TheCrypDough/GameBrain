import {offerMovie} from './first-movie.js';
import {viewFrame} from './view-frame.js';

let pick=document.querySelector('[data-ip-pick]');
const saved=document.querySelector('[data-saved-picture]');
const form=saved??document.querySelector('[data-first-picture]');
const lead=document.querySelector('[data-lead-try]');
let comparing=false;
const privateView=document.querySelector('[data-starter-view]');
const get=name=>form.querySelector('[data-ip-'+name+']');
const choice=get('choice'),host=get('frame'),controls=get('controls'),status=get('message');
const play=get('play'),scrub=get('scrub'),clock=get('clock');
const test=get('try'),alternate=get('alternate'),game=document.querySelector('[data-ip-game]');
let controller,view,frame=0,tick=0,explore,active;
const download=get('download'),godot=get('godot'),downloadNote=get('download-note');
const offlineHint='One HTML file. Only this starter travels with it. No pitch, team notes or saved work.';
let pending;
function setupURL(key){
  const url=new URL(saved?active.dataset.ipUrl:form.action,location.href);
  if(!saved)url.searchParams.set('revision',form.elements.revision.value);
  url.searchParams.set(key,choice.value+(variation.value?'~'+variation.value:''));
  return url;
}
function cancelDownload(){
  pending?.abort();
  pending=undefined;
  download.disabled=godot.disabled=true;
  downloadNote.textContent='';
}
download.onclick=()=>downloadFile(false);
godot.onclick=()=>downloadFile(true);
async function downloadFile(engine){
  if(pending||choice.disabled||!choice.selectedOptions.length)return;
  const url=setupURL(engine?'godot':'offline');
  pending=new AbortController();
  const {signal}=pending;
  download.disabled=godot.disabled=true;
  downloadNote.textContent=engine?'Preparing the Godot project…':'Preparing your offline copy…';
  try{
    const response=await fetch(url,{signal,redirect:'error'});
    const pattern=engine?/^attachment; filename="(GameBrain-[A-Za-z-]+\.zip)"$/u:/^attachment; filename="(GameBrain-[a-z-]+\.html)"$/u;
    const filename=pattern.exec(response.headers.get('Content-Disposition'))?.[1];
    if(!response.ok||!filename||!response.headers.get('Content-Type')?.startsWith(engine?'application/zip':'text/html'))throw Error();
    const body=await response.blob();
    if(signal.aborted)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(body);
    link.download=filename;
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    link.click();
    downloadNote.textContent=engine?'Extract '+filename+'. Import godot/project.godot and press F5. Play index.html to compare.':'Open '+filename+' in a browser to try it offline.';
  }catch{
    if(!signal.aborted)downloadNote.textContent='Could not prepare the file. Check your connection or reopen the current plan.';
  }finally{
    if(!signal.aborted){
      download.disabled=false;
      godot.disabled=godot.hidden;
      pending=undefined;
    }
  }
}
const recalled=new Map();
const report=get('report'),single={};
function clearReport(){
  report.hidden=true;
  report.open=false;
  report.querySelector('[data-ip-clear]').onclick=null;
  report.querySelector('[data-ip-for-note]').textContent='';
  for(const item of report.querySelectorAll('small[role=status]'))item.textContent='';
}
function reportFor({plan,figures}){
  const memory=saved?remembered():single;
  const key=JSON.stringify([plan,figures]);
  const log=memory.runs??=new Map();
  if(!log.has(key))log.set(key,[]);
  return log.get(key);
}
function clearRuns(){
  status.textContent='';
  test.focus();
}

function pause(){
  cancelAnimationFrame(tick);
  tick=0;
  play.textContent='Play';
}

function unavailable(){
  if(privateView)privateView.hidden=true;
  delete form.dataset.ipKind;
  pause();
  controller?.abort();
  host.hidden=controls.hidden=true;
  host.replaceChildren();
  view=null;
  status.textContent=saved?'Preview unavailable. Try this setup in the editor.':'Preview unavailable. Save the plan to try this setup in the editor.';
}

function draw(n){
  if(!view)return;
  try{
    frame=n;
    const team=get('team');
    const mark='preview.'+frame+'.'+variation.value+(comparing?'!pair':'');
    if(team&&!team.hidden)team.hash=mark;
    if(privateView){
      privateView.hash=mark;
      privateView.hidden=false;
    }
    const cue=view.draw(n,view.pan?n:0);
    clock.textContent=view.frames?(n+1)+' / '+view.frames:cue;
    scrub.value=String(n);
    scrub.setAttribute('aria-valuetext',view.frames?cue+' · Frame '+clock.textContent:cue);
    play.textContent=tick?'Pause':n===view.frames-1?'Replay':'Play';
  }catch{unavailable()}
}

const variation=get('variation'),compare=get('compare');
let menu;
function vary(entry,key,last){
  const {changes=[],picture}=entry;
  const current=changes.find(item=>item.key===key);
  const team=get('team');
  if(team){
    team.hidden=!entry.team;
    if(entry.team)team.href=entry.team;
  }
  const alt=current??changes.find(item=>item.key===last);
  if(menu!==choice.selectedOptions[0]){
    menu=choice.selectedOptions[0];
    const groups=new Map();
    variation.replaceChildren(new Option('Original',''));
    for(const {group,title,key} of changes){
      if(!groups.has(group)){
        const part=document.createElement('optgroup');
        part.label=group;
        groups.set(group,part);
        variation.append(part);
      }
      groups.get(group).append(new Option(title,key));
    }
  }
  variation.value=current?.key??'';
  variation.disabled=!changes.length;
  get('variations').hidden=!changes.length;
  get('look').textContent=current?.check??'';
  const end=get('end');
  if(end)end.hidden=!comparing;
  compare.hidden=!alt&&!comparing;
  if(comparing){
    const {before,after,check,setting}=lead.dataset;
    const first=variation.value===before;
    get('look').textContent=(first?'First':'Second')+' version · '+setting+'. '+check;
    compare.textContent=first?'Show second version':'Show first version';
    compare.onclick=()=>select(frame,first?after:before,'',true);
    end.onclick=()=>select(frame,variation.value);
  }else if(alt){
    compare.textContent=current?'Show original':'Show '+alt.title;
    compare.onclick=()=>select(frame,current?'':alt.key,alt.key);
  }else compare.onclick=null;
  if(saved)Object.assign(remembered(),{variation:variation.value,last:alt?.key});
  if(!current)return entry;
  const {part,patch,summary,href}=current;
  picture[part]={...picture[part],...patch};
  return {...entry,picture,summary,href};
}
variation.onchange=()=>select(frame,variation.value);

async function select(position=0,key='',last='',pair=false){
  const setup=JSON.parse(choice.selectedOptions[0].dataset.setup);
  const sides=pair&&lead?[lead.dataset.before,lead.dataset.after]:[];
  comparing=sides.includes(key)&&sides.every(k=>!k||setup.changes.some(c=>c.key===k));
  delete form.dataset.ipKind;
  pause();
  controller?.abort();
  controller=new AbortController();
  const {signal}=controller;
  view=null;
  clearReport();
  if(privateView)privateView.hidden=true;
  const {picture,label,summary,tip,href}=vary(setup,key,last);
  cancelDownload();
  download.disabled=false;
  download.textContent='Download '+(picture.kind==='scene'?'playable scene':picture.kind==='drawing'?'animation':
    picture.kind==='landscape'?picture.drive?'race':'walk':'game');
  godot.hidden=godot.disabled=!['level','rules'].includes(picture.kind);
  downloadNote.textContent=godot.hidden?offlineHint:'Play one HTML file or take this version into Godot 4. The ZIP includes both. Your pitch and team notes stay here.';
  if(saved){
    if(!pick){
      const link=active.querySelector('[data-piece-go]');
      link.href=href;
      link.textContent='Open '+label+' →';
    }
    remembered().label=label;
  }
  get('summary').textContent=summary;
  get('tip').textContent=tip;
  const canvas=document.createElement('canvas');
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',label+' preview. '+summary);
  canvas.addEventListener('webglcontextlost',unavailable,{once:true,signal});
  host.replaceChildren(canvas);
  host.hidden=false;
  controls.hidden=true;
  status.textContent='Preparing preview…';
  try{
    if(picture.kind==='drawing'){
      const {firstAction}=await import('../cels/study.mjs');
      signal.throwIfAborted();
      picture.clip=firstAction(picture.study);
    }
    const next=await viewFrame(picture,canvas,signal);
    if(signal.aborted)return;
    if(next.trial&&reportFor(next.trial).length){
      const {showRuns}=await import('./try-stage.js');
      if(signal.aborted)return;
      showRuns(report,reportFor(next.trial),clearRuns);
    }
    view={...next,drive:!!picture.drive};
    form.dataset.ipKind=picture.kind;
    if(view.frames>=3&&['scene','landscape','drawing'].includes(picture.kind)&&window.VideoEncoder&&window.VideoFrame)
      offerMovie(get,view,picture,signal,()=>frame,pause,href);
    const steps=view.frames?view.frames-1:view.pan??0;
    scrub.max=String(steps);
    scrub.setAttribute('aria-label',view.frames?'Preview frame':'Explore map');
    const level=picture.kind==='level'||picture.kind==='rules';
    controls.hidden=steps===0&&!level;
    test.hidden=!level&&!view.opening&&!view.trial;
    test.textContent=view.trial?'Step inside':picture.kind==='rules'?'Play game':level?'Play level':view.drive?'Watch & race':'Watch & play';
    alternate.hidden=!view.opening;
    alternate.textContent=view.drive?'Walk instead':'Race';
    test.disabled=alternate.disabled=false;
    scrub.hidden=steps===0;
    play.hidden=!view.frames;
    status.textContent='';
    draw(Math.min(position,steps));
  }catch{if(!signal.aborted)unavailable()}
}

if(game){
  game.querySelector('[data-ip-back]').onclick=()=>game.close();
  game.addEventListener('close',()=>game.querySelector('[data-ip-player]').replaceChildren());
}

alternate.onclick=test.onclick=async event=>{
  if(!view)return;
  pause();
  if(view.trial){
    const {signal}=controller;
    const {trial}=view;
    test.disabled=true;
    try{
      const {tryStage,showRuns}=await import('./try-stage.js');
      if(signal.aborted)return;
      const runs=reportFor(trial);
      tryStage(trial,signal,runs,label=>{
        showRuns(report,runs,clearRuns);
        draw(frame);
        test.disabled=false;
        if(label)status.textContent='You tried “'+label+'”. Use Try a choice in Film stage to write both outcomes.';
        test.focus({preventScroll:true});
      });
    }catch{
      if(!signal.aborted){
        test.disabled=false;
        status.textContent='Try this choice in Film stage.';
      }
    }
    return;
  }
  if(view.opening){
    const {signal}=controller;
    const drive=event.currentTarget===test?view.drive:!view.drive;
    test.disabled=alternate.disabled=true;
    try{
      const {studioTrip}=await import('../landscape/studio-trip.mjs');
      if(signal.aborted)return;
      test.disabled=alternate.disabled=false;
      const world=document.querySelector('dialog[data-trip]');
      if(!explore){
        explore=studioTrip(world);
        world.querySelector('[data-tr-return]').onclick=()=>world.close();
      }
      status.textContent='';
      explore(view.opening,drive?'race-opening':'opening');
    }catch{
      if(signal.aborted)return;
      test.disabled=alternate.disabled=false;
      status.textContent='Could not open this preview. Try the landscape in the editor.';
    }
    return;
  }
  if(!game)return;
  const label=choice.selectedOptions[0].textContent;
  const playerFrame=document.createElement('iframe');
  playerFrame.title='Try the '+label+' starter';
  playerFrame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
  playerFrame.referrerPolicy='no-referrer';
  playerFrame.src=setupURL('option').href;
  game.querySelector('#ip-level').textContent=label;
  game.querySelector('[data-ip-player]').replaceChildren(playerFrame);
  game.showModal();
  playerFrame.focus();
};

play.onclick=()=>{
  if(!view?.frames)return;
  if(tick){pause();return;}
  const rate=view.fps,count=view.frames;
  if(frame===count-1)draw(0);
  if(!view)return;
  const start=performance.now()-frame*1000/rate;
  const advance=now=>{
    const next=Math.max(frame,Math.floor((now-start)*rate/1000));
    if(next>=count){
      pause();
      draw(count-1);
      return;
    }
    if(next!==frame)draw(next);
    if(tick)tick=requestAnimationFrame(advance);
  };
  play.textContent='Pause';
  tick=requestAnimationFrame(advance);
};
scrub.oninput=()=>{pause();draw(scrub.valueAsNumber)};
choice.onchange=()=>select();
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('pagehide',event=>{
  pause();
  pending?.abort();
  if(game?.open)game.close();
  const world=document.querySelector('dialog[data-trip]');
  if(world?.open)world.close();
  if(!event.persisted)controller?.abort();
});
function remembered(){
  const key=active.dataset.ipUrl;
  if(!recalled.has(key))recalled.set(key,{});
  return recalled.get(key);
}

// One renderer for the whole plan. The book, custom work and pieces
// with an existing save retain their own first action. Keep the ordinary
// editor link usable before loading and if a preview request fails.
async function showPiece(){
  const panels=[...document.querySelectorAll('[data-piece-view]')];
  const next=panels.find(el=>!el.hidden)??pick?.selectedOptions[0];
  if(next===active)return;
  delete form.dataset.ipKind;
  pause();
  controller?.abort();
  if(active&&view)remembered().frame=frame;
  if(pick&&panels.length){
    // The private save assigns IDs in the reviewed order. Carry only
    // editor labels and positions, and ask for fresh settings with the rule.
    for(const option of pick.options){
      const url=panels[Number(option.value)]?.dataset.ipUrl;
      if(url&&recalled.has(option.dataset.ipUrl))recalled.set(url,recalled.get(option.dataset.ipUrl));
    }
    for(const element of form.querySelectorAll('[data-ip-trial]'))element.remove();
    pick=null;
  }
  view=null;
  clearReport();
  cancelDownload();
  form.hidden=!pick;
  host.replaceChildren();
  host.hidden=controls.hidden=choice.disabled=true;
  get('title').textContent='Preview in';
  choice.replaceChildren();
  get('summary').textContent=get('tip').textContent='';
  status.textContent='Preparing preview…';
  active=next;
  if(!next?.dataset.ipUrl)return;
  controller=new AbortController();
  const {signal}=controller;
  const previous=remembered();
  try{
    const result=await fetch(next.dataset.ipUrl,{signal});
    if(!result.ok||result.redirected)throw Error();
    const {rows,title}=await result.json();
    if(signal.aborted)return;
    next.querySelector('[data-ip-error]')?.remove();
    get('title').textContent=pick&&pick.options.length>1?'Preview in':title+' · Start in';
    choice.disabled=false;
    if(next.dataset.starter){
      const entry=rows.find(row=>row.subject===next.dataset.starter);
      if(!entry)throw Error();
      entry.changes.push(...JSON.parse(next.dataset.combinations??'[]'));
    }
    choice.replaceChildren(...rows.map((row,i)=>{
      const option=new Option(row.label,String(i));
      option.dataset.setup=JSON.stringify(row);
      return option;
    }));
    choice.selectedIndex=next.dataset.starter?rows.findIndex(row=>row.subject===next.dataset.starter)
      :Math.max(0,rows.findIndex(row=>row.label===previous.label));
    if(!pick)next.querySelector('.is-actions').before(form);
    form.hidden=false;
    const restore=choice.selectedOptions[0].textContent===previous.label;
    const requested=next.dataset.starter&&/^#preview\.(\d{1,6})\.([a-z]+-[a-z0-9]+(?:\.[a-z]+-[a-z0-9]+){0,2})?(!pair)?$/u.exec(location.hash);
    if(requested)await select(Number(requested[1]),requested[2],'',!!requested[3]);
    else await select(previous.frame??0,restore?previous.variation:'',restore?previous.last:'');
    if(next.dataset.starter&&next===active){
      if(view&&location.hash.startsWith('#preview.')&&(!requested||variation.value!==(requested[2]??'')||frame!==Number(requested[1])||comparing!==!!requested[3]))
        status.textContent='That exact preview is unavailable. Check the active frame and settings.';
      if(lead){
        lead.disabled=false;
        lead.onclick=async()=>{
          await select(frame,lead.dataset.before,'',true);
          compare.focus({preventScroll:true});
          form.scrollIntoView({block:'start'});
        };
      }
      for(const button of document.querySelectorAll('[data-starter-try],[data-starter-combine]')){
        const key=button.dataset.starterTry??button.dataset.starterCombine;
        if(![...variation.options].some(row=>row.value===key))continue;
        button.disabled=false;
        button.onclick=async()=>{
          await select(frame,key);
          compare.focus({preventScroll:true});
          form.scrollIntoView({block:'start'});
        };
      }
    }
  }catch{
    if(signal.aborted)return;
    if(pick){
      status.textContent='Preview unavailable. Reopen the idea or review the plan below.';
      return;
    }
    if(!next.querySelector('[data-ip-error]')){
      const note=document.createElement('p');
      note.dataset.ipError='';
      note.setAttribute('role','status');
      note.textContent='Preview unavailable. Check the plan for changes or reopen the idea.';
      next.querySelector('.is-actions').before(note);
    }
  }
}
if(pick){
  // An untouched preview must not change the default (e.g. book first).
  const engaged=()=>{if(pick)pick.dataset.engaged=''};
  pick.onchange=()=>{engaged();showPiece()};
  choice.addEventListener('change',engaged);
  variation.addEventListener('change',engaged);
  controls.addEventListener('click',engaged);
  controls.addEventListener('input',engaged);
}
window.addEventListener('pageshow',event=>{if(event.persisted&&!form.hidden&&choice.selectedOptions.length)select(frame,variation.value,'',comparing)});
if(saved){
  document.addEventListener('idea-piece',showPiece);
  showPiece();
}else select();
