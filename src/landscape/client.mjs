import {offerSettings} from '../workspace/guide-settings.mjs';
import {readSurface,surfaceData,surfaces} from './surfaces.mjs';
import {finishControls} from './finish-client.mjs';
import {landDirection,portableDirection} from './direction.mjs';
import {cameraProposals} from './camera-proposals.mjs';
import {movieControls} from './movie-client.mjs';
import {mountShots} from './shot-desk.mjs';
import {readShots,fps,totalFrames} from './shots.mjs';
import {studioTrip} from './studio-trip.mjs';
import {worldOpening} from './move-design.mjs';
import {projectVersions} from './versions.mjs';
import {briefCrew} from './brief.mjs';
import {directTeam} from '../figure/crew-client.mjs';
import {snowAt,landKind,openingClock,readView,readLand,originalLand,landFields,landGroups,landSettings,duration} from './plan.mjs';
import {createGrid,landscapePlants} from './grid.mjs';
import {heightmap} from './heightmap.mjs';
import {sampleEnvironment} from '../environment/sampler.mjs';
import {landscapeScene} from './scene.mjs';
import {cameraControl} from './camera.mjs';

const root=document.querySelector('[data-landscape]');
const el=name=>root.querySelector('[data-ls-'+name+']');
const notice=text=>{el('notice').textContent=text;};
const fields=[...root.querySelectorAll('[data-land-key]')];
const tips={
  Terrain:'Shuffle changes the layout. Keep the seed to try a new landform over the same hills and valleys.',
  Sky:'Play the scene to see the wind push the canopy. Try Snow flurries or Storm clearing, then scrub back to the first second.',
  Shore:'Use Above to see what floods. Steep slopes and wet ground leave gaps in the woodland.'
};
function tab(name){
  for(const button of root.querySelectorAll('[data-ls-tab]')){
    const selected=button.dataset.lsTab===name;
    button.setAttribute('aria-pressed',String(selected));
    root.querySelector('#ls-'+button.dataset.lsTab).hidden=!selected;
  }
  el('tip').textContent=tips[name];
}
for(const button of root.querySelectorAll('[data-ls-tab]'))button.onclick=()=>tab(button.dataset.lsTab);
tab('Terrain');
const canvas=el('screen'),play=el('play'),scrub=el('scrub');
let scene,playing=false;
function unavailable(){
  stop();
  el('fallback').hidden=false;
  el('still').disabled=true;
  el('trip').disabled=true;
  el('watch').disabled=true;
  scene?.dispose();
  scene=null;
}
try{scene=landscapeScene(canvas);}
catch{unavailable();}
canvas.addEventListener('webglcontextlost',unavailable);
const ref=JSON.parse(root.dataset.lsSource);
const data={...(ref.data?.land??ref.opening?.land??originalLand)};
let surface=ref.data?readSurface(ref.data):ref.opening?.surface??'grove',applied;
el('surface').value=surface;
let plan,grid,plants,second=0,last,request=0;
let generation=0;
const edited=()=>{generation++;};
const camera=cameraControl(root,()=>{edited();queue();});
const finish=finishControls(el,ref,()=>{
  edited();
  queue();
  notice('Look changed. Save a version to keep it with your camera shots.');
},queue);
for(const field of fields)field.addEventListener('input',edited);
function queue(){if(!request)request=requestAnimationFrame(draw);}
function stop(){
  playing=false;
  play.textContent='Play weather';
}
function renderFrame(state,finish){
  if(!scene)return false;
  try{
    scene.render({data,plan,grid,state,view:camera.current(),...finish});
    return true;
  }catch{
    unavailable();
    notice('The preview could not draw every layer. Save a recipe and reopen it on a WebGL 2 device.');
    return false;
  }
}
function draw(now){
  request=0;
  if(playing){
    second=Math.min(duration,second+Math.max(0,now-last)/1000);
    last=now;
    if(second===duration)stop();
    else queue();
  }
  const state=sampleEnvironment(plan.profile,second);
  renderFrame(state,finish.monitor());
  readout(state);
}
function readout(state){
  scrub.value=String(second);
  el('time').textContent=second.toFixed(1)+' / '+duration+' s';
  const sky=plan.snow?`Snow ${Math.round(snowAt(plan,state.time)*100)}%  ·  Visibility ${Math.round(state.visibility)} m`:
    `Rain ${Math.round(state.rain)} mm/h`;
  el('report').textContent=`${plants.length} plants  ·  Wind ${Math.hypot(state.windEast,state.windNorth).toFixed(1)} m/s  ·  ${sky}  ·  Waves ${state.waveHeight.toFixed(2)} m`;
}
function refresh(){
  const next=landSettings(data);
  const sculpt=!grid||JSON.stringify(plan.generator)!==JSON.stringify(next.generator);
  const replant=sculpt||next.woodland!==plan.woodland||next.water!==plan.water;
  plan=next;
  el('snow-export').hidden=!plan.snow;
  if(sculpt){
    grid=createGrid(plan);
    scene?.setGrid(grid);
  }
  if(replant){
    plants=landscapePlants(grid,plan);
  }
  if(replant||applied!==surface){
    scene?.setPlants(plants,surface);
    applied=surface;
  }
  el('label').textContent=landFields.landform[1][data.landform];
  el('dim').textContent=`${plan.samples} × ${plan.samples} samples · north at top · ${grid.step} m spacing · black ${grid.min} m · white ${grid.max} m · water at ${Number(plan.water.toFixed(3))} m`;
  for(const field of fields)field.value=String(data[field.dataset.landKey]);
  queue();
}
const team=directTeam({root,scope:el('land-team'),data,saved:ref.credits,offers:JSON.parse(root.dataset.landscape),
  describe:(key,value)=>landFields[key][1][value],refresh:()=>{
    edited();
    stop();
    refresh();
    notice('Review this take. Undo restores your previous direction until you edit a control.');
  }});
function changed(){
  edited();
  stop();
  team.changed();
  refresh();
  notice('Unsaved changes. Save a project version or download a recipe.');
}
for(const field of fields)field.onchange=()=>{
  if(!field.checkValidity()){
    field.value=String(data[field.dataset.landKey]);
    notice('Use a whole seed from 0 through 2147483647. The previous seed is still active.');
    return;
  }
  data[field.dataset.landKey]=field.type==='number'?field.valueAsNumber:field.value;
  changed();
};
el('surface').onchange=event=>{
  surface=event.target.value;
  edited();
  stop();
  refresh();
  notice('Surface changed. The ground height, plant roots and route are unchanged.');
};
el('vary').onclick=()=>{
  data.seed=crypto.getRandomValues(new Uint32Array(1))[0]>>>1;
  changed();
};
function download(name,blob){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='landscape-'+name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function json(name,value){
  download(name+'.json',new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));
}
async function buildBlend(source,message){
  const {land,mode,surface,view,clock,opening}=source;
  const input={kind:landKind,land,mode,surface,frame:{...view,clock},...(opening&&{shots:opening})};
  message.textContent='Building an editable scene on your Studio host…';
  message.scrollIntoView({block:'nearest'});
  const response=await fetch(root.dataset.project+'/landscape/blender',{
    method:'POST',headers:{accept:'application/json'},redirect:'error',
    body:new URLSearchParams({data:JSON.stringify(input)})
  });
  if(!response.ok){
    const problem=await response.json();
    message.textContent=problem.error||'Try the portable scene kit instead.';
    return;
  }
  if(response.headers.get('content-type')!=='application/octet-stream')throw new Error('Check Blender.');
  const file=await response.blob();
  download('studio.blend',file);
  message.textContent='Blender '+response.headers.get('X-GameBrain-Blender')+' · '+(file.size/1000000).toFixed(1)+
    ' MB. Open landscape-studio.blend. '+(opening?'Press Space to play '+totalFrames(opening)+' frames.':'Press F12 to render your view.');
}
async function exportWorld(type){
  const message=el('model-status'),buttons=[el('model'),el('godot'),el('blender'),el('native')].filter(Boolean);
  if(buttons.some(b=>b.disabled))return;
  const destination=el(type==='scene'?'model':type).closest('.ls-destination');
  destination.after(message);
  for(const button of buttons)button.disabled=true;
  stop();
  const packaged=type!=='scene';
  const app=type==='blender'?'Blender':'Godot';
  // Copy settings before any module or template loads. The grid and plants
  // are immutable snapshots replaced as units when controls change.
  try{
    const source={plan,grid,plants,surface,view:{...camera.current()},mode:el('layout').value,
      ...(type==='godot'&&el('send-player').checked&&playerChoice()),
      land:{...data},clock:second,...(packaged&&el('opening').checked&&shots.length&&{opening:readShots({shots})})};
    if(type==='native')return await buildBlend(source,message);
    message.textContent=packaged?'Building your '+app+' project…':'Preparing geometry for this view…';
    const {sceneFile}=await import('./model.mjs');
    const model=await sceneFile(source);
    if(packaged){
      const {godotKit,blenderKit}=await import('./kit.mjs');
      const make=type==='blender'?blenderKit:godotKit;
      const zip=await make(source,model,root.dataset.project);
      download(type+'.zip',new Blob([zip],{type:'application/zip'}));
      const next=type==='blender'?'Extract into a new folder and follow README.md to build Landscape.blend.':
        'Unzip, import project.godot in Godot 4.8 and press F5.';
      message.textContent=app+' project requested · '+(zip.length/1000000).toFixed(1)+' MB. '+next;
    }else{
      download('scene.glb',new Blob([model],{type:'model/gltf-binary'}));
      const count=source.mode==='bare'?0:source.plants.length;
      message.textContent='GLB download requested · '+count+' plants · '+(model.byteLength/1000000).toFixed(1)+' MB. In glTF, east is +X, up is +Y and north is −Z.';
    }
  }catch{
    message.textContent=packaged?'Could not build the project. Check your Studio connection or try the GLB.':
      'Could not export this view. Try leaving plants out, or use the 16-bit heightmap.';
  }finally{for(const button of buttons)button.disabled=false;}
}
if(el('native'))el('native').onclick=()=>exportWorld('native');
for(const kind of ['model','godot','blender'])el(kind).onclick=()=>exportWorld(kind==='model'?'scene':kind);
el('weather').onclick=()=>json('weather',plan.profile);
el('height').onclick=async()=>{
  try{download('height.png',await heightmap(grid));}
  catch{notice('The 16-bit map needs a browser with PNG compression support. Your landscape is still open.');}
};
let shots;
function take(list){
  shots=list;
  el('watch').hidden=el('watch-race').hidden=!list.length;
  el('opening').checked=false;
  el('opening').disabled=!list.length;
  el('opening-label').textContent=list.length?'Include camera shots in Blender or Godot · '+list.length+' shot'+(list.length===1?'':'s')+' · '+totalFrames(list)+' frames':
    'Record camera shots to include them in Blender or Godot.';
  el('shots').textContent=list.length?
    `${list.length} camera shot${list.length===1?'':'s'} · ${totalFrames(list)/fps} s. Step inside to edit or preview. Save a version for Download with opening. The plain walk starts in play. For Blender and Godot choose under Export.`:
    'Step inside to frame a camera move or cut between views.';
}
take(readShots(ref.data??{}));
offerSettings(root,()=>{
  const option=k=>landFields[k][1][data[k]];
  const {turn,tilt,distance}=camera.current();
  return [
    ['Terrain',[option('landform'),option('scale'),option('relief'),surfaces[surface]].join(', ')],
    ['Layout','512 m square, seed '+data.seed+', '+plants.length+(plants.length===1?' plant':' plants')],
    ['Sky',[option('light'),option('weather'),option('wind')+' toward '+option('bearing')].join(', ')],
    ['Water',option('tide')+' tide, '+option('surf')+', '+option('current')+' current'],
    ['View','Turn '+Math.round(turn)+'°, tilt '+Math.round(tilt)+'°, '+Math.round(distance)+' m'],
    ...shots.map((shot,i)=>['Shot '+(i+1),shot.frames+' frames at 24 fps, '+shot.start.lens+' mm'+
      (shot.end?' to '+shot.end.lens+' mm, '+shot.motion:' hold')+(shot.aim?', fixed target':'')])
  ];
});
const playerChoice=()=>{
  const player=ref.players.find(row=>row.id===el('player')?.value);
  return player?{player}:{};
};
if(el('player')){
  const updatePlayer=()=>{
    el('player-note').hidden=!el('player').value;
    el('send-player').disabled=!el('player').value;
    el('send-player').checked=!!el('player').value;
    for(const link of root.querySelectorAll('[data-ls-place]')){
      link.hidden=!el('player').value;
      if(!link.hidden)link.href=root.dataset.project+'/landscape/'+link.dataset.lsPlace+'?actor='+el('player').value;
    }
    el('trip').textContent=el('player').value?'Play outside':'Step inside';
  };
  el('player').onchange=()=>{
    updatePlayer();edited();stop();
    notice('Player changed. Save a version to keep this choice for the browser game.');
  };
  updatePlayer();
}
const visit=el('visit');
if(visit){
  const show=()=>{
    el('visit-note').hidden=!visit.value;
    if(visit.value)el('visit-edit').href=visit.selectedOptions[0].dataset.open;
    else el('visit-edit').removeAttribute('href');
  };
  show();
  visit.onchange=()=>{
    show();edited();stop();
    notice(visit.value?'Try the meeting outside. Save a version to keep this visit.':'Visit removed. Save a version to keep this change.');
  };
}
if(location.hash==='#direction-crew'){
  const panel=root.querySelector('#direction-crew');
  panel.open=true;
  panel.scrollIntoView({block:'start'});
}
const snapshot=()=>({kind:landKind,land:data,frame:{...camera.current(),clock:second},...(shots.length&&{shots}),...surfaceData({surface}),...finish.save(),...playerChoice(),...(visit?.value&&{visit:visit.value})});
const trip=root.querySelector('[data-trip]');
const moves=cameraProposals(root,ref.moves,()=>{
  edited();
  stop();
  notice('Your camera plan changed. Use Frame this move to review it, then save a version to keep your setup.');
});
const explore=studioTrip(trip,callbacks=>mountShots(trip,{...callbacks,changed:list=>{
  take(list);
  edited();
  notice('Unsaved camera changes. Save a project version or recipe to keep them.');
}}));
el('race').onclick=el('watch-race').onclick=el('watch').onclick=el('direct').onclick=el('trip').onclick=event=>{
  edited();
  stop();
  try{
    const work=snapshot(),guest=ref.meetings.find(row=>row.id===work.visit)?.spec;
    const button=event.currentTarget;
    const mode=button===el('watch-race')?'race-opening':button===el('watch')?'opening':button===el('race')?'race':button===el('direct');
    explore({...work,guest},mode);
  }
  catch{notice('Could not open a second 3D view. Close other 3D tabs and try again.');}
};
el('save').onclick=()=>{
  stop();
  const {style,player,visit,...file}=snapshot();
  json('recipe',{...file,...portableDirection(style)});
  notice(player||visit?'Save a project version to keep your cast. The recipe includes the landscape and camera settings.':'Recipe download requested. Reopen it here to edit the land, sky and shore.');
};
el('open').onclick=()=>el('file').click();
el('file').onchange=async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file)return;
  const token=++generation;
  stop();
  try{
    if(file.size>4096)throw new Error('Size');
    const recipe=JSON.parse(await file.text());
    if(token!==generation)return;
    const {clock,position}=readView(recipe);
    const list=readShots(recipe);
    const {style}=landDirection(recipe,true);
    const material=readSurface(recipe);
    Object.assign(data,readLand(recipe));
    surface=material;
    el('surface').value=surface;
    finish.restore(style);
    take(list);
    second=clock;
    camera.restore(position);
    team.changed([],true);
    changed();
    readout(sampleEnvironment(plan.profile,second));
    notice(playerChoice().player||visit?.value?'Recipe opened. Your project cast stays in place.':'Recipe opened. Your view, weather and camera settings are ready.');
  }catch{if(token===generation)notice('Choose a GameBrain landscape recipe up to 4 KiB.');}
};
// Repeated saves of one composition must have the same pixels, including
// while inspecting the ungraded side. Keep a single encoded frame. The
// monitor split is deliberately absent from the portable camera snapshot.
let previousStill;
window.addEventListener('pagehide',()=>{previousStill=undefined;});
el('still').onclick=async()=>{
  stop();
  if(!scene)return;
  const key=JSON.stringify(snapshot());
  if(previousStill?.key!==key){
    if(!renderFrame(sampleEnvironment(plan.profile,second),finish.save()))return;
    previousStill={key,encoded:new Promise(resolve=>canvas.toBlob(resolve))};
    if(finish.monitor().compare)queue();
  }
  const current=previousStill;
  const blob=await current.encoded.catch(()=>null);
  if(blob)return download('frame.png',blob);
  if(current===previousStill)previousStill=undefined;
  notice('Could not prepare this still.');
};
play.onclick=()=>{
  edited();
  if(playing)return stop();
  if(second>=duration)second=0;
  last=performance.now();
  playing=true;
  play.textContent='Pause weather';
  queue();
};
scrub.oninput=()=>{
  edited();stop();second=scrub.valueAsNumber;
  readout(sampleEnvironment(plan.profile,second));
  queue();
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
window.addEventListener('pagehide',event=>{stop();if(!event.persisted)scene?.dispose();});
if(ref.data){
  const {clock,position}=readView(ref.data);
  second=clock;
  camera.restore(position);
}
// Only a server-resolved setting is offered. Leave ref.data untouched
// so neither a movie nor a playable build can mistake a trial for a save.
const trial=root.querySelector('[data-try-change]');
if(trial){
  const {key,value}=JSON.parse(trial.dataset.tryChange);
  if(key==='surface'){
    surface=value;
    el('surface').value=surface;
  }else{
    data[key]=value;
    team.changed();
    tab(landGroups.find(([,keys])=>keys.includes(key))[0]);
  }
  notice('Trying one change. Save a version to keep it or return to the comparison.');
}
const currentTake=()=>({data:snapshot(),sources:team.selected(),...(moves&&{camera:moves()})});
const hold=()=>{edited();stop();};
projectVersions(root,ref,currentTake,hold);
movieControls(root,ref,currentTake,hold,picture=>{
  // Rendering excludes the visitor and player. Match only that private,
  // saved camera take and leave even an unsaved shot list untouched.
  const {player,visit,...movie}=ref.data;
  explore(movie,{picture});
});
briefCrew(el('brief'));
briefCrew(el('camera-brief'));
refresh();
if(ref.opening){
  second=openingClock(data);
  take(worldOpening(grid,plan,plants,ref.opening.travel));
}
root.inert=false;
