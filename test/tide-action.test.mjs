import assert from 'node:assert/strict';
import {test} from 'node:test';
import {tideAt} from '../src/rooms/tide-time.mjs';
import {borrowedHour as scene,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {directLocation} from '../src/story-lab/location.mjs';
import {publicScene} from '../src/story-lab/scene.mjs';
import {filmPlan,filmStamp} from '../src/story-lab/film.mjs';
import {begin,choose,skip,tick} from '../src/story-lab/rehearsal.mjs';

test('a stopped choice, skipped opening and rendered film agree about which boat returns',()=>{
  const preset=directLocation(null,null,tideMarks);
  assert.equal(preset.set.event,'ferries');
  const film=filmPlan(scene,preset),play=publicScene(scene,preset);
  assert.deepEqual(film.set,play.set);
  const before=tideAt({scene,frame:0,branch:null});
  assert.equal(before.dial,0);
  assert.equal(before.school.size,0);
  assert.ok(tideAt({scene,frame:scene.reveal,branch:null}).school.size>0);
  const ask=tick(play,begin(play,'play'),scene.handoff+4200);
  const step=state=>tideAt({scene:play,frame:state.frame,branch:state.branch});
  const waited=step(ask);
  assert.equal(waited.dial,1);
  assert.equal(waited.ferry.size,1);
  assert.equal(waited.school.size,1);
  assert.deepEqual(step(skip(play,begin(play,'play'))),waited);
  for(const [side,kept,lost] of [['left','ferry','school'],['right','school','ferry']]){
    const chosen=choose(play,ask,side);
    assert.deepEqual(step(chosen),waited);
    const end=tick(play,chosen,scene.reaction+scene.payoff-1);
    const result=step(end);
    assert.equal(result[kept].size,1);
    assert.equal(result[kept].returning,1);
    assert.equal(result[lost].size,0);
    assert.equal(result[lost].returning,0);
    assert.equal(result[lost].sparks,0);
    if(side===scene.film)assert.deepEqual(result,tideAt({scene:film,branch:side,frame:film.frames-1}));
    assert.ok(step(tick(play,chosen,Math.round(scene.reaction/2)))[lost].sparks>0);
    assert.deepEqual(step(ask),waited,'scrubbing back clears the consequence');
  }
});

test('the action is optional, strictly local to the Tide Room and part of the film receipt',()=>{
  const set=event=>directLocation(null,null,{...tideMarks,event});
  const plain=set('none');
  assert.equal('event' in plain.set,false);
  assert.notEqual(filmStamp(filmPlan(scene,plain)),filmStamp(filmPlan(scene,set('ferries'))));
  assert.throws(()=>set('other'),error=>error.status===400);
  assert.throws(()=>directLocation(null,null,{...tideMarks,source:'0b143232-e219-4095-8270-cdba95b7d821'}),error=>error.status===400);
});
