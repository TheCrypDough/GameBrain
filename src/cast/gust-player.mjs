import { deck } from './gust-stage.mjs';
import { timing, caption, offsetLabel } from './gust-clock.mjs';
import { cueChannels, soundDesk, score } from './gust-sound.mjs';
import { firstBell, secondBell, fps } from './gust-motion.mjs';

const el=id=>document.getElementById(id);
const canvas=document.querySelector('canvas');
const comparison=el('comparison');
const music=comparison?.dataset.placement==='score';
const options=[...document.querySelectorAll('[data-camera]')];
const openingShot={size:'medium',focus:'center',move:'pull'};
const playerShot={size:'close',focus:'left',move:'still'};
let lens=options[0]?.dataset;
function cameraFor(mode) {
  for (const button of options) {
    const selected=button.dataset.camera===mode;
    button.setAttribute('aria-pressed',String(selected));
    if (selected) lens=button.dataset;
  }
}
for (const button of options) {
  button.onclick=()=>{
    pause();
    cameraFor(button.dataset.camera);
    draw(player.at(now()),true);
  };
}
const cueWord = text => comparison && !music ? text.replace(/\bbells?\b/gu,word=>word==='bells'?'signals':'signal') : text;
const label=(id,text)=>{ const value=cueWord(text); if(el(id).textContent!==value) el(id).textContent=value; };
const now=()=>performance.now();
const player=timing();
let stage, frameRequest, previous, refreshChecks, secured=true;
const pair=comparison && {
  placement:comparison.dataset.placement,
  A:cueChannels(el('wave-a').content.textContent),
  B:cueChannels(el('wave-b').content.textContent)
};
let side='A', placement=pair?.placement;
const audio=soundDesk(()=>{
  el('sound').hidden=true;
  el('audio-note').hidden=false;
},pair);
function fallback(){
  canvas.hidden=true;
  el('fallback').hidden=false;
  el('secured').disabled=el('loose').disabled=true;
  label('tip','Follow the captions to compare the film cue with your own timing.');
}
try { stage=deck(canvas); } catch { fallback(); }
// Compute the tracks outside the first touch. No device or sound starts here.
score();
function showFit(fit) {
  secured=fit;
  el('secured').setAttribute('aria-pressed',String(fit));
  el('loose').setAttribute('aria-pressed',String(!fit));
}
const stamp=n=>String(n).padStart(2,'0');
function captureAllowed(view) {
  return view.mode==='game' && view.change && (view.cue===null || view.frame>=view.cue);
}
const captureInput=el('capture-input');
let canCapture=false;
function offerMoment(view) {
  const enabled=Boolean(captureAllowed(view));
  if (captureInput && enabled!==canCapture) {
    canCapture=enabled;
    captureInput.dispatchEvent(new CustomEvent('availability',{detail:enabled}));
  }
}
if (captureInput) captureInput.onclick=()=>{
  const current=player.at(now());
  if (!captureAllowed(current)) return;
  pause();
  const { change,frame,cue }=player.at(now());
  captureInput.dispatchEvent(new CustomEvent('marked',{ detail:{
    cause:change.cause, handover:change.frame, turn:cue, through:frame
  }}));
};

function draw({mode,state,cue,frame,length,change},force=false){
  if (captureInput) offerMoment({mode,change,cue,frame});
  const intro=mode==='intro';
  const combined=intro || (mode==='game' && change && cue===null);
  const beforeCut=mode==='replay' && change && frame<change.frame;
  if (lens && (mode==='game' && change && previous?.mode==='intro' ||
      mode==='replay' && change && (previous?.mode!=='replay' || previous.beforeCut!==beforeCut))) {
    cameraFor(beforeCut?'film':'play');
  }
  const running=state==='running';
  const ready=state==='ready', end=state==='ended';
  const exercise=mode==='exercise';
  const waiting=cue===null && !exercise;
  const changed=!previous || previous.mode!==mode || previous.cue!==cue || previous.state!==state;
  if (!changed && frame===previous.frame && !force) return;
  // Rehearsals with artist plans use the two approved settings. Use the
  // house cameras only for the continuous cut in a stand-alone exercise.
  const shot=lens ?? (intro || change ? (intro || beforeCut ? openingShot : playerShot) : undefined);
  if(stage) stage.draw(frame,cue,secured,shot);
  if (lens && !running) {
    const view=lens.camera==='film'?'Film':'Play';
    const tip=ready ? 'Watch film or play. Switch cameras to pause on the same frame.' :
      view+' camera · Frame '+frame+'. Switch to compare this pose.';
    label('camera-tip',stage?tip:'3D preview unavailable. Camera changes need a browser with WebGL.');
  }
  if (changed || force) refreshChecks?.(exercise,cue);
  const marker=placement==='signals' ?
    [firstBell,secondBell].some(n=>frame>=n && frame<n+24) :
    music ? side!=='off' && cue!==null && frame>=cue && frame<cue+72 :
    placement==='turn' && cue!==null && frame>=cue && frame<cue+24;
  const detail=music?'Score '+side:placement==='turn' ? side+' on turn' : side;
  label('caption',(marker ? detail+' · ' : '') + caption(frame,cue));
  label('clock',stamp(Math.floor(frame/fps))+':'+stamp(frame%fps));
  const rail=el('position');
  if (length!==previous?.length || cue!==previous.cue){
    rail.max=String(length-1);
    el('one').style.left=100*firstBell/(length-1)+'%';
    el('two').style.left=100*secondBell/(length-1)+'%';
    el('cut').hidden=cue===null;
    if(cue!==null) el('cut').style.left=100*cue/(length-1)+'%';
  }
  rail.value=String(frame);
  rail.setAttribute('aria-valuetext',Math.floor(frame/fps)+' seconds, frame '+(frame%fps));
  if(changed){
    label('mode',ready?'Blocking · 24 fps':(intro?'Watch & play':exercise?'Directed check':mode==='film'?'Film':mode==='game'?'Play':'Replay')+' · '+
      (running?'24 fps':end?'End of take':'Paused'));
    label('prompt',ready?'Who calls the turn?':intro?'Get ready to take over':combined?'Your move':waiting?'You choose the moment.':cue===null?'No turn':mode==='film'?'On the second bell':offsetLabel(cue));
    label('guide',ready?'Watch Mina turn on the second bell, play from the start or take over when it rings.':
      intro?'Take over on the second bell or skip to play sooner.':
      combined?(running?(change.cause==='skip'?'Skipped at frame '+change.frame+'. ':'The second bell rang. ')+
        'Turn when you’re ready.':'Resume to take the turn. Mina is waiting for you.'):
      change?'You took control at frame '+change.frame+' and turned at frame '+cue+'. Replay to see both moments.':
      exercise?'This is a directed replay. It leaves your two most recent turns intact.':
      waiting?(running?'Press Turn now or wait. Mina turns only when you ask.':'Resume to take the turn. Mina is waiting for you.'):
      mode==='film'?'Listen for two bells. The second starts Mina’s turn, 2.25 seconds into the shot.':
      'Your turn is marked with a triangle. The time difference is from the second bell.');
    if (stage && lens && running) label('camera-tip',lens.move==='still' ? 'The camera holds. Switch cameras to freeze this pose.' :
      'The camera moves for two seconds from Mina’s turn. Switch to pause.');
    if (el('mark-sound')) el('mark-sound').disabled=ready || exercise || intro;
    label('pause',end?'Replay':running || ready?'Pause':'Resume');
    label('play',mode==='game' || mode==='replay'?'Play again':'Play scene');
    el('play').hidden=!ready && waiting && !combined;
    el('turn').hidden=!waiting || Boolean(combined);
    label('takeover',intro?'Skip to play':combined?'Turn now':'Watch & play');
    el('takeover').disabled=Boolean(combined && !running);
    el('takeover').classList.toggle('live',Boolean(combined));
    el('turn').disabled=!running;
    el('pause').disabled=ready;
    rail.disabled=waiting;
    if(end) audio.stop();
  }
  // Comparison layers follow the actual handoff on a replay, including
  // when scrubbing backwards. The live button never controls a replay.
  const replay=Boolean(mode==='replay' && change);
  const phase=intro || beforeCut?'watch':combined || replay && frame<cue?'control':'other';
  if (changed || previous.phase!==phase || previous.change!==change) {
    el('takeover').dispatchEvent(new CustomEvent('handoff',{detail:{phase,cause:change?.cause,replay}}));
  }
  previous={mode,cue,state,length,frame,beforeCut,change,phase};
}
function tick(){
  const view=player.at(now());
  draw(view);
  if(view.state==='running') frameRequest=requestAnimationFrame(tick);
}
function perform(kind,take){
  cameraFor(kind==='film' || kind==='intro' || (kind==='replay' && take.change?.frame>0)?'film':'play');
  const view=player.play(now(),kind,take);
  previous=undefined;
  start(view);
  if (lens) draw(player.at(now()),true);
}
function start(view) {
  cancelAnimationFrame(frameRequest);
  audio.start(view);
  tick();
}
function pause(){
  cancelAnimationFrame(frameRequest);
  audio.stop();
  draw(player.pause(now()));
}
function replayTurn(take) {
  showFit(take.secured);
  perform('replay',take);
  draw(player.at(now()),true);
  const figure=canvas.closest('figure');
  if (figure.getBoundingClientRect().top<0) figure.scrollIntoView({block:'start',behavior:'instant'});
}
function renderTakes() {
  const records=el('records');
  const [a,b]=player.takes;
  if (el('return-crew')) records.dispatchEvent(new CustomEvent('turns',{detail:player.takes.map(take=>({...take}))}));
  records.replaceChildren();
  for(const take of player.takes){
    const button=document.createElement('button');
    button.type='button';
    const title=document.createElement('small');
    title.textContent='Replay '+take.number+' · '+(take.secured?'Secured':'Loose');
    button.append(title,cueWord(offsetLabel(take.frame)));
    if (take.change) {
      const handoff=document.createElement('small');
      handoff.textContent=(take.change.cause==='skip'?'Skip':'Control')+' F'+take.change.frame+' · Turn F'+take.frame;
      button.append(handoff);
    }
    button.addEventListener('click',()=>replayTurn(take));
    records.append(button);
  }
  if(music) {
    const latest=player.takes.at(-1);
    const again=el('replay-score');
    again.hidden=false;
    again.title='Replay '+latest.number+' · '+offsetLabel(latest.frame);
    again.onclick=()=>replayTurn(latest);
    label('advice','Choose a score or turn it off, then replay the same turn. What changes?');
    return;
  }
  label('advice',!b ? (a.frame<secondBell?'Now let both bells ring before you turn.':'Now try turning before the second bell.') :
    (a.frame<secondBell && b.frame>secondBell || b.frame<secondBell && a.frame>secondBell) ?
      'You turned on both sides of the second bell. Replay each take. Does the gust follow you?' :
      'Try one turn before the second bell and one after. Your two latest turns stay here.');
}
if (pair) {
  const select=(choice,where)=>{
    side=choice;
    placement=where;
    audio.select(side,placement);
    for (const [id,active] of [['side-a',side==='A'],['side-b',side==='B'],['signals',placement==='signals'],['on-turn',placement==='turn']]) {
      el(id)?.setAttribute('aria-pressed',String(active));
    }
    if (music) {
      el('no-score').setAttribute('aria-pressed',String(side==='off'));
      label('compare-tip',side==='off'?'Music off. Listen to the bells, the water and the gust.':
        'Score '+side+' enters with her turn. In play, wait as long as you want.');
    } else label('compare-tip',placement==='signals'
      ? side+' replaces both signals. Listen while Mina waits.'
      : side+' replaces the wind when Mina turns. Try a late turn.');
    const current=player.at(now());
    if (current.state==='running') audio.start(current);
    draw(current,true);
  };
  el('side-a').onclick=()=>select('A',placement);
  el('side-b').onclick=()=>select('B',placement);
  if(music) el('no-score').onclick=()=>select('off','score');
  else {
    el('signals').onclick=()=>select(side,'signals');
    el('on-turn').onclick=()=>select(side,'turn');
  }
  label('notes','Replay the same turn');
  label('advice',music?'Try A, then B, then the same turn with no music.':
    'Play and turn once. Switch sounds and replay the same turn. What changed?');
  if (stage) label('tip','Pause to compare how the hood moves. Sound stops at the cut.');
  select(side,placement);
  const trials=[...document.querySelectorAll('[data-sound-check]')].map(control=>({
    control, settings:JSON.parse(control.dataset.soundCheck)
  }));
  if (trials.length===2) {
    const bar=document.createElement('div');
    bar.id='try-again';
    bar.hidden=true;
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','Replay the team’s comparison');
    const link=document.createElement('a');
    link.href='#team-check';
    link.textContent='The test';
    bar.append(link);
    document.querySelector('.scene').append(bar);
    for (const [i,{control,settings:trial}] of trials.entries()) {
      const next=document.createElement('button');
      next.type='button';
      next.setAttribute('aria-label',control.textContent.trim());
      const other=trials[1-i].settings;
      const difference=trial.side!==other.side ? 'Sound '+trial.side :
        trial.placement!==other.placement ? (trial.placement==='turn'?'Turn':'Signals') :
        trial.cue===null?'Wait':'Frame '+trial.cue;
      next.textContent=(i+1)+' · '+difference;
      bar.append(next);
      trials[i].next=next;
      control.onclick=next.onclick=()=>{
        pause();
        showFit(trial.fit==='secured');
        select(trial.side,trial.placement);
        start(player.exercise(now(),trial.cue));
        document.querySelector('figure').scrollIntoView({block:'start'});
        if (document.activeElement!==next) el('pause').focus({preventScroll:true});
      };
    }
    refreshChecks=(practice,cue)=>{
      bar.hidden=!practice;
      for (const {control,next,settings:v} of trials) {
        const selected=practice && v.side===side && v.placement===placement && v.cue===cue && (v.fit==='secured')===secured;
        for (const button of [control,next]) button.setAttribute('aria-pressed',String(selected));
      }
    };
  }
  const mark=el('mark-sound');
  if (mark) mark.onclick=()=>{
    pause();
    const view=player.at(now());
    if (view.state==='ready' || view.mode==='exercise' || view.mode==='intro') return;
    const form=el('listening-note');
    const audioState=el('sound').hidden?'unavailable':el('sound').getAttribute('aria-pressed')==='true'?'on':'muted';
    const {frame,cue}=view;
    const mode=view.mode==='game' && cue!==null && cue>frame?'replay':view.mode;
    const record={mode,frame,cue:cue??'wait',fit:secured?'secured':'loose',side,placement,audio:audioState};
    for (const [key,value] of Object.entries(record)) form.elements.namedItem(key).value=String(value);
    const title=mode==='film'?'Film':mode==='game'?'Play':'Replay of your turn';
    label('marked-sound',[title,'frame '+frame,cue===null?'no turn':'turn at '+cue,
      side+(placement==='turn'?' on the turn':' on both signals'),record.fit+' hood','audio '+audioState].join(' · '));
    label('listening-crew','Sound Effects Designer → '+(mode==='film'?'Editor':'Gameplay Designer')+' → Audio & Performance Lead');
    form.querySelector('button').disabled=false;
    el('sound-team').scrollIntoView({block:'start'});
    form.elements.namedItem('observation').focus({preventScroll:true});
  };
}
el('watch').onclick=()=>perform('film');
el('play').onclick=()=>{
  perform('game');
  el('turn').focus({preventScroll:true});
};
function takeTurn(combined=false) {
  const current=player.at(now());
  if (current.mode!=='game' || current.state!=='running' || current.cue!==null) return;
  const view=player.turn(now(),secured);
  audio.turn();
  draw(view);
  if (!combined) el('pause').focus({preventScroll:true});
  renderTakes();
}
el('turn').onclick=()=>takeTurn();

// The same button appears on either side of the cut. Honor the action
// shown at press time even if the camera changes before the release.
const takeover=el('takeover');
let down;
function currentAction() {
  if (previous?.mode==='intro') return 'skip';
  if (previous?.mode==='game' && previous.change && previous.cue===null) return 'turn';
  return 'start';
}
function activate(action) {
  if (takeover.disabled) return;
  if (action==='start') {
    perform('intro');
    takeover.focus({preventScroll:true});
  } else if (action==='skip') {
    draw(player.skip(now()));
  } else if (currentAction()==='turn') takeTurn(true);
}
takeover.onpointerdown=event=>{ if (event.isPrimary) down=currentAction(); };
takeover.onpointercancel=()=>{ down=undefined; };
takeover.onclick=event=>{
  const action=event.detail && down ? down : currentAction();
  down=undefined;
  activate(action);
};
takeover.onkeydown=event=>{
  if ((event.key!==' ' && event.key!=='Enter') || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  if(!event.repeat) activate(currentAction());
};
// Touch can leave the focused button active. A Space keyup would then
// generate a second click after the keydown has already changed modes.
takeover.onkeyup=event=>{
  if (event.key===' ') event.preventDefault();
};
el('sound').onclick=()=>{
  const audible=audio.toggle();
  label('sound',audible?'Sound on':'Sound off');
  el('sound').setAttribute('aria-pressed',String(audible));
};
el('pause').onclick=()=>{
  if(player.at(now()).state==='running') pause();
  else {
    start(player.resume(now()));
    if(!el('turn').hidden) el('turn').focus({preventScroll:true});
    if(takeover.classList.contains('live')) takeover.focus({preventScroll:true});
  }
};
el('position').oninput=event=>{
  const frame=event.target.valueAsNumber;
  pause();
  draw(player.seek(now(),frame));
};
for(const id of ['loose','secured']) el(id).onclick=()=>{
  showFit(id==='secured');
  draw(player.at(now()),true);
};
for (const button of document.querySelectorAll('[data-inspect]')){
  button.onclick=()=>{
    pause();
    player.play(now(),'film');
    showFit(button.dataset.fit!=='loose');
    draw(player.seek(now(),Number(button.dataset.inspect)),true);
    el('position').focus({preventScroll:true});
    document.querySelector('figure').scrollIntoView({block:'start'});
  };
}
const observer=new ResizeObserver(()=>draw(player.at(now()),true));
canvas.addEventListener('webglcontextlost',()=>{
  pause();
  stage=undefined;
  fallback();
});
document.addEventListener('visibilitychange',()=>{ if(document.hidden) pause(); });
window.addEventListener('pagehide',event=>{
  pause();
  if(!event.persisted){
    observer.disconnect();
    stage?.dispose();
    audio.close();
  }
});
draw(player.at(now()));
observer.observe(canvas);
