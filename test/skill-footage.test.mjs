import test from 'node:test';
import assert from 'node:assert/strict';
import { cutSupply, supplyNote } from '../src/skill-cut.mjs';
import { footageReview, lockedEdit, availableTime, timeEdit } from '../src/skill-footage.mjs';
import { screenReview } from '../src/skill-screen.mjs';

const role='trailer-and-shorts-producer';
const question=(seconds,cut,a,b)=>'Review this silent vertical cut at 24 fps for '+seconds+' seconds.\nFirst shot · Door chain\nSecond shot · Empty latch\nThe second shot begins at frame '+cut+
  '. Keep the order and use only these shots. Suggest another timing and a phone test.\nUsable frames · first '+a+', second '+b+'. No repeats, holds or speed changes.';

test('the reported cut interval matches direct use of one through sixty frames on both sides',()=>{
  const total=48;
  const candidates=Array.from({length:total-1},(_,i)=>i+1);
  for(let a=1;a<=60;a++)for(let b=1;b<=60;b++){
    const fits=candidates.filter(n=>n<=a && total-n<=b);
    for(const held of candidates){
      const {nearest,missing,min,max}=cutSupply(2,held,a,b);
      assert.equal(missing,Math.max(0,total-a-b));
      if(!fits.length){
        assert.equal(nearest,null);
        continue;
      }
      assert.equal(min,fits[0]);
      assert.equal(max,fits.at(-1));
      assert.equal(nearest,fits.reduce((best,v)=>Math.abs(v-held)<Math.abs(best-held)?v:best));
    }
  }
  for(const n of ['2',12.3,0,NaN,undefined,1e6])assert.throws(()=>cutSupply(3,30,n,72),RangeError);
  assert.match(supplyNote(12,100,96,96),/Short by 96 frames \(4s\)/u);
});

test('every choice honors both shots, the shortage or the only feasible cut',()=>{
  for(const [s,n,a,b] of [[12,144,96,96],[3,35,36,36],[3,36,36,36],[2,19,19,30],[60,1439,1400,1000],[4,1,1,95]]){
    const draft=question(s,n,a,b);
    const r=screenReview(role,draft);
    const allowed=r.format.properties;
    const {max,min,missing}=cutSupply(s,n,a,b);
    if(missing){
      for(const next of allowed.next.enum){
        const answer=r.read(JSON.stringify({next}));
        assert.match(answer,/cannot fit[\s\S]*Short by 96/u);
        assert.doesNotMatch(answer,/Frames \d|Move the cut/u);
      }
    }else{
      for(const timing of allowed.timing.enum){
        const answer=r.read(JSON.stringify({timing,check:'framing'}));
        const changes=[...answer.matchAll(/^Frames (\d+)–(\d+) · (Door chain|Empty latch)/gmu)];
        assert.equal(changes.length,2);
        const at=Number(changes[1][1]);
        assert.ok(at>=min && at<=max && (at!==n || min===max));
        assert.equal(Number(changes[0][2])+1,at);
        assert.equal(Number(changes[1][2])+1,s*24);
        assert.equal(changes[0][3],'Door chain');
        assert.equal(changes[1][3],'Empty latch');
      }
      assert.equal(r.read('{"timing":"invent","check":"framing"}'),undefined);
    }
    assert.ok(!screenReview(role,draft+' Add a new image.'));
  }
  for(const n of [0,-1,1.5,1e6])assert.equal(screenReview(role,question(2,26,n,22)),undefined);
});

const triple='Using only three shots of a lens, a bulb and a switch, plan a silent 13-second trailer. I need the bulb in the middle for 2 seconds.';
const pair='Plan a silent vertical teaser for 8 seconds at 30 fps. Use just a ribbon and a kite. Keep the ribbon first and show the kite for 3 seconds.';
const gap='I have 4 seconds of cloud, 3 seconds of stone and 1 second of leaves. I need a 9-second promo. No repeats, holds or speed changes. Is that possible?';
test('the fixed image keeps its location and duration under all remaining creative choices',()=>{
  const parsed=lockedEdit(triple);
  assert.equal(parsed.held,'a bulb');
  assert.equal(parsed.at,1);
  const reviewed=footageReview(role,triple);
  for(const lead of reviewed.format.properties.lead.enum){
    for(const emphasis of reviewed.format.properties.emphasis.enum){
      const answer=reviewed.read(JSON.stringify({lead,emphasis,test:'rhythm'}));
      assert.match(answer,new RegExp('^0–\\d+s · '+lead,'u'));
      assert.match(answer,/· a bulb\n\d+–13s/u);
    }
  }
  assert.equal(reviewed.read('{"lead":"a fourth image","emphasis":"even","test":"rhythm"}'),undefined);
  for(const rate of [undefined,24,25,30,60])for(const at of [0,1,2]){
    for(const seconds of [4,7,9,13,40,60])for(const span of [1,seconds-2]){
      for(const emphasis of ['even','early','late']){
        for(const lead of ['a lens','a switch']){
          const ranges=timeEdit({...parsed,rate,seconds,span,at},lead,emphasis);
          assert.equal(ranges[at].shot,'a bulb');
          assert.equal(ranges[at].end-ranges[at].start,span*(rate??1));
          assert.equal(new Set(ranges.map(x=>x.shot)).size,3);
          assert.equal(ranges.at(-1).end,seconds*(rate??1));
          for(const [j,r] of ranges.entries()){
            assert.ok(r.end>r.start);
            assert.equal(r.start,j?ranges[j-1].end:0);
          }
        }
      }
    }
  }
  const p=footageReview(role,pair);
  assert.equal(p.omitProject,true);
  const output=p.read('{"lead":"a ribbon","emphasis":"even","test":"recognition"}');
  assert.match(output,/^Frames 0–149 · a ribbon \(150f at 30 fps\)\nFrames 150–239 · a kite \(90f at 30 fps\)/u);
  for (const changes of [{span:13},{seconds:2,span:1},{at:3},{rate:0},{rate:23.976},{held:'missing'},{shots:['a bulb','a bulb','a lens']}]){
    assert.throws(()=>timeEdit({...parsed,...changes},'a lens','early'),RangeError);
  }
});

test('a missing second remains missing across every recommendation',()=>{
  const rule=footageReview(role,gap);
  for(const proposal of rule.format.properties.proposal.enum){
    const answer=rule.read(JSON.stringify({proposal}));
    assert.match(answer,/^No\. .*8 seconds \(4 \+ 3 \+ 1\).*short by 1 second\./u);
    assert.doesNotMatch(answer,/\bYes\b/iu);
  }
  assert.deepEqual(availableTime([10,3,2],8),{total:15,wanted:8,missing:0});
  assert.throws(()=>availableTime([1,0],3),RangeError);
});

test('uncertain source names, fractions, directions and earlier context get a normal reply',()=>{
  for(const prompt of [
    pair+' Reverse them.',pair.replace('30','23.976'),pair.replace('30 fps','400 fps'),
    pair.replace('3 seconds','8 seconds'),pair.replace('3 seconds','2.5 seconds'),
    pair.replace('ribbon first','lamp first'),pair.replace('a kite','a ribbon'),
    triple.replace('three','two'),triple.replace('bulb in','stage in'),triple+' Add a speaker.',
    triple.replace('13-second','4.5-second'),gap+' Can we slow it down?',gap.replace('leaves','cloud'),
    gap.replace('9-second','8-second'),gap.replace('1 second','half a second'),gap.replace('3 seconds','2.5 seconds')
  ])assert.equal(footageReview(role,prompt),undefined,prompt);
  for (const context of [{limit:40},{guides:['guide']},{decisions:['locked']},{history:[{}]},{brief:'New details'}])
    assert.equal(footageReview(role,triple,context),undefined);
  assert.equal(footageReview('editor',triple),undefined);
});
