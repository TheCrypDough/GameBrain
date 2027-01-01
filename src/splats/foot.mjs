import { clear,compile,walk,walkingPath } from '../rooms/navigation.mjs';
import { changing,landings,levelOf,levelField,floorHeight } from './storeys.mjs';
import { cameraPlan,preview } from './plan.mjs';

// Use the same body radius, local axes and sliding contacts as Room visits.
// Only explicitly drawn wall segments are solid. Splats are optical samples.
export function floor(plan) {
  const compileLevel=m=>compile({floors:[],props:[],walls:(plan.walls??[]).flatMap(([e,n,x,y,h=0],i)=>h!==m?[]:[{
    a:[e,n],b:[x,y],thickness:.1,height:2.4,openings:[],id:i+1
  }])});
  const base=compileLevel(0);
  const floors=new Set((plan.stops??[]).map(levelOf));floors.delete(0);
  if(floors.size){
    base.decks=new Map([...floors].map(m=>[m,compileLevel(m)]));
    base.lifts=landings(plan.stops).flatMap(({a,b})=>[{from:a,to:b},{from:b,to:a}]);
  }
  return base;
}
export const deck=(world,p)=>world.decks?.get(levelOf(p))??world;
export function pathHit(world,images){
  if(!world.decks)return walkingPath(world,images);
  let i=0;
  while(i<images.length){
    if(images[i].riding){i++;continue;}
    const start=i++;
    while(i<images.length&&!images[i].riding&&!changing(images[start],images[i]))i++;
    const hit=walkingPath(deck(world,images[start]),images.slice(start,i));
    if(hit)return {...hit,frame:start+hit.frame};
  }
  return null;
}
export function firstContact(plan,path) {
  if(!plan.walls?.length)return null;
  return pathHit(floor(plan),path.images);
}

export function liftsAt(world,pose){
  if(pose.riding)return [];
  return (world.lifts??[]).filter(({from,to})=>!changing(pose,from)&&
    Math.hypot(pose.east-from.east,pose.north-from.north)<=.45&&
    !walkingPath(deck(world,pose),[pose,from])&&clear(deck(world,to),to.east,to.north));
}
export function rideTo(climbs,pose,to){
  const {level,riding,...rest}=pose;
  return {...rest,east:to.east,north:to.north,...levelField(levelOf(to)),
    up:pose.up+floorHeight(climbs,to)-floorHeight(climbs,pose)};
}

const limit=(n,a,b)=>Math.min(b,Math.max(a,n));
export function trek(world,climbs,pose,forward,right){
  if(pose.riding)return pose;
  const p=walk(deck(world,pose),pose,forward,right);
  if(!climbs?.length||levelOf(pose)||p===pose)return p;
  return {...p,up:pose.up+(floorHeight(climbs,p)-floorHeight(climbs,pose))};
}
const mark=(climbs,pose)=>({
  ...levelField(levelOf(pose)),east:pose.east,north:pose.north,height:limit(pose.up-floorHeight(climbs,pose),.5,10000),heading:((Math.round(pose.heading)%360)+360)%360,
  pitch:limit(Math.round(pose.pitch),-85,85),fov:limit(Math.round(pose.fov),25,100),
  seconds:2,surface:pose.surface
});
export function onFoot(plan,pose) {
  const model=floor(plan);
  if(Math.max(Math.abs(pose.east),Math.abs(pose.north))>500)
    throw new Error('Start within 500 m east and north of the centre. Check the capture scale.');
  if(pose.riding)throw Error('Wait for the lift to arrive or choose a frame on either floor.');
  if(!clear(deck(model,pose),pose.east,pose.north))
    throw new Error('There’s a wall at this frame. Scrub to an open spot or leave a gap for a door.');
  const entry={...pose,surface:plan.stops[pose.leg].surface};
  const state={pose:{...entry}};
  const views=[mark(plan.climbs,entry)],history=[];
  function reset(){state.pose={...entry};}
  function advance({forward,right}) {
    const before=state.pose;
    state.pose=trek(model,plan.climbs,before,forward,right);
    return Math.hypot(state.pose.east-before.east,state.pose.north-before.north);
  }
  function remember() {
    if(views.length>=8)throw new Error('A pass holds eight views. Undo a mark to replace it.');
    const last=views.at(-1),next=mark(plan.climbs,state.pose);
    if(changing(last,next))throw Error('Use a lift between floors or undo the previous ride.');
    if(Math.hypot(last.east-next.east,last.north-next.north)<.01&&
       last.heading===next.heading&&last.pitch===next.pitch)
      throw new Error('Move or turn to mark a different view.');
    history.push({count:1});views.push(next);
  }
  function ride(link,record=true){
    if(!liftsAt(model,state.pose).includes(link))throw Error('Move closer to an unobstructed lift landing.');
    const exit=rideTo(plan.climbs,state.pose,link.to);
    if(record){
      const last=views.at(-1),start=mark(plan.climbs,rideTo(plan.climbs,state.pose,link.from));
      if(changing(last,start))throw Error('Return to the floor of the last mark or undo the lift.');
      const reuse=Math.hypot(last.east-start.east,last.north-start.north)<.0005;
      const count=reuse?1:2;
      if(views.length+count>8)throw Error('The lift needs '+count+' more marks. Undo a view first.');
      history.push({count,pose:{...state.pose}});
      if(!reuse)views.push(start);
      views.push(mark(plan.climbs,exit));
    }
    state.pose=exit;
  }
  function undo(){
    const edit=history.pop();
    if(!edit)return;
    views.splice(-edit.count);
    if(edit.pose)state.pose=edit.pose;
  }
  function draft() {
    const next=cameraPlan({...plan,stops:views,motion:0,track:undefined});
    const hit=firstContact(next,preview(next));
    return {next,hit};
  }
  return {state,reset,advance,remember,undo,draft,views,lifts:()=>liftsAt(model,state.pose),ride};
}
