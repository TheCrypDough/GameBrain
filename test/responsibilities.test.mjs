import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { realpath, mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';

const projectFields={title:'Last stop',media:'film',description:'A station key falls into the gap.',creator:'Yard unit'};
const task={agentId:'planner',action:'plan',specialist:'Creative Director',instructions:'Review who gets the key.'};
const setup=async t=>{
  const temp=await mkdtemp(join(tmpdir(),'gb-crew-'));
  const dir=await realpath(temp);
  const path=join(dir,'studio.sqlite');
  const studio=openStudio(path);
  const files=join(dir,'library');
  const libraryFiles=createLibraryFiles({storageDirectory:files});
  const project=studio.createProject(projectFields);
  const m=studio.missions.create(project,{title:'Watch the key',goal:'Check where it lands.'});
  studio.missions.addTask(project,m,task);
  const db=new DatabaseSync(path);
  const crew=studio.missions.responsibilities;
  const book=()=>crew.open(project,m);
  const assign=changes=>crew.assign(project,{id:randomUUID(),mission:m,stamp:book().stamp,lead:'creative-director',trigger:'handoff',
    notices:'blockers',days:'7',evidence:'reports',outcome:'Keep the landing legible.',success:'Another viewer points out the key.',
    confirm:'yes',...changes});
  const act=(action='check',changes={},tools={})=>crew.check(project,m,{stamp:book().stamp,action,...changes},{libraryFiles,...tools});
  const change=(action,extra={})=>crew.change(project,m,{stamp:book().stamp,action,...extra});
  const pin=async()=>{
    await mkdir(files,{recursive:true});
    const line=Buffer.from('Keep the key visible until she turns around.');
    const sha256=createHash('sha256').update(line).digest('hex');
    const id=randomUUID();
    const asset=studio.library.save(null,{title:'Turn',label:'First'},{
      id,filename:'private-location.txt',kind:'document',preview:null,size:line.length,sha256});
    const file=join(files,id);
    await writeFile(file,line);
    studio.library.pin(project,asset.assetId,asset.versionId);
    return {...asset,line,file,sha256};
  };
  let closed=false;
  const stopStudio=()=>{if(!closed)studio.close();closed=true};
  t.after(async()=>{db.close();stopStudio();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  return {project,m,dir,path,db,studio,stopStudio,book,assign,act,change,crew,pin,libraryFiles};
};

test('a draft stays a draft, the responsibility observes only actual approvals, claims and reports',async t=>{
  const {studio,project,m,dir,book,assign,act,crew,db}=await setup(t);
  const {missions}=studio;
  const before=book();
  assert.throws(()=>assign({confirm:''}),{status:400});
  assert.throws(()=>assign({lead:'npc-writer'}),{status:400});
  assert.throws(()=>assign({stamp:'old'}),{status:409});
  assert.equal(assign(),m);
  assert.throws(()=>assign(),{status:409});
  assert.equal(before.contract,null);
  assert.equal(missions.claim(Date.now()),null);
  assert.equal(book().due,true);
  const result=await act();
  assert.equal(result.event.kind,'blocked');
  assert.match(result.event.evidence.detail,/approval/i);
  assert.ok(book().blocker);
  assert.equal(book().events[0].record.authorization,'Draft');
  missions.saveScope(project,{workspace:dir,mode:'mission',agentIds:['planner'],actions:['plan']});
  missions.authorize(project,m,'mission',missions.details(project,m).reviewKey);
  const at=Date.now();
  const lease=missions.claim(at);
  const leaseRow=()=>db.prepare('SELECT * FROM mission_run').get();
  const saved=leaseRow();
  assert.equal(book().mission.authorization,'Owner approved');
  assert.equal(book().due,true);
  await act();
  assert.deepEqual(leaseRow(),saved);
  assert.ok(missions.confirmSend(lease,at));
  missions.record(lease,{state:'completed',deliveryId:'private-receipt',answer:'Secret draft answer',nextAt:at+10},at+2);
  assert.equal((await act()).event.kind,'checked');
  assert.ok(book().blocker,'a check alone cannot clear a blocker');
  await assert.rejects(act('finish',{note:'Looked good'}),{status:409});
  const done=await act('resolve',{note:'I checked the report and saw the landing.'});
  assert.equal(done.event.kind,'resolved');
  assert.equal(done.event.record.steps[0].report,true);
  assert.equal(book().blocker,null);
  assert.equal(book().due,false);
  assert.equal((await act('finish',{note:'I accept the final check.'})).event.kind,'finished');
  assert.equal(book().state,'finished');
  assert.equal(crew.list(project).items[0].state,'finished');
  await assert.rejects(act(),{status:409});
  const trail=JSON.stringify(book().events);
  assert.doesNotMatch(trail,/private-receipt|Secret draft answer|lease_token|workspace|agent_id|gb-crew-/);
  assert.equal(studio.projectDetails(project).revisions.length,0);
});

test('the exact pin, on-disk digest, pause, repeated failures, expiry and owner resolution survive restart',async t=>{
  const {studio,project,m,book,assign,act,change,pin,crew,path,db}=await setup(t);
  const source=await pin();
  const spec={evidence:'asset',version:source.versionId,trigger:'daily'};
  const other=studio.createProject(projectFields);
  assert.throws(()=>crew.assign(other,{id:randomUUID(),...spec,mission:m,stamp:book().stamp}),{status:404});
  assert.throws(()=>assign({...spec,version:randomUUID()}),{status:409});
  assign(spec);
  const stamp=book().stamp;
  change('pause');
  assert.equal(book().state,'paused');
  assert.equal(studio.missions.details(project,m).state,'draft');
  await assert.rejects(act(),{status:409});
  assert.throws(()=>change('resume',{stamp}),{status:409});
  change('resume');
  const ok=await act();
  assert.equal(ok.event.evidence.sha256,source.sha256);
  assert.equal(book().due,false);
  studio.library.unpin(project,source.versionId);
  assert.match((await act()).event.evidence.detail,/pin/i);
  const blocker=book().blocker;
  assert.ok(blocker);
  await act();
  studio.library.pin(project,source.assetId,source.versionId);
  await writeFile(source.file,Buffer.alloc(source.line.length,65));
  assert.equal((await act('resolve',{note:'Assumed restored'})).event.kind,'blocked');
  assert.equal(book().blocker,blocker);
  assert.equal(book().state,'held');
  assert.equal(book().failures,3);
  await assert.rejects(act(),{status:409});
  assert.equal(crew.list(project).items[0].blocker,blocker);
  const again=openStudio(path);
  try {assert.deepEqual(again.missions.responsibilities.open(project,m),book())}finally{again.close()}
  change('resume');
  assert.equal(book().blocker,blocker);
  await writeFile(source.file,source.line);
  assert.equal((await act('resolve',{note:'Recovered the pinned original.'})).event.kind,'resolved');
  assert.equal(book().blocker,null);
  db.prepare('UPDATE crew_responsibility SET expires=? WHERE mission_id=?').run(Date.now()-1,m);
  assert.equal(book().state,'expired');
  await assert.rejects(act(),{status:409});
  change('renew',{days:'7'});
  assert.equal(book().state,'active');
  assert.doesNotMatch(JSON.stringify(book()),/private-location|Turn around|gb-crew-/);
});

test('a project or owner change while evidence is being read cannot earn a check',async t=>{
  const {studio,m,project,assign,pin,book,act,change,libraryFiles}=await setup(t);
  const asset=await pin();
  assign({evidence:'asset',version:asset.versionId});
  const earlier=book();
  await assert.rejects(act('check',{}, {libraryFiles:{async verify(ref) {
    assert.equal(ref.id,asset.versionId);
    await libraryFiles.verify(ref);
    studio.library.unpin(project,asset.versionId);
  }}}),{status:409});
  assert.deepEqual(book().events,earlier.events);
  studio.library.pin(project,asset.assetId,asset.versionId);
  await assert.rejects(act('check',{}, {libraryFiles:{async verify() {change('pause')}}}),{status:409});
  change('resume');
  await assert.rejects(act('check',{}, {confirm(){throw new Error('session revoked')}}),/session revoked/);
  assert.equal(book().last,null);
  const active=book();
  const results=await Promise.allSettled([act('check',{stamp:active.stamp}),act('check',{stamp:active.stamp})]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(results.find(x=>x.status==='rejected').reason.status,409);
  assert.equal(book().last.serial,active.serial+1);
  assert.equal(studio.missions.details(project,m).state,'draft');
});

test('only active due work is flagged, blockers persist when paused and each handoff must really change',async t=>{
  const {project,studio,dir,m,book,assign,act,change}=await setup(t);
  const flags=()=>studio.studioOverview().attention.rows.filter(r=>['due','expired-check','blocker'].includes(r.kind)).map(r=>r.kind);
  const room=()=>studio.floor().rooms[0].alerts;
  const {missions}=studio;
  missions.saveScope(project,{workspace:dir,mode:'yolo',agentIds:['planner'],actions:['plan']});
  missions.authorize(project,m,'yolo',missions.details(project,m).reviewKey);
  assign({notices:'each'});
  assert.deepEqual(flags(),['due']);
  assert.deepEqual(room(),{due:1});
  assert.equal(book().mission.authorization,'Scoped YOLO');
  change('pause');
  assert.deepEqual(flags(),[]);
  change('resume');
  await act();
  assert.deepEqual(flags(),['blocker']);
  assert.deepEqual(room(),{blocker:1});
  assert.equal(book().due,false);
  change('pause');
  assert.deepEqual(flags(),['blocker']);
  const at=Date.now(),lease=missions.claim(at);
  assert.ok(missions.confirmSend(lease,at));
  missions.record(lease,{state:'completed',answer:'Ready.',nextAt:at+1},at+1);
  change('resume');
  assert.equal(book().due,true);
  await act('resolve',{note:'Read the report.'});
  assert.deepEqual(flags(),[]);
  assert.equal(book().due,false);
  missions.setPaused(project,m,true);
  assert.deepEqual(flags(),['due']);
  assert.equal(book().due,true);
  await act();
  assert.equal(book().mission.state,'paused');
  assert.deepEqual(flags(),[]);
});

for(const evidence of ['web','video'])test('check the actual '+evidence+' bytes and keep the previous approval separate',async t=>{
  const {studio,book,assign,act,project,dir,m}=await setup(t);
  assign({trigger:'revision',notices:'each',evidence});
  const webBuilds=createWebBuilds({sourceDirectory:dir,storageDirectory:join(dir,'web')});
  const reviewMedia=createReviewMedia({sourceDirectory:dir,storageDirectory:join(dir,'films')});
  const tools={webBuilds,reviewMedia};
  await mkdir(join(dir,'play'));
  await writeFile(join(dir,'play','index.html'),'<title>The key</title><p>The turn</p>');
  // Container signature only. This exercises identity and storage, not playback.
  await writeFile(join(dir,'private.mp4'),Buffer.from('0000ftypisom0000000000000000000'));
  let file;
  async function add(label){
    const fields={label,notes:'Keep this private.'};
    if (evidence==='web') return webBuilds.attach('play',build=>{
      file=join(dir,'web',build.id,'index.html');
      return studio.addRevision(project,{...fields,destination:'browser'},null,null,build);
    });
    return reviewMedia.attach('private.mp4',clip=>{
      file=join(dir,'films',clip.id);
      return studio.addRevision(project,{...fields,destination:'watch'},null,clip);
    });
  }
  assert.equal((await act('check',{},tools)).event.kind,'blocked');
  const a=await add('A');
  assert.equal(book().due,true);
  const first=await act('resolve',{note:'Restored the local copy.'},tools);
  assert.equal(first.event.evidence.revision,a);
  assert.equal(first.event.evidence.ok,true);
  assert.equal(book().due,false);
  const b=await add('B');
  assert.equal(book().due,true);
  assert.equal(studio.floor().rooms[0].alerts.due,1);
  assert.equal(book().last.evidence.revision,a);
  assert.equal((await act('check',{},tools)).event.evidence.revision,b);
  await writeFile(file,'changed');
  assert.equal((await act('finish',{note:'Unverified guess.'},tools)).event.kind,'blocked');
  assert.equal(book().state,'active');
  assert.ok(book().blocker);
  assert.equal(studio.missions.details(project,m).state,'draft');
  assert.equal(studio.projectDetails(project).revisions.some(v=>v.decision==='accepted'),false);
});

test('time-based checks compare the last proof, expire, and page their retained trail',async t=>{
  const {pin,assign,act,book,db,m,project,crew,studio}=await setup(t);
  const asset=await pin();
  assign({trigger:'weekly',notices:'each',days:'30',evidence:'asset',version:asset.versionId});
  const alerts=()=>studio.floor().rooms[0].alerts;
  await act();
  assert.deepEqual(alerts(),{});
  db.prepare('UPDATE crew_check SET at=? WHERE mission_id=? AND serial=2').run(Date.now()-8*86400000,m);
  assert.equal(book().due,true);
  assert.deepEqual(alerts(),{due:1});
  for(let i=0;i<12;i++)await act();
  assert.equal(book().events.length,12);
  assert.equal(crew.open(project,m,2).events.at(-1).kind,'assigned');
  db.prepare('UPDATE crew_responsibility SET expires=? WHERE mission_id=?').run(Date.now()-1,m);
  assert.deepEqual(alerts(),{'expired-check':1});
  assert.equal(book().due,false);
});

test('a 124 project opens at 125 with its exact tasks, scope and pinned material',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-before-responsibility-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const path=join(dir,'studio.sqlite');
  const before=openStudio(path);
  const p=before.createProject(projectFields);
  const m=before.missions.create(p,{title:'One bell',goal:'Lights out.'});
  before.missions.addTask(p,m,task);
  const version=before.library.save(null,{title:'The station',label:'A'},{id:randomUUID(),
    kind:'document',filename:'read.txt',preview:null,sha256:'4'.repeat(64),size:22});
  before.library.pin(p,version.assetId,version.versionId);
  before.missions.saveScope(p,{workspace:dir,mode:'mission',agentIds:['planner'],actions:['plan']});
  const steps=before.missions.details(p,m).tasks;
  const permission=before.missions.scope(p);
  const pins=before.library.projectAssets(p);
  before.close();
  const old=new DatabaseSync(path);
  old.exec('DROP TABLE crew_check; DROP TABLE crew_responsibility; PRAGMA user_version=124;');
  old.close();
  const current=openStudio(path);
  try{
    assert.deepEqual(current.library.projectAssets(p),pins);
    assert.deepEqual(current.missions.details(p,m).tasks,steps);
    assert.deepEqual(current.missions.scope(p),permission);
    assert.equal(current.missions.responsibilities.open(p,m).contract,null);
  }finally{current.close()}
});

test('a local worker sends only its approved task, a handoff can reopen a due check',async t=>{
  const {createMissionWorker}=await import('../src/mission-worker.mjs');
  const {assign,studio,project,m,dir,book,act,change}=await setup(t);
  const {missions}=studio;
  missions.saveScope(project,{workspace:dir,mode:'mission',agentIds:['planner'],actions:['plan']});
  assign({outcome:'Private tracking only',notices:'each'});
  const sent=[];
  let at=Date.now();
  const worker=createMissionWorker({missions,clock:()=>at,runner:{
    async queue(request){sent.push(request);return {deliveryId:'tracked'}},
    async delivery(){return {id:'tracked',status:'completed',answer:'The light moved.'}}
  }});
  assert.equal(await worker.tick(),false);
  missions.authorize(project,m,'mission',missions.details(project,m).reviewKey);
  await worker.tick();
  assert.equal(sent.length,1);
  assert.doesNotMatch(JSON.stringify(sent[0]),/Private tracking only/);
  assert.equal(sent[0].action,'plan');
  const asked=(await act()).event;
  assert.equal(asked.record.steps[0].state,'queued');
  assert.deepEqual(asked.record.allowed,['plan']);
  assert.equal(asked.kind,'blocked');
  change('pause');
  at+=5000;
  await worker.tick();
  assert.equal(book().mission.steps[0].state,'completed');
  change('resume');
  assert.equal(book().due,true);
  assert.equal((await act('resolve',{note:'Reviewed the report.'})).event.kind,'resolved');
  assert.equal(await worker.tick(),false);
  assert.equal(sent.length,1);
});

async function host(t,context) {
  const {studio,libraryFiles,project,m}=context;
  const accessKey=randomUUID();
  const server=createStudioServer({store:studio,runner:{},accessKey,missionDispatch:false,libraryFiles}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const closed=once(server,'close');server.close();server.closeAllConnections();await closed});
  const origin='http://127.0.0.1:'+server.address().port;
  const base=`/studio/projects/${project}`;
  const target=base+'/missions/'+m+'/responsibility';
  let cookie='';
  const call=(path,fields,from=origin)=>fetch(origin+path,{headers:{origin:from,cookie},redirect:'manual',
    ...(fields?{method:'POST',body:new URLSearchParams(fields)}:{})});
  const signIn=async()=>{
    const result=await call('/studio/sign-in',{key:accessKey});
    cookie=result.headers.get('set-cookie').split(';')[0];
  };
  return {call,origin,signIn,base,target,accessKey};
}

test('a signed-in owner can capture private intent exactly once without introducing executable work',async t=>{
  const data=await setup(t);
  const {studio,project,crew}=data;
  const {call,base,signIn}=await host(t,data);
  const path=base+'/responsibilities';
  const input={action:'assign',title:'Across the gap',id:randomUUID(),lead:'game-systems-lead',trigger:'daily',
    notices:'each',days:'1',evidence:'reports',confirm:'yes',outcome:'<img src=x>',success:'Talk to the conductor.'};
  assert.equal((await call(path)).status,303);
  assert.equal((await call(path,input)).status,401);
  await signIn();
  assert.equal((await call(path,input,'https://example.org')).status,403);
  assert.equal((await call(path,{...input,credentials:'not expected'})).status,400);
  assert.equal((await call(path,{...input,confirm:''})).status,400);
  const response=await call(path,input);
  assert.equal(response.status,303);
  const link=response.headers.get('location');
  assert.equal((await call(path,input)).status,409);
  const body=await(await call(link)).text();
  assert.match(body,/&lt;img src=x&gt;/);
  assert.doesNotMatch(body,/<img src=x>/);
  const items=crew.list(project).items;
  assert.equal(items.length,1);
  const mission=studio.missions.details(project,items[0].id);
  assert.equal(mission.state,'draft');
  assert.deepEqual(mission.tasks,[]);
  assert.equal(studio.missions.claim(Date.now()),null);
  assert.ok((await(await call('/studio')).text()).includes('href="'+link+'"'));
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone discovers a missing pin, follows the inbox and verifies recovery without touching mission controls',
 {skip:!chrome},async t=>{
  const data=await setup(t);
  const {studio,project,m,pin,book}=data;
  const {base,origin,target,accessKey}=await host(t,data);
  const source=await pin();
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const ui=await b.newPage({viewport:{width:375,height:812},hasTouch:true});
    ui.setDefaultTimeout(5000);
    const errors=[];
    ui.on('pageerror',error=>errors.push(error.message));
    ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('network')});
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    async function click(label) {
      const button=ui.getByRole('button',{name:label,exact:true});
      await button.waitFor();
      const original=await ui.locator('[name=stamp]').first().inputValue();
      const [sent]=await Promise.all([ui.waitForResponse(r=>r.request().method()==='POST' && r.url()===origin+target),button.tap()]);
      assert.equal(sent.status(),303);
      await ui.waitForFunction(previous=>{
        const field=document.querySelector('.rc-studio [name=stamp]');
        return field && field.value!==previous;
      },original);
      await ui.waitForLoadState();
    }
    await ui.goto(origin+base+'/missions/'+m);
    await ui.getByRole('link',{name:'Crew responsibility',exact:true}).click();
    await ui.waitForURL(origin+target);
    const small=async()=>{
      for(const width of [320,720,1160,375]){
        await ui.setViewportSize({width,height:812});
        assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
    };
    await small();
    const field=name=>ui.locator('.rc-studio [name="'+name+'"]');
    await field('lead').selectOption('cinematics-editorial-lead');
    await field('outcome').fill('Keep the cut on the first beat.');
    await field('evidence').selectOption('asset/'+source.versionId);
    await field('success').fill('Listen to the first beat.');
    await field('confirm').check();
    await click('Save responsibility');
    await ui.locator('[data-rc-state=active]').waitFor();
    studio.library.unpin(project,source.versionId);
    await ui.reload();
    await click('Check now');
    await ui.locator('[data-rc-state=blocked]').waitFor();
    await small();
    await ui.goto(origin+'/studio');
    await ui.locator('a[href="'+target+'"]').click();
    assert.ok(book().blocker);
    await click('Pause checks');
    await click('Resume checks');
    studio.library.pin(project,source.assetId,source.versionId);
    await ui.reload();
    await ui.locator('.rc-decision summary').tap();
    await field('note').fill('I checked the first beat.');
    await click('Verify and resolve');
    await ui.locator('[data-rc-state=active]').waitFor();
    assert.equal(book().blocker,null);
    assert.equal(book().last.evidence.sha256,source.sha256);
    await ui.locator('.rc-events summary').first().tap();
    await small();
    assert.equal(studio.missions.details(project,m).state,'draft');
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
});

test('the assignment form and approval history render an ISO mission time in both approval modes',async t=>{
  const data=await setup(t);
  const {studio,project,m,dir,crew}=data;
  const {base,signIn,call}=await host(t,data);
  const {missions}=studio;
  await signIn();
  for(const mode of ['mission','yolo']){
    const id=mode==='mission'?m:missions.create(project,{title:'Listen',goal:'Hear the cue.'});
    if(id!==m)missions.addTask(project,id,task);
    missions.saveScope(project,{workspace:dir,mode,agentIds:['planner'],actions:['plan']});
    missions.authorize(project,id,mode,missions.details(project,id).reviewKey);
    const path=base+'/missions/'+id+'/responsibility';
    const consent=mode==='mission'?/Owner approved/:/Scoped YOLO/;
    const see=async()=>{
      const response=await call(path);
      assert.equal(response.status,200);
      const body=await response.text();
      assert.match(body,consent);
      assert.ok(body.includes(crew.open(project,id).mission.approvedAt));
      return body;
    };
    assert.match(await see(),/Save responsibility/);
    crew.assign(project,{id:randomUUID(),mission:id,stamp:crew.open(project,id).stamp,lead:'project-lead',
      trigger:'handoff',notices:'each',days:'7',evidence:'reports',outcome:'Hear the cue.',success:'Play it twice.',confirm:'yes'});
    assert.match(await see(),/Check history/);
  }
});

async function source(t,mode='mission') {
  const data=await setup(t);
  const {pin,assign,act,studio,project,m,dir}=data;
  const files=await pin();
  assign({evidence:'asset',version:files.versionId});
  const proof=await act();
  assert.equal(proof.event.kind,'checked');
  const {missions}=studio;
  const peer=missions.twoLeads;
  const target=()=>peer.open(project,m);
  const get=id=>peer.open(project,m,id);
  const save=extra=>peer.save(project,m,{id:randomUUID(),stamp:target().stamp,
    other:'cinematics-editorial-lead',checkpoint:'Mira turned her head on the bell.',
    correction:'Keep two silent beats before the next cut.',approved:'yes',...extra});
  const draft=(id,extra={})=>peer.draft(project,m,id,{stamp:get(id).stamp,allow:'yes',...extra},()=>{});
  const scope=()=>missions.saveScope(project,{workspace:dir,mode,agentIds:['gamebrain-ollama-specialist'],actions:['plan']});
  return {...data,files,peer,missions,target,get,save,draft,scope};
}

test('only an active verified check and a distinct second lead can form a new brief',async t=>{
  const {project,m,book,act,peer,get,save,target,change,draft,studio}=await source(t);
  const other=studio.createProject(projectFields);
  assert.throws(()=>peer.open(other,m),{status:404});
  assert.equal(target().ready,true);
  assert.throws(()=>save({other:'creative-director'}),{status:400});
  assert.throws(()=>save({other:'npc-writer'}),{status:400});
  assert.throws(()=>save({approved:''}),{status:400});
  const id=save();
  const v=get(id);
  assert.deepEqual(v.entry.roles,['creative-director','cinematics-editorial-lead']);
  assert.equal(v.entry.check,book().last.serial);
  assert.deepEqual(Object.keys(v.entry.words),['brief','checkpoint','correction']);
  assert.equal(v.entry.words.brief,'Keep the landing legible.');
  assert.equal(v.entry.current,true);
  assert.throws(()=>draft(id),{status:409});
  const newer=save({correction:'Hold for two beats and wait for her glance.'});
  assert.equal(get(id).entry.current,false);
  assert.equal(get(newer).entry.current,true);
  assert.throws(()=>save({stamp:v.stamp}),{status:409});
  await act();
  assert.equal(get(newer).entry.current,false);
  assert.equal(target().ready,true);
  change('pause');
  assert.equal(target().ready,false);
  assert.throws(()=>save(),{status:409});
});

test('the independent planning missions are sealed and an owner change prevents a stale send',async t=>{
  const {project,m,book,get,save,draft,scope,missions,change}=await source(t);
  scope();
  const id=save();
  assert.throws(()=>draft(id,{stamp:'old'}),{status:409});
  const plan=draft(id);
  const details=missions.details(project,plan);
  const {tasks}=details;
  assert.equal(tasks.length,2);
  assert.equal(details.state,'draft');
  assert.equal(missions.claim(Date.now()),null);
  assert.throws(()=>missions.removeTask(project,plan,tasks[0].id),{status:409});
  assert.throws(()=>missions.addTask(project,plan,task),{status:409});
  assert.equal(book().mission.id,m);
  for(const [i,t] of tasks.entries()){
    assert.equal(t.action,'plan');
    const input=JSON.parse(t.input);
    assert.equal(input.specialistSkill.id,'gamebrain-'+get(id).entry.roles[i]);
    assert.deepEqual(JSON.parse(input.specialistWork.brief),get(id).entry.words);
    assert.doesNotMatch(t.input,/Last stop|station key|private-location|Keep the key visible|Another viewer|Watch the key/);
  }
  missions.authorize(project,plan,'mission',details.reviewKey);
  const at=Date.now();
  const first=missions.claim(at);
  assert.equal(first.id,tasks[0].id);
  assert.equal(missions.confirmSend(first,at),true);
  assert.ok(missions.dispatchInput(first).taskId);
  assert.match(missions.dispatchInput({...first,goal:'Change the goal.'}).blockedReason,/brief/);
  assert.match(missions.dispatchInput({...first,input:'{}'}).blockedReason,/brief/);
  missions.record(first,{state:'completed',answer:'Do not show this first proposal.',nextAt:at+1},at+1);
  const second=missions.claim(at+2);
  assert.equal(second.id,tasks[1].id);
  assert.doesNotMatch(JSON.stringify(missions.dispatchInput(second)),/Do not show/);
  change('pause');
  assert.match(missions.dispatchInput(second).blockedReason,/brief/i);
  assert.equal(get(id).entry.current,false);
});

test('new feedback before approval blocks old work and a stale proposal can never take the place of canon',async t=>{
  const {save,scope,project,draft,missions,get,act}=await source(t);
  scope();
  const id=save();
  const work=draft(id);
  const reviewed=missions.details(project,work).reviewKey;
  await act();
  assert.throws(()=>missions.authorize(project,work,'mission',reviewed),{status:409});
  assert.equal(missions.details(project,work).state,'draft');
  assert.equal(get(id).entry.current,false);
});

const reviewGrade={source:'exercise',arepeated:'no',ainvented:'no',atest:'yes',
  brepeated:'yes',binvented:'unclear',btest:'no',note:'Keep the bell. Check the second cue again.'};

test('rehearsal and private verdict stay attached to one immutable brief, with pagination and no requests',async t=>{
  const {project,m,peer,get,save,book,missions,db,scope}=await source(t);
  const original=book();
  const id=save();
  const v=()=>get(id);
  const rehearse=(first,second)=>peer.practice(project,m,id,{first,second,stamp:v().stamp});
  const assess=extra=>peer.assess(project,m,id,{...reviewGrade,stamp:v().stamp,...extra});
  assert.throws(()=>rehearse('Same',' '),{status:400});
  assert.throws(()=>assess(),{status:409});
  const old=v().stamp;
  rehearse('Try the echo.','Too soon.');
  assert.throws(()=>assess({stamp:old}),{status:409});
  assert.throws(()=>rehearse('overwrite','overwrite'),{status:409});
  assert.throws(()=>assess({source:'team'}),{status:409});
  assert.throws(()=>assess({brepeated:'maybe'}),{status:400});
  assert.throws(()=>assess({atest:undefined}),{status:400});
  assert.throws(()=>assess({note:' '}),{status:400});
  assert.equal(v().exercise.review,null);
  assess();
  const expected=v().exercise;
  assert.deepEqual(expected.review.decisions.map(d=>d.usable),[true,false]);
  assert.deepEqual(expected.lines,['Try the echo.','Too soon.']);
  assert.throws(()=>assess({note:'Different.'}),{status:409});
  assert.equal(v().team,null);
  assert.equal(book().stamp,original.stamp);
  assert.equal(missions.claim(Date.now()),null);
  for (let i=0;i<11;i++) save();
  const {history,more}=peer.open(project,m);
  assert.equal(history.length,10);
  assert.equal(more,true);
  assert.equal(peer.open(project,m,null,'2').history.at(-1).id,id);
  assert.deepEqual(v().exercise,expected);
  assert.equal(v().entry.current,false);
  scope();
  db.prepare('UPDATE lead_exercise SET first=? WHERE brief=?').run('Overwritten',id);
  assert.throws(()=>get(id),{status:409});
});

test('private two-lead handoff routes reject cross-project writes, held dispatch and unverified practice',async t=>{
  const data=await source(t);
  const {call,signIn,target}=await host(t,data);
  const {get,project,studio,scope}=data;
  const path=target+'/leads';
  const save={action:'save',id:randomUUID(),stamp:data.target().stamp,other:'marketing-audience-lead',
    checkpoint:'<img src=x> is a drawing',correction:'Try & repeat.',approved:'yes'};
  assert.equal((await call(path)).headers.get('location'),'/studio/sign-in');
  assert.equal((await call(path,save)).status,401);
  await signIn();
  assert.equal((await call(path,save,'https://example.org')).status,403);
  assert.equal((await call(path,{...save,secret:'hidden'})).status,400);
  assert.equal((await call(path)).status,200);
  const entry=path+'/'+save.id;
  assert.equal((await call(path,save)).headers.get('location'),entry);
  const other=studio.createProject(projectFields);
  assert.equal((await call(entry.replace(project,other))).status,404);
  assert.equal((await call(path+'?page=0')).status,400);
  const html=await (await call(entry)).text();
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img src=x>|private-location\.txt/);
  assert.match(html,/Dispatch is held/);
  scope();
  const updated=()=>({stamp:get(save.id).stamp});
  assert.equal((await call(entry,{...updated(),action:'draft',allow:'yes'})).status,409);
  assert.equal((await call(entry,{...updated(),action:'assess',...reviewGrade,source:'team'})).status,409);
  const practice={...updated(),action:'practice',first:'Try a pause',second:'Go now'};
  assert.equal((await call(entry,practice)).headers.get('location'),entry+'#exercise');
  assert.equal((await call(entry,practice)).status,409);
  const review={...updated(),action:'assess',...reviewGrade};
  assert.equal((await call(entry,review)).headers.get('location'),entry+'#exercise');
  assert.equal((await call(entry,review)).status,409);
  data.change('pause');
  const held=await (await call(entry)).text();
  assert.match(held,/This brief is read only/);
  assert.match(held,/Keep the bell/);
  assert.doesNotMatch(held,/value="draft"|value="assess"|value="practice"/);
});

test('a phone can rehearse two roles, spot a repeated mistake and return to the source without a provider',
  {skip:!chrome},async t=>{
  const data=await source(t);
  const {origin,target,accessKey}=await host(t,data);
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try {
    const ui=await b.newPage({viewport:{width:375,height:812},hasTouch:true});
    const errors=[];
    ui.on('pageerror',e=>errors.push(String(e)));
    ui.on('request',r=>{if (!r.url().startsWith(origin+'/'))errors.push('network')});
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    await ui.goto(origin+target);
    await ui.getByRole('link',{name:'Brief two leads'}).click();
    const field=name=>ui.locator('.rc-duo [name="'+name+'"]');
    const tap=label=>ui.getByRole('button',{name:label,exact:true}).tap();
    const sizes=async()=>{
      for (const width of [320,800,1250,375]){
        await ui.setViewportSize({width,height:812});
        assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
    };
    await sizes();
    await field('other').selectOption('cinematics-editorial-lead');
    await field('checkpoint').fill('The glance was too quick.');
    await field('correction').fill('Hold two beats.');
    await field('approved').check();
    await tap('Save private brief');
    await ui.locator('.rc-material').waitFor();
    await sizes();
    await field('first').fill('Hold longer, then ask when the turn felt right.');
    await field('second').fill('Cut immediately.');
    await tap('Save practice replies');
    await ui.locator('#exercise').waitFor();
    for(const [name,value] of Object.entries(reviewGrade)){
      if (name==='note') await field(name).fill(value);
      else if(name!=='source') await field(name).selectOption(value);
    }
    await tap('Save practice review');
    await ui.locator('#exercise .rc-last').waitFor();
    await sizes();
    assert.deepEqual(await ui.locator('#exercise .rc-pair strong').allTextContents(),['Ready to try','Needs another pass']);
    await ui.reload();
    assert.ok((await ui.locator('#exercise').innerText()).includes(reviewGrade.note));
    await ui.locator('.rc-head a').first().click();
    await ui.waitForURL(origin+target);
    assert.deepEqual(errors,[]);
    assert.equal(data.missions.claim(Date.now()),null);
  } finally {await b.close()}
});

test('a saved check survives the upgrade from 125 and each rehearsal survives reopening',async t=>{
  const {path,project,m,db,stopStudio,book}=await source(t);
  const checkpoint=book().last;
  stopStudio();
  db.exec('DROP TABLE lead_verdict; DROP TABLE lead_exercise; DROP TABLE lead_work; DROP TABLE lead_brief; PRAGMA user_version=125;');
  const next=openStudio(path);
  const id=randomUUID();
  try {
    assert.deepEqual(next.missions.responsibilities.open(project,m).last,checkpoint);
    const desk=next.missions.twoLeads;
    desk.save(project,m,{id,stamp:desk.open(project,m).stamp,other:'audio-performance-lead',approved:'yes',
      checkpoint:'Bell three',correction:'Keep the exact pitch.'});
    desk.practice(project,m,id,{stamp:desk.open(project,m,id).stamp,first:'One',second:'Two'});
    desk.assess(project,m,id,{stamp:desk.open(project,m,id).stamp,...reviewGrade});
  } finally {next.close()}
  const final=openStudio(path);
  try {
    const view=final.missions.twoLeads.open(project,m,id);
    assert.equal(view.entry.check,checkpoint.serial);
    assert.equal(view.entry.current,true);
    assert.equal(view.exercise.review.note,reviewGrade.note);
    assert.equal(view.team,null);
  } finally {final.close()}
});
