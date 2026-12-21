const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const delta=(plus,minus,set)=>Number(set.has(plus))-Number(set.has(minus));
const $=id=>document.getElementById(id);

export function controls(canvas,opt){
  const keys=new Set();
  const active=new Map();
  let gap=0;
  const distance=()=>{
    const [a,b]=active.values();
    return Math.hypot(b.x-a.x,b.y-a.y);
  };
  function local(x,y){
    const rect=canvas.getBoundingClientRect();
    return [(x-rect.left)*2/rect.width-1,1-(y-rect.top)*2/rect.height];
  }
  function zoom(factor){
    const state=opt.view();
    if(!state||state.feet)return;
    state.scale=clamp(state.scale*factor,.23,1.55);opt.update();
  }
  function turn(dx,dy){
    const v=opt.view();
    if(!v)return;
    v.yaw-=dx;
    if(v.feet)v.pitch=clamp(v.pitch+dy,-1.36,1.37);
    else v.tilt=clamp(v.tilt-dy,.09,1.52);
    opt.update();
  }
  $('in').onclick=()=>zoom(.82);$('out').onclick=()=>zoom(1/.82);
  canvas.addEventListener('wheel',event=>{
    if(!opt.view()||opt.view().feet||event.ctrlKey)return;
    event.preventDefault();zoom(Math.exp(clamp(event.deltaY*.0013,-.28,.28)));
  },{passive:false});
  canvas.onpointerdown=e=>{
    if(!opt.view()||e.button!==0||active.size>=2)return;
    canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    active.set(e.pointerId,{x:e.clientX,y:e.clientY,drag:false});
    if(active.size===2){for(const a of active.values())a.drag=true;gap=distance();}
    opt.hover(null);
  };
  canvas.onpointermove=e=>{
    if(!opt.view())return;
    const pointer=active.get(e.pointerId);
    if(!pointer){
      if(!active.size&&e.pointerType==='mouse')opt.hover(local(e.clientX,e.clientY));
      return;
    }
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(!pointer.drag&&Math.hypot(dx,dy)<5)return;
    pointer.drag=true;pointer.x=e.clientX;pointer.y=e.clientY;
    if(active.size===2){
      const now=distance();
      if(now>5&&gap>5)zoom(gap/now);
      gap=now;
    }else turn(dx*.008,-dy*.006);
  };
  canvas.onpointerup=e=>{
    const p=active.get(e.pointerId);active.delete(e.pointerId);
    if(p&&!p.drag&&opt.view()&&Math.hypot(p.x-e.clientX,p.y-e.clientY)<6)opt.tap(local(e.clientX,e.clientY));
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>active.delete(e.pointerId);
  canvas.onpointerleave=()=>opt.hover(null);
  const pressed=new Map();
  for(const b of document.querySelectorAll('[data-step]')){
    b.onpointerdown=e=>{
      if(!opt.view()?.feet||e.button!==0)return;
      b.setPointerCapture(e.pointerId);
      pressed.set(e.pointerId,b.dataset.step);
    };
    b.onpointerup=b.onlostpointercapture=b.onpointercancel=e=>pressed.delete(e.pointerId);
    b.oncontextmenu=e=>e.preventDefault();
    b.onclick=e=>{
      if(e.detail===0&&opt.view()?.feet)step(.08,new Set([b.dataset.step]));
    };
  }
  const clear=()=>{keys.clear();active.clear();pressed.clear();};
  window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',clear);
  const allowed=['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey||['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName))return;
    if(!opt.view()||$('save-dialog').open)return;
    if(e.code==='Space'&&e.target===canvas){
      e.preventDefault();if(!e.repeat)opt.tap([0,0]);return;
    }
    if(['Minus','Equal'].includes(e.code))zoom(e.code==='Minus'?1.12:1/1.12);
    if(!allowed.includes(e.code))return;
    if(e.code.startsWith('Arrow')&&e.target!==canvas&&e.target!==document.body)return;
    keys.add(e.code);e.preventDefault();
  });
  window.addEventListener('keyup',e=>{keys.delete(e.code);});
  function step(dt,held){
    const v=opt.view();
    if(!v||$('save-dialog').open)return;
    if(v.feet){
      const f=delta('KeyW','KeyS',held),s=delta('KeyD','KeyA',held);
      if(f||s){opt.walk(v,f,s,dt);opt.update();}
    }
    const dx=delta('ArrowLeft','ArrowRight',held),dy=delta('ArrowUp','ArrowDown',held);
    if(dx||dy)turn(dx*dt*1.7,dy*dt*(v.feet?1.15:-1.15));
  }
  return {clear,tick(dt){if(keys.size||pressed.size)step(dt,new Set([...keys,...pressed.values()]));}};
}
