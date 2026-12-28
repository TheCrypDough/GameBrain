import {clamp,hz} from './physics.mjs';

const defaults=[
  ['forward','Forward','KeyW'],['back','Backward','KeyS'],['left','Step left','KeyA'],['right','Step right','KeyD'],
  ['turnLeft','Look left','ArrowLeft'],['turnRight','Look right','ArrowRight'],
  ['up','Look up','ArrowUp'],['down','Look down','ArrowDown'],['fire','Pulse','Space'],['fine','Fine aim','ShiftLeft']
];
const label=key=>key.replace(/^Key(?=[A-Z]$)/u,'').replace(/^Digit/u,'').replace('Arrow','').replace('ShiftLeft','Left Shift');
const zero=()=>({x:0,y:0});
const allowed=/^(Key[A-OQ-Z]|Digit[0-9]|Arrow(Left|Right|Down|Up)|Space|Shift(Left|Right)|Enter|Numpad[0-9])$/u;

export function inputs({root,screen,data,active,canPlay,toggle,pause,leave}){
  const el=key=>root.querySelector('[data-rg-'+key+']');
  const stats=el('note'),fire=el('pulse'),left=el('left'),speed=el('speed'),invert=el('invert'),steady=el('steady');
  const keys=new Set(),pulses=new Set(),buttons=new Map(),bindings=new Map();
  const sticks={walk:zero(),aim:zero()};
  let pending=null,point=null,drag=zero(),pressed=false;
  const locked=()=>document.pointerLockElement===screen;
  const unlock=()=>{if(locked())document.exitPointerLock();};
  const release=()=>{
    keys.clear();pulses.clear();drag=zero();point=null;pressed=false;
    sticks.walk=zero();sticks.aim=zero();unlock();
  };
  function drawKeys(){
    for(const [id,action] of defaults){
      const button=buttons.get(id);
      button.textContent=action+' · '+(pending===id?'Press key':label(bindings.get(id)));
      button.setAttribute('aria-pressed',String(pending===id));
    }
  }
  for(const [id] of defaults){
    const button=document.createElement('button');button.type='button';
    el('bindings').append(button);buttons.set(id,button);
    button.onclick=()=>{pending=pending===id?null:id;stats.textContent='';drawKeys();};
  }
  el('reset').onclick=()=>{
    pending=null;
    for(const [id,,code] of defaults)bindings.set(id,code);
    stats.textContent='';drawKeys();
  };
  el('reset').onclick();
  steady.checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
  speed.oninput=()=>{el('speed-label').textContent=speed.value+'%';};
  left.onchange=()=>{fire.parentElement.classList.toggle('rg-left',left.checked);};
  el('options').ontoggle=()=>{
    pending=null;drawKeys();
    if(el('options').open)pause();
  };
  const bind=e=>{
    if(!pending||e.altKey||e.metaKey||e.ctrlKey||e.repeat)return;
    e.preventDefault();e.stopPropagation();
    if(e.code==='Escape'){pending=null;drawKeys();return;}
    if(!allowed.test(e.code)){stats.textContent='Choose a letter except P, a number, arrow, Shift, Enter or Space.';return;}
    for(const [id,code] of bindings)if(code===e.code)bindings.set(id,bindings.get(pending));
    bindings.set(pending,e.code);pending=null;drawKeys();
    stats.textContent='Key updated.';
  };
  el('bindings').addEventListener('keydown',bind,true);
  el('bindings').addEventListener('focusout',e=>{
    if(!el('bindings').contains(e.relatedTarget)){pending=null;drawKeys();}
  });
  const key=e=>{
    if(!active()||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('select,input,textarea,a'))return;
    if(e.code==='KeyP'){e.preventDefault();if(!e.repeat)toggle();return;}
    if(e.code==='Escape'&&!e.repeat){
      e.preventDefault();if(locked())unlock();else if(canPlay())pause();else leave?.();return;
    }
    if(!canPlay()||e.target.closest('button,summary')&&['Space','Enter'].includes(e.code))return;
    if(![...bindings.values()].includes(e.code))return;
    e.preventDefault();keys.add(e.code);
    if(e.code===bindings.get('fire')&&!e.repeat)pressed=true;
  };
  root.addEventListener('keydown',key);
  window.addEventListener('keyup',e=>keys.delete(e.code));
  function pulse(e){
    if(!canPlay()||e.button!==0)return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    pulses.add(e.pointerId);pressed=true;
  }
  fire.onpointerdown=pulse;
  fire.onpointerup=fire.onpointercancel=fire.onlostpointercapture=e=>pulses.delete(e.pointerId);
  fire.onclick=e=>{if(canPlay()&&e.detail===0)pressed=true;};
  for(const button of root.querySelectorAll('[data-rg-stick]')){
    const id=button.dataset.rgStick;
    const move=e=>{
      if(!canPlay()||!button.hasPointerCapture(e.pointerId))return;
      const box=button.getBoundingClientRect();
      const x=(e.clientX-box.left-box.width/2)*2/box.width,y=(e.clientY-box.top-box.height/2)*2/box.height;
      const scale=Math.max(1,Math.hypot(x,y));
      sticks[id]={x:x/scale,y:y/scale};
    };
    button.onpointerdown=e=>{
      if(!canPlay()||e.button!==0)return;
      e.preventDefault();button.setPointerCapture(e.pointerId);move(e);
    };
    button.onpointermove=move;
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=()=>{sticks[id]=zero();};
  }
  const track=el('lock');
  if(!screen.requestPointerLock)track.hidden=true;
  const denied=()=>{track.dataset.denied='true';track.hidden=true;};
  track.onclick=async()=>{
    if(!canPlay())return;
    try{screen.focus({preventScroll:true});await screen.requestPointerLock();}catch{denied();}
  };
  document.addEventListener('pointerlockerror',denied);
  document.addEventListener('pointerlockchange',()=>{
    if(locked()&&!canPlay())unlock();
    if(!locked())pulses.clear();
    track.textContent=locked()?'Esc to release':'Track mouse';
  });
  screen.addEventListener('pointerdown',e=>{
    if(!canPlay()||e.button!==0)return;
    screen.focus({preventScroll:true});
    if(locked()){pulses.add(e.pointerId);pressed=true;return;}
    e.preventDefault();screen.setPointerCapture(e.pointerId);
    point={x:e.clientX,y:e.clientY,id:e.pointerId,moved:0};
  });
  screen.addEventListener('pointermove',e=>{
    if(!canPlay()||locked()||point?.id!==e.pointerId)return;
    const x=e.clientX-point.x,y=e.clientY-point.y;
    point.x=e.clientX;point.y=e.clientY;point.moved+=Math.abs(x)+Math.abs(y);
    drag.x+=x;drag.y+=y;
  });
  document.addEventListener('mousemove',e=>{
    if(!canPlay()||!locked())return;
    drag.x+=e.movementX;drag.y+=e.movementY;
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    screen.addEventListener(event,e=>{
      pulses.delete(e.pointerId);
      if(point?.id!==e.pointerId)return;
      if(event==='pointerup'&&point.moved<5&&canPlay())pressed=true;
      point=null;
    });
  }
  function stick(n){
    const abs=Math.abs(n);
    if(!Number.isFinite(abs)||abs<.14)return 0;
    const v=clamp((abs-.14)/.86,0,1);
    return Math.sign(n)*(data.curve==='Precision'?v*v:v);
  }
  function input(){
    let pad;
    try{pad=[...(navigator.getGamepads?.()??[])].find(p=>p?.connected&&p.mapping==='standard');}catch{}
    const down=action=>Number(keys.has(bindings.get(action)));
    const axis=i=>stick(pad?.axes[i]??0);
    const moving=left.checked?2:0,aiming=2-moving;
    const forward=clamp(down('forward')-down('back')-stick(sticks.walk.y)-axis(moving+1),-1,1);
    const strafe=clamp(down('right')-down('left')+stick(sticks.walk.x)+axis(moving),-1,1);
    const x=clamp(down('turnRight')-down('turnLeft')+stick(sticks.aim.x)+axis(aiming),-1,1);
    const y=clamp(down('down')-down('up')+stick(sticks.aim.y)+axis(aiming+1),-1,1);
    const k=data.turn*Math.PI/180*(speed.valueAsNumber/100)*(down('fine')?.32:1);
    const turn=k*(drag.x/100+x*6.2/hz);
    const tilt=k*(drag.y/100+y*4.5/hz)*(invert.checked?1:-1);
    const fire=!!(pressed||down('fire')||pulses.size||pad?.buttons[7]?.pressed);
    pressed=false;drag=zero();
    return {forward,strafe,turn,tilt,fire,still:steady.checked};
  }
  function focus(){
    pending=null;drawKeys();
    el('options').open=false;
    screen.focus({preventScroll:true});
  }
  return {release,input,focus,steady,track};
}
