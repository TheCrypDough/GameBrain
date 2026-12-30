import {waveBlob} from '../voice-wave.js';
import {startLine} from './stage-capture.mjs';
import {voiceFor,analyze,voiceMix,perFrame,sampleRate} from './stage-voice.mjs';

export function recordingBooth({el,base,state,pause,redraw,keep}){
  const dialog=el('mic');
  if(!dialog)return {pending:()=>false};
  const monitor=el('monitor'),ctx=monitor.getContext('2d');
  const title=el('take-name'),wav=el('wav'),meter=el('meter');
  let role,start,end,session,take,saving=false,audio,source,playing=false;
  let frame,raf,next;
  const report=msg=>{el('mic-state').textContent=msg;};
  const elapsed=samples=>{
    el('elapsed').textContent=(samples/sampleRate).toFixed(2)+' s · f'+(Math.min(end-1,start+Math.floor(samples/perFrame))+1);
  };
  function show(n,mouths){
    n=Math.min(n,end-1);
    try{
      const {draw,boothFrame}=state();
      if(!draw)throw Error();
      const picture=boothFrame(n,mouths);
      if(monitor.width!==picture.width||monitor.height!==picture.height){
        monitor.width=picture.width;monitor.height=picture.height;
      }
      ctx.drawImage(picture,0,0,monitor.width,monitor.height);
      frame=n;
    }catch{
      monitor.hidden=true;
    }
  }
  function mode(status){
    el('begin').hidden=status!=='idle';
    el('stop').hidden=status!=='input';
    el('stop').textContent='Cancel input';
    el('close').hidden=status!=='idle';
    el('audition').hidden=!['review','saving'].includes(status);
    for(const input of [title,el('clear-line'),el('keep-line'),el('review-line')])input.disabled=status==='saving';
    meter.value=0;
    el('mic-tip').textContent=status==='review'||status==='saving'?
      'Keep pins this WAV to your project and places it on '+role.toUpperCase()+' at frame '+(start+1)+
      '. It replaces only the selected line in this draft. Save the scene to retain timing.':
      'Follow the silent picture. Speak after the count. Your microphone starts only when you ask. A take stays on this device until you keep it.';
  }
  function releaseAudio(){
    playing=false;
    cancelAnimationFrame(raf);raf=0;
    if(source){
      source.onended=null;
      try{source.stop();}catch{ /* Setup failed before playback. */ }
      source.disconnect();source=null;
    }
    if(audio){void audio.close().catch(()=>{});audio=null;}
    el('review-line').textContent='Play with picture';
  }
  function clear(){
    releaseAudio();
    if(take)URL.revokeObjectURL(wav.href);
    wav.removeAttribute('href');
    take=null;
  }
  function finish(pcm,reason){
    cancelAnimationFrame(raf);raf=0;session=null;
    elapsed(pcm?.length??0);
    if(pcm){
      const line=voiceFor('local',start);
      line.volume=100;
      const data=analyze(pcm);
      const {mouths}=voiceMix({[role]:line},new Map([['local',data]]),end);
      take={pcm,mouths,blob:waveBlob(pcm,sampleRate)};
      wav.href=URL.createObjectURL(take.blob);
      mode('review');
      show(start,mouths);
      report(reason+(data.count>end-start?' The scene ends before the take does. The WAV keeps it all.':''));
      el('review-line').focus();
    }else{
      mode('idle');show(start,{});report(reason);
    }
  }
  el('booth').onclick=()=>{
    const {side,frame,clock,actor,busy,draw}=state();
    if(busy||dialog.open)return;
    pause();
    role=side;start=frame;end=clock.frames;
    title.value=actor.slice(0,66)+' · frame '+(start+1);
    el('reader').textContent=role.toUpperCase()+' · '+actor;
    const words=el('dialogue')?.open?el('line-copy').textContent:'';
    el('prompt').textContent=words;
    el('prompt').hidden=!words;
    monitor.width=clock.width/2;monitor.height=clock.height/2;
    monitor.hidden=!draw;
    elapsed(0);mode('idle');
    report('From frame '+(frame+1)+' · '+((end-frame)/24).toFixed(2)+' s left in picture. Record up to 24 s.');
    dialog.showModal();show(start,{});
  };
  el('begin').onclick=()=>{
    if(session||take||saving)return;
    mode('input');el('stop').focus();
    session=startLine({finish,report,
      count:n=>{
        report(n?'Ready · '+n:'Recording');
        if(!n)el('stop').textContent='Stop';
      },
      level:(peak,samples)=>{
        meter.value=peak;elapsed(samples);
        next=Math.min(end-1,start+Math.floor(samples/perFrame));
        if(raf||next===frame)return;
        raf=requestAnimationFrame(()=>{raf=0;show(next,{});});
      }});
  };
  el('stop').onclick=()=>session?.stop();
  el('review-line').onclick=()=>{
    if(playing){releaseAudio();show(start,take.mouths);elapsed(0);return;}
    if(!take||saving)return;
    try{
      const {pcm,mouths}=take;
      audio=new AudioContext();
      void audio.resume().catch(()=>{});
      const buffer=audio.createBuffer(1,pcm.length,sampleRate);
      const channel=buffer.getChannelData(0);
      for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/32768;
      source=audio.createBufferSource();source.buffer=buffer;source.connect(audio.destination);
      const time=audio.currentTime+.025;
      source.onended=()=>{releaseAudio();elapsed(pcm.length);show(start,mouths);};
      playing=true;el('review-line').textContent='Stop playback';
      source.start(time);
      const began=performance.now();
      function animate(){
        if(!playing)return;
        if(audio.state!=='running'&&performance.now()-began>1200){
          releaseAudio();report('Enable browser sound or download the WAV.');return;
        }
        const samples=Math.min(pcm.length,Math.max(0,audio.currentTime-time)*sampleRate);
        const n=Math.min(end-1,start+Math.floor(samples/perFrame));
        elapsed(samples);
        if(n!==frame)show(n,mouths);
        raf=requestAnimationFrame(animate);
      }
      show(start,mouths);animate();
    }catch{releaseAudio();report('Enable sound in this browser to audition the take.');}
  };
  el('clear-line').onclick=()=>{
    if(saving)return;
    clear();elapsed(0);mode('idle');show(start,{});
    report('Take discarded. Ready for another pass.');el('begin').focus();
  };
  el('keep-line').onclick=async()=>{
    if(!take||saving||!title.reportValidity())return;
    const label=title.value.trim();
    if(!label){report('Name the take first.');title.focus();return;}
    const body=new FormData();
    body.append('title',label);body.append('audio',take.blob,'voice-take.wav');
    releaseAudio();saving=true;mode('saving');report('Saving to the project Library…');
    try{
      const answer=await fetch(base+'/content/record-voice',{method:'POST',headers:{Accept:'application/json'},body,redirect:'error'});
      const result=await answer.json();
      if(!answer.ok||typeof result.versionId!=='string'||
         !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(result.versionId)){
        mode('review');report(result.error||'Check the title, then save again.');return;
      }
      if(!keep(role,start,label,result.versionId)){
        mode('review');report('The WAV was pinned. Check your scene before trying this mark again.');return;
      }
      clear();dialog.close();
    }catch{
      mode('review');report('Could not confirm the save. Retry with the same name or download the WAV.');
    }finally{saving=false;}
  };
  el('close').onclick=()=>{if(!session&&!take&&!saving)dialog.close();};
  dialog.oncancel=e=>{
    if(!session&&!take&&!saving)return;
    e.preventDefault();
    if(session)session.stop();
    else if(!saving){releaseAudio();report('Keep or discard this take before closing.');}
  };
  dialog.onclose=redraw;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&dialog.open){session?.stop('Input stopped when you left the tab.');releaseAudio();}
  });
  window.addEventListener('pagehide',e=>{
    session?.end('Input interrupted.');releaseAudio();
    if(!e.persisted)clear();
  });
  return {pending:()=>!!(session||take||saving)};
}
