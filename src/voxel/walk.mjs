import {side,height,index,spot,water} from './track.mjs';

export const directions=[[0,-1],[1,0],[0,1],[-1,0]];
export const stand=({x,y,z})=>index(x,y-1,z);
export function location(cell){
  const [x,y,z]=spot(cell);
  return {x,y:y+1,z};
}
const clear=(v,x,z,bottom,top)=>{
  for(let y=bottom;y<=top;y++)if(v.get(x,y,z))return false;
  return true;
};

// A walker occupies two cells above a support. A step can climb one
// block. A leap covers two columns and tests the entire arc and landing.
export function move(world,cell,action){
  const {volume:v,rules}=world;
  const {x,y,z}=location(cell),[dx,dz]=directions[action%4];
  const jump=action>=4,n=jump?2:1;
  const a=x+dx*n,b=z+dz*n;
  if(a<0||a>=side||b<0||b>=side)return -1;
  let top=y;
  if(jump){
    top=y+rules.rise;
    if(!clear(v,x,z,y+2,top+1)||!clear(v,x+dx,z+dz,top,top+1))return -1;
  }else if(v.get(a,y,b)){
    top++;
    if(v.get(x,y+2,z))return -1;
  }
  if(!clear(v,a,b,top,top+1))return -1;
  for(let h=top-1;h>=Math.max(0,y-rules.drop-1);h--){
    const id=v.get(a,h,b);
    if(id)return id===water?-1:index(a,h,b);
  }
  return -1;
}

export function path(world,start,goal){
  if(start===goal)return [];
  // Optimize travel, with a small preference for walking on firm ground.
  // The fewest commands would otherwise mean jumping every other tile.
  const prev=new Int32Array(side*height*side);
  const cost=new Int32Array(prev.length).fill(-1),via=new Uint8Array(prev.length);
  const queue=[[start]];
  cost[start]=0;
  for(let t=0;t<queue.length;t++){
    for(const here of queue[t]??[]){
      if(cost[here]!==t)continue;
      if(here===goal){
        const actions=[];
        for(let i=here;i!==start;i=prev[i])actions.push(via[i]);
        return actions.reverse();
      }
      for(let action=0;action<8;action++){
        const to=move(world,here,action),total=t+(action>=4?5:2);
        if(to<0||cost[to]>=0&&cost[to]<=total)continue;
        cost[to]=total;prev[to]=here;via[to]=action;
        (queue[total]??=[]).push(to);
      }
    }
  }
  return null;
}
export function route(world,from=stand(world.points[0]),next=1){
  const actions=[];
  for(let i=next;i<world.points.length;i++){
    const at=stand(world.points[i]),leg=path(world,from,at);
    if(!leg)return {actions,issue:'No clear route to '+world.points[i].label+'. Try a new step or a longer jump.'};
    actions.push(...leg);from=at;
  }
  return {actions,issue:''};
}
export const problem=world=>route(world).issue;

export function start(world){
  return {at:stand(world.points[0]),next:1,steps:0,jumps:0,crossings:0};
}
export function walk(world,state,action){
  const {at,next}=state;
  if(next===world.points.length)return false;
  const to=move(world,at,action);
  if(to<0)return false;
  const a=location(at),b=location(to);
  if((a.x>>4)!==(b.x>>4)||(a.z>>4)!==(b.z>>4)||(a.y-1>>4)!==(b.y-1>>4))state.crossings++;
  state.at=to;state.steps++;state.jumps+=Number(action>=4);
  if(to===stand(world.points[next]))state.next++;
  return true;
}
