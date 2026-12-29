// Original, non-musical effects at 48 kHz. The same transient and decay are
// used for a playable warning, a recorded encounter and a cue on Film stage.
export const signals={
  steel:['Metal strike',12,65],
  wood:['Wood knock',9,75],
  snap:['Air snap',7,80]
};

export function signalVoice(kind){
  let seed=457871,high=0,body=0,air=0;
  const length=signals[kind][1]*2000;
  return i=>{
    if(i>=length)return 0;
    const t=i/48000;
    const noise=((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1);
    high+=.54*(noise-high);body+=.12*(high-body);air+=.038*(body-air);
    const mode=(frequency,decay)=>Math.sin(2*Math.PI*t*frequency)*Math.exp(-t*decay);
    const click=(noise-body)*Math.exp(-t*246);
    const tail=Math.min(1,(length-1-i)/290);
    if(kind==='steel')return tail*(.34*mode(1190,11)+.21*mode(1947,15)+
      .14*mode(3485,29)+.08*mode(4611,36)+.52*click);
    if(kind==='wood')return tail*(.53*mode(328,28)+.23*mode(794,53)+
      .13*mode(1274,75)+.68*(high-air)*Math.exp(-t*102)+.26*click);
    const rush=Math.min(1,t*130)*Math.exp(-t*19);
    return tail*(.42*click+rush*(.92*(high-body)+1.6*(body-air))+
      air*Math.exp(-Math.abs(t-.074)*41)*2.1);
  };
}
