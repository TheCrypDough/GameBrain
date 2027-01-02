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
import {routeExercise} from '../src/rooms/route-exercise.mjs';
import {empty,addRoom} from '../src/rooms/plan.mjs';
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
  const {store,p}=ctx,rooms=store.library.places.rooms;
  const raw=empty();raw.name='Private tower';raw.source='Unlisted photo';
  addRoom(raw,[15,-17],[35,3]);
  const floor=rooms.save(p,'design','',JSON.stringify(raw));
  const spec={name:'Original set name',levels:[floor.id,floor.id],
    stairs:[{from:[25,-7],to:[25,-7],rise:3.7,run:5,heading:40}]};
  const place=store.connectedPlaces.save(p,{id:uuid(),parent:'',record:JSON.stringify(spec)});
  const fields={flight:0,light:'blue',lens:81,input:null,down:true};
  const save=patch=>store.locationWalks.save(p,place.id,JSON.stringify({...fields,...patch}));
  const key=save(),subject='route.'+key+'.54',base='/studio/projects/'+p;
  const draft=studioWorkReview(store,p,subject);
  const path=base+'/places/floors/'+place.id+'/direct/'+key;
  return {...ctx,runner,path,key,save,subject,base,draft,place};
}

test('the location brief keeps a specific picture and gives each member the camera facts and one question',async t=>{
  const {store,p,other,path,base,place,key,subject,draft,save}=await make(t);
  assert.equal(base+draft.link,path+'#picture-54');
  assert.deepEqual(draft.crew,['cinematographer','lighting-artist','level-designer','playability-specialist']);
  assert.ok(draft.question.length<1600);
  assert.match(draft.question,/Picture 54 of 107 .*stairs 1 .*81°.*dusk/);
  assert.doesNotMatch(draft.question,/Private|Secret|Original set|Unlisted photo|25,-7/);
  for(const role of draft.crew){
    const part=reviewPart(draft,draft.question.replaceAll('\n','\r\n'),role);
    assert.equal(part.ask,draft.parts.asks[role]);
    assert.equal(part.kind,'route');
    const plan=routeExercise(role,part.route);
    assert.equal(plan.read('{"test":"approve","reason":"publish"}'),undefined);
    const invalid={test:plan.format.properties.test.enum[0],compare:'There is a pillar.'};
    assert.equal(plan.read(JSON.stringify(invalid)),undefined);
    for(const test of plan.format.properties.test.enum){
      const answer=plan.read(JSON.stringify({test,compare:plan.format.properties.compare.enum[0]}));
      assert.ok(answer.startsWith('Picture 54 · '));
      assert.doesNotMatch(answer,/81°|Try Dusk/);
    }
  }
  assert.equal(reviewPart(draft,draft.question+' Different request.',draft.crew[0]),undefined);
  const near=save({input:[[0,0,0,0]]});
  for(const [suffix,status] of [['0',400],['01',400],['3',404],['481',400],['1.4',400]]){
    const bad='route.'+near+'.'+suffix;
    assert.throws(()=>studioWorkReview(store,p,bad),e=>e.status===status);
    assert.throws(()=>store.postBrief(p,{id:uuid(),brief:'Question.'},undefined,undefined,{studioWork:bad}),e=>e.status===status);
  }
  assert.throws(()=>studioWorkReview(store,other,subject),e=>e.status===404);
  assert.throws(()=>store.postBrief(other,{id:uuid(),brief:'Question.'},undefined,undefined,{studioWork:subject}),e=>e.status===404);
  store.postBrief(p,{id:uuid(),brief:'Question.'},undefined,undefined,{studioWork:'route.'+near+'.2'});
  save({lens:65});
  assert.deepEqual(studioWorkReview(store,p,subject),draft);
  assert.equal(store.locationWalks.open(p,place.id,key).version,1);
});

async function setup(t,ctx){
  const {store,p}=ctx;
  const dir=await mkdtemp(join(tmpdir(),'gb-route-team-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const scopeId=store.missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  return {dir,scopeId};
}

test('four location replies return to the original route and stay off other takes',{timeout:155000},async t=>{
  const ctx=await make(t),{store,p,runner,subject,draft,place,key,save,send,path,origin,accessKey}=ctx;
  const {dir,scopeId}=await setup(t,ctx);
  const model=process.env.GAMEBRAIN_TEST_ROUTE_OPENBOT,packets=[];
  const local=model?createOllamaBackend({model}):{provider:'ollama',model:'fixture',
    async installedDigest(){return 'e'.repeat(64)},
    async complete({format}){return {complete:true,message:{role:'assistant',content:JSON.stringify({
      test:format.properties.test.enum[0],compare:format.properties.compare.enum[0]})}}}};
  const watched={...local,async complete(args){
    packets.push(args.messages[1].content);
    return local.complete(args);
  }};
  const backend=model?createOpenBotTextBackend({backend:watched,scratchRoot:dir,
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions,locationWalks:walks}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const turn=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
    studioWork:subject,reviewDraft:draft,question:draft.question},(task,input)=>runner.validateTask(task,input));
  const first=walks.open(p,place.id,key);
  assert.equal(missions.details(p,turn).state,'draft');
  assert.equal(walks.replies(p,first).length,0);
  missions.authorize(p,turn,'mission',missions.details(p,turn).reviewKey);
  for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,turn);
  assert.deepEqual(tasks.map(r=>r.run_state),draft.crew.map(()=>'completed'),tasks.map(r=>r.last_error).join(' '));
  for(const packet of packets){
    assert.equal(Object.values(draft.parts.asks).filter(ask=>packet.includes(ask)).length,1);
    for(const secret of [key,place.id,subject,p,'Private tower','Secret ending','Private book','Original set name','Unlisted photo'])
      assert.ok(!packet.includes(secret),secret);
  }
  const replies=walks.replies(p,first);
  assert.equal(replies.length,4);
  for(const r of replies){
    assert.equal(r.picture,54);assert.equal(r.mission,turn);
    assert.match(r.body,/Picture 54 ·/);
    if(model)console.log(r.author,r.body);
  }
  const page=await (await send(path)).text();
  assert.match(page,/Team replies · 4/);
  assert.ok(page.includes('Then · '));
  assert.equal(page.match(/data-at-picture="54"/gu)?.length,2);
  if(chrome){
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const view=await browser.newPage({viewport:{width:375,height:740},hasTouch:true});
    view.setDefaultTimeout(8800);
    await view.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await view.goto(origin+path);
    await view.locator('#location-team summary').tap();
    const suggestion=view.locator('[data-trial]').first();
    const expected=await suggestion.getAttribute('data-trial');
    await suggestion.tap();
    await view.locator('#look-before-image').waitFor();
    assert.equal(await view.locator('#scrub').inputValue(),'53');
    assert.equal(await view.locator(Number(expected)?'#lens':'#light').inputValue(),expected);
    await view.locator('#look-reset').tap();
    assert.equal(walks.list(p,place.id).length,1);
  }
  assert.equal(walks.replies(p,walks.open(p,place.id,save({light:'sunset'}))).length,0);
  assert.deepEqual(walks.open(p,place.id,key),first);
});

test('on a phone a held route opens an unsent crew question and returns to the exact picture',{skip:!chrome},async t=>{
  const ctx=await make(t),{accessKey,base,origin,store,p,draft,path,subject}=ctx;
  await setup(t,ctx);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
  page.setDefaultTimeout(9000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],sent=[],el=s=>page.locator(s);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin))sent.push(r.url())});
  await page.goto(origin+path);
  const link=el('[data-picture-crew]');
  await el('#scrub').evaluate(n=>{n.value='53';n.dispatchEvent(new Event('input'));});
  await el('#clock').filter({hasText:'Frame 54'}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await link.getAttribute('href'),base+'/canvas?studioWork='+subject);
  await link.tap();
  await page.waitForURL(origin+base+'/canvas?studioWork='+subject);
  await el('[data-reference-crew]').tap();
  assert.equal(await el('#lc-text').inputValue(),draft.question);
  assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),[...draft.crew].sort());
  const team=el('[data-view=team]'),all=el('[data-view=all]'),shown=el('.lc-roster [data-member]:visible');
  const visibleRoles=()=>shown.evaluateAll(nodes=>nodes.map(node=>node.dataset.member).sort());
  assert.equal(await team.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await visibleRoles(),[...draft.crew].sort());
  assert.ok(await el('.lc-picker[open]').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await el('[data-member=lighting-artist]').tap();
  assert.equal(await shown.count(),3);
  assert.equal(await el('.lc-roster input:focus').count(),1);
  const search=el('.lc-picker[open] input[type=search]');
  await search.fill('Voice');
  assert.equal(await all.getAttribute('aria-pressed'),'true');
  await shown.first().tap();
  await team.tap();
  assert.equal(await search.inputValue(),'');
  assert.equal(await shown.count(),4);
  assert.equal(await el('[data-member=lighting-artist]').isChecked(),false);
  await all.tap();
  assert.equal(await shown.count(),await el('[data-member]').count());
  await el('[data-preset=none]').tap();
  assert.ok(await team.isDisabled());
  await el('[data-member=screenwriter]').check();
  await team.tap();
  assert.deepEqual(await visibleRoles(),['screenwriter']);
  await shown.first().tap();
  assert.equal(await all.getAttribute('aria-pressed'),'true');
  assert.ok(await all.evaluate(b=>document.activeElement===b));
  assert.equal(await el('[data-member]:checked').count(),0);
  await page.keyboard.press('Escape');
  assert.equal(await el('#lc-text').inputValue(),draft.question);
  await el('a[href$="#picture-54"]').first().tap();
  await page.waitForURL(origin+path+'#picture-54');
  await el('#clock').filter({hasText:'Frame 54'}).waitFor();
  assert.equal(await el('#scrub').inputValue(),'53');
  await el('#lens').selectOption('65');
  assert.ok(!await link.isVisible());
  await el('#lens').selectOption('81');
  assert.ok(await link.isVisible());
  assert.equal(store.missions.list(p,4).length,0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(sent,[]);
});

test('walk straight out of a picture, compare both landings and return to the held comparison without saving',
  {skip:!chrome,timeout:45000},async t=>{
    const {store,accessKey,p,place,path,origin}=await make(t);
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
    page.setDefaultTimeout(7500);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[],writes=[],el=id=>page.locator('#'+id);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')writes.push(r.url())});
    await page.goto(origin+path+'#picture-54');
    await el('clock').filter({hasText:'Frame 54'}).waitFor();
    const clear=()=>page.waitForFunction(()=>{
      const launch=document.querySelector('.gb-coach');
      if(!launch)return false;
      const a=launch.getBoundingClientRect();
      return [...document.querySelectorAll('.fl-view,#location-team,#step-in,#look-match,#cue,#instructions')].every(item=>{
        const b=item.getBoundingClientRect();
        return !b.height||b.top>=a.bottom||b.bottom<=a.top||b.right<=a.left||b.left>=a.right;
      });
    });
    await el('stage').evaluate(n=>n.scrollIntoView({block:'center'}));
    await clear();
    const still=()=>el('stage').evaluate(n=>n.toDataURL());
    const match=photo=>page.waitForFunction(expected=>document.querySelector('#stage').toDataURL()===expected,photo);
    const saved=await still();
    async function take(id,photo){
      await el(id).tap();
      await el('clock').filter({hasText:'From picture 54'}).waitFor();
      await el('pad').waitFor();
      assert.ok(await el('stage').evaluate(stage=>['pad','cut'].every(id=>
        document.getElementById(id).getBoundingClientRect().top>=stage.getBoundingClientRect().bottom)));
      await match(photo);
      assert.ok(await el('scrub').isDisabled());
      assert.ok(await el('keep').locator('button').isDisabled());
      assert.ok(await el('location-team').isHidden());
      assert.ok(await el('deliver').isHidden());
      assert.ok(await el('look-before-image').isHidden());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await clear();
    }
    await take('walk-now',saved);
    await page.keyboard.down('w');
    try{await el('at').filter({hasText:'Floor 1'}).waitFor();}
    finally{await page.keyboard.up('w');}
    assert.ok(await still()!==saved);
    await page.keyboard.press('Escape');
    await el('clock').filter({hasText:'Frame 54'}).waitFor();
    await match(saved);
    assert.equal(await el('scrub').inputValue(),'53');
    assert.ok(await el('location-team').isVisible());
    await el('light').selectOption('lantern');
    await el('look-before-image').waitFor();
    const trial=await still();
    assert.ok(saved!==trial);
    await el('look-before').tap();
    await take('walk-saved',saved);
    await el('cut').tap();
    await el('look-before-image').waitFor();
    assert.equal(await el('look-wipe').inputValue(),'100');
    await take('walk-now',trial);
    const pad=await el('pad').boundingBox();
    await page.mouse.move(pad.x+pad.width*.5,pad.y+pad.height*.88);
    await page.mouse.down();
    try{await el('at').filter({hasText:'Floor 2'}).waitFor();}
    finally{await page.mouse.up();}
    await el('cut').tap();
    await match(trial);
    assert.equal(await el('scrub').inputValue(),'53');
    assert.ok(await el('keep').locator('button').isEnabled());
    assert.equal(await el('look-wipe').inputValue(),'100');
    assert.equal(store.locationWalks.list(p,place.id).length,1);
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
  });

test('compare the lens and stair lights on a held frame, then save just the new route',{skip:!chrome},async t=>{
  const ctx=await make(t),{accessKey,origin,store,p,path,key,place,send}=ctx;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(9500);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=id=>page.locator('#'+id);
  const start=store.locationWalks.open(p,place.id,key);
  const post=path.slice(0,-key.length-1);
  for(const picture of ['-1','0','108','03','2.2']){
    const body={record:JSON.stringify({...start.fields,light:'lantern'}),picture};
    assert.equal((await send(post,body)).status,400);
  }
  await page.goto(origin+path+'#picture-54');
  await el('clock').filter({hasText:'Frame 54'}).waitFor();
  const still=()=>el('stage').evaluate(n=>n.toDataURL());
  const before=await still();
  await el('lens').selectOption('65');
  await el('light').selectOption('lantern');
  await el('look-before-image').waitFor();
  assert.equal(await el('scrub').inputValue(),'53');
  assert.ok(!await el('deliver').isVisible());
  assert.match(await el('look-left').innerText(),/81° · Dusk/);
  assert.match(await el('look-right').innerText(),/65° · Stair lights/);
  await el('look-before').tap();
  assert.equal(await el('look-wipe').inputValue(),'100');
  const image=()=>el('look-before-image').evaluate(n=>n.toDataURL());
  assert.equal(await image()===before,true,'Full reveal matches the saved camera and light');
  await el('look-after').tap();
  assert.ok(!await el('look-before-image').isVisible());
  assert.ok(await still()!==before);
  await el('look-split').tap();
  assert.equal(await el('look-wipe').inputValue(),'50');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('look-reset').tap();
  assert.equal(await el('scrub').inputValue(),'53');
  assert.equal(await el('light').inputValue(),'blue');
  assert.ok(!await el('look-match').isVisible());
  await page.waitForFunction(first=>document.querySelector('#stage').toDataURL()===first,before);
  assert.equal(store.locationWalks.list(p,place.id).length,1);
  await el('light').selectOption('lantern');
  await el('look-before-image').waitFor();
  assert.ok(await still()!==before);
  await el('keep').locator('button').tap();
  await page.waitForURL(url=>url.hash==='#picture-54'&&!url.pathname.endsWith(key));
  await el('clock').filter({hasText:'Frame 54'}).waitFor();
  assert.equal(await el('light').inputValue(),'lantern');
  assert.ok(!await el('look-match').isVisible());
  const rows=store.locationWalks.list(p,place.id);
  assert.equal(rows.length,2);
  assert.deepEqual(store.locationWalks.open(p,place.id,rows[0].id).frames,start.frames);
  assert.deepEqual(store.locationWalks.open(p,place.id,key),start);
  assert.deepEqual(errors,[]);
});
