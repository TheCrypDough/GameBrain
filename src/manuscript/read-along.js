(()=>{
  const get=id=>document.getElementById(id);
  const audio=document.querySelector('audio'),rows=[...document.querySelectorAll('[data-time]')];
  const play=get('play'),scrub=get('scrub'),prev=get('prev'),next=get('next');
  const starts=rows.map(row=>Number(row.dataset.time));
  const clock=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':');
  let current=-1,frame;

  function mark(ms,follow=false){
    scrub.value=ms;
    scrub.setAttribute('aria-valuetext',clock(ms));
    get('elapsed').textContent=clock(ms);
    const index=starts.findLastIndex(start=>start<=ms);
    if(current===index||index<0)return;
    rows[current]?.removeAttribute('aria-current');
    current=index;
    prev.disabled=!current;
    next.disabled=current===rows.length-1;
    get('where').textContent='Line '+(current+1)+' of '+rows.length;
    const row=rows[current];
    row.setAttribute('aria-current','true');
    if(follow){
      const rect=row.getBoundingClientRect();
      if(rect.top<get('deck').getBoundingClientRect().bottom||rect.top>innerHeight-65)
        row.scrollIntoView({block:'start'});
    }
  }
  function update(){
    mark(Math.round(audio.currentTime*1000),!audio.paused);
  }
  function move(){
    update();
    if(!audio.paused)frame=requestAnimationFrame(move);
  }
  function state(){
    const pause=audio.paused;
    play.setAttribute('aria-label',pause?(audio.ended?'Replay':'Play'):'Pause');
    play.firstElementChild.hidden=!pause;
    play.lastElementChild.hidden=pause;
    cancelAnimationFrame(frame);
    if(!pause)move();
  }
  async function listen(){
    get('message').textContent='';
    try{await audio.play();}
    catch(e){if(e.name!=='AbortError')get('message').textContent='Open this file in a browser that plays MP3 audio, or save the MP3 below.';}
  }
  function seek(i){
    if(!rows[i])return;
    audio.currentTime=starts[i]/1000;
    mark(starts[i],true);
    void listen();
  }
  for(const [i,row] of rows.entries()){
    row.disabled=false;
    row.onclick=()=>seek(i);
  }
  play.onclick=()=>audio.paused?listen():audio.pause();
  prev.onclick=()=>seek(current-1);
  next.onclick=()=>seek(current+1);
  scrub.oninput=()=>{audio.currentTime=Number(scrub.value)/1000;mark(Number(scrub.value));};
  get('speed').onchange=event=>{audio.playbackRate=Number(event.target.value);};
  get('night').onclick=event=>{
    const dark=document.body.classList.toggle('dark');
    event.target.textContent=dark?'Light page':'Dark page';
  };
  audio.onplay=audio.onpause=audio.onended=state;
  audio.ontimeupdate=audio.onseeked=update;
  audio.controls=false;
  get('mp3').href=audio.src;
  get('mp3').hidden=get('night').hidden=get('transport').hidden=document.querySelector('.tip').hidden=false;
  mark(0);
})();
