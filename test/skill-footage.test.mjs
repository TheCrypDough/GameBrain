import test from 'node:test';
import assert from 'node:assert/strict';
import { cutSupply, supplyNote } from '../src/skill-cut.mjs';
import { frameRequest, footageReview, lockedEdit, availableTime, timeEdit } from '../src/skill-footage.mjs';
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

test('an unambiguous two-shot picture list spends every locked and remaining frame once',()=>{
  const examples = [
    "A 10s museum spot at 24 fps. My approved shots are a map and a locked case. Hold the map first for 96 frames. Give just the picture ranges in frames and keep them adjacent.",
    "Make a 5-second launch trailer at 25 fps. Use just a lamp and a staircase. Put the lamp last for 17 frames. Give me only the frame ranges from frame 1.",
    "Make an 8-second short at 24fps. Our clips are rain and fog. Show fog first for 32 frames. Frame ranges.",
    "Make a 6-second trailer at 48 fps. Use only a fishing net and an old ticket. Keep the fishing net first for exactly 100 frames. Show picture ranges in frames."
  ];
  const results = [
    ['Frames 0–95 · a map\nFrames 96–239 · a locked case','96','0'],
    ['Frames 1–108 · a staircase\nFrames 109–125 · a lamp','108','1'],
    ['Frames 0–31 · fog\nFrames 32–191 · rain','32','0'],
    ['Frames 0–99 · a fishing net\nFrames 100–287 · an old ticket','100','0']
  ];
  for (const [i,q] of examples.entries()) {
    const {answer,values}=frameRequest(role,q);
    assert.deepEqual([answer,values.lengths,values.start], results[i]);
    assert.equal(frameRequest('editor',q),undefined);
  }
  const q=examples[0];
  for (const extra of [q+' Add a title.', q+' It starts on 12.',q+' Actually hold the case first.',
    q.replace('24 fps','24.5 fps'),q.replace('10s','about 10s'),q.replace('10s','10s retimed'),
    q.replace('map first','gear first'), q.replace('a locked case','the map'),q.replace('96 frames','96 seconds'),
    q.replace('96 frames','0 frames'),q.replace('96 frames','240 frames'),q.replace('96 frames','241 frames'),
    q.replace('96 frames','96 frames each'),q.replace('a map and','a map or'),q.replace('a map and','a lamp, a map and'),
    q.replace('Hold','Never hold'),q.replace('just the picture ranges','a plan'),q.replace('24 fps','0 fps')]){
    assert.equal(frameRequest(role,extra),undefined,extra);
  }
});

test('a frame lock stays exact at both edges and under one-based numbering',()=>{
  for(const rate of [1,2,12,23,24,25,30,48,60,120,240])
  for(const seconds of [1,5,10,29,119,590]){
    const frames=rate*seconds;
    if(frames<2)continue;
    for(const start of [0,1])for(const n of new Set([1,Math.floor(frames/2),frames-1])){
      for(const last of [false,true]){
        const q='Make a '+seconds+'-second launch trailer at '+rate+' fps. My approved shots are a buoy and a dock. '+
          'Hold the dock '+(last?'last':'first')+' for '+n+' frames. Give only the frame ranges from frame '+start+'.';
        const split=start+(last?frames-n:n);
        const {answer,values}=frameRequest(role,q);
        assert.deepEqual(values,{seconds:String(seconds),fps:String(rate),start:String(start),lengths:String(split-start)});
        const names=last?['a buoy','a dock']:['a dock','a buoy'];
        assert.equal(answer,'Frames '+start+'–'+(split-1)+' · '+names[0]+'\nFrames '+split+'–'+(start+frames-1)+' · '+names[1]);
      }
    }
  }
});

test('a cue interval can start from the creator’s evidence, never an earlier suggestion',()=>{
  const role='editor',q='How do I check the timing of the answer?';
  const rule={title:'Reply',outcome:'accepted',direction:'Answer two frames after the clap.',rationale:'Keep the echo.'};
  const decide=opts=>footageReview(role,q,{decisions:[rule],...opts});
  const only=decide({history:[{question:'When should it sound?',reply:'The clap starts on frame 0.'}]});
  assert.ok(only.check('Start it on frame 2.'));
  assert.ok(only.check('Check frames 0 and 2.'));
  assert.ok(only.check('Frame #0 is where the clap starts.'));
  assert.ok(only.check('It should sound at frame two.'));
  assert.ok(only.check('The sound starts at 00:00:00:02.'));
  assert.equal(only.check('Listen for it two frames after the clap.'),undefined);
  assert.equal(only.check('Use a 2-frame delay. Step through one frame at a time.'),undefined);
  assert.equal(only.check('Read the waveform. Check the picture frame by frame.'),undefined);
  for(const opts of [{brief:'The clap is at frame 17.'},{history:[{question:'It hits at frame #17.'}]},
     {guides:[{text:'The clap lands on frame seventeen.'}]},{decisions:[{...rule,rationale:'Clap at frame 17.'}]}]){
    assert.equal(decide(opts).check('Aim for frame 19.'),undefined);
  }
  assert.ok(decide({decisions:[rule,{...rule,direction:'Use frame 6.',outcome:'rejected'}]}).check('Use frame 6.'));
  assert.equal(decide({decisions:[{...rule,outcome:'rejected'}]}),undefined);
  assert.equal(decide({decisions:[{...rule,direction:'Keep the door visible.'}]}),undefined);
  for(const other of ['Show a hypothetical timing example.', 'Compare the timing of two placements.',
    'What music should I use?', 'Show the sync of both versions.', 'Explain a network delay.']){
    assert.equal(footageReview(role,other,{decisions:[rule]}),undefined);
  }
});

test('on an explicit timing check the specialist picks how to measure, Studio keeps the direction',()=>{
  const rule={title:'Footfall',outcome:'accepted',direction:'Start the creak three frames after the latch moves.',rationale:'Pause.'};
  const q='Give me the approved frame count and a quick way to check the timing.';
  const review=(query=q,extra={})=>footageReview('editor',query,{decisions:[rule],...extra});
  const check=review();
  for(const method of ['markers','step']){
    const reply=check.read(JSON.stringify({method}));
    assert.ok(reply.startsWith(rule.direction));
    assert.match(reply,/waveform/);
    assert.match(reply,/picture|visible/);
    assert.match(reply,method==='markers'?/mark/i:/step/i);
  }
  assert.equal(check.read('{"method":"invent"}'),undefined);
  assert.equal(check.read('{"method":"markers","direction":"Move the picture"}'),undefined);
  for(const r of [review(q,{limit:9}),review(q,{decisions:[rule,{...rule,title:'Door'}]}),
      review('Suggest a new delay and a quick check.'),review('Explain the approved timing and how to check it in French.'),
      review('Our picture starts on frame 108. Give the approved delay and a quick check.'),
      review('Use only the waveform to check the approved delay. The clock has no picture.'),
      review('Give a way to check the approved delay without using markers.'),
      review('Give me the approved frame count and a quick way to check a different cue.')]){
    assert.equal(r?.format,undefined);
  }
});
