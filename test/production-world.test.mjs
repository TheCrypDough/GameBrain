import {test} from 'node:test';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {firstOutput} from '../src/production/plan.mjs';
import {fromPiece,pieceChoices} from '../src/production/starters.mjs';
import {worldDirection} from '../src/landscape/pitch.mjs';
import {landSettings,landKind,readLand} from '../src/landscape/plan.mjs';
import {worldOpening} from '../src/landscape/move-design.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {survey,arrival} from '../src/landscape/traversal.mjs';
import {cameraFrames} from '../src/landscape/shots.mjs';
import {arrivalView} from '../src/landscape/opening-player.mjs';

const create=(store,p)=>store.production.save(p,{id:uuid(),parent:null,vision:'Secret screenplay. A game at noon.',
  outputs:[{...firstOutput('interactive'),name:'Private mountain',action:'At sunset on the autumn coast, a storm clears. Track left.'}]});
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a world opening translates settings only and ends on the walking view across different ground',()=>{
  for(const [line,shape,material,light,weather] of [
    ['Snowy mountains at night. Fog.','mountains','alpine','moon','mist'],
    ['No snow or mist. An autumn beach in sunlight.','coast','autumn','day','fair'],
    ['A desert canyon. Daylight. A rain shower.','hills','mesa','day','shower'],
    ['An alien coast at dusk after the storm.','coast','lunar','dusk','lift']
  ]){
    const {land,surface,travel}=worldDirection(line);
    assert.deepEqual([land.landform,surface,land.light,land.weather],[shape,material,light,weather]);
    const plan=landSettings(readLand({kind:landKind,land}));
    const grid=createGrid(plan),plants=landscapePlants(grid,plan),site=survey(grid,plan,plants);
    const shots=worldOpening(grid,plan,plants,travel);
    const film=cameraFrames({shots,frame:{clock:4}},site);
    assert.equal(film.length,96);
    const point=arrivalView(site,film.at(-1));
    assert.equal(point.second,4+95/24);
    const start=arrival(site);
    for(const field of ['east','north','up','heading','pitch'])
      assert.ok(Math.abs(start[field]-point.pose[field])<1e-8,field);
    assert.equal(point.lens,0);assert.equal(point.pose.flying,false);
    assert.equal(arrivalView(site,film[0]).pose.flying,true);
    assert.deepEqual(arrivalView(site,film[0],true),{second:4});
  }
});

test('a piece opens only in its project, with no pitch text or adjacent project settings',async t=>{
  const {store,p,send,other}=await studio(t),plan=create(store,p),row=plan.outputs[0];
  const child=store.production.separate(p,row.id);
  const [first]=pieceChoices(plan,row);
  assert.equal(first.label,'Playable landscape');
  const url='/studio/projects/'+child+first.path;
  for(const invalid of [p,other])assert.equal((await send(url.replace(child,invalid))).status,404);
  assert.equal((await send(url+'&piece='+row.id)).status,400);
  assert.equal((await send(url+'&visit='+uuid())).status,400);
  const draft=fromPiece(store,child,row.id,'landscape');
  assert.equal(draft.land.light,'dusk');
  assert.equal(draft.surface,'autumn');
  assert.equal(draft.travel,'left');
  assert.equal(draft.land.weather,'lift');
  const html=await (await send(url)).text();
  assert.ok(html.includes(draft.back.link));
  assert.doesNotMatch(html,/Private mountain|Secret screenplay|Track left\./);
  assert.equal(store.landscapes.history(child).rows.length,0);
});

test('on a phone the last landscape shot and Skip give the same controls before saving a take',
  {skip:!chrome,timeout:65000},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const plan=create(store,p),row=plan.outputs[0],base=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
  page.setDefaultTimeout(12000);
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(base+'/production/'+plan.id+'/'+row.id);
  await el('[data-piece-preview] a.action').tap();
  await el('[data-landscape]:not([inert])').waitFor();
  const shown=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const ready=()=>el('[data-tr-note]').filter({hasText:'You have control'}).waitFor();
  const state=()=>el('[data-trip]').evaluate(root=>['state','range','goal','lens','time','note'].map(field=>root.querySelector('[data-tr-'+field+']').textContent));
  const watch=el('[data-ls-watch]'),opening=el('[data-tr-opening]');
  await shown();
  assert.equal(await el('[data-land-key=light]').inputValue(),'dusk');
  assert.equal(await el('[data-ls-surface]').inputValue(),'autumn');
  assert.equal(await el('[data-ls-scrub]').inputValue(),'12');
  await watch.tap();
  await ready();
  const end=await state();
  assert.match(end[0],/^Walking/);
  assert.match(end[2],/1 \/ 3/);
  assert.equal(end[4],'Resume');
  await el('[data-tr-go=forward]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-tr-time]').textContent==='Pause');
  await el('[data-tr-time]').tap();
  await el('[data-tr-reset]').tap();
  await opening.waitFor();
  await el('[data-tr-skip]').tap();
  await ready();
  assert.deepEqual(await state(),end);
  await el('[data-tr-exit]').tap();
  await page.emulateMedia({reducedMotion:'reduce'});
  await watch.tap();
  await opening.waitFor();
  await shown();
  assert.equal(await opening.locator('button').first().innerText(),'Play opening');
  await page.keyboard.press('f');
  await page.keyboard.press('Escape');
  await el('[data-trip]').waitFor({state:'hidden'});
  assert.deepEqual(posts,[]);
  await el('[data-ls-title]').fill('Test view');
  await el('[data-ls-pin]').tap();
  await page.waitForURL(base+'/landscape/*');
  const id=new URL(page.url()).pathname.split('/').at(-1);
  const saved=store.landscapes.open(p,id);
  assert.equal(saved.data.shots.length,2);
  assert.equal(saved.data.frame.clock,12);
  assert.doesNotMatch(JSON.stringify(saved),/Private mountain|Secret screenplay|Track left\./);
  await watch.tap();
  await el('[data-tr-skip]').tap();
  await ready();
  assert.deepEqual(await state(),end);
  await el('[data-shot-open]').tap();
  await el('[data-shot-frames]').fill('24');
  await el('[data-shot-frames]').blur();
  await el('[data-tr-reset]').tap();
  await opening.waitFor();
  assert.match(await opening.innerText(),/1 \/ 72/);
  await el('[data-tr-skip]').tap();
  await ready();
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[base+'/landscape/save']);
});

test('offline landscape opening carries only the saved cut and works at phone width',{skip:!chrome,timeout:50000},async t=>{
  const {send,p,other,store}=await studio(t);
  const {land,surface,travel}=worldDirection('Coast at sunset after a storm. Track left. Autumn.');
  const plan=landSettings(land),grid=createGrid(plan),plants=landscapePlants(grid,plan);
  const frames=worldOpening(grid,plan,plants,travel);
  const save=shots=>store.landscapes.save(p,{id:uuid(),previous:null,copied:null,workflow:null,sources:[],title:'Secret headland',
    data:{kind:landKind,land,frame:{turn:-18,tilt:14,distance:225,clock:12},surface,...(shots&&{shots})}});
  const take=save(frames),empty=save(),here='/studio/projects/'+p+'/landscape/'+take.id;
  const link=here+'/opening.html';
  assert.equal((await send(link.replace(p,other))).status,404);
  assert.equal((await send(link.replace(take.id,empty.id))).status,409);
  assert.equal((await send(link+'?draft=yes')).status,400);
  assert.equal((await send(link,{data:'{}'})).status,405);
  assert.notEqual((await send(link,null,false)).status,200);
  assert.ok((await (await send(here)).text()).includes('href="'+link+'" download'));
  const response=await send(link);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="GameBrain-landscape-opening.html"');
  const result=await response.text();
  assert.doesNotMatch(result,/Secret headland|Private book|Private author|data-shot-new|data-shot-desk/);
  assert.ok(!result.includes(p)&&!result.includes(take.id));
  const plain=await (await send(here+'/play.html')).text();
  assert.doesNotMatch(plain,/&quot;shots&quot;|<section data-tr-opening/);
  assert.ok(!store.landscapes.built(p,take.id));
  const dir=await mkdtemp(join(tmpdir(),'gb-landscape-opening-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'Scene.html');
  await writeFile(file,result);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(11000);
  const errors=[],el=sel=>page.locator(sel);
  page.on('request',r=>{if(r.url()!==pathToFileURL(file).href)errors.push(r.url())});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await el('[data-tr-skip]').waitFor();
  assert.deepEqual(await el('[data-trip]').evaluate(e=>JSON.parse(e.dataset.tripData).shots),frames);
  assert.match(await el('[data-tr-opening]').innerText(),/Play opening[\s\S]*1 \/ 96/);
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await fit();
  await el('[data-tr-skip]').tap();
  await el('[data-tr-note]').filter({hasText:'You have control'}).waitFor();
  await fit();
  assert.match(await el('[data-tr-state]').innerText(),/Walking/);
  await el('[data-tr-go=forward]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-tr-time]').textContent==='Pause');
  await page.setViewportSize({width:816,height:375});
  await el('[data-tr-reset]').tap();
  await el('[data-tr-skip]').waitFor();
  assert.ok(await el('[data-tr-skip]').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
  await el('[data-tr-opening] button').first().tap();
  await el('[data-tr-note]').filter({hasText:'You have control'}).waitFor();
  assert.deepEqual(errors,[]);
});
