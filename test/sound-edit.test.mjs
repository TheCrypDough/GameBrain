import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {hz,samples,track,startEdit,interval,editClock,bounce,captions,wave} from '../src/sound-edit/mix.mjs';
import {pack,unpack} from '../src/sound-edit/file.mjs';
import {inspectMix} from '../src/sound-edit/route.mjs';

function buffer(nc=1,n=hz,sampleRate=hz){
  const channels=Array.from({length:nc},()=>new Float32Array(n).fill(.5));
  return {numberOfChannels:nc,length:n,sampleRate,getChannelData:i=>channels[i]};
}
const fixture=()=>({...startEdit(),tracks:[{...track('Dialogue'),level:0,caption:'<Breath & word>',at:2},
  {...track('Foley'),from:[-1,0],to:[1,0],move:true,level:0,caption:'[Click]',at:8}]});

test('mix by sample boundaries, keep mono and solo out of the stereo print',()=>{
  const scene=fixture(),sources=[buffer(),buffer()];
  const {at,end}=interval(scene,1,sources[1]);
  const mix=bounce(scene,sources),solo=bounce(scene,sources,{solo:1}),mono=bounce(scene,sources,{mono:true});
  assert.equal(solo.L[at-1],0);assert.equal(solo.L[at],.5);assert.equal(solo.R[at],0);
  assert.ok(solo.R[end-1]>.49&&solo.L[end-1]<.001);
  assert.equal(solo.R[end],0);
  assert.ok(mix.L[at]>mix.R[at]&&mix.scale<1);
  assert.deepEqual(mono.L,mono.R);
  const bytes=Buffer.from(wave(mix));
  assert.equal(inspectMix(bytes),6);
  assert.ok(bytes.readInt16LE(44+at*4)>bytes.readInt16LE(46+at*4));
  for(const broken of [bytes.subarray(0,20),bytes.subarray(0,-1),Buffer.concat([bytes,Buffer.from('more')])])
    assert.throws(()=>inspectMix(broken));
  bytes[22]=1;assert.throws(()=>inspectMix(bytes));
  assert.match(captions(scene,sources),/00:00:00\.083 --> 00:00:01\.083\n&lt;Breath &amp; word&gt;/);
  scene.tracks[1].mute=true;
  assert.doesNotMatch(captions(scene,sources),/Click/);
  assert.equal(bounce(scene,sources).mixed,1);
  assert.deepEqual(bounce(scene,sources,{solo:1}).L,solo.L);
  scene.tracks[1].wall=100;scene.tracks[1].endWall=100;
  assert.ok(bounce(scene,sources,{solo:1}).L[at]<.03);
});

test('non-divisible frame rates align once, preserve seconds on retime and do not erase a late cue',()=>{
  const scene=fixture(),t=scene.tracks[0],src=buffer();
  Object.assign(t,{at:1,in:2,length:3,inFade:1,outFade:1});
  const x=editClock(scene,'fps',59);
  assert.equal(x.frames,354);
  const v=interval(x,0,src);
  assert.equal(v.at,samples(2,59));
  assert.equal(v.skip,samples(5,59));
  assert.equal(v.end,samples(9,59));
  assert.throws(()=>editClock(x,'frames',3));
  const {L}=bounce(x,[src,src],{solo:0});
  assert.equal(L[v.at],0);assert.equal(L[v.end-1],0);
  assert.ok(L[v.at+v.fadeIn]>.4);
  assert.throws(()=>interval(scene,0,buffer(1,4)));
});

test('an editable session round-trips complete audio and flags damaged files',async()=>{
  const scene=fixture(),sources=[buffer(),buffer(2)];
  sources[1].getChannelData(1)[19]=.25;
  scene.tracks[1].mute=true;scene.tracks[1].in=2;
  const file=pack(scene,sources);
  const restored=await unpack(file,buffer);
  assert.deepEqual(restored.scene,scene);
  assert.equal(restored.sources[1].getChannelData(1)[19],.25);
  for(const broken of [file.slice(0,-1),new Blob([file,'x']),new Blob(['not an edit'])])
    await assert.rejects(unpack(broken,buffer));
  assert.throws(()=>pack({...scene,unknown:true},sources));
  const altered=new Uint8Array(await file.arrayBuffer());
  altered.fill(255,altered.length-4);
  await assert.rejects(unpack(new Blob([altered]),buffer));
});

test('a phone editor records, retimes, captions, reopens and explicitly pins a private mix',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-sound-desk-'));
  t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
  const store=openStudio(':memory:'),accessKey=randomUUID();
  t.after(()=>store.close());
  const project=()=>store.createProject({media:'film',title:'New edit',description:'A scene',creator:'Studio'});
  const p=project(),other=project();
  const server=createStudioServer({store,accessKey,libraryFiles:createLibraryFiles({storageDirectory}),
    missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/content/sounds/edit';
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},
    body:new URLSearchParams({key:accessKey})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',r=>{if(r.method()==='POST')sent.push(r.url());});
  const el=k=>page.locator('[data-se-'+k+']');
  const number=async(id,value)=>{await el(id).fill(String(value));await el(id).press('Enter');};
  const download=async id=>{
    const pending=page.waitForEvent('download');
    await el(id).tap();
    return readFile(await (await pending).path());
  };
  const wide=()=>page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  await page.goto(url);
  assert.equal(await wide(),false);
  await el('time').fill('24');
  await el('kind').selectOption('Foley');
  await el('record').tap();await el('record-start').tap();
  await page.waitForFunction(()=>/Recording · [1-9]/u.test(document.querySelector('[data-se-record-note]').textContent));
  await el('record-stop').tap();await el('edit').waitFor();
  assert.equal(await el('at').inputValue(),'24');
  // A virtual microphone can send silence between short pulses. Check the
  // captured duration, then measure the edit with a known continuous source.
  const captured=await unpack(new Blob([await download('save')]),buffer);
  assert.ok(captured.sources[0].length>=hz*.9);
  assert.equal(captured.sources[0].numberOfChannels,1);
  await el('remove').tap();
  const values=new Float32Array(hz).fill(.25);
  await el('audio-file').setInputFiles({name:'contact.wav',mimeType:'audio/wav',buffer:Buffer.from(wave({L:values,R:values}))});
  await el('edit').waitFor();
  assert.equal(await el('at').inputValue(),'24');
  await number('in',1);await number('length',8);
  await el('move').check();await number('to-x',5);
  await el('caption').fill('[Latch clicks]');await el('caption').press('Enter');
  await el('silent').check();await el('time').fill('25');
  assert.equal(await el('caption-view').textContent(),'[Latch clicks]');
  assert.equal(await wide(),false);
  await el('play').tap();
  await page.waitForFunction(()=>document.querySelector('[data-se-time]').valueAsNumber>27);
  await el('play').tap();
  await el('time').fill('40');await el('duplicate').tap();await el('mute').check();
  const before=await download('bounce');
  assert.equal(inspectMix(before),6);
  assert.ok(before.subarray(44,44+hz*4).every(byte=>byte===0));
  assert.ok(before.subarray(44+hz*4,44+samples(32,24)*4).some(Boolean));
  assert.ok(before.subarray(44+samples(32,24)*4).every(byte=>byte===0));
  assert.match((await download('vtt')).toString(),/00:00:01\.000 --> 00:00:02\.000\n\[Latch clicks\]/);
  const file=await download('save');
  await page.reload();
  await el('file').setInputFiles({name:'take.gbsound',mimeType:'application/octet-stream',buffer:file});
  await el('edit').waitFor();
  assert.equal(await el('length').inputValue(),'8');
  assert.equal(await el('to-x').inputValue(),'5');
  assert.equal(await el('lanes').locator('button').count(),2);
  assert.ok((await download('bounce')).equals(before));
  assert.deepEqual(sent,[]);
  await el('title').fill('Sound edit A');
  for(let i=0;i<2;i++){
    const reply=page.waitForResponse(r=>r.url()===url+'/pin');
    await el('send').tap();
    assert.equal((await reply).status(),200);
    await el('saved').waitFor();
  }
  assert.equal(store.content.filmScores(p).length,1);
  assert.equal(store.content.filmScores(other).length,0);
  const [record]=store.content.filmScores(p);
  const played=await page.request.get(origin+'/studio/library/assets/'+record.asset_id+'/versions/'+record.version_id+'/preview');
  assert.ok((await played.body()).equals(before));
  const bad=await page.request.post(url+'/pin',{headers:{origin},multipart:{title:'Bad',
    mix:{name:'bad.wav',mimeType:'audio/wav',buffer:before.subarray(0,60)}}});
  assert.equal(bad.status(),400);
  await page.reload();await el('choice').selectOption({index:1});await el('insert').tap();
  await el('edit').waitFor();
  assert.equal(store.content.filmScores(p).length,1);
  assert.deepEqual(errors,[]);
});
