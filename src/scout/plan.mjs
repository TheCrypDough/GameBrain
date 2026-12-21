// This is the inverse of the spherical footprint frame used by city-footprints.py.
// Marks describe the ground location, independent of the viewing height.
const rad=Math.PI/180;
const bearing=n=>((n%360)+360)%360;
function position(point) {
  if (!point || !Number.isFinite(point.latitude) || Math.abs(point.latitude)>90 ||
      !Number.isFinite(point.longitude) || Math.abs(point.longitude)>180)
    throw new Error('Use latitude from −90 to 90 and longitude from −180 to 180.');
  return [point.latitude*rad,point.longitude*rad];
}
export function worldPoint(anchor, {east,north}) {
  const [a,b]=position(anchor);
  const reach=Math.sqrt(anchor.radius**2-east**2-north**2);
  if (!Number.isFinite(reach) || reach<=0) throw new Error('This mark leaves the survey area.');
  const x=reach*Math.cos(a)-north*Math.sin(a);
  return {
    longitude:bearing((b+Math.atan2(east,x))/rad+180)-180,
    latitude:Math.atan2(reach*Math.sin(a)+north*Math.cos(a),Math.hypot(east,x))/rad
  };
}
export function sitePoint(anchor, coordinates) {
  const [a,b]=position(anchor), [lat,lon]=position(coordinates);
  const meridian=Math.cos(lat)*Math.cos(lon-b);
  const rise=Math.sin(lat);
  if (Math.cos(a)*meridian+Math.sin(a)*rise<=0) throw new Error('This location is outside the survey hemisphere.');
  return {east:anchor.radius*Math.cos(lat)*Math.sin(lon-b),north:anchor.radius*(Math.cos(a)*rise-Math.sin(a)*meridian)};
}

export function streetLink(anchor,stop) {
  const {latitude,longitude}=worldPoint(anchor,stop);
  const {heading,pitch,fov}=stop;
  const params=new URLSearchParams({api:1,map_action:'pano',viewpoint:latitude.toFixed(7)+','+longitude.toFixed(7),heading,pitch,fov});
  return 'https://www.google.com/maps/@?'+params;
}
export const fps=24;
export const limits={height:[.5,10000],heading:[0,360],pitch:[-85,85],fov:[25,100],seconds:[1,10]};
export const verdicts={open:'Unseen',kept:'Reads clearly',invented:'Invented detail',lost:'Changes on return',gap:'Missing view'};
const clean=(value,max)=>{
  if (typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/u.test(value))
    throw new Error('Shorten the single-line scout notes and remove control characters.');
  return value.trim();
};
const integer=(value,[min,max],name)=>{
  if (!Number.isSafeInteger(value)||value<min||value>max)throw new Error(`Choose ${name} from ${min} to ${max}.`);
  return value;
};
export function mark(value,field) {
  if (!value || ![value.east,value.north].every(Number.isFinite) || !Number.isFinite(field.ground(value.east,value.north)))
    throw new Error('Place all stops inside the terrain.');
  const result={east:value.east,north:value.north};
  for (const [key,range] of Object.entries(limits)) {
    if (key==='height') {
      if (!Number.isFinite(value.height)||value.height<range[0]||value.height>range[1]) throw new Error('Use a camera height of 0.5 to 10,000 metres above ground.');
      result.height=value.height;
    } else result[key]=integer(value[key],range,key);
  }
  const {verdict='open',note='',photo=''}=value;
  if (typeof verdict!=='string'||!Object.hasOwn(verdicts,verdict))throw new Error('Choose the result for this stop.');
  if (typeof photo!=='string'||(photo!==''&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(photo))) throw new Error('Choose a pinned image.');
  return {...result,verdict,note:clean(note,220),photo};
}
export function route(value,field) {
  if (!Array.isArray(value?.stops)||value.stops.length<2||value.stops.length>8)throw new Error('Choose two to eight camera stops.');
  const name=clean(value.name,80);
  if (!name)throw new Error('Name this walk.');
  const review=value.review??{};
  const allowance=integer(review.allowance??0,[0,1_000_000],'a request allowance');
  const requests=integer(review.requests??0,[0,1_000_000],'a request count');
  const notes={};
  for (const key of ['service','credit','detail','loading','returns','check']) notes[key]=clean(review[key]??'',240);
  return {name,stops:value.stops.map(s=>mark(s,field)),review:{allowance,requests,...notes}};
}
export const frames=plan=>plan.stops.slice(0,-1).reduce((n,s)=>n+s.seconds*fps,0);
export function atStop(s,field) {
  return {east:s.east,north:s.north,heading:s.heading,pitch:s.pitch,fov:s.fov,up:field.ground(s.east,s.north)+s.height};
}
export function poseAt(plan,field,frame) {
  let f=Math.max(0,Math.min(frames(plan)-1,frame));
  const last=plan.stops.length-2;
  let i=0;
  while (i<last && f>=plan.stops[i].seconds*fps) f-=plan.stops[i++].seconds*fps;
  const a=atStop(plan.stops[i],field), b=atStop(plan.stops[i+1],field);
  const t=f/(plan.stops[i].seconds*fps-(i===last?1:0));
  const mix=k=>a[k]+(b[k]-a[k])*t;
  return {east:mix('east'),north:mix('north'),up:mix('up'),pitch:mix('pitch'),fov:mix('fov'),
    heading:bearing(a.heading+((b.heading-a.heading+540)%360-180)*t),leg:i};
}
export function measure(plan,field) {
  const total=frames(plan);
  let blocked=0, firstFailure=null, length=0, previous;
  for(let i=0;i<total;i++) {
    const p=poseAt(plan,field,i);
    if(!field.clear(p.east,p.north,p.up)){
      blocked++;
      firstFailure??=i;
    }
    if(previous)length+=Math.hypot(p.east-previous.east,p.north-previous.north);
    previous=p;
  }
  const walkable=plan.stops.map(s=>Number.isFinite(field.walk(s.east,s.north)));
  return {frames:total,length:Math.round(length*10)/10,blocked,firstFailure,walkable};
}
