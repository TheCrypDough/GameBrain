import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { example,shots } from '../src/street/plan.mjs';
import { streetFilm,streetStamp } from '../src/street/film.mjs';

const take=patch=>({config:{...example,name:'An internal location',...patch},version:2});
test('the isolated film renderer receives only numeric street settings, kit, light and the four cameras',()=>{
  const plan=streetFilm(take({notes:'Private instructions',url:'https://invalid.example'}));
  assert.equal(plan.frames,288);
  assert.equal(plan.fps,24);
  assert.deepEqual(plan.shots,shots);
  assert.doesNotMatch(JSON.stringify(plan),/internal location|Private|invalid/u);
  assert.equal(streetStamp(plan),streetStamp(streetFilm(take({name:'Other'}))));
  assert.notEqual(streetStamp(plan),streetStamp(streetFilm(take({first:-2}))));
  assert.notEqual(streetStamp(plan),streetStamp(streetFilm(take({time:'blue'}))));
  assert.throws(()=>streetFilm(take({time:'other'})));
  assert.throws(()=>streetFilm(take({middle:-9})));
});

import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {once} from 'node:events';
import {mkdtemp,rm,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const enabled=!!chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const newProject=(store,media='film')=>store.createProject({title:'Town by the sea',description:'Through the gate',creator:'Studio',media});
const street=(store,p,update={})=>store.streets.save(p,{...example,id:randomUUID(),from:'',parent:'',...update});
const file=()=>({id:randomUUID(),kind:'video',preview:'video/mp4',filename:'street-film.mp4',size:31700,sha256:'7'.repeat(64)});
const receipt=plan=>({status:'verified',version:1,frames:plan.frames,fps:24,stamp:streetStamp(plan),
  elapsed:2282,budget:110000,runtime:'Chromium 150.1',closed:true,branch:plan.branch,bytes:file().size});

test('an exact render pins once and makes a separate shot plan and placed sequence with a return to the source',t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const p=newProject(store,'game'),q=newProject(store),movies=store.streetMovies;
  const f=street(store,p);
  const g=street(store,q);
  const args=[p,f.id,f.digest];
  const first=movies.open(...args);
  const report=receipt(first.plan);
  assert.equal(first.movie,null);
  assert.throws(()=>movies.open(p,g.id,f.digest));
  assert.throws(()=>movies.open(p,f.id,g.digest));
  assert.throws(()=>movies.place(...args,file().id));
  for(const patch of [{frames:287},{bytes:16},{closed:false},{runtime:'Unverified'},{stamp:'7'.repeat(64)},{branch:'other'}])
    assert.throws(()=>movies.save(...args,file(),{...report,...patch}));
  assert.throws(()=>movies.save(...args,{...file(),filename:'unsaved.mp4'},report));
  const pin=movies.save(...args,file(),report);
  assert.deepEqual(pin,movies.save(...args,file(),report));
  const {movie}=movies.open(...args);
  assert.ok(movie.pinned);
  assert.equal(movie.id,pin.versionId);
  assert.throws(()=>movies.place(...args,file().id));
  const latest=street(store,p,{first:4,parent:f.id,from:f.id});
  assert.equal(movies.open(p,latest.id,latest.digest).movie,null);
  assert.throws(()=>movies.place(p,latest.id,latest.digest,movie.id));
  const edits=store.library.edits;
  const saved={edit:{plan:{fps:24}},sources:{main:{id:movie.id}}};
  assert.deepEqual(edits.shots.sourcePlan(p,saved),[0,72,156,228]);
  assert.equal(edits.shots.sourcePlan(q,saved),null);
  saved.edit.plan.fps=30;
  assert.equal(edits.shots.sourcePlan(p,saved),null);
  store.library.unpin(p,movie.id);
  assert.throws(()=>movies.place(...args,movie.id));
  store.library.pin(p,movie.asset_id,movie.id);
  const board=movies.place(...args,movie.id);
  assert.deepEqual(board,movies.place(...args,movie.id));
  assert.equal(board.version,2);
  assert.equal(movies.origin(p,board.id).street,f.id);
  assert.equal(movies.origin(q,board.id),undefined);
  const a=store.storyboards.get(p,board.id,1),b=store.storyboards.get(p,board.id,2);
  assert.deepEqual(a.shots.map(s=>s.id),b.shots.map(s=>s.id));
  assert.equal(a.shots.filter(s=>s.video).length,0);
  assert.deepEqual(b.shots.map(s=>[s.video.start,s.video.end]),[[0,3000],[3000,6500],[6500,9500],[9500,12000]]);
  assert.ok(b.shots.every(s=>s.video.id===movie.id));
  assert.equal(store.catalog().length,0);
  assert.equal(store.streets.open(p,f.id).revision,null);
});

async function visit(t,render=false) {
  const dir=await mkdtemp(join(tmpdir(),'gb-movie-lane-'));
  const store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const filmPrinter=createFilmPrinter({enabled:render,browser:chrome,scratchRoot:join(dir,'stage')});
  const accessKey=randomUUID();
  const server=createStudioServer({store,runner:{},accessKey,libraryFiles,filmPrinter,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const stop=once(server,'close');
    server.close();server.closeAllConnections();await stop;
    store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const request=(path,data,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie},
    ...(data!==undefined&&{method:'POST',body:new URLSearchParams(data)})});
  const res=await request('/studio/sign-in',{key:accessKey});
  const cookie=res.headers.get('set-cookie').split(';')[0];
  const p=newProject(store),f=street(store,p);
  const url='/studio/projects/'+p+'/street/'+f.id;
  const send=(action,fields)=>request(url+action,fields,cookie);
  return {store,p,f,origin,accessKey,dir,url,request,cookie,send};
}

test('rendering and placing footage require the same Studio, a saved recipe and a configured host',async t=>{
  const {store,p,f,url,request,cookie,send}=await visit(t);
  const fields={confirm:'yes',digest:f.digest};
  assert.equal((await request(url+'/render',fields)).status,401);
  assert.equal((await request(url+'/render',fields,cookie,'https://other.invalid')).status,403);
  assert.equal((await send('/render')).status,405);
  assert.equal((await send('/render',{digest:f.digest})).status,400);
  assert.equal((await send('/render',{...fields,path:'ignored'})).status,400);
  assert.equal((await send('/render',fields)).status,409);
  assert.equal((await send('/place',{digest:f.digest,source:randomUUID()})).status,409);
  assert.equal(await (await send('/progress')).json(),null);
  assert.equal((await request(url.replace(p,newProject(store))+'/progress',undefined,cookie)).status,404);
  assert.doesNotMatch(await(await send('')).text(),/data-print-film/u);
  assert.equal(store.streetMovies.open(p,f.id,f.digest).movie,null);
});

test('a phone sends a private street render to the host and reopens all 288 frames in review, editing and storyboards',
  {skip:!enabled,timeout:385000},async t=>{
  const {store,p,f,origin,accessKey,dir,url,send}=await visit(t,true);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  ui.setDefaultTimeout(12500);
  const by=s=>ui.locator(s),errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin},maxRedirects:0});
  await ui.goto(origin+url);
  await by('[data-print-film] input[name=confirm]').check();
  const tick=ui.waitForResponse(r=>r.url().endsWith('/progress')&&r.ok());
  await by('[data-print-film] button').tap();
  await tick;
  const video=by('[data-film-output] video');
  await video.waitFor({timeout:319000});
  const movie=store.streetMovies.open(p,f.id,f.digest).movie;
  assert.ok(movie.pinned);
  assert.deepEqual(await readdir(join(dir,'stage')),[]);
  const media=await inspectMedia(join(dir,'library',movie.id));
  const [v,a]=media.streams;
  assert.equal(v.frameCount,288);
  assert.equal(v.width,1280);
  assert.equal(v.height,720);
  assert.equal(a.sampleRate,48000);
  assert.equal(a.codec,'aac');
  assert.equal(v.durationSeconds,12);
  assert.ok(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await by('[data-film-frame="228"]').tap();
  await ui.waitForFunction(()=>{
    const movie=document.querySelector('[data-film-output] video');
    return movie.paused&&!movie.seeking&&Math.abs(movie.currentTime-9.5)<.02;
  });
  assert.equal(await by('[data-film-frame][aria-pressed=true]').getAttribute('data-film-frame'),'228');
  const file=await ui.request.get(origin+await by('[data-film-output] a[download], [data-film-output] a[href$="/download"]').first().getAttribute('href'));
  assert.equal(createHash('sha256').update(await file.body()).digest('hex'),movie.sha256);
  await ui.getByRole('link',{name:'Edit recording'}).tap();
  await by('[data-recording-editor]').waitFor();
  await ui.waitForFunction(()=>document.querySelector('[name=to]').value==='288');
  assert.equal(await by('[name=main]').inputValue(),movie.id);
  assert.equal(await by('[name=fps]').inputValue(),'24');
  await ui.goto(origin+url);
  await by('[data-place-film] button').tap();
  await ui.waitForURL('**/content/storyboards/*/2');
  const link=await by('a[href$="/street/'+f.id+'#film"]').first().getAttribute('href');
  assert.equal(link,url+'#film');
  const repeated=await send('/place',{digest:f.digest,source:movie.id});
  assert.equal(repeated.headers.get('location'),new URL(ui.url()).pathname);
  assert.equal((await send('/render',{digest:f.digest,confirm:'yes'})).status,303);
  assert.deepEqual(await readdir(join(dir,'library')),[movie.id]);
  assert.deepEqual(errors,[]);
  const bad=join(dir,'library',movie.id);
  await writeFile(bad,Buffer.alloc(movie.size));
  assert.equal((await send('/render',{digest:f.digest,confirm:'yes'})).status,409);
  assert.equal((await send('/place',{digest:f.digest,source:movie.id})).status,409);
  assert.equal(store.catalog().length,0);
});
