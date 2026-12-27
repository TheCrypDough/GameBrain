import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trace} from './runtime/rehearsal.mjs';
import {shotPaths} from './runtime/story-path.mjs';
import {decisions} from './decisions.mjs';

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const story=read('./story.json'),sets=read('./sets.json');
const {scenes,next}=story;
const sides=['left','right'];
assert.ok([2,3].includes(scenes.length)&&sets.length===scenes.length,'Keep the scene and set slots paired.');
for(const side of sides){
  const dest=next[side];
  assert.ok(dest===null||Number.isInteger(dest)&&dest>0&&dest<scenes.length,'Point to a later scene or null.');
}
for(const [i,scene] of scenes.entries()){
  assert.ok(i===0||sides.some(k=>next[k]===i),'One scene is unreachable. Review the two destinations.');
  if(sets[i])shotPaths(sets[i]);
  const {reveal,handoff,reaction,payoff}=scene;
  assert.ok([reveal,handoff,reaction,payoff].every(n=>Number.isSafeInteger(n)&&n>0)&&handoff>reveal,
    'Use whole frames. Reveal the clue before handing over control.');
  assert.ok(sides.includes(scene.film),'Set film to left or right.');
  for(const key of ['title','opening','clue','line','reminder','echo']){
    assert.ok(scene[key].trim(),'Fill in '+key+' for scene '+i);
  }
  for(const suffix of ['','Value','Later']){
    const words=sides.map(key=>scene[key+suffix].trim().toLowerCase());
    assert.ok(words.every(Boolean)&&words[0]!==words[1],'Give each choice a distinct action, state and payoff.');
  }
  for(const arm of sides)assert.ok(scene[arm+'Reply'].trim());
}
const events=[],completed=[];
const hooks=decisions(story,r=>events.push(r),r=>completed.push(r));
function play(path,sequence){
  const mode=path==='film'?'film':'play',skipped=path==='skip';
  let i=0;
  for(const branch of sequence){
    const scene=scenes[i],sample=trace(scene,path,branch);
    assert.equal(sample.branch,branch);
    assert.equal(sample.observedControl,mode==='play');
    hooks.onScene(i);
    hooks.onCue(i,{stage:'choice',mode,branch:null,skipped});
    if(!skipped)hooks.onCue(i,{stage:'reaction',mode,branch,skipped});
    hooks.onCue(i,{stage:'payoff',mode,branch,skipped});
    const destination=i===0?next[branch]:null;
    assert.deepEqual(events.splice(0),[{mode,branch,skipped,action:scene[branch],value:sample.value,later:sample.paid,index:i,destination}]);
    i=destination;
  }
  assert.equal(i,null);
  if(mode==='play'){
    hooks.onComplete(sequence.join('-'));
    assert.deepEqual(completed.pop().choices.map(c=>c.branch),sequence);
  }
  console.log(path,sequence.join(' → '));
}
const first=scenes[0].film;
play('film',next[first]===null?[first]:[first,scenes[next[first]].film]);
for(const path of ['play','skip'])for(const side of sides){
  if(next[side]===null)play(path,[side]);
  else for(const last of sides)play(path,[side,last]);
}
