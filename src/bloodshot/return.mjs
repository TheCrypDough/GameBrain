import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {editClock} from '../joins/timing.mjs';
import {numbered} from './project.mjs';

const check=(ok,message,status=400)=>{if(!ok)throw new StudioError(message,status);};
const digest=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
const sameRate='Keep the exported rate and size. To change formats, start with a new export.';
const unsupported='This return supports picture timing and order only. Keep the exported sources, shot IDs, tracks and effects. Keep a finished render for other changes.';

// A version marker lets us distinguish projects with identical generic
// source names. It is not an authorization token. Resolve everything from
// the current signed-in project and compare it to the measured original.
export function originMarker(stamp,rate,sound,captions){
  return 'studio_'+digest(['bloodshot-v1',stamp,rate,sound,captions]);
}

export function readReturn(raw,stamp){
  let doc;
  if(typeof raw==='string'&&Buffer.byteLength(raw)<=65536){
    try{doc=JSON.parse(raw);}catch{ /* handled below */ }
  }
  check(doc?.version===1&&['24','30'].includes(doc.rate)&&doc.markers&&Array.isArray(doc.clips)&&doc.clips.length<=41,
    'Choose an edited cut.json from a current Studio export, up to 64 KiB.');
  const rate=Number(doc.rate);
  for(const audio of [true,false])for(const captions of [true,false]){
    const marker=originMarker(stamp,rate,audio,captions);
    if(Object.hasOwn(doc.markers,marker)&&doc.markers[marker]===0)return {doc,rate,audio,captions,marker};
  }
  throw new StudioError('The source cut, frame rate or version marker does not match. Use a fresh export from this cut.',409);
}

function checkClip(clip,source,picture){
  const copy={...clip};
  // The CLI can omit default values when saving an edited project.
  for(const [key,value] of Object.entries({fade_in:0,fade_out:0,gain_db:0,fit:'contain'}))
    if(!Object.hasOwn(copy,key)&&source[key]===value)copy[key]=value;
  if(picture)for(const field of ['at','in','duration']){
    check(Number.isSafeInteger(copy[field])&&copy[field]>=0&&copy[field]<=108000,
      'Keep trims and positions in whole, nonnegative frames.');
    copy[field]=source[field];
  }
  check(isDeepStrictEqual(copy,source),unsupported);
}

export function compareReturn(doc,original,recipe,sources){
  const rate=Number(original.rate);
  check(doc.rate===original.rate&&isDeepStrictEqual(doc.size,original.size),sameRate);
  check(isDeepStrictEqual({...doc,clips:null},{...original,clips:null})&&doc.clips.length===original.clips.length,unsupported);
  const accepted=new Map(original.clips.map((clip,i)=>[clip.id,{clip,i}]));
  const after=[];
  for(const clip of doc.clips){
    const matched=accepted.get(clip?.id);
    check(matched,unsupported);
    accepted.delete(clip.id);
    const picture=matched.clip.track===0;
    checkClip(clip,matched.clip,picture);
    if(picture)after.push({clip,old:matched.clip,position:matched.i});
  }
  after.sort((a,b)=>a.clip.at-b.clip.at);
  // A pure reorder can move a fractional cut boundary by a frame. Keep
  // its millisecond trims only when the entire incoming picture clock is
  // exactly what Studio would write for that permutation.
  const reordered=editClock(after.map(item=>recipe.clips[item.position]),rate);
  const orderOnly=after.some(({position},i)=>position!==i)&&after.every(({clip,old},i)=>{
    const {first,until}=reordered.shots[i];
    return clip.in===old.in&&clip.at===first&&clip.duration===until-first;
  });
  let frames=0;
  const changes=[];
  const ms=frame=>Math.round(frame*1000/rate);
  const shots=after.map(({clip,old,position},i)=>{
    const row=recipe.clips[position],file=sources.get(row.version_id);
    check(clip.at===frames,'Close every picture gap or overlap before returning the cut.');
    check(clip.duration>0&&clip.in+clip.duration<=Math.min(file.frames,3600*rate),
      'Shot '+(position+1)+' needs a source trim within the original footage.');
    frames+=clip.duration;
    const moved=clip.at!==old.at||position!==i;
    const changed=clip.in!==old.in||clip.duration!==old.duration;
    const start_ms=changed&&!orderOnly?ms(clip.in):row.start_ms;
    const end_ms=changed&&!orderOnly?ms(clip.in+clip.duration):row.end_ms;
    check(end_ms-start_ms>=100,'Keep each shot at least a tenth of a second long for the cut editor.');
    if(moved||changed)changes.push({id:numbered('shot',position),position,to:i,
      before:{at:old.at,in:old.in,duration:old.duration},after:{at:clip.at,in:clip.in,duration:clip.duration}});
    return {...row,start_ms,end_ms};
  });
  check(changes.length,'This timing already matches the Studio cut.');
  const clock=editClock(shots,rate);
  check(clock.time<=1200000,'Keep the returned cut within twenty minutes.');
  check(clock.shots.every(({first,until},i)=>first===after[i].clip.at&&until-first===after[i].clip.duration),
    'This change shifts a frame at a fractional trim. Align the original trims to the export rate first.');
  return {shots,changes,frames,time:clock.time,rate,review:digest([original,changes])};
}
