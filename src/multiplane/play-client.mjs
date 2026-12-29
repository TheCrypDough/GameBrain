import {offerSettings} from '../workspace/guide-settings.mjs';
import {playScene} from './play.mjs';
import {directions,readChoice,shotSettings} from './choice.mjs';
import {uuid,bounds,imageRefs} from './model.mjs';
import {projectPlate} from './image.mjs';

const root=document.querySelector('[data-play-desk]'),info=JSON.parse(root.dataset.playDesk);
const get=k=>root.querySelector('[data-pc="'+k+'"]');
const controls=[...root.querySelectorAll('[data-path]')];
const player=root.querySelector('[data-play-scene]');
const start=player.querySelector('[data-scene="start"]');
const base=root.dataset.base,desk=base+'/multiplane',opening=desk+'/'+info.opening;
const show=msg=>{get('status').textContent=msg;};
const progress=msg=>{get('progress').textContent=msg;};
const setDisabled=value=>{root.inert=value;};
const session=playScene(player);
const {data,shot}=info;
const art=new Map();
let saved=info.saved,pending,last=JSON.stringify(data),busy=false,valid=false;
const url=id=>desk+'/plays/'+id;
const path=(name,side)=>root.querySelector('[data-path="'+side+'"][data-key="'+name+'"]');
const dirty=()=>JSON.stringify(data)!==last||get('frame').value==='';
async function request(path,value){
  const init=value?{method:'POST',body:new URLSearchParams({data:JSON.stringify(value)})}:{};
  const response=await fetch(path,{...init,headers:{accept:'application/json'},signal:AbortSignal.timeout(120000)});
  if(response.redirected||response.status===401)throw new Error('Sign in to Studio again.');
  const body=await response.json();
  if(!response.ok)throw new Error(body.error||'Check the scene.');
  return body;
}
async function run(work,report=show){
  if(busy)return;
  setDisabled(true);busy=true;
  try{await work();}catch(error){report(error.message);}
  finally{busy=false;setDisabled(false);}
}
function tables(){
  get('list').replaceChildren(...info.history.rows.map(row=>{
    const item=document.createElement('a');
    item.textContent='Scene '+row.version+' · Take control at frame '+row.frame;
    item.href=url(row.id);
    if(row.id===saved?.id)item.setAttribute('aria-current','page');
    return item;
  }));
  get('earlier').hidden=!info.history.before;
}
function addRows(choices){
  for(const row of choices.rows)for(const side of directions){
    const menu=path('take',side);
    if(![...menu.options].some(opt=>opt.value===row.id))menu.add(new Option('Take '+row.version+' · '+row.name,row.id));
  }
  get('older').hidden=!choices.before;
}
function refresh(){
  valid=false;
  try{
    readChoice(data,shot);
    if(!get('frame').validity.valid||!get('frame').value)throw new Error('Choose a whole frame from the shot.');
    valid=true;show('Try both choices before making a build.');
  }catch(error){show(error.message);}
  const frame=bounds(Math.round(data.frame)||0,0,shot.frames-1);
  get('scrub').value=frame;
  get('time').textContent=`${(frame/shot.fps).toFixed(2)} s · ${shot.fps} fps`;
  const first=art.get(info.opening);
  const endings=directions.map(side=>art.get(data[side].take)).filter(Boolean);
  const drawings=Object.assign({},first.drawings,...endings.map(e=>e.drawings));
  session.ready({first:shot,choice:data,drawings,endings:Object.fromEntries([...art].map(([id,entry])=>[id,entry.shot]))},frame);
  const missing=directions.some(side=>data[side].take&&!art.has(data[side].take));
  start.disabled=!valid||missing;
  get('save').disabled=!valid||missing||!!saved&&!dirty();
  get('save').textContent=saved?'Save new scene':'Save scene';
  get('version').textContent=(saved?'Scene '+saved.version:'New')+(dirty()?' · Edited':'');
  const ready=saved&&!dirty()&&valid&&!missing;
  const host=Object.keys(drawings).length>0&&!info.canPrint;
  get('delivery').hidden=!ready;
  get('download').hidden=host;
  get('renderer').hidden=!ready||!host;
  get('build-row').hidden=!ready||host||!!saved?.revision||!info.canBuild;
  get('canvas').hidden=get('release').hidden=!ready||!saved?.revision;
  if(ready){
    get('download').href=url(saved.id)+'/play.html';
    if(saved.revision){
      get('canvas').href=base+'/canvas?revision='+saved.revision;
      get('release').href=base+'#revision-'+saved.revision;
    }
    if(!get('label').value)get('label').value='Playable scene '+saved.version;
  }
}
async function load(id,replacing){
  if(!id||art.has(id))return;
  const entry=await request(desk+'/'+id+'/art');
  const retained=new Set([info.opening,...directions.filter(side=>side!==replacing).map(side=>data[side].take)]);
  const pictures=new Set();
  for(const [ref,other] of art)if(retained.has(ref)){
    for(const part of Object.values(other.drawings))if(part.image)pictures.add(part.image);
  }
  for(const version of imageRefs(entry.shot)){
    const key='picture-'+version;
    const cached=[...art.values()].find(other=>other.drawings[key]);
    entry.drawings[key]=cached?.drawings[key]??{image:await projectPlate(base,version)};
    pictures.add(entry.drawings[key].image);
    if([...pictures].reduce((sum,img)=>sum+img.width*img.height,0)>48000000)
      throw new Error('Choose smaller pictures or another ending to keep the scene under 48 megapixels.');
  }
  art.set(id,entry);
}
function change(control){
  const {key,path:side}=control.dataset;
  if(side){
    if(key==='take'){
      const id=control.value||null;
      return run(async()=>{
        try{await load(id,side);}catch(error){control.value=data[side].take??'';throw error;}
        data[side].take=id;
        const keep=[info.opening,data.left.take,data.right.take];
        for(const ref of art.keys())if(!keep.includes(ref))art.delete(ref);
        refresh();
      });
    }
    data[side][key]=control.value;
  }else{
    const name=control.dataset.pc;
    if(name==='scrub'){data.frame=Number(control.value);get('frame').value=data.frame;}
    else data[name]=name==='question'?control.value:control.value===''?null:Number(control.value);
  }
  refresh();
}
function wire(){
  for(const k of ['frame','actor','question','pace'])get(k).value=data[k];
  addRows(info.choices);tables();
  for(const control of controls)control.value=data[control.dataset.path][control.dataset.key]??'';
  for(const control of [...controls,...['scrub','frame','actor','question','pace'].map(get)]){
    control[control.tagName==='SELECT'?'onchange':'oninput']=()=>{progress('');change(control);};
  }
  get('pose').onclick=refresh;
  get('older').onclick=()=>run(async()=>{
    info.choices=await request(desk+'/history/'+info.choices.before);addRows(info.choices);
  });
  get('earlier').onclick=()=>run(async()=>{
    const history=await request(opening+'/play/history/'+info.history.before);
    info.history={rows:[...info.history.rows,...history.rows],before:history.before};tables();
  });
  get('save').onclick=()=>run(async()=>{
    const stamp=JSON.stringify(data);
    if(!pending||pending.stamp!==stamp)pending={stamp,id:crypto.randomUUID()};
    const previous=saved?.id??null;
    const result=await request(opening+'/play',{id:pending.id,previous,data});
    if(result.id!==pending.id||result.previous!==previous||result.opening!==info.opening||
      !Number.isSafeInteger(result.version)||result.version<=(saved?.version??0)||JSON.stringify(result.data)!==stamp)
      throw new Error('Could not confirm this save. Retry from this page.');
    saved=result;last=stamp;pending=null;
    history.replaceState(null,'',url(result.id));
    info.history.rows.unshift({...saved,frame:data.frame});
    get('label').value='';
    tables();refresh();show('Scene saved. Download it or create a private browser build below.');
  });
  get('build').onclick=()=>run(async()=>{
    if(!saved||dirty())return;
    progress('Building the two paths…');
    const {id}=await request(url(saved.id)+'/build',{label:get('label').value.trim()});
    if(!uuid(id))throw new Error('Check the build on the project page.');
    saved.revision=id;
    refresh();progress('Private build ready. Open it on Canvas to review both paths.');
  },progress);
  offerSettings(root,()=>[
    ...shotSettings(shot,bounds(Math.round(data.frame)||0,0,shot.frames-1)),
    ['Control',`Frame ${data.frame} after play or skip. ${data.pace} s per screen. Left and right exits, ${directions.filter(side=>data[side].take).length} filmed endings.`]
  ]);
  window.addEventListener('beforeunload',event=>{
    if(dirty()||busy){event.preventDefault();event.returnValue=true;}
  });
}
setDisabled(true);
try{
  await load(info.opening);
  for(const side of directions)await load(data[side].take);
  wire();refresh();
  get('controls').disabled=false;
}catch(error){
  show(error.message+' Reload this page to retry.');
  for(const el of root.querySelectorAll('button,input,select,textarea'))el.disabled=true;
}finally{setDisabled(false);}
