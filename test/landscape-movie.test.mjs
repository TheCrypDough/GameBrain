import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {preset} from '../src/landscape/direction.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {landKind,originalLand} from '../src/landscape/plan.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const start={east:0,north:30,up:61,pitch:-17,heading:340,lens:24};
const end={...start,north:12,lens:35,heading:5};
const shot={start,end,frames:13,motion:'linear'};

test('landscape film is private, pinned once, cut on cumulative frames and recoverable',
  {skip:!browser,timeout:100000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-landscape-camera-'));
  let app,server,store;
  function close(){server?.closeAllConnections();server?.close();server=null;store?.close();store=null;}
  t.after(async()=>{
    try{await app?.close();}finally{close();await rm(tmp,{recursive:true,force:true,maxRetries:5});}
  });
  const dir=join(tmp,'source'),copy=join(tmp,'copy'),archive=join(tmp,'archive');
  await mkdir(dir);
  const file=join(dir,'studio.sqlite');
  openStudio(file).close();
  const prior=new DatabaseSync(file);
  prior.exec('DROP TABLE landscape_movie; PRAGMA user_version=204;');
  prior.close();
  const storageDirectory=join(dir,'library');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(tmp,'print'),enabled:true});
  const s=store=openStudio(file),key=randomUUID();
  function project(title){return s.createProject({title,media:'film',creator:'Studio',description:'Opening'});}
  const p=project('Private'),q=project('Other');
  const save=shots=>s.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,
    sources:[],title:'Flight',data:{kind:landKind,land:originalLand,...(shots.length&&{style:preset('anime'),surface:'alpine'}),frame:{turn:46,distance:211,tilt:17,clock:1},shots}});
  const plain=save([]),take=save([shot,{start:end,frames:13,motion:'ease'}]);
  assert.throws(()=>s.landscapeMovies.record(q,take.id),{status:404});
  assert.throws(()=>s.landscapeMovies.record(p,plain.id),{status:409});
  assert.throws(()=>s.landscapeMovies.keep(p,take.id,{},{}),{status:409});
  server=createStudioServer({store:s,accessKey:key,libraryFiles,filmPrinter,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const base=origin+'/studio/projects/'+p,url=base+'/landscape/'+take.id;
  const post=(action,auth=cookie)=>fetch(url+'/movie',{method:'POST',redirect:'manual',headers:{cookie:auth,origin,accept:'application/json'},
    body:new URLSearchParams({action})});
  assert.notEqual((await post('print','')).status,200);
  assert.equal((await post('cut')).status,409);
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(url);
  await page.waitForSelector('[data-landscape]:not([inert])');
  const at=key=>page.locator('[data-movie-'+key+']');
  await page.locator('[data-ls-scrub]').fill('7');
  await at('print').tap();
  assert.match(await at('state').textContent(),/changed/);
  assert.equal(s.landscapeMovies.find(p,take.id),null);
  await page.reload();
  await at('print').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-movie-print]').disabled,null,{timeout:72000});
  const result=s.landscapeMovies.find(p,take.id);
  assert.equal(result?.pinned,1,await at('state').textContent());
  assert.equal(s.landscapeMovies.find(q,take.id),null);
  await libraryFiles.verify(result);
  const {streams:[video]}=await inspectMedia(join(storageDirectory,result.id),{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameRate,video.frameCount],[1280,720,'24/1',26]);
  assert.equal((await (await post('print')).json()).id,result.id);
  assert.ok(await at('download').isVisible());
  s.library.unpin(p,result.id);
  assert.equal((await post('cut')).status,409);
  assert.equal((await (await post('pin')).json()).pinned,1);
  await at('cut').tap();
  await at('edit').waitFor();
  const cut=s.landscapeMovies.find(p,take.id).cut;
  assert.equal((await (await post('cut')).json()).cut,cut);
  await at('edit').tap();
  await page.waitForURL(base+'/content/cuts/'+cut);
  const edit=s.content.details(p,cut);
  assert.equal(edit.sourceFrameRate,24);
  assert.deepEqual(edit.clips.map(c=>[c.start_ms,c.end_ms]),[[0,542],[542,1083]]);
  await page.getByRole('link',{name:/Source landscape/}).tap();
  await page.waitForURL(url);
  assert.deepEqual(errors,[]);
  await page.close();
  close();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,copy);
  store=openStudio(join(copy,'studio.sqlite'));
  const restored=store.landscapeMovies.find(p,take.id);
  assert.equal(restored.cut,cut);
  assert.equal(store.content.details(p,cut).landscape.id,take.id);
  await createLibraryFiles({storageDirectory:join(copy,'library')}).verify(restored);
});
