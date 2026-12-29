import {pack,unpack,maxFile} from '../light-table/file.mjs';
import {ensure} from '../light-table/sequence.mjs';
import {initial,sheets,verify} from './sheets.mjs';

const magic='GameBrain Motion Artwork 1\n',headerLimit=8192;
export const maxShot=maxFile+magic.length+4+headerLimit;
const invalid='Open a complete editable shot from GameBrain Motion.';

export function trackNames(key){
  const named=key==='claytake'?Array.from({length:sheets.claytake.fields.find(f=>f.name==='poses').max},
    (_,i)=>'Pose '+(i+1)):verify(key,initial(key)).phases.map(p=>p.name);
  return ['shot','background',...named];
}

// Exposures, not elapsed seconds, choose the pictures. A named sequence
// overrides the whole-shot strip only inside that phase. Both versions
// sample the same originals and keep the first and last pose anchored.
export function sampleArt(art,trial,cell){
  const phase=trial.phases[cell.phase].name;
  const track=art.tracks.has(phase)?phase:'shot';
  const poses=art.tracks.get(track);
  if(!poses)return null;
  const i=track==='shot'?trial.cells.indexOf(cell):cell.index;
  const count=track==='shot'?trial.cells.length:cell.count;
  const index=count<=1?0:Math.round(i*(poses.length-1)/(count-1));
  return {track,index,pose:poses[index]};
}

export const artwork=()=>({tracks:new Map(),fit:'contain'});
export function allArt(art){
  return Array.from(art.tracks.values()).flat();
}

// Keep layered artwork separate from the text-only .gbmotion exchange.
// The inner picture pack reuses Light Table's bounded raster format,
// including image positions. No local names or project references.
function alternateTiming(key,value){
  if(value===undefined)return;
  ensure(value&&Object.keys(value).sort().join(' ')==='other side'&&['A','B'].includes(value.side),invalid);
  return {side:value.side,other:verify(key,value.other).settings};
}

export function packShot(key,values,art,alternate){
  const {settings}=verify(key,values);
  const items=allArt(art);
  const tracks=Array.from(art.tracks,([name,rows])=>[name,rows.length]);
  validateTracks(key,tracks,items.length);
  const bytes=new TextEncoder().encode(JSON.stringify({key,settings,tracks,alternate:alternateTiming(key,alternate)}));
  ensure(bytes.length<=headerLimit,invalid);
  const length=new DataView(new ArrayBuffer(4));
  length.setUint32(0,bytes.length);
  const rows=items.map(({x,y,zoom},source)=>({source,x,y,zoom,hold:1}));
  const bundle=pack({plan:{fps:settings.fps,screen:settings.screen,fit:art.fit,rows},pictures:items.map(r=>r.picture)});
  return new Blob([magic,length,bytes,bundle],{type:'application/octet-stream'});
}

function validateTracks(key,tracks,count){
  const available=new Set(trackNames(key));
  ensure(Array.isArray(tracks)&&tracks.length>0&&tracks.length<=available.size,invalid);
  let n=0;
  for(const spec of tracks){
    ensure(Array.isArray(spec)&&spec.length===2&&available.delete(spec[0])&&
      Number.isInteger(spec[1])&&spec[1]>0&&(spec[0]!=='background'||spec[1]===1),invalid);
    n+=spec[1];
  }
  ensure(n===count,invalid);
}

export async function readShot(file,key){
  ensure(file.size<=maxShot&&file.size>magic.length+4,invalid);
  const start=await file.slice(0,magic.length+4).arrayBuffer();
  ensure(new TextDecoder().decode(start.slice(0,-4))===magic,invalid);
  const length=new DataView(start).getUint32(magic.length),offset=start.byteLength+length;
  ensure(length<=headerLimit&&offset<file.size,invalid);
  let head;
  try{head=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(start.byteLength,offset).arrayBuffer()));}
  catch{throw new Error(invalid);}
  ensure(head&&typeof head.key==='string'&&Object.hasOwn(sheets,head.key)&&
    ['key settings tracks','alternate key settings tracks'].includes(Object.keys(head).sort().join(' ')),invalid);
  if(head.key!==key)throw new Error('Open “'+sheets[head.key].title+'” for this shot.');
  const {settings}=verify(key,head.settings);
  const {plan,pictures}=await unpack(file.slice(offset));
  validateTracks(key,head.tracks,pictures.length);
  ensure(plan.screen===settings.screen&&plan.fps===settings.fps&&plan.rows.length===pictures.length&&
    plan.rows.every((row,i)=>row.source===i&&row.hold===1),invalid);
  return {settings,tracks:head.tracks,plan,pictures,alternate:alternateTiming(key,head.alternate)};
}
