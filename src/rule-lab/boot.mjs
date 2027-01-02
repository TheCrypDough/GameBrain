import {cut} from './cuts.mjs';
import {player} from './play.mjs';
import {illustrate} from './scene.mjs';

function describe(key,s,view){
  switch(key){
    case 'puzzle':return 'Goal '+view.target+' · Now '+view.value;
    case 'racing':return view.signal?'':view.reverse?'Reverse · Crossings do not count.':'';
    case 'runmap':return 'Bag · '+(view.pack.join(', ')||'Empty');
    case 'tactics':return 'Storm '+s.warning+' · '+(s.blocked?'Blocked '+s.blocked+' · ':'')+'Route '+view.route.join(' → ');
    case 'squad':return 'Across '+(view.past.join(', ')||'—')+' · Home '+(view.home.join(', ')||'—');
    case 'survival':return 'Trail · '+view.costs.map((amount,i)=>
      (i===view.leg?'→ ':'')+(amount>0?'−':amount<0?'+':'')+Math.abs(amount)).join('   ');
  }
}

export function start(root){
  const game=JSON.parse(root.dataset.gbPlay);
  const simulate=player(game);
  const get=name=>root.querySelector(`[data-rp="${name}"]`);
  const next=get('actions'),undo=get('undo'),help=get('help'),reset=get('reset'),clock=get('clock');
  const timed=game.key==='racing';
  const exported=!root.closest('.rp-page');
  let screening=false;
  let events=[],started=null,running=false,raf=0;
  function update(){
    const duration=started===null?0:Math.max(0,performance.now()-started);
    clock.textContent=(duration/1000).toFixed(1)+' s';
    if(running)raf=requestAnimationFrame(update);
  }
  function render(move,refocus=false){
    if(screening)return;
    const last=document.activeElement?.dataset.move;
    if(move==='start-over'){
      events=[];
      started=null;
      get('tip').hidden=true;
      help.setAttribute('aria-expanded','false');
    }else if(move)events.push(move);
    const state=simulate(events);
    if(timed){
      cancelAnimationFrame(raf);
      clock.hidden=false;
      if(move&&move!=='start-over')started??=performance.now();
      running=started!==null&&!state.signal&&!state.limit;
      update();
    }
    root.dataset.status=state.signal??'play';
    get('heading').textContent=state.heading;
    get('line').textContent=state.line;
    get('measure').textContent=state.measure;
    get('frame').replaceChildren(illustrate(game,state));
    get('read').textContent=describe(game.key,game.settings,state);
    get('steps').replaceChildren(...state.history.map(event=>{
      const step=document.createElement('li');
      step.textContent=event;
      return step;
    }));
    get('trace').textContent='Move history · '+events.length;
    get('tip').textContent=state.tip;
    undo.disabled=!state.canUndo;
    next.replaceChildren();
    if(state.limit&&!state.signal)get('line').textContent='Move history full. Start over for another attempt.';
    if(!state.limit){
      for(const [id,label,explain] of state.actions){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.move=id;
        button.textContent=label;
        if(explain){
          const small=document.createElement('small');
          small.textContent=explain;
          button.append(small);
        }
        next.append(button);
      }
    }
    if(refocus){
      const buttons=Array.from(next.children);
      (buttons.find(b=>b.dataset.move===last)??buttons[0]??(undo.disabled?reset:undo)).focus({preventScroll:true});
    }
    root.dispatchEvent(new CustomEvent('gamebrain:trial',{detail:{events:[...events]}}));
    if(exported&&move){
      // Commit once, then hold all input and exclude film time. A skip,
      // load failure and a natural ending resume the same game state.
      const start=performance.now();
      screening=cut(game.key,move,state,()=>{
        screening=false;
        if(timed&&started!==null)started+=performance.now()-start;
        if(running)update();
      });
      if(screening)cancelAnimationFrame(raf);
    }
  }
  next.onclick=e=>{
    const b=e.target.closest('button[data-move]');
    if(b&&next.contains(b))render(b.dataset.move,true);
  };
  undo.onclick=()=>{render('undo');if(undo.disabled)(next.firstElementChild??reset).focus({preventScroll:true});};
  reset.onclick=()=>render('start-over',true);
  help.onclick=()=>{
    if(screening)return;
    const tip=get('tip');
    tip.hidden=!tip.hidden;
    help.setAttribute('aria-expanded',String(!tip.hidden));
  };
  // Single-key shortcuts only while interacting with the challenge.
  root.addEventListener('keydown',event=>{
    if(screening||event.defaultPrevented||event.repeat||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||
       !/^[a-z]$/iu.test(event.key))return;
    const button=[...next.children].find(b=>b.dataset.move===event.key.toUpperCase());
    if(button){event.preventDefault();button.click();}
  });
  render();
  return ()=>cancelAnimationFrame(raf);
}

for(const root of document.querySelectorAll('[data-gb-play]')){
  try{start(root);}
  catch{root.querySelector('[data-rp=heading]').textContent='Game unavailable. Open a fresh copy.';}
}
