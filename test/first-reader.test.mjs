import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,mkdir,readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup,verifyStudioBackup} from '../src/studio-recovery.mjs';
import {createWebBuilds,webBuildFingerprint} from '../src/web-build.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {nextMorning} from './fixtures/story-crossing.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';

const phrase='The harbor clock had room for just one more hour.';
const response={moment:'handoff',reaction:'surprise',observation:'I expected the other boat. <a> & "secret"'};
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

async function reading(t,intercept,initialize){
  let now=Date.now();
  const root=await mkdtemp(join(tmpdir(),'gb-first-reader-'));
  const home=join(root,'host');
  let host;
  try{
    await mkdir(home);
    const webBuilds=createWebBuilds({storageDirectory:join(home,'web-builds')});
    const file=initialize&&join(home,'studio.sqlite');
    if(initialize)initialize(file);
    host=await studio(t,{webBuilds:intercept?intercept(webBuilds):webBuilds,screeningClock:()=>now},file);
  }finally{
    // Node runs after hooks in registration order. Close SQLite first.
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  }
  const {p,store,lab,approve,send,base}=host;
  const later=nextMorning(host);
  const revision=uuid(),decision=uuid();
  const before='Private preface. ';
  store.manuscript.save(p,{id:revision,parent:null,title:'Private chapter',body:before+phrase+' Private coda.'});
  store.manuscript.decide(p,{id:decision,revision,action:'approve',prior:null});
  const first=lab.save(p,{id:uuid(),parent:null,scene:borrowedHour,fact:null,
    passage:{decision,start:before.length,end:before.length+phrase.length}},tideMarks);
  const fields={...later.fields,review:approve(first)};
  const passage=store.storyPaths.plan(p,first.id,fields).reading.token;
  const make=async options=>{
    const res=await send(base+'/'+first.id+'/paths',{...fields,...options});
    assert.equal(res.status,303);
    return res.headers.get('location');
  };
  const play=await make({intent:'reading',passage}),id=play.split('/').at(-2);
  const desk=play.replace(/play$/u,'first-reader');
  const guest=(action,token,fields={},path='/first-reader')=>send(path,{action,token,...fields},false);
  async function invite(){
    const res=await send(desk,{intent:'invite'});
    assert.equal(res.status,303);
    assert.equal(res.headers.get('location'),desk);
    const html=await (await send(desk)).text();
    const token=html.match(/\/first-reader#([\w-]{32})"/u)?.[1];
    assert.ok(token);
    return token;
  }
  async function start(){
    const res=await guest('start',await invite());
    assert.equal(res.status,200);
    return res.json();
  }
  const withdraw=()=>store.manuscript.decide(p,{id:uuid(),revision,action:'withdraw',prior:decision});
  const list=()=>store.firstReaders.list(p,id);
  return {...host,root,home,make,play,id,first,desk,fields,decision,passage,later,guest,invite,start,withdraw,list,
    expire:()=>{now+=15*60_000}};
}

test('a first reader has one private edition, no access to other guest roles and no automatic report',async t=>{
  const {send,p,other,play,store,desk,id,invite,guest,make,first,passage,decision,fields,list}=await reading(t);
  const regular=await make({intent:'build'});
  assert.doesNotMatch(await (await send(regular)).text(),/\/first-reader/u);
  assert.equal((await send(regular.replace(/play$/u,'first-reader'),{intent:'invite'})).status,404);
  assert.match(await (await send(play)).text(),/\/first-reader">First reader/u);
  assert.equal((await send(desk.replace(p,other))).status,404);
  assert.equal((await send(desk,{intent:'invite'},false)).status,401);
  assert.equal((await send(desk,{intent:'invite'},true,'https://other.invalid')).status,403);
  assert.equal((await send(desk,{intent:'invite',close:'other'})).status,400);
  const token=await invite();
  assert.equal((await send(desk,{intent:'invite'})).status,409);
  const status=async()=> (await send(desk+'?status=')).json();
  assert.ok((await status()).waiting);
  for(const path of ['/first-play','/first-choice','/first-invitation'])
    assert.equal((await guest('start',token,{},path)).status,410);
  assert.equal((await send('/first-reader',{action:'start',token},false,'https://elsewhere.invalid')).status,403);
  const attempts=await Promise.all([guest('start',token),guest('start',token)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,410]);
  const active=await attempts.find(r=>r.ok).json();
  assert.deepEqual(Object.keys(active).sort(),['src','token']);
  assert.notEqual(active.token,token);
  assert.equal((await status()).waiting,false);
  assert.equal((await guest('send',token,response)).status,410);
  const preview=await send(active.src,undefined,false);
  assert.equal(preview.status,200);
  const html=await preview.text();
  const scene=Buffer.from(html.match(/id="file:scene\.json">([\w+/=]+)/u)[1],'base64').toString('utf8');
  assert.equal(JSON.parse(scene).passage,phrase);
  for(const secret of [first.id,first.scene.prose,first.scene.secret,fields.review,decision,passage,p,id,
    'Private preface','Private coda','Private chapter','Hidden author notes',active.token])
    assert.ok(!html.includes(secret)&&!scene.includes(secret));
  assert.deepEqual(list(),[]);
  assert.equal((await guest('send',active.token,response,'/first-choice')).status,410);
  for(const invalid of [{moment:'chapter'},{reaction:'__proto__'},{observation:' '},{observation:'x'.repeat(321)},{route:id}])
    assert.equal((await guest('send',active.token,{...response,...invalid})).status,400);
  assert.deepEqual(list(),[]);
  assert.deepEqual(await (await guest('send',active.token,response)).json(),{closed:true});
  assert.equal((await guest('send',active.token,response)).status,410);
  assert.equal((await send(active.src,undefined,false)).status,404);
  const [reply]=list();
  assert.equal(list().length,1);
  assert.equal(reply.revision_id,id);
  assert.equal(reply.manifest,webBuildFingerprint(store.revisionWebBuild(p,id).build));
  assert.equal(reply.edition,passage);
  for(const [k,v] of Object.entries(response))assert.equal(reply[k],v);
  assert.throws(()=>store.firstReaders.read(other,id,reply.id),{status:404});
  assert.equal((await send(desk+'?response='+uuid())).status,404);
  const read=await (await send(desk+'?response='+reply.id)).text();
  assert.match(read,/Taking control · It surprised me/u);
  assert.match(read,/&lt;a&gt;/u);
  assert.doesNotMatch(read,/I expected the other boat\. <a>/u);
  const home='/studio/projects/'+p,ref='reading.'+reply.id;
  const queue=await (await send(home+'?guest='+ref)).text();
  assert.ok(queue.includes(desk+'?response='+reply.id+'#responses'));
  assert.match(queue,/Skip the opening/u);
  assert.doesNotMatch(queue,/I expected the other boat\. <a>/u);
  assert.equal((await send(home+'/guest-review',{action:'aside',guest:ref})).status,303);
  assert.equal(store.guestReview.read(p).pending,0);
  assert.equal((await send(home+'/guest-review',{action:'reopen',guest:ref})).status,303);
  assert.equal(store.guestReview.read(p).pending,1);
  assert.deepEqual(store.catalog(),[]);
});

test('leaving, owner cancellation and expiry end the link and access without creating a note',async t=>{
  const {send,start,desk,guest,list,expire}=await reading(t);
  for(const reason of ['leave','cancel','timeout','signout']){
    const {token,src}=await start();
    if(reason==='leave')assert.deepEqual(await (await guest('leave',token)).json(),{closed:true});
    if(reason==='cancel'){
      const {id}=await (await send(desk+'?status=')).json();
      assert.equal((await send(desk,{close:id})).status,303);
    }
    if(reason==='timeout')expire();
    if(reason==='signout')assert.equal((await send('/studio/sign-out',{})).status,303);
    assert.equal((await send(src,undefined,false)).status,404);
    assert.equal((await guest('active',token)).status,410);
    assert.equal((await guest('send',token,response)).status,410);
    assert.deepEqual(list(),[]);
  }
});

test('withdrawal closes a screening while retaining earlier responses on the exact edition',async t=>{
  const {send,start,desk,guest,list,withdraw,play}=await reading(t);
  const first=await start();
  assert.equal((await guest('send',first.token,response)).status,200);
  const {src,token}=await start();
  withdraw();
  assert.equal((await send(src,undefined,false)).status,410);
  assert.equal((await guest('send',token,response)).status,410);
  assert.equal((await send(desk,{intent:'invite'})).status,409);
  const archived=await (await send(desk)).text();
  assert.match(archived,/Keep this edition for review/u);
  assert.doesNotMatch(archived,/Create single-use link/u);
  assert.ok(archived.includes(play));
  assert.equal(list().length,1);
});

test('replacing a later scene or changing the passage while verifying cannot open a new link',async t=>{
  let before;
  const host=await reading(t,web=>({...web,async verify(build){await web.verify(build);before?.()}}));
  const {send,start,desk,guest,list,later,save}=host;
  const active=await start();
  save(later.left.scene,undefined,later.left.id);
  assert.equal((await guest('active',active.token)).status,410);
  assert.equal((await send(desk,{intent:'invite'})).status,409);
  assert.deepEqual(list(),[]);
  const another=await reading(t,web=>({...web,async verify(build){await web.verify(build);before?.()}}));
  before=another.withdraw;
  assert.equal((await another.send(another.desk,{intent:'invite'})).status,409);
  assert.deepEqual(await (await another.send(another.desk+'?status=')).json(),{waiting:false});
});

test('a phone reader can return to their decision, submit deliberately, and open no creator pages',
  {skip:!chrome,timeout:80000},async t=>{
    const {origin,accessKey,play,desk,list,send,p,first}=await reading(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const owner=await browser.newPage({viewport:{width:1000,height:800}});
    const guest=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    const errors=[],calls=[];
    for(const page of [owner,guest]){
      page.setDefaultTimeout(12000);
      page.on('pageerror',error=>errors.push(error.message));
    }
    guest.on('request',r=>{
      if(r.method()==='POST')calls.push(Object.fromEntries(new URLSearchParams(r.postData())));
      assert.ok(!r.url().includes('/studio/'));
    });
    const auth=await owner.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin},maxRedirects:0});
    assert.equal(auth.status(),303);
    await owner.goto(origin+play);
    await owner.getByRole('link',{name:'First reader'}).click();
    assert.equal(new URL(owner.url()).pathname,desk);
    await owner.getByRole('button',{name:'Create single-use link'}).click();
    const link=await owner.locator('[data-link]').inputValue();
    assert.equal(new URL(link).pathname,'/first-reader');
    await guest.goto(link);
    assert.equal(new URL(guest.url()).hash,'');
    await guest.locator('[data-start]').tap();
    const frame=guest.frameLocator('iframe');
    await frame.locator('[data-words]').filter({hasText:phrase}).waitFor();
    assert.equal(await frame.locator('[data-words]').textContent(),phrase);
    assert.equal(await guest.locator('iframe').getAttribute('sandbox'),'allow-scripts');
    await frame.locator('[data-open=play]').tap();
    const visible='[data-stage]:not([hidden]) ';
    await frame.locator(visible+'[data-skip]').tap();
    await frame.locator('[data-read-again]').tap();
    await frame.locator('[data-resume]').tap();
    assert.equal(await frame.locator(visible+'[data-line]').textContent(),borrowedHour.reminder);
    await guest.locator('[data-finish]').tap();
    await guest.locator('input[value=handoff]').check();
    await guest.locator('input[value=surprise]').check();
    await guest.locator('textarea').fill(response.observation);
    assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth),320);
    assert.ok(await guest.locator('[data-leave]').evaluate(node=>node.getBoundingClientRect().bottom+scrollY<=innerHeight));
    assert.deepEqual(list(),[]);
    assert.ok(calls.every(call=>['start','active'].includes(call.action)&&Object.keys(call).length===2));
    await guest.getByRole('button',{name:'Share response'}).tap();
    await guest.locator('[data-message]').filter({hasText:'Response shared'}).waitFor();
    const shared=calls.filter(call=>call.action==='send');
    assert.equal(shared.length,1);
    assert.deepEqual({...shared[0],token:''},{action:'send',token:'',...response});
    assert.equal(list().length,1);
    assert.deepEqual(await guest.context().cookies(),[]);
    const selected=desk+'?response='+list()[0].id;
    assert.equal((await send(selected,undefined,false)).headers.get('location'),'/studio/sign-in');
    await owner.setViewportSize({width:375,height:812});
    await owner.goto(origin+'/studio/projects/'+p+'?guest=reading.'+list()[0].id+'#guest-review');
    await owner.getByRole('link',{name:'Review this reading'}).click();
    assert.ok(owner.url().includes(selected));
    await owner.getByText('Taking control · It surprised me').waitFor();
    assert.ok((await owner.locator('.first-response blockquote').textContent()).includes(response.observation));
    assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth),375);
    await owner.getByRole('button',{name:'Create single-use link'}).click();
    await owner.locator('[data-link]').waitFor();
    assert.equal(new URL(owner.url()).pathname+new URL(owner.url()).search,selected);
    await owner.getByRole('button',{name:'End reading'}).click();
    await owner.locator('[data-first-reader] button[value=invite]').waitFor();
    assert.equal(new URL(owner.url()).pathname+new URL(owner.url()).search,selected);
    await owner.getByRole('link',{name:'Open original scene'}).click();
    assert.equal(new URL(owner.url()).pathname,'/studio/projects/'+p+'/story-lab/'+first.id);
    assert.deepEqual(errors,[]);
  });

test('a 166 project upgrades and relocates the edition, response and review queue without an invitation',async t=>{
  let existing;
  const {store,root,home,p,id,invite,start,guest,list,send,play}=await reading(t,undefined,file=>{
    const prior=openStudio(file);
    existing=prior.createProject({title:'An earlier project',creator:'Author',media:'game',description:'Original.'});
    prior.close();
    const db=new DatabaseSync(file);
    try{db.exec('DROP TABLE reading_response; PRAGMA user_version = 166;')}finally{db.close()}
  });
  assert.equal(store.project(existing).title,'An earlier project');
  const active=await start();
  assert.equal((await guest('send',active.token,response)).status,200);
  const notes=list(),token=await invite();
  const asset=store.revisionWebBuild(p,id).build;
  const file=Buffer.from(await (await send(play+'/export?format=html')).arrayBuffer());
  const copy=join(root,'copy'),target=join(root,'elsewhere');
  assert.equal((await backupStudio(home,copy)).schema,studioSchemaVersion);
  await verifyStudioBackup(copy);
  await restoreStudioBackup(copy,target);
  const restored=join(target,'studio.sqlite');
  for(const secret of [token,active.token,active.src]){
    assert.ok(!(await readFile(restored)).includes(secret));
  }
  const reopened=openStudio(restored);
  try{
    assert.equal(reopened.project(existing).title,'An earlier project');
    const reading=reopened.firstReaders.open(p,id);
    reading.check();
    assert.deepEqual(reading.build,asset);
    assert.deepEqual(reopened.firstReaders.list(p,id),notes);
    assert.equal(reopened.guestReview.read(p).pending,1);
    const web=createWebBuilds({storageDirectory:join(target,'web-builds')});
    await web.verify(reading.build);
    const chunks=[];
    for await(const chunk of web.archiveChunks(reading.build,reading.build.files[0]))chunks.push(chunk);
    assert.deepEqual(Buffer.concat(chunks),file);
  }finally{reopened.close()}
  const db=new DatabaseSync(restored);
  try{
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close()}
});
