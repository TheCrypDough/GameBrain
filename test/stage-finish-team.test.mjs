import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sameStagePicture} from './fixtures/stage-host.mjs';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,readFile,realpath,rm} from 'node:fs/promises';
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
import {createLibraryFiles} from '../src/library-files.mjs';
import {waveBlob} from '../src/voice-wave.js';
import {voiceFor} from '../src/figure/stage-voice.mjs';
import {validBeat} from '../src/figure/stage-acting.mjs';
import {actingTrial,actingReturn} from '../src/figure/stage-acting-review.mjs';
import {actingExercise,actingPick,actingAsks,practiceTakes,intentions} from '../src/figure/stage-acting-exercise.mjs';
import {coverage,wideRehearsal} from '../src/figure/stage.mjs';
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

async function stageTeam(t,live){
  const dir=await mkdtemp(join(tmpdir(),'gb-stage-team-'));
  const host={},packets=[];
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const {store,p,origin,accessKey,send,other}=await studio(t,{runner:host,libraryFiles});
  const {missions}=store;
  const roleBackend=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '3'.repeat(64)},
    async complete({format}){
      if(format.properties.move){
        const chosen=Object.fromEntries(Object.entries(format.properties).map(([key,f])=>[key,f.enum[packets.length%f.enum.length]]));
        return {complete:true,message:{role:'assistant',content:JSON.stringify(chosen)}};
      }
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
  const base=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10900);
  const at=k=>page.locator('[data-fs-'+k+']');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  return {store,p,origin,base,send,other,libraryFiles,packets,accept,page,errors,at};
}

test('the art team discusses two finishes on a phone and returns to the pinned frame',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:240000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_COLOR_OPENBOT;
  const {store,p,base,packets,accept,page,errors,at}=await stageTeam(t,live);
  const plan={...coverage(true),title:'Secret performance',style:stageProfile('comic')};
  const old=projectLook(store,p);
  plan.shots[2].look={...finishOnly(stageProfile('project',old.active)),mix:40,texture:'hatch'};
  const {take,id}=store.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:uuid()});
  const second=projectLook(store,p,old.base);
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

test('a wide rehearsal preserves inherited, original and custom shot colors without moving a cut',()=>{
  const plan={...coverage(true),style:stageProfile('comic')};
  plan.shots[1].look=null;
  plan.shots[2].look=finishOnly(stageProfile('neon'));
  const before=structuredClone(plan),wide=wideRehearsal(plan);
  assert.ok(!Object.hasOwn(wide.shots[0],'look'));
  assert.equal(wide.shots[1].look,null);
  assert.deepEqual(wide.shots[2].look,plan.shots[2].look);
  assert.deepEqual(wide.shots.map(s=>s.frames),plan.shots.map(s=>s.frames));
  assert.ok(wide.shots.every(s=>s.view==='stage'&&s.size==='full'));
  assert.deepEqual(plan,before);
});

test('acting choices respect the intent, the voice slot and time left for a reaction',()=>{
  const input={intent:'reveal',speaker:true,listener:true,room:1};
  for(const role of Object.keys(actingAsks)){
    const ex=actingExercise(role,input);
    assert.deepEqual(ex.format.properties.delay.enum,['0']);
    const proposal={move:'meet',reply:'recoil',dynamic:'quick',delay:'0',check:ex.format.properties.check.enum[0]};
    if(role==='facial-animator')proposal.expression='2';
    const body=ex.read(JSON.stringify(proposal));
    const pick=actingPick({testRole:role,body},input);
    const original={speaker:'meet',listener:'recoil',lag:0,power:82,span:16};
    assert.deepEqual(pick.beat,{...original,...(role==='facial-animator'&&{speakerFace:'relief',listenerFace:'surprise'})});
    if(role==='facial-animator'){
      assert.ok(!ex.read(JSON.stringify({...proposal,expression:'unknown'})));
      const earlier=body.replace(' · Speaker · Relief / Listener · Surprise','');
      assert.deepEqual(actingPick({testRole:role,body:earlier},input).beat,original);
    }
    assert.ok(!actingPick({testRole:role,body:body+' Extra'},input));
    assert.ok(!actingPick({testRole:role,body},{...input,listener:false}));
    assert.ok(!ex.read(JSON.stringify({...proposal,move:'other'})));
  }
  for(const intent of Object.keys(intentions))for(const flags of [[true,false],[false,true],[true,true]]){
    const choices=practiceTakes({...input,intent,speaker:flags[0],listener:flags[1]});
    assert.equal(choices.length,3);
    for(const {beat} of choices)assert.ok(validBeat({...beat,offset:0}));
  }
});

test('the acting team rehearses one saved line, combines two opinions and preserves the original on a phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:240000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_ACTING_OPENBOT;
  const {store,p,other,send,base,libraryFiles,packets,accept,page,errors,at}=await stageTeam(t,live);
  const bytes=Buffer.from(await waveBlob(Int16Array.from({length:48000},(_,i)=>Math.round(Math.sin(i*.039)*3000)),48000).arrayBuffer());
  const [pin]=await libraryFiles.retainGeneratedSet([{filename:'hidden-voice.wav',bytes}],
    ([file])=>[store.library.save(null,{title:'Private voice',label:'Private label',rights:'Synthetic test'},file)]);
  store.library.pin(p,pin.assetId,pin.versionId);
  const line=at=>voiceFor(pin.versionId,at);
  const plan={...coverage(true),title:'Hidden job',sound:{b:line(0),b2:line(28)}};
  const {take,id}=store.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:uuid()});
  const path=base+'/actors/'+take+'/stage/'+id;
  await page.goto(path);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await at('tab="voices"').tap();
  await at('speaker="b"').tap();
  await at('performances').selectOption('b2');
  await at('time').fill('40');
  await at('acting').locator('summary').tap();
  await at('intention').selectOption('conceal');
  await at('rehearse').tap();
  await page.locator('[data-film-stage]:not([inert]) [data-fs-acting-send]').waitFor();
  const subject=new URL(page.url()).searchParams.get('acting');
  const work=studioWorkReview(store,p,subject);
  assert.deepEqual(actingTrial(subject),{take,id,frame:39,slot:'b2',intent:'conceal'});
  assert.throws(()=>studioWorkReview(store,other,subject));
  for(const bad of [subject+'.other',subject.replace('b2.39.','b3.39.'),subject.replace('.39.','.999.'),subject.replace('conceal','unknown')])
    assert.throws(()=>studioWorkReview(store,p,bad));
  const local='/studio/projects/'+p+actingReturn(subject);
  assert.equal((await send(local,undefined,false)).status,303);
  assert.equal((await send(local.replace('#','&discussion=mission.'+uuid()+'#'))).status,404);
  assert.equal(await at('performances').inputValue(),'b2');
  assert.equal(await at('time').inputValue(),'40');
  assert.equal(await at('acting-seat').count(),6);
  const pixels=()=>at('view').evaluate(c=>c.toDataURL());
  // The stage becomes interactive before the recording is ready. Capture
  // the same lip-synced frame on both sides of the camera switch.
  await page.waitForFunction(()=>!document.querySelector('[data-fs-wave]').hidden);
  const both=await pixels();
  const display=await at('view').boundingBox();
  assert.ok((await at('cast-view').boundingBox()).y>=display.y+display.height-1,'Camera controls stay clear of the actors');
  await at('monitor-mode="cut"').tap();
  const cut=await pixels();
  const exportFrame=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),at('still').tap()]);
    return readFile(await file.path());
  };
  const image=await exportFrame();
  assert.notEqual(cut,both);
  await at('monitor-mode="faces"').tap();
  const pair=await pixels();
  assert.notEqual(pair,both);
  assert.notEqual(pair,cut);
  assert.deepEqual(await exportFrame(),image);
  assert.ok(await sameStagePicture(at('view'),pair));
  assert.equal(await at('monitor-frame').textContent(),'f 40');
  assert.equal(await at('view').evaluate(c=>c.width/c.height),2);
  assert.ok(await at('monitor-labels').isVisible());
  await at('monitor-next').tap();
  assert.equal(await at('time').inputValue(),'41');
  assert.ok(!await sameStagePicture(at('view'),pair));
  await at('monitor-back').tap();
  assert.ok(await sameStagePicture(at('view'),pair));
  await at('tab="camera"').tap();
  assert.ok(await sameStagePicture(at('view'),cut));
  assert.ok(await at('cast-view').isHidden()&&await at('monitor-labels').isHidden());
  await at('tab="voices"').tap();
  assert.ok(await sameStagePicture(at('view'),pair));
  await at('monitor-mode="stage"').tap();
  assert.ok(await sameStagePicture(at('view'),both));
  const starting=at('practice').locator('[data-fs-apply-role="both"]');
  assert.equal(await starting.count(),3);
  await starting.nth(0).tap();
  assert.ok(await at('acting-send').isDisabled());
  assert.equal(await at('beat-speaker').inputValue(),'hesitate');
  assert.equal(await at('beat-speaker-face').inputValue(),'smile');
  await at('practice').locator('[data-fs-apply-role="faces"]').nth(1).tap();
  assert.equal(await at('beat-speaker').inputValue(),'hesitate');
  assert.equal(await at('beat-listener-face').inputValue(),'surprise');
  await at('original-acting').tap();
  assert.ok(await at('save').isDisabled());
  assert.equal(packets.length,0);
  await at('acting-send').tap();
  const links=at('acting-sent').locator('a');
  await links.first().waitFor();
  const mission=(await links.first().getAttribute('href')).split('/').at(-1);
  assert.equal(packets.length,0);
  await accept(mission,6);
  const replies=store.stageDirection.acting(p,subject,'mission.'+mission).post.replies;
  assert.equal(replies.length,6);
  for(const r of replies){
    assert.ok(r.pick,r.body);
    if(live)console.log(r.author+' · '+r.pick.title+' · '+r.pick.detail);
  }
  for(const prompt of packets){
    assert.equal(Object.values(work.parts.asks).filter(q=>prompt.includes(q)).length,1);
    for(const secret of [p,take,id,pin.versionId,plan.title,'Private voice','Private label','hidden-voice.wav',subject])
      assert.ok(!prompt.includes(secret));
  }
  assert.ok(packets.length>=6);
  const canvas=await (await send('/studio/projects/'+p+'/canvas')).text();
  assert.ok(canvas.includes('acting='+subject));
  await links.last().tap();
  await page.locator('[data-film-stage]:not([inert]) [data-fs-acting-reply]').first().waitFor();
  const one=at('acting-reply').first(),two=at('acting-reply').nth(1);
  await one.locator('summary').tap();
  assert.ok(await one.locator('[data-fs-acting-pick]').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
  await one.locator('[data-fs-apply-role="both"]').tap();
  await two.locator('summary').tap();
  await two.locator('[data-fs-apply-role="listener"]').tap();
  assert.equal(await at('beat-speaker').inputValue(),replies[0].pick.beat.speaker);
  assert.equal(await at('beat-listener').inputValue(),replies[1].pick.beat.listener);
  assert.equal(await two.locator('[data-fs-apply-role="listener"]').getAttribute('aria-pressed'),'true');
  assert.ok((await at('acting-live').textContent()).includes('B · '));
  await at('edit-acting').tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('line-unit="at"').fill('23');
  assert.ok(await at('original-acting').isDisabled());
  await at('undo').tap();
  const before=page.url();
  await at('save').tap();
  await page.waitForURL(u=>u.href!==before);
  const copy=store.filmStage.open(p,take,page.url().split('/').at(-1)).plan;
  const response=replies[1].pick.beat;
  assert.ok(replies.some(row=>row.testRole==='facial-animator'&&row.pick?.beat.listenerFace));
  assert.deepEqual(copy.sound.b2.beat,{...replies[0].pick.beat,listener:response.listener,offset:11,
    ...(response.listenerFace&&{listenerFace:response.listenerFace})});
  assert.deepEqual(copy.sound.b,plan.sound.b);
  assert.deepEqual(store.filmStage.open(p,take,id).plan,plan);
  assert.equal(store.stageDirection.actingHistory(p,take,id).length,1);
  assert.deepEqual(errors,[]);
});
