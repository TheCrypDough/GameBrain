import { spareStage } from './spare-stage.mjs';
import { spareClock, subtitle, rate, length, cutoff, first } from './spare-clock.mjs';
import { spareSound, sampleRate } from './spare-sound.mjs';
import { crew, takeCode, readTake, practiceNote, resultLine } from './spare-notes.mjs';

const el=id=>document.getElementById(id);
const label=(id,s)=>{if(el(id).textContent!==s)el(id).textContent=s;};
const scene=document.querySelector('canvas');
const windowView=scene.getAttribute('aria-label');
const coatView='An empty yellow raincoat on a peg. A matching radio marked 07 is strapped to its chest.';
const clock=spareClock(),now=()=>performance.now();
let stage,pending,previous,report,tracks,sound,muted=false;
const focus=id=>el(id).focus({preventScroll:true});
const keepInView=()=>{
  const area=el('stage').getBoundingClientRect();
  if(area.top<0||area.bottom>innerHeight)el('stage').scrollIntoView({block:'center'});
};

function silence() {
  if(sound?.source) {
    sound.source.stop();
    sound.source.disconnect();
    sound.source=null;
  }
}

function audioIssue() {
  silence();
  mute(true);
  label('notice','Sound unavailable. You can continue with captions or try Sound on.');
  el('captions').checked=true;
}
function mute(yes) {
  muted=yes;
  el('sound').setAttribute('aria-pressed',String(!yes));
  el('sound').querySelector('span').textContent=yes?'Sound off':'Sound on';
  if(yes)silence();
}

function armSound() {
  if(muted)return;
  try {
    if(!sound) {
      const ctx=new AudioContext();
      const buffer=ctx.createBuffer(2,tracks[0].length,sampleRate);
      tracks.forEach((data,i)=>buffer.copyToChannel(data,i));
      sound={ctx,buffer};
    }
    if(sound.ctx.state!=='running')sound.ctx.resume().catch(audioIssue);
    label('notice','');
  }catch{audioIssue();}
}

function syncSound(s) {
  if(muted||!sound||s.phase!=='running')return silence();
  const limit=s.unlimited&&!s.outcome?cutoff:length;
  const {ctx,buffer}=sound;
  if(!sound.source) {
    const source=ctx.createBufferSource();
    source.buffer=buffer;
    source.connect(ctx.destination);
    source.start(0,s.position/rate);
    sound.source=source;
    sound.limit=null;
  }
  if(sound.limit!==limit) {
    // In untimed mode even a very late animation callback must not start
    // the second cue before a decision. Extend the stop on an early choice.
    sound.source.stop(ctx.currentTime+(limit-s.position)/rate);
    sound.limit=limit;
  }
}

function note() {
  if(!report)return;
  const role=el('seat').value;
  el('note').value=practiceNote(report,role);
  const link=el('draft');
  if(link)link.href=link.dataset.team+role+'#'+report;
}
for(const [id,name]of crew)el('seat').add(new Option(name,id));
if(el('seat').dataset.role)el('seat').value=el('seat').dataset.role;
el('seat').onchange=note;
el('select').onclick=()=>{el('note').focus();el('note').select();};

function review(s) {
  report=takeCode(s,el('cut').checked,muted);
  const take=readTake(report);
  label('result',resultLine(take));
  const turn=take.action==='turn',watch=take.action==='watch';
  label('compare',watch?'Try Play and listen for the same call.':turn?'Try staying. Does the reply mean the same thing?':
    'Try turning. What changes about the call?');
  label('rewatch',watch?'Watch again':'Watch film');
  label('replay',watch?'Try Play':'Play again');
  label('lesson',turn?
    'The number on the first radio ties the two sets together. Compare the time you had to read it with an earlier or later turn.':
    'The second set stays outside the window shot. Listen again for the two answering tones. Turning changes the picture while the soundtrack continues.');
  note();
  focus(turn?'rewatch':'replay');
}

function show(s,force=false) {
  cancelAnimationFrame(pending);
  const {frame,phase,choosing}=s;
  const ready=phase==='ready',ended=phase==='ended',paused=phase==='paused',hold=phase==='holding';
  const live=!ready&&!ended;
  syncSound(s);
  if(force||previous?.frame!==frame||previous?.phase!==phase){
    const behind=stage.frame(frame,s.outcome,el('cut').checked);
    const description=behind?coatView:windowView;
    if(scene.getAttribute('aria-label')!==description)scene.setAttribute('aria-label',description);
    label('caption',live&&!paused&&el('captions').checked?subtitle(frame,behind):'');
  }
  el('start').hidden=!ready;
  el('finish').hidden=!ended;
  el('transport').hidden=!live;
  el('debrief').hidden=!ended;
  el('choice').hidden=!choosing;
  el('pause-label').hidden=!paused;
  el('cut').disabled=live;
  el('unlimited').disabled=live;
  el('pause').disabled=hold;
  label('pause',paused?'Resume':'Pause');
  if(live) {
    el('time').value=s.position;
    label('mode',s.version==='watch'?'Watch':'Play');
    label('clock',Math.floor(frame/rate)+' / '+length/rate+' s');
    if(choosing) {
      el('countdown').hidden=s.unlimited;
      el('hold-label').hidden=!s.unlimited;
      el('countdown').value=(cutoff-s.position)/(cutoff-first);
      if(!previous?.choosing)focus('turn');
    } else if(previous?.choosing)focus('pause');
  }
  if(ended&&previous?.phase!=='ended')review(s);
  previous=s;
  if(phase==='running')pending=requestAnimationFrame(()=>show(clock.state(now())));
}

function start(mode) {
  silence();
  report=null;
  el('debrief').open=false;
  el('note').value='';
  el('draft')?.removeAttribute('href');
  armSound();
  show(clock.start(mode,now(),el('unlimited').checked),true);
  focus('pause');
  keepInView();
}
function pause() {
  if(stage&&previous?.phase==='running')show(clock.pause(now()));
}
function playPause() {
  if(previous.phase==='paused'){
    armSound();
    show(clock.resume(now()));
  } else pause();
}
function choice(action) {
  if(!stage||!previous?.choosing||document.hidden)return;
  armSound();
  show(clock.choose(action,now()));
}
el('watch').onclick=el('rewatch').onclick=()=>start('watch');
el('play').onclick=el('replay').onclick=()=>start('play');
el('turn').onclick=()=>choice('turn');
el('stay').onclick=()=>choice('stay');
el('end').onclick=()=>{show(clock.reset(),true);focus('watch');};
el('pause').onclick=playPause;
el('sound').onclick=()=>{
  mute(!muted);
  armSound();
  show(clock.state(now()),true);
};
el('cut').onchange=el('captions').onchange=()=>{
  if(previous?.phase!=='ended'&&stage)show(clock.state(now()),true);
};
document.addEventListener('keydown',event=>{
  if(!stage||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
    event.target.matches('input,textarea,select')||!['running','paused','holding'].includes(previous?.phase))return;
  if(event.repeat) {
    if(['Enter',' '].includes(event.key))event.preventDefault();
    return;
  }
  const key=event.key.toLowerCase();
  if(key==='p')playPause();
  if(key==='s'||key==='t')choice(key==='s'?'stay':'turn');
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('pagehide',()=>{pause();silence();});

function loss() {
  cancelAnimationFrame(pending);
  silence();
  stage=null;
  el('loading').hidden=false;
  label('loading','This scene needs WebGL 2. Try a browser with hardware acceleration, then reload.');
  for(const id of ['watch','play','sound','pause','turn','stay','end','replay','rewatch'])el(id).disabled=true;
}
scene.addEventListener('webglcontextlost',loss);
try {
  el('cut').checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
  stage=spareStage(scene);
  const resize=()=>{
    if(!stage)return;
    stage.size(scene.clientWidth,scene.clientHeight,Math.min(2,window.devicePixelRatio||1));
    show(clock.state(now()),true);
  };
  resize();
  tracks=spareSound(Uint8Array.from(atob(el('radio-line').content.textContent.trim()),c=>c.charCodeAt(0)));
  new ResizeObserver(resize).observe(scene);
  el('loading').hidden=true;
  for(const id of ['watch','play','sound'])el(id).disabled=false;
}catch{loss();}
