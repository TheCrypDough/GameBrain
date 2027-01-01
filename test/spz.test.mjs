import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync,gunzipSync,zstdCompressSync } from 'node:zlib';
import { SPZLoader } from 'three/addons/loaders/SPZLoader.js';
import { writeCovariance } from 'three/addons/utils/GaussianSplatUtils.js';
import { decodeSpz } from '../src/splats/spz.mjs';
import { drawLimit,maxCount } from '../src/splats/input.mjs';
import { spzFixture } from './fixtures/spz.mjs';

test('Studio and the pinned Three loader agree on SPZ positions, opacity, ellipsoids and directional color',async()=>{
  for(const [version,degree] of [[1,0],[2,1],[3,2],[4,0],[4,3],[4,4]]) {
    const bytes=spzFixture({version,degree,count:13007});
    const input=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length);
    const ref=await new Promise((ok,fail)=>new SPZLoader().parse(input,ok,fail));
    const capture=await decodeSpz(bytes);
    const {position,color,covariance}=ref.attributes;
    const {count,points}=capture;
    assert.equal(count,position.count);
    assert.equal(capture.degree,Math.min(degree,3));
    assert.equal(capture.directional,!!degree);
    assert.equal(capture.color?.length??0,degree?count*3*(capture.degree+1)**2:0);
    const matrix=new Float32Array(6);
    for(const i of [0,1,2,3,4095,4096,8193,count-1]) {
      const at=i*14;
      for(let k=0;k<3;k++)assert.equal(points[at+k],position.array[3*i+k]);
      for(let k=0;k<4;k++)assert.equal(Math.round(points[at+10+k]*255),color.array[4*i+k]);
      writeCovariance(matrix,0,...points.subarray(at+3,at+10));
      for(let k=0;k<6;k++)assert.ok(Math.abs(matrix[k]-covariance.array[6*i+k])<1e-6);
      for(let b=1;b<=capture.degree;b++) {
        const attr=ref.attributes['sphericalHarmonics'+b];
        const rgb=new Uint8Array(attr.array.buffer,attr.array.byteOffset+4*attr.itemSize*i,3*(2*b+1));
        const start=3*((capture.degree+1)**2*i+b*b);
        for(let k=0;k<rgb.length;k++)assert.equal(capture.color[start+k],(rgb[k]-128)/128);
      }
    }
    ref.dispose();
  }
});

test('a large scan has one repeatable sample and corrupt unsampled rotations and positions still fail',async()=>{
  const count=drawLimit*2;
  const scan=await decodeSpz(spzFixture({count,degree:0}));
  assert.equal(scan.count,count);
  assert.equal(scan.points.length,drawLimit*14);
  assert.equal(scan.points[0],-1.75);
  assert.deepEqual(scan.points,(await decodeSpz(spzFixture({version:3,degree:0,count}))).points);
  const badRotation=(_,parts)=>parts[4].fill(255,0,4);
  const badPosition=(_,parts)=>parts[0].writeUInt16LE(0x7e00,0);
  for(const [version,change] of [[1,badPosition],[4,badRotation]])
    await assert.rejects(decodeSpz(spzFixture({version,degree:0,count,change})),/SPZ/);
});

test('SPZ verifies the complete header and table before accepting vendor data, oversized counts or a missing stream',async()=>{
  const fail=data=>assert.rejects(decodeSpz(data),/SPZ/);
  for(const options of [
    {change:(_,parts)=>parts[1].fill(0)},
    {change:b=>{b[14]=2;}},{version:2,change:b=>{b[14]=8;}},
    {change:b=>b.writeUInt32LE(maxCount+1,8)},{version:3,change:b=>b.writeUInt32LE(0,8)},
    {version:2,change:b=>{b[12]=5;}},{change:b=>{b[13]=33;}},
    {version:1,change:b=>{b[15]=1;}},{version:3,change:b=>{b[4]=4;}}
  ])await assert.rejects(decodeSpz(spzFixture(options)),/SPZ|visible/);
  const bytes=spzFixture(),legacy=spzFixture({version:2});
  for(const [at,value] of [[0,1],[4,7],[15,7],[16,31],[20,128],[39,128],[42,1],[128,0]]) {
    const bad=Buffer.from(bytes);
    bad[at]=value;
    await fail(bad);
  }
  for(const b of [bytes,legacy]) {
    await fail(b.subarray(0,7));
    await fail(b.subarray(0,b.length-5));
    await fail(Buffer.concat([b,Buffer.from([13])]));
  }
  await fail(gzipSync(Buffer.concat([gunzipSync(legacy),Buffer.alloc(65000)])));
  await fail(gzipSync(gunzipSync(legacy).subarray(0,-1)));
  for(const compress of [
    part=>zstdCompressSync(Buffer.concat([part,Buffer.alloc(100000)])),
    part=>zstdCompressSync(part.subarray(0,-1)),
    part=>Buffer.concat([zstdCompressSync(part),Buffer.alloc(17)])
  ])await fail(spzFixture({compress}));
});
