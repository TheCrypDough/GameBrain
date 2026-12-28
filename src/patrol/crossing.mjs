import {begin,hz,step} from './physics.mjs';
import {cell,center,distances,layout,problem} from './track.mjs';

const place=r=>cell(r.x,r.y);
const wait=10;
const horizon=120*hz;
const stepLength=2.35/hz;

export function replay(data,controls,until=controls.length){
  const run=begin(data,layout(data));
  for(let i=0;i<until;i++)step(run,controls[i]);
  return run;
}
function report(data,tip,examined){
  const path=[];
  for(let m=tip;m.parent;m=m.parent)path.push(m);
  const controls=path.reverse().flatMap(row=>Array(row.frames).fill(row.move));
  const route=[center(data.start),...path.map(({run:{x,y,keys,tick},move,parent})=>({
    x,y,tick,wait:!move.axis&&!move.vertical,picked:keys.size>parent.run.keys.size?keys.size:null
  }))];
  const r=replay(data,controls);
  const quiet=!r.exposed&&!r.retries&&!r.alerts&&!r.heard;
  return {controls,route,ok:r.won&&quiet,examined,x:r.x,y:r.y,keys:r.keys.size,
    waits:controls.filter(input=>!input.axis&&!input.vertical).length};
}
function advance(node,target){
  const r=node.run;
  const {x,y}=center(target);
  const axis=Math.round(x-r.x),vertical=Math.round(y-r.y);
  const move={axis,vertical,quiet:true};
  const steps=axis||vertical?Math.round(Math.hypot(x-r.x,y-r.y)/stepLength):wait;
  if(r.tick+steps>horizon)return null;
  const copy={...r,keys:new Set(r.keys),trace:[],guards:r.guards.map(g=>({...g,trail:g.trail.slice()}))};
  let frames=0;
  while(frames<steps){
    step(copy,move);frames++;
    if(copy.exposed||copy.retries||copy.alerts||copy.heard)return null;
    if(copy.won)break;
  }
  return {run:copy,parent:node,move,frames};
}

// A bounded time-aware search. Every edge uses the live guard controller.
// Keep the closest safe prefix so a creator can inspect an incomplete run.
export function* crossing(data,limit=6400){
  const world=layout(data);
  if(problem(world))throw new Error('Check this map before searching.');
  let tip={run:begin(data,world)},examined=0;
  // Shorter estimates guide the order. A full simulation decides whether a
  // path counts, including every wait, every guard and every collected key.
  const costs=new Map([...world.keys,data.gate].map(k=>[k,distances(world,k)]));
  const open=[],visited=new Map();
  function remaining(r){
    const at=place(r);
    const keys=world.keys.filter(k=>!r.keys.has(k));
    return keys.length?Math.min(...keys.map(k=>costs.get(k)[at])):costs.get(data.gate)[at];
  }
  // A later visit to the same cell can be safer as a guard turns away.
  function enqueue(node){
    const r=node.run;
    const key=place(r)+'/'+Math.floor(r.tick/wait)+'/'+[...r.keys].sort().join(',');
    if(visited.has(key)&&visited.get(key)<=r.tick)return;
    visited.set(key,r.tick);
    const rank=r.tick+remaining(r)*31-r.keys.size*480;
    let a=0,b=open.length;
    while(a<b){
      const m=(a+b)>>1;
      if(open[m].rank>rank)a=m+1;else b=m;
    }
    open.splice(a,0,{rank,node});
  }
  enqueue(tip);
  while(open.length&&examined<limit){
    const {node}=open.pop();
    if(node.run.won){tip=node;break;}
    if(node.run.keys.size>tip.run.keys.size||
        node.run.keys.size===tip.run.keys.size&&remaining(node.run)<remaining(tip.run))tip=node;
    examined++;
    if(examined%8===0)yield;
    const at=place(node.run);
    for(const next of [...world.neighbors[at],at]){
      const child=advance(node,next);
      if(child)enqueue(child);
    }
  }
  return report(data,tip,examined);
}
