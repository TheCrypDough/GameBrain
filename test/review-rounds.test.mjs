import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { realpath, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';

const fields={creator:'Studio',title:'Crossing the water',media:'game',description:'Read the sky before leaving port.'};
const sourceNotes={
  intent:'Help a new player reach the lighthouse.',
  strength:'Preserve the silver ripples beneath the signal.',
  visual:'3',feel:'2',confirm:'yes'
};
const problems=[
  {title:'Turn',observed:'After the first turn the beam is behind me.',expected:'I see a reflection to the left.'},
  {title:'Sound',observed:'Turn away and the bell is inaudible.',expected:'Keep the bell just above the waves.'},
  {title:'Sign',observed:'After sunset the name is illegible.',expected:'The beacon name stays readable.'}
];
const plan={change:'Add one soft reflection to the left.',test:'Turn away at sunset. Can you find your way back?',ready:'yes'};
const scores={visual:'4',feel:'4',kept:'yes',verdict:'candidate',notes:'The reflection stays on the water until I turn back.',confirm:'yes'};
const trials=problems.map(({title})=>({result:'passed',notes:'Confirmed in the second version. '+title}));

async function setup(t,media='game') {
  const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-review-round-')));
  const path=join(dir,'studio.sqlite');
  const store=openStudio(path);
  let closed=false;
  const close=()=>{if(!closed)store.close();closed=true};
  t.after(async()=>{close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  const p=store.createProject({...fields,media});
  const other=store.createProject({...fields,media,title:'Crossing again'});
  const webBuilds=createWebBuilds({sourceDirectory:dir,storageDirectory:join(dir,'web')});
  const reviewMedia=createReviewMedia({sourceDirectory:dir,storageDirectory:join(dir,'movies')});
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const tools={webBuilds,reviewMedia,libraryFiles};
  const rounds=store.rounds;
  await mkdir(join(dir,'play'));
  const paths=new Map();
  async function add(label,project=p,text=label,kind=media==='game'?'web':'video') {
    const base={label,notes:'Private note.'};
    if(kind==='web'){
      await writeFile(join(dir,'play','index.html'),'<title>The light</title><p>'+text+'</p>');
      return webBuilds.attach('play',build=>{
        const id=store.addRevision(project,{...base,destination:'browser'},null,null,build);
        paths.set(id,join(dir,'web',build.id,'index.html'));
        return id;
      });
    }
    // Container fixture for integrity checks only. Playback uses real media in the separate tour.
    await writeFile(join(dir,'cut.mp4'),Buffer.from('0000ftypisom0000000000000000000'+text));
    return reviewMedia.attach('cut.mp4',clip=>{
      const id=store.addRevision(project,{...base,destination:'watch'},null,clip);
      paths.set(id,join(dir,'movies',clip.id));
      return id;
    });
  }
  const a=await add('A');
  const key=(id,project=p)=>rounds.list(project).sources.find(s=>s.revision===id).key;
  const form=(id=a,project=p)=>rounds.prepare(project,key(id,project));
  const initial=(extra={})=>({id:randomUUID(),source:key(a),stamp:form().stamp,problems,...sourceNotes,...extra});
  const start=(extra={},opt=tools)=>rounds.start(p,initial(extra),opt);
  const open=(id,candidate)=>rounds.open(p,id,candidate);
  const ready=(id,extra={})=>rounds.ready(p,id,{stamp:open(id).stamp,primary:open(id).issues[0].id,...plan,...extra});
  const grade=async(id,b,extra={},opt=tools)=>rounds.compare(p,id,{stamp:open(id,key(b)).stamp,candidate:key(b),results:trials,...scores,...extra},opt);
  return {dir,path,store,close,p,other,rounds,tools,add,paths,a,key,form,initial,start,open,ready,grade};
}

test('one owner request can group three existing or new findings and preserve the earlier build in Workbench',async t=>{
  const {store,p,other,rounds,a,key,form,initial,tools,start,open,ready,grade,add}=await setup(t);
  const finding=store.workbench.add(p,a,{...problems[0],id:randomUUID()},null);
  const item=initial({problems:[{finding},...problems.slice(1)]});
  assert.equal(form().findings[0].id,finding);
  assert.throws(()=>rounds.prepare(other,key(a)),{status:404});
  assert.equal((await rounds.start(p,item,tools)),item.id);
  const id=item.id;
  assert.equal(open(id).state,'intent');
  assert.throws(()=>rounds.open(other,id),{status:404});
  assert.equal(store.workbench.list(p,a,1).rows.length,3);
  assert.equal(open(id).issues[0].id,finding);
  assert.equal(open(id).strength,sourceNotes.strength);
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.missions.claim(Date.now()),null);
  const b=await add('B');
  await assert.rejects(()=>grade(id,b),{status:409});
  const old=open(id).stamp;
  assert.throws(()=>ready(id,{primary:randomUUID()}),{status:400});
  assert.throws(()=>ready(id,{ready:''}),{status:400});
  ready(id);
  assert.equal(open(id).state,'ready');
  assert.throws(()=>ready(id),{status:409});
  await assert.rejects(()=>grade(id,b,{stamp:old}),{status:409});
  assert.equal(store.missions.claim(Date.now()),null);
  const comparison=await grade(id,b);
  const record=store.comparisons.get(p,comparison);
  assert.equal(record.baseline_id,a);
  assert.equal(record.candidate_id,b);
  assert.equal(record.verdict,'candidate');
  const entry=open(id);
  assert.equal(entry.before.visual,3);
  assert.equal(entry.before.feel,2);
  assert.equal(entry.attempts[0].after.visual,4);
  assert.equal(entry.attempts[0].qualifies,true);
  assert.equal(entry.attempts[0].source.revision,b);
  assert.equal(entry.attempts[0].comparison,comparison);
  for(const issue of entry.issues){
    const {retests}=store.workbench.details(p,issue.id);
    assert.equal(retests.length,1);
    assert.equal(retests[0].result,'passed');
    assert.equal(retests[0].revision_id,b);
  }
  await assert.rejects(()=>grade(id,b),{status:409});
  const c=await add('C');
  await grade(id,c,{visual:'5',feel:'1',verdict:'baseline',results:[trials[0],{result:'failed',notes:'Lost the bell.'},trials[2]]});
  const next=open(id);
  assert.equal(next.attempts.length,2);
  assert.equal(next.attempts[0].qualifies,false);
  assert.equal(next.attempts[1].comparison,comparison);
  assert.equal(store.comparisons.get(p,comparison).verdict,'candidate');
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.projectDetails(p).revisions.length,3);
});

test('film review refuses identical versions, wrong media, missing files and stale claims without partial retest writes',async t=>{
  const {store,p,other,a,rounds,tools,paths,key,initial,open,start,ready,grade,add}=await setup(t,'film');
  const before=initial();
  assert.equal(rounds.list(p).sources[0].kind,'video');
  await assert.rejects(()=>rounds.start(p,before),{status:409});
  await assert.rejects(()=>start({confirm:''}),{status:400});
  await assert.rejects(()=>start({feel:'6'}),{status:400});
  await assert.rejects(()=>start({problems:[]}),{status:400});
  await assert.rejects(()=>start({problems:[...problems,problems[0]]}),{status:400});
  await assert.rejects(()=>start({problems:[problems[0],{...problems[0],title:'Another'}]}),{status:400});
  assert.equal(store.workbench.list(p,a,1).rows.length,0);
  const trial=await rounds.start(p,before,tools);
  await assert.rejects(()=>rounds.start(p,before,tools),{status:409});
  ready(trial,{role:'film-director'});
  const same=await add('Same',p,'A');
  await assert.rejects(()=>grade(trial,same),{status:409});
  const web=await add('Game',p,'Interactive','web');
  assert.throws(()=>open(trial,key(web)),{status:409});
  const foreign=await add('Movie',other);
  assert.throws(()=>open(trial,key(foreign,other)),{status:409});
  const b=await add('B');
  await assert.rejects(()=>grade(trial,b,{results:[trials[0]]}),{status:400});
  await assert.rejects(()=>grade(trial,b,{results:[trials[0],trials[1],{result:'passed',notes:''}]}),{status:400});
  await assert.rejects(()=>grade(trial,b,{kept:'perhaps'}),{status:400});
  await assert.rejects(()=>grade(trial,b,{},{...tools,check(){throw new Error('Session expired')}}),/Session expired/);
  for(const id of [b,a]){
    await writeFile(paths.get(id),Buffer.from('0000ftypisom0000000000000000000!'));
    await assert.rejects(()=>grade(trial,b),{status:409});
    await writeFile(paths.get(id),Buffer.from('0000ftypisom0000000000000000000'+(id===b?'B':'A')));
  }
  assert.equal(open(trial).attempts.length,0);
  for(const problem of open(trial).issues)assert.deepEqual(store.workbench.details(p,problem.id).retests,[]);
  await grade(trial,b,{kept:'no'});
  assert.equal(open(trial).attempts[0].qualifies,false);
  assert.equal(open(trial).attempts[0].afterPlan,true);
});

async function recording(data,revision,text) {
  const {p,dir,store}=data;
  const bytes=Buffer.from(text);
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const id=randomUUID();
  const path=join(dir,'library',id);
  await mkdir(join(dir,'library'),{recursive:true});
  await writeFile(path,bytes);
  const snapshot={id,kind:'video',filename:'run.mp4',preview:'video/mp4',sha256,size:bytes.length};
  const pin=store.library.saveGameplayFootage(p,revision,snapshot,{inputSha256:sha256,durationSeconds:3});
  return {...pin,path,key:'clip-'+pin.versionId};
}

test('pinned gameplay, timed screenshot, touch-up and retest always use the selected recording',async t=>{
  const data=await setup(t);
  const {p,store,rounds,a,tools,add,ready,open}=data;
  const one=await recording(data,a,'A record');
  const other=await recording(data,a,'B record');
  const image={id:randomUUID(),size:34,sha256:'b'.repeat(64),type:'image/png'};
  const finding=store.workbench.add(p,a,{id:randomUUID(),...problems[0],frameMs:'250',clipId:one.versionId},image);
  assert.equal(rounds.prepare(p,one.key).findings.length,1);
  assert.equal(rounds.prepare(p,other.key).findings.length,0);
  assert.equal(rounds.prepare(p,data.key(a)).findings.length,0);
  const input=()=>({...sourceNotes,id:randomUUID(),source:one.key,stamp:rounds.prepare(p,one.key).stamp,problems:[{finding}]});
  await assert.rejects(()=>rounds.start(p,input(),tools),{status:409});
  const checked=[];
  const verify={...tools,workbenchFiles:{async verify(v){checked.push(v.id)}}};
  const id=await rounds.start(p,input(),verify);
  ready(id);
  const b=await add('B');
  const next=await recording(data,b,'C record');
  const compare=(opt=verify)=>rounds.compare(p,id,{candidate:next.key,stamp:open(id,next.key).stamp,
    ...scores,results:[trials[0]]},opt);
  const saved=open(id).stamp;
  assert.equal(open(id).source.version,one.versionId);
  assert.equal(open(id).issues[0].frame_ms,250);
  assert.deepEqual(open(id).candidates.map(o=>o.key),[next.key]);
  store.library.unpin(p,one.versionId);
  assert.equal(open(id).available,false);
  assert.notEqual(open(id).stamp,saved);
  assert.throws(()=>open(id,next.key),{status:409});
  store.library.pin(p,one.assetId,one.versionId);
  await writeFile(next.path,'! record');
  await assert.rejects(()=>compare(),{status:409});
  await writeFile(next.path,'C record');
  await assert.rejects(()=>compare(tools),{status:409});
  const result=await compare();
  assert.deepEqual(checked,[image.id,image.id]);
  assert.equal(store.comparisons.get(p,result).verdict,'candidate');
  assert.equal(open(id).attempts[0].source.version,next.versionId);
});

async function host(t,data,extras={}) {
  const accessKey=randomUUID();
  const server=createStudioServer({...data.tools,...extras,runner:{},store:data.store,accessKey,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const done=once(server,'close');server.close();server.closeAllConnections();await done});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+data.p;
  const root=base+'/review-rounds';
  let cookie='';
  const send=(path,input,site=origin)=>fetch(origin+path,{headers:{Origin:site,Cookie:cookie},redirect:'manual',
    ...input&&{method:'POST',body:new URLSearchParams(input)}});
  const sign=async()=>{cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0]};
  return {origin,accessKey,base,root,send,sign};
}

test('private round forms check origin, project and exact observations, and a late failure rolls back every result',async t=>{
  const data=await setup(t);
  const {p,other,a,store,rounds,initial,start,ready,open,add,grade,path}=data;
  const {root,base,send,sign}=await host(t,data);
  const {problems:ignored,...fields}=initial({intent:'<img src=x>'});
  const input={...fields,title1:problems[0].title,observed1:'A private report',expected1:'A visible sign.'};
  assert.equal((await send(root)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(root,input)).status,401);
  await sign();
  assert.equal((await send(root,input,'https://example.org')).status,403);
  assert.equal((await send(root,{...input,token:'invalid'})).status,400);
  assert.equal((await send(root.replace(p,other),input)).status,404);
  assert.equal((await send(root+'?source='+fields.source)).status,200);
  const responses=await Promise.all([send(root,input),send(root,input)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[303,409]);
  const id=fields.id;
  const link=root+'/'+id;
  assert.equal((await send(link.replace(p,other))).status,404);
  assert.match(await (await send(link)).text(),/&lt;img src=x&gt;/);
  const record=open(id);
  const form={action:'ready',stamp:record.stamp,primary:record.issues[0].id,role:'qa-playtest-lead',...plan};
  assert.equal((await send(link,form)).status,303);
  assert.equal((await send(link,form)).status,409);
  assert.throws(()=>rounds.question(p,id,'film-director'),{status:409});
  const question=rounds.question(p,id,form.role);
  assert.ok(question.body.includes(sourceNotes.strength)&&question.body.includes(plan.change)&&question.body.includes(plan.test));
  assert.doesNotMatch(question.body,/private report|img src=x/);
  assert.equal((await send(base+'/team/film-director?round='+id)).status,409);
  const b=await add('B');
  const db=new DatabaseSync(path);
  try{
    db.exec("CREATE TRIGGER test_rollback BEFORE INSERT ON round_result BEGIN SELECT RAISE(ABORT,'rollback'); END");
    await assert.rejects(()=>grade(id,b,{results:[trials[0]]}),/rollback/);
    for(const table of ['workbench_retest','revision_comparison','round_result'])
      assert.equal(db.prepare('SELECT count(*) AS count FROM '+table).get().count,0);
    assert.equal(store.workbench.list(p,a,1).rows.length,1);
    db.exec('DROP TRIGGER test_rollback');
  }finally{db.close()}
  await grade(id,b,{results:[trials[0]]});
  assert.equal(open(id).attempts.length,1);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone can inspect a build, set the change, draft an unsent specialist question and retest without dispatch',
 {skip:!chrome},async t=>{
  const data=await setup(t);
  const {store,a,p,add,dir,rounds,key}=data;
  store.missions.saveScope(p,{workspace:dir,mode:'mission',agentIds:['gamebrain-ollama-specialist'],actions:['plan']});
  const {origin,accessKey,base,root}=await host(t,data);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try {
    const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    ui.setDefaultTimeout(6500);
    const errors=[];
    ui.on('pageerror',error=>errors.push(error.message));
    ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('network')});
    ui.on('response',r=>{if(r.status()>=400)errors.push(r.url().slice(-80))});
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    const by=name=>ui.locator('.rr-desk [name="'+name+'"]');
    const tap=name=>ui.getByRole('button',{name,exact:true}).tap();
    const follow=name=>ui.getByRole('link',{name,exact:true}).click();
    const fill=async entries=>{for(const [key,value] of Object.entries(entries))await by(key).fill(value)};
    const select=async entries=>{for(const [key,value] of Object.entries(entries))await by(key).selectOption(value)};
    const widths=async()=>{
      for(const width of [320,720,1120,375]){
        await ui.setViewportSize({width,height:812});
        assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
    };
    await ui.goto(origin+base+'/workbench');
    await follow('Revision rounds');
    await widths();
    await select({source:key(a)});
    await tap('Start a round');
    await ui.locator('.rr-start').waitFor();
    await widths();
    await fill({intent:sourceNotes.intent,strength:sourceNotes.strength,title1:problems[0].title,
      observed1:problems[0].observed,expected1:problems[0].expected});
    await select({visual:'3',feel:'2'});
    await by('confirm').check();
    await tap('Save request');
    await ui.locator('.rr-next').waitFor();
    const id=rounds.list(p).history[0].id;
    const path=origin+root+'/'+id;
    await ui.waitForURL(path);
    await widths();
    await fill({change:plan.change,test:plan.test});
    await select({role:'qa-playtest-lead'});
    await by('ready').check();
    await tap('Mark ready');
    await ui.locator('.rr-role summary').click();
    await follow('Draft a question');
    const message=await ui.locator('#ask-specialist [name=message]').inputValue();
    assert.ok(message.includes(plan.change));
    assert.doesNotMatch(message,/After the first turn/);
    assert.equal(store.missions.list(p).length,0);
    await add('B');
    await follow('revision round');
    await ui.waitForURL(path);
    await tap('Compare versions');
    await ui.locator('.rr-retest').waitFor();
    await widths();
    await ui.locator('.rr-stage:visible').waitFor();
    assert.equal(await ui.locator('.rr-stage iframe').count(),0);
    await by('note1').fill('Keep this draft.');
    const current=ui.frameLocator('.rr-stage iframe').locator('p');
    await tap('Try original');
    assert.equal(await current.innerText(),'A');
    await tap('Try candidate');
    assert.equal(await current.innerText(),'B');
    assert.equal(await ui.locator('.rr-stage iframe').count(),1);
    await widths();
    await tap('Stop preview');
    assert.equal(await ui.locator('.rr-stage iframe').count(),0);
    assert.equal(await by('note1').inputValue(),'Keep this draft.');
    await select({result1:'passed',visual:'4',feel:'4',kept:'yes',verdict:'candidate'});
    await fill({note1:'The reflection survived.',notes:scores.notes});
    await by('confirm').check();
    await tap('Save review');
    await ui.locator('.rr-outcome').waitFor();
    await widths();
    assert.match(await ui.locator('.rr-outcome').innerText(),/Every check passed/);
    await ui.reload();
    await follow('Open version comparison →');
    assert.equal(new URL(ui.url()).pathname,base+'/comparisons/'+rounds.open(p,id).attempts[0].comparison);
    assert.deepEqual(errors,[]);
    assert.equal(store.missions.list(p).length,0);
  }finally{await browser.close()}
});

for (const medium of ['video','clip'])test('a measured '+medium+' frame is available on its exact revision round', {
  skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG
},async t=>{
  const {createWorkbenchFiles}=await import('../src/workbench-files.mjs');
  const {execFileSync}=await import('node:child_process');
  const data=await setup(t,medium==='video'?'film':'game');
  const {store,a,p,dir,tools,rounds}=data;
  const workbenchFiles=createWorkbenchFiles(join(dir,'findings'));
  const bytes=execFileSync(process.env.GAMEBRAIN_FFMPEG||'ffmpeg',['-hide_banner','-v','error',
    '-f','lavfi','-i','testsrc2=s=320x180:r=24:d=1','-threads','1','-c:v','libvpx','-f','webm','-']);
  let key;
  if(medium==='video'){
    await writeFile(join(dir,'preview.webm'),bytes);
    const id=await tools.reviewMedia.attach('preview.webm',v=>store.addRevision(p,
      {label:'Real test frames',destination:'watch',notes:'Check the timing.'},null,v));
    key=data.key(id);
  }else{
    const id=randomUUID();
    await mkdir(join(dir,'library'));
    await writeFile(join(dir,'library',id),bytes);
    const sha256=createHash('sha256').update(bytes).digest('hex');
    const saved=store.library.saveGameplayFootage(p,a,{id,kind:'video',filename:'capture.webm',preview:'video/webm',
      size:bytes.length,sha256},{inputSha256:sha256,durationSeconds:1});
    key='clip-'+saved.versionId;
  }
  const {origin,accessKey,root}=await host(t,data,{workbenchFiles});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const ui=await browser.newPage({viewport:{width:375,height:812}});
    ui.setDefaultTimeout(6500);
    const problems=[];
    ui.on('pageerror',error=>problems.push(error.message));
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    await ui.goto(origin+root+'?source='+key);
    await ui.locator('video').evaluate(video=>{video.currentTime=.5});
    await ui.waitForFunction(()=>{
      const v=document.querySelector('video');
      return v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-.5)<.02;
    });
    await ui.locator('[data-capture]').click();
    await ui.locator('[data-image-preview]:visible').waitFor();
    const field=name=>ui.locator('[data-capture-form] [name='+name+']');
    await field('title').fill('Check the rim');
    await field('observed').fill('Pause on the rim. A white line disappears.');
    await field('expected').fill('The silhouette should hold.');
    await ui.getByRole('button',{name:'Save to Workbench'}).click();
    await ui.getByRole('link',{name:'Start a revision round'}).click();
    await ui.waitForURL(origin+root+'?source='+key);
    const saved=rounds.prepare(p,key);
    assert.equal(saved.findings.length,1);
    assert.equal(saved.findings[0].frame_ms,500);
    assert.equal(saved.findings[0].image.type,'image/jpeg');
    const id=await rounds.start(p,{...sourceNotes,id:randomUUID(),source:key,stamp:saved.stamp,
      problems:[{finding:saved.findings[0].id}]},{...tools,workbenchFiles});
    await ui.goto(origin+root+'/'+id);
    await ui.locator('.rr-anchor summary').click();
    await ui.locator('.rr-frame img').scrollIntoViewIfNeeded();
    await ui.waitForFunction(()=>document.querySelector('.rr-frame img')?.naturalWidth===320);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(problems,[]);
  }finally{await browser.close()}
});

test('an earlier Workbench and comparison survive the 127 upgrade and new decisions survive a second open',async t=>{
  const {store,p,a,add,key,path,close,tools}=await setup(t);
  const b=await add('B');
  const before=key(a);
  const after=key(b);
  const first=store.workbench.add(p,a,{id:randomUUID(),...problems[1]},null);
  const previous=store.comparisons.create(p,{id:randomUUID(),baseline:a,candidate:b,criterion:'Check the bell.'});
  store.comparisons.review(p,previous,{verdict:'baseline',observations:'The first bell is clearer.'});
  close();
  const legacy=new DatabaseSync(path);
  try{legacy.exec('DROP TABLE round_result; DROP TABLE round_plan; DROP TABLE round_issue; DROP TABLE review_round; PRAGMA user_version=127;')}
  finally{legacy.close()}
  const migrated=openStudio(path);
  const id=randomUUID();
  try{
    const r=migrated.rounds;
    assert.equal(migrated.comparisons.get(p,previous).verdict,'baseline');
    assert.equal(r.prepare(p,before).findings[0].id,first);
    await r.start(p,{...sourceNotes,id,source:before,stamp:r.prepare(p,before).stamp,problems:[{finding:first}]},tools);
    r.ready(p,id,{...plan,primary:first,stamp:r.open(p,id).stamp});
    const stale=r.open(p,id,after);
    const pending=r.compare(p,id,{...scores,candidate:after,stamp:stale.stamp,results:[trials[1]]},tools);
    const again=r.compare(p,id,{...scores,candidate:after,stamp:stale.stamp,results:[trials[1]]},tools);
    const settled=await Promise.allSettled([pending,again]);
    assert.equal(settled.filter(v=>v.status==='fulfilled').length,1);
    assert.equal(settled.find(v=>v.status==='rejected')?.reason.status,409);
  }finally{migrated.close()}
  const final=openStudio(path);
  try{
    const result=final.rounds.open(p,id).attempts[0];
    assert.equal(result.afterPlan,false);
    assert.equal(final.comparisons.get(p,result.comparison).verdict,'candidate');
    assert.equal(final.comparisons.get(p,previous).verdict,'baseline');
    assert.equal(final.workbench.details(p,first).retests.length,1);
  }finally{final.close()}
});

test('dictating is optional. The requested change stays editable until the owner decides to save', {skip:!chrome},async t=>{
  const data=await setup(t);
  const {store,p,a,key,rounds}=data;
  const calls=[];
  const dictationModel={async dictate(pcm){
    assert.ok(pcm.length>12000);
    calls.push('speech');
    return {language:'en',words:[[0,200,' Find'],[210,330,' the'],[340,770,' lighthouse.']]};
  }};
  const {origin,accessKey,root}=await host(t,data,{dictationModel});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  try{
    const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    ui.setDefaultTimeout(7000);
    const button=name=>ui.getByRole('button',{name,exact:true}).click();
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    await ui.goto(origin+root+'?source='+key(a));
    await button('Speak a draft');
    await button('Record');
    await ui.waitForFunction(()=>document.querySelector('[data-elapsed]')?.textContent==='0:01');
    await button('Stop');
    assert.deepEqual(calls,[]);
    await button('Transcribe');
    const transcript=ui.locator('.voice-draft textarea');
    await transcript.waitFor();
    assert.equal(await transcript.inputValue(),'Find the lighthouse.');
    await transcript.fill('Keep the lantern in view.');
    await button('Use text');
    assert.equal(await ui.locator('.rr-desk [name=intent]').inputValue(),'Keep the lantern in view.');
    assert.equal(rounds.list(p).history.length,0);
    assert.deepEqual(calls,['speech']);
    assert.equal(store.missions.list(p).length,0);
  }finally{await browser.close()}
});

test('a film editor can line up two actual cuts, check captions and stop before the shorter end', {
  skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG
},async t=>{
  const {parseCaptions}=await import('../src/captions.mjs');
  const {execFileSync}=await import('node:child_process');
  const data=await setup(t,'film');
  const {store,p,dir,tools,rounds,ready,key,open}=data;
  const {origin,accessKey,root}=await host(t,data);
  async function clip(label,duration,line) {
    const captionTrack=parseCaptions({label:'English',language:'en',cues:'00:00:00.000 --> 00:00:00.600\n'+line});
    const file='cut'+duration+'.webm';
    if(line!=='A second line')execFileSync(process.env.GAMEBRAIN_FFMPEG||'ffmpeg',['-hide_banner','-v','error',
      '-f','lavfi','-i','testsrc2=s=320x180:r=24:d='+duration,'-threads','1','-c:v','libvpx',join(dir,file)]);
    return tools.reviewMedia.attach(file,v=>store.addRevision(p,{label,destination:'watch',notes:'Compare the lines.'},
      null,v,null,null,{captionTrack}));
  }
  const first=await clip('A0',2,'A first line');
  const source=key(first);
  const id=await rounds.start(p,{id:randomUUID(),source,stamp:rounds.prepare(p,source).stamp,
    ...sourceNotes,problems:[problems[0]]},tools);
  ready(id);
  const last=await clip('A1',1,'Shorter');
  const caption=await clip('A2',2,'A second line');
  const target=key(caption);
  assert.equal(open(id,target).source.sha,open(id,target).target.sha);
  assert.notEqual(open(id,target).source.caption.sha256,open(id,target).target.caption.sha256);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const ui=await browser.newPage({viewport:{width:1060,height:790}});
    ui.setDefaultTimeout(6000);
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    await ui.goto(origin+root+'/'+id+'?candidate='+key(last));
    const pair=ui.locator('.rr-versions video');
    assert.equal(await pair.count(),2);
    await ui.waitForFunction(()=>[...document.querySelectorAll('.rr-versions video')].every(v=>v.textTracks[0]?.cues?.length===1));
    await pair.first().evaluate(v=>{v.currentTime=1.5});
    const copy=()=>ui.locator('[data-rr-time="0"]').click();
    await copy();
    const note=ui.locator('.rr-match p');
    assert.match(await note.innerText(),/ends before/);
    await pair.first().evaluate(v=>{v.currentTime=.5});
    await copy();
    assert.match(await note.innerText(),/0\.500 seconds/);
    assert.equal(await pair.last().evaluate(v=>v.currentTime),.5);
    await ui.goto(origin+root+'/'+id+'?candidate='+target);
    assert.match(await ui.locator('.rr-desk').innerText(),/Only captions changed/);
    await rounds.compare(p,id,{...scores,results:[trials[0]],candidate:target,stamp:open(id,target).stamp},tools);
    assert.equal(open(id).attempts[0].source.revision,caption);
  }finally{await browser.close()}
});
