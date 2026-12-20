import { instruments, scoreFps, scoreFrames, scoreSketch } from './score-sketch.mjs';

// Cues start on the same frame in the cut, the playable exercise and the
// exported MIDI. Two bars of 3/4 at 120 bpm occupy 72 frames.
const rate=48000;
const step=rate/scoreFps;
const length=scoreFrames*step;
const {sin,PI,max,min,exp}=Math;
const cycle=2*PI;
const table=Float32Array.from({length:8192},(_,i)=>sin(cycle*i/8192));
const osc=x=>table[(x*8192)&8191];
const voices={
  bow:{attack:.098,tail:.127,decay:.43,vibrato:.006,grain:.097,level:.178,
    harmonics:[.82,.71,.39,.26,.33,.23,.23,.17,.16,.123,.092,.091,.085,.08,.052,.031,.029,.025]},
  bass:{attack:.117,tail:.12,decay:.18,vibrato:.0023,grain:.035,level:.096,
    harmonics:[.82,.71,.48,.23,.12,.11,.07,.05]},
  felt:{attack:.006,tail:.095,decay:2.15,vibrato:0,grain:.081,level:.226,
    harmonics:[1,.57,.24,.11,.06,.035,.02],stretch:.00018},
  reed:{attack:.048,tail:.064,decay:.36,vibrato:.0012,grain:.038,level:.192,
    harmonics:[1,.048,.33,.045,.16,.025,.05,.008]},
  glass:{attack:.004,tail:.185,decay:2.5,vibrato:0,grain:.011,level:.202,
    harmonics:[1,.37,.195,.13,.086,.045],ratios:[1,2.001,2.756,4.071,5.404,8.925]},
  pluck:{attack:.003,tail:.162,decay:3.72,vibrato:0,grain:.11,level:.282,
    harmonics:[1,.285,.19,.32,.19,.03,.11,.15,.066,.01,.09,.05],stretch:.00009}
};

function voice(dry,timbre,event) {
  const {start,end,pitch,velocity}=event;
  const shape=voices[timbre];
  const hz=440*2**((pitch-69)/12);
  const duration=(end-start)/scoreFps;
  const n=Math.min(dry.length-start*step,Math.round((duration+5*shape.tail)*rate));
  const scale=velocity/96*shape.level;
  const partials=shape.harmonics.map((level,i)=>{
    const k=i+1;
    const ratio=shape.ratios?.[i] ?? k*(1+(shape.stretch??0)*k*k);
    const peak=(center,spread)=>exp(-(((hz*ratio-center)/spread)**2));
    const color=timbre==='bow' ? .62+.53*peak(504,184)+.84*peak(2634,625):1;
    return {level:hz*ratio>rate*.44 ? 0:level*color, ratio, phase:timbre==='bow'?0:.077*k*i,
      darken:exp(-shape.decay*i*.49/rate)};
  });
  const sustained=shape.vibrato>0;
  let seed=0x70bd69+pitch*127+start*379, phase=0, scrape=0, body=0;
  for(let i=0;i<n;i++) {
    const s=i/rate;
    const attack=min(1,s/shape.attack);
    const sustain=exp(-shape.decay*s-max(0,s-duration)/shape.tail);
    const vibrato=sustained?shape.vibrato*min(1,s*5)*osc((4.97+pitch*.004)*s+.12*osc(s*1.74)):0;
    phase+=hz*(1+vibrato+(sustained?-.016*exp(-s*27):.009*exp(-s*43)))/rate;
    let tone=0;
    for(const p of partials) {
      tone+=p.level*osc(phase*p.ratio+p.phase);
      p.level*=p.darken;
    }
    if(timbre==='felt') tone+=.36*osc(phase*1.0021+.015);
    const noise=(seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1;
    scrape+=.51*(noise-scrape);
    body+=.095*(scrape-body);
    const grain=shape.grain*(scrape-body)*(sustained ? .67+.27*osc(s*3.66)+2*exp(-s*15):exp(-s*69)*4);
    if(timbre==='bow') tone+=.153*(osc(phase*.9951)+.49*osc(phase*1.9902+.12));
    if(timbre==='pluck') tone+=.16*osc(3.134*phase)*exp(-s*16);
    const envelope=attack*attack*(3-2*attack)*sustain;
    dry[start*step+i]+=scale*envelope*(tone+grain);
  }
}

function synth(take,ringUntil=length) {
  const dry=new Float32Array(length);
  for(const note of take.events) voice(dry,note.part==='bass'?'bass':take.instrument,note);
  return stereoWave(dry,ringUntil);
}

// Internal score for a local example. One clock for music, Foley and picture.
export function arrangement(frames,events,foley){
  if(!Number.isInteger(frames)||frames<1||frames>24*30||!Array.isArray(events)||events.length>120)
    throw new Error('Use a short score.');
  const dry=new Float32Array(frames*step);
  for(const event of events){
    const {part,pitch,start,end,velocity}=event;
    if(!Object.hasOwn(voices,part)||![pitch,start,end,velocity].every(Number.isInteger)||
      start<0||start>=end||end>frames||pitch<0||pitch>127||velocity<0||velocity>127)
      throw new Error('Check the note range.');
    voice(dry,part,event);
  }
  foley?.(dry,rate);
  return stereoWave(dry,dry.length);
}

function stereoWave(dry,ringUntil){
  const length=dry.length;
  // Four damped, mutually coupled room reflections. Keep one fixed mix
  // gain so switching the last note cannot change the first.
  const [a,b,c,d]=[1259,1613,1949,2161].map(delay=>new Float32Array(delay));
  let w=0,x=0,y=0,z=0;
  const wave=Buffer.alloc(44+6*length);
  wave.write('RIFF',0);
  wave.writeUInt32LE(wave.length-8,4);
  wave.write('WAVEfmt ',8);
  wave.writeUInt32LE(16,16);
  wave.writeUInt16LE(1,20);
  wave.writeUInt16LE(2,22);
  wave.writeUInt32LE(rate,24);
  wave.writeUInt32LE(6*rate,28);
  wave.writeUInt16LE(6,32);
  wave.writeUInt16LE(24,34);
  wave.write('data',36);
  wave.writeUInt32LE(wave.length-44,40);
  function sample(at,value) {
    wave.writeIntLE(Math.round(Math.tanh(value)*8388607),at,3);
  }
  for(let i=0;i<length;i++) {
    const v=dry[i];
    const ia=i%a.length, ib=i%b.length, ic=i%c.length, id=i%d.length;
    w+=.43*(a[ia]-w); x+=.42*(b[ib]-x); y+=.46*(c[ic]-y); z+=.39*(d[id]-z);
    a[ia]=v+.325*(w+x+y+z);
    b[ib]=v+.325*(w-x+y-z);
    c[ic]=v+.325*(w+x-y-z);
    d[id]=v+.325*(w-x-y+z);
    const fade=max(0,min(1,(ringUntil-1-i)/6500));
    const gain=fade*fade*(3-2*fade);
    sample(44+i*6,gain*(v+.153*(w+y-.38*x)));
    sample(47+i*6,gain*(v+.153*(x+z-.38*y)));
  }
  return wave;
}

function midi(take) {
  const events=[];
  for(const {start,end,pitch,velocity,part} of take.events) {
    const ch=part==='bass'?1:0;
    events.push([start,0x90+ch,pitch,velocity],[end,0x80+ch,pitch,0]);
  }
  const bytes=[0,255,81,3,7,161,32, 0,255,88,4,3,2,24,8,
    0,192,instruments[take.instrument].program, 0,193,42];
  // The longest possible delta is 2,880 ticks, at most two VLQ bytes.
  let at=0;
  function delta(frame) {
    const ticks=(frame-at)*40;
    if(ticks>127) bytes.push(128|(ticks>>7));
    bytes.push(ticks&127);
    at=frame;
  }
  for(const [frame,status,pitch,velocity] of events.sort((a,b)=>a[0]-b[0] || a[1]-b[1])) {
    delta(frame);
    bytes.push(status,pitch,velocity);
  }
  delta(scoreFrames);
  bytes.push(255,47,0);
  const head=Buffer.from('4d546864000000060000000101e04d54726b00000000','hex');
  head.writeUInt32BE(bytes.length,18);
  return Buffer.concat([head,Buffer.from(bytes)]);
}

export function scoreFile(params,side,kind) {
  if(!['A','B'].includes(side) || !['wav','mid'].includes(kind)) throw new Error('Choose a score and file type.');
  const take=scoreSketch(params)[side];
  return kind==='mid'?midi(take):synth(take);
}

// Motifs use only the first bar. Allow six frames for the release,
// then keep the remaining 30 frames silent for a spoken cue.
export function motifFile(pair,side,kind) {
  if(!['A','B'].includes(side)||!['mid','wav'].includes(kind))throw new Error('Choose a take and format.');
  return kind==='mid'?midi(pair[side]):synth(pair[side],42*step);
}
