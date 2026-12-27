import {openingCuts,sceneFields} from './scene.mjs';
import {fps} from './rehearsal.mjs';

export const lookLimits={opening:sceneFields.opening[1],clue:sceneFields.clue[1],...openingCuts,fps};

// At least 3 seconds, allowing more time for a longer line. Count
// segmented words as well as graphemes for languages without spaces.
export function readingFrames(line){
  const units=[...new Intl.Segmenter('und',{granularity:'word'}).segment(line)].filter(s=>s.isWordLike).length;
  const letters=[...new Intl.Segmenter('und',{granularity:'grapheme'}).segment(line)].length;
  return Math.min(lookLimits.max,Math.max(3*fps,units*8,Math.ceil(letters*1.35)));
}

function clean(value,limit){
  return typeof value==='string'&&value.isWellFormed()&&value.length<=limit&&
    !/[\x00-\x08\x0b-\x1f\x7f]/u.test(value)&&/[\p{L}\p{N}\p{S}]/u.test(value);
}
export function planOpening({opening,clue,frames,look}){
  if(!clean(opening,lookLimits.opening)||!clean(clue,lookLimits.clue))
    throw new Error('Write a short line for each part of the opening.');
  if(!Number.isInteger(frames)||frames<lookLimits.min||frames>lookLimits.max)
    throw new Error('Choose a cut from half a second to 15 seconds.');
  if(!['coast','ink'].includes(look))throw new Error('Choose a backdrop.');
  return {opening:opening.trim(),clue:clue.trim(),cut:frames,end:frames+readingFrames(clue.trim()),look};
}

export function seconds(frame){
  return (frame/fps).toFixed(2).replace(/\.?0+$/u,'')+' s';
}

export function atFrame(plan,frame){
  const now=Math.min(plan.end-1,Math.max(0,Math.floor(frame)));
  const reveal=now>=plan.cut;
  return {frame:now,reveal,age:reveal?now-plan.cut:now,line:reveal?plan.clue:plan.opening};
}

export function playerTiming(plan,elapsed){
  const actual=Math.max(0,Math.round(elapsed*fps/1000));
  const fit=Math.max(lookLimits.min,Math.min(lookLimits.max,actual));
  const diff=actual-plan.cut;
  const note=diff===0?'Right on the film cut.':seconds(Math.abs(diff))+(diff<0?' sooner than the film.':' later than the film.');
  return {actual,fit,note:'You revealed it at '+seconds(actual)+'. '+note};
}
