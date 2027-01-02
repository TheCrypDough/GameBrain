import {pictureFrame} from '../bloodshot/follow-window.mjs';
import {fps,totalFrames} from './shots.mjs';

// Pull the private replies only when requested. Opening Canvas in another
// tab never forces a reload of the creator's unsaved landscape.
function crewControls(el,url,pinned,jump){
  const panel=el('suggestions'),results=el('results'),refresh=el('refresh'),status=el('feedback');
  const node=(tag,text)=>{
    const part=document.createElement(tag);
    part.textContent=text;
    return part;
  };
  function trial(picture,label){
    const button=node('button',label+' '+picture);
    button.type='button';
    button.dataset.tryPicture=String(picture);
    button.className='quiet';
    button.onclick=()=>jump(picture-1);
    return button;
  }
  function suggestion({author,picture,target,reason,check,body}){
    const item=node('article','');
    item.append(node('h3',author+' · Picture '+picture));
    if(target)item.append(node('p',reason),node('p','Check · '+check));
    else item.append(node('p',body));
    const actions=node('div','');
    actions.className='ls-actions';
    if(target)actions.append(trial(target,'Try picture'));
    if(picture!==target)actions.append(trial(picture,'Original ·'));
    item.append(actions);
    return item;
  }
  let pending=false;
  async function load(){
    if(pending)return;
    pending=refresh.disabled=true;
    status.textContent='Checking the crew’s replies…';
    try{
      const response=await fetch(url,{cache:'no-store',redirect:'error'});
      if(!response.ok)throw new Error();
      const {id,rows}=await response.json();
      if(!id||id!==pinned()?.id)throw new Error();
      results.replaceChildren(...rows.map(suggestion));
      status.textContent=rows.length?'Recent replies for this movie. Try a picture and step into it. The cut stays the same.':
        'No replies yet. Ask the crew about a picture, then refresh here after they answer.';
    }catch{
      results.replaceChildren();
      status.textContent='Could not load replies. Check your connection and that this movie is still pinned.';
    }finally{pending=refresh.disabled=false;}
  }
  refresh.onclick=load;
  panel.ontoggle=()=>{if(panel.open)load();};
}

// The slider and counter use picture numbers starting at one. The
// renderer, the clock and the game use a zero-based index throughout.
function matchControls(el,video,ref,enter,base,pinned){
  const {shots}=ref.data;
  const count=totalFrames(shots);
  const clamp=value=>Math.max(0,Math.min(value,count-1));
  const strip=[...el('match').querySelectorAll('[data-movie-shot]')];
  const seek=el('seek'),position=el('position'),step=el('enter');
  const notes=el('notes'),ask=el('ask'),handoff=el('handoff');
  const visible=()=>!video.error&&!video.seeking&&video.readyState>=2;
  const current=()=>clamp(pictureFrame(video.currentTime,fps));
  let tick=0;
  function read(){
    const valid=visible(),index=current();
    step.disabled=!valid;
    const id=pinned()?.id;
    handoff.hidden=ask.hidden=notes.hidden=!valid||!video.paused||!id;
    if(notes.hidden){
      notes.removeAttribute('href');
      ask.removeAttribute('href');
      handoff.removeAttribute('href');
    }else{
      handoff.href=base+'/landscape/'+ref.id+'/handoff.html?movie='+id+'&picture='+(index+1);
      handoff.textContent='Playable to '+(index+1)+' ↓';
      handoff.title='Download an offline opening that gives control at picture '+(index+1);
      handoff.setAttribute('aria-label','Download playable to picture '+(index+1)+' without cast or visitors');
      ask.href=base+'/canvas?studioWork=landing.'+ref.id+'.'+id+'.'+(index+1);
      ask.textContent='Ask the crew ↗';
      ask.setAttribute('aria-label','Ask the crew about picture '+(index+1));
      ask.title='Review a draft in Canvas about when to give the player control. Opens a new tab.';
      notes.href=base+'/content/frame-notes/'+id+'#landscape-'+index;
      notes.textContent='Frame notes ↗';
      notes.setAttribute('aria-label','Frame notes for picture '+(index+1)+', review frame '+index);
      notes.title='Picture '+(index+1)+' is frame '+index+' in review. Notes start at frame 0. Opens a new tab.';
    }
    seek.disabled=video.readyState<1||!!video.error;
    el('prev').disabled=!valid||!index;
    el('next').disabled=!valid||index===count-1;
    if(!valid){
      position.textContent=video.error?'Reopen this movie to try again.':video.seeking?'Seeking…':'Play or select a frame.';
      return;
    }
    let shot=0,last=shots[0].frames;
    while(index>=last&&shot+1<shots.length)last+=shots[++shot].frames;
    for(const [i,button] of strip.entries()){
      button.disabled=false;
      const active=String(i===shot);
      if(button.getAttribute('aria-current')!==active)button.setAttribute('aria-current',active);
    }
    seek.value=String(index+1);
    position.textContent=`Shot ${shot+1} · Picture ${index+1} / ${count}`;
    seek.setAttribute('aria-valuetext',position.textContent);
  }
  function jump(index){
    if(seek.disabled)return;
    video.pause();
    video.currentTime=(clamp(index)+.25)/fps;
    read();
  }
  for(const [i,button] of strip.entries()){
    const start=totalFrames(shots.slice(0,i));
    button.onclick=()=>jump(start);
  }
  function update(){
    cancelAnimationFrame(tick);
    read();
    if(!video.paused&&!video.ended&&!document.hidden)tick=requestAnimationFrame(update);
  }
  for(const event of ['play','pause','ended','loadedmetadata','loadeddata','seeking','seeked','emptied','error','canplay'])
    video.addEventListener(event,update);
  document.addEventListener('visibilitychange',update);
  seek.oninput=()=>jump(seek.valueAsNumber-1);
  el('prev').onclick=()=>jump(current()-1);
  el('next').onclick=()=>jump(current()+1);
  crewControls(el,base+'/landscape/'+ref.id+'/crew',pinned,index=>{
    if(seek.disabled)return;
    jump(index);
    video.scrollIntoView({block:'center'});
    seek.focus({preventScroll:true});
  });
  function revisit(){
    const match=/^#movie-([0-9a-f-]{36})-(0|[1-9]\d{0,2})$/.exec(location.hash);
    if(!match)return;
    const index=Number(match[2]);
    if(pinned()?.id!==match[1]||index>=count){
      el('state').textContent='Reopen the pinned movie for this note. The requested picture was not selected.';
      return;
    }
    if(video.readyState<1)return;
    jump(index);
    video.scrollIntoView({block:'center'});
  }
  video.addEventListener('loadedmetadata',revisit);
  window.addEventListener('hashchange',revisit);
  if(location.hash.startsWith('#movie-')&&!pinned())revisit();
  step.onclick=()=>{
    video.pause();
    read();
    if(!visible())return;
    const index=current();
    try{
      enter(index);
    }catch{el('state').textContent='Could not enter this frame. Close another 3D view and try again.'}
  };
  read();
}

export function movieControls(root,ref,snapshot,hold,enter){
  const panel=root.querySelector('[data-ls-movie]');
  if(!panel)return;
  const el=name=>panel.querySelector('[data-movie-'+name+']');
  const base=root.dataset.project;
  const url=base+'/landscape/'+ref.id+'/movie';
  const video=el('player'),state=el('state');
  let film=JSON.parse(panel.dataset.lsMovie),busy=false;

  matchControls(el,video,ref,index=>{hold();enter(index);},base,()=>film?.pinned?film:null);

  function display(){
    el('how').hidden=!!film;
    if(el('print'))el('print').hidden=!!film;
    el('pin').hidden=!film||!!film.pinned;
    el('match').hidden=video.hidden=el('download').hidden=!film?.pinned;
    el('cut').hidden=!film?.pinned||!!film.cut;
    el('edit').hidden=!film?.pinned||!film.cut;
    if(film?.pinned){
      const asset='/studio/library/assets/'+film.asset+'/versions/'+film.id;
      if(video.getAttribute('src')!==asset+'/preview')video.src=asset+'/preview';
      el('download').href=asset+'/download';
      if(film.cut)el('edit').href=base+'/content/cuts/'+film.cut;
    }
  }
  async function call(action){
    const res=await fetch(url,{method:'POST',redirect:'error',headers:{accept:'application/json'},body:new URLSearchParams({action})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Reopen the saved landscape.');
    return data;
  }
  async function run(action){
    if(busy)return;
    hold();
    if(action==='print'&&JSON.stringify(snapshot().data)!==JSON.stringify(ref.data)){
      state.textContent='The landscape has changed. Save a version to render these settings or reopen this one.';
      return;
    }
    busy=true;
    for(const button of panel.querySelectorAll('button'))button.disabled=true;
    state.textContent=action==='print'?'Rendering saved shots locally. Keep this page open.':'Updating your project…';
    let active=true,timer;
    async function progress(){
      try{
        const info=await call('progress');
        if(active&&info.total)state.textContent=`Rendering · ${info.done} / ${info.total} frames`;
      }catch{/* The render response reports any error. */}
      if(active)timer=setTimeout(progress,1200);
    }
    if(action==='print')timer=setTimeout(progress,1200);
    try{
      const result=await call(action);
      if(!result?.asset||!result.id)throw new Error('Reopen this version to confirm the movie.');
      film=result;
      display();
      state.textContent=film.cut?'The original cut is ready. Open it to edit each shot.':
        film.pinned?'Saved in the Library and pinned to this project.':'Pin the saved movie to use it here.';
    }catch(error){
      state.textContent=error instanceof TypeError?'Could not confirm the render. Reopen this version before trying again.':error.message;
    }finally{
      active=false;
      clearTimeout(timer);
      busy=false;
      for(const button of panel.querySelectorAll('button'))button.disabled=false;
    }
  }
  video.onplay=hold;
  for(const name of ['print','cut','pin'])if(el(name))el(name).onclick=()=>run(name);
  display();
}
