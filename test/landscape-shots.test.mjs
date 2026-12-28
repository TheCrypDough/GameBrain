import test from 'node:test';
import assert from 'node:assert/strict';
import {face} from '../src/landscape/traversal.mjs';
import {cameraFrames,readShots,shotData,mark} from '../src/landscape/shots.mjs';

const start={east:-12,north:0,up:3,pitch:0,heading:350,lens:24};
const end={...start,east:12,heading:10,lens:50};
const slide={start,end,frames:48,motion:'linear'};
const frame={clock:5};

test('facing a stop west of the camera produces a usable shot mark',()=>{
  const point={...start,index:0};
  face(point,{route:[{east:-51,north:0,z:2}],water:0});
  assert.equal(mark(point).heading,270);
});

test('camera cuts hit exact endpoints, take the short pan, and anticipate terrain',()=>{
  const list={frame,shots:[slide,{start,frames:24,motion:'ease'}]};
  const film=cameraFrames(list,{water:0,ground:e=>Math.abs(e)<1?11:0});
  assert.equal(film.length,72);
  assert.deepEqual(film[0].view,start);
  assert.deepEqual(film[47].view,end);
  assert.deepEqual(film[48].view,start);
  assert.equal(film[48].second,7);
  assert.equal(film[48].index,1);
  assert.ok(film[24].view.heading<1);
  assert.ok(film[24].view.lens>37&&film[24].view.lens<38);
  assert.ok(film[24].view.up>=11.65);
  assert.ok(film[16].view.up>3);
  assert.equal(film[0].lift,0);
});

test('shot lists preserve old recipes, omit excess properties and reject invalid movement or timing',()=>{
  assert.deepEqual(shotData({}),{});
  assert.deepEqual(readShots({shots:[{...slide,custom:'x',start:{...start,secret:0}}]}),[slide]);
  for(const shots of [null,{},[null],Array(5).fill(slide),Array(3).fill({...slide,frames:144}),
    ...[{start:null},{end:{...end,east:255}},{start:{...start,lens:25}},
      {frames:2},{frames:NaN},{frames:14.5},{motion:'other'}].map(change=>[{...slide,...change}])])
    assert.throws(()=>readShots({shots}),/camera shots/);
});
