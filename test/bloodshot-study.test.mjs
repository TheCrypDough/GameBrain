import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {movieReview} from '../src/bloodshot/movie-note.mjs';
import {studies,studyAdvice} from '../src/bloodshot/craft.mjs';
import {readSignals} from '../src/bloodshot/inspect.mjs';
import {cueNote,inspectionRange} from '../src/bloodshot/observation.mjs';
import {reportedStudy,studyFrame} from '../src/bloodshot/study.mjs';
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
    for(const role of ['editor','sound-effects-designer','playable-film-assembly-specialist','colorist','look-development-artist']){
      const pair=role==='look-development-artist'?reportedStudy('#bloodshot-g-24-2-121-4-2-3-49-50-32-33-12'):
        role==='colorist'?reportedStudy('#bloodshot-p-24-2-41-2-121-4-2-3-49-50-32'):null;
      const method=pair?.startsWith('Rendered B ')?movieReview(role):studies.get(role);
      const message=pair?'Video edit study. '+pair+' '+method.question:question(role);
      missions.consultations.ask(p,role,{id:uuid(),message,scopeId});
      assert.ok(await worker.tick());await runner.stop();
      assert.ok(await worker.tick());
      const result=missions.consultations.thread(p,role,1).messages.at(-1);
      assert.equal(result.run_state,'completed',result.last_error??result.answer);
      assert.equal(result.shared_at,null);
      if(pair)assert.ok(result.answer.includes(pair));
      else assert.match(result.answer,/Opening join f119 → f120 · Last frame f155/);
      assert.ok(result.answer.includes(method.method));
      const [system,user]=packets.at(-1);
      assert.ok(system.content.includes(method.method),role);
      assert.ok(user.content.includes(pair??'frame 127 (source frame 55'));
      assert.doesNotMatch(system.content+user.content,/anomalyco|skills\/bloodshot|\/tmp\/gb-frame-study/);
      if(live)t.diagnostic(findSpecialist(role).name+' · '+result.answer);
    }
  });

test('a local cue is an optional observation and a small brightness change or a missing onset cannot imply sync',()=>{
  const range=inspectionRange(156,24,48);
  assert.deepEqual(range,{first:36,frames:24,until:60,fps:24,mark:48});
  assert.deepEqual(inspectionRange(3,25,2),{first:0,frames:3,until:3,fps:25,mark:2});
  assert.equal(inspectionRange(10,30,10),undefined);
  const picture={frames:24,fps:24,width:320,height:180,passed:true};
  const audio={finite:true,sample_rate:48000,frames:48000,peak_dbfs:-4.7,clipped_samples:0};
  const cue={name:'mark',cue_ms:500,video_frame:12,video_ms:500,video_luma_delta:.3,audio_ms:488,audio_onset:.1,delta_ms:-12};
  const read=(changes={},other={})=>readSignals({passed:false,picture,audio,cues:[{...cue,...changes}],...other},range,320,180,true);
  assert.equal(read().observation,'48-m12');
  for(const update of [{video_luma_delta:.003},{audio_onset:0},{delta_ms:null}]){
    assert.equal(read(update).observation,undefined);
  }
  assert.deepEqual(readSignals({passed:true,picture,audio:null},range,320,180,false),{});
  assert.throws(()=>read({video_frame:0}));
  assert.throws(()=>read({audio_ms:560}));
  assert.throws(()=>read({},{audio:{...audio,frames:100}}));
  assert.throws(()=>read({},{picture:{...picture,frames:25}}));
  const hint=cueNote('127-m12',127,24);
  assert.match(hint,/12 ms earlier/);
  assert.equal(cueNote('127-p154',127,24),undefined);
  assert.equal(cueNote('138-p3',127,24),undefined);
  assert.equal(reportedStudy(frame+'-q-127-m12'),studyFrame(frame)+' '+hint);
  assert.equal(reportedStudy(frame+'-q-127-m12-q-127-p0'),undefined);
  assert.equal(reportedStudy(frame+'-q-127-m12-private'),undefined);
  for(const key of [frame+'-q-127-m12','#bloodshot-r-30-49-50-q-48-p20']){
    const text=reportedStudy(key);
    const q=question('editor').replace(studyFrame(frame),text);
    const offer=firstCheck('editor',q);
    assert.ok(offer.read(JSON.stringify({start:offer.format.properties.start.enum[0]})).answer.includes('Reported observation'));
    assert.equal(firstCheck('editor',q+' I saw something else.'),undefined);
  }
});

test('a rendered look passes only a bounded same-frame reading for an experiment',()=>{
  const hash='#bloodshot-g-24-2-121-4-2-3-49-50-32-33-12';
  const line=reportedStudy(hash);
  assert.match(line,/frame 121.*row 2, column 3.*low limit 3.3%, high 1.2%/);
  const whole=reportedStudy('#bloodshot-g-30-1-0-3-0-0-0-255-255-0-1000');
  assert.match(whole,/whole frame/);
  for(const role of ['colorist','lighting-artist','look-development-artist','cinematographer','playability-specialist','accessibility-qa-specialist']){
    for(const value of [line,whole]){
      const text='Video edit study. '+value+' '+movieReview(role).question;
      const item=firstCheck(role,text);
      const answer=item.read(JSON.stringify({start:item.format.properties.start.enum[0]})).answer;
      assert.ok(answer.includes(value));
      assert.equal(firstCheck(role,text+' Changed.'),undefined);
    }
  }
  for(const bad of [hash+'-q-121-p10',hash+'-note',hash.replace('121','0'),hash.replace('49','049'),
    hash.replace('50','256'),hash.replace('33','1001'),hash.replace('-4-2-3','-4-4-3'),hash.replace('-4-2-3','-4-0-3')])
    assert.equal(reportedStudy(bad),undefined,bad);
});

test('picture comparisons carry only canonical measurements into a fresh specialist conversation',()=>{
  const fragment='#bloodshot-p-24-1-47-2-48-4-3-2-14-178-89';
  const line=reportedStudy(fragment);
  assert.match(line,/row 3, column 2, brightness 14 → 178, mean channel change 89/);
  for(const id of ['colorist','lighting-artist','continuity-editor','cinematographer','editor','look-development-artist']){
    const question='Video edit study. '+line+' '+studies.get(id).question;
    assert.ok(firstCheck(id,question),id);
    assert.equal(firstCheck(id,question+' Additional detail.'),undefined);
    assert.equal(firstCheck(id,question.replace('178','5000')),undefined);
  }
  assert.match(reportedStudy('#bloodshot-p-30-3-151-1-0-3-4-3-0-255-255'),/row 4, column 3/);
  for(const bad of [fragment+'-q-48-p20',fragment+'-0',fragment.replace('178','256'),fragment.replace('-3-2-14','-4-2-14'),
    fragment.replace('-2-48','-5-48'),fragment.replace('-2-48','-2-47'),fragment.replace('14-','1.5-'),fragment+'-private.png'])
    assert.equal(reportedStudy(bad),undefined,bad);
});
