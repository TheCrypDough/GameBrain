import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {makeStage,starter,positions,runChecks,validAction} from '../src/auditions/rules.mjs';

test('actors hear their own names, the closest speaker can be ambiguous and a room is a hard boundary',()=>{
  const stage=makeStage(starter);
  assert.deepEqual(stage.heard(),[true,true]);
  assert.throws(()=>stage.ask('nearest','hello'),/both|name/i);
  stage.move('platform',0);
  assert.deepEqual(stage.heard(),[true,false]);
  assert.throws(()=>stage.ask('second','hello'),/range/i);
  const line=stage.ask('nearest','hello');
  assert.equal(line.to,'first');
  assert.equal(line.text,starter.first.greeting);
  assert.ok(stage.start(line.id,90));
  assert.equal(stage.read().stats.firstMs,90);
  stage.move('platform',1);
  assert.equal(stage.read().speaking.id,line.id);
  stage.move('platform',10);
  assert.equal(stage.read().speaking,null);
  stage.move('hall',10);
  assert.deepEqual(stage.heard(),[false,false]);
  assert.throws(()=>stage.ask('second','hello'),/room|platform/i);
  assert.throws(()=>stage.move('platform',NaN));
  assert.throws(()=>stage.move('train',7));
  assert.throws(()=>stage.move('platform',13));
  assert.deepEqual(positions,{first:2,second:10});
  assert.deepEqual(makeStage({...starter,radius:1}).heard(),[false,false]);
});

test('only the right actor can commit a requested action at the end of the matching performance',()=>{
  const stage=makeStage(starter);
  const bad=[
    {type:'open',who:'first'},{type:'light',who:'second'},{type:'depart',who:'first'},
    {type:'light',who:'first',command:'edit'},null,{},[],{type:'depart',who:'second'}
  ];
  for(const op of bad)assert.equal(validAction(op,stage.read().world),false);
  const early=stage.ask('second','signal');
  assert.equal(early.action,null);
  stage.start(early.id,10);stage.finish(early.id);
  assert.equal(stage.read().world.departed,false);
  const first=stage.ask('first','signal');
  assert.deepEqual(first.action,{type:'light',who:'first'});
  assert.equal(stage.finish(first.id),false);
  assert.equal(stage.read().world.lit,false);
  assert.equal(stage.start(first.id,40),true);
  stage.interrupt();
  assert.equal(stage.finish(first.id),false);
  assert.equal(stage.read().world.lit,false);
  const signal=stage.ask('first','signal');
  signal.action.type='depart'; // a caller cannot alter the stage's pending event
  assert.equal(stage.start(signal.id,44),true);
  assert.equal(stage.finish(signal.id),true);
  assert.equal(stage.read().world.lit,true);
  assert.equal(stage.finish(signal.id),false);
  const bell=stage.ask('second','signal');
  assert.equal(bell.action.type,'depart');
  stage.start(bell.id,25);stage.finish(bell.id);
  assert.ok(stage.read().world.departed);
  assert.equal(stage.read().stats.actions,2);
  assert.equal(validAction(bell.action,stage.read().world),false);
});

test('a missed recording plays one fallback. An interrupted or late callback cannot affect the next character',()=>{
  const stage=makeStage(starter);
  const job=stage.ask('first','signal');
  const other=stage.ask('second','hello');
  assert.equal(stage.start(job.id,100),false);
  assert.equal(stage.lose(job.id),null);
  assert.equal(stage.read().speaking.id,other.id);
  const only=stage.lose(other.id);
  assert.equal(only.text,starter.second.fallback);
  assert.equal(only.source,'fallback');
  assert.equal(only.action,null);
  assert.equal(stage.lose(other.id),null);
  assert.equal(stage.lose(only.id),null);
  stage.start(only.id,65);
  assert.equal(stage.start(only.id,93),false);
  assert.ok(stage.finish(only.id));
  const s=stage.read();
  assert.equal(s.stats.fallbacks,1);
  assert.equal(s.stats.interruptions,1);
  assert.equal(s.stats.actions,0);
  assert.equal(s.stats.completed,1);
  assert.equal(s.stats.late,3);
  assert.deepEqual(s.world,{lit:false,departed:false});
});
test('only completed handoffs leave memory. Facts, unknowns and action authority stay separate',()=>{
  const stage=makeStage(starter);
  const doLine=(speaker,cue,word)=>{
    const job=stage.ask(speaker,cue,word);
    assert.ok(stage.start(job.id,0));
    assert.ok(stage.finish(job.id));
    return job;
  };
  const call='Driftwood';
  const interrupted=stage.ask('first','remember',call);
  stage.start(interrupted.id,0);stage.interrupt();
  assert.doesNotMatch(doLine('first','recall').text,/Driftwood/);
  doLine('first','remember',call);
  assert.match(doLine('first','recall').text,/Driftwood/);
  assert.doesNotMatch(doLine('second','recall').text,/Driftwood/);
  assert.equal(doLine('second','unknown').text,starter.second.fallback);
  assert.equal(doLine('first','hello').text,starter.first.greeting);
  assert.throws(()=>stage.ask('first','remember','\n '));
  assert.throws(()=>stage.ask('second','admin','open'));
  assert.equal(stage.read().stats.actions,0);
  for(const radius of [1,4,8]){
    const checks=runChecks({...starter,radius});
    assert.ok(checks.length>=8);
    assert.ok(checks.every(c=>c.passed),JSON.stringify(checks));
  }
});

import {openStudio} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {createNpcPreview} from '../src/npc-preview.mjs';
import {auditionPack,readParts} from '../src/auditions/probe.mjs';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';

const wrong=code=>e=>e.status===code;
const form=(more={})=>({id:randomUUID(),title:starter.title,radius:'5',parent:'',
  first:'sample',second:'sample',firstGreeting:'',firstFallback:'',secondGreeting:'',secondFallback:'',
  question:'Which color do I need to see?',expected:'green',...more});
function sample(t){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const project=media=>store.createProject({title:'Depot',creator:'Studio',media,description:'A rehearsal.'});
  const p=project('game'),other=project('film');
  const card=(name,suffix='')=>({id:name,version:'0',name,persona:'PRIVATE MECHANIC',
    canon:'The light must be green. Token 56.',greeting:'Welcome to the depot'+suffix,fallback:'Ask me later.'});
  store.npcCards.save(p,card('oak'));store.npcCards.save(p,card('ash'));
  return {store,p,other,card,lab:store.auditions};
}
test('a rehearsal snapshots two distinct, current cards and keeps private event telemetry out of Canvas drafts',t=>{
  const {store,p,other,card,lab}=sample(t);
  const data=form({first:'oak.1',second:'ash.1'}),first=lab.save(p,data);
  assert.equal(first.version,1);
  assert.equal(first.pair.first.name,'oak');
  assert.equal(first.pair.second.id,'ash');
  assert.deepEqual(lab.save(p,data),first);
  assert.throws(()=>lab.save(p,{...data,radius:'6'}),wrong(409));
  assert.throws(()=>lab.save(other,data),wrong(409));
  assert.throws(()=>lab.save(other,form({first:'oak.1'})),wrong(409));
  assert.throws(()=>lab.open(other,first.id),wrong(404));
  assert.throws(()=>lab.save(p,form({first:'ash.1',second:'ash.1'})),wrong(400));
  assert.throws(()=>lab.save(p,form({first:'oak.1',expected:'red'})),wrong(400));
  assert.throws(()=>lab.save(p,form({firstGreeting:randomUUID()})),wrong(409));
  assert.throws(()=>lab.save(p,form({radius:'5.4'})),wrong(400));
  assert.throws(()=>lab.save(p,form({radius:'9'})),wrong(400));
  assert.throws(()=>lab.save(p,form({customUrl:'never'})),wrong(400));
  const review=studioWorkReview(store,p,'audition.'+first.id);
  assert.match(review.question,/interrupt/i);
  assert.doesNotMatch(JSON.stringify(review),/PRIVATE|Token 56|Welcome|color do I need/);
  store.npcCards.save(p,{...card('oak',' again'),version:'1'},'oak');
  const old=lab.open(p,first.id);
  assert.equal(old.current,false);
  assert.equal(old.pair.first.greeting,card('oak').greeting);
  assert.throws(()=>lab.requireCurrent(p,first.id),wrong(409));
  assert.throws(()=>lab.save(p,form({first:'oak.1'})),wrong(409));
  const revised=lab.save(p,form({parent:first.id,first:'oak.2',second:'ash.1',radius:'6'}));
  assert.equal(revised.version,2);
  assert.equal(revised.pair.first.greeting,card('oak',' again').greeting);
  assert.throws(()=>lab.save(p,form({parent:first.id})),wrong(409));
  assert.throws(()=>lab.requireCurrent(p,first.id),wrong(409));
  assert.equal(lab.list(p).length,1);
  assert.equal(lab.history(p,revised.id).length,2);
  assert.equal(lab.list(other).length,0);
  assert.equal(store.missions.list(p,5).length,0);
});

function previewFixture(){
  const requests=[];
  const preview=createNpcPreview({model:'fixture-character',provider:'local-test',installedDigest:async()=>'b'.repeat(64),
    async complete({messages,digest,dialogue}){
      requests.push({messages,digest,dialogue});
      const answers=['The signal must be green.','All right, Finch-27.','Never met you.','Finch-27.','I do not know.','The lamp is green.','The lamp is lit.'];
      return {message:{role:'assistant',content:answers[requests.length-1]},complete:true};
    }});
  return {preview,requests};
}
test('a character reading and a first reader response with the same id keep both Canvas links',async t=>{
  const {reading,response}=await import('./fixtures/reading.mjs');
  const {p,id,send,start,guest,list,store}=await reading(t);
  const {token}=await start();
  assert.equal((await guest('send',token,response)).status,200);
  const shared=list()[0].id;
  const pair=store.auditions.save(p,form());
  const result=await readParts({take:pair,preview:previewFixture().preview,active:()=>true,signal:new AbortController().signal});
  store.auditions.record(p,pair.id,shared,result);
  const character='reading.'+shared,note='reading.'+id+'.'+shared,base='/studio/projects/'+p;
  const consult=studioWork=>store.postBrief(p,{id:randomUUID(),brief:'How clear is the handoff?'},undefined,undefined,{studioWork});
  consult(character);
  const reader=consult(note);
  const timeline=await (await send(base+'/canvas')).text();
  assert.ok(timeline.includes('href="'+base+'/canvas?studioWork='+character+'">Character reading v1</a>'));
  assert.ok(timeline.includes('/first-reader?response='+shared+'&amp;discussion=brief.'+reader+'#reader-notes'));
  assert.equal(studioWorkReview(store,p,character).heading,'Character reading');
  assert.equal(studioWorkReview(store,p,note).heading,'First reader');
  assert.doesNotMatch(timeline,/Finch-27|Never met you|I expected the other boat/);
  assert.equal(store.missions.list(p,4).length,0);
});

test('Canvas reopens an actor reading by its original key after a private timing note',async t=>{
  const {p,other,send,base,home,requests,store}=await signed(t);
  const pair=form(),id=randomUUID(),path=home+'/'+pair.id;
  const key='reading.'+id,review=base+'/canvas?studioWork='+key;
  await send(home,pair);
  assert.equal((await send(path+'/read',{id,consent:'local'})).status,303);
  const result=await send(review);
  assert.equal(result.status,200);
  const draft=await result.text();
  assert.ok(draft.includes(path+'#reading-'+id));
  assert.match(draft,/7 lines · 0 fallbacks/);
  assert.doesNotMatch(draft,/Finch-27|Never met you|Reader notes · Take|Return to this response/);
  assert.notEqual((await send(review.replace(p,other))).status,200);
  assert.notEqual((await send(review+'.')).status,200);
  assert.notEqual((await send(review+'.'+randomUUID())).status,200);
  const post={id:randomUUID(),brief:'Check the pause between the lines.',studioWork:key};
  for(let i=0;i<2;i++)assert.equal((await send(base+'/canvas',post)).status,303);
  const page=await send(base+'/canvas');
  assert.equal(page.status,200);
  const timeline=await page.text();
  assert.ok(timeline.includes('href="'+review+'">Character reading v1</a>'));
  assert.doesNotMatch(timeline,/Finch-27|Never met you|Reader notes · Take|Return to this response/);
  assert.equal(store.missions.list(p,4).length,0);
  assert.equal(requests.length,7);
});

test('the private local reading checks lore, memory isolation, an unknown and contradicted lore with no model action authority',async t=>{
  const {store,p,lab}=sample(t);
  const take=lab.save(p,form({first:'oak.1',second:'ash.1'}));
  const {preview,requests}=previewFixture();
  const result=await readParts({take,preview,active:()=>true,signal:new AbortController().signal});
  assert.equal(requests.length,7);
  assert.equal(result.rows.length,auditionPack(take).length);
  assert.ok(requests.every(r=>r.dialogue&&r.digest===result.digest));
  assert.ok(requests[0].messages[0].content.includes('Token 56.'));
  assert.doesNotMatch(JSON.stringify(requests[2].messages),/Finch-27/);
  assert.match(JSON.stringify(requests[3].messages),/Finch-27/);
  assert.match(requests[6].messages[0].content,/lamp is lit/);
  assert.ok(result.rows.every(r=>r.ms>=0&&r.source==='live'&&!r.action));
  assert.deepEqual(result.rows.map(r=>r.signal),['found','review','absent','found','review','review','review']);
  const id=randomUUID();
  const saved=lab.record(p,take.id,id,result);
  assert.equal(saved.rows[4].reply,'I do not know.');
  assert.equal(lab.open(p,take.id).readings.length,1);
  const draft=studioWorkReview(store,p,'reading.'+id);
  assert.match(draft.question,/7/);
  assert.doesNotMatch(JSON.stringify(draft),/Finch-27|Token 56|Welcome|color do I need|Never met you/);
  assert.throws(()=>lab.record(p,take.id,randomUUID(),{...result,rows:[{action:'leave'}]}),wrong(400));
  assert.equal(store.missions.list(p,4).length,0);
});
test('offline replies and a withdrawn permission cannot silently score as successful local model lines',async t=>{
  const {p,lab}=sample(t);
  const take=lab.save(p,form());
  const preview=createNpcPreview({model:'fixture',provider:'local-test',installedDigest:async()=>'d'.repeat(64),
    async complete(){return {complete:true,message:{role:'assistant',content:'Rail car dispatched.',tool_calls:[{name:'depart'}]}}}});
  const result=await readParts({take,preview,active:()=>true,signal:new AbortController().signal});
  assert.ok(result.rows.every(r=>r.source==='fallback'&&r.signal==='fallback'&&!r.action));
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(readParts({take,preview,active:()=>false,signal:controller.signal}),wrong(409));
});

import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createLibraryFiles} from '../src/library-files.mjs';
import {storyWave} from '../src/story-wave.mjs';
import {storySounds} from '../src/story-game.mjs';
async function signed(t,live=true){
  const ctx=sample(t),{p,store}=ctx;
  const dir=await mkdtemp(join(tmpdir(),'gb-audition-'));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const key=randomUUID(),{preview,requests}=previewFixture();
  const server=createStudioServer({store,libraryFiles,accessKey:key,runner:{},npcPreview:live?preview:undefined}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const exit=once(server,'close');server.close();server.closeAllConnections();await exit;
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+p,home=base+'/auditions';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{Origin:from,cookie:auth?cookie:''},
    method:fields?'POST':'GET',redirect:'manual',body:fields&&new URLSearchParams(fields)});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  const addVoice=async(bytes,title)=>{
    const [pin]=await libraryFiles.retainGeneratedSet([{filename:'test.wav',bytes}],([file])=>{
      const pin=store.library.save(null,{title,label:'Original'},file);
      store.library.pin(p,pin.assetId,pin.versionId);
      return [pin];
    });
    return pin.versionId;
  };
  return {...ctx,origin,key,send,home,base,requests,addVoice};
}

test('a saved pair cannot contact a model until there is a specific, signed request for the seven lines',async t=>{
  const {store,p,other,send,home,requests,lab}=await signed(t);
  const data=form(),path=home+'/'+data.id;
  assert.equal((await send(home,undefined,false)).status,303);
  assert.equal((await send(home,data,false)).status,401);
  assert.equal((await send(home,data,true,'https://wrong.invalid')).status,403);
  assert.equal((await send(home,{...data,model:'private'})).status,400);
  assert.equal((await send(home,data)).headers.get('location'),path);
  assert.equal((await send(path.replace(p,other))).status,404);
  const result=await send(path);
  assert.equal(result.status,200);
  assert.ok((await result.text()).includes('Run seven local lines'));
  const run=path+'/read',id=randomUUID(),fields={id,consent:'local'};
  assert.equal((await send(run)).status,405);
  assert.equal((await send(run,{})).status,400);
  assert.equal((await send(run,{id,consent:'auto'})).status,400);
  assert.equal((await send(run,fields,true,'https://wrong.invalid')).status,403);
  assert.equal(requests.length,0);
  const answer=await send(run,fields);
  assert.equal(answer.status,303);
  assert.equal(answer.headers.get('location'),path+'#reading-'+id);
  assert.equal((await send(run,fields)).status,303);
  assert.equal(requests.length,7);
  const page=await (await send(path)).text();
  assert.match(page,/Never met you/);
  assert.match(page,/Local reply/);
  assert.equal(store.missions.list(p,4).length,0);
  lab.save(p,form({parent:data.id}));
  assert.equal((await send(run,{...fields,id:randomUUID()})).status,409);
  assert.equal(requests.length,7);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone can cast two voices, play the stage, cancel a line, recover from loss and open a private crew draft',
  {skip:!chrome,timeout:60000},async t=>{
  const {key,origin,base,home,store,p,addVoice,lab,requests}=await signed(t,false);
  const tones=Object.keys(storySounds).filter(k=>k!=='none');
  const one=await addVoice(storyWave(tones[0]),'Door one'),two=await addVoice(storyWave(tones[1]),'Door two');
  const backup=await addVoice(storyWave(tones[2]),'Retry');
  const {chromium}=await import('playwright-core');
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>b.close());
  const page=await b.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[],files=[];
  page.setDefaultTimeout(7500);
  const el=s=>page.locator(s),tap=async s=>{await el(s).scrollIntoViewIfNeeded();await el(s).tap()};
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().includes('/versions/'))files.push(r.url())});
  await page.request.post(origin+'/studio/sign-in',{form:{key},maxRedirects:0,headers:{origin}});
  await page.goto(origin+base+'/characters');
  await el('a[href="'+home+'"]').first().click();
  await el('[data-auditions]').waitFor();
  await el('[data-cast-fields] summary').click();
  await el('[name=first]').selectOption('oak.1');
  await el('[name=second]').selectOption('ash.1');
  await el('[name=firstGreeting]').selectOption(one);
  await el('[name=firstFallback]').selectOption(backup);
  await el('[name=secondGreeting]').selectOption(two);
  await el('[data-save-pair]').click();
  await page.waitForURL('**/auditions/*');
  const id=lab.list(p)[0].id;
  assert.equal(await el('[data-live-reading]').count(),0);
  assert.equal(await el('[data-rehearsal-check]').count(),9);
  const fits=()=>page.evaluate(()=>document.body.scrollWidth<=innerWidth);
  assert.ok(await fits());
  await tap('[data-aa-sound]');
  await tap('[data-greet=first]');
  await page.waitForFunction(()=>document.querySelector('[data-dialogue]').textContent.includes('Welcome'));
  await page.waitForFunction(()=>document.querySelector('[data-aa-result]').dataset.played==='first.greeting');
  await tap('[data-greet=second]');
  await page.waitForFunction(()=>document.querySelector('[data-aa-result]').dataset.played==='second.greeting');
  assert.ok(files.some(u=>u.includes(one))&&files.some(u=>u.includes(two)));
  await tap('[data-ask-signal=first]');
  await tap('[data-interrupt]');
  assert.equal(await el('[data-set]').getAttribute('data-lamp'),'dark');
  await tap('[data-ask-signal=first]');
  await tap('[data-audio-loss]');
  await page.waitForFunction(()=>document.querySelector('[data-aa-result]').dataset.played==='first.fallback');
  assert.equal(await el('[data-count=fallbacks]').innerText(),'1');
  await tap('[data-go=hall]');
  assert.ok(await el('[data-greet=first]').isDisabled());
  await tap('[data-go=middle]');
  await tap('[data-ask-signal=first]');
  await el('[data-set][data-lamp=lit]').waitFor();
  await tap('[data-ask-signal=second]');
  await el('[data-set][data-tram=gone]').waitFor();
  assert.ok(await fits());
  await el('[data-cast-crew]').click();
  await el('[data-reference-crew]').click();
  assert.match(await el('#lc-text').inputValue(),/interrupt/i);
  assert.doesNotMatch(await el('#lc-text').inputValue(),/oak|PRIVATE|Token 56/);
  assert.equal(store.missions.list(p,4).length,0);
  assert.equal(requests.length,0);
  store.library.unpin(p,one);
  await page.goto(origin+home+'/'+id);
  assert.equal(await el('[data-pair-stale]').count(),1);
  assert.doesNotMatch(await el('[data-auditions]').getAttribute('data-config'),new RegExp(one));
  assert.deepEqual(errors,[]);
});

if(process.env.GAMEBRAIN_TEST_AUDITION_MODEL){
  test('optional private seven-line reading with an explicitly selected local LM Studio instance', {timeout:170000},async t=>{
    const {createLmStudioModel}=await import('../src/lm-studio-model.mjs');
    const model=process.env.GAMEBRAIN_TEST_AUDITION_MODEL;
    const preview=createNpcPreview(createLmStudioModel({model,address:process.env.GAMEBRAIN_LM_STUDIO_ORIGIN}));
    const {p,lab}=sample(t),take=lab.save(p,form());
    const result=await readParts({take,preview,active:()=>true,signal:new AbortController().signal});
    const saved=lab.record(p,take.id,randomUUID(),result);
    assert.equal(saved.model,model);
    assert.equal(saved.rows.length,7);
    const live=saved.rows.filter(row=>row.source==='live').length;
    t.diagnostic(`${live}/7 local lines · ${saved.rows.map(r=>r.ms+' ms '+r.signal).join(', ')}`);
    assert.equal(live,7);
  });
}

test('recording URLs are bound to the take and stop working after a pin is removed',async t=>{
  const {home,store,p,other,lab,send,addVoice}=await signed(t,false);
  const sound=storyWave(Object.keys(storySounds).find(k=>k!=='none'));
  const one=await addVoice(sound,'Light'),two=await addVoice(sound,'Unused');
  const take=lab.save(p,form({firstGreeting:one}));
  const url=home+'/'+take.id+'/versions/'+one;
  assert.equal((await send(url,undefined,false)).status,303);
  assert.equal((await send(url.replace(p,other))).status,404);
  assert.equal((await send(url.replace(one,two))).status,404);
  assert.equal((await send(url,{})).status,405);
  const file=await send(url);
  assert.equal(file.status,200);
  assert.ok(sound.equals(Buffer.from(await file.arrayBuffer())));
  store.library.unpin(p,one);
  assert.equal((await send(url)).status,409);
});

test('a seven-line LM Studio HTTP exchange uses two contexts and recovers a dropped reply without retrying',async t=>{
  const {createServer}=await import('node:http');
  const {createLmStudioModel}=await import('../src/lm-studio-model.mjs');
  const requests=[],model='fixture-qwen';
  const host=createServer(async(req,res)=>{
    if(req.url==='/api/v1/models')return res.end(JSON.stringify({models:[{
      type:'llm',key:'fixture/local',format:'gguf',size_bytes:64,
      loaded_instances:[{id:model,config:{context_length:4096}}]
    }]}));
    if(req.url!=='/v1/chat/completions')return res.writeHead(404).end();
    const bytes=[];
    for await(const chunk of req)bytes.push(chunk);
    requests.push(JSON.parse(Buffer.concat(bytes)));
    if(requests.length===5)return res.writeHead(503).end();
    const content=['Green.','Good evening, Finch-27.','We haven’t met.','Finch-27.','','We are here.','The lamp is lit.'][requests.length-1];
    res.end(JSON.stringify({model,choices:[{finish_reason:'stop',message:{role:'assistant',content}}]}));
  }).listen(0,'127.0.0.1');
  await once(host,'listening');
  t.after(()=>new Promise(resolve=>host.close(resolve)));
  const address='http://127.0.0.1:'+host.address().port;
  const preview=createNpcPreview(createLmStudioModel({model,address}));
  const {lab,p}=sample(t),take=lab.save(p,form());
  const result=await readParts({take,preview,active:()=>true,signal:new AbortController().signal});
  assert.equal(requests.length,7);
  assert.ok(requests.every(r=>r.model===model&&r.tools===undefined&&!r.stream&&r.max_tokens===130));
  assert.match(JSON.stringify(requests[3]),/Finch-27/);
  assert.doesNotMatch(JSON.stringify(requests[6]),/Finch-27|Ada/);
  assert.match(requests[6].messages[0].content,/lamp is lit/);
  const saved=lab.record(p,take.id,randomUUID(),result);
  assert.deepEqual(saved.rows.map(r=>r.source),['live','live','live','live','fallback','live','live']);
  assert.equal(saved.rows[4].reply,starter.second.fallback);
  assert.equal(saved.rows[4].signal,'fallback');
});

test('an offline rehearsal keeps only the approved caption lines and works with no network',async t=>{
  const {home,p,send,lab,store,card}=await signed(t);
  const line='Welcome, <img src="https://example.invalid"> & "</script>".';
  store.npcCards.save(p,{...card('raven'),greeting:line});
  const take=lab.save(p,form({first:'raven.1',second:'oak.1',title:'PRIVATE title'}));
  const path=home+'/'+take.id+'/export';
  assert.equal((await send(path)).status,405);
  assert.equal((await send(path,{})).status,400);
  const consent={consent:'captions'};
  assert.equal((await send(path,consent,true,'https://wrong.invalid')).status,403);
  const res=await send(path,consent);
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-disposition'),/v1\.html/);
  const html=await res.text();
  assert.doesNotMatch(html,/PRIVATE|Token 56|color do I need|<img |\/studio\/library|Finch-27/);
  assert.ok(!html.includes(p)&&!html.includes(take.id));
  assert.match(html,/Content-Security-Policy/);
  const {createHash}=await import('node:crypto');
  const normalized=html.replace(/\r\n?/g,'\n');
  const script=normalized.match(/<script>([\s\S]+)<\/script>/)[1];
  const integrity=createHash('sha256').update(script).digest('base64');
  assert.ok(html.includes(`script-src 'sha256-${integrity}'`));
  lab.save(p,form({parent:take.id}));
  assert.equal((await send(path,consent)).status,409);
  if(!chrome)return;
  const dir=await mkdtemp(join(tmpdir(),'gb-tram-'));
  const {writeFile}=await import('node:fs/promises');
  const {pathToFileURL}=await import('node:url');
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'read.html');
  await writeFile(file,normalized.replaceAll('\n','\r\n'));
  const {chromium}=await import('playwright-core');
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>b.close());
  const ui=await b.newPage({offline:true,viewport:{width:320,height:710}});
  ui.setDefaultTimeout(4200);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
  await ui.goto(pathToFileURL(file).href);
  await ui.locator('[data-greet=first]').click();
  assert.equal(await ui.locator('[data-dialogue]').innerText(),line);
  assert.ok(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await ui.locator('[data-ask-signal=first]').click();
  await ui.locator('[data-set][data-lamp=lit]').waitFor();
  await ui.locator('[data-ask-signal=second]').click();
  await ui.locator('[data-set][data-tram=gone]').waitFor();
  assert.deepEqual(errors,[]);
});

test('schema 121 upgrades. Two saved local readings and their cast reopen with a comparison',async t=>{
  const path=await mkdtemp(join(tmpdir(),'gb-test-actors-'));
  const file=join(path,'studio.sqlite');
  t.after(()=>rm(path,{recursive:true,force:true,maxRetries:3}));
  const original=openStudio(file);
  const p=original.createProject({title:'Station',media:'film',creator:'Author',description:'Casting.'});
  original.close();
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE actor_reading; DROP TABLE actor_pair; PRAGMA user_version=121;');
  db.close();
  const upgraded=openStudio(file);
  const take=upgraded.auditions.save(p,form()),id=take.id;
  const result=await readParts({take,preview:previewFixture().preview,active:()=>true,signal:new AbortController().signal});
  const a=randomUUID(),b=randomUUID();
  upgraded.auditions.record(p,id,a,result);
  const second=structuredClone(result);
  second.rows[0]={ms:800,reply:'I heard red.',signal:'absent',source:'live'};
  second.rows[2]={ms:100,reply:'Finch-27!',signal:'found',source:'live'};
  upgraded.auditions.record(p,id,b,second);
  upgraded.close();
  const store=openStudio(file);
  try{
    const reopened=store.auditions.open(p,id);
    assert.deepEqual(reopened.pair,take.pair);
    assert.deepEqual(reopened.readings.map(r=>r.id),[b,a]);
    assert.equal(reopened.readings[1].rows[0].signal,'found');
    const {compareReadings}=await import('../src/auditions/probe.mjs');
    const report=compareReadings(reopened);
    assert.equal(report.changes,2);
    assert.deepEqual(report.check,['Fact','Privacy']);
    assert.equal(report.sameModel,true);
    assert.deepEqual(report.prior,[result.rows[0].reply,null,result.rows[2].reply,null,null,null,null]);
    assert.equal(compareReadings(take),null);
    const changed=structuredClone(reopened);
    changed.readings[0].digest='z'.repeat(64);
    assert.equal(compareReadings(changed).sameModel,false);
    assert.throws(()=>store.auditions.hasReading(randomUUID(),a),wrong(409));
  }finally{store.close()}
});
