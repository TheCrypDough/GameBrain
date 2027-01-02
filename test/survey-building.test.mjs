import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {orrery} from '../src/splats/example.mjs';
import {decode} from '../src/splats/input.mjs';
import {firstWalk,cameraPlan} from '../src/splats/plan.mjs';
import {surveyFloors} from '../src/splats/building.mjs';
import {empty,addRoom} from '../src/rooms/plan.mjs';
import {studio} from './fixtures/scene-studio.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
function scan(){
  const visit=(x,n,level)=>({east:x,north:n,level,heading:0,pitch:0,height:1.63,fov:74,seconds:1,surface:'wood'});
  const outline=[[-8,-7,8,-7],[8,-7,8,7],[8,7,-8,7],[-8,7,-8,-7]];
  return cameraPlan({...firstWalk([14,7,14],true),name:'Private camera words',
    stops:[visit(-3,-2,-2.4),visit(-3,-2,0),visit(3,2,0),visit(3,2,3.26),visit(3,1,3.26),visit(3,1,0),visit(-4,0,0)],
    walls:[-2.4,0,3.26].flatMap(m=>outline.map(w=>[...w,m]))});
}
function review({store,p}){
  const {key,stamp}=store.captures.source(p,'orrery');
  const take=store.captures.save(p,{id:uuid(),key,stamp,latest:'',from:'',plan:JSON.stringify(scan())},decode(orrery(),'test.splat'));
  const approved={id:uuid(),previous:'',decision:'approve',digest:take.digest,checked:'yes',frame:'1',note:'Private director note'};
  store.captures.review(p,take.id,approved);
  const path='/studio/projects/'+p+'/places/floors?scan='+take.id+'&review='+approved.id;
  return {take,approved,path};
}

test('survey levels use a single continuous visit, fitted walls and a shared coordinate frame',()=>{
  const input=scan(),old=structuredClone(input);
  const floors=surveyFloors(input,8);
  assert.deepEqual(input,old);
  assert.deepEqual(floors.map(f=>[f.label,f.visits,f.plan.stops.length]),[['-2.4 m',1,1],['Ground',2,2],['+3.26 m',1,2]]);
  assert.equal(floors[0].plan.walls[0].height,2.18);
  assert.deepEqual(floors[1].plan.stops.map(s=>[s.east,s.north]),[[-3,-2],[3,2]]);
  assert.equal(floors[1].plan.basis,'inferred');
  assert.throws(()=>surveyFloors({...input,walls:input.walls.slice(0,8)},1),/player wall/);
  assert.throws(()=>surveyFloors({...input,walls:input.walls.map(w=>w[4]===-2.4?[...w.slice(0,4),-2.2]:w),stops:input.stops.map(s=>s.level===-2.4?{...s,level:-2.2}:s)},1),/2.4 to 6/);
});

test('save an approved survey once as independent rooms, pin all levels and reject changed spacing or an older approval',async t=>{
  const session=await studio(t),{store,p,other,send}=session;
  const {path,approved,take}=review(session);
  const places=store.library.places,book=store.connectedPlaces;
  const before=empty();addRoom(before,[0,0],[6,8]);
  const prior=places.rooms.save(p,'design','',JSON.stringify(before));
  const {draft}=book.survey(p,take.id,approved.id);
  const fields={id:uuid(),parent:'',consent:'yes',record:JSON.stringify(draft)};
  assert.equal((await send(path,fields,false)).status,401);
  assert.equal((await send(path.replace(p,other),fields)).status,404);
  assert.equal((await send(path+'&scan='+take.id)).status,400);
  const view=await (await send(path)).text();
  assert.match(view,/Save floors and location/);
  assert.doesNotMatch(view,/Private camera words|Private director note/);
  for(const edit of [d=>d.stairs[0].to[1]+=1,d=>d.stairs[1].rise=4,d=>d.levels.reverse()]){
    const rotated=structuredClone(draft);edit(rotated);
    assert.equal((await send(path,{...fields,record:JSON.stringify(rotated)})).status,409);
  }
  assert.equal((await send(path,{...fields,consent:'no'})).status,400);
  assert.deepEqual(places.list(p),[]);
  const saved=await (await send(path,fields)).json();
  assert.ok(saved.current,saved.error);
  const {current}=saved;
  assert.equal(current.origin.same,true);
  assert.deepEqual(current.origin.heights,[-2.4,0,3.26]);
  assert.equal((await (await send(path,fields)).json()).current.id,current.id);
  assert.equal(places.list(p).length,3);
  assert.ok(places.list(p).every(s=>s.localOnly&&!('latitude' in s)));
  assert.equal(places.rooms.latest(p,'design').id,prior.id);
  const stage=book.stage(p,current.id);
  assert.ok(stage.layers.every(l=>l.offset.every(x=>x===0)));
  assert.equal(stage.layers[1].base,2.4);
  assert.equal(stage.layers[2].base,5.66);
  const [floor]=current.saved.levels;
  const {space}=book.source(p,floor);
  const top=places.rooms.latest(p,space);
  assert.equal(top.id,floor);
  const copy=places.rooms.save(p,space,floor,JSON.stringify({...top.plan,name:'Revision'}));
  assert.equal(book.source(p,floor).revision,1);
  const next=book.save(p,{id:uuid(),record:JSON.stringify({...current.saved,levels:[copy.id,...current.saved.levels.slice(1)]}),parent:current.id});
  assert.equal(next.origin.same,false);
  assert.equal(book.open(p,current.id).origin.same,true);
  store.captures.review(p,take.id,{...approved,id:uuid(),previous:approved.id,decision:'hold'});
  assert.equal((await send(path)).status,409);
  assert.equal((await send(path,{...fields,id:uuid()})).status,409);
  assert.equal(places.list(p).length,3);
});

test('a phone previews a surveyed stairwell, moves both centres and saves only after review',{skip:!chrome},async t=>{
  const session=await studio(t),{store,p,origin,accessKey}=session;
  const {take}=review(session);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:320,height:812},hasTouch:true});
  const errors=[];
  ctx.on('weberror',e=>errors.push(e.error().message));
  ctx.setDefaultTimeout(9000);
  const scan=await ctx.newPage();
  await scan.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await scan.goto(origin+'/studio/projects/'+p+'/splats/'+take.id);
  await scan.locator('[data-to-room] summary').tap();
  const [page]=await Promise.all([ctx.waitForEvent('page'),scan.locator('[data-link-survey]').tap()]);
  const el=name=>page.locator('[data-location-editor] [data-'+name+']');
  await el('survey').waitFor();
  await el('from-map').waitFor();
  assert.equal(await el('from').isDisabled(),true);
  assert.equal(await el('save').isDisabled(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await el('rise').inputValue(),'2.4');
  assert.equal(await el('rise').isDisabled(),true);
  assert.deepEqual(store.library.places.list(p),[]);
  await el('flight').selectOption('1');
  await el('agree').check();
  assert.ok(await el('save').isEnabled());
  await el('to-map').tap();
  assert.equal(await el('from-point').innerText(),await el('to-point').innerText());
  assert.ok(!await el('agree').isChecked());
  await el('undo').tap();
  await el('walk').tap();
  await el('stage').waitFor();
  await el('plan').tap();
  await el('agree').check();
  await el('save').tap();
  await page.waitForURL(/\/places\/floors\/[0-9a-f-]{36}$/);
  await el('direct').waitFor();
  assert.match(await el('survey').innerText(),/Preserves the original/);
  assert.equal(store.library.places.list(p).length,3);
  assert.ok(await el('from-edit').isVisible());
  await el('direct').tap();
  await page.locator('[data-route-editor]').waitFor();
  assert.deepEqual(errors,[]);
});
