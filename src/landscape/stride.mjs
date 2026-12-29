import {clamp,radians} from './traversal.mjs';

// Distance, rather than the browser's refresh rate or the weather clock,
// drives the gait. Stopped players breathe without skating past a tree.
export function strideState(player){
  return {distance:0,face:player.heading,pose:'still',acting:false,age:0};
}
function nearer(a,b){
  return a+((b-a)%360+540)%360-180;
}
export function advanceStride(state,player,prior,dt,input){
  const x=player.east-prior.east,y=player.north-prior.north;
  const delta=Math.hypot(x,y);
  const driven=!!(input.forward||input.right);
  // A current can move the swimmer without turning them. An attempted
  // step must return control even when a bank or trunk blocks travel.
  const heading=driven&&delta>.00001?Math.atan2(x,y)/radians:state.face;
  if(driven||player.flying||player.swimming)state.acting=false;
  const next=player.flying?'glide':player.swimming?'swim':state.acting?'perform':
    delta>.00001?(input.boost?'run':'walk'):'still';
  if(next!==state.pose){state.age=0;state.distance=0;state.pose=next;}
  state.distance+=delta;
  state.age+=dt;
  state.face+=(nearer(state.face,heading)-state.face)*Math.min(1,dt*15);
  if(Math.abs(state.face)>360)state.face%=360;
}

// Cast a short boom from the performer's shoulder. Raise the boom over a
// slope. Pull in if a trunk would fall between the performer and the lens.
export function followEye(player,site,lens,front){
  const heading=player.heading+(front?180:0);
  const u=heading*radians,dx=-Math.sin(u),dy=-Math.cos(u);
  const base=player.flying?player.up-.59:player.swimming?site.water+.14:site.ground(player.east,player.north)+1.04;
  const length=(front?3.24:4.45)*Math.sqrt(lens/24);
  let reach=length,rise=Math.tan(clamp(14-player.pitch,-17,61)*radians);
  for(let i=1;i<=32;i++){
    const d=length*i/32,a=player.east+d*dx,b=player.north+d*dy;
    if(d>1.15&&!site.clear(a,b,.54)){reach=Math.max(1.15,d-length/16);break;}
    const floor=Math.max(site.ground(a,b),site.water);
    rise=Math.max(rise,(floor+Math.min(d*.17,.42)-base)/d);
  }
  const pitch=-Math.atan(rise)/radians;
  return {east:player.east+dx*reach,north:player.north+dy*reach,
    up:base+rise*reach,heading,pitch,lens:Math.min(lens,reach*9)};
}
