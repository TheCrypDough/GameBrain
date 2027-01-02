import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {extract,studio,unzip} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createReviewMedia} from '../src/review-media.mjs';
import {parseCaptions} from '../src/captions.mjs';
import {reviewBuild} from '../src/review-copy/game.mjs';
import {assemblePlayableFilm} from '../src/playable-film.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {initial} from '../src/levels/track.mjs';
import {filmReply,filmSource,points} from '../src/review-copy/reply.mjs';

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
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'games')});
  const libraryFiles=createLibraryFiles({sourceDirectory:dir,storageDirectory:join(dir,'library')});
  const ctx=await studio(t,{reviewMedia,webBuilds,libraryFiles});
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
  return {...ctx,webBuilds,reviewMedia,libraryFiles,name,dir,p,base,detail,path,revision,later,original:await readFile(join(dir,name))};
}

async function copy(t,ctx){
  const {send,path,revision,store,p,original,accessKey}=ctx;
  const result=await send(path+'/download',{format:'zip'});
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.match(result.headers.get('content-disposition'),/^attachment; filename="screening-[a-f0-9]{12}\.zip"$/u);
  const files=await unzip(result,/^(?:Watch\.html|picture-[a-f\d]{12}\.(?:mp4|webm)|captions-[a-f\d]{12}\.vtt)$/u);
  const film=store.revisionPreview(p,revision);
  assert.equal(Object.keys(files).length,film.captions?3:2);
  assert.deepEqual(files[Object.keys(files).find(k=>k.startsWith('picture-'))],original);
  const html=files['Watch.html'].toString('utf8');
  for(const secret of [p,accessKey,revision,film.media.id,'Private project name','private-name','Secret name',
    'Secret original','Confidential track','Private motivation','Private direction','/studio/'])assert.ok(!html.includes(secret),secret);
  if(film.captions)assert.ok(!html.includes('out. </script>'));
  return (await extract(t,files)).root;
}

test('screen a WebM from a Library pin once, keep the private review after unpin and discard conflicting copies',
  {skip:!ffmpeg},async t=>{
    const {store,p,other,dir,original,base,send,reviewMedia,libraryFiles,name}=await filmStudio(t,true);
    const {readdir}=await import('node:fs/promises');
    const pin=await libraryFiles.attach(name,file=>store.library.save(null,{title:'Desk',label:'Take 2',rights:'Review',credit:'Team'},file));
    const books=store.pinReviews;
    const {versionId:id,assetId}=pin;
    const path=base+'/content/frame-notes/'+id+'/screen';
    assert.equal((await send(path)).status,404);
    store.library.pin(p,assetId,id);
    const source=books.source(p,id);
    const fields={label:'Review this moment',digest:source.sha256,confirm:'yes',focus:'When did you notice?'};
    assert.equal((await send(path.replace(p,other),fields)).status,404);
    assert.equal((await send(path,fields,false)).status,401);
    assert.equal((await send(path,fields,true,'https://example.org')).status,403);
    assert.equal((await send(path+'?cover='+id)).status,400);
    assert.equal((await send(path,{...fields,digest:'0'.repeat(64)})).status,409);
    assert.equal((await send(path,{...fields,confirm:'no'})).status,400);
    const reviewFiles=()=>readdir(join(dir,'managed'));
    const count=(await reviewFiles()).length;
    assert.equal((await send(path,{...fields,label:'Secret original'})).status,409);
    assert.equal(books.find(p,id),null);
    assert.equal((await reviewFiles()).length,count);
    const both=await Promise.all([send(path,fields),send(path,fields)]);
    const saved=books.find(p,id);
    for(const reply of both)assert.equal(reply.headers.get('location'),base+'/canvas?revision='+saved.id);
    assert.equal((await reviewFiles()).length,count+1);
    assert.equal(store.hostedPreview(p,saved.id),undefined);
    assert.equal(saved.media.type,'video/webm');
    assert.equal(saved.media.sha256,source.sha256);
    assert.notEqual(saved.media.id,source.id);
    assert.equal(books.original(other,saved.id),undefined);
    assert.equal(books.original(p,saved.id).pin,id);
    assert.equal(books.find(other,id),null);
    const url=base+'/finish?revision='+saved.id;
    assert.match(await (await send(url)).text(),/Source and frame notes/);
    store.library.unpin(p,id);
    assert.equal(books.original(p,saved.id).pinned,0);
    assert.equal((await send(path,fields)).status,404);
    assert.match(await (await send(url)).text(),/video was unpinned/);
    const preview=store.revisionPreview(p,saved.id);
    await reviewMedia.verify(preview.media);
    assert.deepEqual(await readFile(join(dir,'managed',preview.media.id)),original);
    store.library.pin(p,assetId,id);
    assert.equal((await send(path,fields)).headers.get('location'),base+'/canvas?revision='+saved.id);
    await writeFile(join(dir,'managed',preview.media.id),Buffer.alloc(original.length));
    assert.equal((await send(path,fields)).status,409);
    assert.equal((await send(path)).status,409);
  });

test('a pin cannot change or be withdrawn while its private screening copy is being checked',{skip:!ffmpeg},async t=>{
  const {store,p,dir,base,send,reviewMedia,libraryFiles,name}=await filmStudio(t);
  const {readdir}=await import('node:fs/promises');
  const pin=await libraryFiles.attach(name,file=>store.library.save(null,{title:'Desk',label:'V1',credit:'Crew',rights:'Private'},file));
  const {versionId:id,assetId}=pin;
  store.library.pin(p,assetId,id);
  const file=store.pinReviews.source(p,id);
  const count=(await readdir(join(dir,'managed'))).length;
  const post=()=>send(base+'/content/frame-notes/'+id+'/screen',{label:'Choose a beat',digest:file.sha256,confirm:'yes',focus:''});
  const inspect=reviewMedia.measureVideo.bind(reviewMedia);
  reviewMedia.measureVideo=async media=>{
    store.library.unpin(p,id);
    return inspect(media);
  };
  assert.equal((await post()).status,404);
  assert.equal((await readdir(join(dir,'managed'))).length,count);
  store.library.pin(p,assetId,id);
  const copy=libraryFiles.withVerifiedVersion.bind(libraryFiles);
  libraryFiles.withVerifiedVersion=(source,use)=>copy(source,async (...args)=>{
    await use(...args);
    await writeFile(join(dir,'library',id),Buffer.alloc(file.size));
  });
  assert.equal((await post()).status,409);
  assert.equal(store.pinReviews.find(p,id),null);
  assert.equal((await readdir(join(dir,'managed'))).length,count);
});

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
    await owner.goto(origin+base+'/finish');
    await owner.locator('#find-reply summary').tap();
    await owner.locator('#find-reply input[type=file]').setInputFiles(destination);
    await owner.locator('#find-reply button').tap();
    await owner.waitForURL(origin+base+'/finish/find');
    await owner.locator('button[data-jump]:enabled').waitFor();
    assert.equal(await owner.locator('#check form').getAttribute('action'),path+'/save');
    assert.equal(await owner.locator('[data-film-moment]').getAttribute('data-film-moment'),'875');
    assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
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
    await owner.locator('[data-retest-links]').getByText('Check this note').tap();
    await owner.waitForURL(origin+base+'/checks/'+id);
    assert.equal(await owner.getByText('Marked at 0.875 s',{exact:true}).count(),1);
    assert.equal(await owner.locator('[data-original]').getAttribute('href'),base+'/canvas?note='+id);
    await owner.setViewportSize({width:320,height:760});
    assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await owner.locator('[name=result][value=reproduced]').check();
    await owner.locator('[name=observed]').fill('The final word vanished on the cut.');
    await owner.getByText('Save check',{exact:true}).tap();
    await owner.locator('#previous article:target').waitFor();
    const checkUrl=owner.url();
    const entry=store.noteChecks.get(p,id).history[0];
    assert.equal(entry.finding_id,null);
    assert.equal(entry.task_id,null);
    await owner.locator('[data-finding] summary').tap();
    await owner.locator('[name=title]').fill('Cut hides caption');
    await owner.locator('[name=expected]').fill('Show the word until the line ends.');
    await owner.locator('[data-finding] button').tap();
    await owner.waitForURL(origin+base+'/workbench/*');
    const finding=store.noteChecks.get(p,id).history[0].finding_id;
    assert.equal(owner.url(),origin+base+'/workbench/'+finding);
    const {item}=store.workbench.details(p,finding);
    assert.equal(item.revision_id,revision);
    assert.equal(item.frame_ms,null);
    assert.equal(item.observed,entry.observed);
    assert.ok(!(await owner.locator('body').innerText()).includes(note.observation));
    store.workbench.retest(p,finding,{revisionId:later,result:'passed',notes:'The word stays up now.'});
    assert.equal(store.workbench.details(p,finding).retests[0].result,'passed');
    await owner.getByText('Original check',{exact:true}).tap();
    await owner.waitForURL(checkUrl);
    assert.equal(await owner.locator('#previous article:target a').getAttribute('href'),base+'/workbench/'+finding);
    const [again]=await Promise.all([owner.waitForEvent('popup'),owner.locator('[data-original]').tap()]);
    await again.waitForURL(origin+base+'/canvas?note='+id);
    await again.locator('[data-retest-links]').waitFor();
    assert.equal(await again.evaluate(()=>opener===null),true);
    await again.close();
    assert.equal(owner.url(),checkUrl);
    assert.equal(store.canvasNote(p,id).position_ms,875);
    assert.match(pinned.body,/Self-reported/u);
    assert.deepEqual(store.firstScreenings.list(p,revision),[]);
    assert.equal((await send(path+'/save',{reply:data})).headers.get('location'),base+'/canvas?note='+id);
    assert.equal((await send(path+'/save',{reply:JSON.stringify({...note,observation:'Different'})})).status,409);
    assert.equal(store.missions.list(p,1).length,0);
    assert.deepEqual(errors,[]);
});

async function playCopy(t,{origin,send,path,privateIds},original){
  const page=await send(path);
  assert.equal(page.status,200);
  assert.match(await page.text(),/Download playtest ZIP/u);
  const result=await send(path+'/download',{format:'zip'});
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.match(result.headers.get('content-disposition'),/^attachment; filename="playtest-[a-f0-9]{12}\.zip"$/u);
  const files=await unzip(result,/^(?:Feedback|Play-[a-f0-9]{12})\.html$/u);
  assert.equal(Object.keys(files).length,2);
  const player=Object.keys(files).find(name=>name.startsWith('Play-'));
  assert.deepEqual(files[player],original);
  const html=files['Feedback.html'].toString();
  assert.ok(html.includes('href="./'+player+'"'));
  for(const secret of [origin,'/studio/','Private motivation',...privateIds])assert.ok(!html.includes(secret),secret);
  return (await extract(t,files)).root;
}

test('an ordinary uploaded page cannot obtain an offline playtest, even if it copies a Studio player',async t=>{
  const ctx=await gameStudio(t);
  const {path,send,revision,store,p,other,webBuilds,original,dir}=ctx;
  const clone=await webBuilds.assemble([{path:'index.html',content:original}],build=>
    store.addRevision(p,{label:'Unsigned sibling',destination:'browser',notes:'Private'},null,null,build));
  const copy=path.replace(revision,clone);
  assert.equal((await send(copy)).status,409);
  assert.equal((await send(copy+'/download',{format:'zip'})).status,409);
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path+'/download',{format:'zip'},false)).status,401);
  assert.equal((await send(path+'/download',{format:'zip'},true,'https://example.org')).status,403);
  assert.equal((await send(path+'/download')).status,405);
  const {build}=store.revisionWebBuild(p,revision);
  const {source}=reviewBuild(store,p,revision);
  const data={format:'gamebrain-feedback-1',source,key:'c'.repeat(32),point:'start',observation:'Where is the ramp?'};
  const save=patch=>send(path+'/save',{reply:JSON.stringify({...data,...patch})});
  for(const point of ['constructor','__proto__','unknown',0,false,{}])assert.equal((await save({point})).status,400);
  assert.equal((await save({ms:0})).status,400);
  assert.equal((await save({source:'a'.repeat(64)})).status,409);
  assert.equal((await save({})).status,303);
  await writeFile(join(dir,build.id,'index.html'),Buffer.alloc(original.length));
  assert.equal((await save({key:'e'.repeat(32)})).status,409);
  assert.equal((await send(path+'/download',{format:'zip'})).status,409);
});

async function gameStudio(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-offline-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const webBuilds=createWebBuilds({storageDirectory:dir});
  const ctx=await studio(t,{webBuilds});
  const {store,send}=ctx;
  const p=store.createProject({title:'Private project name',media:'game',creator:'Secret name',description:'Private direction.'});
  const base='/studio/projects/'+p;
  const take=store.levels.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,data:initial,sources:[]});
  const result=await send(base+'/levels/'+take.id+'/build',{data:JSON.stringify({label:'Hidden label'})});
  assert.equal(result.status,201);
  const {id:revision}=await result.json();
  const {build}=store.revisionWebBuild(p,revision);
  const original=await readFile(join(dir,build.id,'index.html'));
  const path=base+'/revisions/'+revision+'/play-copy';
  const privateIds=[p,build.id,take.id,revision,ctx.accessKey,'Private direction','Hidden label'];
  return {...ctx,dir,base,webBuilds,p,revision,path,original,privateIds};
}

async function tryBuild(t,ctx,point,play){
  const {store,revision,p,path,origin,base,accessKey,send}=ctx;
  const root=await playCopy(t,ctx,ctx.original);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--mute-audio']});
  t.after(()=>browser.close());
  const errors=[],net=[];
  const device=await browser.newContext({viewport:{width:320,height:740},hasTouch:true,offline:true});
  device.setDefaultTimeout(9000);
  device.on('weberror',e=>errors.push(e.error().message));
  device.on('request',r=>{if(!/^(file|data|blob):/u.test(r.url()))net.push(r.method())});
  const form=await device.newPage();
  await form.goto(pathToFileURL(join(root,'Feedback.html')).href);
  assert.ok(await form.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [game]=await Promise.all([device.waitForEvent('page'),form.locator('.launch a').tap()]);
  await game.waitForLoadState();
  assert.equal(await game.evaluate(()=>window.opener),null);
  await play(game);
  await game.close();
  await form.locator('#point').selectOption(point);
  await form.locator('#observation').fill('I tried <b>twice</b> before I got it.');
  await form.locator('#prepare').tap();
  const text=await form.locator('#copy').inputValue();
  const note=JSON.parse(text);
  assert.equal(note.point,point);
  assert.deepEqual(Object.keys(note).sort(),['format','key','observation','point','source']);
  await form.locator('#point').selectOption('ending');
  assert.equal(await form.locator('#copy').inputValue(),'');
  assert.ok(await form.locator('#return').isHidden());
  assert.deepEqual(net,[]);
  const owner=await browser.newPage({viewport:{width:375,height:820},hasTouch:true});
  owner.setDefaultTimeout(9000);
  await owner.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const finder=base+'/finish';
  await owner.goto(origin+finder);
  await owner.locator('#find-reply summary').tap();
  await owner.locator('#find-reply textarea').fill(text);
  await owner.locator('#find-reply button').tap();
  await owner.waitForURL(origin+finder+'/find');
  assert.equal(await owner.locator('#check form').getAttribute('action'),path+'/save');
  assert.equal(await owner.locator('#check .cue-change').innerText(),points[point]);
  assert.equal(store.missions.list(p,1).length,0);
  const wrong=finder.replace(p,ctx.other);
  assert.equal((await owner.request.post(origin+wrong+'/find',{headers:{origin},multipart:{text}})).status(),409);
  await owner.goto(origin+path.replace(/play-copy$/u,'play'));
  await owner.locator('a[href$="/play-copy"]').tap();
  await owner.waitForURL(origin+path);
  await owner.locator('#return textarea').fill(text);
  await owner.locator('#return button').tap();
  await owner.waitForURL(origin+path+'/read');
  assert.equal(await owner.locator('#check blockquote').innerText(),note.observation);
  assert.equal(await owner.locator('#check .cue-change').innerText(),points[point]);
  assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await owner.locator('#check button').tap();
  await owner.waitForURL(origin+base+'/canvas?note=*');
  const id=new URL(owner.url()).searchParams.get('note'),saved=store.canvasNote(p,id);
  assert.equal(saved.revision_id,revision);
  assert.equal(saved.position_ms,null);
  assert.ok(saved.body.includes(points[point]));
  assert.equal((await send(path+'/save',{reply:text})).headers.get('location'),base+'/canvas?note='+id);
  assert.equal(store.missions.list(p,1).length,0);
  assert.deepEqual(errors,[]);
}

test('a phone playtest carries the exact game, starts a jump offline and returns a private observation',
  {skip:!chrome,timeout:38000},async t=>{
    const ctx=await gameStudio(t);
    await tryBuild(t,ctx,'move',async game=>{
      await game.locator('[data-lv-pad=jump]').tap();
      await game.keyboard.press('ArrowRight');
    });
});

test('a playable movie keeps its original captions, choice, ending and player offline alongside the form',
  {skip:!ffmpeg||!chrome,timeout:38000},async t=>{
    const ctx=await filmStudio(t);
    const {store,p,base,webBuilds,reviewMedia,send,accessKey}=ctx;
    const renderId=randomUUID(),preview=store.revisionPreview(p,ctx.revision).media;
    const renders=new Map([[renderId,{preview,captions:track}]]);
    const graph={title:'Open the shutters',opening:'s1',scenes:[
      {id:'s1',label:'Dawn',renderId,choices:[{label:'Look outside',next:'s2'},{label:'Stay here',next:'s3'}]},
      {id:'s2',label:'Outside',renderId,choices:[]},{id:'s3',label:'Inside',renderId,choices:[]}
    ]};
    const revision=await assemblePlayableFilm({graph,renders},{webBuilds,reviewMedia},build=>
      store.addRevision(p,{label:'Private label',destination:'browser',notes:'Secret'},null,null,build));
    const path=base+'/revisions/'+revision+'/play-copy';
    const original=Buffer.from(await (await send(base+'/revisions/'+revision+'/play/export?format=html')).arrayBuffer());
    const privateIds=[p,revision,renderId,accessKey,'Private label',preview.id,'Open the shutters'];
    await tryBuild(t,{...ctx,revision,path,original,privateIds},'choice',async game=>{
      await game.locator('#start-film').tap();
      await game.getByRole('button',{name:'Look outside'}).tap();
      assert.equal(await game.locator('#scene-title').innerText(),'Outside');
      await game.waitForFunction(()=>document.querySelector('track')?.readyState===2);
      assert.deepEqual(await game.locator('track').evaluate(node=>[node.track.mode,node.track.cues.length]),['showing',1]);
      await game.getByRole('heading',{name:'The end'}).waitFor();
    });
});
