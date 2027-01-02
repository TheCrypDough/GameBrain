import {reviewClock,frameAt,frameTime} from './notes.mjs';
import {sourceAt} from '../edits/timeline.mjs';

export function transport(root,info,events){
  const q=key=>root.querySelector('[data-'+key+']'),video=root.querySelector('video');
  const slider=q('seek'),time=q('time'),play=q('play'),listen=q('listen'),rate=q('rate');
  const {source}=info,jumpField=q('jump'),ticks=q('ticks');
  function timeline(){
    const width=Math.round(ticks.clientWidth*2);
    ticks.width=width;
    if(!clock||!info.pass||width<36)return;
    const ctx=ticks.getContext('2d');
    for(const n of info.pass.notes){
      ctx.fillStyle=n.resolved?'#b0bcce':'#ffdd73';
      ctx.fillRect(14+(width-32)*n.frame/Math.max(1,clock.frames-1),0,4,n.resolved?4:10);
    }
  }
  new ResizeObserver(timeline).observe(ticks);
  let clock,broken=false,frame=0,target=null,loop=null,task=0;
  const ready=()=>!!clock&&!broken&&video.paused&&!video.seeking&&video.readyState>=2&&target===null&&!loop;
  const clamp=n=>Math.min(clock.frames-1,Math.max(0,n));
  function backLink(){
    const link=q('return'),base=info.path.split('/content/')[0];
    if(!ready()){link.hidden=true;return;}
    if(source.edit){
      const n=sourceAt(source.edit,frame);
      link.href=base+'/content/recordings/'+source.edit.id+'#source-frame-'+n;
      link.textContent='Source frame '+n+' ↗';
    }else if(source.landscape){
      const {take,id}=source.landscape;
      link.href=base+'/landscape/'+take+'#movie-'+id+'-'+frame;
      link.textContent='Return to picture '+(frame+1)+' in Landscape ↗';
    }else if(source.route){
      const {source:place,walk,sound}=source.route;
      link.href=base+'/places/floors/'+place+'/direct/'+walk+'#view-'+sound+'-'+frame;
      link.textContent='Open frame '+(frame+1)+' in 3D ↗';
    }else if(source.walk){
      link.href=base+'/places/'+source.walk.key+'/layout#film-'+source.walk.id+'-'+frame;
      link.textContent='Open frame '+(frame+1)+' in Film ↗';
    }else return;
    link.hidden=false;
  }
  let playingFrame=null;
  function showTime(){
    slider.value=frame;
    if(document.activeElement!==jumpField||!video.paused||loop)jumpField.value=frame;
    time.textContent=(frame/clock.fps).toFixed(3)+' s';
    slider.setAttribute('aria-valuetext','Frame '+frame+' · '+time.textContent);
  }
  function sync(){
    const loaded=!!clock&&!broken,hold=events.hold();
    const moving=!video.paused||!!loop;
    q('back').disabled=!ready()||hold||frame===0;
    q('next').disabled=!ready()||hold||frame===clock?.frames-1;
    play.disabled=!loaded||!moving&&hold;
    play.textContent=moving?'Pause':'Play';
    listen.disabled=!ready();
    slider.disabled=!loaded||hold;
    jumpField.disabled=!loaded||hold;
    if(rate)rate.disabled=!ready()||hold;
    playingFrame=loaded&&moving?frame:null;
    if(loaded){showTime();backLink();}
    else if(broken){time.textContent='Preview unavailable';q('return').hidden=true;}
    events.change();
  }
  function read(){
    if(!clock||broken)return;
    if(!video.seeking&&video.readyState>=2){
      const current=frameAt(clock,video.currentTime);
      if(target===null||target===current){
        frame=current;target=null;
      }else if(video.paused){
        target=null;frame=current;
        events.alert('The player landed on another frame. Check the time before marking it.');
      }
    }
    // During playback only the clock moves. Keep the note list, canvas
    // and focus stable, even when 100 corrections share the same video.
    if(playingFrame!==null&&!video.paused){
      if(playingFrame!==frame){playingFrame=frame;showTime();}
    }else sync();
  }
  function jump(n){
    if(!clock||broken)return;
    cancelAnimationFrame(task);loop=null;video.pause();
    frame=target=clamp(n);
    video.currentTime=frameTime(clock,frame);
    sync();
    if(!video.seeking)read();
  }
  function fail(message){
    broken=true;
    cancelAnimationFrame(task);loop=null;video.pause();sync();
    events.alert(message);
  }
  function stop(){
    if(loop)jump(loop.at);
    else{cancelAnimationFrame(task);video.pause();read();}
  }
  function tick(){
    if(loop&&video.currentTime>=loop.end||video.ended)return stop();
    if(video.paused)return;
    read();
    task=requestAnimationFrame(tick);
  }
  async function start(){
    try{await video.play();cancelAnimationFrame(task);tick();}
    catch(e){
      if(e.name!=='AbortError'){stop();events.alert('Playback failed. Check your browser’s video and sound support.');}
    }
  }
  function init(){
    if(video.error)return fail('Video unavailable. Check the pin and whether your browser can play this codec.');
    if(!video.videoWidth||!video.videoHeight||!Number.isFinite(video.duration)||video.duration<=0)return;
    try{
      const previous=clock&&video.currentTime;
      clock=info.clock??reviewClock({fps:Number(rate.value),duration:video.duration,width:video.videoWidth,height:video.videoHeight});
      if(clock.width!==video.videoWidth||clock.height!==video.videoHeight||Math.abs(video.duration-clock.duration)>.5/clock.fps)
        return fail('The video does not match the saved clock or picture size. Reopen the original.');
      jumpField.max=slider.max=clock.frames-1;timeline();
      q('clock').textContent=(source.clock?'Render':'Review grid')+' · '+Number(clock.fps.toFixed(3))+
        ' fps · Frames 0–'+slider.max+(source.clock?'':'. Check variable-rate video by ear and eye.');
      jump(previous==null?info.firstFrame:frameAt(clock,previous));
    }catch(e){fail(e.message);}
  }
  play.onclick=()=>{
    if(!video.paused||loop)return stop();
    events.navigate();
    if(frame===clock.frames-1)jump(0);
    start();
  };
  listen.onclick=()=>{
    if(!ready())return;
    const seconds=frameTime(clock,frame);
    loop={at:frame,end:Math.min(seconds+1,clock.duration)};
    video.currentTime=Math.max(0,seconds-1);
    sync();start();
  };
  function move(n){
    events.navigate();
    jump(n);
    jumpField.value=frame;
  }
  q('back').onclick=()=>move(frame-1);
  q('next').onclick=()=>move(frame+1);
  slider.oninput=()=>move(Number(slider.value));
  jumpField.onchange=()=>{
    if(!jumpField.value||!jumpField.validity.valid){
      jumpField.value=frame;
      events.say('Use a whole frame from 0 to '+jumpField.max+'.');return;
    }
    move(Number(jumpField.value));
  };
  jumpField.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jumpField.blur();}};
  if(rate)rate.onchange=init;
  video.addEventListener('loadedmetadata',init);
  video.addEventListener('ended',stop);
  video.addEventListener('error',()=>fail('Cannot play the video. Check this device’s codec and the pinned version.'));
  for(const event of ['loadeddata','seeked','pause','playing','canplay','seeking'])video.addEventListener(event,read);
  queueMicrotask(()=>{sync();if(video.readyState>=1||video.error)init();});
  return {ready,jump,sync,get frame(){return frame;},get clock(){return clock;}};
}
