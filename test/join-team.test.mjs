import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {openZip,previewSettings} from './fixtures/bloodshot.mjs';
import {createBloodshotPreview} from '../src/bloodshot/preview.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {joinExercise,matchTiming} from '../src/joins/exercise.mjs';
import {aims,timingMenu} from '../src/joins/menu.mjs';
import {compareTiming} from '../src/joins/crew-client.mjs';

const observation='Allow a beat to see the hand before the door swings open.';
const privateText=/Unsent name|Hidden door|Secret ending|Vault label|Private book|private-roll/;
async function rehearsal(t,{movie=false,live}={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-join-review-'));
  const libraryFiles=createLibraryFiles({sourceDirectory:dir,storageDirectory:join(dir,'library')});
  const host={},packets=[];
  const bloodshotPreview=createBloodshotPreview({...previewSettings,
    libraryFiles,scratchRoot:join(dir,'render')});
  const ctx=await studio(t,{runner:host,libraryFiles,bloodshotPreview});
  const {p,store,base}=ctx,{content,missions,library}=store;
  const roleBackend=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '3'.repeat(64)},
    async complete({format}){
      const {timing,check,order}=format.properties;
      if(order)return {complete:true,message:{role:'assistant',content:JSON.stringify({
        order:order.enum.includes('open')?'open':'keep',check:check.enum[0],reason:'An earlier look could build anticipation.'})}};
      return {complete:true,message:{role:'assistant',content:JSON.stringify({timing:timing.enum.includes('later')?'later':'saved',check:check.enum[0],reason:'A little space could make the next action clearer.'})}};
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
  const filename='private-roll.mp4',save=file=>library.save(null,{title:'Hidden door',label:'Vault label'},file);
  if(movie)await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi',
    '-i','testsrc2=size=320x180:rate=30:duration=3','-c:v','libx264','-threads','1',join(dir,filename)]);
  const {assetId,versionId}=movie?await libraryFiles.attach(filename,save):
    save({id:uuid(),kind:'video',filename,preview:'video/mp4',size:100,sha256:'8'.repeat(64)});
  library.pin(p,assetId,versionId);
  const id=content.create(p,{title:'Hidden door',format:'landscape'});
  for(const n of [0,1,0])content.addClip(p,id,{versionId,start:String(n),end:String(n+1)});
  const root=base.replace('/story-lab',''),url=root+'/content/cuts/'+id+'/joins';
  const {stamp,rate}=content.joins.open(p,id);
  const request={request:uuid(),stamp,rate,aim:'control',index:1,title:'Unsent name',
    trims:[[1,0],[2,1]],copyTracks:false,lock:[true,false],note:observation};
  const prepare=data=>content.joins.prepare(p,id,data);
  const draft=key=>studioWorkReview(store,p,'join.'+id+'.'+key);
  async function accept(turn,count){
    const original=missions.details(p,turn);
    assert.equal(original.state,'draft');
    missions.authorize(p,turn,'mission',original.reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),Array(count).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  }
  return {...ctx,scope,id,url,request,prepare,root,draft,runner,accept,packets};
}

test('a full sentence can explain a valid timing, with the same locks',()=>{
  const context={rate:30,room:[20,20],pair:[2,1],lock:[true,false]};
  const testRole='continuity-editor',exercise=joinExercise(testRole,context);
  const reply={timing:'later',check:'line',reason:'A still moment could give the audience time to place the pier before the camera starts to move again.'};
  assert.ok(reply.reason.length>80);
  const body=exercise.read(JSON.stringify(reply));
  assert.equal(matchTiming(context,{testRole,body}).reason,reply.reason);
  assert.equal(exercise.read(JSON.stringify({...reply,reason:'x'.repeat(181)})),undefined);
  assert.equal(exercise.read(JSON.stringify({...reply,timing:'earlier'})),undefined);
  assert.equal(matchTiming(context,{testRole:'editor',body}),undefined);
});

test('a cut rehearsal has its own private version, optional note, position and recovery link',async t=>{
  const {p,other,url,root,id,store,send,prepare,request,draft}=await rehearsal(t);
  for(const patch of [{index:2},{aim:'constructor'},{trims:[[2,9],[22,3]]},{note:'x'.repeat(381)},
    {stamp:'changed'},{lock:[1,0]},{other:true},{rate:24}])assert.throws(()=>prepare({...request,...patch}));
  const key=prepare(request),work=draft(key);
  assert.equal(prepare(request),key);
  assert.throws(()=>prepare({...request,note:''}),/different rehearsal/);
  assert.equal(work.crew.length,6);
  assert.ok(!work.question.includes(observation)&&work.direction.includes(observation));
  assert.doesNotMatch(JSON.stringify(work),privateText);
  assert.equal(work.parts.join.pair[0],2);
  const otherKey=prepare({...request,request:uuid(),aim:'dialogue',note:''});
  assert.equal(draft(otherKey).crew.length,5);
  assert.ok(!draft(otherKey).direction);
  assert.throws(()=>studioWorkReview(store,other,work.subject));
  assert.throws(()=>studioWorkReview(store,p,work.subject.replace(id,uuid())));
  assert.equal((await send(url+'?rehearsal='+key+'&rehearsal='+otherKey)).status,400);
  assert.equal((await send(url+'?rehearsal='+key,null,false)).status,303);
  const brief=store.postBrief(p,{id:uuid(),brief:'Act sooner <script>now()</script>'},undefined,undefined,{studioWork:work.subject});
  assert.equal((await send(url+'?rehearsal='+otherKey+'&discussion=brief.'+brief)).status,404);
  const html=await (await send(root+work.link)).text();
  assert.ok(html.includes('Act sooner &lt;script&gt;')&&!html.includes('<script>now()'));
  assert.ok((await (await send(root+'/canvas?studioWork='+work.subject)).text()).includes('Edit rehearsal'));
  const c=store.content,old=c.details(p,id);
  const {trims,title,copyTracks,stamp,rate}=request;
  const copy=c.joins.save(p,id,{request:uuid(),trims,title,copyTracks,stamp,rate,rehearsal:key});
  assert.equal(c.details(p,copy).trims.parent.settings.rehearsal,key);
  c.moveClip(p,id,old.clips[1].id,'up');
  const prior=await (await send(root+work.link)).text();
  assert.ok(prior.includes('Earlier rehearsal')&&prior.includes('Act sooner')&&!prior.includes('data-jt-try'));
  assert.throws(()=>prepare({...request,request:uuid()}),/timeline changed/);
});

test('each specialist sees only the approved intent, timing and optionally one observation',
  {timeout:240000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_EDIT_OPENBOT;
  const {store,p,id,scope,prepare,request,draft,accept,runner,packets}=await rehearsal(t,{live});
  const key=prepare(request),work=draft(key),c=store.content;
  for(const withNote of [false,true]){
    const offset=packets.length;
    const turn=store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:work.crew,
      studioWork:work.subject,reviewDraft:work,question:withNote?work.direction:work.question},
      (task,input)=>runner.validateTask(task,input));
    await accept(turn,work.crew.length);
    const {item,post}=c.joins.discussion(p,id,key,'mission.'+turn);
    assert.equal(post.replies.length,6);
    assert.ok(packets.length-offset>=6);
    for(const packet of packets.slice(offset)){
      assert.doesNotMatch(packet,privateText);
      assert.equal(packet.includes(observation),withNote);
      assert.equal(Object.values(work.parts.asks).filter(a=>packet.includes(a)).length,1);
    }
    for(const r of post.replies){
      assert.ok(r.pick?.reason,r.body);
      assert.equal(r.pick.end,2);
      const model=c.joins.open(p,id);
      const compare=edits=>compareTiming({...model,item,pick:r.pick,edits});
      assert.deepEqual(compare(request.trims).choice,[2,r.pick.start]);
      assert.ok(!compare([[1,1],[2,1]])&&!compare([[1,0],[3,1]]));
      if(live)console.log(r.author+' · '+r.body.split('\n')[0]+' · '+r.pick.reason);
    }
  }
  for(const aim of Object.keys(aims))assert.ok(timingMenu({...draft(key).parts.join,aim,lock:[true,true]}).length===1);
  assert.equal(c.list(p).length,1);
});


test('on a phone, save the rehearsal, ask six people, try one reply and undo',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:200000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_EDIT_OPENBOT;
  const {id,url,origin,accessKey,accept,store,p,packets}=await rehearsal(t,{movie:true,live});
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',r=>{if(new URL(r.url()).origin!==origin)errors.push('Unexpected request');});
  const j=k=>page.locator('[data-jt-'+k+']');
  const fitting=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url);
  await j('ahead').first().tap();
  await j('next').tap();
  await j('step').first().fill('2');
  await j('step').last().fill('1');
  await j('invite').locator('summary').tap();
  await j('aim').selectOption('control');
  await j('note').fill(observation);
  await j('lock').first().check();
  await fitting();
  await j('rehearse').tap();
  await page.waitForURL('**/joins?rehearsal=*#editorial-team');
  await j('ask').locator('summary').first().tap();
  assert.equal(await j('seat').count(),6);
  assert.ok(!((await j('brief').textContent()).includes(observation)));
  await j('share').check();
  assert.ok((await j('brief').textContent()).includes(observation));
  await fitting();
  await j('send').tap();
  const nav=j('sent').locator('a').first();
  await nav.waitFor();
  const mission=(await nav.getAttribute('href')).split('/').at(-1);
  assert.equal(packets.length,0);
  await accept(mission,6);
  assert.ok(packets.every(p=>p.includes(observation)&&!privateText.test(p)));
  await j('sent').locator('a').last().tap();
  await j('try').first().waitFor();
  assert.equal(await j('response').count(),6);
  await fitting();
  const trial=j('try').filter({hasText:'Try this timing'});
  const altered=await trial.count()>0;
  if(altered){
    await j('ab').locator('summary').first().tap();
    await fitting();
    const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download both timings'}).tap()]);
    assert.equal(download.suggestedFilename(),'gamebrain-team-timing-30fps.zip');
    assert.equal(await download.failure(),null);
    if(previewSettings.executable){
      await j('compare').tap();
      await page.waitForFunction(()=>!document.querySelector('[data-jt-compare]').disabled);
      assert.match(await j('ab-state').innerText(),/ready/);
      await j('a').tap();
      await page.waitForFunction(()=>document.querySelector('[data-jt-take]').readyState>=2);
      const a=await j('take').evaluate(v=>[v.src,v.duration]);
      await j('b').tap();
      await page.waitForFunction(src=>{const m=document.querySelector('[data-jt-take]');return m.src!==src&&m.readyState>=2;},a[0]);
      assert.equal(await j('take').evaluate(v=>v.duration),a[1]);
      assert.match(await j('ab-state').innerText(),/B · Team proposal/);
      await fitting();
    }
    await j('use').tap();
    await j('close').tap();
    await j('undo').tap();
    assert.equal(await j('step').last().inputValue(),'1');
    await j('ab').locator('summary').first().tap();
  }
  await (altered?trial:j('try')).first().tap();
  assert.equal(await j('choose').inputValue(),'1');
  assert.equal(await j('step').first().inputValue(),'2');
  const arrival=await j('step').last().inputValue();
  if(!live){
    assert.equal(arrival,'4');
    assert.match(await page.locator('.jt-choice').first().innerText(),/3 frames shorter than your rehearsal · about 100 ms/);
  }
  assert.equal(arrival!=='1',altered);
  assert.match(await page.locator('#jt-now').textContent(),/Proposal/);
  await j('other').tap();
  assert.match(await page.locator('#jt-now').textContent(),/Rehearsal/);
  await j('close').tap();
  if(altered)await j('undo').tap();
  assert.equal(await j('step').last().inputValue(),'1');
  await j('prev').tap();
  assert.equal(await j('step').first().inputValue(),'1');
  assert.equal(store.content.list(p).length,1);
  await j('title').fill('Try this later');
  await j('save').tap();
  await page.waitForURL('**/content/cuts/*#timeline');
  const copy=new URL(page.url()).pathname.split('/').at(-1);
  const info=store.content.details(p,copy);
  assert.equal(info.trims.parent.id,id);
  assert.deepEqual(info.trims.parent.settings.trims,[[1,0],[2,1]]);
  assert.equal(await page.getByText('Reopen rehearsal',{exact:true}).count(),1);
  assert.deepEqual(errors,[]);
});

test('Bloodshot projects carry only the selected shared timing, pinned footage and a fixed screening check',
  {skip:process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:65000},async t=>{
  const {p,other,url,id,store,send,prepare,request,draft,runner,scope,accept}=await rehearsal(t,{movie:true});
  const key=prepare(request),work=draft(key),c=store.content;
  const selected=prepare({...request,request:uuid(),aim:'gesture'});
  const turn=store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:work.crew,
    studioWork:work.subject,reviewDraft:work,question:work.direction},(task,input)=>runner.validateTask(task,input));
  const path=url.slice(0,-6)+'/bloodshot',pack=path+'?crew=pack';
  const fields={rehearsal:key,discussion:'mission.'+turn,stamp:request.stamp,rate:'30',choice:'editor.later'};
  assert.equal((await send(pack,fields,false)).status,401);
  assert.equal((await send(pack,fields)).status,409);
  await accept(turn,6);
  const replies=c.joins.discussion(p,id,key,fields.discussion).post.replies;
  fields.choice=replies[0].testRole+'.'+replies[0].pick.key;
  assert.match(fields.choice,/\.later$/);
  assert.equal((await send(pack.replace(p,other),fields)).status,404);
  assert.equal((await send(pack,{...fields,rehearsal:selected})).status,404);
  assert.equal((await send(pack,{...fields,choice:'editor.both'})).status,409);
  assert.equal((await send(pack,{...fields,rate:'24'})).status,409);
  assert.equal((await send(pack,{...fields,first:'3'})).status,400);
  assert.equal((await send(pack,{...fields,option:'earlier'})).status,400);
  const {files}=await openZip(await send(pack,fields),true);
  assert.deepEqual(Object.keys(files).sort(),['Compare.md','Read me.md','cut.json','media/source01.mp4','proposal.json','rehearsal.json']);
  const project=name=>JSON.parse(files[name+'.json']);
  const placements=name=>project(name).clips.map(c=>[c.at,c.in,c.duration]);
  assert.deepEqual(placements('cut'),[[0,0,30],[30,30,30],[60,0,30]]);
  assert.deepEqual(placements('rehearsal'),[[0,0,29],[29,30,28],[57,1,29]]);
  assert.deepEqual(placements('proposal'),[[0,0,29],[29,30,28],[57,4,26]]);
  assert.deepEqual(project('cut').markers,project('proposal').markers);
  const text=Object.entries(files).filter(([k])=>!k.startsWith('media/')).map(([,v])=>v.toString()).join('\n');
  assert.doesNotMatch(text,privateText);
  for(const value of [id,key,p,turn,fields.choice,observation,replies[0].pick.reason])assert.ok(!text.includes(value));
  assert.ok(text.includes(replies[0].pick.check));
  const response=await send(path+'?return=preview',{stamp:fields.stamp,project:files['proposal.json'].toString()});
  assert.equal(response.status,200);
  assert.equal((await response.json()).frames,83);
  assert.equal(c.list(p).length,1);
  c.moveClip(p,id,c.details(p,id).clips[1].id,'up');
  assert.equal((await send(pack,fields)).status,409);
});


test('a sequence rehearsal keeps original shot identities, clip lengths and the last playable moment',async t=>{
  const {store,p,id,other}=await rehearsal(t);
  const {content}=store,tools=content.joins.recut;
  const base=tools.open(p,id),{subject}=base;
  assert.equal(base.focus,1);
  assert.deepEqual(base.menu.map(m=>m.order),[[0,1,2],[1,0,2],[0,2,1]]);
  const guard=tools.open(p,id,{aim:'control'});
  assert.deepEqual(guard.menu.map(m=>m.order),[[0,1,2],[1,0,2]]);
  const draft=studioWorkReview(store,p,guard.subject);
  assert.equal(draft.crew.length,6);
  assert.doesNotMatch(JSON.stringify(draft),privateText);
  assert.throws(()=>studioWorkReview(store,other,guard.subject));
  for(const patch of [{aim:'prototype'},{shot:'0'},{shot:'4'},{subject:subject+'x'},{subject:subject.replace(id,uuid())}])
    assert.throws(()=>tools.open(p,id,patch));
  const request={title:'Show the reaction',request:uuid(),choice:'open',subject:guard.subject,tracks:'omit'};
  for(const patch of [{choice:'payoff'},{choice:'keep'},{tracks:'keep'},{discussion:'mission.'+uuid()}])
    assert.throws(()=>tools.save(p,id,{...request,...patch}));
  assert.equal(content.list(p).length,1);
  const brief=store.postBrief(p,{id:uuid(),brief:'A question <script>before the door</script>'},undefined,undefined,{studioWork:guard.subject});
  const token='brief.'+brief;
  const post=tools.open(p,id,{subject:guard.subject,token}).post;
  assert.equal(post.token,token);
  assert.throws(()=>tools.save(p,id,{...request,subject,discussion:token}));
  const alt=tools.save(p,id,request);
  const saved=content.details(p,alt);
  assert.deepEqual(saved.clips.map(c=>[c.start_ms,c.end_ms]),[[1000,2000],[0,1000],[0,1000]]);
  assert.equal(saved.sourceFrameRate,guard.rate);
  assert.deepEqual(saved.trims.parent.settings.sequence.order,[1,0,2]);
  assert.equal(content.details(p,id).trims.children[0].id,alt);
  assert.throws(()=>tools.save(other,id,request));
  assert.throws(()=>tools.save(p,id,{...request,title:'Different'}));
  const clip=content.details(p,id).clips[0];
  content.moveClip(p,id,clip.id,'down');
  assert.equal(tools.save(p,id,request),alt);
  assert.throws(()=>tools.save(p,id,{...request,request:uuid()}),/earlier cut/);
  assert.throws(()=>studioWorkReview(store,p,guard.subject),/earlier cut/);
  assert.equal(tools.open(p,id,{subject:guard.subject,token}).historical,true);
  assert.equal(content.list(p).length,2);
});

test('the editing team chooses whole orders without receiving any media or file names',{timeout:230000},async t=>{
  const live=process.env.GAMEBRAIN_TEST_RECUT_OPENBOT;
  const {store,p,id,scope,accept,runner,packets}=await rehearsal(t,{live});
  const tools=store.content.joins.recut;
  const {subject}=tools.open(p,id,{aim:'control'});
  const work=studioWorkReview(store,p,subject);
  const turn=store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:work.crew,
    studioWork:work.subject,reviewDraft:work,question:work.question},(task,input)=>runner.validateTask(task,input));
  await accept(turn,work.crew.length);
  const token='mission.'+turn;
  const {post}=tools.open(p,id,{subject,token});
  assert.equal(post.replies.length,6);
  assert.ok(packets.length>=6);
  for(const packet of packets){
    assert.doesNotMatch(packet,privateText);
    assert.equal(Object.values(work.parts.asks).filter(a=>packet.includes(a)).length,1);
  }
  for(const r of post.replies){
    assert.ok(r.pick?.check,r.body);
    assert.ok(['open','keep'].includes(r.pick.key));
    if(live)console.log(r.author+' · '+r.pick.name+' · '+r.pick.reason);
  }
  assert.equal(store.content.list(p).length,1);
});


test('try an editing team order on a phone, follow a repeated image and save a new cut',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:65000},async t=>{
  const {id,root,url,origin,accessKey,accept,store,p,packets,send,other}=await rehearsal(t,{movie:true});
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(8500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(new URL(r.url()).origin!==origin)errors.push('Unexpected request');});
  const ui=k=>page.locator('[data-rc-'+k+']'),j=k=>page.locator('[data-jt-'+k+']');
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const path=url.replace('/joins','/recut');
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path+'?shot=1&shot=2')).status,400);
  assert.equal((await send(path+'?shot=1&order=2')).status,400);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+root+'/content?cut='+id);
  await page.locator('[data-cs-recut]').tap();
  await ui('aim').selectOption('control');
  await ui('remake').tap();
  await page.waitForURL(u=>u.searchParams.get('aim')==='control');
  assert.ok(await ui('shot').locator('option').last().isDisabled());
  await fit();
  await j('ask').locator('summary').first().tap();
  assert.equal(await j('seat').count(),6);
  await j('send').tap();
  const nav=j('sent').locator('a').first();
  await nav.waitFor();
  const mission=(await nav.getAttribute('href')).split('/').at(-1);
  assert.equal(packets.length,0);
  await accept(mission,6);
  await j('sent').locator('a').last().tap();
  await ui('try').first().tap();
  assert.equal(await ui('response').count(),6);
  assert.match(await ui('credit').textContent(),/Film Director/);
  const shots=page.locator('[data-cs-shot]'),seek=page.locator('[data-cs-seek]');
  assert.deepEqual(await shots.allTextContents(),['2','1','3']);
  const at=async ms=>seek.evaluate((s,ms)=>{s.value=String(ms);s.dispatchEvent(new Event('input'));},ms);
  await at(1250);
  await ui('follow').check();
  await ui('a').tap();
  assert.equal(await seek.inputValue(),'250');
  assert.ok(await ui('create').isHidden());
  await ui('b').tap();
  assert.equal(await seek.inputValue(),'1250');
  await shots.last().tap();
  await ui('a').tap();
  assert.equal(await seek.inputValue(),'2000');
  await ui('follow').uncheck();
  await at(728);
  await ui('b').tap();
  assert.equal(await seek.inputValue(),'728');
  await page.waitForFunction(()=>{
    const v=document.querySelector('[data-cs-film]');
    return v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-1.728)<.05;
  });
  await ui('title').fill('With the reaction first');
  for(const width of [1280,320]){await page.setViewportSize({width,height:860});await fit();}
  assert.equal(store.content.list(p).length,1);
  await ui('create').tap();
  await page.waitForURL(u=>u.hash==='#current-cut');
  const next=new URL(page.url()).searchParams.get('cut');
  assert.notEqual(next,id);
  const saved=store.content.details(p,next);
  assert.equal(saved.trims.parent.settings.sequence.discussion,'mission.'+mission);
  assert.equal(saved.cut.title,'With the reaction first');
  assert.deepEqual(saved.clips.map(c=>c.start_ms),[1000,0,0]);
  await page.goto(origin+root+'/content/cuts/'+next);
  await ui('history').locator('summary').tap();
  await ui('history').getByRole('link',{name:'Review shot order'}).tap();
  await ui('response').first().waitFor();
  assert.equal(store.content.list(p).length,2);
  assert.deepEqual(errors,[]);
});
