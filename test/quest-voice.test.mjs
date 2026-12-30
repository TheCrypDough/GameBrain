import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {gameSounds,cueChoices} from '../src/levels/sound-cues.mjs';
import {waveBlob} from '../src/voice-wave.js';
import {voiceWave} from '../src/sound-edit/mix.mjs';
import {initial} from '../src/quest/track.mjs';

const create=s=>s.createProject({title:'Rehearsal',description:'One shared performance',creator:'Studio',media:'game'});
const draft=()=>({id:randomUUID(),data:initial,workflow:null,previous:null,copied:null,sources:[]});

async function studio(t){
  const home=await mkdtemp(join(tmpdir(),'gb-project-voice-'));
  let server,store,browser;
  t.after(async()=>{
    await browser?.close();
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    store?.close();
    await rm(home,{recursive:true,force:true,maxRetries:3});
  });
  const accessKey=randomUUID(),libraryFiles=createLibraryFiles({storageDirectory:join(home,'files')});
  const path=join(home,'studio.sqlite');
  const before=openStudio(path);
  const p=create(before),other=create(before),saved=before.levels.save(p,draft());
  const samples=Int16Array.from({length:96000},(_,i)=>Math.round(Math.sin(i*.08)*12000));
  const wave=Buffer.from(await waveBlob(samples,48000).arrayBuffer());
  const [take]=await libraryFiles.retainGeneratedSet([{filename:'one-reading.wav',bytes:wave}],([file])=>[
    before.library.save(null,{title:'First table read',label:'Private timing',credit:'Studio cast',
      rights:'Private use only',source:'https://example.org/voice'},file)]);
  const version=take.versionId;
  before.library.pin(p,take.assetId,version);
  before.close();
  const db=new DatabaseSync(path);
  try{db.exec('DROP TABLE library_voice_excerpt; PRAGMA user_version=252;');}finally{db.close();}
  store=openStudio(path);

  assert.equal(store.levels.open(p,saved.id).id,saved.id);
  server=createStudioServer({store,libraryFiles,accessKey,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');

  const base='http://127.0.0.1:'+server.address().port;
  const login=await fetch(base+'/studio/sign-in',{method:'POST',redirect:'manual',
    headers:{origin:base},body:new URLSearchParams({key:accessKey})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const levels=project=>base+'/studio/projects/'+project+'/levels';
  const call=(action,payload,project=p)=>fetch(levels(project)+'?replyAudio='+action,{
    headers:{accept:'application/json',origin:base,cookie},redirect:'error',
    ...(payload&&{method:'POST',body:new URLSearchParams(payload)})});
  return {store,libraryFiles,p,other,version,samples,base,cookie,home,url:levels(p),call,hold:b=>{browser=b;}};
}

test('borrow an exact film selection, recheck the original, preserve its credit and keep private records in Studio',async t=>{
  const {store:s,libraryFiles,p,other,version,samples,call}=await studio(t);
  const body={version,line:initial.refusal};
  assert.equal((await call('list')).status,200);
  assert.deepEqual((await (await call('list',null,other)).json()).rows,[]);
  assert.equal((await call('review',body,other)).status,409);
  const review=await call('review',body);
  assert.equal(review.status,200);
  assert.match(review.headers.get('cache-control'),/no-store/);
  const digest=review.headers.get('X-GameBrain-Recording');
  assert.deepEqual(Buffer.from(await review.arrayBuffer()),Buffer.from(samples.buffer));
  const request={...body,start:4800,end:81600,digest,title:'Chosen reply'};
  for(const patch of [{start:-1},{start:1},{end:96100},{end:7200},{end:55555},{digest:'old'}])
    assert.ok([400,409].includes((await call('keep',{...request,...patch})).status));
  const answer=await call('keep',request);
  assert.equal(answer.status,200);
  const pin=await answer.json();
  assert.deepEqual(await (await call('keep',request)).json(),pin);
  const clip=s.library.version(pin.assetId,pin.versionId);
  assert.equal(clip.rights,'Private use only');
  assert.equal(clip.credit,'Studio cast');
  assert.equal(clip.source,'https://example.org/voice');
  assert.deepEqual(s.library.voiceExcerpts.sources(p).get(pin.versionId),{id:version,title:'First table read',start:4800,end:81600});
  s.library.pin(other,pin.assetId,pin.versionId);
  assert.ok(!cueChoices(s,other).catalog[0].source);
  const level=s.levels.save(p,{...draft(),sounds:[{event:'say-refused',caption:'',version:pin.versionId}]});
  s.library.unpin(p,version);
  assert.equal((await call('keep',request)).status,409);
  assert.equal(s.library.voiceExcerpts.sources(p).size,0);
  const game=await gameSounds(s,p,level,libraryFiles,()=>{});
  assert.equal(game.clips[0],Buffer.from(voiceWave(samples.subarray(request.start,request.end))).toString('base64'));
  assert.ok(!JSON.stringify(game).includes('Studio cast'));
});

test('on a phone recut a film reading and return to the original after saving without microphone access',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {store:s,p,libraryFiles,home,version,url,base,cookie,hold}=await studio(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  hold(browser);
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(9000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:base}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{navigator.mediaDevices.getUserMedia=()=>{throw Error('Unexpected microphone');};});
  const q=k=>page.locator('[data-q-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
  const open=async()=>{
    await q('direct').locator('summary').tap();
    await q('cue').selectOption('refused');
    await q('library').tap();
  };
  await page.goto(url+'?genre=quest');
  await open();
  await q('readings').selectOption(version);await q('load-take').tap();
  await q('in').fill('0.20');await q('out').fill('1.65');
  await q('take-title').fill('Reply kept');
  assert.equal(await q('length').innerText(),'1.45 s');
  const [download]=await Promise.all([page.waitForEvent('download'),q('wav').tap()]);
  const wav=join(home,'selected.wav');await download.saveAs(wav);
  await q('pin-voice').tap();
  await q('studio').waitFor({state:'hidden'});
  assert.match(await q('source-note').innerText(),/First table read.*0\.20–1\.65/);
  const id=await q('mix').inputValue();
  await lv('save').tap();await lv('html').waitFor();
  const level=s.levels.open(p,page.url().split('/').at(-1));
  const game=await gameSounds(s,p,level,libraryFiles,()=>{});
  assert.equal(game.clips[0],(await readFile(wav)).toString('base64'));
  await open();
  await q('load-take').tap();
  await q('take').waitFor();
  assert.equal(await q('in').inputValue(),'0.20');
  assert.equal(await q('out').inputValue(),'1.65');
  await q('full').tap();
  assert.equal(await q('length').innerText(),'2.00 s');
  await q('redo').tap();await q('mic-exit').tap();
  assert.equal(await q('mix').inputValue(),id);
  assert.equal(await q('count').innerText(),'Turn 0');
  assert.deepEqual(errors,[]);
});
