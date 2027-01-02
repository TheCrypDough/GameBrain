// These choices also define what can be exchanged with the environment crew.
export const landGroups=[
  ['Terrain',['landform','scale','relief','seed']],
  ['Sky',['light','weather','wind','bearing']],
  ['Shore',['tide','surf','current','trees']]
];
export const landFields={
  landform:['Landform',{coast:'Coast',hills:'Rolling hills',mountains:'Mountain ridges'}],
  scale:['Spacing',{coves:'Close · 82 m',valley:'Valleys · 148 m',sweep:'Broad · 232 m'}],
  relief:['Relief',{low:'Gentle · 28 m',rolling:'High · 66 m',high:'Steep · 112 m'}],
  seed:['Seed'],
  light:['Light',{day:'Daylight',dawn:'First light',dusk:'Sunset',moon:'Moonlight'}],
  weather:['Weather',{fair:'Clear',mist:'Mist',shower:'Passing shower',storm:'Storm building',lift:'Storm clearing',flurry:'Snow flurries',blizzard:'Blizzard'}],
  wind:['Wind',{calm:'Calm',breeze:'Breeze',fresh:'Strong',gale:'Gale'}],
  bearing:['Blowing toward',{east:'East',north:'North',west:'West',south:'South'}],
  tide:['Sea level',{ebb:'Low',mid:'Mean',flood:'High'}],
  surf:['Waves',{ripple:'Ripples',swell:'Swell',breakers:'Breakers'}],
  current:['Current',{slack:'Slack',east:'Eastward',west:'Westward'}],
  trees:['Plant cover',{wood:'Mixed woodland',open:'Open ground'}]
};
export const originalLand={landform:'hills',scale:'valley',relief:'rolling',seed:891,light:'dawn',weather:'fair',
  wind:'breeze',bearing:'east',tide:'mid',surf:'swell',current:'east',trees:'wood'};

export const span=512, samples=257, duration=16;
export const landKind='gamebrain.landscape.1';
// Give a short opening the visible part of the 16-second weather arc.
export function openingClock(land){
  if(land.weather==='lift')return duration-4;
  if(['storm','shower','flurry','blizzard'].includes(land.weather))return duration/2-4;
  return 0;
}
export function readLand(file){
  if(!file||file.kind!==landKind||!file.land||Array.isArray(file.land)||typeof file.land!=='object'||
     Object.keys(file.land).length!==Object.keys(landFields).length)
    throw new Error('Open a GameBrain landscape recipe.');
  const land={};
  for(const [key,[label,options]] of Object.entries(landFields)){
    const value=file.land[key];
    if(options?typeof value!=='string'||!Object.hasOwn(options,value):!Number.isInteger(value)||value<0||value>2147483647)
      throw new Error('Check the landscape setting for '+label.toLowerCase()+'.');
    land[key]=value;
  }
  return land;
}
export const frames={
  vista:['Vista',-18,14,225],
  water:['Low',0,6,145],
  survey:['Above',0,88,710]
};
export function angle(view){
  const [,turn,tilt,distance]=frames[view];
  return {turn,tilt,distance};
}

export function readView(file){
  const {frame}=file;
  if(frame===undefined)return {clock:0};
  const ranges={turn:[-360,360],tilt:[2,89],distance:[55,850],clock:[0,duration]};
  const view={};
  for(const [key,[low,high]] of Object.entries(ranges)){
    if(!Number.isFinite(frame?.[key])||frame[key]<low||frame[key]>high)throw new Error('Check the landscape camera.');
    view[key]=frame[key];
  }
  const {clock,...position}=view;
  return {clock,position};
}
// Snow intensity is a fraction of the visible flake field, independent
// of rain in the portable water and wind timeline.
export function snowAt(plan,seconds){
  if(!plan.snow)return 0;
  const t=Math.max(0,Math.min(2,seconds*2/duration)),i=Math.min(1,Math.floor(t));
  return plan.snow[i]+(plan.snow[i+1]-plan.snow[i])*(t-i);
}
export function landSettings(land){
  const relief={low:28,rolling:66,high:112}[land.relief];
  const scale={coves:82,valley:148,sweep:232}[land.scale];
  const water={ebb:-0.22,mid:0,flood:0.22}[land.tide]*relief;
  const seed=land.seed;
  const [vx,vy]={east:[1,0],north:[0,1],west:[-1,0],south:[0,-1]}[land.bearing];
  const speed={calm:0,breeze:3,fresh:10,gale:22}[land.wind];
  const wave={ripple:0.13,swell:0.9,breakers:2.5}[land.surf];
  const flow={slack:0,east:1,west:-1}[land.current];
  const snow={flurry:[.16,.48,.19],blizzard:[.42,.8,1]}[land.weather];
  const arc=snow??{fair:[0,0,0],mist:[0,0,0],storm:[0,0.55,1],lift:[1,0.55,0],shower:[0,0.55,0]}[land.weather];
  const keyframes=arc.map((wet,index)=>{
    const force=speed*(1+0.65*wet);
    return {at:duration*index/2,windEast:vx*force,windNorth:vy*force,gust:force*0.48,rain:snow?0:78*wet,
      visibility:land.weather==='mist'?215:2400/(1+wet*(land.weather==='blizzard'?40:12)),waveHeight:wave*(1+wet*0.72),
      currentEast:flow*(0.55+wet*0.55),currentNorth:0};
  });
  return {span,samples,west:-span/2,south:-span/2,water,woodland:land.trees==='wood',
    generator:{algorithm:'gamebrain-terrain-v1',landform:land.landform,seed,scaleMeters:scale,
      baseElevationMeters:0,reliefMeters:relief},
    ...(snow&&{snow}),profile:{schema:1,seed,waterLevel:0,keyframes}};
}
