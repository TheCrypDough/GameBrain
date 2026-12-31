import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packEnvelope,soundEnvelope} from '../src/bloodshot/sound-envelope.mjs';
import {readEnvelope,findRises,timingSheet} from '../src/bloodshot/pulse.mjs';
import {previewFrames} from '../src/bloodshot/preview.mjs';

test('sound keys cover only the requested frame range and carry no input or CLI payload',async()=>{
  const range={fps:24,frames:5};
  const report={ok:true,rate:'24',start:0,end:5,capped:false,max_error:0,
    input:'/private/filename.mp4',keys:[{at:0,value:0},{at:2,value:1},{at:4,value:0}]};
  const packed=await soundEnvelope(async args=>{
    assert.deepEqual(args.slice(0,9),['project','audio-keys','review.mp4','--rate','24','--from','f0','--to','f5']);
    return report;
  },range,true);
  assert.equal(packed.length,17);
  assert.deepEqual(readEnvelope(packed,5).map(v=>Math.round(v*100)),[0,50,100,50,0]);
  for(const bad of [{rate:24},{ok:false},{end:4},{capped:true},{max_error:.5},{start:1},{keys:[]},
    {keys:[{at:0,value:-1}]},{keys:[{at:1,value:0}]},{keys:[{at:0,value:1},{at:2,value:1}]},
    {keys:[...report.keys,report.keys.at(-1)]}])assert.equal(packEnvelope({...report,...bad},range),undefined);
  assert.equal(await soundEnvelope(()=>{throw Error(report.input);},range,true),'unavailable');
  assert.equal(await soundEnvelope(null,range,false),'silent');
  assert.equal(readEnvelope(packed,6),undefined);
  assert.equal(readEnvelope(packed.slice(0,-1)+'!',5),undefined);
  const flat={...report,keys:[{at:0,value:0}],rate:'60',end:1800};
  const silence=packEnvelope(flat,{fps:60,frames:1800});
  assert.equal(silence.length,4803);
  assert.deepEqual(readEnvelope(silence,1800),Array(1800).fill(0));
  const project={rate:24,clips:[{at:0,duration:10,track:0}]};
  for(const fields of [{cues:'true'},{frameA:'1',frameB:'2'},{mark:'1'},{captions:'include'},{gradeFrame:'2'}])
    assert.throws(()=>previewFrames(project,{first:'1',until:'4',cues:'find',...fields}),/sound cues/);
});

test('sound suggestions favor distinct attacks and the timing sheet keeps the edit clock',()=>{
  const levels=Array(60).fill(0);
  levels[0]=.6;
  levels[11]=.1;
  levels[13]=.3;
  levels[40]=.09;
  assert.deepEqual(findRises(levels,24),[13,40]);
  assert.deepEqual(findRises([.2,.2,.2],30),[]);
  assert.deepEqual(findRises([0,.001,.002],30),[]);
  const sheet=timingSheet(levels,{start:85,fps:24},new Map([[40,'sound'],[36,'control']]));
  assert.deepEqual([sheet.first,sheet.until,sheet.fps],[85,145,24]);
  assert.deepEqual(sheet.cues,[{frame:121,offset:36,kind:'control'},{frame:125,offset:40,kind:'sound'}]);
});
