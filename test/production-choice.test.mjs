import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {firstOutput} from '../src/production/plan.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';

import {chromium} from 'playwright-core';
import {choiceKey,choicePath} from '../src/production/choice-meeting.mjs';
import {choiceCrew} from '../src/production/choice-roles.mjs';
import {variantExercise,variantResult} from '../src/production/choice-exercise.mjs';
import {fromPiece} from '../src/production/starters.mjs';
import {landKind} from '../src/landscape/plan.mjs';
import {levelKind} from '../src/levels/kinds.mjs';

async function saves(t,runner={},outdoors=false){
  const info=await studio(t,{runner});
  const {store,p}=info;
  const {production,levels}=store;
  const plan=production.save(p,{id:uuid(),parent:null,vision:'Hidden museum and private gates.',
    outputs:[{...firstOutput('game'),name:'The haunted train',action:'A stealth level with one patrol and a private art collection.'}]});
  const [piece]=plan.outputs;
  function level(title,pace,route){
    const {data}=fromPiece(store,p,piece.id,'levels','stealth');
    const body={id:uuid(),production:piece.id,previous:null,workflow:null,copied:null,sources:[],data:{...data,title,pace,route}};
    production.work.keep(p,'level',body,(values,token)=>levels.save(p,values,token));
    return production.work.list(p,piece.id).rows[0];
  }
  function landscape(title,weather,seed){
    const {land}=fromPiece(store,p,piece.id,'landscape');
    const data={kind:landKind,land:{...land,weather,seed},frame:{turn:18,tilt:24,distance:140,clock:5}};
    const body={title,id:uuid(),production:piece.id,previous:null,workflow:null,copied:null,sources:[],data};
    production.work.keep(p,'landscape',body,(values,token)=>store.landscapes.save(p,values,token));
    return production.work.list(p,piece.id).rows[0];
  }
  const a=outdoors?landscape('Private river','mist',321):level('Private river',1,'Gallery');
  const b=outdoors?landscape('Private ocean','lift',678):level('Private ocean',2,'Hangar');
  const prefix=['variant',plan.id,piece.id,a.id,b.id,''].join('.');
  const subject=prefix+(outdoors?'weather':'pace'),base='/studio/projects/'+p;
  const link=base+'/production/'+plan.id+'/'+piece.id+'?compare='+a.id+'&with='+b.id;
  return {...info,production,piece,plan,a,b,prefix,subject,base,link};
}

test('three different roles cover each game setting, shot and drawing choice',()=>{
  function crew(kind,genre,key){
    const ids=Object.keys(choiceCrew(kind,genre,{key}).asks);
    assert.equal(ids.length,3,key);return ids[0];
  }
  for(const genre of ['quest','voxel','life','shooter','stealth','scroll']){
    for(const key of Object.keys(levelKind(genre).options))crew('level',genre,key);
  }
  assert.equal(crew('level','stealth','pace'),'npc-behavior-engineer');
  assert.equal(crew('level','quest','xpA'),'progression-designer');
  assert.equal(crew('level','scroll','rise'),'physics-engineer');
  for(const [role,keys] of Object.entries({
    'terrain-generation-specialist':['landform','seed','scale','relief'],
    'weather-systems-specialist':['light','weather'],'wind-systems-specialist':['wind','bearing'],
    'water-simulation-specialist':['surf','current','tide'],'foliage-physics-specialist':['trees'],
    'environment-artist':['surface']
  }))for(const key of keys)assert.equal(crew('landscape',null,key),role);
  assert.equal(crew('scene',null,'light'),'lighting-artist');
  assert.equal(crew('scene',null,'lens'),'cinematographer');
  assert.equal(crew('scene',null,'marks'),'animator');
  assert.equal(crew('drawing',null,'hold'),'cel-animator');
  assert.equal(crew('drawing',null,'paper'),'compositor');
  const read=answer=>variantExercise().read(JSON.stringify(answer));
  assert.equal(read({side:'Turn left',why:'Try it.',check:'Look.'}),undefined);
  const body=read({side:'Both',why:'Timing matters.',check:'Try both.'});
  assert.equal(variantResult({body},{}),undefined);
  assert.equal(variantResult({testRole:'animator',body},{animator:'why'}).side,'Both');
});

test('a weather trial keeps the current terrain and does not change either save',{skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {store,p,origin,accessKey,piece,link,a,b,send,other}=await saves(t,{},true);
  const pair=store.production.work.pair(p,piece.id,a.id,b.id);
  assert.deepEqual(pair.alternatives.map(row=>row.key),['seed','weather']);
  const token=[piece.id,a.id,b.id,'weather'].join('.');
  const path=b.href+'?trySetting='+token;
  assert.equal((await send(a.href+'?trySetting='+token)).status,404);
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path+'&trySetting='+token)).status,400);
  assert.equal((await send(path.replace('weather','visit'))).status,404);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:800},hasTouch:true});
  page.setDefaultTimeout(10000);
  const el=s=>page.locator(s),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+link);
  const choose=el('[data-try-form] select');
  await choose.selectOption(token);
  assert.match(await el('[data-choice-roles]').innerText(),/Weather Systems Specialist · Cinematographer · Playability Specialist/);
  await el('[data-try-preview]').tap();
  await page.waitForURL(u=>u.searchParams.get('trial')==='1');
  await el('[data-view-frame][data-ready]').nth(1).waitFor();
  const trial=JSON.parse(await el('[data-views]').getAttribute('data-view-trial'));
  assert.deepEqual(trial,{key:'weather',value:'mist'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-try-form] button').tap();
  await el('[data-landscape]:not([inert])').waitFor();
  assert.equal(page.url(),origin+path);
  assert.equal(await el('[data-land-key=weather]').inputValue(),'mist');
  assert.ok(await el('[data-land-key=weather]').isVisible());
  assert.equal(await el('[data-land-key=seed]').inputValue(),'678');
  assert.match(await el('[data-try-change]').innerText(),/Storm clearing → Mist/);
  assert.equal(store.production.work.list(p,piece.id).rows.length,2);
  await el('[data-ls-pin]').tap();
  await page.waitForURL(u=>!u.search&&u.pathname!==b.href);
  const [newest,current,original]=store.production.work.list(p,piece.id).rows;
  assert.deepEqual([current,original],[b,a]);
  const input=store.landscapes.open(p,b.versionId).data;
  assert.equal(input.land.weather,'lift');
  assert.deepEqual(store.landscapes.open(p,newest.versionId).data,{...input,land:{...input.land,weather:'mist'}});
  assert.deepEqual(errors,[]);
});

test('a private note and any new decision remain anchored to one control and one ordered pair',{skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {origin,accessKey,store,p,other,base,send,piece,plan,a,b,link,prefix,subject}=await saves(t);
  const work=store.production.work;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(6000);
  const el=s=>ui.locator(s);
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(origin+link);
  await el('[data-try-form] select').selectOption([piece.id,a.id,b.id,'pace'].join('.'));
  assert.match(await el('[data-choice-roles]').textContent(),/NPC Behavior/);
  assert.equal(await el('[data-choice-ask]').getAttribute('href'),base+'/canvas?studioWork='+subject);
  await el('[data-choice-ask]').tap();
  await ui.waitForURL(origin+base+'/canvas?studioWork='+subject);
  assert.equal(store.missions.list(p,1).length,0);
  const review=studioWorkReview(store,p,subject);
  for(const invalid of [prefix+'title',prefix+'guards',subject.replace(plan.id,uuid()),subject.replace(b.id,a.id),subject+'.voice']){
    assert.throws(()=>studioWorkReview(store,p,invalid));
  }
  assert.throws(()=>studioWorkReview(store,other,subject));
  assert.equal(choiceKey(subject).key,'pace');
  assert.match(review.question,/Before · 1\nNow · 2/u);
  assert.doesNotMatch(review.question,/Gallery|Hangar|haunted|museum|private river/iu);
  const id=uuid();
  const result=await send(base+'/canvas',{id,studioWork:subject,brief:'Follow one patrol for the whole circuit.'});
  assert.equal(result.status,303);
  const token='brief.'+id,exact=base+choicePath(subject,token);
  assert.equal((await send(exact.replace('decision=pace','decision=route'))).status,404);
  assert.equal((await send(exact.replace(a.id,b.id))).status,404);
  assert.equal((await send(exact.split('#')[0]+'&decision=pace')).status,400);
  await ui.goto(origin+exact);
  assert.match(await el('#compare-crew').textContent(),/whole circuit/);
  assert.match(await el('[data-try-form] select').inputValue(),/\.pace$/u);
  assert.equal(work.list(p,piece.id).rows.length,2);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

for(const outdoors of [false,true])test('a fresh crew gets one comparison only and the creator can try a recommendation · '+(outdoors?'weather':'patrol'),async t=>{
  const runner={},packets=[];
  const {store,p,send,piece,subject,base,link,a,b}=await saves(t,runner,outdoors);
  const root=await mkdtemp(join(tmpdir(),'gb-preview-crew-'));
  const live=process.env.GAMEBRAIN_TEST_CHOICE_OPENBOT;
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      assert.deepEqual(format.required,['side','why','check']);
      const answer={side:['Before','Now','Both'][packets.length-1],why:'Give the guard time to look away.',check:'Reach cover. <script>bad()</script>'};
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

  const review=studioWorkReview(store,p,subject);
  const fields={id:uuid(),scopeId:scope,studioWork:subject,brief:review.question,askTeam:'yes',
    ...Object.fromEntries(review.crew.map(role=>['role-'+role,'yes']))};
  const result=await send(base+'/canvas',fields);
  assert.equal(result.status,303,result.status!==303?(await result.text()).slice(-500):'');
  const mission=result.headers.get('location').split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(3).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  assert.ok(packets.length>=3&&packets.length<=6);
  for(const msg of packets){
    assert.match(msg,outdoors?/Before · Mist/:/Before · 1/);
    assert.match(msg,outdoors?/Now · Storm clearing/:/Now · 2/);
    if(outdoors)assert.doesNotMatch(msg,/321|678/);
    assert.doesNotMatch(msg,/haunted|museum|private|secret ending|collection|Hangar|Gallery/iu);
    assert.equal(Object.values(review.parts.asks).filter(q=>msg.includes(q)).length,1);
  }
  const post=production.work.pair(p,piece.id,a.id,b.id).meeting.post;
  assert.equal(post.replies.length,3);
  assert.equal(post.mission,mission);
  for(const reply of post.replies)assert.ok(variantResult(reply,review.parts.asks),reply.body);
  const token='mission.'+mission;
  const path=base+choicePath(subject,token);
  const feed=await (await send(base+'/canvas')).text();
  assert.ok(feed.includes(path.replaceAll('&','&amp;')));
  const html=await (await send(path)).text();
  assert.equal(html.match(/class="pp-vote"/gu)?.length,3);
  assert.doesNotMatch(html,/<script>bad/);
  if(!live){
    assert.match(html,/crew is split/);
    assert.ok(html.includes(b.href+'?trySetting='+[piece.id,a.id,b.id,outdoors?'weather':'pace'].join('.')));
  }
  assert.equal((await send(link+'&reply='+token)).status,400);
  assert.equal(production.work.list(p,piece.id).rows.length,2);
});
