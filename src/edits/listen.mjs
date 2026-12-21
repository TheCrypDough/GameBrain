import {findPauses,trimPause,previewRange,pauseWords} from './pauses.mjs';
import {listenSamples,spliceSamples,cutPeak} from './listen-samples.mjs';
import {compileEdit} from './timeline.mjs';

function waveform(canvas){
  const ctx=canvas.getContext('2d');
  let audio,first,last;
  function draw(){
    if(!audio||!canvas.clientWidth)return;
    const scale=Math.min(devicePixelRatio||1,2);
    const width=canvas.width=Math.round(canvas.clientWidth*scale);
    const height=canvas.height=Math.round(canvas.clientHeight*scale);
    const mid=height/2,size=audio[0].length/width;
    ctx.fillStyle='#402e27';ctx.fillRect(first*width,0,(last-first)*width,height);
    for(let x=0;x<width;x++){
      let peak=0;
      for(let i=Math.floor(x*size);i<Math.floor((x+1)*size);i++)
        peak=Math.max(peak,Math.abs(audio[0][i]),Math.abs(audio[1][i]));
      const h=Math.max(1,mid*peak);
      ctx.fillStyle=x/width>=first&&x/width<last?'#ffc39f':'#9dedd8';
      ctx.fillRect(x,mid-h,1,2*h);
    }
    ctx.fillStyle='#ffdbb8';
    for(const f of [first,last])ctx.fillRect(Math.floor(f*width),0,scale,height);
  }
  new ResizeObserver(draw).observe(canvas);
  return (samples,range,cut)=>{
    audio=samples;
    if(!audio){ctx.clearRect(0,0,canvas.width,canvas.height);return;}
    first=(cut.from-range.from)/(range.to-range.from);
    last=(cut.to-range.from)/(range.to-range.from);
    draw();
  };
}

export async function readSample(config,action,at,signal){
  const {base,parent,stamp}=config;
  const res=await fetch(base+'/'+parent+'/'+action,{method:'POST',redirect:'error',signal,
    headers:{accept:'application/json'},body:new URLSearchParams({stamp,at:String(at)})});
  if(res.headers.get('content-type')?.includes('application/json'))throw Error((await res.json()).error);
  if(!res.ok||res.headers.get('content-type')!=='application/octet-stream')
    throw Error('Could not load audio. Reopen this edit and check the original sources.');
  return res.arrayBuffer();
}

export function audition(q,hooks){
  let context,source,ticket=0,raf=0;
  const cursor=q('cursor'),stopButton=q('stop');
  function stop(){
    ticket++;
    if(source){source.onended=null;source.stop();source.disconnect();source=null;}
    cancelAnimationFrame(raf);
    stopButton.disabled=true;
    if(cursor)cursor.hidden=true;
    for(const k of hooks.buttons??['original','short'])q(k).setAttribute('aria-pressed','false');
  }
  async function play(key,samples,range,cut){
    stop();hooks.stop();
    const at=ticket;
    try{
      context??=new AudioContext();
      await context.resume();
      if(ticket!==at)return;
      const clip=context.createBuffer(2,samples[0].length,48000);
      samples.forEach((channel,i)=>clip.copyToChannel(channel,i));
      source=context.createBufferSource();
      source.buffer=clip;source.connect(context.destination);
      source.onended=()=>{if(at===ticket)stop();};
      q(key).setAttribute('aria-pressed','true');stopButton.disabled=false;
      const start=context.currentTime;
      source.start(start);
      if(!cursor)return true;
      cursor.hidden=false;
      function tick(){
        const elapsed=(context.currentTime-start)*hooks.fps;
        const removed=cut&&elapsed>=cut.from-range.from?cut.to-cut.from:0;
        cursor.style.left=Math.min(100,100*(elapsed+removed)/(range.to-range.from))+'%';
        raf=requestAnimationFrame(tick);
      }
      tick();
    }catch{
      if(at===ticket){stop();q('status').textContent='Could not play sound. Check audio support on this device.';}
    }
  }
  stopButton.onclick=stop;
  document.addEventListener('play',stop,true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  window.addEventListener('pagehide',()=>{stop();context?.close();context=null;});
  return {play,stop};
}

export function pauseReview(panel,config,hooks){
  if(!panel)return;
  const {plan}=config,{fps}=plan;
  const original=compileEdit(plan),gaps=findPauses(original);
  if(!gaps.length)return;
  const q=name=>panel.querySelector('[data-pause-'+name+']');
  const graph=waveform(q('wave')),player=audition(q,{fps,stop:hooks.stop});
  const msg=text=>{q('status').textContent=text;};
  const seconds=n=>(n/fps).toFixed(2)+' s';
  let index=0,range,cut,samples,short,pending,enabled=true;
  function reset(){
    pending?.abort();pending=null;
    player.stop();graph(null);samples=short=cut=null;
    q('apply').disabled=true;
    q('player').hidden=true;
    q('prepare').hidden=q('prepare').disabled=false;
    msg('');
  }
  function select(i){
    reset();index=i;
    const gap=gaps[index];
    range=previewRange(original,gap.from);
    q('prev').disabled=!index;q('next').disabled=index===gaps.length-1;
    q('where').textContent=(index+1)+' / '+gaps.length+' · '+seconds(gap.from);
    const [left,right]=pauseWords(original,range);
    q('words').textContent='“'+left+'”  …  '+seconds(gap.to-gap.from)+'  …  “'+right+'”';
    const pace=q('pace');
    pace.querySelector('[value="roomy"]').disabled=gap.to-gap.from<2*Math.ceil(fps/2)+Math.ceil(fps/8);
    if(pace.selectedOptions[0]?.disabled||!pace.value)pace.value='natural';
  }
  function adjust(){
    if(!enabled||!samples)return;
    player.stop();
    const {pause}=range,total=pause.to-pause.from;
    cut=trimPause(original,pause,q('pace').value);
    short=spliceSamples(samples,range,fps,cut);
    const keep=total-cut.to+cut.from;
    q('times').textContent=seconds(total)+' → '+seconds(keep)+' · '+(keep/2)+' frames each side';
    q('wave').setAttribute('aria-label','Audio level. The shorter cut removes source frames '+cut.from+' through '+(cut.to-1)+'.');
    graph(samples,range,cut);
    q('apply').disabled=false;
    const peak=cutPeak(samples,range,fps,cut);
    msg(peak!==null&&peak>=-30?
      'Sound inside this cut peaks at '+peak+' dBFS. Check for a word, an action cue or a beat you want to keep.':
      'Listen for the last sound before the gap and the first sound after it.');
  }
  async function prepare(){
    if(!enabled||pending)return;
    const req=pending=new AbortController();
    q('prepare').disabled=true;
    msg('Preparing the saved mix on this Studio host…');
    try{
      const data=await readSample(config,'listen',range.pause.from,req.signal);
      if(req!==pending||!enabled)return;
      samples=listenSamples(data,range,fps);
      q('prepare').hidden=true;
      q('player').hidden=false;
      adjust();
      if(document.activeElement===document.body||document.activeElement===q('prepare'))q('original').focus({preventScroll:true});
    }catch(e){
      if(req===pending){
        reset();
        msg(e.name==='TypeError'?'Check this device’s connection to Studio and retry.':e.message);
      }
    }finally{
      if(req===pending){pending=null;q('prepare').disabled=false;}
    }
  }
  q('count').textContent='('+gaps.length+')';
  q('prev').onclick=()=>select(index-1);
  q('next').onclick=()=>select(index+1);
  q('find').onclick=()=>{player.stop();hooks.seek(range.pause.from);};
  q('prepare').onclick=prepare;
  q('pace').onchange=adjust;
  q('original').onclick=()=>player.play('original',samples,range,null);
  q('short').onclick=()=>player.play('short',short,range,cut);
  q('apply').onclick=()=>{
    if(!enabled||!samples||!cut)return;
    player.stop();
    hooks.apply(cut);
  };
  panel.ontoggle=()=>{if(!panel.open)reset();};
  select(0);panel.hidden=false;
  const signature=JSON.stringify(plan);
  return {stop:player.stop,update(edit){
    const now=!!edit&&JSON.stringify(edit.plan)===signature;
    if(enabled===now)return;
    enabled=now;
    reset();
    q('blocked').hidden=now;q('ready').hidden=!now;
  }};
}
