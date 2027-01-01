import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraPlan,firstWalk,preview,playerWalls } from '../src/splats/plan.mjs';
import { firstContact,onFoot } from '../src/splats/foot.mjs';

const route=walls=>cameraPlan({...firstWalk([5,2,5]),walls,stops:[-2,2].map(north=>({
  north,east:0,height:1.65,pitch:0,heading:0,fov:65,seconds:1,surface:'wood'
}))});
const solid=[[-4,0,4,0]],door=[[-4,0,-.46,0],[.46,0,4,0]];

test('player walls are optional, bounded and leave existing film frames unchanged',()=>{
  const bare=route(),walled=route(solid);
  assert.deepEqual(bare,route([]));
  assert.ok(!Object.hasOwn(bare,'walls'));
  assert.deepEqual(preview(bare),preview(walled));
  assert.deepEqual(cameraPlan(walled),walled);
  for(const value of [null,false,{},Array(41).fill(solid[0]),[[1,3]],[[0,0,1,0,'note']],
    [[1,0,1,0]],[[0,0,500.01,1]],[[0,'0',1,1]],[[Infinity,0,2,3]],[[null,0,1,2]]])
    assert.throws(()=>playerWalls(value));
  assert.equal(playerWalls(Array(40).fill(solid[0])).length,40);
  const p=preview(bare);
  assert.equal(firstContact(bare,p),null);
  assert.equal(firstContact(route(door),p),null);
  assert.deepEqual(firstContact(walled,p),{id:1,frame:10});
  assert.deepEqual(firstContact(walled,{images:[p.images[0],p.images.at(-1)]}),{id:1,frame:1});
});

test('a step from a film cannot jump a wall, can pass a doorway and leaves the exact camera alone',()=>{
  const plan=route(solid),path=preview(plan),entry=path.images[0];
  const f=onFoot(plan,entry);
  assert.throws(()=>onFoot(plan,path.images[11]),/wall/);
  assert.throws(()=>onFoot(plan,{...entry,north:501}),/500/);
  f.advance({forward:5,right:0});
  assert.ok(Math.abs(f.state.pose.north+.33)<.001);
  f.advance({forward:2,right:1});
  assert.ok(f.state.pose.north<-.329&&f.state.pose.east>.99);
  f.reset();
  assert.equal(f.state.pose.north,-2);
  const free=onFoot(route(door),entry);
  free.advance({forward:4,right:0});
  assert.ok(Math.abs(free.state.pose.north-2)<1e-6);
  free.state.pose.heading=90;
  free.advance({forward:1,right:0});
  assert.ok(Math.abs(free.state.pose.east-1)<1e-6);
  assert.deepEqual(path,preview(route()));
});

test('marking a walk proposes two to eight views and reports when interpolation shortcuts a wall',()=>{
  const plan=route([[0,-.5,0,.5]]);
  const shot={...preview(plan).images[0],east:-1,north:0};
  const trip=onFoot(plan,shot);
  assert.throws(()=>trip.draft(),/two to eight/);
  assert.throws(()=>trip.remember(),/different view/);
  trip.advance({forward:1.5,right:0});
  trip.advance({forward:0,right:2});
  trip.advance({forward:-1.5,right:0});
  trip.remember();
  assert.ok(trip.draft().hit);
  trip.undo();trip.undo();
  assert.equal(trip.views.length,1);
  trip.reset();
  for(let i=0;i<7;i++){
    trip.advance({forward:.4,right:0});
    trip.remember();
  }
  assert.throws(()=>trip.remember(),/eight/);
  const {next,hit}=trip.draft();
  assert.equal(hit,null);
  assert.equal(next.stops.length,8);
  assert.equal(preview(next).images.length,14*24);
  assert.equal(next.stops[1].height,shot.up);
  assert.equal(next.stops[1].surface,'wood');
  assert.equal(plan.stops.length,2);
});
