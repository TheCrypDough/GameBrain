const players=[...document.querySelectorAll('.sc-take audio')];
for(const audio of players) {
  const take=audio.closest('.sc-take');
  const cursor=take.querySelector('.cursor');
  const paint=()=>{
    const x=360*audio.currentTime/3;
    cursor.setAttribute('x1',x);
    cursor.setAttribute('x2',x);
  };
  let frame;
  function follow() {
    paint();
    if(!audio.paused && !audio.ended) frame=requestAnimationFrame(follow);
  }
  audio.onplay=()=>{
    if(audio.paused) return;
    for(const other of players) if(other!==audio) {
      other.pause();
      other.closest('.sc-take').removeAttribute('data-active');
    }
    take.setAttribute('data-active','');
    cancelAnimationFrame(frame);
    follow();
  };
  audio.onseeked=paint;
  audio.onpause=()=>{cancelAnimationFrame(frame);paint();};
  audio.onended=()=>take.removeAttribute('data-active');
}
window.addEventListener('pagehide',()=>players.forEach(audio=>audio.pause()));
