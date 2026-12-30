import {advance,fresh,span,begin,ended,labels,input,tickRate,lanes} from './rules.mjs';
import {encounterPicture} from './paint.mjs';
import {liveSound} from './live-sound.mjs';

export function play(root,data,player,hooks={}){
  const get=key=>root.querySelector('[data-ec-'+key+']');
  const canvas=root.querySelector('[data-ac-canvas]');
  const buttons=[...root.querySelectorAll('[data-ec-play]')];
  const draw=encounterPicture(canvas),audio=liveSound(get,data);
  let state=fresh(),layer,running=false,slow=false,frame,last,lag=0,logHead;
  const clock=get('clock'),call=get('call'),timer=get('frames'),play=get('start');
  const mark=text=>{if(call.textContent!==text)call.textContent=text;};
  function fallback(){
    layer?.close();layer=null;get('fallback').hidden=false;
  }
  function paint(){
    let image;
    if(layer){
      try{image=layer.draw(player(),state);}catch{fallback();}
    }
    draw(state,data,image);
    const {phase,events}=state,n=span(state,data);
    clock.max=n||1;clock.value=n?n-state.frame:1;
    const remaining=n?`${n-state.frame} f`:'60 fps';
    if(timer.textContent!==remaining)timer.textContent=remaining;
    if(clock.parentNode.dataset.phase!==phase){
      clock.parentNode.dataset.phase=phase;
      get('phase').textContent=labels[phase];
    }
    let message=state.message;
    if(phase==='warning'&&state.shield<0){
      const inTime=n-state.frame<=data.guard;
      message=(inTime?'Guard now':'Move or wait to guard')+' · Marked '+state.target.map(k=>lanes[k]).join(' & ');
    }
    if(phase==='win')message='You cleared '+data.goal+' counters with '+state.health+' hearts left.';
    if(phase==='loss')message='Out of hearts. Try half speed or lengthen the warning.';
    mark(message);
    const done=ended(state);
    const verb=running?'Pause':done?'Replay':phase==='ready'?'Play':'Resume';
    if(play.textContent!==verb)play.textContent=verb;
    for(const b of buttons){
      b.disabled=phase==='ready'||done;
      b.toggleAttribute('data-ready',b.dataset.ecPlay==='counter'&&phase==='recovery'&&!state.hit&&!state.countered);
    }
    get('step').disabled=running||done;
    hooks.frame?.(state,running);
    if(logHead!==events[0]){
      logHead=events[0];
      get('log').replaceChildren(...events.map(item=>{
        const row=document.createElement('li');
        row.textContent=`Round ${item.turn} · ${labels[item.phase]} +${item.frame} f · ${item.message}`;
        return row;
      }));
    }
  }
  function stop(){
    running=false;last=null;lag=0;cancelAnimationFrame(frame);paint();
  }
  function step(){
    const hit=state.hit;
    if(state.phase==='ready')begin(state,data);
    else advance(state,data);
    audio.tick(state,hit);
  }
  function loop(now){
    if(!running)return;
    lag+=last==null?0:Math.min(100,now-last)*tickRate*(slow ? .5 : 1)/1000;
    last=now;
    if(lag>=1){
      while(lag>=1){
        step();lag--;
        if(ended(state)||hooks.limit?.(state))return stop();
      }
      paint();
    }
    frame=requestAnimationFrame(loop);
  }
  function toggle(){
    if(running)return stop();
    if(hooks.limit?.(state))return;
    if(ended(state))state=fresh();
    if(state.phase==='ready')step();
    running=true;paint();frame=requestAnimationFrame(loop);
  }
  function reset(){audio.hush();audio.display();state=fresh();stop();}
  function attempt(key){
    if(state.phase==='ready'||ended(state)||hooks.limit?.(state))return;
    hooks.input?.(state,key);
    if(input(state,data,key))audio.action(key,state.total);
    if(ended(state)||hooks.limit?.(state))stop();else paint();
  }
  play.onclick=toggle;
  get('step').onclick=()=>{
    if(running||ended(state)||hooks.limit?.(state))return;
    step();paint();
  };
  get('reset').onclick=reset;
  get('speed').onclick=()=>{
    slow=!slow;get('speed').setAttribute('aria-pressed',slow);
  };
  for(const button of buttons)button.onclick=()=>attempt(button.dataset.ecPlay);
  const keys={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',KeyJ:'guard',KeyK:'counter'};
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.repeat||event.ctrlKey||event.metaKey||event.altKey||event.isComposing||
      event.target.closest('input,textarea,select,summary,dialog,[contenteditable=true]')||
      (!root.contains(event.target)&&event.target!==document.body))return;
    if(Object.hasOwn(keys,event.code)){event.preventDefault();attempt(keys[event.code]);}
    if(event.code==='Space'&&!event.target.closest('button,a')){event.preventDefault();toggle();}
  });
  function quiet(){audio.hush();stop();}
  window.addEventListener('blur',quiet);
  root.closest('main')?.addEventListener('gamebrain:guide',quiet);
  window.addEventListener('pagehide',event=>{stop();if(!event.persisted)layer?.close();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)quiet();});
  paint();
  import('./player.mjs').then(({actorLayer})=>{layer=actorLayer();paint();}).catch(fallback);
  function readout(){
    if(state.phase==='ready')return null;
    const warning=span({phase:'warning',turn:state.turn},data);
    const start=warning-data.guard;
    const guard=state.shield<0?'no guard':(state.shield<start?'early guard':'timed guard')+' at '+state.shield;
    const outcome=state.result?', '+state.result.toLowerCase():'';
    return ['Playtest','Round '+state.turn+', counters '+state.points+', health '+state.health+
      '/3, '+labels[state.phase]+' at tick '+state.total+'. Guard once on warning frames '+
      start+' to '+(warning-1)+' (0-based), '+guard+outcome];
  }
  return {reset,stop,toggle,readout,audition:audio.audition};
}
