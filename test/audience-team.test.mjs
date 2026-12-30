import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {firstOutput,formats} from '../src/production/plan.mjs';
import {pitchRoles,pitchExercise,pitchChoice} from '../src/production/audience-choices.mjs';
import {chromium} from 'playwright-core';
import {reviewPart} from '../src/review-questions.mjs';
import {specialistMessageLimit} from '../src/specialist-conversations.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';

const plan=kind=>({id:uuid(),parent:null,vision:'A private ending.',outputs:[
  {...firstOutput(kind),name:'The hidden title',feeling:'A secret feeling.'}
]});
const pitch={audience:'People who love quiet mysteries about small towns.',
  positioning:'The patrol boat is empty. Its radio is asking to come home.',
  goal:'Ask two readers what they think will happen on shore.'};

test('each format offers three optional questions and an exact preview within the message limit',async t=>{
  const {store,p}=await studio(t);
  const {production}=store,desk=production.audience;
  let parent=null;
  for(const kind of Object.keys(formats)){
    const saved=production.save(p,{...plan(kind),parent});
    parent=saved.id;
    const key=desk.save(p,saved.outputs[0].id,{id:uuid(),prior:'',source:'',
      audience:'a'.repeat(360),positioning:'b'.repeat(600),goal:'c'.repeat(360)});
    const draft=studioWorkReview(store,p,'pitch.'+key);
    assert.deepEqual(draft.crew,Object.keys(pitchRoles));
    assert.ok(draft.direction.length<=specialistMessageLimit);
    assert.doesNotMatch(draft.question,/aaa|bbb|ccc|hidden|secret/u);
    for(const role of draft.crew){
      const part=reviewPart(draft,draft.direction,role);
      assert.match(part.shared,/aaa.*bbb.*ccc/su);
      assert.equal(part.kind,'pitch');
      assert.equal(part.ask,draft.parts.asks[role]);
      assert.equal(reviewPart(draft,draft.question+' changed',role),undefined);
    }
    assert.equal(reviewPart(draft,draft.direction,'screenwriter'),undefined);
  }
});

test('only an intact answer to the assigned question can offer an edit',()=>{
  for(const [role,{field}] of Object.entries(pitchRoles)){
    const exercise=pitchExercise(role);
    const body=exercise.read(JSON.stringify({suggestion:pitch[field],reason:'A reason'}));
    const valid={testRole:role,body};
    assert.equal(pitchChoice(valid).field,field);
    assert.equal(pitchChoice(valid).suggestion,pitch[field]);
    assert.equal(pitchChoice({body}),undefined);
    assert.equal(pitchChoice({...valid,body:body+'\nAnother line'}),undefined);
    assert.equal(exercise.read('not a reply'),undefined);
    assert.equal(exercise.read(JSON.stringify({suggestion:pitchRoles[role].ask,reason:'Echo'})),undefined);
    assert.match(exercise.read(JSON.stringify({suggestion:'One\nimage.',reason:'A clue.'})),/One image\./u);
    for(const suggestion of ['','bad\nWhy · line','two\n\nparagraphs','x'.repeat(601),'\uD800',42])
      assert.equal(exercise.read(JSON.stringify({suggestion,reason:'Bad.'})),undefined);
  }
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a private pitch becomes a team mission and the author can try, undo, edit and save individual answers',{skip:!chrome},async t=>{
  const runner={},packets=[];
  const {store,p,send,origin,accessKey,other}=await studio(t,{runner});
  const root=await mkdtemp(join(tmpdir(),'gb-audience-'));
  const live=process.env.GAMEBRAIN_TEST_PITCH_OPENBOT;
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete(){
      const answer={suggestion:'A private option '+packets.length+' <script>bad()</script>',reason:'Keep the mystery.'};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answer)}};
    }
  };
  const watched={...model,async complete(args){
    assert.doesNotMatch(JSON.stringify(args.messages),/one open question|one neutral, open question/u);
    packets.push(args.messages[1].content);
    return model.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:root,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions,production}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(root,{recursive:true,force:true,maxRetries:3});});
  missions.saveScope(p,{workspace:await realpath(root),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const saved=production.save(p,plan('film')),row=saved.outputs[0],desk=production.audience;
  const child=production.separate(p,row.id);
  const key=desk.save(p,row.id,{id:uuid(),prior:'',source:'',...pitch});
  const base='/studio/projects/'+p,subject='pitch.'+key;
  const review=studioWorkReview(store,p,subject);
  assert.throws(()=>desk.review(other,key));
  assert.match(await (await send(base+'/canvas?studioWork='+subject)).text(),/Include the three saved answers/);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(5500);
  const errors=[],el=s=>ui.locator(s),box=key=>el('textarea[name="'+key+'"]');
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push(req.url())});
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(origin+base+review.link);
  const button=el('[data-au-pitch-send]'),brief=el('[data-au-pitch-brief]');
  await el('[data-au-tools]').waitFor();
  assert.equal(await brief.textContent(),review.question);
  await box('goal').fill('An unsaved goal.');
  assert.ok(await button.isDisabled());
  await box('goal').fill(pitch.goal);
  await el('[data-au-include]').check();
  assert.equal(await brief.textContent(),review.direction);
  assert.ok(await button.isEnabled());
  await button.tap();
  const sent=el('[data-au-pitch-sent] a');
  await sent.first().waitFor();
  const mission=(await sent.first().getAttribute('href')).split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(missions.list(child,1).length,0);
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(3).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  assert.ok(packets.length>=3&&packets.length<=6);
  for(const msg of packets){
    assert.match(msg,/patrol boat/);
    assert.doesNotMatch(msg,/unsaved|hidden title|secret feeling|private ending/iu);
  }
  const thread='mission.'+mission,path=review.link.split('#')[0]+'&discussion='+thread+'#audience-team';
  const feed=await (await send(base+'/canvas')).text();
  assert.ok(feed.includes((base+path).replace('&','&amp;')));
  const post=desk.open(p,row.id,key,thread).post;
  const find=k=>post.replies.find(r=>r.pick?.field===k);
  assert.equal(post.replies.length,3);
  const a=find('audience'),b=find('positioning');
  assert.ok(a&&b&&find('goal'));
  assert.throws(()=>desk.save(p,row.id,{...pitch,id:uuid(),source:key,prior:key,audienceTask:a.sourceTask}),/unchanged/);
  assert.throws(()=>desk.save(p,row.id,{...pitch,id:uuid(),source:key,prior:key,audienceTask:b.sourceTask,audience:b.pick.suggestion}),/unchanged/);
  assert.equal(desk.open(p,row.id).drafts.length,1);
  await sent.last().tap();
  await ui.waitForURL(origin+base+path);
  await el('[data-au-pick]').first().waitFor();
  assert.equal(await el('[data-au-pick]').count(),3);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const pick=async field=>{
    const all=el('[data-au-pick]');
    for(const btn of await all.all()){
      if(JSON.parse(await btn.getAttribute('data-au-pick')).field===field)return btn.tap();
    }
    assert.fail('Missing '+field);
  };
  await box('goal').fill('A different private test.');
  await pick('audience');
  assert.equal(await box('audience').inputValue(),a.pick.suggestion);
  assert.equal(await box('goal').inputValue(),'A different private test.');
  await pick('positioning');
  await box('goal').fill('A manual edit after trying a suggestion.');
  await el('[data-au-undo]').tap();
  assert.equal(await box('goal').inputValue(),'A manual edit after trying a suggestion.');
  assert.equal(await box('positioning').inputValue(),pitch.positioning);
  assert.equal(await box('audience').inputValue(),a.pick.suggestion);
  await pick('positioning');
  await box('positioning').fill('I wrote this invitation.');
  await el('[data-au-editor] .action').tap();
  await ui.waitForURL(u=>u.hash==='#campaign'&&!u.searchParams.has('discussion'));
  const latest=desk.open(p,row.id);
  assert.equal(latest.draft.version,2);
  assert.equal(latest.draft.goal,'A manual edit after trying a suggestion.');
  assert.equal(latest.draft.positioning,'I wrote this invitation.');
  assert.equal(latest.credits.length,1);
  assert.equal(latest.credits[0].task,a.sourceTask);
  assert.equal(latest.credits[0].link,path);
  const {id}=latest.draft;
  const again={id,prior:key,source:key,audience:a.pick.suggestion,positioning:latest.draft.positioning,goal:latest.draft.goal};
  assert.equal(desk.save(p,row.id,{...again,audienceTask:a.sourceTask}),id);
  assert.throws(()=>desk.save(p,row.id,again),/changed/);
  assert.throws(()=>desk.save(p,row.id,{...again,id:uuid(),prior:id,source:id,audienceTask:a.sourceTask}),/unchanged/);
  assert.throws(()=>desk.open(p,row.id,id,thread));
  assert.equal(store.marketing.details(child).brief,undefined);
  assert.equal(store.marketing.details(p).brief,undefined);
  await el('nav[aria-label="Suggestions used"] a').tap();
  await ui.waitForURL(origin+base+path);
  assert.deepEqual(errors,[]);
});
