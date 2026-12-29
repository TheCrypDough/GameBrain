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
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {wave,hz} from '../src/sound-edit/mix.mjs';
import {gameSounds,soundEvents} from '../src/levels/sound-cues.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {listenForActions,stepWithFilm} from '../src/levels/film.mjs';
import {begin,step} from '../src/levels/physics.mjs';
import {initial,layout} from '../src/levels/track.mjs';

const draft=(data,sounds)=>({id:randomUUID(),workflow:null,previous:null,copied:null,data,sources:[],sounds});
const create=store=>store.createProject({media:'game',title:'First game',description:'Private world',creator:'Studio'});
async function setup(t){
  const store=openStudio(':memory:'),p=create(store);
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-action-cue-'));
  t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
  t.after(()=>store.close());
  const libraryFiles=createLibraryFiles({storageDirectory});
  const L=Float32Array.from({length:hz/4},(_,i)=>Math.cos(i/23)*.6*Math.exp(-i/1200));
  const bytes=Buffer.from(wave({L,R:new Float32Array(L.length)}));
  const [mix]=await libraryFiles.retainGeneratedSet([{filename:'sound-edit.wav',bytes}],([file])=>
    [store.library.saveSoundEdit(p,{title:'Secret room',duration:.25},file)]);
  return {store,storageDirectory,libraryFiles,p,bytes,version:mix.versionId};
}
test('only accepted actions reach sound and a second real jump can sound again',t=>{
  const run=begin(initial,layout(initial)),hits=[];
  listenForActions(events=>hits.push(...events));
  t.after(()=>listenForActions(null));
  const advance=press=>stepWithFilm(step,run,{press,held:true});
  advance(true);advance(true);
  assert.deepEqual(hits,['jump']);
  for(let i=0;i<100&&!run.onFloor;i++)advance(false);
  advance(true);
  assert.deepEqual(hits,['jump','land','jump']);
});
test('six game types keep versioned cues and reject private source substitutions',async t=>{
  const {store,libraryFiles,p,bytes,version}=await setup(t);
  const other=create(store);
  for(const genre of ['scroll','stealth','shooter','quest','life','voxel']){
    const levels=store.levels;
    const data=levelKind(genre).initial;
    const cues=soundEvents(genre).slice(0,2).map(([event])=>({event,version,caption:'[Rustle]'}));
    const body=draft(data,cues);
    const saved=levels.save(p,body);
    assert.deepEqual(levels.open(p,saved.id),saved);
    const sound=await gameSounds(store,p,saved,libraryFiles,()=>{});
    assert.deepEqual(sound.clips,[bytes.toString('base64')]);
    assert.equal(sound.actions.length,2);
    assert.ok(!JSON.stringify(sound).includes(version));
    assert.throws(()=>levels.save(other,draft(data,cues)),{status:409});
    for(const bad of [{version:randomUUID()},{caption:'a\nb'},{event:'arbitrary'},{caption:null},{url:'file'}])
      assert.throws(()=>levels.save(p,draft(data,[{...cues[0],...bad}])));
    assert.throws(()=>levels.save(p,draft(data,cues.concat(cues))));
    const blank=draft(data,[]);blank.previous=saved.id;
    const {sounds,...old}=blank;
    assert.throws(()=>levels.save(p,old),{status:409});
    assert.equal(levels.save(p,blank).sounds,undefined);
  }
});
test('a sound is chosen on a phone, heard on a jump and carried to an offline game and engine kit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {store,libraryFiles,p,bytes,version,storageDirectory}=await setup(t);
  const accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels';
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},
    body:new URLSearchParams({key:accessKey})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  await page.context().addCookies([{name,value,url:origin}]);
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{
    window.sounds=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      window.sounds.push([this.buffer.numberOfChannels,this.buffer.length,this.buffer.getChannelData(1).every(v=>v===0)]);
      return start.apply(this,args);
    };
  });
  const cue=k=>page.locator('[data-cue-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
  await page.goto(url+'#action-sounds/'+version);
  await cue('choice').waitFor();
  await cue('reload').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-cue-reload]').disabled);
  await cue('assign').tap();
  assert.equal(await cue('choice').inputValue(),version);
  await cue('text').fill('[Boot leaves stone]');
  // Hold a preview across a visibility interruption. Even a response
  // that arrives after returning to the page must not start a voice.
  let release,intercept;
  const delayed=new Promise(done=>{release=done;});
  const started=new Promise(done=>{intercept=done;});
  await page.route('**/versions/'+version+'/preview',async route=>{
    intercept();await delayed;await route.continue();
  },{times:1});
  await cue('preview').tap();
  await started;
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  const done=page.waitForEvent('requestfinished',r=>r.url().endsWith('/'+version+'/preview'));
  release();await done;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(()=>window.sounds),[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await lv('save').tap();await lv('html').waitFor();
  const location=page.url(),take=store.levels.open(p,location.split('/').at(-1));
  assert.deepEqual(take.sounds,[{event:'jump',version,caption:'[Boot leaves stone]'}]);
  async function play(){
    await cue('power').tap();
    await page.waitForFunction(()=>document.querySelector('[data-cue-power]').getAttribute('aria-pressed')==='true');
    if(await lv('start').isVisible())await lv('start').tap();
    await lv('pad="jump"').evaluate(b=>b.click());
    await page.waitForFunction(()=>window.sounds.length>0);
    assert.equal(await cue('now').textContent(),'[Boot leaves stone]');
    assert.deepEqual(await page.evaluate(()=>window.sounds),[[2,12000,true]]);
  }
  await play();
  const read=async path=>page.request.get(location+'/'+path);
  const response=await read('play.html');assert.ok(response.ok(),String(response.status()));
  const html=await response.body();
  const zip=await yauzl.fromBufferPromise(await (await read('course.zip')).body());
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const file=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const secret of [p,version,'Secret room',accessKey])assert.equal(file.includes(secret),false);
      files.set(entry.fileName,file);
    }
  }finally{zip.close();}
  assert.ok(files.get('index.html').equals(html));
  assert.ok(files.get('godot/cue-1.wav').equals(bytes));
  assert.equal(JSON.parse(files.get('godot/sounds.json')).actions[0].event,'jump');
  const path=join(storageDirectory,'play.html');
  await writeFile(path,html);
  await page.goto(pathToFileURL(path).href);
  await play();
  store.library.unpin(p,version);
  assert.equal((await read('play.html')).status(),409);
  await page.goto(location+'#action-sounds');
  assert.match(await cue('hint').textContent(),/missing/);
  await cue('choice').selectOption('');
  assert.equal(await lv('save').isEnabled(),true);
  assert.equal(await lv('html').isVisible(),false);
  assert.deepEqual(errors,[]);
});
