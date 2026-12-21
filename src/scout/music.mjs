import { fps, frames } from './plan.mjs';

const rate=48000, tau=Math.PI*2;
const hz=midi=>440*2**((midi-69)/12);
const changes=[[50,57,66,73,76],[45,57,64,71,76],[43,55,62,71,78],[47,54,66,73,81],
  [52,59,67,74,79],[45,57,64,71,76],[50,57,66,73,78]];

// A small chamber cue. A struck bell and a soft bowed fifth at each stop.
// The approaching notes change with the length and direction of each leg.
export function music(plan) {
  const length=frames(plan)*rate/fps;
  const mix=new Float32Array(length);
  function sound(at,duration,midi,level,hung=false) {
    const start=Math.round(at*rate),count=Math.min(Math.round(duration*rate),length-start);
    const omega=hz(midi)*tau/rate;
    for(let j=0;j<count;j++){
      const time=j/rate, phase=omega*j, fade=Math.min(1,(count-j)/(rate*.26));
      const tone=hung?
        (Math.sin(phase)+.39*Math.sin(2.007*phase)+.14*Math.sin(3.011*phase))*Math.min(1,time*3.5)*Math.exp(-1.3*time/duration):
        (Math.sin(phase)+.49*Math.sin(phase*2.01)+.26*Math.sin(phase*2.43)+.14*Math.sin(phase*4.09))*
          Math.min(1,time*148)*Math.exp(-4*time/duration);
      mix[j+start]+=tone*fade*level;
    }
  }
  let start=0;
  for(const [i,stop] of plan.stops.slice(0,-1).entries()){
    const chord=changes[i],length=stop.seconds;
    const next=plan.stops[i+1],rise=next.height>stop.height;
    sound(start,length+.47,chord[0],.114,true);
    sound(start+.05,length+.4,chord[1],.061,true);
    sound(start,length+1.3,chord[2],.149);
    const notes=Math.max(2,Math.round(length*1.5));
    for(let n=1;n<notes;n++){
      const part=rise?n%3:2-(n%3);
      sound(start+n*length/notes,1.9,chord[2+part],n===notes-1?.086:.058);
    }
    start+=length;
  }
  sound(Math.max(.18,start-1.38),1.4,74,.12);
  const pcm=new Int16Array(length);
  for(let i=0;i<length;i++){
    const fade=Math.min(1,i/(rate*.023),(length-1-i)/(rate*.36));
    pcm[i]=Math.round(Math.tanh(mix[i]*1.22)*fade*30000);
  }
  return pcm;
}

export function soundtrack(button,plan){
  let ctx,buffer,source,enabled=false;
  const halt=()=>{
    try{source?.stop();}catch{}
    source=null;
  };
  function begin(time){
    halt();
    if(!enabled)return;
    if(!buffer){
      const samples=music(plan);
      buffer=ctx.createBuffer(1,samples.length,rate);
      const pcm=buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++)pcm[i]=samples[i]/32768;
    }
    source=ctx.createBufferSource();
    source.buffer=buffer;
    source.connect(ctx.destination);
    source.start(0,time/fps);
  }
  return {
    begin,halt,
    toggle(isPlaying,frame){
      enabled=!enabled;
      if(enabled){
        try{
          ctx??=new AudioContext();
          ctx.resume().catch(()=>{enabled=false;halt();button.textContent='Sound unavailable';});
        }catch{
          enabled=false;button.disabled=true;button.textContent='Sound unavailable';return;
        }
      }
      button.setAttribute('aria-pressed',String(enabled));
      button.textContent=enabled?'Sound on':'Sound off';
      if(isPlaying)begin(frame);
      else halt();
    }
  };
}
