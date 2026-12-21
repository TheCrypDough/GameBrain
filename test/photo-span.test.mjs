import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSpan, solveSpan, suggestedPair, relative } from '../src/survey/span.mjs';
import { project } from '../src/survey/frame.mjs';

const positions=[[-1,1,3],[1,1,3],[3,1,3],[3,5,3],[2,1,-2]];
const report={width:720,height:480,focal:360,poses:positions.map((center,index)=>({
  q:[0,1,0,0],center,index,forward:[0,0,-1]
}))};
const calibrated={report,options:{baseline:Math.hypot(3,5),count:5}};
const estimated={report,options:{baseline:null,count:5}};
const cameras=(first,last,actual)=>({kind:'cameras',indices:[first,last],actual});
const marks=(points,actual,indices=[0,1])=>({kind:'detail',pairs:points.map(point=>indices.map(i=>project(report,point,i))),actual});
const input=(sample,reference=null,tolerance=5)=>({sample,reference,tolerance});

test('a separate camera distance can disagree even if the solve fitted its original baseline',()=>{
  const v=compareSpan(calibrated,input(cameras(0,1,1.6)));
  assert.equal(v.expected,1.6);
  assert.equal(v.estimate,2);
  assert.equal(v.pass,false);
  assert.ok(Math.abs(v.difference-.4)<1e-9);
  assert.ok(Math.abs(v.percent-25)<1e-8);
  assert.equal(compareSpan(calibrated,input(cameras(1,3,Math.sqrt(20)))).pass,true);
  assert.equal(compareSpan(calibrated,input(cameras(2,3,5),null,20)).pass,true);
  assert.equal(compareSpan(calibrated,input(cameras(2,3,5),null,19.9)).pass,false);
  const close=compareSpan(calibrated,input(cameras(0,1,2/1.05004)));
  assert.equal(close.pass,false);
  assert.equal(relative(close),'just over 5%');
  assert.notDeepEqual(suggestedPair(calibrated),[0,4]);
});

test('preview units use a user-supplied reference, preserve the solve and triangulate a vertical edge',()=>{
  const before=structuredClone(estimated);
  const edge=marks([[0,-.1,0],[0,1.1,0]],2.4);
  const v=compareSpan(estimated,input(edge,cameras(0,1,4)));
  assert.ok(Math.abs(v.estimate-2.4)<1e-8);
  assert.equal(v.pass,true);
  assert.ok(v.sample.error<1e-5&&v.sample.angle>15);
  const reference=marks([[-1,.7,0],[1,.7,0]],4);
  const c=compareSpan(estimated,input(cameras(2,3,8),reference));
  assert.ok(Math.abs(c.estimate-8)<1e-8);
  assert.equal(c.pass,true);
  assert.deepEqual(estimated,before);
});

test('reject the fitted length even when reversed, impossible rays, missing cameras and invalid tolerances',()=>{
  for(const value of [
    input(cameras(0,4,2)),input(cameras(4,0,8)),input(cameras(3,3,2)),input(cameras(4,6,1)),
    input(cameras(2,1,0)),input(cameras(0,2,2),cameras(2,0,1)),
    input(cameras(1,3,4),null,0),input(cameras(0,3,1),null,NaN),input(cameras(1,2,2),null,100),
    input({kind:'detail',actual:5,pairs:[]}),
    input({kind:'detail',actual:.5,pairs:[[{index:0,u:.1,v:.5},{index:1,u:.1,v:.5}],[]]})
  ])assert.throws(()=>compareSpan(calibrated,value));
  assert.throws(()=>compareSpan(estimated,input(cameras(0,1,1))));
  const same=marks([[0,.7,0],[1,.7,0]],1);
  const opposite=marks([[1,.7,0],[0,.7,0]],2,[1,0]);
  assert.throws(()=>compareSpan(estimated,input(same,opposite)),/different/);
  assert.throws(()=>compareSpan(estimated,input(cameras(0,1,2),cameras(1,0,2))),/different/);
  assert.throws(()=>solveSpan(report,marks([[0,0,0],[0,0,0]],2)));
});

test('the suggested pair discounts unregistered views and never repeats the end-to-end calibration',()=>{
  const partial={...calibrated,report:{...report,poses:report.poses.filter(p=>p.index!==2)}};
  const [a,b]=suggestedPair(partial);
  assert.ok(a!==b&&a!==2&&b!==2);
  assert.notDeepEqual([a,b].sort(),[0,4]);
  const original=cameras(a,b,1);
  assert.notDeepEqual(suggestedPair(estimated,original),[a,b]);
});

test('Tide Room practice accepts current and older batch titles in order, and keeps other shoots manual',async()=>{
  const {lampCheck}=await import('../src/survey/lesson.mjs');
  const {practiceRights}=await import('../src/reconstruction/practice.mjs');
  const sources=Array.from({length:24},(_,i)=>({
    credit:'GameBrain',rights:practiceRights,title:'The Tide Room · '+String(i+1).padStart(2,'0')
  }));
  const record={sources,options:{baseline:null},
    report:{width:720,height:480,poses:sources.map((_,index)=>({index}))}};
  const valid=lampCheck(record,sources);
  assert.equal(valid.sample.actual,6.4);
  assert.deepEqual(valid.reference.indices,[4,18]);
  assert.equal(lampCheck({...record,sources:sources.toReversed()},sources),null);
  const older=sources.map((s,i)=>({...s,title:'The Tide Room · '+['01–08','09–16','17–24'][Math.floor(i/8)]+' · '+(i%8+1)}));
  assert.deepEqual(lampCheck({...record,sources:older},older),valid);
  older[7].title='Another building';
  assert.equal(lampCheck({...record,sources:older},older),null);
  assert.equal(lampCheck(record,sources.with(13,null)),null);
});
