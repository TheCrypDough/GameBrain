import { layout, moveWalk, startWalk, road, shots, clamp } from './plan.mjs';
import { drawPlan, pick } from './map.mjs';
import { stage } from './world.mjs';
import { listen } from './sound.mjs';

export function player(root, config, { previous, onGrip, start='street' }={}) {
  const by=name=>root.querySelector('[data-'+name+']');
  const frame=by('viewport'), video=by('world'), plan=by('plan'), sound=listen();
  const view={ mode:start, small:Math.min(screen.width,innerWidth)<650, block:false, showBefore:true, frame:0,
    drag:false,turn:false,walk:startWalk(),yaw:0,pitch:0 };
  let scene, set=layout(config), running=false, anchor=0, audible=false, watchClock=0;
  let rideMap=false, available=true, pending=0, changed=true, last=0, seen=0, began=0;
  const touching=new Map(), keys=new Set();
  const clear=()=>{ keys.clear();touching.clear(); };
  const need=()=>{ if (!pending && !document.hidden) pending=requestAnimationFrame(update); };
  const repaint=()=>{ changed=true;need(); };
  const status=msg=>{ by('status').textContent=msg; };
  const useMap=()=>view.mode==='map'||(!available)||view.mode==='walk'&&rideMap;
  const text=(name,content)=>{
    const el=by(name);
    if(el.textContent!==content) el.textContent=content;
  };
  const walkHint='Use the arrows or WASD. Forward follows the bend. Move sideways to collect each star, then reach the lighthouse.';
  function tip() {
    if(view.mode==='walk')return walkHint;
    if(!available)return 'Playing on the map. A WebGL 2 device is needed for the 3D cameras.';
    if(view.mode==='map')return view.drag?'Drag the numbered bends, or change the sliders.'+(previous && view.showBefore?' The dashed line is the prior version.':''):
      'Stars mark pickups. The red ring marks the lighthouse.';
    if(view.mode==='film')return 'Four shots at 24 fps. Pause to check a frame or jump to a shot.';
    return 'Walk to collect the three stars, or watch the same set through four cameras.';
  }
  by('small').checked=view.small;
  function refresh() {
    const walk=view.mode==='walk', film=view.mode==='film';
    by('hud').hidden=!walk;
    by('drive').hidden=!walk;
    by('strip').hidden=!film;
    by('turn').hidden=!useMap();
    by('turn').textContent=view.turn?'North right':'North up';
    by('use-plan').hidden=!walk||!available;
    by('use-plan').textContent=rideMap?'Use 3D':'Use map';
    by('curtain').hidden=!walk||!view.walk.done;
    by('block').disabled=by('small').disabled=useMap();
    frame.classList.toggle('ll-map',useMap());
    frame.classList.toggle('ll-tall',view.turn && useMap());
    frame.classList.toggle('ll-cinema',film);
    frame.classList.toggle('ll-walk',walk);
    for(const el of root.querySelectorAll('[data-view]')) {
      const name=el.dataset.view;
      el.setAttribute('aria-pressed',String(view.mode===name));
      if(name==='film')el.textContent=film ? running?'Pause film':view.frame===287?'Replay film':'Continue film':'Watch 12 s';
      if(['film','tower','overview','street'].includes(name))el.disabled=!available;
    }
    status(tip());
    repaint();
  }
  function display(t) {
    const map=useMap(),w=frame.clientWidth,h=frame.clientHeight-(map&&view.mode==='walk'?40:0);
    if(!w||!h) return;
    plan.hidden=!map;
    video.hidden=map;
    const scale=Math.min(devicePixelRatio, (map?1360:view.small?700:1280)/w, (map?1296:view.small?520:800)/h);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(map) {
      drawPlan(plan,set,previous,view,width,height);
      text('stats','2D plan · '+width+' × '+height+' · Metres');
    } else {
      try {
        scene??=stage(video,{capture:true});
        const stats=scene.draw(set,view,t,width,height);
        if(!began) began=performance.now();
        seen++;
        const elapsed=performance.now()-began;
        if(seen===1||elapsed>1200) {
          const speed=elapsed>1200&&seen>=4 ? ' · '+Math.round(elapsed/seen)+' ms per displayed frame':'';
          text('stats',width+' × '+height+' · '+stats.triangles.toLocaleString()+' drawn triangles · '+stats.calls+' draw calls'+speed);
          if(elapsed>1200) { began=performance.now(); seen=0; }
        }
      } catch {
        available=false;
        if(view.mode!=='walk')view.mode='map';
        pause();
        refresh();
        display(t);
        status('3D is unavailable. You can still shape the road and walk the map.');
      }
    }
  }
  function walk(dt) {
    const c=view.walk;
    const on=name=>Number(keys.has(name)||[...touching.values()].includes(name));
    const forward=on('up')-on('down'),right=on('right')-on('left');
    const count=c.lit.length, wasDone=c.done;
    moveWalk(set,c,forward,right,dt);
    if(audible&&c.lit.length>count)sound.ring(count);
    if(!wasDone&&c.done) {
      if(audible)sound.ring(3);
      refresh();
      status('All three stars are home. Walk again or watch the film.');
    }
    const star=set.stars.filter(s=>!c.lit.includes(s.id)).sort((a,b)=>Math.abs(a.d-c.d)-Math.abs(b.d-c.d))[0];
    const goal=star??{x:0,d:64};
    const offset=goal.x-road(set,goal.d)-(c.x-road(set,c.d));
    const direction=goal.d<c.d-.6?'Back':goal.d>c.d+.6?'Ahead':'Here';
    const steer=Math.abs(offset)<.65?'':offset<0?' · Left':' · Right';
    text('count',c.lit.length+' / 3 stars');
    text('hint',c.done?'Home':(star?'':'Beacon · ')+direction+steer+' · '+Math.round(Math.hypot(c.d-goal.d,offset))+' m');
  }
  function update(now) {
    pending=0;
    const dt=last?clamp((now-last)/1000,0,.08):0;
    last=now;
    if(view.mode==='film') {
      const old=view.frame;
      if(running) {
        view.frame=clamp(Math.floor((now-anchor)*.024),0,287);
        if (now-anchor>=12000) { pause();refresh(); }
      }
      if(old!==view.frame)changed=true;
      if(changed) {
        by('frame').value=String(view.frame);
        text('which',(view.frame+1)+' / 288');
        for(const [i,el] of [...root.querySelectorAll('[data-jump]')].entries()) {
          el.setAttribute('aria-pressed',String(shots[i].start<=view.frame&&view.frame<shots[i].end));
        }
      }
    } else if(view.mode==='walk') {
      walk(dt);
      watchClock+=dt;
      changed=true;
    }
    if(changed) {
      changed=false;
      display(view.mode==='film'?view.frame/24:watchClock);
    }
    if(running||view.mode==='walk'&&!view.walk.done&&(touching.size||keys.size||!useMap()))need();
  }

  function pause() { running=false; sound.stop(); }
  function play() {
    if(view.frame===287)view.frame=0;
    if(audible)sound.film(view.frame);
    running=true;
    anchor=performance.now()-view.frame/24*1000;
  }
  function show(mode,autoplay=true) {
    const again=mode===view.mode;
    clear();
    if(mode==='film'&&autoplay) {
      if (again&&running) pause(); else play();
    } else pause();
    view.mode=mode;
    view.drag=!!onGrip&&mode==='map';
    if(view.mode==='map'&&innerWidth<480)view.turn=true;
    if(mode==='walk') {
      walk(0);
      frame.focus({preventScroll:true});
      if(!again)frame.scrollIntoView({block:'center',behavior:'instant'});
    }
    seen=began=last=0;
    refresh();
  }

  function restart() {
    view.walk=startWalk();
    view.yaw=view.pitch=watchClock=0;
    show('walk');
  }
  function scrub(target) {
    pause();
    view.frame=clamp(Number(target),0,287);
    by('frame').value=String(view.frame);
    refresh();
  }
  for(const b of root.querySelectorAll('[data-view]')) b.onclick=()=>show(b.dataset.view);
  by('again').onclick=by('reset').onclick=restart;
  by('frame').oninput=event=>scrub(event.target.value);
  for(const b of root.querySelectorAll('[data-jump]')) b.onclick=()=>scrub(b.dataset.jump);
  for(const key of ['block','small']) by(key).onchange=()=>{
    view[key]=by(key).checked;
    seen=began=0;
    repaint();
  };
  by('sound').onclick=async()=>{
    try {
      if(audible) { sound.stop();audible=false; }
      else {
        await sound.enable();
        audible=true;
        if(running)play();
        else if(view.mode==='walk')sound.ring(0);
      }
      text('sound',audible?'Sound on':'Sound off');
      by('sound').setAttribute('aria-pressed',String(audible));
    } catch { audible=false;status('This device could not start sound. Play the scene on mute.'); }
  };
  by('turn').onclick=()=>{view.turn=!view.turn;refresh();};
  by('use-plan').onclick=()=>{rideMap=!rideMap;refresh();};
  by('still').onclick=()=>{
    if(running) { pause();refresh(); }
    const canvas=useMap()?plan:video;
    canvas.toBlob(blob=>{
      if(!blob)return;
      const a=document.createElement('a');
      a.download='street-'+view.mode+(view.mode==='film'?'-'+(view.frame+1):'')+'.png';
      a.href=URL.createObjectURL(blob);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    });
  };

  const directions={KeyW:'up',ArrowUp:'up',KeyS:'down',ArrowDown:'down',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
  window.addEventListener('keydown',event=>{
    if(view.mode!=='walk'||!directions[event.code]||event.metaKey||event.altKey||event.ctrlKey||
      !root.contains(event.target)&&event.target!==document.body||event.target.matches('input, select, textarea'))return;
    event.preventDefault();
    keys.add(directions[event.code]);
    need();
  });
  window.addEventListener('keyup',event=>keys.delete(directions[event.code]));
  window.addEventListener('blur',clear);
  for(const button of root.querySelectorAll('[data-walk]')) {
    button.onpointerdown=e=>{
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      touching.set(e.pointerId,button.dataset.walk);
      walk(.045);
      last=performance.now();
      need();
    };
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>touching.delete(e.pointerId);
    button.onclick=e=>{
      if(e.detail===0) {
        touching.set('key',button.dataset.walk);
        need();
        setTimeout(()=>touching.delete('key'),162);
      }
    };
  }
  let drag=null;
  video.onpointerdown=e=>{
    if(view.mode!=='walk')return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:view.yaw,pitch:view.pitch};
    video.setPointerCapture(e.pointerId);
  };
  video.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    view.yaw=clamp(drag.yaw+(drag.x-e.clientX)*.007,-1.5,1.5);
    view.pitch=clamp(drag.pitch+(e.clientY-drag.y)*.006,-.8,.81);
    repaint();
  };
  video.onlostpointercapture=()=>{drag=null;};
  video.ondblclick=()=>{view.yaw=view.pitch=0;repaint();};
  let grip=null;
  plan.onpointerdown=e=>{
    if(!view.drag||grip)return;
    const {index}=pick(plan,e);
    if(index>0) {
      e.preventDefault();
      grip={id:e.pointerId,index};
      plan.setPointerCapture(e.pointerId);
      plan.onpointermove(e);
    }
  };
  plan.onpointermove=e=>{
    if(grip?.id!==e.pointerId)return;
    const {index,x}=pick(plan,e,grip.index);
    onGrip(['first','middle','last'][index-1],x);
  };
  plan.onlostpointercapture=()=>{grip=null;};
  new ResizeObserver(repaint).observe(frame);
  document.addEventListener('visibilitychange',()=>{
    clear();
    if(document.hidden) {pause();last=0;}
    else refresh();
  });
  window.addEventListener('pagehide',e=>{
    clear();pause();cancelAnimationFrame(pending);pending=0;
    if(!e.persisted) {scene?.dispose();sound.close();}
  });
  window.addEventListener('pageshow',refresh);
  show(start,false);
  return {
    show, compare(value){view.showBefore=value;repaint();},
    replace(next){
      if(running)pause();
      set=layout(next);
      view.walk=startWalk();
      view.yaw=view.pitch=0;
      if(view.mode==='walk')show('street');
      else refresh();
    }
  };
}
