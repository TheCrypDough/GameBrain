import {setup} from './stage-frame.mjs';
import {sceneModels,fps,frameAt,stageTime} from './stage.mjs';
import {playerLayer} from './inside-frame.mjs';
import {startWalk,walkStep,confirmMark,clockFor,displayClock,sides} from './inside-rules.mjs';
import {sampleRate} from './stage-voice.mjs';

function soundtrack(sound,shared,quiet){
  let context,mix,source,output;
  function stop(){
    source?.stop();source?.disconnect();source=null;
  }
  return {
    enable(){
      if(!sound)return;
      if(!context){
        context=shared??new AudioContext();
        output=context.createGain();output.gain.value=quiet?0:1;output.connect(context.destination);
        mix=context.createBuffer(1,sound.pcm.length,sampleRate);
        const samples=mix.getChannelData(0);
        for(let i=0;i<samples.length;i++)samples[i]=sound.pcm[i]/32768;
      }
      if(context.state==='suspended')void context.resume();
    },
    mute(silent){if(output)output.gain.value=silent?0:1;},
    start(begin,end){
      stop();
      if(!mix)return;
      source=context.createBufferSource();source.buffer=mix;source.connect(output);
      source.start(0,begin/fps,(end-begin)/fps);
    },
    stop,
    close(){stop();output?.disconnect();if(context&&!shared)void context.close();}
  };
}

export async function loadPicture(spec,canvas,media){
  const {plan}=spec;
  const draw=setup(spec,canvas);
  try{
    if(plan.plate)await draw.loadImage(media.plate);
    for(const [key] of sceneModels(plan))await draw.loadModel(media[key],key);
    return draw;
  }catch(error){draw.close();throw error;}
}

export function playPicture(root,spec,draw,sound,session={}){
  const el=k=>root.querySelector('[data-ip-'+k+']');
  const {figures,plan}=spec;
  const canvas=el('stage');
  const film=stageTime(plan);
  const keys=new Set();
  const voice=soundtrack(sound,session.context,session.quiet);
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let play=spec.settings,walk,control,choice,phase='ready',paused=false;
  let start=0,end=0,frame=0,position=0,last=0,then=0,raf,muted=!!session.quiet,lastDraw,shownSide;
  function drawFrame(n,force=false){
    if(!force&&!control&&lastDraw===n)return;
    const {interval}=frameAt(plan,n);
    el('clock').textContent='Shot '+(interval.index+1)+' · '+displayClock(n);
    frame=n;lastDraw=n;
    const pixels=Math.min(1280,Math.max(560,Math.round(canvas.clientWidth*Math.min(1.7,devicePixelRatio))));
    draw(n,plan,Math.min(1,pixels/film.width),false,sound?.mouths,control);
  }
  const filming=()=>phase==='opening'||phase==='ending';
  function refresh(){
    const playing=filming()||phase==='move';
    el('play').textContent=playing?paused?'Resume':'Pause':phase==='done'?'Play again':'Play';
    el('play').disabled=false;
    el('restart').disabled=false;
    el('skip').disabled=false;
    el('skip').hidden=phase!=='opening'&&phase!=='ready';
    el('turn').hidden=phase!=='move'||paused;
    el('result').hidden=phase!=='done';
    el('back').disabled=false;
    el('back').hidden=phase!=='done';
    el('state').textContent=paused?'Paused':phase==='ready'?'Ready':phase==='opening'?'Opening':
      phase==='move'?walk.chosen?'Action':'Your move':phase==='ending'?'Consequence':'End';
    root.dataset.ipMode=paused?'paused':phase;
    el('question').textContent=play.question;
    for(const side of sides){
      el(side).textContent=(side==='left'?'← ':'')+play[side].label+(side==='right'?' →':'');
      el(side).disabled=!!walk?.chosen;
    }
    if(choice){
      el('answer').textContent=choice.label;
      el('outcome').textContent=choice.reply;
    }
    session.decided?.(phase==='done'?walk.chosen:null);
    shownSide=undefined;
  }
  function prompt(){
    const state=walk.chosen?'chosen':walk.aim?'walk-'+walk.aim:walk.side;
    if(shownSide===state)return;
    shownSide=state;
    const ready=walk.side&&!walk.aim&&!walk.chosen;
    el('choose').disabled=!ready;
    el('choose').textContent=ready?'Confirm · '+play[walk.side].label:'Confirm';
    for(const key of sides)el(key).setAttribute('aria-pressed',String(key===(walk.aim??walk.side)));
    el('prompt').textContent=walk.chosen?play[walk.chosen].label:walk.aim?'Walking to the '+walk.aim+' mark…':
      ready?'Press Space or confirm. You can still change sides.':'Tap a choice to walk there, or move with WASD or the arrows.';
  }
  function stop(){
    voice.stop();keys.clear();cancelAnimationFrame(raf);
  }
  function clear(){
    stop();
    control?.dispose();control=null;walk=null;choice=null;paused=false;lastDraw=undefined;
  }
  function focus(){
    canvas.focus({preventScroll:true});
  }
  function run(){
    const now=performance.now();
    last=then=now;paused=false;
    if(filming()){
      start=position;
      voice.start(position,end);
    }
    refresh();if(walk&&phase==='move')prompt();
    raf=requestAnimationFrame(step);
  }
  function pause(){
    if(paused||(!filming()&&phase!=='move'))return;
    stop();paused=true;refresh();
  }
  function finish(){
    stop();phase='done';paused=false;refresh();
    const next=el('next');
    (next&&!next.hidden?next:el('back')).focus({preventScroll:true});
  }
  function watch(a,b,part){
    position=a;end=b;phase=part;
    drawFrame(a,true);run();focus();
  }
  function enter(){
    clear();
    walk=startWalk(play,figures,plan);
    control=playerLayer(walk,plan,still);
    phase='move';drawFrame(play.at,true);run();focus();
  }
  function resolve(){
    choice=play[walk.chosen];
    const tail=clockFor(choice,film);
    if(!tail){finish();return;}
    control.dispose();control=null;
    watch(tail.start,tail.end,'ending');
  }
  function step(now){
    if(paused)return;
    if(filming()){
      position=start+Math.max(0,now-then)*fps/1000;
      if(position>=end){
        drawFrame(end-1);
        if(phase==='opening')enter();else finish();
        return;
      }
      drawFrame(Math.floor(position));
    }else if(phase==='move'){
      const pressed=(a,b)=>Number(keys.has(a)||keys.has(b));
      const dx=pressed('ArrowRight','KeyD')-pressed('ArrowLeft','KeyA');
      const dz=pressed('ArrowDown','KeyS')-pressed('ArrowUp','KeyW');
      walkStep(walk,dx,dz,Math.max(0,(now-last)/1000));
      last=now;
      prompt();drawFrame(play.at);
      if(walk.done){resolve();return;}
    }else return;
    raf=requestAnimationFrame(step);
  }
  function audition(settings,at=0){
    clear();play=settings;phase='ready';
    drawFrame(at,true);refresh();
  }
  const events=new AbortController();
  const listen=(node,type,handler)=>node.addEventListener(type,handler,{signal:events.signal});
  listen(el('play'),'click',()=>{
    voice.enable();
    if(paused){run();focus();}
    else if(phase==='ready'||phase==='done'){clear();watch(0,play.at+1,'opening');}
    else pause();
  });
  listen(el('skip'),'click',()=>{voice.enable();enter();});
  listen(el('back'),'click',enter);
  listen(el('restart'),'click',()=>audition(play));
  if(sound){
    el('mute').hidden=false;
    el('mute').textContent=muted?'Unmute':'Mute';
    listen(el('mute'),'click',()=>{
      voice.enable();
      muted=!muted;voice.mute(muted);session.changed?.(muted);
      el('mute').textContent=muted?'Unmute':'Mute';
    });
  }
  for(const side of sides)listen(el(side),'click',()=>{
    if(!walk||walk.chosen||paused)return;
    keys.clear();walk.aim=side;prompt();
  });
  function confirm(){
    if(!paused&&phase==='move'&&!walk.aim&&confirmMark(walk,play)){
      keys.clear();refresh();prompt();focus();
    }
  }
  listen(el('choose'),'click',confirm);
  listen(window,'keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.target.matches?.('textarea,input,select,[contenteditable]'))return;
    if(event.code==='Escape'){pause();return;}
    if(phase!=='move'||paused)return;
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(event.code)){
      if(document.activeElement!==canvas&&!el('turn').contains(event.target))return;
      event.preventDefault();keys.add(event.code);
    }else if((event.code==='Space'||event.code==='Enter')&&document.activeElement===canvas){
      event.preventDefault();if(!event.repeat)confirm();
    }
  });
  listen(window,'keyup',event=>keys.delete(event.code));
  listen(canvas,'blur',()=>keys.clear());
  listen(window,'blur',pause);
  listen(document,'visibilitychange',()=>{if(document.hidden)pause();});
  listen(window,'pagehide',e=>{
    if(e.persisted)pause();else close();
  });
  listen(canvas,'webglcontextlost',()=>{pause();el('problem').textContent='Graphics interrupted. Reopen the scene to continue.';});
  function close(){
    events.abort();clear();voice.close();draw.close();
  }
  audition(play);
  return {audition,close,pause,get frame(){return frame;}};
}
