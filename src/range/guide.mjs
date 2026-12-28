import {center,cell} from './track.mjs';
import {distances,path} from '../levels/tile-grid.mjs';
import {begin,beaconAt,hz,step,wrap,metres} from './physics.mjs';

// A camera operator walks to the nearest unlit beacon and lines up a pulse.
// Use the player's actual turn, collision, cooldown and line-of-sight rules.
export function* rehearsal(data,world){
  const r=begin(data,world),controls=[];
  const perTick=data.pace/hz/metres,cap=120*hz;
  let objective=null,route=[];
  while(!r.won&&controls.length<cap){
    const here=cell(r.x,r.y);
    if(!objective){
      const d=distances(world,here);
      const next=world.beacons.filter(b=>!r.lit.has(b.k)).sort((a,b)=>d[a.k]-d[b.k])[0];
      objective=next??{k:world.gate,exit:true};
      route=path(world,here,objective.k).slice(1);
    }
    const approaching=route.length>0&&(objective.exit||route.length>1);
    const point=approaching?center(route[0]):beaconAt(r,objective);
    const x=point.x-r.x,y=point.y-r.y,len=Math.hypot(x,y);
    const yaw=wrap(Math.atan2(y,x)-r.yaw);
    const pitch=(approaching?0:Math.atan2(point.z-r.eye,len))-r.pitch;
    const turn=Math.sign(yaw)*Math.min(Math.abs(yaw),.068);
    const tilt=Math.sign(pitch)*Math.min(Math.abs(pitch),.042);
    const forward=approaching&&Math.abs(yaw)<.001?Math.min(len/perTick,1):0;
    const fire=!approaching&&Math.abs(yaw)<.068&&Math.abs(pitch)<.042&&!r.cool;
    const input={turn,tilt,forward,fire,still:true};
    controls.push(input);step(r,input);
    if(approaching&&len<=perTick+.0001&&forward)route.shift();
    if(r.lit.has(objective.k))objective=null;
    if(controls.length%40===0)yield;
  }
  return {controls,ok:r.won,x:r.x,y:r.y,hits:r.lit.size,shots:r.shots};
}
