import {test} from 'node:test';
import assert from 'node:assert/strict';
import {empty,addRoom,addProp,addOpening} from '../src/rooms/plan.mjs';
import {compile} from '../src/rooms/navigation.mjs';
import {stand} from '../src/survey/entry.mjs';
import {cameraBasis} from '../src/splats/renderer.mjs';
import {matchedBasis} from '../src/reconstruction/compare.mjs';

const frame={rows:[[0,0,1],[0,1,0],[-1,0,0]],origin:[1,1,2],scale:2};
const roll=.21;
const portrait={
  q:[0,Math.cos(roll/2),Math.sin(roll/2),0],
  forward:[0,0,-1],center:[2,1.65,2.5]};
const room=()=>{const p=empty();addRoom(p,[-3,-3],[3,3]);return p;};
const near=(n,m)=>assert.ok(Math.abs(n-m)<1e-6,n+' vs '+m);

test('a recovered camera is levelled in the measured frame and the photo rotates back into registration',()=>{
  const p=room(),model=compile(p),{feet,eye,turn}=stand(p,model,frame,portrait,67);
  near(eye.east,1);near(eye.north,2);near(eye.heading,270);near(eye.height,1.3);
  near(eye.pitch,0);near(eye.fov,67);near(turn,-roll);
  near(feet.height,1.63);near(feet.pitch,0);near(feet.fov,72);
  const source=matchedBasis(portrait,eye),view=cameraBasis({...eye,up:eye.height});
  const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
  const transform=v=>frame.rows.map(r=>dot(v,r));
  for(const [u,v] of [[0,0],[.23,.42],[-.35,.1],[.1,-.38]]){
    const ray=transform(source.forward.map((a,i)=>a+u*source.right[i]-v*source.up[i]));
    near(dot(ray,view.forward),1);
    near(dot(ray,view.right),u*Math.cos(turn)-v*Math.sin(turn));
    near(-dot(ray,view.up),u*Math.sin(turn)+v*Math.cos(turn));
  }
});

test('a confirmed standing position still needs a floor, body clearance, a usable heading and room for the camera',()=>{
  const p=room(),test=(v,q=p)=>stand(q,compile(q),frame,{...portrait,...v},75);
  assert.equal(test({}).issue,undefined);
  const high=test({center:[2,3,2.5]});
  assert.ok(high.feet);assert.equal(high.eye,undefined);
  for(const problem of [test({},empty()),test({center:[9,1.65,2.5]}),test({forward:[0,-1,0]})]){
    assert.ok(problem.issue);assert.ok(!problem.eye&&!problem.feet);
  }
  // The door admits a walking person. A higher lens could hit the lintel.
  const door=room();
  addOpening(door,'w1',4,'door');
  const under=test({center:[-.49,1.8,2.5]},door);
  assert.ok(under.feet&&under.eye);
  const lintel=test({center:[-.49,2.35,2.5]},door);
  assert.ok(lintel.feet&&!lintel.eye);
  addProp(p,'bench',[1,2]);
  const blocked=test({});
  assert.match(blocked.issue,/obstacle/);
  assert.ok(!blocked.eye&&!blocked.feet);
});
