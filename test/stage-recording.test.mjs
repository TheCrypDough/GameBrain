import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('the phone director can rehearse, discard or keep a line without sending audio before Keep',
  {skip:!browser,timeout:65000},async t=>{
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-voice-line-'));
  const s=openStudio(':memory:'),key=randomUUID(),libraryFiles=createLibraryFiles({storageDirectory});
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{
    try{await app?.close();}finally{
      server.closeAllConnections();server.close();s.close();
      await rm(storageDirectory,{recursive:true,force:true,maxRetries:3});
    }
  });
  await once(server,'listening');
  const p=s.createProject({title:'Reading',creator:'Studio',description:'Two lines',media:'film'});
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/studio/projects/'+p;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,
    args:['--use-fake-device-for-media-stream','--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')requests.push(r.url());});
  page.setDefaultTimeout(12500);
  await page.context().addCookies([{url:origin,name,value}]);
  await page.context().grantPermissions(['microphone'],{origin});
  await page.addInitScript(()=>{
    window.tracks=[];
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async options=>{
      const stream=await get(options);
      window.tracks.push(...stream.getTracks());return stream;
    };
  });
  const live=()=>page.evaluate(()=>window.tracks.filter(t=>t.readyState==='live').length);
  const at=k=>page.locator('[data-fs-'+k+']');
  await page.goto(url+'/film-stage');
  await at('cast').tap();
  await at('partner').selectOption('stand-in');
  await at('b').waitFor();
  await at('tab="voices"').tap();
  await at('monitor-mode="faces"').tap();
  await at('speaker="b"').tap();
  await at('time').fill('21');
  await at('booth').tap();
  assert.equal(await at('monitor').evaluate(canvas=>canvas.width/canvas.height),2);
  assert.equal(await live(),0);
  assert.equal(await page.evaluate(()=>window.tracks.length),0);
  await at('begin').tap();
  await page.waitForFunction(()=>window.tracks[0]?.readyState==='live');
  await at('stop').tap();
  await at('begin').waitFor();
  assert.equal(await live(),0);
  async function take(interrupt=false){
    await at('begin').tap();
    await page.waitForFunction(()=>document.querySelector('[data-fs-meter]').value>0&&
      parseFloat(document.querySelector('[data-fs-elapsed]').textContent)>.48);
    if(interrupt)await page.evaluate(()=>window.tracks.at(-1).dispatchEvent(new Event('ended')));
    else await at('stop').tap();
    await at('audition').waitFor();
    assert.equal(await live(),0);
  }
  await take(true);
  assert.match(await at('mic-state').textContent(),/disconnected/);
  await at('review-line').tap();
  await page.waitForFunction(()=>document.querySelector('[data-fs-review-line]').textContent==='Play with picture');
  await page.keyboard.press('Escape');
  assert.ok(await at('mic').isVisible());
  await at('clear-line').tap();
  assert.ok(await at('wav').isHidden());
  await take();
  assert.equal(s.filmStage.voices(p).length,0);
  assert.deepEqual(requests,[]);
  assert.ok(await at('mic').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await at('take-name').fill('Reply in the hall');
  await page.route('**/content/record-voice',r=>r.fulfill({json:{versionId:'invalid'}}),{times:1});
  await at('keep-line').tap();
  await page.waitForFunction(()=>document.querySelector('[data-fs-mic-state]').textContent.includes('Check the title'));
  assert.ok(await at('wav').isVisible());
  assert.equal(s.filmStage.voices(p).length,0);
  await at('keep-line').tap();
  await at('wave').waitFor();
  assert.deepEqual(requests,Array(2).fill(url+'/content/record-voice'));
  const [line]=s.filmStage.voices(p);
  assert.equal(line.title,'Reply in the hall');
  assert.equal(await at('line').inputValue(),line.id);
  await at('undo').tap();
  assert.ok(await at('lines').isHidden());
  await at('redo').tap();
  await at('wave').waitFor();
  await at('save').tap();
  await page.waitForURL('**/actors/*/stage/*');
  const [,a,,scene]=page.url().split('/').slice(-4);
  const sound=s.filmStage.open(p,a,scene).plan.sound;
  assert.equal(sound.b.version,line.id);
  assert.equal(sound.b.at,20);assert.equal(sound.a,undefined);
  assert.deepEqual(errors,[]);
});
