import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { encodePng } from '../src/png.mjs';
import { frames, panelCrop } from '../src/cast/panel-crop.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';

test('every crop holds the subject inside the same pinned frame, even at an edge',()=>{
  const images=[{width:1920,height:1080},{width:480,height:1800},{width:2300,height:320}];
  for (const image of images) for (const [format,[w,h]] of Object.entries(frames)) {
    for (const focus of ['left','right','center']) for (const size of ['wide','medium','close','detail']) {
      for (const move of ['push','pull','still']) for (const point of [{x:0,y:0},{x:.4,y:.7},{x:1,y:1}]) {
        const crop=mark=>panelCrop(image,format,{size,focus,move},mark,point);
        const start=crop('start'), end=crop('end');
        const epsilon=1e-6;
        assert.equal(Math.sign(start.width-end.width),move==='still'?0:move==='push'?1:-1);
        for (const frame of [start,end]) {
          assert.ok(frame.x>=0 && frame.y>=0 && frame.x+frame.width<=image.width+epsilon && frame.y+frame.height<=image.height+epsilon);
          assert.ok(Math.abs(frame.width/frame.height-w/h)<epsilon);
          assert.ok(frame.pointX>=-epsilon && frame.pointX<=1+epsilon && frame.pointY>=-epsilon && frame.pointY<=1+epsilon);
          if (point.x===0 || point.x===1) assert.ok(frame.limited);
        }
      }
    }
  }
});

function lamp() {
  const w=640,h=320;
  const data=Buffer.alloc(h*(1+3*w));
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const offset=y*(1+3*w)+3*x+1;
    const lit=Math.hypot(x-280,y-140)<50;
    data[offset]=lit?255:y>>2;
    data[offset+1]=lit?180:x>>2;
    data[offset+2]=lit?40:111;
  }
  return encodePng(w,h,data);
}

test('a creator checks two proposed cameras on a project still and downloads only the intended information',
  {timeout:50000},async t=>{
  const workspace=await mkdtemp(join(tmpdir(),'gamebrain-frame-art-'));
  const storageDirectory=join(workspace,'library');
  const sourceDirectory=join(workspace,'source');
  await mkdir(sourceDirectory);
  const photo=lamp();
  await writeFile(join(sourceDirectory,'private-original.png'),photo);
  const libraryFiles=createLibraryFiles({storageDirectory,sourceDirectory});
  const store=openStudio(join(workspace,'studio.sqlite'));
  const calls=[];
  const backend={provider:'ollama',model:'test:camera',async installedDigest(){return 'a'.repeat(64);},
    async complete(request) {
      calls.push(request);
      return {complete:true,message:{role:'assistant',content:JSON.stringify({
        film:{size:'medium',focus:'center',move:'pull'},play:{size:'close',focus:'left',move:'still'}
      })}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const accessKey=randomUUID();
  const server=createStudioServer({store,runner,libraryFiles,accessKey}).listen(0,'127.0.0.1');
  let browser;
  t.after(async()=>{
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(url,fields,guest=false)=>fetch(origin+url,{method:fields?'POST':'GET',
    body:fields?new URLSearchParams(fields):undefined,headers:{Cookie:guest?'':cookie,Origin:origin},redirect:'manual'});
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  const make=()=>store.createProject({title:'Harbor',media:'film',creator:'Studio',description:'Try a new angle.'});
  const project=make(), other=make();
  const base='/studio/projects/'+project;
  const decision={id:randomUUID(),title:'The last ferry',outcome:'accepted',direction:'Film · At the second bell\nPlay · Only when I turn',
    rationale:'Private production note'};
  store.projectDecisions.record(project,decision);
  const {missions}=store;
  const scopeId=missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const id=randomUUID();
  missions.consultations.ask(project,'storyboard-artist',{id,scopeId,panel:decision.id,message:'Frame the moment of discovery.'});
  const worker=createMissionWorker({missions,runner,interval:0});
  assert.ok(await worker.tick());
  await runner.stop();
  assert.ok(await worker.tick());
  const camera=base+'/team/storyboard-artist/'+id+'/camera';
  const route=camera+'/stills';
  assert.match(await (await send(camera)).text(),/Try these cameras on project art/u);
  assert.match(await (await send(route)).text(),/no eligible stills/u);
  const asset=await send('/studio/library/assets',{file:'private-original.png',title:'Rain on the bridge',label:'Evening study',rights:'Original work'});
  assert.equal(asset.status,303,await asset.text());
  const [link,version]=asset.headers.get('location').split('#version-');
  const path=route+'?image='+version;
  const pin=async owner=>assert.equal((await send(link+'/versions/'+version+'/pin',{projectId:owner})).status,303);
  await pin(other);
  assert.equal((await send(path)).status,404);
  await pin(project);
  assert.equal((await send(path,undefined,true)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(path.replace(project,other))).status,404);
  assert.equal((await send(path+'&page=1')).status,400);
  assert.equal((await send(path+'&image='+version)).status,400);
  assert.equal((await send(route+'?page=0')).status,400);
  assert.equal((await send(route,{})).status,405);
  const original=await send(path);
  assert.equal(original.status,200);
  const page=await original.text();
  assert.ok(page.includes(photo.toString('base64')));
  assert.doesNotMatch(page,/private-original|Private production note/u);
  const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const {chromium}=await import('playwright-core');
    browser=await chromium.launch({executablePath:chrome,headless:true});
    const context=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
    await context.addCookies([{url:origin,name:cookie.split('=')[0],value:cookie.slice(cookie.indexOf('=')+1)}]);
    const view=await context.newPage();
    const errors=[];
    view.on('pageerror',e=>errors.push(e.message));
    view.on('request',request=>{if (!request.url().startsWith(origin+'/') && !request.url().startsWith('blob:')) errors.push(request.url());});
    await view.goto(origin+camera);
    await view.getByRole('link',{name:'Try these cameras on project art'}).tap();
    await view.getByRole('link',{name:/Rain on the bridge/u}).tap();
    await view.locator('#study').waitFor({timeout:5000});
    assert.equal(view.url(),origin+path);
    for(const [width,height] of [[320,700],[375,812],[844,390],[1270,864]]) {
      await view.setViewportSize({width,height});
      for(const format of Object.keys(frames)) {
        await view.locator('#format').selectOption(format);
        assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' '+format);
        const [left,right]=await view.locator('figure canvas').evaluateAll(images=>images.map(c=>{
          const box=c.getBoundingClientRect();
          return {x:box.x,y:box.y,width:box.width,height:box.height,ratio:c.width/c.height};
        }));
        if (left.x!==right.x) assert.equal(left.y,right.y,'align the two images after camera labels wrap');
        for(const box of [left,right]) assert.ok(Math.abs(box.width-box.height*box.ratio)<1);
      }
    }
    await view.locator('#format').selectOption('wide');
    const frame=mode=>view.locator('[data-mode='+mode+'] canvas').evaluate(canvas=>canvas.toDataURL());
    const film=await frame('film'), play=await frame('play');
    await view.locator('[data-mark=end]').tap();
    assert.notEqual(await frame('film'),film);
    assert.equal(await frame('play'),play);
    const point=view.locator('#source');
    await point.tap({position:{x:2,y:3}});
    assert.equal(await view.locator('.edge').count(),2);
    await view.locator('#reset').tap();
    await point.press('Shift+ArrowLeft');
    await point.press('ArrowDown');
    assert.equal(await view.locator('#position').textContent(),'45% across · 51% down');
    const png=async()=>{
      const [file]=await Promise.all([view.waitForEvent('download',{timeout:15000}),view.locator('#download').tap()]);
      const data=await readFile(await file.path());
      assert.ok(!data.includes(Buffer.from('private-original')));
      assert.ok(!data.includes(Buffer.from('Private production')));
      assert.equal(data.readUInt32BE(16),2016);
      return data;
    };
    const clean=await png();
    assert.equal(clean.readUInt32BE(20),692);
    await view.locator('#guides').uncheck();
    assert.deepEqual(await png(),clean);
    await view.locator('#include').check();
    const labeled=await png();
    assert.equal(labeled.readUInt32BE(20),726);
    // A pending, captioned export must not arrive after the creator opts out.
    let unexpected=0;
    view.on('download',()=>{ unexpected++; });
    await view.evaluate(async()=>{
      OffscreenCanvas.prototype.convertToBlob=()=>new Promise(resolve=>{ window.resume=resolve; });
      document.getElementById('download').click();
      document.getElementById('include').click();
      window.resume(new Blob(['stale']));
    });
    await view.waitForFunction(()=>!document.getElementById('download').disabled);
    assert.match(await view.locator('#receipt').textContent(),/changed/u);
    await view.evaluate(()=>{
      OffscreenCanvas.prototype.convertToBlob=()=>Promise.reject(new Error('No memory'));
      document.getElementById('download').click();
    });
    await view.waitForFunction(()=>!document.getElementById('download').disabled);
    assert.match(await view.locator('#receipt').textContent(),/Could not prepare/u);
    assert.equal(unexpected,0);
    await view.evaluate(()=>{ window.OffscreenCanvas=undefined; });
    assert.equal((await png()).readUInt32BE(20),692);
    assert.deepEqual(errors,[]);
    await browser.close();browser=undefined;
  }
  assert.equal(calls.length,1);
  assert.ok(!JSON.stringify(calls).includes(version));
  assert.deepEqual(await readFile(join(storageDirectory,version)),photo);
  await writeFile(join(storageDirectory,version),Buffer.alloc(photo.length));
  assert.equal((await send(path)).status,409);
  store.library.unpin(project,version);
  assert.equal((await send(path)).status,404);
});
