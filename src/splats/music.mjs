import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';

import {planets,roomTone} from './cue.mjs';

const rate=48000,samplesPerFrame=rate/24,tau=Math.PI*2;
const rooms={dry:0,courtyard:.23,gallery:.48};
export function mixChoice({room,feet,score}){
  const value=s=>Number.isInteger(s)?s:typeof s==='string'&&/^(?:0|[1-9][0-9]{0,2})$/u.test(s)?Number(s):NaN;
  const gain=[value(feet),value(score)];
  if(!Object.hasOwn(rooms,room)||typeof room!=='string'||!gain.every(v=>v>=0&&v<=100))
    throw new StudioError('Choose an acoustic space and levels from 0 to 100.');
  return {room,feet:gain[0],score:gain[1]};
}

function gait(out,contacts,level) {
  // Heel, sole, then material response. A small, fixed difference between
  // feet avoids the same sample being repeated with every step.
  let seed=336;
  const rough=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
  const materials={
    stone:[116,325,970,.061,.24,.32],wood:[94,191,423,.128,.18,.18],
    paving:[101,261,689,.048,.28,.34],gravel:[87,374,742,.046,.55,.7]
  };
  for(const {frame,surface,left} of contacts){
    const at=frame*samplesPerFrame;
    const [base,mid,high,decay,hiss,hard]=materials[surface];
    const size=(left?.96:1.02)+rough()*.04;
    const gain=.166*level*(1+rough()*.15);
    const end=Math.min(out.length-at,Math.round(.53*rate));
    let lo=0,m=0,h=0,grain=0,bass=0,rumble=0;
    for(let i=0;i<end;i++){
      const t=i/rate,v=t*size;
      const noise=rough();
      bass+=.019*(noise-bass);rumble+=.008*(bass-rumble);
      lo+=.063*(noise-lo);m+=.17*(noise-m);h+=.44*(noise-h);
      const heel=Math.min(1,t*114)*Math.exp(-t/decay);
      const scuff=Math.min(1,t*42)*Math.exp(-t*9);
      const toe=t<.086?0:Math.min(1,(t-.086)*142)*Math.exp(-32*(t-.086));
      const shape=heel+.85*toe;
      const contact=(.52*Math.sin(tau*base*v)+.18*Math.sin(tau*mid*v)+.08*Math.sin(tau*high*v))
        *Math.exp(-t*(surface==='wood'?29:72));
      const shoe=(6.6*(bass-rumble)+.62*(lo-bass)+.18*(m-lo))*shape;
      if(surface==='gravel'&&noise>.988)grain=rough();
      grain*=.989;
      const pebbles=grain*(h-m)*3.9*scuff;
      const leather=(m-lo)*hiss*(.37*heel+scuff)*1.46+(noise-h)*.16*hard*shape*shape;
      const rasp=(h-lo)*Math.exp(-Math.abs(t-.146)*18)*hiss*(surface==='stone'?.62:.65);
      out[at+i]+=gain*(shoe+.31*contact*shape+rasp+leather+pebbles);
    }
  }
}

export function scorePass({frames,contacts,stops},input) {
  const mix=mixChoice(input);
  const out=new Float32Array(frames*samplesPerFrame);
  if(mix.feet)gait(out,contacts,mix.feet/100);
  if(mix.score)planets(out,stops,mix.score/100);
  roomTone(out,rooms[mix.room]);
  let peak=0;
  for(let i=0;i<out.length;i++){
    out[i]*=Math.min(1,(out.length-1-i)/(rate*.18));
    peak=Math.max(peak,Math.abs(out[i]));
  }
  const gain=Math.min(1.4,.87/(peak||1));
  const pcm=Int16Array.from(out,v=>Math.round(v*gain*32767));
  const bytes=Buffer.from(pcm.buffer);
  const sha=createHash('sha256').update(bytes).digest('hex');
  const wav=Buffer.alloc(44);
  wav.write('RIFF');wav.writeUInt32LE(bytes.length+36,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(bytes.length,40);
  return {pcm,sha,wave:()=>Buffer.concat([wav,bytes]),audible:peak>0};
}
