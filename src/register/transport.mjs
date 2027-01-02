// One overlap clock for logged takes and for unedited project footage.
// The caller owns the source URLs, offsets, availability and release.
export function playback(page,sides){
  const pick=s=>page.querySelector(s),player=pick('[data-play]');
  const scrub=pick('[data-scrub]'),clock=pick('[data-clock]'),status=pick('[data-monitor-status]');
  const active=()=>sides.filter(s=>s.enabled);
  let running=false,tick=0,session=0;
  // The scrubber spans the overlap. Each mark is relative to its own
  // trim, independent of the temporary playback alignment.
  const position=s=>s.offset+Number(scrub.value);
  const origin=s=>s.start+s.offset;
  function read(ms){
    const value=Math.min(+scrub.max,Math.max(0,Math.round(ms)));
    scrub.value=value;
    const two=active().some(s=>s.offset);
    clock.toggleAttribute('data-both',two);
    clock.textContent=two?
      active().map((s,i)=>(i?'B ':'A ')+(position(s)/1000).toFixed(3)+' s').join(' · '):
      (value/1000).toFixed(3)+' s';
  }
  function seek(ms){
    read(ms);
    for(const side of active()){
      if(side.movie.readyState)side.movie.currentTime=(side.start+position(side))/1000;
    }
  }
  function stop(){
    session++;running=false;cancelAnimationFrame(tick);
    for(const {movie} of sides)movie.pause();
    player.textContent=active().length===2?'Play both':'Play take';
  }
  function loop(){
    if(!running)return;
    const [main,other]=active();
    const ms=main.movie.currentTime*1000-origin(main);
    if(ms>+scrub.max||active().some(s=>s.movie.ended)){
      stop();seek(+scrub.max);return;
    }
    read(ms);
    if(other&&!other.movie.seeking&&Math.abs(other.movie.currentTime*1000-origin(other)-ms)>95)
      other.movie.currentTime=(origin(other)+Math.max(0,ms))/1000;
    tick=requestAnimationFrame(loop);
  }
  function setAudio(selection){
    for(const s of sides){
      const audible=s===selection&&s.enabled;
      s.movie.muted=!audible;
      s.listen.setAttribute('aria-pressed',String(audible));
    }
  }
  for(const side of sides){
    const {movie,listen}=side;
    movie.onended=()=>{if(running){stop();seek(+scrub.max)}};
    listen.onclick=()=>setAudio(movie.muted?side:null);
  }
  player.onclick=async()=>{
    if(running){stop();return}
    if(+scrub.value>=+scrub.max)seek(0);
    if(active().some(s=>s.movie.error)){status.textContent='Check the source video in Library.';return}
    const key=++session;
    running=true;player.textContent='Pause';
    try{
      for(const s of active()){
        if(s.movie.readyState)s.movie.currentTime=(s.start+position(s))/1000;
      }
      await Promise.all(active().map(s=>s.movie.play()));
      if(key===session)loop();
    }catch{
      if(key===session){stop();status.textContent='Playback stopped. Check the clips and try again.'}
    }
  };
  pick('[data-rewind]').onclick=()=>{stop();seek(0)};
  for(const button of page.querySelectorAll('[data-shift]'))
    button.onclick=()=>{stop();seek(+scrub.value+Number(button.dataset.shift))};
  scrub.oninput=()=>{stop();seek(+scrub.value)};
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  return {active,stop,seek,position,origin,setAudio};
}
