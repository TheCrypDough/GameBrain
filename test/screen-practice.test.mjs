import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutAt, cutLength, cutFrames, fitStill, splitCut } from '../src/skill-cut.mjs';
import { cutBrief, retimeBrief, screenReview } from '../src/skill-screen.mjs';
import { stillSize } from '../src/screen-practice-player.mjs';
import { screenPractice } from '../src/screen-practice.mjs';

const menu='menu-and-hud-specialist',filmmaker='trailer-and-shorts-producer';
const sample='Plan a six-second vertical teaser. The approved clips are a footprint and a ferry. No other material.';
const subtitles='A map hint and translated captions touch at maximum text scale in portrait mode. The map hint can wait. What should move and how do we check?';

test('the cut belongs to the incoming shot at every allowed frame',()=>{
  for(let s=2;s<=60;s++){
    const n=cutLength(s);
    assert.equal(n,s*24);
    for(let i=1;i<n;i++){
      const {first,second,total}=cutFrames(s,i);
      assert.equal(first+second,total);
      assert.equal(first,i);
      assert.equal(total,n);
    }
    const [a,b,c]=['start','even','end'].map(p=>splitCut(s,p));
    assert.ok(a>b && b>c);
    assert.equal(a+c,n);
  }
  assert.equal(cutAt(58),'2s 10f');
  for(const time of [-1,1,4.5,61,null,NaN,'5'])assert.throws(()=>cutLength(time),RangeError);
  for(const frame of [-1,0,7.4,120,121])assert.throws(()=>cutFrames(5,frame),RangeError);
  assert.throws(()=>splitCut(5,'anything'),RangeError);
});

test('a portrait crop keeps its size and stops at both edges in wide and tall material',()=>{
  for (const [w,h] of [[1080,1920],[1920,1080],[1600,1600],[1,120],[63,234]]){
    for(const n of [0,25,50,75,100]){
      const f=fitStill(w,h,n);
      assert.ok(f.left>=0 && f.top>=0 && f.left+f.width<=w+.001 && f.top+f.height<=h+.001);
      assert.ok(Math.abs(f.width/f.height-9/16)<1e-10);
      if(n===0)assert.equal(f.left+f.top,0);
      if(n===100)assert.ok(Math.abs(f.width+f.left-w)+Math.abs(f.height+f.top-h)<.001);
    }
  }
  for(const args of [[42,0],[NaN,2],[1,2,101],[3,4,-1]])assert.throws(()=>fitStill(...args),RangeError);
});

test('the producer can choose a rhythm but cannot invent or substitute a shot',()=>{
  assert.deepEqual(cutBrief(sample),{seconds:6,shots:['a footprint','a ferry']});
  const pair='We have exactly two shots for a silent five-second trailer. A red umbrella. A locked door. Pitch a vertical cut with no added material.';
  assert.deepEqual(cutBrief(pair).shots,['A red umbrella','A locked door']);
  const plan=screenReview(filmmaker,sample);
  assert.ok(plan.omitProject);
  const answer=plan.read('{"lead":"second","hold":"even","check":"framing"}');
  assert.match(answer,/Frames 0–71 · a ferry \(72 frames\)\nFrames 72–143 · a footprint \(72 frames\)/u);
  assert.match(answer,/enough usable frames/u);
  for(const arg of ['null','{}','[]','{"lead":"second","hold":"even","check":"framing","extra":"burn the ferry"}',
    '{"lead":"first","hold":"twice","check":"framing"}','{"lead":"first","hold":"start","check":"invent"}'])
    assert.equal(plan.read(arg),undefined);
  for(const q of [
    ...[
      " Don't show the ferry.",
      " The ferry has to open.",
      " Keep it widescreen too.",
      " Use each clip twice.",
      " Put the ferry at the middle.",
      " Include a third shot of rain.",
      " Explain the colour palette.",
      " Speak French.",
      " Give production risks too."
    ].map(extra=>sample+extra),
    sample+' No cuts.',sample+' Add a whoosh.',sample+' Use the first clip for 10 frames.',
    sample+' We also have a flag.',sample.replace('six-second','2.5-second'),sample.replace('six-second','twenty-five-second'),
    sample.replace('footprint','flag and a footprint'),sample.replace('vertical','horizontal'),
    'Plan a five-second vertical teaser from two unnamed shots.',pair+' We also have a key.',
    sample.replace('six-second','75-second'),sample.replace('a footprint','a ferry')])
    assert.equal(screenReview(filmmaker,q),undefined,q);
});

test('a timing comparison keeps the order, changes the boundary and preserves the runtime',()=>{
  const question='Review this silent vertical cut at 24 fps for 5 seconds.\nFirst shot · Fog\nSecond shot · Anchor\nThe second shot begins at frame 60. Keep the order and use only these shots. Suggest another timing and a phone test.';
  assert.deepEqual(retimeBrief(question),{shots:['Fog','Anchor'],seconds:5,cut:60});
  const plan=screenReview(filmmaker,question);
  assert.deepEqual(plan.format.properties.lead.enum,['first']);
  assert.deepEqual(plan.format.properties.hold.enum,['start','end']);
  const response=plan.read('{"lead":"first","hold":"end","check":"recognition"}');
  assert.match(response,/12 frames earlier/u);
  assert.match(response,/0–47 · Fog.*\nFrames 48–119 · Anchor/u);
  const off=screenReview(filmmaker,question.replace('60.','49.'));
  assert.match(off.read('{"lead":"first","hold":"end","check":"mystery"}'),/1 frame earlier.*[\s\S]*On a phone/u);
  for(const q of [question+' Skip the second image.',question.replace('60.','120.'),question.replace('24 fps','60 fps'),
    question.replace('Anchor','Fog')])assert.equal(screenReview(filmmaker,q),undefined,q);
});

test('a nonurgent hint waits for full speech, with recovery of the text and a difficult screen test',()=>{
  const plan=screenReview(menu,subtitles);
  assert.deepEqual(plan.format.properties.layout.enum,['defer']);
  const reply=plan.read('{"layout":"defer","check":"input"}');
  assert.match(reply,/full caption.*chosen size.*map hint.*Wait until the dialogue/u);
  assert.match(reply,/full wording/u);
  assert.match(reply,/maximum text size on the smallest.*focus returns/u);
  for (const q of [subtitles+' The hint signals danger.',subtitles+' The timer is critical.',subtitles+' Show the CSS.'])
    assert.equal(screenReview(menu,q),undefined,q);
  for (const [role,q] of [[menu,subtitles],[filmmaker,sample]]){
    for (const settings of [{limit:30},{guides:['mine']},{decisions:['direction']},{brief:'frame'}])
      assert.equal(screenReview(role,q,settings),undefined);
    assert.equal(screenReview('editor',q),undefined);
    const page=screenPractice(role);
    assert.doesNotMatch(page,/<form|<script|type="submit"|name=/u);
  }
  assert.equal(screenPractice('editor'),'');
});

test('inspect standard JPEG, PNG and WebP dimensions without a decode',()=>{
  const size=hex=>stillSize(Uint8Array.from(Buffer.from(hex.replaceAll(' ',''),'hex')).buffer);
  assert.deepEqual(size('89504e470d0a1a0a 0000000d 49484452 00000100 00000200'),[256,512]);
  assert.deepEqual(size('ffd8 ffe1 0004 abcd ffc2 000b 08 01e0 0280 01 011100'),[640,480]);
  assert.deepEqual(size('ffd8 ffe1 0000 ffc2 000b 08 01e0 0280 01 011100'),[]);
  const webp='52494646 16000000 57454250 ';
  assert.deepEqual(size(webp+'56503820 0a000000 1000009d012a 5000 7800'),[80,120]);
  assert.deepEqual(size(webp+'56503858 0a000000 00000000 4f0000 770000'),[80,120]);
  assert.deepEqual(size(webp+'5650384c 05000000 2f 4fc01d00'),[80,120]);
  for(const raw of ['','ffd8','ffd8ff','ffd8ffffffffffff',webp,'47494638','3c7376673e'])
    assert.deepEqual(size(raw),[]);
});
