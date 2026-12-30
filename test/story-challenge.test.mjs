import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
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
import {challengeReply,storyDetails} from '../src/manuscript/challenge-exercise.mjs';

const privateWords=/Unsent title|Old clocktower|Secret ending|Only in the private notes|Private book|Never send this chapter/;
const clue='The rope is wet but the boat never left. Who rang the bell?';
const effect='The keeper rings it from a second rope behind the door.';
const suggestion='Start from “'+effect+'” Check who could know this and when.';

async function story(t,{live,medium='all',kind='payoff',database=':memory:'}={}){
  const host={},packets=[];
  const dir=await mkdtemp(join(tmpdir(),'gb-story-question-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const ctx=await studio(t,{runner:host},database),{p,store,base}=ctx;
  const {missions,manuscript:book}=store,ct=book.continuity;
  const local=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '5'.repeat(64);},
    async complete({format}){
      const {check,direction,view}=format.properties;
      return {complete:true,message:{role:'assistant',content:JSON.stringify({
        check:check.enum[0],...(view&&{view:'adjust'}),reason:'You could miss the cause if it happens too quickly.',...(direction&&{direction:'one',detail:'outcome1'})})}};
    }};
  const watched={...local,async complete(args){
    packets.push(args.messages[1].content);
    return local.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:dir,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  Object.assign(host,runner);
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const scope=missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',actions:['plan'],
    agentIds:[studioLead.id,specialistConsultant.id]});
  const chapter=book.save(p,{id:uuid(),title:'Old clocktower',body:'Never send this chapter.',parent:null});
  const anchor={revision:chapter.id,start:0,end:chapter.body.length,approval:null};
  const draft=(kind,guidance,fields={})=>ct.save(p,{id:uuid(),kind,medium:'all',name:'Unsent title',guidance,
    note:'Only in the private notes',anchor:null,parent:null,follows:null,...fields});
  function use(reference){
    const {prior,review}=ct.desk(p,reference),id=uuid();
    ct.decide(p,{id,reference,prior,review,action:'use'});
    return id;
  }
  const first=draft('question',clue),follows=use(first);
  const id=draft(kind,kind==='mystery'?'Never name the person who rang the bell.':effect,{medium,follows,anchor});
  const subject='connection.'+id;
  const item=()=>studioWorkReview(store,p,subject);
  const start=(brief,roles,ref=item())=>{

    return missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:roles??ref.crew,
      studioWork:ref.subject,reviewDraft:ref,question:brief},(task,input)=>runner.validateTask(task,input));
  };
  async function run(turn,count,second=false){
    const original=missions.details(p,turn);
    assert.equal(original.state,'draft');
    missions.authorize(p,turn,'mission',original.reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),Array(count).fill('completed'),tasks.map(r=>r.last_error).join(' '));
    if(!second)return book.connection(p,ct.desk(p,id),'mission.'+turn).post;
  }
  const url=base.replace('/story-lab','/manuscript/continuity')+'?ref='+id;
  return {...ctx,book,ct,packets,first,follows,use,draft,id,item,subject,start,run,url,anchor};
}

test('a specialist must choose an actual detail whenever one exists',()=>{
  const found=storyDetails({first:clue,second:effect});
  assert.equal(found.whole,undefined);
  assert.equal(found.outcome1,'“'+effect+'”');
  assert.ok(Object.values(found).includes('“Who rang the bell?”'));
  const line='⚓ Is the second rope still tied to the far end of the dock, even when the boat has not sailed?';
  for(const value of Object.values(storyDetails({first:line,second:effect}))){
    assert.ok(value.length<=70);
    assert.ok([line,effect].some(source=>source.includes(value.slice(1,-1))));
  }
  assert.equal(storyDetails({first:'?',second:'…'}).whole,'This moment');
});

test('choose the right crafts and refuse stale or unrelated connection reviews',async t=>{
  const {item,url,send,subject,other,store,book,p,ct,first,id,draft,use}=await story(t,{medium:'game',kind:'mystery'});
  const work=item();
  assert.deepEqual(work.crew,['narrative-continuity-specialist','character-development-specialist','gameplay-designer','playability-specialist']);
  assert.match(work.question,/Leave the answer open/);
  assert.throws(()=>studioWorkReview(store,other,subject));
  assert.throws(()=>studioWorkReview(store,p,'connection.'+first));
  assert.equal((await send(url+'&discussion=mission.'+uuid())).status,404);
  assert.equal((await send(url+'&discussion=mission.'+uuid()+'&discussion=x')).status,400);
  assert.equal(book.connection(p,ct.desk(p,id)).current,true);
  use(draft('question','Who saw it?',{parent:first}));
  assert.throws(item,/latest draft/);
  assert.equal(book.connection(p,ct.desk(p,id)).current,false);
  assert.doesNotMatch(await (await send(url)).text(),/class="ct-ask"/);
});

test('book and film specialists receive different assignments',async t=>{
  const {p,store,draft,follows,item}=await story(t,{medium:'book'});
  assert.deepEqual(item().crew.slice(2),['prose-writer']);
  const film=draft('payoff','One visible consequence.',{medium:'film',follows});
  assert.deepEqual(studioWorkReview(store,p,'connection.'+film).crew.slice(2),['film-director']);
});

test('a shared decision gets six distinct checks with explicit permission for wording',
  {timeout:245000},async t=>{
    const live=process.env.GAMEBRAIN_TEST_CONNECTION_OPENBOT;
    const {start,run,packets,item,p,ct,book,id}=await story(t,{live});
    const work=item();
    assert.equal(work.crew.length,6);
    assert.doesNotMatch(work.question,/rope/);
    assert.ok(work.direction.includes(clue)&&work.direction.includes(effect));
    assert.doesNotMatch(JSON.stringify(work),privateWords);
    const one=start(work.question);
    const first=await run(one,6);
    assert.equal(first.replies.length,6);
    for(const r of first.replies){
      assert.ok(r.reading?.check,r.body);
      assert.equal(r.reading.proposal,'');
      assert.equal(challengeReply({...r,body:r.body+'\n\nPossible guidance · Unrequested wording'},false),undefined);
    }
    const offset=packets.length;
    assert.ok(offset>=6);
    const two=start(work.direction);
    const second=await run(two,6);
    assert.ok(packets.length>=offset+6);
    for(const [i,packet] of packets.entries()){
      assert.doesNotMatch(packet,privateWords);
      assert.equal(packet.includes(clue),i>=offset,packet.slice(-350));
      assert.equal(packet.includes(effect),i>=offset);
      assert.equal(Object.values(work.parts.asks).filter(a=>packet.includes(a)).length,1);
    }
    assert.equal(second.older,'mission.'+one);
    assert.equal(second.replies.length,6);
    for(const r of second.replies){
      assert.ok(r.reading?.proposal,r.body);
      if(!live&&r.testRole==='narrative-continuity-specialist')assert.equal(r.reading.proposal,suggestion);
      assert.equal(challengeReply({...r,body:r.body.replace(r.reading.proposal,'Introduce a closet.')},{first:clue,second:effect}),undefined);
      if(live)console.log(r.author+' · '+r.reading.reason+' · '+r.reading.proposal);
    }
    assert.equal(book.connection(p,ct.desk(p,id),'mission.'+one).post.newer,'mission.'+two);
    assert.equal(ct.desk(p,null).active.length,1);
  });

test('return from Canvas, try a proposal, undo, keep local changes and save a separate version on a phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:85000},async t=>{
    const {p,store,item,origin,accessKey,ct,book,id,url,run,anchor,follows}=await story(t);
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(5200);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const el=target=>page.locator(target),go=target=>el(target).first().click();
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+url);
    await go('.ct-ask');
    await el('[data-share-piece]').waitFor();
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await go('[data-share-piece] summary');
    await go('[data-use-piece]');
    await go('[data-reference-crew]');
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(items=>items.map(x=>x.dataset.member).sort()),item().crew.sort());
    assert.equal(await el('#lc-text').inputValue(),item().direction);
    await page.getByRole('dialog').locator('[data-apply]').click();
    await go('[data-send]');
    const back=page.getByRole('link',{name:/Story connection · v1/u}).first();
    await back.waitFor();
    const [mission]=store.missions.list(p,5);
    assert.equal(mission.state,'draft');
    await back.click();
    await el('#connection').waitFor();
    assert.ok(page.url().endsWith('&discussion=mission.'+mission.id+'#connection'));
    await run(mission.id,6);
    await page.getByRole('link',{name:'Check for replies'}).click();
    await go('.ct-proposed summary');
    await el('[data-ct-try]').first().waitFor();
    const addition=await el('.ct-proposed[open] [data-ct-suggestion]').textContent();
    assert.ok(addition.includes(effect));
    const expected=effect+'\n'+addition;

    assert.equal(await el('[data-ct-try]').count(),6);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const text=el('[name=guidance]');
    await go('[data-ct-try]');
    assert.equal(await text.inputValue(),expected);
    await go('[data-ct-undo]');
    assert.equal(await text.inputValue(),effect);
    await text.fill('A wording of my own.');
    await go('[data-ct-try]');
    assert.equal(await text.inputValue(),'A wording of my own.');
    assert.match(await el('[data-ct-status]').textContent(),/own edit/);
    await text.fill(effect);
    await go('[data-ct-try]');
    await go('[data-ct-save]');
    await page.waitForURL(u=>u.searchParams.get('ref')!==id);
    const {items,active}=ct.desk(p,null);
    assert.equal(active.length,1);
    assert.equal(items[0].parent,id);
    assert.equal(items[0].guidance,expected);
    assert.equal(items[0].revision,anchor.revision);
    assert.equal(items[0].follows,follows);
    assert.equal(book.connection(p,ct.desk(p,items[0].id)).post,null);
    await go('[data-ct-credit] a');
    await el(':target [data-ct-saved]').waitFor();
    assert.equal(await el(':target [data-ct-saved]').count(),1);
    assert.ok(page.url().includes('&discussion=mission.'+mission.id+'#suggestion-'));
    assert.equal(await el('[data-ct-answer]').count(),6);
    assert.equal(await el('[data-ct-try]').count(),0);
    assert.deepEqual(errors,[]);
  });

test('a second opinion quotes only the chosen detail when shared and stays on its own task',async t=>{
  const {p,other,packets,item,start,run,store,ct,id,book,url,send}=await story(t);
  const one=start(item().direction,['gameplay-designer','prose-writer']);
  const post=await run(one,2);
  const source=post.replies.find(x=>x.testRole==='gameplay-designer');
  const sibling=post.replies.find(x=>x!==source);
  const subject=source.opinion.subject;
  const view=studioWorkReview(store,p,subject);
  const first='mission.'+one;
  const find=key=>book.connection(p,ct.desk(p,id),first,{task:source.sourceTask,response:key}).post
    .replies.find(x=>x.testRole==='gameplay-designer').opinion.post;
  assert.deepEqual(view.crew,['playability-specialist']);
  assert.doesNotMatch(view.question,/keeper|wet|Playability.*behind|miss the cause/);
  assert.ok(view.direction.includes(source.reading.proposal));
  assert.ok(!view.direction.includes(sibling.reading.proposal));
  assert.throws(()=>studioWorkReview(store,other,subject));
  assert.throws(()=>studioWorkReview(store,p,subject.replace(source.sourceTask,uuid())));
  assert.throws(()=>studioWorkReview(store,p,subject.replace(one,uuid())));
  const method=start(view.question,null,view);
  await run(method,1,true);
  const blind=packets.at(-1);
  assert.doesNotMatch(blind,privateWords);
  assert.doesNotMatch(blind,/keeper|boat never|miss the cause/);
  assert.ok(!blind.includes(source.reading.proposal));
  assert.ok(find(null).replies[0].reading.check);
  assert.equal(find(null).replies[0].reading.proposal,'');
  const answer=start(view.direction,null,view);
  await run(answer,1,true);
  const full=packets.at(-1);
  assert.doesNotMatch(full,privateWords);
  assert.ok(full.includes(source.reading.proposal));
  assert.ok(full.includes(effect)&&full.includes(clue));
  assert.ok(!full.includes(source.reading.reason));
  const response=find('mission.'+answer);
  assert.equal(response.older,'mission.'+method);
  assert.equal(response.replies[0].reading.stance,'Try a different emphasis');
  assert.ok(response.replies[0].reading.proposal.includes(effect));
  const route=url+'&discussion='+first+'&opinion='+source.sourceTask+'&response=mission.'+answer;
  assert.equal((await send(route)).status,200);
  assert.equal((await send(route.replace(source.sourceTask,sibling.sourceTask))).status,404);
  assert.equal((await send(route.replace(one,uuid()))).status,404);
  assert.equal((await send(url+'&response=mission.'+answer)).status,400);
  assert.equal((await send(route+'&response=mission.'+answer)).status,400);
  assert.equal((await send(route.replace(id,uuid()))).status,404);
  const otherPost=book.connection(p,ct.desk(p,id),first).post.replies.find(x=>x.sourceTask===sibling.sourceTask);
  assert.equal(otherPost.opinion.post,null);
  assert.equal(ct.desk(p,null).active.length,1);
});

test('ask Playability to challenge Gameplay in Canvas and compare both answers on a phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:195000},async t=>{
    const live=process.env.GAMEBRAIN_TEST_OPINION_OPENBOT;
    const {p,store,item,origin,accessKey,ct,url,start,run}=await story(t,{live});
    const first=start(item().direction,['gameplay-designer']);
    const source=(await run(first,1)).replies[0];
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(6200);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const el=target=>page.locator(target),go=target=>el(target).first().click();
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+url+'&discussion=mission.'+first);
    await go('.ct-proposed summary');
    assert.match(await el('[data-ct-peer]').textContent(),/Playability Specialist/);
    await go('[data-ct-peer]');
    await el('[data-share-piece]').waitFor();
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await go('[data-share-piece] summary');
    await go('[data-use-piece]');
    await go('[data-reference-crew]');
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(items=>items.map(x=>x.dataset.member)),['playability-specialist']);
    assert.ok((await el('#lc-text').inputValue()).includes(source.reading.proposal));
    await page.getByRole('dialog').locator('[data-apply]').click();
    await go('[data-send]');
    const back=page.getByRole('link',{name:/Second opinion · v1/u}).first();
    await back.waitFor();
    const other=store.missions.list(p,5).find(x=>x.state==='draft');
    assert.ok(other);
    await back.click();
    await el('[data-ct-second]').waitFor();
    assert.ok(page.url().includes('opinion='+source.sourceTask+'&response=mission.'+other.id));
    await run(other.id,1,true);
    await page.getByRole('link',{name:'Check for another view'}).click();
    await el('.ct-stance').waitFor();
    assert.equal(await el('[data-ct-answer]').count(),2);
    await go('[data-ct-second] .ct-proposed summary');
    const [firstCue,otherCue]=await el('[data-ct-suggestion]').allTextContents();
    assert.equal(firstCue,source.reading.proposal);
    assert.notEqual(otherCue,firstCue);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const text=el('[name=guidance]');
    if(live)console.log(source.author,firstCue,await el('.ct-stance').innerText(),otherCue);
    await go('[data-ct-try]');
    assert.equal(await text.inputValue(),effect+'\n'+firstCue);
    await go('[data-ct-second] [data-ct-try]');
    assert.equal(await text.inputValue(),effect+'\n'+otherCue);
    await go('[data-ct-undo]');
    assert.equal(await text.inputValue(),effect);
    await go('[data-ct-second] [data-ct-try]');
    await go('[data-ct-save]');
    await el('[data-ct-credit]').waitFor();
    assert.match(await el('[data-ct-credit]').textContent(),/Playability Specialist.*Second opinion/su);
    const saved=page.url();
    await go('[data-ct-credit] a');
    await el('[data-ct-second] [data-ct-saved]').waitFor();
    // The server link renders before the module expands the referenced reply.
    await el('[data-ct-second] :target .ct-proposed[open]').waitFor();
    assert.ok(page.url().includes('opinion='+source.sourceTask+'&response=mission.'+other.id));
    assert.equal(await el('[data-ct-second] :target .ct-proposed[open]').count(),1);
    await go('[data-ct-saved]');
    await el('[data-ct-credit]').waitFor();
    assert.equal(page.url(),saved);
    await go('[data-ct-revise] summary');
    await text.fill('This time the words are mine.');
    await go('[data-ct-save]');
    await page.waitForURL(u=>u.href!==saved);
    assert.equal(await el('[data-ct-credit]').count(),0);
    assert.equal((await el('.ct-history').textContent()).includes('Specialist suggestion'),true);
    assert.equal(ct.desk(p,null).active.length,1);
    assert.deepEqual(errors,[]);
  });

test('upgrade an earlier Studio then restore the author decision and both discussions from a cold backup',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-writing-source-')));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const host=join(root,'host'),db=join(host,'studio.sqlite'),archive=join(root,'backup'),next=join(root,'restored');
  await mkdir(host);
  const original=openStudio(db);
  let prior,old;
  try{
    prior=original.createProject({title:'Older project',creator:'Author',media:'content',description:'A reading test.'});
    old=original.manuscript.continuity.save(prior,{id:uuid(),parent:null,follows:null,kind:'question',name:'Earlier clue',
      medium:'all',guidance:'Who heard the bell?',note:'Earlier private note',anchor:null});
  }finally{original.close();}
  // Only the new, empty table differs from schema 247 in this fresh fixture.
  const earlier=new DatabaseSync(db);
  try{earlier.exec('DROP TABLE writing_direction; PRAGMA user_version=247;');}finally{earlier.close();}
  let project,reference,credit,decision,primary,peer,source,originalRow;
  await t.test('save the precise proposal, reject substitutions and keep a retry idempotent',async inner=>{
    const {book,ct,id,p,follows,anchor,item,start,run,store,use}=await story(inner,{database:db});
    project=p;originalRow=id;
    assert.equal(ct.desk(prior,old).row.private_note,'Earlier private note');
    primary=start(item().direction,['gameplay-designer']);
    const first=(await run(primary,1)).replies[0];
    source=first.sourceTask;
    const request=studioWorkReview(store,p,first.opinion.subject);
    peer=start(request.direction,null,request);
    await run(peer,1,true);
    const post=book.connection(p,ct.desk(p,id),'mission.'+primary).post;
    const chosen=post.replies[0].opinion.post.replies[0];
    credit=chosen.sourceTask;
    const input={id:uuid(),parent:id,kind:'payoff',medium:'all',name:'The keeper',follows,note:'Keep separate.',anchor,
      guidance:effect+'\n'+chosen.reading.proposal,credit};
    assert.throws(()=>ct.save(p,{...input,credit:uuid()}));
    assert.throws(()=>ct.save(p,{...input,guidance:effect}));
    assert.throws(()=>ct.save(p,{...input,credit:first.sourceTask}));
    assert.throws(()=>ct.save(prior,{...input,parent:old,anchor:null,follows:null}));
    assert.equal(ct.desk(p,id).history.length,1);
    reference=ct.save(p,input);
    assert.equal(ct.save(p,input),reference);
    const {credit:omitted,...manual}=input;
    assert.equal(omitted,credit);
    assert.throws(()=>ct.save(p,manual));
    assert.throws(()=>ct.save(p,{...input,credit:first.sourceTask}));
    decision=use(reference);
    ct.save(p,{...manual,id:uuid(),parent:reference});
  });
  if(!decision)return;
  await backupStudio(host,archive);
  await restoreStudioBackup(archive,next);
  const restored=openStudio(join(next,'studio.sqlite'));
  try{
    const book=restored.manuscript;
    const saved=book.continuity.desk(project,reference);
    assert.equal(saved.used.pick,decision);
    assert.equal(saved.credit.task,credit);
    assert.equal(saved.credit.mission,peer);
    assert.equal(saved.credit.author,'Playability Specialist');
    assert.equal(saved.latest.version,3);
    assert.equal(book.continuity.desk(project,saved.latest.id).credit,undefined);
    const first=book.connection(project,book.continuity.desk(project,originalRow),'mission.'+primary,
      {task:source,response:'mission.'+peer}).post.replies[0];
    assert.equal(first.sourceTask,source);
    assert.equal(first.opinion.post.replies[0].saved.id,reference);
    assert.equal(first.opinion.post.replies[0].sourceTask,credit);
    assert.ok(saved.row.guidance.endsWith(first.opinion.post.replies[0].reading.proposal));
  }finally{restored.close();}
});
