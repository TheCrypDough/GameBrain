import { cameraDesk } from './camera-match.mjs';
import { openFromEdit } from './match-frame.mjs';
import { lightingDesk } from './sky-client.mjs';
import { photoStart } from '../survey/entry-client.mjs';
import { connectSpaces } from './join-client.mjs';
import { photoCheck } from '../survey/angle-client.mjs';
import { plate } from '../survey/plate.mjs';
import { screenings } from './film-client.mjs';
import { delivery } from './kit-client.mjs';
import { calibrate,clamp,range } from './geometry.mjs';
import { empty,layout,mark,findItem,remove,addRoom,addWall,addOpening,addProp,addFloor } from './plan.mjs';
import { compile,follow,inspection,walk,clear,cameraHit } from './navigation.mjs';
import { observatory } from './practice.mjs';
import { world } from './world.mjs';
import { pick,mapView } from './map.mjs';
import { requestWidth } from './correction.mjs';
import { shotEdit } from './shot-edit.mjs';
import { button,node,numeric,inspector,cameraControls,proposal } from './controls.mjs';

const root=document.querySelector('[data-rooms]');
const $=s=>root.querySelector('[data-'+s+']');
const all=s=>[...root.querySelectorAll('[data-'+s+']')];
const {pictures,version,history,practice,entries,floor,draft:scan,skies=null}=JSON.parse($('state').value);
const path=root.dataset.path,locationPath=$('location').getAttribute('href');
const map=mapView($('map')),board=$('world');
const keys=new Set(),requested=new Map();
let saved=version,plan=layout(version?.plan??(practice?observatory():empty()));
const initial=JSON.stringify(plan);
// Follow edits of a converted plan through undo and redo. A return to the
// previous design (or opening a different design) leaves the scan behind.
const fromScan=new WeakSet();
function converting(){return scan&&saved===version&&fromScan.has(plan);}
let model=compile(plan),frames=follow(plan),report=inspection(plan);
let mode=!scan&&practice&&!version||plan.anchor&&location.hash==='#capture'?'walk':'plan',tool='select',id=null,hover=null,dots=[],sheetImage=null;
let actor=start(),lens=null,engine=null,frame=0,index=0,playing=false,playFrom=0;
let previous=0,scheduled=false,dirty=false,saving=false;
const past=[],future=[];
const photoLayer=plate($,path,refresh);
const showMovie=screenings($,path,enterTake,pause);
const kit=delivery($,path,savePlan,()=>({plan,frames,saved,dirty,saving}),showMovie,v=>replace(v,'Opened an earlier plan. Undo to return to the latest layout.'),propose);
const syncLight=lightingDesk($,{skies,path,current:()=>plan,change,reset:resetLight});
const note=s=>{$('message').textContent=s;};
function clearOverlay(){
  $('overlay').value='';lens=null;requested.delete('overlay');
}
const shapeOf=plan=>JSON.stringify([plan.anchor,plan.floors,plan.walls,plan.props]);
const entryShape=entries&&shapeOf(plan);
let sameShape=!!entries;
const entrance=photoStart($,entries,{
  active:()=>mode==='walk'&&sameShape&&!saving,pose:()=>actor,stops:()=>plan.stops,refresh,clearOverlay,
  imageUrl:key=>path+'/reference?on='+saved.id+'&at='+key,
  visit(mark){
    keys.clear();actor=mark;id=null;
    clearOverlay();$('backdrop').value='photo';
    panel();note('');
  },
  handoff(eye,feet){
    if(cameraHit(model,eye,feet))return note('An obstacle crosses this move. Try a lower camera.');
    if(!change(n=>{n.start=feet;n.stops=[eye,feet];}))return;
    $('eye').checked=false;
    switchMode('film');selectMark(0);
    note('Play the two-second move. At frame 48 choose Walk from here. Undo restores the route and start.');
  },
  changeMark(j){
    if(!change(n=>{n.stops[j]={...actor,seconds:n.stops[j].seconds};}))return;
    $('eye').checked=false;
    switchMode('film');selectMark(j);
    const flag=report.issues.length||report.walkHit?'Review the route before using this shot.':'Play the approach and check the next cut.';
    note('Mark '+(j+1)+' uses this camera. Timing kept. '+flag+' Undo restores the previous mark.');
  }
});
const angles=photoCheck($,{
  path,save:savePlan,pause,refresh,warn:note,restore:v=>replace(v,''),
  state:()=>({mode,frame,plan,frames,saved,saving,dirty,standing:p=>clear(model,p.east,p.north)}),
  see(at){
    frame=at;index=frames[at].leg;$('backdrop').value='photo';
    clearOverlay();
    switchMode('film');
  }
});
const camera=cameraDesk($,{
  path,
  start(){
    if(saving||mode==='plan')return;
    pause();keys.clear();
    if(!engine)draw();
    if(!engine||!plan.walls.length&&!plan.floors.length&&!plan.props.length){
      note('Draw a room or place a prop before matching a photo.');return;
    }
    const stage=engine;
    return {plan,stage,overlay:lens,pose:{...current()},marks:plan.stops.length,
      capture(pose,size){
        try{return stage.still(pose,size);}finally{refresh();}
      }};
  },
  valid:s=>!!s&&s.plan===plan&&s.stage===engine&&!saving,
  canWalk:c=>clear(model,c.east,c.north)&&!cameraHit(model,c)&&c.north<=engine.edge,
  canShoot:c=>!cameraHit(model,c),
  walk(camera){
    if(cameraHit(model,camera)||!clear(model,camera.east,camera.north)||camera.north>engine.edge)return false;
    actor=mark({...camera,seconds:2});
    clearOverlay();entrance?.reset();$('backdrop').value='room';
    switchMode('walk');
    note('Trying the matched camera. Add a camera mark to keep it or Reset walk to return to the start.');
    return true;
  },
  keep(camera,selection){
    if(cameraHit(model,camera)||!selection)return false;
    const add=selection==='new',j=add?plan.stops.length:Number(selection);
    if(!add&&(!Number.isInteger(j)||!plan.stops[j]))return false;
    if(!change(n=>{n.stops[j]={...camera,seconds:add?2:n.stops[j].seconds};}))return false;
    clearOverlay();entrance?.reset();$('backdrop').value='room';$('eye').checked=false;
    switchMode('film');selectMark(j);
    note('Matched camera at mark '+(j+1)+'. '+(report.issues.length||report.walkHit?'Review the route. ':'')+
      'Undo restores your previous plan. Save plan to keep the shot.');
    return true;
  }
});
const direct=shotEdit($,{
  pause,propose,note,
  state:()=>({plan,frame,count:frames.length,saved:saved&&!dirty,saving,
    exact:mode==='film'&&!!frames.length&&current()===frames[frame]&&
      !$('overlay').value&&!lens&&(!plan.anchor||$('backdrop').value==='room')})
});
const fail=e=>note(e?.message||'Review the plan and try again.');
const rounded=v=>Number(v.toFixed(3));
const heading=deg=>((deg%360)+360)%360;
const caption={select:'Select an object to edit it. Drag to pan.',room:'Pick opposite corners. Four walls and a floor form the room.',
  wall:'Mark the start and end of a wall.',door:'Tap the centre of a door on a wall. Allow 1.2 m.',
  window:'Tap a wall to add a window. Glass stops walking.',prop:'Tap where the centre of the furniture belongs.',
  start:'Tap an open spot for the start.',floor:'Tap each corner in order, then close the floor.',
  ruler:'Pick two points to measure between them.',scale:'Mark both ends of the known length on the image.',
  move:'Tap the new centre of the selected piece.'};
$('coast').value=practice&&!scan?'sea':'flat';

function start(){return {...plan.start,height:1.63,fov:72,seconds:2};}
function resetWorld(){
  if(engine)engine.dispose();
  engine=null;
}
function current(){
  if(mode!=='film')return actor;
  const camera=frames[frame]||plan.stops[0]||actor;
  return $('eye').checked?{...camera,height:1.63,pitch:0}:angles.pose(camera);
}
function renderMap(){
  map.draw({plan,id,dots,hover,tool,photo:sheetImage?.pin===plan.sheet?.pin?sheetImage?.bitmap:null});
}
function showPhoto(width,height){
  if(entrance?.draw(width,height))return;
  const overlay=$('photo');
  if(!lens){overlay.hidden=true;return;}
  overlay.hidden=false;
  if(overlay.width!==width||overlay.height!==height){overlay.width=width;overlay.height=height;}
  const c=overlay.getContext('2d'),w=lens.naturalWidth,h=lens.naturalHeight;
  const scale=Math.min(width/w,height/h);
  c.clearRect(0,0,width,height);
  c.globalAlpha=Number($('alpha').value)/100;
  c.drawImage(lens,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);
  $('gate').textContent=Math.abs(w/h-width/height)>.015?'Different proportions. Image fitted without cropping or stretching. Compare the centre first.':
    'Match the eye height, vertical lines and horizon. The photo stays private.';
}
function draw(){
  if(mode==='plan'){renderMap();return;}
  const w=board.clientWidth,h=board.clientHeight;
  if(!w||!h)return;
  try{
    if(!engine)engine=world(board,plan,{time:$('sun').value,quality:$('quality').value,coast:$('coast').value==='sea'});
    const ratio=Math.min(1.75,window.devicePixelRatio||1,1800/w);
    const pose=current();
    engine.draw(pose,w*ratio,h*ratio);
    const emptyView=photoLayer.draw(plan.anchor,pose,board.width,board.height)===false;
    showPhoto(board.width,board.height);
    angles.draw();
    const fullView=!$('plate').hidden&&$('backdrop').value==='photo';
    $('view-gap').hidden=mode!=='walk'||!emptyView||!fullView||!$('photo').hidden;
    $('looks').classList.toggle('rm-image',fullView);
    $('pick').textContent=fullView?'Select Geometry to edit an object.':'Tap an object to edit it.';
    $('performance').textContent=fullView?'Photo model · Captured light. Walk checks use the editable geometry.':engine.triangles().toLocaleString()+' model triangles · '+
      (plan.props.length>64?'Large plan uses simple furniture. ':'')+
      ($('coast').value==='sea'?'Imagined coast. ':'')+'Light and view are temporary.';
    $('position').textContent=rounded(pose.east)+' E · '+rounded(pose.north)+' N · '+Math.round(heading(pose.heading))+'°';
    if(mode==='film'){
      if(!playing)direct.sync();
      $('seek').value=frame;
      $('timecode').textContent=frames.length?(frame+1)+' / '+frames.length+' · '+(frames.length/24).toFixed(2)+' s':'Add two marks';
    }
  }catch(e){
    switchMode('plan');
    note('3D needs WebGL 2. The plan and your changes are available here. '+e.message);
  }
}
function tick(now){
  scheduled=false;
  const dt=Math.min(.09,(now-previous)/1000);previous=now;
  if(mode==='walk'&&keys.size){
    const held=k=>Number(keys.has(k));
    const f=Math.max(held('w'),held('arrowup'))-Math.max(held('s'),held('arrowdown'));
    const side=held('d')-held('a'),turn=held('arrowright')-held('arrowleft');
    actor.heading=heading(actor.heading+turn*dt*90);
    const step=dt*2.45/Math.max(1,Math.hypot(f,side));
    const after=walk(model,actor,f*step,side*step);
    if(!engine||after.north<=engine.edge)actor=after;
  }
  if(playing){
    frame=clamp(Math.floor((now-playFrom)*.024),0,frames.length-1);
    if(frame>=frames.length-1)pause();
  }
  draw();
  if(playing||keys.size)refresh();
}
function refresh(){
  if(!scheduled){scheduled=true;requestAnimationFrame(tick);}
}
function pause(){playing=false;$('play').textContent='Play';}
function remember(stack){
  if(stack.length===40)stack.shift();
  stack.push(plan);
}
function status(){
  syncLight();
  dirty=JSON.stringify(plan)!==(saved?JSON.stringify(saved.plan):initial);
  if(scan)$('from-scan').hidden=!converting();
  const available=saved&&!dirty&&plan.floors.length;
  $('location').href=locationPath+(available?'?plan='+saved.id:'');
  $('location').textContent=available?'Connect floors · v'+saved.revision:'Connect floors';
  $('revision').textContent=(saved?'v'+saved.revision:'Draft')+(dirty?' · Changed':'');
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;
  photoLayer.sync(plan.anchor,saved);
  if(entrance){
    sameShape=entryShape===shapeOf(plan)&&entryShape===shapeOf(saved.plan);
    entrance.sync();
  }
  angles.sync();
  if(mode==='film')direct.sync();
  kit();
  $('blocks').disabled=saving;
  $('blocks').textContent=dirty||!saved?'Save & open workshop':'Open workshop · v'+saved.revision;
  $('add-camera').disabled=plan.stops.length>=8;
  $('add-camera').title=plan.stops.length>=8?'All eight marks are in use. Edit or remove one in Film.':'';
  $('save').disabled=saving;
  $('save').textContent=saving?'Saving…':'Save plan';
}
function update(){
  pause();keys.clear();resetWorld();
  model=compile(plan);frames=follow(plan);report=inspection(plan);
  frame=clamp(frame,0,Math.max(0,frames.length-1));index=clamp(index,0,Math.max(0,plan.stops.length-1));
  $('title').textContent=plan.name;
  $('check').textContent=report.issues.length?'Review the route':plan.walls.length?'Local checks clear':'Start drawing';
  $('check').classList.toggle('rm-trouble',!!report.issues.length);
  $('totals').textContent=[[report.rooms,'floor'],[report.doors,'door'],[report.windows,'window'],[plan.stops.length,'mark']]
    .map(([n,s])=>n+' '+s+(n===1?'':'s')).join(' · ');
  $('issues').replaceChildren(...report.issues.map(v=>node('li',v)));
  $('path-test').textContent=!frames.length?'Add two marks to test a continuous route.':report.walkHit?
    'Walking route meets '+report.walkHit.id+' at frame '+(report.walkHit.frame+1)+'.':
    'Standing clearance along all '+frames.length+' frames.';
  status();details();tracing();modes();panel();refresh();
}
function change(fn,msg='',options={}){
  try{
    const next=structuredClone(plan);
    const selection=fn(next);
    const valid=layout(next);
    if(JSON.stringify(valid)!==JSON.stringify(plan)){
      if(options.fromScan??converting())fromScan.add(valid);
      remember(past);future.length=0;plan=valid;
    }
    if(typeof selection==='string')id=selection;
    if(id&&!findItem(plan,id))id=null;
    if(options.reset){actor=start();frame=index=0;map.fit();id=null;}
    if(options.home)actor=start();
    if(options.fit)map.fit();
    dots=[];hover=null;
    if(options.select)tool='select';
    update();note(msg);return true;
  }catch(e){fail(e);return false;}
}
function replace(value,msg){
  return change(next=>{delete next.anchor;delete next.daylight;Object.assign(next,value);},msg,{reset:true,select:true,fromScan:scan?.plan===value});
}
function undo(from,to){
  if(!from.length)return;
  remember(to);plan=from.pop();id=null;actor=start();tool='select';dots=[];hover=null;
  update();note(from===past?'Undone.':'Redone.');
}
$('unpair').onclick=()=>change(n=>{delete n.anchor.pair;},'Kept the geometry and A’s original model. Undo to restore both.');
$('detach').onclick=()=>change(n=>{delete n.anchor;},'Detached photo view. Geometry and camera marks kept. Undo to restore.');
$('undo').onclick=()=>undo(past,future);
$('redo').onclick=()=>undo(future,past);
window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue='';}});
function details(){
  for(const k of ['name','basis','source'])$('details').elements.namedItem(k).value=plan[k];
}
$('details').onsubmit=e=>{
  e.preventDefault();const fields=Object.fromEntries(new FormData(e.target));
  change(next=>{Object.assign(next,fields);},'Plan details updated.');
};
function resetTool(next){
  tool=next;dots=[];hover=null;
  if(tool!=='move')id=null;
  modes();panel();refresh();
}
function modes(){
  for(const item of all('mode'))item.setAttribute('aria-pressed',String(mode===item.dataset.mode));
  for(const item of all('only'))item.hidden=mode!==item.dataset.only;
  for(const item of all('tool'))item.setAttribute('aria-pressed',String(tool===item.dataset.tool));
  $('map').hidden=mode!=='plan';board.hidden=mode==='plan';
  if(mode!=='walk')$('view-gap').hidden=true;
  if(mode==='plan')photoLayer.hide();
  $('photo').hidden=mode==='plan'||!lens;
  entrance?.sync();
  $('seeing').hidden=mode==='plan';$('props').hidden=tool!=='prop';
  $('hint').textContent=caption[tool];$('finish').hidden=tool!=='floor'||dots.length<3;
  $('cancel').hidden=!dots.length&&tool==='select';
  $('trace').hidden=mode!=='plan';
  $('play').disabled=$('seek').disabled=!frames.length;
  $('seek').max=Math.max(0,frames.length-1);
  $('take').disabled=!plan.stops.length;
  const chips=plan.stops.map((s,j)=>{
    const b=button('Mark '+(j+1),()=>selectMark(j));
    b.setAttribute('aria-pressed',String(j===index));return b;
  });
  $('marks').replaceChildren(...chips);
}
function switchMode(value){
  if(value!=='film')angles.stop();
  pause();keys.clear();mode=value;dots=[];tool='select';id=null;hover=null;
  modes();panel();refresh();note('');
}
for(const b of all('mode'))b.onclick=()=>switchMode(b.dataset.mode);
for(const b of all('tool'))b.onclick=()=>{
  if(b.dataset.tool==='scale'&&!plan.sheet)return note('Choose a tracing image first.');
  resetTool(b.dataset.tool);note('');
};
$('cancel').onclick=()=>resetTool('select');
function selectMark(j){
  index=j;pause();
  frame=Math.min(Math.max(frames.length-1,0),Math.round(plan.stops.slice(0,j).reduce((n,m)=>n+m.seconds,0)*24));
  modes();panel();refresh();
}

function panel(){
  const view=$('inspector');
  view.replaceChildren();
  const match=findItem(plan,id);
  if(match&&mode!=='film'){
    view.append(button('Done',()=>{id=null;panel();refresh();}));
    inspector(view,match,{
      onSelect:newId=>{id=newId;panel();refresh();},
      onMove:()=>{const old=id;switchMode('plan');id=old;resetTool('move');},
      onApply:patch=>change(next=>{Object.assign(findItem(next,id).item,patch);},'Updated '+id+'. Undo restores the previous shape.'),
      onRemove:()=>change(next=>{remove(next,id);},'Removed '+id+'. Undo to restore it.'),
    });
    proposal(view,match,{saved:!!saved&&!dirty,walk:mode==='walk',propose,parse:requestWidth});
    return;
  }
  if(mode==='film'){
    if(!plan.stops.length){
      view.append(node('h2','Plan your shot'),node('p','Walk to the start of the shot. Add a camera mark there and another where you want to finish.'),
        button('Walk to a mark',()=>switchMode('walk')));
      return;
    }
    const swap=delta=>{
      const j=index+delta;
      if(change(n=>{[n.stops[j],n.stops[index]]=[n.stops[index],n.stops[j]];}))selectMark(j);
    };
    cameraControls(view,plan.stops[index],mode,{index,count:plan.stops.length,
      apply:fields=>{if(change(n=>{Object.assign(n.stops[index],fields);},'Camera updated.'))selectMark(index);},
      remove:()=>{if(change(n=>{n.stops.splice(index,1);},'Camera mark removed.'))selectMark(index);},
      up:()=>swap(-1),down:()=>swap(1)});
    if(plan.stops.length===1)view.append(node('p','Walk to a second position and add another mark to play the move.'));
    return;
  }
  if(mode==='walk'){
    cameraControls(view,actor,mode,{apply:fields=>{
      try{actor=mark({...actor,...fields});panel();refresh();note('Eye and lens updated.');}catch(e){fail(e);}
    }});
    if(!clear(model,actor.east,actor.north))view.append(node('p','You are inside a solid. Reset the walk or move Start in Plan.'));
  }else{
    cameraControls(view,plan.start,mode,{apply:fields=>change(n=>{n.start=fields;},'Starting point updated.',{home:true})});
    if(!plan.walls.length)view.prepend(button('Try The Tide Room',example));
  }
}
$('eye').onchange=refresh;
$('face-model').onclick=()=>{
  if(mode!=='walk'||$('view-gap').hidden)return;
  keys.clear();
  const target=photoLayer.face(actor);
  if(target){
    Object.assign(actor,target);
    note('Turned toward the scene. Your position is unchanged.');
  }else{
    $('backdrop').value='room';
    note('No photo view here. Showing Geometry.');
  }
  board.focus({preventScroll:true});panel();refresh();
};
$('look-behind').onclick=()=>{keys.clear();actor.heading=heading(actor.heading+180);panel();refresh();note('Turned around in place.');};
$('home').onclick=()=>{actor=start();id=null;panel();refresh();note('Back at your start.');};
$('here').onclick=()=>change(n=>{n.start=actor;},actor.height===1.63&&actor.fov===72?'This is the new starting point.':'New starting point. Reset walk uses player height (1.63 m) and a 72° lens.');
$('add-camera').onclick=()=>{
  if(change(n=>{n.stops.push({...actor,seconds:2});},'Camera mark added. Open Film to play or edit the shot.')){
    index=plan.stops.length-1;frame=Math.max(0,frames.length-1);
  }
};
$('play').onclick=()=>{
  $('screen').pause();
  if(playing)return pause();
  if(frame>=frames.length-1)frame=0;
  $('direct').open=false;
  playFrom=performance.now()-frame*1000/24;playing=true;$('play').textContent='Pause';refresh();
};
$('seek').oninput=()=>{pause();frame=Number($('seek').value);refresh();};
$('take').onclick=()=>{
  const p=current();
  if(!clear(model,p.east,p.north))return note('The camera is above a solid. Choose a frame with room to stand.');
  actor=mark({...p,seconds:2});switchMode('walk');
  note('Walking from frame '+(frame+1)+'. Your film is unchanged.');
};
for(const name of ['quality','sun','coast'])$(name).onchange=resetLight;
function resetLight(){
  syncLight();
  kit();resetWorld();refresh();
};

async function enterTake(clip,at,active){
  if(saving||dirty)throw Error('Save your changes before loading the movie’s original camera marks.');
  if(saved?.id!==clip.source){
    const before=plan;
    const r=await fetch(path+'/'+clip.source,{redirect:'error',cache:'no-store'});
    if(!r.ok)throw Error('Check the original layout version.');
    const record=await r.json();
    if(!active())return;
    if(before!==plan||saving||dirty)throw Error('Check your layout changes first.');
    if(!replace(record.plan,''))throw Error('Reopen the original layout.');
  }
  angles.stop();$('eye').checked=false;clearOverlay();
  $('backdrop').value=clip.mode==='set'?'room':'photo';
  if(clip.mode==='set'){
    $('quality').value=clip.quality;$('sun').value=clip.time;$('coast').value=clip.coast?'sea':'flat';
    syncLight();kit();resetWorld();
  }
  frame=at;index=frames[at]?.leg??0;
  switchMode('film');
  note('Layout v'+clip.layout+' · Film '+clip.version+' · frame '+(at+1)+'. Try Walk from here.'+
    (saved?.id!==clip.source?' This older draft can be saved as a new revision.':''));
  $('view').scrollIntoView({block:'center'});
}

function distance(){
  return Number($('snap').value);
}
const snap=(x,k)=>k?rounded(Math.round(x/k)*k):Number(x.toFixed(5));
function point(x,y){
  const p=map.world(x,y);
  if(['select','ruler','scale'].includes(tool))return p;
  if(['floor','wall','room'].includes(tool)&&distance()){
    let best=8/map.scale,target;
    for(const w of plan.walls)for(const v of [w.a,w.b]){
      const d=range(v,p);if(d<best){best=d;target=v;}
    }
    if(target)return target;
  }
  return p.map(v=>snap(v,distance()));
}
function place(x,y){
  const p=point(x,y);
  if(tool==='select'){
    id=pick(plan,p,Math.min(.5,8/map.scale))?.id??null;
    panel();refresh();return;
  }
  if(tool==='start'){
    change(n=>{n.start={...plan.start,east:p[0],north:p[1]};},'Start moved.',{home:true,select:true});return;
  }
  if(tool==='door'||tool==='window'){
    const w=pick(plan,map.world(x,y),Math.min(1,16/map.scale),true);
    if(!w)return note('Tap a wall where you want the opening.');
    change(n=>addOpening(n,w.id,snap(w.x,distance()),tool).id,'Edit the opening in the selection panel.',{select:true});return;
  }
  if(tool==='prop'||tool==='move'){
    change(n=>{
      if(tool==='prop')return addProp(n,$('furniture').value,p).id;
      findItem(n,id).item.at=p;return id;
    },'Furniture placed.',{select:true});return;
  }
  if(!dots.length||tool==='floor'){
    if(dots.length===128)return note('Close the floor before adding more points.');
    dots.push(p);modes();refresh();note(tool==='floor'?dots.length+' points. Pick the next corner.':'Pick the second point.');return;
  }
  const a=dots[0];
  if(tool==='scale'){
    change(n=>{n.sheet=calibrate(n.sheet,a,p,$('length').valueAsNumber);},'Image rescaled. Existing drawings kept their dimensions.',{fit:true,select:true});
  }else if(tool==='ruler'){
    dots=[];modes();refresh();note('Distance · '+rounded(range(a,p))+' m');
  }else if(tool==='room'||tool==='wall'){
    change(n=>(tool==='room'?addRoom:addWall)(n,a,p).id,'Placed. Select an edge to edit its exact dimensions.',{select:true});
  }
}
$('finish').onclick=()=>change(n=>addFloor(n,dots).id,'Floor added. Draw the walls separately.',{select:true});
$('fit').onclick=()=>{map.fit();refresh();};
$('plus').onclick=()=>{map.zoom(1.4);refresh();};
$('minus').onclick=()=>{map.zoom(1/1.4);refresh();};

function relative(e,canvas){
  const r=canvas.getBoundingClientRect();
  return [e.clientX-r.left,e.clientY-r.top];
}
board.addEventListener('click',e=>{
  if(mode!=='film'||!engine||!frames.length||!plan.props.length)return;
  // Hold the authored frame. A window does not obscure a furnishing
  // behind it, but a wall still does. Walk retains its normal window pick.
  pause();
  const [x,y]=relative(e,board);
  direct.select(engine.pick(x/board.clientWidth,y/board.clientHeight,true));
});
for(const canvas of [$('map'),board]){
  const floor=canvas=== $('map');
  let drag=null;
  canvas.onpointerdown=e=>{
    if(!floor&&mode==='film'&&e.button===0){pause();return;}
    if(!floor&&mode!=='walk'||drag||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    const [x,y]=relative(e,canvas);
    drag={pointer:e.pointerId,x,y,moved:false};canvas.focus({preventScroll:true});
  };
  canvas.onpointermove=e=>{
    const [x,y]=relative(e,canvas);
    if(!drag){
      if(floor){hover=point(x,y);refresh();}
      return;
    }
    if(drag.pointer!==e.pointerId)return;
    const dx=x-drag.x,dy=y-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<4)return;
    drag.moved=true;drag.x=x;drag.y=y;
    if(floor){map.pan(dx,dy);hover=null;}
    else{
      actor.heading=heading(actor.heading+dx*.28);
      actor.pitch=clamp(actor.pitch-dy*.23,-85,85);
    }
    refresh();
  };
  canvas.onpointerup=e=>{
    if(drag?.pointer!==e.pointerId)return;
    const click=!drag.moved;drag=null;
    if(!click)return;
    const [x,y]=relative(e,canvas);
    if(floor)place(x,y);
    else if(engine){
      if(!$('plate').hidden&&$('backdrop').value==='photo')return note('Switch to Geometry to select the walls and objects behind this view.');
      id=engine.pick(x/canvas.clientWidth,y/canvas.clientHeight);
      panel();note(id?'Selected '+id+'. Edit its dimensions or choose Done.':'');
    }
  };
  canvas.onlostpointercapture=e=>{if(drag?.pointer===e.pointerId)drag=null;};
  canvas.onpointerleave=()=>{if(floor){hover=null;refresh();}};
}
$('map').addEventListener('wheel',e=>{
  e.preventDefault();map.zoom(e.deltaY>0?.84:1/.84,...relative(e,$('map')));refresh();
},{passive:false});
for(const b of all('key')){
  b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);refresh();};
  b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>keys.delete(b.dataset.key);
}
window.addEventListener('keydown',e=>{
  if(e.target.closest?.('input,textarea,select,dialog,video')||e.metaKey||e.altKey||e.ctrlKey)return;
  const k=e.key.toLowerCase();
  if(k==='escape'){resetTool('select');pause();return;}
  if(mode!=='walk'||!['a','s','d','w','arrowup','arrowdown','arrowleft','arrowright'].includes(k))return;
  e.preventDefault();keys.add(k);refresh();
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();keys.clear();}});

const picture=pin=>pictures.find(v=>v.pin===pin);
async function image(channel,pin){
  requested.set(channel,pin);
  if(!pin)return null;
  const v=picture(pin);
  if(!v)return null;
  const bitmap=new Image();bitmap.src=v.url;
  try{await bitmap.decode();}
  catch{if(requested.get(channel)===pin)note('The saved image could not be opened. Check its exact Library version.');return null;}
  if(requested.get(channel)!==pin)return null;
  return bitmap;
}
for(const target of ['sheet','overlay']){
  $(target).add(new Option('No image',''));
  for(const v of pictures)$(target).add(new Option(v.role+' · '+v.title,v.pin));
}
$('match').hidden=!pictures.length;
$('alpha').oninput=refresh;
$('overlay').onchange=async()=>{
  entrance?.reset();refresh();
  const pin=$('overlay').value;
  const img=await image('overlay',pin);
  if($('overlay').value===pin){lens=img;refresh();}
};
$('sheet').onchange=async()=>{
  const pin=$('sheet').value,snapshot=plan.sheet;
  if(!pin){change(n=>{n.sheet=null;},'Tracing image removed.');return;}
  const img=await image('sheet',pin);
  if($('sheet').value!==pin||snapshot!==plan.sheet)return;
  if(!img){$('sheet').value=plan.sheet?.pin||'';return;}
  sheetImage={pin,bitmap:img};
  if(!change(n=>{n.sheet={pin,center:[0,0],width:14,angle:0,aspect:img.naturalWidth/img.naturalHeight,measure:null};},
    'Set a known distance, then pick the two ends on the plan.',{fit:true,select:true})){
    sheetImage=null;tracing();refresh();
  }
};
function tracing(){
  const s=plan.sheet;
  $('paper').hidden=!pictures.length&&!s;
  $('sheet-settings').hidden=!s;
  root.querySelector('[data-tool="scale"]').disabled=!s;
  $('sheet').value=s?.pin??'';
  if(!pictures.length&&!s)$('trace-guide').textContent='Add a floor plan to a saved place, then open the layout from that place.';
  if(!s){sheetImage=null;$('calibrated').textContent='';return;}
  const missing=!picture(s.pin);
  $('calibrated').textContent=missing?'Pin this exact version again to see the image.':
    s.measure?'Measured span · '+s.measure.metres+' m':'Scale has not been measured.';
  if(missing&&![...$('sheet').options].some(v=>v.value===s.pin))$('sheet').add(new Option('Unavailable image',s.pin,true,true));
  if(s.pin!==sheetImage?.pin&&!missing){
    image('sheet',s.pin).then(bitmap=>{
      if(bitmap&&plan.sheet?.pin===s.pin){sheetImage={pin:s.pin,bitmap};refresh();}
    });
  }
  const fields=$('sheet-fields');fields.replaceChildren();
  const values=numeric(fields,[['x','East (m)',s.center[0]],['y','North (m)',s.center[1]],
    ['angle','Turn (°)',s.angle],['width','Width (m)',s.width]]);
  $('sheet-settings').onsubmit=e=>{
    e.preventDefault();const {x,y,angle,width}=values();
    change(n=>{n.sheet={...s,center:[x,y],width,angle,measure:width===s.width?s.measure:null};},
      'Image aligned. Drawings unchanged.',{fit:true});
  };
}
function revisions(items){
  $('history').replaceChildren(...items.map(v=>button('v'+v.revision+' · '+v.name,async()=>{
    try{
      const settled=plan;
      const r=await fetch(path+'/'+v.id);
      if(!r.ok)throw new Error('Open a saved version of this plan.');
      const record=await r.json();
      if(settled!==plan)throw new Error('Plan changed. Choose the revision again.');
      replace(record.plan,'Opened v'+v.revision+'. Save to keep this as a new revision.');
    }catch(e){fail(e);}
  })));
}
async function propose(values){
  const local=plan;
  if(values.fromBlender&&(dirty||!saved))throw new Error('Reopen the layout used to export the set.');
  const job={...values,coast:$('coast').value==='sea',time:$('sun').value,quality:$('quality').value};
  if(values.focus==='walk')job.camera={...actor};
  if(saving)throw new Error('Let the current save finish.');
  if((!saved||dirty)&&!await savePlan())throw new Error('Save your latest plan first.');
  if(local!==plan||dirty||!saved)throw new Error('The layout changed. Select your object again.');
  const submitted=saved.id;
  const res=await fetch(path+'/change',{method:'POST',body:new URLSearchParams({source:saved.id,job:JSON.stringify(job)})});
  if(!res.headers.get('content-type')?.includes('application/json'))throw new Error('Check your sign-in and try again.');
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'Check this change.');
  if(local!==plan||dirty||submitted!==saved.id)throw new Error('The plan changed. Reopen the earlier proposal from Compare one change.');
  location.assign(data.url);
}
$('save').onclick=savePlan;
async function savePlan(){
  if(saving)return;
  saving=true;status();note('Saving the private plan…');
  try{
    const record=JSON.stringify(plan);
    const res=await fetch(path+(converting()?scan.search:''),{method:'POST',body:new URLSearchParams({record,parent:saved?.id??''})});
    if(!res.headers.get('content-type')?.includes('application/json'))throw new Error('Check your sign-in and try saving again.');
    const json=await res.json();
    if(!res.ok)throw new Error(json.error||'Plan could not be saved.');
    saved=json.version;revisions(json.history);
    if((scan||floor)&&location.search)window.history.replaceState(null,'',path);
    // A visit belongs to the saved layout that opened it. Don't try to
    // replay the old arrival against a newly saved layout on reload.
    if(saved.id!==version?.id&&new URLSearchParams(location.search).has('at'))
      window.history.replaceState(null,'',path+location.hash);
    note('Saved v'+saved.revision+'.'+(record!==JSON.stringify(plan)?' Newer changes remain on screen.':''));
    return true;
  }catch(e){fail(e);return false;}
  finally{
    saving=false;status();
    if($('stage-width'))$('stage-width').textContent=saved&&!dirty?'Compare widths':'Save plan & compare';
  }
}
function example(){
  replace(observatory(),'An imagined coastal studio. Try walking through the central doors.');
  $('coast').value='sea';switchMode('walk');
}
$('blocks').onclick=async()=>{
  const notice=$('block-note');
  if(!plan.walls.length&&!plan.props.length&&!plan.floors.length){
    notice.textContent='Draw a room or add an object first.';return;
  }
  const before=plan;
  if(saving||(!saved||dirty)&&!await savePlan()||plan!==before||dirty||!saved){
    notice.textContent='Check the saved version before opening the workshop.';return;
  }
  pause();
  notice.textContent='Preparing the cutaway…';
  location.assign(path+'/blocks/'+saved.id);
};
$('example').onclick=example;
$('blank').onclick=()=>{
  replace(empty(),'New layout.');$('coast').value='flat';switchMode('plan');resetTool('room');
};
$('download').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'gamebrain.layout.v1',metres:true,
    plan:{...plan,anchor:undefined,name:'Imported layout',source:'',basis:'design',sheet:null}},null,2)],{type:'application/json'}));
  const link=node('a');link.href=url;link.download='layout.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  note('Geometry can reveal the shape of a private building. Review it before sharing.');
};
$('import').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>1024*1024)throw new Error('Choose a layout file up to 1 MiB.');
    const before=plan;
    const data=JSON.parse(await file.text());
    if(data.format!=='gamebrain.layout.v1'||data.metres!==true)throw new Error('Choose a GameBrain layout in metres.');
    if(before!==plan)throw new Error('The plan changed. Open the file again.');
    const value=layout({...data.plan,anchor:undefined,name:'Imported layout',source:'',basis:'design',sheet:null});
    replace(value,'Geometry loaded. Review the start and camera marks.');
  }catch(e){note(e instanceof TypeError||e instanceof SyntaxError?'Choose a complete layout JSON file.':e.message);}
};
connectSpaces($,{
  path,current:()=>({plan,saved,selected:id,saving}),
  before:()=>{keys.clear();pause();},
  apply(next){
    if(!replace(next,''))return;
    clearOverlay();
    $('backdrop').value=next.anchor?.pair?'photo':'room';$('eye').checked=false;
    switchMode('film');
    note('Draft crossing. Play the shot or take control. Undo restores the plan and its camera marks. Save to keep the new version.');
    $('view').scrollIntoView({block:'nearest'});
  },
});
new ResizeObserver(refresh).observe($('view'));
window.addEventListener('pagehide',e=>{
  entrance?.reset();
  if(!e.persisted){photoLayer.clean();resetWorld();}
});
window.addEventListener('pageshow',e=>{if(e.persisted)entrance?.sync();});
revisions(history);
const firstShot=practice&&!version&&location.hash==='#tide-room';
const cameraLink=location.hash==='#match-camera'&&$('camera-open');
const incoming=camera&&openFromEdit(path,version,(image,label)=>{
  if(dirty||saved!==version||mode!=='walk')throw Error();
  camera.useFrame(image,label);
});
if(cameraLink||incoming)mode='walk';
if(location.hash==='#sky'){
  mode='walk';
  $('sky-panel').open=true;
  $('backdrop').value='room';
}
if(firstShot){
  mode='film';frame=37;index=frames[frame].leg;
  $('sun').value='sunset';
  $('view').after($('message'));
}
if(floor&&floor.id!==version?.id){
  replace(floor.plan,'Editing floor v'+floor.revision+'. Save a new plan, then choose it in Connect floors.');
}else if(scan){
  replace(scan.plan,'Walk the route before saving.');
  if(!converting())note('This layout already matches the scan.');
}else{
  update();
  entrance?.start();
}
if(incoming){
  note('Opening your frame from the cut…');
  incoming.then(()=>note(''),error=>note(error.message));
}
if(cameraLink)requestAnimationFrame(()=>cameraLink.click());
if(firstShot)note('Tap the bench in the left window to try a turn. Or press Play, then Walk from here.');
kit.reopen?.();
