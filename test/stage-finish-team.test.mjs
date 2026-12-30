import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {coverage} from '../src/figure/stage.mjs';
import {stageProfile,finishOnly} from '../src/figure/stage-style.mjs';
import {finishTrial,finishReturn} from '../src/figure/stage-finish-review.mjs';
import {startingLook} from '../src/look/profiles.mjs';

const projectLook=(s,p,base=null)=>s.looks.save(p,{action:'adopt',base,source:null,
  look:{...startingLook('anime'),name:'Private sky',direction:'Private sunset',avoid:'Private wardrobe'}});
function shot(store,p){
  const plan={...coverage(true),title:'Secret performance',style:stageProfile('comic')};
  return store.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:uuid()});
}

test('a comparison checks its source, two finishes, exact frame and original project look',async t=>{
  const {store,p,other,send}=await studio(t);
  const {take,id}=shot(store,p),second=shot(store,p);
  const first=projectLook(store,p);
  const subject='finish.'+take+'.'+id+'.39.surface.p1-100-clean.neon';
  const open=key=>studioWorkReview(store,p,key);
  const work=open(subject);
  assert.equal(work.crew.length,6);
  assert.equal(work.title,'Shot 2 · Frame 40');
  assert.ok(!work.question.includes('Private')&&!work.question.includes(first.active.id));
  projectLook(store,p,first.base);
  assert.deepEqual(open(subject),work);
  assert.throws(()=>studioWorkReview(store,other,subject));
  for(const wrong of [subject+'.x',subject.replace(take,uuid()),subject.replace('.39.','.-1.'),
    subject.replace('.39.','.120.'),subject.replace('.p1-','.p9-'),
    subject.replace('100-clean','101-clean'),subject.replace('100-clean','40-fake'),subject.replace('100-clean','040-rim'),subject.replace('.surface.','.wrong.'),
    subject.replace('.p1-100-clean.neon','.current.comic'),subject.replace('.p1-100-clean.neon','.neon.neon')])assert.throws(()=>open(wrong));
  const path='/studio/projects/'+p+finishReturn(subject);
  assert.equal((await send(path)).status,200);
  assert.equal((await send(path.replace('/'+id+'?', '/'+second.id+'?'))).status,404);
  assert.equal((await send(path.replace('#','&discussion=mission.'+uuid()+'#'))).status,404);
  assert.equal((await send(path,undefined,false)).status,303);
  const brief=store.postBrief(p,{id:uuid(),brief:'Try B first. <script>bad()</script>'},undefined,undefined,{studioWork:subject});
  const token='brief.'+brief;
  const post=store.stageDirection.finishes(p,subject,token).post;
  assert.deepEqual(post.replies,[]);
  assert.deepEqual(store.stageDirection.finishHistory(p,take,id),[{name:'Frame 40 · material detail',link:finishReturn(subject)}]);
  assert.deepEqual(store.stageDirection.finishHistory(other,take,id),[]);
  assert.throws(()=>store.stageDirection.finishes(p,subject.replace('.39.','.38.'),token));
  const page=await send('/studio/projects/'+p+finishReturn(subject,token));
  assert.ok(!(await page.text()).includes('<script>bad()'));
});

test('the art team discusses two finishes on a phone and returns to the pinned frame',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:240000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_COLOR_OPENBOT;
  const dir=await mkdtemp(join(tmpdir(),'gb-finish-'));
  const host={},packets=[];
  const {store,p,origin,accessKey}=await studio(t,{runner:host});
  const {missions}=store;
  const roleBackend=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '3'.repeat(64)},
    async complete({format}){
      const {side,basis,check}=format.properties;
      return {complete:true,message:{role:'assistant',content:JSON.stringify({side:side.enum[1],basis:basis.enum[0],check:check.enum[0]})}};
    }};
  const watched={...roleBackend,async complete(args){
    packets.push(args.messages[1].content);return roleBackend.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:dir,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  Object.assign(host,runner);
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(dir,{recursive:true,force:true,maxRetries:3});});
  missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',actions:['plan'],
    agentIds:[studioLead.id,specialistConsultant.id]});
  async function accept(turn,count){
    const original=missions.details(p,turn);
    assert.equal(original.state,'draft');
    missions.authorize(p,turn,'mission',original.reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),Array(count).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  }
  const plan={...coverage(true),title:'Secret performance',style:stageProfile('comic')};
  const old=projectLook(store,p);
  plan.shots[2].look={...finishOnly(stageProfile('project',old.active)),mix:40,texture:'hatch'};
  const {take,id}=store.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:uuid()});
  const second=projectLook(store,p,old.base);
  const base=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10900);
  const at=k=>page.locator('[data-fs-'+k+']');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(base+'/actors/'+take+'/stage/'+id);
  await at('tab="look"').tap();
  await at('time').fill('40');
  await at('browse').tap();
  await at('project="p1-40-hatch"').tap();
  await at('anchor').tap();
  await at('learn-surface').tap();
  await at('option="neon"').tap();
  await at('ask-color').tap();
  await page.locator('[data-film-stage]:not([inert]) [data-fs-finish-send]').waitFor();
  const subject=new URL(page.url()).searchParams.get('finish');
  const work=studioWorkReview(store,p,subject);
  assert.deepEqual(finishTrial(subject),{take,id,frame:39,lesson:'surface',a:'p1-40-hatch',b:'neon'});
  assert.equal(await at('finish-seat').count(),6);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await at('time').inputValue(),'40');
  await at('finish-send').tap();
  const links=at('finish-sent').locator('a');
  await links.first().waitFor();
  const mission=(await links.first().getAttribute('href')).split('/').at(-1);
  assert.equal(packets.length,0);
  await accept(mission,6);
  assert.ok(packets.length>=6);
  for(const packet of packets){
    for(const value of ['Secret performance','Private sunset','Private wardrobe','Private sky',old.active.id,take,id,subject])
      assert.ok(!packet.includes(value));
    assert.equal(Object.values(work.parts.asks).filter(a=>packet.includes(a)).length,1);
    assert.ok(packet.includes('material detail')&&packet.includes('Neon future'));
    assert.ok(packet.includes('40% strength, Ink hatching'));
  }
  const post=store.stageDirection.finishes(p,subject,'mission.'+mission).post;
  assert.equal(post.replies.length,6);
  for(const r of post.replies){
    assert.ok(r.vote,r.body);
    assert.ok(r.vote.evidence.includes(' · B '));
    if(live)console.log(r.author+' · '+r.vote.side+' · '+r.vote.evidence);
  }
  projectLook(store,p,second.base);
  await links.last().tap();
  await page.locator('[data-film-stage]:not([inert]) [data-fs-finish-reply]').first().waitFor();
  assert.equal(await at('finish-reply').count(),6);
  assert.equal(await at('time').inputValue(),'40');
  await at('finish-replay').tap();
  await at('after-label').filter({hasText:'Neon future'}).waitFor();
  assert.equal(await at('before-label').textContent(),'Project v1 · 40%');
  assert.equal(await at('learn-surface').getAttribute('aria-pressed'),'true');
  await at('wall-close').tap();
  await at('finish-try="B"').tap();
  assert.equal(await at('style').inputValue(),'neon');
  await at('finish-undo').tap();
  assert.ok(await at('save').isDisabled());
  await at('finish-try="A"').tap();
  assert.equal(await at('style').inputValue(),'pinned');
  const before=page.url();
  await at('save').tap();
  await page.waitForURL(u=>u.href!==before);
  const copy=store.filmStage.open(p,take,page.url().split('/').at(-1));
  assert.deepEqual(copy.plan.shots[1].look,plan.shots[2].look);
  assert.ok(!('look' in store.filmStage.open(p,take,id).plan.shots[1]));
  assert.deepEqual(errors,[]);
});

test('an unsaved edit keeps its own frame, art discussion draft and untouched original take',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const {take,id}=shot(store,p);
  const base=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10500);
  const at=k=>page.locator('[data-fs-'+k+']');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(base+'/actors/'+take+'/stage/'+id);
  await at('tab="look"').tap();
  await at('style').selectOption('clay');
  await at('time').fill('84');
  await at('browse').tap();
  await at('option="clay"').tap();
  assert.ok(await at('ask-color').isDisabled());
  await at('option="neon"').tap();
  assert.match(await at('ask-color').textContent(),/Save scene/);
  await at('ask-color').tap();
  await page.locator('[data-film-stage]:not([inert]) [data-fs-finish-team]').waitFor();
  const test=finishTrial(new URL(page.url()).searchParams.get('finish'));
  assert.equal(test.frame,83);
  assert.notEqual(test.id,id);
  assert.equal(test.a,'current');
  assert.equal(store.filmStage.open(p,take,test.id).plan.style.source,'clay');
  assert.equal(store.filmStage.open(p,take,id).plan.style.source,'comic');
  assert.equal(await at('finish-send').count(),0);
  assert.equal(await at('time').inputValue(),'84');
  assert.deepEqual(store.stageDirection.finishHistory(p,take,test.id),[]);
  assert.equal(await at('finish-try="B"').isEnabled(),true);
});
