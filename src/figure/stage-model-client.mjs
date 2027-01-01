import {pieceFor,avatarFor} from './stage.mjs';

function setupPiece({el,all,url,change,state,refresh,release}){
  const menu=el('model'),motion=el('motion');
  const units={height:' cm',x:' cm',y:' cm',z:' cm',yaw:'°',delay:' f',speed:'%'};
  const selected=()=>state().plan.piece;
  const bind=binding({slot:'piece',selected,menu,motion,url,state,refresh});
  function placed(version){
    const position=menu.selectedOptions[0]?.dataset.placement;
    return {...pieceFor(version),...(position&&{...JSON.parse(position),yaw:0,shadow:false})};
  }
  menu.onchange=()=>change(n=>{
    if(menu.value)n.plan.piece=placed(menu.value);
    else delete n.plan.piece;
  });
  motion.onchange=()=>change(n=>{n.plan.piece.motion=Number(motion.value);});
  for(const key of ['shadow','repeat']){
    el(key).onchange=()=>change(n=>{n.plan.piece[key]=el(key).value==='1';});
  }
  el('home').onclick=()=>change(n=>{
    const old=n.plan.piece;
    n.plan.piece={...placed(old.version),motion:old.motion,speed:old.speed,delay:old.delay,repeat:old.repeat,shadow:old.shadow};
  });
  for(const slider of all('place')){
    slider.oninput=()=>change(n=>{n.plan.piece[slider.dataset.fsPlace]=slider.valueAsNumber;},slider);
    slider.onchange=slider.onblur=release;
  }
  function controls(){
    const piece=selected();
    menu.value=piece?.version??'';
    el('piece').hidden=!piece;
    const origin=menu.selectedOptions[0]?.dataset.level;
    el('level').hidden=!origin;
    if(origin)el('level').href=origin;else el('level').removeAttribute('href');
    if(!piece)return;
    for(const node of all('place')){
      const key=node.dataset.fsPlace;
      node.value=piece[key];
      el('unit="'+key+'"').textContent=piece[key]+units[key];
    }
    const clips=bind.options(piece);
    el('animated').hidden=!piece.motion;
    el('shadow').value=piece.shadow?'1':'0';
    el('repeat').value=piece.repeat?'1':'0';
    el('model-note').textContent=!state().draw?'The local movie printer can still use a saved pose.':
      !bind.loaded()?'':!clips.length?'This model has a fixed pose. Adjust its position and watch the contact shadow.':
      'Try each action with Play. The model keeps moving as you cut between cameras. Set a delay to time it to the cast.';
  }
  return {...bind,controls};
}

function binding({slot,selected,menu,motion,url,state,refresh}){
  let requested,ready,request=0,actions=[],failure=false;
  function options(piece){
    const clips=ready===piece.version?actions:[];
    const labels=menu.selectedOptions[0]?.hasAttribute('data-player-clips')&&clips.length===6?
      ['Stand','Walk','Run','Jump','Captured gesture','Guard']:[];
    motion.replaceChildren(new Option('Rest pose','0'),...clips.map(({number,frames})=>
      new Option((labels[number-1]??'Action '+number)+' · '+frames+'f',String(number))));
    if(piece.motion>clips.length)motion.add(new Option('Action '+piece.motion,String(piece.motion)));
    motion.value=String(piece.motion);
    motion.disabled=!clips.length;
    return clips;
  }
  function load(){
    const version=selected()?.version;
    const draw=state().draw;
    if(!draw||requested===version)return;
    const token=++request;
    requested=version;ready=null;actions=[];failure=false;
    draw.loadModel(version?url+'?model='+version:null,slot).then(clips=>{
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
  return {load,message,options,loaded:()=>ready===selected()?.version};
}

function setupCast(side,{el,all,url,change,state,refresh,release}){
  const view=key=>el(key+'="'+side+'"');
  const menu=view('avatar'),motion=view('act');
  const selected=()=>state().plan[side].avatar;
  const bind=binding({slot:side,selected,menu,motion,url,state,refresh});
  function adjust(key,value,source){
    change(n=>{n.plan[side].avatar[key]=value;},source);
  }
  menu.onchange=()=>change(n=>{
    const player=n.plan[side];
    if(!menu.value){delete player.avatar;return;}
    delete player.glance;
    player.avatar=avatarFor(menu.value);
    if(player.finish==='enter')player.finish='hold';
  });
  motion.onchange=()=>adjust('motion',Number(motion.value));
  view('track').onchange=()=>adjust('track',view('track').value==='1');
  const slides=all('body="'+side+'"');
  for(const node of slides){
    node.oninput=()=>adjust(node.dataset.adjust,node.valueAsNumber,node);
    node.onchange=node.onblur=release;
  }
  function controls(){
    const avatar=selected();
    menu.value=avatar?.version??'';
    view('role').hidden=!avatar;
    if(!avatar)return;
    const clips=bind.options(avatar);
    const head=!!clips[0]?.head;
    view('follow').hidden=!head;
    view('track').value=avatar.track?'1':'0';
    for(const node of slides){
      const key=node.dataset.adjust;
      node.value=avatar[key];
      node.labels[0].querySelector('.fs-reading').textContent=avatar[key]+(key==='yaw'?'°':key==='height'?' cm':'%');
      node.labels[0].hidden=key==='speed'&&!avatar.motion;
    }
    view('tip').textContent=!bind.loaded()?'':!clips.length?'This is a still model. The camera can move around it.':
      head?'The camera can track head movement. Set the eye line in a close-up.':
      'Aim follows your eye line at the mark. Check the framing through the whole action.';
  }
  return {...bind,controls};
}

export function stageModels(config){
  const items=[setupPiece(config),setupCast('a',config),setupCast('b',config)];
  return {
    controls(){for(const item of items)item.controls();},
    load(){for(const item of items)item.load();},
    message(){return items.map(item=>item.message()).find(Boolean)??'';}
  };
}
