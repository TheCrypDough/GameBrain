// One world unit is a centimetre. The lens projects onto a 36 mm wide
// gate. A plate at size 100 fills the gate at 50 mm before the camera moves.
export const gates={wide:[1280,720],portrait:[720,1280],square:[960,960],scope:[1920,816]};
export const scenery={sky:'Evening sky',peaks:'Cloud peaks',town:'Cliff houses',bridge:'Viaduct',walker:'Courier',near:'Pine boughs'};
export const cameraRanges={
  x:['Truck',-2400,2400,'cm'],y:['Lift',-1200,1200,'cm'],z:['Dolly',-2400,400,'cm'],
  lens:['Lens',18,100,'mm'],focus:['Focus',120,9400,'cm'],blur:['Defocus',0,12,'px']
};
export const layerRanges={
  x:['Across',-5000,5000,'cm'],y:['Up',-5000,5000,'cm'],scale:['Width',2,400,'%'],
  angle:['Turn',-360,360,'°'],opacity:['Opacity',0,100,'%']
};
export const limits={layers:10,keys:36,frames:720};
export const initialCamera={frame:0,x:0,y:0,z:0,lens:50,focus:1000,blur:0,ease:'soft'};
export const initialPose={frame:0,x:0,y:0,scale:100,angle:0,opacity:100,ease:'soft'};
export const bounds=(v,min,max)=>Math.min(max,Math.max(min,v));
export const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const number=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const text=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\p{Cc}\p{Cs}]/u.test(v);
function requireThat(ok,error='Check the Multiplane Studio shot.'){
  if(!ok)throw new Error(error);
}
function fields(value,keys){
  requireThat(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)));
}
function track(keys,ranges,frames){
  requireThat(Array.isArray(keys)&&number(keys.length,1,limits.keys)&&keys[0]?.frame===0,'Start every track on frame 0. Keep up to 36 keys per track.');
  let frame=-1;
  for(const key of keys){
    fields(key,['frame','ease',...Object.keys(ranges)]);
    requireThat(number(key.frame,frame+1,frames-1)&&['linear','soft','hold'].includes(key.ease),'Keep every key in order inside the shot.');
    for(const [prop,[label,min,max]] of Object.entries(ranges))
      requireThat(number(key[prop],min,max),label+' must be between '+min+' and '+max+'.');
    frame=key.frame;
  }
}
export function readShot(shot){
  fields(shot,['format','name','size','frames','fps','paper','camera','layers']);
  requireThat(shot.format==='gamebrain.multiplane.v1'&&text(shot.name,80),'Name your shot in 80 characters or less.');
  requireThat(typeof shot.size==='string'&&Object.hasOwn(gates,shot.size)&&typeof shot.paper==='string'&&/^#[\da-f]{6}$/iu.test(shot.paper));
  requireThat(number(shot.fps,1,60)&&number(shot.frames,1,limits.frames),'Use 1–720 frames at 1–60 fps.');
  track(shot.camera,cameraRanges,shot.frames);
  requireThat(Array.isArray(shot.layers)&&number(shot.layers.length,1,limits.layers),'Use up to 10 layers. Keep at least one.');
  for(const layer of shot.layers){
    fields(layer,['name','depth','visible','source','keys']);
    requireThat(text(layer.name,42)&&number(layer.depth,520,7000)&&typeof layer.visible==='boolean','Check the layer name and its depth.');
    const src=layer.source;
    if(src?.kind==='art'){
      fields(src,['kind','art']);
      requireThat(typeof src.art==='string'&&Object.hasOwn(scenery,src.art));
    }else if(src?.kind==='image'){
      fields(src,['kind','version']);
      requireThat(uuid(src.version),'Choose a pinned Library picture.');
    }else{
      fields(src,['kind','cel','channel','mode','start']);
      requireThat(src.kind==='drawing'&&uuid(src.cel)&&['all','figure','back'].includes(src.channel)&&
        ['loop','once','freeze'].includes(src.mode)&&number(src.start,0,shot.frames-1),'Check the drawing, start frame and playback mode.');
    }
    track(layer.keys,layerRanges,shot.frames);
  }
  requireThat(shot.layers.some(layer=>layer.visible),'Keep one visible layer.');
  return shot;
}
export function artLayer(art,depth=1000,scale=100){
  return {name:scenery[art],visible:true,depth,source:{kind:'art',art},keys:[{...initialPose,scale}]};
}
export function imageLayer({id,title},depth=1800){
  const name=title.slice(0,42).toWellFormed().trim()||'Image';
  return {name,visible:true,depth,source:{kind:'image',version:id},keys:[{...initialPose}]};
}
export function imageRefs(shot){
  return [...new Set(shot.layers.flatMap(({source})=>source.kind==='image'?[source.version]:[]))];
}
export function drawingLayer({id,name},depth=1000,channel='all'){
  const label=name.slice(0,42).toWellFormed().trim()||'Drawing';
  return {name:label,visible:true,depth,source:{kind:'drawing',cel:id,channel,mode:'loop',start:0},keys:[{...initialPose}]};
}
export function startShot(drawing){
  const shot={format:'gamebrain.multiplane.v1',name:'Last crossing',size:'wide',fps:24,frames:144,paper:'#ffb672',
    camera:[{...initialCamera,x:-130,y:26,focus:2300,blur:2},{...initialCamera,frame:120,x:96,z:100,focus:990,blur:2}],
    layers:[artLayer('sky',6100,130),artLayer('peaks',4100,128),artLayer('town',2280,130),
      artLayer('bridge',1050,154),artLayer('walker',1010,12),artLayer('near',650,170)]};
  const actor=shot.layers[4];
  actor.keys=[{...initialPose,scale:12,x:-220,y:-38,ease:'linear'},{...initialPose,scale:12,frame:130,x:172,y:-38}];
  if(drawing){
    shot.name='New camera move';
    shot.fps=drawing.fps;
    shot.frames=bounds(drawing.frames,Math.min(120,3*shot.fps),limits.frames);
    shot.camera=[{...initialCamera}];
    shot.layers=[drawingLayer(drawing)];
    shot.paper=drawing.paper;
    shot.size=Object.hasOwn(gates,drawing.size)?drawing.size:drawing.size==='sprite'?'square':'wide';
    if(drawing.hasBack){
      shot.layers[0].source.channel='figure';
      shot.layers.unshift(drawingLayer(drawing,2500,'back'));
    }
  }
  return shot;
}
export function sample(keys,frame){
  const end=keys.findIndex(key=>key.frame>frame);
  if(end<=0)return {...keys[end===0?0:keys.length-1],frame};
  const a=keys[end-1],b=keys[end],t=(frame-a.frame)/(b.frame-a.frame);
  const mix=a.ease==='hold'?0:a.ease==='soft'?t*t*(3-2*t):t;
  const value={...a,frame};
  for(const k of Object.keys(a))if(k!=='frame'&&k!=='ease')value[k]=a[k]+(b[k]-a[k])*mix;
  return value;
}
export function keyAt(keys,frame,patch){
  const value={...sample(keys,frame),...patch,frame};
  for(const key in value)if(key!=='ease')value[key]=Math.round(value[key]);
  const i=keys.findIndex(key=>key.frame===frame);
  if(i>=0)keys[i]=value;
  else{
    requireThat(keys.length<limits.keys,'Move or remove a key to make room.');
    keys.push(value);keys.sort((a,b)=>a.frame-b.frame);
  }
}
// Center on this key only. Round in the direction of the chosen constraint.
export function frameImage(shot,layer,frame,image,mode){
  const camera=sample(shot.camera,frame),[w,h]=gates[shot.size];
  const {width}=projection(camera,layer,initialPose,w,h);
  const matchHeight=h*image.width/image.height;
  const scale=mode==='fill'?Math.ceil(100*Math.max(w,matchHeight)/width-1e-8)
    :Math.floor(100*Math.min(w,matchHeight)/width+1e-8);
  if(mode==='fill'&&scale>layerRanges.scale[2])throw new Error('Move the camera closer or choose a longer lens to fill this frame.');
  if(mode==='fit'&&scale<layerRanges.scale[1])throw new Error('Move the camera back or choose a wider lens to fit this picture.');
  return {x:Math.round(camera.x),y:Math.round(camera.y),scale:Math.min(400,Math.max(2,scale)),angle:0};
}
export function projection(camera,layer,pose,w,h){
  const distance=layer.depth-camera.z,perCm=camera.lens*w/(36*distance);
  const width=perCm*layer.depth*.72*pose.scale/100;
  return {x:w*.5+(pose.x-camera.x)*perCm,y:h*.5-(pose.y-camera.y)*perCm,width,perCm,
    angle:pose.angle*Math.PI/180,opacity:pose.opacity/100,
    blur:camera.blur*Math.min(1,Math.abs(camera.focus/distance-1))*w/1280};
}
export function drawingAt(source,clip,frame,fps){
  if(frame<source.start)return -1;
  if(source.mode==='freeze')return 0;
  const n=Math.floor((frame-source.start)*clip.fps/fps);
  const duration=clip.poses.reduce((sum,pose)=>sum+pose.hold,0);
  let position=source.mode==='loop'?n%duration:Math.min(n,duration-1);
  for(const [i,pose] of clip.poses.entries()){
    if(position<pose.hold)return i;
    position-=pose.hold;
  }
  return -1;
}
export const ordered=shot=>shot.layers.map((layer,index)=>({layer,index})).sort((a,b)=>b.layer.depth-a.layer.depth);
