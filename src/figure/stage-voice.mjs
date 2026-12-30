import {speechShapes} from './speech-shapes.mjs';
import {validBeat,performing} from './stage-acting.mjs';
import {mixCues} from './stage-cues.mjs';
// Both playback and printing use the scene clock. A camera cut never
// restarts a line. The first sample of frame n is exactly n * 2000.
export const sampleRate=48000,perFrame=2000,sourceFrames=1440,markLimit=48;
export const lineLimit=4;
export const speakerSlots=side=>Array.from({length:lineLimit},(_,i)=>i?side+(i+1):side);
const slots=['a','b'].flatMap(speakerSlots);
const valid=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const shape=(obj,fields)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  fields.length===Object.keys(obj).length&&fields.every(f=>Object.hasOwn(obj,f));

export function voiceFor(version,at=0){
  return {version,at,trim:0,length:0,volume:90,advance:0,amount:85,keys:[]};
}
export function readVoices(sound,pair){
  const used=slots.filter(slot=>sound&&Object.hasOwn(sound,slot));
  if(!used.length||!shape(sound,used)||used.some(slot=>slot[0]==='b'&&!pair))throw Error('Add the performer first or remove their line.');
  for(const side of ['a','b']){
    const part=speakerSlots(side).filter(slot=>used.includes(slot));
    if(part.some((slot,i)=>slot!==speakerSlots(side)[i]))throw Error('Keep consecutive line numbers for each performer.');
  }
  const result={};
  for(const slot of used){
    const v=sound[slot];
    const keys=Object.keys(voiceFor(''));
    if(v?.speech===true)keys.push('speech');
    if(v?.beat&&validBeat(v.beat)&&(pair||!performing(v.beat,'listener')))keys.push('beat');
    if(!shape(v,keys)||typeof v.version!=='string'||
       !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(v.version)||
       !valid(v.at,0,575)||!valid(v.trim,0,sourceFrames-1)||!valid(v.length,0,576)||
       !valid(v.volume,0,150)||!valid(v.advance,-12,12)||!valid(v.amount,0,150)||
       !Array.isArray(v.keys)||v.keys.length>markLimit)throw Error('Check the voice, timing and mouth settings.');
    let previous=-1;
    for(const k of v.keys){
      if(!Array.isArray(k)||k.length!==3||!valid(k[0],previous+1,sourceFrames-1)||
        !valid(k[1],0,100)||!valid(k[2],60,115))throw Error('Use one mouth shape per frame of the recording.');
      previous=k[0];
    }
    result[slot]=structuredClone(v);
  }
  return result;
}
// Keep the first mark as the line under direction. The other slots
// stay contiguous when a line is removed. Removing a performer clears
// their whole part, including replies recorded later in the scene.
export function removeLine(plan,slot){
  const {sound}=plan;
  if(!sound?.[slot])return;
  const keys=speakerSlots(slot[0]);
  for(let i=keys.indexOf(slot);i>=0&&i<keys.length;i++){
    if(sound[keys[i+1]])sound[keys[i]]=sound[keys[i+1]];
    else{delete sound[keys[i]];break;}
  }
  if(!sound.a||!sound.b)delete plan.balance;
  if(!Object.keys(sound).length)delete plan.sound;
}
export function detach(plan,side){
  if(!plan.sound)return;
  for(const key of speakerSlots(side))delete plan.sound[key];
  for(const v of Object.values(plan.sound)){
    if(!v.beat)continue;
    delete v.beat.listenerFace;
    if(!performing(v.beat,'speaker'))delete v.beat;
    else v.beat.listener='none';
  }
  delete plan.balance;
  if(!Object.keys(plan.sound).length)delete plan.sound;
}

// Estimate openness from energy, with short attack and release. It is
// independent of the mix level. Editors can replace any single shape.
export function analyze(pcm,articulation){
  const count=Math.ceil(pcm.length/perFrame),levels=[],peaks=[];
  for(let n=0;n<count;n++){
    let sum=0,peak=0;
    const until=Math.min(pcm.length,(n+1)*perFrame);
    for(let i=n*perFrame;i<until;i++){
      const v=pcm[i]/32768;
      sum+=v*v;
      peak=Math.max(peak,Math.abs(v));
    }
    levels.push(Math.sqrt(sum/perFrame));
    peaks.push(peak);
  }
  const ranked=levels.slice().sort((a,b)=>b-a);
  const scale=Math.max(.01,(ranked[0]||0)*.38,ranked[Math.floor(count*.05)]||0);
  const raw=levels.map(r=>Math.min(1,Math.max(0,(r-.001)/scale-.034)**.66));
  const open=raw.map((v,i)=>Math.round(100*Math.max(v,(raw[i+1]||0)*.42,(raw[i-1]||0)*.34)));
  if(!articulation)return {count,open,peaks,pcm};
  const speech=speechShapes(open.slice(0,articulation.length),articulation);
  return {count,open,peaks,pcm,speech,articulation};
}
// Both film and quest performances use 2,000 samples per picture. A
// stereo line can be panned or have opposed channels, so measure the
// stronger signal at each sample instead of cancelling it to mono.
// Call only after verifying the fixed stereo PCM header and duration.
export function stereoGaps(bytes){
  const samples=new Int16Array((bytes.byteLength-44)/4);
  for(let n=0;n<samples.length;n++){
    const offset=44+4*n;
    const a=bytes.getInt16(offset,true),b=bytes.getInt16(offset+2,true);
    samples[n]=Math.abs(a)>Math.abs(b)?a:b;
  }
  return analyze(samples).open;
}
// Keep the small remainder when a selection starts between two frames.
// Only timings that overlap the selected audio are available for recutting.
export function speechWindow(marks,start=0,count){
  if(!marks)return;
  const from=Math.floor(start/perFrame);
  const end=count===undefined?marks.length:Math.ceil((start+count)/perFrame);
  const part=marks.slice(from,end);
  if(part)return {marks:part,offset:start%perFrame};
}
export function frameMarks(window,start=0,count){
  if(!window)return;
  const {marks,offset}=window;
  const first=offset+start;
  if(count===undefined)return marks.slice(Math.round(first/perFrame))||undefined;
  // Sample the centre of each full or partial picture, never an adjacent word.
  let result='';
  for(let i=0;i<count;i+=perFrame){
    const index=Math.floor((first+i+Math.min(perFrame,count-i)/2)/perFrame);
    if(index>=marks.length)break;
    result+=marks[index];
  }
  return result||undefined;
}
// Only numeric motion is packaged with a game. After the last trusted
// cue the original amplitude curve takes over, including for long reads.
export function lineMotion(bytes,window,start=0){
  const opening=stereoGaps(bytes);
  const marks=frameMarks(window,start,(bytes.byteLength-44)/4);
  if(!marks)return {opening};
  const speech=speechShapes(opening.slice(0,marks.length),marks);
  opening.splice(0,speech.opening.length,...speech.opening);
  return {opening,width:speech.width};
}
export function lengthOf(v,take){
  return Math.max(0,Math.min(576,v.length||576,take.count-v.trim));
}
export function sourceFrame(v,take,n){
  const local=n-v.at+v.advance;
  return local<0||local>=lengthOf(v,take)?-1:v.trim+local;
}
export function shapeAt(v,take,n){
  const i=sourceFrame(v,take,n);
  if(i===-1)return [0,100];
  const k=v.keys.find(([at])=>at===i);
  if(k)return k.slice(1);
  const timed=v.speech&&take.speech&&i<take.speech.opening.length;
  const open=timed?take.speech.opening[i]:take.open[i];
  const width=timed?take.speech.width[i]:100;
  return [Math.min(100,Math.round(open*v.amount/100)),
    Math.min(115,Math.max(60,Math.round(100+(width-100)*v.amount/100)))];
}

export function speechJumps(v,take,frames,current){
  const jumps={};
  if(!v.speech||!take?.speech)return jumps;
  const start=Math.max(0,v.at-v.advance);
  const end=Math.min(frames,v.at-v.advance+lengthOf(v,take));
  let prior;
  for(let n=start;n<end;n++){
    const symbol=take.articulation[sourceFrame(v,take,n)];
    const key=symbol==='p'?'closed':symbol==='u'||symbol==='o'?'round':symbol==='e'?'wide':null;
    if(key&&key!==prior&&(jumps[key]===undefined||jumps[key]<=current&&n>current))jumps[key]=n;
    prior=key;
  }
  return jumps;
}
export function placeKey(v,at,open,width){
  v.keys=v.keys.filter(([i])=>i!==at);
  if(open!==null)v.keys.push([at,open,width]);
  v.keys.sort((x,y)=>x[0]-y[0]);
}

// These signal landmarks are estimates, never words or phonemes. Honor
// trims, the scene ending, muting and shared sources for the two actors.
export function listeningPoints(plan,sources,frames){
  const points={},occupied=new Set();
  for(const slot of ['a','b']){
    const v=plan.sound?.[slot],take=sources.get(v?.version);
    if(!v?.volume||!take)continue;
    const count=Math.min(lengthOf(v,take),frames-v.at);
    if(count<=0)continue;
    const name=slot.toUpperCase();
    const values=take.peaks.slice(v.trim,v.trim+count);
    const peak=Math.max(...values);
    if(peak<.005)continue;
    const gate=Math.max(.005,.06*peak);
    let strongest=-1,maximum=0;
    for(let i=0;i<count;i++){
      const level=values[i];
      if(level<gate)continue;
      const n=v.at+i;
      if(level>maximum){maximum=level;strongest=n;}
      points[name+' enters']??=n;
      points[name+' ends']=n;
      if(occupied.has(n))points.Overlap??=n;
      occupied.add(n);
    }
    if(strongest>=0)points[name+' peak']=strongest;
  }
  return points;
}

// In a two-person exchange, lower the other voice only while the
// selected voice is audible. Use a gentle attack and a slower release.
function overlap(sound,sources,frames,balance){
  const active=new Uint8Array(frames);
  for(const key of speakerSlots(balance)){
    const v=sound[key];
    if(!v?.volume)continue;
    const t=sources.get(v.version);
    if(!t)continue;
    const count=Math.min(lengthOf(v,t),frames-v.at);
    for(let i=0;i<count;i++)if(t.peaks[v.trim+i]*v.volume>1)active[v.at+i]=1;
  }
  const curve=new Float32Array(frames*perFrame);
  let gain=1;
  for(let n=0;n<frames;n++){
    const target=active[n] ? .5 : 1;
    for(let s=n*perFrame;s<(n+1)*perFrame;s++){
      gain+=(target-gain)*(active[n] ? .002 : .00025);
      curve[s]=gain;
    }
  }
  return curve;
}

// A performer has one face. At a self-overlap the later entrance
// takes over until its end. The focus line wins an exact tie.
// Sound remains audible on both clips so the author can trim the overlap.
function performance(lines,sources,frames){
  return Array.from({length:frames},(_,n)=>{
    for(const v of lines){
      const t=sources.get(v.version);
      if(sourceFrame(v,t,n)!==-1)return shapeAt(v,t,n);
    }
    return [0,100];
  });
}
export function voiceMix(sound={},sources,frames,balance,cues){
  const curve=balance&&overlap(sound,sources,frames,balance);
  const mix=new Float32Array(frames*perFrame),mouths={};
  for(const [slot,v] of Object.entries(sound)){
    const t=sources.get(v.version);
    if(!t||!lengthOf(v,t))throw Error('Choose a start inside the recording.');
    if(v.speech&&!t.speech)throw Error('Mouth timing is unavailable for this take. Check the recording or use volume.');
    const start=v.at*perFrame,trim=v.trim*perFrame;
    const count=Math.min(lengthOf(v,t)*perFrame,mix.length-start,t.pcm.length-trim);
    for(let i=0;i<count;i++){
      const ramp=Math.min(1,i/160,(count-i-1)/160);
      const scale=curve&&slot[0]!==balance?curve[start+i]:1;
      mix[start+i]+=t.pcm[trim+i]*v.volume/100*ramp*scale;
    }
  }
  for(const side of ['a','b']){
    const part=speakerSlots(side).map(key=>sound[key]).filter(Boolean).sort((a,b)=>b.at-a.at);
    if(part.length)mouths[side]=performance(part,sources,frames);
  }
  if(cues)mixCues(mix,cues,sources,perFrame);
  let peak=0;
  for(const s of mix)peak=Math.max(peak,Math.abs(s));
  const gain=Math.min(1,32112/(peak||1));
  return {mouths,pcm:Int16Array.from(mix,v=>Math.round(v*gain)),gain};
}
