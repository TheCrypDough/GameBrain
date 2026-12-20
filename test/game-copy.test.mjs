import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createTour } from '../src/first-session.mjs';
import { seaInputs, flightInputs } from '../src/flight-source.mjs';
import { stageThreeEnvironment } from '../src/environment-three.mjs';
import { rehearseRescue } from '../src/rescue-rehearsal.mjs';
import { rehearseFlight } from '../src/flight-rehearsal.mjs';

async function demo(t) {
  const root=await mkdtemp(join(tmpdir(),'gb-tweak-'));
  const file=join(root,'studio.sqlite');
  const store=openStudio(file);
  const space=join(root,'builds');
  const webBuilds=createWebBuilds({storageDirectory:space});
  const libraryFiles=createLibraryFiles({storageDirectory:join(root,'shelf')});
  const tools={webBuilds,libraryFiles,scratchRoot:join(root,'work'),check(){}};
  const db=new DatabaseSync(file);
  t.after(async()=>{db.close();store.close();await rm(root,{recursive:true,force:true,maxRetries:4})});
  const tour=createTour({store,...tools,sheetWorker:{}});
  const route=await tour.open('rescue',tools.check);
  const [,p,r]=route.match(/projects\/([^/]+)\/revisions\/([^/]+)/u);
  const game=id=>store.revisionWebBuild(p,id).build;
  const selection=store.library.pinnedEnvironment(p,game(r).provenance.environmentVersion);
  const work=async (base=r,ready=true)=>{
    const id=randomUUID();
    const source='web-'+base;
    const {stamp}=store.rounds.prepare(p,source);
    await store.rounds.start(p,{id,source,stamp,intent:'Give people time to learn.',strength:'Preserve the weather.',
      visual:'3',feel:'2',problems:[{title:'Rushed',observed:'Try the first turn. There is little margin.',
        expected:'I can reach the first target on a second try.'}],confirm:'yes'},tools);
    const first=store.rounds.open(p,id);
    if(ready)store.rounds.ready(p,id,{stamp:first.stamp,primary:first.issues[0].id,ready:'yes',
      role:'game-systems-lead',change:'Allow a wider margin.',test:'Try the same turn in both versions.'});
    return id;
  };
  return {root,store,tools,p,r,space,file,game,selection,work,db,worker:store.gameCopies};
}
const fields=(preview,change='pickupRadius-7')=>({id:randomUUID(),stamp:preview.stamp,change,
  label:'A little more room',approved:'yes'});

test('an owner hands off one change and receives a private playable rescue plus a separate check',async t=>{
  const {store,worker,tools,p,r,game,work}=await demo(t);
  const {webBuilds}=tools;
  const id=await work();
  const original=game(r);
  const source=await seaInputs(original,webBuilds);
  const version=webBuildFingerprint(original);
  const preview=await worker.preview(p,id,tools);
  assert.equal(preview.kind,'rescue');
  assert.equal(preview.options.length,19);
  assert.ok(!preview.options.some(item=>item.key==='pickupRadius-6'));
  const chosen=fields(preview);
  const next=await worker.run(p,id,chosen,tools);
  const revised=game(next);
  const after=await seaInputs(revised,webBuilds);
  assert.notEqual(next,r);
  assert.notEqual(original.id,revised.id);
  assert.notEqual(webBuildFingerprint(revised),version);
  assert.deepEqual(game(r),original);
  await webBuilds.verify(game(r));
  assert.deepEqual(after.rules,{...source.rules,pickupRadius:7});
  assert.deepEqual(after.profile,source.profile);
  const {task,available}=worker.status(p,id);
  assert.equal(available,false);
  assert.equal(task.state,'complete');
  assert.equal(task.revision,next);
  assert.equal(task.id,chosen.id);
  assert.equal(task.plan.role,'game-systems-lead');
  assert.equal(task.plan.baseline,r);
  assert.equal(task.plan.sha,version);
  assert.equal(task.report.sha,webBuildFingerprint(revised));
  assert.deepEqual(task.report.before,(await rehearseRescue(source,{suggest:false})).summary.results);
  assert.deepEqual(task.report.after,(await rehearseRescue(after,{suggest:false})).summary.results);
  assert.equal(task.report.after.length,2);
  const round=store.rounds.open(p,id,'web-'+next);
  assert.equal(round.attempts.length,0);
  assert.equal(round.target.revision,next);
  assert.equal(store.projectDetails(p).revisions.length,2);
  await assert.rejects(()=>worker.run(p,id,chosen,tools),/reopen|already/iu);
  assert.equal(store.projectDetails(p).revisions.length,2);
});

test('a flight keeps the exact course and both weather takes, then flies every combination again',async t=>{
  const {store,worker,tools,p,game,work,selection}=await demo(t);
  const {webBuilds}=tools;
  const second=structuredClone(selection.timeline.profile.keyframes);
  second[0].windNorth=6;
  const course={title:'Downwind',gates:JSON.stringify([[0,10],[18,10],[18,-10],[0,0]]),pace:'normal'};
  const r=await stageThreeEnvironment({selection,course,...tools,frozenWeather:Buffer.from(JSON.stringify(second))},
    build=>store.addRevision(p,{label:'Race',destination:'browser',notes:'Try all four pilot combinations.'},null,null,build));
  const id=await work(r);
  const preview=await worker.preview(p,id,tools);
  assert.equal(preview.kind,'flight');
  assert.deepEqual(preview.options.map(o=>o.key),['pace-expert','pace-easy']);
  const next=await worker.run(p,id,fields(preview,'pace-easy'),tools);
  const original=await flightInputs(game(r),webBuilds);
  const after=await flightInputs(game(next),webBuilds);
  assert.ok(after.course.seconds>original.course.seconds);
  assert.deepEqual(after.course,{...original.course,pace:'easy',seconds:preview.options[1].seconds});
  assert.deepEqual(after.second.keyframes,second);
  assert.deepEqual(after.profile,original.profile);
  const {report}=worker.status(p,id).task;
  assert.equal(report.after.length,4);
  assert.equal(report.targets,4);
  assert.deepEqual(report.before,(await rehearseFlight(original)).summary.results);
  assert.deepEqual(report.after,(await rehearseFlight(after)).summary.results);
  assert.equal(report.complete,report.after.every(v=>v.finished));
  assert.equal(game(next).flightParent.revisionId,r);
});

test('one running task takes the claim even when the two approvals arrive together',async t=>{
  const {store,worker,tools,p,r,work,file}=await demo(t);
  const unapproved=await work(r,false);
  assert.equal(worker.status(p,unapproved),null);
  await assert.rejects(()=>worker.preview(p,unapproved,tools),/reopen/iu);
  const id=await work();
  const foreign=store.createProject({title:'Other',creator:'Test',description:'Isolated',media:'game'});
  await assert.rejects(()=>worker.preview(foreign,id,tools),/project/iu);
  const preview=await worker.preview(p,id,tools);
  const chosen=fields(preview);
  await assert.rejects(()=>worker.run(p,id,{...chosen,approved:'no'},tools),/confirm/iu);
  await assert.rejects(()=>worker.run(p,id,{...chosen,stamp:'old'},tools),/reopen/iu);
  for(const bad of ['pickupRadius-6','pickupRadius-35','pickupSpeed-3;pickupRadius-5','constructor'])
    await assert.rejects(()=>worker.run(p,id,{...chosen,change:bad},tools),/setting/iu);
  assert.equal(worker.status(p,id).task,undefined);
  let count=0;
  const waiter=Promise.withResolvers();
  const release=Promise.withResolvers();
  const webBuilds={...tools.webBuilds,async snapshot(...args){
    count++;
    waiter.resolve();
    await release.promise;
    return tools.webBuilds.snapshot(...args);
  }};
  const first=worker.run(p,id,chosen,{...tools,webBuilds});
  const second=openStudio(file);
  try{
    await Promise.race([waiter.promise,first.then(()=>assert.fail('No staging'))]);
    assert.equal(second.gameCopies.status(p,id).task.state,'running');
    await assert.rejects(()=>second.gameCopies.run(p,id,fields(preview),{...tools,webBuilds}),/reopen/iu);
  }finally{release.resolve();second.close()}
  const next=await first;
  assert.equal(worker.status(p,id).task.revision,next);
  assert.equal(count,1);
  assert.equal(store.projectDetails(p).revisions.length,2);
});

test('interrupted commit discards all staged files, releases its claim and allows a fresh approval',async t=>{
  const {store,worker,tools,p,work,space,db}=await demo(t);
  const id=await work();
  const originals=await readdir(space);
  db.exec(`CREATE TRIGGER stop_qa BEFORE UPDATE OF report ON round_copy
    WHEN NEW.state='complete' BEGIN SELECT RAISE(ABORT,'interrupted QA'); END`);
  const first=fields(await worker.preview(p,id,tools));
  await assert.rejects(()=>worker.run(p,id,first,tools),/interrupted QA/u);
  assert.deepEqual(await readdir(space),originals);
  assert.equal(store.projectDetails(p).revisions.length,1);
  assert.equal(worker.status(p,id).task.state,'stopped');
  assert.equal(worker.status(p,id).task.report,null);
  db.exec('DROP TRIGGER stop_qa');
  await assert.rejects(()=>worker.run(p,id,first,tools),/reopen/iu);
  const retry=fields(await worker.preview(p,id,tools));
  await assert.rejects(()=>worker.run(p,id,{...retry,id:first.id},tools),/reopen/iu);
  const next=await worker.run(p,id,retry,tools);
  assert.equal(worker.status(p,id).task.revision,next);
  assert.equal((await readdir(space)).length,2);
  assert.equal(store.projectDetails(p).revisions.length,2);
});

test('an old worker cannot commit past its deadline and a host restart can recover a stale claim',async t=>{
  const {store,worker,tools,p,r,work,space,file,db}=await demo(t);
  const id=await work();
  const first=fields(await worker.preview(p,id,tools));
  const webBuilds={...tools.webBuilds,async snapshot(...args){
    db.prepare('UPDATE round_copy SET expires=1 WHERE id=?').run(first.id);
    return tools.webBuilds.snapshot(...args);
  }};
  await assert.rejects(()=>worker.run(p,id,first,{...tools,webBuilds}),/reopen/iu);
  assert.equal((await readdir(space)).length,1);
  assert.equal(store.projectDetails(p).revisions[0].id,r);
  db.prepare("UPDATE round_copy SET state='running',ended=NULL,expires=1 WHERE id=?").run(first.id);
  const restarted=openStudio(file);
  try{
    const again=restarted.gameCopies;
    assert.equal(again.status(p,id).task.expired,true);
    const chosen=fields(await again.preview(p,id,tools),'alongsideSeconds-2');
    const next=await again.run(p,id,chosen,tools);
    assert.equal(again.status(p,id).task.revision,next);
    assert.equal(db.prepare('SELECT state FROM round_copy WHERE id=?').get(first.id).state,'stopped');
  }finally{restarted.close()}
});

test('a substituted player, expired session or removed Library pin cannot slip through staging',async t=>{
  const {store,worker,tools,p,work,space,selection}=await demo(t);
  const id=await work();
  const originals=await readdir(space);
  let authenticated=true;
  async function rejected(tamper,match){
    const choice=fields(await worker.preview(p,id,tools),'pickupSpeed-1');
    const webBuilds={...tools.webBuilds,async snapshot(directory,retain){
      await tamper(directory);
      return tools.webBuilds.snapshot(directory,retain);
    }};
    await assert.rejects(()=>worker.run(p,id,choice,{...tools,webBuilds,
      check(){if(!authenticated)throw new Error('Signed out')}
    }),match);
    assert.deepEqual(await readdir(space),originals);
    assert.equal(worker.status(p,id).task.state,'stopped');
    assert.equal(store.projectDetails(p).revisions.length,1);
  }
  await rejected(async directory=>{
    const path=join(directory,'index.html');
    await writeFile(path,(await readFile(path,'utf8'))+'<!-- changed runtime -->');
  },/changed more/iu);
  await rejected(()=>{authenticated=false},/Signed out/u);
  authenticated=true;
  await rejected(()=>store.library.unpin(p,selection.kit.id),/pin/iu);
  await assert.rejects(()=>worker.preview(p,id,tools),/pin/iu);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('only the signed-in host can request a copy from the ready round',async t=>{
  const {store,worker,tools,p,work}=await demo(t);
  const id=await work();
  const path='/studio/projects/'+p+'/review-rounds/'+id;
  const accessKey=randomUUID();
  const server=createStudioServer({...tools,environmentScratchRoot:tools.scratchRoot,runner:{},store,accessKey,
    missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const request=async (input,site=origin,cookie='')=>fetch(origin+path+'?copy=1',{headers:{Origin:site,Cookie:cookie},
    redirect:'manual',...input&&{method:'POST',body:new URLSearchParams(input)}});
  const post=async (url,fields)=>fetch(origin+url,{method:'POST',headers:{Origin:origin},redirect:'manual',body:new URLSearchParams(fields)});
  try{
    const anonymous=await request();
    assert.equal(anonymous.status,303);
    assert.equal(anonymous.headers.get('location'),'/studio/sign-in');
    const chosen=fields(await worker.preview(p,id,tools));
    assert.equal((await request(chosen)).status,401);
    const cookie=(await post('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
    assert.equal((await request(chosen,'https://example.invalid',cookie)).status,403);
    assert.equal((await request({...chosen,script:'extra'},origin,cookie)).status,400);
    assert.equal(worker.status(p,id).task,undefined);
    const approved=await request(chosen,origin,cookie);
    assert.equal(approved.status,303);
    const task=worker.status(p,id).task;
    assert.equal(approved.headers.get('location'),path+'?candidate=web-'+task.revision);
    assert.equal((await request(chosen,origin,cookie)).status,409);
    assert.equal(store.missions.list(p).length,0);
  }finally{
    const end=once(server,'close');server.close();server.closeAllConnections();await end;
  }
});

test('a creator can review, approve, inspect both runs, and return to play on a narrow screen',
  {skip:!chrome,timeout:90000},async t=>{
  const {store,worker,tools,p,work}=await demo(t);
  const id=await work();
  const path='/studio/projects/'+p+'/review-rounds/'+id;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  const accessKey=randomUUID();
  const server=createStudioServer({...tools,environmentScratchRoot:tools.scratchRoot,runner:{},store,accessKey,
    missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  try{
    const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    ui.setDefaultTimeout(12000);
    const errors=[];
    ui.on('pageerror',err=>errors.push(err.message));
    ui.on('response',res=>{if(res.status()>=400)errors.push(res.url().slice(-80))});
    ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push('network')});
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    const widths=async()=>{
      for(const width of [1280,812,375,320]){
        await ui.setViewportSize({width,height:812});
        assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
    };
    await ui.goto(origin+path);
    await widths();
    await ui.getByRole('link',{name:'Review a local adjustment'}).click();
    await ui.locator('.rr-build').waitFor();
    await ui.locator('.rr-build summary').first().click();
    await widths();
    await ui.locator('.rr-build [name=change]').selectOption('pickupRadius-7');
    await ui.locator('.rr-build [name=label]').fill('Seven metres <on deck>');
    await ui.locator('.rr-build [name=approved]').check();
    await ui.getByRole('button',{name:'Build and test copy'}).tap();
    await ui.locator('.rr-copy-result').waitFor({timeout:25000});
    await ui.locator('.rr-copy-result summary').click();
    assert.match(await ui.locator('.rr-copy-result').innerText(),/Seven metres <on deck>/u);
    assert.equal(await ui.locator('.rr-pilots li').count(),2);
    await widths();
    assert.equal(store.rounds.open(p,id).attempts.length,0);
    await ui.goto(origin+path);
    assert.equal(await ui.locator('.rr-copy-action').count(),0);
    assert.equal(await ui.locator('.rr-desk [name=candidate]').inputValue(),'web-'+worker.status(p,id).task.revision);
    await widths();
    await ui.getByRole('button',{name:'Compare versions'}).tap();
    await ui.getByRole('button',{name:'Try candidate'}).waitFor();
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();
    const end=once(server,'close');server.close();server.closeAllConnections();await end;
  }
});
