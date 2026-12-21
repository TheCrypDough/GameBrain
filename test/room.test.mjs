import assert from 'node:assert/strict';
import test from 'node:test';
import { layout,empty,addRoom,addOpening,addProp } from '../src/rooms/plan.mjs';
import { calibrate,ontoPlan,fromPlan,area,triangles } from '../src/rooms/geometry.mjs';
import { compile,walk,clear,inspection,follow } from '../src/rooms/navigation.mjs';
import { observatory } from '../src/rooms/practice.mjs';

const near=(a,b,e=.0001)=>assert.ok(Math.abs(a-b)<e,a+' differs from '+b);
function one(){
  const plan=empty();
  addRoom(plan,[-3,0],[3,5]);
  addOpening(plan,plan.walls[0].id,3,'door');
  plan.start={east:0,north:-2,heading:0,pitch:0};
  return plan;
}
test('an angled floor-plan overlay rescales around the chosen point. World and image coordinates round trip',()=>{
  const sheet={pin:'a',center:[2,-7],width:27,aspect:1.4,angle:33};
  const first=ontoPlan(sheet,[.2,.6]),second=ontoPlan(sheet,[.7,.6]);
  const next=calibrate(sheet,first,second,6);
  near(next.width,12);
  for(let i=0;i<2;i++)near(ontoPlan(next,[.2,.6])[i],first[i]);
  for(let i=0;i<2;i++)near(fromPlan(sheet,second)[i],[.7,.6][i]);
  const b=ontoPlan(next,[.7,.6]);
  near(Math.hypot(first[0]-b[0],first[1]-b[1]),6);
  assert.throws(()=>calibrate(sheet,first,first,6),/different/);
});
test('concave floor triangles keep the notch and exact area. Crossing edges and collapsed rooms fail',()=>{
  const shape=[[0,0],[4,0],[4,2],[2,2],[2,4],[0,4]];
  for(const points of [shape,shape.toReversed()]){
    const faces=triangles(points);
    assert.equal(faces.length,4);
    near(faces.reduce((s,t)=>s+area(t.map(i=>points[i])),0),12);
  }
  assert.throws(()=>triangles([[0,0],[2,3],[2,0],[0,2]]));
  assert.throws(()=>addRoom(empty(),[0,0],[0,1]));
});
test('the same opening admits a person in both directions. A wall, glass, a low lintel and a cupboard stop them',()=>{
  const plan=one();
  const trace=compile(layout(plan));
  const end=walk(trace,plan.start,5,0);
  near(end.north,3);
  near(walk(trace,end,-5,0).north,-2);
  for(const x of [-1.5,1.5])
    assert.ok(walk(trace,{...plan.start,east:x},8,0).north<0);
  const same=structuredClone(plan);
  same.walls[0].openings[0].height=1.5;
  assert.ok(walk(compile(layout(same)),plan.start,8,0).north<0);
  assert.match(inspection(layout(same)).issues.join(' '),/headroom/i);
  const window=structuredClone(plan);
  window.walls[0].openings[0].kind='window';
  window.walls[0].openings[0].sill=.5;
  assert.ok(walk(compile(layout(window)),plan.start,8,0).north<0);
  addProp(plan,'cabinet',[0,2]);
  assert.ok(walk(compile(layout(plan)),plan.start,6,0).north<2);
  assert.throws(()=>addOpening(plan,plan.walls[0].id,3,'door'),/overlap|apart/i);
});
test('capsule slides along a diagonal without crossing. The map and world respect the same prop rotations',()=>{
  const plan=empty();
  plan.walls=[{id:'w23',a:[-4,-4],b:[4,4],finish:'lime',height:3,thickness:.2,openings:[]}];
  const model=compile(layout(plan));
  const start={east:0,north:-3,heading:0,pitch:0};
  const end=walk(model,start,6,0);
  assert.ok(end.east>1&&end.north<end.east-.4);
  assert.ok(clear(model,end.east,end.north));
  const desk=addProp(plan,'table',[0,4]);
  desk.angle=90;
  const plus=compile(layout(plan));
  assert.equal(clear(plus,0,4+desk.width/2),false);
  assert.equal(clear(plus,desk.width/2+.29,4),true);
});
test('walking and camera marks agree, including a narrow opening and a blocked camera leg',()=>{
  const place=one();
  const a={...place.start,height:1.65,fov:72,seconds:3};
  place.stops=[a,{...a,north:3}];
  const frames=follow(layout(place));
  assert.equal(frames.length,72);
  near(frames[0].north,-2);
  near(frames.at(-1).north,3);
  assert.equal(inspection(layout(place)).issues.length,0);
  place.walls[0].openings[0].width=.4;
  assert.match(inspection(layout(place)).issues.join(' '),/narrow/i);
  place.walls[0].openings=[];
  assert.ok(inspection(layout(place)).blocked.length);
});
test('the practice building has a clear continuous walk in through a door and back to the street',()=>{
  const plan=layout(observatory());
  const report=inspection(plan);
  assert.deepEqual(report.issues,[]);
  assert.equal(report.blocked.length,0);
  assert.ok(report.doors>=2&&report.windows>=2&&report.rooms>=2);
  const model=compile(plan);
  const inside=walk(model,plan.start,9,0);
  near(inside.north,plan.start.north+9,.01);
  near(walk(model,inside,-9,0).north,plan.start.north,.01);
});

test('camera clearance and the walking path are separate. The path includes obstacles between frames',()=>{
  const p=one();
  const a={east:0,north:1.1,heading:353,pitch:0,height:1.63,fov:72,seconds:.25};
  p.stops=[a,{...a,north:4.8,heading:7}];
  const prop=addProp(p,'bench',[0,3]);
  const {issues,walkHit}=inspection(layout(p));
  assert.deepEqual(issues,[]);
  assert.equal(walkHit.id,prop.id);
  assert.ok(follow(p).every(v=>v.heading>350||v.heading<10));
  p.walls=[];
  p.stops=[{...a,east:-50,height:3.41},{...a,east:50,height:3.41}];
  assert.equal(inspection(layout(p)).blocked[0].id,p.floors[0].id);
});
test('a plan keeps stable IDs, dimensions and limits. Measured claims need a source note',()=>{
  const p=one();addRoom(p,[-3,5],[3,10]);
  assert.equal(layout(p).walls.length,7);
  for(const patch of [{basis:'measured'}, {basis:'captured'}, {stops:[{}]}, {sheet:{pin:'bad'}},
    {walls:[p.walls[0],p.walls[0]]},{floors:Array(65).fill(p.floors[0])},
    {start:{...p.start,east:Infinity}}])assert.throws(()=>layout({...p,...patch}));
  assert.equal(layout({...p,basis:'measured',source:'laser, threshold'}).basis,'measured');
});
import { meshes } from '../src/rooms/mesh.mjs';
import { tile } from '../src/rooms/surface.mjs';
import * as T from 'three';
test('three levels of detail keep real coordinates, finite mesh buffers and pickable object IDs',()=>{
  const plan=layout(observatory());
  const counts=[];
  for(const quality of ['blockout','fast','full']){
    const groups=meshes(T,plan,quality),ids=new Set();
    for(const {pos,normal,uv,color,index,spans} of groups){
      for(const values of [pos,normal,uv,color])assert.ok(values.every(Number.isFinite));
      assert.equal(pos.length,normal.length);assert.equal(pos.length,color.length);
      assert.equal(pos.length*2,uv.length*3);
      for(const s of spans){
        ids.add(s.id);
        assert.ok(index.subarray(s.first,s.first+s.count).every(v=>v>=s.begin&&v<s.begin+s.vertices));
      }
    }
    for(const item of [...plan.floors,...plan.walls,...plan.props])assert.ok(ids.has(item.id));
    counts.push(groups.reduce((sum,v)=>sum+v.index.length/3,0));
  }
  assert.ok(counts[0]<counts[1]&&counts[1]<counts[2]);
  assert.deepEqual(tile('oak',64),tile('oak',64));
  assert.notDeepEqual(tile('oak',64),tile('stone',64));
});
