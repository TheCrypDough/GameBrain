import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID as id} from 'node:crypto';
import {studio} from './fixtures/scene-studio.mjs';
import {findSpecialist,specialistConsultant} from '../src/specialist-roster.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {retestExercise} from '../src/review-copy/exercise.mjs';
import {filmReply,filmSource,gameReply,saveReturn} from '../src/review-copy/reply.mjs';
import {reviewBuild} from '../src/review-copy/game.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {initial} from '../src/levels/track.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const text='I lost sight of the lantern.\r\nWait for me. <b>Private words</b>';
async function fixture(t,mode='game'){
  const dir=await mkdtemp(join(tmpdir(),'gb-retest-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'builds')});
  const ctx=await studio(t,{webBuilds,runner:{validateTask(){},async listAgents(){return [specialistConsultant]}}});
  const {store,send}=ctx;
  const p=store.createProject({title:'Private project',creator:'Director',media:mode==='game'?'game':'film',description:'Secret premise.'});
  const base='/studio/projects/'+p;
  const data={format:'gamebrain-feedback-1',key:'b'.repeat(32),observation:text};
  let revision,reply;
  if(mode==='film'){
    const media={id:id(),type:'video/mp4',size:100,sha256:'1'.repeat(64)};
    revision=store.addRevision(p,{label:'Private close-up',destination:'watch',notes:'Private story.'},null,media);
    const source=filmSource(revision,{media});
    reply=filmReply(JSON.stringify({...data,source,ms:875,muted:true,captions:false}),source,1000);
  }else{
    const take=store.levels.save(p,{id:id(),previous:null,copied:null,workflow:null,data:initial,sources:[]});
    const result=await send(base+'/levels/'+take.id+'/build',{data:JSON.stringify({label:'Hidden game'})});
    revision=(await result.json()).id;
    const {source}=reviewBuild(store,p,revision);
    reply=gameReply(JSON.stringify({...data,source,point:mode==='game'?'move':'skip'}),source);
  }
  const note=saveReturn(store,p,revision,reply);
  const subject='retest.'+note;
  const draft=studioWorkReview(store,p,subject);
  return {...ctx,p,base,dir,revision,note,subject,draft};
}

for(const [mode,team] of Object.entries({
  game:['controls-designer','gameplay-designer','onboarding-designer','playability-specialist'],
  interactive:['playable-film-assembly-specialist','narrative-continuity-specialist','gameplay-designer','accessibility-qa-specialist'],
  film:['editor','continuity-editor','supervising-sound-editor','film-delivery-specialist']
}))test('a saved '+mode+' note opens four distinct retests while the words and original source stay private',async t=>{
  const {store,p,other,revision,note,subject,draft}=await fixture(t,mode);
  assert.deepEqual(draft.crew,team);
  assert.equal(draft.link,'/canvas?note='+note);
  assert.throws(()=>studioWorkReview(store,other,subject),e=>e.status===404);
  assert.throws(()=>store.postBrief(other,{id:id(),brief:'Another note'},undefined,undefined,{studioWork:subject}),e=>e.status===404);
  assert.doesNotMatch(draft.question,/lantern|Private words|Wait for me/u);
  assert.match(draft.direction,/I lost sight of the lantern. Wait for me./u);
  assert.match(draft.question,mode==='film'?/0\.875 s[\s\S]*Muted · Captions off/u:mode==='game'?/Trying a control/u:/After skipping/u);
  for(const body of [draft.question,draft.direction]){
    for(const skip of [revision,p,note,'Private project','Private close-up','Hidden game','Private story','Secret premise'])
      assert.ok(!body.includes(skip));
    assert.ok(body.length<1600);
    for(const role of draft.crew){
      assert.ok(findSpecialist(role),role);
      const {kind,shared,ask,retest}=reviewPart(draft,body.replaceAll('\n','\r\n'),role);
      assert.equal(kind,'retest');
      assert.deepEqual(retest,{kind:mode,ms:mode==='film'?875:null});
      assert.equal(shared.includes('Private words'),body===draft.direction);
      assert.equal(ask,draft.parts.asks[role]);
      assert.ok(!Object.values(draft.parts.asks).some(line=>shared.includes(line)));
      const test=retestExercise(role,retest);
      assert.equal(test.read('{"test":"approve","hypothesis":"Released"}'),undefined);
      for(const choice of test.format.properties.test.enum){
        const run=record=>test.read(JSON.stringify({test:choice,record}));
        for(const record of test.format.properties.record.enum){
          const answer=run(record);
          assert.ok(answer.startsWith(mode==='film'?'Retest at 0.875 s · ':'Retest · '));
          assert.match(answer,/\nEvidence to collect · /u);
          assert.ok(!answer.includes('Private words'));
        }
        assert.equal(run('I tested 900 runs'),undefined);
        assert.equal(run('constructor'),undefined);
      }
      assert.equal(reviewPart(draft,body+' Edited.',role),undefined);
    }
  }
  store.addRevision(p,{label:'Something newer',destination:'external',url:'https://example.org/new',notes:'Private.'});
  assert.deepEqual(studioWorkReview(store,p,subject),draft);
  assert.equal(store.canvasNote(p,note).revision_id,revision);
  store.postBrief(p,{id:id(),brief:draft.question},undefined,undefined,{studioWork:subject});
});

test('long creator notes stay unedited, share only a visible excerpt and keep unsupported reports out',async t=>{
  const {store,p,revision}=await fixture(t);
  const words='A'.repeat(598)+'🌙'+'B'.repeat(900);
  const raw=store.postBrief(p,{id:id(),brief:words},{revisionId:revision,source:'web'});
  const review=studioWorkReview(store,p,'retest.'+raw);
  assert.ok(review.direction.length<=1600&&review.direction.isWellFormed());
  assert.ok(review.direction.includes('…')&&!review.direction.includes('BBBB'));
  assert.ok(!review.question.includes('AAAA'));
  assert.ok(store.canvasNote(p,raw).body.endsWith(words));
  const plain=store.postBrief(p,{id:id(),brief:'No picture.'},{revisionId:revision,source:'revision'});
  assert.throws(()=>studioWorkReview(store,p,'retest.'+plain),e=>e.status===404);
  assert.throws(()=>store.postBrief(p,{id:id(),brief:'Plain text.'},undefined,undefined,{studioWork:'retest.'+plain}),e=>e.status===404);
  assert.equal(store.canvasNotes(p,revision).count,2);
});

test('an older note reopens from Finish & share on a phone, with the crew unsent and comment sharing off',
  {skip:!chrome,timeout:35000},async t=>{
    const {origin,p,base,dir,store,send,note,subject,revision,draft,accessKey,other}=await fixture(t);
    const scopeId=store.missions.saveScope(p,{workspace:dir,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']});
    const root=origin+base;
    const more=Array.from({length:8},(_,i)=>store.postBrief(p,{id:id(),brief:'Private move '+i},{revisionId:revision,source:'web'}));
    store.addRevision(p,{label:'Later release',destination:'external',url:'https://example.org/latest',notes:'Keep.'});
    const latest=store.canvasVersions.state(p);
    const path=base+'/finish?revision='+revision;
    const reply=await send(path);
    const text=await reply.text();
    assert.ok(text.includes('Canvas notes on this version · 9'));
    assert.doesNotMatch(text,/Private words|Private move|lantern/u);
    assert.equal((await send(path+'&notes=3')).status,400);
    assert.equal((await send(path.replace(p,other)+'&notes=1')).status,404);
    assert.equal((await send(base+'/finish?notes=1')).status,400);
    assert.ok(!(await (await send(base+'/finish')).text()).includes('lantern'));
    assert.throws(()=>store.canvasNotes(other,revision,1));
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
    page.setDefaultTimeout(7900);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const posts=[],errors=[];
    page.on('request',r=>{if(r.method()==='POST')posts.push(r.url())});
    page.on('pageerror',e=>errors.push(e.message));
    const el=selector=>page.locator(selector);
    await page.goto(origin+path);
    await el('.finish-note-open').tap();
    await el('#version-notes article a[href$="'+more.at(-1)+'"]').first().waitFor();
    assert.equal(await el('#version-notes article').count(),6);
    await el('#version-notes').getByText('Older notes').tap();
    const focus=el('#version-notes article').filter({hasText:'lantern'});
    await focus.waitFor();
    assert.equal(await el('#version-notes article').count(),3);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await focus.getByText('Open original').tap();
    await page.waitForURL(root+'/canvas?note='+note);
    await el('[data-retest-links] a').first().tap();
    await page.waitForURL(root+'/canvas?studioWork='+subject);
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await el('[data-reference-crew]').tap();
    assert.equal(await el('#lc-text').inputValue(),draft.question);
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
      [...draft.crew].sort());
    await page.keyboard.press('Escape');
    await el('[data-share-piece] summary').tap();
    await el('[data-use-piece]').check();
    await el('[data-reference-crew]').tap();
    assert.equal(await el('#lc-text').inputValue(),draft.question,'a prepared draft cannot be silently replaced');
    await el('#lc-text').fill('');
    await el('[data-reference-crew]').tap();
    assert.equal(await el('#lc-text').inputValue(),draft.direction);
    await page.keyboard.press('Escape');
    assert.deepEqual(posts,[]);
    assert.equal(store.missions.list(p,1).length,0);
    const mission=store.missions.draftCanvasQuestion(p,{kind:'direct',requestId:id(),scopeId,roleIds:draft.crew,
      studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
    const data=store.missions.details(p,mission);
    for(const task of data.tasks){
      assert.doesNotMatch(task.input,/Private words|Private project|Private move|lantern|Secret premise/u);
      assert.equal(JSON.parse(task.input).canvasQuestion.part.kind,'retest');
    }
    const recent=store.canvasNotes(p,revision,2).rows.find(r=>r.id===note);
    assert.equal(recent.mission,mission);
    await page.goto(origin+path+'&notes=2');
    assert.equal(await focus.getByText('Latest crew question').getAttribute('href'),base+'/missions/'+mission);
    assert.deepEqual(store.canvasVersions.state(p),latest);
    assert.deepEqual(errors,[]);
});
