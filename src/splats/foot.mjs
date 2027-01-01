import { clear,compile,walk,walkingPath } from '../rooms/navigation.mjs';
import { ground } from './grade.mjs';
import { cameraPlan,preview } from './plan.mjs';

// Use the same body radius, local axes and sliding contacts as Room visits.
// Only explicitly drawn wall segments are solid. Splats are optical samples.
export function floor(plan) {
  return compile({floors:[],props:[],walls:(plan.walls??[]).map(([e,n,x,y],i)=>({
    a:[e,n],b:[x,y],thickness:.1,height:2.4,openings:[],id:i+1
  }))});
}
export function firstContact(plan,path) {
  if(!plan.walls?.length)return null;
  return walkingPath(floor(plan),path.images);
}

const limit=(n,a,b)=>Math.min(b,Math.max(a,n));
export function trek(world,climbs,pose,forward,right){
  const p=walk(world,pose,forward,right);
  if(!climbs?.length||p===pose)return p;
  return {...p,up:pose.up+(ground(climbs,p.east,p.north)-ground(climbs,pose.east,pose.north))};
}
const mark=(climbs,pose)=>({
  east:pose.east,north:pose.north,height:limit(pose.up-ground(climbs,pose.east,pose.north),.5,10000),heading:((Math.round(pose.heading)%360)+360)%360,
  pitch:limit(Math.round(pose.pitch),-85,85),fov:limit(Math.round(pose.fov),25,100),
  seconds:2,surface:pose.surface
});
export function onFoot(plan,pose) {
  const model=floor(plan);
  if(Math.max(Math.abs(pose.east),Math.abs(pose.north))>500)
    throw new Error('Start within 500 m east and north of the centre. Check the capture scale.');
  if(!clear(model,pose.east,pose.north))
    throw new Error('There’s a wall at this frame. Scrub to an open spot or leave a gap for a door.');
  const entry={...pose,surface:plan.stops[pose.leg].surface};
  const state={pose:{...entry}};
  const views=[mark(plan.climbs,entry)];
  function reset(){state.pose={...entry};}
  function advance({forward,right}) {
    const before=state.pose;
    state.pose=trek(model,plan.climbs,before,forward,right);
    return Math.hypot(state.pose.east-before.east,state.pose.north-before.north);
  }
  function remember() {
    if(views.length>=8)throw new Error('A pass holds eight views. Undo a mark to replace it.');
    const last=views.at(-1),next=mark(plan.climbs,state.pose);
    if(Math.hypot(last.east-next.east,last.north-next.north)<.01&&
       last.heading===next.heading&&last.pitch===next.pitch)
      throw new Error('Move or turn to mark a different view.');
    views.push(next);
  }
  function undo(){if(views.length>1)views.pop();}
  function draft() {
    const next=cameraPlan({...plan,stops:views,motion:0,track:undefined});
    const hit=firstContact(next,preview(next));
    return {next,hit};
  }
  return {state,reset,advance,remember,undo,draft,views};
}
