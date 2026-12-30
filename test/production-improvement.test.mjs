import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {firstOutput,formats,stages} from '../src/production/plan.mjs';
import {improvementExercise} from '../src/production/exercise.mjs';
import {improveTest} from '../src/production/improve.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {specialistMessageLimit} from '../src/specialist-conversations.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';

test('each format and milestone makes a sendable question even at the observation limit',()=>{
  for(const kind of Object.keys(formats))for(const stage of Object.keys(stages)){
    const draft=improveTest({kind},{stage,result:'incomplete',observed:'z'.repeat(600),keep:'k'.repeat(300),next:'n'.repeat(300)});
    assert.equal(draft.crew.length,3);
    assert.ok(draft.direction.length<=specialistMessageLimit,kind+' '+stage+' '+draft.direction.length);
    assert.ok(draft.direction.includes('z'.repeat(600)));
    assert.ok(!draft.question.includes('zzz'));
    for(const role of draft.crew){
      const part=reviewPart(draft,draft.direction,role);
      assert.ok(part.shared.includes('z'.repeat(600)));
      assert.equal(part.ask,draft.parts.asks[role]);
      assert.equal(reviewPart(draft,draft.question+' edited',role),undefined);
    }
  }
});

test('the structured review rejects an invented delay and keeps a supplied one',()=>{
  const exercise=improvementExercise('verify','Phone dropped control at 0:12. The fade is 12 frames.');
  assert.match(exercise.check('Wait for 5 seconds.'),/invented/);
  assert.match(exercise.check('A 2-second timeout.'),/invented/);
  assert.match(exercise.check('Skip at 0:15.'),/invented/);
  assert.equal(exercise.check('Skip at 0:12. Match the 12 frames.'),undefined);
  assert.equal(exercise.read('{"baseline":"A","retest":"A","reject":"A"}'),undefined);
});

const brief=()=>({id:uuid(),parent:null,vision:'Hidden premise',outputs:['interactive','film'].map(kind=>({
  ...firstOutput(kind),name:'Unreleased title',target:'Hidden device'
}))});
const note=()=>({id:uuid(),stage:'device',result:'revise',proof:'external',label:'Confidential receipt',where:'Hidden screening',
  observed:'After skipping the film, the player could not move.',keep:'Keep the tide sound.',next:'Try giving control back earlier.'});

test('review links match the actual observation across older posts and different plan versions',async t=>{
  const {store,p,other,send}=await studio(t);
  const saved=store.production.save(p,brief());
  const [row,second]=saved.outputs,first=note();
  store.production.record(p,row.id,first);
  const subject='improve.'+first.id;
  assert.throws(()=>studioWorkReview(store,other,subject),{status:404});
  const frame=studioWorkReview(store,p,subject);
  for(const prompt of [frame.question,frame.direction])assert.doesNotMatch(prompt,/Hidden|Confidential|Unreleased/);
  assert.doesNotMatch(frame.question,/tide sound|control back/);
  assert.ok(frame.direction.includes(first.observed));
  const post=body=>store.postBrief(p,{id:uuid(),brief:body},undefined,undefined,{studioWork:subject});
  const before=post('Older request <script>bad()</script>');
  post('More recent request');
  const here='/studio/projects/'+p+frame.link.split('#')[0];
  const prior=here+'?discussion=brief.'+before;
  assert.match(await (await send(here)).text(),/More recent request/);
  const html=await (await send(prior)).text();
  assert.match(html,/Older request/);
  assert.doesNotMatch(html,/More recent request|<script>bad/);
  assert.equal((await send(prior.replace(row.id,second.id))).status,404);
  assert.equal((await send(prior,undefined,false)).status,303);
  assert.equal((await send(prior+'&discussion=bad')).status,400);
  const newer=store.production.save(p,{...brief(),parent:saved.id});
  assert.equal((await send(prior.replace(saved.id,newer.id).replace(row.id,newer.outputs[0].id))).status,404);
  assert.match(await (await send(prior)).text(),/Older request/);
});

test('a creator shares only the observed behavior with three specialists and reopens their responses',async t=>{
  const runner={},packets=[];
  const {store,p,send}=await studio(t,{runner});
  const root=await mkdtemp(join(tmpdir(),'gb-improvements-'));
  const live=process.env.GAMEBRAIN_TEST_IMPROVEMENT_OPENBOT;
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      const answer=format.properties.focus?{focus:'controls'}:Object.fromEntries(format.required.map(key=>[key,key+' · Replay the skip. <script>bad()</script>']));
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answer)}};
    }
  };
  const watched={...model,async complete(args){
    packets.push(args.messages[1].content);
    return model.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:root,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions,production}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(root,{recursive:true,force:true,maxRetries:3});});
  const scope=missions.saveScope(p,{workspace:await realpath(root),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const saved=production.save(p,brief()),row=saved.outputs[0],test=note();
  production.record(p,row.id,test);
  production.record(p,row.id,{...note(),id:uuid(),observed:'A later report.'});
  const subject='improve.'+test.id,review=studioWorkReview(store,p,subject);
  const rootPath='/studio/projects/'+p;
  const canvas=await send(rootPath+'/canvas?studioWork='+subject);
  assert.equal(canvas.status,200);
  assert.match(await canvas.text(),/Include my observations/);
  assert.equal(missions.list(p,1).length,0);
  const fields={id:uuid(),scopeId:scope,studioWork:subject,brief:review.direction,askTeam:'yes',
    ...Object.fromEntries(review.crew.map(role=>['role-'+role,'yes']))};
  const result=await send(rootPath+'/canvas',fields);
  assert.equal(result.status,303,result.status!==303?(await result.text()).slice(-500):'');
  const mission=result.headers.get('location').split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(3).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  if(live)assert.ok(packets.length>=3&&packets.length<=6);
  else assert.equal(packets.length,3);
  for(const msg of packets){
    assert.match(msg,/Keep the tide sound/);
    assert.doesNotMatch(msg,/Hidden|Confidential|Unreleased|Private book|Secret ending|A later report/);
  }
  const target=production.output(p,row.id);
  const feedback=production.feedback(p,target);
  assert.equal(feedback.size,1);
  const post=feedback.get(test.id);
  assert.equal(post.mission,mission);
  assert.equal(post.replies.length,3);
  assert.deepEqual(post.replies.map(r=>r.body.split(' · ')[0]).sort(),['Baseline','Isolate','Protect']);
  if(!live){
    assert.match(post.replies.map(r=>r.body).join(' '),/movement stays stuck/);
    assert.match(post.replies.map(r=>r.body).join(' '),/After normal playback/);
  }
  const feed=await (await send(rootPath+'/canvas')).text();
  const [url,fragment]=review.link.split('#');
  assert.ok(feed.includes(rootPath+url+'?discussion=mission.'+mission+'#'+fragment));
  const html=await (await send(rootPath+review.link)).text();
  assert.equal(html.match(/data-improvement-reply/gu)?.length,3);
  assert.doesNotMatch(html,/<script>bad/);
  assert.deepEqual(target.notes.map(n=>n.result),['revise','revise']);
  const suggestion=post.replies[1];
  const again={...note(),observed:'First input works on the replacement build.',label:'Second build',
    retest:test.id,advice:suggestion.sourceTask,result:'pass'};
  for(const wrong of [{retest:target.notes[0].id},{stage:'candidate'},{advice:uuid()},{retest:uuid()},{retest:undefined}]){
    assert.throws(()=>production.record(p,row.id,{...again,...wrong}));
  }
  assert.throws(()=>production.record(p,saved.outputs[1].id,again),{status:409});
  const response=await send(rootPath+url+'/observe',again);
  assert.equal(response.status,303);
  production.record(p,row.id,again);
  const repeated=production.output(p,row.id);
  assert.equal(repeated.notes.length,3);
  assert.equal(repeated.notes[0].retest,test.id);
  assert.equal(production.retests(p,repeated).get(again.id).body,suggestion.body);
  assert.throws(()=>production.record(p,row.id,{...again,advice:post.replies[0].sourceTask}),{status:409});
  const resultHtml=await (await send(rootPath+url)).text();
  assert.match(resultHtml,/Tested a suggestion from Debugging Specialist/);
  assert.match(resultHtml,/First input works/);
  assert.doesNotMatch(resultHtml,/<script>bad/);
});
