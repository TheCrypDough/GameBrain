import {sequencePlan} from './sequence-plan.mjs';

const desk=document.querySelector('[data-sq]');
const {url,request,decision,script,scenes,limits}=JSON.parse(desk.dataset.sq);
const find=name=>desk.querySelector('[data-sq-'+name+']');
const selects=Array.from(desk.querySelectorAll('[data-sq-pick]'));
const movies=new Map();
for(const scene of scenes)for(const part of scene.parts)for(const board of part.boards)
  for(const movie of board.movies)movies.set(movie.id,movie);
const form=find('form'),title=find('title'),split=find('split'),save=find('save'),watch=find('watch'),list=find('list');
const picks=()=>selects.map(field=>field.value).filter(Boolean);
const current=()=>sequencePlan(scenes,picks(),split.checked,limits);
let pending=false,leaving=false,changed=false;
const clock=frames=>[Math.floor(frames/1440),Math.floor(frames/24)%60,frames%24].map(n=>String(n).padStart(2,'0')).join(':');
function redraw(){
  const plan=current();
  updatePreviews();
  list.replaceChildren();
  let start=0;
  for(const {scene,movie} of plan.items){
    const row=document.createElement('li'),jump=document.createElement('a');
    jump.href='#sq-scene-'+scene;
    jump.textContent='Scene '+scene+' · '+movie.label;
    const time=document.createElement('small');
    time.textContent='F'+start+' · '+movie.frames+'f';
    start+=movie.frames;
    row.append(jump,time);list.append(row);
  }
  for(const s of desk.querySelectorAll('[data-sq-scene]')){
    const chosen=!!s.querySelector('select:has(option:checked:not([value=""]))');
    s.classList.toggle('sq-selected',chosen);
    desk.querySelector('.sq-strip [href="#'+s.id+'"]').classList.toggle('sq-selected',chosen);
  }
  find('total').textContent=plan.items.length?clock(plan.frames)+' · '+plan.clips+
    (plan.clips===1?' clip':' clips')+' · '+Math.ceil(plan.bytes/1048576)+' MiB':'';
  find('note').textContent=[...plan.problems,...plan.warnings].join(' ');
  watch.disabled=pending||!plan.items.length;
  save.disabled=pending||!!plan.problems.length||!title.value.trim();
}
function update(){changed=!!picks().length||title.value!==title.defaultValue||split.checked;redraw();}
for(const field of selects)field.onchange=update;
split.onchange=update;
title.oninput=()=>{changed=true;save.disabled=pending||!!current().problems.length||!title.value.trim();};
find('clear').onclick=()=>{for(const field of selects)field.value='';update();};
find('fill').onclick=()=>{
  let format=movies.get(picks()[0])?.format;
  for(const field of selects){
    if(field.value)continue;
    const items=[...field.options].slice(1).map(option=>movies.get(option.value)).filter(m=>!format||m.format===format);
    const movie=items.find(item=>item.stage)??items[0];
    if(movie){field.value=movie.id;format=movie.format;}
  }
  update();
};

// Load only visible, pinned movies. Holding an entire feature's worth
// of video elements open is expensive, especially on the phone.
const src=movie=>'/studio/library/assets/'+movie.asset+'/versions/'+movie.id+'/preview';
const frames=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(isIntersecting){
      target.dataset.visible='1';
      preview(target);
    }else{
      delete target.dataset.visible;
      const video=target.querySelector('video');
      if(video.hasAttribute('src')){video.removeAttribute('src');video.load();}
    }
  }
});
function preview(button){
  const {movie:id,title}=button.dataset;
  const movie=movies.get(id);
  button.setAttribute('aria-label','Preview '+title+' · '+movie.label);
  button.querySelector('span').textContent='▶  '+(movie.frames/24).toFixed(1)+' s';
  if(!button.dataset.visible)return;
  const shot=movie.shots[Math.floor(movie.shots.length/2)];
  const at=(shot.start+Math.floor(shot.frames/2))/24;
  const video=button.querySelector('video'),path=src(movie)+'#t='+at.toFixed(3);
  if(video.getAttribute('src')!==path)video.src=path;
}
function updatePreviews(){
  for(const field of selects){
    const button=field.closest('.sq-part').querySelector('[data-sq-preview]');
    const pick=field.selectedIndex>0?field.selectedIndex:1;
    const option=field.options[pick];
    button.dataset.movie=option.value;
    button.dataset.title=option.dataset.board;
    preview(button);
  }
}

const player=find('player'),video=player.querySelector('video');
let queue=[],index=0,playId=0;
function show(n){
  const {scene,movie}=queue[n],token=++playId;
  index=n;
  player.querySelector('h2').textContent=(n+1)+' / '+queue.length+' · Scene '+scene;
  find('prev').disabled=n===0;
  find('next').disabled=n===queue.length-1;
  find('info').textContent=movie.label+' · '+movie.frames+'f';
  video.src=src(movie);
  video.play().catch(()=>{
    if(token===playId&&!video.error)find('info').textContent='Press Play to continue.';
  });
}
function play(items){
  if(!items.length)return;
  queue=items;
  player.showModal();show(0);
}
watch.onclick=()=>play(current().items);
for(const button of desk.querySelectorAll('[data-sq-preview]')){
  button.onclick=()=>play([{movie:movies.get(button.dataset.movie),scene:button.closest('article').dataset.sqScene}]);
  frames.observe(button);
}
find('close').onclick=()=>{stopVideo();player.close();};
find('prev').onclick=()=>{if(index>0)show(index-1);};
find('next').onclick=()=>{if(index+1<queue.length)show(index+1);};
video.onended=()=>{
  if(!player.open||!video.ended)return;
  if(index+1<queue.length)show(index+1);
  else find('info').textContent='End of selection';
};
video.onerror=()=>{
  if(player.open&&video.error)find('info').textContent='Unable to play this movie. Check the Library version.';
};
player.onclose=()=>{if(!player.open&&queue.length)stopVideo();};
function stopVideo(){
  playId++;video.pause();video.removeAttribute('src');video.load();queue=[];
};
addEventListener('beforeunload',event=>{
  if(!leaving&&(changed||pending)){event.preventDefault();event.returnValue='';}
});
addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  if(leaving){location.reload();return;}
  leaving=pending=false;
  for(const field of [...selects,...form.elements])field.disabled=false;
  update();
});
form.onsubmit=async event=>{
  event.preventDefault();
  if(pending||current().problems.length||!title.value.trim())return;
  const input={request,script,decision,title:title.value,picks:picks(),split:split.checked};
  pending=true;
  const controls=[...selects,...form.elements];
  for(const field of controls)field.disabled=true;
  find('note').textContent='Checking the script and footage…';
  try{
    const response=await fetch(url,{method:'POST',redirect:'error',headers:{Accept:'application/json'},
      body:new URLSearchParams({intent:'sequence',data:JSON.stringify(input)})});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||'Check the script and footage again.');
    leaving=true;location.assign(result.path);
  }catch(error){
    pending=false;
    for(const field of controls)field.disabled=false;
    redraw();
    find('note').textContent=error instanceof SyntaxError||error instanceof TypeError?
      'Check the Studio connection and try the same selection again.':error.message;
  }
};
redraw();
