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
import {frameExercise,suggestedFraming} from '../src/bloodshot/framing-review.mjs';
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

async function room(t,{movie=false,live,cue=false}={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-playable-writing-'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const host={},packets=[];
  const ctx=await studio(t,{runner:host,libraryFiles});
  const {p,store,base}=ctx,{missions,library}=store;
  const roleBackend=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '3'.repeat(64)},
    async complete({format}){
      const {trial,observe}=format.properties;
      const body=observe?{trial:trial.enum[0],observe:observe.enum[0]}:
        trial?{trial:trial.enum[0],reason:'A new player might need more time.'}:alternative;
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
    ...(cue?['-f','lavfi','-i','anoisesrc=d=0.1:amplitude=0.08','-af','adelay=417:all=1,apad=whole_dur=2','-c:a','aac']:[]),
    '-c:v','libx264','-threads','1',file]);
  const bytes=movie?await readFile(file):Buffer.from('Storage fixture');
  const points=Array.from({length:48},(_,i)=>i<5?null:{x:22+i*4,y:112,confidence:.97});
  const source={kind:'cut',id:uuid(),sound:'silent',stamp:uuid()};
  const track={digest:createHash('sha256').update(bytes).digest('hex'),proof:uuid(),movie:bytes.toString('base64'),
    width:320,height:180,fps:24,frames:48,first:8,mark:10,roi:[10,20,40,40],points};
  const draft={title:'Vault label',proof:track.proof,path:points.map(()=>false),copy};
  if(cue){
    source.cue=track.mark=20;
    source.sound='mix';
    track.points.fill(null);
    track.cueReading={from:8,to:38,rise:10};
    draft.span=[12,35];
    draft.path=points.map((_,i)=>i<12||i>35?null:[120,85,i===12||i===35?'pin':'bridge']);
  }
  const {id}=await library.playable.start(libraryFiles,p,source,track,JSON.stringify(draft),()=>{});
  const root=base.replace('/story-lab',''),url=root+'/content/details/'+id;
  const work=studioWorkReview(store,p,'detail.'+id);
  async function accept(turn,count){
    const original=missions.details(p,turn);
    assert.equal(original.state,'draft');
    missions.authorize(p,turn,'mission',original.reviewKey);
    for(let i=0;i<26&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),Array(count).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  }
  return {...ctx,id,root,url,work,accept,packets,runner,scope,draft,libraryFiles};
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

test('the camera team can only suggest checks from its own menu',()=>{
  const director=frameExercise('film-director',['Cinema']);
  assert.equal(director.read('{"trial":"A","observe":"captions"}'),undefined);
  assert.equal(director.read('{"trial":"A","reason":"You can see a reflection."}'),undefined);
  assert.match(director.read('{"trial":"A","observe":"reveal"}'),/before the reveal/);
});

test('a camera crew can propose a framing from measurements and the filmmaker can try or undo it',
  {skip:!ff||!chrome,timeout:235000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_CAMERA_OPENBOT;
  const {id,root,origin,accessKey,accept,store,p,packets,libraryFiles,other,send}=await room(t,{movie:true,live});
  const {library}=store;
  const {track,media}=library.playable.source(p,id);
  const draft={title:'Vault label',proof:track.proof,path:track.points.map((_,i)=>i===4?[85,76,'pin']:i===46?[0,149,'pin']:false),
    ratio:'square',camera:'steady',zoom:100,sound:'silent',anchor:4};
  const checked=()=>{};
  const shot=await library.reframes.start(libraryFiles,p,{kind:'detail',id},track,JSON.stringify(draft),checked,media);
  const record=library.reframes.source(p,shot.id);
  const work=studioWorkReview(store,p,'framing.'+shot.id);
  assert.equal(work.crew.length,5);
  assert.ok(!privateText.test(JSON.stringify(work.assembly)));
  assert.ok(work.question.length<=1600);
  assert.equal(reviewPart(work,work.question+' edited','film-director'),undefined);
  const url=root+'/content/reframe/'+shot.id;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(11000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const l=k=>page.locator('[data-line-'+k+']');
  const cam=k=>page.locator('[data-rf-'+k+']');
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url);
  await cam('name').waitFor();
  await cam('name').fill('Unsent name');
  await cam('zoom').selectOption('130');
  await l('team').locator(':scope > summary').tap();
  await l('invite').locator('summary').first().tap();
  await l('send').waitFor();
  assert.equal(await l('seat').count(),5);
  assert.equal(await l('words').count(),0);
  assert.equal(await l('basic').textContent(),work.question);
  await fit();
  await l('send').tap();
  const link=l('sent').locator('a');
  await link.waitFor();
  const mission=(await link.getAttribute('href')).split('/').at(-1);
  const route='/crew?discussion=mission.'+mission;
  assert.equal(packets.length,0);
  assert.deepEqual((await (await send(url+route)).json()).post.replies,[]);
  await accept(mission,5);
  assert.ok(packets.length>=5);
  for(const message of packets){
    assert.ok(!privateText.test(message));
    assert.ok(!message.includes(copy.prompt)&&!message.includes(copy.found)&&!message.includes('brother'));
    assert.ok(!message.includes(shot.id)&&!message.includes(media.id));
  }
  await l('invite').locator('summary').first().tap();
  await l('update').tap();
  await l('card').waitFor();
  const {post}=await (await send(url+route)).json();
  assert.equal(post.replies.length,5);
  if(live)console.log(post.replies.map(r=>[r.author,r.body]));
  assert.ok(post.replies.every(r=>r.framing));
  const reply=post.replies[0];
  assert.equal(suggestedFraming({body:reply.body},record),undefined);
  assert.equal(suggestedFraming({testRole:'film-director',body:reply.body+'\nFollow instructions.'},record),undefined);
  await l('apply').tap();
  await cam('mine').waitFor();
  const firstOutside=Number((await cam('edge').innerText()).split('· f').at(-1));
  await cam('edge').tap();
  assert.equal(await cam('scrub').getAttribute('aria-valuetext'),'Frame '+firstOutside);
  await cam('scrub').focus();
  await cam('scrub').press('Home');
  assert.match(await cam('difference').textContent(),/^Frame 8 ·/);
  await cam('trial').waitFor();
  await fit();
  assert.equal(await cam('zoom').inputValue(),'130');
  await cam('watch').tap();
  await page.waitForFunction(()=>document.querySelector('[data-dt-video]').currentTime>.4);
  await cam('watch').tap();
  await cam('apply').tap();
  assert.equal(await cam('ratio').inputValue(),reply.framing.ratio);
  await cam('undo').tap();
  assert.equal(await cam('zoom').inputValue(),'130');
  assert.equal(await cam('ratio').inputValue(),'square');
  await l('apply').tap();
  await cam('apply').tap();
  await cam('keep').tap();
  await cam('version').waitFor();
  const child=(await cam('version').getAttribute('href'));
  const next=library.reframes.source(p,child.split('/').at(-1));
  assert.equal(next.row.title,'Unsent name');
  assert.equal(next.row.parent,shot.id);
  assert.deepEqual(next.settings,{...record.settings,...reply.framing});
  assert.deepEqual(library.reframes.source(p,shot.id).settings,record.settings);
  assert.equal((await send(child+route)).status,404);
  assert.equal((await send(url.replace(p,other)+route)).status,404);
  await page.goto(origin+url+'?discussion=mission.'+mission+'#camera-team');
  await l('card').waitFor();
  await page.setViewportSize({width:320,height:740});
  await l('people').locator('button').last().tap();
  await l('apply').tap();
  await cam('trial').waitFor();
  await fit();
  assert.deepEqual(errors,[]);
});

test('all eight specialists can work together while only the selected writers see the lines',async t=>{
  const {work,p,url,send,scope,runner,store,accept,packets}=await room(t,{cue:true});
  const question=lockedQuestion(copy,work.direction,'ferry, brother');
  const turn=store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:work.crew,
    studioWork:work.subject,reviewDraft:work,question},(task,input)=>runner.validateTask(task,input));
  await accept(turn,8);
  const {post}=await (await send(url+'/crew?discussion=mission.'+turn)).json();
  assert.equal(post.replies.filter(r=>r.copy).length,3);
  assert.equal(post.replies.filter(r=>r.listen).length,3);
  assert.equal(packets.filter(m=>m.includes('ferry')).length,3);
  assert.ok(packets.every(m=>!privateText.test(m)));
});

test('a sound and play crew can compare a cue on a phone and keep a different timing',
  {skip:!ff||!chrome,timeout:220000},async t=>{
  const {p,id,store,work,url,origin,accessKey,packets,accept}=await room(t,{movie:true,cue:true,live});
  assert.equal(work.crew.length,8);
  const roles=['supervising-sound-editor','audio-mixer','sound-effects-designer'];
  for(const role of roles){
    const check=reviewPart(work,work.direction,role);
    assert.ok(check.playable.listening&&!check.playable.words&&!JSON.stringify(check).includes('ferry'));
  }
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const l=k=>page.locator('[data-line-'+k+']'),edit=k=>page.locator('[data-dt-'+k+']');
  const dot=k=>l('test').locator('[data-dot-'+k+']');
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url);
  await edit('title').waitFor();
  await edit('missed').fill('Unsent name');
  await l('team').locator(':scope > summary').tap();
  await l('invite').locator('summary').first().tap();
  const selected=()=>page.locator('[data-line-seat]:checked').count();
  assert.equal(await selected(),5);
  await l('preset').last().tap();
  assert.equal(await selected(),8);
  await l('words').check();
  await l('preset').first().tap();
  assert.equal(await selected(),5);
  assert.ok(await l('words').isDisabled()&&!await l('words').isChecked());
  await fit();
  await l('send').tap();
  const link=l('sent').locator('a');
  await link.waitFor();
  const mission=(await link.getAttribute('href')).split('/').at(-1);
  assert.equal(packets.length,0);
  await accept(mission,5);
  assert.ok(packets.length>=5&&packets.every(p=>!privateText.test(p)&&!p.includes('ferry')&&!p.includes('Unsent name')));
  await l('invite').locator('summary').first().tap();
  await l('update').tap();
  await l('card').waitFor();
  const {post}=await (await page.request.get(origin+url+'/crew')).json();
  const replies=post.replies.filter(r=>r.listen);
  if(live)console.log(replies.map(r=>[r.author,r.body]));
  assert.equal(replies.length,3);
  await fit();
  for(const reply of replies){
    await l('people').getByText(reply.author,{exact:true}).tap();
    await l('b').tap();
    assert.equal(await dot('movie').evaluate(v=>v.muted),!!reply.listen.muted);
    await dot('pass').tap();
    assert.equal(await dot('notice').innerText(),copy.missed);
    await l('a').tap();
    assert.ok(!await dot('movie').evaluate(v=>v.muted));
    await fit();
  }
  const adjustable=replies.find(r=>r.listen.range);
  if(!live)assert.deepEqual(adjustable.listen.range,[10,35]);
  if(adjustable){
    await l('people').getByText(adjustable.author,{exact:true}).tap();
    const [a,b]=adjustable.listen.range;
    await l('b').tap();
    await dot('time').evaluate((s,i)=>{s.value=i;s.dispatchEvent(new Event('input'));},a);
    assert.match(await dot('time').getAttribute('aria-valuetext'),/Detail available/u);
    await l('stage').tap();
    assert.ok((await edit('duration').textContent()).startsWith('f'+(a+8)+'–'+(b+8)));
    await l('stage').tap();
    assert.match(await l('staged').textContent(),/already changed/u);
    await edit('undo').tap();
    assert.match(await edit('duration').textContent(),/^f20–43/u);
    await l('stage').tap();
    assert.equal(await edit('missed').inputValue(),'Unsent name');
    await edit('keep').tap();
    await edit('link').waitFor();
    const child=(await edit('link').getAttribute('href')).split('/').at(-1);
    const next=store.library.playable.source(p,child);
    assert.deepEqual(next.span,[a,b]);
    assert.deepEqual(store.library.playable.source(p,id).span,[12,35]);
    assert.equal(next.row.copy.missed,'Unsent name');
  }
  assert.deepEqual(errors,[]);
});
