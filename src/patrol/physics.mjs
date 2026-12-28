import {cell,center,columns,height,path,distances} from './track.mjs';
export const hz=60;
const clamp=(v,a,b)=>Math.min(b,Math.max(v,a));
const on=point=>cell(point.x,point.y);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const solid=(w,x,y)=>x<0||x>=columns||y<0||y>=height||w.map[y][x]==='#';

// First wall hit in tile coordinates. Closed corners keep both the light on
// screen and the guard's actual test from leaking between adjacent crates.
export function ray(world,source,angle,max){
  const dx=Math.cos(angle),dy=Math.sin(angle);
  let x=Math.floor(source.x),y=Math.floor(source.y);
  const sx=dx<0?-1:1,sy=dy<0?-1:1;
  const strideX=1/Math.abs(dx),strideY=1/Math.abs(dy);
  let nextX=dx===0?Infinity:Math.abs((x+Number(dx>0)-source.x)/dx);
  let nextY=dy===0?Infinity:Math.abs((y+Number(dy>0)-source.y)/dy);
  while(Math.min(nextX,nextY)<=max){
    const length=Math.min(nextX,nextY);
    if(Math.abs(nextX-nextY)<1e-9){
      if(solid(world,x+sx,y)||solid(world,x,y+sy))return length;
      x+=sx;y+=sy;nextX+=strideX;nextY+=strideY;
    }else if(nextX<nextY){x+=sx;nextX+=strideX;}
    else{y+=sy;nextY+=strideY;}
    if(solid(world,x,y))return length;
  }
  return max;
}
export function sees(world,guard,point,d){
  const dist=distance(guard,point),angle=Math.atan2(point.y-guard.y,point.x-guard.x);
  return dist<=d.range&&Math.cos(angle-guard.face)>=Math.cos(d.angle*Math.PI/360)-1e-9&&
    ray(world,guard,angle,dist)>=dist;
}
function reset(r){
  Object.assign(r,center(r.flag),{face:0,hidden:false,wave:null,delay:0,foot:0,
    guards:r.world.patrols.map(([start,end],i)=>{
      const at=center(start);
      const next=center(r.world.paths[i][1]??end);
      return {...at,face:Math.atan2(next.y-at.y,next.x-at.x),i,mode:'Patrol',meter:0,goal:end,end,
        waypoint:null,trail:r.world.paths[i].slice(1),destination:end,memory:0,sees:false};
    })});
}
export function begin(data,world){
  const run={data,world,flag:data.start,keys:new Set(),bank:new Set(),won:false,retries:0,tick:0,flash:0,
    heat:'Clear',message:'',event:0,cue:'',notice:0,trace:[],alerts:0,heard:0,exposed:0,peak:0};
  reset(run);
  return run;
}
function cue(r,name,message=''){
  r.event++;r.cue=name;
  if(message){r.message=message;r.notice=72;}
}
function walk(world,x,y){
  for(const a of [-.24,.24])for(const b of [-.24,.24]){
    if(solid(world,Math.floor(x+a),Math.floor(y+b)))return false;
  }
  return true;
}
function advancePlayer(r,{axis=0,vertical=0,quiet=false}){
  const speed=(quiet?2.35:4.6)/hz/Math.max(1,Math.hypot(axis,vertical));
  if(axis||vertical)r.face=Math.atan2(vertical,axis);
  const x=r.x+axis*speed,y=r.y+vertical*speed;
  const oldX=r.x,oldY=r.y;
  if(walk(r.world,x,r.y))r.x=x;
  if(walk(r.world,r.x,y))r.y=y;
  const walking=r.x!==oldX||r.y!==oldY;
  r.hidden=(!walking||quiet)&&r.world.map[Math.floor(r.y)][Math.floor(r.x)]==='~';
  if(!walking||quiet){r.foot=0;return false;}
  if(!r.foot){r.foot=19;return true;}
  r.foot--;
  return false;
}
function listen(r,k,radius,lure){
  const costs=distances(r.world,k);
  r.wave={...center(k),at:r.tick,radius,lure,costs};
  let heard=false;
  for(const g of r.guards){
    const n=costs[on(g)];
    if(n<0||n>radius||g.sees||g.mode==='Alert')continue;
    if(g.mode!=='Searching')r.heard++;
    g.mode='Searching';g.goal=k;g.memory=r.data.memory*hz;
    heard=true;
  }
  if(lure)cue(r,'lure',heard?'Guard heard the decoy':'Decoy outside hearing range');
}
function decoy(r,target){
  const point=Number.isInteger(target)&&target>=0&&target<columns*height?center(target):null;
  const angle=point?Math.atan2(point.y-r.y,point.x-r.x):r.face;
  const max=point?Math.min(6,distance(r,point)):6;
  const len=Math.max(0,ray(r.world,r,angle,max)-.01);
  const k=cell(r.x+Math.cos(angle)*len,r.y+Math.sin(angle)*len);
  r.delay=3*hz;
  listen(r,k,8,true);
}
function patrol(r,g){
  const [a,b]=r.world.patrols[g.i];
  if(distance(g,center(g.goal))<.001){
    g.goal=g.goal===b?a:b;
    g.trail=g.goal===b?r.world.paths[g.i].slice(1):r.world.paths[g.i].slice(0,-1).reverse();
    g.destination=g.goal;
  }
  g.end=g.goal;
}
function move(r,g){
  const here=on(g);
  if(g.destination!==g.goal){
    // Finish the current cell-center leg before turning. No diagonal cuts
    // through cover when a noise or a new sighting changes the destination.
    const from=g.waypoint??here;
    g.trail=path(r.world,from,g.goal).slice(1);
    g.destination=g.goal;
  }
  if(g.waypoint==null)g.waypoint=g.trail.shift()??null;
  if(g.waypoint==null){
    if(g.mode==='Searching')g.face+=.038;
    return;
  }
  const target=center(g.waypoint);
  const dist=distance(g,target);
  const speed=(g.mode==='Alert'?5.1:g.mode==='Searching'?r.data.pace+1:r.data.pace)/hz;
  const heading=Math.atan2(target.y-g.y,target.x-g.x);
  if(!g.sees)g.face=heading;
  if(dist<=speed){
    Object.assign(g,target);
    g.waypoint=null;
  }else{
    g.x+=Math.cos(heading)*speed;g.y+=Math.sin(heading)*speed;
  }
}
function guard(r,g){
  const seen=!r.hidden&&sees(r.world,g,r,r.data);
  g.sees=seen;
  if(seen){
    r.exposed++;
    g.goal=on(r);
    g.face=Math.atan2(r.y-g.y,r.x-g.x);
    g.memory=r.data.memory*hz;
    g.meter=clamp(g.meter+1,0,r.data.exposure*hz);
    if(g.meter>=r.data.exposure*hz){
      if(g.mode!=='Alert')r.alerts++;
      g.mode='Alert';
    }else g.mode='Suspicious';
  }else{
    g.meter=Math.max(0,g.meter-.55);
    if(g.mode!=='Patrol'){
      g.mode='Searching';
      if(--g.memory<=0){
        g.mode='Patrol';g.goal=g.end;g.meter=0;
      }
    }
  }
  r.peak=Math.max(r.peak,g.meter/(r.data.exposure*hz));
  if(g.mode==='Patrol')patrol(r,g);
  if(g.mode!=='Suspicious')move(r,g);
  return distance(g,r)<.56;
}
export function step(r,input={}){
  if(r.won)return;
  r.tick++;
  if(r.flash>0)r.flash--;
  if(r.notice>0)r.notice--;
  if(r.delay>0)r.delay--;
  if(r.wave&&r.tick-r.wave.at>28)r.wave=null;
  const foot=advancePlayer(r,input);
  if(input.press&&!r.delay)decoy(r,input.target);
  else if(foot)listen(r,on(r),r.data.noise,false);
  if(r.tick%5===0){
    r.trace.push({x:r.x,y:r.y,hot:r.guards.some(g=>g.sees)});
    if(r.trace.length>240)r.trace.shift();
  }
  if(r.guards.some(g=>guard(r,g))){
    r.retries++;r.flash=36;r.heat='Clear';r.keys=new Set(r.bank);
    reset(r);cue(r,'caught',r.flag===r.data.start?'Caught · back at Start':'Caught · back at checkpoint');
    return;
  }
  const next=['Alert','Suspicious','Searching'].find(state=>r.guards.some(g=>g.mode===state))??'Clear';
  if(next!==r.heat){r.heat=next;cue(r,next);}
  const k=on(r);
  if(r.world.keys.includes(k)&&!r.keys.has(k)){
    r.keys.add(k);cue(r,'key',r.keys.size===r.world.total?'All keys · reach the exit':'Key collected');
  }
  if(r.world.flags.includes(k)&&(k!==r.flag||r.bank.size!==r.keys.size)){
    r.flag=k;r.bank=new Set(r.keys);cue(r,'flag','Checkpoint saved');
  }
  if(k===r.data.gate&&r.keys.size===r.world.total){
    r.won=true;cue(r,'exit','Escaped');
  }
}
