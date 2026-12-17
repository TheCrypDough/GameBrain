import { endFrame, firstBell, secondBell, fps, rest } from './gust-motion.mjs';

// A repeating sea bed, two one-shot bronze strikes and the rush past the hood.
// The mix can wait indefinitely for input without repeating either strike.
export const rate = 48000;
const { sin, exp, PI, min, max } = Math;
const tau = 2*PI;
const samples = frame => Math.round(frame*rate/fps);
let tracks;
export function score() {
  if (tracks) return tracks;
  const sea = new Float32Array(samples(endFrame));
  const bells = new Float32Array(sea.length);
  const wind = new Float32Array(samples(rest));
  let seed=941, rumble=0, mist=0, spray=0, pressure=0;
  const noise = () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1;
  for(let i=0;i<sea.length;i++){
    const s=i/rate, n=noise();
    rumble+=(n-rumble)*.011;
    mist+=(n-mist)*.073;
    const u = tau*i/sea.length;
    const tide = .117+.036*sin(2*u+.43)+.051*sin(u);
    sea[i]=min(1,i/360,(sea.length-i)/360) * (
      (.022+.006*sin(u))*sin(438*u+.17*sin(u))+
      .013*sin(585*u)*sin(2*u)+tide*(rumble*2.42+mist*.63+.096*n));
    if(i<wind.length){
      const f=noise();
      spray+=(f-spray)*.093;
      pressure+=(f-pressure)*.019;
      const push=.64*exp(-(((s-.58)/.34)**2))+.19*exp(-(((s-1.3)/.19)**2));
      wind[i]=push*min(1,s/.14)*(.96*pressure+.39*spray+.023*f);
    }
  }
  function strike(frame, pitch, level) {
    const start=samples(frame);
    for (const [ratio, volume, decay] of [[.5,.14,1.6],[1,.28,1.02],[1.008,.054,.86],[1.192,.075,2.1],
      [2.025,.089,2.19],[2.718,.073,3.3],[3.06,.047,4.9],[4.27,.041,7.52],[5.4,.029,11.3]]){
      const phase=tau*pitch*ratio;
      for(let i=start;i<bells.length;i++){
        const s=(i-start)/rate;
        bells[i]+=level*volume*(1-exp(-s*497))*exp(-decay*s)*sin(phase*s);
      }
    }
  }
  strike(firstBell,392,.88);
  strike(secondBell,523.25,1);
  for(let i=bells.length-1;i>=0;i--){
    bells[i]=min(1,(bells.length-i)/4200)*(bells[i]+.148*(bells[i-6288]||0)+.076*(bells[i-10640]||0));
  }
  tracks={sea,bells,wind};
  return tracks;
}

// Same uncompressed mono track for an exported film or a particular take.
export function mix(trigger=secondBell, frames=endFrame) {
  const {sea,bells,wind}=score();
  const start=trigger===null ? Infinity : samples(trigger);
  const mixdown=new Float32Array(samples(frames));
  for(let i=0;i<mixdown.length;i++){
    mixdown[i]=max(-1,min(1,sea[i%sea.length]+(bells[i]||0)+(wind[i-start]||0)));
  }
  return mixdown;
}

// Make the audio context inside a user gesture. The deck keeps working
// with visible cues if this machine has no Web Audio output.
export function soundDesk(unavailable) {
  let context, buffers, mute=false, disabled=false, gain;
  const active=new Set();
  function stop() {
    for(const node of active) node.stop();
    active.clear();
  }
  function fail() {
    stop();
    disabled=true;
    unavailable();
  }
  function hit(key,seconds=0,wait=0) {
    if (!buffers || disabled) return;
    const loop=key==='sea';
    const buffer=buffers[key];
    if(!loop && seconds>=buffer.duration) return;
    const node=context.createBufferSource();
    node.buffer=buffer;
    node.loop=loop;
    node.connect(gain);
    active.add(node);
    node.onended=()=>{active.delete(node);node.disconnect();};
    node.start(context.currentTime+wait,seconds%buffer.duration);
  }
  function start({seconds,cue}) {
    stop();
    if(disabled) return;
    try {
      if (!context) {
        context=new AudioContext();
        gain=context.createGain();
        gain.gain.value=mute?0:1;
        gain.connect(context.destination);
        buffers={};
        for(const [key, track] of Object.entries(score())){
          const b=context.createBuffer(1,track.length,rate);
          b.copyToChannel(track,0);
          buffers[key]=b;
        }
      }
      if (context.state!=='running') context.resume().catch(fail);
      hit('sea',seconds);
      hit('bells',seconds);
      if(cue!==null) {
        const offset=seconds-cue/fps;
        hit('wind',Math.max(0,offset),Math.max(0,-offset));
      }
    } catch { fail(); }
  }
  return {
    start,stop,
    turn(){ hit('wind'); },
    toggle(){
      mute=!mute;
      if(gain) gain.gain.setTargetAtTime(mute?0:1,context.currentTime,.009);
      return !mute;
    },
    close(){ stop(); context?.close(); }
  };
}
