import {markAssets} from './asset-client.mjs';
import {requestId} from '../studio-request.mjs';
import {coachMoment} from '../workspace/guide-settings.mjs';
import {paragraphs,sceneIssue,screenplayLimits,dialogueCues,asAction} from './format.mjs';

const desk=document.querySelector('[data-screenplay]');
const {current,source,first,next,choice,url,trial,review,marks}=JSON.parse(desk.dataset.screenplay);
const chapterBase=url.slice(0,url.lastIndexOf('/'));
const get=name=>desk.querySelector('[data-sc-'+name+']');
const title=get('title'),heading=get('heading'),body=get('body'),notes=get('notes'),jump=get('jump');
const status=get('status'),paper=get('paper'),decide=get('decide'),save=get('save'),fork=get('fork');
const modes=[...desk.querySelectorAll('[data-mode]')];
const pin=link=>link?{decision:link.decision,start:link.start,end:link.end}:null;
const blank=(link,key=requestId())=>({key,heading:'',body:'',notes:'',source:pin(link)});
const scenes=current?structuredClone(current.scenes):[blank(source,first)];
const links=new Map(scenes.map((s,i)=>[s.key,current?current.links[i]:source]));
let [anchor,from,to]=location.hash.split('.');
let rewrite,crew;
let index=Math.max(0,scenes.findIndex(s=>anchor==='#scene-'+s.key));
let dirty=false,pending=false,mode='edit',removed,attempt;
let incoming=!!get('attach');
const active=()=>scenes[index];
const label=scene=>scene.heading.trim()||'Untitled scene';
const wordCount=str=>str.match(/\S+/gu)?.length||0;
const add=(place,name,text)=>{
  const node=document.createElement(name);
  node.textContent=text;
  place.append(node);
  return node;
};
function message(text,problem=false){
  status.textContent=text;
  status.classList.toggle('ms-stale',problem);
  if(problem)status.scrollIntoView({block:'center'});
}
const studio=chapterBase.slice(0,chapterBase.lastIndexOf('/'));
// Show just the active scene. Never dispatch an edited line with the
// approval of the text it replaced, even when the two sound identical.
function auditionMenu(scene){
  const menu=get('auditions');
  if(!menu)return;
  menu.hidden=mode==='all'||dirty||pending||incoming||!!links.get(scene.key)?.changed;
  if(menu.hidden)return;
  if(menu.dataset.scene===scene.key){
    menu.hidden=!get('lines').options.length;
    return;
  }
  const cues=dialogueCues(scene.body);
  const select=get('lines'),link=get('audition'),caption=get('speech'),help=get('speech-help');
  menu.dataset.scene=scene.key;
  menu.open=false;
  menu.hidden=!cues.length;
  select.replaceChildren();
  link.removeAttribute('href');
  caption.textContent='';
  if(!cues.length)return;
  const limit=Number(menu.dataset.scAuditions);
  get('line-count').textContent=cues.length===1?'1 line':cues.length+' lines';
  for(const [i,cue] of cues.entries()){
    const words=cue.text.length>72?cue.text.slice(0,71).toWellFormed()+'…':cue.text;
    select.add(new Option((i+1)+'. '+cue.name+' · '+words,String(i)));
  }
  const remembered=anchor==='#scene-'+scene.key?cues.findIndex(v=>v.start===+from&&v.end===+to):-1;
  if(remembered>=0)select.selectedIndex=remembered;
  function choose(){
    const cue=cues[select.selectedIndex];
    caption.textContent=cue.name+' · '+cue.text;
    link.hidden=cue.name.length>80||cue.text.length>limit||cue.text.includes('[[');
    link.removeAttribute('href');
    if(link.hidden){
      help.textContent='Use a name up to 80 characters and a line up to '+limit+' characters with no speech commands.';
      return;
    }
    const path=['script',current.prior,scene.key,cue.start,cue.end].join('.');
    link.href=studio+'/content/voice/auditions?scriptCue='+path;
    help.textContent='Compare two local readings. Only this character and line go to the audition with the direction you give.';
  }
  select.onchange=choose;
  choose();
}
function filmLink(){
  const link=get('film'),play=get('play');
  if(!link)return;
  const scene=active();
  auditionMenu(scene);
  link.hidden=play.hidden=true;
  play.removeAttribute('href');
  link.removeAttribute('href');
  get('to-film').hidden=mode==='all';
  const note=get('film-note');
  if(dirty||pending||incoming){
    note.textContent='Save and choose a production version to direct these lines.';
    return;
  }
  if(links.get(scene.key)?.changed){
    note.textContent='Check the earlier chapter approval before directing this scene.';
    return;
  }
  const chosen=mode==='edit'&&body.selectionStart!==body.selectionEnd;
  const start=chosen?body.selectionStart:0,end=chosen?body.selectionEnd:scene.body.length;
  const lines=scene.body.slice(start,end);
  if(!lines.isWellFormed()||!lines.trim()||lines.length>900){
    note.textContent='Highlight up to 900 characters in Write to adapt part of this scene.';
    return;
  }
  const path=['script',current.prior,scene.key,start,end].join('.');
  link.href=studio+'/story-lab/short?path='+path;
  play.href=studio+'/story-lab/moment?path='+path;
  play.hidden=false;
  play.textContent=chosen?'Make these lines playable ↗':'Make this scene playable ↗';
  link.hidden=false;
  link.textContent=chosen?'Direct selected lines ↗':'Direct this scene ↗';
  note.textContent=chosen?'Review '+lines.length+' characters with either crew or work on your own.':
    'Choose the whole scene or highlight a passage. Private notes stay here.';
}
function showPlays(){
  const list=get('games');
  if(!list)return;
  const matches=current.plays.filter(item=>item.scene===active().key);
  list.hidden=!matches.length;
  list.replaceChildren();
  if(!matches.length)return;
  add(list,'summary','Playable adaptations · '+matches.length);
  for(const item of matches){
    const row=add(list,'p','');
    const link=add(row,'a',item.title+' · Take '+item.version+' ↗');
    link.target='_blank';
    link.rel='noopener';
    link.href=studio+'/story-lab/'+item.id;
    add(row,'small',' · Characters '+(item.start+1)+'–'+item.end+(current.prior===item.decision?'':' · Earlier choice'));
    if(item.story!==item.id){
      const first=add(row,'a',' · First take ↗');
      first.target='_blank';
      first.rel='noopener';
      first.href=studio+'/story-lab/'+item.story;
    }
  }
}
function showBoards(){
  const list=get('boards');
  if(!list)return;
  const matches=current.boards.filter(item=>item.scene===active().key);
  list.hidden=!matches.length;
  list.replaceChildren();
  if(!matches.length)return;
  add(list,'summary','Saved shot boards · '+matches.length);
  for(const item of matches){
    const row=add(list,'p','');
    const link=add(row,'a',item.title+' ↗');
    link.target='_blank';
    link.rel='noopener';
    link.href=studio+'/content/storyboards/'+item.board+'/1#film-timing';
    add(row,'small',' · v'+current.version+' · Characters '+(item.start+1)+'–'+item.end+
      (current.prior===item.decision?'':' · Earlier choice'));
  }
}
body.addEventListener('select',filmLink);
body.addEventListener('selectionchange',filmLink);
function controls(){
  crew?.update();
  filmLink();
  get('state').textContent=dirty?'Unsaved changes':current?'Saved v'+current.version:'New script';
  if(save)save.disabled=pending||incoming;
  if(fork)fork.disabled=pending||incoming;
  if(decide)decide.disabled=pending||dirty||incoming;
  if(get('print'))get('print').disabled=pending||dirty||incoming;
  get('remove').disabled=scenes.length===1||active().key===trial?.key||active().key===review?.mark.key;
  get('up').disabled=!index;
  get('down').disabled=index===scenes.length-1;
  get('add').disabled=scenes.length>=screenplayLimits.scenes;
  get('restore').hidden=!removed||scenes.length>=screenplayLimits.scenes;
}
function edit(){
  dirty=true;
  message(current?'Save your changes before choosing a production version. Exports use the saved draft.':'');
  controls();
}
window.addEventListener('pageshow',e=>{
  if(e.persisted&&desk.inert)location.reload();
});
window.addEventListener('beforeunload',e=>{
  if(!dirty&&!pending&&!rewrite?.dirty()&&!crew?.dirty())return;
  e.preventDefault();
  e.returnValue=true;
});
function updateList(){
  const list=get('scenes');
  list.replaceChildren();
  jump.replaceChildren();
  scenes.forEach((s,i)=>{
    const name=(i+1)+'. '+label(s);
    jump.add(new Option(name,String(i)));
    const item=add(list,'li','');
    const btn=add(item,'button',name);
    btn.type='button';
    btn.dir='auto';
    btn.onclick=()=>select(i);
    if(i===index)btn.setAttribute('aria-current','true');
    if(s.source)btn.title=links.get(s.key)?.changed?'Earlier approval':'Linked to a chapter';
  });
  get('total').textContent=scenes.length;
  jump.value=String(index);
}
function renderPaper(all,items=scenes){
  paper.replaceChildren();
  const group=all?items:[active()];
  for(const s of group){
    const section=add(paper,'section','');
    section.dir='auto';
    add(section,'h3',label(s));
    for(const {type,text} of paragraphs(s.body)){
      const line=add(section,'p',text);
      line.className='sc-'+type;
    }
  }
}
function updateCount(){
  const counts=mode==='all'?scenes:[active()];
  const n=counts.reduce((sum,s)=>sum+wordCount(s.body),0);
  get('count').textContent=(mode==='all'?'Full script':'Scene '+(index+1))+' · '+n+(n===1?' word':' words');
  get('help').textContent=sceneIssue(active())||'Use @ for dialogue. Add a blank line before the next action.';
  get('has-note').textContent=notes.value.trim()?'· 1':'';
}
function show(nextMode){
  mode=nextMode;
  modes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  get('editor').hidden=mode!=='edit';
  paper.hidden=mode==='edit';
  if(mode!=='edit')renderPaper(mode==='all');
  get('book').hidden=mode==='all'||!active().source;
  get('copy').hidden=mode!=='edit';
  get('unlink').hidden=mode!=='edit'||active().key===trial?.key;
  rewrite?.show(mode==='edit');
  crew?.show(mode==='edit');
  filmLink();
  updateCount();
}
function select(i,view=mode==='all'?'scene':mode){
  index=i;
  const s=active(),link=links.get(s.key);
  heading.value=s.heading;
  body.value=s.body;
  body.setSelectionRange(0,0);
  showBoards();
  showPlays();
  notes.value=s.notes;
  get('unlinked').hidden=!!link;
  if(link){
    get('chapter').textContent=link.title+' · v'+link.version+' ↗';
    get('chapter').href=chapterBase+'/'+link.revision+'#words-'+link.start+'-'+link.end;
    get('words').textContent=link.text;
    get('stale').hidden=!link.changed;
    get('follow').href=chapterBase+'/'+link.revision+'/progress?'+new URLSearchParams(s.source);
  }else{
    get('chapter').textContent=get('words').textContent='';
    get('chapter').removeAttribute('href');
    get('follow').removeAttribute('href');
  }
  updateList();
  show(view);
  controls();
}
function insertScene(link=null){
  if(scenes.length>=screenplayLimits.scenes)return message('Start another script to add more scenes.',true);
  const scene=blank(link);
  scenes.splice(index+1,0,scene);
  links.set(scene.key,link);
  select(index+1,'edit');
  edit();
  heading.focus();
  return true;
}
function move(offset){
  const target=index+offset;
  if(target<0||target>=scenes.length)return;
  [scenes[index],scenes[target]]=[scenes[target],scenes[index]];
  select(target);
  edit();
}
function insert(text,selectWord){
  const a=body.selectionStart,b=body.selectionEnd;
  const prior=body.value.slice(0,a),rest=body.value.slice(b);
  const start=prior&&!prior.endsWith('\n\n')?(prior.endsWith('\n')?'\n':'\n\n'):'';
  const end=rest&&!rest.startsWith('\n\n')?(rest.startsWith('\n')?'\n':'\n\n'):'';
  const block=start+text+end;
  if(block.length+prior.length+rest.length>screenplayLimits.body)
    return message('This insert would exceed the scene limit. Add another scene.',true);
  body.setRangeText(block,a,b,'end');
  body.focus();
  if(selectWord){
    const from=a+block.indexOf(selectWord);
    body.setSelectionRange(from,from+selectWord.length);
  }
  body.dispatchEvent(new Event('input'));
}

get('action').onclick=()=>insert('!Action','Action');
get('dialogue').onclick=()=>insert('@NAME\nDialogue','NAME');
get('transition').onclick=()=>insert('>CUT TO:','CUT TO:');
get('copy').onclick=()=>insert(asAction(links.get(active().key).text));
get('unlink').onclick=()=>{
  active().source=null;
  links.set(active().key,null);
  select(index);
  edit();
};
if(incoming){
  function done(){
    get('attach').hidden=true;
    incoming=false;
    controls();
  }
  get('append').onclick=()=>{if(insertScene(source))done()};
  get('attach-here').onclick=()=>{
    active().source=pin(source);
    links.set(active().key,source);
    select(index,'edit');
    edit();
    done();
    heading.focus();
  };
}
get('open').onclick=()=>location.assign(get('shelf').value);
jump.onchange=()=>select(Number(jump.value));
get('add').onclick=()=>insertScene();
get('up').onclick=()=>move(-1);
get('down').onclick=()=>move(1);
get('remove').onclick=()=>{
  if(scenes.length<2)return;
  removed={index,scene:scenes.splice(index,1)[0]};
  select(Math.min(index,scenes.length-1));
  edit();
};
get('undo').onclick=()=>{
  if(!removed||scenes.length>=screenplayLimits.scenes)return;
  const {scene,index:target}=removed;
  removed=null;
  scenes.splice(target,0,scene);
  select(target);
  edit();
};
desk.querySelectorAll('[data-sc-go]').forEach(a=>a.onclick=e=>{
  e.preventDefault();
  const key=current.scenes[Number(a.dataset.scGo)].key;
  const target=scenes.findIndex(s=>s.key===key);
  if(target<0)return message('That scene has been removed from this draft.',true);
  select(target,'edit');
  heading.focus();
});
modes.forEach(b=>b.onclick=()=>show(b.dataset.mode));
title.oninput=edit;
heading.oninput=()=>{
  active().heading=heading.value;
  updateList();
  updateCount();
  edit();
};
body.oninput=()=>{
  active().body=body.value;
  updateCount();
  edit();
};
markAssets({get,url,active,scenes,notes,changed:messageText=>{
  notes.value=active().notes;
  updateCount();
  edit();
  message(messageText);
}});
notes.oninput=()=>{
  active().notes=notes.value;
  updateCount();
  edit();
};
window.addEventListener('beforeprint',()=>{
  renderPaper(true,current?.scenes??scenes);
  paper.hidden=false;
});
window.addEventListener('afterprint',()=>show(mode));
if(get('print'))get('print').onclick=()=>{
  if(dirty||pending||incoming)return;
  // Use the same private print view for the browser shortcut.
  window.print();
};
async function send(intent,value){
  if(pending)return;
  pending=true;
  message('Saving…');
  desk.inert=true;
  controls();
  try{
    const response=await fetch(url,{method:'POST',redirect:'error',headers:{Accept:'application/json'},
      body:new URLSearchParams({intent,data:JSON.stringify(value)})});
    const result=await response.json();
    if(!response.ok||!result.path)throw new Error(result.error||'Reopen this script before saving.');
    pending=false;
    dirty=false;
    if(intent==='decide'){
      // The query is unchanged. A fragment-only navigation would leave
      // the old selection and locked controls on screen.
      history.replaceState(null,'',result.path);
      location.reload();
    }else location.assign(result.path+'#scene-'+active().key);
  }catch(error){
    pending=false;
    desk.inert=false;
    controls();
    message(error instanceof TypeError||error instanceof SyntaxError?
      'Could not reach Studio. Keep this tab open and retry. Your edits are still here.':error.message,true);
  }
}
function keep(alternative){
  if(rewrite&&!rewrite.ready()||crew&&!crew.ready())return;
  if(!title.value.trim()){
    message('Give this script a title before saving.',true);
    title.focus();
    return;
  }
  const value={title:title.value,parent:current?.id??null,fork:alternative,scenes};
  const text=JSON.stringify(value);
  if(attempt?.text!==text)attempt={text,id:attempt?requestId():next};
  const script={...value,id:attempt.id};
  if(trial){
    const {ref,key,receipt}=trial;
    return send('try',{script,trial:{ref,key,receipt}});
  }
  return send('save',script);
}
if(save)save.onclick=()=>keep(false);
if(fork)fork.onclick=()=>keep(true);
if(decide)decide.onclick=()=>{
  if(!dirty&&!incoming&&(!rewrite||rewrite.ready())&&(!crew||crew.ready()))send('decide',{id:choice,revision:current.id,prior:current.prior,
    action:current.id===current.chosen?'withdraw':'use'});
};
select(index);
if(current){
  const {scriptCrew}=await import('./review-client.mjs');
  crew=scriptCrew({get,current,body,studio,marks,review,active,
    go:()=>select(scenes.findIndex(s=>s.key===review.mark.key),'edit')});
  crew.show(mode==='edit');
  if(review){
    if(active().key!==review.mark.key)select(scenes.findIndex(s=>s.key===review.mark.key),'edit');
    crew.open();
  }
}
if(trial){
  const {rewriteScene}=await import('./rewrite.mjs');
  rewrite=rewriteScene({get,trial,body,notes,active,original:current.scenes.find(s=>s.key===trial.key),
    go:()=>select(scenes.findIndex(s=>s.key===trial.key),'edit')});
  rewrite.open();
}
function revealWords(){
  if(anchor==='#scene-'+active().key&&/^\d{1,5}$/u.test(from)&&/^\d{1,5}$/u.test(to)&&
    +from<+to&&+to<=body.value.length&&+to-+from<=900){
    body.focus();
    body.setSelectionRange(+from,+to);
    filmLink();
  }
}
if(!trial)revealWords();
window.addEventListener('hashchange',()=>{
  if(!current||pending||trial||review||incoming)return;
  [anchor,from,to]=location.hash.split('.');
  const i=scenes.findIndex(s=>anchor==='#scene-'+s.key);
  if(i<0)return;
  select(i,'edit');
  // Positions describe saved words, never offsets into a local rewrite.
  if(scenes[i].body===current.scenes.find(s=>s.key===scenes[i].key)?.body)revealWords();
});
coachMoment(desk,()=>{
  const elements=paragraphs(active().body);
  const speakers=elements.filter(x=>x.type==='Character').length;
  return {role:speakers?'dialogue-specialist':'screenwriter',mark:'Scene '+(index+1)+' · '+speakers+' speeches',
    hint:speakers?'Read the lines without the character names. Can you tell who is speaking?':'Find the first thing an audience can see. Is it a strong opening image?',
    question:speakers?'Give me a quick exercise to distinguish the voices in my scene without seeing the script.':
      'Help me turn an internal thought into visible action. Give me a short exercise without seeing the script.'};
});
