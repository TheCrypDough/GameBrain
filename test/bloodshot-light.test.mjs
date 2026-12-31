import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchLight,paintTrial,readTrial,shotLook} from '../src/bloodshot/shot-color.mjs';
import {colorCube} from '../src/look/grade.mjs';

test('a brightness suggestion uses middle tones and stops at a half step',()=>{
  assert.deepEqual(matchLight({a:100,b:100}),{light:0,limited:false});
  assert.deepEqual(matchLight({a:125,b:100}),{light:16,limited:false});
  assert.deepEqual(matchLight({a:125,b:40}),{light:25,limited:true});
  assert.deepEqual(matchLight({a:55,b:180}),{light:-25,limited:true});
  for(const n of [11,241,0,255,NaN,'20',undefined]){
    assert.equal(matchLight({a:n,b:60}),null);
    assert.equal(matchLight({a:60,b:n}),null);
  }
  for(const [l,w] of [[26,0],[-25.1,0],[0,-21],['0',0],[NaN,0],[0,false],[0,Infinity],[0,.5]])
    assert.throws(()=>shotLook(l,w),RangeError);
});

test('the trial grades the original, counts newly clipped pixels once and exports the same curve',()=>{
  const pixels=[0,0,1,255,250,253,250,255,80,80,80,255,128,128,128,255];
  const input=new Uint8ClampedArray(pixels),out=new Uint8ClampedArray(pixels.length);
  assert.equal(paintTrial(input,out,shotLook(0,0)),0);
  assert.deepEqual([...out],pixels);
  assert.equal(paintTrial(input,out,shotLook(25,0)),.25);
  assert.equal(out[8],113);
  assert.equal(paintTrial(input,out,shotLook(0,10)),.5);
  assert.equal(paintTrial(new Uint8ClampedArray([0,0,0,255]),new Uint8ClampedArray(4),shotLook(0,10)),0);
  assert.deepEqual([...out.slice(8,12)],[87,81,73,255]);
  assert.deepEqual([...input],pixels);
  const reading=readTrial(out.slice(8,12));
  assert.deepEqual(reading.colorB,[87,81,73]);
  assert.equal(Math.round(reading.b),82);
  const rows=colorCube(shotLook(0,10),3).trim().split('\n');
  assert.equal(rows.length,32);
  const middle=rows[5+13].split(' ').map(x=>Number(x)*255);
  for(let c=0;c<3;c++)assert.ok(Math.abs(middle[c]-out[12+c])<1);
});
