import {lineMotion} from '../figure/stage-voice.mjs';
import {listenForActions} from './film.mjs';

// The project provides verified stereo PCM. Copy samples directly to avoid
// decoder padding, network timing or a media autoplay policy on the tick.
function pcm(ctx,raw){
  const bytes=new DataView(raw);
  if(bytes.byteLength<48||bytes.byteLength>44+30*48000*4||(bytes.byteLength-44)%4||
    bytes.getUint32(0)!==0x52494646||bytes.getUint32(8)!==0x57415645||bytes.getUint16(20,true)!==1||
    bytes.getUint16(22,true)!==2||bytes.getUint32(24,true)!==48000||bytes.getUint16(34,true)!==16||
    bytes.getUint32(36)!==0x64617461||bytes.getUint32(40,true)!==bytes.byteLength-44)
    throw new Error('Pin a fresh stereo WAV in Sound edit.');
  const size=(bytes.byteLength-44)/4,clip=ctx.createBuffer(2,size,48000);
  for(let c=0;c<2;c++){
    const samples=clip.getChannelData(c);
    for(let i=0;i<size;i++)samples[i]=bytes.getInt16(44+i*4+c*2,true)/32768;
  }
  return clip;
}
function unpack(encoded){
  const raw=atob(encoded),out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out.buffer;
}

const players=new WeakMap();
export const playerFor=root=>players.get(root);
export function actionMonitor(root,load,message,shape){
  const get=id=>root.querySelector('[data-cue-'+id+']');
  const power=get('power'),caption=get('now'),show=get('captions');
  const voices=new Map(),clips=new Map();
  let context,master,enabled=false,turn=0,actions=[],timer;
  let lineTurn=0,currentLine=null,sameTurn='';
  const notice=()=>root.dispatchEvent(new Event('gb-sound-state'));
  const motion=new WeakMap();
  let reading=null,rehearsal=false;
  function perform(voice,clip,event,preview){
    const cue=event.slice(4),frames=motion.get(clip);
    if(!frames)return;
    const start=context.currentTime;
    const elapsed=()=>Math.max(0,context.currentTime-start);
    const read=()=>{
      const n=Math.floor(elapsed()*24);
      return frames.opening[n]??0;
    };
    const width=()=>frames.width?.[Math.floor(elapsed()*24)]??100;
    reading={voice,preview};
    root.dispatchEvent(new CustomEvent('gb-quest-voice',{detail:{preview,cue,read,width,elapsed}}));
  }
  function release(voice){
    if(!reading||reading.voice!==voice)return;
    const {preview}=reading;
    reading=null;
    root.dispatchEvent(new CustomEvent('gb-quest-voice',{detail:{preview,read:null}}));
  }
  function stopLine(){
    lineTurn++;
    if(currentLine){
      const voice=voices.get(currentLine);
      release(voice);voice?.stop();voices.delete(currentLine);
      currentLine=null;
      endCaption();
    }
  }
  function silence(){
    stopLine();
    for(const voice of voices.values()){release(voice);voice.stop();}
    rehearsal=false;
    voices.clear();
  }
  const previewButton=get('preview');
  const audition=root.querySelector('[data-q-audition]');
  const resetPreview=(text='Listen')=>{
    if(previewButton)previewButton.textContent=text;
    if(audition)audition.textContent=text;
  };
  function stop(){
    resetPreview();
    turn++;enabled=false;silence();clips.clear();
    power.setAttribute('aria-pressed','false');power.textContent='Action sounds off';notice();
  }
  function endCaption(){clearTimeout(timer);caption.textContent='';}
  function start(key,clip,event=key){
    if(document.hidden)return;
    voices.get(key)?.stop();
    if(voices.size>=4){
      const first=voices.keys().next().value;
      release(voices.get(first));voices.get(first).stop();voices.delete(first);
    }
    const voice=context.createBufferSource();
    voice.buffer=clip;
    voice.connect(master);
    voices.set(key,voice);
    voice.onended=()=>{
      release(voice);voice.disconnect();
      if(voices.get(key)!==voice)return;
      voices.delete(key);
      if(key==='preview'){resetPreview();rehearsal=false;}
    };
    voice.start();
    if(event.startsWith('say-'))perform(voice,clip,event,key==='preview');
  }
  function hear(events){
    const hits=actions.filter(a=>events.includes(a.event));
    if(!hits.length)return;
    if(show.checked){
      endCaption();
      const line=events[0]?.startsWith('say-');
      const labels=hits.map(a=>a.caption);
      if(line&&sameTurn)labels.unshift(sameTurn);
      caption.textContent=labels.join(' · ');
      if(!line){sameTurn=caption.textContent;queueMicrotask(()=>{sameTurn='';});}
      timer=setTimeout(endCaption,Math.max(1700,...hits.map(a=>(clips.get(a.clip)?.duration||0)*1000)));
    }
    if(enabled)for(const action of hits)start(action.event,clips.get(action.clip));
  }
  async function unlock(){
    if(!context){
      context=new AudioContext({latencyHint:'interactive'});
      master=context.createGain();
      master.gain.value=.65;
      master.connect(context.createDynamicsCompressor()).connect(context.destination);
    }
    await context.resume();
  }
  async function listen(one,event='preview',take=null,timing,startAt=0){
    if(document.hidden)return;
    if(one!=null&&voices.has('preview')){stop();return;}
    stop();const at=turn,preview=one!=null;
    rehearsal=preview&&event.startsWith('say-');
    try{
      message('Loading action sounds…');
      await unlock();
      if(at!==turn)return;
      const ids=preview?[one]:[...new Set(actions.map(a=>a.clip))];
      const ready=new Map();
      for(const id of ids){
        const data=take??await load(id);
        if(at!==turn)return;
        const clip=pcm(context,data);
        if(preview?rehearsal:actions.some(a=>a.clip===id&&a.event.startsWith('say-')))
          motion.set(clip,(!take&&shape?.(id,new DataView(data)))||lineMotion(new DataView(data),timing,startAt));
        ready.set(id,clip);
      }
      message('');
      if(preview){start('preview',ready.get(one),event);resetPreview('Stop');return true;}
      for(const [id,clip] of ready)clips.set(id,clip);
      enabled=true;notice();
      power.textContent='Action sounds on';power.setAttribute('aria-pressed','true');
    }catch{
      if(at===turn){stop();message('Sound unavailable. Check this mix and audio access. Captions still work.');}
    }
  }
  power.onclick=()=>{if(enabled){stop();message('');}else void listen();};
  show.onchange=()=>{if(!show.checked)endCaption();};
  const pause=()=>{
    turn++; // A slow read must not start a private recording after leaving.
    resetPreview();silence();endCaption();message('');
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',()=>{pause();stop();});
  const api={
    stopLine,
    ready:()=>enabled,
    hasLine:cue=>!!cue&&actions.some(a=>a.event==='say-'+cue),
    async speak(cue,manual=false){
      if(!api.hasLine(cue)||document.hidden)return;
      stopLine();
      if(manual&&!enabled){
        const loading=listen(null),ticket=lineTurn;
        await loading;
        if(ticket!==lineTurn||!enabled||document.hidden)return;
      }
      currentLine='say-'+cue;
      hear([currentLine]);
    },
    stop,
    tryTake:(data,event,timing,start)=>listen('local',event,data,timing,start),
    preview:listen,
    endRehearsal(){if(rehearsal){stop();message('');}},
    assign(rows){
      stop();endCaption();actions=rows;
      get('bar').hidden=!actions.length;
      listenForActions(actions.length?hear:null);notice();
    }
  };
  players.set(root,api);
  return api;
}

export function playSounds(root){
  const area=root.querySelector('[data-lv-sounds]');
  if(!area)return;
  const {clips,actions,lips}=JSON.parse(area.dataset.lvSounds);
  area.remove();
  const say=text=>{root.querySelector('[data-cue-now]').textContent=text;};
  actionMonitor(root,i=>unpack(clips[i]),say,i=>lips?.[i]).assign(actions);
}
