// A rehearsal stays next to chat. Load the 3D renderer only on request
// and tear it down if the creator switches briefs during an import.
export function firstRehearsal(root,base){
  const desk=root.querySelector('[data-first-desk]');
  if(!desk)return;
  const prompt=root.querySelector('[data-empty]'),wait=prompt.parentElement;
  const source=()=>prompt.querySelector('[data-first-source]')?.dataset.firstSource;
  const el=selector=>desk.querySelector(selector);
  const back=el('[data-brief-back]'),editor=el('[data-open-editor]'),status=el('[role=status]');
  const view=el('[data-first-view]'),genre=el('[data-pick-level]'),tip=el('.lc-first-tip');
  const controls=el('[data-first-play]'),play=controls.querySelector('button');
  const seek=controls.querySelector('input'),time=controls.querySelector('output');
  let session,picture,animation,projected;
  const passage=el('[data-take-words]'),words=passage.querySelector('textarea');
  const excerpt=passage.querySelector('blockquote');
  function part(range){
    const {start,end}=range;
    projected.token=projected.id+'.'+start+'.'+end;
    words.value=prompt.querySelector('.lc-excerpt').textContent;
    words.setSelectionRange(start,end);
    const whole=start===0&&end===words.value.length;
    passage.querySelector('summary').textContent=whole?'Using the whole brief':'Using part of the brief';
    excerpt.textContent=words.value.slice(start,end);
    el('[data-use-all]').disabled=whole;
    passage.hidden=false;
  }
  function select(all){
    if(!projected||passage.hidden)return;
    const start=all?0:words.selectionStart,end=all?words.value.length:words.selectionEnd;
    if(!words.value.slice(start,end).trim()){
      status.textContent='Highlight some words from the brief first.';
      return words.focus();
    }
    open(projected.type,projected.choice,projected.id+'.'+start+'.'+end);
  }
  el('[data-use-part]').onclick=()=>select(false);
  el('[data-use-all]').onclick=()=>select(true);
  function pause(){
    cancelAnimationFrame(animation);
    animation=null;
    play.textContent='Play';
  }
  function release(){
    session?.abort();
    session=null;
    pause();
    picture?.close();
    picture=null;
    seek.oninput=play.onclick=null;
    view.replaceChildren();
    controls.hidden=editor.hidden=true;
    editor.removeAttribute('href');
    tip.textContent='';
    passage.hidden=true;
    passage.open=false;
    words.value=excerpt.textContent='';
  }
  function close(focus){
    release();
    desk.hidden=true;
    wait.hidden=false;
    if(focus)(prompt.querySelector('[data-rehearse="'+projected?.type+'"]')||prompt).focus();
    projected=null;
  }
  function showGame(info,path){
    genre.replaceChildren(...Object.entries(info.games).map(([key,name])=>new Option(name,key)));
    genre.value=info.genre;
    genre.hidden=false;
    const frame=document.createElement('iframe');
    frame.title='Play the '+info.games[info.genre]+' starter';
    frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    frame.setAttribute('allow',"fullscreen *; microphone 'none'; camera 'none'");
    frame.referrerPolicy='no-referrer';
    frame.allowFullscreen=true;
    frame.src=path('player',info.genre);
    view.append(frame);
    const labels=info.labels.map(item=>{
      const [name,unit,value]=item.split(' · ');
      return value?name+' '+value+' '+unit:name+' '+unit;
    });
    status.textContent=(info.matched?'From your brief':'Starter level')+
      (labels.length?' · '+labels.join(' / '):' · Default settings');
    tip.textContent=info.tryIt+' Open the editor to make changes. Play progress stays here.';
    editor.href=base+'/levels?rehearsal='+encodeURIComponent(projected.token)+'&genre='+info.genre;
    editor.textContent='Edit level ↗';
    editor.hidden=false;
  }
  async function showFilm(info,current){
    const [{setup},{stageTime}]=await Promise.all([import('./figure/stage-frame.mjs'),import('./figure/stage.mjs')]);
    if(current!==session)return;
    const {frames,fps,shots}=stageTime(info.plan),canvas=document.createElement('canvas');
    canvas.setAttribute('aria-label','Silent staging test with stand-ins');
    view.append(canvas);
    editor.href=base+'/film-stage?rehearsal='+encodeURIComponent(projected.token);
    editor.textContent='Edit shot ↗';
    editor.hidden=false;
    picture=setup(info,canvas,matchMedia('(max-width:600px)').matches ? .45 : .7);
    status.textContent=info.labels.join(' · ');
    tip.textContent='A silent camera test with stand-ins. In Film stage, change the cast, camera or timing before saving.';
    let frame=0;
    function draw(index){
      frame=index;
      picture(frame);
      const shot=shots.findIndex(s=>frame<s.end)+1;
      seek.value=String(frame+1);
      time.textContent='Shot '+shot+' · '+(frame+1)+' / '+frames;
      seek.setAttribute('aria-valuetext','Shot '+shot+', frame '+(frame+1)+' of '+frames);
    }
    function failed(){
      pause();
      controls.hidden=true;
      status.textContent='This device could not draw the camera test. Open Film stage on a WebGL 2 device.';
    }
    canvas.addEventListener('webglcontextlost',failed,{signal:current.signal});
    seek.max=String(frames);
    seek.oninput=()=>{pause();try{draw(Number(seek.value)-1)}catch{failed()}};
    play.onclick=()=>{
      if(animation!==null)return pause();
      const start=frame===frames-1?0:frame;
      const at=performance.now();
      const advance=now=>{
        if(session!==current)return;
        const next=Math.min(frames-1,start+Math.floor(Math.max(0,now-at)*fps/1000));
        if(next!==frame)try{draw(next)}catch{return failed()}
        if(next===frames-1)return pause();
        animation=requestAnimationFrame(advance);
      };
      play.textContent='Pause';
      animation=requestAnimationFrame(advance);
    };
    controls.hidden=false;
    draw(0);
  }
  async function open(type,choice,token){
    release();
    const id=source();
    if(!id)return close(false);
    const current=session=new AbortController();
    projected={id,type,token:token??id,choice};
    const path=(kind,level)=>base+'/canvas/rehearse?brief='+encodeURIComponent(projected.token)+'&type='+kind+
      (level?'&genre='+encodeURIComponent(level):'');
    wait.hidden=true;
    desk.hidden=false;
    status.textContent=type==='game'?'Preparing a starter level…':'Setting up the camera…';
    if(type!=='game'||!choice)genre.hidden=true;
    if(document.activeElement!==genre){
      back.focus({preventScroll:true});
      desk.scrollIntoView({block:'start'});
    }
    try{
      const response=await fetch(path(type,choice),{signal:current.signal,redirect:'error',headers:{Accept:'application/json'}});
      if(current!==session)return;
      if(!response.ok)throw new Error('unavailable');
      const info=await response.json();
      if(current!==session)return;
      part(info.range);
      if(type==='game')showGame(info,path);
      else await showFilm(info,current);
    }catch{
      if(current!==session)return;
      controls.hidden=true;
      status.textContent=editor.hidden?'Could not open this rehearsal. Return to the latest brief and try again.':
        'Open Film stage on a WebGL 2 device to try the camera test.';
    }
  }
  prompt.addEventListener('click',event=>{
    const button=event.target.closest('[data-rehearse]');
    if(button)open(button.dataset.rehearse);
  });
  genre.onchange=()=>open('game',genre.value,projected?.token);
  back.onclick=()=>close(true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('pagehide',()=>close(false));
  return revision=>{
    if(projected&&(revision||source()!==projected.id))close(!revision&&desk.contains(document.activeElement));
  };
}
