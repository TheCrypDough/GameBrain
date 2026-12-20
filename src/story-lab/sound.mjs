export function createScore(button){
  let ctx,master,on=false;
  function note(hz,length,at,kind,level){
    const tone=ctx.createOscillator(),volume=ctx.createGain();
    tone.type=kind;tone.frequency.value=hz;
    volume.gain.setValueAtTime(.0001,at);
    volume.gain.exponentialRampToValueAtTime(level,at+.018);
    volume.gain.exponentialRampToValueAtTime(.0001,at+length);
    tone.connect(volume).connect(master);
    tone.start(at);tone.stop(at+length+.02);
  }
  function cue(name,branch){
    if(!on)return;
    const time=ctx.currentTime+.02;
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
      tones.forEach((f,i)=>note(f,3,time+i*.16,'sine',.07));
    }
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
      else await ctx.suspend();
      button.setAttribute('aria-pressed',String(on));
      button.textContent=on?'Sound on':'Sound off';
    }catch{button.textContent='Sound unavailable';button.disabled=true;on=false}
  };
  return {cue};
}
