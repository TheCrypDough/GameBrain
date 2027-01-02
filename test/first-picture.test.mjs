import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {firstPictures} from '../src/production/first-pass.mjs';
import {pieceChoices,fromPiece} from '../src/production/starters.mjs';

const pitch='A playable film. On the autumn coast at sunset a storm clears. Track left. Private plot 9416.';
const make=(store,brief=pitch)=>store.exploreIdea({requestId:uuid(),brief});
const base=p=>'/studio/projects/'+p;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('one idea offers local setups and opens the chosen editor with the same named settings',async t=>{
  const {store,send}=await studio(t);
  for(const [brief,label,pick] of [
    [pitch,'Playable landscape',0],
    ['A film about a lonely beacon in the snow.','Playable landscape',1],
    ['A film. Two actors on a rooftop in the snow.','Film stage',0],
    ['A film about friends. No mountains.','Film stage',1],
    ['An adventure game about a lighthouse keeper on the coast.','RPG quest',0],
    ['A stealth game in a forest.','Stealth level',0],
    ['An ad. Portraits at dusk.','Film stage',2]
  ]){
    const p=make(store,brief),root=base(p);
    const {rows,id,revision}=firstPictures(store,store.studioIdea(p));
    assert.equal(rows[0].label,label,brief);
    assert.ok(rows.every(row=>row.tip&&row.summary));
    assert.doesNotMatch(JSON.stringify(rows),/9416|lonely beacon|lighthouse keeper/);
    const html=await (await send(root+'/idea')).text();
    assert.match(html,/data-first-picture/);
    assert.equal(!!store.production.latest(p),false);
    const path=root+'/production/first',body={id,revision,option:String(pick)};
    const result=await send(path,body);
    assert.equal(result.status,303,brief);
    const plan=store.production.latest(p),row=plan.outputs[0];
    assert.equal(plan.version,1);
    assert.equal(plan.vision,brief);
    const choice=pieceChoices(plan,row)[pick];
    assert.equal(choice.label,rows[pick].label);
    assert.equal(choice.summary,rows[pick].summary);
    const url=root+choice.path;
    assert.equal(result.headers.get('location'),url);
    const actual=await send(url);
    assert.equal(actual.status,200);
    assert.doesNotMatch(await actual.text(),/9416|lonely beacon|lighthouse keeper/);
    assert.equal((await send(path,body)).headers.get('location'),url);
    assert.equal((await send(path,{...body,id:uuid()})).status,409);
    assert.equal(store.production.latest(p).version,1);
    assert.doesNotMatch(await (await send(root+'/idea')).text(),/data-first-picture/);
    if(brief===pitch){
      const session=fromPiece(store,p,row.id,'landscape');
      for(const k of ['land','surface','travel'])assert.deepEqual(session[k],rows[0].picture[k]);
    }
  }
});

test('the server rejects foreign, stale and malformed starts and preserves shared rules',async t=>{
  const {store,send}=await studio(t);
  const p=make(store),other=make(store);
  const {id,revision}=firstPictures(store,store.studioIdea(p));
  const body={id,revision,option:'0'},path=base(p)+'/production/first';
  assert.equal((await send(base(other)+'/production/first',body)).status,409);
  assert.equal((await send(path,{...body,revision:uuid()})).status,409);
  for(const option of ['9','00','-1','2a','constructor'])assert.equal((await send(path,{...body,option})).status,400);
  assert.notEqual((await send(path,body,false)).status,303);
  assert.equal((await send(path,body,true,'https://outside.invalid')).status,403);
  assert.ok(!store.production.latest(p)&&!store.production.latest(other));
  for(const brief of ['A book. A game and a film.','A book.','A drawn cartoon. A sailor waves.']){
    const own=make(store,brief);
    assert.ok(!firstPictures(store,store.studioIdea(own)));
    const html=await (await send(base(own)+'/idea')).text();
    assert.match(html,/data-shared-plan/);
    assert.doesNotMatch(html,/data-first-picture/);
  }
});

test('preview nine alternatives on a phone and open the film without dispatch or an earlier save',
  {skip:!chrome,timeout:60000},async t=>{
  const {store,origin,accessKey}=await studio(t),p=make(store),root=origin+base(p);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.goto(root+'/idea');
  const choice=el('[data-ip-choice]'),action=el('[data-first-picture] [type=submit]');
  assert.equal(await choice.locator('option').count(),9);
  for(const index of [0,1,2,3,4,5,6,7,8,0]){
    await choice.selectOption(String(index));
    await page.waitForFunction(()=>!document.querySelector('[data-ip-message]').textContent);
    assert.ok(await el('[data-ip-frame] canvas').isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(index===0){
      assert.ok(await action.evaluate(a=>a.getBoundingClientRect().bottom<=innerHeight));
      await el('[data-ip-scrub]').press('End');
      assert.equal(await el('[data-ip-clock]').innerText(),'96 / 96');
      await el('[data-ip-play]').tap();
      await page.waitForFunction(()=>document.querySelector('[data-ip-play]').textContent==='Pause');
    }
  }
  assert.deepEqual(posts,[]);
  assert.ok(!store.production.latest(p));
  await action.tap();
  await el('[data-landscape]:not([inert])').waitFor();
  assert.equal(page.url(),root+'/landscape?piece='+store.production.latest(p).outputs[0].id);
  assert.deepEqual(posts,[root+'/production/first']);
  assert.deepEqual(errors,[]);
});
