import assert from 'node:assert/strict';
import test from 'node:test';
import {compileEdit,clockAt,rates} from '../src/edits/timeline.mjs';
import {findPauses,trimPause,previewRange} from '../src/edits/pauses.mjs';

const main='8659e5ed-c287-47ac-9b26-b16263ab2f67';
const w=(from,to,text)=>({from,to,text});
const words=[w(0,8,'Don’t'),w(9,24,'move.'),w(72,91,'Yet.'),w(96,115,'Run!')];
const edit=(extra={})=>compileEdit({title:'The signal',main,fps:24,from:0,to:120,format:'landscape',words,...extra});
const range=(from,to,kind='cut')=>({kind,from,to,why:'Watch the hand'});

test('a pause proposal keeps both words, the neighbouring audio and every source frame outside the gap',()=>{
  const before=edit(),[gap]=findPauses(before);
  assert.equal(findPauses(before).length,1);
  assert.deepEqual(gap,{from:24,to:72,previous:'move.',next:'Yet.'});
  const choice=trimPause(before,gap,'natural');
  assert.deepEqual([choice.from,choice.to,choice.kind],[30,66,'cut']);
  const after=edit({ranges:[choice]});
  assert.equal(after.length,84);
  assert.equal(clockAt(after,29),29);
  assert.equal(clockAt(after,30),null);
  assert.equal(clockAt(after,66),30);
  assert.deepEqual(after.kept.map(row=>row.text),words.map(row=>row.text));
  assert.deepEqual(after.risks,[]);
  assert.deepEqual(findPauses(after),[]);
  assert.equal(before.length,120);
});

test('the timing leaves whole frames on each side at every Studio recording rate',()=>{
  for(const fps of rates){
    const original=edit({fps,to:fps*4,words:[w(0,fps,'One'),w(fps*3,fps*4,'Two')]});
    const [gap]=findPauses(original);
    const length=style=>{
      const {from,to}=trimPause(original,gap,style);
      assert.ok(Number.isInteger(from)&&Number.isInteger(to));
      assert.ok(from>=fps+Math.ceil(fps/8)&&to<=fps*3-Math.ceil(fps/8));
      assert.equal(from-fps,3*fps-to);
      return to-from;
    };
    assert.ok(length('quick')>length('natural')&&length('natural')>length('roomy'));
  }
});

test('never infer silence from a missing, clipped, removed or muted phrase or across another edit',()=>{
  for(const patch of [{words:[]},{words:words.slice(0,2)},{from:12},{to:80},{micGain:0},
    {ranges:[range(25,40)]},{ranges:[range(28,30,'mute')]},{ranges:[range(9,24)]},
    {ranges:[range(10,21)]},{words:[...words.slice(0,2),w(41,60,'Stop!'),...words.slice(2)],ranges:[range(41,60)]},
    {words:[w(0,10,'Hi'),w(16,22,'there')]},{ranges:[range(72,103,'mute')]}])
    assert.deepEqual(findPauses(edit(patch)),[]);
  const [gap]=findPauses(edit());
  assert.throws(()=>trimPause(edit(),gap,'zero'));
  assert.throws(()=>trimPause(edit({from:15}),gap,'natural'));
  assert.throws(()=>trimPause(edit(),{...gap,to:74},'quick'));
  const brief=edit({words:[w(1,24,'A'),w(42,87,'B')]});
  const [short]=findPauses(brief);
  assert.throws(()=>trimPause(brief,short,'roomy'));
});

test('listening stays within the same audible stretch, limits long waits and resists forged indexes',()=>{
  const original=edit({ranges:[range(0,6),range(92,109)]});
  const [gap]=findPauses(original);
  const window=previewRange(original,gap.from);
  assert.deepEqual(window,{from:6,to:92,pause:gap});
  for(const at of [0,25,1.5,NaN,-1,'24',120])assert.throws(()=>previewRange(original,at));
  assert.deepEqual(findPauses(edit({to:720,words:[w(0,1,'A'),w(502,586,'B')]})),[]);
});

import {listenSamples,spliceSamples} from '../src/edits/listen-samples.mjs';

test('the B audition joins real stereo samples at exactly the same frames as the proposed edit',()=>{
  const {plan}=edit();
  const range={from:6,to:96},n=48000/plan.fps;
  const bytes=new Uint8Array((range.to-range.from)*n*4),view=new DataView(bytes.buffer);
  for(let i=0;i<bytes.length/4;i++){
    view.setInt16(i*4,Math.floor(i/n)*100,true);
    view.setInt16(i*4+2,-Math.floor(i/n)*100,true);
  }
  const current=listenSamples(bytes.buffer,range,plan.fps);
  assert.equal(current[0].length,n*90);
  const shorter=spliceSamples(current,range,plan.fps,{from:30,to:66});
  for(const [i,scale] of [[0,100],[1,-100]]){
    assert.equal(shorter[i].length,n*54);
    assert.equal(shorter[i][n*24-1],23*scale/32768);
    assert.equal(shorter[i][n*24],60*scale/32768);
    assert.equal(shorter[i].at(-1),current[i].at(-1));
    assert.equal(current[i][n*24],24*scale/32768);
  }
  assert.throws(()=>listenSamples(bytes.buffer.slice(0,256),range,plan.fps));
  assert.throws(()=>spliceSamples(current,range,plan.fps,{from:1,to:45}));
  assert.throws(()=>spliceSamples(current,range,plan.fps,{from:60,to:60}));
});

import {cutPeak} from '../src/edits/listen-samples.mjs';
import {pauseWords} from '../src/edits/pauses.mjs';

test('a cut hint reports the loudest sample inside the exact removal on either channel, excluding both handles',()=>{
  const channels=[new Float32Array(48000),new Float32Array(48000)];
  const window={from:6,to:30},cut={from:12,to:24};
  channels[0][11999]=1;
  channels[0][36000]=1;
  assert.equal(cutPeak(channels,window,24,cut),null);
  channels[1][12000]=-.5;
  assert.equal(cutPeak(channels,window,24,cut),-6);
  channels[0][35999]=.8;
  assert.equal(cutPeak(channels,window,24,cut),-2);
});

test('the pause label includes surrounding words on the reviewed stretch only',()=>{
  const original=edit({words:[w(0,4,'this'),w(5,10,'is'),w(10,14,'the'),w(15,24,'one.'),w(72,82,'Wait,'),w(83,91,'come'),w(109,117,'back')]});
  const window=previewRange(original,24);
  assert.deepEqual(pauseWords(original,window),['this is the one.','Wait, come']);
  assert.deepEqual(pauseWords(original,{...window,from:6}),['is the one.','Wait, come']);
});
