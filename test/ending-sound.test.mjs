import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cueTest} from '../src/story-lab/ending-sound.mjs';

test('a cue test uses the saved delay and the length of the first shot in the filmed ending',()=>{
  const original={board:'board',version:'rehearsal',frames:[10,24,48]};
  const latest={id:'approved',cueDelay:'0.200',replies:[{proposals:{options:[{title:'Place at F9'}]}}]};
  const event={original,latest,noteId:'saved',cut:{frame:157},side:'A',id:'take'};
  const choice={picture:{clip:'source',sound:true},effect:{id:'effect',at:3,level:5}};
  const tools={filmPrinter:{ready:true,chapter:true},libraryFiles:{},
    store:{chapterReels:{verified(p,id,version){
      assert.deepEqual([p,id,version],['project','board','rehearsal']);
      return {job:{choices:[choice]}};
    },effects:()=>[{version_id:'effect'}]}}};
  const plan=cueTest('project',tools,event);
  assert.equal(plan.at,5);
  assert.equal(plan.selected,'effect');
  assert.equal(plan.clip,true);
  assert.equal(plan.fields.mission,'approved');
  assert.equal(plan.fields.feedback,'saved');
  assert.equal(choice.effect.level,5);
  for(const delay of ['0.001','0.408','0.500','3600.000']){
    const check=cueTest('project',tools,{...event,latest:{...latest,cueDelay:delay}});
    assert.match(check.reason,/F0 to F9/);
    assert.equal(check.action,undefined);
  }
  for(const delay of ['0.000','1.1','0.200oops','3600.001',false])
    assert.equal(cueTest('project',tools,{...event,latest:{...latest,cueDelay:delay}}),undefined);
  for(const extra of [{original:null},{latest:null},{latest:{...latest,replies:[{answer:'Try 0.200'}]}}])
    assert.equal(cueTest('project',tools,{...event,...extra}),undefined);
  assert.match(cueTest('project',{...tools,filmPrinter:null},event).reason,/rendering/);
  tools.store.chapterReels.effects=()=>[];
  assert.match(cueTest('project',tools,event).reason,/WAV or MP3/);
});
