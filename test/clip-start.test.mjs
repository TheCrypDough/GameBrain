import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {clipRange} from '../src/bloodshot/follow-window.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';

const run=promisify(execFile);
const video=process.env.GAMEBRAIN_TEST_FFMPEG;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

async function fixture(t,native=false){
  const root=await mkdtemp(join(tmpdir(),'gb-direct-'));
  const scratchRoot=join(root,'clips'),sourceDirectory=join(root,'video');
  await mkdir(sourceDirectory);
  const libraryFiles=createLibraryFiles({sourceDirectory,storageDirectory:join(root,'library')});
  const workers=motionTools({libraryFiles,scratchRoot,...native&&previewSettings});
  const host=await studio(t,{libraryFiles,...workers});
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  const {p,store}=host;
  const filename='original-video.mp4';
  await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
    'testsrc2=size=198x352:rate=24:duration=7','-f','lavfi','-i','anoisesrc=color=pink:duration=7:seed=513',
    '-map','0:v:0','-map','1:a:0','-metadata','comment=Internal notes stay private','-c:v','libx264','-threads','1',
    '-c:a','aac','-shortest',join(sourceDirectory,filename)],{windowsHide:true,timeout:14000});
  const {assetId,versionId}=await libraryFiles.attach(filename,source=>store.library.save(null,{title:'Pier',label:'Evening'},source));
  store.library.pin(p,assetId,versionId);
  const base='/studio/projects/'+p+'/content/details';
  const fields={source:versionId,method:'hold',frame:'96',area:'300,500,20',rate:'24',sound:'silent',length:'3'};
  return {...host,root,scratchRoot,assetId,versionId,base,fields,path:base+'/new'};
}

test('a chosen moment stays inside the available picture',()=>{
  assert.equal(clipRange(1,24,24,1),null);
  assert.equal(clipRange(.001,0,24,1),null);
  assert.deepEqual(clipRange(3.5,82,24,2),{first:36,until:84,frames:48,fps:24,mark:82});
  assert.deepEqual(clipRange(3.5,1,30,6),{first:0,until:105,frames:105,fps:30,mark:1});
});

async function read(response){
  if(response.status!==200)assert.fail(response.status+' '+(await response.text()).slice(-410));
  return response.json();
}

test('a pinned video becomes an exact short choice through reviewed private material only',
  {skip:!video,timeout:49000},async t=>{
  const {store,p,other,path,fields,send,scratchRoot,versionId}=await fixture(t);
  assert.equal((await send(path,fields,false)).status,401);
  assert.equal((await send(path.replace(p,other),fields)).status,409);
  assert.equal((await send(path,{...fields,method:'follow'})).status,409);
  assert.equal((await send(path,{...fields,area:'0,1,--model'})).status,400);
  assert.equal((await send(path,{...fields,movie:'file'})).status,400);
  assert.equal((await send(path,{...fields,frame:'6000'})).status,400);
  const preview=await read(await send(path,fields));
  assert.deepEqual([preview.width,preview.height,preview.first,preview.frames],[198,352,60,72]);
  assert.ok(preview.points.every(c=>c.x===59&&c.y===176&&c.fixed));
  assert.ok(!Buffer.from(preview.movie,'base64').includes('Internal notes'));
  assert.ok(!Buffer.from(preview.movie,'base64').includes('mp4a'));
  const sound=await read(await send(path,{...fields,sound:'source',rate:'30'}));
  assert.ok(Buffer.from(sound.movie,'base64').includes('mp4a'));
  assert.equal(sound.frames,90);
  const keep=JSON.stringify({title:'Signal',proof:preview.proof,path:preview.points.map(()=>false),
    copy:{prompt:'Light the way',found:'Run',missed:'Wait'}});
  assert.equal((await send(path,{...fields,keep,sound:'source'})).status,409);
  assert.equal((await send(path,{...fields,keep,area:'600,500,20'})).status,409);
  // Rounding produces the same pixel, but this is no longer the reviewed selection.
  assert.equal((await send(path,{...fields,keep,area:'299,500,20'})).status,409);
  assert.equal(store.library.playable.list(p).length,0);
  const save=()=>send(path,{...fields,keep});
  const saved=await read(await save());
  assert.equal((await read(await save())).id,saved.id);
  const {row,media}=store.library.playable.source(p,saved.id);
  assert.equal(row.origin.id,versionId);
  assert.equal(row.origin.method,'hold');
  assert.notEqual(media.id,versionId);
  assert.equal(media.sha256,preview.digest);
  assert.equal(store.library.videoSources(p).length,2);
  store.library.unpin(p,versionId);
  assert.equal((await save()).status,409);
  assert.equal((await read(await send(saved.link+'/edit'))).digest,preview.digest);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('direct Bloodshot tracking and saving use the very same camera frame',
  {skip:!previewSettings.executable||!video,timeout:75000},async t=>{
  const {store,p,path,fields,send,scratchRoot}=await fixture(t,true);
  const request={...fields,method:'follow',area:'450,520,32',sound:'source',length:'2'};
  const data=await read(await send(path,request));
  assert.deepEqual([data.first,data.mark,data.fps,data.frames],[72,96,24,48]);
  assert.equal(data.points.length,48);
  const corrections=data.points.map((_,i)=>i===24?[90,177,'pin']:false);
  const keep=JSON.stringify({title:'The signal',proof:data.proof,path:corrections,copy:{prompt:'Call?',found:'They see us',missed:'No reply'}});
  const saved=await read(await send(path,{...request,keep}));
  const {row,track,path:kept}=store.library.playable.source(p,saved.id);
  assert.equal(row.origin.method,'follow');
  assert.deepEqual(kept[24],[90,177,'pin']);
  assert.equal(track.digest,data.digest);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('a phone starts with one pinned vertical clip and reaches the editor for both endings',
  {skip:!video||!chrome,timeout:59000},async t=>{
  const {chromium}=await import('playwright-core');
  const {store,p,origin,accessKey,base,path}=await fixture(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(13500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+base);
  await page.locator('[data-start-detail]').tap();
  await page.waitForURL(origin+path);
  const ask=k=>page.locator('[data-qs-'+k+']'),track=k=>page.locator('[data-dt-'+k+']');
  await ask('aim').waitFor();
  await fit();
  await ask('length').selectOption('2');
  await ask('time').evaluate(el=>{el.value='96';el.dispatchEvent(new Event('input'))});
  await page.waitForFunction(()=>document.querySelector('[data-qs-run]:enabled'));
  await ask('aim').tap({position:{x:56,y:130}});
  const pos=await ask('aim').getAttribute('aria-label');
  await ask('aim').press('Shift+ArrowRight');
  assert.notEqual(await ask('aim').getAttribute('aria-label'),pos);
  await ask('run').tap();
  await track('name').waitFor();
  assert.match(await track('here').innerText(),/f96 · Held here/);
  await fit();
  await page.locator('[data-qs-change] summary').tap();
  await ask('again').tap();
  await ask('run').tap();
  await track('name').fill('Look again');
  await track('found').fill('He sees a light');
  await track('missed').fill('He misses the ferry');
  const seek=async(locator,frame)=>locator.evaluate((el,i)=>{el.value=String(i);el.dispatchEvent(new Event('input'))},frame);
  await seek(track('frame'),12);
  await track('start').tap();
  await seek(track('frame'),35);
  await track('end').tap();
  assert.match(await track('duration').textContent(),/f84–107 · 1\.00 s available/);
  await track('whole').tap();
  assert.match(await track('duration').textContent(),/2\.00 s available/);
  await track('undo').tap();
  await seek(track('frame'),11);
  assert.match(await track('here').textContent(),/Outside the choice/);
  assert.ok(await track('x').isDisabled());
  assert.ok(await track('gap').isDisabled());
  await fit();
  await track('try').tap();
  await page.waitForFunction(()=>document.querySelector('[data-dot-movie]').readyState>=2);
  assert.ok(await page.locator('[data-dot-target]').isHidden());
  await seek(page.locator('[data-dot-time]'),12);
  await page.locator('[data-dot-target]').tap();
  assert.equal(await page.locator('[data-dot-notice]').textContent(),'He sees a light');
  await track('keep').tap();
  await track('film').waitFor();
  const [saved]=store.library.playable.list(p);
  assert.equal(saved.title,'Look again');
  const read=store.library.playable.source(p,saved.id);
  assert.deepEqual(read.span,[12,35]);
  assert.equal(read.path[11],null);
  assert.equal(read.positions[11],false);
  await track('link').tap();
  await track('name').waitFor();
  assert.match(await track('duration').textContent(),/f84–107 · 1\.00 s/);
  await track('whole').tap();
  await track('keep').tap();
  await track('film').waitFor();
  const [latest]=store.library.playable.list(p);
  assert.equal(latest.version,2);
  assert.equal(store.library.playable.source(p,latest.id).path[11],false);
  assert.equal(store.library.playable.source(p,saved.id).path[11],null);
  await track('film').tap();
  await page.waitForURL(origin+base.replace(/details$/u,'scenes')+'?detail='+latest.id);
  assert.equal(await page.locator('h1').textContent(),'Film both endings');
  await fit();
  assert.deepEqual(errors,[]);
});
