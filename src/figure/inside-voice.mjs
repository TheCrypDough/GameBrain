import {analyze,sampleRate,voiceFor,voiceMix} from './stage-voice.mjs';
import {revisionId} from './branch-rules.mjs';

export const cueNames={greeting:'First meeting',choice:'Player’s promise',fallback:'If pressed',return:'On returning'};
export const cueKeys=Object.keys(cueNames);
const cues={talk:'greeting','talk-kept':'return',choice:'choice',refusal:'fallback','refusal-kept':'fallback'};
export const cueFor=row=>cues[row];

// A performance belongs to a line, a speaker and the performer in a
// particular scene. Changing an exit or a reaction does not recast it.
export function linePin(play,key,version){
  const {talk,slot}=play;
  if(!talk||!cueKeys.includes(key)||!revisionId(version))throw Error('Choose a recording for this conversation.');
  return {version,slot:key==='choice'?slot:slot==='a'?'b':'a',speaker:key==='choice'?'You':talk.name,line:talk[key]};
}
export function sameLine(play,key,pin){
  if(!pin||!play?.talk)return false;
  const current=linePin(play,key,pin.version);
  return Object.keys(current).every(field=>pin[field]===current[field]);
}
export function readLines(play,raw){
  if(raw===undefined)return;
  const found=cueKeys.filter(key=>raw&&Object.hasOwn(raw,key));
  if(!found.length||Array.isArray(raw)||found.length!==Object.keys(raw).length)
    throw Error('Review the four conversation recordings.');
  return Object.fromEntries(found.map(key=>{
    const pin=raw[key];
    if(!sameLine(play,key,pin)||Object.keys(pin).length!==4)
      throw Error('Choose a recording again for the current words and speaker in “'+cueNames[key]+'”.');
    return [key,linePin(play,key,pin.version)];
  }));
}

// Use the same gain, short edge fades and 24 fps speech poses as the
// film. Refuse a long take rather than exporting a truncated sentence.
export function spokenPart(pcm,articulation){
  if(!pcm.length||pcm.length>24*sampleRate)throw Error('Use one spoken line up to 24 seconds long.');
  const take=analyze(pcm,articulation);
  const voice={...voiceFor('take'),speech:!!take.speech};
  const mix=voiceMix({a:voice},new Map([['take',take]]),take.count);
  return {pcm:mix.pcm,mouths:mix.mouths.a};
}
