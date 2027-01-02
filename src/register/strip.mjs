// Sample one decoder at a time. Keep the A/B players, audio, trim and
// inspection settings untouched until someone chooses a time.
export function samples(last,center){
  const start=center===undefined?0:Math.max(0,center-500);
  const end=center===undefined?last:Math.min(last,center+500);
  const times=Array.from({length:5},(_,i)=>start+Math.round((end-start)*i/4));
  if(center!==undefined&&center>start&&center<end){
    // Keep both edges and the exact mark even when the window is clipped.
    times[Math.min(3,Math.max(1,Math.round((center-start)*4/(end-start))))]=center;
  }
  return [...new Set(times)];
}

function ready(video,signal,ms){
  return new Promise((resolve,reject)=>{
    const events=['loadedmetadata','loadeddata','canplay','seeked'];
    const timeout=setTimeout(fail,10000);
    function clear(){
      clearTimeout(timeout);
      for(const event of events)video.removeEventListener(event,check);
      signal.removeEventListener('abort',fail);
      video.removeEventListener('error',fail);
    }
    function fail(){clear();reject(new Error('Unable to read preview.'))}
    function check(){
      if(signal.aborted||video.error)return fail();
      if(ms===undefined?video.readyState>=1:video.readyState>=2&&!video.seeking&&video.videoWidth>0){
        clear();resolve();
      }
    }
    for(const event of events)video.addEventListener(event,check);
    signal.addEventListener('abort',fail);
    video.addEventListener('error',fail);
    if(ms!==undefined){
      try{video.currentTime=ms/1000}catch{return fail()}
    }
    check();
  });
}

async function sampleLane(side,times,signal){
  const video=document.createElement('video');
  video.muted=true;
  video.playsInline=true;
  video.preload='metadata';
  const results=[];
  try{
    signal.throwIfAborted();
    video.src=side.src;
    await ready(video,signal);
    for(const time of times){
      signal.throwIfAborted();
      const ms=side.start+side.offset+time;
      if(ms>=side.end||ms>=video.duration*1000)throw new Error('Outside clip.');
      await ready(video,signal,ms);
      const canvas=document.createElement('canvas');
      const scale=Math.min(320/video.videoWidth,180/video.videoHeight);
      canvas.width=Math.max(1,Math.round(scale*video.videoWidth));
      canvas.height=Math.max(1,Math.round(scale*video.videoHeight));
      canvas.setAttribute('aria-hidden','true');
      canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);
      results.push(canvas);
    }
    return results;
  }finally{
    video.removeAttribute('src');
    video.load();
  }
}

export function motionStrip(page,scrub,active,{stop,seek}){
  const panel=page.querySelector('[data-strip]');
  const gallery=panel.querySelector('[data-moments]');
  const status=panel.querySelector('[role=status]');
  const seconds=n=>(n/1000).toFixed(3)+' s';
  let request;
  function reset(){
    request?.abort();
    request=undefined;
    gallery.replaceChildren();
    status.textContent='';
  }
  function display(times,lanes,stills){
    gallery.dataset.lanes=lanes.length;
    for(const [i,time] of times.entries()){
      const button=document.createElement('button');
      button.type='button';
      button.className='quiet';
      button.dataset.moment=time;
      button.onclick=()=>{
        stop();seek(time);
        for(const other of gallery.children)other.removeAttribute('aria-current');
        button.setAttribute('aria-current','true');
        status.textContent='Playhead moved. Choose Mark playhead on a take to use its time in a review.';
        scrub.focus({preventScroll:true});
        scrub.closest('.tk-transport').scrollIntoView({block:'center'});
      };
      for(const [j,lane] of lanes.entries()){
        const thumb=document.createElement('span');
        const label=document.createElement('span');
        label.textContent=(j?'B ':'A ')+seconds(lane.offset+time);
        thumb.append(stills[j][i],label);
        button.append(thumb);
      }
      gallery.append(button);
    }
  }
  async function scan(close){
    reset();
    const controller=request=new AbortController();
    const times=samples(Number(scrub.max),close?Number(scrub.value):undefined);
    const lanes=active().map(({movie,start,end,offset})=>({src:movie.getAttribute('src'),start,end,offset}));
    const stills=[];
    try{
      for(const [i,lane] of lanes.entries()){
        status.textContent='Reading take '+(i?'B':'A')+'…';
        stills.push(await sampleLane(lane,times,controller.signal));
        if(controller.signal.aborted)return;
      }
      display(times,lanes,stills);
      status.textContent='Choose a moment. Times start at each trim. Nearby times may show the same frame.';
    }catch{
      if(!controller.signal.aborted)status.textContent='Cannot read this clip. Check the file and trim, or try playback above.';
    }finally{
      if(controller===request)request=undefined;
    }
  }
  panel.querySelector('[data-wide]').onclick=()=>scan(false);
  panel.querySelector('[data-close-up]').onclick=()=>scan(true);
  panel.addEventListener('toggle',()=>{if(!panel.open)reset()});
  window.addEventListener('pagehide',reset);
  return reset;
}
