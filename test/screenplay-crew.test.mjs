import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {scriptMark,scriptReturn} from '../src/screenplay/review.mjs';
import {reviewLimit} from '../src/screenplay/format.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';

const words='Leave the lamp on.';
const secret='Private direction about the swimming lesson.';
const reply='Leave one lamp for me.';
function script({p,store,base}){
  const body='A mooring snaps. 🛟\n\n@KEEPER\n'+words+'\n\nA face at the glass.\n\n@KEEPER\n'+words;
  const scene=()=>({key:uuid(),heading:'EXT. ISLAND - NIGHT',body,notes:secret,source:null});
  const row={id:uuid(),parent:null,fork:false,title:'Off the page',scenes:[scene(),scene()]};
  const id=store.screenplays.save(p,row);
  const {key}=row.scenes[1];
  const start=body.lastIndexOf(words),end=start+words.length;
  const root=base.slice(0,-'/story-lab'.length);
  const subject=['script',id,key,start,end].join('.');
  return {id,key,root,row,body,start,end,subject,url:root+'/manuscript/screenplays?script='+id};
}

test('a review follows the saved script, exact scene and selected occurrence, keeping other text private',async t=>{
  const ctx=await studio(t),{p,other,store,send}=ctx;
  const {id,key,root,body,start,end,row,subject,url}=script(ctx);
  const draft=studioWorkReview(store,p,subject);
  assert.equal(draft.crew.length,7);
  assert.ok(draft.direction.includes(words));
  assert.ok(!draft.question.includes(words));
  assert.doesNotMatch(JSON.stringify(draft),/face at the glass|swimming lesson|ISLAND|Off the page/);
  assert.deepEqual(scriptMark(subject),{revision:id,key,start,end});
  const bad=mark=>assert.throws(()=>studioWorkReview(store,p,mark));
  for(const suffix of [start+'.'+start,'0.'+(end+1),'01.2','0.'+(reviewLimit+1),'0.'+(body.indexOf('🛟')+1)]){
    bad('script.'+id+'.'+key+'.'+suffix);
  }
  bad(subject+'.0');
  bad(subject.replace(key,uuid()));
  assert.throws(()=>studioWorkReview(store,other,subject));
  const note=brief=>store.postBrief(p,{id:uuid(),brief},undefined,undefined,{studioWork:subject});
  const a=note('Hold on the light <script>danger()</script>'),b=note('Try silence.');
  const path=root+scriptReturn(subject,'brief.'+a);
  const html=await (await send(path)).text();
  assert.match(html,/light &lt;script&gt;/);
  assert.ok(!html.includes('Try silence.')&&html.includes('brief.'+b));
  assert.equal((await send(path.replace(key,row.scenes[0].key))).status,404);
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path,undefined,false)).status,303);
  const later=store.screenplays.save(p,{...row,id:uuid(),parent:id});
  assert.equal((await send(path.replace('script='+id,'script='+later))).status,404);
  assert.doesNotMatch(await (await send(url.replace(id,later))).text(),/script\.[a-f0-9-]{36}\.|Hold on the light/);
  assert.doesNotMatch(await (await send(url+'&export=fountain')).text(),/Hold on the light|swimming lesson|Try silence/);
  const long={...row,id:uuid(),scenes:[{...row.scenes[0],body:'a\n'.repeat(12000)}]};
  store.screenplays.save(p,long);
  const request=studioWorkReview(store,p,'script.'+long.id+'.'+long.scenes[0].key+'.'+(24000-reviewLimit)+'.24000');
  assert.ok(request.direction.length<=1600);
});

async function team(t,model){
  const dir=await mkdtemp(join(tmpdir(),'gb-script-crew-'));
  const packets=[],instructions=[];
  const local=model?createOllamaBackend({model}):{provider:'ollama',model:'fixture',
    async installedDigest(){return '6'.repeat(64)},
    async complete({format}){return {complete:true,message:{role:'assistant',
      content:format?.properties.focus?JSON.stringify({focus:'w3',test:format.properties.test.enum[0]}):
        format?.properties.replacement?JSON.stringify({replacement:reply}):'Read it once. '+reply}}}};
  const watched={...local,async complete(args){
    packets.push(args.messages[1].content);
    instructions.push(args.messages[0].content);
    return local.complete(args);
  }};
  const backend=model?createOpenBotTextBackend({backend:watched,scratchRoot:dir,
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  const host={};
  const ctx=await studio(t,{runner:host});
  const {store,p}=ctx,{missions}=store;
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  Object.assign(host,runner);
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(dir,{recursive:true,force:true,maxRetries:3});});
  const scopeId=missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',actions:['plan'],
    agentIds:[studioLead.id,specialistConsultant.id]});
  const source=script(ctx);
  const {subject}=source;
  const draft=studioWorkReview(store,p,subject);
  async function run(include){
    const turn=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
      studioWork:subject,reviewDraft:draft,question:include==='rewrite'?draft.alternative:include?draft.direction:draft.question},
    (task,input)=>runner.validateTask(task,input));
    const count=packets.length;
    assert.equal(missions.details(p,turn).state,'draft');
    missions.authorize(p,turn,'mission',missions.details(p,turn).reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,turn);
    assert.deepEqual(tasks.map(r=>r.run_state),draft.crew.map(()=>'completed'),tasks.map(r=>r.last_error).join(' '));
    const script=store.screenplays.open(p,source.id);
    const {post}=store.screenplays.notes(p,script,subject,'mission.'+turn);
    assert.equal(post.replies.length,7);
    assert.deepEqual(script.scenes,source.row.scenes);
    const sent=packets.slice(count);
    assert.ok(sent.length>=7);
    for(const packet of sent){
      const task=JSON.parse(packet);
      assert.equal(task.screenplayExcerpt,include?words:undefined);
      assert.ok(!task.sourcePost.text.includes(words));
      assert.equal(packet.includes(words),!!include);
      assert.doesNotMatch(packet,/face at the glass|swimming lesson|ISLAND|Off the page|Private book|Secret ending/);
      assert.equal(!!task.focusChoices,include===true);
      if(include==='rewrite')assert.equal(task.selectionType,'spoken dialogue');
      assert.doesNotMatch(task.instructions,/observable check/);
      assert.equal(Object.values((include==='rewrite'?draft.alternativeParts:draft.parts).asks).filter(ask=>packet.includes(ask)).length,1);
    }
    if(include!=='rewrite')assert.ok(instructions.slice(count).some(s=>s.includes('table read')));
    assert.ok(instructions.slice(count).every(s=>!s.includes('review or edit frame')));
    if(include===true)assert.ok(post.replies.every(r=>r.testRole));
    if(model)for(const r of post.replies)console.log(r.author+' · '+r.body);
    return turn;
  }
  return {...ctx,...source,draft,run};
}

test('a phone can read the panel replies and replace the second occurrence in the second scene only',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:46000},async t=>{
  const {p,store,origin,root,accessKey,url,subject,row,draft,body,start,end,run}=await team(t);
  const tests=await run(true);
  const mission=await run('rewrite');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(9000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=k=>page.locator('[data-sc-'+k+']');
  await page.goto(origin+root+scriptReturn(subject,'mission.'+tests));
  await el('replies').waitFor();
  assert.equal(await el('exercise').count(),7);
  assert.equal(await el('borrow').count(),0);
  await el('read').first().tap();
  const focus=el('practice').locator('mark');
  assert.equal(await focus.innerText(),'lamp');
  await el('cover').first().tap();
  assert.ok(await focus.isHidden());
  await el('cover').first().tap();
  assert.ok(await focus.isVisible());
  for(let i=0;i<4;i++)await el('time').tap();
  assert.match(await el('measures').innerText(),/Difference/);
  await el('close').tap();
  await el('read').first().tap();
  assert.equal(await el('measures').innerText(),'');
  await el('close').tap();
  await el('to-notes').first().tap();
  await el('to-notes').first().tap();
  assert.equal((await el('notes').inputValue()).split('Dialogue Specialist').length,2);
  assert.equal(await el('body').inputValue(),body);
  page.once('dialog',dialog=>dialog.accept());
  await page.goto(origin+url+'#scene-'+row.scenes[1].key);
  await el('crew').waitFor();
  await el('body').evaluate((t,[a,b])=>{t.focus();t.setSelectionRange(a,b)},[start,end]);
  const route=root+'/canvas?studioWork='+subject;
  await page.locator('[data-sc-crew][href="'+route+'"]').waitFor();
  assert.equal(await el('marks').locator('a').count(),1);
  const [canvas]=await Promise.all([page.context().waitForEvent('page'),el('crew').tap()]);
  canvas.setDefaultTimeout(8500);
  canvas.on('pageerror',e=>errors.push(e.message));
  await canvas.waitForURL(origin+route);
  assert.equal(await canvas.locator('[data-review-for]').count(),7);
  assert.equal(await canvas.locator('[data-piece-text]').inputValue(),draft.direction);
  await canvas.locator('[data-share-piece] summary').tap();
  await canvas.locator('[data-script-intent]').selectOption('rewrite');
  assert.equal(await canvas.locator('[data-rewrite-prompt]').inputValue(),draft.alternative);
  assert.ok(await canvas.locator('[data-piece-text]').isHidden());
  await canvas.locator('[data-script-intent]').selectOption('test');
  await canvas.locator('[data-reference-crew]').tap();
  assert.equal(await canvas.locator('#lc-text').inputValue(),draft.question);
  assert.deepEqual(await canvas.locator('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),[...draft.crew].sort());
  await canvas.getByRole('dialog').locator('[data-apply]').tap();
  const back=canvas.locator('a[href*="mission.'+mission+'"]',{hasText:'Screenplay notes'}).first();
  const link=await back.getAttribute('href');
  assert.equal(link,root+scriptReturn(subject,'mission.'+mission));
  await canvas.close();
  await page.goto(origin+link);
  await el('replies').waitFor();
  assert.equal(await el('reply').count(),1);
  assert.equal(await el('contributor').count(),7);
  assert.match(await el('group-count').innerText(),/7 replies/);
  await page.locator('[data-sc-borrow=all]').tap();
  assert.equal(await el('replacement').inputValue(),reply);
  assert.equal(await el('preview').locator('.sc-focus').innerText(),words);
  await el('drop').tap();
  assert.equal(await el('jump').inputValue(),'1');
  assert.equal(await el('replies').locator('blockquote').innerText(),words);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const text=el('reply').first().locator('textarea');
  const borrow=async()=>{
    await text.evaluate((area,n)=>{area.focus();area.setSelectionRange(area.value.length-n,area.value.length)},reply.length);
    await page.locator('[data-sc-borrow=part]').tap();
    assert.equal(await el('replacement').inputValue(),reply);
  };
  await borrow();
  await el('fork').tap();
  assert.match(await el('result').innerText(),/discard/);
  await el('adopt').tap();
  assert.equal(await el('body').inputValue(),body.slice(0,start)+reply);
  assert.equal(await el('crew').getAttribute('href'),null);
  await el('backout').tap();
  assert.equal(await el('body').inputValue(),body);
  await borrow();
  await el('adopt').tap();
  await el('save').tap();
  await page.waitForURL(u=>u.searchParams.has('script')&&u.searchParams.get('script')!==row.id);
  const saved=store.screenplays.open(p,new URL(page.url()).searchParams.get('script'));
  assert.equal(saved.version,2);
  assert.deepEqual(saved.scenes[0],row.scenes[0]);
  assert.deepEqual(saved.scenes[1],{...row.scenes[1],body:body.slice(0,start)+reply});
  assert.deepEqual(store.screenplays.open(p,row.id).scenes,row.scenes);
  assert.equal(await el('reply').count(),0);
  assert.deepEqual(errors,[]);
});

test('seven separate screenplay readers see counts or the chosen words only after approval',
  {timeout:600000},async t=>{
  const model=process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const {run}=await team(t,model);
  if(!model)await run(false);
  await run(true);
});
