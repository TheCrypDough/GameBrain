import {pieceFor} from './stage.mjs';

export function setupPiece({el,all,url,change,state,refresh,release}){
  const menu=el('model'),motion=el('motion');
  let requested,ready,request=0,actions=[],failure=false;
  const units={height:' cm',x:' cm',y:' cm',z:' cm',yaw:'°',delay:' f',speed:'%'};
  const selected=()=>state().plan.piece;
  menu.onchange=()=>change(n=>{
    if(menu.value)n.plan.piece=pieceFor(menu.value);
    else delete n.plan.piece;
  });
  motion.onchange=()=>change(n=>{n.plan.piece.motion=Number(motion.value);});
  for(const key of ['shadow','repeat']){
    el(key).onchange=()=>change(n=>{n.plan.piece[key]=el(key).value==='1';});
  }
  el('home').onclick=()=>change(n=>{
    const old=n.plan.piece;
    n.plan.piece={...pieceFor(old.version),motion:old.motion,speed:old.speed,delay:old.delay,repeat:old.repeat,shadow:old.shadow};
  });
  for(const slider of all('place')){
    slider.oninput=()=>change(n=>{n.plan.piece[slider.dataset.fsPlace]=slider.valueAsNumber;},slider);
    slider.onchange=slider.onblur=release;
  }
  function controls(){
    const piece=selected();
    menu.value=piece?.version??'';
    el('piece').hidden=!piece;
    if(!piece)return;
    for(const node of all('place')){
      const key=node.dataset.fsPlace;
      node.value=piece[key];
      el('unit="'+key+'"').textContent=piece[key]+units[key];
    }
    const clips=ready===piece.version?actions:[];
    motion.replaceChildren(new Option('Rest pose','0'),...clips.map(({number,frames})=>new Option('Action '+number+' · '+frames+'f',String(number))));
    if(piece.motion>clips.length)motion.add(new Option('Action '+piece.motion,String(piece.motion)));
    motion.value=String(piece.motion);
    motion.disabled=!clips.length;
    el('animated').hidden=!piece.motion;
    el('shadow').value=piece.shadow?'1':'0';
    el('repeat').value=piece.repeat?'1':'0';
    el('model-note').textContent=!state().draw?'The local movie printer can still use a saved pose.':
      ready!==piece.version?'':!clips.length?'This model has a fixed pose. Adjust its position and watch the contact shadow.':
      'Try each action with Play. The model keeps moving as you cut between cameras. Set a delay to time it to the cast.';
  }
  function load(){
    const version=selected()?.version;
    const draw=state().draw;
    if(!draw||requested===version)return;
    const token=++request;
    requested=version;ready=null;actions=[];failure=false;
    draw.loadModel(version?url+'?model='+version:null).then(clips=>{
      if(token!==request)return;
      ready=version;actions=clips;
      refresh();
    }).catch(()=>{
      if(token!==request)return;
      failure=true;
      refresh();
    });
  }
  function message(){
    const piece=selected();
    if(!piece)return '';
    if(!state().draw){
      return [...menu.options].some(o=>o.value===piece.version&&!o.disabled)?'':'Model unavailable. Pin the original GLB again or remove it from the scene.';
    }
    if(failure)return 'Model unavailable. Pin the original GLB and reopen, or choose an uncompressed model with embedded textures.';
    if(ready!==piece.version)return 'Opening the 3D model…';
    return piece.motion>actions.length?'Choose a motion from this model.':'';
  }
  return {controls,load,message};
}
