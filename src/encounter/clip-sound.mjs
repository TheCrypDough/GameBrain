import {clipTime,frameAt} from './clip.mjs';

export const sampleRate=48000;
export const cues={step:'Footfall',warning:'Wing rush',contact:'Impact',guard:'Shield',counter:'Counter',hit:'Heavy hit'};

// Derive effects only from game events. Even at normal speed a contact
// between two displayed frames retains its sound. Freeze frames do not
// retrigger or stretch a one-shot.
export function soundEvents(clip,run){
  const list=[];
  function add(name,tick){
    list.push({name,tick,frame:frameAt(clip,tick)});
  }
  for(let tick=clip.first;tick<=clip.last;tick++){
    const state=run.frames[tick],last=run.frames[tick-1];
    if(state.phase==='warning'&&!state.frame)add('warning',tick);
    if(state.phase==='impact'&&!state.frame)add(state.result==='Guarded'?'guard':'contact',tick);
    if(state.hit&&!last?.hit)add('hit',tick);
    for(const action of state.attempts){
      if(!action.accepted)continue;
      if(action.key==='counter')add('counter',tick);
      if(['left','right'].includes(action.key))add('step',tick);
    }
  }
  return list;
}

// A small deterministic effects bus, shared by Web Audio, WAV and MP4.
// Filtered noise supplies motion and grit. Short falling resonances give
// weight to impacts. No audio assets or microphone permissions are involved.
export function clipAudio(clip,run){
  const {frames,fps,over}=clipTime(clip);
  if(over)throw new Error('Trim the clip before mixing sound.');
  const out=new Int16Array(frames*sampleRate/fps);
  if(clip.sound==='none')return out;
  const bus=new Float32Array(out.length);
  const add=(from,duration,kind,seed)=>{
    let noise=0,bass=0;
    const offset=from*sampleRate/fps;
    const count=Math.min(bus.length-offset,Math.round(duration*sampleRate));
    for(let n=0;n<count;n++){
      const t=n/sampleRate,x=t/duration;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const white=seed/2147483648-1;
      noise+=.22*(white-noise);bass+=.036*(noise-bass);
      const ring=(f,fall)=>Math.sin(Math.PI*2*f*(1-Math.exp(-t*fall))/fall);
      let v;
      switch(kind){
        case 'warning':
          v=(bass*2+noise*.3)*Math.sin(x*Math.PI)**2*(.77+.2*Math.sin(t*81));break;
        case 'step':
          v=(.17*ring(106,8)+.6*noise*Math.exp(-57*t))*Math.exp(-28*t);break;
        case 'contact':
          v=(.3*ring(132,10)+.65*noise)*Math.exp(-15*t);break;
        case 'guard':
          v=(.21*ring(722,.18)+.12*ring(1226,.17)+.13*ring(2017,.26))*Math.exp(-12*t)+.48*white*Math.exp(-105*t);break;
        case 'hit':
          v=(.46*ring(99,5)+.7*bass)*Math.exp(-10*t)+.41*noise*Math.exp(-34*t);break;
        case 'counter':
          v=.27*ring(487,9)*Math.exp(-8*t)+1.3*noise*Math.sin(Math.PI*x)*Math.exp(-6*t);break;
      }
      const fade=Math.min(1,n/68,(count-n-1)/390);
      bus[offset+n]+=v*fade;
    }
  };
  const duration={step:.17,warning:.38,guard:.43,contact:.3,counter:.42,hit:.54};
  for(const {frame,tick,name} of soundEvents(clip,run))add(frame,duration[name],name,tick+41);
  const gain=clip.sound==='soft' ? .39 : 1;
  for(let i=0;i<bus.length;i++)out[i]=Math.round(29100*gain*Math.tanh(bus[i]*1.4));
  return out;
}
export function wave(samples){
  const bytes=new Uint8Array(44+samples.byteLength);
  const view=new DataView(bytes.buffer);
  const text=(offset,value)=>bytes.set(new TextEncoder().encode(value),offset);
  text(0,'RIFF');view.setUint32(4,bytes.length-8,true);text(8,'WAVEfmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');
  view.setUint32(40,samples.byteLength,true);
  for(let i=0;i<samples.length;i++)view.setInt16(44+i*2,samples[i],true);
  return bytes;
}
