// Read the same tracking bytes on the device, in Blender intake and when
// placing a later terrain tile. This module has no network or file access.
export const byteLimit=12*1024*1024;
export const earthRadius=6_371_010;
export const badCamera='Choose Earth Studio 3D Tracking Data JSON with a camera and Global coordinates or a verified Local origin.';
const frameLimit=24_000,rad=Math.PI/180,sensorHeight=24;
const maxVerticalFov=2*Math.atan(sensorHeight/2)/rad;
const within=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const invalid=()=>{throw Error(badCamera);};
const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const distance=(a,b)=>Math.hypot(...subtract(a,b));

function xyz(row,limit){
  const values=[row?.x,row?.y,row?.z];
  if(!values.every(value=>within(value,-limit,limit)))invalid();
  return values;
}

function geography({latitude,longitude,altitude}={}){
  if(!within(latitude,-90,90)||!within(longitude,-540,540)||!within(altitude,-100_000,70_000_000))invalid();
  // An exported flight may keep its longitude continuous past the date
  // line. Keep a conventional anchor for downstream elevation services.
  if(longitude>180)longitude-=360;
  if(longitude< -180)longitude+=360;
  const lat=latitude*rad,lon=longitude*rad;
  const s=Math.sin(lat),c=Math.cos(lat),a=Math.sin(lon),b=Math.cos(lon);
  const east=[-a,b,0],north=[-s*b,-s*a,c],up=[c*b,c*a,s];
  // Paired coordinates in Earth Studio exports use a spherical radius.
  return {anchor:{latitude,longitude,radius:earthRadius},axes:[east,north,up],
    origin:up.map(n=>n*earthRadius),position:up.map(n=>n*(earthRadius+altitude))};
}

function markerCoordinates(marker){
  const row=marker?.coordinate;
  if(!row)return;
  if('object'===typeof row&&Object.hasOwn(row,'latitude'))return geography(row);
  const fields=row.position?.attributes;
  if(!Array.isArray(fields))return;
  const values={};
  for(const field of fields){
    const {type,value}=field??{};
    if(!['latitude','longitude','altitude'].includes(type))continue;
    let {minValueRange:lo,maxValueRange:hi,relative}=value??{};
    // Older tracking files use implicit angular ranges and explicit
    // altitude bounds. Still verify every camera position independently.
    if(lo===undefined&&hi===undefined&&type!=='altitude'){
      hi=type==='longitude'?180:89.9999;
      lo=-hi;
    }
    if(value?.logarithmic)invalid();
    if(Object.hasOwn(values,type)||!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo||!within(relative,0,1))invalid();
    values[type]=lo+relative*(hi-lo);
  }
  return geography(values);
}

function localBasis(points,frames,geocentric){
  const marked=points.filter(p=>p?.coordinate?.isOrigin===true||p?.isOrigin===true);
  const anchors=marked.length?marked:points.filter(p=>Math.hypot(...xyz(p.position,80_000_000))<=.02);
  const root=anchors.length===1&&anchors[0];
  const basis=root&&markerCoordinates(root);
  if(!basis||Math.hypot(...xyz(root.position,80_000_000))>.02)
    throw Error(badCamera+' For Local, include the origin track point and its coordinates.');
  const {axes:[east,north,up],position:zero}=basis;
  // Distinguish tangent-plane components from a translation along the
  // global axes using independent geographic samples, never the file name.
  const enu=([x,y,z])=>zero.map((v,i)=>v+east[i]*x+north[i]*y+up[i]*z);
  const translated=xyz=>zero.map((v,i)=>v+xyz[i]);
  const candidates=[{system:'enu',convert:enu},{system:'translated',convert:translated}];
  const pairs=points.flatMap(point=>{
    const coords=markerCoordinates(point);
    return coords?[[xyz(point.position,80_000_000),coords.position]]:[];
  });
  const fits=candidates.filter(({convert})=>
    frames.every((f,i)=>distance(convert(f.position),geocentric[i])<=5)&&
    pairs.every(([local,world])=>distance(convert(local),world)<=5));
  if(fits.length!==1)throw Error(fits.length?
    'The local axes are ambiguous. Include a more distant track point or export Global coordinates.':
    'Local positions disagree with the recorded locations. Check the origin or export Global coordinates.');
  return {...basis,...fits[0],landmark:root.name};
}

export function readTracking(bytes){
  if(bytes.byteLength>byteLimit)throw Error('Earth Studio tracking JSON can be up to 12 MiB.');
  let data;
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{invalid();}
  const {width,height,frameRate,numFrames,cameraFrames,trackPoints=[]}=data??{};
  if(![width,height,frameRate,numFrames].every(Number.isInteger)||!within(width,4,16_384)||!within(height,4,16_384)||
     !within(frameRate,1,120)||!within(numFrames,1,frameLimit)||!Array.isArray(cameraFrames)||
     (cameraFrames.length!==numFrames&&cameraFrames.length!==numFrames+1)||!Array.isArray(trackPoints)||trackPoints.length>1000)invalid();
  const global=[];
  const frames=cameraFrames.map(frame=>{
    const position=xyz(frame?.position,80_000_000),rotation=xyz(frame?.rotation,3600);
    global.push(geography(frame.coordinate??{}).position);
    if(!within(frame.fovVertical,.1,maxVerticalFov))
      throw Error('The Earth Studio vertical field of view is outside the Blender camera lens range.');
    return {position,rotation,fov:frame.fovVertical};
  });
  const markers=trackPoints.map(point=>{
    const position=xyz(point?.position,80_000_000);
    if(typeof point.name!=='string'||!point.name.trim()||point.name.length>120||/[\u0000-\u001f\u007f]/u.test(point.name))invalid();
    return {name:point.name,position};
  });
  const isGlobal=frames.every((f,i)=>distance(f.position,global[i])<=5);
  const {origin,axes,anchor,system,landmark,convert}=isGlobal?
    {...geography(cameraFrames[0].coordinate),system:'global'}:localBasis(trackPoints,frames,global);
  if(convert)for(const set of [frames,markers])for(const item of set)item.position=convert(item.position);
  return {width,height,frameRate,numFrames,frames,markers,origin,axes,sensorHeight,anchor,system,landmark};
}

// Positions are now geocentric in every mode. True ENU rotations
// already refer to the local axes. Match the Blender camera's +Z ray.
export function localPoint({axes,origin},position){
  const delta=subtract(position,origin);
  return axes.map(axis=>dot(axis,delta));
}
export function localSight({system,axes},rotation){
  const x=rotation[0]*rad,y=rotation[1]*rad;
  const ray=[Math.sin(y),-Math.sin(x)*Math.cos(y),Math.cos(x)*Math.cos(y)];
  return system==='enu'?ray:axes.map(axis=>dot(axis,ray));
}

// Apply the inverse camera rotation in the source axes. Image coordinates
// start at the top left. ENU vectors are already local, unlike ECEF vectors.
export function sighting(track,frame,marker){
  const ray=subtract(marker.position,frame.position);
  const [x,y,z]=track.system==='enu'?track.axes.map(axis=>dot(axis,ray)):ray;
  const [rx,ry,rz]=frame.rotation.map(angle=>angle*rad);
  const a=Math.cos(rx)*y+Math.sin(rx)*z,b=Math.cos(rx)*z-Math.sin(rx)*y;
  const c=Math.cos(ry)*x-Math.sin(ry)*b,depth=Math.sin(ry)*x+Math.cos(ry)*b;
  if(depth<.1)return null;
  const span=2*depth*Math.tan(frame.fov*rad/2);
  const u=(Math.cos(rz)*c+Math.sin(rz)*a)*track.height/(span*track.width)+.5;
  const v=(Math.cos(rz)*a-Math.sin(rz)*c)/span+.5;
  return {u,v,visible:within(u,0,1)&&within(v,0,1)};
}
export function bestFrame(track,marker){
  let best=-1,score=Infinity,count=0;
  // Some exports include a final key beyond the last rendered picture.
  for(let i=0;i<track.numFrames;i++){
    const hit=sighting(track,track.frames[i],marker);
    if(!hit?.visible)continue;
    count++;
    const d=Math.hypot((hit.u-.5)*track.width,(hit.v-.5)*track.height);
    if(d<score){best=i;score=d;}
  }
  return {best,count};
}
