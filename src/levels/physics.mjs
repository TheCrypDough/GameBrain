import {columns,height,visible,atCell} from './track.mjs';

export const hz=60;
const half=.32,tall=.91,eps=1e-7;
export const clamp=(value,min,max)=>Math.min(max,Math.max(value,min));
export const cameraAt=x=>clamp(x-visible*.4,0,columns-visible);
export const ferryX=(x,tick)=>x+2-2*Math.abs((tick%180)/90-1);
export function arc(data){
  const {apex,rise,pace}=data;
  const g=2*rise/(apex*apex),launch=g*apex,step=pace/hz;
  return {g,launch,step,distance:step*apex*2};
}

export function begin(data,world){
  const r={world,data,physics:arc(data),tick:0,retries:0,won:false,stars:new Set(),flag:data.start};
  respawn(r);
  return r;
}
export function respawn(r){
  const start=atCell(r.flag);
  Object.assign(r,{x:start.x+.5,y:start.y+1,vy:0,dx:0,facing:1,onFloor:true,carry:null,
    edge:0,press:0,boost:false,trail:[],flash:0,camera:cameraAt(start.x+.5)});
}
function out(r){
  respawn(r);
  r.retries++;r.flash=18;
}
function bounds(r){
  return [Math.floor(r.x-half+eps),Math.floor(r.x+half-eps),Math.floor(r.y-tall+eps),Math.floor(r.y-eps)];
}
function horizontal(r,move){
  r.x=clamp(r.x+move,half,columns-half);
  if(!move)return;
  const [left,right,top,bottom]=bounds(r);
  const col=move>0?right:left;
  for(let row=top;row<=bottom;row++){
    if(r.world.map[row]?.[col]!=='#')continue;
    r.x=move>0?col-half:col+1+half;
    return;
  }
}
function land(r,y,carry=null){
  r.y=y;r.vy=0;r.onFloor=true;r.carry=carry;r.boost=false;
}
function vertical(r){
  const {g,launch}=r.physics;
  const old=r.y;
  r.y+=r.vy+g*.5;
  r.vy=Math.min(.5,r.vy+g);
  r.onFloor=false;r.carry=null;
  const [a,b,top,bottom]=bounds(r);
  if(r.y<old){
    for(let x=a;x<=b;x++)if(top<0||r.world.map[top]?.[x]==='#'){
      r.y=top+1+tall;r.vy=0;
      return;
    }
  }else{
    for(let x=a;x<=b;x++){
      const tile=r.world.map[bottom]?.[x];
      if(old>bottom+eps)continue;
      if(tile==='#'||tile==='=')return land(r,bottom);
      if(tile==='+'&&old<=bottom+eps){
        r.y=bottom;r.vy=-launch*Math.sqrt(1.5);r.boost=true;r.edge=0;return;
      }
    }
    for(const f of r.world.ferries){
      const x=ferryX(f.x,r.tick);
      if(old<=f.y+eps&&r.y>=f.y&&r.x+half>x&&r.x-half<x+1)return land(r,f.y,f);
    }
  }
}
function touches(r,x,y,pad=.1){
  return r.x+half>x+pad&&r.x-half<x+1-pad&&r.y-tall<y+1&&r.y>y+pad;
}
function collect(r){
  if(r.y>=height+.1)return out(r);
  const [a,b,top,bottom]=bounds(r);
  for(let y=top;y<=bottom;y++)for(let x=a;x<=b;x++){
    const tile=r.world.map[y]?.[x],index=y*columns+x;
    if(tile==='!'&&touches(r,x,y,.27))return out(r);
    if(tile==='+'&&r.onFloor&&touches(r,x,y)){
      r.vy=-r.physics.launch*Math.sqrt(1.5);
      r.onFloor=false;r.carry=null;r.boost=true;r.edge=0;
    }
    if(tile==='*'&&touches(r,x,y))r.stars.add(index);
    if(tile==='F'&&r.onFloor&&touches(r,x,y)&&['#','='].includes(r.world.map[y+1]?.[x]))r.flag=index;
  }
  const {x,y}=r.world.gate;
  if(touches(r,x,y))r.won=true;
}

// All play, including the portable build, advances in 60 Hz steps. A
// buffered press fires once. Releasing early trims a normal rising jump.
export function step(r,{axis=0,press=false,held=false}={}){
  if(r.won)return;
  r.tick++;
  r.flash=Math.max(0,r.flash-1);
  if(press)r.press=r.data.buffer+1;
  if(r.onFloor)r.edge=r.data.edge+1;
  const jumped=r.press>0&&r.edge>0;
  if(jumped){
    r.vy=-r.physics.launch;
    r.press=0;r.edge=0;r.onFloor=false;r.carry=null;
  }
  r.press=Math.max(0,r.press-1);
  r.edge=Math.max(0,r.edge-1);
  if(!held&&!r.boost)r.vy=Math.max(r.vy,-r.physics.launch*.45);
  if(axis)r.facing=Math.sign(axis);
  r.dx=r.physics.step*Math.sign(axis);
  if(r.carry)horizontal(r,ferryX(r.carry.x,r.tick)-ferryX(r.carry.x,r.tick-1));
  horizontal(r,r.dx);
  vertical(r);
  collect(r);
  const aim=clamp(r.x-visible*.5+r.facing*r.data.lead,0,columns-visible);
  r.camera+=(aim-r.camera)*.09;
  if(r.tick%3===0){
    r.trail.push([r.x,r.y]);
    if(r.trail.length>48)r.trail.shift();
  }
  return jumped;
}
