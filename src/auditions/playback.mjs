// The clock advances only for the current line. A rejected play promise,
// timeout and native error can all arrive for the same file.
export function playback({begin,finish,fail}){
  let context,enabled=false,voice;
  function stop(){
    const old=voice;
    voice=null;
    if(!old)return;
    clearTimeout(old.timer);
    if(old.file){
      old.file.pause();
      old.file.removeAttribute('src');
      old.file.load();
    }
    for(const node of old.nodes)node.disconnect();
  }
  function sound(on){
    enabled=on;
    if(!on)return;
    if(!context&&window.AudioContext)context=new AudioContext();
    if(context?.state==='suspended')context.resume().catch(()=>{});
  }
  function play(job,url,x,from,broken=false){
    stop();
    const token=voice={nodes:[]};
    const current=cb=>()=>{if(voice===token)cb()};
    const done=current(()=>{stop();finish(job)});
    const reject=current(()=>{stop();fail(job)});
    function connect(node){
      token.nodes.push(node);
      if(context.createStereoPanner){
        const pan=context.createStereoPanner();
        token.pan=pan;
        token.nodes.push(pan);
        move(x,from);
        node.connect(pan).connect(context.destination);
      }else node.connect(context.destination);
    }
    if(enabled&&url&&!broken){
      const request=performance.now();
      const file=token.file=new Audio();
      file.addEventListener('playing',current(()=>{
        clearTimeout(token.timer);
        token.timer=setTimeout(reject,45000);
        begin(job,performance.now()-request,'Recording');
      }),{once:true});
      file.addEventListener('error',reject,{once:true});
      file.addEventListener('ended',done,{once:true});
      token.timer=setTimeout(reject,5500);
      try{
        file.src=url;
        if(context?.state==='running')connect(context.createMediaElementSource(file));
        file.play().catch(reject);
      }catch{reject()}
      return;
    }
    let label=broken?'Recording unavailable · Caption':'Caption';
    if(enabled&&context&&context.state!=='closed'&&!broken){
      try{
        const osc=context.createOscillator(),gain=context.createGain(),t=context.currentTime;
        token.nodes.push(osc);
        osc.frequency.value=job.to==='first'?554:370;
        gain.gain.setValueAtTime(0,t);
        gain.gain.linearRampToValueAtTime(.055,t+.016);
        gain.gain.exponentialRampToValueAtTime(.0001,t+.36);
        osc.connect(gain);
        connect(gain);
        osc.start(t);
        osc.stop(t+.4);
        label='Caption · Cue tone';
      }catch{/* Captions still work if audio is disabled by the device. */}
    }
    begin(job,null,label);
    token.timer=setTimeout(done,Math.max(1750,Math.min(10000,job.text.length*40)));
  }
  function move(x,from){
    if(voice?.pan)voice.pan.pan.value=Math.max(-.9,Math.min(.9,(from-x)/6));
  }
  return {play,stop,sound,move,fail};
}
