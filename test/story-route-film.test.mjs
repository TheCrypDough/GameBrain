import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {mkdtemp,writeFile,readFile,mkdir,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {studio} from './fixtures/scene-studio.mjs';
import {nextMorning,register,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {rubric} from '../src/story-lab/scene.mjs';
import {filmOptions,routeFrames} from '../src/story-lab/route-film.mjs';
import {filmPlan,filmScore,filmCaptions,filmStamp,millis} from '../src/story-lab/film.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,verifyStudioBackup,restoreStudioBackup} from '../src/studio-recovery.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const enabled=!!chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const card=(scene,updates={})=>({...scene,style:'cards',reveal:11,handoff:25,reaction:13,payoff:15,...updates});
const invalid=status=>e=>e.status===status;
const hash=data=>createHash('sha256').update(data).digest('hex');
const report=(plan,bytes=3400)=>({version:1,status:'verified',closed:true,elapsed:150,runtime:'Chromium 159.0',budget:83000,
  stamp:filmStamp(plan),frames:plan.frames,fps:24,branch:plan.branch,bytes});
const snapshot=()=>({id:uuid(),kind:'video',preview:'video/mp4',filename:'story-film.mp4',size:3400,sha256:'a'.repeat(64)});
const approval=prior=>({id:uuid(),prior,decision:'approve',note:'Private thought.',
  answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']))});
async function folder(t){
  const root=await mkdtemp(join(tmpdir(),'gb-route-film-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  return root;
}
function cards({save,approve,base},updates={}){
  const first=save(card(borrowedHour,updates),null),left=save(card(register),null),right=save(card(postage),null);
  const fields={review:approve(first),left:left.id+'.'+approve(left),right:right.id+'.'+approve(right)};
  return {first,left,right,fields,url:base+'/'+first.id};
}

test('a route keeps only the chosen lines, both local clocks and the original camera plans',async t=>{
  const host=await studio(t);
  const {p,lab,store:{routeFilms:films,storyPaths:paths}}=host;
  const {first,left,right,fields}=nextMorning(host);
  const rows=filmOptions(paths.plan(p,first.id,fields).data,fields);
  assert.deepEqual(rows.map(r=>r.route),['left-left','left-right','right-left','right-right']);
  assert.deepEqual(rows.filter(r=>r.original).map(r=>r.route),['right-right']);
  const isolated={...fields,right:''};
  const partial=filmOptions(paths.plan(p,first.id,isolated).data,isolated);
  assert.deepEqual(partial.map(r=>r.route),['left-left','left-right','right']);
  assert.equal(partial[2].original,true);
  assert.equal(partial[2].frames,516);
  assert.equal(films.prepare(p,first.id,partial[2].subject).plan.segments.length,1);
  const same={...fields,right:fields.left};
  assert.equal(new Set(filmOptions(paths.plan(p,first.id,same).data,same).map(r=>r.subject)).size,4);
  const {plan,actions}=films.prepare(p,first.id,rows[1].subject);
  assert.equal(plan.frames,rows[1].frames);
  assert.equal(plan.frames,1116);
  assert.deepEqual(actions,[borrowedHour.left,register.right]);
  const a=filmPlan({...first.scene,film:'left'},first.location);
  const b=filmPlan({...left.scene,film:'right'},left.location);
  assert.deepEqual(plan.segments,[a,b]);
  assert.equal(plan.shots[3].end,516);
  assert.equal(plan.shots[4].start,516);
  const data=JSON.stringify(plan);
  for(const privateText of [first.scene.secret,left.scene.secret,first.scene.prose,first.scene.rightReply,
    left.scene.leftLater,right.scene.opening,'Private school floor plan','Hidden author notes.',first.id,fields.review])
    assert.ok(!data.includes(privateText));
  const vtt=filmCaptions(plan);
  assert.equal(vtt.split(' --> ').length-1,8);
  assert.ok(vtt.includes('00:00:21.500 --> 00:00:26.500\n'+register.opening));
  assert.ok(vtt.includes(register.rightLater));
  assert.ok(!vtt.includes(register.leftLater));
  const pcm=filmScore(plan),cut=516*2000;
  assert.equal(pcm.length,1116*2000);
  assert.equal(hash(pcm.subarray(0,cut)),hash(filmScore(a)));
  assert.equal(hash(pcm.subarray(cut)),hash(filmScore(b)));
  assert.equal(lab.open(p,first.id).scene.film,'right');
  assert.equal(lab.open(p,left.id).scene.film,'left');
});

test('the review offers only the current staged edit and starts no render',async t=>{
  const host=await studio(t,{layoutExporter:{canBlend:true}});
  const {p,lab,store:{routeFilms:films},base,send}=host;
  const {first,fields,left}=nextMorning(host);
  const subject=fields.review+'.left.'+fields.left+'.right';
  const {plan}=films.prepare(p,first.id,subject);
  const {versionId}=films.save(p,first.id,subject,snapshot(),report(plan));
  const page=async()=>await (await send(base+'/'+first.id+'/path-film?version='+versionId)).text();
  const html=await page();
  assert.match(html,/data-route-blender/u);
  assert.ok(html.includes('name="subject" value="'+subject+'"'));
  lab.review(p,left.id,approval(fields.left.split('.')[1]));
  const stale=await page();
  assert.doesNotMatch(stale,/data-route-blender/u);
  assert.match(stale,/earlier takes/u);
  assert.equal(films.list(p,first.id).length,1);
});

test('the saved film belongs to the selected approvals and an independent board keeps later edits',async t=>{
  const host=await studio(t);
  const {p,other,lab,store:{routeFilms:films,storyboards:boards,library}}=host;
  const {first,left,right,fields}=cards(host);
  const id=first.id,subject=fields.review+'.left.'+fields.left+'.right';
  for(const invalidValue of [null,'left',subject+'.left',fields.review+'.arm',fields.review+'.left.'+id+'.'+fields.review+'.right'])
    assert.throws(()=>films.prepare(p,id,invalidValue),invalid(409));
  assert.throws(()=>films.prepare(other,id,subject),invalid(404));
  const {plan}=films.prepare(p,id,subject);
  const commit=changes=>films.save(p,id,subject,snapshot(),{...report(plan),...changes});
  for(const wrong of [{bytes:1},{stamp:filmStamp(plan.segments[0])},{frames:1},{branch:'right-left'},{closed:false},
    {runtime:'Unknown'},{file:'private path'}])assert.throws(()=>commit(wrong),invalid(409));
  assert.equal(films.list(p,id).length,0);
  lab.review(p,right.id,approval(fields.right.split('.')[1]));
  const {assetId,versionId:version}=commit();
  assert.equal(films.prepare(p,id,subject).prior,version);
  assert.throws(()=>commit(),invalid(409));
  assert.throws(()=>films.open(other,id,version),invalid(404));
  assert.throws(()=>films.open(p,right.id,version),invalid(404));
  assert.deepEqual(films.list(other,id),[]);
  assert.equal(films.list(p,id).length,1);
  library.unpin(p,version);
  assert.equal(films.open(p,id,version).pinned,false);
  assert.throws(()=>films.place(p,id,version),invalid(409));
  library.pin(p,assetId,version);
  const board=films.place(p,id,version);
  assert.equal(lab.open(p,id).board,null);
  assert.equal(lab.open(p,id).print,null);
  assert.equal(boards.get(p,board,1).shots.some(s=>s.video),false);
  const placements=boards.get(p,board,2).shots;
  assert.equal(placements.length,8);
  const starts=[0,11,25,38,53,64,78,91];
  assert.deepEqual(placements.map(s=>s.video.start),starts.map(millis));
  assert.deepEqual(placements.map(s=>s.video.end),[...starts.slice(1),106].map(millis));
  assert.notEqual(millis(53)+millis(11),millis(64));
  assert.equal(placements[4].picture,register.opening);
  assert.equal(placements[6].picture,register.rightReply);
  assert.equal(boards.update(p,board,'down',placements[0].id,{expected:'2'}),3);
  assert.equal(films.place(p,id,version),board);
  assert.equal(boards.get(p,board).shots[0].id,placements[1].id);
  const review=approval(fields.left.split('.')[1]);
  lab.review(p,left.id,review);
  assert.equal(films.open(p,id,version).current,false);
  assert.throws(()=>films.prepare(p,id,subject),invalid(409));
  assert.throws(()=>films.place(p,id,version),invalid(409));
  assert.equal(films.prepare(p,id,subject.replace(fields.left,left.id+'.'+review.id)).prior,undefined);
  const input={title:'Exact route',main:version,from:0,to:106,format:'landscape'};
  const {edits}=library;
  const edit=edits.save(p,{...input,id:uuid(),fps:24});
  assert.deepEqual(edits.shots.sourcePlan(p,edit),starts);
  assert.deepEqual(edits.shots.prepare(p,edit.id,{id:uuid(),stamp:edit.stamp,mode:'plan',from:'38',to:'78'}).cuts,
    [{frame:53,basis:'Film plan'},{frame:64,basis:'Film plan'}]);
  assert.equal(edits.shots.sourcePlan(p,edits.save(p,{...input,id:uuid(),fps:30})),null);
});

test('host scope, interruption, a changed approval and a damaged replay never create another pin',async t=>{
  const dir=await folder(t),storageDirectory=join(dir,'library');
  let calls=0,during;
  const libraryFiles=createLibraryFiles({storageDirectory,sourceDirectory:dir});
  const filmPrinter={ready:true,progress:()=>null,async print({source,plan,check,save}){
    assert.equal(source,'story-route');
    check();
    calls++;
    const path=join(dir,'sample.mp4');
    await writeFile(path,Buffer.alloc(3400,13));
    return save({path,filename:'story-film.mp4'},report(plan));
  }};
  const host=await studio(t,{filmPrinter,libraryFiles:{...libraryFiles,
    retainGeneratedFiles:(files,save)=>libraryFiles.retainGeneratedFiles(files,snapshots=>{during?.();return save(snapshots)})}});
  const {p,lab,send,other,store}=host;
  const {first,left,url,fields}=cards(host);
  const api=url+'/path-film';
  const request={intent:'render',subject:fields.review+'.left.'+fields.left+'.right'};
  assert.equal((await send(api)).status,400);
  assert.equal((await send(api,request,false)).status,401);
  assert.equal((await send(api,request,true,'https://other.invalid')).status,403);
  assert.equal((await send(api.replace(p,other),request)).status,404);
  assert.equal((await send(api+'?progress=1&version='+uuid())).status,400);
  assert.equal((await send(api+'?progress=1')).status,200);
  assert.equal((await send(api,{...request,version:uuid()})).status,400);
  assert.equal((await send(api,{...request,subject:request.subject+'.right'})).status,409);
  assert.equal(calls,0);
  during=()=>lab.review(p,left.id,approval(fields.left.split('.')[1]));
  assert.equal((await send(api,request)).status,409);
  assert.deepEqual(store.routeFilms.list(p,first.id),[]);
  assert.deepEqual(await readdir(storageDirectory),[]);
  during=null;
  const one={...request,subject:fields.review+'.right'};
  const created=await send(api,one);
  assert.equal(created.status,303);
  const view=created.headers.get('location'),version=view.split('=')[1];
  assert.equal((await send(api,one)).headers.get('location'),view);
  assert.equal(calls,2);
  assert.equal((await send(view.replace(p,other))).status,404);
  assert.equal((await send(view.replace(first.id,left.id))).status,404);
  assert.equal((await send(view)).headers.get('cache-control'),'no-store');
  assert.equal((await send(api+'?captions='+version)).status,200);
  const place={intent:'place',version};
  const placed=await send(api,place);
  assert.equal(placed.status,303);
  const id=placed.headers.get('location').split('/').at(-2);
  assert.equal(store.storyboards.get(p,id).shots.length,4);
  assert.equal(store.projectDetails(p).revisions.length,0);
  await writeFile(join(storageDirectory,version),Buffer.alloc(3400,14));
  assert.equal((await send(api,one)).status,409);
  assert.equal((await send(api,place)).status,409);
  assert.equal(calls,2);
  lab.review(p,first.id,approval(fields.review));
  assert.equal((await send(api+'?captions='+version)).status,409);
  const history=await (await send(view)).text();
  assert.match(history,/Earlier approval/u);
  assert.doesNotMatch(history,/Download MP4|Download captions|Edit recording|data-route-place/u);
  assert.match(await (await send(url)).text(),/data-route-history/u);
  assert.equal(store.routeFilms.list(p,first.id).length,1);
});

test('a two-frame clue remains in the MP4 and never stretches to fit a storyboard',async t=>{
  const host=await studio(t),{p,store,send}=host;
  const {first,fields,url}=cards(host,{reveal:2});
  const films=store.routeFilms,subject=fields.review+'.right.'+fields.right+'.left';
  const {plan,canPlace}=films.prepare(p,first.id,subject);
  assert.equal(canPlace,false);
  const saved=films.save(p,first.id,subject,snapshot(),report(plan));
  assert.throws(()=>films.place(p,first.id,saved.versionId),invalid(409));
  assert.equal(films.open(p,first.id,saved.versionId).board,null);
  assert.equal(plan.shots[0].end,2);
  const html=await (await send(url+'/path-film?version='+saved.versionId)).text();
  assert.match(html,/under 0.1 seconds/u);
  assert.doesNotMatch(html,/data-route-place/u);
  const page=await (await send(url+'/paths',{intent:'rehearse',...fields})).text();
  assert.match(page,/Enable the local movie renderer/u);
  assert.equal((await send(url+'/path-film',{intent:'render',subject:fields.review+'.left'})).status,409);
});

test('schema 165 upgrades in place and a cold restore reopens the film with its exact eight placements',async t=>{
  const dir=await folder(t),home=join(dir,'source'),archive=join(dir,'backup'),target=join(dir,'relocated');
  await mkdir(home);
  const file=join(home,'studio.sqlite');
  const before=openStudio(file);
  const p=before.createProject({title:'Tide',creator:'Editor',media:'film',description:'Two approved takes.'});
  function add(scene){
    const id=uuid(),review=approval(null);
    before.storyLab.save(p,{id,fact:null,parent:null,scene:card(scene)});
    before.storyLab.review(p,id,review);
    return {id,review:review.id};
  }
  const a=add(borrowedHour),b=add(register);
  before.close();
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE beat_route_film; PRAGMA user_version=165;');
  db.close();
  const store=openStudio(file),films=store.routeFilms;
  const subject=a.review+'.left.'+b.id+'.'+b.review+'.right';
  const {plan}=films.prepare(p,a.id,subject);
  const bytes=Buffer.alloc(3400,7);
  const path=join(dir,'render.mp4');
  await writeFile(path,bytes);
  const files=createLibraryFiles({sourceDirectory:dir,storageDirectory:join(home,'library')});
  const [{versionId}]=await files.retainGeneratedFiles([{path,filename:'story-film.mp4'}],
    ([item])=>[films.save(p,a.id,subject,item,report(plan))]);
  const board=films.place(p,a.id,versionId);
  const prior=store.storyboards.get(p,board);
  store.close();
  await backupStudio(home,archive);
  await verifyStudioBackup(archive);
  await restoreStudioBackup(archive,target);
  const next=join(target,'studio.sqlite');
  const restored=openStudio(next);
  try{
    const film=restored.routeFilms.open(p,a.id,versionId);
    assert.ok(film.current&&film.pinned);
    assert.equal(film.board,board);
    assert.equal(restored.routeFilms.place(p,a.id,versionId),board);
    assert.deepEqual(restored.storyboards.get(p,board),prior);
    assert.equal(hash(await readFile(join(target,'library',versionId))),film.sha256);
    assert.equal(film.sha256,hash(bytes));
    assert.equal(filmStamp(film.plan),filmStamp(plan));
  }finally{restored.close()}
  const proof=new DatabaseSync(next);
  try{
    assert.equal(proof.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(proof.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.deepEqual(routeFrames(proof,p,versionId),plan.shots.map(s=>s.start));
    proof.prepare("UPDATE beat_route_film SET report=json_set(report,'$.stamp','changed')").run();
    assert.equal(routeFrames(proof,p,versionId),null);
  }finally{proof.close()}
});

test('a phone plays the second branch, chooses it explicitly and renders one editable movie on the Studio host',
  {skip:!enabled,timeout:125000},async t=>{
  const dir=await folder(t),storageDirectory=join(dir,'library');
  const filmPrinter=createFilmPrinter({enabled:true,scratchRoot:dir,browser:chrome});
  const libraryFiles=createLibraryFiles({sourceDirectory:dir,storageDirectory});
  const host=await studio(t,{filmPrinter,libraryFiles});
  const {origin,accessKey,p,store,send}=host;
  const {first,fields,url}=cards(host);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(12000);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/path-film'))requests.push(r.postData())});
  const auth=await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin},maxRedirects:0});
  assert.equal(auth.status(),303);
  const el=s=>page.locator(s),go=s=>el(s).click();
  const set=(k,v)=>el('select[name='+k+']').selectOption(v);
  const visible='[data-stage]:not([hidden]) ';
  const form='[data-route-film]';
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.goto(origin+url+'/paths');
  for(const side of ['left','right'])await set(side,fields[side]);
  await go('[data-path-preview]');
  await el('[data-story-run][data-ready]').waitFor();
  assert.equal(await el('[data-use-route]').isHidden(),true);
  const subject=el('select[name=subject]');
  const original=fields.review+'.right.'+fields.right+'.right';
  assert.equal(await subject.inputValue(),original);
  await set('left','');
  assert.ok(await el(form).isHidden());
  await set('left',fields.left);
  await go('[data-play-story]');
  for(const pick of ['right','left']){
    await go(visible+'[data-skip]');
    await go(visible+'[data-choice='+pick+']');
    for(let i=0;i<2;i++)await go(visible+'[data-next-beat]');
  }
  await el('[data-use-route]').waitFor();
  assert.equal(await subject.inputValue(),original);
  await go('[data-use-route]');
  const played=fields.review+'.right.'+fields.right+'.left';
  assert.equal(await subject.inputValue(),played);
  assert.ok((await el('#route-selection').textContent()).includes(postage.left));
  assert.equal(requests.length,0);
  await fits();
  await go('[data-make-movie]');
  await el('[data-stop-movie]').waitFor();
  assert.ok(await subject.isDisabled());
  await el('[data-route-review] video').waitFor({timeout:60000});
  assert.equal(requests.length,1);
  assert.equal(new URLSearchParams(requests[0]).get('subject'),played);
  await fits();
  const version=new URL(page.url()).searchParams.get('version');
  const film=store.routeFilms.open(p,first.id,version);
  assert.equal(film.report.branch,'right-left');
  assert.equal(film.report.frames,106);
  assert.equal(store.routeFilms.list(p,first.id).length,1);
  const video=el('[data-route-review] video');
  await video.evaluate(v=>{v.muted=true;return v.play()});
  await page.waitForFunction(()=>document.querySelector('[data-route-review] video').currentTime>.1);
  assert.ok(Math.abs(await video.evaluate(v=>v.duration)-106/24)<.03);
  await go('[data-film-frame="53"]');
  await page.waitForFunction(()=>{const v=document.querySelector('[data-route-review] video');return v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===53});
  assert.equal(await el('[data-quote="53"]').textContent(),postage.opening);
  assert.equal(await el('[data-quote="53"]').isVisible(),true);
  await video.evaluate(v=>{v.textTracks[0].mode='hidden'});
  await page.waitForFunction(()=>document.querySelector('[data-route-review] video').textTracks[0].cues?.length===8);
  assert.ok(await video.evaluate(v=>Math.abs(v.textTracks[0].cues[4].startTime-53/24)<.001));
  const download=await send(await el('a[href$="/download"]').getAttribute('href'));
  assert.equal(hash(Buffer.from(await download.arrayBuffer())),film.sha256);
  const captions=await send(await el('a[href*="?captions="]').getAttribute('href'));
  assert.equal(await captions.text(),filmCaptions(film.plan));
  for(const width of [375,768,1280]){
    await page.setViewportSize({width,height:812});
    await fits();
  }
  await go('[data-route-place] button');
  await page.waitForURL('**/content/storyboards/*/2');
  const saved=store.routeFilms.open(p,first.id,version);
  const board=store.storyboards.get(p,saved.board);
  assert.deepEqual(board.shots.map(s=>s.video.id),Array(8).fill(version));
  assert.equal(board.shots.at(-1).video.end,millis(106));
  await page.goto(origin+url);
  await go('[data-route-history] summary');
  await go('[data-route-history] a');
  assert.equal(await el('[data-route-board]').getAttribute('href'),'/studio/projects/'+p+'/content/storyboards/'+board.id+'/2');
  assert.equal(await el('[data-route-place]').count(),0);
  const single=await send(url+'/path-film',{intent:'render',subject:fields.review+'.left'});
  assert.equal(single.status,303);
  const short=store.routeFilms.open(p,first.id,single.headers.get('location').split('=')[1]);
  assert.equal(short.report.frames,53);
  assert.equal(short.report.branch,'left');
  assert.equal(short.plan.shots.length,4);
  assert.equal(store.routeFilms.list(p,first.id).length,2);
  assert.deepEqual(errors,[]);
});
