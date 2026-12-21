import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fit,registration,project,intersect,line,placeSplats,onGround } from '../src/survey/frame.mjs';
import { measure } from '../src/survey/draft.mjs';
import { inspection,compile,walk } from '../src/rooms/navigation.mjs';
import { empty,layout } from '../src/rooms/plan.mjs';

const poses=Array.from({length:6},(_,i)=>({index:i,q:[0,1,0,0],center:[i-2,1.6,0],forward:[0,0,-1]}));
const record={capture:randomUUID(),digest:'1'.repeat(64),pinned:true,kind:'draft',options:{baseline:null},
  report:{poses,width:256,height:192,focal:128,fov:90},view:{selected:poses.map(p=>p.index)}};
const {report}=record;
function mark(x,y,z,index){
  return {index,u:.5-(x-poses[index].center[0])/z/2,v:.5+(y-1.6)/z*2/3};
}
const pair=(x,y,z)=>[mark(x,y,z,1),mark(x,y,z,3)];
const data={capture:record.capture,digest:record.digest,span:4,area:'path',
  pairs:[pair(-1,0,-4),pair(1,0,-4),pair(-1,0,-7)]};
const near=(x,y,epsilon=1e-6)=>assert.ok(Math.abs(x-y)<epsilon,x+' vs '+y);
function eq(a,b){assert.equal(a.length,b.length);a.forEach((x,i)=>near(x,b[i]));}

test('triangulate a shared floor, show a guide and check a third camera without fitting it',()=>{
  const pair=data.pairs[0],a=intersect(report,pair);
  eq(a.point,[-1,0,-4]);
  near(a.error,0);
  near(a.angle,Math.atan2(2,Math.hypot(4,1.6))*180/Math.PI);
  const b=project(report,a.point,2),v=mark(-1,0,-4,2);
  near(b.u,v.u);near(b.v,v.v);
  const l=line(report,pair[0],2);
  assert.equal(l.length,2);
  for(const xy of l)near(xy[1],v.v);
  assert.equal(project(report,[0,0,3],2),null);
  const frame=fit(record,data);
  near(frame.scale,2);near(frame.depth,6);
  eq(frame.origin,a.point);
  eq(frame.rows.flat(),[1,0,0,0,1,0,0,0,1]);
  eq(onGround(report,frame,mark(0,0,-5,2)),[2,2]);
  assert.throws(()=>onGround(report,frame,{index:2,u:.5,v:.4}));
  const sample=new Float32Array([1,1,-2,.95,1,0,0,.3,0,2,0,.41,0,0,.5,.9]);
  eq(placeSplats({data:sample,center:[1,0,1]},frame),[6,2,6,.95,2,0,0,.3,0,4,0,.41,0,0,1,.9]);
});
test('keep a consistent handedness and rotate both the cameras and Gaussian ellipsoids',()=>{
  const turned={...data,pairs:[pair(-1,0,-4),pair(-1,0,-6),pair(2,0,-4)]};
  const frame=fit(record,turned);
  eq(frame.rows.flat(),[0,0,-1,0,1,0,1,0,0]);
  eq(onGround(report,frame,mark(0,0,-5,2)),[2,-2]);
  const sample=new Float32Array([1,1,-2,.95,1,0,0,.3,0,2,0,.41,0,0,.5,.9]);
  eq(placeSplats({data:sample,center:[1,0,1]},frame),[-6,2,6,.95,0,0,2,.3,0,4,0,.41,-1,0,0,.9]);
  const {plan}=measure(record,turned);
  near(plan.start.heading,90);
  near(plan.start.east,-8);near(plan.start.north,2);
  near(plan.stops[0].height,3.2);
  assert.equal(plan.stops.length,6);
  assert.equal(plan.basis,'inferred');
  assert.deepEqual(inspection(plan).issues,[]);
  assert.equal(inspection(plan).walkHit,null);
  const atWall=walk(compile(plan),plan.start,20,0);
  near(atWall.east,4-.28-.09,1e-4);
  const justMarkers=measure(record,{...data,area:'markers',span:null});
  assert.equal(justMarkers.plan.stops.length,0);
  assert.match(justMarkers.plan.source,/preview/i);
  assert.deepEqual(inspection(justMarkers.plan).issues,[]);
});
test('require distinct registered views, real parallax and a plausible floor before a save',()=>{
  const patch=first=>({...data,pairs:[first,...data.pairs.slice(1)]});
  const [a,b]=data.pairs[0];
  for(const bad of [{pairs:[]},{pairs:[[a,b,b],...data.pairs.slice(1)]},{span:0},{span:'2'},{area:'far'},
    {digest:'BAD'},{capture:'..'},...[{u:NaN},{index:'3'},{v:-1},{index:1}].map(o=>patch([a,{...b,...o}]))])
    assert.throws(()=>registration({...data,...bad}));
  for(const r of [{kind:'coverage'},{pinned:false},{capture:randomUUID()},{digest:'3'.repeat(64)},{options:{baseline:5}}])
    assert.throws(()=>fit({...record,...r},data));
  for(const value of [patch([a,{...b,index:7}]),patch([a,{...b,u:.5}]),patch([a,{...b,u:.65}]),
     patch([a,{...b,v:.95}]),patch(pair(1,0,-4)),patch(pair(-1,0,-7)),patch(pair(1,2,-4)),
     {...data,pairs:[pair(-1,2,-4),pair(1,2,-4),pair(-1,2,-7)]}])
    assert.throws(()=>fit(record,value));
  near(fit({...record,options:{baseline:5}},{...data,span:2}).scale,1);
  assert.deepEqual(layout(empty()),empty());
  assert.deepEqual(layout({...empty(),anchor:{...data,extra:'unused'}}).anchor,data);
});

test('project a wall between two ground contacts in different images and stop the walk before the wall',()=>{
  const segment=[mark(-1.5,0,-2.75,1),mark(2,0,-2.75,3)];
  const {plan}=measure(record,{...data,edges:[segment]});
  const wall=plan.walls[4];
  assert.equal(wall.id,'w5');
  eq(wall.a,[-1,-2.5]);eq(wall.b,[6,-2.5]);
  const pose={...plan.start,east:0};
  near(walk(compile(plan),pose,20,0).north,-2.5-.37,1e-4);
  assert.equal(plan.anchor.edges.length,1);
  for(const edges of [[segment,segment],[[segment[0]]],[''],Array(33).fill(segment),
    [[segment[0],segment[0]]],[[segment[0],{index:3,u:.4,v:.5}]]])
    assert.throws(()=>measure(record,{...data,edges}));
});
