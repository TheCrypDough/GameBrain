import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { scorePass } from '../splats/music.mjs';
import { fromDrawings } from './flights.mjs';
import { doors } from './join.mjs';
import { contains,projection } from './geometry.mjs';
import { follow,inspection } from './navigation.mjs';
import { exportPlan } from './transfer.mjs';
import { visitFiles } from './visit.mjs';

export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const changed=()=>new StudioError('Check the saved layout, photo permissions and film settings again.',409);
const authorised=new WeakMap();

export function exposure(settings,{scan,credit},sound,plan){
  const {quality,time,coast}=settings;
  if(!['full','fast','blockout'].includes(quality)||!['afternoon','sunset','blue'].includes(time)&&!(time==='measured'&&plan.daylight)||
      typeof coast!=='boolean'||!['silent','score','steps'].includes(sound))throw new StudioError('Choose the picture and soundtrack.');
  if(plan.stops.length<2)throw new StudioError('In Walk, add a camera mark at each end of the move.');
  if(!scan)return {mode:'set',quality,time,coast,sound};
  if(!plan.anchor||!credit||!/^[a-f0-9]{64}$/.test(scan.sha256)||!!scan.kept!==!!plan.anchor.pair)throw changed();
  return {mode:scan.kept?'pair':'photo',sound,credit,source:scan.sha256};
}

// The camera can clear a desk while the player hits it. Report the two
// outcomes separately. Footfalls are sound cues, never a collision test.
export function analysis(plan){
  const frames=follow(plan),test=inspection(plan),entries=doors(plan);
  const crossings=[],contacts=[],stops=[];
  let distance=0,peak=0;
  for(let i=0;i<frames.length;i++){
    const a=frames[i-1],b=frames[i];
    if(a?.leg!==b.leg)stops.push(i);
    if(!i)continue;
    const step=Math.hypot(b.east-a.east,b.north-a.north);
    peak=Math.max(peak,24*step);
    distance+=step;
    if(Math.floor(distance/.72)>Math.floor((distance-step)/.72)){
      const floor=plan.floors.find(f=>contains(f.points,b.east,b.north));
      const surface=!floor?'gravel':['oak','cedar'].includes(floor.finish)?'wood':floor.finish==='stone'?'stone':'paving';
      contacts.push({frame:i,surface,left:contacts.length%2===0});
    }
    for(const d of entries){
      const [x,u]=projection(d.wall,[a.east,a.north]),[y,v]=projection(d.wall,[b.east,b.north]);
      if(!(u<0&&v>=0||u>0&&v<=0))continue;
      const t=u/(u-v);
      if(Math.abs(x+(y-x)*t-d.at)<d.width/2&&a.height+(b.height-a.height)*t<d.height)
        crossings.push(i);
    }
  }
  stops.push(frames.length);
  return {frames:frames.length,stops,distance,peak,contacts,crossings,
    standing:test.walkHit?.frame??null,camera:test.blocked[0]?.frame??null};
}

function soundtrack(timing,sound){
  if(sound==='silent')return new Int16Array(timing.frames*2000);
  return scorePass(timing,{room:'gallery',feet:sound==='steps'?76:0,score:58}).pcm;
}
function encode(file){
  return Buffer.from(file.buffer,file.byteOffset,file.byteLength).toString('base64');
}

export async function renderPlan(input,style,source){
  const plan=exportPlan(input),timing=analysis(plan);
  const settings=style.mode==='set'?{quality:style.quality,time:style.time,coast:style.coast}:
    {quality:'full',time:'afternoon',coast:false};
  const allowed=exposure(settings,source,style.sound,input);
  if(hash(style)!==hash(allowed))throw changed();
  const base={branch:'walk',images:follow(plan),fps:24,frames:timing.frames};
  let film;
  if(style.mode==='set'){
    film={...base,mode:'set',plan,...settings};
  }else{
    const files=await visitFiles({...source,plan,settings:{...settings,label:''}});
    const {scan}=JSON.parse(Buffer.from(files['visit.json']).toString());
    const light=scan.degree?{degree:scan.degree,axes:scan.axes,values:encode(files['color.bin'])}:undefined;
    film={...base,mode:'photo',version:light?3:2,images:base.images.map(p=>({...p,up:p.height})),
      data:encode(files['points.bin']),...(light&&{light})};
  }
  // No paths, project labels, owner notes, credits or source references
  // enter the browser. Bind picture and audio before the print worker starts.
  return bind(film,soundtrack(timing,style.sound));
}

// Use distance travelled, including the rise. Turning on the landing or
// waiting for a door doesn't create footsteps. The stairs have oak treads.
export function locationContacts({frames,clean}){
  const {layers}=fromDrawings(clean);
  const contacts=[];
  let stride=0;
  for(let frame=1;frame<frames.length;frame++){
    const a=frames[frame-1],b=frames[frame];
    const stairs=b.climb!==null||a.climb!==null;
    stride+=Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)/(stairs ? .54 : .72);
    if(stride<1)continue;
    stride--;
    const floor=layers[b.level].plan.floors.find(f=>contains(f.points,b.east,b.north));
    const surface=stairs||['oak','cedar'].includes(floor?.finish)?'wood':floor?.finish==='stone'?'stone':'paving';
    contacts.push({frame,surface,left:contacts.length%2===0});
  }
  return contacts;
}

export function renderLocation(walk,sound){
  if(!['silent','steps'].includes(sound))throw new StudioError('Choose silence or footsteps.');
  const images=walk.frames.map(({east,north,height,heading,pitch,fov})=>({east,north,height,heading,pitch,fov}));
  const frames=images.length;
  const film={branch:'walk',mode:'location',location:walk.clean,images,quality:'full',time:walk.fields.light,fps:24,frames};
  const pcm=sound==='silent'?new Int16Array(frames*2000):
    scorePass({frames,contacts:locationContacts(walk)},{room:'gallery',feet:76,score:0}).pcm;
  return bind(film,pcm);
}

function bind(film,pcm){
  const soundHash=createHash('sha256').update(pcm).digest('hex');
  authorised.set(film,{stamp:hash([film,soundHash]),pcm,soundHash});
  return film;
}
export function attest(plan){
  const saved=authorised.get(plan);
  if(!saved||saved.stamp!==hash([plan,saved.soundHash]))throw changed();
  return saved.stamp;
}
export function audio(plan){
  const saved=authorised.get(plan);
  if(!saved)throw changed();
  return saved.pcm.slice();
}
