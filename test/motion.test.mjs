import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {board,example,timeline,revision,formats,frameAt,score,vector,layoutPlan} from '../src/motion/board.mjs';

const values=changes=>({...example,...changes});
const normalized=changes=>board(values(changes));
const id=randomUUID;
const hash=data=>createHash('sha256').update(data).digest('hex');
test('a launch film has three numbered beats, explicit screens, editable timing and one isolated number',()=>{
  const plan=normalized();
  assert.deepEqual(formats,{landscape:[1280,720],portrait:[720,1280],square:[1080,1080],feed:[1080,1350]});
  assert.deepEqual(timeline(plan).map(s=>[s.number,s.start,s.end]),[[1,0,72],[2,72,168],[3,168,240]]);
  const changed=normalized({counter:'17'});
  assert.deepEqual(revision(plan,changed),{fields:['counter'],shots:[2]});
  assert.deepEqual(revision(plan,normalized({type:'poster'})).shots,[1,2,3]);
  assert.deepEqual(revision(plan,normalized({hook:'A different beginning.'})).shots,[1]);
  for(const frame of [0,58,71,168,200,239])assert.deepEqual(frameAt(plan,frame),frameAt(changed,frame));
  assert.equal(frameAt(plan,126).value,2);
  assert.equal(frameAt(changed,126).value,17);
  const custom=normalized({opening:'65',demo:'80',closing:'66',rise:'13',settle:'42',counter:'100'});
  assert.deepEqual(timeline(custom).map(s=>s.end),[65,145,211]);
  assert.equal(frameAt(custom,78).value,0);
  assert.equal(frameAt(custom,107).value,100);
  for(let f=65;f<145;f++){
    const row=frameAt(custom,f);
    if(row.showUnit)assert.equal(row.value,100);
    assert.equal(row.showUnit,f>=107);
  }
  for(const n of [-1,211,2.5,NaN])assert.throws(()=>frameAt(custom,n));
  assert.deepEqual(layoutPlan(custom,'portrait').width,720);
  assert.deepEqual(layoutPlan(custom,'portrait').height,1280);
  assert.throws(()=>layoutPlan(custom,'phone'));
});
test('a mark uses only a small SVG path. No documents, URLs or active content',()=>{
  assert.deepEqual(vector('M0 0 L 100 2 80 90 Z'),'M0 0 L 100 2 80 90 Z');
  assert.equal(vector('M5,5c1,2 -5,3 4,6 z'),'M5,5c1,2 -5,3 4,6 z');
  for(const path of ['<svg onload=run()>','<path d="M0 0"/>','url(https://x)','M 0 0 C1 3 Z','M0 0A10 7 0 2 0 22 33',
    'M0 0 L10000000 10 Z','Z','M0 0L1','M00,,,30','x'.repeat(3000)])assert.throws(()=>vector(path),path.slice(0,20));
  for(const data of [{counter:'-2'},{counter:'12e3'},{counter:'09'},{ink:'#19191g'},{accent:example.ink},{hook:'One\nTwo'},
    {opening:'13'},{demo:'80',settle:'79'},{demo:'99',rise:'21',settle:'14'},{type:'untrusted'},{mark:'http://a'},
    {art:'file.png'},{url:'extra'},{score:'generated'},{hook:'x'.repeat(180)},{title:'\udcff'}])assert.throws(()=>normalized(data));
  assert.equal(normalized({logo:id()}).logo.length,36);
});
test('music and designed effects are a separate pass with exact sample count and no counter dependency',()=>{
  const b=normalized(),changed=normalized({counter:'800'});
  const pcm=score(b,'mix');
  assert.equal(pcm.length,480000);
  assert.equal(hash(pcm),hash(score(changed,'mix')));
  assert.ok(pcm.some(x=>Math.abs(x)>2000));
  assert.ok(pcm.every(x=>Math.abs(x)<31100));
  assert.equal(pcm.at(-1),0);
  assert.ok(score(b,'silent').every(x=>x===0));
  assert.throws(()=>score(b,'speech'));
});

import {openStudio} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sceneExample,rubric} from '../src/story-lab/scene.mjs';
import {signatures} from '../src/motion/manifest.mjs';
const refuses=status=>e=>e.status===status;
function projects(s){
  const create=media=>s.createProject({title:'Water',description:'Original clip',creator:'Film team',media});
  return {p:create('film'),other:create('game')};
}
const make=(changes={},parent='',story='')=>({id:id(),parent,story,...values(changes)});
const consent={rights:'yes',number:'yes',storyboard:'yes'};
const approve=(m,p,t)=>m.approve(p,t.id,{...consent,stamp:t.stamp});
const runtime='Chromium 146.0.1';
test('board approval binds the number and image to one revision, survives schema 123 and never runs a mission',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-motion-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const file=join(dir,'studio.sqlite'),old=openStudio(file);
  const {p,other}=projects(old);
  const logo=id(),art=old.library.save(null,{title:'Private mark',label:'Approved draft',rights:'Personal'},
    {kind:'image',id:logo,sha256:'8'.repeat(64),size:200,preview:'image/png',filename:'private.png'});
  old.library.pin(p,art.assetId,logo);
  old.close();
  const raw=new DatabaseSync(file);
  raw.exec('DROP TABLE motion_film; DROP TABLE motion_shot; DROP TABLE motion_board; PRAGMA user_version=123;');
  raw.close();
  const store=openStudio(file),m=store.motion;
  const data=make({logo,brand:'Internal only',counter:'850'});
  try{
    assert.throws(()=>m.save(other,data),refuses(409));
    const a=m.save(p,data);
    assert.equal(a.version,1);
    assert.equal(a.current,true);
    assert.equal(a.approved,false);
    assert.equal(m.save(p,data).id,a.id);
    assert.equal(m.list(p).length,1);
    assert.throws(()=>m.open(other,a.id),refuses(404));
    assert.throws(()=>m.save(p,{...data,counter:'35'}),refuses(409));
    assert.throws(()=>m.approved(p,a.id,a.stamp),refuses(409));
    assert.throws(()=>m.approve(p,a.id,{...consent,stamp:a.stamp,rights:''}),refuses(400));
    assert.throws(()=>m.approve(p,a.id,{...consent,stamp:'stale'}),refuses(409));
    const ok=approve(m,p,a);
    assert.equal(ok.approved,true);
    assert.equal(approve(m,p,a).approvedAt,ok.approvedAt);
    const review=studioWorkReview(store,p,'clip.'+a.id);
    assert.doesNotMatch(JSON.stringify(review),/Internal only|Private mark|private\.png/);
    assert.doesNotMatch([review.title,review.question,...review.assembly].join(' '),/850/);
    assert.equal(review.crew.length,4);
    const b=m.save(p,make({logo,brand:'Internal only',counter:'851'},a.id));
    assert.equal(b.parent,a.id);
    assert.equal(b.approved,false);
    assert.equal(b.version,2);
    assert.deepEqual(b.changes,{fields:['counter'],shots:[2]});
    const before=signatures(ok,'portrait',runtime);
    const after=signatures(b,'portrait',runtime);
    assert.deepEqual(before.map((s,i)=>s===after[i]),[true,false,true]);
    assert.notEqual(signatures(ok,'landscape',runtime)[1],before[1]);
    assert.notEqual(signatures(ok,'portrait',runtime+'0')[2],before[2]);
    assert.throws(()=>m.save(p,make({},a.id)),refuses(409));
    assert.throws(()=>m.approved(p,a.id,a.stamp),refuses(409));
    assert.equal(m.open(p,a.id).plan.counter,850);
    approve(m,p,b);
    assert.equal(store.missions.list(p,12).length,0);
  }finally{store.close()}
  const again=openStudio(file);
  try{
    const [b]=again.motion.list(p);
    assert.equal(b.version,2);
    const reopened=again.motion.open(p,b.id);
    assert.equal(reopened.plan.counter,851);
    assert.equal(reopened.approved,true);
    again.library.unpin(p,logo);
    assert.throws(()=>again.motion.approved(p,b.id,reopened.stamp),refuses(409));
    assert.equal(again.motion.open(p,b.id).available,false);
    again.library.pin(p,art.assetId,logo);
    assert.equal(again.motion.approved(p,b.id,reopened.stamp).available,true);
  }finally{again.close()}
});
test('a clip linked to an approved scene pauses when a newer take appears. No prose is carried into the graphic',t=>{
  const store=openStudio(':memory:'),{p,other}=projects(store);
  t.after(()=>store.close());
  const lab=store.storyLab,m=store.motion;
  const take=lab.save(p,{id:id(),fact:null,parent:null,scene:{...sceneExample,prose:'Hidden interview'}});
  const review=id();
  const ref=take.id+'.'+review;
  assert.throws(()=>m.save(p,make({},'',ref)));
  lab.review(p,take.id,{id:review,prior:null,decision:'approve',note:'Only in the lab',
    answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']))});
  assert.throws(()=>m.save(other,make({},'',ref)));
  const a=approve(m,p,m.save(p,make({},'',ref)));
  assert.doesNotMatch(JSON.stringify(a),/Hidden interview|Only in the lab|her brother/);
  assert.equal(a.story,ref);
  assert.throws(()=>m.save(p,make({},a.id,'')),refuses(409));
  lab.save(p,{id:id(),fact:null,parent:take.id,scene:{...sceneExample,secret:'A new fact'}});
  assert.equal(m.open(p,a.id).available,false);
  assert.throws(()=>m.approved(p,a.id,a.stamp),refuses(409));
});

import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {StudioError} from '../src/studio-fields.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM,enabled=chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const run=promisify(execFile);
async function area(t){
  const root=await mkdtemp(join(tmpdir(),'gb-short-'));
  const stores=[];
  t.after(async()=>{
    for(const s of stores)try{s.close()}catch(e){if(!/closed|not open/i.test(e.message))throw e}
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const storageDirectory=join(root,'library'),scratchRoot=join(root,'scratch'),db=join(root,'studio.sqlite');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const printer=createFilmPrinter({browser:chrome,enabled:true,scratchRoot});
  const start=()=>{const current=openStudio(db);stores.push(current);return current};
  const store=start();
  const {p,other}=projects(store);
  const path=o=>join(storageDirectory,o.versionId);
  const render=(m,take,format='landscape',sound='mix',check=()=>{})=>printer.motion({key:take.id,stamp:take.stamp,
    projectId:p,studio:m,libraryFiles,format,sound,check});
  return {store,start,printer,storageDirectory,libraryFiles,p,other,render,scratchRoot,path};
}
async function decode(path,video){
  const args=video?['-an','-f','framemd5','-threads','1']:['-vn','-ac','1','-ar','48000','-f','s16le'];
  const {stdout}=await run('ffmpeg',['-v','error','-nostdin','-threads','2','-i',path,...args,'pipe:1'],
    {windowsHide:true,encoding:'buffer',maxBuffer:3000000,timeout:30000});
  if(!video)return new Int16Array(stdout.buffer,stdout.byteOffset,stdout.length/2);
  return stdout.toString().trim().split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(s=>s.split(',').at(-1).trim());
}
const short={opening:'48',demo:'72',closing:'48'};
test('stop after one checkpoint, restart and resume, then isolate exactly the revised shot in two real MP4s',
  {skip:!enabled,timeout:135000},async t=>{
  const {store,p,start,printer,render,scratchRoot,path,storageDirectory}=await area(t);
  const a=approve(store.motion,p,store.motion.save(p,make(short)));
  try{
    await assert.rejects(render(store.motion,a,'portrait','mix',()=>{
      if(printer.progress(a.id)?.done>=48&&store.motion.open(p,a.id).shots.length)
        throw new StudioError('Stop after the hook.',409);
    }),/Stop after the hook/);
    assert.equal(printer.progress(a.id),null);
    assert.equal(store.motion.open(p,a.id).films.length,0);
    assert.equal(store.motion.open(p,a.id).shots.length,1);
    assert.deepEqual(await readdir(scratchRoot),[]);
  }finally{store.close()}
  const s=start(),m=s.motion;
  await render(m,a,'portrait');
  const one=m.open(p,a.id);
  assert.equal(one.films.length,1);
  const [first]=one.films;
  assert.equal(first.report.closed,true);
  assert.equal(first.report.status,'verified');
  assert.deepEqual(first.report.shots.map(r=>r.reused),[true,false,false]);
  assert.ok(first.report.shots.every(r=>r.input.length===64&&r.sha256.length===64));
  assert.ok(first.report.elapsed>0&&first.report.elapsed<=first.report.budget);
  assert.equal(first.report.sound,'mix');
  const edits=s.library.edits;
  const edit=edits.save(p,{main:first.id,id:id(),title:'Rework',fps:24,from:0,to:168,format:'portrait'});
  assert.deepEqual(edits.shots.sourcePlan(p,edit),[0,48,120]);
  assert.equal(first.report.width,720);
  const info=await inspectMedia(path(first));
  const [v,audio]=info.streams;
  assert.deepEqual([v.width,v.height,v.frameCount,v.frameRate,audio.sampleRate],[720,1280,168,'24/1',48000]);
  assert.equal(hash(await readFile(path(first))),first.sha256);
  await render(m,a,'portrait');
  assert.equal(m.open(p,a.id).films.length,1);
  const next=approve(m,p,m.save(p,make({...short,counter:'1593'},a.id)));
  await render(m,next,'portrait');
  const [second]=m.open(p,next.id).films;
  assert.deepEqual(second.report.shots.map(r=>r.reused),[true,false,true]);
  assert.deepEqual(second.report.shots.map((r,i)=>r.sha256===first.report.shots[i].sha256),[true,false,true]);
  const frames=await decode(path(first),true),changed=await decode(path(second),true);
  assert.equal(frames.length,168);
  assert.equal(changed.length,168);
  assert.deepEqual(frames.slice(0,48),changed.slice(0,48));
  assert.deepEqual(frames.slice(120),changed.slice(120));
  assert.notDeepEqual(frames.slice(48,120),changed.slice(48,120));
  const sound=await decode(path(first),false);
  assert.ok(sound.some(v=>v>2600));
  assert.equal(hash(sound),hash(await decode(path(second),false)));
  await render(m,next,'portrait','silent');
  const [silence]=m.open(p,next.id).films;
  assert.ok(silence.report.shots.every(s=>s.reused));
  assert.ok((await decode(path(silence),false)).every(n=>Math.abs(n)<=1));
  assert.deepEqual(await decode(path(silence),true),changed);
  assert.equal((await readdir(storageDirectory)).length,7);
  await render(m,next,'feed','silent');
  const [feed]=m.open(p,next.id).films;
  assert.deepEqual([feed.report.width,feed.report.height,feed.report.frames],[1080,1350,168]);
  assert.ok(feed.report.shots.every(shot=>!shot.reused));
  const third=approve(m,p,m.save(p,make({...short,counter:'998'},next.id)));
  const hook=one.shots[0];
  s.library.unpin(p,hook.id);
  await assert.rejects(render(m,third,'portrait'),refuses(409));
  s.library.pin(p,hook.assetId,hook.id);
  await writeFile(path(hook),'altered');
  await assert.rejects(render(m,third,'portrait'),refuses(409));
  assert.equal(m.open(p,third.id).films.length,0);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';

async function host(t){
  const ctx=await area(t);
  const {p,store,libraryFiles,printer}=ctx;
  const key=id();
  const server=createStudioServer({accessKey:key,store,libraryFiles,filmPrinter:printer,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const end=once(server,'close');server.close();server.closeAllConnections();await end});
  const origin='http://127.0.0.1:'+server.address().port,root='/studio/projects/'+p,base=root+'/content/launch-clips';
  let cookie='';
  const send=(path,body,signed=true,from=origin)=>fetch(origin+path,{redirect:'manual',method:body?'POST':'GET',
    headers:{origin:from,cookie:signed?cookie:''},body:body?new URLSearchParams(body):undefined});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,root,base,origin,key,send};
}
test('the private launch route binds one board, rejects extra fields and never approves or prints on read',async t=>{
  const {base,p,send,other,store}=await host(t);
  const draft=make({hook:'Close </script><script>fail()</script>'});
  assert.equal((await send(base,null,false)).status,303);
  assert.equal((await send(base,draft,false)).status,401);
  assert.equal((await send(base,draft,true,'https://other.invalid')).status,403);
  assert.equal((await send(base,{...draft,directives:'never'})).status,400);
  assert.equal((await send(base,{...draft,mark:'<svg />'})).status,400);
  const file=base+'/'+draft.id;
  assert.equal((await send(base,draft)).headers.get('location'),file);
  assert.equal((await send(base,draft)).headers.get('location'),file);
  assert.equal((await send(file.replace(p,other))).status,404);
  assert.equal((await send(file+'?story=invalid')).status,400);
  assert.equal((await send(file+'/print')).status,405);
  assert.equal((await send(file+'/approve')).status,405);
  const body=await(await send(file)).text();
  assert.doesNotMatch(body,/<script>fail/);
  const board=store.motion.open(p,draft.id);
  assert.equal(board.approved,false);
  const print={stamp:board.stamp,format:'square',sound:'silent',confirm:'yes'};
  assert.equal((await send(file+'/print',print)).status,409);
  assert.equal((await send(file+'/approve',{...consent,stamp:board.stamp})).status,303);
  assert.equal((await send(file+'/print',{...print,confirm:''})).status,400);
  assert.equal((await send(file+'/print',{...print,sound:'provider'})).status,400);
  assert.equal((await send(file+'/print',{...print,format:'poster'})).status,400);
  assert.equal((await send(file+'/print',print,true,'https://other.invalid')).status,403);
  assert.equal(store.motion.open(p,draft.id).films.length,0);
  assert.equal(store.missions.list(p,5).length,0);
});
test('phone launch desk loads real fonts and art, plays sound on demand, checks the three shots and reopens the film',
  {skip:!enabled,timeout:125000},async t=>{
  const {origin,base,root,key,p,store,libraryFiles,send,other}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(9000);
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=90;c.height=90;
    const ctx=c.getContext('2d');ctx.fillStyle='#ff00ed';ctx.fillRect(0,0,90,90);
    return c.toDataURL('image/png').split(',')[1];
  });
  const [pin]=await libraryFiles.retainGeneratedSet([{filename:'secret.png',bytes:Buffer.from(png,'base64')}],
    files=>files.map(f=>store.library.save(null,{title:'Private mark',label:'Source',rights:'Original'},f)));
  store.library.pin(p,pin.assetId,pin.versionId);
  assert.equal((await send(base+'/images/'+pin.versionId)).status,200);
  assert.equal((await send(base.replace(p,other)+'/images/'+pin.versionId)).status,409);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin!==origin){errors.push('external');return route.abort()}
    return route.continue();
  });
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  const by=s=>page.locator(s);
  await page.goto(origin+root+'/content');
  await by('[data-cs-group] summary').filter({hasText:'Edit and release'}).tap();
  await by('[data-cs-group] a[href="'+base+'"]').tap();
  await by('[data-mg-stage][data-ready]').waitFor();
  await by('[data-mg-format]').selectOption('portrait');
  await by('summary').filter({hasText:'Logo and artwork'}).tap();
  await by('summary').filter({hasText:'Studio, type and colors'}).tap();
  await by('[name=logo]').selectOption(pin.versionId);
  await by('[name=art]').selectOption(pin.versionId);
  await by('[name=counter]').fill('301');
  await by('[name=type]').selectOption('poster');
  await by('[name=title]').fill('Signal');
  await by('[data-mg-timing] summary').tap();
  for(const [key,v] of Object.entries(short))await by('[name='+key+']').fill(v);
  await by('[data-mg-stage][data-ready="168"]').waitFor();
  assert.equal(await by('[data-mg-screen]').evaluate(c=>[c.width,c.height].join('x')),'720x1280');
  await by('[data-mg-go="2"]').tap();
  const pixels=await by('[data-mg-screen]').evaluate(c=>[...c.getContext('2d').getImageData(360,416,1,1).data]);
  assert.ok(pixels[0]>230&&pixels[1]<30&&pixels[2]>200);
  assert.equal(await page.evaluate(()=>document.fonts.check('700 38px GameBrainFraunces')&&document.fonts.check('700 38px GameBrainBarlow')),true);
  await by('[data-mg-sound]').check();
  await by('[data-mg-play]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-mg-stage]').dataset.playing==='mix');
  await by('[data-mg-play]').tap();
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  await by('[data-mg-save]').tap();
  await by('[data-mg-approve]').waitFor();
  const url=page.url(),id=new URL(url).pathname.split('/').at(-1);
  for(const key of Object.keys(consent))await by('[data-mg-approve] [name='+key+']').check();
  await by('[data-mg-approve] button').tap();
  await by('[data-mg-print]').waitFor();
  await by('[data-mg-print] [name=format]').selectOption('feed');
  await by('[data-mg-stage][data-ready][data-shape=feed]').waitFor();
  assert.equal(await by('[data-mg-screen]').evaluate(c=>[c.width,c.height].join('x')),'1080x1350');
  assert.ok(await by('[data-mg-proof] canvas').evaluateAll(items=>items.length===3&&items.every(c=>Math.abs(c.width/c.height-.8)<.01)));
  await by('[data-mg-print] [name=format]').selectOption('square');
  await by('[data-mg-print] [name=sound]').selectOption('mix');
  await by('[data-mg-stage][data-ready][data-shape=square]').waitFor();
  assert.equal(await by('[data-mg-proof] canvas').count(),3);
  assert.equal(await by('[data-mg-proof] canvas').last().evaluate(c=>c.width===c.height),true);
  await by('[data-mg-print] [name=confirm]').check();
  await by('[data-mg-print] button[type=submit]').tap();
  await by('[data-mg-output] video').first().waitFor({timeout:65000});
  const film=store.motion.open(p,id).films[0];
  const receiptPath=new URL(url).pathname+'/receipt';
  assert.equal((await send(receiptPath)).status,405);
  const out=await send(receiptPath,{version:film.id});
  assert.match(out.headers.get('content-disposition'),/attachment/);
  const receipt=await out.json();
  assert.equal(receipt.sha256,film.sha256);
  assert.equal(receipt.browserClosed,true);
  assert.equal(receipt.inputs.logo,receipt.inputs.art);
  assert.equal(receipt.shots.length,3);
  assert.doesNotMatch(JSON.stringify(receipt),/secret\.png|Private mark|Signal|LOW WATER/i);
  for(const uid of [p,pin.versionId,id,film.id,...film.report.shots.map(s=>s.versionId)])
    assert.equal(JSON.stringify(receipt).includes(uid),false);
  assert.equal(film.report.width,1080);
  assert.equal(film.report.sound,'mix');
  const playable=by('[data-mg-output] video').first();
  await playable.evaluate(v=>{v.muted=true;return v.play()});
  await page.waitForFunction(()=>document.querySelector('[data-mg-output] video').currentTime>.10);
  const check=by('[data-mg-output] [data-opening-check]').first();
  await check.tap();
  assert.equal(await playable.evaluate(v=>v.paused),true);
  const live=by('.opening-check video');
  await live.waitFor();
  assert.equal(await live.evaluate(v=>v.muted),true);
  await by('.opening-check [data-close]').tap();
  assert.equal(await by('.opening-check').count(),0);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  assert.equal(await by('[data-mg-output] a[href*="/content/recordings?source="]').count(),1);
  await by('[data-mg-edit]').tap();
  await by('[name=counter]').fill('185');
  await by('[data-mg-save]').tap();
  await by('[data-mg-changes]').waitFor();
  assert.match(await by('[data-mg-changes]').innerText(),/only.*shot 2|shot 2 only/i);
  await by('[data-mg-side=old]').tap();
  assert.equal(await by('[data-mg-approve] button').isDisabled(),true);
  await by('[data-mg-side=new]').tap();
  assert.equal(await by('[data-mg-approve] button').isEnabled(),true);
  await by('[data-mg-crew]').tap();
  await by('[data-reference-crew]').tap();
  assert.match(await by('#lc-text').inputValue(),/Trailer and Shorts Producer/);
  assert.doesNotMatch(await by('#lc-text').inputValue(),/Private mark|Signal|185|secret\.png/i);
  assert.equal(store.missions.list(p,3).length,0);
  assert.deepEqual(errors,[]);
});
