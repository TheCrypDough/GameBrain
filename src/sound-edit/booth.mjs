import {get} from './view.mjs';
import {hz} from './mix.mjs';

export function booth(transport,settings,accept){
  const modal=get('booth'),open=get('record'),start=get('record-start'),stop=get('record-stop');
  const close=get('record-close'),line=get('record-note'),video=get('record-film'),meter=get('record-meter');
  const report=s=>line.textContent=s;
  let active,setup;
  function reset(session){
    if(session!==active||!session)return;
    active=null;
    clearTimeout(session.timer);clearInterval(session.countdown);
    if(session.node){session.node.port.onmessage=null;session.node.disconnect();session.node.port.close();}
    session.input?.disconnect();
    session.stream?.getTracks().forEach(track=>track.stop());
    if(session.ctx)void session.ctx.close().catch(()=>{});
    video.pause();
    if(!video.hidden)video.currentTime=setup.offset;
    start.disabled=false;stop.hidden=true;meter.value=0;
  }
  function finish(session){
    if(!session||session!==active)return;
    const n=session.n;reset(session);
    if(n<hz*.04){report('Try a longer sound.');return;}
    try{
      const buffer=new AudioBuffer({numberOfChannels:1,length:n,sampleRate:hz});
      const out=buffer.getChannelData(0);
      let p=0;
      for(const block of session.blocks)for(const sample of block)out[p++]=sample/32768;
      accept(setup,buffer);
      modal.close();
    }catch(error){report(error.message);}
  }
  function halt(){
    const session=active;
    if(!session||session.stopping)return;
    if(!session.live){reset(session);report('Recording cancelled.');return;}
    session.stopping=true;
    clearTimeout(session.timer);
    session.node.port.postMessage('stop');
    session.stream.getTracks().forEach(t=>t.stop());
    session.timer=setTimeout(()=>finish(session),400);
  }
  function fail(session,text){
    if(session!==active)return;
    reset(session);report(text);
  }
  function go(session){
    if(session!==active)return;
    clearInterval(session.countdown);
    session.live=true;
    session.node.port.postMessage('start');
    report('Recording…');stop.textContent='Stop and add';
    if(!video.hidden)void video.play().catch(()=>{});
    session.timer=setTimeout(halt,setup.seconds*1000+300);
  }
  function count(session){
    let n=2;
    report('Ready in '+n+'…');
    session.countdown=setInterval(()=>{
      if(active!==session)return;
      if(!--n)go(session);else report('Ready in '+n+'…');
    },1000);
  }
  async function begin(){
    if(active)return;
    const session=active={blocks:[],n:0};
    start.disabled=true;stop.hidden=false;stop.textContent='Cancel';stop.focus();
    report('Waiting for microphone access…');
    try{
      const ctx=session.ctx=new AudioContext({sampleRate:hz});
      const resumed=ctx.resume();
      const permit=navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:false,
        autoGainControl:false,echoCancellation:false},video:false}).then(stream=>{
        if(active!==session){stream.getTracks().forEach(t=>t.stop());return;}
        session.stream=stream;
      });
      await Promise.all([resumed,permit,ctx.audioWorklet.addModule('/voice-input.js')]);
      if(active!==session)return;
      if(ctx.sampleRate!==hz)throw new Error();
      const mic=session.input=ctx.createMediaStreamSource(session.stream);
      const node=session.node=new AudioWorkletNode(ctx,'voice-input',{
        channelCount:1,channelCountMode:'explicit',processorOptions:{limit:setup.seconds}
      });
      node.port.onmessage=({data:{block,done}})=>{
        if(active!==session)return;
        let peak=0;
        for(const v of block)peak=Math.max(peak,Math.abs(v));
        session.blocks.push(block);session.n+=block.length;
        meter.value=peak/32768;
        report('Recording · '+(session.n/hz).toFixed(1)+' s');
        if(done)finish(session);
      };
      node.onprocessorerror=()=>fail(session,'Could not capture a clean take. Try again.');
      session.stream.getAudioTracks()[0].onended=()=>{if(active===session)halt();};
      mic.connect(node);node.connect(ctx.destination);
      if(get('count').checked)count(session);else go(session);
    }catch{
      fail(session,'No microphone is available. Check site permission or open a recording from this device.');
    }
  }
  open.onclick=()=>{
    transport.stop();setup=settings();
    if(!setup)return;
    const guide=get('picture');
    video.hidden=guide.hidden;
    if(!video.hidden){
      video.src=guide.src;video.muted=true;video.currentTime=setup.offset;
    }
    get('record-where').textContent=setup.kind+' · frame '+setup.at+' · up to '+setup.seconds.toFixed(2)+' s';
    const supported=window.isSecureContext&&navigator.mediaDevices?.getUserMedia&&window.AudioWorkletNode;
    start.disabled=!supported;
    report(supported?'Ready. Allow microphone access when you start.':'For microphone access use localhost or a secure connection. You can still open audio files.');
    modal.showModal();
  };
  start.onclick=begin;stop.onclick=halt;
  close.onclick=()=>{reset(active);modal.close();};
  modal.oncancel=()=>reset(active);
  modal.onclose=()=>{reset(active);video.removeAttribute('src');video.load();};
  window.addEventListener('pagehide',()=>reset(active));
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)halt();});
}
