import {lastTime} from './caption-text.mjs';
export {cueFileLimit,cueLimit,lastTime,readTrack,trackFile,firstTrack,validateTrack} from './caption-text.mjs';

export function seconds(value){
  const str=value.trim().replace(',','.');
  if(!/^(?:\d{1,6}(?:\.\d{0,3})?|\.\d{1,3})$/u.test(str))return NaN;
  return Math.round(Number(str)*1000);
}

export function nextCue(cues,text){
  const start=cues.at(-1)?.end??0;
  const duration=Math.min(12000,Math.max(2000,Math.ceil([...text].length/15)*1000));
  let n=cues.length+1;
  while(cues.some(c=>c.key==='cue_'+n))n++;
  return {key:'cue_'+n,start,end:Math.min(lastTime,start+duration),text};
}
export function cueAt(cues,ms){
  return cues.find(c=>c.start<=ms&&ms<c.end);
}
