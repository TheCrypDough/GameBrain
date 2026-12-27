import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {nextMorning,register,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {parseTransition,transitionPath,transitionSubject} from '../src/story-lab/transition.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const proposal='Dad opens the cloakroom. Twenty wet coats drip on his boots.';
const roles=['narrative-continuity-specialist','screenwriter','film-director','gameplay-designer'];
async function prepare(t,options){
  const host=await studio(t,options);
  const sample=nextMorning(host);
  const {first,fields}=sample;
  const subject=transitionSubject(first.id,fields.review,'left',fields.left);
  const root='/studio/projects/'+host.p;
  const path=root+transitionPath(parseTransition(subject));
  const post=(changes={})=>host.send(path.split('?')[0],{via:subject,opening:proposal,id:uuid(),...changes});
  return {...host,...sample,subject,root,path,post};
}

async function workspace(t){
  const root=await mkdtemp(join(tmpdir(),'gb-continuity-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const path=join(root,'review');
  await mkdir(path);
  return {root,path:await realpath(path)};
}

async function ask(t,ctx,lines,model){
  const {p,store,subject,path:page,send}=ctx;
  const {missions}=store,{root,path}=await workspace(t);
  const packets=[],local=model?createOllamaBackend({model}):{
    provider:'ollama',model:'review-test',async installedDigest(){return '4'.repeat(64)},
    async complete({format}){return {complete:true,message:{role:'assistant',
      content:JSON.stringify(format.properties.opening?{opening:proposal}:
        Object.fromEntries(Object.entries(format.properties).map(([key,schema])=>[key,schema.enum[0]])))}}}
  };
  const recorded={...local,async complete(args){
    packets.push(JSON.parse(args.messages[1].content));
    return local.complete(args);
  }};
  const backend=model?createOpenBotTextBackend({backend:recorded,scratchRoot:root,
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):recorded;
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  const scopeId=missions.saveScope(p,{workspace:path,mode:'yolo',actions:['plan'],agentIds:[studioLead.id,specialistConsultant.id]});
  const draft=studioWorkReview(store,p,subject);
  const id=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
    studioWork:subject,reviewDraft:draft,question:lines?draft.direction:draft.question},(task,input)=>runner.validateTask(task,input));
  const exact=page+'&discussion=mission.'+id;
  assert.match(await (await send(exact)).text(),/No replies yet/u);
  try{for(let i=0;i<8&&await worker.tick();i++)await runner.stop()}finally{await runner.stop()}
  const {tasks}=missions.details(p,id);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(4).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  const shared=lines?draft.selectedParts:draft.parts;
  assert.ok(packets.length>=roles.length&&packets.length<=roles.length*2);
  assert.deepEqual([...new Set(packets.map(item=>item.missionGoal))],roles.map(role=>shared.asks[role]));
  for(const item of packets){
    assert.equal(item.sourcePost.text,shared.shared);
    assert.equal(item.sourcePost.text.includes(register.opening),lines);
  }
  for(const [i,role] of roles.entries()){
    if(model)t.diagnostic(role+' · '+tasks[i].answer.slice(0,225));
  }
  const text=JSON.stringify(packets);
  for(const omitted of [subject,p,ctx.fields.review,'Private book','Private author','Secret ending.','Hidden author notes',
    'Private school floor plan',borrowedHour.secret,borrowedHour.prose,borrowedHour.rightLater,register.prose,
    register.leftLater,register.rightLater,postage.opening,...lines?[]:[borrowedHour.leftLater,register.opening]])
    assert.equal(text.includes(omitted),false,omitted);
  const notes=store.storyPaths.transition(p,parseTransition(subject),'mission.'+id).discussion;
  assert.deepEqual(notes.replies.map(note=>note.body),tasks.map(task=>task.answer));
  assert.deepEqual(notes.replies.map(note=>note.testRole??null),lines?roles:roles.map(x=>x==='screenwriter'?null:x));
  return {exact,id,draft,notes};
}

test('the assigned crew gets timing by default and only the selected story lines after opt-in',{timeout:480000},async t=>{
  const ctx=await prepare(t);
  const {exact,draft}=await ask(t,ctx,false);
  assert.deepEqual(draft.crew,roles);
  assert.doesNotMatch(await (await ctx.send(exact)).text(),/data-suggested-opening/u);
  assert.equal(reviewPart(draft,draft.direction+' revised','screenwriter'),undefined);
  const selected=await ask(t,ctx,true,process.env.GAMEBRAIN_TEST_TRANSITION_OPENBOT);
  const html=await (await ctx.send(selected.exact)).text();
  assert.match(html,/data-suggested-opening/u);
  assert.match(html,/data-transition-check="skip"/u);
  assert.equal(ctx.lab.open(ctx.p,ctx.left.id).latest,ctx.left.id);
});

test('a proposed opening changes only that line, preserves both original takes, and keeps notes on the selected action',async t=>{
  const {send,post,p,store,lab,path,subject,fields,first,left,right,root,other}=await prepare(t);
  const link=parseTransition(subject);
  const alt=transitionSubject(first.id,fields.review,'right',fields.left);
  const b=root+transitionPath(parseTransition(alt));
  const uuidPost=uuid();
  const action=path.split('?')[0];
  assert.equal((await send(path,undefined,false)).status,303);
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path+'&via='+subject)).status,400);
  assert.equal((await send(path.replace('.left.','.up.'))).status,400);
  assert.equal((await send(path.replace('/'+first.id+'/transition','/'+right.id+'/transition'))).status,404);
  assert.equal((await send(path.replace(fields.left,first.id+'.'+fields.review))).status,409);
  assert.equal((await send(path.replace(fields.left,left.id+'.'+fields.review))).status,409);
  assert.equal((await send(action,{via:subject,id:uuid(),opening:proposal},true,'https://other.invalid')).status,403);
  assert.equal((await post({opening:'  '+register.opening})).status,400);
  assert.equal((await post({opening:'z'.repeat(131)})).status,400);
  assert.equal((await post({opening:'  '})).status,400);
  assert.equal((await post({answer:'approve'})).status,400);
  const fieldsA={id:uuidPost,studioWork:subject,brief:'A note on this action only.'};
  assert.equal((await send(root+'/canvas',fieldsA)).status,303);
  assert.equal((await send(root+'/canvas',{...fieldsA,studioWork:alt})).status,409);
  const address=path+'&discussion=brief.'+uuidPost;
  assert.match(await (await send(address)).text(),/A note on this action only/u);
  assert.doesNotMatch(await (await send(b)).text(),/A note on this action only/u);
  assert.equal((await send(b+'&discussion=brief.'+uuidPost)).status,404);
  const before=lab.open(p,left.id);
  const id=uuid(),result=await post({id});
  assert.equal(result.status,303);
  assert.equal(result.headers.get('location'),root+'/story-lab/'+id+'#review');
  const next=lab.open(p,id);
  assert.equal(next.status,'draft');
  assert.equal(next.parent,left.id);
  assert.equal(next.version,2);
  assert.deepEqual(next.scene,{...before.scene,opening:proposal});
  assert.deepEqual(next.location,before.location);
  assert.deepEqual(lab.open(p,left.id).scene,before.scene);
  assert.equal(lab.open(p,right.id).latest,right.id);
  assert.equal(lab.open(p,first.id).latest,first.id);
  assert.equal((await post()).status,409);
  assert.equal((await send(root+'/canvas',{...fieldsA,id:uuid()})).status,409);
  assert.equal((await send(root+'/canvas?studioWork='+subject)).status,409);
  const historic=await (await send(address)).text();
  assert.match(historic,/previous transition/u);
  assert.match(historic,/A note on this action only/u);
  assert.doesNotMatch(historic,/data-opening-form|data-ask-transition|data-save-observation/u);
  assert.equal(store.storyPaths.transition(p,link,null).current,false);
  assert.equal(store.projectDetails(p).revisions.length,0);
});

test('an intervening review blocks a prepared question even when both scripts still match',async t=>{
  const ctx=await prepare(t);
  const {store,p,first,lab,subject,post}=ctx;
  const draft=studioWorkReview(store,p,subject);
  const {path}=await workspace(t);
  const scopeId=store.missions.saveScope(p,{workspace:path,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const prior=lab.open(p,first.id).reviews[0];
  lab.review(p,first.id,{id:uuid(),prior:prior.id,answers:prior.answers,decision:'approve',note:'Again.'});
  assert.throws(()=>store.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
    studioWork:subject,reviewDraft:draft,question:draft.question},()=>{}),/approval changed/u);
  assert.equal(store.missions.list(p,4).length,0);
  assert.equal((await post()).status,409);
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
test('on a phone, a crew reply replays the exact cut, recovers Skip and tries an opening without replacing a draft',
  {skip:!chrome,timeout:120000},async t=>{
  const ctx=await prepare(t);
  const {exact}=await ask(t,ctx,true);
  const {page,go,el,errors}=await phone(t,ctx);
  const {base,origin,first,fields,left,lab,p}=ctx;
  await page.goto(origin+base+'/'+first.id+'/paths');
  for(const key of ['left','right'])await page.selectOption('select[name="'+key+'"]',fields[key]);
  await go('[data-path-preview]');
  await go('[data-test-transition="left"]');
  await el('[data-transition][data-ready]').waitFor();
  assert.equal(await el('[data-st-label]').textContent(),'Last line · F515');
  assert.equal(await el('[data-st-line]').textContent(),borrowedHour.leftLater);
  assert.equal(await el('[data-shot="0"]').isVisible(),true);
  await el('[data-st-frame]').press('ArrowRight');
  assert.equal(await el('[data-st-label]').textContent(),'Opening · F0');
  assert.equal(await el('[data-shot="1"]').isVisible(),true);
  assert.equal(await el('[data-st-line]').textContent(),register.opening);
  await go('[data-see="skip"]');
  assert.equal(await el('[data-st-clue]').textContent(),register.clue);
  assert.equal(await el('[data-st-line]').textContent(),register.reminder);
  await page.goto(origin+exact+'#transition-notes');
  await el('[data-transition][data-ready]').waitFor();
  assert.equal(await el('#transition-notes [data-scene-note]').count(),4);
  const test=async selector=>{
    const item=el('[data-scene-note]').filter({has:el(selector)});
    if(!await item.evaluate(e=>e.open))await item.locator('summary').tap();
    await item.locator(selector).tap();
  };
  await test('[data-transition-check="play"]');
  await page.waitForFunction(()=>document.querySelector('[data-st-frame]').valueAsNumber< -10);
  await el('main').evaluate(node=>node.dispatchEvent(new Event('gamebrain:guide')));
  const held=await el('[data-st-frame]').inputValue();
  await page.waitForTimeout(140);
  assert.equal(await el('[data-st-frame]').inputValue(),held);
  await test('[data-transition-check="skip"]');
  assert.equal(await el('[data-st-line]').textContent(),register.reminder);
  await test('[data-transition-check="read"]');
  assert.equal(await el('.st-paper').evaluate(node=>node===document.activeElement),true);
  const edit=el('[data-opening-form] textarea');
  const mine='The rain is indoors now. Twenty wet coats drip in time.';
  await edit.fill(mine);
  assert.equal(await el('[data-ask-transition]').getAttribute('target'),'_blank');
  assert.equal(await el('[data-reviewed-only]').isVisible(),true);
  await test('[data-try-line]');
  assert.equal(await edit.inputValue(),proposal);
  assert.equal(await el('[data-st-line]').textContent(),proposal);
  await go('[data-wording="approved"]');
  assert.equal(await el('[data-st-line]').textContent(),register.opening);
  assert.equal(await el('[data-opening-save] button').isDisabled(),true);
  assert.equal(await edit.inputValue(),proposal);
  await go('[data-undo-words]');
  assert.equal(await edit.inputValue(),mine);
  assert.equal(await el('[data-st-line]').textContent(),mine);
  assert.equal(lab.open(p,left.id).latest,left.id);
  await page.setViewportSize({width:320,height:740});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await go('[data-opening-save] summary');
  await go('[data-opening-save] button');
  await page.waitForURL('**#review');
  const next=lab.open(p,lab.open(p,left.id).latest);
  assert.equal(next.status,'draft');
  assert.equal(next.scene.opening,mine);
  assert.equal(next.parent,left.id);
  await page.waitForLoadState();
  assert.deepEqual(errors,[]);
  await page.close();
});

test('Canvas shows exactly what will travel, lets me opt in to the selected lines, and waits for approval',
  {skip:!chrome},async t=>{
  const ctx=await prepare(t,{runner:{localTextConfigured:true,validateTask(){}}});
  const {p,store,subject,origin,path,first}=ctx;
  const work=await workspace(t);
  store.missions.saveScope(p,{workspace:work.path,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const {page,errors,go,el}=await phone(t,ctx);
  await page.goto(origin+path);
  await go('[data-ask-transition]');
  const draft=studioWorkReview(store,p,subject);
  assert.equal(await el('[data-reference-crew]').getAttribute('data-question'),draft.question);
  assert.ok(!draft.question.includes(first.scene.leftLater));
  assert.equal(await el('[data-use-piece]').isChecked(),false);
  await go('[data-share-piece] summary');
  assert.equal(await el('[data-piece-text]').inputValue(),draft.direction);
  assert.ok(draft.direction.includes(first.scene.leftLater));
  assert.ok(!draft.direction.includes(first.scene.rightLater));
  await go('[data-use-piece]');
  await go('[data-reference-crew]');
  assert.deepEqual(await el('[data-member]:checked').evaluateAll(items=>items.map(x=>x.dataset.member).sort()),[...roles].sort());
  assert.equal(await el('#lc-text').inputValue(),draft.direction);
  await page.getByRole('dialog').locator('[data-apply]').tap();
  assert.equal(store.missions.list(p,5).length,0);
  await go('[data-send]');
  const back=page.getByRole('link',{name:/Transition notes · Choice A/}).first();
  await back.waitFor();
  assert.equal(store.missions.list(p,5)[0].state,'draft');
  await back.tap();
  await el('#transition-notes').waitFor();
  assert.ok(page.url().startsWith(origin+path+'&discussion=mission.'));
  assert.match(await el('#transition-notes').innerText(),/No replies yet/u);
  assert.deepEqual(errors,[]);
  await page.close();
});

test('only listed checks and an original short line with the same quantities pass the writer review',async()=>{
  const {transitionCheck}=await import('../src/story-lab/transition-checks.mjs');
  const settings={lastFrame:515,skipFrame:288,lines:{opening:register.opening,last:borrowedHour.leftLater,
    result:borrowedHour.leftValue,clue:register.clue,reminder:register.reminder}};
  const screen=transitionCheck('screenwriter',settings),play=transitionCheck('gameplay-designer',settings);
  assert.equal(screen.read(JSON.stringify({opening:proposal})),proposal);
  assert.equal(screen.check(proposal),undefined);
  assert.ok(screen.check('Dad hangs his coat beside nineteen others.'));
  assert.ok(screen.check('Twenty coats and 2 chairs.'));
  assert.ok(screen.check(register.opening));
  assert.equal(screen.read(JSON.stringify({opening:'X'.repeat(131)})),undefined);
  assert.equal(play.read(JSON.stringify({check:'skip 3',focus:'clue'})),undefined);
  assert.equal(play.read(JSON.stringify({check:'knowledge',focus:'secret'})),undefined);
  const reply=play.read(JSON.stringify({check:'knowledge',focus:'reminder'}));
  assert.ok(reply.includes('F288')&&reply.includes(register.reminder));
});

test('an interrupted, unauthorized or stale save keeps the new opening in place on a phone',{skip:!chrome},async t=>{
  const ctx=await prepare(t);
  const {p,origin,path,first,left,lab}=ctx;
  const {page,el,go}=await phone(t,ctx);
  await page.goto(origin+path);
  await el('[data-transition][data-ready]').waitFor();
  const edit=el('[data-opening-form] textarea'),feedback=el('[data-opening-feedback]');
  await edit.fill(proposal);
  await go('[data-opening-save] summary');
  async function fails(reason){
    await go('[data-opening-save] button');
    await page.waitForFunction(needle=>document.querySelector('[data-opening-feedback]').textContent.includes(needle),reason);
    assert.match(await feedback.textContent(),/still here/u);
    assert.equal(page.url(),origin+path);
    assert.equal(await edit.inputValue(),proposal);
    assert.equal(await el('[data-st-line]').textContent(),proposal);
    assert.equal(await edit.isEditable(),true);
    assert.equal(lab.open(p,left.id).latest,left.id);
  }
  const post=origin+path.split('?')[0];
  await page.route(post,r=>r.abort(),{times:1});
  await fails('not confirmed');
  await page.route(post,r=>r.fulfill({status:401,json:{error:'Expired'}}),{times:1});
  await fails('Sign in');
  await page.route(post,r=>r.fulfill({status:201,json:{location:'/somewhere-else'}}),{times:1});
  await fails('not confirmed');
  const prior=lab.open(p,first.id).reviews[0];
  lab.review(p,first.id,{id:uuid(),prior:prior.id,answers:prior.answers,decision:'approve',note:'Changed elsewhere.'});
  await fails('latest scenes');
  assert.equal(await el('[data-opening-save] button').isEnabled(),true);
  await page.close();
});
