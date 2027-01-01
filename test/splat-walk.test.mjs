import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraPlan,firstWalk,preview,playerWalls } from '../src/splats/plan.mjs';
import { ground } from '../src/splats/grade.mjs';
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


test('a sliced survey separates a doorway, ignores single-height clutter and fits a slanted wall',async()=>{
  const {wallCandidates,doorway,lengthOf}=await import('../src/splats/survey.mjs');
  const values=[];
  const add=(x,y,n)=>values.push(x,y,-n,...Array(13).fill(0));
  for(let x=-3;x<3;x+=.045){
    for(let y=.05;y<2.1;y+=.08){
      if(Math.abs(x)>.55)add(x,y,2);
      add(2.5,y,-x);
      add(x*.83,y,-.56*x-2);
      add(x,y+3.2,-.2);
    }
    add(x,.85,0);
  }
  const scan={data:Float32Array.from(values)},base={east:0,north:0};
  const lower=wallCandidates(scan,base).choices.map(c=>c.line);
  assert.equal(lower.length,4);
  const split=lower.filter(([,n,,m])=>Math.abs(n-2)<.03&&Math.abs(m-2)<.03);
  assert.equal(split.length,2);
  assert.ok(split.every(([x,,end])=>x*end>0&&Math.min(Math.abs(x),Math.abs(end))>.5));
  assert.ok(lower.some(([x,z,a,b])=>Math.abs((b-z)/(a-x)+.56/.83)<.01));
  const high={...base,level:3.2};
  const upper=wallCandidates(scan,high,lower).choices;
  const landing=[{east:0,north:-10,x:0,y:-5,rise:3.2,width:10,landing:10,steps:0}];
  const onLanding=wallCandidates(scan,base,[],landing).choices;
  assert.equal(onLanding.length,1);
  assert.deepEqual(onLanding[0].line,upper[0].line.slice(0,4));
  assert.deepEqual(wallCandidates(scan,high,[],landing).choices,upper);
  assert.equal(upper.length,1);
  const line=upper[0].line;
  assert.equal(line[4],3.2);
  const sides=doorway(line,50,1.1);
  assert.deepEqual(sides,playerWalls(sides));
  assert.ok(Math.abs(lengthOf(line)-lengthOf(sides[0])-lengthOf(sides[1])-1.1)<.002);
  assert.equal(wallCandidates(scan,high,sides).choices.length,0);
  const scene=cameraPlan({...route(sides),stops:route().stops.map(s=>({...s,level:3.2}))});
  const view=preview(scene);
  assert.equal(firstContact(scene,view),null);
  assert.ok(firstContact({...scene,walls:[line]},view));
  assert.ok(firstContact({...scene,walls:doorway(line,85,.9)},view));
  assert.ok(doorway(line,0,.9)&&doorway(line,100,.9));
  assert.equal(doorway(line,50,2),undefined);
  assert.equal(doorway([0,0,1,0],50,.9),undefined);
  assert.equal(wallCandidates(scan,{...base,level:6.4}).choices.length,0);
});

test('two rooms at the same coordinates have separate walls, goals and silent lift travel',async()=>{
  const {insertLift,removeLift,readLevel,moveShaft}=await import('../src/splats/storeys.mjs');
  const {course,guidance,playerTake}=await import('../src/splats/trail.mjs');
  const {cameraReturn}=await import('../src/splats/plan.mjs');
  for(const bad of [false,null,2.567,1.9,-501,'2'])assert.throws(()=>readLevel(bad));
  const p=route(solid),copy=structuredClone(p);
  const up=cameraPlan(insertLift(p,0,3.2));
  assert.deepEqual(p,copy);
  assert.deepEqual(removeLift(up,0),p);
  assert.deepEqual(cameraPlan(up),up);
  assert.throws(()=>cameraPlan({...up,stops:up.stops.map((s,i)=>i===1?{...s,east:5}:s)}),/lift/);
  const shifted=structuredClone(up);
  shifted.stops[1].east=4;
  moveShaft(shifted.stops,1);
  assert.deepEqual(cameraPlan(shifted).stops.map(s=>s.east),[4,4,0]);
  const trip=course(up),{path,goals,world}=trip;
  assert.equal(path.images[0].up,1.65);
  assert.ok(Math.abs(path.images[24].up-3.25)<1e-6);
  assert.ok(Math.abs(goals[1].up-4.85)<1e-6);
  assert.ok(path.contacts.every(c=>c.frame>48));
  assert.equal(path.images[24].riding,true);
  assert.throws(()=>onFoot(up,path.images[24]),/arrive/);
  const advice=guidance(world,goals[0],goals[1]);
  assert.equal(advice.ready,false);
  assert.ok(advice.link);
  assert.throws(()=>playerTake(trip,[goals[0],goals[0],goals[2]]),/Match/);
  const walk=onFoot(up,goals[0]);
  const link=walk.lifts()[0];
  assert.ok(walk.advance({forward:5,right:0})<2);
  assert.throws(()=>walk.ride(link),/closer/);
  walk.reset();
  walk.ride(link);
  assert.equal(walk.views.length,2);
  assert.equal(guidance(world,walk.state.pose,goals[1]).ready,true);
  assert.ok(Math.abs(walk.advance({forward:4,right:0})-4)<1e-6);
  walk.remember();
  const replay=walk.draft();
  assert.equal(replay.hit,null);
  assert.deepEqual(replay.next.stops.map(m=>m.level??0),[0,3.2,3.2]);
  walk.undo();walk.undo();
  assert.equal(walk.views.length,1);
  assert.deepEqual(walk.state.pose,{...goals[0],surface:'wood'});
  const upperWall={...up,walls:[...solid,[...solid[0],3.2]]};
  assert.equal(firstContact(upperWall,preview(upperWall)).id,2);
  assert.throws(()=>course(upperWall),/wall/);
  const locked={...up,walls:[[0,-2,1,-2,3.2]]};
  assert.equal(onFoot(locked,goals[0]).lifts().length,0);
  assert.throws(()=>removeLift(locked,0),/walls/);
  const input={format:'gamebrain.scan-camera.v1',fps:24,source:'1'.repeat(64),
    frames:path.images.map(p=>[p.east,p.north,p.up,p.heading,p.pitch,p.fov])};
  const returned=cameraReturn(up,input,input.source);
  assert.ok(returned.stops.every(s=>Math.abs(s.height-1.65)<1e-6));
  assert.deepEqual(preview(returned).images,path.images);
  input.frames[24][0]=1;
  assert.throws(()=>cameraReturn(up,input,input.source),/vertical/);
  const basement=cameraPlan(insertLift(up,2,-3));
  assert.deepEqual(basement.stops.map(s=>s.level??0),[0,3.2,3.2,-3]);
  assert.ok(preview(basement).images.at(-1).up<0);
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

const flight={east:0,north:-2,x:0,y:2,rise:1.6,width:2,landing:2,steps:8};
test('scan climbs share one floor across film, free walking, reverse travel and re-marking',()=>{
  const bare=route(),plan=cameraPlan({...bare,climbs:[flight]});
  assert.deepEqual(cameraPlan({...bare,climbs:[]}),bare);
  assert.deepEqual(cameraPlan(plan),plan);
  const path=preview(plan),start=path.images[0];
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
  near(start.up,1.65);
  near(path.images.at(-1).up,3.25);
  assert.equal(path.contacts.length,8);
  assert.equal(path.rapid,true);
  const reverse=preview({...plan,stops:[...plan.stops].reverse()});
  assert.equal(reverse.contacts.length,8);
  path.images.forEach((image,i)=>near(image.up,reverse.images.at(-1-i).up));
  const trip=onFoot(plan,start);
  trip.advance({forward:2,right:0});
  near(trip.state.pose.up,2.45);
  trip.remember();
  trip.advance({forward:3,right:0});
  near(trip.state.pose.up,3.25);
  trip.remember();
  const {next}=trip.draft();
  near(next.stops[1].height,1.65);
  near(preview(next).images.at(-1).up,3.25);
  trip.advance({forward:-5,right:0});
  near(trip.state.pose.up,1.65);
  for(const p of path.images){
    const walk=onFoot(plan,p);
    walk.advance({forward:2-p.north,right:0});
    near(walk.state.pose.up,3.25);
  }
  const blocked=onFoot({...plan,walls:solid},start);
  blocked.advance({forward:4,right:0});
  assert.ok(blocked.state.pose.up>2&&blocked.state.pose.up<2.45);
  const slope={...flight,steps:0};
  near(ground([slope],0,-1.9),.04);
  assert.ok(ground([flight],0,-1.9)<.04);
  near(ground([slope],0,3.9),1.6);
  near(ground([slope],0,5.2),.8);
  near(ground([slope],2.2,3),.8);
  near(ground([slope],4,3),0);
  const turn={...slope,east:0,north:3,x:2,y:3,rise:.5};
  near(ground([{...slope,width:6},turn],2,3),2.1);
});

test('climb limits protect the player and strip unrelated fields before saving',()=>{
  const checked=climbs=>cameraPlan({...route(),climbs});
  assert.deepEqual(checked([{...flight,note:'private'}]).climbs,[flight]);
  for(const c of [null,'slope',{},[null],Array(13).fill(flight)])assert.throws(()=>checked(c));
  for(const changes of [{rise:NaN},{x:501},{north:Infinity},{east:'0'},{steps:2.1},{steps:1},
    {rise:-5},{width:.5},{rise:9},{landing:501},{landing:null},{y:-1.98},{steps:28}])
    assert.throws(()=>checked([{...flight,...changes}]));
});
