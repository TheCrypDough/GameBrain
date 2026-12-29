import {signals} from '../figure/signals.mjs';
import {sampleRate,phaseSounds,moveSound,singleSound,wave} from './sounds.mjs';

// No AudioContext until a listener explicitly asks to hear something.
// Audition one cue independently of the player's mute preference.
export function liveSound(get,data){
  const toggle=get('audio'),note=get('audio-note'),preview=get('listen'),save=get('wav');
  const voices=new Set();
  let context,on=false;
  function hush(){
    for(const voice of voices)voice.stop();
    voices.clear();
  }
  function display(){
    toggle.textContent=on?'Sound on':'Sound off';
    toggle.setAttribute('aria-pressed',String(on));
    note.textContent=data.signal?signals[data.signal][0]+' · guard opens':'Game effects';
    if(preview)preview.disabled=save.disabled=!data.signal;
  }
  function blocked(){
    on=false;hush();display();
    note.textContent='Audio unavailable. Follow the on-screen cue.';
  }
  function ready(){
    try{
      context??=new AudioContext();
      if(context.state!=='running')context.resume().catch(blocked);
      return true;
    }catch{blocked();return false;}
  }
  function sound(name,tick){
    if(voices.size>=8)return;
    try{
      const samples=singleSound(name,tick);
      const buffer=context.createBuffer(1,samples.length,sampleRate);
      buffer.copyToChannel(samples,0);
      const voice=context.createBufferSource();
      voice.buffer=buffer;
      voice.connect(context.destination);
      voice.onended=()=>{voices.delete(voice);voice.disconnect();};
      voice.start();voices.add(voice);
    }catch{blocked();}
  }
  toggle.onclick=()=>{
    hush();
    if(on)on=false;
    else if(ready())on=true;
    else return;
    display();
  };
  function audition(kind){
    hush();
    if(Object.hasOwn(signals,kind)&&ready())sound(kind);
  }
  if(preview){
    preview.onclick=()=>audition(data.signal);
    save.onclick=()=>{
      if(!data.signal)return;
      const pcm=Int16Array.from(singleSound(data.signal),v=>Math.round(v*32767));
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([wave(pcm)],{type:'audio/wav'}));
      link.download='gamebrain-'+data.signal+'-cue.wav';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
    };
  }
  window.addEventListener('pagehide',event=>{
    hush();
    if(!event.persisted)context?.close().catch(()=>{});
  });
  display();
  return {
    hush,display,audition,
    tick(state,wasHit){
      if(on)for(const name of phaseSounds(state,wasHit,data))sound(name,state.total);
    },
    action(key,tick){
      const name=moveSound(key);
      if(on&&name)sound(name,tick);
    }
  };
}
