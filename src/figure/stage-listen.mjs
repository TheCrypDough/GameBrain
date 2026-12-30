import {recordings} from './stage-cues.mjs';
import {sampleRate,analyze,sourceFrames,perFrame,voiceMix} from './stage-voice.mjs';

const retry='Recheck the original MP3 or WAV pin, then retry in Voices.';
async function loadLine(url,id,signal){
  const response=await fetch(url+'?voice='+id,{signal});
  if(!response.ok||response.headers.get('content-type')!=='application/octet-stream')throw Error(retry);
  const buffer=await response.arrayBuffer();
  if(buffer.byteLength===0||buffer.byteLength%2||buffer.byteLength>sourceFrames*perFrame*2)throw Error(retry);
  return analyze(new Int16Array(buffer),response.headers.get('X-GameBrain-Mouth'));
}

// Only hold the sources for the two active marks. Edits and scrubbing
// share one cached mix. A replacement line invalidates late replies.
export function listener(url,refresh){
  let ctx,node,mixed,key,error='';
  const loading=new Map(),sources=new Map(),failed=new Set();
  function needed(sound,frames,balance,cues){
    const ids=new Set(recordings(sound,cues).map(v=>v.version));
    for(const [id,task] of loading)if(!ids.has(id)){
      loading.delete(id);task.abort();
    }
    for(const id of sources.keys())if(!ids.has(id))sources.delete(id);
    for(const id of failed)if(!ids.has(id))failed.delete(id);
    for(const id of ids){
      // Re-enter on completion. Leave a host slot for simultaneous
      // scrubbing or a crew review while opening a longer conversation.
      if(loading.size>=3)break;
      if(sources.has(id)||loading.has(id)||failed.has(id))continue;
      const controller=new AbortController();
      loading.set(id,controller);
      loadLine(url,id,controller.signal).then(take=>{
        if(!controller.signal.aborted)sources.set(id,take);
      },()=>{
        if(!controller.signal.aborted)failed.add(id);
      }).finally(()=>{
        if(controller.signal.aborted)return;
        loading.delete(id);
        refresh();
      });
    }
    error=failed.size?retry:loading.size?'Opening the recording…':'';
    const next=(sound||cues)&&!error?JSON.stringify([sound,frames,balance,cues]):null;
    if(next===null||key!==next){
      mixed=null;key=null;
      if(next){
        try{mixed=voiceMix(sound,sources,frames,balance,cues);key=next;}
        catch(e){error=e.message;}
      }
    }
    return mixed;
  }
  function stop(){
    if(node){node.stop();node.disconnect();node=null;}
  }
  function clock(frame,end){
    stop();
    if(!mixed){
      const start=performance.now();
      return ()=>frame+Math.max(0,performance.now()-start)*.024;
    }
    ctx??=new AudioContext();
    if(ctx.state!=='running')void ctx.resume().catch(()=>{});
    const t=ctx.createBuffer(1,mixed.pcm.length,sampleRate);
    const dst=t.getChannelData(0);
    for(let i=0;i<dst.length;i++)dst[i]=mixed.pcm[i]/32768;
    node=ctx.createBufferSource();node.buffer=t;node.connect(ctx.destination);
    const start=ctx.currentTime+.025,created=performance.now();
    node.start(start,frame/24,(end-frame)/24);
    return ()=>{
      if(ctx.state!=='running'&&performance.now()-created>1200)return NaN;
      return frame+Math.max(0,ctx.currentTime-start)*24;
    };
  }
  function close(){
    stop();
    for(const c of loading.values())c.abort();
    sources.clear();loading.clear();failed.clear();mixed=null;key=null;
    if(ctx)void ctx.close();
  }
  return {needed,stop,clock,close,sources,message:()=>error,mix:()=>mixed,
    retry(){failed.clear();refresh();}};
}
