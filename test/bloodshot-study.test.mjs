import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {studies,studyAdvice} from '../src/bloodshot/craft.mjs';
import {studyFrame} from '../src/bloodshot/study.mjs';
import {findSpecialist,specialistConsultant} from '../src/specialist-roster.mjs';
import {roleSkill,skillAdvice} from '../src/role-skills.mjs';
import {firstCheck} from '../src/skill-first-check.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {studio} from './fixtures/scene-studio.mjs';

const frame='#bloodshot-c-24-3-120-155-127-55';
const question=id=>'Video edit study. '+studyFrame(frame)+' '+studies.get(id).question;

test('a frame handoff accepts timing only, including the first and last frame on either clock',()=>{
  assert.match(studyFrame(frame),/frame 127 \(source frame 55/);
  assert.ok(studyFrame('#bloodshot-c-30-1-0-2-0-0'));
  assert.ok(studyFrame('#bloodshot-c-24-2-1-2-2-1'));
  for(const rate of [24,25,30,48,50,60])assert.ok(studyFrame('#bloodshot-r-'+rate+'-65-66'));
  for(const input of [frame+'-note',frame+'?id=7',frame.replace('24','60'),frame.replace('127','156'),
    frame.replace('127','119'),frame.replace('55','6'),frame.replace('-3-','-1-'),
    '#bloodshot-r-60-66-66','#bloodshot-c-30-1-0-0-2-0','#bloodshot-r-24-0-0','#bloodshot-<svg>'])
    assert.equal(studyFrame(input),undefined);
});

test('a study uses only the addressed method. Skills, unrelated questions and required handoffs keep their existing behavior',()=>{
  assert.equal(studies.size,56);
  for(const key of ['title','method','question'])assert.equal(new Set([...studies.values()].map(s=>s[key])).size,studies.size);
  for(const [id,item] of studies){
    assert.ok(findSpecialist(id)&&studies.has(item.next)&&id!==item.next,id);
    assert.match(item.reference,/^https:\/\/github\.com\/anomalyco\/bloodshot\/blob\/[a-f0-9]{40}\/skills\/bloodshot\/references\/[a-z]+\.md$/);
    const q=question(id),{pin}=roleSkill(id);
    const text=skillAdvice(pin,id,true,false,q);
    assert.ok(text.includes(item.method),id);
    assert.ok(!text.includes(item.reference)&&!text.includes(item.question));
    const offer=firstCheck(id,q);
    const tests=offer.format.properties.start.enum;
    assert.equal(new Set(tests).size,2);
    const answer=offer.read(JSON.stringify({start:tests[0]})).answer;
    assert.match(answer,/Opening join f119 → f120 · Last frame f155\nPlayhead f127 · 7 frames from the shot start · Picture source f55/);
    assert.ok(tests.every(check=>answer.includes(check)));
    assert.equal(offer.read('{"start":"Replace the edit."}'),undefined);
    const fromRecording=firstCheck(id,q.replace(studyFrame(frame),studyFrame('#bloodshot-r-60-59-60')));
    assert.match(fromRecording.read(JSON.stringify({start:tests[1]})).answer,/Recording · 60 fps · Playhead f59 · Last frame f59/);
    assert.equal(firstCheck(id,q+' I have a different goal.'),undefined);
    for(const opts of [{guides:[{}]},{history:[{}]},{brief:'direction'},{decisions:[{}]},{limit:25}])
      assert.equal(firstCheck(id,q,opts),undefined);
    assert.equal(studyAdvice(id,'How do I name my Video edit study.'),undefined);
    assert.equal(studyAdvice(id,'Video edit study.'),undefined);
    assert.ok(!skillAdvice(pin,id,true,false,q,'Keep my choices').includes(item.method));
    assert.ok(!skillAdvice(pin,id,true,false,'An ordinary editing question.').includes(item.method));
  }
  assert.equal(studyAdvice('npc-writer',question('editor')),undefined);
});

test('a private study runs through the regular specialist and provider without auto-sharing or importing upstream instructions',
  {timeout:180000},async t=>{
    const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-frame-study-')));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
    const host={},packets=[],live=process.env.GAMEBRAIN_TEST_EDIT_OPENBOT;
    const {store,p,send}=await studio(t,{runner:host});
    const body=await (await send('/studio/projects/'+p+'/team?q=Bloodshot%20splash')).text();
    assert.match(body,/water-simulation-specialist#bloodshot/);
    assert.doesNotMatch(body,/cinematographer#bloodshot/);
    const model=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
      async installedDigest(){return '3'.repeat(64)},
      async complete({format}){return {complete:true,message:{role:'assistant',content:JSON.stringify({start:format.properties.start.enum[0]})}};}};
    const watched={...model,async complete(args){
      assert.deepEqual(args.format?.required,['start']);
      packets.push(args.messages);return model.complete(args);
    }};
    const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:dir,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
    const runner=createProductionRunner({openBot:{async listAgents(){return []}},
      localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
    Object.assign(host,runner);
    t.after(()=>runner.stop());
    const {missions}=store,worker=createMissionWorker({missions,runner,interval:0});
    const scopeId=missions.saveScope(p,{workspace:dir,mode:'yolo',actions:['plan'],agentIds:[specialistConsultant.id]});
    for(const role of ['editor','sound-effects-designer','playable-film-assembly-specialist']){
      const message=question(role);
      missions.consultations.ask(p,role,{id:uuid(),message,scopeId});
      assert.ok(await worker.tick());await runner.stop();
      assert.ok(await worker.tick());
      const result=missions.consultations.thread(p,role,1).messages.at(-1);
      assert.equal(result.run_state,'completed',result.last_error??result.answer);
      assert.equal(result.shared_at,null);
      assert.match(result.answer,/Opening join f119 → f120 · Last frame f155/);
      assert.ok(result.answer.includes(studies.get(role).method));
      const [system,user]=packets.at(-1);
      assert.ok(system.content.includes(studies.get(role).method),role);
      assert.ok(user.content.includes('frame 127 (source frame 55'));
      assert.doesNotMatch(system.content+user.content,/anomalyco|skills\/bloodshot|\/tmp\/gb-frame-study/);
      if(live)t.diagnostic(findSpecialist(role).name+' · '+result.answer);
    }
  });
