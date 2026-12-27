import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trace} from './runtime/rehearsal.mjs';
import {shotPaths} from './runtime/story-path.mjs';
import {connectStory} from './game.mjs';

const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const scene=read('./scene.json');
shotPaths(read('./set.json'));
const {reveal,handoff,reaction,payoff}=scene;
assert.ok([reveal,handoff,reaction,payoff].every(n=>Number.isSafeInteger(n)&&n>0)&&handoff>reveal,
  'Use positive whole frame counts. Show the clue before the choice.');
assert.ok(['left','right'].includes(scene.film),'Set film to left or right.');
for(const suffix of ['','Later','Value']){
  const words=['left','right'].map(key=>scene[key+suffix].trim().toLowerCase());
  assert.ok(words.every(Boolean)&&words[0]!==words[1],'Give each path its own action, consequence and world state.');
}

const outcomes=[];
const cue=connectStory(scene,result=>outcomes.push(result));
function rehearse(path,branch){
  const mode=path==='film'?'film':'play',skipped=path==='skip';
  const run=trace(scene,path,branch);
  assert.equal(run.branch,branch);
  assert.equal(run.observedControl,mode==='play');
  assert.equal(run.paid,scene[branch+'Later']);
  cue({stage:'opening',mode,branch:null,skipped:false});
  if(mode==='play')cue({stage:'choice',mode,branch:null,skipped});
  assert.equal(outcomes.length,0);
  if(!skipped)cue({stage:'reaction',mode,branch,skipped});
  cue({stage:'payoff',mode,branch,skipped});
  assert.deepEqual(outcomes.splice(0),[{mode,branch,skipped,action:scene[branch],value:run.value,later:run.paid}]);
  console.log(path,scene[branch],run.paid);
}
rehearse('film',scene.film);
for(const path of ['play','skip'])for(const branch of ['left','right'])rehearse(path,branch);
