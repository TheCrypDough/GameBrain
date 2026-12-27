import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,rm,readdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {openStudio} from '../src/studio-store.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {sceneExample} from '../src/story-lab/scene.mjs';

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
  const pcm=await decode(['-vn','-ar','48000','-f','s16le']);
  assert.ok(pcm.length&&pcm.every(b=>b===0));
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
  const server=createStudioServer({store,accessKey:key,runner:{},libraryFiles:files,filmPrinter:printer}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{if(!server.listening)return;const done=once(server,'close');server.close();server.closeAllConnections();await done});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p,board=base+'/content/storyboards/'+id,reel=board+'/1/reel';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},
    redirect:'manual',...(fields&&{method:'POST',body:new URLSearchParams(fields)})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,base,board,reel,origin,send,key,server};
}
const cards={still1:'card',still2:'card',still3:'card'};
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
  await el('[data-print-film] button').tap();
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
  await page.waitForFunction(()=>document.querySelector('video').currentTime===5);
  assert.equal(await el('[data-quote="120"]').isVisible(),true);
  const download=await el('[data-film-output] a[href$="/download"]').getAttribute('href');
  assert.deepEqual(Buffer.from(await (await send(download)).arrayBuffer()),await readFile(output));
  const moviePage=page.url();
  const take=store.storyLab.save(p,{id:uuid(),parent:null,fact:null,scene:sceneExample,passage:pin});
  await page.goto(origin+board+'/1');
  await page.getByRole('link',{name:'Compare passage'}).tap();
  await el('[data-view=watch]').tap();
  await page.waitForFunction(()=>document.querySelector('video').readyState>=1);
  await el('[data-toggle-print]').tap();
  await el('[data-cut="2"]').tap();
  await el('[data-scrub]').focus();
  for(let i=0;i<7;i++)await page.keyboard.press('ArrowRight');
  await el('[data-toggle-print]').tap();
  await page.waitForFunction(()=>{
    const video=document.querySelector('video');
    return video.paused&&!video.seeking&&Math.abs(video.currentTime*24-127)<.001;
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
    return video.paused&&!video.seeking&&Math.abs(video.currentTime*24-127)<.001;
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
