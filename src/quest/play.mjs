import {playerFor} from '../levels/cue-player.mjs';
import {cueAt} from './replies.mjs';
import {portrait} from './portrait.mjs';
import {journey} from './journey.mjs';
import {arrival} from './arrival.mjs';
import {interlude} from './interlude.mjs';
import {locationFilm,move,playEvents,screening} from '../levels/film.mjs';
import {places,purposes,readLevel} from './track.mjs';
import {actions,begin,turn,moment,objective,replay,saveRun,readRun} from './rules.mjs';
import {atlas,width,height,tile} from './atlas.mjs';

export function questGame(root,data,cast={}){
  const el=k=>root.querySelector('[data-q-'+k+']');
  const face=portrait(el('face'),cast);
  const canvas=el('map-view'),draw=atlas(canvas);
  let moves=[],m=begin(),placing=null,busy=false,skipped=false;
  let pending=null;
  const hear=el('hear');
  function recording(){
    const audio=playerFor(root);
    hear.hidden=!audio?.hasLine(cueAt(data,m));
    hear.textContent=audio?.ready()?'Hear line':'Hear line · turn on sound';
  }
  root.addEventListener('gb-sound-state',recording);
  const quiet=()=>playerFor(root)?.stopLine();
  const speak=(manual=false)=>playerFor(root)?.speak(cueAt(data,m),manual);
  hear.onclick=()=>{
    if(!busy&&!screening()&&!opening.active()&&!trail.moving())speak(true);
  };
  function landed(){
    if(pending&&pending.turn===m){
      playEvents([],null,[pending.event]);
      speak();
    }
    pending=null;
  }
  function handBack(pass){
    skipped=pass;paint();
    const first=el('actions').querySelector('button:enabled')??el('exits').querySelector('button:enabled');
    if(first){
      first.focus({preventScroll:true});
      el('line').parentElement.scrollIntoView({block:'nearest'});
    }
    landed();
  }
  const opening=interlude(el,canvas,handBack);
  const trail=journey(el,data,()=>m,key=>press(key,true),()=>busy||screening()||opening.active()||root.inert||!!placing,cast,quiet);
  const atChoice=()=>!!data.interlude&&m.here===5&&!!m.route&&!m.end;
  function watch(){
    if(busy||screening()||trail.moving()||!atChoice())return;
    if(!locationFilm('arrive-tower',handBack))opening.start(data);
  }
  el('watch').onclick=watch;
  const label=(key,value)=>{el(key).textContent=value;};
  const fail=msg=>label('error',msg);
  function paint(){
    draw(data,m,placing?.i??-1);
    const {speaker,text}=moment(data,m,skipped);
    el('watch').hidden=!atChoice();
    label('here',data[places[m.here]]+' · '+purposes[m.here]);
    label('xp',m.xp+' XP · Pass needs '+data.gateXP);
    label('speaker',speaker);
    label('line',text);
    face(data,cueAt(data,m));recording();
    label('count',m.finished?'Complete':'Turn '+m.steps);
    label('bag',[m.hero?data[m.hero]:'No class',data.supply+' × '+m.stock,m.key&&data.tool,
      m.friend&&data.ally,m.route&&!m.end&&data.item,m.paid&&'Reward collected'].filter(Boolean).join('  /  '));
    label('log',['Offer '+m.pledge,m.route?'Opened with '+(m.route==='unlock'?data.tool:data.ally):'Relic unrecovered',
      m.end?'Decision · '+data[m.end]:'Decision open',m.paid?'Reward paid once':'Reward unclaimed',
      'Home visits · '+m.visits[0]].join(' · '));
    label('goal',placing?'Select a position for '+data[places[placing.i]]:objective(data,m));
    const current=document.activeElement;
    const refocus=el('actions').contains(current)||el('exits').contains(current);
    el('actions').replaceChildren();el('exits').replaceChildren();
    for(const {key,label,blocked} of actions(data,m)){
      const b=document.createElement('button'),travel=key.startsWith('go');
      b.dataset.qAction=key;b.type='button';
      b.textContent=label+(blocked?' · '+blocked:'');
      b.dir='auto';b.disabled=!!blocked;
      if(!travel&&!blocked)b.className='ac-main';
      b.onclick=()=>press(key);
      el(travel?'exits':'actions').append(b);
    }
    el('actions').hidden=!el('actions').childElementCount;
    el('to').hidden=!el('exits').childElementCount;
    el('restart').disabled=el('back').disabled=!moves.length;
    el('branch').disabled=!m.end;
    trail.sync(!!placing);
    if(refocus)(el('actions').querySelector(':enabled')??el('exits').firstElementChild??el('branch')).focus({preventScroll:true});
  }
  function press(key,arrived=false){
    if(busy||screening()||opening.active()||trail.moving())return;
    if(moves.length>=2048){fail('This playthrough has reached 2,048 turns. Undo a turn or restart.');return;}
    quiet();
    if(!arrived&&key.startsWith('go')&&trail.travel(Number(key.slice(2))))return;
    const before=cueAt(data,m);
    skipped=false;m=turn(data,m,key);moves.push(key);fail('');label('message','');paint();
    const travel=key.startsWith('go');
    move(travel?'Travel':key,'Turn '+m.steps);
    if(!travel){
      const after=m;
      const reply=()=>{if(m===after&&(key==='maker'||key==='envoy'||cueAt(data,m)!==before))speak();};
      if(!playEvents([key],reply))reply();
    }
    else{
      const event=arrival(data,m);
      if(!event){speak();return;}
      pending={turn:m,event};
      if(atChoice())watch();
      else if(!locationFilm(event,handBack))landed();
    }
  }
  function resume(next){
    quiet();pending=null;
    skipped=false;
    m=replay(data,next);moves=[...next];fail('');label('message','');paint();
  }
  function revise(){
    quiet();pending=null;
    root.dispatchEvent(new Event('gb-quest-words'));
    skipped=false;
    let i=0,prior=begin();
    for(const key of moves){
      if(!actions(data,prior).some(a=>a.key===key&&!a.blocked))break;
      prior=turn(data,prior,key);i++;
    }
    if(i!==moves.length){
      moves=moves.slice(0,i);
      label('message','The rules changed. Resumed after the last legal turn · '+i+'.');
    }
    m=prior;paint();
  }
  function position(i,onPlace){
    placing=onPlace?{i,onPlace}:null;
    canvas.toggleAttribute('data-placing',!!placing);paint();
  }
  canvas.onclick=e=>{
    if(busy)return;
    const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)*width/box.width/tile,y=(e.clientY-box.top)*height/box.height/tile;
    if(placing){
      placing.onPlace([Math.max(2,Math.min(18,Math.round(x))),Math.max(2,Math.min(10,Math.round(y)))]);
      return;
    }
    const near=data.points.findIndex(([u,v])=>Math.hypot(u-x,v-y)<1.37);
    if(near<0||near===m.here)return;
    const key='go'+near;
    if(actions(data,m).some(row=>row.key===key))press(key);
    else label('message',!m.hero?'Choose your class first.':m.finished?'Your journey is complete.':'Follow the light rings or use the travel buttons.');
  };
  el('back').onclick=()=>resume(moves.slice(0,-1));
  el('branch').onclick=()=>{if(m.end)resume(moves.slice(0,moves.indexOf(m.end)));};
  el('restart').onclick=()=>resume([]);
  el('save').onclick=()=>{
    try{
      const save=saveRun(readLevel(data),moves);
      const a=document.createElement('a');
      const url=URL.createObjectURL(new Blob([JSON.stringify(save)],{type:'application/json'}));
      a.href=url;a.download='GameBrain-journey.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
      fail('');
    }catch(e){fail(e.message);}
  };
  el('restore').onclick=()=>el('upload').click();
  el('upload').onchange=async()=>{
    const file=el('upload').files[0];el('upload').value='';
    if(!file||busy||root.inert)return;
    trail.pause();busy=true;root.inert=true;
    try{
      if(file.size>65536)throw new Error();
      resume(readRun(data,JSON.parse(await file.text())));
      label('message','Restored turn '+moves.length+'.');
    }catch{fail('Choose a valid progress save from this quest version. Current progress is unchanged.');}
    finally{busy=false;root.inert=false;}
  };
  paint();
  function readout(){
    return m.steps?['Playtest','Turn '+m.steps+', '+m.xp+' XP, stock '+m.stock+
      (m.friend?', recruited':'')+(m.key?', tool crafted':'')+(m.finished?', complete':'')]:null;
  }
  return {revise,resume,position,readout,watch,moves:()=>[...moves],pause(){quiet();trail.pause();opening.pause();}};
}
