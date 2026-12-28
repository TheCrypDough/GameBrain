import {blocked,center,columns,height,cell,yawFor} from './track.mjs';

export const hz=60,metres=2.5,radius=.25;
export const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
export const wrap=r=>Math.atan2(Math.sin(r),Math.cos(r));
export const accuracy=r=>r.shots?Math.round(r.lit.size*100/r.shots):0;
export function begin(data,world,start=data.start){
  return {...center(start),data,world,yaw:yawFor(data.heading),pitch:0,eye:.65,
    tick:0,shots:0,lit:new Set(),cool:0,flash:0,signal:'',won:false,walked:0,moving:0};
}
export function beaconAt(r,b){
  const frequency=r.data.motion==='Quick'?2.7:r.data.motion==='Drift'?1.15:0;
  if(!frequency)return {...b,z:.65};
  const phase=r.tick*frequency/hz+b.k*1.7;
  return {k:b.k,x:b.x+.19*Math.cos(phase),y:b.y+.19*Math.sin(phase),z:.68+.19*Math.sin(phase*1.7)};
}
export const vector=(yaw,pitch)=>({x:Math.cos(yaw)*Math.cos(pitch),y:Math.sin(yaw)*Math.cos(pitch),z:Math.sin(pitch)});
function wallHit(r,dir,wall){
  let near=0,far=Infinity;
  for(const [start,speed,min,max] of [[r.x,dir.x,wall.x,wall.x+1],[r.y,dir.y,wall.y,wall.y+1],[r.eye,dir.z,0,wall.height]]){
    if(Math.abs(speed)<1e-9){
      if(start<min||start>max)return Infinity;
    }else{
      const a=(min-start)/speed,b=(max-start)/speed;
      near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
      if(near>far)return Infinity;
    }
  }
  return near;
}
export function aim(r){
  const dir=vector(r.yaw,r.pitch);
  let distance=Infinity,hit=null;
  for(const b of r.world.beacons){
    if(r.lit.has(b.k))continue;
    const pos=beaconAt(r,b),x=pos.x-r.x,y=pos.y-r.y,z=pos.z-r.eye;
    const forward=x*dir.x+y*dir.y+z*dir.z;
    const rr=radius*radius-x*x-y*y-z*z+forward*forward;
    if(rr<0||forward+Math.sqrt(rr)<0)continue;
    const at=Math.max(0,forward-Math.sqrt(rr));
    if(at<distance){distance=at;hit=b.k;}
  }
  if(hit==null)return null;
  for(const block of r.world.blocks)if(wallHit(r,dir,block)<=distance)return null;
  return hit;
}
function allowed(world,x,y){
  for(const u of [-.17,.17])for(const v of [-.17,.17]){
    const i=Math.floor(x+u),j=Math.floor(y+v);
    if(i<0||j<0||i>=columns||j>=height||blocked(world.map[j][i]))return false;
  }
  return true;
}

// Coordinates stay in floor tiles, with z as height. The 3D view uses y up.
export function step(r,input={}){
  if(r.won)return;
  const {turn=0,tilt=0,forward=0,strafe=0,fire=false,still=false}=input;
  r.yaw=wrap(r.yaw+turn);
  r.pitch=clamp(r.pitch+tilt,-1.47,1.47);
  const speed=r.data.pace/hz/metres/Math.max(1,Math.hypot(forward,strafe));
  const sin=Math.sin(r.yaw),cos=Math.cos(r.yaw);
  const x=r.x+(forward*cos-strafe*sin)*speed,y=r.y+(forward*sin+strafe*cos)*speed;
  const beforeX=r.x,beforeY=r.y;
  if(allowed(r.world,x,r.y))r.x=x;
  if(allowed(r.world,r.x,y))r.y=y;
  const walked=Math.hypot(r.x-beforeX,r.y-beforeY);
  r.walked+=walked;
  r.moving=walked>0?Math.min(1,r.moving+.1):Math.max(0,r.moving-.1);
  r.eye=.65+(still||r.data.comfort==='Steady'?0:Math.sin(r.walked*10)*.018*r.moving);
  if(r.cool)r.cool--;
  if(r.flash)r.flash--;
  if(fire&&!r.cool){
    const target=aim(r);
    r.cool=Math.round(r.data.recharge*hz);r.shots++;
    r.flash=12;r.signal=target==null?'Miss':'Hit';
    if(target!=null)r.lit.add(target);
  }
  r.tick++;
  if(r.lit.size===r.world.total&&cell(r.x,r.y)===r.world.gate)r.won=true;
}
