// Twelve seconds, one beat per 12 film frames at 24 fps. Use the same
// note events in the browser and when the host prints the score.
export const sampleRate=48000;
const tau=2*Math.PI;
const tune=midi=>440*2**((midi-69)/12);
const melody=[[0,74],[1,81],[1.5,78],[2.5,76],[4,69],[5,73],[6,74],[7.5,78],[8,81],[9,85],[11,83],
  [12,81],[13,78],[14,76],[15.5,74],[17,69],[17.5,73],[19,74],[19.5,81],[20,86],[21,88],[22,90]];

export function score() {
  const n=sampleRate*12, mix=new Float32Array(n), wave=new Int16Array(n);
  function note(beat,midi,duration,level,body=false) {
    const from=Math.round(beat*sampleRate/2);
    const span=Math.min(Math.round(duration*sampleRate),n-from);
    const omega=tau*tune(midi)/sampleRate;
    for(let i=0;i<span;i++) {
      const t=i/sampleRate,q=t/duration,w=i*omega;
      const envelope=body?Math.min(1,6*t)*Math.min(1,(1-q)*2):Math.min(1,260*t)*Math.exp(-4.9*q);
      const timbre=body ? Math.sin(w)+.39*Math.sin(w*2.004)+.21*Math.sin(w*3):
        Math.sin(w)+.18*Math.sin(w*2.01)+.26*Math.sin(w*4.018)*Math.exp(-7*t);
      mix[i+from]+=level*timbre*envelope*Math.min(1,(span-i)/800);
    }
  }
  for (const [beat,midi] of melody) note(beat,midi,1.25,.185);
  const chords=[[38,45,54],[35,42,50],[43,50,59],[38,45,57]];
  for (const [i,beat] of [0,6,13,19].entries()) {
    const chord=chords[i];
    for(const [k,midi] of chord.entries()) note(beat,midi,3.49,.098-k*.021,true);
    for(let j=0;j<10;j++) note(beat+j*.5,chord[j%3]+12,1.26,.105);
  }
  let seed=3317, previous=0;
  for(let i=0;i<n;i++) {
    const t=i/sampleRate,phase=t*2%1;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    previous+=.08*(noise-previous);
    const water=previous*(.04+.037*Math.sin(t*2.2));
    const drum=.132*Math.sin(phase*tau*(44+22*Math.exp(-24*phase)))*Math.exp(-12*phase);
    const sand=.021*noise*Math.exp(-32*phase);
    const gain=Math.min(1,t*18,(12-t)*2.3);
    wave[i]=Math.round(30800*gain*Math.tanh((mix[i]+water+drum+sand)*1.75));
  }
  return wave;
}

export function listen() {
  let audio, buffer, backing;
  const stop=()=>{ backing?.stop();backing=undefined; };
  async function enable() {
    audio??=new AudioContext();
    await audio.resume();
  }
  function film(frame) {
    stop();
    if(!audio || frame>=288) return;
    if(!buffer) {
      const pcm=score();
      buffer=audio.createBuffer(1,pcm.length,sampleRate);
      const data=buffer.getChannelData(0);
      for(let i=0;i<pcm.length;i++)data[i]=pcm[i]/32768;
    }
    backing=audio.createBufferSource();
    backing.buffer=buffer;
    backing.connect(audio.destination);
    backing.start(0,frame/24);
  }
  function ring(index) {
    if(!audio) return;
    const now=audio.currentTime;
    for(let i=0;i<3;i++) {
      const tone=audio.createOscillator(),gain=audio.createGain();
      const at=now+.073*i;
      tone.frequency.value=tune([62,66,69,74][index]+[0,7,12][i]);
      gain.gain.setValueAtTime(.001,at);
      gain.gain.exponentialRampToValueAtTime(.13,at+.01);
      gain.gain.exponentialRampToValueAtTime(.0001,at+1.2);
      tone.connect(gain).connect(audio.destination);
      tone.start(at);tone.stop(at+1.25);
    }
  }
  return {enable,stop,film,ring,close(){ stop(); void audio?.close(); }};
}
