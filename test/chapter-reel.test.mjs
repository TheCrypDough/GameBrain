import {studioWorkReview} from '../src/creative-review.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,rm,readdir,readFile,writeFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {openStudio} from '../src/studio-store.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createGameplayIntake} from '../src/gameplay-footage.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {sceneExample,rubric} from '../src/story-lab/scene.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {filmOutcomes} from '../src/film-outcomes.mjs';
import {filmStamp} from '../src/story-lab/film.mjs';
import {comparisonFrame,listeningCheck,timerCheck,timingCheck} from '../src/story-lab/cut-review.mjs';
import {mixPath} from '../src/manuscript/mix-review.mjs';
import {mixExercise} from '../src/manuscript/mix-checks.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {pathToFileURL} from 'node:url';
import {listeningPair,downloadListeningCopy} from '../src/manuscript/listening-copy.mjs';
import {soundChanges} from '../src/manuscript/reel-sound.mjs';

test('a listening test uses the held movie range and accepts only a choice available for that shot',()=>{
  const silent=listeningCheck({first:120,last:127,sound:false});
  assert.match(silent.read('{"test":"join"}'),/silence at F120 through F127/);
  assert.equal(silent.read('{"test":"tail"}'),undefined);
  assert.equal(silent.read('{"test":"join","last":130}'),undefined);
  assert.equal(silent.read('I heard a bell.'),undefined);
  const sound=listeningCheck({first:0,last:0,sound:true});
  assert.match(sound.read('{"test":"tail"}'),/F0,/);
  assert.match(sound.read('{"test":"repeat"}'),/During F0,/);
  assert.equal(sound.read('{"test":"isolate"}'),undefined);
});

test('a designer selects a timer exercise while the approved path and clock stay fixed',()=>{
  for(const automatic of ['A','B']){
    const check=timerCheck({seconds:5,automatic});
    for(const trial of ['same','pressure','read']){
      const answer=check.read(JSON.stringify({trial}));
      assert.ok(answer.includes('Timer ran out · '+automatic));
      assert.match(answer,/5-second timeout.*You chose/);
      assert.doesNotMatch(answer,/frame|F\d+/);
    }
    for(const raw of ['{"trial":"same","seconds":4}','{"trial":"F124"}','Press before F124.'])
      assert.equal(check.read(raw),undefined);
  }
  assert.throws(()=>timerCheck({seconds:5,automatic:'C'}),/approved timer/);
  assert.throws(()=>timerCheck({seconds:-1,automatic:'A'}),/approved timer/);
});

test('an editorial exercise keeps both replay positions and counts even a single extra frame',()=>{
  const check=timingCheck({frame:0,frames:156});
  assert.match(check.read('{"observe":"detail"}'),/first F0, then F6.*F6 gives the viewer 6 more frames/);
  assert.match(timingCheck({frame:1,frames:3}).read('{"observe":"rhythm"}'),/first F1, then F0.*1 more frame\./);
  assert.equal(check.read('{"observe":"clarity","last":178}'),undefined);
  assert.equal(check.read('178 frames'),undefined);
  assert.throws(()=>timingCheck({frame:3,frames:3}),/held frame/);
});

test('a cut discussion compares distinct pictures even in a three-frame movie',()=>{
  assert.equal(comparisonFrame(127,156),121);
  assert.equal(comparisonFrame(0,156),6);
  for(let frames=3;frames<18;frames++){
    for(let frame=0;frame<frames;frame++){
      const other=comparisonFrame(frame,frames);
      assert.ok(other>=0&&other<frames&&other!==frame);
      assert.equal(Math.abs(frame-other),Math.min(6,Math.max(frame,frames-frame-1)));
    }
  }
});

const run=promisify(execFile),chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const live=!!chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const status=n=>e=>e.status===n;
const hidden='Private chapter only';
const project={title:'The map room',media:'film',creator:'Studio',description:'A light under a locked door.'};
const picks=['card','card','card'];
function seed(store,{format='landscape',lengths=[48,72,36]}={}){
  const p=store.createProject(project),q=store.createProject(project);
  const v=store.manuscript.save(p,{id:uuid(),parent:null,title:hidden,body:hidden+'\n\nA long wait.'});
  const decision=uuid(),id=uuid();
  store.manuscript.decide(p,{id:decision,prior:null,revision:v.id,action:'approve'});
  const pin={decision,start:v.body.indexOf('A long'),end:v.body.length};
  const value={id,title:'The watch',intent:hidden,format,
    name1:'Room',picture1:'Wide. Dust on the shelves.',notes1:hidden,frames1:String(lengths[0]),
    name2:'Light',picture2:'A band of light crosses the map.',notes2:'Turn the lock.',frames2:String(lengths[1]),
    name3:'Room',picture3:'Wide. Dust on the shelves.',notes3:'Quiet.',frames3:String(lengths[2])};
  store.chapterFilms.save(p,v.id,pin,value);
  const withdraw=()=>store.manuscript.decide(p,{id:uuid(),prior:decision,action:'withdraw',revision:v.id});
  return {p,q,decision,id,v,pin,value,withdraw,reels:store.chapterReels,boards:store.storyboards};
}
function setup(t,options){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  return {store,...seed(store,options)};
}
function photo(store,p){
  const file={id:uuid(),kind:'image',preview:'image/png',filename:'private-source.png',sha256:'1'.repeat(64),size:600};
  const pin=store.library.save(null,{title:hidden,label:'Camera',rights:'Test'},file);
  store.library.pin(p,pin.assetId,pin.versionId);
  return file.id;
}
const video=()=>({id:uuid(),kind:'video',preview:'video/mp4',filename:'print.mp4',sha256:'2'.repeat(64),size:2000});
const receipt=job=>({version:1,status:'verified',closed:true,elapsed:60,budget:100000,runtime:'Chromium 140',
  stamp:job.stamp,frames:job.plan.frames,fps:24,bytes:2000});
test('a reel keeps only visible cues, binds exact art and timings, and places one verified file as three ordered clips',t=>{
  const {store,p,q,id,reels,boards,withdraw}=setup(t);
  const image=photo(store,p);
  const choice=[image,'card',image],job=reels.plan(p,id,choice);
  assert.equal(job.plan.frames,156);
  assert.deepEqual(job.plan.shots.map(s=>s.start),[0,48,120]);
  assert.doesNotMatch(JSON.stringify(job.plan),/private|dust|shelves|lock|quiet|.png/iu);
  assert.equal(job.plan.shots[1].picture,'A band of light crosses the map.');
  assert.notEqual(reels.plan(p,id,picks).stamp,job.stamp);
  assert.notEqual(reels.plan(p,id,['card',image,image]).stamp,job.stamp);
  assert.throws(()=>reels.plan(q,id,picks),status(404));
  assert.throws(()=>reels.plan(p,id,[photo(store,q),'card','card']),status(409));
  for(const selection of [[],['card','card'],['card','card',null],['card','card','card','card']])
    assert.throws(()=>reels.plan(p,id,selection));
  const report=receipt(job);
  for(const changes of [{version:2},{stamp:'stale'},{closed:false},{status:'ok'},{fps:25},{frames:155},{bytes:1},{elapsed:0},{runtime:['Chromium 140']},{extra:true}])
    assert.throws(()=>reels.save(p,id,job,video(),{...report,...changes}),status(409));
  assert.throws(()=>reels.save(p,id,job,{...video(),preview:'video/webm'},report),status(409));
  assert.equal(reels.history(p,id).length,0);
  const file=video(),print=reels.save(p,id,job,file,report);
  assert.equal(print.versionId,file.id);
  assert.equal(reels.save(p,id,job,video(),report).versionId,file.id);
  assert.equal(reels.history(p,id).length,1);
  assert.equal(reels.history(p,id)[0].pinned,true);
  assert.deepEqual(reels.history(q,id),[]);
  assert.equal(boards.get(p,id).version,1);
  store.library.unpin(p,file.id);
  assert.throws(()=>reels.place(p,id,file.id),status(409));
  store.library.pin(p,print.assetId,file.id);
  assert.equal(reels.place(p,id,file.id),2);
  const first=boards.get(p,id,1),second=boards.get(p,id,2);
  assert.ok(first.shots.every(s=>!s.video&&!s.still));
  assert.deepEqual(first.shots.map(s=>s.id),second.shots.map(s=>s.id));
  assert.deepEqual(second.shots.map(s=>s.still?.id),[image,undefined,image]);
  assert.deepEqual(second.shots.map(s=>[s.video.id,s.video.start,s.video.end]),
    [[file.id,0,2000],[file.id,2000,5000],[file.id,5000,6500]]);
  assert.equal(reels.place(p,id,file.id),2);
  const cut=store.content.fromStoryboard(p,id,2);
  assert.equal(store.content.fromStoryboard(p,id,2),cut);
  const next=reels.plan(p,id,picks),another=reels.save(p,id,next,video(),receipt(next));
  assert.throws(()=>reels.place(p,id,another.versionId),status(409));
  assert.deepEqual(boards.get(p,id),second);
  assert.equal(reels.history(p,id).length,2);
  withdraw();
  assert.throws(()=>reels.plan(p,id,picks),status(409));
  assert.throws(()=>reels.save(p,id,job,video(),report),status(409));
  assert.equal(reels.history(p,id).length,2);
  assert.equal(store.catalog().length,0);
});

function clipSource(store,p,file=video()){
  const pin=store.library.save(null,{title:'Footage',label:'Camera 2',rights:'Original'},file);
  store.library.pin(p,pin.assetId,pin.versionId);
  return pin.versionId;
}
const part=(clip,from=0,sound=false)=>({clip,from,sound});
test('a mixed chapter plans exact source frames without file paths, names or ambient sound by default',t=>{
  const {store,p,q,id,reels,boards,pin}=setup(t);
  const clip=clipSource(store,p,{...video(),filename:'private-take.mp4'});
  const image=photo(store,p),choice=[part(clip,7),image,part(clip,120,true)];
  const job=reels.plan(p,id,choice);
  const [one,two,three]=job.plan.shots;
  assert.equal(job.plan.frames,156);
  assert.deepEqual([one.start,one.end,one.clip.id,one.clip.from,one.clip.sound],[0,48,clip,7,false]);
  assert.deepEqual([two.start,two.end,two.image.id],[48,120,image]);
  assert.deepEqual([three.start,three.end,three.clip.id,three.clip.from,three.clip.sound],[120,156,clip,120,true]);
  assert.doesNotMatch(JSON.stringify(job),/private|camera|dust|map|lock|\\.mp4|quiet/iu);
  assert.deepEqual(job.choices,choice);
  choice[0].from=100;
  assert.equal(job.choices[0].from,7);
  for(const part1 of [part(clip,8),part(clip,7,true),image,'card']){
    assert.notEqual(reels.plan(p,id,[part1,...choice.slice(1)]).stamp,job.stamp);
  }
  const invalid=[part(image),part(clipSource(store,q)),part('other'),clip,{},null,
    {...part(clip),title:'no'},part(clip,-1),part(clip,1.5),part(clip,Number.MAX_SAFE_INTEGER),
    part(clip,'5'),part(clip,0,'true'),{clip,sound:true},{clip,from:5}];
  for(const bad of invalid)assert.throws(()=>reels.plan(p,id,['card',bad,'card']));
  const take=approved({store,p,pin});
  const film=reels.save(p,id,job,{...video(),sha256:'e'.repeat(64)},receipt(job));
  const cut={board:id,version:film.versionId,frame:127};
  const view=()=>store.storyMovies.opening(p,take.id,take.reviews[0].id,cut);
  assert.equal(view().offset,7);
  store.library.unpin(p,clip);
  assert.throws(()=>view(),status(409));
  assert.throws(()=>reels.place(p,id,film.versionId),status(409));
  assert.throws(()=>reels.save(p,id,job,video(),receipt(job)),status(409));
  assert.equal(reels.history(p,id).length,1);
  assert.equal(boards.get(p,id).version,1);
});

test('changed image pins, a new approval or a later storyboard edit stop dependent writes',t=>{
  const {p,id,v,store,withdraw,boards,reels}=setup(t);
  const image=photo(store,p),job=reels.plan(p,id,['card',image,'card']);
  store.library.unpin(p,image);
  assert.throws(()=>reels.save(p,id,job,video(),receipt(job)),status(409));
  const bare=reels.plan(p,id,picks);
  const print=reels.save(p,id,bare,video(),receipt(bare));
  const original=boards.get(p,id);
  boards.update(p,id,'up',original.shots[2].id,{expected:'1'});
  assert.throws(()=>reels.place(p,id,print.versionId),status(409));
  assert.equal(boards.get(p,id).shots[1].id,original.shots[2].id);
  const prior=withdraw().lastDecision;
  store.manuscript.decide(p,{id:uuid(),action:'approve',revision:v.id,prior});
  assert.throws(()=>reels.plan(p,id,picks),status(409));
  assert.equal(reels.history(p,id)[0].versionId,print.versionId);
});
test('the editor rounds cumulative boundaries and keeps sub-100 ms cuts in the screening only',t=>{
  for(const lengths of [[1,1,1],[5,5,5]]){
    const {p,id,reels,boards}=setup(t,{lengths,format:'portrait'});
    const job=reels.plan(p,id,picks);
    const output=reels.save(p,id,job,video(),receipt(job));
    if(lengths[0]===1){
      assert.throws(()=>reels.place(p,id,output.versionId),status(409));
      assert.equal(boards.get(p,id).version,1);
    }else{
      reels.place(p,id,output.versionId);
      assert.deepEqual(boards.get(p,id).shots.map(s=>[s.video.start,s.video.end]),[[0,208],[208,417],[417,625]]);
    }
  }
});

test('a schema 162 board opens unchanged and can make its first rehearsal after migration',async t=>{
  const {p,id,source,close,boards,store}=await space(t);
  const board=boards.get(p,id),original=store.chapterFilms.origin(p,id,1);
  close();
  const path=join(source,'studio.sqlite');
  const prior=new DatabaseSync(path);
  try{prior.exec('DROP TABLE chapter_reel; PRAGMA user_version=162;')}finally{prior.close()}
  const next=openStudio(path);
  try{
    assert.deepEqual(next.storyboards.get(p,id),board);
    assert.deepEqual(next.chapterFilms.origin(p,id,1),original);
    assert.deepEqual(next.chapterReels.history(p,id),[]);
    const job=next.chapterReels.plan(p,id,picks),file=video();
    assert.equal(next.chapterReels.save(p,id,job,file,receipt(job)).versionId,file.id);
    assert.deepEqual(next.storyboards.get(p,id),board);
  }finally{next.close()}
});

async function space(t,options={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-reel-'));
  const source=join(dir,'original'),root=join(source,'library'),scratchRoot=join(dir,'work');
  await mkdir(source);
  const store=openStudio(join(source,'studio.sqlite'));
  const files=createLibraryFiles({storageDirectory:root});
  const printer=createFilmPrinter({browser:chrome,enabled:true,scratchRoot});
  let closed=false;
  function close(){if(!closed){store.close();closed=true}}
  t.after(async()=>{close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  return {dir,root,source,close,scratchRoot,store,files,printer,...seed(store,options)};
}
async function probe(path,plan){
  const result=await inspectMedia(path,{executable:'ffprobe',formatWhitelist:'mov'});
  const [video,audio]=result.streams;
  assert.deepEqual([video.width,video.height],plan.format==='portrait'?[720,1280]:[1280,720]);
  assert.equal(video.frameCount,plan.frames);
  assert.equal(video.frameRate,'24/1');
  assert.equal(audio.sampleRate,48000);
  const decode=async args=>(await run('ffmpeg',['-v','error','-nostdin','-threads','2','-i',path,...args,'pipe:1'],
    {encoding:'buffer',maxBuffer:4000000,timeout:30000,windowsHide:true})).stdout;
  if(!plan.sound){
    const pcm=await decode(['-vn','-ar','48000','-f','s16le']);
    assert.ok(pcm.length&&pcm.every(b=>b===0));
  }
  return await decode(['-an','-vf','scale=32:18','-pix_fmt','rgb24','-threads','1','-f','rawvideo']);
}
test('actual silent cards at 24 fps cover every frame, including one-frame portrait shots',{skip:!live,timeout:90000},async t=>{
  for(const options of [{format:'portrait',lengths:[1,1,1]},{format:'landscape',lengths:[7,10,8]}]){
    const {store,root,p,id,files,printer,reels,scratchRoot}=await space(t,options);
    const job=reels.plan(p,id,picks);
    let called=0;
    const saved=await printer.chapter({key:id,p,job,studio:store.motion,libraryFiles:files,check(){called++},
      save:(file,report)=>files.retainGeneratedFiles([file],([f])=>[reels.save(p,id,job,f,report)])});
    assert.ok(called>=3);
    assert.equal(printer.progress(id),null);
    const rgb=await probe(join(root,saved[0].versionId),job.plan);
    assert.equal(rgb.length,job.plan.frames*32*18*3);
    const at=i=>rgb.subarray(i*32*18*3,(i+1)*32*18*3);
    assert.notDeepEqual(at(0),at(options.lengths[0]));
    assert.deepEqual(await readdir(scratchRoot),[]);
  }
});

async function host(t,options){
  const ctx=await space(t,options);
  const {store,files,p,id,printer}=ctx,key=uuid();
  const webBuilds=createWebBuilds({storageDirectory:join(ctx.source,'web-builds')});
  const gameplay=options?.recording&&createGameplayIntake({scratchRoot:join(ctx.source,'gameplay-work'),libraryFiles:files});
  const runner=options?.ending?endingRunner(ctx):options?.runner??{};
  const server=createStudioServer({store,accessKey:key,runner,libraryFiles:files,filmPrinter:printer,webBuilds,gameplay}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{if(!server.listening)return;const done=once(server,'close');server.close();server.closeAllConnections();await done});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p,board=base+'/content/storyboards/'+id,reel=board+'/1/reel';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},
    redirect:'manual',...(fields&&{method:'POST',body:new URLSearchParams(fields)})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,base,board,reel,origin,send,key,server,webBuilds,runner};
}
const cards={still1:'card',still2:'card',still3:'card'};

test('a pinned sound belongs to one shot, its exact source and its first audible frame',t=>{
  const {store,p,q,id,reels,pin}=setup(t);
  const source={id:uuid(),kind:'audio',preview:'audio/wav',filename:'private-foley.wav',sha256:'e'.repeat(64),size:4500};
  const effect={id:source.id,at:7,level:65};
  const choices=['card',{picture:'card',effect},'card'];
  const sound=store.library.save(null,{title:hidden,label:'Take',rights:'Original'},source);
  store.library.pin(q,sound.assetId,sound.versionId);
  assert.throws(()=>reels.plan(p,id,choices),status(409));
  store.library.pin(p,sound.assetId,sound.versionId);
  const job=reels.plan(p,id,choices);
  assert.deepEqual(job.choices,choices);
  assert.deepEqual(job.plan.shots[1].effect,{...effect,container:'wav',size:4500,sha256:source.sha256});
  assert.ok(!/private-foley|Private chapter|Turn the lock/u.test(JSON.stringify(job.plan)));
  assert.equal(job.stamp,reels.plan(p,id,job.choices).stamp);
  assert.notEqual(job.stamp,reels.plan(p,id,picks).stamp);
  const withChange=delta=>reels.plan(p,id,['card',{picture:'card',effect:{...effect,...delta}},'card']);
  for(const delta of [{at:6},{level:64}])assert.notEqual(job.stamp,withChange(delta).stamp);
  for(const delta of [{level:0},{level:101},{level:'86'},{level:35.5},{at:-1},{at:72},{at:1.25},{path:'stray'}])
    assert.throws(()=>withChange(delta),status(400));
  assert.throws(()=>withChange({id:photo(store,p)}),status(409));
  const film=reels.save(p,id,job,video(),receipt(job));
  const take=approved({store,p,pin});
  const opening=frame=>store.storyMovies.opening(p,take.id,take.reviews[0].id,{board:id,version:film.versionId,frame});
  assert.equal(opening(54).sound,undefined);
  assert.equal(opening(55).sound,true);
  assert.equal(opening(55).effects,true);
  assert.equal(opening(127).sound,true);
  store.library.unpin(p,sound.versionId);
  assert.throws(()=>opening(127),status(409));
  assert.throws(()=>reels.place(p,id,film.versionId),status(409));
  assert.throws(()=>reels.save(p,id,job,video(),receipt(job)),status(409));
  assert.deepEqual(reels.get(p,id,film.versionId).choices,choices);
});

async function pinNoise({files,store,p,dir},extension='wav',length=2){
  const filename='source-only.'+extension,path=join(dir,filename);
  await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','anoisesrc=color=pink:amplitude=0.28:r=44100:seed=33:d='+length,
    '-ac','2','-threads','1','-n',path],{windowsHide:true,timeout:15000});
  const [asset]=await files.retainGeneratedFiles([{filename,path}],([file])=>{
    const row=store.library.save(null,{title:'A gust of wind',label:'Original recording',rights:'Test sound'},file);
    store.library.pin(p,row.assetId,row.versionId);
    return [row];
  });
  return asset;
}

async function soundWindow(path){
  const {stdout}=await run('ffmpeg',['-nostdin','-v','error','-threads','2','-i',path,'-vn','-ac','1','-ar','48000','-f','s16le','pipe:1'],
    {encoding:'buffer',windowsHide:true,timeout:30000,maxBuffer:4*1024*1024});
  return (start,end)=>{
    assert.ok(stdout.length>=end*4000);
    let power=0;
    for(let n=start*2000;n<end*2000;n++)power+=stdout.readInt16LE(n*2)**2;
    return Math.sqrt(power/((end-start)*2000));
  };
}

test('on a phone a pinned sound starts inside shot two, ends at the cut and reopens with the same settings',
  {skip:!live,timeout:90000},async t=>{
  const ctx=await host(t,{lengths:[12,24,12]});
  const {store,p,id,send,reel,origin,key,root,reels}=ctx;
  const sound=await pinNoise(ctx);
  const cue=sound.versionId;
  for(const wrong of [{cue2:cue},{cue2:cue,at2:'24',level2:'60'},{cue2:cue,at2:'0',level2:'101'},
    {cue2:cue,at2:'1.0',level2:'60'},{cue2:'none',at2:'1'},{level1:50}])
    assert.equal((await send(reel+'/render',{...cards,...wrong})).status,400);
  assert.equal(reels.history(p,id).length,0);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:320,height:800}});
  const errors=[],el=s=>page.locator(s);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('Unexpected network access')});
  page.setDefaultTimeout(7500);
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+reel);
  await el('[data-reel-fx]>summary').tap();
  const source=el('[name=cue2]'),at=el('[name=at2]'),level=el('[name=level2]');
  const shot=el('[data-effect]').nth(1);
  assert.match(await shot.innerText(),/Turn the lock/);
  assert.ok(await at.isDisabled());
  await source.selectOption(cue);
  await at.fill('24');
  assert.equal(await at.evaluate(e=>e.validity.valid),false);
  await at.fill('7');
  await level.fill('60');
  assert.match(await shot.locator('small').textContent(),/F19.*F35/);
  for(const width of [320,375,1180]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.setViewportSize({width:320,height:812});
  await shot.locator('audio').evaluate(async e=>{await e.play();e.pause()});
  await el('[data-print-film] button[type=submit]').tap();
  await el('[data-film-output] video').waitFor({timeout:40000});
  const [printed]=reels.history(p,id);
  assert.deepEqual(printed.choices,['card',{picture:'card',effect:{id:cue,at:7,level:60}},'card']);
  const path=join(root,printed.versionId),rms=await soundWindow(path);
  assert.equal((await inspectMedia(path)).streams[0].frameCount,48);
  assert.ok(rms(1,18)<5);
  assert.ok(rms(20,35)>100);
  assert.ok(rms(37,47)<5);
  assert.match(await el('[data-film-output]').innerText(),/1 sound cue/);
  await page.reload();
  assert.equal(await source.inputValue(),cue);
  assert.equal(await at.inputValue(),'7');
  assert.equal(await level.inputValue(),'60');
  assert.equal(await el('[name=still2]').inputValue(),'card');
  await page.setViewportSize({width:1280,height:812});
  const area=await el('[data-film-output]').boundingBox();
  const movie=await el('[data-film-output] video').boundingBox();
  assert.ok(movie.width>=area.width*.95,`Chapter movie ${movie.width} of ${area.width}`);
  assert.equal(await el('[data-handoff]').count(),0);
  const repeat=await send(reel+'/render',{...cards,cue2:cue,at2:7,level2:60});
  assert.ok(repeat.headers.get('location').includes(printed.versionId));
  store.library.unpin(p,cue);
  await page.reload();
  assert.equal(await source.evaluate(e=>e.validity.valid),false);
  assert.match(await shot.innerText(),/Pin the original sound/);
  await source.selectOption('none');
  assert.ok(await level.isDisabled());
  assert.equal((await send(reel+'/render',{...cards,cue2:cue,at2:7,level2:60})).status,409);
  assert.equal(reels.history(p,id).length,1);
  assert.deepEqual(errors,[]);
});
test('a listening copy binds both verified movies, order, source pins, size and current approval',async t=>{
  const {store,p,q,id,reels,withdraw}=setup(t);
  const source={id:uuid(),kind:'audio',preview:'audio/wav',filename:'noise.wav',sha256:'e'.repeat(64),size:4500};
  const audio=store.library.save(null,{title:hidden,label:'Take',rights:'Original'},source);
  store.library.pin(p,audio.assetId,audio.versionId);
  const effect={id:source.id,at:7,level:65};
  function print({picture='card',fx=effect,quality,size=2000}={}){
    const job=reels.plan(p,id,[picture,'card',fx?{picture:'card',effect:fx}:'card'],quality);
    const file={...video(),size};
    return reels.save(p,id,job,file,{...receipt(job),bytes:size,...(quality&&{version:2,quality})});
  }
  const first=print(),a=first.versionId,b=print({fx:null}).versionId;
  const fields={a,b};
  const pair=()=>listeningPair(reels,p,id,fields);
  const {review}=pair();
  assert.deepEqual(review.starts,[0,48,120]);
  assert.equal(review.changes[0].frame,127);
  assert.notEqual(review.pair,listeningPair(reels,p,id,{a:b,b:a}).review.pair);
  assert.throws(()=>listeningPair(reels,q,id,fields),status(409));
  for(const other of [a,uuid(),print({picture:photo(store,p)}).versionId,print({quality:'1080p'}).versionId])
    assert.throws(()=>listeningPair(reels,p,id,{a,b:other}),status(409));
  const over=print({fx:{...effect,at:9},size:96*1024*1024});
  await assert.rejects(downloadListeningCopy({reels,p,id,fields:{a,b:over.versionId}}),status(409));
  const verify=[];
  const libraryFiles={async verify(version){verify.push(version.id)}};
  const response={setHeader(){assert.fail('unverified download')}};
  const check=()=>store.library.unpin(p,first.versionId);
  await assert.rejects(downloadListeningCopy({reels,p,id,fields,libraryFiles,response,check}),status(409));
  assert.deepEqual(verify,[a,b]);
  assert.throws(pair,status(409));
  store.library.pin(p,first.assetId,a);
  store.library.unpin(p,audio.versionId);
  assert.throws(pair,status(409));
  store.library.pin(p,audio.assetId,audio.versionId);
  assert.deepEqual(pair().review,review);
  withdraw();
  assert.throws(pair,status(409));
});

test('take just the selected mixes offline, replay the change on a phone and send back a held frame',
  {skip:!live,timeout:120000},async t=>{
  const ctx=await host(t,{format:'landscape',lengths:[6,9,13]});
  const {origin,key,reel,send,p,id,reels,root,dir,store,boards,value}=ctx;
  const fx=await pinNoise(ctx);
  async function print(level){
    const movie=await send(reel+'/render',{...cards,...(level&&{cue3:fx.versionId,at3:8,level3:level})});
    assert.equal(movie.status,303,await movie.text());
    return reels.history(p,id)[0];
  }
  const quiet=await print(),soft=await print(20),loud=await print(70);
  const route=reel+'/listen',fields={a:loud.versionId,b:quiet.versionId};
  assert.equal((await send(route)).status,405);
  assert.notEqual((await send(route,fields,false)).status,200);
  assert.equal((await send(route,fields,true,'https://outside.invalid')).status,403);
  assert.equal((await send(route,{...fields,extra:'data'})).status,400);
  assert.equal((await send(route,{...fields,b:fields.a})).status,409);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true,acceptDownloads:true});
  page.setDefaultTimeout(10000);
  const issues=[];
  page.on('pageerror',err=>issues.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+reel+'#film');
  const level=page.locator('[name=level3]'),original=page.locator('[data-film-output] video');
  await level.fill('42');
  await original.evaluate(v=>{v.currentTime=9.25/24});
  await page.waitForFunction(()=>!document.querySelector('[data-film-output] video').seeking);
  await page.locator('[data-compare-sound]').tap();
  const select=page.locator('[data-compare-with]');
  assert.ok((await select.inputValue()).includes(soft.versionId));
  await select.selectOption({label:'Rehearsal 1'});
  await page.getByText('Take both mixes offline').tap();
  // A concurrent unpin must not replace the document containing the draft.
  store.library.unpin(p,fx.versionId);
  const failure=page.context().waitForEvent('response',res=>res.url()===origin+route);
  const newPage=page.context().waitForEvent('page');
  await page.locator('[data-save-copy]').tap();
  assert.equal((await failure).status(),409);
  await (await newPage).close();
  assert.equal(page.url(),origin+reel+'#film');
  assert.equal(await page.locator('[data-reel-listen]').isVisible(),true);
  assert.equal(await level.inputValue(),'42');
  assert.equal(await original.evaluate(v=>Math.floor(v.currentTime*24)),9);
  store.library.pin(p,fx.assetId,fx.versionId);
  const saving=page.waitForEvent('download');
  await page.locator('[data-save-copy]').tap();
  const copy=await saving;
  assert.equal(copy.suggestedFilename(),'gamebrain-listening-copy.html');
  const path=join(dir,'listen.html');
  await copy.saveAs(path);
  const html=await readFile(path,'utf8');
  for(const word of [p,id,key,origin,fx.versionId,quiet.versionId,loud.versionId,soft.versionId,
      value.picture1,hidden,'noise.wav',root])assert.equal(html.includes(word),false);
  const clips=[...html.matchAll(/data-media="([AB]).mp4">([^<]+)</gu)];
  assert.deepEqual(clips.map(c=>c[1]),['A','B']);
  for(const [i,item] of [loud,quiet].entries())
    assert.ok((await readFile(join(root,item.versionId))).equals(Buffer.from(clips[i][2],'base64')));
  assert.equal(boards.get(p,id).version,1);
  assert.equal(reels.history(p,id).length,3);
  assert.equal(await page.locator('[data-reel-listen]').isVisible(),true);
  const phone=await browser.newPage({viewport:{width:320,height:640},hasTouch:true,isMobile:true,acceptDownloads:true});
  phone.setDefaultTimeout(10000);
  const el=sel=>phone.locator(sel);
  phone.on('pageerror',err=>issues.push(err.message));
  phone.on('request',r=>{if(!/^(?:blob|file):/u.test(r.url()))issues.push(r.url().slice(0,50))});
  await phone.context().setOffline(true);
  await phone.goto(pathToFileURL(path).href);
  const paused=n=>phone.waitForFunction(n=>{
    const v=document.querySelector('video:not([hidden])');
    return v?.paused&&!v.seeking&&v.readyState>=2&&Math.floor(v.currentTime*24+.001)===n;
  },n);
  await paused(0);
  await el('[data-shot]').last().tap();
  await paused(15);
  await el('[data-next]').tap();
  await paused(16);
  await el('[data-mix="1"]').tap();
  await paused(16);
  await el('[data-mark]').tap();
  assert.equal(await el('[data-save]').isDisabled(),true);
  const note='Keep the pause. </script> & ✂';
  await el('textarea').fill(note);
  await el('[data-mix="0"]').tap();
  await el('[data-prev]').tap();
  await paused(15);
  await el('[data-return]').tap();
  await paused(16);
  assert.equal(await el('[data-mix="1"]').getAttribute('aria-pressed'),'true');
  const downloading=phone.waitForEvent('download');
  await el('[data-save]').tap();
  const result=await downloading;
  assert.equal(result.suggestedFilename(),'mix-B-frame-16.json');
  const {review:{pair}}=listeningPair(reels,p,id,fields);
  assert.deepEqual(JSON.parse(await readFile(await result.path(),'utf8')),
    {kind:'gamebrain-listening-note',version:1,pair,mix:'B',frame:16,body:note});
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await phone.getByText('What changed?').tap();
  await phone.getByText('Replay shot 3 · F23').tap();
  await phone.waitForFunction(()=>document.querySelector('video:not([hidden])').currentTime>=11/24);
  assert.equal(await el('video:visible').evaluate(v=>v.getBoundingClientRect().top>=-1),true);
  const noteFile=await result.path();
  async function checkReturn(review,mode){
    const find=selector=>review.locator(selector);
    await review.getByText('Open a note file').tap();
    const file=find('[data-note-file]'),jump=find('[data-note-frame]');
    const open=data=>file.setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(data)});
    const data=JSON.parse(await readFile(noteFile,'utf8'));
    for(const wrong of [{mix:'C'},{pair:'f'.repeat(64)},{frame:28},{frame:-1},{extra:'hidden'},{body:'x'.repeat(801)}]){
      await open(JSON.stringify({...data,...wrong}));
      await review.getByText(/Choose a note file for these exact movies/).waitFor();
      assert.equal(await jump.isHidden(),true);
    }
    await file.setInputFiles(noteFile);
    await jump.waitFor();
    assert.equal(await find('[data-note-text]').innerText(),note);
    assert.equal(await jump.innerText(),'Show B · F16');
    await jump.tap();
    const visible=mode==='studio'?'[data-reel-listen] video:not([hidden])':'video:not([hidden])';
    await review.waitForFunction(sel=>{
      const v=document.querySelector(sel);
      return v?.paused&&v.readyState>=2&&!v.seeking&&Math.floor(v.currentTime*24+.001)===16;
    },visible);
    assert.equal(await find('[data-mix="1"]').getAttribute('aria-pressed'),'true');
    assert.ok(await find(visible).evaluate(v=>v.getBoundingClientRect().top>=-1));
    if(mode==='studio'){
      await find('[data-compare-with]').selectOption({label:'Rehearsal 2'});
      assert.ok(await jump.isHidden());
      assert.equal(await find('[data-note-text]').textContent(),'');
      await file.setInputFiles(noteFile);
      await review.getByText(/Choose a note file for these exact movies/).waitFor();
      assert.equal(await jump.isHidden(),true);
    }
  }
  await phone.reload();
  await paused(0);
  await checkReturn(phone,'offline');
  await checkReturn(page,'studio');
  await page.close();
  assert.deepEqual(issues,[]);
  store.library.unpin(p,quiet.versionId);
  assert.equal((await send(route,fields)).status,409);
  store.library.pin(p,quiet.assetId,quiet.versionId);
  await writeFile(join(root,loud.versionId),'unavailable');
  assert.notEqual((await send(route,fields)).status,200);
});

test('a listening comparison holds all three source pictures and uses the earliest changed sound frame',()=>{
  const timing=[{start:0},{start:48},{start:120}];
  const fx=(picture,id,at,level=50)=>({picture,effect:{id,at,level}});
  const a=['card',part('scene',15),'image'];
  const b=['card',part('scene',15),fx('image','hinge',7)];
  assert.deepEqual(soundChanges(a,b,timing),[{shot:3,frame:127,a:'Silence',b:'Cue 1 at F127 · 50%'}]);
  assert.deepEqual(soundChanges(b,structuredClone(b),timing),[]);
  for(const row of [['other',b[1],b[2]],['card',part('scene',14),b[2]],['card',part('other',15),b[2]],
    ['card',b[1],fx('other','hinge',7)],[fx('card','hinge',4),b[1],'card']])
    assert.deepEqual(soundChanges(a,row,timing),[]);
  const c=[fx('card','new',5),fx(part('scene',15,true),'new',12),fx('image','hinge',9,60)];
  assert.deepEqual(soundChanges(b,c,timing),[
    {shot:1,frame:5,a:'Silence',b:'Cue 1 at F5 · 50%'},
    {shot:2,frame:48,a:'Silence',b:'Recorded sound + Cue 1 at F60 · 50%'},
    {shot:3,frame:127,a:'Cue 2 at F127 · 50%',b:'Cue 2 at F129 · 60%'}
  ]);
  assert.deepEqual(soundChanges(b,['card',b[1],fx('image','door',7)],timing),
    [{shot:3,frame:127,a:'Cue 1 at F127 · 50%',b:'Cue 2 at F127 · 50%'}]);
});

test('compare saved mixes at F127 without changing the draft, download, placement or original playhead',
  {skip:!live,timeout:120000},async t=>{
  const ctx=await host(t,{format:'portrait'});
  const {store,q:p,files,value,dir,send,origin,key,reels,boards}=ctx;
  const id=uuid(),reel='/studio/projects/'+p+'/content/storyboards/'+id+'/1/reel';
  store.chapterFilms.saveShort(p,{...value,id});
  const sound=await pinNoise({...ctx,p});
  const path=join(dir,'set.mp4');
  await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=navy:size=90x160:rate=24:d=6.6',
    '-c:v','libx264','-pix_fmt','yuv420p','-threads','2','-n',path],{windowsHide:true,timeout:15000});
  const [{versionId}]=await files.retainGeneratedFiles([{path,filename:'set.mp4'}],
    ([f])=>[{versionId:clipSource(store,p,f)}]);
  const clip='clip:'+versionId,shots={still1:clip,from1:0,still2:clip,from2:48,still3:clip,from3:120};
  const cue={cue3:sound.versionId,at3:7,level3:70};
  const print=async changes=>{
    const reply=await send(reel+'/render',{...shots,...changes});
    assert.equal(reply.status,303,await reply.text());
    return reels.history(p,id)[0];
  };
  const quiet=await print({});
  await print({...cue,from1:1});
  const single=await send(reel);
  assert.equal(single.status,200);
  assert.doesNotMatch(await single.text(),/data-reel-listen/);
  const loud=await print(cue);
  const soft=await print({...cue,level3:30});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(10000);
  const errors=[],requests=[],el=s=>page.locator(s);
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))errors.push(r.method());requests.push(r.url())});
  const start=origin+reel+'?print='+loud.versionId+'#film';
  assert.equal((await page.goto(start)).status(),200);
  const main=el('[data-film-output] video'),level=el('[name=level3]'),button=el('[data-compare-sound]');
  const dialog=el('[data-reel-listen]'),choose=el('[data-compare-with]');
  const a=el('[data-mix="0"]'),b=el('[data-mix="1"]');
  const compare=dialog.locator('video:visible');
  const which=asset=>'/studio/library/assets/'+asset.assetId+'/versions/'+asset.versionId;
  const frame=video=>video.evaluate(v=>Math.floor(v.currentTime*24+.001));
  const stoppedAt=n=>page.waitForFunction(n=>{
    const v=document.querySelector('[data-reel-listen] video:not([hidden])');
    return v?.readyState>=2&&v.paused&&!v.seeking&&Math.floor(v.currentTime*24+.001)===n;
  },n);
  assert.equal(await dialog.locator('video').count(),0);
  await level.fill('56');
  await main.evaluate(v=>{v.currentTime=127.25/24});
  await page.waitForFunction(()=>!document.querySelector('[data-film-output] video').seeking);
  assert.ok(!requests.some(url=>url.includes(soft.versionId)||url.includes(quiet.versionId)));
  await button.tap();
  await stoppedAt(127);
  assert.equal(await compare.getAttribute('src'),origin+which(loud)+'/preview');
  assert.match(await dialog.innerText(),/A +Cue 1 at F127 · 70%/);
  assert.match(await dialog.innerText(),/B +Cue 1 at F127 · 30%/);
  assert.deepEqual(await choose.locator('option').allTextContents(),['Rehearsal 4','Rehearsal 1']);
  await b.tap();
  await stoppedAt(127);
  assert.equal(await compare.getAttribute('src'),which(soft)+'/preview');
  await choose.selectOption(which(quiet)+'/preview');
  assert.equal(await a.getAttribute('aria-pressed'),'true');
  assert.match(await dialog.innerText(),/B +Silence/);
  for(const width of [320,375,1180]){
    await page.setViewportSize({width,height:812});
    assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.getBoundingClientRect().right<=innerWidth),true);
  }
  await page.setViewportSize({width:375,height:812});
  await b.tap();
  await stoppedAt(127);
  const again=dialog.getByRole('button',{name:'Replay shot 3 · F127'});
  await again.tap();
  await page.waitForFunction(()=>!document.querySelector('[data-reel-listen] video:not([hidden])').paused);
  await a.tap();
  await page.waitForFunction(()=>!document.querySelector('[data-reel-listen] video').paused);
  await compare.evaluate(e=>e.pause());
  assert.ok(await frame(compare)>=115);
  assert.equal(await dialog.evaluate(d=>[...d.querySelectorAll('video')].every(v=>v.paused)),true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement.matches('[data-compare-sound]'));
  assert.equal(await dialog.locator('video').count(),0);
  assert.equal(await frame(main),127);
  assert.equal(await level.inputValue(),'56');
  assert.equal(await el('[data-film-output] a[href$="/download"]').getAttribute('href'),which(loud)+'/download');
  assert.equal(await el('[data-film-output] input[name=version]').inputValue(),loud.versionId);
  assert.equal(page.url(),start);
  // Even an unavailable B must leave the original and its frame usable.
  await page.route(origin+which(quiet)+'/preview',route=>route.fulfill({status:404}));
  await button.press('Enter');
  await stoppedAt(127);
  await b.press('Enter');
  await dialog.getByText(/Cannot play/).waitFor();
  await a.press('Enter');
  await stoppedAt(127);
  assert.equal(await dialog.locator('[data-mix-status]').innerText(),'');
  await dialog.locator('[data-back]').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-reel-listen] video'));
  assert.equal(await level.inputValue(),'56');
  assert.equal(boards.get(p,id).version,1);
  assert.equal(reels.history(p,id).length,4);
  assert.deepEqual(errors,[]);
});

test('the original HD receipt stays exact and a mismatched size cannot be recorded as Full HD',t=>{
  const {p,id,reels}=setup(t);
  const original=reels.plan(p,id,picks);
  assert.deepEqual(reels.plan(p,id,picks,'720p'),original);
  assert.ok(!('quality' in original.plan));
  assert.throws(()=>reels.plan(p,id,picks,'custom'),status(400));
  const big=reels.plan(p,id,picks,'1080p');
  assert.notEqual(big.stamp,original.stamp);
  const high={...receipt(big),version:2,quality:'1080p'};
  for(const wrong of [receipt(original),receipt(big),{...high,version:1},{...high,quality:'720p'}])
    assert.throws(()=>reels.save(p,id,big,video(),wrong),status(409));
  assert.throws(()=>reels.save(p,id,{...big,plan:original.plan},video(),high),status(409));
  assert.throws(()=>reels.save(p,id,original,video(),{...high,stamp:original.stamp}),status(409));
  const full=reels.save(p,id,big,video(),high);
  assert.equal(full.report.quality,'1080p');
  assert.equal(reels.history(p,id).length,1);
});

test('Full HD keeps the portrait cuts and their pinned sound through the handoff and a stopped restore',
  {skip:!live,timeout:120000},async t=>{
  const ctx=await host(t,{format:'portrait',lengths:[8,9,14]});
  const {p,id,store,dir,origin,key,root,reels,reel,send,files,printer,source,close,server}=ctx;
  const take=approved(ctx),review=take.reviews[0].id;
  const cue=await pinNoise(ctx);
  const plan={...cards,cue2:cue.versionId,at2:4,level2:77};
  for(const quality of ['','1080','4k','-s 2160x2160'])
    assert.equal((await send(reel+'/render',{...plan,quality})).status,400);
  assert.equal((await send(reel+'/render',plan)).status,303);
  const [hd]=reels.history(p,id);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const phone=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:320,height:812}});
  await phone.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await phone.goto(origin+reel);
  const size=phone.getByLabel('Movie size');
  assert.equal(await size.inputValue(),'720p');
  assert.match(await size.innerText(),/1080 × 1920/);
  await size.selectOption('1080p');
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await phone.locator('#save-rehearsal').tap();
  await phone.waitForURL('**?print=*#film',{timeout:45000});
  const [full,prior]=reels.history(p,id);
  assert.equal(prior.versionId,hd.versionId);
  assert.equal(full.report.quality,'1080p');
  assert.equal(await size.inputValue(),'1080p');
  assert.match(await phone.locator('[data-film-output]').innerText(),/1080p/);
  assert.equal(await phone.locator('[data-reel-listen]').count(),0);
  await browser.close();
  const check=async(path,frames)=>{
    const [v,a]=(await inspectMedia(path)).streams;
    assert.deepEqual([v.width,v.height,v.frameCount,v.frameRate,a.sampleRate],[1080,1920,frames,'24/1',48000]);
  };
  const original=join(root,full.versionId);
  await check(original,31);
  const rms=await soundWindow(original);
  assert.ok(rms(1,11)<5&&rms(13,16)>100&&rms(19,28)<5);
  for(const [quality,row] of [['720p',hd],['1080p',full]]){
    const reply=await send(reel+'/render',{...plan,quality});
    assert.ok(reply.headers.get('location').includes(row.versionId));
  }
  const cut={board:id,version:full.versionId,frame:14};
  const opening=store.storyMovies.opening(p,take.id,review,cut);
  assert.equal(opening.quality,'1080p');
  for(const frame of [14,30]){
    await printer.opening({key:'large',opening:{...opening,frame},libraryFiles:files,check(){},
      save:async({path})=>check(path,frame+1)});
  }
  assert.equal((await send(reel+'/place',{version:full.versionId})).status,303);
  const bytes=await readFile(original);
  const done=once(server,'close');
  server.close();server.closeAllConnections();
  await done;
  close();
  const backup=join(dir,'backup'),restored=join(dir,'elsewhere');
  await backupStudio(source,backup);
  await restoreStudioBackup(backup,restored);
  const again=openStudio(join(restored,'studio.sqlite'));
  try{
    assert.equal(again.storyMovies.opening(p,take.id,review,cut).quality,'1080p');
    assert.equal(again.chapterReels.get(p,id,full.versionId).placed,2);
    assert.deepEqual(await readFile(join(restored,'library',full.versionId)),bytes);
  }finally{again.close()}
});

test('a landscape short keeps the Full HD frame with cards, a still and trimmed footage',
  {skip:!live,timeout:90000},async t=>{
  const {q:p,dir,files,store,value,send,reels,root}=await host(t,{lengths:[2,4,5]});
  const id=uuid(),reel='/studio/projects/'+p+'/content/storyboards/'+id+'/1/reel';
  store.chapterFilms.saveShort(p,{...value,id});
  const quality='1080p';
  const check=async fields=>{
    const result=await send(reel+'/render',{...fields,quality});
    assert.equal(result.status,303,await result.text());
    const [movie]=reels.history(p,id),path=join(root,movie.versionId);
    const [stream]=(await inspectMedia(path)).streams;
    assert.deepEqual([stream.width,stream.height,stream.frameCount],[1920,1080,11]);
    return path;
  };
  await check(cards);
  const pin=async(filename,color,params)=>{
    const path=join(dir,filename);
    await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c='+color+':s=160x90:r=24',
      ...params,'-threads','1','-n',path],{windowsHide:true,timeout:20000});
    const [{versionId}]=await files.retainGeneratedFiles([{path,filename}],([f])=>[{versionId:clipSource(store,p,f)}]);
    return versionId;
  };
  const still=await pin('green.png','lime',['-frames:v','1']);
  const clip=await pin('blue.mp4','blue',['-frames:v','10','-c:v','libx264','-pix_fmt','yuv420p']);
  const path=await check({still1:'card',still2:still,still3:'clip:'+clip,from3:5});
  const {stdout:frames}=await run('ffmpeg',['-v','error','-nostdin','-threads','2','-i',path,'-an',
    '-vf','scale=2:2','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer',windowsHide:true,timeout:20000});
  assert.equal(frames.length,11*12);
  for(let n=0;n<11;n++){
    const [r,g,b]=frames.subarray(n*12,n*12+3);
    assert.ok(n<2?Math.max(r,g,b)<120:n<6?g>210&&b<60:b>210&&g<60,[n,r,g,b].join(' '));
  }
});

test('mixed effects keep clip audio, repeat a pinned MP3 at two levels and survive a stopped standalone restore',
  {skip:!live,timeout:90000},async t=>{
  const ctx=await host(t,{lengths:[12,12,12]});
  const {store,q:p,source,root,close,files,dir,server,send,reels,value}=ctx;
  const id=uuid(),base='/studio/projects/'+p+'/content/storyboards/'+id+'/1/reel';
  store.chapterFilms.saveShort(p,{...value,id});
  const sound=await pinNoise({...ctx,p},'mp3',.25),cue=sound.versionId;
  const path=join(dir,'room.mp4');
  await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=blue:size=160x90:rate=24:d=0.5',
    '-f','lavfi','-i','anoisesrc=color=brown:r=48000:amplitude=0.12:seed=72:d=0.5','-c:v','libx264',
    '-pix_fmt','yuv420p','-threads','2','-c:a','aac','-n',path],{windowsHide:true,timeout:15000});
  const [{versionId:clip}]=await files.retainGeneratedFiles([{filename:'room.mp4',path}],([f])=>[{versionId:clipSource(store,p,f)}]);
  const fields={...cards,still3:'clip:'+clip,sound3:'on',
    cue1:cue,at1:'0',level1:100,cue2:cue,at2:0,level2:'50',cue3:cue,at3:6,level3:'100'};
  const result=await send(base+'/render',fields);
  assert.equal(result.status,303,await result.text());
  const [movie]=reels.history(p,id);
  const rms=await soundWindow(join(root,movie.versionId));
  const ratio=rms(1,5)/rms(13,17);
  assert.ok(ratio>1.7&&ratio<2.3,String(ratio));
  assert.ok(rms(7,11)<5&&rms(19,23)<5);
  assert.ok(rms(25,29)>100&&rms(31,35)>100);
  assert.deepEqual(movie.choices[2],{picture:part(clip,0,true),effect:{id:cue,at:6,level:100}});
  const mute={...fields};
  delete mute.sound3;
  assert.equal((await send(base+'/render',mute)).status,303);
  const rows=reels.history(p,id);
  assert.equal(rows.length,2);
  const fx=await soundWindow(join(root,rows[0].versionId));
  assert.ok(fx(25,29)<5&&fx(31,35)>100);
  assert.equal(reels.place(p,id,movie.versionId),2);
  const stopped=once(server,'close');
  server.close();
  server.closeAllConnections();
  await stopped;
  close();
  const archive=join(dir,'sound-backup'),target=join(dir,'sound-restore');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    const history=reopened.chapterReels.history(p,id);
    assert.equal(history.length,2);
    assert.equal(reopened.chapterReels.plan(p,id,movie.choices).stamp,movie.stamp);
    assert.equal(history[1].placed,2);
    for(const version of [cue,clip,movie.versionId,rows[0].versionId])
      assert.deepEqual(await readFile(join(target,'library',version)),await readFile(join(root,version)));
  }finally{reopened.close()}
});

test('a standalone short has private timing and cannot inherit a passage or old rehearsal during the 169 upgrade',async t=>{
  const {source,close,p,q,value,id,v,pin,reels,store}=await space(t);
  const original=store.chapterFilms.origin(p,id,1),board=store.storyboards.get(p,id,1);
  const oldJob=reels.plan(p,id,picks),print=reels.save(p,id,oldJob,video(),receipt(oldJob));
  close();
  const path=join(source,'studio.sqlite'),old=new DatabaseSync(path);
  try{old.exec('DROP TABLE short_reel; DROP TABLE short_storyboard; PRAGMA user_version=169;')}finally{old.close()}
  const next=openStudio(path);
  try{
    const {chapterFilms:films,chapterReels:prints,storyboards}=next;
    assert.deepEqual(storyboards.get(p,id,1),board);
    assert.deepEqual(films.origin(p,id,1),original);
    assert.deepEqual(prints.history(p,id),[print]);
    assert.deepEqual(prints.plan(p,id,picks),oldJob);
    assert.throws(()=>films.saveShort(p,value),status(409));
    const brief={...value,id:uuid(),frames1:'127',frames2:'4',frames3:'19'};
    const key=films.saveShort(p,brief);
    assert.equal(key,brief.id);
    assert.equal(films.saveShort(p,brief),key);
    assert.throws(()=>films.saveShort(p,{...brief,picture2:'Another picture'}),status(409));
    assert.throws(()=>films.saveShort(p,{...brief,frames1:'128'}),status(409));
    assert.throws(()=>films.saveShort(q,brief),status(409));
    assert.throws(()=>films.save(p,v.id,pin,brief),status(409));
    assert.deepEqual(films.origin(p,key,1),{standalone:true,changed:false,frames:[127,4,19]});
    assert.equal(films.origin(q,key,1),null);
    assert.deepEqual(films.list(p,v.id).map(r=>r.id),[id]);
    assert.deepEqual(prints.history(p,key),[]);
    assert.deepEqual(next.reelCamera.choices(p,films.origin(p,key,1)),[]);
    assert.throws(()=>prints.place(p,key,print.versionId),status(409));
    const job=prints.plan(p,key,picks),cut=prints.save(p,key,job,video(),receipt(job));
    assert.equal(job.plan.frames,150);
    assert.ok(!JSON.stringify(job.plan).includes(hidden));
    assert.throws(()=>prints.opening(p,{}, {board:key,version:cut.versionId,frame:0}),status(409));
    assert.deepEqual(prints.history(p,id),[print]);
    assert.equal(prints.get(q,key,cut.versionId),undefined);
    assert.equal(prints.place(p,key,cut.versionId),2);
    assert.deepEqual(films.origin(p,key,2),{standalone:true,changed:false});
    assert.deepEqual(storyboards.get(p,key,2).shots.map(s=>[s.video.start,s.video.end]),[[0,5292],[5292,5458],[5458,6250]]);
  }finally{next.close()}
  const db=new DatabaseSync(path,{readOnly:true});
  try{assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])}finally{db.close()}
});

test('a two-shot rehearsal can open a short draft with only the fields and exact timing from the editor',async t=>{
  const {q,send,store}=await host(t);
  const url='/studio/projects/'+q+'/story-lab/short',copy=url+'/pair';
  const pair={title:'Hourglass',intent:'Which boat will disappear?',format:'portrait',
    name1:'Lens',picture1:'Glass.\r\nA reflection turns.',notes1:'Clock stops.',frames1:'120',
    name2:'Harbor',picture2:'</script><img src=x>',notes2:'',frames2:'72'};
  assert.equal((await send(copy)).status,405);
  assert.notEqual((await send(copy,pair,false)).status,200);
  assert.equal((await send(copy,pair,true,'https://other.invalid')).status,403);
  for(const bad of [{name1:''},{frames2:'12.5'},{frames1:'1441'},{frames2:'0'},{intent:' '},{format:'dome'},
    {title:'x'.repeat(101)},{picture1:'x'.repeat(381)},{picture2:'\x00'},{notes1:'x'.repeat(241)},
    {briefId:uuid()},{mission:uuid()},{notes3:hidden},{scene0:'lift'},{cue:'bell'},{id:uuid()}]){
    assert.equal((await send(copy,{...pair,...bad})).status,400);
  }
  assert.equal((await send(copy+'?crew='+uuid(),pair)).status,400);
  assert.equal((await send(url,pair)).status,400);
  const res=await send(copy,pair);
  assert.equal(res.status,200);
  const body=await res.text();
  assert.ok(!body.includes(hidden)&&!body.includes('<img src=x>'));
  assert.ok(body.includes('&lt;img src=x&gt;'));
  assert.ok(body.includes('data-from-rehearsal'));
  assert.deepEqual(store.storyboards.list(q),[]);
  assert.equal(store.missions.list(q).length,0);
  assert.equal(store.manuscript.list(q).length,0);
  assert.equal(store.storyLab.list(q).length,0);
});

test('an unsaved two-shot edit becomes a separate three-shot film and keeps its frames after relocation',
  {skip:!live,timeout:115000},async t=>{
  const {origin,send,key,store,dir,root,source,close,server}=await host(t);
  const result=await send('/studio/idea/video',{requestId:uuid(),action:'rehearse',brief:hidden,title:'The switch',
    creator:'Studio',description:'A short film.'});
  assert.equal(result.status,303);
  const path=result.headers.get('location'),p=path.split('/')[3];
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const ctx=page.context(),errors=[];
  ctx.setDefaultTimeout(12000);
  ctx.on('page',p=>p.on('pageerror',err=>errors.push(err.message)));
  page.on('pageerror',err=>errors.push(err.message));
  await ctx.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+path);
  const field=k=>page.locator('#stage-settings [name='+k+']');
  const extend=page.locator('[data-extend-cut] button');
  await extend.waitFor();
  await field('picture1').fill('  ');
  await extend.tap();
  assert.ok(await field('picture1').evaluate(el=>el===document.activeElement));
  const first='A hand rests on the switch.',second='One light goes out.';
  await field('picture0').fill(first);
  await field('picture1').fill(second);
  await field('notes0').fill('Listen for a click.');
  await field('seconds0').selectOption('2');
  await field('seconds1').selectOption('3');
  await field('intent').fill('Where did the signal go?');
  const opening=page.waitForEvent('popup');
  await extend.tap();
  const film=await opening;
  const el=s=>film.locator(s);
  await el('[data-short-next]:visible').waitFor();
  assert.equal(await el('[name=notes1]').inputValue(),'Listen for a click.');
  assert.equal(await el('[name=frames1]').inputValue(),'48');
  assert.equal(await el('[name=frames2]').inputValue(),'72');
  assert.equal(await el('[name=frames3]').inputValue(),'36');
  assert.deepEqual(store.storyboards.list(p),[]);
  await el('[name=picture3]').fill('A distant window flashes in reply.');
  await el('[data-short-form] button[type=submit]').tap();
  await film.waitForURL('**/content/storyboards/*/1#film-timing');
  const [board]=store.storyboards.list(p);
  assert.equal(board.shots[1].picture,second);
  assert.ok(!JSON.stringify(board).includes(hidden));
  const reel=new URL(film.url()).pathname+'/reel';
  await el('a[href="'+reel+'"]').tap();
  await el('#save-rehearsal').tap();
  await el('[data-film-output] video').waitFor({timeout:55000});
  const [saved]=store.chapterReels.history(p,board.id);
  const {plan}=store.chapterReels.plan(p,board.id,picks);
  assert.deepEqual(plan.shots.map(s=>s.start),[0,48,120]);
  assert.equal(saved.report.frames,156);
  assert.equal((await probe(join(root,saved.versionId),plan)).length,156*32*18*3);
  assert.equal(await field('picture0').inputValue(),first);
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.storyboards.list(p).length,1);
  assert.deepEqual(errors,[]);
  await ctx.close();
  const stopped=once(server,'close');
  server.close();
  server.closeAllConnections();
  await stopped;
  close();
  const archive=join(dir,'backup'),target=join(dir,'restored');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    assert.deepEqual(reopened.storyboards.get(p,board.id),board);
    assert.deepEqual(reopened.chapterFilms.origin(p,board.id,1).frames,[48,72,36]);
    assert.deepEqual(await readFile(join(target,'library',saved.versionId)),await readFile(join(root,saved.versionId)));
  }finally{reopened.close()}
});

test('opening a short film uses a bounded private copy with no game mission, chapter or saved board',async t=>{
  const {q,send,store}=await host(t);
  const url='/studio/projects/'+q+'/story-lab/short',open=url+'/open';
  const seed={opening:'A light on the platform.',clue:'The light casts two shadows.',openingCut:'127'};
  const signedOut=await send(url,null,false);
  assert.equal(signedOut.status,303);
  assert.match(signedOut.headers.get('location'),/sign-in/u);
  assert.equal((await send(open,seed,true,'https://different.invalid')).status,403);
  assert.equal((await send(open)).status,405);
  assert.equal((await send(url+'?line=1')).status,400);
  for(const bad of [{opening:' '},{clue:'x'.repeat(400)},{openingCut:'0'},{openingCut:'12.3'},{openingCut:'361'},
    {openingCut:' 127'},{openingCut:'0127'},{after:uuid()},{want:hidden},{title:hidden},{direction:hidden}])
    assert.equal((await send(open,{...seed,...bad})).status,400);
  const res=await send(open,{...seed,opening:'</textarea><script>throw new Error("unsafe")</script>',openingCut:''});
  assert.equal(res.status,200);
  const body=await res.text();
  assert.doesNotMatch(body,/<script>throw/u);
  assert.match(body,/&lt;script&gt;/u);
  assert.ok(!body.includes(hidden));
  // Auto follows paperScene even where the reading exercise weights
  // graphemes or segments a sentence without spaces differently.
  for(const [line,cut] of [['月'.repeat(90),72],['a b c d e f g h i j k l',96]]){
    const copy=await (await send(open,{...seed,opening:line,openingCut:''})).text();
    assert.ok(copy.includes('&quot;frames1&quot;:'+cut+','),line);
  }
  assert.deepEqual(store.storyboards.list(q),[]);
  assert.equal(store.missions.list(q).length,0);
  assert.equal(store.manuscript.list(q).length,0);
  assert.equal(store.storyLab.list(q).length,0);
  assert.equal((await send(url,{...seed,id:uuid()})).status,400);
});

test('two lines make a standalone short on a phone, keep the reveal through MP4 and return after a stopped restore',
  {skip:!live,timeout:125000},async t=>{
  const {origin,q:p,send,key,store,dir,root,source,close,server}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const desk=await context.newPage(),errors=[],posts=[];
  context.setDefaultTimeout(9200);
  context.on('page',p=>p.on('pageerror',err=>errors.push(err.message)));
  desk.on('pageerror',err=>errors.push(err.message));
  const path='/studio/projects/'+p,base=path+'/story-lab',short=base+'/short';
  await context.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  context.on('request',req=>{if(req.method()==='POST')posts.push([new URL(req.url()).pathname,req.postData()])});
  await desk.goto(origin+base);
  await desk.locator('a[href="'+short+'"]').first().tap();
  await desk.locator('[data-short-monitor]:visible').waitFor();
  assert.equal(await desk.locator('[name=picture1]').inputValue(),'');
  assert.equal(await desk.locator('[name=frames1]').inputValue(),'48');
  await desk.goto(origin+base+'/moment#opening');
  const look=k=>desk.locator('[data-look-'+k+']');
  const first='A paper moon hangs from a single thread.',second='Its shadow keeps rising.';
  await look('first').fill(first);
  await look('last').fill(second);
  await look('delay').fill('127');
  await look('with-cut').check();
  await look('keep').tap();
  await desk.locator('[name=left]').fill('Private action');
  await desk.locator('.fm-extra summary').filter({hasText:'Title, dialogue'}).tap();
  await desk.locator('[name=want]').fill(hidden);
  await desk.locator('[data-cut] summary').tap();
  await desk.locator('[name=openingCut]').fill('800');
  await desk.locator('[data-cue-film]').tap();
  assert.equal(posts.length,0);
  await desk.locator('[name=openingCut]').fill('127');
  const opened=context.waitForEvent('page');
  await desk.locator('[data-cue-film]').tap();
  const page=await opened,el=s=>page.locator(s),field=k=>el('[name='+k+']');
  const screen=el('[data-short-monitor]');
  await screen.waitFor();
  assert.equal(await page.evaluate(()=>window.opener),null);
  assert.equal(page.url(),origin+short+'/open');
  assert.deepEqual(posts.map(([url])=>url),[short+'/open']);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(posts[0][1])),{opening:first,clue:second,openingCut:'127'});
  assert.ok(!((await page.content()).includes(hidden)));
  assert.equal(await field('picture1').inputValue(),first);
  assert.equal(await field('picture2').inputValue(),second);
  assert.equal(await field('frames1').inputValue(),'127');
  assert.equal(await screen.locator('[data-shot-line]').textContent(),first);
  await el('[data-short-next]').tap();
  assert.ok(await field('picture3').evaluate(f=>f===document.activeElement));
  // Press at the last frame of the first shot. Release after the cut
  // would have passed. Keyboard focus must hold the same shot, too.
  const held=await screen.evaluate(async area=>{
    const play=area.querySelector('[data-film-play]'),edit=area.querySelector('[data-edit-shot]');
    const slider=area.querySelector('[data-scrub]');
    slider.value='126';
    slider.dispatchEvent(new Event('input'));
    play.click();
    edit.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    const paused=play.textContent;
    const at=performance.now();
    await new Promise(resolve=>requestAnimationFrame(function check(now){
      if(now-at>100)resolve();
      else requestAnimationFrame(check);
    }));
    edit.click();
    const focused=document.activeElement.name;
    play.click();
    edit.focus();
    return [paused,focused,play.textContent,slider.value];
  });
  assert.deepEqual(held,['Play','picture1','Play','126']);
  assert.deepEqual(store.storyboards.list(p),[]);
  await screen.locator('[data-cut="1"]').tap();
  assert.match(await screen.locator('[data-clock]').innerText(),/^F127 /u);
  assert.equal(await screen.locator('[data-shot-line]').textContent(),second);
  await screen.locator('[data-edit-shot]').tap();
  assert.ok(await field('picture2').evaluate(f=>f===document.activeElement));
  await field('frames2').fill('0');
  assert.ok(await screen.locator('[data-film-player]').isHidden());
  await field('frames2').fill('15');
  assert.ok(await screen.locator('[data-film-player]').isVisible());
  await field('format').selectOption('portrait');
  await field('title').fill('The paper moon');
  await field('intent').fill('Let the shadow surprise us.');
  await field('notes1').fill(hidden);
  await field('frames3').fill('14');
  await field('picture3').fill('The thread coils around the sun.');
  assert.match(await screen.locator('[data-clock]').innerText(),/^F142 /u);
  assert.match(await screen.locator('[data-duration]').innerText(),/9:16/u);
  for(const width of [320,1210,375]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await el('[data-reel-open]').tap();
  const preview=el('[data-film-dialog][open]');
  await preview.locator('[data-cut="1"]').tap();
  assert.match(await preview.locator('[data-clock]').innerText(),/^F127 /u);
  await preview.locator('[data-dismiss]').tap();
  const id=await field('id').inputValue(),board=path+'/content/storyboards/'+id;
  await el('[data-short-form] [type=submit]').tap();
  await page.waitForURL(origin+board+'/1#film-timing');
  await el('[data-saved-film][open]').waitFor();
  assert.equal(await el('a[href*="undefined"]').count(),0);
  assert.equal(store.manuscript.list(p).length,0);
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(store.missions.list(p).length,0);
  assert.equal(await desk.locator('[name=left]').inputValue(),'Private action');
  assert.equal(await desk.locator('[name=want]').inputValue(),hidden);
  assert.equal(await desk.locator('[name=openingCut]').inputValue(),'127');
  const reel=board+'/1/reel';
  await el('a[href="'+reel+'"]').tap();
  await el('#save-rehearsal').tap();
  await el('[data-film-output] video').waitFor({timeout:55000});
  const [film]=store.chapterReels.history(p,id),plan=store.chapterReels.plan(p,id,picks).plan;
  assert.deepEqual(plan.shots.map(s=>s.start),[0,127,142]);
  assert.ok(!JSON.stringify(plan).includes(hidden));
  assert.equal(await el('a[href*="undefined"]').count(),0);
  const vtt=await (await send(reel+'/cues')).text();
  assert.ok(vtt.includes('00:00:05.292')&&vtt.includes(second)&&!vtt.includes(hidden));
  assert.equal(film.report.frames,156);
  const movie=await probe(join(root,film.versionId),plan);
  assert.equal(movie.length,156*32*18*3);
  await page.getByRole('button',{name:'Place shots on storyboard'}).tap();
  await page.waitForURL(u=>u.pathname===board+'/2');
  const latest=store.storyboards.get(p,id);
  assert.deepEqual(latest.shots.map(s=>s.video.start),[0,5292,5917]);
  assert.deepEqual(errors,[]);
  await context.close();
  const stopped=once(server,'close');
  server.close();
  server.closeAllConnections();
  await stopped;
  close();
  const archive=join(dir,'backup'),target=join(dir,'relocated');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    assert.deepEqual(reopened.storyboards.get(p,id),latest);
    assert.deepEqual(reopened.chapterReels.history(p,id),[{...film,placed:2}]);
    assert.deepEqual(reopened.chapterFilms.origin(p,id,1).frames,[127,15,14]);
    assert.equal(reopened.manuscript.list(p).length,0);
    assert.deepEqual(await readFile(join(target,'library',film.versionId)),await readFile(join(root,film.versionId)));
  }finally{reopened.close()}
});

test('a film-only project cuts original footage and keeps just the chosen shot’s sound', {skip:!live,timeout:85000},async t=>{
  const {store,q:p,value,send,files,root}=await host(t);
  const {miniatureSource}=await import('../src/pier/miniature.mjs');
  const original=await miniatureSource();
  const [{versionId:clip}]=await files.retainGeneratedFiles([original],
    ([copy])=>[store.library.saveChapterMedia(p,'Harbour rushes',copy,original)]);
  const board=uuid(),base='/studio/projects/'+p,desk=base+'/story-lab/short';
  const film={...value,id:board,title:'The other side of the pier'};
  const saved=await send(desk,film);
  assert.equal(saved.status,303);
  const reel=base+'/content/storyboards/'+board+'/1/reel';
  const camera='clip:'+clip;
  const fields={still1:camera,still2:camera,still3:camera,from1:'0',from2:'48',from3:'120',sound2:'on'};
  const first=await send(reel+'/render',fields);
  assert.equal(first.status,303,(await first.text()).slice(-150));
  const repeat=await send(reel+'/render',fields);
  assert.equal(repeat.headers.get('location'),first.headers.get('location'));
  const history=store.chapterReels.history(p,board);
  assert.equal(history.length,1);
  const [movie]=history;
  assert.deepEqual(movie.choices,[part(clip),part(clip,48,true),part(clip,120)]);
  assert.equal(movie.report.runtime,'FFmpeg');
  const path=join(root,movie.versionId);
  const info=await inspectMedia(path,{executable:'ffprobe',formatWhitelist:'mov'});
  assert.equal(info.streams[0].frameCount,156);
  assert.equal(info.streams[0].frameRate,'24/1');
  const {stdout:pcm}=await run('ffmpeg',['-v','error','-nostdin','-threads','2','-i',path,'-vn','-ac','1',
    '-ar','48000','-f','s16le','pipe:1'],{encoding:'buffer',timeout:30000,windowsHide:true});
  const peak=(start,end)=>{
    let value=0;
    for(let i=start*2000;i<end*2000;i++)value=Math.max(value,Math.abs(pcm.readInt16LE(i*2)));
    return value;
  };
  assert.ok(peak(1,46)<4);
  assert.ok(peak(50,118)>120);
  assert.ok(peak(122,154)<4);
  assert.deepEqual(store.manuscript.list(p),[]);
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.catalog().length,0);
});

test('the shot form rejects mismatched, forged and ambiguous video ranges before touching a worker',async t=>{
  const {store,p,q,send,reel,reels,printer,id}=await host(t);
  const clip=clipSource(store,p),foreign=clipSource(store,q),still=photo(store,p),calls=[];
  printer.ready=true;
  printer.chapter=async({job})=>{calls.push(job);throw new Error('Unexpected render')};
  const fields={...cards,still2:'clip:'+clip,from2:'0'};
  for(const bad of [{still2:'clip:'+foreign},{still2:'clip:'+still},{still2:'clip:elsewhere.mp4'}])
    assert.ok([400,409].includes((await send(reel+'/render',{...fields,...bad})).status));
  for(const invalid of [{from1:'1'},{from2:'0001'},{from2:'1.5'},{from2:'-1'},{from2:''},{from2:'1e3'},
    {from2:'7,scale=120'},{from2:'99999999999'},{sound2:'yes'},{sound3:'on'},{url:'https://example.invalid/file.mp4'}])
    assert.equal((await send(reel+'/render',{...fields,...invalid})).status,400,JSON.stringify(invalid));
  assert.deepEqual(calls,[]);
  assert.deepEqual(reels.history(p,id),[]);
  assert.doesNotMatch(await (await send(reel)).text(),new RegExp(foreign));
});
const review=prior=>({id:uuid(),prior:prior??null,decision:'approve',note:'Private cut approval',
  answers:Object.fromEntries(Object.keys(rubric).map(key=>[key,'holds']))});
function approved({store,p,pin}){
  const lab=store.storyLab;
  const scene={...sceneExample,reveal:9,handoff:26,reaction:17,payoff:29,film:'right',secret:'Private scene notes'};
  const draft=lab.save(p,{id:uuid(),parent:null,fact:null,scene,passage:pin});
  return lab.review(p,draft.id,review());
}

const cameraRequest=take=>({take:take.id,review:take.reviews[0].id,shot:'1',from:'26'});
const cameraReport=job=>({...receipt(job),stamp:filmStamp(job.plan),frames:job.range.total,
  start:job.range.start,end:job.range.end,branch:job.plan.branch});
test('the game camera needs the exact passage, active approval, staged picture and a range that fits',async t=>{
  const ctx=await host(t,{lengths:[12,72,36]});
  const {p,q,pin,printer,send,reel,store,dir,root,reels,id}=ctx;
  const lab=store.storyLab,post=reel+'/camera';
  printer.ready=true;
  const good=approved(ctx),fields=cameraRequest(good);
  const other=approved({...ctx,pin:{...pin,start:pin.start+2}});
  const draft=lab.save(p,{id:uuid(),parent:null,scene:sceneExample,fact:null,passage:pin});
  const text=lab.save(p,{id:uuid(),parent:null,scene:{...sceneExample,style:'cards'},fact:null,passage:pin});
  const flat=lab.review(p,text.id,review());
  const page=await (await send(reel)).text();
  assert.ok(page.includes(good.id)&&page.includes(draft.id)&&!page.includes(other.id)&&!page.includes(flat.id));
  assert.doesNotMatch(page,/Private chapter|Private cut|Private scene|Nell|wind floods/iu);
  let calls=0;
  printer.print=async job=>{
    calls++;
    assert.equal(job.source,'camera');
    assert.deepEqual(job.range,{start:26,end:38,offset:0,total:12});
    assert.equal(job.plan.clean,true);
    assert.equal(job.plan.branch,'right');
    for(const shot of job.plan.shots)assert.deepEqual(Object.keys(shot).sort(),['end','stage','start']);
    assert.doesNotMatch(JSON.stringify(job.plan),/Nell|doorway|lighthouse|signal through|private|map room|approval/iu);
    const path=join(dir,'shot.mp4');
    await writeFile(path,Buffer.alloc(2000));
    return job.save({path,filename:'camera.mp4'},cameraReport(job));
  };
  assert.equal((await send(post)).status,405);
  assert.equal((await send(post,fields,false)).status,401);
  assert.equal((await send(post,fields,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(post.replace(p,q),fields)).status,404);
  for(const bad of [{shot:'0'},{shot:'4'},{shot:'2'},{shot:'03'},{from:'26.5'},{from:'-1'},{from:'026'},
    {from:'61'},{branch:'left'},{set:'local'},{frames:'7'},{take:'filename'},{review:''}])
    assert.equal((await send(post,{...fields,...bad})).status,400,JSON.stringify(bad));
  for(const bad of [cameraRequest(other),cameraRequest(flat),{...fields,take:draft.id},{...fields,review:other.reviews[0].id}])
    assert.equal((await send(post,bad)).status,409);
  assert.equal(calls,0);
  const view=reel+'/view';
  const ticket={take:fields.take,review:fields.review};
  assert.equal((await send(view)).status,405);
  assert.equal((await send(view,ticket,false)).status,401);
  assert.equal((await send(view,ticket,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(view,fields)).status,400);
  assert.equal((await send(view,{take:other.id,review:other.reviews[0].id})).status,409);
  assert.equal((await send(view,{take:flat.id,review:flat.reviews[0].id})).status,409);
  const result=await send(view,ticket);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  const preview=await result.json();
  assert.deepEqual(preview,store.reelCamera.plan(p,id,fields).plan);
  assert.doesNotMatch(JSON.stringify(preview),/Nell|lighthouse|signal through|private|map room|approval/iu);
  assert.equal(store.library.videoSources(p).length,0);
  assert.equal(calls,0);
  const first=await send(post,fields);
  assert.equal(first.status,200,(await first.clone().text()).slice(-300));
  const row=await first.json();
  assert.equal(row.reused,false);
  assert.deepEqual([row.frames,row.kind,row.audio,row.camera],[12,'video',false,true]);
  assert.equal(row.label,'Take 1 · F26–37 · Silent');
  assert.deepEqual(await (await send(post,fields)).json(),{...row,reused:true});
  assert.equal(calls,1);
  assert.equal(lab.open(p,good.id).print,null);
  assert.deepEqual(reels.history(p,id),[]);
  assert.equal(store.library.videoSources(q).length,0);
  assert.equal(store.library.videoSources(p).length,1);
  const clip={clip:row.id,from:0,sound:false};
  for(const changed of [{from:1},{sound:true}])
    assert.throws(()=>reels.plan(p,id,[{...clip,...changed},'card','card']),status(400));
  const next=lab.review(p,good.id,review(fields.review));
  assert.equal((await send(view,ticket)).status,409);
  assert.equal((await send(post,fields)).status,409);
  const repeated=await (await send(post,cameraRequest(next))).json();
  assert.notEqual(repeated.id,row.id);
  assert.equal(repeated.reused,false);
  assert.equal(calls,2);
  await writeFile(join(root,repeated.id),Buffer.alloc(2000,1));
  assert.equal((await send(post,cameraRequest(next))).status,409);
  assert.equal(calls,2);
});

test('a camera receipt cannot jump ranges, save a draft or survive a changed approval mid-render',async t=>{
  const ctx=await host(t,{lengths:[12,6,12]});
  const {store,p,id,printer,send,reel,dir,root,withdraw}=ctx;
  const fields=cameraRequest(approved(ctx)),job=store.reelCamera.plan(p,id,fields);
  const shot={...video(),filename:'camera.mp4'};
  for(const bad of [{frames:11},{start:25},{end:40},{stamp:'wrong'},{bytes:1},{status:'pending'},{fps:25},
    {runtime:['Chromium 140']},{branch:'left'},{extra:'private'},{closed:false}]){
    assert.throws(()=>store.reelCamera.save(p,id,fields,shot,{...cameraReport(job),...bad}),status(409));
  }
  printer.ready=true;
  let calls=0;
  printer.print=async job=>{
    const path=join(dir,'stale.mp4');
    await writeFile(path,Buffer.alloc(2000));
    if(!calls++)store.storyLab.review(p,fields.take,{...review(fields.review),decision:'revise'});
    else withdraw();
    return job.save({path,filename:'camera.mp4'},cameraReport(job));
  };
  assert.equal((await send(reel+'/camera',fields)).status,409);
  assert.equal((await send(reel+'/camera',cameraRequest(approved(ctx)))).status,409);
  assert.equal(calls,2);
  assert.equal(store.library.videoSources(p).length,0);
  assert.deepEqual(await readdir(root),[]);
});

test('a populated schema 163 upgrades without attaching any existing footage to a game',async t=>{
  const ctx=await space(t),{store,p,id,source,close,reels}=ctx;
  const take=approved(ctx),fields=cameraRequest(take),job=reels.plan(p,id,picks);
  const film=reels.save(p,id,job,video(),receipt(job));
  close();
  const path=join(source,'studio.sqlite');
  const prior=new DatabaseSync(path);
  try{prior.exec('DROP TABLE chapter_camera; PRAGMA user_version=163;')}finally{prior.close()}
  const next=openStudio(path);
  try{
    assert.deepEqual(next.chapterReels.history(p,id),[film]);
    assert.equal(next.reelCamera.clips(p).size,0);
    const shot=next.reelCamera.plan(p,id,{...fields,from:'0'});
    assert.equal(shot.range.total,48);
    assert.equal(next.reelCamera.find(p,shot),undefined);
  }finally{next.close()}
});

test('an opening on the desk is a checked film reference, never a chapter, extra writing or an approval',async t=>{
  const ctx=await host(t),{store,p,q,id,value,base,reels,send}=ctx;
  const board=store.chapterFilms.saveShort(p,{...value,id:uuid(),picture3:'The last line stays back.'});
  const job=reels.plan(p,board,picks);
  const {versionId:version}=reels.save(p,board,job,video(),receipt(job));
  const project=base+'/story-lab',mark=board+'.'+version+'.49',suffix='?opening='+mark;
  const desk=project+'/moment'+suffix;
  const html=await (await send(desk)).text();
  assert.match(html,/data-film-mark=/);
  assert.match(html,/Shot 2 · F49 · \+1/);
  assert.ok(html.includes(value.picture2)&&html.includes(value.picture1));
  for(const line of [hidden,'The last line stays back.',value.notes2])assert.ok(!html.includes(line),line);
  assert.equal(store.storyLab.list(p).length,0);
  for(const wrong of [desk+'&view=x',desk+'&opening='+mark,desk+'.1',desk.replace('.49','.01'),desk.replace('.49','.-1')])
    assert.equal((await send(wrong)).status,400);
  for(const wrong of [desk.replace('.49','.156'),desk.replace(version,uuid()),desk.replace(board,id),desk.replace(p,q)])
    assert.equal((await send(wrong)).status,409);
  const chapter=approved(ctx);
  assert.equal((await send(project+'/'+chapter.id+suffix)).status,409);
  const draft=store.storyLab.save(p,{id:uuid(),parent:null,scene:sceneExample,fact:null});
  const url=project+'/'+draft.id;
  const decision=review(),fields={id:decision.id,prior:'',note:'',decision:'approve',...decision.answers};
  const revision={id:uuid(),parent:draft.id,fact:'none',...sceneExample};
  for(const parent of ['',chapter.id,uuid()])
    assert.equal((await send(url+'/edit'+suffix,{...revision,parent})).status,400);
  assert.equal((await send(url+'/edit'+suffix+'.0',revision)).status,400);
  assert.equal((await send(project+'/'+chapter.id+'/edit'+suffix,{...revision,parent:chapter.id})).status,409);
  assert.equal(store.storyLab.open(p,draft.id).latest,draft.id);
  assert.equal((await send(url+'/review'+suffix+'.0',fields)).status,400);
  assert.equal((await send(project+'/'+chapter.id+'/review'+suffix,fields)).status,409);
  assert.equal(store.storyLab.open(p,draft.id).reviews.length,0);
  assert.match(await (await send(url+suffix)).text(),/data-review-film/);
  store.library.unpin(p,version);
  assert.equal((await send(desk)).status,409);
  const saved=await send(url+'/review'+suffix,fields);
  assert.equal(saved.status,303);
  assert.equal(saved.headers.get('location'),url+suffix+'#review');
  const lost=await (await send(url+suffix)).text();
  assert.match(lost,/data-missing-film/);
  assert.doesNotMatch(lost,/data-open-cut/);
  const independent=store.storyLab.approved(p,draft.id,fields.id);
  assert.deepEqual(independent.scene,draft.scene);
  assert.equal(independent.passage,null);
  assert.doesNotMatch(await (await send(url)).text(),/data-missing-film|data-review-film/);
});

test('draft both actions beside the held picture, replay it and go straight from approval to the same private cut',
  {skip:!live,timeout:95000},async t=>{
  const ctx=await host(t,{lengths:[12,24,12]});
  const {store,p,value,send,origin,base,key,reels}=ctx;
  const board=store.chapterFilms.saveShort(p,{...value,id:uuid(),title:'At the light & water'});
  const reel=base+'/content/storyboards/'+board+'/1/reel';
  const cue=await pinNoise(ctx);
  assert.equal((await send(reel+'/render',{...cards,cue2:cue.versionId,at2:2,level2:50})).status,303);
  const [film]=reels.history(p,board),version=film.versionId;
  const mark=[board,version,23].join('.');
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const home=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const problems=[],saves=[];
  home.context().on('request',r=>{
    if(!r.url().startsWith(origin+'/'))problems.push('External request');
    if(r.method()==='POST')saves.push(r);
  });
  home.context().on('page',p=>p.on('pageerror',e=>problems.push(e.message)));
  home.on('pageerror',e=>problems.push(e.message));
  home.context().setDefaultTimeout(11000);
  await home.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  await home.goto(origin+reel+'#film');
  const panel=home.locator('[data-handoff]');
  await panel.locator('summary').tap();
  await panel.locator('input').fill('23');
  const [page]=await Promise.all([home.context().waitForEvent('page'),panel.locator('[data-write-choice]').tap()]);
  const q=s=>page.locator(s);
  await q('[data-see-mark]:enabled').waitFor();
  assert.equal(page.url(),origin+base+'/story-lab/moment?opening='+mark);
  const held=()=>page.waitForFunction(()=>{
    const v=document.querySelector('[data-film-mark] video');
    return v.readyState>=2&&v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===23;
  });
  await held();
  assert.equal(await q('[data-film-mark] video').evaluate(v=>v.muted),true);
  await page.waitForFunction(()=>{
    const guide=document.querySelector('.gb-coach').getBoundingClientRect();
    return ['[data-film-mark]','[data-lesson]'].every(selector=>{
      const r=document.querySelector(selector).getBoundingClientRect();
      return r.top>=guide.bottom||r.bottom<=guide.top||r.left>=guide.right||r.right<=guide.left;
    });
  });

  await q('[data-mark-sound]').tap();
  await q('[data-see-mark]').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-film-mark] video').paused);
  await held();
  assert.equal(await q('[data-mark-sound]').getAttribute('aria-pressed'),'true');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const draft=name=>q('[data-lines] [name="'+name+'"]');
  assert.equal(await draft('opening').inputValue(),'');
  assert.equal(await q('[data-crew-brief]').inputValue(),'');
  await q('[data-reading] summary').tap();
  assert.equal(await q('[data-reference]').inputValue(),value.picture2);
  assert.equal(await q('[data-sources] option').count(),2);
  await q('[data-reference]').evaluate(field=>field.select());
  await q('[data-use]').tap();
  assert.equal(await draft('opening').inputValue(),value.picture2);
  const lines={clue:'A pin marks your sister’s house.',left:'Shade the map',right:'Open the door',
    leftLater:'Every house but hers disappears.',rightLater:'The street floods with light.'};
  for(const [name,line] of Object.entries(lines))await draft(name).fill(line);
  const id=await draft('id').inputValue();
  assert.equal(saves.length,0);
  await q('.fm-save [type=submit]').tap();
  const url=origin+base+'/story-lab/'+id;
  await page.waitForURL(url+'?opening='+mark);
  assert.equal(saves.length,1);
  assert.equal(saves[0].url(),origin+base+'/story-lab/moment');
  const body=saves[0].postData();
  for(const secret of [board,version,cue.versionId,hidden,value.notes2,value.picture1])
    assert.ok(!decodeURIComponent(body.replaceAll('+',' ')).includes(secret));
  const take=store.storyLab.open(p,id);
  assert.equal(take.status,'draft');
  assert.equal(take.passage,null);
  assert.equal(take.scene.opening,value.picture2);
  assert.equal(await q('[data-open-cut]').count(),0);
  await q('[data-edit]').tap();
  await page.waitForURL(url+'/edit?opening='+mark);
  const edit=q('[data-scene-form]');
  assert.ok(!(await q('a[href="#review"]').count()));
  await edit.getByText('Choice and consequence',{exact:true}).tap();
  await edit.locator('[name="rightLater"]').fill('The light reaches the houses on the hill.');
  const next=await edit.locator('[name="id"]').inputValue();
  const revised=origin+base+'/story-lab/'+next;
  await edit.locator('[data-save-take]').tap();
  await page.waitForURL(revised+'?opening='+mark);
  assert.equal(saves.length,2);
  assert.equal(saves[1].url(),url+'/edit?opening='+mark);
  assert.ok(!saves[1].postData().includes(board));
  const draft2=store.storyLab.open(p,next);
  assert.equal(draft2.parent,id);
  assert.equal(draft2.status,'draft');
  assert.equal(draft2.passage,null);
  assert.equal(draft2.scene.rightLater,'The light reaches the houses on the hill.');
  assert.equal(store.storyLab.open(p,id).scene.rightLater,lines.rightLater);
  assert.equal(await q('[data-open-cut]').count(),0);
  await q('[data-review]>summary').tap();
  for(const element of await q('[data-review] select').all())await element.selectOption('holds');
  await q('[data-review] button[value=approve]').tap();
  await q('[data-open-cut]').waitFor();
  assert.equal(page.url(),revised+'?opening='+mark+'#review');
  const review=store.storyLab.open(p,next).reviews[0].id;
  await q('[data-open-cut]').tap();
  await q('[data-chapter-cut="23"]').waitFor();
  assert.equal(page.url(),revised+'/cut?board='+board+'&version='+version+'&review='+review+'&frame=23');
  assert.ok((await q('[data-choose-cut=right]').innerText()).includes(lines.right));
  assert.equal(saves.length,3);
  assert.equal(store.storyMovies.find(p,next,review,{board,version,frame:23}),undefined);
  assert.equal(await panel.locator('input').inputValue(),'23');
  assert.deepEqual(problems,[]);
});

async function expectOnPicture(target,x,y){
  const pos=await target.evaluate(button=>{
    const b=button.getBoundingClientRect(),v=document.querySelector('#screen video');
    const box=v.getBoundingClientRect(),s=Math.min(box.width/v.videoWidth,box.height/v.videoHeight);
    const dx=b.x+b.width/2-(box.x+box.width/2),dy=b.y+b.height/2-(box.y+box.height/2);
    return {width:b.width,height:b.height,x:50+dx*100/(s*v.videoWidth),y:50+dy*100/(s*v.videoHeight)};
  });
  assert.equal(pos.width,44);
  assert.equal(pos.height,44);
  assert.ok(Math.abs(pos.x-x)<2&&Math.abs(pos.y-y)<2,JSON.stringify(pos));
}

test('a private three-film rehearsal keeps the same ordered pictures through a rewrite and never approves a scene',
  {skip:!live,timeout:100000},async t=>{
  const ctx=await host(t,{lengths:[10,14,24]});
  const {base,store,origin,key,p,send,reels,value}=ctx;
  const lab=store.storyLab;
  async function film(title){
    const board=store.chapterFilms.saveShort(p,{...value,id:uuid(),title,format:'portrait',picture2:title});
    assert.equal((await send(base+'/content/storyboards/'+board+'/1/reel/render',cards)).status,303);
    return {board,version:reels.history(p,board)[0].versionId};
  }
  const start=await film('Lamp'),a=await film('Radio'),b=await film('Rowboat');
  const cut={...start,frame:47,endingA:a.version,endingB:b.version};
  const scene={...sceneExample,title:'The last lamp',film:'right'};
  const take=lab.save(p,{id:uuid(),parent:null,scene,fact:null});
  const story=base+'/story-lab/',url=story+take.id;
  const preview=url+'/screen',query='?'+new URLSearchParams(cut);
  const simple='?opening='+start.board+'.'+start.version+'.47';
  const paired=simple+'.'+cut.endingA+'.'+cut.endingB;
  const saved=()=>store.projectDetails(p).revisions.length;
  const count=saved();
  assert.notEqual((await send(preview+query,null,false)).status,200);
  assert.equal((await send(preview+query,{})).status,405);
  for(const path of [preview+query+'&extra=1',preview+query+'&frame=47',preview+query+'&review=x',
    preview+query.replace(cut.endingB,cut.endingA),preview+query.replace('47&endingA','01&endingA'),story+'moment'+paired])
    assert.equal((await send(path)).status,400);
  const adapted=approved(ctx);
  assert.equal((await send(story+adapted.id+'/screen'+query)).status,409);
  assert.equal((await send(preview+query.replace('47&endingA','22&endingA'))).status,409);
  const html=await (await send(preview+query)).text();
  for(const text of [hidden,scene.prose,scene.secret,value.notes2,'Private cut approval'])assert.ok(!html.includes(text));
  assert.match(html,/data-three-films/);
  assert.doesNotMatch(html,/data-review-film|data-print-movie|data-scene-form/);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const problems=[],saves=[];
  context.on('page',p=>p.on('pageerror',e=>problems.push(e.message)));
  context.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))problems.push('External request');
    if(r.method()==='POST')saves.push(r);
  });
  context.setDefaultTimeout(14000);
  await context.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  const home=await context.newPage();
  await home.goto(origin+url+simple+'#review');
  const menu=home.locator('[data-select-endings]');
  await menu.locator('summary').tap();
  await menu.locator('[name=endingA]').selectOption(a.version);
  await menu.locator('[name=endingB]').selectOption(b.version);
  const [page]=await Promise.all([context.waitForEvent('page'),menu.locator('button').tap()]);
  await page.waitForURL(origin+preview+query);
  const q=s=>page.locator(s);
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  const button=name=>page.getByRole('button',{name,exact:true});
  await q('#start-film:enabled').waitFor();
  assert.ok(await fits());
  assert.equal(await page.evaluate(()=>window.opener===null),true);
  assert.ok(await q('#untimed').evaluate(el=>el.offsetWidth<32));
  await q('#untimed').check();
  await q('#start-film').tap();
  assert.equal(await q('[data-cover]').isVisible(),false);
  assert.equal(await q('#start-film').isVisible(),false);
  await q('#skip-opening').tap();
  await button(scene.left).waitFor();
  assert.equal(await q('#picture-text p').innerText(),scene.reminder);
  assert.ok(await fits());
  assert.ok(await q('#decision .actions button').last().evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight));
  const editor=q('.place-picture');
  const move=i=>editor.locator('[data-move="'+i+'"]');
  const choose=i=>q('[data-picture-actions] button').nth(i);
  const manual=q('[data-place-actions] button');
  assert.equal(await q('[data-picture-actions]').isVisible(),false);
  await q('#untimed').uncheck();
  await q('#choice-timer:visible').waitFor();
  await manual.tap();
  await editor.waitFor();
  assert.equal(await q('#untimed').isChecked(),true);
  assert.equal(await q('#choice-timer').isVisible(),false);
  assert.ok((await move(0).innerText()).includes(scene.left));
  assert.ok((await move(1).innerText()).includes(scene.right));
  assert.ok(await editor.evaluate(d=>d.scrollWidth<=d.clientWidth));
  assert.ok(await editor.locator('canvas').evaluate(c=>{
    const ctx=c.getContext('2d');
    const rgba=ctx.getImageData(0,0,c.width,c.height).data;
    return c.height>c.width && rgba.some((part,i)=>i%4!==3&&part>60);
  }));
  const place=async(x,y)=>{
    const box=await editor.locator('canvas').boundingBox();
    await page.touchscreen.tap(box.x+box.width*x/100,box.y+box.height*y/100);
  };
  await place(50,27);
  await move(1).tap();
  await place(51,40);
  assert.ok(await editor.locator('[data-apply]').isDisabled());
  await place(50,79);
  await move(1).press('Shift+ArrowLeft');
  const point=await editor.locator('[role=status]').innerText();
  assert.match(point,/B · 4[456]% from left, (78|79|80)% from top/);
  await editor.locator('[data-apply]').tap();
  const onPicture=(i,x,y)=>expectOnPicture(choose(i),x,y);
  await choose(1).waitFor();
  await onPicture(0,50,27);
  await onPicture(1,45,79);
  const nextPlacement=()=>q('footer [data-place-review]').evaluate(link=>link.href);
  const layout=await nextPlacement();
  assert.ok(layout.startsWith(origin+url+paired+'.m')&&layout.endsWith('#review'));
  assert.equal(layout,await q('nav [data-place-review]').evaluate(link=>link.href));
  const mark=layout.slice((origin+url+paired+'.').length,-7);
  const confirm=await (await send(url+paired+'.'+mark)).text();
  assert.ok(confirm.includes('Two choices placed on the picture.'));
  assert.ok(confirm.includes('spots='+mark));
  assert.equal((await send(preview+query+'&spots='+mark+'&spots='+mark)).status,400);
  assert.equal((await send(preview+query+'&spots=m43-44-42-45')).status,400);
  assert.equal((await send(url+simple+'.'+mark)).status,400);
  assert.equal((await send(url+paired+'.'+mark+'.'+mark)).status,400);
  await manual.tap();
  await place(80,50);
  await editor.locator('[data-cancel]').tap();
  await onPicture(0,50,27);
  const detached=await choose(1).elementHandle();
  await choose(0).tap();
  assert.equal(await q('[data-picture-actions]').isVisible(),false);
  await button('Start over').waitFor();
  assert.ok((await q('#screen video').getAttribute('src')).includes(cut.endingA));
  await button('Start over').tap();
  await q('#skip-opening').tap();
  await choose(1).waitFor();
  await detached.evaluate(b=>b.click());
  assert.ok(await choose(1).isVisible());
  await page.setViewportSize({width:1280,height:820});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await onPicture(1,45,79);
  await page.setViewportSize({width:660,height:213});
  await q('[data-picture-actions]').waitFor({state:'hidden'});
  assert.ok(await button(scene.right).isVisible());
  await page.setViewportSize({width:1280,height:820});
  await choose(1).waitFor();
  await choose(1).press('Enter');
  await button('Start over').waitFor();
  assert.ok((await q('#screen video').getAttribute('src')).includes(cut.endingB));
  await button('Start over').tap();
  await q('#skip-opening').tap();
  await manual.tap();
  await editor.waitFor();
  await place(4,17);
  await move(1).tap();
  await place(96,83);
  await editor.locator('[data-apply]').tap();
  await onPicture(0,10,17);
  await onPicture(1,90,83);
  await page.setViewportSize({width:660,height:425});
  await q('[data-picture-actions]').waitFor({state:'hidden'});
  assert.match(await q('[data-place-actions] small').innerText(),/edge/);
  assert.ok(await button(scene.left).isVisible());
  await page.setViewportSize({width:1280,height:820});
  await choose(0).waitFor();
  await manual.tap();
  await editor.waitFor();
  await page.keyboard.press('Escape');
  await editor.waitFor({state:'hidden'});
  assert.ok(await manual.evaluate(n=>document.activeElement===n));
  await manual.tap();
  await editor.locator('[data-remove]').tap();
  assert.equal(await nextPlacement(),origin+url+paired+'#review');
  assert.equal(await q('[data-picture-actions]').isVisible(),false);
  assert.equal(await q('#screen video').evaluate(v=>v.controls),true);
  await page.setViewportSize({width:375,height:812});
  await button(scene.left).tap();
  await button('Start over').waitFor();
  assert.ok((await q('#screen video').getAttribute('src')).includes(cut.endingA));
  assert.equal(await q('#picture-text p').innerText(),scene.leftLater);
  await page.setViewportSize({width:1280,height:820});
  await q('#untimed').uncheck();
  await button('Start over').tap();
  await q('#choice-timer:visible').waitFor();
  assert.equal(await q('#picture-text p').innerText(),scene.line);
  await q('.gb-coach').tap();
  assert.equal(await q('#untimed').isChecked(),true);
  assert.equal(await q('#choice-timer').isVisible(),false);
  await q('.gb-tutor [data-close]').tap();
  await q('#untimed').uncheck();
  await button('Start over').waitFor();
  assert.ok((await q('#screen video').getAttribute('src')).includes(cut.endingB));
  assert.equal(await q('#picture-text p').innerText(),scene.rightLater);
  assert.ok(await fits());
  assert.equal(saves.length,0);
  assert.equal(lab.open(p,take.id).status,'draft');
  await q('[data-three-films] nav a[href*="/edit"]').tap();
  await page.waitForURL(origin+url+'/edit'+paired);
  const edit=q('[data-scene-form]');
  await edit.locator('[name=title]').fill('Goodnight, keeper');
  const id=await edit.locator('[name=id]').inputValue();
  await edit.locator('[data-save-take]').tap();
  await page.waitForURL(origin+story+id+paired);
  const newPath=story+id+'/screen'+query;
  assert.equal(await q('[data-screen-films]').getAttribute('href'),newPath);
  assert.equal(await q('[data-open-cut]').count(),0);
  assert.equal((await send(preview+query)).status,409);
  assert.equal((await send(newPath)).status,200);
  assert.equal(lab.open(p,id).status,'draft');
  assert.equal(lab.open(p,take.id).reviews.length,0);
  assert.equal(saves.length,1);
  assert.ok(!saves[0].postData().includes(cut.endingB));
  await page.goto(origin+newPath+'&spots='+mark);
  await q('#untimed').check();
  await q('#start-film').tap();
  await q('#skip-opening').tap();
  await choose(1).waitFor();
  await onPicture(0,50,27);
  await onPicture(1,45,79);
  await q('footer [data-place-review]').tap();
  await page.waitForURL(origin+story+id+paired+'.'+mark+'#review');
  await q('[data-review]>summary').tap();
  for(const el of await q('[data-review] select').all())await el.selectOption('holds');
  await q('[data-review] button[value=approve]').tap();
  await q('[data-open-cut]').waitFor();
  const decision=lab.open(p,id).reviews[0].id;
  assert.equal(await q('[data-open-cut]').getAttribute('href'),
    story+id+'/cut?'+new URLSearchParams({...start,review:decision,frame:47,endingA:a.version,endingB:b.version,spots:mark}));
  assert.equal(saved(),count);
  store.library.unpin(p,cut.endingB);
  assert.equal((await send(newPath)).status,409);
  const lost=await (await send(story+id+paired)).text();
  assert.match(lost,/data-missing-film/);
  assert.doesNotMatch(lost,/data-open-cut|data-screen-films/);
  assert.equal(lab.open(p,id).status,'approved');
  assert.deepEqual(problems,[]);
});

test('the director opens one approved path at a time and the desk cannot assume another approval',async t=>{
  const ctx=await host(t),{store,p,q,id,value,base,send,reels}=ctx;
  const board=store.chapterFilms.saveShort(p,{...value,id:uuid()});
  const make=id=>{
    const job=reels.plan(p,id,picks);
    return reels.save(p,id,job,video(),receipt(job)).versionId;
  };
  const version=make(board),chapter=make(id);
  const take=approved({...ctx,pin:null}),author=take.reviews[0].id;
  const path=base+'/story-lab/'+take.id+'/cut';
  const cut={board,version,review:author,frame:0};
  const open=(extra={})=>path+'?'+new URLSearchParams({...cut,direct:'A',...extra});
  for(const [side,arm,other] of [['A','left','right'],['B','right','left']]){
    const url=open({direct:side});
    const guest=await send(url,null,false);
    assert.equal(guest.status,303);
    assert.equal(guest.headers.get('location'),'/studio/sign-in');
    const res=await send(url);
    assert.equal(res.status,200);
    const html=await res.text();
    assert.ok(html.includes('Direct ending '+side));
    assert.ok(html.includes(take.scene[arm+'Later']));
    assert.ok(!html.includes(take.scene[other+'Later']));
    assert.ok(!html.includes(take.scene.secret));
    assert.ok(!url.includes(take.scene[arm]));
  }
  assert.equal(store.storyLab.history(p,take.id).length,1);
  assert.equal(store.missions.list(p,10).length,0);
  assert.equal((await send(open({direct:'both'}))).status,400);
  assert.equal((await send(open()+'&direct=B')).status,400);
  assert.equal((await send(open({discussion:uuid()}))).status,400);
  assert.equal((await send(open({review:uuid()}))).status,409);
  assert.equal((await send(open({endingA:version}))).status,400);
  assert.equal((await send(path,{...cut,direct:'B'})).status,400);
  assert.notEqual((await send(open().replace(p,q))).status,200);
  const adapted=approved(ctx);
  const adaptedCut={direct:'B',board:id,version:chapter,frame:0,review:adapted.reviews[0].id};
  assert.equal((await send(base+'/story-lab/'+adapted.id+'/cut?'+new URLSearchParams(adaptedCut))).status,409);
  store.library.unpin(p,version);
  assert.equal((await send(open())).status,409);
  assert.equal(store.catalog().length,0);
});

test('direct two endings on a phone, invite the crew only by choice and return to the exact cut',
  {skip:!live,timeout:130000},async t=>{
  const ctx=await host(t),{store,p,base,send,reels,value,key,origin}=ctx;
  const board=store.chapterFilms.saveShort(p,{...value,id:uuid(),format:'portrait'});
  const reel=base+'/content/storyboards/'+board+'/1/reel';
  assert.equal((await send(reel+'/render',cards)).status,303);
  const version=reels.history(p,board)[0].versionId;
  const take=approved({...ctx,pin:null}),review=take.reviews[0].id;
  const path=base+'/story-lab/'+take.id+'/cut';
  const url=origin+path+'?'+new URLSearchParams({board,version,review,frame:13});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  context.setDefaultTimeout(13000);
  const errors=[],sent=[],versions=[],boards=[];
  context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
  context.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))errors.push('unexpected destination');
    if(r.url().endsWith('short/crew')&&r.method()==='POST')sent.push(true);
  });
  await context.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  const original=await context.newPage();
  await original.goto(url);
  await original.locator('[data-keep-cut-note] summary').tap();
  const note=original.locator('[data-keep-cut-note] textarea');
  await note.fill('Do not lose this note.');
  await original.locator('[data-select-endings] summary').tap();
  let cut=original;
  for(const [side,arm] of [['A','left'],['B','right']]){
    const [desk]=await Promise.all([cut.waitForEvent('popup'),cut.locator('[data-direct-ending='+side+']').tap()]);
    const q=s=>desk.locator(s),field=name=>q('[name='+name+']');
    await q('[data-short-monitor]').waitFor();
    assert.equal(await desk.evaluate(()=>window.opener===null),true);
    assert.ok(await fits(desk));
    assert.equal(await q('[data-short-next]').isVisible(),false);
    assert.equal(await field('format').inputValue(),'portrait');
    assert.equal(await field('intent').inputValue(),take.scene[arm+'Value']);
    assert.equal(await field('picture1').inputValue(),take.scene[arm]);
    assert.equal(await field('picture2').inputValue(),take.scene[arm+'Reply']);
    assert.equal(await field('picture3').inputValue(),take.scene[arm+'Later']);
    assert.equal(Number(await field('frames1').inputValue())+Number(await field('frames2').inputValue()),17);
    assert.equal(await field('frames3').inputValue(),'29');
    const next=await field('id').inputValue();
    boards.push(next);
    if(side==='A'){
      await q('[data-crew]>summary').tap();
      const brief=q('[data-crew-script]');
      assert.equal(await brief.inputValue(),'');
      await q('[data-crew-copy-opening]').tap();
      const snapshot=take.scene.left+'\n\n'+take.scene.leftReply;
      assert.equal(await brief.inputValue(),snapshot);
      assert.equal(await q('[data-final-image]').inputValue(),take.scene.leftLater);
      await field('picture1').fill('The bar judders on the hook.');
      desk.once('dialog',dialog=>dialog.dismiss());
      await q('[data-crew-copy-opening]').tap();
      assert.equal(await brief.inputValue(),snapshot);
      desk.once('dialog',dialog=>dialog.accept());
    }
    await q('[data-short-form] button[type=submit]').tap();
    await q('[data-ending-saved]').waitFor();
    assert.ok(await fits(desk));
    const [edit]=await Promise.all([desk.waitForEvent('popup'),q('[data-direct-print]').tap()]);
    await edit.locator('#save-rehearsal').tap();
    await edit.waitForURL(u=>u.hash==='#film',{timeout:45000});
    const printed=reels.history(p,next)[0];
    assert.equal(printed.report.frames,46);
    versions.push(printed.versionId);
    await edit.close();
    await q('[data-direct-return]').tap();
    await desk.waitForURL(url+'#filmed-endings?side='+side+'&board='+next+(side==='B'?'&keep='+versions[0]:''));
    await desk.locator('[data-select-endings][open]').waitFor();
    assert.ok(await fits(desk));
    cut=desk;
  }
  const menu=cut.locator('[data-select-endings]');
  assert.equal(await menu.locator('[name=endingA]').inputValue(),versions[0]);
  assert.equal(await menu.locator('[name=endingB]').inputValue(),versions[1]);
  const [reviewPage]=await Promise.all([cut.waitForEvent('popup'),menu.locator('form button').tap()]);
  await reviewPage.locator('[data-selected-endings]').waitFor();
  const query=new URL(reviewPage.url()).searchParams;
  assert.equal(query.get('endingA'),versions[0]);
  assert.equal(query.get('endingB'),versions[1]);
  assert.equal(query.get('frame'),'13');
  assert.equal(query.get('review'),review);
  // When another mix exists for the same board, only the other path
  // may carry over. A missing one must not fall back to any other film.
  const cue=await pinNoise(ctx);
  const editor=base+'/content/storyboards/'+boards[1]+'/1/reel/render';
  assert.equal((await send(editor,{...cards,cue3:cue.versionId,at3:1,level3:50})).status,303);
  await cut.reload();
  await menu.getByText(/several rehearsals/).waitFor();
  assert.equal(await menu.locator('[name=endingA]').inputValue(),versions[0]);
  assert.equal(await menu.locator('[name=endingB]').inputValue(),'');
  for(const f of reels.history(p,boards[1]))store.library.unpin(p,f.versionId);
  await cut.reload();
  await menu.getByText(/No pinned rehearsal/).waitFor();
  assert.equal(await menu.locator('[name=endingA]').inputValue(),versions[0]);
  assert.equal(await menu.locator('[name=endingB]').inputValue(),'');
  assert.equal(await note.inputValue(),'Do not lose this note.');
  assert.deepEqual(store.storyLab.open(p,take.id),take);
  assert.deepEqual(store.missions.list(p,5),[]);
  assert.deepEqual(sent,[]);
  assert.deepEqual(errors,[]);
});

test('filmed endings stay on their exact ordered rehearsals, decision and frame, including Canvas notes',async t=>{
  const ctx=await host(t),{store,p,q,id,value,base,send,reels}=ctx;
  const {storyMovies:movies,chapterFilms:films}=store;
  const make=(board,pictures=picks,project=p)=>{
    const job=reels.plan(project,board,pictures);
    return reels.save(project,board,job,video(),receipt(job)).versionId;
  };
  const board=films.saveShort(p,{...value,id:uuid()});
  const version=make(board),chapter=make(id);
  const first=films.saveShort(p,{...value,id:uuid(),title:'Through the <door>',frames3:'7'});
  const second=films.saveShort(p,{...value,id:uuid(),title:'Private rehearsal B',frames2:'3'});
  const artwork=photo(store,p);
  const earlier=make(first),endingA=make(first,[artwork,'card','card']),endingB=make(second);
  const foreign=make(films.saveShort(q,{...value,id:uuid()}),picks,q);
  store.library.unpin(p,earlier);
  const menu=reels.endingChoices(p,version);
  assert.deepEqual(menu.map(r=>[r.id,r.number,r.frames]),[[endingB,1,87],[endingA,2,127]]);
  const take=approved({...ctx,pin:null}),author=take.reviews[0].id;
  const baseCut={board,version,review:author,frame:0},cut={...baseCut,endingA,endingB};
  const url=base+'/story-lab/'+take.id+'/cut';
  const path=fields=>url+'?'+new URLSearchParams(fields);
  const open=()=>movies.opening(p,take.id,author,cut);
  assert.equal(movies.opening(p,take.id,author,baseCut).endings,undefined);
  assert.deepEqual(open().endings.map(f=>[f.asset.id,f.frame,f.frame-f.offset]),[[endingA,126,120],[endingB,86,51]]);
  for(const extension of [{endingA},{endingB},{endingA,endingB:''},{endingA,endingB:endingA},
    {endingA:version,endingB},{endingA,endingB:version},{endingA,endingB:'wrong'},{endingA,endingB,other:'extra'}]){
    const fields={...baseCut,...extension};
    assert.equal((await send(path(fields))).status,400);
    assert.equal((await send(url,fields)).status,400);
  }
  assert.equal((await send(path(cut)+'&endingB='+endingB)).status,400);
  assert.equal((await send(url,new URLSearchParams(path(cut).split('?')[1]+'&endingA='+endingA))).status,400);
  for(const bad of [chapter,foreign,earlier,uuid()]){
    assert.equal((await send(path({...cut,endingA:bad}))).status,409);
    assert.equal((await send(url,{...cut,endingB:bad})).status,409);
  }
  const adaptation=approved(ctx);
  const source={board:id,version:chapter,review:adaptation.reviews[0].id,frame:0};
  assert.throws(()=>movies.opening(p,adaptation.id,source.review,{...source,endingA,endingB}),status(409));
  const subject='cut.'+[take.id,board,version,author,0,endingA,endingB].join('.');
  const post=()=>store.postBrief(p,{id:uuid(),brief:'The second ending holds the door too long.'},undefined,undefined,{studioWork:subject});
  const work=studioWorkReview(store,p,subject);
  assert.equal(base+work.link,path(cut));
  for(const secret of [hidden,'Private rehearsal B',endingA,endingB,take.scene.secret])
    assert.ok(!work.question.includes(secret));
  for(const bad of [subject+'.extra',subject.replace('.'+endingB,''),subject.replace(endingB,endingA)])
    assert.throws(()=>studioWorkReview(store,p,bad),status(400));
  const suffix='&discussion=brief.'+post(),swap={...cut,endingA:endingB,endingB:endingA};
  const response=await send(path(cut)+suffix);
  assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/Through the &lt;door&gt;/);
  assert.match(html,/The second ending holds/);
  assert.doesNotMatch(html,/Private chapter only|<door>/);
  for(const other of [baseCut,swap,{...cut,frame:1}])assert.equal((await send(path(other)+suffix)).status,404);
  for(const key of [artwork,endingA,endingB]){
    const {id:asset}=store.library.projectAssets(p).find(r=>r.version_id===key);
    store.library.unpin(p,key);
    assert.throws(post,status(404));
    assert.throws(open,status(409));
    assert.equal((await send(url,cut)).status,409);
    assert.equal((await send(path(cut))).status,409);
    store.library.pin(p,asset,key);
  }
  assert.equal(open().endings.length,2);
  store.storyLab.review(p,take.id,review(author));
  assert.throws(open,status(409));
  assert.equal((await send(url,cut)).status,409);
  assert.equal(store.catalog().length,0);
});

// Keep real film feedback on its original saved choice. The specialist
// runner can use a local model only in an explicitly enabled integration run.
function endingRunner(ctx){
  const {store,dir}=ctx;
  const model=process.env.GAMEBRAIN_TEST_ENDING_OPENBOT;
  const fixture={
    provider:'ollama',model:'fixture',async installedDigest(){return '7'.repeat(64)},
    async complete({messages}){
      const packet=JSON.parse(messages[1].content);
      let content='Check the lantern on the first picture.';
      if(packet.crew)content=JSON.stringify(Object.fromEntries(packet.crew.map(({id})=>[id,'Follow the cue as '+id])));
      if(packet.assignments){
        const actor=id=>packet.assignments.find(a=>a.roleId===id).number;
        content=JSON.stringify({recommendation:2,rationale:'Leave the first picture quiet.',
          onCut:{assignment:actor('sound-effects-designer'),tradeoff:'The cue may mask the cut.'},
          later:{assignment:actor('editor'),tradeoff:'The sound could trail the action.'}});
      }
      return {complete:true,message:{role:'assistant',content}};
    }
  };
  const backend=model?createOpenBotTextBackend({backend:createOllamaBackend({model}),scratchRoot:dir,
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):fixture;
  return createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
}

async function checkCueAudition(ctx,{editing,work,selected,ordered}){
  const {store,p,reels,root,send,origin}=ctx;
  const panel=editing.locator('details[data-sound-check]');
  await panel.locator('summary').tap();
  assert.match(await panel.innerText(),/F0 and F5[\s\S]+0.200 s[\s\S]+0.208 s/);
  const source=reels.endingChoices(p,ordered.version).find(row=>row.id===ordered.endingB);
  const [original]=reels.history(p,source.board);
  const {effect}=original.choices[2];
  const form=panel.locator('form');
  await form.locator('select').selectOption(effect.id);
  const job=await form.evaluate(f=>Object.fromEntries(new FormData(f)));
  assert.equal(job.mission,work.split('/').at(-1));
  assert.ok(selected.endsWith(job.feedback));
  const url=await form.getAttribute('action');
  assert.equal((await send(url,job,false)).status,401);
  assert.equal((await send(url,job,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(url)).status,400);
  assert.equal((await send(url,{...job,at:'3'})).status,400);
  for(const changed of [{direct:'A'},{cue:uuid()},{mission:uuid()},{endingB:uuid()}])
    assert.equal((await send(url,{...job,...changed})).status,409);
  assert.equal(reels.history(p,source.board).length,1);
  const draft=editing.locator('[name=picture1]');
  await draft.fill('A change still in progress.');
  const prepare=form.getByRole('button',{name:'Prepare both mixes'});
  const compare=form.getByRole('link',{name:/Compare sound/});
  const wait=Promise.withResolvers();
  // Stop a held request and leave the private draft available for retry.
  await editing.route(origin+url,async route=>{await wait.promise;await route.abort().catch(()=>{})},{times:1});
  const intercepted=editing.waitForRequest(origin+url);
  await prepare.tap();
  await intercepted;
  assert.equal(await form.locator('select').isDisabled(),true);
  await form.getByRole('button',{name:'Stop'}).tap();
  wait.resolve();
  await form.getByText(/Stopped waiting/).waitFor();
  assert.equal(await compare.count(),0);
  assert.equal(reels.history(p,source.board).length,1);
  await prepare.tap();
  await compare.waitFor({timeout:35000});
  assert.equal(await form.locator('select').isEnabled(),true);
  const [mix]=await Promise.all([editing.context().waitForEvent('page'),compare.tap()]);
  await mix.waitForURL('**/reel?listen=*',{timeout:35000});
  assert.equal(await mix.evaluate(()=>window.opener===null),true);
  const dialog=mix.locator('[data-reel-listen]');
  await dialog.waitFor({timeout:14000});
  assert.match(await dialog.locator('[data-differences]').innerText(),/F0 · 100%[\s\S]*F5 · 100%/);
  assert.equal(await draft.inputValue(),'A change still in progress.');
  for(const page of [mix,editing])assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [later,now,before]=reels.history(p,source.board);
  assert.deepEqual(original,before);
  for(const [copy,at] of [[now,0],[later,5]]){
    assert.deepEqual(copy.choices,[{picture:original.choices[0],effect:{id:effect.id,level:100,at}},...original.choices.slice(1)]);
    assert.equal(copy.report.quality,original.report.quality);
    const rms=await soundWindow(join(root,copy.versionId));
    assert.ok(rms(7,9)>300&&rms(11,34)<4&&rms(39,58)>100);
    assert.ok(at?rms(1,4)<4:rms(1,4)>300);
  }
  const again=await send(url,job);
  assert.equal(again.status,303);
  assert.equal(origin+again.headers.get('location'),mix.url());
  const tryIt=mix.locator('[data-mix-cut]');
  await tryIt.locator('summary').tap();
  assert.match(await tryIt.innerText(),/ending B[\s\S]*timer selected/);
  const go=mix.getByRole('link',{name:/Try mix B/});
  assert.equal(await tryIt.getByRole('link',{name:/Original note/}).getAttribute('href'),selected);
  assert.equal(await tryIt.getByRole('link',{name:/Sound discussion/}).getAttribute('href'),work);
  const baseline=selected.split('/outcomes?')[0].split('/').at(-1);
  const link=new URL(again.headers.get('location'),origin);
  assert.equal(link.searchParams.get('ending'),job.mission);
  assert.equal((await send(link.pathname+link.search+'&ending='+job.mission)).status,400);
  assert.equal((await send(link.pathname+link.search+'&discussion='+uuid())).status,400);
  assert.equal((await send(link.pathname+link.search.replace(job.mission,uuid()))).status,404);
  assert.equal((await send(link.pathname+link.search.replace(now.versionId,ordered.endingA))).status,409);
  const [cutPage]=await Promise.all([mix.context().waitForEvent('page'),go.tap()]);
  await cutPage.locator('[data-chapter-cut]').waitFor();
  const next=new URL(cutPage.url());
  for(const name of ['review','version','board','endingA','frame'])
    assert.equal(next.searchParams.get(name),String(ordered[name]));
  assert.equal(next.searchParams.get('endingB'),later.versionId);
  assert.equal(await cutPage.evaluate(()=>window.opener===null),true);
  assert.ok(await mix.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await tryIt.getByRole('link',{name:/Compare saved cuts/}).count(),0);
  await cutPage.locator('[data-choose-cut=right]').tap();
  await cutPage.locator('[data-cut-outcome=right] video').waitFor();
  await cutPage.locator('[data-make-movie]').tap();
  await cutPage.waitForURL('**/revisions/*/play',{timeout:60000});
  const candidate=new URL(cutPage.url()).pathname.split('/').at(-2);
  assert.notEqual(candidate,baseline);
  const media=async id=>(await filmOutcomes(store.revisionWebBuild(p,id).build,ctx.webBuilds));
  const beforePaths=await media(baseline),afterPaths=await media(candidate);
  for(const [key,{from,to}] of beforePaths){
    const path=afterPaths.get(key);
    assert.equal(path.from.sha256,from.sha256);
    if(key==='s1-s2')assert.equal(path.to.sha256,to.sha256);
    else assert.equal(path.to.sha256,later.sha256);
  }
  await mix.reload();
  await tryIt.locator('summary').tap();
  const compareCut=tryIt.getByRole('link',{name:/Compare saved cuts/});
  assert.equal(await compareCut.getAttribute('href'),selected+'&candidate='+candidate);
  const [outcomes]=await Promise.all([mix.context().waitForEvent('page'),compareCut.tap()]);
  await outcomes.waitForURL(origin+selected+'&candidate='+candidate);
  const compareForm=outcomes.locator('form').filter({has:outcomes.getByRole('button',{name:'Compare outcomes'})});
  await compareForm.waitFor();
  const pathSelect=compareForm.locator('select[name=route]');
  assert.equal(await pathSelect.inputValue(),'s1-s3-wait');
  await pathSelect.selectOption('s1-s3');
  assert.equal(await pathSelect.inputValue(),'s1-s3');
  assert.equal(store.comparisons.forFilmNote(p,job.feedback).length,0);
  assert.equal(await draft.inputValue(),'A change still in progress.');
  await outcomes.close();
  await cutPage.close();
  store.library.unpin(p,ordered.endingB);
  await mix.reload();
  await tryIt.locator('summary').tap();
  assert.match(await tryIt.innerText(),/approved take or a pinned film has changed/);
  assert.equal(await tryIt.getByRole('link',{name:/Try mix/}).count(),0);
  store.library.pin(p,original.assetId,ordered.endingB);
  assert.equal(reels.history(p,source.board).length,3);
  store.library.unpin(p,now.versionId);
  assert.equal((await send(url,job)).status,409);
  store.library.pin(p,now.assetId,now.versionId);
  await form.locator('select').selectOption('');
  assert.equal(await compare.count(),0);
  await mix.close();
}

async function checkEndingDirection(ctx,{revision,ordered,take,page,runner}){
  const {store,p,send,origin,base,dir}=ctx;
  const {missions}=store;
  const {build}=store.revisionWebBuild(p,revision);
  const {reference}=(await filmOutcomes(build,ctx.webBuilds)).get('s1-s3-wait');
  const note={intent:'note',requestId:uuid(),route:reference.key,manifest:reference.manifest,
    observation:'Our <private> cue should wait until the window opens.'};
  const path=base+'/revisions/'+revision+'/outcomes';
  const save=async fields=>{
    const result=await send(path,fields);
    assert.equal(result.status,303);
    return result.headers.get('location');
  };
  const selected=await save(note);
  const pressed=await save({...note,requestId:uuid(),route:'s1-s3',observation:'Try the button later.'});
  const left=await save({...note,requestId:uuid(),route:'s1-s2',observation:'Other side only.'});
  const toNote=entry=>entry.split('?note=')[1];
  const url=base+'/story-lab/'+take.id+'/cut?'+new URLSearchParams(ordered);
  const direct=url+'&direct=B&feedback='+toNote(selected);
  const get=async route=>{
    const response=await send(route);
    assert.equal(response.status,200);
    return (await response.text()).replaceAll('&amp;','&');
  };
  assert.ok((await get(selected)).includes('href="'+direct+'"'));
  assert.ok((await get(left)).includes('href="'+url+'&direct=A&feedback='+toNote(left)+'"'));
  assert.notEqual((await send(direct,null,false)).status,200);
  assert.equal((await send(url+'&feedback='+toNote(selected))).status,400);
  assert.equal((await send(direct+'&feedback='+toNote(selected))).status,400);
  assert.equal((await send(direct.replace('direct=B','direct=A'))).status,409);
  assert.equal((await send(direct.replace('frame=23','frame=22'))).status,404);
  assert.equal((await send(direct.replace(ordered.endingB,uuid()))).status,409);
  assert.equal((await send(direct.replace(toNote(selected),uuid()))).status,404);
  assert.equal((await send(direct.replace(ordered.review,uuid()))).status,409);
  const clicked=await get(direct.replace(toNote(selected),toNote(pressed)));
  assert.match(clicked,/Chose B/);
  assert.doesNotMatch(clicked,/Our &lt;private&gt;|Other side only/);
  const before=await get(direct);
  assert.match(before,/Timer chose B/);
  assert.match(before,/Our &lt;private&gt; cue/);
  assert.doesNotMatch(before,/<private>|Try the button later|Other side only|See the team’s reasoning/);
  assert.equal(missions.list(p).length,0);
  const workspace=join(dir,'ending-team');
  await mkdir(workspace);
  const scopeId=missions.saveScope(p,{workspace:await realpath(workspace),mode:'mission',actions:['plan'],
    agentIds:[studioLead.id,specialistConsultant.id]});
  const request=await send(selected,{intent:'ask',requestId:uuid(),team:'sound',teamPlan:'yes',scopeId});
  assert.equal(request.status,303);
  const work=request.headers.get('location'),id=work.split('/').at(-1);
  const details=()=>missions.details(p,id);
  assert.equal(details().state,'draft');
  assert.doesNotMatch(await get(direct),/See the team’s reasoning/);
  assert.equal((await send(work+'/authorize',{mode:'mission',reviewed:details().reviewKey})).status,303);
  const worker=createMissionWorker({missions,runner,interval:0});
  try{
    for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  }finally{await worker.stop();await runner.stop()}
  const {complete,tasks}=details();
  assert.ok(complete,JSON.stringify(tasks.map(t=>t.last_error)));
  assert.equal(tasks.length,4);
  if(process.env.GAMEBRAIN_TEST_ENDING_OPENBOT)assert.ok(tasks.every(task=>task.model_provider==='OpenBot transport / Ollama'));
  const proposal=JSON.parse(tasks.at(-1).lead_proposal);
  // Drafting a second opinion must not hide the completed work, even
  // when the five most recent discussions are still waiting for approval.
  for(let i=0;i<5;i++){
    const next=await send(selected,{intent:'ask',requestId:uuid(),team:'sound',teamPlan:'yes',scopeId});
    assert.equal(next.status,303);
    assert.equal(missions.details(p,next.headers.get('location').split('/').at(-1)).state,'draft');
    const history=missions.filmDiscussions(p,toNote(selected),true);
    assert.ok(!history[0].replies);
    assert.equal(history.find(item=>item.replies)?.id,id);
  }
  const review=await page.context().newPage();
  await review.goto(origin+selected);
  const [editing]=await Promise.all([review.waitForEvent('popup'),review.locator('[data-ending-invite] a').tap()]);
  await editing.waitForURL(origin+direct);
  assert.equal(await editing.evaluate(()=>window.opener===null),true);
  const panel=editing.locator('[data-ending-review]');
  await panel.locator('summary').tap();
  const words=await panel.innerText();
  assert.ok(words.includes(note.observation));
  assert.ok(words.includes(proposal.rationale));
  for(const option of proposal.options)assert.ok(words.includes(option.title)&&words.includes(option.tradeoff));
  assert.ok(words.includes(tasks[1].specialist)&&words.includes(tasks[2].specialist));
  assert.equal(await panel.locator('a').first().getAttribute('href'),selected);
  assert.equal(await panel.locator('a').nth(1).getAttribute('href'),work);
  const source=await panel.locator('a').last().getAttribute('href');
  assert.ok(source.endsWith('/1/reel?print='+ordered.endingB+'#film'));
  assert.ok((await get(source.split('#')[0])).includes(ordered.endingB));
  assert.equal(await editing.locator('[name=format]').inputValue(),'landscape');
  for(const [index,length] of [10,26,24].entries())
    assert.equal(await editing.locator('[name=frames'+(index+1)+']').inputValue(),String(length));
  assert.equal(await editing.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await editing.locator('[data-crew]>summary').tap();
  await editing.locator('[data-crew-copy-opening]').tap();
  const form=editing.locator('[data-short-form]');
  assert.equal(await form.locator('[data-crew-script]').inputValue(),take.scene.right+'\n\n'+take.scene.rightReply);
  const values=await form.locator('input,textarea').evaluateAll(fields=>fields.map(f=>f.value).join('\n'));
  for(const word of [note.observation,proposal.rationale,take.scene.leftLater])assert.ok(!values.includes(word));
  await checkCueAudition(ctx,{editing,work,selected,ordered});
  assert.equal(missions.list(p).length,6);
  await editing.close();
  await review.close();
  return direct;
}

async function checkEndingMovie(ctx,{row,take,ordered,review,opening,build,hidden,context,fits}){
  const {base,origin,store,p,send,dir,webBuilds}=ctx;
  const screen=base+'/revisions/'+row.id+'/outcomes';
  const moviePath=screen+'/movie';
  const body={format:'zip',route:'s1-s3-wait',hold:'12',manifest:(await filmOutcomes(build,webBuilds)).get('s1-s3-wait').reference.manifest};
  assert.equal((await send(moviePath)).status,405);
  assert.equal((await send(moviePath,body,false)).status,401);
  assert.equal((await send(moviePath,body,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(moviePath.replace(p,ctx.q),body)).status,404);
  assert.equal((await send(moviePath+'?route=s1-s2',body)).status,400);
  assert.equal((await send(moviePath,new URLSearchParams(new URLSearchParams(body)+'&hold=25'))).status,400);
  for(const change of [{hold:'00'},{hold:'241'},{hold:'1.5'},{format:'webm'},{other:'surprise'}])
    assert.equal((await send(moviePath,{...body,...change})).status,400);
  assert.equal((await send(moviePath,{...body,manifest:'e'.repeat(64)})).status,409);
  assert.equal((await send(moviePath,{...body,route:'s1-s2-wait'})).status,409);
  const pathPage=await context.newPage();
  await pathPage.goto(origin+screen+'?route=s1-s3-wait');
  const movieForm=pathPage.locator('[data-ending-movie]');
  await movieForm.locator('summary').tap();
  assert.ok(await fits(pathPage));
  assert.equal(await movieForm.locator('[name=hold]').inputValue(),'120');
  assert.equal(await movieForm.locator('[name=route]').inputValue(),'s1-s3-wait');
  await movieForm.locator('[name=hold]').fill('12');
  const [packageFile]=await Promise.all([pathPage.waitForEvent('download',{timeout:60000}),
    movieForm.getByRole('button',{name:'Movie and story text ZIP'}).tap()]);
  assert.equal(packageFile.suggestedFilename(),'gamebrain-ending-B.zip');
  const archive=await import('yauzl');
  const {buffer}=await import('node:stream/consumers');
  const zipFile=await archive.default.fromBufferPromise(await readFile(await packageFile.path()));
  const entries=new Map();
  try{
    for await(const entry of zipFile.eachEntry())entries.set(entry.fileName,await buffer(await zipFile.openReadStreamPromise(entry)));
  }finally{zipFile.close()}
  assert.deepEqual([...entries.keys()].sort(),['Film.mp4','Film.vtt','Start here.md']);
  const track=entries.get('Film.vtt').toString();
  assert.ok(track.includes(take.scene.rightReply)&&track.includes(take.scene.rightLater));
  assert.ok(track.includes('00:00:01.000 --> 00:00:01.500'));
  assert.ok(track.includes('00:00:01.500 --> 00:00:03.000'));
  assert.ok(track.includes('00:00:03.000 --> 00:00:04.000'));
  for(const data of entries.values())for(const secret of [take.scene.leftLater,take.scene.reminder,hidden,take.id,review,
    opening.board,ordered.endingA,ordered.endingB,'Private keeper','Our <private>'])assert.ok(!data.includes(secret));
  const joined=join(dir,'ending.mp4');
  await writeFile(joined,entries.get('Film.mp4'));
  const pictures=await probe(joined,{frames:96,format:'portrait',sound:true});
  const bSound=await soundWindow(joined);
  assert.ok(bSound(21,23)>100&&bSound(26,35)<4&&bSound(36,71)<4&&bSound(74,94)>100);
  // The tall opening stays full size. The wider ending is padded, never
  // squeezed or cropped. Its pictures begin immediately after the hold.
  const top=frame=>pictures.subarray(frame*32*18*3,frame*32*18*3+32*3*3);
  assert.ok(Math.max(...top(33))>9);
  assert.ok(Math.max(...top(37))<8);
  await pathPage.goto(origin+screen+'?route=s1-s2');
  assert.equal(await movieForm.locator('[name=hold]').inputValue(),'0');
  const cutA=await send(moviePath,{...body,format:'mp4',route:'s1-s2',hold:'0'});
  assert.equal(cutA.status,200);
  assert.equal(cutA.headers.get('content-type'),'video/mp4');
  await writeFile(joined,Buffer.from(await cutA.arrayBuffer()));
  await probe(joined,{frames:72,format:'portrait',sound:true});
  const aSound=await soundWindow(joined);
  assert.ok(aSound(21,23)>100&&aSound(25,47)<4&&aSound(50,71)>100);
  assert.deepEqual(await readdir(ctx.scratchRoot),[]);
  await pathPage.close();
  assert.equal(store.storyMovies.history(p,take.id,review,ordered).length,1);

}

async function checkPlacedCut(ctx,{browser,context,phone,ordered,take,review,row,url,watch,failures}){
  const {base,origin,send,p,store,webBuilds,dir}=ctx;
  const original=await context.newPage();
  const get=key=>original.locator(key);
  await original.goto(url(ordered));
  const edit=get('[data-place-cut]:enabled');
  await edit.tap();
  const menu=get('.place-picture');
  await menu.waitFor();
  assert.deepEqual(await menu.locator('canvas').evaluate(c=>[c.width>0,c.height>c.width]),[true,true]);
  const action=menu.locator('[data-apply]');
  const left=menu.locator('[data-move="0"]');
  for(let n=0;n<3;n++)await left.press('Shift+ArrowRight');
  assert.equal(await action.getAttribute('href'),null);
  for(let n=0;n<6;n++)await left.press('Shift+ArrowUp');
  const cut={...ordered,spots:'m45-20-70-50'};
  assert.equal(await action.getAttribute('href'),url(cut));
  const [newPage]=await Promise.all([context.waitForEvent('page'),action.tap()]);
  await newPage.waitForURL(url(cut));
  const pin=key=>newPage.locator(key);
  assert.ok(await newPage.evaluate(()=>window.opener===null&&document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await pin('[data-print-movie] [name=spots]').inputValue(),cut.spots);
  assert.equal((await pin('[data-review-trial]').getAttribute('href')).includes('spots='),false);
  assert.equal(await pin('[data-keep-cut-note] [name=studioWork]').inputValue(),
    ['cut',take.id,cut.board,cut.version,review,cut.frame,cut.endingA,cut.endingB,cut.spots].join('.'));
  assert.equal((await send(await pin('[data-ask-cut]').getAttribute('href'))).status,200);
  assert.equal(store.storyMovies.find(p,take.id,review,cut),undefined);
  await pin('[data-place-cut]:enabled').tap();
  const clear=pin('.place-picture [data-remove]');
  assert.equal(await clear.evaluate(link=>link.href),url(ordered));
  await pin('.place-picture [data-cancel]').tap();
  await pin('[data-make-movie]').tap();
  await newPage.waitForURL('**/revisions/*/play',{timeout:45000});
  const revision=store.storyMovies.find(p,take.id,review,cut);
  assert.ok(revision&&revision!==row.id);
  const desk=()=>store.storyMovies.desk(p,revision);
  assert.equal(origin+base+desk().path,url(cut));
  const history=store.storyMovies.history(p,take.id,review,cut);
  assert.deepEqual(history.map(c=>[c.frame,c.spots]),[[23,cut.spots],[23,undefined]]);
  assert.equal(store.storyMovies.find(p,take.id,review,ordered),row.id);
  assert.equal((await send(base+desk().path)).status,200);
  assert.equal((await send(base+'/story-lab/'+take.id+'/cut',cut)).headers.get('location'),base+'/revisions/'+revision+'/play');
  const {build}=store.revisionWebBuild(p,revision);
  assert.deepEqual([...(await filmOutcomes(build,webBuilds)).keys()],['s1-s2','s1-s3','s1-s3-wait']);
  const movie=newPage.frameLocator('.saved-movie iframe');
  await movie.locator('#untimed').check();
  await movie.locator('#start-film').tap();
  await movie.locator('#skip-opening').tap();
  await movie.locator('[data-picture-actions] button').last().tap();
  await movie.getByRole('button',{name:'Start over'}).waitFor();
  assert.equal(await movie.locator('#picture-text p').innerText(),take.scene.rightLater);
  const link=await newPage.getByRole('link',{name:'Download offline movie'}).getAttribute('href');
  const data=Buffer.from(await (await send(link)).arrayBuffer());
  for(const secret of [take.id,review,cut.endingA,cut.endingB,cut.version,'studioSource','data-place-actions hidden','/story-lab/',hidden])
    assert.ok(!data.includes(secret));
  assert.ok(data.includes('"points":[[45,20],[70,50]]'));
  const file=join(dir,'choice-on-picture.html');
  await writeFile(file,data);
  const offline=await browser.newPage({...phone,offline:true});
  watch(offline);
  const target=pathToFileURL(file).href;
  offline.on('request',r=>{if(r.url()!==target&&!r.url().startsWith('blob:'))failures.push('Network request')});
  await offline.goto(target);
  await offline.locator('#untimed').check();
  await offline.locator('#start-film').tap();
  const mark=offline.locator('[data-picture-actions] button').first();
  await mark.waitFor();
  assert.ok(await offline.getByRole('button',{name:take.scene.left,exact:true}).isVisible());
  await expectOnPicture(mark,45,20);
  await mark.tap();
  await offline.getByRole('button',{name:'Start over'}).waitFor();
  assert.equal(await offline.locator('#picture-text p').innerText(),take.scene.leftLater);
  assert.equal(await offline.locator('[data-picture-actions]').isVisible(),false);
  await offline.close();
  await newPage.close();
  await original.close();
}

test('a released standalone film keeps the chapter board and printed clips used at render time',
  {skip:!live,timeout:90000},async t=>{
  const {createFilmRunner,ffmpegSpecialist}=await import('../src/film-runner.mjs');
  const {createReviewMedia}=await import('../src/review-media.mjs');
  const {store,reels,files,p,dir,source,pin,v,id,reel,send}=await host(t,{lengths:[14,22,14]});
  assert.equal((await send(reel+'/render',cards)).status,303);
  const print=reels.history(p,id)[0].versionId;
  assert.equal(reels.place(p,id,print),2);
  const cut=store.content.fromStoryboard(p,id,2);
  const reviewMedia=createReviewMedia({sourceDirectory:source,storageDirectory:join(dir,'review')});
  const ffmpeg=createFilmRunner({jobs:store.ffmpegJobs,scratchRoot:join(dir,'post'),libraryFiles:files,reviewMedia});
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},ffmpeg});
  const {missions}=store;
  const workspace=join(dir,'edit');
  await mkdir(workspace);
  missions.saveScope(p,{workspace:await realpath(workspace),mode:'mission',actions:['render'],agentIds:[ffmpegSpecialist.id]});
  const task=missions.draftRender(p,store.content.recipe(p,cut));
  missions.authorize(p,task,'mission',missions.details(p,task).reviewKey);
  let now=Date.now();
  const worker=createMissionWorker({missions,runner,clock:()=>now});
  t.after(()=>runner.stop());
  assert.equal(await worker.tick(),true);
  await runner.stop();
  now+=4000;
  await worker.tick();
  const [render]=store.content.renders(p,cut);
  assert.ok(render,JSON.stringify(missions.details(p,task).tasks.map(x=>x.answer)));
  await reviewMedia.verify(render.preview);
  const revision=store.addRevision(p,{label:'The crossing',notes:'First cut',missionId:task,destination:'watch'},
    null,render.preview,null,null,{hostVideo:true});
  store.review(p,revision,{decision:'accepted',reviewer:'Editor',evidence:'Picture checked.'});
  store.publish(p,revision);
  const progress=()=>store.manuscript.progress(p,v.id,pin,store);
  // A later edit can clear the entire working timeline.
  for(const clip of store.content.recipe(p,cut).clips)store.content.removeClip(p,cut,clip.id);
  const [item]=progress().editions;
  assert.equal(item.id,revision);
  assert.equal(item.state,'Currently listed');
  assert.equal(item.kind,'Film');
  assert.deepEqual(item.sources.map(s=>s.part),['The watch · Board v2','The watch · Rehearsal']);
  assert.ok((await (await send('/studio/projects/'+p+'/manuscript/'+v.id+'/progress?'+new URLSearchParams(pin))).text())
    .includes('/revisions/'+revision+'/preview'));
});

test('join two approved path reels once, trim the other openings and keep each payoff on its own clock',
  {skip:!live,timeout:120000},async t=>{
  const ctx=await host(t);
  const {base,p,q,origin,key,send,store,webBuilds,value,source,reels}=ctx;
  const take=approved(ctx),{scene}=take,proof=take.reviews[0].id;
  const route=base+'/story-lab/'+take.id+'/join';
  const cue=(await pinNoise(ctx)).versionId;
  async function print(arm,timing){
    const board=store.chapterFilms.saveShort(p,{...value,id:uuid(),format:'landscape',
      title:arm==='left'?'The signal':'An empty sea',picture1:scene.opening,picture2:scene[arm+'Reply'],picture3:scene[arm+'Later'],
      frames1:String(timing[0]),frames2:String(timing[1]),frames3:String(timing[2])},[take.id,proof,arm].join('.'));
    // Sound in the unused opening must not survive the cut.
    const audio=arm==='left'?{cue1:cue,at1:1,level1:60,cue3:cue,at3:1,level3:60}:{cue2:cue,at2:2,level2:60};
    const result=await send(base+'/content/storyboards/'+board+'/1/reel/render',{...cards,...audio});
    assert.equal(result.status,303);
    return reels.history(p,board)[0].versionId;
  }
  const left=await print('left',[13,16,12]);
  assert.equal((await send(route)).status,200);
  const right=await print('right',[24,21,11]);
  const choice={left,right,review:proof,lead:'right'};
  const url=route+'?'+new URLSearchParams(choice);
  assert.equal((await send(url,false,false)).status,303);
  assert.equal((await send(route,choice,false)).status,401);
  assert.equal((await send(url.replace(p,q))).status,404);
  for(const diff of [{review:uuid()},{lead:'middle'},{left:right},{left:right,right:left},{extra:'1'}])
    assert.ok((await send(route,{...choice,...diff})).status>=400);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(10000);
  const errors=[],get=selector=>page.locator(selector);
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+route);
  await get('[data-join-form] .action').tap();
  await page.getByText(/Opening from B · F23/u).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await get('[data-join-skip]').tap();
  assert.ok((await get('[data-join-caption]').textContent()).includes(scene.reminder));
  await get('.gb-coach').tap();
  assert.equal(await get('.gb-moment strong').textContent(),'After Skip · Source F23 · 24 fps');
  await page.keyboard.press('Escape');
  await get('[data-join-at="1"]').tap();
  assert.equal(await get('[data-join-scrub]').inputValue(),'13');
  assert.equal(await get('[data-join-caption] h3').textContent(),scene.leftReply);
  await get('[data-join-end="2"]').tap();
  assert.equal(await get('[data-join-scrub]').inputValue(),'45');
  assert.equal(await get('[data-join-caption] h3').textContent(),scene.rightLater);
  await get('.gb-coach').tap();
  assert.equal(await get('.gb-moment strong').textContent(),'Path B · Source F45 · Payoff at F45 · 24 fps');
  await get('.gb-moment button').tap();
  assert.equal(await get('.gb-specialist select').inputValue(),'@continuity-editor');
  assert.ok(!(await get('.gb-specialist textarea').inputValue()).includes(scene.rightLater));
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('[data-join-review] video:not([hidden])').readyState>=2);
  await get('select[name=lead]').selectOption('left');
  assert.ok(await get('[data-join-review]').isHidden());
  await get('select[name=lead]').selectOption('right');
  await get('[data-make-movie]').tap();
  await page.waitForURL('**/revisions/*/play',{timeout:49000});
  const id=page.url().split('/').at(-2),desk=store.storyMovies.desk(p,id);
  assert.equal(desk.frame,23);
  assert.equal(desk.path.split('?')[0],'/story-lab/'+take.id+'/join');
  const progress=()=>store.manuscript.progress(p,ctx.v.id,ctx.pin,store);
  assert.deepEqual(progress().scenes[0].choices.map(x=>x.pinned),[1,1]);
  const edition=progress().editions.find(x=>x.id===id);
  assert.equal(edition.kind,'Playable movie');
  assert.equal(edition.sources[0].part,'Joined choices · F23');
  assert.deepEqual(Object.fromEntries(new URL(desk.path,origin).searchParams),choice);
  const saved=await send(route,choice);
  assert.equal(saved.headers.get('location'),base+'/revisions/'+id+'/play');
  const movie=page.frameLocator('.saved-movie iframe');
  await movie.locator('#untimed').check();
  await movie.locator('#start-film').tap();
  await movie.locator('#skip-opening').tap();
  await movie.getByRole('button',{name:scene.left,exact:true}).tap();
  await movie.getByRole('button',{name:'Start over'}).waitFor();
  const {build}=store.revisionWebBuild(p,id);
  await webBuilds.verify(build);
  assert.deepEqual([...(await filmOutcomes(build,webBuilds)).keys()],['s1-s2','s1-s3','s1-s3-wait']);
  const media=new Map();
  for(const item of build.files.filter(f=>f.path.endsWith('.mp4'))){
    const file=join(source,'web-builds',build.id,item.path);
    const report=await inspectMedia(file,{formatWhitelist:'mov'});
    media.set(report.streams[0].frameCount,await soundWindow(file));
  }
  assert.deepEqual([...media.keys()].sort((a,b)=>a-b),[24,28,32]);
  assert.ok(media.get(24)(1,21)<10);
  assert.ok(media.get(28)(1,14)<10&&media.get(28)(19,24)>100);
  assert.ok(media.get(32)(5,16)>100&&media.get(32)(23,30)<10);
  const link=await page.getByRole('link',{name:'Download offline movie'}).getAttribute('href');
  const exported=await send(link);
  assert.equal(exported.status,200);
  const offline=await exported.text();
  for(const value of [take.id,proof,left,right,scene.secret,'/story-lab/','studioSource'])assert.ok(!offline.includes(value));
  await page.goto(origin+url);
  await get('[data-join-saved]').waitFor();
  store.library.unpin(p,left);
  assert.equal((await send(route,choice)).status,409);
  assert.equal(store.storyMovies.desk(p,id).changed,'film');
  assert.ok(progress().editions.find(x=>x.id===id).sources[0].filmChanged);
  assert.equal(store.storyLab.approved(p,take.id,proof).version,1);
  assert.deepEqual(errors,[]);
});

test('review filmed endings on a phone, pack the exact reels and watch both outcomes with no connection',
  {skip:!live,timeout:process.env.GAMEBRAIN_TEST_ENDING_OPENBOT?360000:125000},async t=>{
  const ctx=await host(t,{recording:true,ending:true}),{base,origin,store,p,send,reels,value,key,root,source,dir,webBuilds}=ctx;
  const cue=await pinNoise(ctx);
  async function print(title,middle,format='portrait'){
    const board=store.chapterFilms.saveShort(p,{...value,id:uuid(),title,format,frames1:'10',frames2:String(middle),
      frames3:'24',picture3:'The tide comes in '+middle+' steps.'});
    const reel=base+'/content/storyboards/'+board+'/1/reel';
    assert.equal((await send(reel+'/render',{...cards,cue3:cue.versionId,at3:1,level3:50})).status,303);
    const film=reels.history(p,board)[0];
    return {board,version:film.versionId};
  }
  const opening=await print('Private first board',10);
  const a=await print('Private lantern',14),b=await print('Private keeper',26,'landscape');
  const take=approved({...ctx,pin:null}),review=take.reviews[0].id;
  const cut={...opening,review,frame:23},ordered={...cut,endingA:a.version,endingB:b.version};
  const route=base+'/story-lab/'+take.id+'/cut';
  const url=fields=>origin+route+'?'+new URLSearchParams(fields);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const phone={viewport:{width:375,height:812},hasTouch:true,isMobile:true,reducedMotion:'reduce'};
  const context=await browser.newContext(phone);
  const home=await context.newPage(),failures=[];
  context.setDefaultTimeout(14000);
  context.on('request',r=>{if(!r.url().startsWith(origin+'/'))failures.push('External request')});
  const watch=page=>page.on('pageerror',e=>failures.push(e.message));
  watch(home);
  context.on('page',watch);
  await home.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  await home.goto(url(cut));
  const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await home.locator('[data-keep-cut-note] summary').tap();
  const draft=home.locator('[data-keep-cut-note] textarea');
  await draft.fill('Compare the sails.');
  const menu=home.locator('[data-select-endings]');
  await menu.locator('summary').tap();
  assert.equal(await home.locator('[data-make-movie]').isVisible(),false);
  await menu.locator('[name=endingA]').selectOption(a.version);
  const second=menu.locator('[name=endingB]');
  await second.selectOption(a.version);
  assert.equal(await second.evaluate(e=>e.validity.customError),true);
  await second.selectOption(b.version);
  assert.equal(await second.evaluate(e=>e.validity.valid),true);
  assert.ok(await fits(home));
  const [page]=await Promise.all([context.waitForEvent('page'),menu.locator('button').tap()]);
  await page.waitForURL(url(ordered));
  assert.equal(await draft.inputValue(),'Compare the sails.');
  const query=s=>page.locator(s);
  assert.match(await query('[data-selected-endings]').innerText(),/Private lantern[\s\S]+Private keeper/);
  assert.equal(await page.evaluate(()=>window.opener===null),true);
  assert.equal(store.storyMovies.history(p,take.id,review,ordered).length,0);
  assert.ok(await fits(page));
  await query('[data-choose-cut=left]').tap();
  const left=query('[data-cut-outcome=left]');
  const clip=left.locator('video');
  assert.equal(await clip.getAttribute('data-ending-payoff'),'24');
  await clip.evaluate(v=>{v.currentTime=1.1});
  await left.locator('[data-payoff]').waitFor();
  assert.equal(await left.locator('[data-payoff]').innerText(),take.scene.leftLater);
  await clip.evaluate(async v=>{v.currentTime=0;await v.play()});
  await left.locator('[data-reaction]').waitFor();
  assert.equal(await left.locator('[data-reaction]').innerText(),take.scene.leftReply);
  await query('[data-choose-cut=right]').tap();
  assert.equal(await clip.evaluate(v=>v.paused),true);
  assert.equal(await query('[data-cut-outcome=right] video').getAttribute('data-ending-payoff'),'36');
  assert.ok(await fits(page));
  await query('[data-timing="17"]').tap();
  const other={...ordered,frame:17};
  assert.equal(await query('[data-review-trial]').evaluate(link=>link.href),url(other));
  assert.equal(await query('[data-make-movie]').isVisible(),false);
  await query('[data-timing="23"]').tap();
  await query('[data-make-movie]').tap();
  await page.waitForURL('**/revisions/*/play',{timeout:60000});
  const [row]=store.storyMovies.history(p,take.id,review,ordered);
  assert.equal(row.frame,23);
  const desk=query('[data-source-desk] a');
  assert.equal(await desk.textContent(),'Return to frame 23');
  assert.equal(await desk.evaluate(a=>a.href),url(ordered));
  assert.ok(await fits(page));
  const stage=query('.saved-movie .web-player');
  const movie=page.frameLocator('.saved-movie iframe');
  const note=query('[data-practice] [data-note]');
  const recording=query('[data-gameplay-footage]');
  for(const width of [320,375]){
    await page.setViewportSize({width,height:812});
    await page.evaluate(()=>window.scrollTo(0,0));
    const box=await stage.boundingBox();
    assert.ok(box.y>=0&&box.y<230&&box.y+box.height<=812);
    assert.ok((await recording.boundingBox()).y>=box.y+box.height);
    assert.ok(await fits(page));
  }
  assert.equal(await note.isVisible(),false);
  await movie.locator('#untimed').check();
  await movie.locator('#start-film').tap();
  await movie.locator('#skip-opening').tap();
  await movie.getByRole('button',{name:take.scene.right,exact:true}).tap();
  await note.waitFor();
  assert.equal(await note.getAttribute('href'),origin+base+'/revisions/'+row.id+'/outcomes?route=s1-s3');
  assert.equal(await query('[data-practice] [data-result]').innerText(),'Chose “'+take.scene.right+'”');
  await movie.locator('#untimed').uncheck();
  await movie.getByRole('button',{name:'Start over'}).tap();
  await movie.locator('#choice-timer:visible').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-practice] [data-note]').href.endsWith('s1-s3-wait'));
  assert.equal(await query('[data-practice] [data-count]').textContent(),'2 of 3 tried');
  assert.equal(await query('[data-practice] [data-result]').innerText(),'No input → '+take.scene.right);
  assert.ok(await fits(page));
  await page.setViewportSize({width:1280,height:812});
  await page.evaluate(()=>window.scrollTo(0,0));
  const large=await stage.boundingBox();
  assert.ok(large.y>=0&&large.y<210);
  assert.ok((await recording.boundingBox()).y>=large.y+large.height);
  assert.ok(await fits(page));
  await page.setViewportSize(phone.viewport);
  const found=fields=>store.storyMovies.find(p,take.id,review,fields);
  assert.equal(found(ordered),row.id);
  assert.equal(found(other),undefined);
  assert.equal(found(cut),undefined);
  assert.equal(found({...ordered,endingA:b.version,endingB:a.version}),undefined);
  assert.equal((await send(route,ordered)).headers.get('location'),base+'/revisions/'+row.id+'/play');
  const {build}=store.revisionWebBuild(p,row.id);
  await webBuilds.verify(build);
  assert.deepEqual([...(await filmOutcomes(build,webBuilds)).keys()],['s1-s2','s1-s3','s1-s3-wait']);
  const movies=build.files.filter(f=>f.path.endsWith('.mp4'));
  assert.equal(movies.length,3);
  const bytes=await Promise.all(movies.map(f=>readFile(join(source,'web-builds',build.id,f.path))));
  for(const film of [a,b]){
    const video=await readFile(join(root,film.version));
    assert.equal(bytes.filter(file=>file.equals(video)).length,1);
  }
  const link=await page.getByRole('link',{name:'Download offline movie'}).getAttribute('href');
  const exported=await send(link),file=join(dir,'endings.html');
  assert.equal(exported.status,200);
  const html=Buffer.from(await exported.arrayBuffer());
  const download=await send(base+'/revisions/'+row.id+'/play/export');
  assert.equal(download.status,200);
  const zip=Buffer.from(await download.arrayBuffer());
  assert.equal(zip.readUInt16LE(0),0x4b50);
  for(const secret of [a.version,b.version,opening.board,hidden,'Private keeper','Private lantern','Private first board',
    review,take.id,opening.version,'studioSource','data-source-desk','/story-lab/']){
    assert.ok(!html.includes(secret));
    assert.ok(!zip.includes(secret));
  }
  await checkEndingMovie(ctx,{row,take,ordered,review,opening,build,hidden,context,fits});
  await checkPlacedCut(ctx,{browser,context,phone,ordered,take,review,row,url,watch,failures});
  await page.bringToFront();
  const direct=await checkEndingDirection(ctx,{revision:row.id,ordered,take,page,runner:ctx.runner});
  await page.bringToFront();
  await desk.tap();
  await page.waitForURL(url(ordered));
  await query('[data-selected-endings]').waitFor();
  assert.match(await query('[data-selected-endings]').innerText(),/Private lantern[\s\S]+Private keeper/);
  assert.ok(await fits(page));
  const returning=()=>store.storyMovies.desk(p,row.id);
  const pin=store.library.projectAssets(p).find(item=>item.version_id===a.version);
  store.library.unpin(p,a.version);
  assert.deepEqual(returning(),{path:'/story-lab/'+take.id,version:1,changed:'film'});
  assert.equal((await send(direct)).status,409);
  const paused=await send(base+'/revisions/'+row.id+'/play');
  assert.equal(paused.status,200);
  const advice=await paused.text();
  assert.match(advice,/Check the source films and their Library pins/);
  assert.doesNotMatch(advice,/Return to frame/);
  store.library.pin(p,pin.id,a.version);
  assert.equal(origin+base+returning().path,url(ordered));
  store.storyLab.save(p,{id:uuid(),parent:take.id,fact:null,scene:{...take.scene,title:'Another morning'}});
  assert.deepEqual(returning(),{path:'/story-lab/'+take.id,version:1,changed:'take'});
  assert.equal((await send(direct)).status,409);
  assert.deepEqual(Buffer.from(await (await send(link)).arrayBuffer()),html);
  await writeFile(file,html);
  const offline=await browser.newPage({...phone,offline:true});
  watch(offline);
  const target=pathToFileURL(file).href;
  offline.on('request',r=>{if(r.url()!==target&&!r.url().startsWith('blob:'))failures.push('Network request')});
  const field=s=>offline.locator(s);
  const button=name=>offline.getByRole('button',{name,exact:true});
  await offline.goto(target);
  await field('#untimed').check();
  await field('#start-film').tap();
  await field('#skip-opening').tap();
  await button(take.scene.left).tap();
  await button('Start over').waitFor();
  assert.equal(await field('#picture-text p').innerText(),take.scene.leftLater);
  assert.ok(await field('video').evaluate(v=>v.videoHeight>v.videoWidth&&Math.abs(v.duration-2)<.05));
  await field('#untimed').uncheck();
  await button('Start over').tap();
  await field('#choice-timer:visible').waitFor();
  await button('Start over').waitFor();
  assert.equal(await field('#picture-text p').innerText(),take.scene.rightLater);
  assert.ok(await field('video').evaluate(v=>v.videoHeight<v.videoWidth&&Math.abs(v.duration-2.5)<.05));
  assert.ok(await fits(offline));
  assert.deepEqual(failures,[]);
  assert.equal(store.catalog().length,0);
});

test('a standalone opening only accepts its project’s current independent approval and original pinned sources',async t=>{
  const ctx=await host(t),{store,p,q,id,value,base,send,reels,withdraw}=ctx;
  const {storyLab:lab,storyMovies:movies}=store;
  const board=store.chapterFilms.saveShort(p,{...value,id:uuid()});
  const source=photo(store,p);
  const make=(id,choices)=>{
    const job=reels.plan(p,id,choices);
    return reels.save(p,id,job,video(),receipt(job)).versionId;
  };
  const chapter=make(id,picks),version=make(board,['card','card',source]);
  const other=approved({...ctx,p:q,pin:null}),adapted=approved(ctx);
  const take=approved({...ctx,pin:null});
  const reviewId=take.reviews[0].id,cut={board,version,frame:0,review:reviewId};
  const path=base+'/content/storyboards/'+board+'/1/reel/choices';
  const request=path+'?print='+version;
  const url=base+'/story-lab/'+take.id+'/cut';
  const read=()=>send(request).then(r=>r.json());
  const {title,left,right}=take.scene;
  assert.deepEqual(await read(),[{id:take.id,review:reviewId,version:1,title,left,right}]);
  const denied=await send(request,null,false);
  assert.notEqual(denied.status,200);
  assert.equal((await send(path)).status,400);
  assert.equal((await send(request+'&print='+version)).status,400);
  assert.equal((await send(path,{})).status,405);
  assert.equal((await send(request.replace(version,chapter))).status,409);
  assert.equal((await send(request.replace(board,id).replace(version,chapter))).status,409);
  assert.throws(()=>reels.opening(p,undefined,cut),status(409));
  assert.throws(()=>movies.opening(p,take.id,reviewId,{board:id,version:chapter,frame:0}),status(409));
  assert.throws(()=>movies.opening(p,adapted.id,adapted.reviews[0].id,cut),status(409));
  assert.throws(()=>movies.opening(p,other.id,other.reviews[0].id,cut),status(404));
  const open=()=>movies.opening(p,take.id,reviewId,cut);
  assert.equal(open().frame,0);
  assert.equal(movies.opening(p,take.id,reviewId,{...cut,frame:155}).offset,35);
  assert.throws(()=>movies.opening(p,take.id,reviewId,{...cut,frame:156}),status(409));
  const subject='cut.'+[take.id,board,version,reviewId,0].join('.');
  const post=()=>store.postBrief(p,{id:uuid(),brief:'On the first frame.'},undefined,undefined,{studioWork:subject});
  const item=studioWorkReview(store,p,subject);
  for(const secret of [title,hidden,take.scene.secret,'Private cut approval',source])assert.ok(!item.question.includes(secret));
  const thread=base+item.link+'&discussion=brief.'+post();
  const html=await (await send(thread)).text();
  assert.match(html,/On the first frame/);
  assert.match(html,/aria-label="Film opening"/);
  assert.doesNotMatch(html,/← Compare|Private cut approval|Private chapter only/);
  assert.equal((await send(thread.replace('frame=0','frame=1'))).status,404);
  withdraw();
  assert.equal(open().frame,0);
  for(const key of [source,version]){
    const {id:asset}=store.library.projectAssets(p).find(item=>item.version_id===key);
    store.library.unpin(p,key);
    assert.throws(post,status(404));
    assert.equal((await send(request)).status,409);
    assert.equal((await send(url,cut)).status,409);
    store.library.pin(p,asset,key);
  }
  const next=lab.review(p,take.id,review(reviewId));
  assert.equal((await read())[0].review,next.reviews[0].id);
  assert.equal((await send(thread)).status,409);
  assert.equal((await send(url,cut)).status,409);
  assert.throws(post,status(404));
  const second=lab.save(p,{id:uuid(),parent:take.id,fact:null,scene:{...take.scene,title:'Later'}});
  assert.deepEqual(await read(),[]);
  assert.throws(()=>movies.opening(p,take.id,next.reviews[0].id,cut),status(409));
  lab.review(p,second.id,{...review(),decision:'revise'});
  assert.deepEqual(await read(),[]);
});

test('pause an independent film on a phone, pair an approved choice and keep both endings without altering the film',
  {skip:!live,timeout:140000},async t=>{
  const ctx=await host(t,{lengths:[12,24,12]});
  const {store,p,base,send,origin,key,reels,root,source,value,webBuilds}=ctx;
  const board=store.chapterFilms.saveShort(p,{...value,id:uuid()});
  const reel=base+'/content/storyboards/'+board+'/1/reel';
  const sound=await pinNoise(ctx);
  assert.equal((await send(reel+'/render',{...cards,cue2:sound.versionId,at2:'1',level2:'60'})).status,303);
  const [film]=reels.history(p,board),version=film.versionId;
  const original=await readFile(join(root,version));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const problems=[];
  page.context().on('request',r=>{if(!r.url().startsWith(origin+'/'))problems.push('External request')});
  page.context().on('page',p=>p.on('pageerror',e=>problems.push(e.message)));
  page.on('pageerror',e=>problems.push(e.message));
  page.context().setDefaultTimeout(12000);
  const box=page.locator('[data-handoff]'),step=n=>box.locator('[data-step="'+n+'"]');
  const select=box.locator('select'),frame=box.locator('input'),link=box.locator('[data-review-choice]');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  await page.goto(origin+reel+'?print='+version+'#film');
  await page.setViewportSize({width:1280,height:812});
  const width=async selector=>(await page.locator(selector).boundingBox()).width;
  assert.ok(await width('[data-film-output] video')>=await width('[data-film-output]')*.95);
  await page.setViewportSize({width:375,height:812});
  const level=page.locator('[name=level2]');
  await level.fill('44');
  await page.locator('[data-film-frame="12"]').tap();
  await box.locator('summary').tap();
  await box.getByText(/Draft a choice in another tab/u).waitFor();
  assert.equal(await frame.inputValue(),'12');
  assert.equal(await link.count(),1);
  assert.ok(await link.isHidden());
  assert.equal(await box.locator('[data-write-choice]').getAttribute('target'),'_blank');
  const take=approved({...ctx,pin:null});
  await box.locator('[data-recheck]').tap();
  await select.selectOption(take.reviews[0].id);
  assert.ok((await box.locator('[data-actions]').innerText()).includes(take.scene.left));
  await frame.fill('48');
  assert.equal(await link.getAttribute('href'),null);
  await frame.fill('47');
  assert.ok(await step(1).isDisabled());
  await frame.fill('0');
  assert.ok(await step(-1).isDisabled());
  await frame.fill('22');
  await step(1).tap();
  await page.waitForFunction(()=>{
    const v=document.querySelector('[data-film-output] video');
    return v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===23;
  });
  assert.match(await link.getAttribute('href'),/frame=23$/);
  await page.locator('[data-film-output] video').evaluate(v=>v.play());
  await box.locator('[data-stop-here]').waitFor();
  assert.equal(await link.getAttribute('href'),null);
  await box.locator('[data-stop-here]').tap();
  await frame.fill('23');
  const changed=store.storyLab.review(p,take.id,review(take.reviews[0].id));
  await box.locator('[data-recheck]').tap();
  await box.getByText(/approval has changed/u).waitFor();
  assert.equal(await link.getAttribute('href'),null);
  const current=changed.reviews[0].id;
  await select.selectOption(current);
  assert.equal(await box.locator('[role=status]').textContent(),'');
  const held={board,version,frame:23};
  const paired=()=>store.storyMovies.history(p,take.id,current,held);
  assert.equal(paired().length,0);
  const fits=tab=>tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  assert.ok(await fits(page));
  const [cut]=await Promise.all([page.context().waitForEvent('page'),link.tap()]);
  await cut.waitForLoadState('domcontentloaded');
  await cut.locator('[data-chapter-cut="23"]').waitFor();
  assert.ok(await fits(cut));
  assert.equal(await cut.getByRole('link',{name:/Original movie/}).getAttribute('href'),reel+'?print='+version+'#film');
  assert.equal(paired().length,0);
  await cut.locator('[data-cut-path=skip]').tap();
  assert.equal(await cut.locator('[data-arrival=skip]').innerText(),take.scene.reminder);
  for(const side of ['left','right']){
    await cut.locator('[data-choose-cut="'+side+'"]').tap();
    await cut.locator('[data-cut-outcome="'+side+'"]:visible').waitFor();
  }
  await cut.locator('[data-make-movie]').tap();
  await cut.waitForURL('**/revisions/*/play',{timeout:90000});
  const [row]=paired();
  assert.equal(row.frame,23);
  const {build}=store.revisionWebBuild(p,row.id);
  await webBuilds.verify(build);
  assert.deepEqual([...(await filmOutcomes(build,webBuilds)).keys()],['s1-s2','s1-s3','s1-s3-wait']);
  const paths=build.files.filter(f=>f.path.endsWith('.mp4')).map(f=>join(source,'web-builds',build.id,f.path));
  const lengths=[];
  for(const file of paths){
    const info=await inspectMedia(file,{formatWhitelist:'mov'});
    const count=info.streams.find(s=>s.type==='video').frameCount;
    lengths.push(count);
    if(count===24){
      const power=await soundWindow(file);
      assert.ok(power(0,10)<5&&power(15,23)>100);
    }
  }
  assert.deepEqual(lengths.sort((a,b)=>a-b),[24,46,46]);
  assert.equal(store.catalog().length,0);
  await cut.close();
  await page.locator('#film').evaluate(node=>node.scrollIntoView({block:'start'}));
  await page.waitForFunction(()=>{
    const a=document.querySelector('[data-handoff]').getBoundingClientRect();
    const b=document.querySelector('.gb-coach').getBoundingClientRect();
    return a.right<=b.left||a.left>=b.right||a.top>=b.bottom||a.bottom<=b.top;
  });
  await page.getByRole('button',{name:'Open Studio guide'}).tap();
  const guide=page.locator('.gb-tutor');
  await guide.locator('select').selectOption({label:'Give the player a choice'});
  assert.match(await guide.locator('.gb-tip').innerText(),/after the clue/);
  await guide.getByRole('button',{name:'Show me where'}).tap();
  assert.equal(await level.inputValue(),'44');
  assert.equal(await frame.inputValue(),'23');
  assert.deepEqual(await readFile(join(root,version)),original);
  assert.equal(reels.history(p,board).length,1);
  assert.deepEqual(problems,[]);
});

test('a playable cut binds a zero-based placement, a pinned movie and the current approved game from one exact passage',t=>{
  const ctx=setup(t),{store,p,q,pin,reels,id,withdraw}=ctx;
  const take=approved(ctx),movies=store.storyMovies;
  const plan=reels.plan(p,id,picks),file=video(),version=file.id;
  reels.save(p,id,plan,file,receipt(plan));
  const author=take.reviews[0].id;
  const cut={board:id,version,frame:127};
  const open=(values=cut,approval=author)=>movies.opening(p,take.id,approval,values);
  const mark=open();
  assert.deepEqual([mark.frame,mark.shot,mark.offset,mark.frames],[127,3,7,156]);
  assert.deepEqual(mark.asset,{id:version,sha256:file.sha256,size:file.size});
  assert.equal(open({...cut,frame:119}).shot,2);
  assert.equal(open({...cut,frame:120}).offset,0);
  assert.equal(open({...cut,frame:0}).shot,1);
  assert.equal(open({...cut,frame:155}).shot,3);
  for(const frame of [-1,.5,156,NaN,'127',Infinity])assert.throws(()=>open({...cut,frame}),status(409));
  for(const invalid of [{version:uuid()},{board:uuid()}])assert.throws(()=>open({...cut,...invalid}),status(409));
  const other=approved({...ctx,pin:{...pin,start:pin.start+1}});
  assert.throws(()=>movies.opening(p,other.id,other.reviews[0].id,cut),status(409));
  assert.throws(()=>movies.opening(q,take.id,author,cut),status(404));
  const again=store.storyLab.review(p,take.id,review(author));
  assert.throws(()=>open(),status(409));
  assert.equal(open(cut,again.reviews[0].id).offset,7);
  withdraw();
  assert.throws(()=>open(cut,again.reviews[0].id),status(409));
});

test('a playable cut keeps a Canvas discussion on a pinned cue and rechecks both sources at posting',async t=>{
  const ctx=await host(t);
  const {store,reels,id,base,p,q,send}=ctx;
  const take=approved(ctx),author=take.reviews[0].id;
  const foley=store.library.save(null,{title:hidden,label:'Take',rights:'Test'},
    {id:uuid(),kind:'audio',preview:'audio/wav',filename:'private-foley.wav',sha256:'d'.repeat(64),size:4500});
  const cue=foley.versionId;
  for(const project of [q,p])store.library.pin(project,foley.assetId,cue);
  const still=photo(store,p),clip=clipSource(store,p);
  const withCue=picture=>({picture,effect:{id:cue,at:7,level:82}});
  const choices=[withCue('card'),withCue(still),withCue(part(clip,25,true))];
  const plan=reels.plan(p,id,choices);
  const {versionId:version}=reels.save(p,id,plan,video(),receipt(plan));
  const subject='cut.'+[take.id,id,version,author,127].join('.');
  const view=studioWorkReview(store,p,subject);
  assert.match(view.question,/source F32/);
  assert.match(view.question,/recorded sound on and pinned sound from F127/);
  assert.doesNotMatch(studioWorkReview(store,p,subject.replace(/127$/,'126')).question,/pinned sound/);
  for(const secret of [hidden,cue,clip,still,'private-foley','Turn the lock'])assert.ok(!view.question.includes(secret));
  const post=()=>store.postBrief(p,{id:uuid(),brief:'Can we tell the sounds apart?'},undefined,undefined,{studioWork:subject});
  const first=post();
  const thread=base+view.link+'&discussion=brief.'+first;
  assert.match(await (await send(thread)).text(),/Can we tell the sounds apart/);
  assert.equal((await send(thread.replace('frame=127','frame=126'))).status,404);
  for(const key of [cue,still,clip,version]){
    const {id:assetId}=store.library.projectAssets(p).find(item=>item.version_id===key);
    store.library.unpin(p,key);
    assert.throws(post,status(404));
    assert.throws(()=>studioWorkReview(store,p,subject),status(409));
    store.library.pin(p,assetId,key);
  }
  assert.ok(post());
});

function handoff(ctx){
  const {store,p,reels,id}=ctx;
  const take=approved(ctx),author=take.reviews[0].id;
  const clip=clipSource(store,p,{...video(),filename:'secret-camera-path.mp4'});
  const plan=reels.plan(p,id,[part(clip,24,true),'card',part(clip,192)]);
  const {versionId:version}=reels.save(p,id,plan,{...video(),sha256:'a'.repeat(64)},receipt(plan));
  const other=reels.plan(p,id,picks);
  const alt=reels.save(p,id,other,{...video(),sha256:'b'.repeat(64)},receipt(other)).versionId;
  const subject='cut.'+[take.id,id,version,author,127].join('.');
  const path='/story-lab/'+take.id+'/cut?board='+id+'&version='+version+'&review='+author+'&frame=127';
  return {subject,path,take,author,version,alt,clip};
}

test('a cut discussion is tied to one held frame, movie and approval and keeps private writing off the question',async t=>{
  const ctx=await host(t);
  const {p,q,store,base,send,id,withdraw}=ctx;
  const {subject,path,take,author,version,alt,clip}=handoff(ctx);
  const draft=key=>studioWorkReview(store,p,key);
  const view=draft(subject);
  assert.equal(view.link,path);
  assert.deepEqual(view.crew,['editor','sound-effects-designer','gameplay-designer','narrative-continuity-specialist']);
  assert.match(view.assembly[0],/Shot 3.*F127.*\+7/);
  assert.match(view.question,/Shot 3 starts at F120.*ends at F127/);
  assert.match(view.question,/128 frames.*24 fps/i);
  assert.match(view.question,/source F199/i);
  assert.match(view.question,/silent|sound off/i);
  assert.match(view.question,/after Skip/i);
  assert.match(view.parts.asks.editor,/F127.*F121/);
  assert.match(view.parts.asks['sound-effects-designer'],/F120 through F127/);
  assert.match(view.parts.asks['gameplay-designer'],/five seconds/);
  const timer={automatic:take.scene.film==='left'?'A':'B',seconds:5};
  assert.deepEqual(reviewPart(view,view.question,'gameplay-designer').timer,timer);
  assert.equal(reviewPart(view,view.question,'editor').timer,undefined);
  assert.deepEqual(reviewPart(view,view.question,'editor').timing,{frame:127,frames:156});
  assert.equal(reviewPart(view,view.question,'gameplay-designer').timing,undefined);
  assert.equal(reviewPart(view,view.question+' What if the timer changes?','gameplay-designer'),undefined);
  assert.doesNotMatch(view.parts.shared,/timer|Skip|source F|five seconds/);
  assert.match(draft(subject.replace(/127$/,'0')).parts.asks.editor,/F0.*F6/);
  assert.ok(view.direction.includes(take.scene.reminder));
  assert.ok(view.direction.includes(take.scene.line));
  for(const word of [take.scene.line,take.scene.reminder,take.scene.leftLater,hidden,take.id,clip,id,version,author,
    'Private cut approval','Private scene notes','secret-camera','Dust on the shelves','Turn the lock']){
    assert.ok(!view.question.includes(word),word);
  }
  const page=async url=>{
    const r=await send(base+url);
    assert.equal(r.status,200);
    return (await r.text()).replaceAll('&amp;','&');
  };
  const link='/canvas?studioWork='+subject;
  assert.ok((await page(path)).includes(base+link));
  assert.ok((await page(link)).includes(base+path));
  assert.throws(()=>studioWorkReview(store,q,subject));
  for(const value of ['0127','156','-1','7e2','00','0.5','127.extra','']){
    assert.throws(()=>draft(subject.replace(/127$/,value)));
  }
  for(const bad of [subject.replace(version,uuid()),subject.replace(author,uuid()),subject.replace(id,uuid())])
    assert.throws(()=>draft(bad));
  assert.match(draft(subject.replace(/127$/,'0')).question,/source F24/);
  const post=brief=>store.postBrief(p,{id:uuid(),brief},undefined,undefined,{studioWork:subject});
  const a=post('Private door <script>fiction()</script>');
  const b=post('Private clock note');
  const exact=path+'&discussion=brief.'+a;
  const older=await page(exact);
  assert.match(older,/Private door &lt;script&gt;/);
  assert.ok(older.includes('&discussion=brief.'+b+'#cut-notes'));
  assert.doesNotMatch(older,/Private clock note|<script>fiction/);
  assert.match(await page(path),/Private clock note/);
  assert.doesNotMatch(await page(path.replace(/127(?=&|$)/,'126')),/Private clock note/);
  assert.doesNotMatch(await page(path.replace(version,alt)),/Private clock note/);
  assert.doesNotMatch(await page('/story-lab/'+take.id),/Private clock note/);
  assert.equal((await send(base+exact.replace(/127(?=&|$)/,'126'))).status,404);
  assert.equal((await send(base+exact.replace(version,alt))).status,404);
  assert.equal((await send(base+exact+'&discussion=brief.'+b)).status,400);
  assert.equal((await send(base+exact,undefined,false)).status,303);
  assert.equal((await send(base+exact,{})).status,400);
  assert.throws(()=>store.postBrief(p,{id:a,brief:'Private door <script>fiction()</script>'},undefined,undefined,
    {studioWork:subject.replace(/127$/,'126')}),status(409));
  const reviewed=store.storyLab.review(p,take.id,review(author));
  assert.throws(()=>draft(subject),status(409));
  const renewed=subject.replace(author,reviewed.reviews[0].id);
  assert.doesNotMatch(await page(path.replace(author,reviewed.reviews[0].id)),/Private clock note/);
  assert.equal((await send(base+exact)).status,409);
  withdraw();
  assert.throws(()=>draft(renewed),status(409));
  assert.equal(store.projectDetails(p).revisions.length,0);
  assert.equal(store.catalog().length,0);
});

async function askFrameCrew({dir,p,store,base,send},{subject,path},model){
  const {missions}=store;
  const workspace=join(dir,'review');
  await mkdir(workspace);
  const packets=[];
  const systems=[];
  const local=model?createOllamaBackend({model}):{
    provider:'ollama',model:'fixture',async installedDigest(){return '3'.repeat(64)},
    async complete({format}){return {complete:true,message:{role:'assistant',
      content:format?.properties.test?JSON.stringify({test:format.properties.test.enum[0]}):format?.properties.trial?'{"trial":"same"}':
        format?.properties.observe?'{"observe":"detail"}':'Watch the door at test '+packets.length+'.'}}}
  };
  const observed={...local,async complete(args){
    systems.push(args.messages[0].content);
    packets.push(JSON.parse(args.messages[1].content));
    return local.complete(args);
  }};
  const backend=model?createOpenBotTextBackend({backend:observed,scratchRoot:dir,
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):observed;
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  const scopeId=missions.saveScope(p,{workspace:await realpath(workspace),mode:'yolo',actions:['plan'],agentIds:[studioLead.id,specialistConsultant.id]});
  const draft=studioWorkReview(store,p,subject);
  const mission=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
    studioWork:subject,reviewDraft:draft,question:draft.question},(task,input)=>runner.validateTask(task,input));
  const exact=base+path+'&discussion=mission.'+mission;
  assert.match(await (await send(exact)).text(),/No replies yet/);
  try{for(let i=0;i<8&&await worker.tick();i++)await runner.stop()}finally{await runner.stop()}
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(draft.crew.length).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  return {tasks,packets,systems,draft,exact,mission};
}

function mixMark({p,id,reels},a,b,mix='B',frame=127){
  const {review:{pair}}=listeningPair(reels,p,id,{a,b});
  const subject=['mix',id,a,b,pair,mix,frame].join('.');
  return {subject,path:mixPath(subject).split('#')[0]};
}

test('a private listening discussion belongs to one frame, side, order, print pair and approval',async t=>{
  const ctx=await host(t),{store,p,q,id,reels,base,send,withdraw}=ctx;
  const source={id:uuid(),kind:'audio',preview:'audio/wav',filename:'private-foley.wav',sha256:'e'.repeat(64),size:4500};
  const fx=store.library.save(null,{title:hidden,label:'Take',rights:'Original'},source);
  store.library.pin(p,fx.assetId,fx.versionId);
  function print(level){
    const effect={id:source.id,at:7,level};
    const job=reels.plan(p,id,['card','card',level?{picture:'card',effect}:'card']);
    return reels.save(p,id,job,video(),receipt(job));
  }
  const a=print(55).versionId,b=print().versionId;
  const {subject,path}=mixMark(ctx,a,b);
  const draft=()=>studioWorkReview(store,p,subject);
  const view=draft();
  assert.deepEqual(view.crew,['sound-effects-designer','editor','film-director']);
  assert.match(view.question,/mix B at F127 in shot 3 \(F120 to F155\)/);
  assert.match(view.question,/Shot 3 · A Cue 1 at F127 · 55% · B Silence/);
  assert.doesNotMatch(view.question,/Private|Dust|lock|shelves|foley|\.wav/);
  for(const token of [a,b,p,id,source.id,subject])assert.ok(!view.question.includes(token));
  for(const role of view.crew){
    const part=reviewPart(view,view.question,role);
    assert.equal(part.kind,'mix');
    assert.equal(part.ask,view.parts.asks[role]);
    const advice=mixExercise(role,part.mixCheck);
    assert.equal(advice.read('{"test":"notice","frame":128}'),undefined);
    assert.equal(advice.read('I heard a voice.'),undefined);
    assert.equal(reviewPart(view,view.question+' My own words.',role),undefined);
  }
  assert.equal(reviewPart(view,view.question,'screenwriter'),undefined);
  const note=uuid(),write=()=>store.postBrief(p,{id:note,brief:'Private <img> listening note'},undefined,undefined,{studioWork:subject});
  write();
  assert.throws(()=>studioWorkReview(store,q,subject),status(409));
  const exact=base+path+'&discussion=brief.'+note;
  const html=await(await send(exact)).text();
  assert.match(html,/Private &lt;img&gt; listening note/);
  assert.match(html,/data-side="B" data-frame="127"/);
  const c=print(72).versionId;
  assert.ok((await(await send(exact)).text()).includes('Private &lt;img&gt; listening note'));
  for(const mark of [mixMark(ctx,b,a),mixMark(ctx,a,c),mixMark(ctx,a,b,'A'),mixMark(ctx,a,b,'B',126)]){
    assert.equal((await send(base+mark.path+'&discussion=brief.'+note)).status,404);
    assert.ok(!(await(await send(base+mark.path)).text()).includes('listening note</p>'));
  }
  assert.equal((await send(exact,undefined,false)).status,303);
  assert.equal((await send(exact+'&print='+a)).status,400);
  assert.equal((await send(exact+'&discussion=brief.'+uuid())).status,400);
  for(const other of [subject.replace(b,c),subject.replace('.B.','.X.'),subject.replace(/127$/,'156'),
    subject.replace(/127$/,'-1'),subject.replace(/127$/,'0127'),subject+'.more']){
    assert.throws(()=>studioWorkReview(store,p,other),status(409));
  }
  store.library.unpin(p,source.id);
  assert.equal((await send(exact)).status,409);
  assert.throws(()=>store.postBrief(p,{id:uuid(),brief:'Late note'},undefined,undefined,{studioWork:subject}),status(409));
  store.library.pin(p,fx.assetId,fx.versionId);
  assert.equal((await send(exact)).status,200);
  withdraw();
  assert.throws(draft,status(409));
  assert.equal((await send(exact)).status,409);
  assert.equal(store.catalog().length,0);
});

test('three specialists give a standalone sound comparison back to its exact frame without disturbing the film draft',
  {skip:!live,timeout:process.env.GAMEBRAIN_TEST_MIX_OPENBOT?480000:105000},async t=>{
    const ctx=await host(t,{format:'portrait',lengths:[6,9,13],runner:{localTextConfigured:true,validateTask(){assert.fail('Draft only')}}});
    const {origin,key,base,p,store,reels,send}=ctx;
    const id=store.chapterFilms.saveShort(p,{...ctx.value,id:uuid()});
    const reel=base+'/content/storyboards/'+id+'/1/reel';
    const fx=await pinNoise(ctx);
    async function print(level){
      const movie=await send(reel+'/render',{...cards,...(level&&{cue3:fx.versionId,at3:8,level3:level})});
      assert.equal(movie.status,303,await movie.text());
      return reels.history(p,id)[0].versionId;
    }
    const b=await print(),other=await print(30),a=await print(72);
    const {subject,path}=mixMark({...ctx,id},a,b,'B',23);
    const model=process.env.GAMEBRAIN_TEST_MIX_OPENBOT;
    const {tasks,packets,systems,draft,exact}=await askFrameCrew(ctx,{subject,path},model);
    assert.equal(packets.length,3);
    for(const [i,role] of draft.crew.entries()){
      const request=packets[i];
      assert.equal(request.sourcePost.text,draft.parts.shared);
      assert.equal(request.missionGoal,draft.parts.asks[role]);
      for(const word of [id,p,fx.versionId,a,b,origin,ctx.dir,'noise.wav',project.title,hidden,ctx.value.picture1])
        assert.ok(!JSON.stringify(request).includes(word),'Private data in request');
      assert.match(systems[i],/Keep both pictures fixed/);
      assert.match(tasks[i].answer,/Studio’s listening tests/);
      if(model)t.diagnostic(tasks[i].specialist+' · '+tasks[i].answer);
    }
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:744},isMobile:true,hasTouch:true});
    const el=s=>page.locator(s),issues=[];
    page.setDefaultTimeout(12000);
    page.on('pageerror',err=>issues.push(err.message));
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+reel+'#film');
    const level=el('[name=level3]');
    await level.fill('45');
    await el('[data-compare-sound]').tap();
    const choose=async version=>el('[data-compare-with]').selectOption({value:await el('[data-version="'+version+'"]').getAttribute('value')});
    await choose(b);
    const review=listeningPair(reels,p,id,{a,b}).review;
    await el('.listening-note summary').tap();
    await el('[data-note-file]').setInputFiles({name:'local.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
      kind:'gamebrain-listening-note',version:1,pair:review.pair,mix:'B',frame:23,body:'Offline comment stays on my phone.'
    }))});
    await el('[data-note-frame]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-position]').textContent.includes('B · F23'));
    const crew=el('[data-mix-crew]');
    await el('[data-mix-step="-1"]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-position]').textContent.includes('B · F22'));
    assert.ok((await crew.getAttribute('href')).endsWith('.B.22'));
    await el('[data-mix-step="1"]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-position]').textContent.includes('B · F23'));
    assert.equal(await crew.getAttribute('href'),base+'/canvas?studioWork='+subject);
    const [canvas]=await Promise.all([page.context().waitForEvent('page'),crew.tap()]);
    await canvas.waitForURL('**/canvas?studioWork=mix.*');
    await canvas.locator('[data-reference-crew]').tap();
    assert.equal(await canvas.locator('#lc-text').inputValue(),draft.question);
    assert.deepEqual(await canvas.locator('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),[...draft.crew].sort());
    assert.ok(!(await canvas.locator('body').innerText()).includes('Offline comment'));
    await canvas.getByRole('dialog').locator('[data-apply]').tap();
    const back=canvas.getByRole('link',{name:'Mix notes · B · F23'}).first();
    await back.waitFor();
    assert.equal(await back.getAttribute('href'),exact+'#film');
    await canvas.close();
    assert.equal(await level.inputValue(),'45');
    assert.equal(await el('[data-note-text]').textContent(),'Offline comment stays on my phone.');
    assert.equal((await el('[data-position]').textContent()).split(' /')[0],'B · F23');
    await el('[data-back]').tap();
    await page.goto(origin+exact+'#film');
    const notes=el('[data-mix-notes]');
    await notes.waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-position]').textContent.includes('B · F23'));
    assert.equal(await el('[data-compare-with] option:checked').getAttribute('data-version'),b);
    assert.deepEqual(await el('[data-try-mix]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.tryMix))),[11,9,0]);
    assert.equal(await el('[data-reel-listen]').evaluate(v=>v.scrollWidth<=v.clientWidth),true);
    assert.ok(await el('[data-mix-reply] summary').first().evaluate(el=>el.getBoundingClientRect().bottom<innerHeight));
    await page.setViewportSize({width:1280,height:850});
    await page.waitForFunction(()=>{
      const dialog=document.querySelector('[data-reel-listen]');
      const picture=dialog.querySelector('video:not([hidden])').getBoundingClientRect();
      const first=dialog.querySelector('[data-mix-reply] p').getBoundingClientRect();
      return first.left>=picture.right&&first.bottom<=innerHeight&&dialog.scrollWidth<=dialog.clientWidth;
    });
    await page.setViewportSize({width:320,height:744});
    await choose(other);
    assert.ok(await notes.isHidden());
    await choose(b);
    assert.ok(await notes.isVisible());
    await el('[data-mix="0"]').tap();
    await el('[data-return-mark]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-position]').textContent.includes('B · F23'));
    assert.ok(await el('[data-mix-reply]').first().evaluate(d=>d.open));
    await el('[data-mix-reply] summary').first().scrollIntoViewIfNeeded();
    await el('[data-try-mix="11"]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-reel-listen] video:not([hidden])').currentTime>=11/24);
    assert.equal(await el('[data-mix="1"]').getAttribute('aria-pressed'),'true');
    assert.equal(store.missions.list(p,5).length,1);
    assert.equal(reels.history(p,id).length,3);
    assert.deepEqual(issues,[]);
  });

test('four specialists answer only their part and their confirmed replies return beside the held frame',
  {timeout:480000},async t=>{
  const ctx=await host(t);
  const {p,store,base,send}=ctx;
  const {subject,path,take}=handoff(ctx);
  const model=process.env.GAMEBRAIN_TEST_CUT_OPENBOT;
  const {tasks,packets,systems,draft,exact,mission}=await askFrameCrew(ctx,{subject,path},model);
  assert.equal(packets.length,4);
  assert.match(systems[0],/two stopping frames/);
  assert.match(systems[1],/stated sound setting/);
  assert.doesNotMatch(systems.slice(0,2).join(' '),/early, on time|the first visible change/);
  assert.match(systems[2],/timer on.*timer off/);
  assert.match(systems[3],/one question/);
  assert.doesNotMatch(packets[3].instructions,/two short sentences/);
  for(const [i,role] of draft.crew.entries()){
    assert.equal(packets[i].missionGoal,draft.parts.asks[role]);
    assert.equal(packets[i].sourcePost.text,draft.parts.shared);
    if(role==='sound-effects-designer')assert.ok(!JSON.stringify(packets[i]).includes('five seconds'));
    if(role!=='sound-effects-designer')assert.ok(!JSON.stringify(packets[i]).includes('source F199'));
    assert.doesNotMatch(JSON.stringify(packets[i]),/Private cut approval|secret-camera|Private chapter only|Private scene notes|Dust on the shelves/);
    assert.ok(!JSON.stringify(packets[i]).includes(take.scene.reminder));
  }
  const html=await (await send(exact)).text();
  assert.equal((html.match(/<details data-scene-note/gu)??[]).length,4);
  assert.deepEqual([...html.matchAll(/data-crew-test="([^"]+)"/gu)].map(m=>m[1]),['timing','listen','wait','skip']);
  if(model){
    for(const task of tasks){
      assert.ok(task.answer.trim().length>10);
      t.diagnostic(task.specialist+' · '+task.answer.slice(0,230));
    }
  }else assert.ok(html.includes('Watch the door at test 4.'));
  assert.match(tasks[0].answer,/first F127, then F121.*F127 gives the viewer 6 more frames/);
  const gameplay=tasks[2].answer;
  assert.ok(gameplay.includes('Timer ran out · '+(take.scene.film==='left'?'A':'B')));
  assert.match(gameplay,/5-second timeout.*You chose/);
  assert.doesNotMatch(gameplay,/F\d+/u);
  assert.match(html,/Expect silence at F120 through F127/);
  assert.ok(html.includes('/missions/'+mission));
  assert.doesNotMatch(await (await send(base+path.replace(/127$/,'126'))).text(),/Watch the door/);
  assert.equal((await send(exact.replace(/127&discussion/,'126&discussion'))).status,404);
  assert.equal(store.projectDetails(p).revisions.length,0);
});

test('a creator can test four exact crew replies and save a private observation on the original frame',
  {skip:!live,timeout:process.env.GAMEBRAIN_TEST_CUT_OPENBOT?480000:110000},async t=>{
  const ctx=await host(t);
  const {p,id,store,origin,reel,key,reels,send}=ctx,take=approved(ctx);
  assert.equal((await send(reel+'/render',cards)).status,303);
  const [{versionId:version}]=reels.history(p,id);
  const reviewId=take.reviews[0].id;
  const subject=['cut',take.id,id,version,reviewId,127].join('.');
  const path='/story-lab/'+take.id+'/cut?board='+id+'&version='+version+'&review='+reviewId+'&frame=127';
  const {exact,mission}=await askFrameCrew(ctx,{subject,path},process.env.GAMEBRAIN_TEST_CUT_OPENBOT);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
  const el=s=>ui.locator(s),posts=[],failures=[];
  ui.setDefaultTimeout(10000);
  ui.on('pageerror',err=>failures.push(err.message));
  ui.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push('Unexpected network');
    if(r.method()==='POST')posts.push(new URLSearchParams(r.postData()));
  });
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+exact+'#cut-notes');
  await el('[data-both]').waitFor();
  const run=async test=>{
    const button=el('[data-crew-test="'+test+'"]');
    if(!await button.isVisible())await button.locator('..').locator('summary').tap();
    await button.tap();
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  };
  const video=el('[data-chapter-cut] video'),note=el('[data-keep-cut-note]'),body=note.locator('textarea');
  await el('.gb-coach').tap();
  await el('.gb-tutor select').first().selectOption({label:'Test a crew reply'});
  await ui.getByRole('button',{name:'Show me where'}).tap();
  assert.ok(await el('[data-crew-test=timing]').evaluate(b=>b===document.activeElement));
  assert.ok(await el('[data-check-guide]').isHidden());
  await note.locator('summary').tap();
  await body.fill('Holding half a second helped. <private> & quiet.');
  await run('timing');
  await ui.waitForFunction(()=>{
    const player=document.querySelector('[data-chapter-cut] video');
    return player.paused&&Math.floor(player.currentTime*24)===121&&document.querySelector('[data-return-check]').offsetHeight;
  });
  assert.ok(await el('#cut-notes').isHidden());
  assert.ok(await note.isHidden());
  await el('[data-return-check]').tap();
  assert.ok(await body.evaluate(e=>e===document.activeElement));
  assert.ok((await body.inputValue()).includes('helped'));
  assert.ok(await el('[data-timing-label="127"]').isVisible());
  await run('listen');
  assert.ok(await video.evaluate(v=>!v.muted));
  await ui.waitForFunction(()=>{
    const v=document.querySelector('[data-chapter-cut] video');
    return v.paused&&v.muted&&Math.floor(v.currentTime*24)===127;
  });
  await run('wait');
  assert.ok(await el('[data-clock-left]').innerText());
  await run('skip');
  assert.equal(await el('[data-clock-left]').innerText(),'');
  assert.ok(await el('[data-arrival=skip]').isVisible());
  await el('[data-choose-cut=right]').tap();
  await el('[data-back-reply]').tap();
  assert.ok(await el('[data-crew-test=skip]').evaluate(el=>el===document.activeElement));
  assert.deepEqual(posts,[]);
  const brief=await body.inputValue();
  await note.locator('[type=submit]').tap();
  const saved=note.getByRole('link',{name:'Read saved note at F127'});
  await saved.waitFor();
  assert.equal(posts.length,1);
  assert.deepEqual([...posts[0].keys()].sort(),['brief','id','studioWork']);
  assert.equal(posts[0].get('studioWork'),subject);
  assert.equal(posts[0].get('brief'),brief);
  assert.equal(await body.inputValue(),'');
  await saved.tap();
  await ui.waitForURL('**/cut?**discussion=brief.**#cut-notes');
  assert.ok((await el('#cut-notes').textContent()).includes(brief));
  assert.equal(await el('[data-crew-test]').count(),0);
  assert.equal(await el('private').count(),0);
  assert.equal(store.missions.list(p,10).length,1);
  assert.equal(store.projectDetails(p).revisions.length,0);
  await el('[data-older-note]').tap();
  await ui.waitForURL('**/cut?**discussion=mission.'+mission+'#cut-notes');
  assert.equal(await el('[data-crew-test]').count(),4);
  await note.locator('summary').tap();
  await body.fill('Keep this unsent after a changed approval.');
  store.storyLab.review(p,take.id,review(reviewId));
  await note.locator('[type=submit]').tap();
  await ui.waitForFunction(()=>{
    const f=document.querySelector('[data-keep-cut-note] form');
    return !f.querySelector('button').disabled&&f.querySelector('[role=status]').textContent;
  });
  assert.equal(await body.inputValue(),'Keep this unsent after a changed approval.');
  assert.equal(await note.locator('a').count(),0);
  assert.equal(store.missions.list(p,10).length,1);
  assert.equal(store.catalog().length,0);
  assert.deepEqual(failures,[]);
});

test('a held frame keeps its exact movie and approval through other rehearsals and later reviews',async t=>{
  const ctx=await host(t);
  const {base,store,p,send,reel,id,reels,v}=ctx;
  const take=approved(ctx),author=take.reviews[0].id;
  const pair=base+'/manuscript/'+v.id+'/compare?board='+id+'&take='+take.id;
  const keep=pair+'&frame=127&review='+author;
  const get=async path=>{
    const response=await send(path);
    assert.equal(response.status,200);
    return (await response.text()).replaceAll('&amp;','&');
  };
  assert.match(await get(keep),/Make rehearsal MP4/);
  const print=(choices,sha)=>{
    const plan=reels.plan(p,id,choices);
    return reels.save(p,id,plan,{...video(),sha256:sha.repeat(64)},receipt(plan));
  };
  const first=print(picks,'2'),later=print(['card',photo(store,p),'card'],'3');
  const list=await get(keep),exact=keep+'&print='+first.versionId;
  assert.match(list,/Rehearsal 1/);
  assert.match(list,/Rehearsal 2/);
  assert.doesNotMatch(list,/<video /);
  assert.ok((await get(reel+'?print='+first.versionId)).includes('compare?board='+id+'&print='+first.versionId));
  const here=await get(exact);
  const reviewPath=base+'/story-lab/'+take.id+'/cut?board='+id+'&version='+first.versionId+'&review='+author+'&frame=127';
  assert.ok(here.includes(reviewPath));
  assert.ok(here.includes('/versions/'+first.versionId+'/preview'));
  assert.ok(!here.includes('/versions/'+later.versionId+'/preview'));
  assert.ok((await get(reviewPath)).includes(exact));
  const other=approved({...ctx,pin:{...ctx.pin,start:ctx.pin.start+1}});
  assert.equal((await send(exact.replace(take.id,other.id))).status,409);
  assert.equal((await send(exact.replace(author,other.reviews[0].id))).status,409);
  assert.equal((await send(exact+'&print='+later.versionId)).status,400);
  store.library.unpin(p,first.versionId);
  const removed=await get(exact);
  assert.match(removed,/Pin rehearsal 1 again/);
  assert.doesNotMatch(removed,/data-open-cut/);
  store.library.pin(p,first.assetId,first.versionId);
  const again=store.storyLab.review(p,take.id,review(author));
  const stale=await get(exact);
  assert.match(stale,/approval changed/);
  assert.doesNotMatch(stale,/data-open-cut/);
  assert.ok(stale.includes(exact.replace(author,again.reviews[0].id)));
  assert.equal((await send(reviewPath)).status,409);
  assert.equal(store.projectDetails(p).revisions.length,0);
  assert.equal(store.catalog().length,0);
});

test('only an intentional request for the reviewed cut builds a private movie, with independent versions and stale source protection',async t=>{
  const ctx=await host(t);
  const {base,store,p,q,send,reel,id,printer,dir,webBuilds,withdraw}=ctx;
  const take=approved(ctx);
  const made=[],lab=store.storyLab;
  printer.ready=true;
  printer.chapter=async({job,save})=>{
    const path=join(dir,'reel.mp4'),bytes=Buffer.from('0000ftyp'+'.'.repeat(1992));
    await writeFile(path,bytes);
    return save({path,filename:'chapter.mp4'},{...receipt(job),bytes:bytes.length});
  };
  let invalidated=false;
  printer.opening=async({opening,check,save})=>{
    check();
    const path=join(dir,'first.mp4'),bytes=Buffer.from('0000ftyp'+'.'.repeat(1000+opening.frame));
    await writeFile(path,bytes);
    made.push(['opening',opening.frame]);
    return save({path},{version:1,status:'verified',closed:true,source:opening.asset.sha256,bytes:bytes.length,frames:opening.frame+1,fps:24});
  };
  printer.print=async({plan,range,check,save})=>{
    check();
    const {start,end}=range;
    made.push([plan.branch,start,end,range.offset,range.total]);
    if(invalidated&&plan.branch==='right')withdraw();
    const path=join(dir,'end-'+made.length+'.mp4'),bytes=Buffer.from('0000ftyp'+plan.branch+'-'.repeat(100));
    await writeFile(path,bytes);
    return save({path},{version:1,status:'verified',closed:true,stamp:filmStamp(plan),start,end,fps:24,
      branch:plan.branch,frames:end-start,bytes:bytes.length});
  };
  const result=await send(reel+'/render',cards);
  assert.equal(result.status,303);
  const version=ctx.reels.history(p,id)[0].versionId;
  const url=base+'/story-lab/'+take.id+'/cut',fields={board:id,version,review:take.reviews[0].id,frame:'127'};
  const get=url+'?'+new URLSearchParams(fields);
  assert.equal((await send(url,fields,false)).status,401);
  assert.equal((await send(url,fields,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(url.replace(p,q),fields)).status,404);
  assert.equal((await send(url,{...fields,key:'hidden'})).status,400);
  for(const frame of ['-1','012','1.3','','1e2'])assert.equal((await send(url,{...fields,frame})).status,400);
  assert.equal((await send(url,{...fields,frame:'156'})).status,409);
  assert.equal((await send(url,{...fields,review:uuid()})).status,409);
  assert.equal((await send(url,{...fields,version:uuid()})).status,409);
  assert.equal((await send(get+'&frame=48')).status,400);
  for(const spots of ['','m10-11-12-13','m20-20-30-91','m50-80-40-09','m41-32-70-39','m10-45-70-30.1','m10-80-52-80\n']){
    assert.equal((await send(url,{...fields,spots})).status,400);
    assert.equal((await send(get+'&spots='+encodeURIComponent(spots))).status,400);
  }
  assert.equal((await send(get+'&spots=m11-21-30-88&spots=m11-21-30-88')).status,400);
  const view=await (await send(get)).text();
  assert.match(view,/Shot 3.*F127.*\+7/);
  assert.match(view,/Make private playable cut/);
  assert.doesNotMatch(view,/Private chapter only|Private cut approval|Private scene notes|Turn the lock/);
  assert.deepEqual(made,[]);
  const first=await send(url,fields);
  assert.equal(first.status,303);
  const link=first.headers.get('location'),revision=link.split('/').at(-2);
  assert.equal(link,base+'/revisions/'+revision+'/play');
  const {build}=store.revisionWebBuild(p,revision);
  assert.deepEqual(made,[['opening',127],['left',26,72,0,92],['right',26,72,46,92]]);
  assert.equal(store.storyMovies.find(p,take.id,fields.review),undefined);
  assert.equal(store.storyMovies.find(p,take.id,fields.review,{...fields,frame:127}),revision);
  const desk=()=>store.storyMovies.desk(p,revision);
  assert.deepEqual(desk(),{path:get.slice(base.length),version:take.version,frame:127});
  assert.deepEqual(build.playableFilm.sourceRenders,[]);
  assert.equal((await send(url,fields)).headers.get('location'),link);
  assert.ok((await (await send(get)).text()).includes(link));
  assert.equal(made.length,3);
  const second=await send(url,{...fields,frame:'126'});
  assert.equal(second.status,303);
  assert.notEqual(second.headers.get('location'),link);
  assert.equal(made.length,6);
  const portable=await (await send(link+'/export?format=html')).text();
  assert.ok(portable.includes(take.scene.reminder));
  for(const secret of [id,take.id,version,fields.review,'Private chapter only','Private cut approval','Private scene notes','Turn the lock'])
    assert.ok(!portable.includes(secret));
  await webBuilds.verify(build);
  const paths=await filmOutcomes(build,webBuilds);
  assert.deepEqual([...paths.keys()],['s1-s2','s1-s3','s1-s3-wait']);
  assert.equal(paths.get('s1-s3-wait').to.sha256,paths.get('s1-s3').to.sha256);
  const pinned=join(ctx.root,version),original=await readFile(pinned);
  await writeFile(pinned,Buffer.alloc(original.length,97));
  assert.equal((await send(url,{...fields,frame:'1'})).status,409);
  assert.equal(made.length,6);
  await writeFile(pinned,original);
  const plotted={...fields,spots:'m42-21-74-62'};
  const marked=await send(url,plotted);
  assert.equal(marked.status,303);
  const madePath=marked.headers.get('location');
  assert.notEqual(madePath,link);
  const edited=madePath.split('/').at(-2);
  assert.equal(store.storyMovies.desk(p,edited).path,get.slice(base.length)+'&spots='+plotted.spots);
  assert.equal((await send(url,plotted)).headers.get('location'),madePath);
  assert.equal((await send(url,fields)).headers.get('location'),link);
  assert.equal(desk().path,get.slice(base.length));
  const zero=await send(url,{...fields,frame:'0'});
  assert.equal(zero.status,303);
  const player=zero.headers.get('location');
  assert.match(await (await send(player)).text(),/Return to frame 0/);
  assert.equal(store.storyMovies.desk(p,player.split('/').at(-2)).frame,0);
  assert.equal(desk().frame,127);
  invalidated=true;
  assert.equal((await send(url,{...fields,frame:'128'})).status,409);
  assert.equal(store.storyMovies.find(p,take.id,fields.review,{...fields,frame:128}),undefined);
  assert.deepEqual(desk(),{path:'/story-lab/'+take.id,version:take.version,changed:'take'});
  assert.equal((await send(url,fields)).status,409);
  await webBuilds.verify(build);
  assert.equal(lab.open(p,take.id).status,'source-changed');
});

test('private rehearsal endpoints reject extra work, never render on read and hold an interrupted approval',async t=>{
  const {p,q,id,reel,send,printer,withdraw,reels,root,dir}=await host(t);
  const post=reel+'/render';
  let calls=0;
  printer.ready=true;
  printer.chapter=async({job,save})=>{
    calls++;
    const path=join(dir,'source.mp4');
    await writeFile(path,Buffer.alloc(2000));
    withdraw();
    return save({path,filename:'reel.mp4'},receipt(job));
  };
  assert.equal((await send(reel,undefined,false)).status,303);
  assert.equal((await send(reel.replace(p,q))).status,404);
  assert.equal((await send(reel+'?print='+uuid())).status,404);
  assert.equal((await send(reel+'?extra=1')).status,400);
  assert.equal((await send(reel+'/progress')).status,200);
  const page=await (await send(reel)).text();
  assert.match(page,/Written card/);
  assert.doesNotMatch(page,/Private chapter only|Turn the lock/);
  const file=await send(reel+'/cues');
  assert.match(file.headers.get('content-type'),/text\/vtt/);
  const vtt=await file.text();
  assert.match(vtt,/00:00:05\.000 --> 00:00:06\.500/);
  assert.doesNotMatch(vtt,/Private chapter only|lock/);
  assert.equal((await send(post)).status,405);
  assert.equal((await send(post,cards,false)).status,401);
  assert.equal((await send(post,cards,true,'https://not-here.invalid')).status,403);
  assert.equal((await send(post,{...cards,shot:'untrusted'})).status,400);
  assert.equal((await send(post,{...cards,still2:uuid()})).status,409);
  assert.equal((await send(reel+'/place',{version:uuid()})).status,409);
  assert.equal(calls,0);
  assert.equal((await send(post,cards)).status,409);
  assert.equal(calls,1);
  assert.equal((await send(post,cards)).status,409);
  assert.equal(calls,1);
  assert.equal(reels.history(p,id).length,0);
  assert.doesNotMatch(await (await send(reel)).text(),/data-print-film/);
  assert.deepEqual(await readdir(root).catch(err=>err.code==='ENOENT'?[]:Promise.reject(err)),[]);
});

test('keep through F127 on a phone, watch and skip offline, play both endings and restore the private cut',
  {skip:!live,timeout:165000},async t=>{
  const ctx=await host(t,{format:'portrait'});
  const {store,files,printer,p,id,v,origin,key,root,base,send,reel,reels,scratchRoot,source,dir,close,server,webBuilds}=ctx;
  const take=approved(ctx),movies=store.storyMovies;
  assert.equal((await send(reel+'/render',cards)).status,303);
  const [print]=reels.history(p,id);
  const cut={board:id,version:print.versionId,review:take.reviews[0].id,frame:127};
  const paired=()=>movies.history(p,take.id,cut.review,cut);
  const original=await readFile(join(root,cut.version));
  for(const frame of [0,155]){
    const opening=movies.opening(p,take.id,cut.review,{...cut,frame});
    await printer.opening({opening,libraryFiles:files,key:'edge',total:92,check:()=>{},
      async save({path},report){
        assert.equal(report.frames,frame+1);
        await probe(path,{format:'portrait',frames:frame+1});
        if(frame===155)assert.deepEqual(await readFile(path),original);
      }});
  }
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const phone={viewport:{width:375,height:812},hasTouch:true,isMobile:true,reducedMotion:'reduce'};
  const ui=await browser.newPage(phone),failures=[];
  ui.context().on('page',page=>page.on('pageerror',err=>failures.push(err.message)));
  ui.on('pageerror',err=>failures.push(err.message));
  ui.context().on('request',r=>{if(!r.url().startsWith(origin+'/'))failures.push('External URL')});
  ui.context().setDefaultTimeout(12000);
  const el=selector=>ui.locator(selector);
  const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  await ui.goto(origin+base+'/manuscript/'+v.id+'/compare?board='+id+'&take='+take.id);
  await el('[data-view=watch]').tap();
  await ui.waitForFunction(()=>document.querySelector('video').readyState>=1);
  await el('[data-toggle-print]').tap();
  await el('[data-cut="2"]').tap();
  await el('[data-scrub]').focus();
  for(let i=0;i<7;i++)await ui.keyboard.press('ArrowRight');
  await el('[data-try-cut]').tap();
  const offer=el('[data-cut-options] [type=submit]');
  assert.equal(await offer.isVisible(),false);
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  const loaded=ui.context().waitForEvent('page');
  await offer.tap();
  const preview=await loaded;
  await preview.waitForLoadState();
  assert.equal(new URL(preview.url()).searchParams.get('frame'),'127');
  const lastPicture=()=>preview.waitForFunction(()=>{
    const video=document.querySelector('video');
    return video.readyState>=2&&video.paused&&!video.seeking&&Math.floor(video.currentTime*24)===127;
  });
  await lastPicture();
  assert.ok(await fits(preview));
  const before=new URL(preview.url());
  await preview.getByRole('link',{name:'← Compare'}).tap();
  const compare=preview.locator('[data-open-cut]');
  await compare.waitFor();
  assert.equal(new URL(preview.url()).searchParams.get('print'),before.searchParams.get('version'));
  assert.equal(new URL(preview.url()).searchParams.get('review'),before.searchParams.get('review'));
  await preview.waitForFunction(()=>{
    const video=document.querySelector('video');
    return video.readyState>=2&&video.paused&&!video.seeking&&Math.floor(video.currentTime*24)===127;
  },null,{timeout:5000});
  assert.equal(await compare.getAttribute('href'),before.href.slice(origin.length));
  assert.ok(await fits(preview));
  await preview.waitForFunction(()=>{
    const film=document.querySelector('[data-print-screen] video').getBoundingClientRect();
    const guide=document.querySelector('.gb-coach').getBoundingClientRect();
    return film.right<=guide.left||film.left>=guide.right||film.bottom<=guide.top||film.top>=guide.bottom;
  },null,{timeout:2500});
  await compare.tap();
  await preview.waitForURL(before.href);
  await lastPicture();
  await preview.setViewportSize({width:1280,height:812});
  const action=await preview.locator('[data-make-movie]').boundingBox();
  assert.ok(action&&action.y+action.height<=812);
  await preview.setViewportSize(phone.viewport);
  assert.match(await preview.locator('[data-chapter-cut] h2').first().innerText(),/Shot 3.*F127.*\+7/);
  assert.equal(await preview.evaluate(()=>window.opener===null),true);
  const movie=preview.locator('video');
  const held=preview.locator('[data-timing="127"]'),trial=preview.locator('[data-timing="121"]');
  assert.equal(await held.getAttribute('aria-pressed'),'true');
  assert.equal(await preview.locator('[data-timing-label="127"]').isVisible(),true);
  assert.equal(await preview.locator('[data-timing-label="121"]').isVisible(),false);
  assert.match(await trial.innerText(),/0\.25 s earlier/);
  await movie.evaluate(v=>{
    const play=v.play;
    v.starts=[];
    v.play=function(){v.starts.push(v.currentTime*24);return play.call(v)};
  });
  await preview.locator('[data-both]').tap();
  await preview.waitForFunction(()=>{
    const v=document.querySelector('video');
    return v.starts.length===2&&v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===121;
  },null,{timeout:10000});
  assert.deepEqual(await movie.evaluate(v=>v.starts.map(Math.round)),[74,74]);
  assert.equal(await trial.getAttribute('aria-pressed'),'true');
  const check=selector=>preview.locator(selector);
  const branch=side=>check('[data-cut-outcome="'+side+'"]');
  assert.equal(await check('[data-arrival=watch]').innerText(),take.scene.line);
  assert.equal(await check('[data-cut-outcome]:visible').count(),0);
  await check('[data-cut-path=skip]').tap();
  assert.equal(await check('[data-arrival=skip]').innerText(),take.scene.reminder);
  assert.equal(await check('[data-arrival=watch]').isVisible(),false);
  assert.equal(await check('[data-cut-clue]').innerText(),take.scene.clue);
  await check('[data-choose-cut=left]').tap();
  assert.equal(await check('[data-result-kind]').innerText().then(v=>v.toLowerCase()),'you chose · a');
  assert.equal(await branch('left').locator('p').first().innerText(),take.scene.leftReply);
  assert.equal(await branch('left').locator('details p').isVisible(),false);
  await branch('left').locator('summary').tap();
  assert.equal(await branch('left').locator('details p').innerText(),take.scene.leftLater);
  await check('[data-cut-path=watch]').tap();
  assert.equal(await branch('left').isVisible(),false);
  assert.equal(await check('[data-arrival=watch]').innerText(),take.scene.line);
  await check('[data-run-clock]').tap();
  await preview.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    try{document.dispatchEvent(new Event('visibilitychange'))}finally{delete document.hidden}
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await check('[data-clock-left]').innerText(),'');
  assert.equal(await check('[data-cut-outcome]:visible').count(),0);
  await check('[data-run-clock]').tap();
  await check('[data-choose-cut=left]').tap();
  assert.equal(await check('[data-clock-left]').innerText(),'');
  assert.equal(await branch('left').locator('details p').isVisible(),false);
  await check('[data-run-clock]').tap();
  await branch('right').waitFor({timeout:8500});
  assert.match(await check('[data-result-kind]').innerText(),/timer ran out · b/iu);
  await branch('right').locator('summary').tap();
  assert.equal(await branch('right').locator('details p').innerText(),take.scene.rightLater);
  assert.ok(await fits(preview));
  assert.equal(await preview.locator('[data-timing-label="121"]').isVisible(),true);
  assert.equal(await preview.locator('[data-timing-label="127"]').isVisible(),false);
  assert.equal(await preview.locator('[data-make-movie]').isVisible(),false);
  assert.equal(await preview.locator('[data-ask-cut]').isVisible(),false);
  assert.equal(await preview.locator('[data-print-movie] input[name=frame]').inputValue(),'127');
  assert.equal(await preview.locator('[data-print-movie]').evaluate(form=>
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))),false);
  const alt=new URL(before);
  alt.searchParams.set('frame','121');
  const review=preview.locator('[data-review-trial]');
  assert.equal(await review.getAttribute('href'),alt.href.slice(origin.length));
  assert.equal(preview.url(),before.href);
  assert.ok(await fits(preview));
  await review.tap();
  await preview.waitForURL(alt.href);
  assert.equal(await preview.locator('[data-print-movie] input[name=frame]').inputValue(),'121');
  assert.match(await preview.locator('[data-ask-cut]').getAttribute('href'),/\.121$/);
  await preview.goBack();
  await preview.waitForURL(before.href);
  await lastPicture();
  assert.equal(await held.getAttribute('aria-pressed'),'true');
  assert.equal(await preview.locator('[data-opening-sound]').count(),0);
  await preview.locator('[data-both]').tap();
  await preview.getByText(/First stop · F127/).waitFor();
  await preview.locator('[data-both]').tap();
  await preview.waitForTimeout(1200);
  await lastPicture();
  assert.equal(await preview.locator('[data-both]').innerText(),'Replay both');
  await movie.evaluate(v=>{v.play=()=>Promise.reject(new Error('Playback refused'))});
  await preview.locator('[data-see-opening]').tap();
  await preview.getByText(/could not play/iu).waitFor({timeout:3000});
  await lastPicture();
  await movie.evaluate(v=>{delete v.play});
  await preview.locator('[data-see-opening]').tap();
  await preview.waitForFunction(()=>!document.querySelector('video').paused);
  await lastPicture();
  assert.equal(paired().length,0);
  await preview.locator('[data-make-movie]').tap();
  await preview.waitForURL('**/revisions/*/play',{timeout:90000});
  const [row]=paired();
  assert.equal(row.frame,127);
  assert.equal(preview.url(),origin+base+'/revisions/'+row.id+'/play');
  assert.equal(store.catalog().length,0);
  const {build}=store.revisionWebBuild(p,row.id);
  await webBuilds.verify(build);
  const paths=await filmOutcomes(build,webBuilds);
  assert.deepEqual([...paths.keys()],['s1-s2','s1-s3','s1-s3-wait']);
  const video=build.files.filter(f=>f.path.endsWith('.mp4')).map(f=>join(source,'web-builds',build.id,f.path));
  const lengths=[];
  for(const path of video){
    const info=await inspectMedia(path,{formatWhitelist:'mov'});
    const count=info.streams[0].frameCount;
    lengths.push(count);
    if(count===128)await probe(path,{format:'portrait',frames:128});
  }
  assert.deepEqual(lengths.sort((a,b)=>a-b),[46,46,128]);
  assert.deepEqual(await readFile(join(root,cut.version)),original);
  const link=await preview.getByRole('link',{name:'Download offline movie'}).getAttribute('href');
  const exported=await send(link),file=join(dir,'cut.html');
  assert.equal(exported.status,200);
  await writeFile(file,Buffer.from(await exported.arrayBuffer()));
  await preview.close();
  await el('[data-back-cut]').tap();
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  await ui.close();
  const offline=await browser.newPage({...phone,viewport:{width:320,height:812},offline:true});
  offline.setDefaultTimeout(14000);
  const url=pathToFileURL(file).href;
  offline.on('pageerror',err=>failures.push(err.message));
  offline.on('request',r=>{if(r.url()!==url&&!r.url().startsWith('blob:'))failures.push('Network request')});
  await offline.goto(url);
  const field=s=>offline.locator(s);
  const button=name=>offline.getByRole('button',{name,exact:true});
  await field('#untimed').check();
  await field('#start-film').tap();
  // The offline player preloads metadata only. Let the first picture
  // arrive before pausing or the browser may defer decoding until Play.
  await offline.waitForFunction(()=>{
    const v=document.querySelector('video');
    if(v.readyState<2||v.paused)return false;
    v.pause();
    return true;
  });
  const bounds=await field('video').boundingBox();
  assert.ok(bounds.height>bounds.width*1.4&&bounds.height<=812*.61);
  assert.equal(await field('#picture-text').isVisible(),false);
  await field('#skip-opening').tap();
  await field('#decision:visible').waitFor();
  assert.equal(await field('#picture-text p').innerText(),take.scene.reminder);
  assert.equal(await field('#picture-text strong').innerText(),take.scene.clue);
  assert.ok(await fits(offline));
  await button(take.scene.left).tap();
  await button('Start over').waitFor();
  const ending=await field('video').boundingBox();
  assert.ok(ending.width>ending.height*1.65);
  assert.equal(await field('#picture-text p').innerText(),take.scene.leftLater);
  await field('#untimed').uncheck();
  await button('Start over').tap();
  await field('#choice-timer:visible').waitFor();
  assert.equal(await field('#picture-text p').innerText(),take.scene.line);
  assert.equal(await field('#picture-text strong').innerText(),take.scene.clue);
  await button('Start over').waitFor();
  assert.equal(await field('#picture-text p').innerText(),take.scene.rightLater);
  await offline.close();
  assert.deepEqual(failures,[]);
  const stop=once(server,'close');
  server.close();server.closeAllConnections();await stop;
  close();
  const archive=join(dir,'archive'),target=join(dir,'relocated');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const other=openStudio(join(target,'studio.sqlite'));
  try{
    assert.equal(other.storyMovies.find(p,take.id,cut.review,cut),row.id);
    const restored=other.revisionWebBuild(p,row.id).build;
    assert.deepEqual(restored.playableFilm.chapterCut,build.playableFilm.chapterCut);
    const from=other.storyMovies.desk(p,row.id);
    assert.equal(from.frame,127);
    assert.equal(from.path,'/story-lab/'+take.id+'/cut?'+new URLSearchParams({
      board:cut.board,version:cut.version,review:cut.review,frame:'127'}));
    await createWebBuilds({storageDirectory:join(target,'web-builds')}).verify(restored);
    assert.deepEqual(await readFile(join(target,'library',cut.version)),original);
  }finally{other.close()}
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('camera intake needs the current private board and keeps a single project pin for each prepared take',
  {skip:!live,timeout:75000},async t=>{
  const {dir,store,p,q,id,withdraw,origin,reel,key,root,reels,scratchRoot}=await host(t);
  const path=join(dir,'private-family-name.mov');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c=purple:s=90x160:r=30:d=1',
    '-f','lavfi','-i','anoisesrc=color=pink:r=48000:seed=55:d=1','-metadata','title=Not in my copy',
    '-c:v','libx264','-threads','1','-c:a','aac','-n',path],{windowsHide:true,timeout:20000});
  const bytes=await readFile(path);
  const cookie=(await fetch(origin+'/studio/sign-in',{method:'POST',headers:{Origin:origin},redirect:'manual',
    body:new URLSearchParams({key})})).headers.get('set-cookie').split(';')[0];
  const endpoint=origin+reel+'/take';
  const submit=async({name='private-family-name.mov',body=bytes,auth=true,from=origin,extra,title='Porch',url=endpoint}={})=>{
    const form=new FormData();
    form.set('media',new Blob([body]),name);
    form.set('title',title);
    if(extra)form.append(extra,'extra');
    return fetch(url,{method:'POST',redirect:'manual',headers:{cookie:auth?cookie:'',Origin:from,Accept:'application/json'},body:form});
  };
  assert.equal((await submit({auth:false})).status,401);
  assert.equal((await submit({from:'https://unrelated.invalid'})).status,403);
  assert.equal((await fetch(endpoint,{headers:{cookie}})).status,405);
  assert.equal((await submit({url:endpoint.replace(p,q)})).status,404);
  assert.equal((await submit({url:endpoint+'?board=other'})).status,400);
  for(const bad of [{name:'x.txt'},{name:'x.png'},{body:Buffer.of(0,1,2)},{body:Buffer.alloc(0)},
    {extra:'title'},{extra:'source'},{extra:'project'},{title:'x'.repeat(121)},{name:'../other.mov'}]){
    const res=await submit(bad);
    assert.equal(res.status,400,'Invalid upload '+Object.keys(bad).join(','));
    assert.doesNotMatch(await res.text(),/private-family-name|Not in my copy/);
  }
  assert.equal(store.library.videoSources(p).length,0);
  const result=await submit();
  assert.equal(result.status,200,(await result.clone().text()).slice(-300));
  const data=await result.json();
  assert.equal(data.kind,'video');
  assert.equal(data.title,'Porch');
  assert.equal(data.frames,24);
  assert.equal(data.audio,true);
  assert.equal(data.reused,false);
  assert.doesNotMatch(JSON.stringify(data),/private-family-name|Not in my copy|\\.mov|sha256/);
  const dup=await submit({title:'Another name'});
  const row=await dup.json();
  assert.deepEqual(row,{...data,reused:true});
  const [file]=store.library.videoSources(p);
  assert.equal(file.version_id,data.id);
  assert.equal(file.asset_id,data.assetId);
  assert.equal(file.filename,'camera.mp4');
  assert.equal(store.library.videoSources(q).length,0);
  assert.equal(store.library.videoSources(p).length,1);
  const info=await inspectMedia(join(root,data.id));
  assert.equal(info.streams[0].codec,'h264');
  assert.equal(info.streams[0].height,160);
  assert.equal(info.streams[0].width,90);
  assert.equal(info.streams[0].frameRate,'24/1');
  assert.equal(info.streams[1].sampleRate,48000);
  assert.equal((await readFile(join(root,data.id))).includes('Not in my copy'),false);
  assert.deepEqual(await readdir(root),[data.id]);
  assert.equal(reels.history(p,id).length,0);
  assert.equal(store.catalog().length,0);
  withdraw();
  assert.equal((await submit()).status,409);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(await readdir(root),[data.id]);
});

test('filming a game on a phone replaces only one draft shot and survives replay and restart',
  {skip:!live,timeout:110000},async t=>{
  const ctx=await host(t,{lengths:[12,6,12]});
  const {store,p,id,origin,reel,key,dir,root,reels,scratchRoot,printer,source,close}=ctx;
  const take=approved(ctx);
  const path=join(dir,'clip.mp4');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c=blue:size=160x90:rate=24:d=2',
    '-f','lavfi','-i','anullsrc=r=48000:cl=mono:d=2','-c:v','libx264','-threads','1','-c:a','aac','-n',path],
    {windowsHide:true,timeout:20000});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
  ui.setDefaultTimeout(12000);
  const failures=[],requests=[];
  ui.on('pageerror',err=>failures.push(err.message));
  ui.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push('Outside Studio');
    if(r.url().endsWith('/camera'))requests.push(r.postData());
  });
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+reel);
  const el=s=>ui.locator(s),camera=el('[data-reel-camera]'),open=el('[data-camera-drawer] summary');
  const first=el('[name=still1]'),second=el('[name=still2]'),third=el('[name=still3]');
  await ui.getByText('Add from this device',{exact:true}).tap();
  await el('[data-reel-import] input[type=file]').setInputFiles(path);
  await el('[data-reel-import] button[type=submit]').tap();
  await ui.waitForFunction(()=>document.querySelector('[name=still1]').value.startsWith('clip:'));
  const clip=await first.inputValue();
  await el('[name=from1]').fill('4');
  await el('[name=sound1]').check();
  await third.selectOption(clip);
  await el('[name=from3]').fill('21');
  assert.equal(await camera.locator('canvas').count(),0);
  await el('.gb-coach').tap();
  await el('.gb-tutor select').first().selectOption({label:'Film a game scene'});
  await ui.getByRole('button',{name:'Show me where'}).tap();
  assert.ok(await camera.locator('[name=take]').evaluate(b=>b===document.activeElement));
  const counter=el('[data-counter]');
  await counter.waitFor({timeout:20000});
  assert.match(await counter.innerText(),/Game F0.*Film F0/);
  await camera.locator('[name=shot]').selectOption('2');
  assert.match(await el('[data-board-cue]').innerText(),/band of light/);
  await el('[data-before-control]').tap();
  assert.equal(await camera.locator('[name=from]').inputValue(),'20');
  await el('[data-bookend=last]').tap();
  assert.match(await counter.innerText(),/Game F25.*Film F17/);
  await el('[data-bookend=first]').tap();
  assert.match(await counter.innerText(),/Game F20.*Film F12/);
  await el('[data-find-frame]').press('ArrowRight');
  assert.equal(await camera.locator('[name=from]').inputValue(),'21');
  assert.ok(await el('[data-control-warning]').isVisible());
  await el('[data-run-shot]').tap();
  await el('[data-bookend=last][aria-pressed=true]').waitFor();
  assert.match(await counter.innerText(),/Game F26.*Film F17/);
  assert.equal(await camera.locator('[name=from]').inputValue(),'21');
  assert.equal(await second.inputValue(),'card');
  assert.equal(store.library.videoSources(p).length,1);
  assert.equal(requests.length,0);
  await camera.getByText('Choice',{exact:true}).tap();
  assert.match(await el('#camera-span').textContent(),/^F26–31 of 72 · 6 frames · Film route B/);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  const from=camera.locator('[name=from]'),film=camera.locator('[type=submit]');
  await from.fill('67');
  assert.ok(await film.isDisabled());
  assert.ok(await counter.isHidden());
  await from.fill('26');
  await counter.waitFor();
  assert.match(await counter.innerText(),/Game F26.*Film F12/);
  await open.tap();
  await camera.locator('canvas').waitFor({state:'detached'});
  await open.tap();
  await counter.waitFor();
  assert.match(await counter.innerText(),/Game F26.*Film F12/);
  const original=printer.print;
  let resume;
  const pending=new Promise(resolve=>{resume=resolve});
  printer.print=async job=>{await pending;job.check();throw Error('Unexpected render after stop')};
  let entered;
  const closed=new Promise(resolve=>{
    const observe=(request,response)=>{
      if(!request.url.endsWith('/camera'))return;
      ctx.server.off('request',observe);
      response.once('close',resolve);
      entered();
    };
    ctx.server.on('request',observe);
  });
  const receiving=new Promise(resolve=>{entered=resolve});
  await film.tap();
  await receiving;
  await camera.locator('[data-stop-camera]').tap();
  await ui.waitForFunction(()=>document.querySelector('[data-reel-camera] [role=status]').textContent.includes('Stopped'));
  await closed;
  resume();
  printer.print=original;
  assert.equal(await second.inputValue(),'card');
  assert.equal(store.library.videoSources(p).length,1);
  await film.tap();
  await ui.waitForFunction(()=>document.querySelector('[name=still2]').value.startsWith('clip:'),undefined,{timeout:55000});
  await camera.locator('canvas').waitFor({state:'detached'});
  const version=(await second.inputValue()).slice(5);
  assert.equal(await el('[name=from2]').inputValue(),'0');
  assert.equal(await el('[name=sound2]').isVisible(),false);
  assert.ok(await el('[name=sound2]').isDisabled());
  assert.deepEqual(await Promise.all([first.inputValue(),third.inputValue(),el('[name=from1]').inputValue(),
    el('[name=from3]').inputValue(),el('[name=sound1]').isChecked()]),[clip,clip,'4','21',true]);
  const rgb=await probe(join(root,version),{frames:6,format:'landscape'});
  assert.ok(new Set(rgb).size>45);
  assert.notDeepEqual(rgb.subarray(0,32*18*3),rgb.subarray(-32*18*3));
  await open.tap();
  await film.tap();
  await el('[data-picture]').nth(1).getByText('Reused in Library.',{exact:false}).waitFor();
  assert.equal(store.library.videoSources(p).length,2);
  assert.deepEqual(reels.history(p,id),[]);
  assert.ok(requests.length>=2&&requests.every(s=>new URLSearchParams(s).get('review')===take.reviews[0].id));
  await el('[data-print-film] button[type=submit]').tap();
  await el('[data-film-output] video').waitFor({timeout:35000});
  const [filmRow]=reels.history(p,id);
  assert.deepEqual(filmRow.choices.map(c=>[c.clip,c.from,c.sound]),
    [[clip.slice(5),4,true],[version,0,false],[clip.slice(5),21,false]]);
  assert.ok(await el('[name=sound2]').isDisabled());
  assert.equal(await el('[name=sound2]').isVisible(),false);
  let views=0;
  ui.on('request',req=>{if(req.url().endsWith('/view'))views++});
  await ui.route('**/story-lab/room.mjs',route=>route.abort());
  await ui.reload();
  await open.tap();
  await camera.getByText(/3D preview unavailable/u).waitFor();
  assert.ok(await film.isEnabled());
  assert.equal(await second.inputValue(),'clip:'+version);
  await from.fill('11');
  await from.fill('15');
  await film.tap();
  await ui.waitForFunction(previous=>document.querySelector('[name=still1]').value!==previous,clip,{timeout:45000});
  assert.equal(views,1);
  assert.equal(await second.inputValue(),'clip:'+version);
  assert.equal(store.library.videoSources(p).length,4); // Device file, two camera shots and the rehearsal.
  assert.equal(store.reelCamera.clips(p).size,2);
  assert.equal(reels.history(p,id).length,1);
  assert.deepEqual(failures,[]);
  assert.deepEqual(await readdir(scratchRoot),[]);
  await ui.close();
  close();
  const archive=join(dir,'snapshot'),target=join(dir,'relocated');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    const job=reopened.reelCamera.plan(p,id,{...cameraRequest(take),shot:'2'});
    assert.equal(reopened.reelCamera.find(p,job).versionId,version);
    assert.deepEqual(await readFile(join(target,'library',version)),await readFile(join(root,version)));
    assert.equal(reopened.chapterReels.get(p,id,filmRow.versionId).choices[1].clip,version);
  }finally{reopened.close()}
});

test('a phone adds a clip and a still to the chosen shots without losing a trim or exposing the local filename',
  {skip:!live,timeout:90000},async t=>{
  const {dir,store,p,id,origin,reel,key,root,reels,scratchRoot}=await host(t,{lengths:[6,6,6]});
  const path=join(dir,'private-original.mp4'),still=join(dir,'unshared-image.png');
  for(const [source,where,codec] of [['color=c=blue:size=160x90:rate=24:d=1',path,['-c:v','libx264']],
    ['color=c=lime:size=160x90',still,['-frames:v','1']]]){
    await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i',source,...codec,'-threads','1','-n',where],
      {windowsHide:true,timeout:20000});
  }
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(9000);
  const el=s=>ui.locator(s),failures=[],requests=[];
  ui.on('pageerror',err=>failures.push(err.message));
  ui.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push('External URL');
    if(r.url().endsWith('/take'))requests.push(r);
  });
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+reel);
  const shots=el('[data-picture]');
  const intake=el('[data-reel-import]');
  const add=async(i,file,title,wait=true)=>{
    if(!await intake.isVisible())await ui.getByText('Add from this device',{exact:true}).tap();
    await intake.locator('select').selectOption(String(i));
    await intake.locator('input[type=file]').setInputFiles(file);
    await intake.locator('[name=title]').fill(title);
    await intake.locator('button[type=submit]').tap();
    if(wait)await ui.waitForFunction(n=>document.querySelectorAll('[data-picture] select')[n-1].value!=='card',i);
  };
  await add(1,path,'Boat');
  const first=shots.first(),two=shots.nth(1),three=shots.last();
  const value=await first.locator('select').inputValue();
  assert.match(value,/^clip:/);
  assert.equal(await first.locator('[type=checkbox]').isChecked(),false);
  assert.equal(await two.locator('select').inputValue(),'card');
  await first.locator('[type=number]').fill('8');
  await add(2,{name:'wrong.png',mimeType:'image/png',buffer:Buffer.of(3,4,5)},'Wrong',false);
  await intake.getByText(/could not read/i).waitFor();
  assert.equal(await two.locator('select').inputValue(),'card');
  await add(2,still,'Jetty');
  await two.locator('img').waitFor();
  await add(3,path,'Already added');
  assert.equal(await first.locator('select').evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
  assert.equal(await first.locator('[type=number]').inputValue(),'8');
  assert.equal(await three.locator('select').inputValue(),value);
  assert.equal(await three.locator('[type=number]').inputValue(),'0');
  assert.equal(await three.locator('[type=checkbox]').isChecked(),false);
  assert.equal(await three.locator('option[data-clip]').count(),1);
  assert.equal(requests.length,4);
  for(const request of requests)assert.doesNotMatch(request.postDataBuffer()?.toString('latin1')??'',/private-original|unshared-image/);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.equal(store.library.videoSources(p).length,1);
  assert.equal(store.motion.images(p).length,1);
  assert.equal((await readdir(root)).length,2);
  await ui.getByRole('button',{name:'Make rehearsal MP4'}).tap();
  await el('[data-film-output]').waitFor({timeout:45000});
  const [row]=reels.history(p,id);
  const clip=value.slice(5);
  assert.deepEqual(row.choices,[part(clip,8),store.motion.images(p)[0].id,part(clip)]);
  const rgb=await probe(join(root,row.versionId),{frames:18,format:'landscape'});
  const color=n=>rgb.subarray(n*32*18*3,n*32*18*3+3);
  assert.ok(color(0)[2]>210&&color(5)[2]>210&&color(6)[1]>210&&color(12)[2]>210);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.doesNotMatch(await ui.content(),/private-original|unshared-image/);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(failures,[]);
});

test('portrait WebM takes normalize to 24 fps, reject absent sound and preserve every one-frame cut',
  {skip:!live,timeout:50000},async t=>{
  const {store,files,dir,p,send,reel,reels,id,root,scratchRoot}=await host(t,{format:'portrait',lengths:[1,1,1]});
  const path=join(dir,'camera.webm');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i',
    'color=c=yellow:s=90x160:r=30:d=1,drawbox=color=blue:t=fill:enable=gte(t\\,0.5)',
    '-an','-c:v','libvpx-vp9','-threads','1','-n',path],{windowsHide:true,timeout:20000});
  const [{versionId:clip}]=await files.retainGeneratedFiles([{path,filename:'camera.webm'}],
    rows=>rows.map(f=>({versionId:clipSource(store,p,f)})));
  const value='clip:'+clip;
  const fields={still1:value,still2:value,still3:value,from1:'0',from2:'12',from3:'0'};
  assert.equal((await send(reel+'/render',{...fields,sound2:'on'})).status,409);
  assert.equal((await send(reel+'/render',{...fields,from1:'24'})).status,409);
  assert.equal(reels.history(p,id).length,0);
  const rendered=await send(reel+'/render',fields);
  assert.equal(rendered.status,303,(await rendered.text()).slice(-420));
  const film=reels.history(p,id)[0];
  assert.equal(film.report.runtime,'FFmpeg');
  const frames=await probe(join(root,film.versionId),{frames:3,format:'portrait'});
  const at=n=>[...frames.subarray(n*32*18*3,n*32*18*3+3)];
  assert.ok(at(0)[0]>220&&at(1)[2]>220&&at(2)[0]>220,JSON.stringify([at(0),at(1),at(2)]));
  const stillPath=join(dir,'study.png');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c=lime:s=90x160',
    '-frames:v','1','-threads','1','-n',stillPath],{windowsHide:true,timeout:20000});
  const [{versionId:image}]=await files.retainGeneratedFiles([{path:stillPath,filename:'study.png'}],
    rows=>rows.map(f=>({versionId:clipSource(store,p,f)})));
  const mixed=await send(reel+'/render',{still1:value,still2:image,still3:value,from3:'12'});
  assert.equal(mixed.status,303,(await mixed.text()).slice(-420));
  const again=reels.history(p,id)[0];
  assert.deepEqual(again.choices,[part(clip),image,part(clip,12)]);
  const rgb=await probe(join(root,again.versionId),{frames:3,format:'portrait'});
  const colors=[0,1,2].map(n=>[...rgb.subarray(n*32*18*3,n*32*18*3+3)]);
  assert.ok(colors[0][0]>220&&colors[1][1]>220&&colors[2][2]>220,JSON.stringify(colors));
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('the held and comparison pictures match decoded pixels even when a 24 fps boundary rounds down',
  {skip:!live,timeout:90000},async t=>{
  const ctx=await host(t,{lengths:[49,72,35]});
  const {files,dir,store,p,reel,root,send,origin,key,reels,id,base}=ctx;
  // Consecutive frames differ in brightness. A rounded currentTime can
  // look correct within a microsecond but still show the preceding frame.
  const path=join(dir,'ramp.mp4');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i',
    "nullsrc=size=160x90:rate=24,geq=lum='32+mod(N,4)*60':cb=128:cr=128",
    '-frames:v','156','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','9','-threads','1','-n',path],
    {windowsHide:true,timeout:20000});
  const [{versionId:clip}]=await files.retainGeneratedFiles([{path,filename:'ramp.mp4'}],
    rows=>rows.map(f=>({versionId:clipSource(store,p,f)})));
  const fields={still1:'clip:'+clip,from1:'0',still2:'clip:'+clip,from2:'49',still3:'clip:'+clip,from3:'121'};
  const response=await send(reel+'/render',fields);
  assert.equal(response.status,303,(await response.text()).slice(-280));
  const [{versionId}]=reels.history(p,id);
  const decoded=await probe(join(root,versionId),{frames:156,format:'landscape'});
  const pixels=Array.from({length:156},(_,i)=>decoded[i*32*18*3]);
  for(let i=1;i<pixels.length;i++)assert.ok(Math.abs(pixels[i]-pixels[i-1])>40);
  const take=approved(ctx);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage();
  ui.setDefaultTimeout(12000);
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  const cut=base+'/story-lab/'+take.id+'/cut?board='+id+'&version='+versionId+'&review='+take.reviews[0].id+'&frame=127';
  await ui.goto(origin+cut);
  const picture=async(selector,n)=>{
    await ui.waitForFunction(([selector,n])=>{
      const v=document.querySelector(selector);
      return v.readyState>=2&&!v.seeking&&v.paused&&Math.floor(v.currentTime*24)===n;
    },[selector,n]);
    const sample=await ui.locator(selector).evaluate(v=>{
      const c=document.createElement('canvas');
      c.width=c.height=1;
      const context=c.getContext('2d');
      context.drawImage(v,0,0,1,1);
      return context.getImageData(0,0,1,1).data[0];
    });
    assert.ok(Math.abs(sample-pixels[n])<18,JSON.stringify({n,sample,expected:pixels[n]}));
  };
  await picture('[data-chapter-cut] video',127);
  await ui.locator('[data-timing="121"]').click();
  await picture('[data-chapter-cut] video',121);
  await ui.locator('[data-timing="127"]').click();
  await ui.getByRole('link',{name:'← Compare'}).click();
  await picture('[data-print-screen] video',127);
  await ui.goto(origin+reel+'?print='+versionId+'#film');
  await ui.locator('[data-film-frame="121"]').click();
  await picture('[data-film-output] video',121);
});

test('on a phone a camera take supplies two exact ranges, one with production sound, around a written card',
  {skip:!live,timeout:120000},async t=>{
  const ctx=await host(t,{lengths:[12,6,12],runner:{localTextConfigured:true,validateTask(){}}});
  const {files,dir,store,p,reel,root,send,origin,key,reels,id,scratchRoot,base,v}=ctx;
  const path=join(dir,'camera.mp4');
  // The picture changes at source F12 and F24. A deterministic noise
  // track lets us check both mute and the chosen shot's audio boundaries.
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i',
    'color=c=red:size=160x90:rate=24:d=0.5[r];color=c=lime:size=160x90:rate=24:d=0.5[g];color=c=blue:size=160x90:rate=24:d=0.5[b];[r][g][b]concat=n=3:v=1:a=0',
    '-f','lavfi','-i','anoisesrc=color=pink:r=48000:seed=14:d=1.5','-c:v','libx264','-pix_fmt','yuv420p','-threads','2','-c:a','aac','-n',path],
    {windowsHide:true,timeout:30000});
  const [{versionId:clip}]=await files.retainGeneratedFiles([{path,filename:'do-not-copy-this-name.mp4'}],
    rows=>rows.map(f=>({versionId:clipSource(store,p,f)})));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(10000);
  const el=s=>ui.locator(s),failures=[];
  ui.on('pageerror',err=>failures.push(err.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))failures.push('Unexpected network access')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+reel);
  const shots=el('[data-picture]');
  const choose=async(i,from)=>{
    const panel=shots.nth(i);
    await panel.locator('select').selectOption('clip:'+clip);
    const player=panel.locator('video');
    await player.waitFor();
    assert.equal(await player.evaluate(v=>v.muted),true);
    assert.equal(await panel.locator('[type=checkbox]').isChecked(),false);
    await player.evaluate(async(v,start)=>{
      if(!v.readyState)await new Promise(done=>v.addEventListener('loadedmetadata',done,{once:true}));
      v.currentTime=start/24;
      await new Promise(done=>v.addEventListener('seeked',done,{once:true}));
    },from);
    await panel.getByRole('button',{name:'Start here'}).tap();
    assert.equal(await panel.locator('[type=number]').inputValue(),String(from));
    return panel;
  };
  const first=await choose(0,6);
  const third=await choose(2,24);
  await third.locator('[type=checkbox]').check();
  await third.locator('select').selectOption('card');
  assert.equal(await third.locator('video').isHidden(),true);
  assert.equal(await third.locator('[type=checkbox]').isChecked(),false);
  assert.equal(await third.locator('[type=number]').isDisabled(),true);
  await choose(2,24);
  await third.locator('[type=checkbox]').check();
  assert.equal(await first.locator('[type=checkbox]').isChecked(),false);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.equal(await shots.nth(1).locator('[type=number]').isDisabled(),true);
  const make=ui.getByRole('button',{name:'Make rehearsal MP4'});
  const spread=first.locator('[data-continuous]');
  const fill=spread.locator('button');
  const second=shots.nth(1);
  const offsets=()=>shots.locator('[type=number]').evaluateAll(nodes=>nodes.map(n=>n.value));
  await first.locator('[type=number]').fill('7');
  assert.ok(await fill.isHidden());
  assert.match(await spread.innerText(),/start at F0–F6/);
  await first.locator('[type=number]').fill('6');
  await first.locator('[type=number]').press('Tab');
  assert.match(await spread.innerText(),/Shot 2 F18–23.*Shot 3 F24–35/);
  await fill.tap();
  assert.deepEqual(await offsets(),['6','18','24']);
  assert.equal(await second.locator('select').inputValue(),'clip:'+clip);
  assert.equal(await third.locator('[type=checkbox]').isChecked(),false);
  assert.equal(await fill.innerText(),'Undo fill');
  assert.equal(reels.history(p,id).length,0);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await ui.waitForFunction(()=>[...document.querySelectorAll('[data-picture] video')]
    .every((v,i)=>v.readyState>1&&!v.seeking&&v.paused&&Math.floor(v.currentTime*24)===[6,18,24][i]));
  await fill.focus();
  await fill.press('Enter');
  assert.equal(await second.locator('select').inputValue(),'card');
  assert.equal(await third.locator('[type=checkbox]').isChecked(),true);
  assert.equal(await third.locator('[type=number]').inputValue(),'24');
  assert.ok(await fill.evaluate(node=>node===document.activeElement));
  await fill.tap();
  await third.locator('[type=number]').fill('22');
  assert.equal(await fill.innerText(),'Fill shots 2 and 3');
  await fill.tap();
  await fill.tap();
  assert.equal(await third.locator('[type=number]').inputValue(),'22');
  await second.locator('select').selectOption('card');
  await third.locator('[type=number]').fill('24');
  await third.locator('[type=checkbox]').check();
  await first.locator('[type=number]').fill('30');
  await make.tap();
  await el('[data-film-progress]').getByText(/cover the whole shot/i).waitFor();
  assert.equal(await first.locator('[type=number]').inputValue(),'30');
  assert.equal(await third.locator('[type=checkbox]').isChecked(),true);
  assert.equal(reels.history(p,id).length,0);
  await first.locator('[type=number]').fill('6');
  await first.getByRole('button',{name:'Play range'}).tap();
  await ui.waitForFunction(()=>{
    const video=document.querySelector('[data-picture] video');
    return video.paused&&Math.floor(video.currentTime*24+.0001)===17;
  });
  assert.equal(await first.locator('video').evaluate(v=>v.muted),true);
  await make.tap();
  await el('[data-film-output]').waitFor({timeout:60000});
  const [result]=reels.history(p,id);
  assert.deepEqual(result.choices,[part(clip,6),'card',part(clip,24,true)]);
  assert.match(await el('[data-film-output]').innerText(),/2 clips.*[Ss]ound/);
  assert.doesNotMatch(await el('[data-film-output]').innerText(),/Private chapter only|do-not-copy|Silent/);
  assert.equal(await first.locator('[type=number]').inputValue(),'6');
  assert.equal(await third.locator('[type=checkbox]').isChecked(),true);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  const output=join(root,result.versionId);
  const decode=async(file,args)=>(await run('ffmpeg',['-v','error','-nostdin','-threads','2','-i',file,...args,'pipe:1'],
    {windowsHide:true,timeout:30000,encoding:'buffer',maxBuffer:4000000})).stdout;
  const rgb=await decode(output,['-an','-vf','scale=1:1','-pix_fmt','rgb24','-threads','1','-f','rawvideo']);
  const at=f=>[...rgb.subarray(3*f,3*f+3)];
  assert.equal(rgb.length,90);
  assert.ok(at(0)[0]>220&&at(5)[0]>220&&at(6)[1]>220&&at(11)[1]>220,JSON.stringify([...rgb]));
  assert.ok(at(12).every(n=>n<125)&&at(17).every(n=>n<125));
  assert.ok(at(18)[2]>220&&at(29)[2]>220);
  const sound=['-vn','-ar','48000','-f','s16le'];
  const pcm=await decode(output,sound);
  const peak=(bytes,a,b)=>{
    let n=0;
    for(let i=a*4000;i<b*4000;i+=2)n=Math.max(n,Math.abs(bytes.readInt16LE(i)));
    return n;
  };
  assert.ok(peak(pcm,1,16)<10);
  assert.ok(peak(pcm,19,29)>500);
  const request={still1:'clip:'+clip,from1:'6',still2:'card',still3:'clip:'+clip,from3:'24',sound3:'on'};
  assert.equal((await send(reel+'/render',request)).headers.get('location'),reel+'?print='+result.versionId+'#film');
  const invalid=await send(reel+'/render',{...request,from3:'25'});
  assert.equal(invalid.status,409);
  assert.equal(reels.history(p,id).length,1);
  const take=approved(ctx);
  const compare=base+'/manuscript/'+v.id+'/compare?board='+id+'&take='+take.id+'&frame=21&print='+result.versionId;
  await ui.goto(origin+compare);
  assert.match(await el('[data-board-screen]').innerText(),/sound/i);
  assert.doesNotMatch(await el('[data-board-screen]').innerText(),/Silent/);
  await el('[data-open-cut]').tap();
  await el('[data-chapter-cut]').waitFor();
  assert.match(await el('[data-chapter-cut]').innerText(),/sound/i);
  const toggle=el('[data-opening-sound]');
  await toggle.waitFor({timeout:3000});
  assert.equal(await toggle.getAttribute('aria-pressed'),'false');
  const player=el('[data-chapter-cut] video');
  assert.equal(await player.evaluate(v=>v.muted),true);
  await toggle.tap();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.equal(await player.evaluate(v=>v.muted),false);
  await el('[data-cut-path=skip]').tap();
  await el('[data-run-clock]').tap();
  assert.ok(await el('[data-clock-left]').innerText());
  await el('[data-timing="15"]').tap();
  assert.equal(await el('[data-clock-left]').innerText(),'');
  assert.equal(await el('[data-arrival=watch]').isVisible(),true);
  assert.equal(await el('[data-cut-outcome]:visible').count(),0);
  assert.equal(await toggle.isVisible(),false);
  assert.equal(await player.evaluate(v=>v.muted),true);
  assert.equal(await el('[data-timing-label="15"]').isVisible(),true);
  assert.match(await el('[data-timing-label="15"]').innerText(),/Shot 2/);
  assert.equal(await el('[data-timing="15"]').evaluate(b=>{
    const r=document.createRange();
    r.selectNodeContents(b.firstChild);
    return r.getClientRects().length;
  }),1);
  await el('[data-timing="21"]').focus();
  await ui.keyboard.press('Enter');
  assert.equal(await toggle.isVisible(),true);
  assert.equal(await player.evaluate(v=>v.muted),false);
  await el('[data-see-opening]').tap();
  await ui.waitForFunction(()=>!document.querySelector('[data-chapter-cut] video').paused);
  await ui.waitForFunction(()=>{
    const v=document.querySelector('[data-chapter-cut] video');
    return v.paused&&Math.floor(v.currentTime*24+.0001)===21;
  });
  await toggle.tap();
  assert.equal(await player.evaluate(v=>v.muted),true);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  const workspace=join(dir,'crew');
  await mkdir(workspace);
  store.missions.saveScope(p,{workspace:await realpath(workspace),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const original=ui.url();
  await el('[data-ask-cut]').tap();
  await ui.waitForURL('**/canvas?studioWork=cut.*');
  await el('[data-reference-crew]').tap();
  const shared=await el('#lc-text').inputValue();
  assert.match(shared,/Shot 3 starts at F18.*ends at F21/);
  assert.match(shared,/recorded sound on/);
  assert.ok(!shared.includes(take.scene.reminder));
  assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    ['editor','gameplay-designer','narrative-continuity-specialist','sound-effects-designer']);
  await ui.getByRole('dialog').locator('[data-apply]').tap();
  assert.equal(store.missions.list(p,5).length,0);
  await el('[data-send]').tap();
  const back=ui.getByRole('link',{name:/Cut notes · F21/}).first();
  await back.waitFor({timeout:8000});
  const [discussion]=store.missions.list(p,5);
  assert.equal(discussion.state,'draft');
  await back.tap();
  await el('#cut-notes').waitFor();
  assert.ok(ui.url().startsWith(original+'&discussion=mission.'));
  assert.ok((await el('#cut-notes').innerText()).includes('No replies yet'));
  await el('[data-timing="15"]').tap();
  assert.equal(await el('#cut-notes').isVisible(),false);
  assert.doesNotMatch(await el('[data-review-trial]').getAttribute('href'),/discussion|cut-notes/);
  await el('[data-timing="21"]').tap();
  assert.equal(await el('#cut-notes').isVisible(),true);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  const opening=store.storyMovies.opening(p,take.id,take.reviews[0].id,{board:id,version:result.versionId,frame:23});
  await ctx.printer.opening({key:'mixed-opening',opening,libraryFiles:files,check(){},async save({path},report){
    assert.equal(report.frames,24);
    const shorter=await decode(path,sound);
    assert.ok(peak(shorter,1,16)<10&&peak(shorter,19,23)>500);
  }});
  assert.equal(store.catalog().length,0);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(failures,[]);
});

test('portrait rehearsal on a phone decodes pinned A/B/A stills, reuses only identical cuts and hands over exact trims',
  {skip:!live,timeout:100000},async t=>{
  const {store,files,p,q,id,origin,key,root,base,send,board,reel,reels,boards,scratchRoot,source,dir,close,server,pin}=await host(t,{format:'portrait'});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(12000);
  const el=s=>page.locator(s),failures=[];
  page.on('pageerror',err=>failures.push(err.message));
  page.on('request',r=>{if(!r.url().startsWith(origin+'/'))failures.push('External URL')});
  async function color(value){
    const png=await page.evaluate(hex=>{
      const c=document.createElement('canvas');c.width=90;c.height=160;
      const ctx=c.getContext('2d');
      ctx.fillStyle=hex;ctx.fillRect(0,0,c.width,c.height);
      return c.toDataURL('image/png').split(',')[1];
    },value);
    const [pin]=await files.retainGeneratedSet([{filename:'private-name.png',bytes:Buffer.from(png,'base64')}],
      files=>files.map(f=>store.library.save(null,{title:'Lamp '+value,label:'Study',rights:'Original'},f)));
    store.library.pin(p,pin.assetId,pin.versionId);
    return pin.versionId;
  }
  const red=await color('#ff0000'),green=await color('#00ff00');
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+board+'#film-timing');
  await page.getByRole('link',{name:'Make a rehearsal MP4'}).tap();
  const fit=async width=>{
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await el('[data-print-film]').waitFor();
  await fit(320);
  const fields={still1:red,still2:green,still3:red};
  for(const [k,v] of Object.entries(fields))await el('[name='+k+']').selectOption(v);
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-picture] img')].every(i=>!i.hidden&&i.naturalWidth===90));
  await fit(320);
  await fit(1280);
  await fit(375);
  await el('[data-print-film] button[type=submit]').tap();
  await el('[data-film-output] video').waitFor({timeout:50000});
  await page.waitForFunction(()=>document.querySelector('video').getBoundingClientRect().top<innerHeight/2);
  const [latest]=reels.history(p,id);
  const output=join(root,latest.versionId);
  assert.ok(page.url().endsWith(reel+'?print='+latest.versionId+'#film'));
  const rgb=await probe(output,reels.plan(p,id,[red,green,red]).plan);
  assert.equal(rgb.length,156*32*18*3);
  for(let n=0;n<156;n++){
    const channel=n<48||n>=120?0:1;
    const at=32*18*3*n+3*(9*32+16);
    assert.ok(rgb[at+channel]>235&&rgb[at+1-channel]<20,'Wrong lamp at frame '+n);
  }
  assert.equal((await send(reel.replace(p,q)+'?print='+latest.versionId)).status,404);
  await el('[data-film-frame="120"]').tap();
  await page.waitForFunction(()=>Math.floor(document.querySelector('video').currentTime*24)===120);
  assert.equal(await el('[data-quote="120"]').isVisible(),true);
  const download=await el('[data-film-output] a[href$="/download"]').getAttribute('href');
  assert.deepEqual(Buffer.from(await (await send(download)).arrayBuffer()),await readFile(output));
  const moviePage=page.url();
  const take=store.storyLab.save(p,{id:uuid(),parent:null,fact:null,scene:sceneExample,passage:pin});
  await page.goto(origin+board+'/1');
  await page.getByRole('link',{name:'Compare passage'}).tap();
  await el('[data-view=watch]').tap();
  await page.waitForFunction(()=>document.querySelector('video').readyState>=1);
  // A creator's own film uses these same controls. Step directly across
  // the boundary in the footage before comparing the written direction.
  await el('[data-cut="1"]').tap();
  await el('[data-step="-1"]').tap();
  await page.waitForFunction(()=>{
    const v=document.querySelector('video');
    return v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===47;
  });
  assert.match(await el('[data-clock]').innerText(),/^F47 .* \+47/);
  assert.ok(await el('[data-cut="0"]').getAttribute('aria-current'));
  await el('[data-toggle-print]').tap();
  await el('[data-cut="2"]').tap();
  await el('[data-scrub]').focus();
  for(let i=0;i<7;i++)await page.keyboard.press('ArrowRight');
  await el('[data-toggle-print]').tap();
  await page.waitForFunction(()=>{
    const video=document.querySelector('video');
    return video.paused&&!video.seeking&&Math.floor(video.currentTime*24)===127;
  });
  await el('[data-try-cut]').tap();
  assert.match(await el('[data-cut-origin]').innerText(),/Shot 3.*F127.*\+7/iu);
  assert.equal(await el('[data-frame]').innerText(),'F168');
  await el('[data-choice=right]').tap();
  await el('[data-next-beat]').tap();
  assert.ok((await el('[data-observed]').innerText()).includes(sceneExample.rightLater));
  await el('[data-back-cut]').tap();
  await page.waitForFunction(()=>{
    const video=document.querySelector('video');
    return video.paused&&!video.seeking&&Math.floor(video.currentTime*24)===127;
  });
  assert.equal(store.storyLab.open(p,take.id).status,'draft');
  await el('[data-view=read]').tap();
  await el('[data-view=watch]').tap();
  await el('[data-toggle-print]').tap();
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  await page.goto(moviePage);
  const again=await send(reel+'/render',fields);
  assert.equal(again.headers.get('location'),reel+'?print='+latest.versionId+'#film');
  assert.equal(reels.history(p,id).length,1);
  const second=await send(reel+'/render',{...fields,still3:'card'});
  assert.equal(second.status,303);
  assert.equal(reels.history(p,id).length,2);
  assert.equal(reels.history(p,id)[1].versionId,latest.versionId);
  assert.deepEqual(await readdir(scratchRoot),[]);
  const old=await readFile(output);
  await writeFile(output,Buffer.from('changed'));
  assert.equal((await send(reel+'/place',{version:latest.versionId})).status,409);
  assert.equal(boards.get(p,id).version,1);
  await writeFile(output,old);
  await page.getByRole('button',{name:'Place shots on storyboard'}).tap();
  await page.waitForURL(origin+board+'/2#sequence-actions');
  await page.waitForFunction(()=>{
    const button=document.querySelector('#sequence-actions button').getBoundingClientRect();
    return button.top>=0&&button.bottom<=innerHeight;
  });
  assert.equal(boards.get(p,id,2).shots[1].video.start,2000);
  const cut=await send(board+'/2/rough-cut',{});
  assert.equal(cut.status,303);
  assert.ok(cut.headers.get('location').startsWith(base+'/content/cuts/'));
  assert.deepEqual(failures,[]);
  await page.close();
  const stop=once(server,'close');
  server.close();server.closeAllConnections();await stop;
  close();
  const archive=join(dir,'archive'),target=join(dir,'relocated');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const other=openStudio(join(target,'studio.sqlite'));
  try{
    const rows=other.chapterReels.history(p,id);
    assert.equal(rows.length,2);
    assert.equal(rows[1].placed,2);
    assert.equal(rows[1].stamp,latest.stamp);
    assert.equal(other.content.fromStoryboard(p,id,2),cut.headers.get('location').split('/').at(-1));
    assert.equal(other.storyboards.get(p,id,2).shots[2].video.start,5000);
    assert.deepEqual(await readFile(join(target,'library',rows[1].versionId)),old);
    assert.deepEqual(await readFile(join(target,'library',red)),await readFile(join(root,red)));
  }finally{other.close()}
});
