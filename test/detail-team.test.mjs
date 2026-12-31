import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {lockedQuestion,hasPhrases} from '../src/bloodshot/word-lock.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {detailExercise,proposedLines} from '../src/bloodshot/detail-review.mjs';

const live=process.env.GAMEBRAIN_TEST_DETAIL_OPENBOT;
const copy={
  prompt:'One seat left on the ferry. Flash the light and your brother can take it.',
  found:'He sees your signal. You count the windows until you find his face.',
  missed:'You board alone. Just before the shore disappears, the lighthouse flashes back.'
};
const alternative={prompt:'Shine the lamp for your brother on the ferry?',found:'He waves through the last window.',missed:'His boots are still on the pier.'};
const privateText=/Unsent name|Hidden door|Secret ending|Vault label|Private book|private-roll|[a-f0-9]{64}/;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const ff=process.env.GAMEBRAIN_TEST_FFMPEG==='1';

async function room(t,{movie=false,live}={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-playable-writing-'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const host={},packets=[];
  const ctx=await studio(t,{runner:host,libraryFiles});
  const {p,store,base}=ctx,{missions,library}=store;
  const roleBackend=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '3'.repeat(64)},
    async complete({format}){
      const {trial}=format.properties;
      const body=trial?{trial:trial.enum[0],reason:'A new player might need more time.'}:alternative;
      return {complete:true,message:{role:'assistant',content:JSON.stringify(body)}};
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
  const scope=missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',actions:['plan'],
    agentIds:[studioLead.id,specialistConsultant.id]});
  const file=join(dir,'private-roll.mp4');
  if(movie)await promisify(execFile)('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=2',
    '-c:v','libx264','-threads','1',file]);
  const bytes=movie?await readFile(file):Buffer.from('Storage fixture');
  const points=Array.from({length:48},(_,i)=>i<5?null:{x:22+i*4,y:112,confidence:.97});
  const source={kind:'cut',id:uuid(),sound:'silent',stamp:uuid()};
  const track={digest:createHash('sha256').update(bytes).digest('hex'),proof:uuid(),movie:bytes.toString('base64'),
    width:320,height:180,fps:24,frames:48,first:8,mark:10,roi:[10,20,40,40],points};
  const draft={title:'Vault label',proof:track.proof,path:points.map(()=>false),copy};
  const {id}=await library.playable.start(libraryFiles,p,source,track,JSON.stringify(draft),()=>{});
  const root=base.replace('/story-lab',''),url=root+'/content/details/'+id;
  const work=studioWorkReview(store,p,'detail.'+id);
  async function accept(turn,count){
    const original=missions.details(p,turn);
    assert.equal(original.state,'draft');
    missions.authorize(p,turn,'mission',original.reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),Array(count).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  }
  return {...ctx,id,root,url,work,accept,packets,runner,scope,draft};
}

test('only shared proposals from writers on the exact saved version can be tried',async t=>{
  const {p,other,work,id,url,scope,accept,packets,runner,store,send,draft}=await room(t);
  assert.equal(work.crew.length,5);
  assert.ok(!work.question.includes(copy.found)&&work.direction.includes(copy.found));
  assert.ok(!reviewPart(work,work.direction+' edited',work.crew[0]));
  const locked=lockedQuestion(copy,work.direction,'ferry, brother');
  assert.ok(locked);
  assert.equal(lockedQuestion(copy,work.direction,'broth'),undefined);
  assert.equal(lockedQuestion(copy,work.direction,'another story'),undefined);
  assert.ok(hasPhrases(['Une Étoile polaire.'],['étoile polaire']));
  assert.ok(!hasPhrases(['The cart.'],['art']));
  assert.ok(hasPhrases(["The ferry's wake."],['ferry']));
  assert.ok(!hasPhrases(['The lamp’stand'],['lamp']));
  const part=reviewPart(work,locked,'game-writer');
  assert.deepEqual(part.playable.terms,['ferry','brother']);
  const check=reviewPart(work,locked,'playability-specialist');
  assert.ok(!JSON.stringify(check).includes('ferry'));
  assert.equal(reviewPart(work,locked+' go','game-writer'),undefined);
  const test=detailExercise('game-writer',part.playable);
  assert.equal(test.read(JSON.stringify({...alternative,prompt:'Turn on the lamp?'})),undefined);
  const form={...draft,copy:{...copy,found:'An alternate ending.'}};
  const v2=store.library.playable.revise(p,id,JSON.stringify(form));
  const ask=async withWords=>{
    const turn=store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:work.crew,
      studioWork:work.subject,reviewDraft:work,question:withWords?work.direction:work.question},
      (task,input)=>runner.validateTask(task,input));
    const route='/crew?discussion=mission.'+turn;
    const read=async()=>(await (await send(url+route)).json()).post;
    assert.deepEqual((await read()).replies,[]);
    await accept(turn,5);
    const post=await read();
    assert.equal(post.replies.length,5);
    assert.equal(post.replies.filter(row=>row.copy).length,withWords?3:0);
    if(withWords){
      assert.deepEqual(post.replies[0].copy,alternative);
      assert.ok(post.older);
    }
    assert.equal((await send(url.replace(id,v2.id)+route)).status,404);
    assert.equal((await send(url.replace(p,other)+route)).status,404);
    return route;
  };
  const earlier=await ask(false);
  assert.ok(packets.every(packet=>!packet.includes('ferry')));
  await ask(true);
  assert.equal(packets.filter(packet=>packet.includes('ferry')).length,3);
  for(const packet of packets){
    assert.doesNotMatch(packet,privateText);
    assert.ok(!packet.includes('alternate ending'));
    assert.equal(Object.values(work.parts.asks).filter(ask=>packet.includes(ask)).length,1);
  }
  const saved=await (await send(url+earlier)).json();
  assert.ok(saved.post.newer);
  const body=detailExercise('screenwriter',{words:true}).read(JSON.stringify(alternative));
  assert.deepEqual(proposedLines({body,withLines:['ferry'],testRole:'screenwriter'}),alternative);
  assert.equal(proposedLines({body,withLines:['lighthouse'],testRole:'screenwriter'}),undefined);
  for(const bad of [{body},{body,testRole:'screenwriter'},{body,withLines:[],testRole:'playability-specialist'},
    {body:body+'\nTry that.',withLines:[],testRole:'screenwriter'}])assert.equal(proposedLines(bad),undefined);
  assert.deepEqual(store.library.playable.open(p,id).copy,copy);
});

test('invite five specialists on a phone, rehearse the writing and borrow one line without replacing other work',
  {skip:!ff||!chrome,timeout:210000},async t=>{
  const {id,url,origin,accessKey,accept,store,p,packets}=await room(t,{movie:true,live});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const l=k=>page.locator('[data-line-'+k+']');
  const edit=k=>page.locator('[data-dt-'+k+']');
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url);
  await edit('title').waitFor();
  await edit('missed').fill('Unsent name');
  await l('team').locator(':scope > summary').tap();
  await l('invite').locator('summary').first().tap();
  await l('send').waitFor();
  assert.equal(await l('seat').count(),5);
  assert.ok(!(await l('basic').textContent()).includes(copy.found));
  await l('words').check();
  assert.ok((await l('writing').textContent()).includes(copy.found));
  await l('terms').fill('ice cream');
  assert.ok(await l('send').isDisabled());
  await l('terms').fill('ferry, brother');
  assert.ok(await l('send').isEnabled());
  await fit();
  await l('send').tap();
  const link=l('sent').locator('a');
  await link.waitFor();
  const mission=(await link.getAttribute('href')).split('/').at(-1);
  assert.equal(packets.length,0);
  await accept(mission,5);
  assert.ok(packets.every(p=>!privateText.test(p)));
  assert.ok(packets.filter(p=>p.includes(copy.found)).length>=3);
  await l('invite').locator('summary').first().tap();
  await l('update').tap();
  await l('card').waitFor();
  await fit();
  const replies=await (await page.request.get(origin+url+'/crew')).json();
  const choices=replies.post.replies.filter(r=>r.copy);
  if(live)console.log(replies.post.replies.map(r=>[r.author,r.body]));
  assert.equal(choices.length,3);
  assert.ok(choices.every(r=>hasPhrases(Object.values(r.copy),['ferry','brother'])));
  assert.ok(packets.filter(p=>/accessibility qa|playability specialist/iu.test(p)).every(p=>!p.includes('ferry')));
  assert.equal(await l('people').locator('button').count(),5);
  const proposal=choices[0].copy;
  await l('play').tap();
  await l('test').locator('[data-dot-pass]').tap();
  assert.equal(await l('test').locator('[data-dot-notice]').innerText(),proposal.missed);
  assert.equal(await edit('missed').inputValue(),'Unsent name');
  await l('all').tap();
  assert.equal(await edit('missed').inputValue(),proposal.missed);
  await l('revert').tap();
  assert.equal(await edit('missed').inputValue(),'Unsent name');
  await l('take').nth(1).tap();
  await l('read').tap();
  assert.equal(await edit('prompt').inputValue(),copy.prompt);
  assert.equal(await edit('found').inputValue(),proposal.found);
  assert.equal(await edit('missed').inputValue(),'Unsent name');
  await edit('keep').tap();
  await edit('link').waitFor();
  const child=await edit('link').getAttribute('href');
  assert.deepEqual(store.library.playable.open(p,id).copy,copy);
  const row=store.library.playable.open(p,child.split('/').at(-1));
  assert.deepEqual(row.copy,{prompt:copy.prompt,found:proposal.found,missed:'Unsent name'});
  await page.goto(origin+url+'?discussion=mission.'+mission+'#writing-team');
  await l('card').waitFor();
  await l('people').locator('button').last().tap();
  assert.ok(await l('message').isVisible());
  assert.ok(!await l('all').isVisible());
  await page.setViewportSize({width:320,height:740});
  await fit();
  assert.deepEqual(errors,[]);
});
