import {drawingDesk} from './actor-client.mjs';
import {connectLevel} from './files.mjs';
import * as scroll from './track.mjs';
import * as range from '../range/track.mjs';
import {paint as paintRange} from '../range/art.mjs';
import {rehearsal} from '../range/guide.mjs';
import * as patrol from '../patrol/track.mjs';
import {arc,clamp} from './physics.mjs';
import {mapStrip,paint as paintLevel} from './art.mjs';
import {crossing} from './crossing.mjs';
import {crossing as infiltrate} from '../patrol/crossing.mjs';
import {playtest as runLevel} from './play.mjs';
import {paint as paintPatrol} from '../patrol/art.mjs';
import {playtest as runPatrol} from '../patrol/play.mjs';
import {directTeam} from '../figure/crew-client.mjs';

const root=document.querySelector('[data-lv-game]');
const setup=JSON.parse(root.dataset.lvGame),data=structuredClone(setup.data);
const stealth=data.genre==='stealth',shooter=data.genre==='shooter';
const {options,brushes,columns,visible,height,mark,layout,blank,readLevel,pack,unpack,problem}=shooter?range:stealth?patrol:scroll;
const paint=shooter?paintRange:stealth?paintPatrol:paintLevel;
const playtest=shooter?(await import('../range/play.mjs')).playtest:stealth?runPatrol:runLevel;
const el=key=>root.querySelector('[data-lv-'+key+']');
const nodes=key=>root.querySelectorAll('[data-lv-'+key+']');
const screen=el('screen'),strip=el('map'),issue=el('issue'),status=el('status'),error=el('error');
const undo=[],redo=[],fields=[...nodes('setting')];
const {previous,credits,offers,workflow}=setup;
const idle=status.textContent;
let world=layout(data),brush='#',camera=0,cursor={x:2,y:10},stroke=null,dirty=false;
import {playSettings} from '../workspace/guide-settings.mjs';
const casting=setup.casting?drawingDesk(root,{...setup.casting,actor:setup.fromDrawing?null:setup.casting.actor},()=>change(false),fail):null;
const game=playtest(root,data,leave,casting?.cast);
playSettings(root,data,options,shooter?[
  ['Course','route theme heading'],['Camera','pace fov motion comfort'],
  ['Aim','turn curve reticle'],['Pulse','recharge feedback']
]:stealth?[
  ['Route','route guards theme pace'],['Sight','range angle exposure'],
  ['Distraction','memory noise signal']
]:[
  ['Track','route flags theme'],['Movement','pace lead rise apex'],['Forgiveness','edge buffer']
],()=>game.readout(),shooter?'shooter':stealth?'stealth':'scroll');
root.closest('main')?.addEventListener('gamebrain:guide',game.pause);
const team=directTeam({root,data,saved:credits,offers,refresh(){change(false);}});
const snapshot=()=>JSON.stringify([data,team.selected(),casting?.selection()??null]);
const saved=snapshot();
let current=saved;
function fail(message){error.textContent=message;error.scrollIntoView({block:'nearest'});}
function draw(){
  if(game.active())return;
  paint(screen,data,world,camera,{cursor,cast:casting?.cast(),grid:el('grid').checked,arcOn:el('arc').checked,
    hearing:el('noise')?.checked,route:stealth&&el('path').checked&&result?.route});
  if(strip)mapStrip(strip,data,world,camera);
  el('position').textContent='Column '+(cursor.x+1)+' · Row '+(cursor.y+1);
  if(strip)el('scroll').value=camera;
}
function sync(){
  if(checked!==current)cancelSearch();
  dirty=current!==saved||root.matches('[data-sounds-changed],[data-hints-changed],[data-color-changed]');
  const missing=casting?.selection()&&!casting.cast();
  status.textContent=dirty?'Unsaved edits':idle;
  if(el('save'))el('save').disabled=!!missing||!!previous&&!dirty;
  if(el('fork'))el('fork').disabled=!!missing;
  if(el('deliver'))el('deliver').hidden=dirty||!!problem(world);
  if(el('set'))el('set').hidden=dirty;
  el('undo').disabled=!undo.length;el('redo').disabled=!redo.length;
  el('name').value=data.title;
  for(const node of fields)node.value=data[node.dataset.lvSetting];
  if(shooter){
    el('distance').textContent=world.total+' beacons · '+data.turn+'° per 100 px · '+data.recharge+' s between pulses';
    el('guide').textContent=el('arc').checked?'Hide starting view':'Show starting view';
  }else if(stealth){
    el('distance').textContent=world.total+' keys · '+world.paths.map((path,i)=>(i?'C–D':'A–B')+' '+(Math.max(0,path.length-1)*2/data.pace).toFixed(1)+' s').join(' · ')+' per round trip';
    el('guide').textContent=el('arc').checked?'Hide sight lines':'Show sight lines';
  }else{
    el('distance').textContent=arc(data).distance.toFixed(1)+' tiles at full speed on level ground · '+data.apex*2+' frames in the air';
    el('guide').textContent=el('arc').checked?'Hide jump guide':'Show jump guide';
  }
  issue.textContent=missing?'Reopen the saved action or choose a different player.':problem(world);
  el('test').disabled=el('start').disabled=!!issue.textContent;
  if(stealth)el('watch').disabled=!!issue.textContent;
  draw();
}
function change(manual=true,clear=false){
  if(manual)team.changed(clear?[]:undefined,true);
  const after=snapshot();
  if(current!==after){
    undo.push(current);if(undo.length>64)undo.shift();
    redo.length=0;
    current=after;
  }
  error.textContent='';
  world=layout(data);
  sync();
}
async function recover(from,to){
  if(game.active()||casting?.busy())return;
  endStroke();
  if(!from.length)return;
  const [prior,tokens,actor]=JSON.parse(from.at(-1));
  if(casting&&JSON.stringify(actor)!==JSON.stringify(casting.selection())&&!await casting.choose(actor))return;
  to.push(current);from.pop();
  Object.assign(data,prior);
  team.changed(tokens);
  current=snapshot();
  world=layout(data);
  error.textContent='';
  sync();
}
function select(brushKey){
  brush=brushKey;
  for(const b of nodes('brush'))b.setAttribute('aria-pressed',String(b.dataset.lvBrush===brush));
  el('tip').textContent=brushes[brush][1];
}
function activate(panel){
  for(const button of nodes('tab'))button.setAttribute('aria-pressed',String(button.dataset.lvTab===panel));
  for(const box of nodes('panel'))box.hidden=box.dataset.lvPanel!==panel;
}
for(const b of nodes('brush'))b.onclick=()=>select(b.dataset.lvBrush);
for(const b of nodes('tab'))b.onclick=()=>activate(b.dataset.lvTab);
for(const field of fields)field.onchange=()=>{
  const key=field.dataset.lvSetting;
  data[key]=options[key][1].find(v=>String(v)===field.value);
  change();
};
el('name').oninput=()=>{
  data.title=el('name').value;
  change();
};
el('clear').onclick=()=>{data.paint=blank();change();};
el('undo').onclick=()=>recover(undo,redo);
el('redo').onclick=()=>recover(redo,undo);
el('grid').onchange=draw;
if(stealth){
  el('noise').onchange=draw;
  el('path').onchange=draw;
  el('watch').onclick=()=>{
    endStroke();
    if(game.start(Array(24*60).fill({})))mode(true);
  };
}
el('arc').onchange=sync;
el('guide').onclick=()=>{el('arc').checked=!el('arc').checked;sync();screen.focus();};

function scrollToTile(x){
  camera=clamp(Math.round(x),0,columns-visible);
  cursor.x=clamp(cursor.x,camera,camera+visible-1);
  draw();
}
if(strip)el('scroll').oninput=()=>scrollToTile(el('scroll').valueAsNumber);
if(strip)strip.onpointerdown=event=>{
  if(game.active()||event.button!==0)return;
  const bounds=strip.getBoundingClientRect();
  scrollToTile((event.clientX-bounds.left)/bounds.width*columns-visible/2);
};
function position(event){
  const box=screen.getBoundingClientRect();
  return {x:camera+clamp(Math.floor((event.clientX-box.left)/box.width*visible),0,visible-1),
    y:clamp(Math.floor((event.clientY-box.top)/box.height*height),0,height-1)};
}
function paintTo(point){
  const {x,y}=cursor;
  const count=Math.max(1,Math.abs(point.x-x),Math.abs(point.y-y));
  for(let i=1;i<=count;i++){
    if((shooter||stealth)&&'@GABCD'.includes(stroke.brush)&&i!==count)continue;
    mark(data,Math.round(x+(point.x-x)*i/count),Math.round(y+(point.y-y)*i/count),stroke.brush);
  }
  cursor=point;world=layout(data);draw();
}
function endStroke(event){
  if(!stroke||event&&event.pointerId!==stroke.id)return;
  stroke=null;change();
}
screen.onpointerdown=event=>{
  if(game.active()||stroke||event.button!==0&&event.button!==2)return;
  screen.focus({preventScroll:true});
  cursor=position(event);
  if(event.shiftKey){draw();return;}
  screen.setPointerCapture(event.pointerId);
  cancelSearch();
  stroke={id:event.pointerId,brush:event.button===2?'.':brush};
  paintTo(cursor);
};
screen.oncontextmenu=e=>e.preventDefault();
screen.onpointermove=event=>{
  if(game.active()||stroke&&stroke.id!==event.pointerId)return;
  const point=position(event);
  if(cursor.x===point.x&&cursor.y===point.y)return;
  if(stroke)paintTo(point);else{cursor=point;draw();}
};
screen.onpointerup=screen.onpointercancel=screen.onlostpointercapture=endStroke;
screen.addEventListener('keydown',event=>{
  if(game.active()||event.ctrlKey||event.altKey||event.metaKey)return;
  const keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(Object.hasOwn(keys,event.key)){
    const [x,y]=keys[event.key];
    cursor.x=clamp(cursor.x+x,0,columns-1);cursor.y=clamp(cursor.y+y,0,height-1);
    scrollToTile(clamp(camera,cursor.x-visible+1,cursor.x));
  }else if(['Enter',' ','Delete','Backspace'].includes(event.key)){
    mark(data,cursor.x,cursor.y,['Enter',' '].includes(event.key)?brush:'.');change();
  }else return;
  event.preventDefault();
});
root.addEventListener('keydown',event=>{
  if(game.active()||!event.ctrlKey&&!event.metaKey||event.target.closest('input,textarea,select'))return;
  if(event.code==='KeyZ'||event.code==='KeyY'){
    event.preventDefault();
    if(event.shiftKey||event.code==='KeyY')recover(redo,undo);else recover(undo,redo);
  }
});
let active,checked,result;
const searchName=el('test').textContent;
function cancelSearch(){
  if(active)cancelAnimationFrame(active.raf);
  active=result=checked=null;
  el('test').textContent=searchName;
  el('finding').hidden=true;
}
el('test').onclick=()=>{
  if(active){cancelSearch();return;}
  endStroke();
  if(problem(world))return;
  el('test').textContent='Cancel search';
  el('finding').hidden=false;
  el('show').hidden=el('locate').hidden=true;
  const info=el('progress');
  info.textContent=shooter?'Checking beacons and the exit…':stealth?'Checking sight lines and quiet steps…':'Checking jumps and landings…';
  if(stealth)el('path-choice').hidden=true;
  checked=current;
  result=null;
  draw();
  const copy=structuredClone(data);
  const search=active={moves:shooter?rehearsal(copy,world):(stealth?infiltrate:crossing)(copy)};
  function advance(){
    if(active!==search)return;
    const start=performance.now();
    let next;
    do{next=search.moves.next();}while(!next.done&&performance.now()-start<7);
    if(!next.done){
      search.raf=requestAnimationFrame(advance);
      return;
    }
    active=null;result=next.value;
    const {controls,ok,stars,jumps,x}=result;
    el('test').textContent=searchName;
    if(shooter){
      const count=result.hits+' of '+world.total+' lit · '+result.shots+' pulses';
      info.textContent=(ok?'Exit reached in '+(controls.length/60).toFixed(2)+' s':'Practice ended at 120 seconds')+' · '+count;
    }else if(stealth){
      const tally=result.keys+' of '+world.total+' keys';
      info.textContent=ok?'Unseen · '+(controls.length/60).toFixed(2)+' s · '+tally+' · '+(result.waits/60).toFixed(1)+' s waiting':
        'No unseen crossing in this search. '+tally+'. Try more cover at the last safe tile or take over the attempt.';
      el('path-choice').hidden=!controls.length;
      draw();
    }else{
      info.textContent=ok?'Gate reached · '+(controls.length/60).toFixed(2)+' s · '+jumps+' jumps · '+stars+' of '+world.total+' sparks':
        'No crossing found in this search. Try from column '+(Math.floor(x)+1)+' or change the route.';
    }
    el('show').hidden=!controls.length;
    el('show').textContent=ok?'Watch route':'Watch attempt';
    el('locate').hidden=ok;
  }
  search.raf=requestAnimationFrame(advance);
};
el('locate').onclick=()=>{
  if(!result||checked!==current)return;
  cursor={x:Math.floor(result.x),y:clamp(Math.floor(result.y-(stealth||shooter?0:.1)),0,height-1)};
  scrollToTile(cursor.x-visible/2);
  screen.focus();
};
el('show').onclick=()=>{
  if(!result||!result.controls.length||checked!==current)return;
  if(game.start(result.controls))mode(true);
};
function mode(play){
  casting?.stop();
  if(active)cancelSearch();
  el('finding').hidden=play||!result;
  root.classList.toggle('lv-testing',play);
  for(const key of ['navigate','toolbar','design'])el(key).hidden=play;
  screen.setAttribute('aria-describedby',play?'lv-keys':'lv-help');
  screen.scrollIntoView({block:'nearest'});
}
el('start').onclick=()=>{
  endStroke();
  if(!game.start())return;
  mode(true);
};
function leave(){
  game.stop();mode(false);sync();screen.focus({preventScroll:true});
}

connectLevel(root,{data,team,casting,previous,workflow,readLevel,pack,unpack,sync,fail,
  dirty:()=>dirty||!!stroke,before:endStroke,pause:game.pause,
  imported(){change(true,true);scrollToTile(0);}
});
window.addEventListener('pagehide',()=>{if(active)cancelSearch();});
select(brush);
if(setup.casting?.actor){
  activate('player');
  if(await casting.choose(setup.casting.actor,setup.casting.focus)&&setup.fromDrawing)change(false);
}
sync();
const variation=root.querySelector('[data-try-change]');
if(variation){
  const {key,value}=JSON.parse(variation.dataset.tryChange);
  data[key]=value;
  change();
}
root.inert=false;
