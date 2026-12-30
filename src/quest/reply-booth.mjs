import {startLine} from '../figure/stage-capture.mjs';
import {projectReadings} from './reply-sources.mjs';
import {voiceWave,hz,maxTime} from '../sound-edit/mix.mjs';
import {priceHint,replies,response,singleLine} from './replies.mjs';

// The editable range is in hundredths of a second. Keep the final
// fractional interval so an untouched recording ends at its last sample.
const step=hz/100;
// Suggest edges only. Preserve pauses in the middle and leave a little
// room for soft starts, breaths and consonants at the end of a phrase.
export function quietEdges(samples){
  const frames=Math.ceil(samples.length/step);
  const levels=[];
  let high=0;
  for(let n=0;n<frames;n++){
    let square=0;
    const until=Math.min((n+1)*step,samples.length);
    for(let i=n*step;i<until;i++)square+=samples[i]*samples[i];
    const rms=Math.sqrt(square/step);
    levels.push(rms);high=Math.max(high,rms);
  }
  const floor=Math.max(98,high*.018);
  const start=levels.findIndex(v=>v>floor);
  if(start<0)return null;
  const end=levels.findLastIndex(v=>v>floor)+1;
  return [Math.max(0,start-10),Math.min(frames,end+18)];
}

function waveform(pcm,width){
  const bars=new Float32Array(width/4);
  let peak=.02;
  for(let i=0;i<pcm.length;i++){
    const at=Math.floor(i*bars.length/pcm.length);
    const value=Math.abs(pcm[i]/32768);
    if(value>bars[at])bars[at]=value;
    peak=Math.max(peak,value);
  }
  return bars.map(v=>v/peak);
}

export function replyBooth({root,q,game,monitor,budget,assign,feedback,pause,origin}){
  const dialog=q('studio');
  if(!dialog)return;
  const trigger=q('booth'),script=q('try-face').closest('.qr-reading');
  const start=q('mic-begin'),stop=q('mic-stop'),exit=q('mic-exit'),keep=q('pin-voice');
  const trim=q('quiet-ends');
  const title=q('take-title'),hear=q('hear-take'),redo=q('redo'),file=q('wav'),full=q('full');
  const from=q('in'),to=q('out'),canvas=q('wave'),ctx=canvas.getContext('2d');
  const report=text=>{q('mic-state').textContent=text;};
  const base=root.dataset.project;
  let session,take,saving=false,cue,words,edge,playing=false;
  let first=0,last=0,limit=0,bars,frame;
  let borrowing=false,source,timing;
  const library=q('library');
  const voices=projectReadings({q,base,origin,report,words:()=>words,
    receive(pcm,receipt,old,mouth){
      timing=mouth;
      source=receipt;
      const note=pcm.length===hz*60?'First 60 seconds. ':'';
      finish(pcm,note+(mouth?'Speech timing available. Try the line with the face.':'Select the line and check the performance.')+' The original stays pinned.');
      if(old&&old.end<=pcm.length)select(old.start/step,Math.ceil(old.end/step));
    }
  });

  function mode(){
    q('mic-ready').hidden=borrowing||!!take||!!session;
    q('borrow').hidden=!borrowing||!!take;
    redo.textContent=borrowing?'Back to list':'Discard';
    q('mic-live').hidden=!session;
    q('take').hidden=!take;
    exit.disabled=!!session||saving||!!take;
    for(const b of [from,to,hear,redo,full,file,keep,title])b.disabled=saving;
    if(take)select(first,last);
  }
  function draw(){
    const {width:w,height:h}=canvas;
    const left=first/limit*w,right=last/limit*w;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#1f4942';ctx.fillRect(left,0,right-left,h);
    for(let i=0;i<bars.length;i++){
      const size=Math.max(2,Math.round(bars[i]*(h-16)));
      ctx.fillStyle=4*i<left||4*i>=right?'#587174':'#98ebca';
      ctx.fillRect(i*4,(h-size)/2,3,size);
    }
    ctx.fillStyle='#ffda8b';
    for(const x of [left,right])ctx.fillRect(Math.min(w-5,Math.max(0,x-2)),0,5,h);
  }
  function bounds(){
    return [first*step,Math.min(take.length,last*step)];
  }
  function select(a,b,field){
    first=a;last=b;
    if(field!==from)from.value=(a/100).toFixed(2);
    if(field!==to)to.value=(b/100).toFixed(2);
    const [lo,hi]=bounds(),length=hi-lo;
    const short=length<hz/10,long=length>maxTime*hz;
    const fits=length<=budget();
    q('length').textContent=long?'Select 30 s or less':short?'Use at least 0.10 s':(length/hz).toFixed(2)+' s'+
      (fits?'':' · '+(Math.floor(budget()/step)/100).toFixed(2)+' s available');
    hear.disabled=file.disabled=saving||short||long;
    keep.disabled=saving||short||!fits;
    trim.disabled=saving;
    full.disabled=saving||a===0&&b===limit;
    draw();
  }
  function stopDrawing(){
    playing=false;cancelAnimationFrame(frame);hear.textContent='Play with face';
    if(take)draw();
  }
  function quiet(){
    stopDrawing();monitor.endRehearsal();
  }
  function change(field,x){
    if(!take||saving||!Number.isFinite(x))return;
    quiet();
    if(field===from){
      const high=Math.floor((Math.min(take.length,last*step)-hz/10)/step);
      select(Math.min(high,Math.max(0,x)),last,field);
    }else select(first,Math.min(limit,Math.max(first+10,x)),field);
  }
  for(const field of [from,to]){
    field.oninput=()=>change(field,Math.round(field.valueAsNumber*100));
    field.onchange=field.onblur=()=>{if(take)select(first,last);};
  }
  const position=e=>Math.round((e.clientX-canvas.getBoundingClientRect().left)*limit/canvas.getBoundingClientRect().width);
  const move=e=>{
    if(!edge||saving||!take||!canvas.hasPointerCapture(e.pointerId))return;
    change(edge,position(e));select(first,last);
  };
  canvas.onpointerdown=e=>{
    if(saving||!take||!e.isPrimary||e.button!==0)return;
    const n=position(e);
    edge=Math.abs(n-first)<Math.abs(n-last)?from:to;
    canvas.setPointerCapture(e.pointerId);move(e);
  };
  canvas.onpointermove=move;
  canvas.onlostpointercapture=()=>{edge=null;};
  full.onclick=()=>{quiet();select(0,limit);report('Whole take selected.');};
  trim.onclick=()=>{
    if(!take||saving)return;
    quiet();
    const edges=quietEdges(take);
    if(!edges){report('No clear voice detected. Try a louder take.');return;}
    const [a,b]=edges;
    if(a===0&&b===limit){report('No quiet ends detected. Your selection is unchanged.');return;}
    select(a,b);report('Listen to both ends. Reset restores the full take.');
  };

  function finish(pcm,notice){
    session=null;take=pcm;
    if(pcm){
      first=0;last=limit=Math.ceil(pcm.length/step);
      bars=waveform(pcm,canvas.width);
      from.max=to.max=(limit/100).toFixed(2);
    }
    mode();report(notice);
    if(dialog.open)(take?(hear.disabled?from:hear):start).focus();
  }
  function prompt(){
    const {role,words:text}=response(game,cue);
    return {name:game[role],text:text.trim()};
  }
  function begin(fromLibrary){
    if(dialog.open||root.inert||saving||take||session)return;
    borrowing=fromLibrary;source=timing=null;
    if(document.hidden)return;
    cue=q('cue').value;
    if(!singleLine(game,cue)){feedback(priceHint);q('share-price').focus();return;}
    const {name,text}=prompt();
    if(!text){feedback('Write the line first.');q('spoken').focus();return;}
    words=text;title.value=(name+' · '+replies[cue][1]).slice(0,100);
    pause();monitor.stop();
    q('script').append(script);
    mode();report('Record a new take for '+name+'.');
    dialog.showModal();
    if(borrowing)voices.show();else start.focus();
  }
  trigger.onclick=()=>begin(false);
  library.onclick=()=>begin(true);
  start.onclick=()=>{
    if(borrowing||session||take||saving||!dialog.open)return;
    q('input-level').value=0;q('mic-time').textContent='';
    stop.textContent='Cancel';
    session=startLine({report,finish,
      count(n){report(n?'Get ready · '+n:'Recording');if(!n)stop.textContent='Stop recording';},
      level(peak,samples){
        q('input-level').value=peak;
        q('mic-time').textContent=(samples/hz).toFixed(1)+' s';
      }});
    mode();stop.focus();
  };
  stop.onclick=()=>session?.stop();
  function selection(){
    const pcm=take.subarray(...bounds());
    return voiceWave(pcm);
  }
  hear.onclick=async()=>{
    if(playing){quiet();return;}
    if(!take||saving)return;
    playing=true;hear.textContent='Stop playback';
    const ok=await monitor.tryTake(selection(),'say-'+cue,timing,bounds()[0]);
    if(!ok&&playing){quiet();report('Enable browser audio or download the selected WAV.');}
  };
  root.addEventListener('gb-quest-voice',({detail})=>{
    if(!dialog.open||!detail.preview||!playing)return;
    if(!detail.read){stopDrawing();return;}
    function tick(){
      if(!playing||!take)return;
      draw();
      const x=Math.min(last,first+detail.elapsed()*100)/limit*canvas.width;
      ctx.fillStyle='#fff';ctx.fillRect(Math.floor(x),0,4,canvas.height);
      frame=requestAnimationFrame(tick);
    }
    tick();
  });
  file.onclick=()=>{
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([selection()],{type:'audio/wav'}));
    link.download='GameBrain-'+cue+'.wav';link.href=url;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  redo.onclick=()=>{
    if(saving)return;
    quiet();take=bars=null;
    source=timing=null;mode();
    report(borrowing?'Choose another recording. Your draft is unchanged.':'Take discarded. Your earlier assignment is unchanged.');
    (borrowing?q('readings'):start).focus();
  };
  keep.onclick=async()=>{
    if(!take||saving||!title.reportValidity())return;
    const [lo,hi]=bounds();
    if(hi-lo>budget()){select(first,last);report('Trim a shorter selection or clear another sound.');return;}
    const name=title.value.trim();
    if(!name){report('Name the take first.');title.focus();return;}
    const same=()=>q('cue').value===cue&&singleLine(game,cue)&&prompt().text===words;
    if(!same()){report('The reply changed. Download the WAV and reopen the line.');return;}
    let body,url;
    if(source){
      url=base+'/levels?replyAudio=keep';
      body=new URLSearchParams({...source,title:name,line:words,start:lo,end:hi});
    }else{
      url=base+'/content/sounds/edit/pin';
      body=new FormData();
      body.append('title',name);
      body.append('mix',new Blob([selection()],{type:'audio/wav'}),'voice.wav');
    }
    quiet();saving=true;mode();report('Pinning this take to your project…');
    try{
      const res=await fetch(url,{method:'POST',redirect:'error',headers:{accept:'application/json'},body});
      const result=await res.json();
      if(!res.ok||typeof result.versionId!=='string'){
        report(result.error||'Check the take name and try again.');return;
      }
      if(!await assign(result.versionId,same)){
        report('Pinned to the Library. Your assignment did not change. Refresh sounds or retry with the same name.');return;
      }
      take=bars=null;dialog.close();
      feedback('Take assigned. Save the quest to keep this performance.');
    }catch{report('Could not confirm the save. Retry with the same name or download the WAV.');}
    finally{saving=false;mode();}
  };
  exit.onclick=()=>{voices.cancel();dialog.close();};
  dialog.oncancel=e=>{
    if(!session&&!take&&!saving){voices.cancel();return;}
    e.preventDefault();
    if(session)session.stop();
    else if(!saving){quiet();report(borrowing?'Choose Back to list to leave this recording.':'Keep or discard this take before closing.');}
  };
  dialog.onclose=()=>{
    voices.cancel();quiet();q('read-team').before(script);(borrowing?library:trigger).focus();
  };
  window.addEventListener('beforeunload',e=>{
    if(session||take||saving){e.preventDefault();e.returnValue=true;}
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&dialog.open){session?.stop('Input stopped when you left the tab.');quiet();}
  });
  window.addEventListener('pagehide',e=>{
    voices.cancel();session?.end('Input interrupted.');quiet();
    if(!e.persisted)take=bars=null;
  });
}
