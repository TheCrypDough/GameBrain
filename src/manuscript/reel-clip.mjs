import {extname} from 'node:path';
import {StudioError} from '../studio-fields.mjs';

const slots=[1,2,3];
export const clipFields=['from','sound','cue','at','level'].flatMap(field=>slots.map(n=>field+n));
const invalid=()=>{throw new StudioError('Choose a pinned clip, a whole start frame and whether to keep its sound.')};
const wrongCue=()=>{throw new StudioError('Choose a pinned WAV or MP3, a whole frame inside this shot and a level from 1 to 100.')};
function picture(fields,n){
  const value=fields['still'+n],from=fields['from'+n],sound=fields['sound'+n];
  if(!value.startsWith('clip:')){
    if(from!==undefined||sound!==undefined)invalid();
    return value;
  }
  if(from!==undefined&&!/^(0|[1-9]\d{0,5})$/u.test(from)||sound!==undefined&&sound!=='on')invalid();
  return {clip:value.slice(5),from:Number(from??0),sound:sound==='on'};
}

export function readChoices(fields){
  return slots.map(n=>{
    const selected=picture(fields,n);
    const id=fields['cue'+n],at=fields['at'+n],level=fields['level'+n];
    if(!id||id==='none'){
      if(at!==undefined||level!==undefined)wrongCue();
      return selected;
    }
    if(!/^(?:0|[1-9]\d{0,3})$/u.test(at??'')||!/^(?:[1-9]\d?|100)$/u.test(level??''))wrongCue();
    return {picture:selected,effect:{id,at:Number(at),level:Number(level)}};
  });
}

// Keep silent and clip-only boards byte compatible. The wrapper appears
// only when this shot uses a separately pinned sound.
export function effectPlan(choice,frames,sources){
  if(!choice||typeof choice!=='object'||!Object.hasOwn(choice,'effect'))return;
  const effect=choice.effect;
  if(Object.keys(choice).length!==2||!Object.hasOwn(choice,'picture')||
    !effect||typeof effect!=='object'||Object.keys(effect).length!==3)wrongCue();
  const {id,at,level}=effect;
  if(typeof id!=='string'||!Number.isInteger(at)||at<0||at>=frames||
    !Number.isInteger(level)||level<1||level>100)wrongCue();
  const row=sources.find(s=>s.version_id===id);
  if(!row)throw new StudioError('Pin this sound to the project again, or choose another sound.',409);
  return {id,sha256:row.sha256,size:row.size,container:extname(row.filename).toLowerCase().slice(1),at,level};
}

export function audioChoices(rows){
  return rows.filter(row=>row.size>0&&row.size<=32*1024*1024&&['.wav','.mp3'].includes(extname(row.filename).toLowerCase()));
}

export function clipPlan(choice,p,library){
  const {clip:id,from,sound}=choice;
  if(Object.keys(choice).length!==3||!['clip','from','sound'].every(key=>Object.hasOwn(choice,key))||
    typeof id!=='string'||!Number.isInteger(from)||from<0||from>999999||typeof sound!=='boolean')invalid();
  const {filename,sha256,size}=library.videoSource(p,id);
  const extension=extname(filename).toLowerCase();
  if(!['.mp4','.webm'].includes(extension))invalid();
  return {id,sha256,size,container:extension==='.mp4'?'mov':'matroska',from,sound};
}
