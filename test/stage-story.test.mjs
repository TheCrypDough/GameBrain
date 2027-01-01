import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {rubric,sceneExample} from '../src/story-lab/scene.mjs';
import {stageStory,blockingFor,stageLimit} from '../src/figure/stage-story.mjs';
import {stageTime} from '../src/figure/stage.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {followsStory,storyRange} from '../src/figure/inside-story.mjs';

const privateLine='Only the writer should see this.';
const sample={...sceneExample,prose:privateLine,secret:privateLine,reveal:8,handoff:24,reaction:15,payoff:15,
  left:'Pull the bronze handle beside the cabinet',leftReply:'Wind floods the room.\nThe door swings open.'};
const answers=Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']));
function approve({s,p},scene=sample){
  const id=uuid(),review=uuid();
  s.storyLab.save(p,{id,parent:null,scene,fact:null});
  s.storyLab.review(p,id,{id:review,prior:null,answers,note:privateLine,decision:'approve'});
  return {id,review,key:id+'.'+review};
}

test('author timing survives long shots, early reveals and the last frame of Film stage',()=>{
  for(const reveal of [1,2,3,4,239,240,241,510,550,551]){
    const cues={...sample,reveal,handoff:552,reaction:12,payoff:12};
    const clock=stageTime(blockingFor({cues}));
    const range=storyRange(cues,clock);
    assert.equal(clock.frames,576);
    assert.equal(clock.shots[range.first].start,552);
    assert.equal(clock.shots[range.last].end,576);
  }
  assert.match(stageLimit({...sample,handoff:547}),/24 seconds/);
});

test('only a current project approval starts an adaptation, down to the review id',async t=>{
  const host=await stageHost(t),{base,p,s,other,send}=host;
  const {id,key,review}=approve(host);
  const url=base+'/film-stage',start=url+'?decision=';
  const story=stageStory(s.storyLab,p,key);
  const plan=blockingFor(story),clock=stageTime(plan);
  assert.equal(story.cues.leftReply,sample.leftReply.replace('\n',' '));
  assert.ok(!(await (await send(start+key)).text()).includes(privateLine));
  const settings=firstPlay(plan),range=storyRange(story.cues,clock);
  settings.at=sample.handoff-1;
  for(const side of ['left','right'])Object.assign(settings[side],range,{label:sample[side],reply:story.cues[side+'Reply']});
  assert.ok(followsStory(story.cues,clock,settings));
  assert.ok(!followsStory(story.cues,clock,{...settings,at:1}));
  const save=decision=>send(url,{id:uuid(),plan,partner:null,choice:{id:uuid(),decision,settings}});
  const long=approve(host,{...sample,handoff:720});
  assert.match(await (await send(base+'/story-lab/'+long.id)).text(),/data-stage-limit/);
  const foreign=approve({s,p:other});
  for(const bad of [id,id+'.'+uuid(),key+'.more',long.key,foreign.key]){
    assert.ok((await send(start+bad)).status>=400);
    assert.ok((await save(bad)).status>=400);
  }
  const moved=uuid();
  s.storyLab.review(p,id,{id:moved,prior:review,answers,note:privateLine,decision:'approve'});
  assert.equal((await save(key)).status,409);
  assert.equal((await send(start+key)).status,409);
  assert.equal(s.actors.page(p).rows.length,0);
  const active=id+'.'+moved;
  const response=await save(active);
  assert.equal(response.status,201);
  const record=await response.json();
  const inside=base+'/actors/'+record.take+'/stage/'+record.id+'/inside';
  const next=uuid();
  const draft=await send(inside+'?rehearsal=save',{id:next,parent:record.rehearsal,settings,note:'',department:'film'});
  assert.equal(draft.status,201);
  assert.equal(s.filmStage.rehearsals.open(p,record.id,next).decision,active);
  s.storyLab.save(p,{id:uuid(),parent:id,scene:{...sample,reminder:privateLine},fact:null});
  const earlier=await (await send(inside+'?rehearsal='+next)).text();
  assert.match(earlier,/Earlier decision/);
  assert.ok(earlier.includes(sample.reminder)&&!earlier.includes(privateLine));
});

test('act out the reviewed choice, recover the clue after skip and keep both original payoffs private',
  {skip:!chrome,timeout:90000},async t=>{
  const host=await stageHost(t),{base,s,p,launch,cookie}=host;
  const {id,key}=approve(host);
  const origin=new URL(base).origin,app=await launch();
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  page.setDefaultTimeout(15000);
  const errors=[],posts=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{
    if(!req.url().startsWith(origin+'/'))errors.push('external request');
    if(req.method()!=='GET')posts.push(req.url());
  });
  await page.goto(base+'/story-lab/'+id);
  await page.locator('[data-stage-choice]').tap();
  await page.locator('[data-fs-story]').waitFor();
  assert.ok(!(await page.content()).includes(privateLine));
  await page.locator('[data-fs-choice]').tap();
  const box=page.locator('dialog.fs-choice');
  const el=k=>page.locator('[data-ip-'+k+']');
  const mode=phase=>page.locator('[data-ip-mode="'+phase+'"]').waitFor();
  await mode('ready');
  for(const side of ['left','right']){
    const left=side==='left';
    await el(left?'play':'skip').tap();
    await mode('move');
    assert.equal(await el('clue').innerText(),sample.clue);
    assert.equal(await el('caption').innerText(),left?sample.line:sample.reminder);
    assert.equal(await el('clock').innerText(),'Shot 2 · 0s 23f');
    assert.ok(await box.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await el(side).tap();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
    await el('choose').tap();
    await mode('done');
    assert.equal(await el('caption').innerText(),sample[side+'Later']);
    if(left)await el('restart').tap();
  }
  assert.deepEqual(posts,[]);
  await box.locator('[data-save-choice]').tap();
  await el('editor').waitFor();
  await mode('ready');
  assert.equal(posts.length,1);
  const [draft]=s.filmStage.rehearsals.list(p);
  assert.equal(s.filmStage.rehearsals.open(p,draft.scene,draft.id).decision,key);
  await page.setViewportSize({width:1300,height:864});
  assert.match(await el('at').innerText(),/^24 · 0s 23f/);
  await el('skip').tap();
  await mode('move');
  assert.equal(await el('caption').innerText(),sample.reminder);
  await page.waitForFunction(()=>{
    const text=document.querySelector('[data-ip-story]').getBoundingClientRect();
    const guide=document.querySelector('.gb-coach').getBoundingClientRect();
    return text.right<=guide.left||text.left>=guide.right||text.top>=guide.bottom||text.bottom<=guide.top;
  });
  await page.locator('[data-field=label]').first().fill('Take another way');
  assert.equal(await el('beat').innerText(),'Adaptation');
  assert.ok(!(await el('story').innerText()).includes(sample.reminder));
  assert.deepEqual(errors,[]);
});
