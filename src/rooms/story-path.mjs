import {follow} from './navigation.mjs';

// Marks are 1-based in the camera editor. Scene timing is in whole frames.
// A return shot traverses the same legs in reverse, with the same durations.
export function shotPaths({plan,control,left,right}){
  const route=(from,to)=>{
    const a=Math.min(from,to)-1,b=Math.max(from,to);
    const stops=plan.stops.slice(a,b);
    const frames=follow({stops});
    frames[0]=stops[0];
    frames[frames.length-1]=stops.at(-1);
    return from>to?frames.reverse():frames;
  };
  return {opening:route(1,control),left:route(control,left),right:route(control,right)};
}

export function markAt(paths,scene,frame,branch){
  if(frame<scene.handoff){
    const track=paths.opening;
    return track[Math.round(frame/scene.handoff*(track.length-1))];
  }
  if(!branch)return paths.opening.at(-1);
  const track=paths[branch];
  const fraction=Math.min(1,(frame-scene.handoff)/scene.reaction);
  return track[Math.round(fraction*(track.length-1))];
}

export function distance(a,b){return Math.hypot(a.east-b.east,a.north-b.north)}
export function closestAction(set,pose){
  for(const key of ['left','right']){
    if(distance(pose,set.plan.stops[set[key]-1])<=.65)return key;
  }
  return null;
}
