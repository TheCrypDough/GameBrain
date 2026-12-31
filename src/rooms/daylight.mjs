// One bounded, non-identifying light measurement. This module runs on the
// host, in the room editor and in portable walkthroughs. Local +Z is south.
const invalid=()=>new Error('Choose a daylight reading with sky or sunlight above the horizon.');
const positive=(value,min,max)=>{
  if(!Number.isFinite(value)||value<min||value>max)throw invalid();
  return value;
};
function vector(values,min,max){
  if(!Array.isArray(values)||values.length!==3)throw invalid();
  return [0,1,2].map(i=>positive(values[i],min,max));
}
const rgb=values=>vector(values,0,1e20);
const luma=([r,g,b])=>r*.2126+g*.7152+b*.0722;
const radians=Math.PI/180;
const azimuth=([x,,z])=>(Math.atan2(x,-z)/radians+360)%360;

// The disk is optional. An unlit sky has no exposure. Zero and near-zero
// irradiance must never produce Infinity in the shader or editor package.
export function skyReading(input){
  const fill=rgb(input?.fill);
  let sun=null;
  if(input.sun!==null){
    const toward=vector(input.sun?.toward,-1,1);
    const beam=rgb(input.sun.beam);
    const radius_deg=positive(input.sun.radius_deg,1e-6,15);
    if(toward[1]<0||Math.abs(Math.hypot(...toward)-1)>.001||!luma(beam))throw invalid();
    sun={toward,radius_deg,beam};
  }
  const exposure=positive(input.exposure,1e-20,1e20);
  const total=luma(fill)+(sun?luma(sun.beam)*sun.toward[1]:0);
  if(Math.abs(total*exposure/Math.PI-1)>.005)throw invalid();
  const turn=positive(input.turn,-180,180),stops=positive(input.stops,-4,4);
  if(!Number.isInteger(turn)||!Number.isInteger(stops*4))throw invalid();
  return {sun,fill,exposure,turn,stops};
}

function color(linear,peak=Math.max(...linear)){
  if(!peak)return 0;
  return linear.reduce((hex,v)=>{
    const c=Math.max(0,Math.min(1,v/peak));
    const byte=Math.round(255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055));
    return hex*256+byte;
  },0);
}

// Scale both sources together at the measured grey-card exposure. Treat
// the sky as a hemisphere, never add a sun to the original image. Keep
// a grazing beam finite. This rig approximates the panorama's lighting.
export function skyProfile(input){
  const {sun,fill,exposure,turn,stops}=skyReading(input);
  const [x,y,z]=sun?.toward??[0,1,0],a=turn*radians,c=Math.cos(a),s=Math.sin(a);
  const direction=[x*c-z*s,y,x*s+z*c];
  const beam=sun?.beam??[0,0,0];
  const ambient=Math.max(...fill)*exposure;
  const direct=Math.max(...beam)*exposure;
  return {sun:direction,sky:color(beam),air:color(fill),bounce:color(fill.map((v,i)=>v*[.46,.38,.31][i]),Math.max(...fill)),
    intensity:Math.min(64,direct),ambient,exposure:2**stops,diameter:sun?2*sun.radius_deg:0,
    capped:direct>64,share:Math.min(1,luma(beam)*y*exposure/Math.PI),
    bearing:sun&&Math.hypot(x,z)>.00001?azimuth(direction):null,elevation:sun?Math.asin(y)/radians:null};
}

export function roomLight(plan,time,profiles){
  if(time==='measured')return skyProfile(plan.daylight);
  if(!Object.hasOwn(profiles,time))throw new Error('Choose a room lighting setup.');
  return profiles[time];
}
