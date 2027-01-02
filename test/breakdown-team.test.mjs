import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {breakdownExercise,breakdownAction,crafts} from '../src/screenplay/breakdown-exercise.mjs';
import {breakdownSubject} from '../src/screenplay/breakdown-review.mjs';
import {kinds} from '../src/references/codes.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function make(t){
  const runner={validateTask(){}};
  const ctx=await studio(t,{runner});
  const {p,store}=ctx,scripts=store.screenplays;
  const scene=(body,notes)=>({key:uuid(),heading:'EXT. PRIVATE PIER - NIGHT',body,notes,source:null});
  const input={parent:null,fork:false,title:'Hidden harbour',scenes:[
    scene('Hidden boat. PR01 on the deck.','Hush. WD01-2 v1 VO01'),
    scene('The boat appears again. PR01.','WD01 v2 and WD01-2 v1')
  ]};
  const id=scripts.save(p,{...input,id:uuid()});
  const subject=breakdownSubject(id,true),draft=studioWorkReview(store,p,subject);
  const base='/studio/projects/'+p;
  const path=base+'/manuscript/screenplays?script='+id+'&breakdown=notes';
  return {...ctx,runner,subject,draft,id,scripts,path,base,input};
}

test('a breakdown invites specialists from this saved version using only counts from the requested scope',async t=>{
  const {store,p,other,id,subject,draft,input,scripts}=await make(t);
  const page=studioWorkReview(store,p,breakdownSubject(id,false));
  assert.deepEqual(page.crew,['asset-librarian','continuity-editor','prop-artist']);
  assert.doesNotMatch(page.question,/Wardrobe|Voice/);
  assert.match(page.question,/Marked scenes 2\/2 · Distinct codes 1 · Repeated across scenes 1/);
  assert.match(draft.question,/Wardrobe 3 · Prop 2 · Voice 1/);
  assert.deepEqual(draft.crew,['asset-librarian','continuity-editor','fashion-and-costume-designer','prop-artist']);
  assert.ok(draft.question.length<1600);
  assert.doesNotMatch(draft.question,/Hidden|Hush|PIER|WD01|PR01|VO01|harbour/);
  for(const role of draft.crew){
    const part=reviewPart(draft,draft.question.replaceAll('\n','\r\n'),role);
    assert.equal(part.ask,draft.parts.asks[role]);
    assert.equal(part.kind,'breakdown');
  }
  assert.deepEqual(Object.values(kinds).map(([prefix])=>prefix).sort(),Object.keys(crafts).sort());
  for(const [prefix,[role]] of Object.entries(crafts)){
    const plan={...draft.parts.breakdown,crafts:[prefix]};
    const trial=breakdownExercise(role,plan);
    assert.equal(trial.read('{"test":"approve"}'),undefined);
    for(const test of trial.format.properties.test.enum){
      const answer=trial.read(JSON.stringify({test}));
      assert.ok(breakdownAction(role,plan,answer)?.type);
      assert.equal(breakdownAction(role,plan,answer+' edit'),undefined);
    }
  }
  assert.equal(reviewPart(draft,draft.question+' A change.',draft.crew[0]),undefined);
  const empty=scripts.save(p,{...input,id:uuid(),parent:id,scenes:input.scenes.map(s=>({...s,body:'New.',notes:''}))});
  for(const [project,key] of [[other,subject],[p,subject+'.more'],[p,breakdownSubject(empty,false)]]){
    assert.throws(()=>studioWorkReview(store,project,key));
    assert.throws(()=>store.postBrief(project,{id:uuid(),brief:'Question.'},undefined,undefined,{studioWork:key}));
  }
  store.assetRegister.save(p,{request:uuid(),mode:'add',role:'prop',file:'',prior:'',name:'Private lamp',state:'New',cue:'Thin.'});
  assert.deepEqual(studioWorkReview(store,p,subject),draft);
  assert.equal(scripts.breakdownReplies(p,scripts.open(p,id),true).length,0);
});

async function setup(t,ctx){
  const {store,p}=ctx;
  const dir=await mkdtemp(join(tmpdir(),'gb-route-team-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const scopeId=store.missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  return {dir,scopeId};
}

test('the breakdown team returns usable checks to this script and view only',{timeout:155000},async t=>{
  const ctx=await make(t),{store,p,runner,subject,draft,id,scripts,send,path,origin,accessKey,input,base}=ctx;
  const {dir,scopeId}=await setup(t,ctx);
  const model=process.env.GAMEBRAIN_TEST_BREAKDOWN_OPENBOT,packets=[];
  const local=model?createOllamaBackend({model}):{provider:'ollama',model:'fixture',
    async installedDigest(){return 'e'.repeat(64)},
    async complete({format}){return {complete:true,message:{role:'assistant',content:JSON.stringify({
      test:format.properties.test.enum[0]})}}}};
  const watched={...local,async complete(args){
    packets.push(args.messages[1].content);
    return local.complete(args);
  }};
  const backend=model?createOpenBotTextBackend({backend:watched,scratchRoot:dir,
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const turn=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
    studioWork:subject,reviewDraft:draft,question:draft.question},(task,input)=>runner.validateTask(task,input));
  const first=scripts.open(p,id);
  assert.equal(missions.details(p,turn).state,'draft');
  assert.equal(scripts.breakdownReplies(p,first,true).length,0);
  missions.authorize(p,turn,'mission',missions.details(p,turn).reviewKey);
  for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,turn);
  assert.deepEqual(tasks.map(r=>r.run_state),draft.crew.map(()=>'completed'),tasks.map(r=>r.last_error).join(' '));
  assert.ok(packets.length>=4);
  for(const packet of packets){
    assert.equal(Object.values(draft.parts.asks).filter(ask=>packet.includes(ask)).length,1);
    for(const secret of [id,subject,p,'Private book','Secret ending','Hush','PIER','Hidden boat','WD01','PR01','VO01'])
      assert.ok(!packet.includes(secret),secret);
  }
  const replies=scripts.breakdownReplies(p,first,true);
  assert.equal(replies.length,4);
  assert.deepEqual(replies.map(r=>r.action?.type||''),['','','Wardrobe','Prop']);
  assert.ok(replies.every(r=>r.action));
  if(model)for(const r of replies)console.log(r.author,r.body);
  const next=scripts.save(p,{...input,id:uuid(),parent:id});
  assert.deepEqual(scripts.breakdownReplies(p,scripts.open(p,next),true),[]);
  assert.deepEqual(scripts.breakdownReplies(p,first,false),[]);
  assert.match(await (await send(path)).text(),/Team replies · 4/);
  if(!chrome)return;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
  page.setDefaultTimeout(7100);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],sent=[],el=s=>page.locator(s);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin))sent.push(r.url())});
  await page.goto(origin+path+'#asset-team');
  assert.equal(await el('#asset-team').evaluate(el=>el.open),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  const search=el('.sb-filters input');
  const field=await search.boundingBox(),clear=await el('[data-clear]').boundingBox();
  assert.ok(field.x+field.width<clear.x);
  await search.fill('Nothing');
  await el('[data-team-check][data-type=Wardrobe]').tap();
  assert.equal(await search.inputValue(),'');
  assert.equal(await el('[data-role]').inputValue(),'Wardrobe');
  assert.equal(await el('[data-asset-code]').count(),2);
  assert.equal(await el('[data-asset-code="PR01"]').count(),0);
  await el('#asset-team a').tap();
  await page.waitForURL(origin+base+'/canvas?studioWork='+subject);
  await el('[data-reference-crew]').tap();
  assert.equal(await el('#lc-text').inputValue(),draft.question);
  assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),[...draft.crew].sort());
  await page.keyboard.press('Escape');
  await page.locator('a').filter({hasText:'Return to this breakdown'}).first().tap();
  await page.waitForURL(origin+path+'#asset-team');
  assert.deepEqual(errors,[]);assert.deepEqual(sent,[]);
});
