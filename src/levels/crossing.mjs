import {begin,step} from './physics.mjs';
import {layout,problem} from './track.mjs';

const same=[0,0],walk=[1,0],hop=[1,2],jump=[1,60],middle=[1,10];
const moves=[walk,jump,middle,hop,[0,50],[-1,0],[-1,18],same];
const limit=1650,maxTicks=1800;
function testMove(node,direction,[action,hold]){
  const {run}=node;
  if(hold&&!run.onFloor&&!run.edge)return;
  const r={...run,stars:new Set(),trail:[]};
  const axis=direction*action;
  let length=0;
  const frames=hold?85:action?5:13;
  while(length<frames&&r.tick<maxTicks){
    step(r,{axis,press:hold>0&&!length,held:length<hold});
    length++;
    if(r.retries)return;
    if(r.won||hold&&r.onFloor)break;
  }
  return {run:r,parent:node,axis,length,hold};
}
export function replay(data,controls,until=controls.length){
  const run=begin(data,layout(data));
  for(let i=0;i<until;i++)step(run,controls[i]);
  return run;
}
function report(data,tip,examined){
  const path=[];
  for(let n=tip;n.parent;n=n.parent)path.push(n);
  const controls=path.reverse().flatMap(({axis,hold,length})=>
    Array.from({length},(_,i)=>({axis,held:i<hold,press:i===0&&hold>0})));
  // Confirm the compact search state against the actual full run. A
  // short search can prove one crossing but cannot prove a dead end.
  const check=replay(data,controls);
  return {ok:check.won&&!check.retries,examined,controls,stars:check.stars.size,
    jumps:controls.filter(t=>t.press).length,x:check.x,y:check.y};
}
function distance({x,y,world}){
  return Math.abs(world.gate.x+.5-x)+Math.abs(world.gate.y+1-y)*.55;
}

// Bounded, incremental best-first search over real controller inputs.
// Small nearby states share a bucket. Include moving platform phase for
// waits, and leave exact replay as the only authority for success.
export function* crossing(data){
  const world=layout(data),issue=problem(world);
  if(issue)throw new Error(issue);
  const start={run:begin(data,world)};
  const seen=new Set(),queue=[start];
  let best=start;
  while(queue.length&&seen.size<limit){
    const node=queue.pop(),r=node.run;
    if(r.tick>=maxTicks)continue;
    const key=[Math.round(r.x*4),Math.round(r.y*3),Math.round(r.vy*12),r.onFloor,!!r.carry,
      !!r.edge,world.ferries.length?Math.floor(r.tick%180/18):0].join('.');
    if(seen.has(key))continue;
    seen.add(key);
    if(seen.size%8===0)yield seen.size;
    const direction=r.x<world.gate.x+.5?1:-1;
    for(const move of moves){
      const next=testMove(node,direction,move);
      if(!next)continue;
      const {run}=next;
      if(run.won)return report(data,next,seen.size);
      if(run.onFloor&&distance(run)<distance(best.run))best=next;
      next.score=-distance(run)-.018*run.tick+(run.onFloor ? .4 : 0);
      let a=0,b=queue.length;
      while(a<b){
        const mid=(a+b)>>1;
        if(queue[mid].score<=next.score)a=mid+1;else b=mid;
      }
      queue.splice(a,0,next);
      if(queue.length>650)queue.shift();
    }
  }
  return report(data,best,seen.size);
}
