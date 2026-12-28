import {lastTick} from './replay.mjs';

export const clipFormats={wide:['Wide · 16:9',1280,720],portrait:['Vertical split · 9:16',720,1280]};
export const clipSpeeds={normal:['Real time',2],half:['Half speed',1],quarter:['Quarter speed',.5]};
export const holds={0:'No hold',6:'0.2 seconds',15:'0.5 seconds',30:'1 second'};
export const overlays={clean:'Picture only',match:'Show game meters',timing:'Explain the play'};
export const effects={arena:'Arena effects',soft:'Soft effects',none:'Silent'};
export const clipRate=30;
export const maxFrames=32*clipRate;

export function defaultClip(last,beat=0){
  return {first:0,beat,last,speed:'normal',freeze:0,format:'wide',overlay:'clean',sound:'arena'};
}
function valid(value,index){return typeof value==='string'&&Object.hasOwn(index,value);}
export function readClip(x,limit){
  if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==8||
     ![x.first,x.beat,x.last,x.freeze,limit].every(Number.isSafeInteger)||
     x.first<0||x.beat<x.first||x.last<x.beat||x.last>limit||limit>lastTick||
     !Object.hasOwn(holds,x.freeze)||!valid(x.format,clipFormats)||!valid(x.overlay,overlays)||
     !valid(x.sound,effects)||!valid(x.speed,clipSpeeds))throw new Error('Keep the highlight between the first and last ticks.');
  const {first,beat,last,speed,freeze,format,overlay,sound}=x;
  return {first,beat,last,speed,freeze,format,overlay,sound};
}

// Source time is 60 ticks/s. Split at the chosen beat so even an odd
// highlight between two regular 30 fps samples survives the conversion.
export function clipTime(clip){
  const {first,beat,last,speed,freeze,format}=clip;
  const stride=clipSpeeds[speed][1];
  const [,width,height]=clipFormats[format];
  const keyFrame=Math.ceil((beat-first)/stride);
  const end=keyFrame+freeze+Math.ceil((last-beat)/stride);
  const frames=Math.max(3,end+1);
  return {fps:clipRate,width,height,frames,stride,keyFrame,over:frames>maxFrames};
}
export function tickAt(clip,frame){
  const {first,beat,last,freeze}=clip;
  const {keyFrame,stride}=clipTime(clip);
  if(frame<keyFrame)return Math.max(first,beat-Math.ceil((keyFrame-frame)*stride));
  return Math.min(last,beat+Math.floor(Math.max(0,frame-keyFrame-freeze)*stride));
}
export function frameAt(clip,tick){
  const {keyFrame,stride,frames}=clipTime(clip);
  if(tick<=clip.first)return 0;
  if(tick===clip.beat)return keyFrame;
  if(tick<=clip.beat)return Math.max(0,keyFrame-Math.ceil((clip.beat-tick)/stride));
  return Math.min(frames-1,keyFrame+clip.freeze+Math.ceil((tick-clip.beat)/stride));
}
export function focusMoment(run,tick){
  const {opening,turn}=run.frames[tick];
  const next=run.frames.find(frame=>frame.turn===turn+1);
  return {first:opening,beat:tick,last:next?next.total-1:run.last};
}
