import {moves,timing} from './recipe.mjs';

// All six clips bake the same rig in place. The player, not the GLB,
// advances by the authored stride. One scene unit represents one metre.
export const tests={
  court:'Courtyard',lane:'Side view',above:'Overhead'
};
export const edges={x:7,z:4.45};
export const islands=[[-3.6,-1.6],[3.6,1.6],[-5.7,3.4],[5.7,-3.4]];
export const radius=.96;
export const targets=[[-1.68,.68],[-5.2,-2.8],[1.4,-3.8],[5.3,.2],[2.4,3.55]];
export const lane=[[-2,0],[-5,0],[2.4,0],[5.5,0],[0,0]];
export const gestures=['jump','greet','guard'];
export function movement(figure,gesture=null){
  return Object.fromEntries(Object.keys(moves).map(motion=>{
    if(gesture&&motion==='greet')return [motion,{stride:0,seconds:gesture.seconds,frames:gesture.frames,speed:0,loop:false,captured:true}];
    const {stride,seconds,frames}=timing({...figure,motion,travel:false});
    return [motion,{stride,seconds,frames,speed:stride/seconds,loop:!gestures.includes(motion)}];
  }));
}
export function start(view='court'){
  return {view,x:0,z:0,yaw:0,motion:'still',phase:0,distance:0,marked:0,blocked:false};
}
export function markers(view){
  return view==='lane'?lane:targets;
}
export function gesture(state,move){
  if(!gestures.includes(move)||gestures.includes(state.motion))return false;
  state.motion=move;state.phase=0;state.blocked=false;
  return true;
}
const bound=(x,limit)=>Math.max(-limit,Math.min(limit,x));
const turn=a=>Math.atan2(Math.sin(a),Math.cos(a));

function move(state,dx,dz,other){
  const {view}=state;
  let x=bound(state.x+dx,edges.x),z=bound(state.z+dz,edges.z);
  if(view!=='lane')for(const [cx,cz] of islands){
    const gap=Math.hypot(x-cx,z-cz);
    if(gap<radius){
      x=cx+(x-cx)*radius/gap;
      z=cz+(z-cz)*radius/gap;
    }
  }
  if(other&&Math.hypot(x-other.x,z-other.z)<.82){
    state.blocked=true;
    return 0;
  }
  const distance=Math.hypot(x-state.x,z-state.z);
  state.x=x;state.z=z;state.distance+=distance;
  const goal=!state.visiting&&markers(view)[state.marked];
  if(goal&&Math.hypot(x-goal[0],z-goal[1])<.47)state.marked++;
  state.blocked=distance<Math.hypot(dx,dz)*.07;
  return distance;
}

// Bound each collision step even on the fastest, longest running stride.
// Advance locomotion from actual displacement to avoid running into walls.
export function advance(state,clips,dx,dz,run,dt,other){
  if(state.view==='lane')dz=0;
  const length=Math.hypot(dx,dz);
  if(length){dx/=length;dz/=length;}
  const gait=run?'run':'walk',pace=clips[gait];
  let left=Math.min(.1,Math.max(0,dt));
  while(left>1e-8){
    let step=Math.min(1/120,left);
    const name=state.motion;
    const acting=gestures.includes(name);
    const jumping=name==='jump';
    const clip=clips[name];
    if(acting)step=Math.min(step,Math.max(0,1-state.phase)*clip.seconds);
    left-=step;
    if(length&&(!acting||jumping)){
      const gap=turn(Math.atan2(dx,dz)-state.yaw);
      state.yaw=turn(state.yaw+bound(gap,step*13));
    }
    if(acting){
      const old=state.phase;
      state.phase+=step/clip.seconds;
      if(jumping&&length){
        // Match the airborne keys in action.mjs. Keep both feet planted
        // before launch and through recovery.
        const flight=Math.max(0,Math.min(.655,state.phase)-Math.max(.325,old));
        if(flight>0)move(state,dx*pace.speed*flight*clip.seconds,dz*pace.speed*flight*clip.seconds,other);
      }
      if(state.phase>=1-1e-8){state.motion='still';state.phase=0;state.blocked=false;}
      continue;
    }
    const distance=length?move(state,dx*pace.speed*step,dz*pace.speed*step,other):0;
    if(!length)state.blocked=false;
    const motion=distance>1e-7?gait:'still';
    if(motion!==name&&(motion==='still'||name==='still'))state.phase=0;
    state.motion=motion;
    state.phase=(state.phase+(motion==='still'?step/clips.still.seconds:distance/pace.stride))%1;
  }
  return state;
}
