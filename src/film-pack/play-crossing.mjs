export const pathBody=`<section class="gb-crossing" aria-label="Play the crossing">
  <h2 data-crossing-question></h2>
  <canvas data-crossing-picture role="img" aria-label="A lantern bridge and a rocky river path lead to a tower"></canvas>
  <div class="gb-crossing-row">
    <button type="button" data-crossing-open>Play the scene</button>
    <div class="gb-crossing-motion" role="group" aria-label="Move the traveler">
      <button type="button" data-crossing-left disabled aria-label="Walk left">←</button>
      <button type="button" data-crossing-right disabled aria-label="Walk right">→</button>
    </div>
  </div>
  <p data-crossing-status role="status">Your decision opens one route across the river.</p>
  <p data-crossing-copy hidden></p>
  <small data-crossing-tip>Play the scene, then hold an arrow to walk. Reach the tower to light the pass.</small>
</section>`;

export const pathStyle=`
.gb-crossing{display:block;text-align:left;color:#f4f1e8;min-width:0;font-family:system-ui,sans-serif}
.gb-crossing [data-crossing-question]{font:500 clamp(1.25rem,3.4vw,2.45rem)/1.15 Georgia,serif;margin:0 0 .85rem;overflow-wrap:anywhere}
.gb-crossing [data-crossing-picture]{display:block;width:100%;height:auto;max-width:100%;border-radius:.45rem;background:#102036}
.gb-crossing .gb-crossing-row,.gb-crossing .gb-crossing-motion{display:flex;gap:.45rem;align-items:center;justify-content:space-between;flex-wrap:wrap}
.gb-crossing .gb-crossing-row{padding-top:.8rem}
.gb-crossing .gb-crossing-motion{margin-left:auto}
.gb-crossing [data-crossing-open],.gb-crossing .gb-crossing-motion button{appearance:none;color:#0c1719;background:#ffd083;font:650 1rem/1.25 system-ui,sans-serif;letter-spacing:0;border-radius:.38rem;border:1px solid transparent;min-width:48px;min-height:48px;cursor:pointer;padding:.6rem .95rem}
.gb-crossing .gb-crossing-motion button{background:#1b3637;border-color:#57817d;font-size:1.45rem;color:#b6f8df;line-height:1;touch-action:none;user-select:none;-webkit-touch-callout:none;padding:.45rem clamp(.6rem,3vw,1.6rem)}
.gb-crossing [data-crossing-status]{color:#ffe4b2;margin:.85rem 0 .3rem;line-height:1.4;font-weight:550;font-size:1rem;overflow-wrap:anywhere}
.gb-crossing [data-crossing-copy]{line-height:1.5;overflow-wrap:anywhere}
.gb-crossing button:focus-visible{outline:2px solid white;outline-offset:3px}
.gb-crossing button:disabled{opacity:.44;cursor:default}
.gb-crossing [data-crossing-tip]{display:block;font-size:.94rem;line-height:1.4;color:#cad6d3}
`;

// One owner pauses movement and applies the choice once. Neither a held
// input nor an old play promise can move the traveler across a transition.
export function playCrossing(root,api,createWorld){
  const find=k=>root.querySelector('[data-crossing-'+k+']');
  const start=find('open'),status=find('status'),picture=find('picture');
  const left=find('left'),right=find('right'),draw=createWorld(picture);
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const listen=new AbortController(),opts={signal:listen.signal};
  const steps=16;
  let busy=false,disposed=false,route=null;
  let to=0,pos=0,best=0,face=1,lastTime,frame,repeat;
  find('question').textContent=api.prompt;
  function show(){
    draw(route,pos/steps,best/steps,face);
  }
  function report(message=''){
    if(route===null){if(message)status.textContent=message;return;}
    const road=route?'Lantern bridge':'River path';
    const lamps=Math.min(3,Math.floor(best/4));
    status.textContent=(message?message+' · ':'')+road+(best===steps?' · Tower lit!':' · '+lamps+' of 3 lanterns lit');
    picture.setAttribute('aria-label',road+' · Step '+to+' of '+steps+' toward the tower');
  }
  function stopHolding(){
    clearInterval(repeat);repeat=null;
  }
  function halt(){
    stopHolding();
    cancelAnimationFrame(frame);frame=undefined;lastTime=undefined;
    pos=to;
  }
  function tick(time){
    const dt=Math.min(50,Math.max(0,time-(lastTime??time)));
    lastTime=time;
    const delta=to-pos;
    const d=motion.matches?Math.abs(delta):Math.min(Math.abs(delta),dt/145);
    pos+=Math.sign(delta)*d;
    best=Math.max(best,pos);
    if(Math.abs(pos-to)<.0001){
      pos=to;best=Math.max(best,to);
      report();lastTime=frame=undefined;
    }else frame=requestAnimationFrame(tick);
    show();
  }
  function step(dir){
    if(disposed||busy||route===null)return;
    const next=Math.min(steps,Math.max(0,to+dir));
    if(next===to||Math.abs(next-pos)>2)return;
    face=dir;to=next;
    if(frame===undefined)frame=requestAnimationFrame(tick);
  }
  function hold(dir){
    stopHolding();
    step(dir);
    repeat=setInterval(()=>step(dir),180);
  }
  for(const [b,d] of [[left,-1],[right,1]]){
    b.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.isPrimary||b.disabled)return;
      b.setPointerCapture(e.pointerId);
      hold(d);
    },opts);
    for(const name of ['pointerup','lostpointercapture','pointercancel'])b.addEventListener(name,stopHolding,opts);
    b.addEventListener('click',e=>{if(e.detail===0)step(d);},opts);
  }
  const direction=e=>e.key==='ArrowRight'||e.code==='KeyD'?1:e.key==='ArrowLeft'||e.code==='KeyA'?-1:0;
  window.addEventListener('keydown',e=>{
    const d=direction(e);
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||!d||busy||route===null||
      !root.contains(document.activeElement))return;
    e.preventDefault();
    if(!e.repeat)hold(d);
  },opts);
  window.addEventListener('keyup',e=>{if(direction(e))stopHolding();},opts);
  window.addEventListener('blur',stopHolding,opts);
  document.addEventListener('visibilitychange',stopHolding,opts);
  root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget))stopHolding();},opts);
  start.onclick=async()=>{
    if(disposed||busy||api.active)return;
    busy=true;halt();show();
    left.disabled=right.disabled=start.disabled=true;
    let decision;
    try{decision=await api.play();}catch{decision={reason:'error'};}
    if(disposed)return;
    busy=false;
    const {choice,reason}=decision;
    if(choice==='found'||choice==='missed'){
      route=choice==='found';
      const line=api.outcomes[choice],long=line.length>120;
      find('question').textContent=long?(route?'Lantern bridge':'River path'):line;
      find('copy').textContent=long?line:'';
      find('copy').hidden=!long;
      to=pos=best=0;face=1;
      report(reason==='skipped'?'Ending skipped':reason==='error'?'Ending unavailable':'');
      show();
    }else report(reason==='error'?'Could not play the shot. Check the movie files.':'Movie closed.');
    left.disabled=right.disabled=route===null;
    start.disabled=false;
    start.textContent='Play again';
    (route===null?start:right).focus({preventScroll:true});
  };
  show();
  return ()=>{disposed=true;halt();listen.abort();start.onclick=null;};
}
