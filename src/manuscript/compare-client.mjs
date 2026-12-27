import {linkFootage} from './compare-movie.mjs';
import {reel} from './film-client.mjs';

import {player} from '../story-lab/player.mjs';
import {begin,endFrame,tick} from '../story-lab/rehearsal.mjs';
import {signalRoom} from '../story-lab/room.mjs';

const root=document.querySelector('[data-passage-compare]');
const find=s=>root.querySelector(s);
const book=find('[data-book-screen]'),film=find('[data-board-screen]'),game=find('[data-scene-screen]');
const tabs=[...root.querySelectorAll('[data-view]')];
const bookQuestion=find('[data-question]').textContent,bookTip=find('[data-direction]').textContent;
const observed=new Set();
const positions=new Map();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const movie=find('video'),display=find('[data-print-screen]'),script=find('[data-script-screen]');
const transfers=find('[data-cut-actions]'),enter=find('[data-try-cut]'),back=find('[data-back-cut]'),again=find('[data-again-cut]');
const options=find('[data-cut-options]'),cutFrame=find('[data-cut-frame]');
let filmMark,seekMovie;
let clock,preview,scene,mode='read',lastRun,started=false,lastTip;
function notice(question,tip){
  find('[data-question]').textContent=question;
  find('[data-direction]').textContent=tip;
}
function note({stage,branch,mode,skipped}){
  if(!mode)return;
  if(stage==='opening')lastRunNotice();
  if(stage==='choice'){
    notice('What did you know at the choice?',skipped?
      'Look for the clue that survived Skip. Is it enough to decide?':'Pause here. Which detail gives the choice a cost?');
  }
  if(stage==='reaction')notice('What happened first?','Wait for the later consequence before deciding whether the scene works.');
  if(stage!=='payoff')return;
  options.hidden=!filmMark;
  notice('What did the choice cost?',mode==='film'?
    'Play the other path. Look for a difference that lasts beyond the immediate reaction.':
    'Check the later consequence against the words in the chapter.');
  const route=filmMark||(mode==='film'?'Film path':skipped?'Skipped opening':'Played opening');
  const id=route+'-'+branch;
  if(observed.has(id))return;
  observed.add(id);
  const item=document.createElement('li'),heading=document.createElement('strong'),body=document.createElement('p');
  heading.textContent=route+' · '+scene[branch];
  body.textContent=scene[branch+'Later'];
  item.append(heading,body);
  find('[data-observed]').append(item);
  find('[data-results]').hidden=false;
}

function lastRunNotice(){
  if(lastRun==='film')notice('What does the film decide?','Watch the ending chosen for the film. Play gives you that decision.');
  else notice('Who makes the choice?','Play with the opening, then try Skip. Does the clue still give you a reason to choose?');
}

function stop(){
  movie?.pause();
  clock?.stop();
  preview?.stop();
}

// The film and the game need not share a time base or even a shot list.
// Mark the source, then borrow the scene's decision without storing it as
// the creator's regular playthrough. Returning never spends a frame.
function mark(){
  if(!film)return 'Film path · F'+Math.min(preview.position()?.frame??0,endFrame(scene)-1);
  if(movie&&!display.hidden)clock.seek(Math.floor(movie.currentTime*24+.0001));
  const {frame,shot,offset}=clock.mark();
  return 'Shot '+shot+' · F'+frame+' · +'+offset;
}
function syncTransfer(){
  if(!transfers)return;
  const trying=mode==='transfer';
  // Reserve the control row while the optional 3D stage loads. Otherwise
  // it pushes the picture down after a held frame was brought into view.
  transfers.hidden=!trying&&mode!=='watch';
  back.hidden=!trying;
  const source=find('[data-cut-origin]');
  source.hidden=!trying;
  if(source.textContent!==(filmMark||''))source.textContent=filmMark||'';
  enter.hidden=find('[data-cut-hint]').hidden=trying;
  enter.disabled=!preview||!!(movie&&!display.hidden&&(movie.readyState<2||movie.seeking||movie.error));
}
function rehearse(){
  lastRun='transfer';
  options.hidden=true;
  if(cutFrame)cutFrame.value=String(clock.frame());
  for(const button of game.querySelectorAll('[data-begin]'))button.hidden=true;
  preview.setup(scene,tick(scene,begin(scene,'play'),scene.handoff));
  notice('Would you give control here?','Try an action, then go back to the paused frame. Play keeps your separate run.');
  find('[data-choice="left"]').focus({preventScroll:true});
  find('[data-control]').scrollIntoView({block:'nearest',behavior:'instant'});
}
if(transfers){
  enter.onclick=()=>{
    syncTransfer();
    if(!preview||mode!=='watch'||enter.disabled)return;
    show('transfer');
  };
  again.onclick=()=>{if(mode==='transfer')rehearse()};
  back.onclick=()=>{
    show('watch');
    enter.focus({preventScroll:true});
    enter.scrollIntoView({block:'nearest',behavior:'instant'});
  };
  for(const event of ['loadedmetadata','loadeddata','seeking','seeked','error','emptied'])movie?.addEventListener(event,syncTransfer);
}

function show(next,scroll=true){
  if(mode===next)return;
  if(game&&!game.hidden)lastTip=[find('[data-question]').textContent,find('[data-direction]').textContent];
  stop();
  if(lastRun&&lastRun!=='transfer')positions.set(lastRun,preview.position());
  filmMark=next==='transfer'?mark():null;
  if(options)options.hidden=true;
  mode=next;
  const showBoard=mode==='watch'&&!!film;
  const showGame=mode==='play'||mode==='transfer'||mode==='watch'&&!film;
  book.hidden=mode!=='read';
  if(film)film.hidden=!showBoard;
  if(game)game.hidden=!showGame;
  for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.view===mode));
  syncTransfer();
  if(mode==='read')notice(bookQuestion,bookTip);
  if(showBoard){
    if(movie)movie.preload='auto';
    notice('Where does the meaning change?','Try the cut one frame at a time. Which picture tells you that something has changed?');
    if(!started&&!reduced.matches){
      if(movie)movie.play().catch(()=>{}); // Native controls stay available when autoplay is restricted.
      else clock.resume();
    }
    started=true;
  }
  if(showGame){
    if(!preview)notice('Check the scene','Resolve the rehearsal issues in Story lab, then compare again.');
    else if(mode==='transfer')rehearse();
    else{
      const run=mode==='play'?'play':'film';
      for(const button of game.querySelectorAll('[data-begin]'))button.hidden=button.dataset.begin!==run;
      if(lastRun!==run){
        lastRun=run;
        lastRunNotice();
        if(positions.get(run))preview.setup(scene,positions.get(run));
        else if(reduced.matches)preview.setup(scene);
        else preview.start(run);
      }else if(lastTip)notice(...lastTip);
    }
  }
  if(mode==='transfer'||!scroll)return;
  const controls=find('.ms-modes');
  const bounds=controls.getBoundingClientRect();
  if(bounds.top<0||bounds.top>innerHeight*.16)controls.scrollIntoView({block:'start'});
}
if(film){
  clock=reel(film,null,frame=>{
    if(movie&&!display.hidden)seekMovie(frame);
  });
  clock.load(JSON.parse(film.dataset.boardScreen));
  if(movie)seekMovie=linkFootage({movie,display,script,find,clock,syncTransfer});
}
// These events can fire while the optional walking modules are in flight.
window.addEventListener('pagehide',stop);
root.closest('main').addEventListener('gamebrain:guide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)movie?.pause()});
const continueReading=find('[data-watch-next]');
if(continueReading){
  const watch=find('[data-view=watch]');
  continueReading.onclick=()=>{
    watch.focus({preventScroll:true});
    watch.click();
  };
}
for(const b of tabs){
  b.onclick=()=>show(b.dataset.view);
  if(b.dataset.view==='watch'&&film)b.disabled=false;
}
if(continueReading&&film)continueReading.hidden=false;
const held=find('[data-held-frame]');
if(held&&clock){
  const frame=Number(held.dataset.heldFrame);
  const go=find('[data-seek-held]');
  function restore(){
    stop();
    started=true;
    show('watch',false);
    clock.seek(frame);
    if(movie&&!display.hidden)seekMovie(frame);
    syncTransfer();
  }
  go.hidden=false;
  go.onclick=()=>{
    restore();
    const target=movie&&!display.hidden?movie:find('[data-scrub]');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  };
  restore();
  // A fresh link may land with the last part of the picture below the
  // fold. Keep the held decision visible. Respect links, prior scroll,
  // approval notices and any interaction while the video was loading.
  if(movie&&!location.hash&&!find('.ms-stale')){
    function reveal(){
      if(window.scrollY||mode!=='watch'||display.hidden||clock.frame()!==frame||
          document.activeElement!==document.body)return;
      const space=held.getBoundingClientRect().top-12;
      const need=movie.getBoundingClientRect().bottom-innerHeight+12;
      if(need>0&&space>0)window.scrollBy({top:Math.min(need,space),behavior:'instant'});
    }
    if(movie.readyState>=1)reveal();
    else movie.addEventListener('loadedmetadata',reveal,{once:true});
  }
}
if(game){
  if(game.dataset.sceneScreen){
    scene=JSON.parse(game.dataset.sceneScreen);
    let makeSet;
    if(scene.set){
      try{makeSet=(await import('../rooms/story-stage.mjs')).stageWalk}
      catch{
        scene={...scene,set:null,style:'cards'};
        const note=find('[data-map-only]');
        note.textContent='The set could not load. Try the same choices with words, or reload for the 3D scene.';
        note.hidden=false;
      }
    }
    preview=player(game,makeSet,{signalRoom,onCue:note});
    preview.setup(scene);
    syncTransfer();
    for(const button of game.querySelectorAll('[data-begin]')){
      const name=button.dataset.begin==='play'?'scene':'film';
      button.textContent=(reduced.matches?'Start ':'Replay ')+name;
    }
  }
  for(const b of tabs)b.disabled=false;
  if(continueReading)continueReading.hidden=false;
}
