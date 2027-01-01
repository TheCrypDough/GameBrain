import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {cameraTracks} from '../src/figure/camera-return.mjs';
import {coverage,readStage,shot,stageTime,timeShot} from '../src/figure/stage.mjs';
import {frameCamera} from '../src/figure/stage-blocking.mjs';
import {cameraBrief} from '../src/figure/stage-crew-store.mjs';
import {proposal} from '../src/figure/stage-options.mjs';
import {performanceExchange} from '../src/figure/film-exchange.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {stageHost} from './fixtures/stage-host.mjs';

const sample=(x=0,w=1)=>[x,2,3,0,0,0,w,45,5,3];
test('camera returns accept only bounded samples for the exact cut and produce a numeric camera view',()=>{
  const source='7'.repeat(64),plan={...coverage(false),shots:[shot('stage',3)]};
  const value={format:'gamebrain.cameras.v1',source,fps:24,shots:[[sample(),sample(1,-1),sample(2)]]};
  const read=v=>cameraTracks(v,source,plan);
  for(const patch of [{format:'other'},{source:'9'.repeat(64)},{fps:48},{note:'discard'},{shots:[]},{shots:[[sample()]]}])
    assert.throws(()=>read({...value,...patch}));
  for(const bad of [null,[],[...sample(),'label'],sample(NaN),sample(-2601),sample(0,0),sample().with(7,180),
    sample().with(8,-1),sample().with(9,11),sample().with(9,'10')]){
    const changed=structuredClone(value);
    changed.shots[0][1]=bad;
    assert.throws(()=>read(changed));
    assert.throws(()=>readStage({...plan,shots:[{...plan.shots[0],track:changed.shots[0]}]},false));
  }
  plan.shots[0].track=read(value)[0];
  const s=readStage(plan,false);
  timeShot(s.shots[0],5);
  assert.deepEqual(s.shots[0].track.map(row=>row[0]),[0,.5,1,1.5,2]);
  const camera=new T.PerspectiveCamera();
  const measured=frameCamera(T,camera,[],s,1,1280,720);
  assert.deepEqual(camera.position.toArray(),[.5,2,3]);
  assert.equal(camera.quaternion.length(),1);
  assert.equal(camera.fov,45);
  assert.deepEqual(measured,{distance:5,strength:3});
  const saved={plan:s,...stageTime(s),cast:[{data:defaultFigure}]};
  assert.match(cameraBrief(saved,0,'Stay calm'),/Blender camera/);
  assert.throws(()=>proposal(saved,0,[{control:'lens',value:65}]),/Studio camera/);
  const shorter=proposal(saved,0,[{control:'frames',value:3}]);
  assert.equal(shorter.shots[0].track.length,3);
  assert.equal(saved.plan.shots[0].track.length,5);
});

test('the editable exchange follows the new motion exactly at a cut',async()=>{
  const track=[sample(),sample(1),sample(2)];
  const plan={...coverage(false),shots:[shot('stage',3),{...shot('a',3),track}]};
  const {film}=await performanceExchange({scene:{figures:[defaultFigure],plan},assets:[]});
  assert.deepEqual(film.scenes[0].camera.slice(3),track);
  assert.notDeepEqual(film.scenes[0].camera[2],track[0]);
});

test('low rig clearance reaches the editable exchange without lifting a returned camera',async()=>{
  const track=[sample(),sample(1).with(1,.04),sample(2)];
  const plan={...coverage(false),shots:[
    {...shot('stage',12),size:'full',height:'low',lens:85,move:'in'},
    {...shot('a',3),height:'low',track}
  ]};
  const {film}=await performanceExchange({scene:{figures:[defaultFigure],plan},assets:[]});
  const samples=film.scenes[0].camera;
  assert.ok(samples.slice(0,12).every(row=>row[1]>.12));
  assert.deepEqual(samples.slice(12),track);
});

test('the longest camera edit fits a regular private save and cannot add extra metadata',async t=>{
  const {s,p,base,send}=await stageHost(t);
  const plan={...coverage(false),shots:Array.from({length:12},(_,i)=>({...shot('a',48),
    track:Array.from({length:48},(_,j)=>[123.123456+i,25.123456,-191.123456-j,.5,-.5,.5,-.5,126.123456,1874.123456,3])}))};
  const body={plan,partner:null,id:crypto.randomUUID()};
  const response=await send(base+'/film-stage',body);
  assert.equal(response.status,201,response.ok?'':await response.text());
  const {take,id}=await response.json();
  assert.equal(s.filmStage.open(p,take,id).frames,576);
  plan.shots[0].track[3].push('Secret');
  const altered=await send(base+'/film-stage',{...body,id:crypto.randomUUID()});
  assert.equal(altered.status,400);
});
