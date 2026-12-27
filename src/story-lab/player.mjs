import {begin,tick,skip,choose,readScene,fps,endFrame} from './rehearsal.mjs';
import {createScore} from './sound.mjs';

export function player(root,makeSet,{signalRoom,onCue,onFinish,score,owner=root}={}){
  const find=s=>root.querySelector(s);
  const select=[...root.querySelectorAll('[data-choice]')];
  const labels={opening:'Opening',reveal:'The clue',choice:'Your move',reaction:'After the choice',payoff:'Later'};
  const status=find('[data-live-status]'),pause=find('[data-pause]'),next=find('[data-next-beat]');
  const pass=find('[data-skip]'),pic=find('[data-stage-picture]'),box=pic.parentElement;
  const sound=score??createScore(find('[data-sound]'));
  let finished=false;
  let stage,p,state,last='',mode='',running=false,timer=0,started=0,offset=0,reported;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const display=(el,text)=>{if(el.textContent!==text)el.textContent=text};
  function paint(walkFrom){
    if(!p)return;
    const shown=readScene(p,state);
    const automatic=running;
    const live=!!mode&&!shown.control&&!shown.ended;
    if(!live)running=false;
    const time=state.frame/fps,seconds=endFrame(p)/fps;
    find('[data-control]').hidden=!shown.control;
    display(find('[data-moment]'),shown.ended?'End':mode?labels[shown.stage]:'Rehearsal');
    display(find('[data-frame]'),'F'+String(state.frame).padStart(3,'0'));
    display(find('[data-length]'),time.toFixed(1)+' / '+seconds.toFixed(1)+' s');
    display(find('[data-line]'),shown.line);
    display(find('[data-clue]'),shown.clue);
    find('[data-clue]').hidden=!shown.clue;
    pause.disabled=!live;
    next.disabled=!live;
    pause.textContent=running?'Pause':live?'Continue':'Pause';
    pass.hidden=mode!=='play'||state.frame>=p.handoff;
    display(status,!mode?(owner.hasAttribute('data-story-run')?'Watch film follows one route. Play story lets you choose.':
      'Choose Film for one cut. Play hands the decision to you.'):
      shown.control?'Time is stopped. Both choices are available.':shown.ended?'End of scene · '+p[state.branch]:
      state.branch?'What changed · '+state.value:mode==='film'?'Film · The chosen cut runs straight through.':'Play · Watch for the clue or skip to the decision.');
    const focusChoice=shown.control&&shown.stage!==last&&
      (owner.contains(document.activeElement)||document.activeElement===document.body);
    if(shown.stage!==last){
      if(mode){
        const spans={opening:p.reveal,reveal:p.handoff-p.reveal,choice:60,reaction:p.reaction,payoff:p.payoff};
        sound.cue(shown.stage,state.branch,p.style==='door',spans[shown.stage]/fps);
      }
      last=shown.stage;
    }
    if(!mode||shown.ended)sound.hush();
    const visual=state.frame<endFrame(p)?state.frame:endFrame(p)-1;
    stage?.draw({frame:visual,scene:p,view:shown.stage,branch:state.branch,reduced,walkFrom});
    box.dataset.beat=shown.stage;
    // Walking adds a pad and bearings. Measure after they have appeared.
    if(focusChoice)showChoice();
    if(onCue&&reported!==shown.stage){
      reported=shown.stage;
      onCue({stage:shown.stage,mode,branch:state.branch,skipped:state.skipped});
    }
    if(onFinish&&shown.ended&&!finished){
      finished=true;
      onFinish({mode,branch:state.branch,skipped:state.skipped,automatic});
    }
  }
  function showChoice(){
    (p.set?pic:select[0]).focus({preventScroll:true});
    const choices=find('[data-control]').getBoundingClientRect();
    if(choices.bottom>innerHeight||choices.top<0){
      const top=root.getBoundingClientRect().top;
      if(choices.bottom-top<=innerHeight)root.scrollIntoView({block:'start'});
      else find('[data-control]').scrollIntoView({block:'end'});
    }
  }
  function loop(now){
    if(!running)return;
    const frame=offset+Math.floor((now-started)/1000*fps);
    if(frame>state.frame){state=tick(p,state,frame-state.frame);paint()}
    if(running)timer=requestAnimationFrame(loop);
  }
  function resume(){
    sound.pause(false);
    cancelAnimationFrame(timer);
    offset=state.frame;
    started=performance.now();
    running=true;
    paint();
    if(running)timer=requestAnimationFrame(loop);
  }
  function hold(walkFrom){
    running=false;
    cancelAnimationFrame(timer);
    paint(walkFrom);
  }
  function start(nextMode){
    finished=false;
    reported=undefined;
    if(p.set&&root.getBoundingClientRect().bottom>innerHeight)root.scrollIntoView({block:'start'});
    mode=nextMode;
    state=begin(p,nextMode);
    last='';
    for(const button of root.querySelectorAll('[data-begin]'))
      button.setAttribute('aria-pressed',String(button.dataset.begin===mode));
    resume();
  }
  for(const button of root.querySelectorAll('[data-begin]')){
    button.onclick=()=>start(button.dataset.begin);
    button.disabled=false;
  }
  pause.onclick=()=>{if(running){hold();sound.pause(true)}else resume()};
  pass.onclick=()=>{state=skip(p,state);hold()};
  next.onclick=()=>{
    const target=[p.reveal,p.handoff,p.handoff+p.reaction,endFrame(p)].find(f=>f>state.frame);
    if(target===undefined||!mode)return;
    state=tick(p,state,target-state.frame);
    hold();
  };
  for(const button of select)button.onclick=()=>{
    if(!readScene(p,state).control)return;
    state=choose(p,state,button.dataset.choice);
    resume();
    pause.focus({preventScroll:true});
  };
  document.addEventListener('visibilitychange',()=>{if(p&&document.hidden){if(running)hold();sound.pause(true)}});
  new ResizeObserver(()=>{if(p&&!running)paint()}).observe(box);
  return {
    start,
    position:()=>mode?{...state,walker:stage?.walker?.()}:null,
    setup(scene,pose=null){
      sound.hush();
      finished=false;
      reported=undefined;
      const {walker,...timeline}=pose||begin(scene,'film');
      p=scene;mode=pose?.mode||'';state=timeline;
      last=pose?readScene(p,state).stage:'';
      select.forEach(button=>button.textContent=p[button.dataset.choice]);
      for(const button of root.querySelectorAll('[data-begin]'))button.setAttribute('aria-pressed',String(button.dataset.begin===mode));
      if(!stage&&p.set)stage=makeSet(pic,p.set,root);
      if(!stage&&p.style==='door'&&signalRoom)try{stage=signalRoom(pic)}catch{stage=null}
      pic.hidden=(!p.set&&p.style!=='door')||!stage;
      box.classList.toggle('sl-cards',pic.hidden);
      // A missing saved walk starts at the choice mark. Ordinary repaints
      // omit this argument so the camera stays where the player put it.
      hold(walker??null);
      if(pose&&readScene(p,state).control&&owner!==root)showChoice();
    },
    stop(){stage?.stop?.();hold();sound.hush()},
    leave(){
      running=false;
      cancelAnimationFrame(timer);
      stage?.stop?.();
      sound.hush();
      p=null;
    }
  };
}
