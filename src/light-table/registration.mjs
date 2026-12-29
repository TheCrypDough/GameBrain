import {positivePitch} from '../workspace/screen.mjs';
import {readMiniature} from './role.mjs';

// A move and its reverse are both valid in one shot. Only call out a
// mismatch when the brief names a single, unambiguous screen direction.
export function direction(brief){
  const text=positivePitch(brief??'').replace(/[-–—]+/gu,' ');
  const right=/\bleft\s+to\s+right\b/iu.test(text);
  const left=/\bright\s+to\s+left\b/iu.test(text);
  return right===left?'':right?'left to right':'right to left';
}
export function frameGuide({poses,fps,frames}){
  let start=0;
  const exposures=poses.map(({note,hold})=>{
    const first=start;
    start+=hold;
    return {action:note,first,last:start-1};
  });
  return {fps,first:0,last:frames-1,exposures};
}

// Calculate only from text already approved for this receiver. An unrelated
// exposure sheet or an absent connection must never reveal a different draft.
export function cameraGuide(read,name){
  const sent=read?.filter(row=>row.author===name&&row.label==='Exposure sheet');
  if(sent?.length!==1)return;
  try{return frameGuide(readMiniature(sent[0].proposal))}catch{return}
}
export function reviewMove(brief,take,crew){
  const travel=direction(brief),notes=[];
  for(const seat of crew){
    if(!['Animation','Camera'].includes(seat.label))continue;
    const words=positivePitch(seat.fields.map(f=>f.value).join('. '));
    const reverse=travel==='left to right'?'left':'right';
    const opposite=travel&&new RegExp('\\b(?:mov(?:e|es|ing)|travels?|rolls?|flies|jumps?|heads?)\\s+(?:to (?:the )?)?'+
      reverse+'(?:ward|wards)?\\b(?![- ]+to[- ])','iu').test(words);
    if(travel&&(opposite||direction(words)&&direction(words)!==travel))
      notes.push(`Check ${seat.label} against the requested move from ${travel}.`);
    if(seat.label!=='Camera')continue;
    const end=take.frames-1;
    const keys=[...words.matchAll(/\b(start|first|begin|end|last|final)(?:s|ing)?(?:\s+pose)?\s*(?:(?:at|on)\s+|\()?frame\s*#?\s*(\d+)\b/giu)];
    const shifted=keys.some(([,name,value])=>Number(value)!==(/^(?:start|first|begin)$/iu.test(name)?0:end));
    if(shifted||[...words.matchAll(/\bframe\s*#?\s*(\d+)\b/giu)].some(m=>Number(m[1])>end))
      notes.push(`Check the camera keys. This take covers frames 0–${end}. Holds are durations.`);
  }
  return {travel,notes};
}
