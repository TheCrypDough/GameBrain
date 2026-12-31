import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gradePixels} from '../src/look/grade.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {regionAt,proposeExposure,improves} from '../src/look/light-repair.mjs';
import {lightMeters,lightValues,limits,proofView} from '../src/look/light-meters.mjs';
import {meterLine,meterRecord,references} from '../src/look/reference-lines.mjs';
import {guideLook,inspectionMode} from '../src/look/guide-look.mjs';
import {paletteForms} from '../src/look/palette-roles.mjs';

test('the meters count new limits once per pixel, ignoring preexisting limits and transparency',()=>{
  const a=new Uint8ClampedArray([0,0,0,255,250,1,99,255,255,255,255,255,13,21,19,0]);
  const b=new Uint8ClampedArray([0,0,0,255,255,0,255,255,255,255,255,255,0,0,0,255]);
  const raw={width:4,height:1,data:a};
  const {areas,all,peak}=lightMeters(raw,b);
  assert.equal(areas.length,4);assert.equal(peak,1);
  assert.equal(all.count,3);assert.equal(all.clipped,1);
  assert.equal(all.a.reduce((sum,n)=>sum+n),3);
  assert.equal(all.b.reduce((sum,n)=>sum+n),3);
  assert.equal(limits(a,b,4),3);
  assert.equal(lightValues(all).high,33.3);
  assert.equal(lightValues(all).low,33.3);
  assert.equal(lightValues(areas[1]).clipped,100);
  assert.equal(lightValues(areas[3]),null);
  assert.deepEqual([...proofView(a,b,'clip').slice(4,8)],[255,74,240,255]);
  assert.equal(proofView(a,b,'mono')[4],73);
  assert.equal(proofView(a,b,'change')[15],0);
  assert.strictEqual(proofView(a,b,'color'),b);
  assert.throws(()=>lightMeters(raw,b.slice(1)));
});

test('a clipping repair is a nearby trial and cannot trade a local improvement for more clipping elsewhere',()=>{
  const image={width:4,height:1,data:new Uint8ClampedArray([255,255,255,255,236,214,188,255,48,26,24,255,81,92,125,255])};
  const look=startingLook('custom');
  look.grade.light=14;look.grade.warmth=5;
  const read=grade=>lightMeters(image,gradePixels(image.data,image.width,image.height,{...look,grade}));
  const original=read(look.grade);
  assert.equal(original.areas[1].clipped,1);
  const proposed=proposeExposure(image,look,original,1);
  assert.ok(proposed.light<14&&proposed.light>=-1);
  const after=read({...look.grade,...proposed});
  assert.equal(after.areas[1].clipped,0);
  assert.ok(improves(original,after,1));
  assert.equal(look.grade.light,14);
  assert.equal(proposeExposure(image,look,after,1),null);
  assert.ok(!improves(original,original,1));
  assert.ok(!improves(original,{...after,all:{clipped:2}},1));
  assert.equal(regionAt(original,{row:1,rows:1,col:2,cols:4}),1);
  assert.equal(regionAt(original,{row:1,rows:3,col:2,cols:4}),null);
  assert.equal(regionAt(original,{row:0}),-1);
});

test('a colorist receiving a limit warning routes the creator to the clipping view',()=>{
  const packet={creatorBrief:meterLine({row:0,before:100,after:120,low:.4,high:42,light:12,warmth:2})};
  const guide=guideLook(packet,'paintLight');
  const properties={check:{}};
  guide.constrain({properties});
  assert.ok(properties.check.enum.length>=2);
  assert.ok(properties.check.enum.every(check=>inspectionMode(check)==='clip'));
});

test('odd, tiny and tall displays account for each shared position exactly once',()=>{
  for(const [width,height] of [[1,1],[7,5],[13,19],[900,517],[1,4]]){
    const data=new Uint8ClampedArray(width*height*4).fill(255);
    const after=data.slice();
    after[after.length-3]=0;
    const {areas,all,peak,cols,rows}=lightMeters({data,width,height},after);
    assert.equal(all.count,width*height);
    assert.equal(areas.reduce((sum,r)=>sum+r.count,0),all.count);
    assert.equal(peak,cols*rows-1);
    assert.equal(areas.at(-1).low,1);
    assert.equal(proofView(data,after,'clip').at(-4),44);
  }
});

test('only complete bounded readings can become a crew reference and every light check has a viewer',()=>{
  const partial={row:1,rows:3,col:3,cols:4,before:115,after:139,high:58.3,low:0,light:14,warmth:5};
  const line=meterLine(partial);
  assert.deepEqual(meterRecord(line),partial);
  assert.deepEqual(references(line),{readings:[partial],hasSubjectBrief:false});
  assert.ok(references(line+'\nA red coat.').hasSubjectBrief);
  const all={...partial,row:0,rows:0,col:0,cols:0};
  assert.deepEqual(meterRecord(meterLine(all)),all);
  for(const patch of [{row:4},{rows:8},{before:265},{after:-1},{low:103},{high:27.555},{light:-51},{warmth:78}])
    assert.equal(meterRecord(meterLine({...partial,...patch})),null);
  for(const shape of Object.keys(paletteForms)){
    const packet={creatorBrief:line},guard=guideLook(packet,shape);
    assert.deepEqual(packet.reference.readings,[partial]);
    const properties={check:{}};
    guard.constrain({properties});
    for(const check of properties.check.enum)assert.ok(['color','change','clip','mono','phone'].includes(inspectionMode(check)));
  }
  assert.equal(inspectionMode('Invent a subject.'),undefined);
});
