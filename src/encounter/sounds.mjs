import {signals,signalVoice} from '../figure/signals.mjs';
import {span} from './rules.mjs';

export const sampleRate=48000;
export const cues={step:'Footfall',warning:'Wing rush',contact:'Impact',guard:'Shield',counter:'Counter',hit:'Heavy hit',
  ...Object.fromEntries(Object.entries(signals).map(([key,[label]])=>[key,label]))};

// Live input and recorded frames use the same game clock, even when the
// player is slowed down or a shot holds on the same frame.
export function phaseSounds(state,wasHit,config){
  const names=[];
  if(state.phase==='warning'){
    if(!state.frame)names.push('warning');
    // An early guard already spent this round's one attempt. Inputs on
    // the opening frame itself still hear the same cue in a replay.
    if(config?.signal&&state.frame===span(state,config)-config.guard&&
        (state.shield<0||state.shield===state.frame))names.push(config.signal);
  }
  if(state.phase==='impact'&&!state.frame)names.push(state.result==='Guarded'?'guard':'contact');
  if(state.hit&&!wasHit)names.push('hit');
  return names;
}
export function moveSound(key){
  if(key==='counter')return 'counter';
  if(key==='left'||key==='right')return 'step';
}

const durations={step:.17,warning:.38,guard:.43,contact:.3,counter:.42,hit:.54,
  ...Object.fromEntries(Object.entries(signals).map(([key,[,frames]])=>[key,frames/24]))};

export function addSound(bus,offset,kind,tick){
  const duration=durations[kind];
  let seed=tick+41;
  let noise=0,bass=0;
  const signal=Object.hasOwn(signals,kind)?signalVoice(kind):null;
  const count=Math.min(bus.length-offset,Math.round(duration*sampleRate));
  for(let n=0;n<count;n++){
    const t=n/sampleRate,x=t/duration;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const white=seed/2147483648-1;
    noise+=.22*(white-noise);bass+=.036*(noise-bass);
    const ring=(f,fall)=>Math.sin(Math.PI*2*f*(1-Math.exp(-t*fall))/fall);
    let v=signal?signal(n):0;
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
}

export function singleSound(name,tick=0){
  const samples=new Float32Array(Math.round(durations[name]*sampleRate));
  addSound(samples,0,name,tick);
  for(let i=0;i<samples.length;i++)samples[i]=.64*Math.tanh(samples[i]*1.4);
  return samples;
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
