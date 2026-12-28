// The audio worklet copies mono PCM to this device and sends no signal
// to the speakers. The capture clock drives the cue picture.
export function startLine({count,level,report,finish}){
  let active=true,stream,context,node,timer,capturing=false,stopping=false;
  let size=0,peak=0,notice='';
  const chunks=[];
  function end(reason=''){
    if(!active)return;
    active=false;clearTimeout(timer);
    if(node){node.port.onmessage=null;node.disconnect();}
    stream?.getTracks().forEach(t=>t.stop());
    if(context)void context.close().catch(()=>{});
    const pcm=size>=4800?new Int16Array(size):null;
    if(pcm){
      let offset=0;
      for(const block of chunks){pcm.set(block,offset);offset+=block.length;}
    }
    finish(pcm,reason||(pcm?peak<100?'No clear input. Check your microphone.':'Listen, then keep the take or discard it.':
      size?'Speak for at least a tenth of a second.':'Recording cancelled.'));
  }
  function stop(reason){
    if(!active||stopping)return;
    if(!capturing){end(reason);return;}
    stopping=true;notice=reason||'';
    node.port.postMessage('stop');
    clearTimeout(timer);
    timer=setTimeout(()=>end(reason||'Input interrupted. Check the end of this take.'),700);
  }
  async function open(){
    if(!active)return;
    report('Allow microphone access on this device.');
    try{
      context=new AudioContext({sampleRate:48000});
      if(context.sampleRate!==48000||!context.audioWorklet)throw Error('Unsupported device');
      const mic=navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false}).then(s=>{
        if(active)stream=s;
        else s.getTracks().forEach(t=>t.stop());
      });
      await Promise.all([mic,context.resume(),context.audioWorklet.addModule('/voice-input.js')]);
      if(!active)return;
      const track=stream.getAudioTracks()[0];
      if(!track||track.readyState!=='live')throw Error('Input unavailable');
      node=new AudioWorkletNode(context,'voice-input',{
        channelCount:1,channelCountMode:'explicit',processorOptions:{limit:24}
      });
      context.createMediaStreamSource(stream).connect(node).connect(context.destination);
      track.onended=()=>stop('Microphone disconnected.');
      node.onprocessorerror=()=>end('Input interrupted. Check your microphone.');
      node.port.onmessage=({data:{block,done}})=>{
        if(!active)return;
        if(block.length){
          chunks.push(block);size+=block.length;
          let high=0;
          for(const v of block)high=Math.max(high,Math.abs(v));
          peak=Math.max(high,peak);
          level(high/32768,size);
        }
        if(done)end(stopping?notice:'24-second limit reached. Review the take.');
      };
      let beats=3;
      const cue=()=>{
        if(!active)return;
        if(beats){
          count(beats--);
          timer=setTimeout(cue,600);return;
        }
        capturing=true;
        count(0);
        node.port.postMessage('start');
        timer=setTimeout(()=>stop('Check your input device.'),26000);
      };
      cue();
    }catch{
      end('Could not start the microphone. Allow it on localhost or HTTPS, or use a pinned voice.');
    }
  }
  // Set the caller's handle before any device check can fail.
  queueMicrotask(open);
  return {stop,end};
}
