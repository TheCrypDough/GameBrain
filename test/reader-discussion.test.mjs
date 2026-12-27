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
      assert.deepEqual(post.replies.map(row=>row.testRole),draft.crew);
      if(chrome&&lines){
        const {page,el,errors}=await phone(t,ctx);
        await page.goto(ctx.origin+exact);
        const nodes=el('#reader-notes [data-scene-note]');
        assert.equal(await nodes.count(),4);
        for(const [i,row] of post.replies.entries()){
          const node=nodes.nth(i),button=node.locator('[data-open-rehearsal]');
          if(i)await node.locator('summary').tap();
          await button.tap();
          assert.equal(await el('[data-reading-task]').textContent(),row.body);
          const first=['skip','last','skip','control'][i];
          assert.equal(await el(rehearsalPoint(first)).getAttribute('aria-pressed'),'true');
          const room=el('[data-reading-room]');
          await room.getByRole('button',{name:'Back to notes'}).tap();
          await room.waitFor({state:'hidden'});
          assert.equal(page.url(),ctx.origin+exact);
          assert.ok(await button.evaluate(node=>node===document.activeElement));
        }
        assert.equal(store.storyLab.open(p,first.id).latest,first.id);
        const fields={intent:'proposal',post:key,role:'film-director',id:uuid(),field:'reminder',line:'Only one can occupy this berth.'};
        assert.equal((await send(path(two),fields)).status,404);
        assert.equal((await send(exact,{...fields,role:'editor'})).status,409);
        assert.equal((await send(exact,{...fields,post:discussions[0]})).status,400);
        await nodes.nth(1).locator('[data-open-rehearsal]').tap();
        await el('.reading-edit summary').tap();
        await el('.reading-edit textarea').fill(fields.line);
        await page.keyboard.press('Escape');
        await nodes.nth(2).locator('[data-open-rehearsal]').tap();
        await el('.reading-edit summary').tap();
        assert.match(await el('[data-reading-attribution]').textContent(),/Film Director/u);
        await el('.reading-edit .action').tap();
        const credit=el('[data-reading-origin]');
        await credit.waitFor();
        assert.match(await credit.textContent(),/Check by Film Director/u);
        assert.equal(await credit.locator('a').getAttribute('href'),exact);
        assert.equal(await el('.sl-diff ins').first().textContent(),fields.line);
        assert.equal(missions.list(p,5).length,2);
        await page.close();
        assert.deepEqual(errors,[]);
      }
      if(model)for(const task of tasks)t.diagnostic(task.specialist+' · '+task.answer.slice(0,240));
    }
    assert.equal(list().length,2);
    assert.equal(store.storyLab.history(p,first.id).length,chrome?2:1);
    withdraw();
    const archived=await (await send(path(one,discussions[0]))).text();
    assert.ok(archived.includes(discussions[1])&&archived.includes('Reader notes'));
    assert.doesNotMatch(archived,/data-ask-reading|data-open-rehearsal|data-reading-room/u);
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

const rehearsalPoint=id=>'[data-reading-point="'+id+'"]';

test('a creator can compare the actual opening, control and outcomes from a reader note without a mission or a guessed route',
  {skip:!chrome,timeout:120000},async t=>{
    const ctx=await reading(t),{origin,store,p,list,withdraw}=ctx;
    const refs={};
    for(const moment of Object.keys(moments))refs[moment]=await arrive(ctx,{moment});
    const {page,el,go,errors}=await phone(t,ctx);
    const posted=[];
    page.on('request',r=>{if(r.method()!=='GET')posted.push(r.method())});
    const modal=el('[data-reading-room]'),trigger=el('.first-response [data-open-rehearsal]');
    const text=name=>el('[data-reading-'+name+']').textContent();
    const at=async (id,frame,line)=>{
      await go(rehearsalPoint(id));
      assert.equal(await text('frame'),'F'+frame);
      assert.equal(await text('line'),line);
      assert.equal(await el('[data-reading-point][aria-pressed=true]').count(),1);
      assert.equal(await el(rehearsalPoint(id)).getAttribute('aria-pressed'),'true');
    };
    const open=async moment=>{
      await page.goto(origin+refs[moment].url);
      assert.equal(await modal.count(),1);
      assert.ok(!await modal.isVisible());
      assert.equal((await page.content()).includes(phrase),moment==='passage');
      for(const value of [borrowedHour.prose,borrowedHour.secret,'Private coda.','Private preface.','Hidden author notes.'])
        assert.ok(!(await page.content()).includes(value));
      await trigger.tap();
      await modal.waitFor();
      assert.equal(await modal.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    };
    await open('passage');
    assert.equal(await text('frame'),'F0');
    await go('.reading-page summary');
    assert.equal(await el('.reading-page p').textContent(),phrase);
    await at('before',107,borrowedHour.opening);
    await page.keyboard.press('Escape');
    await modal.waitFor({state:'hidden'});
    assert.equal(await trigger.evaluate(n=>document.activeElement===n),true);
    await open('film');
    assert.equal(await text('frame'),'F107');
    await at('reveal',108,borrowedHour.line);
    await go('[data-reading-run]');
    await el('[data-reading-frame]').filter({hasText:'F227'}).waitFor();
    assert.equal(await text('line'),borrowedHour.line);
    await at('control',228,borrowedHour.line);
    await at('film',228,borrowedHour.rightReply);
    await page.setViewportSize({width:320,height:740});
    let release;
    const gate=new Promise(done=>{release=done});
    const stage='**/rooms/story-stage.mjs';
    await page.route(stage,async route=>{await gate;await route.continue()});
    await open('handoff');
    const position=()=>el(rehearsalPoint('skip')).boundingBox();
    const pending=await position();
    release();
    await el('[data-reading-mask]').waitFor();
    await page.unroute(stage);
    assert.deepEqual(await position(),pending);
    assert.equal(await text('line'),borrowedHour.reminder);
    await at('last',227,borrowedHour.line);
    await at('control',228,borrowedHour.line);
    assert.equal(await text('clue'),borrowedHour.clue);
    await at('skip',228,borrowedHour.reminder);
    assert.equal(await text('clue'),borrowedHour.clue);
    const close=modal.getByRole('button',{name:'Back to notes'});
    await close.tap();
    await modal.waitFor({state:'hidden'});
    assert.equal(page.url(),origin+refs.handoff.url);
    await open('choice');
    const mask=el('[data-reading-mask]');
    await mask.waitFor();
    await at('a',228,borrowedHour.leftReply);
    await mask.tap();
    assert.equal(await el('[data-reading-caption]').isVisible(),false);
    await at('b',228,borrowedHour.rightReply);
    assert.equal(await el('[data-reading-caption]').isVisible(),false);
    assert.ok(!(await modal.innerText()).includes(borrowedHour.rightReply));
    await mask.tap();
    await at('holdA',347,borrowedHour.leftReply);
    await at('holdB',347,borrowedHour.rightReply);
    await at('laterA',348,borrowedHour.leftLater);
    await at('laterB',348,borrowedHour.rightLater);
    assert.ok((await text('status')).includes(borrowedHour.rightValue));
    await go('[data-reading-run]');
    await el('[data-reading-frame]').filter({hasText:/^F(?:3[5-9]|4[0-9]|5[01])/u}).waitFor();
    await close.tap();
    await trigger.tap();
    assert.equal(await text('frame'),'F228');
    await close.tap();
    assert.deepEqual(posted,[]);
    assert.equal(list().length,4);
    assert.equal(store.missions.list(p,1).length,0);
    withdraw();
    await page.reload();
    assert.equal(await modal.count(),0);
    assert.equal(await trigger.count(),0);
    assert.deepEqual(errors,[]);
  });

test('a fresh invitation cannot interrupt an open rehearsal or silently replace its reader',
  {skip:!chrome,timeout:78000},async t=>{
    const ctx=await reading(t,{marks:null}),{origin,guest,list}=ctx;
    const item=await arrive(ctx,{moment:'film'});
    const {page,el,go,errors}=await phone(t,ctx);
    await page.goto(origin+item.url);
    await go('[data-first-reader] button[value=invite]');
    const share=new URL(await el('[data-link]').inputValue());
    await go('.first-response [data-open-rehearsal]');
    await go(rehearsalPoint('last'));
    assert.equal(await el('[data-reading-mask]').isVisible(),false);
    assert.equal(await el('[data-reading-line]').textContent(),borrowedHour.line);
    assert.equal(await el('[data-reading-frame]').textContent(),'F227');
    const {token}=await (await guest('start',share.hash.slice(1))).json();
    const state=el('[data-reader-status]');
    await state.filter({hasText:'Guest is reading'}).waitFor({state:'attached'});
    assert.equal(await el('[data-link]').inputValue(),'');
    assert.ok(await el('[data-reading-room]').isVisible());
    assert.equal((await guest('send',token,{...response,observation:'The second reader.'})).status,200);
    await state.filter({hasText:'Invitation closed'}).waitFor({state:'attached'});
    assert.ok(await el('[data-reading-room]').isVisible());
    assert.equal(await el('[data-reading-frame]').textContent(),'F227');
    await page.keyboard.press('Escape');
    assert.equal(page.url(),origin+item.url);
    assert.equal(list().length,2);
    assert.ok(!(await page.content()).includes('The second reader.'));
    await page.getByRole('link',{name:'All responses'}).tap();
    await page.getByText(/The second reader\./u).waitFor();
    assert.deepEqual(errors,[]);
  });
