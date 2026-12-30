import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createLibraryFiles} from '../src/library-files.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {scenery} from '../src/levels/scenery.mjs';
import {stageModel} from '../src/figure/stage-glb.mjs';
import {coverage,pieceFor,readStage} from '../src/figure/stage.mjs';

test('all level layouts can be read as a Film stage set without any project or creator settings',async()=>{
  for(const genre of ['scroll','stealth','shooter']){
    const kind=levelKind(genre);
    for(const route of kind.options.route[1]){
      const data={...kind.initial,route,title:'Secret test title'};
      const {bytes,placement}=scenery({genre,data});
      const clean=await stageModel(bytes);
      assert.equal(clean.count,0);
      assert.ok(!bytes.includes(data.title));
      const plan=coverage(false);
      plan.piece={...pieceFor(randomUUID()),...placement};
      assert.deepEqual(readStage(plan,false).piece,plan.piece);
    }
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a saved level becomes a private set and the exact geometry and scene survive a new level version and restore',
  {skip:!browser,timeout:60000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-level-scene-'));
  let app,shutdown;
  t.after(async()=>{
    try{await app?.close();}
    finally{
      shutdown?.();
      await rm(tmp,{recursive:true,force:true,maxRetries:5});
    }
  });
  const dir=join(tmp,'home'),archive=join(tmp,'backup'),to=join(tmp,'second');
  await mkdir(dir);
  const storageDirectory=join(dir,'library'),libraryFiles=createLibraryFiles({storageDirectory});
  const dbPath=join(dir,'studio.sqlite');
  openStudio(dbPath).close();
  const prior=new DatabaseSync(dbPath);
  prior.exec('DROP TABLE level_scenery; PRAGMA user_version=196;');
  prior.close();
  const s=openStudio(dbPath),key=randomUUID();
  let closed=false;
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  shutdown=()=>{if(!closed){server.closeAllConnections();server.close();s.close();closed=true;}};
  const create=()=>s.createProject({title:'Private game',creator:'Studio',description:'Internal request',media:'game'});
  const p=create(),q=create();
  const path=origin+'/studio/projects/'+p+'/levels';
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});

  const page=await app.newPage({acceptDownloads:true,hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(17000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  const at=k=>page.locator('[data-lv-'+k+']');
  const stage=k=>page.locator('[data-fs-'+k+']');
  await page.goto(path+'?genre=shooter');
  await at('save').tap();
  await at('pin').waitFor();
  const link=page.url(),id=link.split('/').at(-1);
  const [download]=await Promise.all([page.waitForEvent('download'),at('glb').tap()]);
  const bytes=await readFile(await download.path());
  const post=(url,level=id,from=origin)=>page.request.post(url+'/set',{headers:{origin:from},form:{data:JSON.stringify({level})}});
  assert.equal((await post(link,id,'https://example.org')).status(),403);
  assert.equal((await post(link,randomUUID())).status(),400);
  assert.equal((await post(link.replace(p,q))).status(),404);
  assert.equal((await page.request.get(link.replace(p,q)+'/scenery.glb')).status(),404);
  await at('name').fill('Edited');assert.ok(await at('set').isHidden());
  await at('name').fill('New beacon course');
  await at('pin').tap();await at('stage').waitFor();
  const set=s.library.levelSets.source(p,id);
  assert.deepEqual(bytes,await readFile(join(storageDirectory,set.id)));
  assert.equal((await (await post(link)).json()).id,set.id);
  assert.equal(s.library.levelSets.pinned(p).length,1);
  assert.equal(s.library.levelSets.source(q,id),undefined);
  await at('stage').tap();
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await stage('missing').waitFor({state:'hidden'});
  assert.equal(await stage('model').inputValue(),set.id);
  assert.equal(new URL(await stage('level').getAttribute('href'),origin).href,link);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await stage('name').fill('Working scene');
  await stage('save').tap();
  await page.waitForURL(/\/actors\/.+\/stage\//u);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await stage('missing').waitFor({state:'hidden'});
  const url=page.url(),parts=url.split('/'),actor=parts.at(-3),scene=parts.at(-1);
  await stage('tab="model"').tap();
  await stage('level').tap();
  await page.waitForURL(link);
  await at('name').fill('Later version');await at('save').tap();
  await page.waitForURL(url=>!url.href.includes(id));
  await at('pin').waitFor();
  assert.ok(await at('stage').isHidden());
  await page.goto(url);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await stage('tab="model"').tap();
  await stage('missing').waitFor({state:'hidden'});
  assert.equal(await stage('model').inputValue(),set.id);
  assert.equal(new URL(await stage('level').getAttribute('href'),origin).href,link);
  const original=s.filmStage.open(p,actor,scene).plan.piece;
  assert.equal(original.version,set.id);
  const frame=await page.request.get(link+'/scenery.glb');
  assert.deepEqual(await frame.body(),bytes);
  assert.deepEqual(errors,[]);
  await page.close();
  shutdown();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.ok(studioSchemaVersion>=197);
    assert.deepEqual(copy.library.levelSets.source(p,id),set);
    assert.deepEqual(copy.filmStage.open(p,actor,scene).plan.piece,original);
    assert.deepEqual(await readFile(join(to,'library',set.id)),bytes);
  }finally{copy.close();}
});
