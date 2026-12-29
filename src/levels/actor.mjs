import {StudioError} from '../studio-fields.mjs';
import {Worker} from 'node:worker_threads';

const slots=['idle','run','jump','fall'];

// Keep action IDs in the private take. Pack only the requested versions,
// in role order, regardless of the current state of the drawing desk.
export function readActor(p,genre,value,cels){
  if(value===null)return null;
  if(genre!=='scroll'||!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).length!==slots.length||!value.idle||
    !slots.every(slot=>Object.hasOwn(value,slot)&&
      (value[slot]===null||typeof value[slot]==='string'&&value[slot].length===36)))
    throw new StudioError('Choose a standing action first, then any movement actions.');
  for(const id of new Set(Object.values(value)))if(id!==null)cels.open(p,id);
  return Object.fromEntries(slots.map(slot=>[slot,value[slot]]));
}

export function castingOptions(store,p,actor){
  const {rows,before}=store.cels.page(p);
  for(const id of new Set(Object.values(actor??{}))){
    if(id&&!rows.some(row=>row.id===id))rows.push(store.cels.open(p,id));
  }
  return {actor,rows:rows.map(({name,id,version,frames,fps})=>({name,id,version,frames,fps})),before};
}

// CPU work is separate from the Studio writer. Bound both active workers
// and cached results. A hit still requires opening the exact project version.
const cache=new WeakMap();
let running=0;
async function render(clip){
  if(running>=4)throw new StudioError('Several drawings are being prepared. Try again shortly.',503);
  const failed=()=>new StudioError('Could not prepare this drawing. Try a shorter action.',409);
  running++;
  try{
    return await new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./actor-worker.mjs',import.meta.url),{workerData:clip,execArgv:[]});
      let result;
      const timer=setTimeout(()=>void worker.terminate(),8000);
      worker.once('message',msg=>{result=msg;});
      worker.once('error',()=>reject(failed()));
      worker.once('exit',status=>{
        clearTimeout(timer);
        if(status||!result)reject(failed());
        else if(result.issue)reject(new StudioError(result.issue,409));
        else resolve(result);
      });
    });
  }finally{running--;}
}

export async function spriteFor(store,p,id){
  const {clip}=store.cels.open(p,id);
  if(!cache.has(store))cache.set(store,new Map());
  const recent=cache.get(store);
  if(recent.has(id))return recent.get(id);
  const task=render(clip);
  if(recent.size>=8)recent.delete(recent.keys().next().value);
  recent.set(id,task);
  try{return await task;}
  catch(error){
    if(recent.get(id)===task)recent.delete(id);
    throw error;
  }
}

export async function previewArt(clips){
  const actions=[];
  for(const slot of slots)actions.push(await render(clips[slot]));
  return {actions,slots:{idle:0,run:1,jump:2,fall:3}};
}

export async function gameArt(store,p,actor){
  if(!actor)return null;
  const ids=[...new Set(Object.values(actor).filter(Boolean))],actions=[];
  for(const id of ids)actions.push(await spriteFor(store,p,id));
  return {actions,slots:Object.fromEntries(slots.map(k=>[k,ids.indexOf(actor[k])]))};
}
