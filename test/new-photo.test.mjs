import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNewView,markFor } from '../src/reconstruction/new-view.mjs';

function sample(){
  const width=600,height=500,focal=400,fov=360*Math.atan2(width/2,focal)/Math.PI;
  const report={width,height,focal,fov,poses:[1,3,4,7,12].map((index,i)=>({index,center:[i*.7,1.5,0]})),retained:80};
  const q=[1,0,0,0],t=[-1,-1.5,0],points=Buffer.alloc(report.retained*15);
  const observations=Array.from({length:48},(_,i)=>{
    const u=(i%8+1)*width/9,v=(Math.floor(i/8)+1)*height/7;
    const z=2+i/25;
    for(const [j,x] of [z*(u-width/2)/focal+1,z*(v-height/2)/focal+1.5,z].entries())
      points.writeFloatLE(x,15*i+4*j);
    return [i,u+.25,v,i%2?[1,4]:[3,4]];
  });
  return {report,points,result:{q,t,observations}};
}

test('the extra camera is recovered from fixed points in its own coordinates and can follow a recentered model',()=>{
  const {report,points,result}=sample();
  const check=checkNewView(report,points,result);
  assert.deepEqual(check.center,[1,1.5,0]);
  assert.equal(check.features,48);
  assert.equal(check.sources,3);
  assert.ok(Math.abs(check.median-.25)<1e-4);
  assert.equal(check.cells.reduce((n,v)=>n+v),48);
  assert.ok(check.cells.every(n=>n>0));
  const mark=markFor({report,view:{center:[.5,9,2.5]}},check);
  assert.equal(mark.east,.5);
  assert.equal(mark.north,2.5);
  assert.equal(mark.height,1.5);
  assert.equal(mark.heading,180);
  assert.equal(mark.fov,report.fov);
  assert.equal(report.poses.length,5);
});

test('reject weak or inconsistent localizations instead of reporting a precise view',()=>{
  for(const damage of [
    r=>{r.q=[0,0,0,0];},r=>{r.t[1]=NaN;},r=>{r.t[2]=-200;},
    r=>{r.observations.length=19;},r=>{r.observations[10][0]=0;},
    r=>{r.observations[1][3]=[1,1];},r=>{r.observations[0][3]=[1,2];},
    r=>{r.observations[0][1]=-1;},r=>{r.observations[2][2]=510;},
    r=>{r.observations.forEach(v=>{v[3]=[1,4];});},
    r=>{r.observations.forEach(v=>{v[1]+=60;});}
  ]){
    const {report,points,result}=sample();
    damage(result);
    assert.throws(()=>checkNewView(report,points,result),/photo/);
  }
});

test('colour changes are mapped in the same twelve boxes, including uneven edges',async()=>{
  const {differences}=await import('../src/reconstruction/difference.mjs');
  const frame=()=>({width:13,height:11,data:new Uint8ClampedArray(13*11*4)});
  const a=frame(),b=frame(),heat=frame();
  a.data.fill(255);
  b.data.fill(255);
  b.data[3]=0;
  b.data.fill(0,b.data.length-4);
  const areas=differences(a,b,heat);
  assert.equal(areas.length,12);
  assert.equal(areas[0].difference,0);
  assert.equal(areas.slice(0,11).reduce((n,r)=>n+r.difference,0),0);
  assert.deepEqual(areas.at(-1),{x:9,y:7,width:4,height:4,difference:255/16});
  assert.equal(heat.data.at(-1),255);
  assert.equal(heat.data.at(-4),255);
});

test('a tiny cluster on a repeated feature cannot support an entire frame',()=>{
  const {report,points,result}=sample();
  for(const [i,record] of result.observations.entries()){
    const u=300+i%8,v=220+Math.floor(i/8);
    record[1]=u;record[2]=v;
    const z=points.readFloatLE(i*15+8);
    points.writeFloatLE(z*(u-300)/400+1,i*15);
    points.writeFloatLE(z*(v-250)/400+1.5,i*15+4);
  }
  assert.throws(()=>checkNewView(report,points,result),/photo/);
});
