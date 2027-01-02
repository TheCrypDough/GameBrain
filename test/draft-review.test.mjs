import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid,createHash} from 'node:crypto';
import {mkdtemp,rm,realpath,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';

import {chromium} from 'playwright-core';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createLibraryFiles} from '../src/library-files.mjs';
import {draftSubject,draftReturn} from '../src/assembly/draft-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';

const noop=()=>{};
async function drafts(store,p,dir){
  let bytes=Buffer.from('Two versions');
  if(dir){
    const path=join(dir,'test.mp4');
    await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24',
      '-frames:v','48','-threads','2','-c:v','libx264',path]);
    bytes=await readFile(path);
  }
  const sha256=createHash('sha256').update(bytes).digest('hex');
  async function pin(title){
    const file=uuid();
    if(dir)await writeFile(join(dir,file),bytes);
    const {assetId}=store.library.save(null,{title,credit:'Unknown',rights:'Private',label:'Wide'},
      {id:file,filename:'harbor.mp4',kind:'video',preview:'video/mp4',size:bytes.length,sha256});
    store.library.pin(p,assetId,file);
    return file;
  }
  const left=await pin('Lighthouse'),right=await pin('Investigator');
  async function save(title,shots){
    const request=uuid();
    await store.content.assembly.saveDraft(p,{request,title,shots:JSON.stringify(shots),format:'landscape',parent:''},noop,noop);
    return request;
  }
  const a=await save('Unannounced release',[[left,0,1000],[right,0,1000]]);
  const b=await save('An unlocked door',[[left,0,1000],[left,1000,2000],[right,0,500]]);
  return a+'.'+b;
}

test('draft comparison pins an ordered pair and a changed interval, including a longer ending',async t=>{
  const {store,other,send}=await studio(t,{libraryFiles:{checkFootage:noop}});
  const p=store.createProject({title:'Island',creator:'One',media:'game',description:'Secret'});
  const base='/studio/projects/'+p;
  const pair=await drafts(store,p);
  const subject=draftSubject(pair,2000);
  const review=studioWorkReview(store,p,subject);
  assert.deepEqual(review.crew,['editor','continuity-editor','gameplay-designer']);
  assert.match(review.question,/B continues/);
  assert.doesNotMatch(review.question,/A · 2\.000 s \/|Unannounced|Investigator|Secret/);
  assert.ok(!review.parts.starter.editor.includes('A · 2.000 s'));
  assert.equal(reviewPart(review,review.question+' Also, why?',review.crew[0]),undefined);
  assert.throws(()=>studioWorkReview(store,other,subject));
  for(const bad of [1001,'01000','',0,'1000.5'])assert.throws(()=>studioWorkReview(store,p,draftSubject(pair,bad)));
  const path=base+draftReturn(subject).split('#')[0];
  assert.equal((await send(path+'&at=1000')).status,400);
  const first=uuid(),second=uuid();
  for(const id of [first,second]){
    assert.equal((await send(base+'/canvas',{id,studioWork:subject,brief:'Test note '+id})).status,303);
  }
  const older=base+draftReturn(subject,'brief.'+first);
  const html=await (await send(older)).text();
  assert.ok(html.includes('Test note '+first)&&html.includes('Later discussion')&&!html.includes('Test note '+second));
  assert.equal((await send(older.replace('at=2000','at=1000'))).status,404);
  assert.equal((await send(older.replace(pair,pair.split('.').reverse().join('.')))).status,404);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const live=process.env.GAMEBRAIN_TEST_STARTER_OPENBOT;
test('a film team returns approved, watchable suggestions to one edit difference on mobile',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:live?240000:60000},async t=>{
  const runner={},packets=[];
  const dir=await mkdtemp(join(tmpdir(),'gb-watch-drafts-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const {store,send,origin,accessKey}=await studio(t,{runner,libraryFiles});
  const p=store.createProject({title:'Secret voyage',creator:'Hidden',media:'film',description:'Private'});
  const base='/studio/projects/'+p,pair=await drafts(store,p,dir),subject=draftSubject(pair,1000);
  const root=await mkdtemp(join(tmpdir(),'gb-starter-advice-'));
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      const side=format.properties.side.enum.at(-1);
      const answer={side,watch:format.properties.watch.enum[1]};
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
  const {missions}=store;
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
  for(const msg of packets){
    assert.doesNotMatch(msg,/Unannounced|Lighthouse|Investigator|Secret voyage|harbor.mp4|unlocked door|draftpair\./iu);
    assert.equal(Object.values(review.parts.asks).filter(q=>msg.includes(q)).length,1);
    assert.ok(!msg.includes(pair.split('.')[0]));
  }
  const {suggestions}=store.content.assembly.compare(p,pair,'1000','mission.'+mission).comparison.team;
  assert.equal(suggestions.length,3);
  assert.match(suggestions[0].check,/tap|notice first/iu);
  assert.match(suggestions[1].check,/moving detail|point to/iu);
  assert.match(suggestions[2].check,/what changed|feel the change/iu);
  for(const item of suggestions)assert.ok(item.trial,item.body);
  const path=base+draftReturn(subject,'mission.'+mission);
  const feed=await (await send(base+'/canvas')).text();
  assert.ok(feed.includes(path.replaceAll('&','&amp;')));
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
  const page=await ctx.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+path);
  const get=k=>page.locator('[data-as-'+k+']');
  assert.equal(await get('try').count(),3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  for(const [i,{trial}] of suggestions.entries()){
    await get('changes').selectOption('2000');
    assert.equal(await get('discussion').isVisible(),false);
    assert.ok((await get('ask').getAttribute('href')).endsWith('.2000'));
    await get('try').nth(i).tap();
    assert.equal(await get('changes').inputValue(),'1000');
    assert.equal(await get('discussion').isVisible(),true);
    assert.equal(await get('view').nth(trial.i).getAttribute('aria-pressed'),'true');
    assert.equal(await get('watch').nth(trial.i).locator('[data-cs-seek]').inputValue(),String(trial.ms));
  }
  await get('ask').tap();
  await page.locator('textarea[name=brief]').waitFor({state:'attached'});
  assert.ok(page.url().endsWith(subject));
  assert.deepEqual(errors,[]);
});
