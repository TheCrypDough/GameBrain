import {degree,contains,clamp} from './geometry.mjs';
import {walk,radius} from './navigation.mjs';
import {along,through,edge,rail,steps} from './flights.mjs';

export const lane=rail-.04-radius;
const ring=Array.from({length:12},(_,i)=>[radius*Math.cos(i*Math.PI/6),radius*Math.sin(i*Math.PI/6)]);

export function viewHeight(f,z){
  const u=clamp(z/f.run+.5,0,1);
  // Smooth eye motion over the treads. Meet both landings continuously.
  return f.base+u*f.rise+Math.min(.5,u*steps(f),(1-u)*steps(f))*f.rise/steps(f);
}

function floorWalk(set,at,x,n){
  const layer=set.layers[at.level],p=[x,n];
  const onFloor=(x,n)=>layer.floors.some(f=>contains(f.points,x,n));
  if(!onFloor(x,n)||ring.some(([a,b])=>!onFloor(x+a,n+b)))return null;
  for(const i of [at.level-1,at.level]){
    const f=set.flights[i];
    if(!f)continue;
    const [side,z]=along(f,p),half=f.run/2;
    if(Math.abs(side)>=edge+radius||Math.abs(z)>=half+radius)continue;
    // A player can enter only through the open end on this level.
    // Guard the void upstairs and the solid under the stairs downstairs.
    const toward=at.level===i?1:-1;
    if(Math.abs(side)>lane||toward*z>half)return null;
    if(toward*z>=-half)return {climb:i,level:i};
  }
  return {climb:null,level:at.level};
}
function attempt(set,at,x,n){
  let east=at.east+x,north=at.north+n,next;
  if(at.climb!==null){
    const i=at.climb,f=set.flights[i],half=f.run/2;
    const [side,z]=along(f,[east,north]);
    [east,north]=through(f,clamp(side,-lane,lane),z);
    next=z<=-half?{level:i,climb:null}:z>=half?{level:i+1,climb:null}:{level:i,climb:i};
  }else{
    // Local forward is north here. The flat plan resolver handles
    // glancing wall contacts before we test the floor and the opening.
    const moved=walk(set.layers[at.level].model,{...at,heading:0},n,x);
    east=moved.east;north=moved.north;
    next=floorWalk(set,at,east,north);
    if(!next)return;
  }
  const f=set.flights[next.climb];
  const base=f?viewHeight(f,along(f,[east,north])[1]):set.layers[next.level].base;
  return {...at,...next,east,north,height:base+1.63};
}

export function travel(set,at,forward,right){
  const count=Math.ceil(Math.hypot(forward,right)/.035);
  if(!Number.isSafeInteger(count)||!count||count>4096)return at;
  const h=at.heading*degree,c=Math.cos(h),s=Math.sin(h);
  const x=(s*forward+c*right)/count,n=(c*forward-s*right)/count;
  for(let i=0;i<count;i++){
    const next=attempt(set,at,x,n)??(x&&n&&(attempt(set,at,x,0)??attempt(set,at,0,n)));
    if(!next)break;
    at=next;
  }
  return at;
}
export const distance=f=>f.run+1.12;

export function landing(set,i,down){
  const f=set.flights[i],side=down?1:-1;
  const [east,north]=through(f,0,side*distance(f)/2);
  const level=down?i+1:i;
  return {east,north,height:set.layers[level].base+1.63,heading:(f.heading+(down?540:360))%360,
    pitch:down?-36:8,fov:81,level,climb:null};
}

export function ride(set,i,down,t){
  const start=landing(set,i,down),f=set.flights[i],u=clamp(t,0,1);
  const z=(u*u*(3-2*u)-.5)*distance(f)*(down?-1:1);
  const [east,north]=through(f,0,z);
  const level=z>=f.run/2?i+1:i,climb=Math.abs(z)<f.run/2?i:null;
  return {...start,east,north,level,climb,height:viewHeight(f,z)+1.63,pitch:start.pitch*(1-u**3)};
}
