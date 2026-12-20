export function createScore(button){
  let ctx,master,on=false;
  const live=new Set();
  function track(sound){
    live.add(sound);
    sound.onended=()=>live.delete(sound);
  }
  function hush(){
    for(const source of live)source.stop();
    live.clear();
  }
  function note(hz,length,at,kind,level){
    const tone=ctx.createOscillator(),volume=ctx.createGain();
    track(tone);
    tone.type=kind;tone.frequency.value=hz;
    volume.gain.setValueAtTime(.0001,at);
    volume.gain.exponentialRampToValueAtTime(level,at+.018);
    volume.gain.exponentialRampToValueAtTime(.0001,at+length);
    tone.connect(volume).connect(master);
    tone.start(at);tone.stop(at+length+.02);
  }
  function cue(name,branch,room,seconds){
    if(!on)return;
    hush();
    pause(false);
    const time=ctx.currentTime+.02;
    if(room){
      const data=shoreSound(name,branch,Math.min(12,seconds));
      const buffer=ctx.createBuffer(1,data.length,24000);
      buffer.copyToChannel(data,0);
      const layer=ctx.createBufferSource();
      layer.buffer=buffer;layer.connect(master);track(layer);layer.start(time);
    }
    playNotes(name,branch,time,note);
  }
  button.disabled=false;
  button.onclick=async()=>{
    try{
      if(!ctx){
        ctx=new AudioContext();
        master=ctx.createGain();master.gain.value=.65;master.connect(ctx.destination);
      }
      on=!on;
      if(on){await ctx.resume();note(440,.28,ctx.currentTime+.02,'sine',.05)}
      else{hush();await ctx.suspend()}
      button.setAttribute('aria-pressed',String(on));
      button.textContent=on?'Sound on':'Sound off';
    }catch{button.textContent='Sound unavailable';button.disabled=true;on=false}
  };
  function pause(paused){
    if(on)(paused?ctx.suspend():ctx.resume()).catch(()=>hush());
  }
  return {cue,hush,pause};
}

// Shared timing and pitches for interactive playback and the local film mix.
export function playNotes(name,branch,time,note){
  if(name==='opening'){
    note(65.4,3.5,time,'triangle',.12);
    note(132,3.5,time+.25,'sine',.05);
  }else if(name==='reveal'||name==='choice'){
    for(const [i,t] of [0,.35,.83].entries()){
      note(191,.13,time+t,'square',.025);
      note(i===2?391.99:523.25,i===2?1.1:.28,time+t,'sine',.075);
    }
  }else if(name==='reaction'){
    if(branch==='left'){note(89,1.25,time,'sawtooth',.029);note(54,.83,time+.12,'sine',.11)}
    else{note(389,.23,time,'triangle',.085);note(523,.57,time+.3,'triangle',.065)}
  }else if(name==='payoff'){
    const tones=branch==='left'?[146.8,220,329.6,349.2]:[130.8,196,261.6,329.6];
    tones.forEach((f,i)=>note(f,3.7,time+i*.16,'sine',.07));
    note(tones[0],3.8,time+1.87,'triangle',.046);
    note(tones[2],3.2,time+2.22,'sine',.038);
  }
}

// A filtered surf bed and damped metal resonances. The same timings are
// used for the stage and the print. No recorded voice or outside samples.
export function shoreSound(stage,branch,seconds){
  const rate=24000;
  const source=new Float32Array(Math.round(seconds*rate));
  const outside=stage==='payoff',turn=stage==='reaction',open=turn&&branch==='left';
  let state=56723,rumble=0,surf=0,high=0;
  function noise(){state=Math.imul(state,1664525)+1013904223>>>0;return state/2147483648-1}
  const pi=Math.PI*2;
  for(let i=0;i<source.length;i++){
    const n=noise(),t=i/rate;
    rumble+=.024*(n-rumble);
    surf+=.176*(n-surf);
    high+=.57*(n-high);
    const swell=.68+.28*Math.sin(pi*(t*.27-.075))+.069*Math.sin(t*8.51);
    const gap=open?Math.min(1,t*.97):outside?.77:.08;
    const gust=gap*(.65+.3*Math.sin(pi*t*.48));
    source[i]=(rumble*.158+(surf-rumble)*.031+gap*(high-surf)*.017)*swell*(.41+gap*.96)
      +.007*gust*Math.sin(pi*237*t+3*Math.sin(t*2.1));
  }
  const ring=(time,frequency,size,tail,grit=.22)=>{
    const offset=Math.round(time*rate),max=Math.min(source.length-offset,Math.ceil(6*tail*rate));
    for(let j=0;j<max;j++){
      const t=j/rate;
      const x=pi*frequency*t;
      const wood=(.55*Math.sin(x)+.27*Math.sin(2.79*x)+.15*Math.sin(4.45*x))*Math.exp(-t/tail);
      source[j+offset]+=size*(wood+grit*noise()*Math.exp(-t/.016))*Math.min(1,t/.003);
    }
  };
  if(stage==='opening'){
    ring(.44,164,.153,.24);ring(.65,818,.075,.065);ring(1.92,223,.131,.21);
  }else if(turn){
    ring(.02,295,.19,.14);
    if(open){
      for(let j=0;j<5;j++)ring(.09+.115*j,467-16*j,.11-j*.009,.067);
      ring(.86,105,.18,.41);ring(1.91,195,.137,.32);ring(2.04,523.3,.085,.53);
    }else for(const t of [.34,.66,1.21])ring(t,905,.126,.114,.31);
  }else if(outside){
    for(const [i,t] of [.24,.615,1.031].entries())ring(t,391.99,i!==2?.07:.11,i===2?.47:.13,.035);
    ring(3.69,174.6,.078,.8,.014);
  }else for(const t of [0,.375,.792])ring(t,289,.15,.14);
  for(let i=0;i<source.length;i++)
    source[i]*=Math.min(1,i/360,(source.length-i-1)/1440);
  return source;
}
