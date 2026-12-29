import {clipTime,frameAt} from './clip.mjs';
import {sampleRate,phaseSounds,moveSound,addSound} from './sounds.mjs';
export {sampleRate,cues,wave} from './sounds.mjs';

// Derive effects only from game events. Even at normal speed a contact
// between two displayed frames retains its sound. Freeze frames do not
// retrigger or stretch a one-shot.
export function soundEvents(clip,run,config){
  const list=[];
  function add(name,tick){
    list.push({name,tick,frame:frameAt(clip,tick)});
  }
  for(let tick=clip.first;tick<=clip.last;tick++){
    const state=run.frames[tick],last=run.frames[tick-1];
    for(const name of phaseSounds(state,last?.hit,config))add(name,tick);
    for(const action of state.attempts){
      const name=action.accepted&&moveSound(action.key);
      if(name)add(name,tick);
    }
  }
  return list;
}

// A small deterministic effects bus, shared by Web Audio, WAV and MP4.
// Filtered noise supplies motion and grit. Short falling resonances give
// weight to impacts. No audio assets or microphone permissions are involved.
export function clipAudio(clip,run,config){
  const {frames,fps,over}=clipTime(clip);
  if(over)throw new Error('Trim the clip before mixing sound.');
  const out=new Int16Array(frames*sampleRate/fps);
  if(clip.sound==='none')return out;
  const bus=new Float32Array(out.length);
  for(const {frame,tick,name} of soundEvents(clip,run,config))addSound(bus,frame*sampleRate/fps,name,tick);
  const gain=clip.sound==='soft' ? .39 : 1;
  for(let i=0;i<bus.length;i++)out[i]=Math.round(29100*gain*Math.tanh(bus[i]*1.4));
  return out;
}
