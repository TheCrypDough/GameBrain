import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID as uuid} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createFilmRunner,ffmpegSpecialist} from '../src/film-runner.mjs';
import {createReviewMedia} from '../src/review-media.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {gaps,sequencePlan} from '../src/screenplay/sequence-plan.mjs';

const notes='Private script margin. Never a caption.';
function setup({store,p,base}){
  const {manuscript:book,screenplays:scripts,chapterFilms,content}=store;
  const prose='She kept one ticket.';
  const chapter=book.save(p,{id:uuid(),parent:null,title:'Tide clock',body:prose});
  const approval=uuid();
  book.decide(p,{id:approval,revision:chapter.id,prior:null,action:'approve'});
  const one={key:uuid(),heading:'EXT. FERRY SLIP - NIGHT',body:'One ticket drifts in the water. The horn stops.',
    source:{decision:approval,start:0,end:prose.length},notes};
  const two={key:uuid(),heading:'INT. SIGNAL BOX - NIGHT',body:'The operator releases the switch. <Darkness>',source:null,notes};
  const draft={id:uuid(),title:'Low water',parent:null,fork:false,scenes:[one,two]};
  const script=scripts.save(p,draft),decision=scripts.decide(p,{id:uuid(),revision:script,action:'use',prior:null});
  const board=(s,edit={},start=0,end=s.body.length)=>{
    const images=s===one?['Paper floats beside the pier.','Water floods the ticket.','Only the date is visible.']:
      ['One lamp is on.','A hand leaves the switch.','The light goes out.'];
    return chapterFilms.saveShort(p,{id:uuid(),title:s===one?'Last crossing':'The signal',intent:'Hold the silence.',format:'landscape',
      frames1:'7',frames2:'9',frames3:'8',name1:'Wait',name2:'Turn',name3:'Leave',
      picture1:images[0],picture2:images[1],picture3:images[2],notes1:'',notes2:'',notes3:'',...edit},
      ['script',decision,s.key,start,end].join('.'));
  };
  const b=board(two),a=board(one,{},0,31);
  const url=base.replace('/story-lab','/manuscript/screenplays');
  const path=url+'?script='+script+'&sequence=1';
  const input=picks=>({request:uuid(),title:'Ferry cut',split:true,picks,decision,script});
  const read=()=>content.sequence.read(p,script);
  const save=data=>content.sequence.assemble(p,data);
  return {url,path,approval,chapter,draft,script,decision,one,two,a,b,board,read,save,input};
}

function reel(store,p,id){
  const job=store.chapterReels.plan(p,id,['card','card','card']);
  const clip={id:uuid(),kind:'video',preview:'video/mp4',filename:'rehearsal.mp4',size:400,sha256:'3'.repeat(64)};
  return store.chapterReels.save(p,id,job,clip,{version:1,status:'verified',closed:true,elapsed:200,budget:60000,
    runtime:'Chromium 140',stamp:job.stamp,frames:job.plan.frames,fps:24,bytes:clip.size});
}

test('build in script order, preserve actual shot timing, and reopen without replaying an edit',async t=>{
  const ctx=await studio(t),{store:s,p,other,send}=ctx;
  const {a,b,read,script,decision,save,input,path,url,board,one}=setup(ctx);
  const at=s.filmStage;
  const key='exact.'+a,shot=at.fromBoard(p,key);
  shot.plan.shots[0].frames=14;
  const stage=at.firstScene(p,null,{id:uuid(),board:key,partner:'stand-in',plan:shot.plan});
  const record=at.open(p,stage.take,stage.id);
  const {id,width,height,fps,frames}=record;
  const file={id:uuid(),filename:'scene.mp4',size:1000,kind:'video',preview:'video/mp4',sha256:'5'.repeat(64)};
  at.keep(p,stage.take,stage.id,file,{id,width,height,fps,frames,bytes:file.size});
  const A=reel(s,p,a),B=reel(s,p,b);
  const otherAngle=reel(s,p,board(one,{title:'New angle'},0,31));
  const view=read(),first=view.scenes[0];
  assert.equal(view.decision,decision);
  assert.equal(first.parts.length,1);
  assert.equal(first.parts[0].boards.length,2);
  assert.deepEqual(gaps(one.body,first.parts),[{start:32,end:one.body.length}]);
  const request=input([file.id,B.versionId]);
  for(const picks of [[],[uuid()],[file.id,file.id],[file.id,otherAngle.versionId],[A.versionId,file.id],[B.versionId,A.versionId]]){
    assert.throws(()=>save(input(picks)));
  }
  assert.throws(()=>s.content.sequence.assemble(other,request));
  const form={intent:'sequence',data:JSON.stringify(request)};
  assert.equal((await send(path,undefined,false)).status,303);
  assert.equal((await send(url,form,false)).status,401);
  assert.equal((await send(url,form,true,'https://wrong.invalid')).status,403);
  const page=await (await send(path)).text();
  assert.ok(page.includes('The horn stops.'));
  assert.ok(!page.includes(notes));
  assert.equal(s.content.list(p).length,0);
  const cut=save(request);
  assert.equal(save(request),cut);
  assert.equal(s.content.list(p).length,1);
  const details=s.content.details(p,cut);
  assert.equal(details.sourceFrameRate,24);
  assert.deepEqual(details.script,{script,version:1});
  assert.deepEqual(details.clips.map(c=>c.version_id),[file.id,file.id,file.id,B.versionId,B.versionId,B.versionId]);
  assert.deepEqual(details.clips.map(c=>c.end_ms),[583,958,1292,292,667,1000]);
  assert.throws(()=>save({...request,title:'Changed'}),{status:409});
  assert.equal(read().cuts[0].cut,cut);
  s.content.trimClip(p,cut,details.clips[0].id,{start:'0.1',end:'0.5'});
  assert.equal(s.content.details(p,save(request)).clips[0].start_ms,100);
  const whole=save({...input([A.versionId,B.versionId]),split:false});
  assert.equal(s.content.details(p,whole).clips.length,2);
  s.screenplays.decide(p,{id:uuid(),revision:script,action:'withdraw',prior:decision});
  assert.throws(()=>save(input([A.versionId])),{status:409});
  assert.equal(save(request),cut);
  assert.equal(read().cuts[0].active,false);
  assert.equal((await send(path.replace(p,other))).status,404);
});

test('coverage and trims require current decisions and pinned, compatible footage',async t=>{
  const ctx=await studio(t),{store:s,p}=ctx;
  const {a,b,one,two,board,read,save,input,chapter,approval}=setup(ctx);
  const A=reel(s,p,a),B=reel(s,p,b);
  const tall=reel(s,p,board(two,{format:'portrait'}));
  const short=reel(s,p,board(one,{frames1:'2'},4,16));
  assert.throws(()=>save(input([A.versionId,tall.versionId])),/shape/);
  assert.throws(()=>save(input([short.versionId])),/0\.1 seconds/);
  const view=read();
  const inspect=change=>sequencePlan(view.scenes,[A.versionId,short.versionId],false,{...view.limits,...change});
  assert.match(inspect({}).warnings.join(' '),/overlap/);
  for(const limit of ['maxSourceBytes','maxDuration','maxClips'])assert.equal(inspect({[limit]:1}).problems.length,1);
  s.library.unpin(p,B.versionId);
  assert.throws(()=>save(input([A.versionId,B.versionId])),/pinned/);
  s.library.pin(p,B.assetId,B.versionId);
  s.manuscript.decide(p,{id:uuid(),revision:chapter.id,action:'withdraw',prior:approval});
  assert.throws(()=>save(input([A.versionId])),/available/);
  assert.equal(read().scenes[0].stale,true);
  assert.equal(s.content.list(p).length,0);
  assert.ok(save(input([B.versionId])));
});

test('schema 244 upgrades an existing production script without changing its source decisions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-sequence-upgrade-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite'),store=openStudio(file);
  let p,script,decision;
  try{
    p=store.createProject({title:'Low water',description:'Film exercise.',media:'film',creator:'Private'});
    ({script,decision}=setup({store,p,base:'/studio/projects/'+p+'/story-lab'}));
  }finally{store.close()}
  const db=new DatabaseSync(file);
  try{db.exec('DROP TABLE cut_rehearsal; DROP TABLE cut_trim; DROP TABLE screenplay_sequence; PRAGMA user_version=244;')}finally{db.close()}
  const updated=openStudio(file);
  try{
    const sequence=updated.content.sequence.read(p,script);
    assert.equal(sequence.decision,decision);
    assert.equal(sequence.scenes[0].parts.length,1);
    assert.deepEqual(sequence.cuts,[]);
  }finally{updated.close()}
  const check=new DatabaseSync(file,{readOnly:true});
  try{assert.equal(check.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion)}finally{check.close()}
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('review two real scene movies on a phone and render a six-shot cut through the studio',
  {skip:!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:100000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-sequence-'));
  const root=join(dir,'studio');
  await mkdir(root);
  const libraryFiles=createLibraryFiles({storageDirectory:join(root,'library')});
  const storageDirectory=join(root,'review-media');
  const reviewMedia=createReviewMedia({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,enabled:true,scratchRoot:join(root,'print')});
  const ctx=await studio(t,{reviewMedia,filmPrinter,libraryFiles},join(root,'studio.sqlite'));
  const {store:s,origin,p,send,accessKey}=ctx;
  const ffmpeg=createFilmRunner({jobs:s.ffmpegJobs,libraryFiles,reviewMedia,scratchRoot:join(root,'edit')});
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},ffmpeg});
  const {url,a,b,script,path}=setup(ctx);
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(async()=>{await app.close();await runner.stop();await rm(dir,{recursive:true,force:true,maxRetries:3});});
  const base='/studio/projects/'+p;
  for(const board of [b,a]){
    const res=await send(base+'/content/storyboards/'+board+'/1/reel/render',{still1:'card',still2:'card',still3:'card'});
    assert.equal(res.status,303,(await res.text()).slice(0,250));
  }
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('Unexpected external request')});
  page.setDefaultTimeout(7000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url+'?script='+script);
  assert.equal(await page.locator('[data-sc-sequence]').getAttribute('href'),path);
  await page.goto(origin+path);
  const q=k=>page.locator('[data-sq-'+k+']');
  assert.equal(await q('pick').count(),2);
  assert.ok(!(await q('pick').first().textContent()).includes('undefined'));
  await q('preview').first().tap();
  assert.match(await page.locator('#sq-playing').innerText(),/1 \/ 1/);
  await q('close').tap();
  await q('fill').tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('split').check();
  assert.match(await q('total').textContent(),/00:02:00 · 6 clips/);
  await q('watch').tap();
  await page.locator('#sq-playing').filter({hasText:'2 / 2'}).waitFor();
  await q('info').filter({hasText:'End of selection'}).waitFor();
  await q('close').tap();
  assert.equal(await page.locator('dialog video').first().getAttribute('src'),null);
  await q('clear').tap();
  assert.ok(await q('save').isDisabled());
  await q('fill').tap();
  await q('title').fill('River edit');
  await q('save').tap();
  await page.waitForURL('**/content/cuts/*');
  const cut=new URL(page.url()).pathname,id=cut.split('/').at(-1);
  assert.ok((await page.content()).includes('Original sequence'));
  const {clips}=s.content.details(p,id);
  assert.equal(clips.length,6);
  assert.equal(clips[0].version_id,s.chapterReels.history(p,a)[0].versionId);
  assert.equal(clips[5].version_id,s.chapterReels.history(p,b)[0].versionId);
  assert.ok(!JSON.stringify(s.content.recipe(p,id)).includes(notes));
  s.missions.saveScope(p,{workspace:root,mode:'mission',agentIds:[ffmpegSpecialist.id],actions:['render']});
  assert.equal(s.content.sourceFrameRate(p,id),24);
  async function renderAt(path,selected){
    const draft=await send(path+'/render',{});
    assert.equal(draft.status,303);
    const mission=draft.headers.get('location'),task=mission.split('/').at(-1);
    let at=Date.now();
    const worker=createMissionWorker({missions:s.missions,runner,clock:()=>at});
    assert.equal(await worker.tick(),false);
    const key=s.missions.details(p,task).reviewKey;
    assert.equal((await send(mission+'/authorize',{mode:'mission',reviewed:key})).status,303);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    at+=4000;
    assert.equal(await worker.tick(),true);
    return s.content.renders(p,selected)[0];
  }
  const render=await renderAt(cut,id);
  assert.deepEqual([render.clipCount,render.frameRate,render.frameCount],[6,24,48]);
  const [track]=(await inspectMedia(join(storageDirectory,render.preview.id))).streams;
  assert.deepEqual([track.frameRate,track.frameCount],['24/1',48]);
  await page.locator('[data-jt-open]').tap();
  const j=k=>page.locator('[data-jt-'+k+']');
  await j('choose').selectOption('2');
  assert.equal(await j('choose').inputValue(),'2');
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-jt-side] video')].every(v=>v.readyState>=2&&!v.seeking));
  assert.ok(await j('save').isDisabled());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await j('step').first().fill('3');
  await j('step').last().fill('3');
  await j('next').tap();
  await j('ahead').first().tap();
  await j('undo').tap();
  await j('prev').tap();
  assert.match(await j('total').textContent(),/^42 frames/);
  assert.equal(await j('choose').inputValue(),'2');
  await j('after').tap();
  await j('state').filter({hasText:'End of preview'}).waitFor();
  await j('other').tap();
  assert.match(await page.locator('#jt-now').innerText(),/Original · 3 → 4/);
  await j('pause').tap();
  await j('pause').tap();
  await j('state').filter({hasText:'End of preview'}).waitFor();
  await j('close').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-jt-player] video').hasAttribute('src'));
  await j('title').fill('Before the signal');
  // Another window edited the original. Preserve all pending work here.
  s.content.trimClip(p,id,clips[0].id,{start:'0.04',end:'0.292'});
  await j('save').tap();
  await j('error').filter({hasText:'timeline changed'}).waitFor();
  assert.equal(await j('title').inputValue(),'Before the signal');
  assert.equal(await j('choose').inputValue(),'2');
  assert.equal(await j('step').first().inputValue(),'3');
  assert.equal(await j('step').last().inputValue(),'3');
  s.content.trimClip(p,id,clips[0].id,{start:'0',end:'0.292'});
  await j('save').tap();
  await page.waitForURL('**/content/cuts/*#timeline');
  const child=new URL(page.url()).pathname,childId=child.split('/').at(-1);
  const result=s.content.details(p,childId);
  assert.equal(result.trims.parent.id,id);
  assert.deepEqual(result.clips.map(x=>x.version_id),clips.map(x=>x.version_id));
  assert.equal(result.clips[2].end_ms,875);
  assert.equal(result.clips[3].start_ms,125);
  assert.equal(result.sourceFrameRate,24);
  assert.deepEqual(s.content.details(p,id).clips,clips);
  assert.equal(s.content.details(p,id).trims.children[0].id,childId);
  const short=await renderAt(child,childId);
  assert.deepEqual([short.clipCount,short.frameRate,short.frameCount],[6,24,42]);
  const archive=join(dir,'archive'),target=join(dir,'relocated');
  await backupStudio(root,archive);
  await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    assert.equal(reopened.content.sequence.read(p,script).cuts[0].cut,id);
    assert.deepEqual(reopened.content.details(p,id).clips,clips);
    assert.deepEqual(reopened.content.details(p,childId).trims,result.trims);
    assert.equal(reopened.content.renders(p,childId)[0].preview.sha256,short.preview.sha256);
    const [movie]=reopened.content.renders(p,id);
    assert.equal(movie.preview.sha256,render.preview.sha256);
    assert.equal((await inspectMedia(join(target,'review-media',movie.preview.id))).streams[0].frameCount,48);
  }finally{reopened.close()}
  assert.deepEqual(errors,[]);
});
