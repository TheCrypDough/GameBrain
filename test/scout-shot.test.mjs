import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { example } from '../src/scout/sample.mjs';
import { sources,loadScene } from '../src/scout/scene.mjs';
import { groundField } from '../src/scout/field.mjs';
import { route,measure } from '../src/scout/plan.mjs';
import { workprint,delivery,acceptPlan } from '../src/scout/delivery.mjs';
import { music } from '../src/scout/music.mjs';

function fixture() {
  const scene=example();
  scene.anchor={latitude:47.62,longitude:-122.345,radius:6371010};
  scene.credits=[{credit:'Synthetic heights',rights:'Personal reference'}];
  const field=groundField(scene);
  const plan=route({...scene.plan,name:'Private morning',review:{service:'Secret studio'},
    stops:scene.plan.stops.map(s=>({...s,photo:randomUUID(),note:'Private still'}))},field);
  const take={plan,report:measure(plan,field),digest:'a'.repeat(64)};
  return {scene,field,take};
}

test('only the numeric scene goes to the renderer and only deliberate credits to the offline player',()=>{
  const {scene,field,take}=fixture();
  const film=workprint(take,{scene,field});
  assert.equal(film.frames,288);
  assert.equal(film.fps,24);
  assert.ok(acceptPlan(film));
  const payload=JSON.stringify(film);
  assert.doesNotMatch(payload,/47\.62|-122\.345|Private morning|Secret studio|Private still|Synthetic heights|Personal reference|longitude|note|photo/);
  assert.ok(!payload.includes(take.plan.stops[0].photo));
  const kit=JSON.stringify(delivery(take,{scene,field}));
  assert.match(kit,/Synthetic heights/);
  assert.doesNotMatch(kit,/47\.62|-122\.345|Private morning|Secret studio|Private still|longitude|photo/);
  assert.ok(!acceptPlan({...film,frames:1}));
  const altered=structuredClone(take);
  altered.plan.stops[0].height=.8;
  altered.plan.stops[0].north=23;
  altered.plan.stops[0].east=0;
  assert.throws(()=>workprint(altered,{scene,field}));
});

test('one changing score is timed to the stops, including the shortest and longest moves',()=>{
  const scene=example(),field=groundField(scene);
  for(const seconds of [1,4,10]){
    const p=route({...scene.plan,stops:scene.plan.stops.map(s=>({...s,seconds}))},field);
    const audio=music(p);
    assert.equal(audio.length,3*seconds*48000);
    assert.equal(audio[0],0);
    assert.equal(Math.abs(audio.at(-1)),0);
    assert.ok(audio.some(sample=>Math.abs(sample)>=1200));
    assert.ok(audio.every(sample=>Math.abs(sample)<32000));
    assert.deepEqual(audio,music(p));
  }
});

import { packScout } from '../src/scout/pack.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const canBundle=chrome&&process.env.GAMEBRAIN_TEST_VITE==='1';
test('the standalone film yields control at the paused frame, walks and returns without the network',
  {skip:!canBundle,timeout:60000},async t=>{
    const {take,scene,field}=fixture();
    const result=await packScout(take,{scene,field});
    const dir=await mkdtemp(join(tmpdir(),'gb-inside-'));
    const file=join(dir,'inside.html');
    await writeFile(file,result);
    const {chromium}=await import('playwright-core');
    const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(async()=>{await b.close();await rm(dir,{recursive:true,force:true,maxRetries:3});});
    const page=await b.newPage({viewport:{width:375,height:812},offline:true,isMobile:true,hasTouch:true});
    const errors=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url()!==pathToFileURL(file).href)errors.push(r.url().slice(0,64));});
    await page.goto(pathToFileURL(file).href);
    const by=k=>page.locator('[data-'+k+']');
    await by('marks').locator('button').first().waitFor();
    assert.match(await by('credit').innerText(),/Synthetic heights/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    const bar=by('frame');
    await by('sound').tap();
    assert.equal(await by('sound').textContent(),'Sound on');
    await by('play').tap();
    await page.waitForFunction(()=>document.querySelector('[data-frame]').valueAsNumber>2);
    await by('play').tap();
    await bar.evaluate(el=>{el.value=192;el.dispatchEvent(new Event('input'));});
    await by('enter').tap();
    assert.equal(await by('mode').textContent(),'On foot');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    const pose=await by('pose').textContent();
    assert.match(pose,/4\.0 E · -6\.0 N/);
    await page.keyboard.down('w');
    await page.waitForFunction(before=>document.querySelector('[data-pose]').textContent!==before,pose);
    await page.keyboard.up('w');
    await by('return').tap();
    assert.equal(await by('mode').textContent(),'Paused');
    assert.equal(await bar.inputValue(),'192');
    assert.equal(await by('play').textContent(),'Resume');
    await by('play').tap();
    await page.waitForFunction(()=>document.querySelector('[data-frame]').valueAsNumber>192);
    await page.getByRole('button',{name:'Stop 2'}).tap();
    assert.equal(await bar.inputValue(),'96');
    assert.deepEqual(errors,[]);
  });

import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createFilmPrinter } from '../src/film-print/printer.mjs';

function studioProject(store,media='film') {
  return store.createProject({title:'The clock',description:'Catch the bell in the open.',media,creator:'Studio'});
}
async function survey(store,p,move=0) {
  const source=sources(store.library,p,'bell-hill');
  const data=await loadScene(source);
  const plan=data.scene.plan;
  plan.stops[1].north+=move;
  const fields={id:randomUUID(),stamp:source.digest,key:source.key,latest:store.scouts.list(p)[0]?.id??'',
    from:'',permissions:'',plan:JSON.stringify(plan)};
  return {take:store.scouts.save(p,fields,data),...data};
}
test('a film cannot be moved to another survey, copied from a different run or saved with changed credits',async t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const p=studioProject(store),q=studioProject(store,'game');
  const a=await survey(store,p),b=await survey(store,p,2);
  const plan=workprint(a.take,a), credits=a.scene.credits;
  const {hash}=await import('../src/scout/scene.mjs');
  const file={id:randomUUID(),kind:'video',preview:'video/mp4',filename:'scout-film.mp4',size:1356,sha256:'1'.repeat(64)};
  const report={version:1,status:'verified',closed:true,runtime:'Chromium 159.0',budget:304800,elapsed:4800,
    stamp:hash(plan),frames:288,fps:24,branch:'scout',bytes:file.size};
  const keep=(s,extra={},c=credits,source=plan)=>store.scoutFilms.save(p,s.id,s.digest,source,c,file,{...report,...extra});
  assert.throws(()=>keep(a.take,{},credits,{...plan}));
  assert.throws(()=>keep(a.take,{},[]));
  assert.throws(()=>keep(b.take));
  assert.throws(()=>keep(a.take,{frames:287}));
  assert.throws(()=>keep(a.take,{stamp:'2'.repeat(64)}));
  assert.throws(()=>keep(a.take,{closed:false}));
  const pair=keep(a.take);
  assert.deepEqual(keep(a.take),pair);
  assert.throws(()=>store.scoutFilms.open(q,a.take.id,a.take.digest));
  assert.throws(()=>store.scoutFilms.open(p,a.take.id,b.take.digest));
  assert.equal(store.scoutFilms.open(p,b.take.id,b.take.digest),null);
  const saved=store.scoutFilms.open(p,a.take.id,a.take.digest);
  assert.equal(saved.pinned,1);
  assert.equal(saved.id,pair.versionId);
  assert.deepEqual(saved.credits,credits);
  store.library.unpin(p,saved.id);
  assert.equal(store.scoutFilms.open(p,a.take.id,a.take.digest).pinned,0);
});

test('the host renders a saved location, checks every stop, downloads both files and reopens the same recording',
  {skip:!canBundle||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:365000},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-scout-movie-'));
    const path=join(dir,'studio.sqlite');
    const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
    const store=openStudio(path),accessKey=randomUUID();
    const filmPrinter=createFilmPrinter({enabled:true,browser:chrome,scratchRoot:join(dir,'stage')});
    const server=createStudioServer({store,accessKey,libraryFiles,filmPrinter,runner:{},missionDispatch:false}).listen(0,'127.0.0.1');
    let browser;
    t.after(async()=>{
      await browser?.close();
      const close=once(server,'close');
      server.close();server.closeAllConnections();await close;
      store.close();await rm(dir,{recursive:true,force:true,maxRetries:3});
    });
    await once(server,'listening');
    const origin='http://127.0.0.1:'+server.address().port;
    const p=studioProject(store),q=studioProject(store,'game');
    const {take}=await survey(store,p);
    const href=origin+'/studio/projects/'+p+'/scout/'+take.id;
    const {chromium}=await import('playwright-core');
    browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(9000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const by=k=>page.locator('[data-scout] [data-'+k+']');
    const auth={confirm:'yes',digest:take.digest};
    const post=(url,form=auth,from=origin)=>page.request.post(url,{headers:{origin:from},form,maxRedirects:0});
    assert.equal((await post(href+'/render')).status(),401);
    await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
    for(const op of ['/render','/inside.html']){
      assert.equal((await post(href+op,auth,'https://other.invalid')).status(),403);
      assert.equal((await post(href+op,{digest:take.digest})).status(),400);
      assert.equal((await post(href+op,{...auth,confirm:'no'})).status(),409);
      assert.equal((await post(href+op,{...auth,digest:'1'.repeat(64)})).status(),409);
      assert.equal((await post(href.replace(p,q)+op)).status(),404);
    }
    await page.goto(href);
    await by('marks').locator('button').first().waitFor();
    const inside=await post(href+'/inside.html');
    assert.equal(inside.status(),200);
    assert.equal(inside.headers()['content-type'],'application/octet-stream');
    assert.match(inside.headers()['content-disposition'],/^attachment/);
    assert.ok((await inside.body()).length>500000);
    await by('print-film').getByRole('checkbox').check();
    await by('print-film').getByRole('button').tap();
    await by('film-progress').waitFor();
    const video=by('film-output').locator('video');
    await video.waitFor({timeout:320000});
    await page.waitForFunction(()=>document.querySelector('[data-film-output] video').readyState>=1);
    assert.equal(await video.evaluate(v=>v.duration),12);
    assert.deepEqual(await video.evaluate(v=>[v.videoWidth,v.videoHeight]),[1280,720]);
    await by('film-frame="287"').tap();
    await page.waitForFunction(()=>{
      const v=document.querySelector('[data-film-output] video');
      return !v.seeking&&v.paused&&Math.abs(v.currentTime-287/24)<.02;
    });
    assert.equal(await by('film-frame="287"').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    assert.equal((await post(href+'/render')).status(),303);
    const movie=store.scoutFilms.open(p,take.id,take.digest);
    assert.equal(movie.report.frames,288);
    const url=await page.getByRole('link',{name:'Download MP4'}).getAttribute('href');
    const saved=await page.request.get(origin+url);
    assert.equal((await saved.body()).length,movie.size);
    assert.equal(createHash('sha256').update(await saved.body()).digest('hex'),movie.sha256);
    const link=page.getByRole('link',{name:'Edit recording',exact:true});
    assert.equal(new URL(await link.getAttribute('href'),origin).searchParams.get('source'),movie.id);
    await link.tap();
    await page.locator('[data-recording-editor]').waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-recording-editor] [name=to]')?.value==='288');
    assert.equal(await page.locator('[name=main]').inputValue(),movie.id);
    assert.equal(await page.locator('[name=fps]').inputValue(),'24');
    assert.deepEqual(errors,[]);
    const again=openStudio(path);
    try{assert.deepEqual(again.scoutFilms.open(p,take.id,take.digest),movie);}
    finally{again.close();}
    const db=new DatabaseSync(path);
    try{db.prepare('UPDATE scout_film SET credits=? WHERE scout=?').run('[]',take.id);}
    finally{db.close();}
    assert.throws(()=>store.scoutFilms.open(p,take.id,take.digest));
  });
