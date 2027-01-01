import { fps, frames, route } from '../scout/plan.mjs';
import { footTravel, playerClimbs } from './grade.mjs';
import {changing,levelField,levelOf,levelDuring,readLevel,checkStoreys,floorHeight} from './storeys.mjs';
import { alignment, defaults } from './align.mjs';

export const surfaces={stone:'Stone',wood:'Wood',gravel:'Gravel',paving:'Asphalt',silent:'No footsteps'};
const bound=20000;
const field={ground:(x,y)=>Math.max(Math.abs(x),Math.abs(y))<=bound?0:NaN};
const fraction=(x,lo,hi,name)=>{
  if(!Number.isFinite(x)||x<lo||x>hi)throw new Error(`Choose ${name} from ${lo} to ${hi}.`);
  return x;
};
export const wallLimit=40;
export function playerWalls(walls=[]) {
  if(!Array.isArray(walls)||walls.length>wallLimit)throw new Error('Draw up to 40 player walls in a pass.');
  return walls.map(line=>{
    if(!Array.isArray(line)||![4,5].includes(line.length)||line.some(n=>!Number.isFinite(n)||Math.abs(n)>500))
      throw new Error('Keep both ends of the wall within 500 m east and north of the centre.');
    const [e,n,x,y]=line;
    if(Math.hypot(x-e,y-n)<.1)throw new Error('Place the other end at least 10 cm away.');
    const elevation=line.length===5?readLevel(line[4]):0;
    return elevation?[e,n,x,y,elevation]:[e,n,x,y];
  });
}

// A returned camera is absolute. It already includes the handheld move,
// elevation and lens. Stops remain useful for navigation and as an explicit
// way to convert the dense camera back to a smaller editable path.
function cameraTrack(input,stops,climbs){
  if(input===undefined)return;
  const {source,frames:rows}=input??{};
  if(typeof source!=='string'||!/^[a-f0-9]{64}$/u.test(source)||
      !Array.isArray(rows)||rows.length!==frames({stops}))
    throw Error('Use one Blender camera sample for each frame of the same shot.');
  const times=[0];
  for(const stop of stops.slice(0,-1))times.push(times.at(-1)+stop.seconds*fps);
  times[times.length-1]--;
  let leg=0;
  const samples=rows.map((q,i)=>{
    if(!Array.isArray(q)||q.length!==6||!q.every(Number.isFinite))
      throw Error('Check the six camera numbers at Studio frame '+i+'.');
    const [east,north,up,heading,pitch,fov]=q;
    if(leg+2<times.length&&i===times[leg+1])leg++;
    const a=stops[leg],b=stops[leg+1],t=(i-times[leg])/(times[leg+1]-times[leg]);
    if(changing(a,b)&&Math.hypot(east-a.east,north-a.north)>.001)
      throw Error('Keep the lift vertical in Blender. Move the paired stops in Studio first.');
    const h=up-levelDuring(climbs,a,b,t,east,north);
    if(Math.max(Math.abs(east),Math.abs(north))>bound||h<.25||h>10001||
       heading<0||heading>360||Math.abs(pitch)>89||fov<25||fov>100)
      throw Error('Check the camera at Studio frame '+i+'. Keep the eye at least 25 cm above the marked floor, tilt within 89° and field of view between 25° and 100°.');
    return [east,north,up,heading===360?0:heading,pitch,fov];
  });
  let i=0;
  for(const stop of stops){
    const [east,north,up,heading,pitch,fov]=samples[Math.min(i,samples.length-1)];
    Object.assign(stop,{east,north,height:Math.max(.5,Math.min(10000,up-floorHeight(climbs,{east,north,level:levelOf(stop)}))),
      heading:Math.round(heading)%360,pitch:Math.max(-85,Math.min(85,Math.round(pitch))),fov:Math.round(fov)});
    i+=stop.seconds*fps;
  }
  return {source,frames:samples};
}

export function cameraReturn(plan,input,match){
  if(!match||input?.format!=='gamebrain.scan-camera.v1'||input?.fps!==fps||input?.source!==match)
    throw Error('Choose the camera JSON from this exact Studio pass. Keep the original timing at 24 fps.');
  return cameraPlan({...plan,motion:0,track:{source:match,frames:input.frames}});
}

export function cameraPlan(input) {
  const {name,stops}=route(input,field);
  if(frames({stops})>fps*20)throw new Error('Keep this camera pass to 20 seconds or less.');
  const scale=alignment(input.scale);
  const motion=fraction(input.motion,0,100,'handheld movement');
  const stride=fraction(input.stride,.25,1.5,'a step length in metres');
  const exposure=fraction(input.exposure,-2,2,'exposure compensation');
  const marks=stops.map(({east,north,heading,height,pitch,fov,seconds},i)=>{
    const {surface}=input.stops[i];
    if(typeof surface!=='string'||!Object.hasOwn(surfaces,surface))throw new Error('Choose a floor surface for every leg.');
    const level=Object.hasOwn(input.stops[i],'level')?readLevel(input.stops[i].level):0;
    return {east,north,heading,height,pitch,fov,seconds,surface,...levelField(level)};
  });
  const walls=playerWalls(input.walls),climbs=playerClimbs(input.climbs);
  const track=cameraTrack(input.track,marks,climbs);
  checkStoreys(marks,climbs,walls);
  return {name,scale,motion:track?0:motion,stride,exposure,stops:marks,...(walls.length&&{walls}),
    ...(climbs.length&&{climbs}),...(track&&{track})};
}

export function firstWalk([w,h,d],sample=false,scale=defaults) {
  const span=Math.max(.5,w,d);
  const height=Math.max(.5,Math.min(1.64,h*.44));
  const coords=sample?
    [[2.85,-5.28,1.61,331,9,74],[.7,-5.31,1.66,353,11,68],[-1.44,-4.23,1.62,19,13,71],[-3.03,-2.5,1.75,51,13,74]]:
    [[0,-Math.min(19500,span*.84),height,0,0,75],[0,-span*.4,height,0,0,75],[span*.1,-span*.24,height,338,0,70]];
  const stops=coords.map(([east,north,height,heading,pitch,fov])=>({
    east,north,height,heading,pitch,fov,seconds:4,surface:'stone'
  }));
  return {name:sample?'The Orrery':'New camera path',scale,stops,stride:.7,motion:sample?41:0,exposure:0};
}

// A continuous tangent at each join with no overshoot on either axis.
// Angles unwrap before interpolation, so a turn through north takes the short way.
const wrap=v=>((v%360)+360)%360;
function curve(values,times) {
  const slopes=times.slice(1).map((v,i)=>(values[i+1]-values[i])/(v-times[i]));
  const tangent=values.map((_,i)=>{
    const a=slopes[i-1],b=slopes[i];
    if(!i)return b;
    if(i===slopes.length)return a;
    return a*b>0?2*a*b/(a+b):0;
  });
  return (i,t)=>{
    const d=times[i+1]-times[i];
    return values[i]+(values[i+1]-values[i])*t*t*(3-2*t)+
      t*(1-t)*d*((1-t)*tangent[i]-t*tangent[i+1]);
  };
}
export function preview(plan) {
  const stops=[0];
  const marks=plan.stops;
  for(const m of marks.slice(0,-1))stops.push(stops.at(-1)+m.seconds*fps);
  stops[stops.length-1]--;
  const headings=[marks[0].heading];
  for(const m of marks.slice(1))headings.push(headings.at(-1)+wrap(m.heading-headings.at(-1)+180)-180);
  const yaw=curve(headings,stops);
  const keys=['east','north','height','pitch','fov'];
  const [x,y,h,pitch,lens]=keys.map(k=>curve(marks.map(m=>m[k]),stops));
  const images=[],contacts=[];
  let leg=0,distance=0,oldX,oldY,peak=0,oldGround=0,steps=0,rapid=false;
  const raised=plan.climbs?.length>0;
  for(let f=0;f<=stops.at(-1);f++){
    if(leg+2<stops.length&&f===stops[leg+1])leg++;
    const t=(f-stops[leg])/(stops[leg+1]-stops[leg]);
    const camera=plan.track?.frames[f];
    const east=camera?.[0]??x(leg,t),north=camera?.[1]??y(leg,t),heading=camera?.[3]??yaw(leg,t);
    const a=marks[leg],b=marks[leg+1],ride=changing(a,b);
    const story=levelOf(t===1?b:a);
    const layer={...levelField(story),...(ride&&t>0&&t<1&&{riding:true})};
    const level=levelDuring(plan.climbs,a,b,t,east,north);
    const inLift=layer.riding||images.at(-1)?.riding;
    const dl=!f||inLift?0:raised?Math.hypot(east-oldX,north-oldY,level-oldGround):Math.hypot(east-oldX,north-oldY);
    const treads=f&&raised&&!story&&!inLift?footTravel(plan.climbs,oldX,oldY,east,north):0;
    oldX=east;oldY=north;oldGround=level;
    const speed=dl*fps;
    peak=Math.max(peak,speed);
    distance+=dl;
    const previous=raised?steps:(distance-dl)/plan.stride;
    steps=raised?steps+Math.max(dl/plan.stride,treads):distance/plan.stride;
    const surface=marks[leg].surface;
    // One event per frame at most. Impossible gaits are flagged for review.
    if(surface!=='silent'&&treads*fps>3.5)rapid=true;
    const rounding=raised?1e-9:0;
    if(surface!=='silent'&&Math.floor(steps+rounding)>Math.floor(previous+rounding))
      contacts.push({frame:f,surface,left:contacts.length%2===0});
    if(camera){
      images.push({leg,...layer,east,north,up:camera[2],heading,pitch:camera[4],fov:camera[5],exposure:plan.exposure});
      continue;
    }
    const rad=heading*Math.PI/180;
    const keep=Math.min(1,(f-stops[leg])/8,(stops[leg+1]-f)/8);
    const motion=ride?0:keep*keep*(3-2*keep)*plan.motion/100;
    const pace=Math.min(1,speed*1.7),phase=steps*Math.PI;
    const offset=motion*(.028*Math.sin(phase-.65)*pace+.012*Math.sin(.061*f));
    images.push({leg,...layer,east:east+Math.cos(rad)*offset,north:north-Math.sin(rad)*offset,
      up:h(leg,t)-motion*pace*.031*Math.cos(2*phase)+
        levelDuring(plan.climbs,a,b,t,east+Math.cos(rad)*offset,north-Math.sin(rad)*offset),
      heading:wrap(heading+motion*(.33*Math.sin(phase-.9)*pace+.43*Math.sin(f*.054))),
      pitch:pitch(leg,t)+motion*(.32*Math.cos(phase*2-.77)*pace+.28*Math.cos(.113*f)),
      fov:lens(leg,t),exposure:plan.exposure});
  }
  return {stops,images,contacts,distance,peak,...(rapid&&{rapid})};
}
