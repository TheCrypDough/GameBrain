import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createGameplayIntake } from '../src/gameplay-footage.mjs';
import { createSheetWorker } from '../src/frames/render.mjs';
import { checkBlender,tourOptions } from '../ops/tour-tools.mjs';

async function sample(t,{tour=true,media=false}={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-tour-'));
  const store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'web-builds')});
  const scratchRoot=join(dir,'work');
  const sheetWorker=createSheetWorker({libraryFiles,scratchRoot,encode:media});
  const accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,runner:{},libraryFiles,webBuilds,sheetWorker,
    gameplay:media && createGameplayIntake({libraryFiles,scratchRoot}),environmentScratchRoot:scratchRoot,missionDispatch:false,tour}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const closing=once(server,'close');
    server.close();server.closeAllConnections();await closing;
    store.close();await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,fields,from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie},
    ...(fields!==undefined&&{method:'POST',body:new URLSearchParams(fields)})});
  async function enter(){
    const response=await send('/studio/sign-in',{key:accessKey});
    cookie=response.headers.get('set-cookie').split(';')[0];
  }
  return {store,accessKey,origin,send,enter};
}

test('the tour is optional and held regular studios do not gain starter projects',async t=>{
  const {enter,send,store}=await sample(t,{tour:false});
  await enter();
  assert.doesNotMatch(await(await send('/studio')).text(),/tour-intro/u);
  assert.equal((await send('/studio/tour/rescue',{})).status,404);
  assert.equal((await send('/studio/tour/tide',{})).status,404);
  assert.equal(store.projects().length,0);
});

test('a private first visit starts only the chosen example and returns to the original playable build',async t=>{
  const {enter,send,store}=await sample(t);
  const sail='/studio/tour/rescue',animate='/studio/tour/wick';
  assert.equal((await send(sail,{})).status,401);
  await enter();
  const home=await(await send('/studio')).text();
  assert.match(home,/tour-intro/u);
  assert.match(home,/Animate Wick/u);
  assert.equal((await send(sail,{},'https://unrelated.invalid')).status,403);
  assert.equal((await send(sail)).status,405);
  assert.equal((await send(sail,{source:'other'})).status,400);
  assert.equal(store.projects().length,0);
  const target=async path=>{
    const result=await send(path,{});
    assert.equal(result.status,303,result.status===303?'':(await result.text()).slice(-440));
    return result.headers.get('location');
  };
  const film=await target(animate);
  assert.match(film,/\/content\/frames\?source=/u);
  assert.equal(await target(animate),film);
  assert.equal(store.projects().length,1);
  const play=await target(sail);
  assert.match(play,/\/revisions\/[0-9a-f-]+\/play$/u);
  assert.equal(await target(sail),play);
  assert.equal(store.projects().length,2);
  const [, , ,id,,version]=play.split('/');
  const {build}=store.revisionWebBuild(id,version);
  assert.ok(build.rescueRuntime.rules);
  assert.ok(build.provenance.offlineHtml);
  assert.equal(store.projectDetails(id).revisions.length,1);
  assert.match(await(await send(play)).text(),/Test and edit rescue/u);
  assert.equal(store.catalog().length,0);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('an agent can tour a playable film on a phone, make a new draft and return to Wick', {skip:!chrome},async t=>{
  const media=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
  const {origin,accessKey}=await sample(t,{media});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:360,height:800},hasTouch:true});
  const errors=[];
  ui.setDefaultTimeout(10000);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',r=>{if(/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push('network')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  await ui.goto(origin+'/studio');
  const tour=ui.locator('.tour-intro');
  for(const width of [320,390,768,1280,360]){
    await ui.setViewportSize({width,height:800});
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await tour.locator('.tour-choices .quiet + .quiet').evaluateAll(actions=>actions.length>=6&&
      actions.every(e=>e.getBoundingClientRect().top>=e.previousElementSibling.getBoundingClientRect().bottom+7)));
  }
  await ui.getByRole('button',{name:'Open Studio guide'}).click();
  await ui.getByRole('button',{name:'Show me where'}).click();
  assert.ok(await tour.locator('a[href="/studio/second-bell"]').evaluate(el=>el===document.activeElement));
  await tour.getByRole('link',{name:/playable film/iu}).click();
  await ui.waitForURL(origin+'/studio/second-bell');
  await ui.getByRole('button',{name:'Watch & play',exact:true}).tap();
  await ui.getByRole('button',{name:'Turn now',exact:true}).tap();
  await ui.locator('#guide').filter({hasText:/You took control/u}).waitFor();
  await ui.goto(origin+'/studio');
  await tour.getByRole('link',{name:'Explore departments'}).click();
  assert.ok(await ui.locator('#organization details').count()>5);
  await tour.getByRole('button',{name:media?'Edit the four shots':'Animate Wick'}).click();
  await ui.locator('[data-sheet]').waitFor();
  assert.equal(await ui.locator('[name=mode]').inputValue(),media?'panels':'sprites');
  await ui.locator('[data-save]').click();
  await ui.waitForURL('**/frames/*#results');
  const saved=new URL(ui.url()).pathname;
  await ui.goto(origin+'/studio');
  await tour.getByRole('button',{name:media?'Edit the four shots':'Animate Wick'}).click();
  await ui.waitForURL(origin+saved);
  assert.deepEqual(errors,[]);
});

test('the shared harbor tour starts one signed-in project and waits for the creator to save a game',async t=>{
  const {enter,send,store}=await sample(t);
  const url='/studio/tour/harbor';
  assert.equal((await send(url,{})).status,401);
  await enter();
  const enterHarbor=async()=>{
    const response=await send(url,{});
    assert.equal(response.status,303);
    return response.headers.get('location');
  };
  const path=await enterHarbor();
  assert.match(path,/\/harbor$/);
  assert.equal(path,await enterHarbor());
  const response=await send(path);
  assert.equal(response.status,200);
  assert.match(await response.text(),/data-blueprint/);
  assert.equal(store.projects().length,1);
  const key=path.split('/')[3];
  assert.equal(store.harbor.history(key).length,0);
  assert.equal(store.missions.list(key,4).length,0);
});

test('the story tour opens an unsaved rehearsal with no automatic author or crew decisions',async t=>{
  const {enter,send,store}=await sample(t);
  const url='/studio/tour/signal';
  assert.equal((await send(url,{})).status,401);
  await enter();
  const start=await send(url,{});
  assert.equal(start.status,303);
  const path=start.headers.get('location');
  assert.match(path,/\/story-lab$/);
  assert.equal((await send(url,{})).headers.get('location'),path);
  const response=await send(path);
  assert.equal(response.status,200);
  assert.match(await response.text(),/The night signal/);
  assert.equal(store.projects().length,1);
  const key=path.split('/')[3];
  assert.equal(store.storyLab.list(key).length,0);
  const clip=(await send('/studio/tour/clip',{})).headers.get('location');
  assert.equal(clip,'/studio/projects/'+key+'/content/launch-clips');
  assert.match(await (await send(clip)).text(),/The night signal/);
  assert.equal(store.projects().length,1);
  assert.equal(store.motion.list(key).length,0);
  assert.equal(store.missions.list(key,4).length,0);
});

test('the character tour starts one private project without saving a pair or sending dialogue',async t=>{
  const {enter,send,store}=await sample(t);
  const url='/studio/tour/tram';
  assert.equal((await send(url,{})).status,401);
  await enter();
  assert.match(await (await send('/studio')).text(),/\/studio\/tour\/tram/);
  const path=(await send(url,{})).headers.get('location');
  assert.match(path,/\/auditions$/);
  assert.equal((await send(url,{})).headers.get('location'),path);
  assert.match(await (await send(path)).text(),/The last tram/);
  const p=path.split('/')[3];
  assert.equal(store.projects().length,1);
  assert.equal(store.auditions.list(p).length,0);
  assert.equal(store.missions.list(p,4).length,0);
});

test('record and stop sit beside the private rescue player and the clip opens for review before saving',
  { skip: !chrome || process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: 60000 }, async t => {
    const { origin, accessKey, store } = await sample(t, { media: true });
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true,
      args: ['--auto-select-tab-capture-source-by-title=Play Breakwater'] });
    t.after(() => browser.close());
    const ui = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    ui.setDefaultTimeout(12000);
    await ui.request.post(origin + '/studio/sign-in', { form: { key: accessKey }, headers: { origin } });
    await ui.goto(origin + '/studio');
    await ui.getByRole('button', { name: 'Play the rescue' }).click();
    await ui.frameLocator('iframe.web-player').locator('canvas').first().waitFor();
    const rec = ui.locator('[data-record]'), stop = ui.locator('[data-stop]');
    await rec.waitFor();
    const inView = el => el.evaluate(node => {
      const { top, bottom } = node.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight;
    });
    assert.ok(await inView(rec));
    await ui.bringToFront();
    await rec.click();
    await stop.waitFor();
    assert.ok(await inView(stop));
    const game = ui.locator('iframe.web-player');
    assert.ok(await inView(game));
    await ui.waitForTimeout(1200);
    await stop.click();
    await ui.locator('.footage-preview').waitFor();
    assert.ok(await inView(ui.locator('[data-gameplay-footage] [data-save]')));
    const [, , , p, , r] = new URL(ui.url()).pathname.split('/');
    assert.equal(store.library.gameplayFootage(p, r).length, 0);
    await ui.locator('[data-gameplay-footage] [data-save]').click();
    await ui.getByRole('link', { name: 'Make a trailer' }).waitFor();
    assert.equal(store.library.gameplayFootage(p, r).length, 1);
    assert.equal(store.catalog().length, 0);
  });

test('the tour accepts only explicit media and layout export options',async()=>{
  const local=join(tmpdir(),'Editor 5.3','blender');
  assert.deepEqual(tourOptions([]),{media:false,blender:undefined});
  assert.deepEqual(tourOptions(['--media']),{media:true,blender:undefined});
  assert.deepEqual(tourOptions(['--blender']),{media:false,blender:'blender'});
  for(const flags of [['--media','--blender='+local],['--blender='+local,'--media']])
    assert.deepEqual(tourOptions(flags),{media:true,blender:local});
  for(const flags of [['--subscriptions'],['--media','--media'],['--blender','--blender='+local],
    ['--blender='],['--blender=./blender'],['--blender='+local+'\nargument'],['--media','--live']])
    assert.throws(()=>tourOptions(flags),/npm run tour/);
  assert.equal(await checkBlender(),undefined);
  assert.equal(await checkBlender(join(tmpdir(),randomUUID(),'blender')),undefined);
});

const native=process.env.GAMEBRAIN_TEST_BLENDER;
test('the tour can check an explicitly selected native Blender', {skip:!native},async()=>{
  const editor=await checkBlender(tourOptions(['--blender='+native]).blender);
  assert.equal(editor.executable,native);
  assert.match(editor.version,/^\d+\.\d+/u);
});

test('a private Tide Room starts one film project and keeps the creator’s latest layout',
  async t=>{
    const {enter,send,store}=await sample(t),path='/studio/tour/tide';
    assert.equal((await send(path,{})).status,401);
    await enter();
    assert.equal((await send(path)).status,405);
    assert.equal((await send(path+'?id=other',{})).status,400);
    assert.equal((await send(path,{},'https://example.org')).status,403);
    assert.equal((await send(path,{bad:'field'})).status,400);
    for(const name of ['unknown','constructor','tide/extra'])
      assert.equal((await send('/studio/tour/'+name,{})).status,404);
    assert.equal(store.projects().length,0);
    const entry=(await send(path,{})).headers.get('location');
    assert.match(entry,/\/places\/design\/layout#tide-room$/u);
    const p=entry.split('/')[3],rooms=store.library.places.rooms;
    assert.equal(store.project(p).media,'film');
    assert.ok(!rooms.latest(p,'design'));
    const {observatory}=await import('../src/rooms/practice.mjs');
    const plan=observatory();plan.name='A late arrival';plan.stops=[];
    const saved=rooms.save(p,'design','',JSON.stringify(plan));
    assert.equal((await send(path,{})).headers.get('location'),entry);
    assert.equal(store.projects().length,1);
    assert.equal(rooms.latest(p,'design').id,saved.id);
    assert.equal(store.catalog().length,0);
  });

test('the tour shows a film frame, hands it to the player and drafts a private question without Blender',
  {skip:!chrome,timeout:40000},async t=>{
    const {chromium}=await import('playwright-core');
    const {origin,accessKey,store}=await sample(t);
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    const errors=[];
    page.setDefaultTimeout(9000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push('network')});
    await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
    const open=async()=>{
      await page.goto(origin+'/studio');
      await page.getByRole('button',{name:'Walk The Tide Room'}).tap();
      await page.waitForURL('**/places/design/layout#tide-room');
    };
    const q=k=>page.locator('[data-rooms] [data-'+k+']');
    await open();
    const first=page.url();
    await q('timecode').filter({hasText:'38 / 288'}).waitFor();
    assert.match(await q('message').innerText(),/left window/);
    assert.ok(await q('message').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
    assert.ok(await q('take').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
    assert.equal(await q('sun').inputValue(),'sunset');
    const p=new URL(first).pathname.split('/')[3],rooms=store.library.places.rooms;
    assert.ok(!rooms.latest(p,'design'));
    await q('take').tap();
    assert.equal(await q('mode="walk"').getAttribute('aria-pressed'),'true');
    assert.match(await q('message').innerText(),/Walking from frame 38/);
    await q('engine').locator('summary').tap();
    await q('output').selectOption('linked');
    assert.ok(await q('deliver').isDisabled());
    await q('set-ask').tap();
    await page.waitForURL('**/canvas?studioWork=departments.*');
    const id=rooms.latest(p,'design').id;
    assert.equal(new URL(page.url()).searchParams.get('studioWork'),'departments.'+id);
    const draft=page.locator('[data-reference-crew]');
    assert.match(await draft.getAttribute('data-question'),/288 frames/);
    assert.equal((await draft.getAttribute('data-reference-crew')).split(',').length,4);
    await open();
    assert.equal(first,page.url());
    await q('revision').filter({hasText:'v1'}).waitFor();
    assert.equal(await q('mode="plan"').getAttribute('aria-pressed'),'true');
    assert.equal(rooms.latest(p,'design').id,id);
    assert.equal(store.projects().length,1);
    assert.deepEqual(errors,[]);
  });

test('stop a held tour with no model account and no worker error',async t=>{
  const home=await mkdtemp(join(tmpdir(),'gb-tour-stop-'));
  t.after(()=>rm(home,{recursive:true,force:true,maxRetries:3}));
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>
    /^(?:PATH|SYSTEMROOT|WINDIR|HOME|USERPROFILE|TEMP|TMP|APPDATA|LOCALAPPDATA)$/iu.test(name)));
  Object.assign(env,{GAMEBRAIN_DATA_DIR:home,GAMEBRAIN_PORT:'0',GAMEBRAIN_MISSION_DISPATCH:'0',
    GAMEBRAIN_STUDIO_KEY:randomUUID(),OPENBOT_AUTOMATION_DIR:join(home,'offline-agents')});
  const file=new URL('../src/studio-server.mjs',import.meta.url).href;
  // Trigger the installed signal handler inside a child even on Windows,
  // where child.kill() otherwise terminates the host immediately.
  const code=`import {startStudio} from ${JSON.stringify(file)};
    await startStudio({tour:true});
    await new Promise(resolve=>setImmediate(resolve));
    process.emit('SIGINT');`;
  const {stdout,stderr}=await promisify(execFile)(process.execPath,['--input-type=module','-e',code],
    {cwd:home,env,timeout:20000,windowsHide:true});
  assert.match(stdout,/mission dispatch is held/);
  assert.match(stdout,/GameBrain is running/);
  assert.doesNotMatch(stderr,/mission worker|not a function|unhandled rejection/iu);
});
