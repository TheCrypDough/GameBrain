import assert from 'node:assert/strict';
import test from 'node:test';
import { beat, shotLength, motion, clothTrack, age, rest, columns, jaw, firstBell, secondBell, endFrame, fps } from '../src/cast/gust-motion.mjs';
import { caption, offsetLabel, timing } from '../src/cast/gust-clock.mjs';
import { mix, rate, score } from '../src/cast/gust-sound.mjs';

test('the second bell belongs to the film and never steals the player turn', () => {
  const watch=timing();
  assert.equal(watch.at(5000).state,'ready');
  assert.equal(watch.play(0,'film').cue,54);
  assert.equal(watch.turn(100,true).cue,54);
  assert.equal(watch.at(2249).frame,53);
  assert.equal(watch.at(2250).frame,54);
  assert.equal(watch.at(6000).state,'ended');
  assert.equal(watch.at(7000).frame,143);
  assert.equal(watch.seek(8000,68).frame,68);
  assert.equal(watch.takes.length,0);
  assert.deepEqual([15,16,53,54,103].map(beat),[0,1,1,2,2]);
  assert.equal(caption(54,null),'Second bell · Mina waits');
  assert.equal(caption(54,54),'Second bell · Mina turns in a gust');
  assert.equal(age(108,null),0);
  assert.equal(age(108,109),0);
  assert.equal(age(108,54),54);
  assert.equal(age(143,0),rest);
  assert.equal(shotLength(null),144);
  assert.equal(shotLength(0),144);
  assert.equal(shotLength(102),174);
  assert.equal(offsetLabel(54),'On the second bell');
  assert.equal(offsetLabel(55),'1 frame after');
  assert.equal(offsetLabel(52),'2 frames before');
});

test('pausing preserves an unbounded wait and replay preserves the choice with its wardrobe', () => {
  const p=timing();
  p.play(0,'game');
  assert.equal(p.turn(0,false).cue,0);
  p.turn(2000,true);
  assert.deepEqual(p.takes,[{number:1,frame:0,secured:false}]);
  p.play(5000,'game');
  const hold=p.at(25000);
  assert.equal(hold.state,'running');
  assert.equal(hold.frame,480);
  assert.equal(hold.cue,null);
  assert.equal(p.seek(25000,0).frame,480);
  p.pause(25000);
  assert.equal(p.turn(32100,true).cue,null);
  assert.equal(p.resume(40000).frame,480);
  const late=p.turn(40250,true);
  assert.equal(late.cue,486);
  assert.equal(late.length,486+rest);
  assert.equal(p.at(43249).state,'running');
  assert.equal(p.at(43250).state,'ended');
  assert.deepEqual(p.takes[1],{number:2,frame:486,secured:true});
  const first=p.takes[0];
  assert.equal(p.play(43500,'replay',first).cue,0);
  assert.equal(p.seek(43500,68).frame,68);
  assert.equal(p.seek(43500,144).frame,68);
  assert.equal(p.resume(44000).frame,68);
  assert.equal(p.at(44500).frame,80);
  assert.equal(p.takes.length,2);
  p.play(50000,'game');
  p.turn(52250,false);
  assert.deepEqual(p.takes.map(t=>t.frame),[486,54]);
  assert.equal(p.play(53500,'replay',first).mode,'game');
});

test('hood edges can move independently while the jaw toggles stay fixed to the head', () => {
  const [pinned,loose]=[clothTrack(true),clothTrack(false)];
  assert.equal(pinned.length,73);
  assert.equal(motion(0).neck<motion(20).neck,true);
  assert.equal(motion(16).gust>motion(3).gust,true);
  assert.deepEqual(pinned[0],loose[0]);
  const sides=[jaw,jaw+columns-1].map(index=>index*3);
  for(const track of [loose,pinned]) {
    for(const positions of track) assert.ok(positions.every(Number.isFinite));
    const displacement=sides.map(i=>Math.max(...track.map(p=>Math.hypot(
      p[i]-track[0][i],p[i+1]-track[0][i+1],p[i+2]-track[0][i+2]))));
    if (track===pinned) assert.deepEqual(displacement,[0,0]);
    else {
      assert.ok(displacement.every(n=>n>.08 && n<.6));
      assert.ok(Math.abs(displacement[0]-displacement[1])>.01);
    }
  }
});

test('both bells play once in a long wait and the gust follows the recorded turn', () => {
  const {bells,sea,wind}=score();
  const sample=frame=>frame*rate/fps;
  const film=mix(),hold=mix(null,endFrame*2),late=mix(170,endFrame*2);
  assert.equal(film.length,rate*6);
  assert.equal(sea.length,bells.length);
  assert.equal(wind.length,rate*3);
  assert.ok(bells.subarray(0,sample(firstBell)).every(v=>v===0));
  for(const start of [firstBell,secondBell]){
    assert.ok(bells.subarray(sample(start),sample(start)+rate/8).some(n=>Math.abs(n)>.35));
  }
  assert.deepEqual(hold.subarray(sample(endFrame)),sea);
  assert.deepEqual(late.subarray(0,sample(170)),hold.subarray(0,sample(170)));
  assert.notDeepEqual(late.subarray(sample(170)),hold.subarray(sample(170)));
  assert.deepEqual(film.subarray(0,sample(secondBell)),hold.subarray(0,sample(secondBell)));
  for(const track of [hold,late,film]) assert.ok(track.every(n=>Math.abs(n)<1));
});
