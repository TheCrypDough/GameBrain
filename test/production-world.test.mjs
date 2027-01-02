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

test('a snowstorm can blow across the shot and still respects explicit calm',()=>{
  const {land}=worldDirection('Snowstorm. Wind blowing toward the west.');
  assert.deepEqual([land.weather,land.wind,land.bearing],['blizzard','fresh','west']);
  assert.equal(worldDirection('Heavy snow. Windless.').land.wind,'calm');
  assert.equal(worldDirection('Winter hills with a rain shower.').land.weather,'shower');
});

test('a world opening translates settings only and ends on the walking view across different ground',()=>{
  for(const [line,shape,material,light,weather] of [
    ['Snow falls on the coast at dawn.','coast','alpine','dawn','flurry'],
    ['A blizzard at sunset over the peaks.','mountains','alpine','dusk','blizzard'],
    ['Snowy mountains. No flurries or blizzard.','mountains','alpine','dawn','fair'],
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
  assert.equal(draft.land.landform,'coast');
  assert.match(first.summary,/Coast/);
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

test('resume, compare the saved cameras, ask the landscape team and keep a branch separate',{skip:!chrome,timeout:60000},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const plan=create(store,p),[piece]=plan.outputs;
  const home=origin+'/studio/projects/'+p+'/production/'+plan.id+'/'+piece.id;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(11000);
  const el=s=>page.locator(s),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(home);
  await el('[data-piece-preview] a.action').tap();
  const keep=el('[data-keep-piece]'),land='[data-landscape]:not([inert])';
  await el(land).waitFor();
  assert.ok(await keep.isChecked());
  const versions=()=>store.production.work.list(p,piece.id).rows;
  const save=async(copy=false)=>{
    const url=page.url();
    await el(copy?'[data-ls-copy]':'[data-ls-pin]').tap();
    await page.waitForURL(u=>u.href!==url);
    await el(land).waitFor();
  };
  await el('[data-ls-title]').fill('Distant cape');
  await save();
  const [first]=versions();
  assert.equal(first.kind,'landscape');
  assert.equal(first.detail,'2 shots · 4s');
  assert.equal(origin+first.href,page.url());
  await el('[data-ls-surface]').selectOption('grove');
  await save();
  const [second]=versions();
  assert.notEqual(second.id,first.id);
  await el('[data-piece-origin] a').tap();
  await page.waitForURL(home);
  assert.equal(await el('[data-piece-saved]').first().getAttribute('href'),second.href);
  await el('#compare-saves>summary').tap();
  await el('.pp-pair button').tap();
  await page.waitForURL(u=>u.searchParams.get('compare')===first.id&&u.searchParams.get('with')===second.id);
  await el('[data-view-frame][data-ready]').nth(1).waitFor();
  assert.match(await el('.pp-settings').innerText(),/Autumn highlands[\s\S]*Coastal forest/);
  await el('[data-side="split"]').tap();
  await el('[data-view-wipe]').fill('63');
  await el('[data-view-scrub]').fill('82');
  for(const label of await el('[data-view-label]').allTextContents())assert.match(label,/Shot 2 of 2 · Frame 83 \/ 96/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-open-specialists]').first().tap();
  await el('#direction-crew[open]').waitFor();
  assert.equal(page.url(),origin+second.href+'#direction-crew');
  await keep.uncheck();
  await save(true);
  assert.equal(await keep.count(),0);
  assert.deepEqual(versions(),[second,first]);
  assert.deepEqual(errors,[]);
});

test('schema 276 work keeps exact links and order when a landscape follows two level versions',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {pieceWorkSchema}=await import('../src/production/work.mjs');
  const {openStudio}=await import('../src/studio-store.mjs');
  const home=await mkdtemp(join(tmpdir(),'gb-work-landscape-'));
  const path=join(home,'studio.sqlite');
  let store;
  t.after(async()=>{
    store?.close();
    await rm(home,{recursive:true,force:true,maxRetries:5});
  });
  store=openStudio(path);
  const p=store.createProject({title:'Old work',description:'Check order',media:'game',creator:'Studio'});
  const plan=create(store,p),[piece]=plan.outputs;
  const levels=()=>store.production.work.list(p,piece.id).rows;
  const input=fromPiece(store,p,piece.id,'levels','stealth').data;
  for(const title of ['First view','Watch again']){
    const payload={production:piece.id,id:uuid(),previous:null,copied:null,workflow:null,sources:[],data:{...input,title}};
    store.production.work.keep(p,'level',payload,(data,token)=>store.levels.save(p,data,token));
  }
  const before=levels();
  store.close();
  store=null;
  const old=new DatabaseSync(path);
  try{
    old.exec(`ALTER TABLE production_work RENAME TO newer;
      DROP INDEX production_work_piece;
      ${pieceWorkSchema}
      INSERT INTO production_work(rowid,id,output_id,project_id,scene,drawing,level)
        SELECT rowid*3,id,output_id,project_id,scene,drawing,level FROM newer;
      DROP TABLE newer;
      PRAGMA user_version=276;`);
  }finally{old.close()}
  store=openStudio(path);
  assert.deepEqual(levels(),before);
  const payload={production:piece.id,id:uuid(),previous:null,copied:null,workflow:null,title:'Safe shore',sources:[],
    data:{kind:landKind,land:worldDirection('Island').land,frame:{turn:4,tilt:19,distance:185,clock:3}}};
  const save=data=>store.production.work.keep(p,'landscape',data,(body,token)=>store.landscapes.save(p,body,token));
  const exact=save(payload);
  assert.deepEqual(save(payload),exact);
  const [world,...rest]=levels();
  assert.deepEqual(rest,before);
  assert.equal(world.versionId,payload.id);
  assert.equal(world.detail,'Playable landscape');
  assert.equal(store.production.work.atStart(p,plan.id).get(piece.id).id,world.id);
  assert.deepEqual(store.production.work.list(p,piece.id,world.id).rows,before);
  const [level,landscape]=store.production.work.compare(p,piece.id,before[0].id,world.id);
  assert.equal(level.kind,'level');
  assert.equal(landscape.settings['Weather clock'],'3 s');
  const attempt={...payload,id:uuid()};
  assert.throws(()=>store.production.work.keep(p,'landscape',attempt,(body,token)=>{
    store.landscapes.save(p,body,token);
    throw new Error('Interrupt this save');
  }),/Interrupt/);
  assert.throws(()=>store.landscapes.open(p,attempt.id),{status:404});
  store.close();
  store=null;
  const check=new DatabaseSync(path,{readOnly:true});
  try{
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.deepEqual(check.prepare('SELECT rowid FROM production_work ORDER BY rowid').all().map(r=>r.rowid),[3,6,7]);
  }finally{check.close()}
  // Also upgrade the four-column table, including the landscape and
  // any rowid gaps, before adding a rules game.
  const previous=new DatabaseSync(path);
  try{
    previous.exec(`ALTER TABLE production_work RENAME TO linked;
      DROP INDEX production_work_piece;
      CREATE TABLE production_work AS SELECT id,output_id,project_id,scene,drawing,level,landscape FROM linked WHERE 0;
      INSERT INTO production_work(rowid,id,output_id,project_id,scene,drawing,level,landscape)
        SELECT rowid,id,output_id,project_id,scene,drawing,level,landscape FROM linked;
      DROP TABLE linked;
      PRAGMA user_version=278;`);
  }finally{previous.close()}
  store=openStudio(path);
  assert.deepEqual(levels(),[world,...before]);
  const request=uuid();
  store.production.work.keepRules(p,piece.id,request,token=>
    store.workflows.rules.start(p,{request,key:'racing',fields:{gates:8}},token));
  const [game]=levels();
  assert.equal(game.kind,'rules');
  assert.equal(store.workflows.ruleGames.open(p,game.versionId).game.settings.gates,8);
  store.close();
  store=null;
  const updated=new DatabaseSync(path,{readOnly:true});
  try{
    assert.deepEqual(updated.prepare('SELECT rowid FROM production_work ORDER BY rowid').all().map(r=>r.rowid),[3,6,7,8]);
    assert.deepEqual(updated.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{updated.close()}
});

test('linking a landscape cannot attach an unrelated save or carry authoring details into pictures',async t=>{
  const {store,p,send,other}=await studio(t);
  const plan=store.production.save(p,{id:uuid(),parent:null,vision:'Private direction',outputs:[firstOutput('game'),firstOutput('film')]});
  const [a,b]=plan.outputs,base='/studio/projects/'+p,route=base+'/landscape/save';
  const payload={production:a.id,id:uuid(),previous:null,copied:null,workflow:null,title:'Confidential hill',sources:[],
    data:{kind:landKind,land:worldDirection('Mountain').land,frame:{turn:4,tilt:19,distance:185,clock:3}}};
  const save=(params={},url=route)=>send(url,{data:JSON.stringify({...payload,...params})});
  assert.equal((await save({},route.replace(p,other))).status,404);
  assert.equal((await save()).status,201);
  assert.equal((await save({production:b.id})).status,409);
  const id=uuid();
  assert.equal((await save({production:undefined,id})).status,201);
  assert.equal((await save({id})).status,409);
  const [saved]=store.production.work.list(p,a.id).rows;
  const path=base+'/production/'+plan.id+'/'+a.id+'/picture?work='+saved.id;
  assert.equal((await send(path.replace(a.id,b.id))).status,404);
  const picture=await send(path);
  assert.equal(picture.status,200);
  const json=await picture.json();
  assert.deepEqual(Object.keys(json.data).sort(),['frame','kind','land','shots','surface']);
  assert.doesNotMatch(JSON.stringify(json),/Private|Confidential/);
  const child=store.production.separate(p,a.id);
  assert.equal(store.production.work.back(p,'landscape',payload.id).piece,null);
  assert.equal((await save({id:uuid()})).status,404);
  assert.equal((await save({id:uuid()},route.replace(p,child))).status,201);
  assert.equal(store.production.work.list(p,a.id).rows[0].project,child);
});

test('export a race with or without the saved camera opening and take control offline',
  {skip:!chrome,timeout:65000},async t=>{
  const {send,p,other,store}=await studio(t);
  const {land,surface,travel}=worldDirection('Coast at sunset. Autumn.');
  const plan=landSettings(land),grid=createGrid(plan),plants=landscapePlants(grid,plan);
  const shots=worldOpening(grid,plan,plants,travel);
  const save=frames=>store.landscapes.save(p,{id:uuid(),previous:null,copied:null,workflow:null,sources:[],title:'Private headland',
    data:{kind:landKind,land,frame:{turn:-18,tilt:14,distance:225,clock:4},surface,...(frames&&{shots:frames})}});
  const take=save(shots),empty=save(),path='/studio/projects/'+p+'/landscape/'+take.id;
  const intro=path+'/race-opening.html';
  assert.equal((await send(intro.replace(p,other))).status,404);
  assert.equal((await send(intro.replace(take.id,empty.id))).status,409);
  assert.equal((await send(intro+'?later=true')).status,400);
  assert.equal((await send(intro,{data:'{}'})).status,405);
  assert.notEqual((await send(intro,null,false)).status,200);
  assert.ok((await (await send(path)).text()).includes('/race-opening.html'));
  const dir=await mkdtemp(join(tmpdir(),'gb-lap-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:5}));
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,reducedMotion:'reduce',offline:true});
  const errors=[],el=s=>page.locator(s);
  page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
  page.on('pageerror',e=>errors.push(e.message));
  for(const opening of [true,false]){
    const r=await send(opening?intro:path+'/race.html');
    assert.equal(r.status,200);
    const html=await r.text();
    for(const text of [p,take.id,'Private headland'])assert.ok(!html.includes(text));
    const file=join(dir,opening?'opening.html':'race.html');
    await writeFile(file,html);
    await page.goto(pathToFileURL(file).href);
    const data=JSON.parse(await el('[data-trip]').getAttribute('data-trip-data'));
    assert.equal(data.race,true);
    assert.deepEqual(data.shots,opening?shots:undefined);
    if(opening){
      assert.equal(await el('[data-tr-step]').isVisible(),false);
      await el('[data-tr-skip]').tap();
    }
    const target=el('[data-ride-target]');
    await target.filter({hasText:'Gate 1'}).waitFor();
    const initial=await target.innerText();
    await el('[data-ride-go=forward]').tap();
    await el('[data-ride-recover]:enabled').waitFor();
    if(opening){
      await el('[data-tr-ride]').tap();
      await el('[data-tr-frame]').fill('96');
      await el('[data-tr-opening] button').first().tap();
      await el('[data-ride-speed]').filter({hasText:'0.00 s'}).waitFor();
      assert.equal(await target.innerText(),initial);
    }else assert.ok(!await el('[data-tr-ride]').isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  assert.ok(!store.landscapes.built(p,take.id));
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
  const seek=el('[data-tr-frame]'),back=el('[data-tr-back-shot]');
  await seek.fill('49');
  assert.match(await el('[data-tr-opening]').innerText(),/Shot 2 · 49 \/ 96/);
  await el('[data-tr-step]').tap();
  await back.waitFor();
  assert.match(await el('[data-tr-note]').innerText(),/Picture 49 · Weather 14.00 s/);
  assert.match(await el('[data-tr-state]').innerText(),/Flying/);
  await el('[data-tr-go=up]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-tr-time]').textContent==='Pause');
  await back.tap();
  assert.equal(await seek.inputValue(),'49');
  assert.match(await el('[data-tr-opening]').innerText(),/Play opening/);
  await seek.press('ArrowLeft');
  assert.match(await el('[data-tr-opening]').innerText(),/Shot 1 · 48 \/ 96/);
  await el('[data-tr-step]').tap();
  assert.match(await el('[data-tr-note]').innerText(),/Picture 48 · Weather 13.96 s/);
  await fit();
  await el('[data-tr-reset]').tap();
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
