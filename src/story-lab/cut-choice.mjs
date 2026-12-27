import {movieWaitSeconds} from './rehearsal.mjs';

// A local reading of the approved take. No render, choice record, timer
// or continuation into another scene starts when this page opens.
export function choiceControls(root,pauseOpening){
  const panel=root.querySelector('[data-try-choice]');
  const path=panel.querySelectorAll('[data-cut-path]');
  const buttons=panel.querySelectorAll('[data-choose-cut]');
  const results=panel.querySelectorAll('[data-cut-outcome]');
  const timer=panel.querySelector('[data-run-clock]');
  const count=panel.querySelector('[data-clock-left]');
  const kind=panel.querySelector('[data-result-kind]');
  const hint=panel.querySelector('[data-wait-hint]');
  const automatic=panel.dataset.tryChoice;
  const tryTimer=timer.textContent;
  let clock;
  function stop(){
    if(clock)clearInterval(clock.id);
    clock=undefined;
    timer.textContent=tryTimer;
    count.textContent='';
  }
  function choose(choice,waited=false){
    stop();
    for(const button of buttons)
      button.setAttribute('aria-pressed',String(button.dataset.chooseCut===choice));
    for(const result of results){
      result.hidden=result.dataset.cutOutcome!==choice;
      result.querySelector('details').open=false;
    }
    kind.textContent=choice?(waited?'Timer ran out':'You chose')+' · '+(choice==='left'?'A':'B'):'';
    kind.hidden=!choice;
    hint.hidden=!!choice;
  }
  function reset(skipped=false){
    choose(null);
    const selected=skipped?'skip':'watch';
    for(const button of path)
      button.setAttribute('aria-pressed',String(button.dataset.cutPath===selected));
    for(const line of panel.querySelectorAll('[data-arrival]'))line.hidden=line.dataset.arrival!==selected;
  }
  function update(){
    if(!clock)return;
    if(document.hidden)return stop();
    const left=clock.until-performance.now();
    if(left<=0)return choose(automatic,true);
    count.textContent=Math.ceil(left/1000)+' s';
  }
  for(const button of path)button.onclick=()=>{
    pauseOpening();
    reset(button.dataset.cutPath==='skip');
  };
  for(const button of buttons){
    button.disabled=false;
    button.onclick=()=>{
      if(document.hidden)return;
      pauseOpening();
      if(clock&&performance.now()>=clock.until)return choose(automatic,true);
      choose(button.dataset.chooseCut);
    };
  }
  timer.onclick=()=>{
    if(clock||document.hidden)return stop();
    pauseOpening();
    choose(null);
    timer.textContent='Stop timer';
    clock={until:performance.now()+movieWaitSeconds*1000,id:setInterval(update,100)};
    update();
  };
  panel.querySelector('[data-watch-path]').hidden=false;
  panel.querySelector('[data-static-skip]').hidden=true;
  panel.querySelector('[data-try-clock]').hidden=false;
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  root.closest('main').addEventListener('gamebrain:guide',stop);
  return {reset,stop};
}
