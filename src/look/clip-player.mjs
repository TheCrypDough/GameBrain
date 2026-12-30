// The paused frame uses the full monitor. While playing, draw only the
// latest available frame on a smaller surface so changing the look stays
// interactive. The video element remains the clock, including slow motion.
const seconds=value=>value.toFixed(2)+' s';

export function clipPlayer({get,waiting,show,failed}){
  const video=get('clip'),seek=get('seek'),time=get('time'),button=get('lk-play');
  const loop=get('lk-loop'),region=get('lk-region'),speed=get('lk-speed'),hint=get('lk-motion-note');
  const controls=get('lk-motion'),markIn=get('lk-in'),markOut=get('lk-out');
  let active=false,playing=false,start=0,end=0,load=0,frame=0,session=0,last=0;

  function controlsFor(state){
    button.disabled=markIn.disabled=markOut.disabled=!state;
  }
  function position(at){
    seek.value=String(at);
    time.textContent=seconds(at)+' / '+seconds(video.duration);
  }
  function markers(){
    region.textContent=seconds(start)+' – '+seconds(end);
  }
  function stop(){
    ++session;playing=false;
    video.pause();cancelAnimationFrame(frame);
    button.textContent='Play look';
    button.setAttribute('aria-pressed','false');
  }
  function present(moving=false){
    if(!active||load||video.seeking||video.readyState<2)return;
    try{
      show(video,moving);
      position(video.currentTime);controlsFor(true);
    }catch{
      failed('This clip is too large or could not be displayed.');
    }
  }
  function pause(){
    if(!playing)return;
    stop();
    waiting();
    present();
  }
  function reset(){
    stop();
    active=false;
    clearTimeout(load);load=0;
    video.onseeked=video.onloadeddata=video.onended=video.onerror=video.onpause=video.oncanplay=null;
    controls.hidden=get('seek-row').hidden=true;
    hint.textContent='';
    controlsFor(false);
  }
  function boundary(){
    if(!playing)return;
    if(!loop.checked){pause();return true;}
    video.currentTime=start;
    if(video.paused){void begin();return true;}
  }
  function tick(now){
    if(!playing)return;
    if((video.ended||loop.checked&&video.currentTime>=end)&&boundary())return;
    if(now-last>=1000/30){present(true);last=now;}
    if(playing)frame=requestAnimationFrame(tick);
  }
  async function begin(){
    if(!active||load)return;
    const token=++session;
    cancelAnimationFrame(frame);
    playing=true;
    button.textContent='Pause';button.setAttribute('aria-pressed','true');
    video.playbackRate=Number(speed.value);
    waiting();
    if(loop.checked&&(video.currentTime<start||video.currentTime>=end))video.currentTime=start;
    else if(video.ended)video.currentTime=0;
    hint.textContent='';
    try{
      await video.play();
      if(playing&&token===session){
        last=0;frame=requestAnimationFrame(tick);
      }
    }catch{
      if(token!==session)return;
      pause();
      hint.textContent='Play was interrupted. Try the clip again.';
    }
  }
  function open(url){
    const token=session;
    video.onloadeddata=()=>{
      if(token!==session)return;
      if(!Number.isFinite(video.duration)||video.duration<=0){failed('Choose a clip of known length.');return;}
      active=true;
      start=0;end=video.duration;markers();
      seek.max=String(Math.max(0,end-.01));
      speed.value='1';loop.checked=false;
      controls.hidden=get('seek-row').hidden=false;
      get('lk-window').open=false;
      // On some decoders loadeddata precedes the first drawable frame.
      // Seek to the head explicitly before sampling the source or its swatches.
      video.currentTime=0;
      present();
    };
    video.onseeked=video.oncanplay=()=>{if(!playing)present();};
    video.onended=()=>{if(playing&&video.ended)boundary();};
    video.onpause=()=>{if(playing&&video.paused&&!video.ended)pause();};
    video.onerror=()=>failed('This video could not be decoded.');
    video.src=url;
  }
  seek.oninput=()=>{
    if(!active)return;
    stop();waiting();controlsFor(false);
    hint.textContent='';
    const target=Number(seek.value);
    position(target);
    clearTimeout(load);
    load=setTimeout(()=>{
      load=0;
      if(video.currentTime===target)present();
      else video.currentTime=target;
    },55);
  };
  function mark(from,to){
    if(!active||load||video.seeking)return;
    pause();
    if(to-from<.1){hint.textContent='Set the end at least 0.1 seconds after the start.';return;}
    hint.textContent='';
    start=from;end=to;
    loop.checked=true;markers();
  }
  markIn.onclick=()=>mark(video.currentTime,end);
  markOut.onclick=()=>mark(start,video.currentTime);
  get('lk-clear-loop').onclick=()=>{
    pause();start=0;end=video.duration;loop.checked=false;markers();hint.textContent='';
  };
  button.onclick=()=>{if(playing)pause();else void begin();};
  speed.onchange=()=>{if(playing)video.playbackRate=Number(speed.value);};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  return {open,reset,pause,range:()=>({start,end})};
}
