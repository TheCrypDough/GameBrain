import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {extract,studio} from './fixtures/scene-studio.mjs';
import {createReviewMedia} from '../src/review-media.mjs';
import {parseCaptions} from '../src/captions.mjs';
import {filmReply,filmSource} from '../src/review-copy/reply.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const ffmpeg=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const track=parseCaptions({label:'Confidential track',language:'en',cues:'00:00.050 --> 00:01.800\nA light goes out. </script> & <i>wait</i>'});

test('feedback matches the exact video, captions and revision and accepts only one short plain observation',()=>{
  const media={id:randomUUID(),sha256:'d'.repeat(64)};
  const revision=randomUUID(),source=filmSource(revision,{media,captions:track});
  assert.notEqual(source,filmSource(randomUUID(),{media,captions:track}));
  assert.notEqual(source,filmSource(revision,{media}));
  assert.notEqual(source,filmSource(revision,{media:{...media,id:randomUUID()},captions:track}));
  const data={format:'gamebrain-feedback-1',key:'b'.repeat(32),source,observation:'I lost the light.',ms:99,muted:false,captions:true};
  const parse=(patch,captions=track)=>filmReply(JSON.stringify({...data,...patch}),source,100,captions);
  assert.equal(parse().view.positionMs,'99');
  assert.equal(parse({ms:0}).view.positionMs,'0');
  assert.throws(()=>parse({},null));
  assert.throws(()=>parse({},{...track,burned:true}));
  for(const patch of [{format:'old'},{source:'f'.repeat(64)},{override:1},{key:[]},{observation:''},{observation:'a'.repeat(321)},
    {observation:'a\u202eb'},{observation:'a\0b'},{ms:100},{ms:'2'},{ms:-1},{ms:5.5},{captions:1},{muted:'true'}])
    assert.throws(()=>parse(patch));
});

async function filmStudio(t,webm=false){
  const dir=await mkdtemp(join(tmpdir(),'gb-return-cut-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const reviewMedia=createReviewMedia({sourceDirectory:dir,storageDirectory:join(dir,'managed')});
  const ctx=await studio(t,{reviewMedia});
  const {store}=ctx;
  const p=store.createProject({title:'Private project name',media:'film',creator:'Secret name',description:'Private direction.'});
  const name='private-name.'+(webm?'webm':'mp4');
  const codec=webm?['-c:v','libvpx','-deadline','realtime']:['-c:v','libx264'];
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'testsrc2=size=384x216:rate=24:duration=2',...codec,'-threads','1',join(dir,name)],{windowsHide:true});
  const add=(label,captions)=>reviewMedia.attach(name,media=>store.addRevision(p,
    {label,destination:'watch',notes:'Private motivation.'},null,media,null,null,{captionTrack:captions}));
  const revision=await add('Secret original',webm?null:track),later=await add('Secret copy',webm?null:track);
  const base='/studio/projects/'+p,detail=base+'/revisions/'+revision;
  const path=detail+'/review-copy';
  return {...ctx,dir,p,base,detail,path,revision,later,original:await readFile(join(dir,name))};
}

async function copy(t,ctx){
  const {send,path,revision,store,p,original,accessKey}=ctx;
  const result=await send(path+'/download',{format:'zip'});
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.match(result.headers.get('content-disposition'),/^attachment; filename="screening-[a-f0-9]{12}\.zip"$/u);
  const zip=await yauzl.fromBufferPromise(Buffer.from(await result.arrayBuffer()),{strictFileNames:true});
  const files={};
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.match(name,/^(?:Watch\.html|picture-[a-f\d]{12}\.(?:mp4|webm)|captions-[a-f\d]{12}\.vtt)$/u);
      assert.ok(!Object.hasOwn(files,name));
      files[name]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close()}
  const film=store.revisionPreview(p,revision);
  assert.equal(Object.keys(files).length,film.captions?3:2);
  assert.deepEqual(files[Object.keys(files).find(k=>k.startsWith('picture-'))],original);
  const html=files['Watch.html'].toString('utf8');
  for(const secret of [p,accessKey,revision,film.media.id,'Private project name','private-name','Secret name',
    'Secret original','Confidential track','Private motivation','Private direction','/studio/'])assert.ok(!html.includes(secret),secret);
  if(film.captions)assert.ok(!html.includes('out. </script>'));
  return (await extract(t,files)).root;
}

test('a WebM screening keeps the whole movie separate, rejects untrusted imports and rechecks the saved bytes',
  {skip:!ffmpeg},async t=>{
    const ctx=await filmStudio(t,true);
    const {p,other,store,revision,dir,path,send,original}=ctx;
    await copy(t,ctx);
    assert.equal((await send(path,undefined,false)).headers.get('location'),'/studio/sign-in');
    const download=path+'/download';
    assert.equal((await send(download)).status,405);
    assert.equal((await send(download,{format:'zip'},false)).status,401);
    assert.equal((await send(download.replace(p,other),{format:'zip'})).status,404);
    assert.equal((await send(download,{format:'zip'},true,'https://example.org')).status,403);
    assert.equal((await send(download,{format:'zip',extra:'x'})).status,400);
    const film=store.revisionPreview(p,revision);
    const entry={format:'gamebrain-feedback-1',key:'a'.repeat(32),source:filmSource(revision,film),observation:'Wait',ms:2000,muted:false,captions:false};
    const save=()=>send(path+'/save',{reply:JSON.stringify(entry)});
    assert.equal((await save()).status,400);
    entry.ms=200;
    await writeFile(join(dir,'managed',film.media.id),Buffer.alloc(original.length));
    assert.equal((await save()).status,409);
    assert.equal((await send(download,{format:'zip'})).status,409);
});

test('a viewer marks a captioned offline MP4, returns one file or text and the creator confirms a note on that cut only',
  {skip:!ffmpeg||!chrome},async t=>{
    const ctx=await filmStudio(t);
    const {store,revision,later,detail,p,path,origin,dir,base,accessKey,send}=ctx;
    const extracted=await copy(t,ctx);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,offline:true});
    const errors=[],net=[];
    page.setDefaultTimeout(8500);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))net.push(r.method())});
    const el=s=>page.locator(s);
    await page.goto(pathToFileURL(join(extracted,'Watch.html')).href);
    await el('#mark:enabled').waitFor();
    await el('#picture').evaluate(async video=>{video.muted=true;await video.play();video.pause();video.currentTime=.875});
    await page.waitForFunction(()=>!document.querySelector('video').seeking);
    assert.deepEqual(await el('#picture').evaluate(v=>[v.videoWidth,v.videoHeight,v.textTracks[0].mode]),[384,216,'showing']);
    await el('#cc').tap();
    await el('#mark').tap();
    assert.match(await el('#status').innerText(),/00:00:00.875 · Muted · Captions off/u);
    await el('#observation').fill('The light changed. <script>alert(1)</script>');
    await el('#prepare').tap();
    const data=await el('#copy').inputValue();
    const note=JSON.parse(data);
    assert.deepEqual([note.ms,note.muted,note.captions],[875,true,false]);
    assert.equal(await el('#prepare').isEnabled(),false);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const destination=join(dir,'feedback.json');
    const [saved]=await Promise.all([page.waitForEvent('download'),el('#download').tap()]);
    await saved.saveAs(destination);
    assert.equal(await readFile(destination,'utf8'),data);
    await el('#observation').fill('A later thought.');
    assert.ok(await el('#return').isHidden());
    assert.equal(await el('#copy').inputValue(),'');
    assert.deepEqual(net,[]);
    const owner=await browser.newPage({viewport:{width:375,height:820},hasTouch:true});
    owner.setDefaultTimeout(9000);
    owner.on('pageerror',e=>errors.push(e.message));
    await owner.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await owner.goto(origin+detail+'/preview');
    await owner.locator('a[href$="/review-copy"]').tap();
    await owner.waitForURL(origin+path);
    const otherPath=path.replace(revision,later);
    assert.equal((await send(otherPath+'/save',{reply:data})).status,409);
    const inspect=async()=>{
      await owner.locator('#return button').tap();
      await owner.waitForURL(origin+path+'/read');
      await owner.locator('button[data-jump]:enabled').waitFor();
      assert.equal(await owner.locator('#check blockquote').innerText(),note.observation);
      assert.equal(await owner.locator('[data-film-moment]').getAttribute('data-film-moment'),'875');
      assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    };
    await owner.locator('input[type=file]').setInputFiles(destination);
    await inspect();
    await owner.locator('#check a').tap();
    await owner.locator('#return textarea').fill(data);
    await inspect();
    await owner.locator('#check button').tap();
    await owner.waitForURL(origin+base+'/canvas?note=*');
    const id=new URL(owner.url()).searchParams.get('note'),pinned=store.canvasNote(p,id);
    assert.equal(pinned.revision_id,revision);
    assert.equal(pinned.position_ms,875);
    assert.match(pinned.body,/Self-reported/u);
    assert.deepEqual(store.firstScreenings.list(p,revision),[]);
    assert.equal((await send(path+'/save',{reply:data})).headers.get('location'),base+'/canvas?note='+id);
    assert.equal((await send(path+'/save',{reply:JSON.stringify({...note,observation:'Different'})})).status,409);
    assert.equal(store.missions.list(p,1).length,0);
    assert.deepEqual(errors,[]);
});
