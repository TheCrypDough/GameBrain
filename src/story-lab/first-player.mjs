import {lookLimits,planOpening,atFrame,playerTiming,seconds} from './first-look.mjs';
import {projector} from './first-picture.mjs';

// The film clock advances at 24 fps. The player holds the first line
// indefinitely. Only a deliberate reveal can measure a new cut.
export function openingPlayer(panel,onBorrow){
  const get=k=>panel.querySelector('[data-look-'+k+']');
  const page=get('book'),canvas=get('canvas'),draw=projector(canvas),status=get('report');
  const meter=get('meter'),progress=meter.querySelector('progress'),clock=get('clock');
  const button=get('action'),borrow=get('borrow'),caption=get('line');
  const [first,last]=page.querySelectorAll('p');
  const modes=[...panel.querySelectorAll('[data-version]')];
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let plan,mode,playing=false,waiting=false,paused=false,ended=false,choice;
  let start=0,elapsed=0,ticker,seen=-1;
  function stop(){
    cancelAnimationFrame(ticker);
    playing=waiting=paused=ended=false;
  }
  function paint(time,exactFrame){
    if(mode==='read'||!plan)return;
    const frame=exactFrame??Math.floor(time*lookLimits.fps/1000);
    const shot=atFrame(plan,waiting?0:frame);
    if(seen!==shot.frame){
      if(caption.textContent!==shot.line)caption.textContent=shot.line;
      if(!waiting){
        progress.value=shot.frame+1;
        clock.textContent=seconds(shot.frame)+' / '+seconds(plan.end);
      }
      draw(plan,shot,reduce.matches);
      seen=shot.frame;
    }
    if(!waiting&&frame>=plan.end){
      stop();ended=true;
      progress.value=plan.end;clock.textContent=seconds(plan.end);
      button.textContent='Replay cut';
      status.textContent='Now try Play. When would you reveal the second line?';
    }
  }
  function tick(){
    if(!playing)return;
    paint(performance.now()-start);
    if(playing&&!waiting)ticker=requestAnimationFrame(tick);
  }
  function go(next){
    stop();
    mode=next;elapsed=0;seen=-1;choice=null;
    for(const tab of modes)tab.setAttribute('aria-pressed',String(tab.dataset.version===mode));
    page.hidden=mode!=='read';
    canvas.hidden=mode==='read';
    meter.hidden=mode!=='watch';borrow.hidden=true;
    caption.textContent='';
    if(mode==='read'){
      button.textContent='Watch cut';
      status.textContent='Notice where you pause as you read.';
      return;
    }
    start=performance.now();
    waiting=mode==='play';playing=true;
    if(waiting){
      button.textContent='Reveal';
      status.textContent='You control the cut. Reveal when you’re ready.';
    }else{
      button.textContent='Pause';
      status.textContent='The second line appears at '+seconds(plan.cut)+'.';
      progress.max=plan.end;
    }
    tick();
  }
  function pause(){
    if(!playing||mode==='read')return;
    elapsed=performance.now()-start;
    playing=false;paused=true;
    cancelAnimationFrame(ticker);
    button.textContent='Resume';
    status.textContent='Paused. Time away will not count.';
  }
  function resume(){
    paused=false;playing=true;
    start=performance.now()-elapsed;
    button.textContent=waiting?'Reveal':'Pause';
    status.textContent=waiting?'Reveal when you’re ready.':'Watch the change.';
    tick();
  }
  function reveal(){
    choice=playerTiming(plan,performance.now()-start);
    stop();
    paint(0,plan.cut);
    button.textContent='Play again';
    status.textContent=choice.note;
    if(choice.fit!==plan.cut){
      borrow.hidden=false;
      borrow.textContent=(choice.actual===choice.fit?'Use my timing · ':'Use nearest cut · ')+seconds(choice.fit);
    }
  }
  button.onclick=()=>{
    if(mode==='read'||ended)go('watch');
    else if(paused)resume();
    else if(waiting)reveal();
    else if(mode==='play')go('play');
    else pause();
  };
  for(const tab of modes)tab.onclick=()=>{
    go(tab.dataset.version);
    if(mode==='play')button.focus({preventScroll:true});
  };
  borrow.onclick=()=>{
    if(!choice)return;
    onBorrow(choice.fit);
    go('watch');
    button.focus({preventScroll:true});
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  const resize=()=>{
    const h=panel.clientWidth<600?1040:720;
    if(canvas.height!==h){
      canvas.height=h;
      if(mode!=='read'&&plan){
        const shot=atFrame(plan,Math.max(0,seen));
        draw(plan,shot,reduce.matches);
      }
    }
  };
  new ResizeObserver(resize).observe(panel);
  function reset(words){
    stop();plan=null;
    first.textContent=words.opening.trim();last.textContent=words.clue.trim();
    let error='';
    try{plan=planOpening(words)}catch(e){error=e.message}
    for(const tab of modes)tab.disabled=!plan&&tab.dataset.version!=='read';
    button.disabled=!plan;
    go('read');
    if(!plan)status.textContent=error;
    return plan;
  }
  return {reset,stop};
}
