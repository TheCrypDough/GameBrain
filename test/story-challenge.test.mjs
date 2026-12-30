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
import {challengeReply,storyDetails} from '../src/manuscript/challenge-exercise.mjs';

const privateWords=/Unsent title|Old clocktower|Secret ending|Only in the private notes|Private book|Never send this chapter/;
const clue='The rope is wet but the boat never left. Who rang the bell?';
const effect='The keeper rings it from a second rope behind the door.';
const suggestion='Start from “'+effect+'” Check who could know this and when.';

async function story(t,{live,medium='all',kind='payoff'}={}){
  const host={},packets=[];
  const dir=await mkdtemp(join(tmpdir(),'gb-story-question-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const ctx=await studio(t,{runner:host}),{p,store,base}=ctx;
  const {missions,manuscript:book}=store,ct=book.continuity;
  const local=live?createOllamaBackend({model:live}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '5'.repeat(64);},
    async complete({format}){
      const {check,direction}=format.properties;
      return {complete:true,message:{role:'assistant',content:JSON.stringify({
        check:check.enum[0],reason:'You could miss the cause if it happens too quickly.',...(direction&&{direction:'one',detail:'outcome1'})})}};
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
  const start=(brief,roles)=>{
    const ref=item();
    return missions.draftCanvasQuestion(p,{kind:'direct',scopeId:scope,requestId:uuid(),roleIds:roles??ref.crew,
      studioWork:subject,reviewDraft:ref,question:brief},(task,input)=>runner.validateTask(task,input));
  };
  async function run(turn,count){
    const original=missions.details(p,turn);
    assert.equal(original.state,'draft');
    missions.authorize(p,turn,'mission',original.reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),Array(count).fill('completed'),tasks.map(r=>r.last_error).join(' '));
    return book.connection(p,ct.desk(p,id),'mission.'+turn).post;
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
    await page.goto(origin+url+'&discussion=mission.'+mission.id);
    assert.equal(await el('[data-ct-answer]').count(),6);
    assert.equal(await el('[data-ct-try]').count(),0);
    assert.deepEqual(errors,[]);
  });
