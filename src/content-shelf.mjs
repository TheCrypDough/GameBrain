import {locateTrim,screenTime} from './content-clock.mjs';

const root=document.querySelector('[data-cs-home]');
const get=name=>root.querySelector('[data-cs-'+name+']');

function directory(){
  const input=get('filter'),status=get('match');
  const jump=get('jump');
  if(get('edit')){jump.href=get('edit').href;jump.textContent='Edit in Bloodshot';}
  if(get('options'))jump.textContent='Bloodshot · Sound and color';
  const groups=[...root.querySelectorAll('[data-cs-group]')];
  let previous;
  const clean=value=>value.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function filter(){
    const query=clean(input.value);
    if(query&&!previous)previous=groups.map(g=>g.open);
    let count=0;
    for(const [i,section] of groups.entries()){
      const tags=section.dataset.topics+' '+section.querySelector('summary').firstChild.textContent;
      const list=[...section.querySelectorAll('a')];
      for(const link of list){
        const keywords=clean(tags+' '+link.textContent+' '+link.getAttribute('href').split('/').slice(4).join(' '));
        link.hidden=!!query&&!query.split(' ').every(q=>keywords.includes(q));
      }
      section.hidden=!list.some(link=>!link.hidden);
      if(!section.hidden){count++;section.querySelector('[data-cs-team]').hidden=false;}
      if(query)section.open=!section.hidden;
      else if(previous)section.open=previous[i];
    }
    if(!query)previous=null;
    status.textContent=!query?'':!count?'No matches. Try a shorter name or clear the search.':
      count===1?'One department matches.':count+' departments match.';
  }
  get('search').hidden=false;
  input.oninput=filter;
  filter();
}

// An approximate silent assembly on the stored millisecond edit clock.
// The picture pass never crosses a project pin or changes a trim.
function picturePass(){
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
      get('at').textContent='Shot '+(index+1)+' / '+shots.length;
      get('name').textContent=shot.el.dataset.name;
    }
    seek.value=String(ms);
    const label=screenTime(ms)+' / '+screenTime(total);
    get('time').textContent=label;
    seek.setAttribute('aria-valuetext','Shot '+(index+1)+', '+label);
    for(const {el,url,job} of actions)el.href=url+'#'+job+'-'+index+'-'+offset+'-'+root.dataset.timeline;
    get('jump').href=get('edit').href;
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
  film.addEventListener('error',()=>{if(film.error)fail();});
  film.addEventListener('ended',()=>{if(film.ended)next();});
  play.onclick=()=>playing?pause():start();
  seek.oninput=()=>{pause();position(+seek.value);};
  let cursor=0;
  for(const shot of shots){
    const at=cursor;
    shot.el.onclick=()=>{pause();position(at);};
    cursor+=shot.to-shot.from;
  }
  window.addEventListener('pagehide',pause);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  position(0);
}

directory();
if(get('screen'))picturePass();
