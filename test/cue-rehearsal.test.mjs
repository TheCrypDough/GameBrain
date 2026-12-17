import assert from 'node:assert/strict';
import test from 'node:test';
import { beat, shotLength, panelCamera, motion, clothTrack, age, rest, columns, jaw, firstBell, secondBell, endFrame, fps } from '../src/cast/gust-motion.mjs';
import { caption, offsetLabel, timing } from '../src/cast/gust-clock.mjs';
import { mix, rate, score, soundDesk } from '../src/cast/gust-sound.mjs';

test('each shot holds for the player, then dollies over 48 frames with a stable focus', () => {
  for (const size of ['wide','medium','close','detail']) {
    for (const focus of ['left','center','right']) for (const move of ['still','push','pull']) {
      const lens=(frame,cue)=>panelCamera({size,focus,move},frame,cue,16/9,.53);
      const waiting=lens(500,null);
      assert.deepEqual(lens(0,null),waiting);
      assert.deepEqual(lens(500,500),waiting);
      assert.deepEqual(lens(501,501),waiting);
      const end=lens(548,500);
      assert.deepEqual(lens(2500,500),end);
      assert.deepEqual(lens(102,54),end);
      assert.equal(Math.sign(end.z-waiting.z),move==='still'?0:move==='push'?-1:1);
      assert.equal(lens(524,500).fraction,move==='still'?0:.5);
      assert.equal(Math.sign(end.aimX-.53),focus==='left'?1:focus==='right'?-1:0);
    }
  }
});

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

test('directed tests compare a finite wait and a delayed turn without recording a player action', () => {
  const p=timing();
  p.play(0,'game');
  p.turn(1000,true);
  const saved=[{number:1,frame:24,secured:true}];
  assert.deepEqual(p.takes,saved);
  assert.equal(p.exercise(3000,null).cue,null);
  assert.equal(p.turn(3500,false).cue,null);
  assert.equal(p.at(9000).state,'ended');
  assert.equal(p.resume(10000).frame,0);
  assert.equal(p.seek(10100,100).frame,100);
  const late=p.exercise(11000,900);
  assert.equal(late.frame,900-3*fps);
  assert.equal(p.turn(14000,true).frame,900);
  assert.equal(p.at(20000).state,'ended');
  assert.equal(p.resume(21000).frame,late.frame);
  for (const frame of [1.2,-1,1000000000,NaN,undefined]) assert.equal(p.exercise(21000,frame).cue,900);
  assert.equal(p.exercise(22000,0).cue,0);
  assert.deepEqual(p.takes,saved);
  assert.equal(p.play(23000,'replay',p.takes[0]).cue,24);
  p.play(24000,'game');
  p.turn(24500,false);
  assert.deepEqual(p.takes.map(t=>t.frame),[24,12]);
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

test('stereo cues follow the clock or the actor and do not repeat during a long wait', () => {
  const starts=[];
  const levels=[];
  const context={state:'running',currentTime:6,
    createGain(){ return {connect(){}, gain:{setTargetAtTime:value=>levels.push(value)}}; },
    createBuffer(channels,length,sampleRate){
      assert.equal(sampleRate,48000);
      return {channels, duration:length/sampleRate, samples:[],copyToChannel(track,ch){this.samples[ch]=track;}};
    },
    createBufferSource(){
      return {connect(){},disconnect(){},start(at,offset){starts.push({at,offset,node:this});},stop(){this.stopped=true;}};
    },
    close(){}
  };
  const stereo = index => Array.from({length:2},(_,ch)=>new Float32Array(rate*3).fill(index+ch/100));
  const pair={placement:'signals',A:stereo(0.125),B:stereo(-0.25)};
  const desk=soundDesk(()=>assert.fail('unexpected audio fallback'),pair,()=>context);
  const cues=()=>starts.filter(({node})=>node.buffer.channels===2);
  desk.start({seconds:0,cue:secondBell});
  assert.deepEqual(cues().map(hit=>hit.at),[6+firstBell/fps,6+secondBell/fps]);
  assert.deepEqual(cues()[0].node.buffer.samples,pair.A);
  assert.equal(starts.filter(s=>s.node.loop).length,1);
  assert.ok(starts.filter(s=>s.node.loop).every(s=>s.node.buffer.channels===1));
  desk.select('B','signals');
  const earlier=starts.splice(0);
  desk.start({seconds:1,cue:null});
  assert.ok(earlier.every(event=>event.node.stopped));
  assert.equal(cues()[0].at,6);
  assert.equal(cues()[0].offset,1-firstBell/fps);
  assert.equal(cues()[1].at,6+secondBell/fps-1);
  assert.deepEqual(cues()[1].node.buffer.samples,pair.B);
  starts.length=0;
  desk.start({seconds:181,cue:null});
  assert.equal(cues().length,0);
  desk.select('A','turn');
  desk.start({seconds:181,cue:null});
  assert.equal(cues().length,0);
  desk.turn();
  assert.deepEqual(cues().map(s=>s.at),[6]);
  starts.length=0;
  desk.select('B','turn');
  desk.start({seconds:0,cue:170});
  assert.deepEqual(cues().map(s=>s.at),[6+170/fps]);
  assert.deepEqual(cues()[0].node.buffer.samples,pair.B);
  starts.length=0;
  desk.start({seconds:secondBell/fps+.4,cue:secondBell});
  assert.ok(Math.abs(cues()[0].offset-.4)<1e-6);
  assert.equal(desk.toggle(),false);
  assert.equal(desk.toggle(),true);
  const peak=track=>track.reduce((v,n)=>Math.max(v,Math.abs(n)),0);
  const {bells,sea,wind}=score();
  for (const bound of [peak(sea)+2+peak(wind),peak(sea)+peak(bells)+1]) {
    assert.ok(levels[1]>0 && levels[1]*bound<1);
  }
  desk.close();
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

test('a continuous cut passes control but never supplies a turn', () => {
  const player = timing();
  const moment = frame => 1000 + frame * 1000/24;
  player.play(moment(0),'intro');
  assert.equal(player.at(moment(53)).mode,'intro');
  assert.equal(player.at(moment(53)).cue,null);
  const cut=player.at(moment(54));
  assert.equal(cut.mode,'game');
  assert.equal(cut.cue,null);
  assert.deepEqual(cut.change,{frame:54,cause:'bell'});
  assert.equal(player.at(moment(620)).cue,null);
  assert.equal(player.takes.length,0);
  assert.equal(player.turn(moment(650), true).cue,650);
  assert.equal(player.takes.length,1);
  assert.equal(player.turn(moment(651), false).cue,650);
  assert.equal(player.takes.length,1);
  const replay=player.play(moment(800),'replay',player.takes[0]);
  assert.equal(replay.cue,650);
  assert.deepEqual(replay.change,cut.change);
  player.play(moment(900),'intro');
  const skipped=player.skip(moment(915));
  assert.deepEqual(skipped.change,{frame:15,cause:'skip'});
  assert.equal(skipped.cue,null);
  assert.equal(player.skip(moment(920)).cue,null);
  assert.equal(player.takes.length,1);
  assert.equal(player.turn(moment(920),false).cue,20);
  assert.equal(player.takes.length,2);
  const normal=player.play(moment(990),'film');
  assert.equal(normal.cue,54);
  assert.equal(normal.change,undefined);
});
