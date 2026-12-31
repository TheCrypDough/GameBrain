import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp,rm,readdir,readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { createFilmPrinter,filmBrowser } from '../src/film-print/printer.mjs';
import { harbor,lanternTake,endingChoices } from '../src/moon/lantern.mjs';
import { moonBoard } from '../src/moon/study.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createGameplayIntake } from '../src/gameplay-footage.mjs';
import { createSheetWorker } from '../src/frames/render.mjs';
import { createRecordingEditor } from '../src/edits/render.mjs';
import { createTour } from '../src/first-session.mjs';
import { openHour } from '../src/first-hour.mjs';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';
import { checkBlender,tourOptions } from '../ops/tour-tools.mjs';
import { motionTools } from '../src/bloodshot/direct.mjs';
import { previewSettings,openZip } from './fixtures/bloodshot.mjs';

async function sample(t,{tour=true,media=false,layoutExporter,filmPrinter,editing=false}={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-tour-'));
  const store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'web-builds')});
  const scratchRoot=join(dir,'work');
  const sheetWorker=createSheetWorker({libraryFiles,scratchRoot,encode:media});
  if(filmPrinter===true)filmPrinter=createFilmPrinter({enabled:true,browser:chrome,scratchRoot});
  const accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,runner:{},libraryFiles,webBuilds,sheetWorker,layoutExporter,filmPrinter,
    ...editing&&motionTools({libraryFiles,scratchRoot,...previewSettings}),
    recordingEditor:createRecordingEditor({libraryFiles,scratchRoot,encode:media}),
    gameplay:media && createGameplayIntake({libraryFiles,scratchRoot}),environmentScratchRoot:scratchRoot,missionDispatch:false,tour}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let stopped=false;
  async function stop(){
    if(stopped)return;
    const closing=once(server,'close');
    server.close();server.closeAllConnections();await closing;
    store.close();stopped=true;
  }
  t.after(async()=>{await stop();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,fields,from=origin,headers={})=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie,...headers},
    ...(fields!==undefined&&{method:'POST',body:new URLSearchParams(fields)})});
  async function enter(){
    const response=await send('/studio/sign-in',{key:accessKey});
    cookie=response.headers.get('set-cookie').split(';')[0];
  }
  return {store,accessKey,origin,send,enter,dir,stop};
}

test('the tour is optional and held regular studios do not gain starter projects',async t=>{
  const {enter,send,store}=await sample(t,{tour:false});
  await enter();
  assert.doesNotMatch(await(await send('/studio')).text(),/tour-intro/u);
  assert.equal((await send('/studio/tour/cape',{})).status,404);
  assert.equal((await send('/studio/tour/titles',{})).status,404);
  assert.equal((await send('/studio/tour/rescue',{})).status,404);
  assert.equal((await send('/studio/tour/order',{})).status,404);
  assert.equal((await send('/studio/tour/tide',{})).status,404);
  assert.equal((await send('/studio/tour/hour',{})).status,404);
  assert.equal((await send('/studio/tour/opening',{})).status,404);
  assert.equal((await send('/studio/tour/crossing',{})).status,404);
  assert.equal((await send('/studio/tour/morning',{})).status,404);
  assert.equal((await send('/studio/tour/chime',{})).status,404);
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
  assert.equal((await send('/studio/tour/order',{})).status,404);
  assert.doesNotMatch(home,/Hear two cuts/u);
  assert.equal((await send('/studio/tour/chime',{})).status,404);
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

test('the four endings tour leaves chapters and takes alone until the creator keeps a scene',async t=>{
  const {enter,store,send}=await sample(t);
  const tour='/studio/tour/morning';
  await enter();
  assert.equal((await send(tour)).status,405);
  assert.equal((await send(tour,{},'https://invalid.example')).status,403);
  const path=(await send(tour,{})).headers.get('location');
  assert.match(path,/\/story-lab\/morning$/u);
  assert.equal((await send(tour,{})).headers.get('location'),path);
  const [project]=store.projects(),p=project.id;
  const {storyLab:lab}=store;
  assert.equal(store.projects().length,1);
  assert.deepEqual(lab.list(p),[]);
  assert.deepEqual(store.manuscript.list(p),[]);
  assert.equal(store.missions.scope(p),undefined);
  const page=await (await send(path)).text();
  assert.ok(page.includes('data-watch-route')&&page.includes('data-morning'));
  assert.equal((await send(path+'?part=school')).status,400);
  const id=randomUUID(),fields={id,part:'school'};
  assert.equal((await send(path,{...fields,part:'__proto__'})).status,400);
  assert.equal((await send(path,{...fields,source:'tide'})).status,400);
  assert.equal((await send(path,fields,'https://invalid.example')).status,403);
  assert.deepEqual(lab.list(p),[]);
  for(let i=0;i<2;i++)assert.equal((await send(path,fields)).headers.get('location'),path.replace(/morning$/u,id));
  assert.equal((await send(path,{...fields,part:'post'})).status,409);
  const take=lab.open(p,id);
  assert.equal(take.status,'draft');
  assert.equal(take.location.source,'schoolhouse');
  assert.equal(take.location.set.plan.props.filter(row=>row.kind==='coats').length,2);
  assert.equal(take.location.set.event,undefined);
  assert.equal(lab.list(p).length,1);
  assert.equal((await send(tour,{})).headers.get('location'),path);
  assert.deepEqual(store.manuscript.list(p),[]);
  await send('/studio/tour/hour',{});
  assert.equal(store.projects().length,1);
  assert.equal(lab.list(p).length,2);
  assert.deepEqual(lab.open(p,id).reviews,[]);
});

test('play a different route on a phone, screen those decisions, inspect the set and keep a private copy',
  {skip:!chrome,timeout:60000},async t=>{
  const {origin,accessKey,store}=await sample(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:795},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7500);
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  page.on('request',req=>{
    if(new URL(req.url()).origin!==origin)errors.push('external request');
    if(req.method()==='POST')writes.push(req.url());
  });
  const q=s=>page.locator(s),go=s=>q(s).tap(),active='[data-stage]:visible ';
  const next=()=>go(active+'[data-next-beat]');
  const film=async()=>{for(let n=0;n<4;n++)await next()};
  async function act(side){
    await go(active+'[data-skip]');
    await go(active+'[data-choice='+side+']');
    await next();
    await next();
  }
  await page.goto(origin+'/studio');
  await page.getByRole('button',{name:'Play four endings'}).tap();
  await q('[data-story-run][data-ready]').waitFor();
  const path=page.url(),p=store.projects()[0].id;
  assert.equal(await q('[data-watch-route]').isHidden(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await go('[data-play-story]');
  await act('left');
  assert.equal(await q('[data-path-title]').innerText(),'The register');
  await act('right');
  const later=await q(active+'[data-line]').innerText();
  assert.match(later,/salt/u);
  await go('[data-watch-route]');
  await film();
  assert.match(await q('[data-path-number]').innerText(),/your cut/iu);
  assert.equal(await q('[data-path-title]').innerText(),'The register');
  await film();
  assert.equal(await q(active+'[data-line]').innerText(),later);
  await go('[data-watch-story]');
  await film();
  assert.equal(await q('[data-path-title]').innerText(),'Return postage');
  assert.ok(!(await q('[data-path-number]').innerText()).includes('Your cut'));
  await go(active+'[data-pause]');
  await go('[data-lesson="2"] summary');
  await page.waitForFunction(()=>document.querySelector('[data-stage]:not([hidden]) [data-pause]').textContent==='Continue');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(writes.length,1);
  await go('[data-lesson="2"] [name=part]');
  await page.waitForURL(url=>url.href!==path);
  const id=new URL(page.url()).pathname.split('/').at(-1);
  const take=store.storyLab.open(p,id);
  assert.equal(take.scene.title,'Return postage');
  assert.equal(take.status,'draft');
  assert.equal(take.location.source,'post-office');
  assert.equal(take.location.set.plan.props.filter(row=>row.kind==='post').length,1);
  assert.match(await q('[data-staging]').innerText(),/post office/iu);
  await page.goto(path);
  await q('[data-story-run][data-ready]').waitFor();
  assert.equal(await q('[data-watch-route]').isHidden(),true);
  assert.equal(writes.length,2);
  assert.deepEqual(errors,[]);
});

test('a three-chapter first visit keeps the original approval separate from author edits and never reviews the scene for them',async t=>{
  const {store,enter,send}=await sample(t);
  const play='/studio/tour/hour',film='/studio/tour/opening';
  await enter();
  assert.equal((await send(play)).status,405);
  assert.equal((await send(play,{},'https://invalid.example')).status,403);
  assert.equal((await send(film,{other:'data'})).status,400);
  assert.equal(store.projects().length,0);
  const {manuscript:book,storyLab:lab}=store;
  const open=async path=>{
    const res=await send(path,{});
    assert.equal(res.status,303);
    return res.headers.get('location');
  };
  const filmPage=await open(film);
  const page=await open(play);
  assert.equal(await open(film),filmPage);
  assert.equal(await open(play),page);
  const [project]=store.projects(),p=project.id;
  assert.equal(project.title,'A Borrowed Hour');
  assert.equal(store.studioIdea(p).direction,'interactive');
  const chapters=book.list(p);
  assert.deepEqual(chapters.map(c=>c.title),['The good blue jersey','The other boat','The landing']);
  const [opening,turn,after]=chapters.map(c=>book.open(p,c.id));
  const [entry]=book.takes(p,turn.id),take=lab.open(p,entry.id);
  const [board]=store.chapterFilms.list(p,opening.id);
  assert.equal(take.status,'draft');
  assert.equal(take.location.source,'tide');
  assert.equal(take.passage.decision,turn.accepted.id);
  assert.ok(take.passage.text.startsWith('“Dad,'));
  assert.ok(take.passage.text.endsWith('room for one boat at the pier.'));
  assert.equal(opening.accepted.revision,opening.id);
  assert.equal(after.accepted,null);
  assert.equal(store.chapterFilms.list(p,turn.id).length,0);
  assert.equal(book.takes(p,opening.id).length,0);
  assert.ok(page.endsWith(turn.id+'/compare?take='+take.id+'&watch=scene'));
  assert.ok(filmPage.endsWith(opening.id+'/compare?board='+board.id));
  assert.match(await (await send(page)).text(),/data-scene-screen/);
  assert.doesNotMatch(await (await send(filmPage)).text(),/data-scene-screen/);
  const revised=book.save(p,{id:randomUUID(),title:turn.title,body:'An author’s new draft.',parent:turn.id});
  const correction=book.decide(p,{id:randomUUID(),action:'approve',revision:revised.id,prior:turn.lastDecision});
  book.decide(p,{id:randomUUID(),action:'withdraw',revision:opening.id,prior:opening.lastDecision});
  assert.equal(await open(play),page);
  assert.equal(await open(film),filmPage);
  assert.match(await (await send(page)).text(),/Earlier approval/);
  assert.match(await (await send(filmPage)).text(),/Earlier approval/);
  assert.deepEqual(book.open(p,revised.id),correction);
  assert.equal(book.open(p,opening.id).accepted,null);
  assert.equal(lab.open(p,entry.id).status,'source-changed');
  assert.equal(await open('/studio/tour/crossing'),page);
  assert.equal(store.chapterFilms.list(p,turn.id).length,0);
  assert.equal(lab.list(p).length,1);
  assert.equal(store.projects().length,1);
  assert.equal(book.list(p).length,3);
  assert.equal(store.catalog().length,0);
});

test('a first visit can rehearse a cut without reviewing the game or replacing the original Watch path',async t=>{
  const {store,send,enter}=await sample(t);
  const path='/studio/tour/crossing';
  await enter();
  assert.equal((await send(path)).status,405);
  assert.equal((await send(path,{other:'value'})).status,400);
  assert.equal((await send(path,{},'https://elsewhere.invalid')).status,403);
  assert.equal(store.projects().length,0);
  const open=async url=>{
    const res=await send(url,{});
    assert.equal(res.status,303);
    return res.headers.get('location');
  };
  const compare=await open(path);
  assert.equal(await open(path),compare);
  const [project]=store.projects(),p=project.id;
  const [,chapter]=store.manuscript.list(p);
  const [board]=store.chapterFilms.list(p,chapter.id);
  const [entry]=store.manuscript.takes(p,chapter.id);
  const take=store.storyLab.open(p,entry.id);
  const origin=store.chapterFilms.origin(p,board.id,1);
  assert.deepEqual(origin.frames,[48,72,36]);
  for(const key of ['decision','revision','start','end'])assert.equal(origin[key],take.passage[key]);
  const url='/studio/projects/'+p+'/manuscript/'+chapter.id+'/compare?';
  assert.equal(compare,url+'board='+board.id+'&take='+entry.id);
  const scene=await open('/studio/tour/hour');
  assert.equal(scene,url+'take='+entry.id+'&watch=scene');
  const get=async path=>await (await send(path)).text();
  const original=await get(scene),paired=await get(compare);
  assert.doesNotMatch(original,/data-board-screen/);
  assert.match(original,/data-scene-screen/);
  assert.match(original,/One place at the pier/);
  assert.match(paired,/data-board-screen/);
  assert.match(paired,/data-scene-screen/);
  assert.match(paired,/Watch the scene’s film path/);
  const hold=compare+'&frame=127';
  const kept=await get(hold);
  assert.match(kept,/data-held-frame="127"/);
  assert.match(kept,/Shot 3 · F127 · \+7/);
  assert.match(kept,/Review take 1/);
  assert.match(kept,/Make rehearsal MP4/);
  assert.doesNotMatch(kept,/data-open-cut|data-make-movie/);
  assert.match(await get(compare+'&frame=0'),/Shot 1 · F0 · \+0/);
  assert.match(await get(compare+'&frame=155'),/Shot 3 · F155 · \+35/);
  for(const invalid of [compare+'&frame=156',compare+'&frame=012',compare+'&frame=-1',compare+'&frame=1.0',
    hold+'&frame=127',scene+'&frame=0',url+'board='+board.id+'&frame=0',url+'take='+entry.id+'&frame=0',
    url+'take='+entry.id+'&print='+randomUUID(),compare+'&review='+randomUUID()])
    assert.equal((await send(invalid)).status,400,invalid);
  assert.equal((await send(hold+'&print='+randomUUID())).status,404);
  assert.equal((await send(hold+'&review='+randomUUID())).status,409);
  for(const query of ['watch=scene','board='+board.id+'&watch=scene','take='+entry.id+'&watch=other',
    'take='+entry.id+'&watch=scene&watch=scene','board='+board.id+'&take='+entry.id+'&watch=scene'])
    assert.equal((await send(url+query)).status,400);
  assert.equal(take.status,'draft');
  assert.equal(take.reviews.length,0);
  assert.equal(store.chapterFilms.list(p,chapter.id).length,1);
  assert.equal(store.chapterReels.history(p,board.id).length,0);
  store.manuscript.decide(p,{id:randomUUID(),revision:chapter.id,prior:origin.decision,action:'withdraw'});
  assert.equal(await open(path),compare);
  assert.match(await get(compare),/Earlier approval/);
  const earlier=await get(hold);
  assert.match(earlier,/Earlier approval/);
  assert.doesNotMatch(earlier,/Make rehearsal MP4|data-open-cut|Review take 1/);
  assert.equal(store.projects().length,1);
  assert.equal(store.projectDetails(p).revisions.length,0);
  assert.equal(store.catalog().length,0);
});

test('only a signed-in tour with the exact original approval can screen the miniature',async t=>{
  for(const tour of [true,false]){
    const {store,enter,send}=await sample(t,{tour});
    // Seed the same ID in a private test database too. There must be no
    // sample route or example footage just because the IDs are familiar.
    const path=openHour(store,'crossing');
    const p=store.projects()[0].id;
    const board=new URL(path,'http://localhost').searchParams.get('board');
    const url='/studio/projects/'+p+'/content/storyboards/'+board+'/1/reel/';
    const clip=url+'miniature';
    assert.notEqual((await send(clip)).status,200);
    await enter();
    const body=async()=>await(await send(path)).text();
    if(!tour){
      assert.doesNotMatch(await body(),/Miniature film|Tour miniature/);
      assert.equal((await send(clip)).status,404);
      assert.equal((await send(url+'sounds')).status,404);
      continue;
    }
    assert.match(await body(),/Board v1 · Tour miniature/);
    assert.match(await (await send(url+'sounds')).text(),/00:00:05.000 --> 00:00:06.500\n\[Silence\]/);
    const range=await send(clip,undefined,undefined,{Range:'bytes=4-7'});
    assert.equal(range.status,206);
    assert.equal(range.headers.get('content-type'),'video/mp4');
    assert.equal(await range.text(),'ftyp');
    assert.equal((await send(clip+'?path=other')).status,400);
    assert.equal((await send(clip,{})).status,405);
    assert.equal((await send(clip.replace(p,randomUUID()))).status,404);
    assert.equal((await send(clip.replace(board,randomUUID()))).status,404);
    const {revision,decision}=store.chapterFilms.origin(p,board,1);
    store.manuscript.decide(p,{id:randomUUID(),revision,prior:decision,action:'withdraw'});
    assert.equal((await send(clip)).status,404);
    assert.doesNotMatch(await body(),/Miniature film|Tour miniature/);
    assert.deepEqual(store.chapterReels.history(p,board),[]);
    assert.deepEqual(store.library.videoSources(p),[]);
  }
});

function pierReel(store){
  const path=openHour(store,'crossing');
  const p=store.projects()[0].id;
  const board=new URL(path,'http://localhost').searchParams.get('board');
  const url='/studio/projects/'+p+'/content/storyboards/'+board+'/1/reel';
  return {p,board,url};
}

test('only the tour can pin its original film and only an explicit request makes a private copy',async t=>{
  for(const [tour,ready] of [[false,true],[true,false],[true,true]]){
    const {store,enter,send,dir}=await sample(t,{tour,filmPrinter:{ready,chapter:true}});
    const {p,board,url}=pierReel(store),pin=url+'/example';
    assert.equal((await send(pin,{})).status,401);
    await enter();
    const html=await (await send(url)).text();
    if(!tour||!ready){
      assert.doesNotMatch(html,/data-reel-example/);
      assert.equal((await send(pin,{})).status,tour?409:404);
      assert.deepEqual(store.library.videoSources(p),[]);
      continue;
    }
    assert.match(html,/Use all three shots/);
    assert.equal((await send(pin)).status,405);
    assert.equal((await send(pin,{},'https://elsewhere.invalid')).status,403);
    assert.equal((await send(pin,{id:'other'})).status,400);
    assert.equal((await send(pin,{id:board})).status,413);
    assert.equal((await send(pin.replace(p,randomUUID()),{})).status,404);
    assert.equal((await send(pin.replace(board,randomUUID()),{})).status,404);
    assert.deepEqual(store.library.videoSources(p),[]);
    const post=async()=>{
      const response=await send(pin,{});
      assert.equal(response.status,200);
      return response.json();
    };
    const first=await post();
    assert.equal(first.frames,156);
    assert.equal(first.audio,true);
    assert.equal(first.kind,'video');
    assert.equal(first.reused,false);
    assert.deepEqual(await post(),{...first,reused:true});
    const [row]=store.library.videoSources(p);
    assert.equal(row.version_id,first.id);
    const storage=join(dir,'library');
    assert.deepEqual(await readdir(storage),[first.id]);
    const preview='/studio/library/assets/'+first.assetId+'/versions/'+first.id+'/preview';
    const movie=async path=>Buffer.from(await (await send(path)).arrayBuffer());
    assert.ok((await movie(preview)).equals(await movie(url+'/miniature')));
    await writeFile(join(storage,first.id),'broken');
    assert.equal((await send(pin,{})).status,409);
    assert.deepEqual(await readdir(storage),[first.id]);
    const {revision,decision}=store.chapterFilms.origin(p,board,1);
    store.manuscript.decide(p,{id:randomUUID(),revision,prior:decision,action:'withdraw'});
    assert.equal((await send(pin,{})).status,404);
    assert.doesNotMatch(await (await send(url)).text(),/data-reel-example/);
    assert.deepEqual(store.library.videoSources(p),[row]);
    assert.deepEqual(store.chapterReels.history(p,board),[]);
    assert.deepEqual(store.catalog(),[]);
  }
});

function openingReel(store){
  const path=openHour(store,'opening');
  const {pathname,searchParams}=new URL(path,'http://localhost');
  const p=pathname.split('/')[3],board=searchParams.get('board');
  return {p,board,path,url:'/studio/projects/'+p+'/content/storyboards/'+board+'/1/reel'};
}

test('only a current opening in the signed-in tour gets the clock, its captions, private pin and editable set',async t=>{
  for(const tour of [false,true]){
    let calls=0;
    const layoutExporter={pier(){assert.fail('Wrong set')},clock({response,recheck}){
      recheck();calls++;response.end('clock');
    }};
    const {store,send,enter}=await sample(t,{tour,layoutExporter,filmPrinter:{ready:true,chapter:true}});
    const {p,path,board,url}=openingReel(store);
    const clip=url+'/miniature',subtitles=url+'/sounds',pin=url+'/example',set=url+'/set';
    for(const [route,fields] of [[clip],[subtitles],[pin,{}],[set,{}]])assert.notEqual((await send(route,fields)).status,200);
    await enter();
    const blocked=async()=>{
      assert.doesNotMatch(await(await send(path)).text(),/Tour miniature|data-miniature-set/);
      assert.doesNotMatch(await(await send(url)).text(),/data-reel-example/);
      for(const [route,fields] of [[clip],[subtitles],[pin,{}],[set,{}]])assert.equal((await send(route,fields)).status,404);
    };
    if(!tour){await blocked();assert.equal(calls,0);continue}
    const screen=await(await send(path)).text();
    assert.match(screen,/download="One turn.mp4"/);
    assert.match(screen,/data-miniature-set="One-turn.zip"/);
    assert.doesNotMatch(screen,/One place at the pier/);
    assert.match(await(await send(subtitles)).text(),/00:00:09.500\n\[Brass scrapes/);
    const bytes=await send(clip,undefined,undefined,{Range:'bytes=4-7'});
    assert.equal(bytes.status,206);
    assert.equal(await bytes.text(),'ftyp');
    assert.equal(bytes.headers.get('content-disposition'),'inline; filename="One turn.mp4"');
    assert.equal((await send(clip+'?id=other')).status,400);
    assert.equal((await send(clip,{})).status,405);
    assert.equal((await send(pin,{},'https://other.invalid')).status,403);
    assert.equal((await send(set,{},'https://other.invalid')).status,403);
    assert.equal((await send(set,{path:'other'})).status,400);
    assert.equal(await(await send(set,{})).text(),'clock');
    assert.equal(calls,1);
    assert.deepEqual(store.library.videoSources(p),[]);
    const first=await(await send(pin,{})).json();
    assert.equal(first.frames,228);
    assert.ok(first.audio);
    assert.equal(first.reused,false);
    assert.deepEqual(await(await send(pin,{})).json(),{...first,reused:true});
    const {url:pier}=pierReel(store);
    const second=await(await send(pier+'/example',{})).json();
    assert.notEqual(first.id,second.id);
    assert.equal(second.frames,156);
    const {revision,decision}=store.chapterFilms.origin(p,board,1);
    store.manuscript.decide(p,{id:randomUUID(),revision,prior:decision,action:'withdraw'});
    await blocked();
    assert.equal(calls,1);
    assert.equal((await send(pier+'/miniature',undefined,undefined,{Range:'bytes=0-7'})).status,206);
    assert.equal(store.library.videoSources(p).length,2);
    assert.deepEqual(store.chapterReels.history(p,board),[]);
    assert.deepEqual(store.catalog(),[]);
  }
});

test('a different first shot under the same tour board ID and timings cannot borrow the film',async t=>{
  const original=await sample(t);
  const {p,board,url}=openingReel(original.store);
  const {decision,revision,start,end,frames}=original.store.chapterFilms.origin(p,board,1);
  const {title,intent,format,shots}=original.store.storyboards.get(p,board,1);
  const other=await sample(t,{filmPrinter:{ready:true,chapter:true}});
  const s=other.store;
  const {id,title:name,body}=original.store.manuscript.open(p,revision);
  const requestId=randomUUID();
  const project=s.exploreIdea({requestId,brief:'Another film about time'});
  s.chooseIdea(project,{briefId:requestId,direction:'interactive',
    title:'Another hour',creator:'Second crew',description:'Same timings, different picture.'});
  s.manuscript.save(project,{id,title:name,body,parent:null});
  s.manuscript.decide(project,{id:decision,revision,prior:null,action:'approve'});
  const fields={id:board,title,intent,format};
  shots.forEach(({title,picture,notes},i)=>{
    fields['name'+(i+1)]=title;
    fields['picture'+(i+1)]=i?picture:'A flower opens.';
    fields['notes'+(i+1)]=notes;
    fields['frames'+(i+1)]=String(frames[i]);
  });
  s.chapterFilms.save(project,revision,{decision,start,end},fields);
  await other.enter();
  const path=url.replace(p,project);
  assert.equal((await other.send(path+'/miniature')).status,404);
  assert.equal((await other.send(path+'/example',{})).status,404);
  assert.deepEqual(s.library.videoSources(project),[]);
});

test('a phone director revisits F199, tries a quieter first shot and recovers the audible key after a move',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:120000},async t=>{
  const layoutExporter={clock:async({response,recheck})=>{
    recheck();
    response.writeHead(200,{'Content-Type':'application/zip'}).end('fixture');
  }};
  const {store,origin,accessKey,dir,stop}=await sample(t,{media:true,filmPrinter:true,layoutExporter});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,isMobile:true});
  const errors=[],el=s=>ui.locator(s);
  ui.setDefaultTimeout(10000);
  ui.on('pageerror',err=>errors.push(err.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  await ui.goto(origin+'/studio');
  await ui.getByRole('button',{name:'Direct the opening'}).tap();
  await el('[data-view=watch]').tap();
  const {p,board,path}=openingReel(store);
  const movie=el('[data-print-screen] video');
  await el('[data-cut="2"]').tap();
  await atFrame(ui,168);
  assert.equal(await movie.evaluate(v=>Math.round(v.duration*24)),228);
  await movie.evaluate(v=>{v.textTracks[0].mode='hidden'});
  await el('[data-scrub]').fill('199');
  await atFrame(ui,199);
  await ui.waitForFunction(()=>document.querySelector('[data-print-screen] video')
    .textTracks[0].activeCues?.[0]?.text.includes('ring'));
  await el('[data-toggle-print]').tap();
  assert.match(await el('[data-shot-line]').textContent(),/against her palm/);
  await el('[data-toggle-print]').tap();
  await atFrame(ui,199);
  await ui.getByRole('button',{name:'Open Studio guide'}).tap();
  await ui.getByRole('button',{name:/Next step/}).tap();
  assert.match(await el('.gb-tutor .gb-tip').innerText(),/Who moves first, Mara or the key/);
  await ui.getByRole('button',{name:'Close guide'}).tap();
  await atFrame(ui,199);
  const [download]=await Promise.all([ui.waitForEvent('download'),ui.getByRole('button',{name:'Get Blender set'}).tap()]);
  assert.equal(download.suggestedFilename(),'One-turn.zip');
  await el('[data-miniature-set] [role=status]').filter({hasText:'One turn.blend. Try frame 199.'}).waitFor();
  await atFrame(ui,199);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(store.library.videoSources(p),[]);
  await ui.getByRole('link',{name:'Rehearsal MP4'}).tap();
  const example=el('[data-reel-example]'),use=example.locator('[type=submit]'),undo=example.locator('[data-undo-example]');
  const shots=el('[data-picture]');
  const draft=()=>shots.evaluateAll(items=>items.map(el=>[el.querySelector('select').value,
    el.querySelector('[type=number]').value,el.querySelector('[type=checkbox]').checked,el.querySelector('video').muted]));
  await use.waitFor();
  const prior=await draft();
  await use.tap();
  await undo.waitFor();
  const clip=store.library.videoSources(p)[0].version_id;
  assert.deepEqual(await draft(),[0,72,168].map(n=>['clip:'+clip,String(n),true,false]));
  await undo.tap();
  assert.deepEqual(await draft(),prior);
  await use.tap();
  await undo.waitFor();
  await shots.first().locator('[type=checkbox]').uncheck();
  assert.deepEqual(store.chapterReels.history(p,board),[]);
  await el('[data-print-film] button[type=submit]').tap();
  await el('[data-film-output] video').waitFor({timeout:60000});
  const [edit]=store.chapterReels.history(p,board);
  assert.equal(edit.report.frames,228);
  assert.deepEqual(edit.choices,[0,72,168].map(from=>({clip,from,sound:from!==0})));
  const {stdout}=await promisify(execFile)('ffmpeg',['-v','error','-nostdin','-threads','2',
    '-i',join(dir,'library',edit.versionId),'-vn','-ac','1','-ar','48000','-f','s16le','pipe:1'],
    {encoding:'buffer',timeout:30000,windowsHide:true,maxBuffer:2000000});
  function peak(from,to){
    let level=0;
    for(let i=from*2000;i<to*2000;i++)level=Math.max(level,Math.abs(stdout.readInt16LE(i*2)));
    return level;
  }
  assert.ok(peak(1,70)<4);
  assert.ok(peak(114,125)>400);
  assert.ok(peak(194,211)>1200);
  await ui.goto(origin+path);
  await el('[data-view=watch]').tap();
  assert.match(await movie.getAttribute('src'),new RegExp(edit.versionId));
  assert.ok(await ui.getByRole('button',{name:'Get example Blender set'}).isVisible());
  assert.ok(await ui.getByRole('link',{name:'Save example film'}).isHidden());
  assert.deepEqual(errors,[]);
  await ui.close();
  await stop();
  const recovery=await mkdtemp(join(tmpdir(),'gb-clock-restore-'));
  t.after(()=>rm(recovery,{recursive:true,force:true,maxRetries:3}));
  const archive=join(recovery,'archive'),target=join(recovery,'relocated');
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    assert.equal(openHour(reopened,'opening'),path);
    assert.deepEqual(reopened.chapterReels.history(p,board),[edit]);
    const files=createLibraryFiles({storageDirectory:join(target,'library')});
    await files.verify({id:edit.versionId,size:edit.size,sha256:edit.sha256});
    const original=reopened.library.videoSource(p,clip);
    await files.verify({id:clip,size:original.size,sha256:original.sha256});
    assert.deepEqual(reopened.catalog(),[]);
  }finally{reopened.close()}
});

test('the example draft waits for confirmation, includes the sound cut and restores the previous mobile edit',
  {skip:!chrome,timeout:45000},async t=>{
  const {store,origin,accessKey}=await sample(t,{filmPrinter:{ready:true,chapter:true,take:true}});
  const {p,board,url}=pierReel(store);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(8000);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  await ui.goto(origin+url);
  const example=ui.locator('[data-reel-example]'),use=example.locator('[type=submit]');
  const reset=example.locator('[data-undo-example]'),report=example.locator('[role=status]');
  const panels=ui.locator('[data-picture]');
  const draft=()=>panels.evaluateAll(items=>items.map(el=>[el.querySelector('select').value,
    el.querySelector('[type=number]').value,el.querySelector('[type=checkbox]').checked,el.querySelector('video').muted]));
  const before=await draft();
  const hold=Promise.withResolvers();
  await ui.route('**/reel/example',async route=>{
    await hold.promise;
    await route.fulfill({status:409,json:{error:'Try again.'}});
  },{times:1});
  try{
    await use.tap();
    assert.equal(await use.isDisabled(),true);
    assert.ok(await ui.locator('[data-reel-import] input[type=file]').isDisabled());
    assert.ok(await ui.locator('[data-print-film]').evaluate(form=>form.inert));
    assert.deepEqual(await draft(),before);
  }finally{hold.resolve()}
  await report.getByText('Try again.').waitFor();
  assert.deepEqual(await draft(),before);
  const apply=async()=>{await use.tap();await reset.waitFor()};
  await apply();
  const key='clip:'+store.library.videoSources(p)[0].version_id;
  const expected=[[key,'0',true,false],[key,'48',true,false],[key,'120',false,true]];
  assert.deepEqual(await draft(),expected);
  assert.match(await report.innerText(),/Pinned/);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const jump=example.getByRole('link',{name:'Jump to save'});
  await jump.tap();
  assert.ok(await ui.locator('#save-rehearsal').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await reset.tap();
  assert.ok(await jump.isHidden());
  assert.deepEqual(await draft(),before);
  await apply();
  assert.match(await report.innerText(),/Reused/);
  const second=panels.nth(1);
  await second.locator('[type=checkbox]').uncheck();
  assert.ok(await reset.isHidden());
  await second.locator('[type=number]').fill('30');
  await panels.last().locator('select').selectOption('card');
  const manual=await draft();
  await apply();
  assert.deepEqual(await draft(),expected);
  await reset.tap();
  assert.deepEqual(await draft(),manual);
  await apply();
  await panels.first().locator('select').selectOption('card');
  assert.ok(await reset.isHidden());
  assert.equal(store.library.videoSources(p).length,1);
  assert.deepEqual(store.chapterReels.history(p,board),[]);
  assert.deepEqual(errors,[]);
});

async function atFrame(page,frame){
  await page.waitForFunction(n=>{
    const v=document.querySelector('[data-print-screen] video');
    return v?.paused&&!v.seeking&&v.readyState>=2&&Math.floor(v.currentTime*24)===n&&
      document.querySelector('[data-scrub]').value===String(n);
  },frame,{timeout:6000});
  assert.match(await page.locator('[data-clock]').innerText(),new RegExp('^F'+frame+' /'));
}

test('the phone tour connects a book, a standalone film and two playable paths in the same project',
  {skip:!chrome,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const {store,origin,accessKey}=await sample(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const failures=[];
  ui.setDefaultTimeout(10000);
  ui.on('pageerror',err=>failures.push(err.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))failures.push('Unexpected external request')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  const el=s=>ui.locator(s);
  const fits=async width=>{
    await ui.setViewportSize({width,height:812});
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await ui.goto(origin+'/studio');
  await fits(320);await fits(1280);await fits(375);
  await ui.getByRole('button',{name:'Read, watch and play'}).tap();
  await el('[data-book-screen]').waitFor();
  const first=ui.url();
  await fits(320);
  assert.equal(await el('h1').textContent(),'The other boat');
  await ui.getByRole('button',{name:'Watch this moment'}).tap();
  await ui.waitForFunction(()=>document.querySelector('[data-view=watch]').getAttribute('aria-pressed')==='true');
  assert.ok(await el('[data-view=watch]').evaluate(b=>document.activeElement===b&&b.getBoundingClientRect().top>=0));
  await el('[data-next-beat]').tap();
  await el('[data-next-beat]').tap();
  await el('[data-next-beat]').tap();
  assert.match(await el('[data-observed]').textContent(),/a paper crown/);
  await el('[data-view=play]').tap();
  await el('[data-skip]').tap();
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  assert.match(await el('[data-observed]').textContent(),/small coats/);
  await el('[data-view=read]').tap();
  await ui.getByRole('link',{name:'Read the whole chapter'}).tap();
  await el('[data-body]').waitFor();
  assert.match(await el('[data-body]').inputValue(),/walked away/);
  await ui.goto(origin+'/studio');
  await ui.getByRole('button',{name:'Direct the opening'}).tap();
  await el('[data-view=watch]').tap();
  await el('[data-cut="2"]').tap();
  assert.match(await el('[data-shot-line]').textContent(),/against her palm/);
  await fits(320);
  await ui.emulateMedia({reducedMotion:'reduce'});
  await ui.goto(origin+'/studio');
  await ui.getByRole('button',{name:'Rehearse a playable cut'}).tap();
  await el('[data-board-screen]').waitFor({state:'attached'});
  const paired=ui.url();
  await el('[data-view=watch]').tap();
  const film=el('[data-print-screen] video');
  await film.waitFor();
  await film.evaluate(v=>{
    v.textTracks[0].mode='hidden';
    function record(_,meta){
      v.dataset.shown=String(Math.round(meta.mediaTime*24));
      v.requestVideoFrameCallback(record);
    }
    v.requestVideoFrameCallback(record);
  });
  await el('[data-cut="2"]').tap();
  await el('[data-scrub]').focus();
  for(let i=0;i<7;i++)await ui.keyboard.press('ArrowRight');
  await atFrame(ui,127);
  await ui.waitForFunction(()=>document.querySelector('[data-print-screen] video').dataset.shown==='127');
  await ui.waitForFunction(()=>document.querySelector('video').textTracks[0].cues?.length===3);
  await el('[data-step="-1"]').tap();
  await atFrame(ui,126);
  await el('[data-step="1"]').tap();
  await atFrame(ui,127);
  await el('[data-try-cut]').tap();
  assert.match(await el('[data-cut-origin]').innerText(),/Shot 3.*F127.*\+7/);
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  assert.match(await el('[data-observed]').textContent(),/small coats/);
  assert.match(await el('[data-cut-options]').innerText(),/Review the latest take/);
  const opened=ui.context().waitForEvent('page');
  await el('[data-cut-options] button[type=submit]').tap();
  const frame=await opened;
  await frame.waitForLoadState();
  assert.equal(await frame.evaluate(()=>window.opener===null),true);
  const here=new URL(frame.url());
  assert.deepEqual([...here.searchParams.keys()].sort(),['board','frame','take']);
  assert.equal(here.searchParams.get('frame'),'127');
  assert.equal(here.searchParams.get('take'),new URL(paired).searchParams.get('take'));
  assert.equal(here.searchParams.get('board'),new URL(paired).searchParams.get('board'));
  await frame.setViewportSize({width:320,height:780});
  const saved=frame.locator('[data-held-frame]');
  await saved.waitFor();
  await frame.locator('[data-view=watch][aria-pressed=true]').waitFor();
  assert.equal(await saved.evaluate(s=>s.getBoundingClientRect().top>=0),true);
  assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.match(await frame.locator('[data-clock]').textContent(),/^F127 /);
  assert.match(await saved.innerText(),/Shot 3 · F127 · \+7/);
  assert.equal(await saved.locator('a[target=_blank][rel~=noopener]').count(),2);
  await atFrame(frame,127);
  const picture=await frame.locator('[data-print-screen] video').boundingBox();
  assert.ok(picture&&picture.y>=0&&picture.y+picture.height<=780,JSON.stringify(picture));
  await frame.locator('[data-toggle-print]').tap();
  const waterline=await frame.locator('[data-shot-line]').boundingBox();
  assert.ok(waterline&&waterline.y+waterline.height<=780,JSON.stringify(waterline));
  await frame.locator('[data-cut="1"]').tap();
  assert.match(await frame.locator('[data-clock]').textContent(),/^F48 /);
  await frame.locator('[data-toggle-print]').tap();
  await atFrame(frame,48);
  await frame.locator('[data-seek-held]').tap();
  await atFrame(frame,127);
  await frame.reload();
  await frame.locator('[data-view=watch][aria-pressed=true]').waitFor();
  await atFrame(frame,127);
  await frame.goto('about:blank');
  await frame.setViewportSize({width:1280,height:812});
  // Make metadata win the race against the optional 3D stage. Late
  // controls must not move the image after its first visible placement.
  const release=Promise.withResolvers();
  await frame.route('**/rooms/story-stage.mjs',async route=>{await release.promise;await route.continue()},{times:1});
  try{
    await frame.goto(here.href,{waitUntil:'commit'});
    await atFrame(frame,127);
    assert.ok(await frame.locator('[data-try-cut]').isVisible());
    assert.ok(await frame.locator('[data-try-cut]').isDisabled());
  }finally{release.resolve()}
  await frame.locator('[data-try-cut]:enabled').waitFor();
  const wide=await frame.locator('[data-print-screen] video').boundingBox();
  assert.ok(wide&&wide.y>=0&&wide.y+wide.height<=812,JSON.stringify(wide));
  assert.ok(await saved.evaluate(s=>s.getBoundingClientRect().top>=0));
  await frame.route('**/reel/miniature',route=>route.abort());
  await frame.reload();
  await frame.locator('[data-film-error]').waitFor();
  assert.ok(await frame.locator('[data-try-cut]').isDisabled());
  await frame.locator('[data-toggle-print]').tap();
  assert.match(await frame.locator('[data-clock]').innerText(),/^F127 /);
  await frame.locator('[data-try-cut]').tap();
  assert.match(await frame.locator('[data-cut-origin]').innerText(),/Shot 3.*F127.*\+7/);
  await frame.close();
  await el('[data-back-cut]').tap();
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  await fits(320);
  await el('[data-cut="0"]').tap();
  await atFrame(ui,0);
  await film.evaluate(v=>v.play());
  await ui.waitForFunction(()=>Number(document.querySelector('[data-scrub]').value)>2);
  await el('[data-cut="1"]').tap();
  await atFrame(ui,48);
  await film.evaluate(v=>{v.currentTime=2.875});
  await atFrame(ui,69);
  await el('.ms-matches summary').tap();
  await ui.getByRole('link',{name:'Watch the scene’s film path'}).tap();
  await ui.waitForURL(first);
  await el('[data-view=watch]').tap();
  assert.equal(await el('[data-board-screen]').count(),0);
  await el('.ms-matches summary').tap();
  await ui.getByRole('link',{name:/One place at the pier/}).tap();
  await ui.waitForURL(paired);
  await ui.goto(origin+'/studio');
  await ui.getByRole('button',{name:'Read, watch and play'}).tap();
  await el('[data-book-screen]').waitFor();
  assert.equal(ui.url(),first);
  assert.equal(store.projects().length,1);
  assert.deepEqual(failures,[]);
});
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

test('the set download holds the selected frame during a wait, an error and a retry',
  {skip:!chrome,timeout:45000},async t=>{
  const start=Promise.withResolvers(),resume=Promise.withResolvers();
  let attempts=0;
  const layoutExporter={pier:async({response,recheck})=>{
    attempts++;
    if(attempts===1){
      start.resolve();
      await resume.promise;
      recheck();
      return response.writeHead(409,{'Content-Type':'application/json'}).end(JSON.stringify({error:'Check Blender.'}));
    }
    recheck();
    response.writeHead(200,{'Content-Type':'application/zip'}).end('download fixture');
  }};
  const {origin,accessKey}=await sample(t,{layoutExporter});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(8000);
  await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  await ui.goto(origin+'/studio');
  await ui.getByRole('button',{name:'Rehearse a playable cut'}).tap();
  await ui.locator('[data-view=watch]').tap();
  await ui.locator('[data-cut="2"]').tap();
  await atFrame(ui,120);
  const button=ui.getByRole('button',{name:'Get Blender set'});
  const note=ui.locator('[data-miniature-set] [role=status]');
  await ui.locator('[data-toggle-print]').tap();
  await ui.locator('[data-cut="0"]').tap();
  const play=ui.locator('[data-film-play]');
  await play.tap();
  await ui.waitForFunction(()=>Number(document.querySelector('[data-scrub]').value)>1);
  let frame;
  try{
    frame=await button.evaluate(b=>{
      const at=document.querySelector('[data-scrub]').value;
      b.click();
      return at;
    });
    await start.promise;
    assert.equal(await play.innerText(),'Play');
    assert.ok(await button.isDisabled());
    assert.match(await note.innerText(),/Building/);
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  }finally{resume.resolve()}
  await note.filter({hasText:'Check Blender.'}).waitFor();
  assert.ok(await button.isEnabled());
  assert.equal(await ui.locator('[data-scrub]').inputValue(),frame);
  await ui.locator('[data-cut="2"]').tap();
  await ui.locator('[data-toggle-print]').tap();
  await atFrame(ui,120);
  const [download]=await Promise.all([ui.waitForEvent('download'),button.tap()]);
  assert.equal(download.suggestedFilename(),'One-place-at-the-pier.zip');
  assert.equal(await download.failure(),null);
  assert.equal(attempts,2);
  await atFrame(ui,120);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
});

test('the tour accepts only explicit media and Blender export options',async()=>{
  const local=join(tmpdir(),'Editor 5.3','blender');
  assert.deepEqual(tourOptions([]),{media:false,blender:undefined});
  assert.deepEqual(tourOptions(['--media']),{media:true,blender:undefined});
  const chromium=join(tmpdir(),'Local Chrome','chrome');
  for(const flags of [['--render-browser='+chromium,'--media'],['--media','--render-browser='+chromium]])
    assert.deepEqual(tourOptions(flags),{media:true,blender:undefined,browser:chromium});
  for(const flags of [['--render-browser='+chromium],['--media','--render-browser='],['--media','--render-browser=./chrome'],
    ['--media','--render-browser='+chromium+'\r--flag'],['--media','--render-browser='+chromium,'--render-browser='+chromium]])
    assert.throws(()=>tourOptions(flags),/npm run tour/);
  assert.equal(filmBrowser(chromium),undefined);
  assert.equal(filmBrowser(tmpdir()),undefined);
  if(chrome)assert.equal(filmBrowser(chrome),chrome);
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


test('hear the letter box in two edits, keep the correction local and reopen the same project',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:75000},async t=>{
    const {store,origin,accessKey,send,enter,dir}=await sample(t,{media:true});
    const path='/studio/tour/chime';
    assert.equal((await send(path,{})).status,401);
    await enter();
    assert.equal((await send(path,{},'https://other.invalid')).status,403);
    assert.equal((await send(path,{owner:'a'})).status,400);
    assert.equal(store.projects().length,0);
    const {chromium}=await import('playwright-core');
    const chrome=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>chrome.close());
    const ui=await chrome.newPage({hasTouch:true,viewport:{width:375,height:812}});
    ui.setDefaultTimeout(15000);
    const errors=[],el=k=>ui.locator('[data-'+k+']');
    ui.on('pageerror',e=>errors.push(e.message));
    ui.on('request',r=>{if(/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push('external request');});
    await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
    await ui.goto(origin+'/studio');
    assert.equal(await ui.getByRole('button',{name:'Hear two cuts'}).count(),1);
    await ui.getByRole('button',{name:'Hear two cuts'}).tap();
    await el('match').waitFor({timeout:40000});
    const initial=ui.url(),p=new URL(initial).pathname.split('/')[3];
    const [project]=store.projects();
    assert.equal(project.id,p);
    assert.equal(project.media,'film');
    assert.equal(store.projects().length,1);
    assert.match(await el('message').innerText(),/chime/i);
    assert.equal(new URL(initial).hash,'');
    const views=[el('match-original'),el('match-other')];
    for(const [i,view] of views.entries()){
      const button=view.locator('button:enabled');
      await button.waitFor();
      assert.equal(await view.locator('video').evaluate(v=>Math.floor(v.currentTime*24)),[44,36][i]);
      await button.tap();
      await ui.waitForFunction(v=>!v.paused,await view.locator('video').elementHandle());
    }
    await el('match-close').tap();
    const edits=store.library.edits,[latest]=edits.list(p);
    const original=edits.open(p,latest.parent),revised=edits.open(p,latest.id);
    assert.equal(original.edit.plan.main,revised.edit.plan.main);
    assert.equal(original.edit.plan.micOffset,209);
    assert.equal(revised.edit.plan.micOffset,216);
    assert.equal(revised.edit.plan.bedOffset,216);
    assert.deepEqual([original.receipt.frames,revised.receipt.frames],[72,64]);

    // Check the actual MP4s. The letter box lights up near the lower
    // right corner. Its first glass chime is A5 (880 Hz) over the score.
    for(const [render,light,bell] of [[original,44,51],[revised,36,36]]){
      const ff=async args=>(await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-threads','1','-i',
        join(dir,'library',render.output.id),...args,'pipe:1'],{encoding:'buffer',windowsHide:true})).stdout;
      const lamp=await ff(['-an','-vf','crop=88:8:1072:448,scale=1:1:flags=area','-pix_fmt','gray','-f','rawvideo']);
      assert.equal(lamp.length,render.receipt.frames);
      assert.ok(lamp[light]-lamp[light-1]>64);
      const sound=await ff(['-vn','-ac','1','-ar','48000','-f','s16le']);
      const glass=frame=>{
        let x=0,y=0;
        for(let i=0;i<2000;i++){
          const sample=sound.readInt16LE((frame*2000+i)*2)/32768,angle=2*Math.PI*880*i/48000;
          x+=sample*Math.cos(angle);y+=sample*Math.sin(angle);
        }
        return Math.hypot(x,y)/1000;
      };
      assert.ok(glass(bell)>.01&&glass(bell)>4*glass(bell-1));
    }
    assert.equal(store.frameNotes.open(p,revised.output.id).pass,null);
    const before=edits.pins(p).map(f=>f.id);
    await el('crew').tap();
    await ui.waitForURL(/\/canvas\?studioWork=notes\./);
    assert.doesNotMatch(await ui.locator('body').innerText(),/which chime fits/i);
    await ui.getByText('Open the marked frame',{exact:true}).first().click();
    await ui.waitForURL(initial);
    await el('resolve').click();
    await ui.waitForURL(url=>url.href!==initial);
    const mine=ui.url();
    await ui.goto(origin+'/studio');
    await ui.getByRole('button',{name:'Hear two cuts'}).click();
    await ui.waitForURL(mine);
    await el('match-close').click();
    await el('resolved').filter({hasText:'Done'}).waitFor();
    assert.deepEqual(edits.pins(p).map(f=>f.id),before);
    assert.equal(store.projects().length,1);
    assert.equal(store.missions.list(p,5).length,0);
    assert.equal(store.frameNotes.open(p,original.output.id).versions.length,2);
    await el('check-cut').tap();
    assert.equal(await el('match-version').inputValue(),revised.output.id);
    await el('match-review').tap();
    await ui.waitForURL(origin+'/studio/projects/'+p+'/content/recordings/'+revised.id+'?cue=44#preference');
    const field=key=>ui.locator('#preference [name='+key+']');
    assert.equal(await field('cue').inputValue(),'44');
    assert.equal(await field('window').inputValue(),'8-72');
    assert.equal(await field('reason').inputValue(),'');
    await field('choice').selectOption('B');
    await field('reason').fill('The light answers the knock.');
    await ui.getByRole('button',{name:'Keep my review'}).tap();
    await ui.locator('[data-teach]').tap();
    await ui.locator('[data-compare-edits] summary').tap();
    const compare=ui.locator('[data-compare-edits]');
    assert.match(await compare.innerText(),/source frame 44/);
    for(const [i,frame] of [44,36].entries()){
      await ui.waitForFunction(({i,frame})=>{
        const v=document.querySelectorAll('[data-compare-edits] video')[i];
        return v.readyState>=2&&!v.seeking&&Math.floor(v.currentTime*24)===frame;
      },{i,frame});
    }
    assert.deepEqual(store.projectDecisions.context(p),[]);
    assert.equal(edits.decisions(p,revised.id)[0].cue,44);
    assert.equal(store.missions.list(p,5).length,0);
    assert.equal(store.frameNotes.open(p,revised.output.id).pass,null);
    assert.deepEqual(errors,[]);
  });

test('the paper moon needs the tour, the film printer and an explicit signed-in request',async t=>{
  for(const [tour,ready] of [[false,true],[true,false],[true,true]])for(const path of ['/studio/tour/moon','/studio/tour/light']){
    const h=await sample(t,{tour,filmPrinter:{ready,chapter(){throw Error('unexpected job')}}});
    assert.notEqual((await h.send(path,{})).status,303);
    await h.enter();
    const home=await (await h.send('/studio')).text();
    assert.equal(home.includes('Mix the short film'),tour&&ready);
    assert.equal(home.includes('Try both endings'),tour&&ready);
    if(!tour||!ready)assert.equal((await h.send(path,{})).status,404);
    else{
      assert.equal((await h.send(path)).status,405);
      assert.equal((await h.send(path,{},'https://elsewhere.invalid')).status,403);
      assert.equal((await h.send(path,{name:'extra'})).status,400);
    }
    assert.equal(h.store.projects().length,0);
  }
});

test('a phone listener finds the snip and makes a quieter third mix without changing the originals',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:150000},async t=>{
    const {store,origin,accessKey,send,enter}=await sample(t,{media:true,filmPrinter:true});
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:744},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(12000);
    const errors=[],el=s=>page.locator(s);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('network')});
    await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin},maxRedirects:0});
    await page.goto(origin+'/studio');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.getByRole('button',{name:'Mix the short film'}).tap({timeout:65000});
    await el('.ms-moon').waitFor({timeout:65000});
    const first=page.url(),p=store.projects()[0].id,id=moonBoard.id;
    const list=()=>store.chapterReels.history(p,id);
    const [original,solo]=list();
    assert.equal(list().length,2);
    assert.ok(first.endsWith('?print='+original.versionId+'#film'));
    assert.deepEqual(original.choices.map(c=>[(c.picture??c).from,c.effect?.at,c.effect?.level]),[
      [0,4,56],[30,41,85],[105,undefined,undefined]]);
    assert.equal(original.report.frames,165);
    assert.equal(original.report.quality,'1080p');
    assert.equal(solo.choices[0].effect,undefined);
    assert.deepEqual(solo.choices.slice(1),original.choices.slice(1));
    const level=el('[name=level1]'),soft=el('[data-soften]');
    await el('[data-contact]').tap();
    await page.waitForFunction(()=>{
      const video=document.querySelector('[data-film-output] video');
      return video.paused&&!video.seeking&&Math.floor(video.currentTime*24)===72;
    });
    assert.ok(await el('[data-film-output] video').evaluate(v=>v.getBoundingClientRect().top>=-1));
    await el('[data-compare-sound]').tap();
    assert.match(await el('[data-reel-listen]').innerText(),/B +Silence/);
    await el('[data-back]').tap();
    await soft.tap();
    assert.equal(await level.inputValue(),'28');
    assert.equal(list().length,2);
    const restore=page.getByRole('button',{name:'Restore 56%'});
    await restore.tap();
    assert.equal(await level.inputValue(),'56');
    assert.ok(await restore.isHidden());
    assert.ok(await level.evaluate(input=>document.activeElement===input));
    await level.fill('32');
    await soft.tap();
    assert.equal(await level.inputValue(),'32');
    await level.fill('56');
    await soft.tap();
    assert.equal(await level.inputValue(),'28');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await el('#save-rehearsal').tap();
    await page.waitForURL(url=>url.hash==='#film'&&url.href!==first,{timeout:45000});
    const [third,...previous]=list();
    assert.deepEqual(previous,[original,solo]);
    assert.equal(third.choices[0].effect.level,28);
    assert.equal(third.report.quality,'1080p');
    assert.deepEqual(third.choices.slice(1),original.choices.slice(1));
    await enter();
    const again=await send('/studio/tour/moon',{});
    assert.equal(again.status,303);
    assert.equal(origin+again.headers.get('location'),first);
    await page.goto(first);
    await el('[data-compare-sound]').tap();
    assert.ok((await el('[data-compare-with]').inputValue()).includes(solo.versionId));
    await el('[data-back]').tap();
    assert.ok((await page.getByText('Open your latest mix').getAttribute('href')).includes(third.versionId));
    assert.equal(store.projects().length,1);
    assert.equal(list().length,3);
    assert.equal(store.storyboards.get(p,id).version,1);
    assert.equal(store.missions.list(p,5).length,0);
    assert.deepEqual(errors,[]);
  });

test('a phone director plays the last light before review and can reopen either filmed ending',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:180000},async t=>{
    const {store,origin,accessKey}=await sample(t,{media:true,filmPrinter:true});
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(16000);
    const errors=[],el=s=>page.locator(s),button=name=>page.getByRole('button',{name,exact:true});
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('network')});
    await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin},maxRedirects:0});
    await page.goto(origin+'/studio');
    await button('Try both endings').tap({timeout:95000});
    await el('#start-film:enabled').waitFor({timeout:95000});
    const p=store.projects()[0].id,lab=store.storyLab;
    const {scene}=lab.open(p,lanternTake);
    const cut=new URL(page.url()).searchParams;
    await el('#untimed').check();
    await el('#start-film').tap();
    await el('#skip-opening').tap();
    await button(scene.left).tap();
    await button('Start over').waitFor();
    assert.equal(await el('#picture-text p').innerText(),scene.leftLater);
    const verify=async id=>{
      assert.ok((await el('#screen video').getAttribute('src')).includes(cut.get(id)));
      assert.deepEqual(await el('#screen video').evaluate(v=>[v.videoWidth,v.videoHeight,Math.round(v.duration*24)]),
        [1080,1920,144]);
    };
    await verify('endingA');
    await button('Start over').tap();
    await button(scene.right).tap();
    await button('Start over').waitFor();
    await verify('endingB');
    assert.equal(await el('#picture-text p').innerText(),scene.rightLater);
    await el('[data-film-sources] summary').tap();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const links=el('[data-film-sources] a');
    assert.equal(await links.count(),3);
    for(const i of [1,2]){
      const [edit]=await Promise.all([page.waitForEvent('popup'),links.nth(i).tap()]);
      await edit.locator('[data-film-output] video').waitFor();
      assert.equal(new URL(edit.url()).searchParams.get('print'),cut.get(i===1?'endingA':'endingB'));
      assert.equal(await edit.evaluate(()=>window.opener===null),true);
      await edit.close();
    }
    assert.equal(lab.open(p,lanternTake).status,'draft');
    assert.deepEqual(store.catalog(),[]);
    assert.deepEqual(errors,[]);
  });

test('the paper moon resumes after an interrupted mix and ending and recovers all four films and their effects',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:120000},async t=>{
    const root=await mkdtemp(join(tmpdir(),'gb-tour-moon-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    const dir=await mkdtemp(join(root,'working-')),next=join(root,'next'),archive=join(root,'archive');
    const check=()=>{};
    function start(path){
      const store=openStudio(join(path,'studio.sqlite'));
      const libraryFiles=createLibraryFiles({storageDirectory:join(path,'library')});
      const scratchRoot=join(path,'scratch');
      const printer=createFilmPrinter({enabled:true,browser:chrome,scratchRoot});
      let count=0;
      const filmPrinter={ready:true,chapter(job){
        if(path===next)throw Error('No new movie after restore');
        if(++count===2)throw Error('Interrupted between soundtracks');
        if(count===5)throw Error('Interrupted before the second ending');
        if(count>6)throw Error('Duplicated an existing movie');
        return printer.chapter(job);
      }};
      const tour=createTour({store,libraryFiles,filmPrinter,sheetWorker:createSheetWorker({libraryFiles,scratchRoot})});
      return {store,libraryFiles,tour};
    }
    const original=start(dir);
    let p,jump,sources,history,screening,endings;
    try{
      await assert.rejects(original.tour.open('moon',check),/Interrupted between soundtracks/);
      p=original.store.projects()[0].id;
      const first=original.store.chapterReels.history(p,moonBoard.id);
      assert.equal(first.length,1);
      sources=original.store.library.moon.existing(p);
      assert.equal(sources.length,3);
      jump=await original.tour.open('moon',check);
      history=original.store.chapterReels.history(p,moonBoard.id);
      assert.equal(history.length,2);
      assert.deepEqual(history[1],first[0]);
      assert.deepEqual(original.store.library.moon.existing(p),sources);
      assert.deepEqual(original.store.library.moon.branches.map(branch=>branch.existing(p)),[[],[]]);
      await assert.rejects(original.tour.open('light',check),/Interrupted before the second ending/);
      const ending=i=>original.store.chapterReels.history(p,harbor[i].board.id);
      const firstEnding=ending(0);
      assert.equal(firstEnding.length,1);
      assert.equal(ending(1).length,0);
      assert.deepEqual(original.store.storyLab.list(p),[]);
      screening=await original.tour.open('light',check);
      assert.deepEqual(ending(0),firstEnding);
      assert.equal(ending(1).length,1);
      const cut=new URL(screening,'http://localhost').searchParams;
      assert.equal(cut.get('board'),moonBoard.id);
      assert.equal(cut.get('version'),history[0].versionId);
      assert.equal(cut.get('frame'),'164');
      endings=harbor.map(({files},i)=>{
        const [[film],pins]=[ending(i),original.store.library.moon.branches[i].existing(p)];
        assert.equal(cut.get(i?'endingB':'endingA'),film.versionId);
        assert.equal(film.report.frames,144);
        assert.equal(film.report.quality,'1080p');
        assert.deepEqual(pins.map(f=>f.sha256),files.map(f=>f.sha256));
        assert.deepEqual(film.choices,endingChoices(pins));
        return [film,...pins];
      });
      assert.notEqual(endings[0][0].sha256,endings[1][0].sha256);
      assert.equal(original.store.storyLab.open(p,lanternTake).status,'draft');
    }finally{original.store.close()}
    await backupStudio(dir,archive);
    await restoreStudioBackup(archive,next);
    const {store,tour,libraryFiles}=start(next);
    try{
      assert.equal(await tour.open('moon',check),jump);
      assert.equal(await tour.open('light',check),screening);
      assert.equal(store.projects().length,1);
      assert.equal(store.storyLab.open(p,lanternTake).reviews.length,0);
      for(const {versionId:id,size,sha256} of endings.flat())await libraryFiles.verify({id,size,sha256});
      const cue=endings[1][3];
      store.library.unpin(p,cue.versionId);
      await assert.rejects(tour.open('light',check),/Pin the original ending/);
      assert.equal(await tour.open('moon',check),jump);
      store.library.pin(p,cue.assetId,cue.versionId);
      assert.equal(await tour.open('light',check),screening);
      assert.deepEqual(store.chapterReels.history(p,moonBoard.id),history);
      assert.deepEqual(store.library.moon.existing(p),sources);
      for(const {versionId:id,size,sha256} of [...history,...sources])await libraryFiles.verify({id,size,sha256});
      const remove=history[1];
      store.library.unpin(p,remove.versionId);
      await assert.rejects(tour.open('moon',check),/Pin both original/);
      store.library.pin(p,remove.assetId,remove.versionId);
      store.library.unpin(p,sources[2].versionId);
      await assert.rejects(tour.open('moon',check),/Pin the original/);
      assert.ok(!store.library.moon.existing(p));
      assert.equal(store.chapterReels.history(p,moonBoard.id).length,2);
      assert.equal((await readdir(join(next,'library'))).length,15);
    }finally{store.close()}
  });

test('an interrupted chime render reuses the first cut and both return after a stopped relocated restore',
  {skip:process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:60000},async t=>{
    const root=await mkdtemp(join(tmpdir(),'gb-tour-chime-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    const archive=join(root,'snapshot'),next=join(root,'relocated');
    const working=await mkdtemp(join(root,'studio-'));
    const check=()=>{};
    function setup(dir){
      const store=openStudio(join(dir,'studio.sqlite'));
      const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
      const settings={libraryFiles,scratchRoot:join(dir,'scratch'),encode:true};
      const editor=createRecordingEditor(settings);
      let calls=0;
      const recordingEditor={render(job){
        if(dir===next)throw Error('Unexpected render after restore');
        if(++calls===2)throw Error('Interrupted after first render');
        return editor.render(job);
      }};
      const tour=createTour({store,libraryFiles,recordingEditor,sheetWorker:createSheetWorker(settings)});
      return {store,tour,libraryFiles};
    }
    let jump,p,pins;
    const host=setup(working);
    try{
      const {tour,store}=host;
      await assert.rejects(tour.open('chime',check),/Interrupted after first/);
      p=store.projects()[0].id;
      const edits=store.library.edits;
      const [work]=edits.list(p);
      const original=edits.open(p,work.parent);
      assert.ok(original.output.pinned);
      assert.equal(store.frameNotes.open(p,original.output.id).pass,null);
      jump=await tour.open('chime',check);
      assert.ok(jump.includes('/'+original.output.id+'/'));
      pins=edits.pins(p).map(f=>[f.id,f.sha256]);
      assert.equal(edits.history(p,original.id).length,2);
      assert.equal(store.projects().length,1);
    }finally{host.store.close();}
    await backupStudio(working,archive);
    await restoreStudioBackup(archive,next);
    const restored=setup(next);
    try{
      const {store,tour,libraryFiles}=restored;
      assert.equal(await tour.open('chime',check),jump);
      const files=store.library.edits.pins(p);
      assert.deepEqual(files.map(f=>[f.id,f.sha256]),pins);
      for(const file of files)await libraryFiles.verify(file);
      const [path,b]=jump.split('#check-cut-'),pass=path.split('/').at(-1);
      assert.equal(store.frameNotes.review(p,pass).pass.notes[0].frame,44);
      assert.equal(store.frameNotes.open(p,b).pass,null);
      store.library.unpin(p,b);
      await assert.rejects(tour.open('chime',check),/pin the original/);
      assert.equal(store.library.edits.pins(p).length,pins.length-1);
    }finally{restored.store.close();}
  });

test('tour editing needs an explicit local Bloodshot path with media and a complete host',()=>{
  const path='/home/creator/bloodshot';
  const wsl=['--bloodshot-wsl=Ubuntu','--bloodshot-user=creator'];
  const flags=['--bloodshot='+path,...process.platform==='win32'?wsl:[]];
  const host={executable:path};
  if(process.platform==='win32')host.wsl={distro:'Ubuntu',user:'creator'};
  assert.deepEqual(tourOptions([...flags,'--media']),{media:true,blender:undefined,bloodshot:host});
  for(const xs of [flags,['--media','--bloodshot=relative'],['--media',...flags,flags[0]],
    ['--media',...wsl],['--media','--bloodshot='+path,'--bloodshot-wsl=Ubuntu'],
    ['--media','--bloodshot='+path,wsl[0],'--bloodshot-user=root'],['--media','--bloodshot=',...flags]])
    assert.throws(()=>tourOptions(xs),/npm run tour/u);
});

test('the private opening lesson takes a line back to the full film without replacing the source',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'||!previewSettings.executable,timeout:90000},async t=>{
    const {store,origin,accessKey,send,enter}=await sample(t,{media:true,editing:true});
    const route='/studio/tour/titles';
    assert.equal((await send(route,{})).status,401);
    await enter();
    assert.equal((await send(route,{},'https://other.invalid')).status,403);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({hasTouch:true,viewport:{width:375,height:812}});
    const errors=[],calls=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')calls.push(new URL(r.url()).pathname);});
    page.setDefaultTimeout(16000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+'/studio');
    await page.getByRole('button',{name:'Title the opening'}).tap({timeout:50000});
    const get=k=>page.locator('[data-bt-'+k+']');
    const write=page.getByRole('button',{name:'Render and write'});
    await write.waitFor({timeout:45000});
    const path=page.url().slice(origin.length);
    const [,p,id]=path.match(/^\/studio\/projects\/([\w-]+)\/content\/cuts\/([\w-]+)\/bloodshot#titles-0-0-[a-f0-9]{64}$/u);
    assert.deepEqual(calls,[route]);
    await write.tap();
    await get('words').waitFor({timeout:35000});
    assert.equal(await get('words').inputValue(),'');
    await get('words').fill('Last light');
    await get('motion').selectOption('rise');
    await get('cut').locator('summary').tap();
    await get('compare').tap();
    await get('proposal').waitFor();
    assert.equal(await get('proposal').inputValue(),'00:00:00.000 --> 00:00:02.000\nLast light');
    await get('language').fill('en');
    await get('create').tap();
    await get('copy').waitFor();
    const child=new URL(await get('copy').getAttribute('href')).pathname.split('/').at(-1);
    const {content}=store;
    const copy=content.details(p,child);
    assert.equal(copy.clips.length,4);
    assert.equal(copy.audioCues.length,2);
    assert.equal(copy.captions.cues[0].text,'Last light');
    assert.equal(content.details(p,id).captions,null);
    assert.equal((await send(route,{})).headers.get('location'),path);
    assert.equal(content.list(p).length,2);
    assert.equal(store.projects().length,1);
    assert.deepEqual(errors,[]);
  });

test('try another order prepares four shots with sound, leaves panel decisions alone and resumes the edited source',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:150000},async t=>{
    const {store,origin,accessKey,send,enter}=await sample(t,{media:true,editing:true});
    const route='/studio/tour/order';
    assert.equal((await send(route,{})).status,401);
    await enter();
    assert.equal((await send(route,{},'https://other.invalid')).status,403);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({hasTouch:true,viewport:{width:375,height:812}});
    page.setDefaultTimeout(13000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push('external request');});
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+'/studio');
    await page.getByRole('button',{name:'Try another order',exact:true}).tap({timeout:50000});
    const el=k=>page.locator('[data-rc-'+k+']'),j=k=>page.locator('[data-jt-'+k+']');
    await el('desk').waitFor({timeout:50000});
    const first=page.url().slice(origin.length);
    const [,p,id]=first.match(/^\/studio\/projects\/([\w-]+)\/content\/cuts\/([\w-]+)\/recut\?aim=control&shot=2$/u);
    const {content,library:{sheets}}=store;
    const a=content.details(p,id);
    assert.equal(a.sourceFrameRate,24);
    assert.deepEqual(a.clips.map(c=>c.end_ms),[3000,3000,3000,3000]);
    assert.deepEqual(a.audioCues.map(c=>c.kind),['music','effect']);
    assert.equal(store.projects().length,1);
    const [sheet]=sheets.list(p);
    assert.deepEqual(sheets.open(p,sheet.id).reviews,[]);
    const trial=page.getByRole('button',{name:'B · Open on shot 2',exact:true});
    assert.ok((await trial.boundingBox()).y<756);
    await trial.tap();
    assert.equal(await trial.getAttribute('aria-pressed'),'true');
    await el('a').tap();
    await trial.tap();
    assert.equal(await el('save').locator('select').inputValue(),'omit');
    const pack=new URL(await el('print').getAttribute('action'),origin);
    const fields=await el('print').evaluate(f=>Object.fromEntries(new FormData(f)));
    const {files}=await openZip(await send(pack.pathname+pack.search,{...fields,tracks:'keep'}),true);
    const b=JSON.parse(files['proposal.json']);
    assert.deepEqual(b.clips.filter(c=>c.track===0).map(c=>c.id),['shot02','shot01','shot03','shot04']);
    assert.equal(b.clips.filter(c=>c.track!==0).length,2);
    if(previewSettings.executable){
      await el('score').tap();
      await page.waitForFunction(()=>!document.querySelector('[data-jt-compare]').disabled,undefined,{timeout:72000});
      assert.ok(await j('pair').isVisible(),await j('ab-state').textContent());
      for(const key of ['a','b']){
        await j(key).tap();
        await page.waitForFunction(()=>{const v=document.querySelector('[data-jt-take]');return v.readyState>=2&&!v.paused&&v.currentTime>.04;});
        assert.ok(await j('take').evaluate(v=>{v.pause();return Math.abs(v.duration-12)<.1;}));
      }
      await el('return').tap();
    }else{
      assert.equal(await j('compare').count(),0);
      await el('save').locator('select').selectOption('keep');
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('create').tap();
    await page.waitForURL(/\/content\?cut=.+#current-cut/u);
    const saved=content.details(p,new URL(page.url()).searchParams.get('cut'));
    assert.deepEqual(saved.clips.map(c=>c.version_id),[1,0,2,3].map(i=>a.clips[i].version_id));
    assert.equal(saved.audioCues.length,2);
    assert.equal((await send(route,{})).headers.get('location'),first);
    for(const clip of a.clips.slice(1))content.removeClip(p,id,clip.id);
    assert.equal((await send(route,{})).headers.get('location'),first.split('/recut')[0]+'#timeline');
    assert.equal(content.details(p,id).clips.length,1);
    assert.equal(content.list(p).length,2);
    assert.equal(sheets.list(p).length,1);
    assert.deepEqual(errors,[]);
  });

test('follow a cloak from the private tour and reuse its simulated clip without a second pin',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'||!previewSettings.executable,timeout:100000},async t=>{
    const {store,origin,accessKey,send,enter,dir}=await sample(t,{media:true,editing:true});
    const route='/studio/tour/cape';
    assert.equal((await send(route,{})).status,401);
    await enter();
    assert.equal((await send(route,{},'https://other.invalid')).status,403);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({hasTouch:true,viewport:{width:375,height:812}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push('external request');});
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+'/studio');
    await page.getByRole('button',{name:'Pin artwork to a cloak'}).tap({timeout:50000});
    const el=k=>page.locator('[data-qs-'+k+']'),get=k=>page.locator('[data-su-'+k+']');
    await el('run').waitFor({timeout:25000});
    const first=page.url().slice(origin.length);
    const [,p,source]=first.match(/^\/studio\/projects\/([\w-]+)\/content\/details\/new\?artwork=1&clip=([\w-]+)&at=18&fps=24$/u);
    assert.equal(await el('source').inputValue(),source);
    await page.waitForFunction(()=>document.querySelector('[data-qs-time]').value==='18');
    assert.equal(await el('rate').inputValue(),'24');
    assert.equal(await el('size').inputValue(),'48');
    const start=await el('run').boundingBox();
    assert.ok(start.y+start.height<=805);
    await el('sound').selectOption('source');
    assert.equal(await el('video').evaluate(v=>v.muted),false);
    assert.match(await el('window').textContent(),/Clip sound if present/u);
    await el('sound').selectOption('silent');
    assert.equal(await el('video').evaluate(v=>v.muted),true);
    assert.match(await el('window').textContent(),/60 frames · Silent/u);
    assert.equal(store.projects().length,1);
    assert.equal((await send(first+'&artwork=1')).status,400);
    await el('run').tap();
    await page.waitForFunction(()=>document.querySelector('[data-su-clock]').textContent.includes('Reference'),null,{timeout:40000});
    assert.match(await get('report').textContent(),/60 of 60 pictures tracked · f0–59/u);
    await get('preset').selectOption('swift');
    await get('grid').check();
    const picture=()=>get('picture').evaluate(c=>c.toDataURL());
    const mesh=await picture();
    await get('grid').uncheck();
    const print=await picture();
    await get('original').check();
    const clean=await picture();
    assert.ok(mesh!==print&&print!==clean);
    await get('movie').tap();
    await page.waitForFunction(()=>document.querySelector('[data-su-progress]').hidden,null,{timeout:30000});
    assert.match(await get('progress-note').textContent(),/24 fps · Silent · 60 of 60 frames printed/u);
    await get('result').evaluate(v=>v.play());
    await page.waitForFunction(()=>document.querySelector('[data-su-result]').currentTime>.15);
    await get('choice').tap();
    await get('action').fill('Signal the tower');
    await get('prompt').fill('The east tower is still dark. Will you risk a signal?');
    await get('found').fill('One lantern answers. Then a hundred. The pass belongs to you.');
    await get('missed').fill('The sentries look away. No one sees you slip through the pines.');
    await get('try').tap();
    const symbol=k=>page.locator('[data-press-'+k+']');
    await page.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
    assert.ok(await symbol('sound').isHidden());
    await symbol('time').fill('18');
    await page.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
    const spot=await symbol('movie').boundingBox();
    await page.touchscreen.tap(spot.x+spot.width*.5,spot.y+spot.height*.5);
    assert.equal(await symbol('outcome').textContent(),'Answered');
    await get('revise').tap();
    await get('save').tap();
    const [playable]=await Promise.all([page.waitForEvent('download'),get('ready').tap()]);
    const body=await readFile(await playable.path(),'utf8');
    assert.ok(body.includes('gamebrain-printed-v1')&&!body.includes(source));
    await get('back').tap();
    await get('close').tap();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const again=await send(route,{});
    assert.equal(again.headers.get('location'),first);
    assert.deepEqual(store.library.videoSources(p).map(s=>s.version_id),[source]);
    assert.deepEqual(await readdir(join(dir,'work')),[]);
    store.library.unpin(p,source);
    assert.equal((await send(route,{})).status,409);
    assert.deepEqual(store.library.videoSources(p),[]);
    assert.deepEqual(errors,[]);
  });
