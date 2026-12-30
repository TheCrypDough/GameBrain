import {readRules,replay,met} from './rules.mjs';
import {coachMoment,offerSettings} from '../workspace/guide-settings.mjs';
import {playCoach} from '../workspace/play-coach.mjs';
import {starter} from './starters.mjs';
import {tag} from './pieces.mjs';
import {play} from './play.mjs';
import {comparisons} from './compare.mjs';
import {rebalance} from './rebalance.mjs';
import {design} from './design.mjs';

const root=document.querySelector('[data-systems]');
const $=name=>root.querySelector('[data-sy="'+name+'"]');
const url=root.dataset.systems;
const {saved,history,workflow,requestId,follow,built}=JSON.parse(root.dataset.init);
let previous=saved?.id??null,model=readRules(saved?.rules??starter('craft')),dirty=false,busy=false,leaving=false;
let stamp=saved?.origin?.stamp??null;
const announce=msg=>{$('note').textContent=msg;};
const draft=rebalance(root,follow,ask);
const player=play(root,()=>{dirty=true;announce('Turn history changed. Save to keep this run.');},announce,draft,
  fix=>editor.stage(fix));
const editor=design(root,model,next=>{
  open(next,[],false);
  announce('New rules applied. Playtest restarted.');
},announce);
// Use only the applied rules. Resource and action names can be private.
function rulesReadout(){
  const steps=player.trail(),state=replay(model,steps).at(-1);
  const rows=[
    ['Starting stock',model.stock.map(r=>r.initial+'/'+r.cap).join(', ')],
    ['Goal','Stock '+model.goal.items.join(', ')+' and '+model.goal.xp+' XP']
  ];
  if(state.turn)rows.unshift(['Playtest','Turn '+state.turn+' after action '+(steps.at(-1)+1)+
    ', stock ['+state.items.join(', ')+']'+
    ', '+state.xp+' XP'+(met(model.goal,state)?', goal reached':'')]);
  for(const [i,m] of model.moves.entries()){
    rows.push(['Action '+(i+1),'Pay ['+m.pay.join(', ')+'], gain ['+m.gain.join(', ')+
      '], needs '+m.gate+' XP, awards '+m.xp+' XP']);
  }
  return rows;
}
offerSettings(root,rulesReadout);
coachMoment(root,playCoach('systems',()=>{
  const first=rulesReadout()[0];
  return first[0]==='Playtest'?first:null;
},()=>Object.fromEntries(rulesReadout().filter(([name])=>name!=='Playtest'))));
function open(rules,steps,fresh){
  model=rules;dirty=true;
  if(fresh){
    previous=null;
    $('fork').hidden=true;
    $('version').textContent='New system';
  }
  $('title').textContent=rules.title;
  editor.reset(model);player.reset(model,steps);
}
$('version').textContent=saved?'Version '+saved.version+(saved.latest===saved.id?'':' · Earlier version'):'Starting point';
$('title').textContent=model.title;
$('fork').hidden=!saved;
player.reset(model,saved?.steps??[]);
if(!saved)announce('Try the starter rules, edit them or choose New & files to begin from scratch.');
else if(saved.latest!==saved.id){
  announce('Earlier version. Save a separate copy to keep your changes. ');
  const a=tag('a','','Open latest');a.href=url+'/'+saved.latest;$('note').append(a);
}else announce('Saved version · '+saved.steps.length+' turns recorded.');
window.addEventListener('beforeunload',event=>{
  if(!leaving&&(dirty||busy||editor.changed())){event.preventDefault();event.returnValue=true;}
});
window.addEventListener('pageshow',event=>{
  if(event.persisted&&leaving)location.reload();
});
async function ask(endpoint,payload){
  const response=await fetch(endpoint,{cache:'no-store',redirect:'error',headers:{accept:'application/json'},
    ...(payload&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(payload)})})});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Check the Studio connection and sign-in.');
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Check the selected version.');
  return data;
}
async function save(fork){
  if(busy||editor.changed())return;
  busy=true;
  root.inert=true;
  announce('Saving…');
  try{
    const {id}=await ask(url,{id:requestId,previous:fork?null:previous,workflow,stamp,rules:model,steps:player.trail()});
    leaving=true;
    location.assign(url+'/'+id);
  }catch(error){
    busy=false;root.inert=false;
    announce(error.message||'Save failed. Your edits are still here.');
  }
}
$('save').onclick=()=>save(false);$('fork').onclick=()=>save(true);

$('film').onclick=()=>{
  const can=previous===saved?.id&&saved?.steps.length;
  $('film-open').hidden=!can;
  if(can)$('film-open').href=url+'/'+previous+'/film';
  const turns=can?saved.steps.length+' recorded turn'+(saved.steps.length===1?'':'s')+' in version '+saved.version+'. ':'';
  $('film-note').textContent=turns+(can?dirty||editor.changed()?'Save a new version to include your changes.':'The film will open in a new tab.':
    'Play at least one turn and save the version to begin.');
  $('film-start').showModal();
};
const builds=$('build-game');
const projectPath=url.slice(0,-'/systems'.length);
function revision(id){
  if($('make-revision'))$('make-revision').hidden=true;
  $('revision').hidden=false;
  $('review').href=projectPath+'/canvas?revision='+id;
  $('release').href=projectPath+'#revision-'+id;
  $('build-status').textContent='Revision ready. Check its review and release status in the project.';
}
if(built)revision(built);
if($('make-revision'))$('make-revision').onsubmit=async event=>{
  event.preventDefault();
  if(busy||!previous)return;
  busy=true;
  const form=$('make-revision');
  const close=builds.querySelector('[data-close]');
  form.inert=true;close.disabled=true;
  builds.oncancel=e=>e.preventDefault();
  $('build-status').textContent='Preparing a private game…';
  try{
    const result=await ask(url+'/'+previous+'/build',{label:$('label').value});
    revision(result.id);
    $('review').focus();
  }catch(error){
    $('build-status').textContent=error.message||'Could not create the revision.';
  }finally{busy=false;form.inert=false;close.disabled=false;builds.oncancel=null;}
};
$('build').onclick=()=>{
  const ready=previous&&JSON.stringify(model)===JSON.stringify(saved?.rules)&&!editor.changed();
  $('build-ready').hidden=!ready;
  $('build-info').textContent=ready?model.title+' · Version '+saved.version:
    editor.changed()?'Apply or discard your rule edits before building.':'Save this version to build a game from your rules.';
  if(ready)$('kit').href=url+'/'+previous+'/kit';
  builds.showModal();
};

const dialog=$('transfer');
const issue=(node,message)=>{node.querySelector('[role=alert]').textContent=message;};
for(const close of root.querySelectorAll('[data-close]'))close.onclick=()=>close.closest('dialog').close();
$('files').onclick=()=>{issue(dialog,editor.changed()?'Apply your rule changes before exporting.':'');dialog.showModal();};
function credit(value){
  stamp=value;
  if($('detach'))$('detach').hidden=!stamp;
  for(const card of root.querySelectorAll('[data-sy-proposal]')){
    const active=card.dataset.syProposal===stamp;
    card.toggleAttribute('data-sy-active',active);
    card.querySelector('[data-sy-credit]').textContent=active?'Starting proposal':'Team proposal';
  }
}
credit(stamp);
if($('detach'))$('detach').onclick=()=>{
  if(!confirm('Keep the current playtest as a separate copy without the original proposal credit?'))return;
  credit(null);previous=null;dirty=true;
  $('fork').hidden=true;
  $('version').textContent='New system';
  announce('Original proposal detached. The workflow link remains. Save to keep this copy.');
};
for(const button of root.querySelectorAll('[data-sy-try]')){
  button.onclick=()=>replace(readRules(JSON.parse(button.dataset.syTry)),[],button.closest('[data-sy-proposal]').dataset.syProposal);
}
function replace(rules,steps=[],source=null){
  if((dirty||editor.changed())&&!confirm('Discard unsaved edits and turns and open a new system?'))return;
  credit(source);
  open(rules,steps,true);dialog.close();
  if(source){
    announce('Playing the crew proposal. Find a route or adjust the rules before saving.');
    document.getElementById('sy-play').focus();
    document.getElementById('sy-play').scrollIntoView({block:'start'});
    return;
  }
  announce('New copy. Save a version to keep your rules and turns.');
}
for(const button of dialog.querySelectorAll('[data-start]')){
  button.onclick=()=>replace(starter(button.dataset.start));
}
function download(withSteps){
  if(editor.changed())return;
  const data=withSteps?{format:'gamebrain-playtest',edition:1,rules:model,steps:player.trail()}:model;
  const link=tag('a');
  const href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
  link.href=href;link.download=withSteps?'GameBrain-playtest.json':'GameBrain-systems.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(href),15000);
}
$('rules').onclick=()=>download(false);$('run').onclick=()=>download(true);
$('import').onclick=()=>$('file').click();
$('file').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file)return;
  try{
    if(file.size>128*1024)throw new Error('Choose a rules or playtest file under 128 KB.');
    const body=JSON.parse(await file.text());
    const playtest=body?.format==='gamebrain-playtest'&&body.edition===1&&Object.keys(body).length===4;
    const rules=readRules(playtest?body.rules:body);
    const steps=playtest?body.steps:[];
    replay(rules,steps);
    if(dialog.open)replace(rules,steps);
  }catch(error){issue(dialog,error instanceof SyntaxError?'Choose a valid JSON document.':error.message);}
};
const compare=comparisons(root,{ask,draft,
  model:()=>({rules:editor.preview(),label:editor.changed()?'Edited rules':'In play',staged:editor.changed()}),
  apply:steps=>{
    open(model,steps,false);
    announce('Replayed the earlier choices with your current rules. Save to keep the run.');
    document.getElementById('sy-play').focus();
  }
});
const library=$('library');
function list(data){
  for(const row of data.rows){
    const item=tag('li'),a=tag('a','',row.title);
    a.href=url+'/'+row.id;
    if(row.id===saved?.id)a.setAttribute('aria-current','page');
    item.append(a,tag('span','sy-caption','v'+row.version+' · '+row.turns+' turns · '+(row.reached?'Goal reached':'In progress')));
    const action=tag('button','','Compare');
    action.setAttribute('aria-label','Compare '+row.title+' v'+row.version);
    action.onclick=()=>compare(row.id);
    item.append(action);
    $('history').append(item);
  }
  if(!$('history').children.length)$('history').append(tag('li','','Save a version to keep rules and turns here.'));
  $('older').hidden=data.before===null;
  $('older').onclick=async()=>{
    $('older').disabled=true;
    try{list(await ask(url+'/history/'+data.before));}
    catch(err){issue(library,err.message);}
    finally{$('older').disabled=false;}
  };
}
list(history);
$('versions').onclick=()=>{issue(library,'');library.showModal();};
