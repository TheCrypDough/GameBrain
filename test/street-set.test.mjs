import { test } from 'node:test';
import assert from 'node:assert/strict';
import { example, street, layout, road, floorAt, blocks, checkStreet, changes, startWalk, moveWalk,
  camera, shots, lanes } from '../src/street/plan.mjs';

test('a seeded spline moves lots and directs a camera, while the tower keeps its position', () => {
  const original = layout(street(example));
  assert.deepEqual(original, layout(street(example)));
  assert.equal(original.lots.length, 14);
  assert.equal(new Set(original.lots.map(lot => lot.id)).size, 14);
  const moved = layout(street({ ...example, middle: -example.middle }));
  const difference = changes(original, moved);
  assert.ok(difference.moved.length > 0 && difference.moved.length < 14);
  assert.deepEqual(original.tower, moved.tower);
  assert.ok(difference.locked);
  assert.notEqual(road(original, 32), road(moved, 32));
  assert.deepEqual(original.lots.map(lot => [lot.id,lot.floors,lot.paint]), moved.lots.map(lot => [lot.id,lot.floors,lot.paint]));
  assert.notDeepEqual(original.lots.map(lot => lot.paint), layout({ ...example, seed: 80913 }).lots.map(lot => lot.paint));
  assert.notDeepEqual(camera(original, 130), camera(moved, 130));
  assert.deepEqual(shots.map(shot => shot.start), [0,72,156,228]);
  assert.equal(shots.at(-1).end, 288);
  assert.ok(floorAt(original, 64) > 1);
  const flat = layout({ ...example, rise: 0 });
  assert.equal(floorAt(flat, 64), 0);
  assert.equal(floorAt(original, 0), 0);
  assert.deepEqual(lanes.map(d => road(original,d)), [0,example.first,example.middle,example.last,0]);
});

test('extreme bends keep the whole cartway passable, with reachable signals, blocked walls and clear film positions', () => {
  for (const first of [-6,6]) for (const middle of [-6,6]) for (const last of [-6,6]) {
    for (const width of [5,10]) for (const rise of [0,5]) {
      const set = layout({ ...example, first, middle, last, width, rise });
      const report = checkStreet(set);
      assert.equal(report.clear, true, JSON.stringify(report));
      assert.equal(report.arrived, true);
      assert.equal(report.solids, 14);
      assert.equal(report.lit, 3);
      assert.equal(report.shots, 288);
      assert.ok(report.steps >= 640);
      for (const lot of set.lots) assert.equal(blocks(set,lot.x,lot.d),true);
      for (let z = 0; z <= 640; z++) {
        const d = z / 10, center = road(set,d);
        assert.ok(!blocks(set,center+width/2,d) && !blocks(set,center-width/2,d));
      }
    }
  }
  const broken = layout(example);
  broken.lots[0].x = road(broken,broken.lots[0].d);
  assert.equal(checkStreet(broken).clear,false);
});

test('walking is bounded, pauses on bad input, collects only close stars and stops at the beacon', () => {
  const set = layout(example), walk = startWalk();
  moveWalk(set,walk,1,1,0);
  assert.deepEqual(walk,startWalk());
  moveWalk(set,walk,1,0,200);
  assert.ok(walk.d <= 0.55);
  for (let i=0;i<1800;i++) moveWalk(set,walk,1,0,1/60);
  assert.equal(walk.lit.length,0);
  assert.ok(walk.d<=66);
  for (let i=0;i<1800;i++) moveWalk(set,walk,-1,1,1/60);
  assert.ok(!blocks(set,walk.x,walk.d));
  for (const patch of [{seed:-1},{seed:0.5},{middle:6.1},{time:'studio'},{width:1},{last:NaN},{rise:6},{pack:'external'}]) {
    assert.throws(() => street({ ...example,...patch }));
  }
});

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemble } from '../src/street/kit.mjs';
import { atlasSize, trimSheet } from '../src/street/mesh.mjs';
import { packageStreet } from '../src/street/pack.mjs';
import { sampleRate,score } from '../src/street/sound.mjs';

test('the same texture bands cover all storefronts with bounded UVs, valid normals and indexed faces', () => {
  assert.equal(trimSheet().length, atlasSize*atlasSize*4);
  const set=layout(example);
  const {items}=assemble(set);
  let faces=0;
  assert.equal(new Set(items.map(o=>o.name)).size,items.length);
  for(const item of items){
    const {indices,pos,normal,color,uv}=item;
    const span=pos.length/3;
    assert.equal(pos.length,normal.length);
    assert.equal(pos.length,color.length);
    assert.equal(uv.length,2*span);
    assert.ok(pos.every(Number.isFinite));
    assert.ok(indices.every(i=>i<span));
    assert.equal(indices.length%3,0);
    for(let i=0;i<indices.length;i+=3) {
      const a=indices[i], b=indices[i+1], c=indices[i+2];
      const v=uv[a*2+1];
      assert.ok(v>0 && v<1 && Math.floor(v*8)===Math.floor(uv[b*2+1]*8) && Math.floor(v*8)===Math.floor(uv[c*2+1]*8));
      assert.ok(Math.abs(Math.hypot(normal[a*3],normal[a*3+1],normal[a*3+2])-1)<.00001);
      const x=pos[b*3]-pos[a*3],y=pos[b*3+1]-pos[a*3+1],z=pos[b*3+2]-pos[a*3+2];
      const u=pos[c*3]-pos[a*3],v2=pos[c*3+1]-pos[a*3+1],w=pos[c*3+2]-pos[a*3+2];
      assert.ok(Math.hypot(y*w-z*v2,z*u-x*w,x*v2-y*u)>1e-7, 'triangle '+i+' in '+item.name);
      faces++;
    }
  }
  assert.ok(faces>40000&&faces<100000);
  for(const lot of set.lots) {
    const shell=items.find(o=>o.kind==='mass'&&o.region===lot.id);
    assert.ok(shell);
    const xs=shell.pos.filter((_,i)=>i%3===0);
    assert.ok(Math.abs((Math.min(...xs)+Math.max(...xs))/2-lot.x)<.001);
  }
});

test('the 12-second music cue is repeatable, audible in each shot and fades to silence', () => {
  const music=score();
  assert.equal(music.length,12*sampleRate);
  assert.deepEqual(music,score());
  for(const {start,end} of shots) {
    const part=music.subarray(start*2000,end*2000);
    assert.ok(part.some(x=>x>4000));
    assert.ok(part.every(x=>Math.abs(x)<31200));
  }
  assert.equal(music[0],0);
  assert.ok(Math.abs(music.at(-1))<20);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a standalone street plays through to the beacon with keyboard and touch, toggles a map and seeks the score',
  {skip:!chrome,timeout:70000},async t=>{
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    await packageStreet({...example,name:'Harbor </h1><script>throw 0</script>'},{snapshot:async dir=>{
      const path=join(dir,'index.html');
      const html=await readFile(path,'utf8');
      assert.ok(!html.includes('Harbor </h1>'));
      const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(8000);
      const by=key=>page.locator('[data-'+key+']');
      const problems=[];
      page.on('pageerror',e=>problems.push(e.message));
      page.on('request',req=>{if(!req.url().startsWith('file:'))problems.push(req.url().slice(0,60));});
      await page.goto(pathToFileURL(path).href);
      await page.waitForFunction(()=>document.querySelector('[data-stats]').textContent.includes('drawn triangles'));
      assert.match(await page.title(),/<script>/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const step=page.locator('[data-walk=left]');
      await step.tap();
      await page.waitForFunction(()=>document.querySelector('[data-world]').width>100);
      await by('use-plan').tap();
      await by('turn').tap();
      await page.waitForFunction(()=>document.querySelector('[data-plan]').dataset.orientation==='yes');
      assert.equal(await by('turn').innerText(),'North right');
      const hud=await by('hud').boundingBox(),plan=await by('plan').boundingBox();
      assert.ok(hud.y+hud.height<=plan.y);
      const waitFor=label=>page.waitForFunction(goal=>document.querySelector('[data-hint]').textContent.includes(goal),label);
      const press=async (dir,done)=>{
        await page.keyboard.down('Arrow'+dir);
        await done();
        await page.keyboard.up('Arrow'+dir);
      };
      const center=()=>page.waitForFunction(()=>!/(Left|Right)/u.test(document.querySelector('[data-hint]').textContent));
      await by('viewport').focus();
      for(const [idx,side] of ['Left','Right','Left'].entries()){
        if(idx===1) {
          await by('turn').tap();
          await page.waitForFunction(()=>document.querySelector('[data-plan]').dataset.orientation==='no');
          await by('viewport').focus();
        }
        await waitFor(side);
        await press(side,center);
        await press('Up',()=>page.waitForFunction(n=>document.querySelector('[data-count]').textContent.startsWith(n+' /'),idx+1));
      }
      await press('Right',center);
      await press('Up',()=>by('curtain').waitFor());
      await by('again').tap();
      assert.equal(await by('count').innerText(),'0 / 3 stars');
      await by('sound').tap();
      await by('view=film').tap();
      await page.waitForFunction(()=>Number(document.querySelector('[data-frame]').value)>7);
      await by('jump="228"').tap();
      assert.equal(await by('frame').inputValue(),'228');
      const [image]=await Promise.all([page.waitForEvent('download'),(async()=>{
        await page.locator('.ll-options summary').tap();
        await by('still').tap();
      })()]);
      assert.equal(image.suggestedFilename(),'street-film-229.png');
      assert.ok((await readFile(await image.path())).length>3000);
      assert.deepEqual(problems,[]);
      const fallback=await browser.newPage();
      await fallback.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(id,...args){return id.startsWith('webgl')?null:original.call(this,id,...args);};
      });
      await fallback.goto(pathToFileURL(path).href);
      await fallback.locator('[data-plan]').waitFor();
      assert.ok(await fallback.locator('[data-view=film]').isDisabled());
      await fallback.locator('[data-viewport]').focus();
      await fallback.keyboard.down('ArrowUp');
      await fallback.waitForFunction(()=>!document.querySelector('[data-hint]').textContent.includes('13 m'));
      await fallback.keyboard.up('ArrowUp');
    }},()=>{});
  });

import { openStudio } from '../src/studio-store.mjs';
import { randomUUID } from 'node:crypto';
import { studioWorkReview } from '../src/creative-review.mjs';

const project={title:'A private story',creator:'Studio',description:'Meet at the tower.',media:'game'};
const input=(extra={},start=null)=>({ ...example, id:randomUUID(), from:start?.id??'', parent:start?.id??'', ...extra });

test('a street keeps its version and earlier layout, checks crew scope and holds a private release',t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const p=store.createProject(project),q=store.createProject({...project,media:'film'}), s=store.streets;
  assert.deepEqual(s.list(p),[]);
  const fields=input({name:'Private scene name'});
  const a=s.save(p,fields);
  assert.equal(a.id,s.save(p,fields).id);
  assert.throws(()=>s.save(p,{...fields,seed:'1'}));
  assert.throws(()=>s.save(q,{...fields}));
  assert.throws(()=>s.open(q,a.id));
  assert.throws(()=>s.save(q,input({from:a.id})));
  assert.throws(()=>s.save(p,input()));
  assert.throws(()=>s.save(p,input({seed:'3.14159'},a)));
  const b=s.save(p,input({middle:1},a));
  assert.equal(b.version,2);
  assert.equal(s.open(p,a.id).config.middle,-3);
  assert.ok(b.delta.moved.length>1&&b.delta.locked);
  assert.notEqual(a.digest,b.digest);
  assert.throws(()=>s.save(p,input({first:6},a)));
  const returned=s.save(p,input({from:a.id,seed:1},b));
  assert.equal(returned.from,a.id);
  assert.equal(returned.version,3);
  assert.equal(s.open(p,b.id).current,false);
  const response=studioWorkReview(store,p,'street.'+b.id);
  assert.equal(response.crew.length,4);
  assert.ok(response.crew.includes('level-designer'));
  assert.doesNotMatch(response.question,/private scene|Lantern Lane|A private|Meet at/iu);
  assert.throws(()=>studioWorkReview(store,q,'street.'+b.id));
  const film=s.save(q,input());
  assert.throws(()=>s.build(q,film.id,film.digest,{}),/game/i);
  assert.throws(()=>s.build(p,b.id,'other',{}),/version/i);
  assert.equal(store.catalog().length,0);
  assert.equal(store.missions.list(p,3).length,0);
});

import { once } from 'node:events';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createSheetWorker } from '../src/frames/render.mjs';

async function studio(t,executable){
  const dir=await mkdtemp(join(tmpdir(),'gb-street-test-'));
  const store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'web-builds')});
  const scratchRoot=join(dir,'work');
  const sheetWorker=createSheetWorker({libraryFiles,scratchRoot,encode:false});
  const accessKey=randomUUID();
  const streetExporter=executable&&createStreetExporter({libraryFiles,executable,scratchRoot});
  const server=createStudioServer({store,accessKey,runner:{},libraryFiles,webBuilds,sheetWorker,streetExporter,
    environmentScratchRoot:scratchRoot,missionDispatch:false,tour:true}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const closing=once(server,'close');
    server.close();server.closeAllConnections();await closing;
    store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const send=(path,fields,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie},
    ...(fields!==undefined&&{method:'POST',body:new URLSearchParams(fields)})});
  const signed=await send('/studio/sign-in',{key:accessKey});
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  return {store,accessKey,origin,send,cookie,dir,libraryFiles};
}

test('streets require the project, exact recipe, origin, sign-in and explicit consent',async t=>{
  const {store,send,cookie}=await studio(t);
  const p=store.createProject(project),q=store.createProject({...project,media:'film'});
  const root='/studio/projects/'+p+'/street',other='/studio/projects/'+q+'/street';
  const fields=input({name:'The secret <title> & stars'});
  const path=root+'/'+fields.id;
  const post=(url,body)=>send(url,body,cookie);
  assert.equal((await send(root,fields)).status,401);
  assert.equal((await send(root,fields,cookie,'https://unrelated.invalid')).status,403);
  assert.equal((await post(root,{...fields,unknown:'flight'})).status,400);
  assert.equal((await post(root,fields)).headers.get('location'),path);
  assert.equal((await post(root,fields)).headers.get('location'),path);
  assert.equal((await post(root,input())).status,409);
  assert.notEqual((await send(path+'/layout')).status,200);
  assert.equal((await post(other+'/'+fields.id+'/layout')).status,404);
  const layoutFile=await post(path+'/layout');
  assert.match(layoutFile.headers.get('content-disposition'),/attachment/u);
  assert.match(layoutFile.headers.get('cache-control'),/no-store/u);
  const manifest=await layoutFile.json();
  assert.deepEqual(manifest.settings,street(fields));
  assert.equal(manifest.film.frames.length,288);
  assert.equal(manifest.road.length,129);
  assert.doesNotMatch(JSON.stringify(manifest),/A private story|Meet at the tower/u);
  assert.ok(!JSON.stringify(manifest).includes(p));
  const {digest}=store.streets.open(p,fields.id);
  assert.equal((await post(path+'/build',{digest})).status,400);
  assert.equal((await post(path+'/build',{confirm:'yes',digest:'bad'})).status,409);
  const film=store.streets.save(q,input());
  assert.doesNotMatch(await(await post(other)).text(),/Build playable version/u);
  assert.equal((await post(other+'/'+film.id+'/build',{confirm:'yes',digest:film.digest})).status,409);
  const build=await post(path+'/build',{confirm:'yes',digest});
  assert.equal(build.status,303,build.status===303?'':(await build.text()).slice(-450));
  assert.equal((await post(path+'/build',{confirm:'yes',digest})).headers.get('location'),build.headers.get('location'));
  assert.equal(store.latestRevision(p).id,build.headers.get('location').split('/').at(-2));
  assert.equal(store.catalog().length,0);
});

test('the tour goes from a new street and a draggable bend to a four-person brief, playable copy and review',
  {skip:!chrome,timeout:65000},async t=>{
    const {store,accessKey,origin}=await studio(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(9000);
    const by=key=>page.locator('[data-'+key+']');
    const click=async label=>page.getByText(label,{exact:true}).tap();
    const path=()=>new URL(page.url()).pathname;
    const problems=[];
    page.on('pageerror',e=>problems.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin},maxRedirects:0});
    await page.goto(origin+'/studio');
    await click('Explore Lantern Lane');
    await page.waitForFunction(()=>document.querySelector('[data-stats]')?.textContent.includes('drawn triangles'));
    const root=path(),p=root.split('/')[3];
    assert.match(root,/\/street$/u);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[name=name]').fill('My private location');
    await click('Save street');
    await by('survey').waitFor();
    const original=path();
    const response=await page.request.get(origin+original+'/layout');
    const json=await response.body();
    assert.ok(json.length<300000);
    await click('Edit a copy');
    await page.waitForFunction(()=>document.querySelector('[data-layout-edit]')&&document.querySelector('[data-stats]')?.textContent.includes('drawn triangles'));
    await by('map-view').tap();
    await page.waitForFunction(()=>document.querySelector('[data-plan]')?.dataset.orientation==='yes');
    const box=await by('plan').boundingBox();
    const y=box.y+box.height*(1-36/79);
    await page.mouse.move(box.x+box.width*19/44,y);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*26/44,y,{steps:6});
    await page.mouse.up();
    const bend=page.locator('[name=middle]');
    assert.equal(await bend.inputValue(),'4');
    assert.doesNotMatch(await by('moved').innerText(),/^0 of/u);
    await by('recipe').setInputFiles({name:'street.json',mimeType:'application/json',buffer:json});
    await page.waitForFunction(()=>document.querySelector('[data-import-result]').textContent.includes('Loaded'));
    assert.equal(await bend.inputValue(),'-3');
    await bend.focus();
    await page.keyboard.press('ArrowRight');
    await page.locator('[name=time]').selectOption('blue');
    await click('Save street');
    await by('compare').waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-stats]')?.textContent.includes('drawn triangles'));
    const edited=path(),take=edited.split('/').at(-1);
    assert.notEqual(edited,original);
    assert.equal(store.streets.open(p,take).config.middle,-2);
    assert.equal(store.streets.open(p,take).config.time,'blue');
    await by('view=map').tap();
    await by('compare').uncheck();
    await click('Ask the street team');
    await by('reference-crew').tap();
    const question=await page.locator('#lc-text').inputValue();
    assert.match(question,/Level Designer/u);
    assert.match(question,/Performance QA Specialist/u);
    assert.doesNotMatch(question,/My private location/u);
    await page.goto(origin+edited);
    await by('make-copy').locator('input[name=confirm]').check();
    assert.equal(await by('keep-kit').locator('input[name=confirm]').isChecked(),false);
    await click('Build playable version');
    await page.waitForURL(/\/revisions\/[^/]+\/play$/u);
    const play=path();
    const game=page.frameLocator('iframe').first();
    await game.locator('[data-stats]').filter({hasText:'drawn triangles'}).waitFor({state:'attached'});
    await game.locator('[data-view=walk]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(550); // Allow the embedded player to settle before the first touch.
    await game.locator('[data-view=walk]').tap();
    await game.locator('[data-count]').waitFor();
    const file=await page.request.get(origin+play+'/export?format=html');
    assert.equal(file.status(),200);
    assert.match(await file.text(),/data-lane/u);
    await page.goto(origin+edited);
    await click('Review the game');
    assert.equal(await page.locator('.rr-start [name=source]').inputValue(),'web-'+play.split('/').at(-2));
    await page.goto(origin+edited);
    await click('Footage and trailers');
    await page.waitForURL(/\/gameplay$/u);
    assert.match(await page.title(),/Gameplay footage/u);
    assert.deepEqual(problems,[]);
    assert.equal(store.catalog().length,0);
  });

import { createStreetExporter } from '../src/street/export.mjs';
import { readdir,writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import yauzl from 'yauzl';

test('only a reviewed street in this Studio can pin engine files, download verified originals and make a Blender copy',async t=>{
  const native=process.env.GAMEBRAIN_TEST_BLENDER;
  const {store,send,cookie,dir}=await studio(t,native);
  const p=store.createProject({...project,media:'film'}),q=store.createProject(project);
  const f=store.streets.save(p,input({name:'A lamp <&> "edition"'}));
  const root='/studio/projects/'+p+'/street/'+f.id;
  const post=(action,body)=>send(root+action,body,cookie);
  const accept={confirm:'yes',digest:f.digest};
  assert.equal((await post('/kit.zip')).status,409);
  assert.equal((await post('/kit')).status,405);
  assert.equal((await post('/blender',accept)).status,409);
  assert.equal((await post('/kit',{digest:f.digest})).status,400);
  assert.equal((await post('/kit',{...accept,digest:'changed'})).status,409);
  assert.equal((await send(root+'/kit',accept)).status,401);
  assert.equal((await send(root+'/kit',accept,cookie,'https://other.invalid')).status,403);
  const result=await post('/kit',accept);
  assert.equal(result.status,303,result.status===303?'':(await result.text()).slice(-437));
  assert.equal(result.headers.get('location'),root+'#engine');
  const read=()=>store.library.street.open(p,f.id,f.digest);
  const files=read();
  assert.equal(files.length,4);
  assert.ok(files.every(row=>row.pinned===1));
  assert.equal((await post('/kit',accept)).status,303);
  assert.deepEqual(read(),files);
  assert.equal((await send(root.replace(p,q)+'/kit.zip',undefined,cookie)).status,404);
  assert.notEqual((await send(root+'/kit.zip')).status,200);
  const page=await(await post('')).text();
  assert.match(page,/Download engine kit/u);
  assert.ok(!page.includes(f.config.name));
  assert.equal(page.includes('Create Blender scene'),!!native);
  if(native){
    const made=await post('/blender',accept);
    assert.equal(made.status,303,made.status===303?'':(await made.text()).slice(-427));
    assert.deepEqual(await readdir(join(dir,'work')),[]);
    const scene=read().find(x=>x.role==='blender');
    assert.match(scene.tool,/^Blender \d/u);
    assert.equal((await post('/blender',accept)).status,303);
    assert.equal(read().length,5);
    assert.match(await(await post('')).text(),/Download Blender scene/u);
  } else assert.equal((await post('/blender',accept)).status,409);
  const response=await post('/kit.zip');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const names=[];
  try {
    for await(const entry of zip.eachEntry()){
      names.push(entry.fileName);
      const parts=await promisify(zip.openReadStream.bind(zip))(entry);
      const chunks=[];
      for await(const part of parts)chunks.push(part);
      const file=Buffer.concat(chunks);
      const original=files.find(r=>r.filename===entry.fileName);
      if(original)assert.equal(createHash('sha256').update(file).digest('hex'),original.sha256);
      else assert.ok(!file.includes(Buffer.from(f.config.name)));
      if(entry.fileName==='street.json')assert.equal(JSON.parse(file).settings.name,f.config.name);
    }
  }finally {zip.close();}
  assert.deepEqual(names.sort(),['README.md','music.wav','project.godot','street.gd','street.glb','street.json','street.tscn','trims.png']);
  const model=files.find(r=>r.role==='model');
  await writeFile(join(dir,'library',model.id),Buffer.alloc(model.size));
  assert.equal((await post('/kit.zip')).status,409);
  assert.equal((await post('/kit',accept)).status,409);
  assert.equal((await post('/blender',accept)).status,409);
  assert.equal(store.catalog().length,0);
});

test('an interrupted stage or a competing save cannot leave a partial kit in Library',async t=>{
  const {store,dir,libraryFiles}=await studio(t);
  const p=store.createProject(project);
  const {id,digest}=store.streets.save(p,input());
  const api=createStreetExporter({libraryFiles});
  const request={store,p,id,digest,scene:false};
  let n=0;
  const task=api.keep({...request,check(){if(++n===3)throw Error('signed out')}});
  await assert.rejects(api.keep({...request,check(){}}),/Another street/u);
  await assert.rejects(task,/could not be saved/u);
  assert.equal(n,3);
  assert.deepEqual(store.library.street.open(p,id,digest),[]);
  assert.deepEqual(await readdir(join(dir,'library')),[]);
  const results=await api.keep({...request,check(){}});
  assert.equal(results.length,4);
  assert.equal((await readdir(join(dir,'library'))).length,4);
  assert.throws(()=>store.library.street.pin(p,id,digest,[],[]),/changed/u);
});

test('a film project can save an engine kit on a small screen without a browser game or host Blender',
 {skip:!chrome,timeout:33000},async t=>{
  const {store,accessKey,origin}=await studio(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7200);
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin},maxRedirects:0});
  const p=store.createProject({...project,media:'film'});
  const f=store.streets.save(p,input({name:'Little shops'}));
  const path=origin+'/studio/projects/'+p+'/street/'+f.id;
  await page.goto(path);
  await page.getByRole('link',{name:'Engine kit',exact:true}).tap();
  assert.equal(await page.locator('[data-make-copy]').count(),0);
  await page.locator('#engine [name=confirm]').check();
  await page.getByRole('button',{name:'Save engine kit'}).tap();
  const zip=page.getByRole('link',{name:'Download engine kit'});
  await zip.waitFor();
  assert.equal(await page.locator('form[data-keep-kit]').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [received]=await Promise.all([page.waitForEvent('download'),zip.tap()]);
  assert.equal(received.suggestedFilename(),'street-kit-v1.zip');
  assert.ok((await readFile(await received.path())).length>1000000);
  assert.equal(store.streets.open(p,f.id).revision,null);
});
