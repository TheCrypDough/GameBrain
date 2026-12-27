import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {mkdir,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {reading,phrase,response} from './fixtures/reading.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {readingSubject,readingPath,readingLink,moments,reactions} from '../src/story-lab/first-reader.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {readerCheck} from '../src/story-lab/reader-checks.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {specialistMessageLimit} from '../src/specialist-conversations.mjs';
import {studioLead} from '../src/lead-review.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function arrive(host,fields={}){
  const {id,start,guest,list,p,store}=host;
  const {token}=await start();
  assert.equal((await guest('send',token,{...response,...fields})).status,200);
  const note=list()[0],subject=readingSubject(id,note.id);
  const draft=studioWorkReview(store,p,subject);
  const root='/studio/projects/'+p;
  const link=readingLink(subject),url=root+readingPath(link);
  return {note,subject,draft,link,url,canvas:root+'/canvas?studioWork='+subject};
}
async function prepare(host,mode='mission'){
  const folder=join(host.root,'review');
  await mkdir(folder);
  return host.store.missions.saveScope(host.p,{workspace:await realpath(folder),mode,
    actions:['plan'],agentIds:[studioLead.id,specialistConsultant.id]});
}

test('each moment and reaction selects four different questions and only offers the relevant scene lines',async t=>{
  const host=await reading(t),{store,p,other,send,id,withdraw}=host;
  const common=['screenwriter','narrative-continuity-specialist','film-director','gameplay-designer'];
  const offers={passage:['opening'],film:['opening','clue','line'],handoff:['clue','reminder','left','right'],
    choice:['left','leftValue','right','rightValue']};
  let prior;
  for(const moment of Object.keys(moments)){
    const reaction={passage:'lost',choice:'clear'}[moment]??'surprise';
    const item=await arrive(host,{moment,reaction}),{draft,link,subject,canvas}=item;
    assert.deepEqual([...draft.crew].sort(),[...common].sort());
    assert.equal(new Set(Object.values(draft.parts.asks)).size,4);
    assert.ok(draft.question.includes(moments[moment])&&draft.question.includes(reactions[reaction]));
    assert.ok(draft.direction.length<=specialistMessageLimit);
    assert.equal(draft.link,readingPath(link));
    for(const field of new Set(Object.values(offers).flat())){
      assert.ok(!draft.question.includes(borrowedHour[field]));
      assert.equal(draft.direction.includes(borrowedHour[field]),offers[moment].includes(field),field);
    }
    assert.throws(()=>studioWorkReview(store,other,subject));
    assert.throws(()=>studioWorkReview(store,p,subject+'.more'));
    assert.throws(()=>studioWorkReview(store,p,readingSubject(uuid(),link.response)));
    assert.throws(()=>studioWorkReview(store,p,readingSubject(id,uuid())));
    const html=await (await send(canvas)).text();
    for(const secret of [phrase,'I expected the other boat.',borrowedHour.secret,borrowedHour.prose,
      'Private coda.','Private preface.','Hidden author notes.','Private school floor plan']){
      assert.ok(!JSON.stringify(draft).includes(secret)&&!html.includes(secret));
    }
    assert.equal(reviewPart(draft,draft.question+' My edit.',draft.crew[0]),undefined);
    if(prior)assert.notEqual(prior.draft.question,draft.question);
    prior=item;
  }
  assert.equal(store.missions.list(p,5).length,0);
  const scopeId=await prepare(host),{draft,subject,url,canvas}=prior;
  withdraw();
  assert.equal((await send(canvas)).status,409);
  assert.doesNotMatch(await (await send(url)).text(),/data-ask-reading/u);
  assert.throws(()=>store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),
    roleIds:draft.crew,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{}),{status:409});
  assert.equal(store.missions.list(p,5).length,0);
});


test('a private response becomes four separate tests only when the creator asks, each returning to that reader',
  {timeout:420000},async t=>{
    const ctx=await reading(t),{p,store,root,send,id,list,first,passage,withdraw}=ctx;
    const {missions}=store;
    const one=await arrive(ctx);
    const two=await arrive(ctx);
    const scopeId=await prepare(ctx,'yolo');
    const model=process.env.GAMEBRAIN_TEST_READER_OPENBOT;
    const packets=[],local=model?createOllamaBackend({model}):{
      provider:'ollama',model:'review-test',async installedDigest(){return '4'.repeat(64)},
      async complete({format}){
        const picks=Object.entries(format.properties).map(([key,rule])=>[key,rule.enum[0]]);
        return {complete:true,message:{role:'assistant',content:JSON.stringify(Object.fromEntries(picks))}};
      }
    };
    const recorded={...local,async complete(args){
      const packet=JSON.parse(args.messages[1].content);
      packets.push({title:args.messages[0].content,packet});
      return local.complete(args);
    }};
    const backend=model?createOpenBotTextBackend({backend:recorded,scratchRoot:root,
      executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):recorded;
    const runner=createProductionRunner({openBot:{async listAgents(){return []}},
      localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
    const worker=createMissionWorker({missions,runner,interval:0});
    const {draft,subject,link}=one;
    const path=(item,post)=>'/studio/projects/'+p+readingPath(item.link,post);
    const discussions=[];
    for(const lines of [false,true]){
      packets.length=0;
      const goal=lines?draft.direction:draft.question;
      const parts=lines?draft.selectedParts:draft.parts;
      const mission=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
        studioWork:subject,reviewDraft:draft,question:goal},(task,input)=>runner.validateTask(task,input));
      const key='mission.'+mission;
      discussions.push(key);
      const exact=path(one,key);
      assert.match(await (await send(exact)).text(),/No replies yet/u);
      assert.equal((await send(path(two,key))).status,404);
      try{for(let i=0;i<8&&await worker.tick();i++)await runner.stop()}finally{await runner.stop()}
      const {tasks}=missions.details(p,mission);
      assert.deepEqual(tasks.map(row=>row.run_state),Array(4).fill('completed'),tasks.map(r=>r.last_error).join(' '));
      assert.ok(packets.length>=4&&packets.length<=8);
      assert.deepEqual([...new Set(packets.map(x=>x.packet.missionGoal))],draft.crew.map(r=>parts.asks[r]));
      for(const {packet,title} of packets){
        assert.match(title,/One reader picked a moment/u);
        assert.equal(packet.sourcePost.text,parts.shared);
        assert.equal(packet.sourcePost.text.includes(borrowedHour.reminder),lines);
        assert.equal(Object.values(parts.asks).filter(ask=>JSON.stringify(packet).includes(ask)).length,1);
      }
      const text=JSON.stringify(packets);
      for(const secret of [id,p,one.note.id,response.observation.split('.')[0],phrase,first.id,passage,
        'Private preface','Private book','Private author','Secret ending.','Hidden author notes',
        borrowedHour.secret,borrowedHour.prose,borrowedHour.rightLater,borrowedHour.leftLater])
        assert.ok(!text.includes(secret),secret);
      const post=store.firstReaders.discussion(p,store.firstReaders.open(p,id),one.note,key).discussion;
      assert.equal(post.replies.length,4);
      assert.deepEqual(post.replies.map(r=>r.body),tasks.map(r=>r.answer));
      for(const [i,task] of tasks.entries()){
        const check=readerCheck(draft.crew[i],parts.reading);
        const {check:checks,focus}=check.format.properties;
        const allowed=checks.enum.flatMap(key=>(focus?.enum??[undefined]).map(line=>
          check.read(JSON.stringify({check:key,focus:line}))));
        assert.ok(allowed.includes(task.answer),task.answer);
      }
      const html=await (await send(exact)).text();
      assert.equal(html.match(/data-scene-note[ >]/gu)?.length,4);
      assert.ok(html.includes('id="reader-notes"'));
      if(model)for(const task of tasks)t.diagnostic(task.specialist+' · '+task.answer.slice(0,240));
    }
    assert.equal(list().length,2);
    assert.equal(store.storyLab.open(p,first.id).latest,first.id);
    withdraw();
    const archived=await (await send(path(one,discussions[0]))).text();
    assert.ok(archived.includes(discussions[1])&&archived.includes('Reader notes'));
    assert.doesNotMatch(archived,/data-ask-reading/u);
    assert.equal((await send(path(two,discussions[1]))).status,404);
  });

async function phone(t,ctx){
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
  const result=await page.request.post(ctx.origin+'/studio/sign-in',{form:{key:ctx.accessKey},headers:{Origin:ctx.origin},maxRedirects:0});
  assert.equal(result.status(),303);
  return {page,errors,el:s=>page.locator(s),go:s=>page.locator(s).tap()};
}
test('a phone creator drafts a reader review, checks the words and returns to the same note under mission approval',
  {skip:!chrome,timeout:95000},async t=>{
    const ctx=await reading(t,{runner:{localTextConfigured:true,validateTask(){}}});
    const {origin,p,store,list}=ctx;
    const item=await arrive(ctx);
    await arrive(ctx,{moment:'film',reaction:'lost'});
    await prepare(ctx);
    const {page,go,el,errors}=await phone(t,ctx);
    await page.goto(origin+item.url);
    await go('[data-ask-reading]');
    const {draft}=item;
    assert.equal(await el('[data-reference-crew]').getAttribute('data-question'),draft.question);
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await go('[data-share-piece] summary');
    assert.equal(await el('[data-piece-text]').inputValue(),draft.direction);
    await go('[data-use-piece]');
    await go('[data-reference-crew]');
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(items=>items.map(x=>x.dataset.member).sort()),[...draft.crew].sort());
    assert.equal(await el('#lc-text').inputValue(),draft.direction);
    await page.getByRole('dialog').locator('[data-apply]').tap();
    assert.equal(store.missions.list(p,5).length,0);
    await go('[data-send]');
    const back=page.getByRole('link',{name:/Reader notes · Take/u}).first();
    await back.waitFor();
    const [mission]=store.missions.list(p,5);
    assert.equal(mission.state,'draft');
    await back.tap();
    await el('#reader-notes').waitFor();
    assert.ok(page.url().endsWith(readingPath(item.link,'mission.'+mission.id)));
    assert.match(await el('#reader-notes').innerText(),/No replies yet/u);
    assert.match(await el('.first-response').innerText(),/Taking control · It surprised me/u);
    await page.setViewportSize({width:320,height:740});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await go('[data-first-reader] button[value=invite]');
    await el('[data-link]').waitFor();
    assert.ok(page.url().includes('discussion=mission.'+mission.id));
    await page.getByRole('button',{name:'End reading'}).tap();
    await el('[data-first-reader] button[value=invite]').waitFor();
    assert.ok(page.url().includes('discussion=mission.'+mission.id));
    assert.equal(list().length,2);
    assert.deepEqual(errors,[]);
  });

test('reader checks use the saved timing, accept only the assigned options and quote only selected words',async t=>{
  const host=await reading(t),answers=new Set();
  for(const moment of Object.keys(moments)){
    const {draft}=await arrive(host,{moment});
    for(const role of draft.crew){
      for(const [message,quoted] of [[draft.question,false],[draft.direction,true]]){
        const {reading}=reviewPart(draft,message,role);
        const review=readerCheck(role,reading),{check,focus}=review.format.properties;
        assert.equal(Boolean(focus),quoted);
        assert.equal(check.enum.length,2);
        assert.equal(review.read('{"check":"Use F23"}'),undefined);
        assert.equal(review.read(JSON.stringify({check:check.enum[0],focus:'secret'})),undefined);
        for(const test of check.enum){
          assert.equal(review.read(JSON.stringify({check:test,unexpected:true})),undefined);
          for(const line of focus?.enum??[undefined]){
            const answer=review.read(JSON.stringify({check:test,focus:line}));
            if(!quoted){
              assert.ok(!answers.has(answer));
              answers.add(answer);
            }else assert.ok(answer.endsWith('“'+borrowedHour[line]+'”'));
            const valid=[0,borrowedHour.reveal-1,borrowedHour.reveal,borrowedHour.handoff-1,
              borrowedHour.handoff,borrowedHour.handoff+borrowedHour.reaction];
            for(const [,frame] of answer.matchAll(/\bF(\d+)\b/gu))assert.ok(valid.includes(Number(frame)),answer);
          }
        }
      }
    }
  }
  assert.equal(answers.size,32);
  const timing={moment:'handoff',reveal:1,handoff:12,reactionFrames:16};
  const check=readerCheck('film-director',timing);
  assert.match(check.read('{"check":"attention"}'),/F11.+F12/u);
  assert.match(check.read('{"check":"motion"}'),/F1 .+F11/u);
  assert.equal(readerCheck('editor',timing),undefined);
  assert.equal(readerCheck('film-director'),undefined);
});
