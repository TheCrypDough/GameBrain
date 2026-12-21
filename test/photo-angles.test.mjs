import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraBasis } from '../src/splats/renderer.mjs';
import { localFrame } from '../src/survey/passage.mjs';
import { probe,profiles } from '../src/survey/angles.mjs';
import { area,tally,average,selection,reverse,section } from '../src/survey/retakes.mjs';

const camera={east:0,north:0,height:1.63,heading:0,pitch:0,fov:72};
const point=(x,y,z,alpha=1)=>[x,y,z,alpha,...Array(12).fill(0)];
const xyz=new Float32Array(point(0,1.63,-4));
const view=(east=0,heading=0,north=0)=>({...cameraBasis({...camera,east,heading,north,up:1.63}),fx:.69,fy:1.02});

test('a source camera facing the wrong direction, looking through a nearer point or looking too far across a face offers no angle',()=>{
  const looking=probe(xyz,[[view()]]);
  assert.equal(tally(looking(camera)).single,1);
  assert.equal(tally(looking(reverse(camera))).empty,area);
  for(const v of [view(0,180),view(-3.8,40),view(0,0,5)])
    assert.equal(tally(probe(xyz,[[v]])(camera)).missing,1);
  const near=point(-.4,1.63,-2);
  const row=probe(new Float32Array([...xyz,...near]),[[view(-.8)]])(camera);
  assert.deepEqual(tally(row),{empty:area-2,missing:1,single:1,multiple:0});
  const faint=probe(new Float32Array(point(0,1.63,-2,.07)),[[view(),view(-1)]]);
  assert.equal(tally(faint(camera)).empty,area);
});

test('repeated images from one position never count twice, paired captures use only their own registered views',()=>{
  const duplicate=probe(xyz,[[view(),view(),view(.01),view(-.01)]]);
  assert.equal(tally(duplicate(camera)).single,1);
  const side=probe(xyz,[[view(),view(.5)]]);
  assert.equal(tally(side(camera)).multiple,1);
  const data=new Float32Array([...xyz,...point(1,1.63,-4)]);
  const split=probe(data,[[view(),view(.5)],[view(0,180)]],1);
  assert.deepEqual(tally(split(camera)),{empty:area-2,missing:1,single:0,multiple:1});
});

test('a moved survey rotates both the rays and the camera position',()=>{
  const original={rows:[[1,0,0],[0,1,0],[0,0,1]],origin:[0,0,0],scale:1,metric:true};
  const frame=localFrame(original,{from:[0,0],to:[2,3],turn:90});
  const report={poses:[{q:[0,1,0,0],center:[1,1.63,0],forward:[0,0,-1]}],width:1000,height:800,focal:610};
  const [v]=profiles(report,frame);
  function compare(actual,expected){assert.ok(actual.every((n,i)=>Math.abs(n-expected[i])<1e-6));}
  compare(v.eye,[2,1.63,-4]);
  compare(v.forward,[-1,0,0]);
  compare(v.right,[0,0,-1]);
  compare(v.up,[0,1,0]);
  assert.equal(v.fx,.61);assert.equal(v.fy,.7625);
});

test('the photo list keeps separate views, merges adjacent gaps and points to the weak part of the picture',()=>{
  const path=Array.from({length:48},(_,i)=>({...camera,north:i/12}));
  const good='2'.repeat(area),blank='-'.repeat(area);
  const film=path.map(()=>good),back=path.map(()=>blank);
  film[8]=film[9]='0'.repeat(4)+good.slice(4);
  assert.equal(section(film[8]),'top left');
  assert.equal(average(back),0);assert.equal(average(film),107.8);
  const picks=selection({film,back},path);
  assert.equal(picks[0].side,'back');
  assert.equal(picks[0].region,'whole view');
  assert.equal(picks[0].pose.heading,180);
  assert.equal(picks.length,3);
  assert.equal(picks[2].index,9);
  assert.ok(Math.abs(picks[0].pose.north-picks[1].pose.north)>=1.5);
});
