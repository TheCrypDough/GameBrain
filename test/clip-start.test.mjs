import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {compose} from '../src/bloodshot/reframe.mjs';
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
    '-map','0:v:0','-map','1:a:0','-metadata','comment=Internal notes stay private',
    '-metadata:s:v','handler_name=Internal notes on picture','-metadata:s:a','handler_name=Internal notes on sound','-c:v','libx264','-threads','1',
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
  assert.ok(!Buffer.from(sound.movie,'base64').includes('Internal notes'));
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
  await page.goto(origin+base+'/'+saved.id);
  await page.locator('[data-dt-reframe]').tap();
  await page.locator('[data-rf-make]').waitFor();
  assert.match(await track('count').textContent(),/48 of 48 positions/);
  await page.locator('[data-rf-ratio]').selectOption('wide');
  await page.locator('[data-rf-make]').tap();
  await page.locator('[data-rf-ready]').waitFor();
  assert.match(await page.locator('[data-rf-spec]').textContent(),/192 × 108 · 48 frames · 24 fps · Silent/);
  await page.locator('[data-rf-name]').fill('The long way home');
  await page.locator('[data-rf-keep]').tap();
  await page.locator('[data-rf-version]').waitFor();
  const [framing]=store.library.reframes.list(p);
  assert.equal(framing.title,'The long way home');
  assert.equal(framing.version_id,read.media.id);
  assert.equal(store.library.videoSources(p).length,2);
  await page.locator('[data-rf-version]').tap();
  await page.locator('[data-rf-keep]').waitFor();
  assert.equal(await page.locator('[data-rf-ratio]').inputValue(),'wide');
  assert.equal(store.library.playable.list(p).length,1);
  assert.deepEqual(store.library.playable.source(p,saved.id).span,[12,35]);
  await fit();
  assert.deepEqual(errors,[]);
});

test('a moving camera preserves the preview pixels per frame, pins one clean MP4 and reuses a saved path',
  {skip:!video,timeout:78000},async t=>{
  const {store,p,other,fields,path,base,send,root,scratchRoot,versionId}=await fixture(t);
  const page=base.replace(/details$/u,'reframe');
  const input={...fields,rate:'30',frame:'89',length:'6',sound:'source'};
  const preview=await read(await send(page,input));
  const positions=preview.points.map((_,i)=>[99,99+2*(i%78),'pin']);
  const options={proof:preview.proof,ratio:'square',zoom:100,anchor:4,camera:'exact',path:positions,sound:'silent'};
  const render=extra=>({...input,render:JSON.stringify({...options,...extra})});
  assert.equal((await send(page,render(),false)).status,401);
  assert.equal((await send(page.replace(p,other),render())).status,409);
  assert.equal((await send(page,render({proof:'stale'}))).status,409);
  assert.equal((await send(page,render({ratio:'wide,fps=1'}))).status,400);
  assert.equal((await send(page,render({path:positions.map(()=>null)}))).status,400);
  assert.equal((await send(page,render({path:[[1,2,'pin']]}))).status,400);
  const square=await read(await send(page,render()));
  assert.deepEqual([square.width,square.height,square.frames,square.fps,square.sound],[198,198,180,30,false]);
  assert.equal(store.library.videoSources(p).length,1);
  assert.ok(!Buffer.from(square.movie,'base64').includes('mp4a'));
  async function decode(movie,name){
    const filename=join(root,name+'.mp4');
    await writeFile(filename,Buffer.from(movie,'base64'));
    const {stdout}=await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error','-threads','1','-i',filename,
      '-an','-f','rawvideo','-pix_fmt','yuv420p','-threads','1','-'],{encoding:'buffer',windowsHide:true,maxBuffer:24*1024*1024,timeout:15000});
    return stdout;
  }
  const before=await decode(preview.movie,'original'),after=await decode(square.movie,'result');
  const stride=198*352*1.5,crop=198*198*1.5;
  assert.equal(before.length,stride*180);
  assert.equal(after.length,crop*180);
  for(let i=0;i<180;i++){
    const top=positions[i][1]-99;
    let error=0;
    for(let k=0;k<198*198;k+=7)error+=Math.abs(before[i*stride+top*198+k]-after[i*crop+k]);
    assert.ok(error*7/(198*198)<4,'Crop position at frame '+i);
  }
  const pin={title:'Harbor close-up',pin:square.proof};
  assert.equal((await send(page,render({...pin,sound:'source'}))).status,409);
  assert.equal((await send(page,render({...pin,camera:'locked'}))).status,409);
  const first=await read(await send(page,render(pin)));
  assert.equal((await read(await send(page,render(pin)))).link,first.link);
  assert.equal(store.library.videoSources(p).length,2);
  const keep=JSON.stringify({proof:preview.proof,title:'One position',span:[2,4],path:positions,
    copy:{prompt:'Look closely',found:'Spotted',missed:'Unseen'}});
  const saved=await read(await send(path,{...input,keep}));
  const fromSaved=saved.link+'/reframe';
  const {row,media}=store.library.playable.source(p,saved.id);
  assert.equal(row.origin.id,versionId);
  store.library.unpin(p,versionId);
  const clean=await read(await send(fromSaved,{render:JSON.stringify({...options,sound:'source'})}));
  assert.equal(clean.sound,true);
  assert.ok(Buffer.from(clean.movie,'base64').includes('mp4a'));
  assert.ok(!Buffer.from(clean.movie,'base64').includes('Internal notes'));
  assert.deepEqual(store.library.playable.source(p,saved.id).span,[2,4]);
  store.library.unpin(p,media.id);
  assert.equal((await send(fromSaved,{render:JSON.stringify(options)})).status,409);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('the camera eases between pins only, keeps edges even and reports a lost subject',()=>{
  const data={frames:5,fps:24,width:720,height:360,first:18,mark:19};
  const points=[{x:180,y:180,source:'pin'},{x:720-1,y:170,confidence:.99},null,
    {x:0,y:0,source:'bridge'},{x:540,y:180,source:'pin'}];
  const options={ratio:'square',zoom:100,anchor:4,camera:'keys'};
  const plan=compose(data,points,options);
  assert.deepEqual(plan.moves,[[0,0],[56,0],[180,0],[304,0],[360,0]]);
  assert.equal(plan.firstOutside,1);
  assert.equal(plan.outside,2);
  assert.equal(plan.missing,1);
  assert.equal(compose(data,points.map(()=>null),options),undefined);
  const lock=compose(data,points,{...options,camera:'locked'});
  assert.deepEqual(lock.moves,Array(5).fill([360,0]));
  assert.equal(lock.outside,2);
  assert.equal(lock.missing,1);
  for(const ratio of ['wide','square','portrait','classic','vertical','scope']){
    for(let anchor=0;anchor<9;anchor++){
      const p=compose(data,points,{...options,ratio,anchor,zoom:150,camera:'steady'});
      assert.ok(p.moves.every(([x,y])=>!(x%2||y%2||x<0||y<0||x+p.width>720||y+p.height>360)));
      assert.ok(!(p.width%2||p.height%2));
    }
  }
});

test('a filmmaker can direct the full shot on a phone, preview, change and pin a clean crop',
  {skip:!video||!chrome,timeout:68000},async t=>{
  const {origin,accessKey,base,store,p}=await fixture(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const tab=await browser.newPage({viewport:{width:320,height:776},isMobile:true,hasTouch:true});
  tab.setDefaultTimeout(14500);
  const errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))});
  const fit=async()=>assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const get=k=>tab.locator('[data-rf-'+k+']'),ui=k=>tab.locator('[data-dt-'+k+']');
  await tab.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await tab.goto(origin+base.replace(/\/details$/u,''));
  await tab.getByRole('link',{name:'Reframe a shot',exact:true}).tap();
  await tab.waitForURL(origin+base.replace(/details$/u,'reframe'));
  await tab.locator('[data-qs-length]').selectOption('1');
  await tab.locator('[data-qs-run]').tap();
  await get('make').waitFor();
  await get('ratio').selectOption('square');
  await get('camera').selectOption('keys');
  await fit();
  assert.ok(await get('make').isDisabled());
  await get('mark').tap();
  await ui('frame').press('End');
  await get('mark').tap();
  await get('back').tap();
  assert.match(await ui('here').innerText(),/f0 · Camera pin/);
  await get('forward').tap();
  assert.match(await ui('here').innerText(),/f23 · Camera pin/);
  await get('mark').tap();
  assert.match(await ui('count').innerText(),/1 camera pin$/);
  await tab.locator('.rf-correct summary').tap();
  await ui('undo').tap();
  assert.match(await ui('count').innerText(),/2 camera pins$/);
  await fit();
  await get('make').tap();
  await get('file').waitFor();
  assert.ok(await get('sound').isDisabled());
  assert.match(await get('spec').innerText(),/198 × 198 · 24 frames · 24 fps · Silent/);
  await get('zoom').selectOption('150');
  assert.ok(await get('file').isHidden());
  await get('make').tap();
  await get('file').waitFor();
  assert.match(await get('spec').innerText(),/132 × 132/);
  await get('name').fill('Follow the ferry');
  await get('save').tap();
  await get('link').waitFor();
  await fit();
  assert.equal(store.library.videoSources(p).length,2);
  assert.equal(store.library.playable.list(p).length,0);
  const cleanLink=await get('link').getAttribute('href');
  await get('keep').tap();
  await get('version').waitFor();
  const a=await get('version').getAttribute('href');
  assert.ok(a.includes('/content/reframe/'));
  await get('version').tap();
  await tab.waitForURL(origin+a);
  await get('keep').waitFor();
  assert.equal(await get('name').inputValue(),'Follow the ferry');
  assert.equal(await get('camera').inputValue(),'keys');
  assert.equal(await get('zoom').inputValue(),'150');
  assert.match(await ui('count').innerText(),/2 camera pins/);
  await get('ratio').selectOption('wide');
  await get('keep').tap();
  await get('version').waitFor();
  const b=await get('version').getAttribute('href');
  assert.notEqual(b,a);
  await get('version').tap();
  await tab.waitForURL(origin+b);
  await get('keep').waitFor();
  assert.equal(await get('ratio').inputValue(),'wide');
  await tab.locator('[data-rf-shelf] summary').tap();
  await tab.locator('[data-rf-card]').tap();
  await tab.waitForURL(origin+a);
  await get('keep').waitFor();
  assert.equal(await get('ratio').inputValue(),'square');
  await get('ratio').selectOption('portrait');
  await get('keep').tap();
  await get('version').waitFor();
  assert.match(await get('version').textContent(),/v3/);
  await get('make').tap();
  await get('ready').waitFor();
  assert.match(await get('spec').textContent(),/128 × 160/);
  await tab.goto(origin+base.replace(/details$/u,'reframe'));
  await tab.locator('[data-rf-shelf] summary').tap();
  assert.equal(await tab.locator('[data-rf-card]').count(),1);
  await fit();
  assert.equal(store.library.videoSources(p).length,3);
  await tab.goto(origin+cleanLink);
  await tab.getByRole('heading',{name:'Follow the ferry'}).first().waitFor();
  assert.deepEqual(errors,[]);
});
