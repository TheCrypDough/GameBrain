import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {maxStoryboardShots} from '../storyboard-store.mjs';
import {StudioError} from '../studio-fields.mjs';

export const limit=64*1024;
const id=/^[a-z][a-z0-9_]{1,47}$/u;
const malformed=()=>new StudioError('Choose a UTF-8 Director sequence with approved shot directions and no extra fields.');
function exact(record,fields){
  if(!record||typeof record!=='object'||Array.isArray(record)||Object.keys(record).length!==fields.length||
    !fields.every(k=>Object.hasOwn(record,k)))throw malformed();
}
function identity(s){
  if(typeof s!=='string'||!id.test(s))throw malformed();
}
function cue(value,max,optional=false){
  if(typeof value!=='string'||!value.isWellFormed()||value.length>max||(!optional&&!value.trim())||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(value))throw malformed();
}
const millis=f=>Math.round(f*1000/24);

// The digest covers the original file, including whitespace and line endings.
// Decode only after bounding the bytes. No path, media ID or script is read.
export function readSequence(bytes){
  if(!(bytes instanceof Uint8Array))throw malformed();
  if(bytes.length>limit)throw new StudioError('Choose a Director sequence up to 64 KiB.',413);
  let seq,text;
  try{
    text=new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(bytes);
    if(text.includes('\r'))throw malformed();
    seq=JSON.parse(text);
  }catch{throw malformed()}
  exact(seq,['schema','project','sequence','revision','fps','format','placements']);
  exact(seq.fps,['numerator','denominator']);
  if(seq.schema!=='director.sequence/1'||!['16:9','9:16'].includes(seq.format)||
    seq.fps.numerator!==24||seq.fps.denominator!==1)throw new StudioError('Choose a 24 fps Director sequence in 16:9 or 9:16.');
  for(const token of [seq.project,seq.sequence,seq.revision])identity(token);
  if(!Array.isArray(seq.placements)||!seq.placements.length||seq.placements.length>maxStoryboardShots)
    throw new StudioError('Select and approve a sequence of 1–12 shots in Director first.');
  // JSON.parse keeps the last of repeated keys. Counting the member tokens
  // catches duplicates, including escaped spellings, in this fixed shape.
  const keys=[...text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/gu)].filter(m=>m[1]).length;
  if(keys!==9+seq.placements.length*6)throw malformed();
  let frames=0;
  const seen=new Set();
  const shots=seq.placements.map(item=>{
    exact(item,['placement','shot','frames','title','picture','sound']);
    identity(item.placement);
    identity(item.shot);
    if(seen.has(item.placement)||!Number.isSafeInteger(item.frames)||item.frames<1||item.frames>1440)throw malformed();
    seen.add(item.placement);
    cue(item.title,80);
    cue(item.picture,380);
    cue(item.sound,240,true);
    const start=frames;
    frames+=item.frames;
    return {...item,start,end:frames,startMs:millis(start),endMs:millis(frames)};
  });
  return {seq,shots,frames,sha256:createHash('sha256').update(bytes).digest('hex')};
}

export function locateNote(source,{sha256,revision,placement,shot,offset}){
  const item=source.shots.find(s=>s.placement===placement);
  if(source.sha256!==sha256||revision!==source.seq.revision||!item||item.shot!==shot||
    !Number.isSafeInteger(offset)||offset<0||offset>=item.frames)
    throw new StudioError('Open the original sequence and choose a frame inside that shot.',409);
  return item.start+offset;
}

export async function practice(revision){
  const file=await readFile(new URL('../../fixtures/film/director/sequence.json',import.meta.url));
  if(revision==='r04')return file;
  if(revision!=='r05')throw new StudioError('Choose the original or reordered example.');
  const seq=JSON.parse(file);
  seq.revision='r05';
  seq.placements.unshift(seq.placements.pop());
  return Buffer.from(JSON.stringify(seq,null,2)+'\n');
}
