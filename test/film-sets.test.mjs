import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buffer} from 'node:stream/consumers';
import {promisify} from 'node:util';
import test from 'node:test';
import yauzl from 'yauzl';
import {studio} from './fixtures/scene-studio.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createReviewMedia} from '../src/review-media.mjs';
import {createFilmRunner,ffmpegSpecialist} from '../src/film-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';

const run=promisify(execFile);
const video=process.env.GAMEBRAIN_TEST_FFMPEG;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const sample='private-harbor.webm';
const mark={kind:'landmark',anchor:'top-right',label:'Find the light'};
const sound={kind:'sound',sound:'knock',label:'Go to the door'};

async function project(t,real){
  const root=await mkdtemp(join(tmpdir(),'gb-set-'));
  const from=join(root,'from');
  await mkdir(from);
  const libraryFiles=createLibraryFiles({storageDirectory:join(from,'library'),sourceDirectory:root});
  const reviewMedia=createReviewMedia({storageDirectory:join(from,'review-media')});
  let runner;
  const context=await studio(t,store=>{
    const ffmpeg=createFilmRunner({jobs:store.ffmpegJobs,scratchRoot:join(root,'jobs'),libraryFiles,reviewMedia});
    runner=createProductionRunner({openBot:{async listAgents(){return [];}},ffmpeg});
    return {runner,libraryFiles,reviewMedia,environmentScratchRoot:join(root,'exports')};
  },join(from,'studio.sqlite'));
  t.after(()=>runner.stop());
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:4}));
  const {store,send,p}=context;
  const base='/studio/projects/'+p;
  const path=base+'/content/scenes';
  if(real)await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
    'testsrc2=size=320x180:rate=24:duration=1.8','-c:v','libvpx-vp9','-threads','1',join(root,sample)],{windowsHide:true,timeout:12000});
  else await writeFile(join(root,sample),'stub');
  const {assetId,versionId}=await libraryFiles.attach(sample,source=>store.library.save(null,
    {title:'Lantern & wake',label:'Private version label',credit:'Private staff'},source));
  store.library.pin(p,assetId,versionId);
  const pin=store.sceneSets.options(p)[0].source;
  const post=async (url,fields)=>{
    const res=await send(url,fields);
    if(res.status!==303)assert.fail(res.status+' '+(await res.text()).slice(-280));
    return res.headers.get('location');
  };
  async function render(){
    store.missions.saveScope(p,{mode:'mission',workspace:root,agentIds:[ffmpegSpecialist.id],actions:['render']});
    const where=await post(base+'/content/cuts',{title:'Private cut',format:'landscape'});
    const cutId=where.split('/').at(-1);
    await post(where+'/clips',{versionId,start:'0',end:'1.5'});
    await post(where+'/captions',{label:'Internal track',language:'en',cues:'00:00.000 --> 00:01.100\nTurn <east> & wait.'});
    const mission=await post(where+'/render',{frameRate:'24'});
    const state=()=>store.missions.details(p,mission.split('/').at(-1));
    let clock=Date.now();
    const worker=createMissionWorker({missions:store.missions,runner,clock:()=>clock});
    await post(mission+'/authorize',{mode:'mission',reviewed:state().reviewKey});
    for(let i=0;i<2*state().tasks.length;i++){
      assert.ok(await worker.tick());
      await runner.stop();
      clock+=4000;
    }
    const [take]=store.content.renders(p,cutId);
    assert.ok(take,JSON.stringify(state().tasks.map(t=>t.answer)));
    return {take,where};
  }
  const save=(entries,at=path)=>send(at,{data:JSON.stringify({title:'Private scene set',entries})});
  return {...context,root,from,libraryFiles,reviewMedia,assetId,versionId,pin,base,path,render,post,save};
}

async function unpack(response){
  if(response.status!==200)assert.fail(response.status+' '+(await response.text()).slice(-315));
  assert.equal(response.headers.get('cache-control'),'no-store');
  const files=new Map();
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  try{
    for await(const entry of zip.eachEntry())
      files.set(entry.fileName,await buffer(await zip.openReadStreamPromise(entry)));
  }finally{zip.close();}
  return files;
}

test('scene sets bind the exact project, versions, event names and hints before a game exists',async t=>{
  const {assetId,versionId,pin,path,p,other,save,send,store,root,from}=await project(t,false);
  const entry={source:pin,event:'Harbor.Open',returnCue:mark};
  assert.equal((await send(path,undefined,false)).status,303);
  assert.equal((await send(path,{},false)).status,401);
  assert.equal((await send(path,{},true,'https://outside.invalid')).status,403);
  for(const entries of [[],[entry,entry],[{...entry,event:'1/escape'}],[{...entry,returnCue:{...mark,anchor:'left'}}],
    [{...entry,returnCue:{...sound,sound:'music'}}],Array.from({length:13},(_,i)=>({...entry,event:'Go'+i}))]){
    assert.equal((await save(entries)).status,400);
  }
  assert.equal((await save([{...entry,source:pin+'stale'}])).status,409);
  assert.equal((await save([entry],path.replace(p,other))).status,409);
  assert.equal(store.sceneSets.history(p).length,0);
  const {location}=await (await save([entry])).json();
  assert.equal((await (await save([entry])).json()).location,location);
  assert.equal((await send(location.replace(p,other))).status,404);
  assert.equal((await send(location+'/download')).status,405);
  assert.equal((await send(location+'/download',{format:'godot-film'})).status,400);
  assert.equal((await send(location+'/download',{format:'film-pack',extra:'key'})).status,400);
  const again=await (await save([{...entry,returnCue:sound}],location+'/edit')).json();
  const id=again.location.split('/').at(-1);
  const v2=store.sceneSets.get(p,id);
  assert.equal(v2.number,2);
  assert.deepEqual(store.sceneSets.get(p,v2.previous).entries[0].returnCue,mark);
  assert.deepEqual(v2.entries[0].returnCue,sound);
  store.library.unpin(p,versionId);
  const download=()=>send(again.location+'/download',{format:'film-pack'});
  assert.equal((await download()).status,409);
  store.library.pin(p,assetId,versionId);
  assert.equal((await unpack(await download())).get('GameBrainFilm/clip-1.webm').toString(),'stub');
  const archive=join(root,'backup'),to=join(root,'relocated');
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(copy.sceneSets.get(p,id),v2);
    const [ref]=copy.sceneSets.plan(p,null,v2).sources.values();
    await createLibraryFiles({storageDirectory:join(to,'library')}).verify(ref.media);
  }finally{copy.close();}
  await writeFile(join(from,'library',versionId),'changed');
  const bad=await download();
  assert.ok(bad.status>=400);
  assert.equal(bad.headers.get('content-disposition'),null);
});

test('a finished private cut and a pin become one scene set for four players without a game',
  {skip:!video,timeout:60000},async t=>{
  const {base,path,p,other,versionId,pin,store,render,save,send}=await project(t,true);
  const {take,where}=await render();
  assert.ok((await (await send(base+'/content')).text()).includes('href="'+path+'"'));
  assert.ok((await (await send(where)).text()).includes('href="'+path+'?render='+take.id+'"'));
  assert.equal((await send(path+'?render='+versionId)).status,404);
  assert.equal((await send(path.replace(p,other)+'?render='+take.id)).status,404);
  const frame=store.sceneSets.options(p).find(o=>o.kind==='render'&&o.id===take.id);
  assert.equal(frame.language,'en');
  const entries=[{event:'See.Lamp',source:frame.source,returnCue:mark},{event:'Sail',source:pin,returnCue:sound},
    {event:'Another',source:frame.source}];
  const result=await save(entries);
  if(result.status!==201)assert.fail((await result.text()).slice(-345));
  const {location}=await result.json();
  for(const [format,folder,ext] of [['film-pack','GameBrainFilm/','.mp4'],['godot-scenes','GameBrainFilm/','.ogv'],
    ['unity-scenes','project/Assets/GameBrainFilm/Resources/GameBrainFilm/','.webm'],
    ['unreal-scenes','project/Plugins/GameBrainFilm/Resources/Scenes/','.webm']]){
    const files=await unpack(await send(location+'/download',{format}));
    for(const [name,bytes] of files)for(const secret of [take.id,p,versionId,'Private version label','Internal track','Private cut','Private scene set',sample])
      assert.ok(!bytes.includes(Buffer.from(secret)),name+' · '+secret);
    const {events}=JSON.parse(files.get(folder+'events.json'));
    assert.deepEqual(events.map(e=>e.event??e.name),entries.map(row=>row.event));
    assert.ok(files.get(folder+'events.json').includes('Turn <east> & wait.'));
    assert.ok(files.has(folder+'clip-1'+ext));
    assert.equal([...files.keys()].filter(path=>/\.(?:webm|mp4|ogv)$/u.test(path)).length,2);
    if(format==='film-pack'){
      assert.equal(events[0].sha256,take.preview.sha256);
      assert.equal(events[0].file,events[2].file);
      assert.ok(files.get(folder+'clip-1.vtt').includes('Turn &lt;east&gt; &amp; wait.'));
      assert.equal(events[1].captions,undefined);
    }
  }
});

test('choose a cut, try the next tap, rearrange the scenes and save another version on a phone',
  {skip:!video||!chrome,timeout:70000},async t=>{
  const {path,render,pin,p,accessKey,origin,store}=await project(t,true);
  const {take}=await render();
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    await page.request.post(origin+'/studio/sign-in',{headers:{Origin:origin},form:{key:accessKey}});
    const open=await page.goto(origin+path+'?render='+take.id);
    assert.equal(open.status(),200);
    const el=name=>page.locator('#gbset-'+name);
    const fullWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('event').waitFor();
    await fullWidth();
    assert.equal(await el('title').inputValue(),'Private cut');
    await el('title').fill('Lantern crossing');
    await el('event').fill('Light.On');
    await page.locator('input[value="landmark"]').check();
    await el('label').fill(mark.label);
    await el('anchor').selectOption(mark.anchor);
    await el('play').tap();
    await page.waitForFunction(()=>document.querySelector('#gbset-film')?.textTracks[0]?.cues?.length===1);
    await el('step').waitFor();
    assert.match(await el('result').innerText(),/Ended/u);
    assert.equal(await el('marker').innerText(),mark.label);
    await el('step').tap();
    await el('add').tap();
    await el('source').selectOption(pin);
    await el('event').fill('Landing.Quiet');
    await page.locator('input[value="sound"]').check();
    await el('label').fill(sound.label);
    await el('up').tap();
    await el('play').tap();
    await page.waitForFunction(()=>!document.querySelector('#gbset-film').paused);
    await el('skip').tap();
    assert.equal(await el('marker').innerText(),sound.label);
    assert.match(await el('result').innerText(),/Skipped/u);
    await el('step').tap();
    assert.match(await el('result').innerText(),/Step 2 accepted/u);
    await fullWidth();
    await el('save').tap();
    await el('download').waitFor();
    const id=page.url().split('/').at(-1);
    assert.deepEqual(store.sceneSets.get(p,id).entries.map(row=>row.returnCue),[sound,mark]);
    await el('format').selectOption('unreal-scenes');
    assert.match(await el('format-info').innerText(),/Blueprints/u);
    await el('list').locator('button').last().tap();
    assert.equal(await el('event').innerText(),'Light.On');
    await el('edit').tap();
    await el('save').waitFor();
    assert.equal(await el('event').inputValue(),'Light.On');
    await el('event').fill('Landing.Quiet');
    await el('save').tap();
    assert.match(await el('error').innerText(),/different event/u);
    await el('event').fill('Lamp.Lit');
    await el('save').tap();
    await el('download').waitFor();
    const latest=store.sceneSets.get(p,page.url().split('/').at(-1));
    assert.equal(latest.number,2);
    assert.equal(latest.previous,id);
    assert.equal(latest.entries[1].event,'Lamp.Lit');
    assert.equal(store.sceneSets.get(p,id).entries[1].event,'Light.On');
    await fullWidth();
    assert.deepEqual(errors,[]);
  }finally{await app.close();}
});
