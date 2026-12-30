const find=selector=>document.querySelector(selector);
const shots=[...document.querySelectorAll('[data-dr-shot]')];
const slider=find('[data-dr-frame]'),play=find('[data-dr-play]'),editor=find('[data-dr-editor]');
const previous=find('[data-dr-prev]'),next=find('[data-dr-next]'),sound=find('[data-dr-audio]');
const mark=find('[data-dr-mark]'),move=find('[data-dr-move]'),back=find('[data-dr-back]');
const last=Number(slider.max);
let frame=Number(slider.value),anchor=null,selected=null,playing=false,start=0,task=0,audio;
let comparing=null,serial=0;
const strikes=new Set(),trials=[...document.querySelectorAll('[data-dr-try]')];

const doors=sound?Number(shots.find(s=>s.dataset.id==='plc_m2v').dataset.start)+7:null;
function draw(shot,at){
  const close=shot.dataset.id==='plc_j4r';
  find('[data-drawing="wide"]').setAttribute('visibility',close?'hidden':'visible');
  find('[data-drawing="close"]').setAttribute('visibility',close?'visible':'hidden');
  if(close){
    const ease=1-Math.min(1,at/46);
    find('[data-hand]').setAttribute('transform',`translate(${-40*ease**2} ${150*ease**2})`);
    find('[data-glow]').setAttribute('opacity',String(.48+.36*(1-ease)));
    return;
  }
  const arrived=shot.dataset.id==='plc_m2v';
  find('[data-pointer]').setAttribute('transform',`rotate(${arrived?0:-Math.max(0,30-at)} 400 70)`);
  const t=arrived?Math.min(1,Math.max(0,(at-6)/26)):0;
  const gap=t?1+130*t*t*(3-2*t):0;
  find('[data-door="left"]').setAttribute('transform',`translate(${-gap} 0)`);
  find('[data-door="right"]').setAttribute('transform',`translate(${gap} 0)`);
  find('[data-spill]').setAttribute('d',`M${400-gap} 351h${gap*2}l${gap*.7} 98h${-gap*3.4}z`);
}

// A short mechanical strike for the two drawings. The real sequence has
// no sound assets. It never starts audio or looks up a file.
function strike(delay=0){
  if(!audio||audio.state!=='running')return;
  const now=audio.currentTime+delay;
  for(const [hz,peak,length] of [[1052,.105,.81],[2756,.037,.42],[4491,.011,.18]]){
    const source=audio.createOscillator(),volume=audio.createGain();
    source.frequency.value=hz;
    volume.gain.setValueAtTime(0,now);
    volume.gain.linearRampToValueAtTime(peak,now+.003);
    volume.gain.exponentialRampToValueAtTime(.00001,now+length);
    source.connect(volume).connect(audio.destination);
    strikes.add(source);
    source.onended=()=>strikes.delete(source);
    source.start(now);
    source.stop(now+length);
  }
}

function show(n){
  frame=Math.min(last,Math.max(0,n));
  slider.value=String(frame);
  const i=shots.findIndex(s=>frame<Number(s.dataset.end));
  const shot=shots[i],at=frame-Number(shot.dataset.start);
  if(shot!==selected){
    selected?.removeAttribute('aria-current');
    shot.setAttribute('aria-current','true');
    selected=shot;
    find('[data-dr-counter]').textContent=String(i+1).padStart(2,'0')+' / '+String(shots.length).padStart(2,'0');
    const title=find('[data-dr-title]');
    if(title)title.textContent=shot.querySelector('b').textContent;
    find('[data-dr-line]').textContent=shot.querySelector('.dr-direction').textContent;
    const cue=shot.querySelector('.dr-audio').textContent;
    find('[data-dr-sound]').textContent=cue?'Sound · '+cue:'';
  }
  if(sound)draw(shot,at);
  find('[data-dr-time]').textContent=frame;
  find('[data-dr-in]').textContent='Shot '+(i+1)+' · +'+at;
  slider.setAttribute('aria-valuetext',`Frame ${frame}, shot ${i+1}, offset ${at}`);
  previous.disabled=frame===0;
  next.disabled=frame===last;
  if(mark){
    mark.textContent='Note frame '+frame;
    move.disabled=back.disabled=anchor===frame;
  }
}
function stop(restore=false){
  serial++;
  cancelAnimationFrame(task);
  for(const voice of strikes)voice.stop();
  strikes.clear();
  if(comparing){
    if(restore)show(comparing.frame);
    for(const button of trials)button.setAttribute('aria-pressed','false');
    find('[data-dr-result]').textContent=restore?'Back at frame '+frame+'.':'';
    comparing=null;
  }
  playing=false;
  play.textContent=frame===last?'Replay':'Play';
}
function seek(n){
  show(n);
  stop();
}
function advance(now){
  const value=Math.floor(Math.max(0,now-start)*24/1000);
  if(!comparing&&sound?.getAttribute('aria-pressed')==='true'&&frame<doors&&value>=doors)strike();
  if(value!==frame)show(value);
  if(value>(comparing?.end??last))return stop(true);
  task=requestAnimationFrame(advance);
}
play.disabled=false;
play.onclick=()=>{
  if(playing)return stop(true);
  if(frame===last)show(0);
  playing=true;
  if(frame===doors&&sound?.getAttribute('aria-pressed')==='true')strike();
  play.textContent='Pause';
  start=performance.now()-frame*1000/24;
  task=requestAnimationFrame(advance);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true)});
addEventListener('pagehide',()=>{
  stop(true);
  audio?.suspend();
  if(sound){sound.setAttribute('aria-pressed','false');sound.textContent='Sound off'}
});
slider.oninput=()=>seek(Number(slider.value));
previous.onclick=()=>seek(frame-1);
next.onclick=()=>seek(frame+1);
function revisit(n){
  seek(n);
  slider.focus({preventScroll:true});
  find('[data-director-player]').scrollIntoView({block:'nearest'});
}
for(const shot of shots)shot.onclick=()=>revisit(Number(shot.dataset.start));
for(const button of document.querySelectorAll('[data-dr-jump]'))button.onclick=()=>revisit(Number(button.dataset.drJump));
if(sound){
  sound.disabled=!window.AudioContext;
  sound.onclick=async()=>{
    if(comparing)stop(true);
    if(!audio)audio=new AudioContext();
    if(sound.getAttribute('aria-pressed')==='true'){
      for(const voice of strikes)voice.stop();
      await audio.suspend();
    }
    else await audio.resume();
    const on=audio.state==='running';
    sound.setAttribute('aria-pressed',String(on));
    sound.textContent=on?'Sound on':'Sound off';
  };
  find('[data-dr-cut]').onclick=()=>seek(doors-7);
  find('[data-dr-door]').onclick=()=>{seek(doors);if(sound.getAttribute('aria-pressed')==='true')strike()};
  if(!window.AudioContext)find('[data-dr-result]').textContent='Audio is unavailable in this browser.';
  for(const button of trials){
    button.disabled=!window.AudioContext;
    button.onclick=async()=>{
      stop(true);
      const pass=serial;
      if(!audio)audio=new AudioContext();
      try{
        await audio.resume();
        if(audio.state!=='running')throw new Error();
      }catch{
        find('[data-dr-result]').textContent='Allow sound in the browser, then try again.';
        return;
      }
      if(pass!==serial)return;
      const beat=Number(button.dataset.drTry);
      comparing={frame,end:doors+28};
      button.setAttribute('aria-pressed','true');
      find('[data-dr-result]').textContent='Playing the bell at frame '+beat+'.';
      show(Math.max(0,doors-19));
      strike((beat-frame)/24);
      start=performance.now()-frame*1000/24;
      playing=true;
      play.textContent='Stop';
      task=requestAnimationFrame(advance);
    };
  }
}

const panel=find('#director-timing');
if(panel){
  const openTiming=()=>{
    if(location.hash==='#director-timing')panel.open=true;
    const match=/^#director-frame-(0|[1-9][0-9]{0,4})$/u.exec(location.hash);
    if(match&&Number(match[1])<=last){
      panel.open=true;
      seek(Number(match[1]));
      panel.scrollIntoView({block:'start'});
    }
  };
  openTiming();
  addEventListener('hashchange',openTiming);
  panel.addEventListener('toggle',()=>{if(!panel.open)stop(true)});
}

// Only reuse a Director-provided link on the matching native shot.
// Never infer a destination from an uploaded cue, title or local setting.
function updateReturn(shot){
  const out=find('[data-dr-return]');
  if(!out)return;
  out.hidden=true;
  out.removeAttribute('href');
  const target=document.getElementById('shot-'+shot.dataset.native)?.querySelector('a[data-director-review]');
  if(!target)return;
  const digest=find('[data-dr-desk]').dataset.digest;
  const link=new URL(target.href);
  if(link.protocol!=='http:'||!['127.0.0.1','localhost'].includes(link.hostname)||
    link.username||link.password||link.search||link.pathname!=='/'||
    link.hash!=='#gamebrain/'+digest+'/'+shot.dataset.id)return;
  out.href=link.href;
  out.hidden=false;
}

const copy=find('[data-dr-copy]'),feedback=find('[data-dr-copied]');
const draft=editor.elements.text;
draft.oninput=()=>{
  copy.disabled=!draft.value.trim();
  feedback.textContent='';
};
copy.onclick=async()=>{
  const value=draft.value;
  try{
    await navigator.clipboard.writeText(value);
    if(value===draft.value)feedback.textContent='Copied just your words.';
  }catch{
    draft.focus();
    draft.select();
    feedback.textContent='Use Copy on the selected text.';
  }
};
function attach(){
  stop(true);
  anchor=frame;
  editor.hidden=false;
  mark.hidden=true;
  const offset=frame-Number(selected.dataset.start);
  editor.dataset.offset=String(offset);
  find('[data-dr-anchor]').textContent=`Frame ${anchor} · Shot ${shots.indexOf(selected)+1} · Offset ${offset}`;
  updateReturn(selected);
  move.disabled=back.disabled=true;
  feedback.textContent='';
  draft.focus();
}
mark.disabled=false;
move.onclick=mark.onclick=attach;
back.onclick=()=>revisit(anchor);
show(frame);
stop();
