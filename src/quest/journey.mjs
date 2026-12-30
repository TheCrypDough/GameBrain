import {actions} from './rules.mjs';
import {places,problem} from './track.mjs';
import {heading,trails} from './roads.mjs';

const keys={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],
  w:[0,-1],s:[0,1],a:[-1,0],d:[1,0]};

// A walk is a preview of one legal action. Only arrival can commit it.
// Rewinding, importing a save, editing and changing views abandon the preview.
export function journey(el,data,state,arrive,locked,cast,depart){
  const map=el('map-view'),canvas=el('journey'),view=el('view'),camera=el('camera');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let scene,paths,layout,options,visible=false,follow=false,leg,request,last,drag;
  const down=new Set();
  const message=text=>{el('road-tip').textContent=text;};
  const blocked=()=>!visible||locked()||document.hidden||!!document.querySelector('dialog[open]');
  const valid=to=>actions(data,state()).some(a=>a.key==='go'+to&&!a.blocked);
  const pins=el('pins');
  function markOptions(){
    pins.replaceChildren();
    for(const [index,to] of options.entries()){
      const {left,top}=scene.project(data.points[to]);
      const b=document.createElement('button');
      const label=document.createElement('span'),number=document.createElement('b');
      b.type='button';b.style.left=left;b.style.top=top;
      label.textContent=data[places[to]];label.dir='auto';
      number.textContent=index+1;
      b.title=label.textContent;
      b.setAttribute('aria-label','Walk to '+label.textContent);
      b.append(number,label);b.onclick=()=>travel(to);
      pins.append(b);
      const exit=el('exits').querySelector('[data-q-action="go'+to+'"]');
      if(exit)exit.dataset.qToken=index+1;
    }
  }
  function controls(){
    map.hidden=visible;
    pins.hidden=follow||!!leg;
    el('board').hidden=canvas.hidden=camera.hidden=el('road-tip').hidden=!visible;
    el('on-road').hidden=!leg;
    for(const key of ['actions','to','watch','save'])el(key).inert=!!leg;
    view.textContent=visible?'Illustrated map':'Explore in 3D';
    camera.textContent=follow?'Show whole world':'Follow player';
    if(!visible)return;
    if(leg){
      el('destination').textContent=data[places[leg.to]];
      el('progress').value=leg.distance/leg.path.length;
      message(leg.speed?'On the road · Your turn counts at arrival.':'Paused · Keep moving in the same direction or finish the walk.');
    }else{
      const m=state();
      message(!m.hero?'Choose a class below to start walking.':m.finished?'Journey complete. Open your journal or revisit the choice.':
        'Tap a lit stop or choose a destination below. To walk, hold an arrow key or drag toward a road.');
    }
  }
  function draw(){
    if(visible)scene.show(data,state(),leg,follow);
  }
  function stage(){
    scene.stage(data,paths,state(),options,leg?.to,cast);
    draw();
  }
  function release(){
    cancelAnimationFrame(request);request=0;down.clear();drag=null;
  }
  function clear(){
    release();leg=null;
  }
  function flat(reason=''){
    clear();visible=false;controls();
    for(const b of el('exits').children)delete b.dataset.qToken;
    pins.replaceChildren();
    if(reason)el('message').textContent=reason;
  }
  function unavailable(){
    flat('3D needs WebGL on this device. You can keep playing on the illustrated map.');
    scene?.dispose();scene=null;
  }
  function sync(placing){
    clear();
    view.disabled=placing;
    if(placing)flat();
    if(!visible)return;
    const issue=problem(data);
    if(issue){flat(issue);return;}
    const next=JSON.stringify([data.points,data.roads]);
    if(next!==layout){
      paths=trails(data);layout=next;
    }
    options=actions(data,state()).filter(a=>a.key.startsWith('go')&&!a.blocked).map(a=>Number(a.key.slice(2)));
    controls();stage();markOptions();
  }
  view.onclick=async()=>{
    if(locked())return;
    if(visible){flat();return;}
    if(problem(data)){el('message').textContent=problem(data);return;}
    view.disabled=true;
    try{
      const {board}=await import('./scene.mjs');
      if(locked()||!view.isConnected)return;
      scene??=board(canvas);
      visible=true;el('message').textContent='';sync(false);
      if(visible)canvas.focus({preventScroll:true});
    }catch{unavailable();}
    finally{view.disabled=false;}
  };
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();unavailable();});
  camera.onclick=()=>{
    follow=!follow;controls();draw();canvas.focus({preventScroll:true});
  };
  function cancel(){
    if(!leg)return;
    clear();controls();stage();
  }
  function pause(){
    release();
    if(leg){
      leg.speed=0;leg.auto=false;
      controls();draw();
    }
  }
  function finish(){
    if(!leg||blocked())return;
    const {to,origin}=leg;
    if(state()!==origin||!valid(to)){cancel();return;}
    clear();controls();arrive('go'+to);
  }
  function tick(now){
    request=0;
    if(!leg)return;
    if(blocked()){pause();return;}
    const delta=leg.speed*Math.min(.09,Math.max(0,now-last)/1000);
    last=now;leg.distance+=delta;leg.travelled+=Math.abs(delta);
    if(leg.distance>=leg.path.length){finish();return;}
    if(leg.speed<0&&leg.distance<=0){cancel();return;}
    el('progress').value=leg.distance/leg.path.length;
    draw();request=requestAnimationFrame(tick);
  }
  function walk(to,speed,auto=false){
    if(blocked()||!valid(to))return;
    if(!leg){
      const origin=state(),path=paths.get(origin.here,to);
      depart?.();
      leg={path,origin,to,distance:0,travelled:0};
      scene.stage(data,paths,origin,options,to,cast);
    }
    leg.auto=auto;
    leg.speed=auto?Math.max(3,leg.path.length/2.4):speed;
    controls();
    if(!request){last=performance.now();request=requestAnimationFrame(tick);}
  }
  function travel(to){
    if(!visible)return false;
    if(!leg&&!blocked()&&valid(to)){
      canvas.focus({preventScroll:true});
      walk(to,0,true);
      if(reduced.matches)finish();
    }
    return true;
  }
  function steer(dx,dz){
    if(blocked())return;
    if(leg?.auto)return;
    if(!dx&&!dz){
      if(leg){cancelAnimationFrame(request);request=0;leg.speed=0;controls();draw();}
      return;
    }
    const from=state().here;
    const to=leg?.to??heading(data,from,options,dx,dz);
    if(to==null){
      if(options.length)message('No road that way. Aim toward a lit stop or choose a destination below.');
      return;
    }
    const [x,z]=data.points[from],[u,v]=data.points[to];
    walk(to,dx*(u-x)+dz*(v-z)<0?-3.1:3.1);
  }
  function keyboard(e){
    if(e.altKey||e.metaKey||e.ctrlKey||blocked())return;
    if(e.key==='Escape'&&leg){e.preventDefault();cancel();return;}
    const key=e.key.length===1?e.key.toLowerCase():e.key;
    if(!Object.hasOwn(keys,key))return;
    e.preventDefault();
    if(e.repeat||drag)return;
    if(e.type==='keydown')down.add(key);
    else if(!down.delete(key))return;
    let x=0,z=0;
    for(const k of down){x+=keys[k][0];z+=keys[k][1];}
    steer(x,z);
  }
  canvas.onkeydown=canvas.onkeyup=keyboard;
  canvas.onblur=()=>{if(!leg?.auto)pause();};
  canvas.onpointerdown=e=>{
    if(drag||down.size||!e.isPrimary||e.button!==0||blocked()||leg?.auto)return;
    canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,z:e.clientY,moved:false};
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return;
    const x=e.clientX-drag.x,z=e.clientY-drag.z;
    if(Math.hypot(x,z)<14){if(drag.moved)steer(0,0);return;}
    drag.moved=true;steer(x,z);
  };
  canvas.onpointerup=e=>{
    if(e.pointerId!==drag?.id)return;
    const {moved}=drag;drag=null;
    if(moved){steer(0,0);return;}
    const to=scene.pick(e.clientX,e.clientY);
    if(to!==undefined)travel(to);
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(e.pointerId===drag?.id)pause();};
  el('finish-road').onclick=()=>{canvas.focus({preventScroll:true});finish();};
  el('cancel-road').onclick=()=>{cancel();canvas.focus({preventScroll:true});};
  window.addEventListener('blur',pause);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',e=>{pause();if(!e.persisted)scene?.dispose();});
  return {sync,travel,pause,moving:()=>!!leg};
}
