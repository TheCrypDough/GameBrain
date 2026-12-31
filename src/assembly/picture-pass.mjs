import {locateTrim,screenTime} from '../content-clock.mjs';

// An approximate silent assembly on the stored millisecond edit clock.
// The picture pass never crosses a project pin or changes a trim.
export function picturePass(root,initial=0){
  const get=name=>root.querySelector('[data-cs-'+name+']');
  const listeners=new AbortController();
  const config={signal:listeners.signal};
  const film=get('film'),play=get('play'),seek=get('seek'),error=get('error');
  const shots=Array.from(root.querySelectorAll('[data-cs-shot]'),el=>({
    el,from:+el.dataset.start,to:+el.dataset.end,url:el.dataset.media
  }));
  const actions=[...root.querySelectorAll('[data-cs-job],[data-cs-edit]')].map(el=>({
    el,url:el.getAttribute('href').split('#')[0],job:el.dataset.csJob??'shot'
  }));
  const total=Number(seek.max)+1;
  let selected,playing=false,cycle=0,tick;
  function show(ms){
    const previous=selected?.index;
    selected=locateTrim(shots,ms);
    const {index,offset}=selected;
    const shot=shots[index];
    if(previous!==index){
      for(const [i,item] of shots.entries())item.el.setAttribute('aria-pressed',String(i===index));
      get('at').textContent=(shot.el.dataset.placement?'Place ':'Shot ')+(index+1)+' / '+shots.length;
      get('name').textContent=(shot.el.dataset.placement?'Shot '+shot.el.dataset.placement+' · ':'')+shot.el.dataset.name;
    }
    seek.value=String(ms);
    const label=screenTime(ms)+' / '+screenTime(total);
    get('time').textContent=label;
    seek.setAttribute('aria-valuetext','Shot '+(shot.el.dataset.placement??index+1)+', '+label);
    for(const {el,url,job} of actions)el.href=url+'#'+job+'-'+index+'-'+offset+'-'+root.dataset.timeline;
    if(actions.length)get('jump').href=get('edit').href;
  }
  function pause(){
    cycle++;
    playing=false;
    cancelAnimationFrame(tick);
    film.pause();
    play.textContent='Play';
  }
  function fail(){
    pause();
    error.textContent='This shot could not play here. Check the pinned version or open the cut.';
  }
  function position(ms){
    show(ms);
    const shot=shots[selected.index];
    error.textContent='';
    if(film.getAttribute('src')!==shot.url||film.error){
      film.src=shot.url;
      film.load();
    }
    film.currentTime=(shot.from+selected.offset)/1000;
  }
  function next(){
    if(!playing)return;
    const {end}=selected;
    pause();
    if(end===total){
      position(total-1);
      play.textContent='Replay';
      return;
    }
    position(end);
    start();
  }
  function frame(){
    if(!playing)return;
    if(!film.seeking&&film.readyState>=2){
      const at=Math.round(film.currentTime*1000);
      const shot=shots[selected.index];
      if(at>=shot.to)return next();
      show(selected.start+Math.max(0,at-shot.from));
    }
    tick=requestAnimationFrame(frame);
  }
  async function start(){
    if(+seek.value===total-1)position(0);
    playing=true;
    play.textContent='Pause';
    const id=++cycle;
    try{
      await film.play();
      if(id===cycle)frame();
    }catch{if(id===cycle)fail();}
  }
  film.muted=true;
  film.addEventListener('error',()=>{if(film.error)fail();},config);
  film.addEventListener('ended',()=>{if(film.ended)next();},config);
  play.onclick=()=>playing?pause():start();
  seek.oninput=()=>{pause();position(+seek.value);};
  let cursor=0;
  for(const shot of shots){
    const at=cursor;
    shot.el.onclick=()=>{pause();position(at);};
    cursor+=shot.to-shot.from;
  }
  window.addEventListener('pagehide',pause,config);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},config);
  position(initial);
  return ()=>{
    listeners.abort();
    pause();
    seek.oninput=play.onclick=null;
    for(const shot of shots)shot.el.onclick=null;
    film.removeAttribute('src');
    film.load();
  };
}
