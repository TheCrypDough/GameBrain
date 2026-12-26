import { clamp } from './geometry.mjs';

export function movement($,state,actions){
  const {refresh,toggle,switchMode,reset,pause}=actions;
  const pad=$('pad'),knob=$('knob'),stage=$('stage');
  let drag,stick,x=0,y=0;
  const keys=new Set();
  function resetPad(){
    x=y=0;stick=null;
    knob.style.transform='translate(0,0)';
  }
  function release(){drag=null;keys.clear();resetPad();}
  function movePad(e){
    const b=pad.getBoundingClientRect(),r=b.width*.32;
    x=(e.clientX-b.left-b.width/2)/r;
    y=(b.top+b.height/2-e.clientY)/r;
    const n=Math.max(Math.hypot(x,y),1);
    x/=n;y/=n;
    knob.style.transform='translate('+x*r+'px,'+(-y*r)+'px)';
    refresh();
  }
  pad.onpointerdown=e=>{
    if(stick!=null||e.button!==0)return;
    stick=e.pointerId;pad.setPointerCapture(stick);movePad(e);
  };
  pad.onpointermove=e=>{if(stick===e.pointerId)movePad(e);};
  pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=e=>{
    if(stick===e.pointerId)resetPad();
  };
  stage.onpointerdown=e=>{
    if(!state.walking||drag||e.button!==0)return;
    stage.focus({preventScroll:true});
    stage.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  stage.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId||!state.walking)return;
    turn((e.clientX-drag.x)*.28,(drag.y-e.clientY)*.23);
    drag.x=e.clientX;drag.y=e.clientY;
    refresh();
  };
  stage.onlostpointercapture=stage.onpointercancel=stage.onpointerup=e=>{
    if(drag?.id===e.pointerId)drag=null;
  };
  function turn(dx,dy){
    state.pose.heading=((state.pose.heading+dx)%360+360)%360;
    state.pose.pitch=clamp(state.pose.pitch+dy,-85,85);
  }
  const moveKeys=['w','a','s','d','arrowright','arrowleft','arrowup','arrowdown','q','e'];
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||$('notes')?.open||e.target.closest?.('select,input,textarea,[contenteditable]'))return;
    if(actions.within&&(!state.walking||!actions.within.contains(e.target)))return;
    const key=e.key.toLowerCase();
    if(!e.repeat&&key==='r')reset?.();
    if(!e.repeat&&key==='f')switchMode?.();
    if(toggle&&e.code==='Space'&&!e.target.closest?.('button')){
      e.preventDefault();
      if(!e.repeat)toggle();
    }
    if(state.walking&&moveKeys.includes(key)){
      e.preventDefault();keys.add(key);refresh();
    }
  });
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  actions.within?.addEventListener('focusout',e=>{
    // A press on the thumb pad blurs the canvas after pointer capture.
    // End held keys without cancelling the new drag.
    if(!e.relatedTarget?.nodeType||!actions.within.contains(e.relatedTarget))keys.clear();
  });
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){release();pause();}
  });
  const held=(...values)=>Number(values.some(k=>keys.has(k)));
  function motion(dt){
    const dx=held('e')-held('q');
    const f=y+held('w','arrowup')-held('s','arrowdown');
    const r=x+held('d','arrowright')-held('a','arrowleft');
    const distance=dt*2.45/Math.max(1,Math.hypot(f,r));
    if(dx)turn(dx*dt*96,0);
    return {forward:f*distance,right:r*distance,active:!!(dx||f||r)};
  }
  return {motion,release};
}
