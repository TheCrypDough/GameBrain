import { length, rate, line, pulse } from './spare-clock.mjs';

// A fixed stereo mix, independent of the camera. Both cuts hear the same
// word at the console, followed by two notes from the back of the room.
export const sampleRate=24000;
const { sin,cos,exp,PI,max,min,tanh }=Math;
const tau=2*PI;
const at=frame=>Math.round(frame*sampleRate/rate);
const shape=(x,inTime,outTime)=>x<0 ? 0 : min(1,x/inTime)*exp(-x/outTime);
const windowAt=(x,d,left=.025,right=.06)=>max(0,min(1,x/left,(d-x)/right));

function message(raw) {
  if(raw.byteLength!==43402)throw new Error('Check the local radio performance.');
  const reader=new DataView(raw.buffer,raw.byteOffset);
  if(reader.getUint32(24,true)!==sampleRate || reader.getUint16(22,true)!==1 || reader.getUint16(34,true)!==16)
    throw new Error('The performance needs its original sample rate.');
  const mono=new Float32Array((raw.length-44)/2);
  for(let i=0;i<mono.length;i++)mono[i]=reader.getInt16(44+i*2,true)/32768;
  return mono;
}

export function spareSound(raw) {
  const voice=message(raw),samples=at(length);
  const left=new Float32Array(samples),right=new Float32Array(samples);
  let seed=49591;
  function noise() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/2147483648-1;
  }
  const sea=[0,0],air=[0,0],mist=[0,0],water=[0,0];
  const stereo=[left,right];
  let hiss=0,radio=0,body=0,wire=0;
  const voiceAt=at(line-5);
  // A shore horn has a slow attack and falls away into the rain.
  const fog=x=>{
    const k=tau*(92*x-.14*x*x+.012*sin(2*x));
    return shape(x,.41,1.08)*(sin(k)+.45*sin(2*k+.08*sin(16*x))+.22*sin(k*3.012));
  };
  const bow=(t,n,tail)=>{
    if(t<0)return 0;
    const u=tau*t*n+.067*sin(26.5*t)+.082*sin(t*2.18);
    return shape(t,.84,tail)*(.69+.18*sin(t*1.5))*(sin(u)+.48*sin(u*2.002)+.24*sin(u*3.001)+.14*sin(u*4.003));
  };
  for(let i=0;i<samples;i++){
    const t=i/sampleRate;
    const signal=(i-at(pulse))/sampleRate;
    const s=(i-voiceAt)/sampleRate;
    const horizon=.087*(fog(t-.18)+.61*fog(t-7.23));
    const pad=.012*(sin(tau*73.416*t)+sin(tau*110.04*t+.17*sin(t*.4)))*
      (.9+.29*sin(t*1.4));
    const input=voice[i-voiceAt]??0;
    body+=(input-body)*.085;
    radio+=(input-radio)*.596;
    const white=noise();
    wire+=(white-wire)*.49;
    hiss+=(wire-hiss)*.026;
    const carrier=windowAt(s+.19,1.04,.015,.105);
    const squelch=shape(s+.258,.001,.033)+.61*shape(s-.838,.002,.055);
    const consoleMix=.5*tanh((radio-body)*4.4)+(.003+carrier*.033+squelch*.185)*(wire-hiss);
    const reply=(x,f)=>windowAt(x,.186,.008,.032)*(.095*sin(tau*f*x)+.018*sin(tau*f*2*x));
    const call=reply(signal,726)+reply(signal-.278,970);
    const lamps=.012*shape(t-4.74,.08,2.4)*sin(tau*146.83*t)+.021*shape(t-8.3,.7,2.1)*sin(tau*174.6*t);
    const music=.068*bow(t-3.52,146.83,3.58)+.036*bow(t-4.07,220,2.8)+
      .044*bow(t-5.9,233.08,3.8)+.063*bow(t-7.24,130.81,3.3)+.037*bow(t-8.03,196,2.3)+.04*bow(t-10.76,123.47,1.66);
    const envelope=windowAt(t,length/rate,.22,1.14);
    for(let channel=0;channel<2;channel++) {
      const n=noise();
      sea[channel]+=.016*(n-sea[channel]);
      water[channel]+=.046*(sea[channel]-water[channel]);
      air[channel]+=.21*(n-air[channel]);
      mist[channel]+=.74*(n-mist[channel]);
      const swell=.28+.08*sin(t*.98+.47*channel)+.09*cos(t*1.9);
      const bed=swell*(.85*water[channel]+.097*air[channel]+.052*mist[channel]);
      const x=signal-.0004*channel;
      const reflection=reply(x-.073,726)+reply(x-.351,970);
      const mix=bed+pad+music+lamps+horizon+consoleMix*(channel ? .94 : 1)+call*(channel ? 1 : .7)+.18*reflection;
      stereo[channel][i]=.86*tanh(2.13*mix)*envelope;
    }
  }
  // Raindrops excite a damped glass mode. Keep the timing and position of
  // each tap deterministic for the offline export and the real-time view.
  for(let k=0;k<436;k++){
    const offset=Math.floor((noise()+1)*.5*(samples-4000));
    const pan=noise()*.86;
    const freq=1350+960*noise();
    const size=.009+.008*noise();
    for(let j=0;j<2500;j++){
      const s=j/sampleRate;
      const a=size*(.41*sin(tau*freq*s)+2.14*noise())*shape(s,.0006,.004)*
        windowAt((offset+j)/sampleRate,length/rate,.28,1.2);
      left[offset+j]+=a*(1-pan);
      right[offset+j]+=a*(1+pan);
    }
  }
  return stereo;
}
