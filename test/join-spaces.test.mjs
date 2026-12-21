import test from 'node:test';
import assert from 'node:assert/strict';
import {court,doors,joinSpaces,bringPoint} from '../src/rooms/join.mjs';
import {layout,addOpening,addRoom,addProp,addWall,empty} from '../src/rooms/plan.mjs';
import {bearing,range,local,contains} from '../src/rooms/geometry.mjs';
import {inspection,follow,walk,compile} from '../src/rooms/navigation.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {exportPlan} from '../src/rooms/transfer.mjs';

function options(a,b,changes={}){
  const [from]=doors(a),[to]=doors(b);
  return {a:from.id,b:to.id,sideA:from.side,sideB:to.side,intoA:true,depthA:2.6,depthB:4.4,...changes};
}

test('the new courtyard and Tide Room share one door and have an unbroken game and film route',()=>{
  const a=observatory(),b=court();
  const prior=structuredClone({a,b});
  const paired=joinSpaces(a,b,options(a,b));
  assert.deepEqual({a,b},prior);
  const {plan,frame,review}=paired;
  assert.equal(frame.turn,90);
  assert.equal(range(bringPoint(frame,doors(b)[0].center),doors(a)[0].center),0);
  assert.equal(plan.walls.length,a.walls.length+b.walls.length-1);
  assert.equal(plan.props.length,a.props.length+b.props.length);
  assert.equal(plan.floors.length,a.floors.length+b.floors.length);
  assert.equal(doors(plan).length,3);
  assert.equal(plan.basis,'inferred');
  assert.ok(plan.start.north<0);
  const trail=follow(plan);
  assert.equal(trail.length,144);
  assert.ok(Math.abs(trail.at(-1).north-2.6)<1e-8);
  assert.equal(review.pass,true);
  assert.equal(inspection(plan).walkHit,null);
  assert.deepEqual(inspection(plan).issues,[]);
  const model=compile(plan);
  let pose=plan.start;
  for(let i=0;i<140;i++)pose=walk(model,pose,.05,0);
  assert.ok(range([pose.east,pose.north],[0,2.6])<1e-6);
  const reverse=joinSpaces(a,b,options(a,b,{intoA:false}));
  assert.ok(reverse.plan.start.north>0);
  assert.ok(follow(reverse.plan).at(-1).north<0);
  assert.equal(reverse.review.pass,true);
});

test('a rotated doorway preserves scale, facing, the opening limits and transformed furniture',()=>{
  const a=empty(),b=empty();
  const w=addWall(a,[4,1],[8,5]);
  addOpening(a,w.id,2,'door');
  const end=local(w,2);
  addProp(a,'plant',local(w,1,2));
  addRoom(b,[-5,-3],[4,1]);
  const entry=addOpening(b,'w1',4,'door');entry.width=1.17;entry.height=2.31;
  const s=addProp(b,'sofa',[2,-1]);s.angle=36;
  const {plan,frame,review}=joinSpaces(a,b,options(a,b,{sideA:1,sideB:1,depthA:1,depthB:1}));
  assert.ok(review.pass);
  assert.ok(range(bringPoint(frame,[-1,-3]),end)<1e-6);
  assert.ok(Math.abs(frame.turn+135)<1e-6);
  const furniture=plan.props.find(v=>v.kind==='sofa');
  assert.equal(furniture.angle,-99);
  assert.ok(range(furniture.at,bringPoint(frame,s.at))<1e-6);
  assert.ok(Math.abs(range(end,furniture.at)-range([-1,-3],s.at))<1e-6);
  assert.ok(contains(plan.floors[0].points,...furniture.at));
  const [door]=doors(plan);
  assert.equal(door.width,1.17);assert.equal(door.height,2.31);
  assert.equal(door.angle,bearing(w.a,w.b));
  assert.equal(plan.walls.length,6);
  assert.equal(plan.walls[0].id,w.id);
});

test('do not slide furniture out of a blocked approach or silently adjust a mismatched entrance',()=>{
  const a=observatory(),b=court();
  addProp(a,'table',[0,1.65]);
  const blocked=joinSpaces(a,b,options(a,b));
  assert.equal(blocked.review.pass,false);
  assert.ok(blocked.review.walkHit);
  const w=b.walls.find(w=>w.openings.some(o=>o.id===doors(b)[0].id));
  w.openings[0].width=1;
  assert.throws(()=>joinSpaces(a,b,options(a,b)),/width/i);
  const c=court();
  assert.throws(()=>joinSpaces(a,c,options(a,c,{a:'missing'})),/door/i);
  assert.throws(()=>joinSpaces(a,c,options(a,c,{sideA:NaN})));
  assert.throws(()=>joinSpaces(a,c,options(a,c,{depthB:Infinity})));
});

test('a court joining an intermediate doorway reports omitted geometry and strips donor identity',()=>{
  const a=observatory(),b=court();
  a.source='Keep this measurement';
  b.name='Private donor';b.source='Sensitive details';b.props[0].id='internal-secret';
  Object.assign(b.walls[1].openings[0],{width:2.7,height:2.9});
  const next=joinSpaces(a,b,options(a,b,{a:'o5',sideA:1}));
  assert.ok(next.review.omittedA>0);
  assert.equal(next.plan.props.some(v=>v.kind==='model'),false);
  assert.equal(a.props.some(v=>v.kind==='model'),true);
  assert.doesNotMatch(JSON.stringify(next.plan),/Private donor|Sensitive details|internal-secret/);
  assert.deepEqual(layout(next.plan),next.plan);
  assert.equal(next.plan.source,a.source);
  assert.equal(next.plan.basis,'inferred');
  assert.equal(exportPlan(next.plan).source,'');
});

test('a crossing floor is clipped once, without shrinking objects or deleting a partly cut door',()=>{
  const a=observatory(),b=court(),v=b.floors[0];
  v.points[1][0]=1;v.points[2][0]=1;
  const wall=addWall(b,[-2,-2.7],[2,-2.7]);
  const joined=joinSpaces(a,b,options(a,b));
  assert.equal(joined.review.clipped,2);
  assert.ok(joined.added.floors[0].points.every(p=>p[1]<1e-6));
  addOpening(b,wall.id,2,'door');
  assert.throws(()=>joinSpaces(a,b,options(a,b)),/split a door/);
  const c=court();
  addProp(c,'table',[.2,3]);
  assert.throws(()=>joinSpaces(a,c,options(a,c)),/straddles/);
});

test('rotate multiple times without reflecting the room or moving a retained prop',()=>{
  for(const turn of [-172,-76,-22,1,37,61,89,173]){
    const a=empty(),b=court();
    const at=angle=>[Math.cos(angle*Math.PI/180)*4,Math.sin(angle*Math.PI/180)*4];
    const w=addWall(a,at(turn+180),at(turn));
    Object.assign(addOpening(a,w.id,4,'door'),{width:2,height:2.75});
    addProp(a,'plant',local(w,1,1));
    const {plan,frame,review}=joinSpaces(a,b,options(a,b,{sideA:1}));
    assert.deepEqual(a.props[0],plan.props[0]);
    assert.ok(review.pass);
    const x=bringPoint(frame,[1,0]),y=bringPoint(frame,[0,1]),o=bringPoint(frame,[0,0]);
    assert.ok(Math.abs((x[0]-o[0])*(y[1]-o[1])-(x[1]-o[1])*(y[0]-o[0])-1)<1e-6);
  }
});
