import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {fps,begin,tick,readScene,endFrame} from './rehearsal.mjs';
import {storyChecks} from './scene.mjs';
import {playNotes,shoreSound} from './sound.mjs';

const rate=48000;
const frameSamples=rate/fps;
export const millis=frame=>Math.round(frame*1000/fps);

export function filmPlan(scene,location){
  if(storyChecks(scene).blocks.length)throw new StudioError('Resolve the route checks before making a film.');
  const {style,film:branch,reveal,handoff,reaction,payoff}=scene;
  const frames=endFrame(scene);
  if(!Number.isSafeInteger(frames)||frames>2160||frames<36)throw new StudioError('Check the length of this take.');
  const ends=[reveal,handoff,handoff+reaction,frames];
  const shots=ends.map((end,i)=>{
    const start=ends[i-1]||0;
    if(!Number.isInteger(end)||end<=start)throw new StudioError('Check the shot boundaries.');
    const {stage,line,clue}=readScene(scene,tick(scene,begin(scene,'film'),start));
    return {stage,start,end,line,clue};
  });
  const canPlace=shots.every(s=>millis(s.end)-millis(s.start)>=100);
  // The render process needs audience text and the filmed choice only.
  return {version:1,style,branch,reveal,handoff,reaction,payoff,frames,fps,shots,canPlace,
    ...(location&&{set:location.set})};
}
// Preserve each local camera and cue clock. The combined frame numbers
// describe the same cuts for both a linear render and a branching one.
export function sequencePlan(segments){
  const shots=[];
  let frames=0;
  for(const segment of segments){
    shots.push(...segment.shots.map(s=>({...s,start:frames+s.start,end:frames+s.end})));
    frames+=segment.frames;
  }
  const branch=segments.map(s=>s.branch).join('-');
  return {version:1,branch,fps:24,frames,segments,shots};
}
export const filmStamp=plan=>createHash('sha256').update(JSON.stringify(plan)).digest('hex');

// Only retain the fixed report written by the local renderer. Verify the
// exact shot sequence again while holding the Studio write transaction.
const reportKeys=['version','status','closed','elapsed','runtime','budget','stamp','frames','fps','branch','bytes'];
export function verifiedFilm(plan,bytes,report){
  return !!report&&typeof report==='object'&&!Array.isArray(report)&&
    Object.keys(report).length===reportKeys.length&&reportKeys.every(key=>Object.hasOwn(report,key))&&
    report.version===1&&report.status==='verified'&&report.closed===true&&report.stamp===filmStamp(plan)&&
    report.frames===plan.frames&&report.fps===plan.fps&&report.branch===plan.branch&&report.bytes===bytes&&
    Number.isSafeInteger(report.elapsed)&&report.elapsed>=1&&Number.isSafeInteger(report.budget)&&report.budget>=1&&
    typeof report.runtime==='string'&&/^Chromium [\d.]{1,28}$/u.test(report.runtime);
}

const stamp=n=>new Date(millis(n)).toISOString().slice(11,23);
const caption=value=>value.replace(/\s+/gu,' ').trim().replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function filmCaptions(plan){
  return 'WEBVTT\n\n'+plan.shots.map((s,i)=>`${i+1}\n${stamp(s.start)} --> ${stamp(s.end)}\n`+
    [s.line,s.clue].filter(Boolean).map(caption).join('\n')).join('\n\n')+'\n';
}

function wave(kind,x){
  const rad=x*Math.PI*2;
  if(kind==='triangle')return Math.asin(Math.sin(rad))*2/Math.PI;
  if(kind==='square')return Math.tanh(3*Math.sin(rad));
  if(kind==='sawtooth')return .7*Math.sin(rad)-.2*Math.sin(rad*2)+.1*Math.sin(rad*3);
  return Math.sin(rad);
}

export function filmScore(plan){
  if(plan.segments){
    const pcm=new Int16Array(frameSamples*plan.frames);
    let offset=0;
    for(const item of plan.segments){
      pcm.set(filmScore(item),offset);
      offset+=item.frames*frameSamples;
    }
    return pcm;
  }
  const mix=new Float32Array(frameSamples*plan.frames);
  for(const {stage,start,end} of plan.shots){
    if(plan.style==='door'){
      const bed=shoreSound(stage,plan.branch,(end-start)/fps);
      for(let i=0;i<bed.length;i++){
        mix[start*frameSamples+2*i]+=bed[i];
        mix[start*frameSamples+2*i+1]+=(bed[i]+(bed[i+1]||0))*.5;
      }
    }
    playNotes(stage,plan.branch,start/fps,(hz,length,time,kind,level)=>{
      const first=Math.round(time*rate);
      const count=Math.min(Math.round(length*rate),mix.length-first);
      for(let i=0;i<count;i++){
        const t=i/rate;
        const env=t<.018?t/.018:Math.exp(-6*(t-.018)/(length-.018));
        mix[first+i]+=level*env*wave(kind,t*hz);
      }
    });
  }
  return Int16Array.from(mix,(v,i)=>{
    const fade=Math.min(1,(mix.length-i-1)/Math.round(rate*.05));
    return Math.round(Math.tanh(v*2.65)*fade*29000);
  });
}
