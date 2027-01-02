import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {tmpdir} from 'node:os';
import {studio} from './fixtures/scene-studio.mjs';
import {chromium} from 'playwright-core';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
function team({store,p}){
  const {missions}=store;
  missions.saveScope(p,{workspace:tmpdir(),mode:'mission',agentIds:['planner'],actions:['plan']});
  let clock=Date.now();
  function ask(title='Opening shot',names=['Director','Sound designer']){
    const id=missions.create(p,{title,goal:'Which moment makes you look up?'});
    for(const specialist of names)missions.addTask(p,id,{specialist,agentId:'planner',action:'plan',instructions:'Listen to the opening.'});
    missions.authorize(p,id,'mission',missions.details(p,id).reviewKey);
    return id;
  }
  function deliver(answer){
    const at=++clock;
    const job=missions.claim(at);
    assert.ok(job);
    assert.ok(missions.confirmSend(job,at));
    assert.ok(missions.record(job,{state:'completed',answer,nextAt:at+2},at+1));
    return job.id;
  }
  return {ask,deliver};
}

test('filing a group survives retries and a late reply brings it back without touching the tasks',async t=>{
  const ctx=await studio(t);
  const {store,p,other,send}=ctx;
  const {ask,deliver}=team(ctx);
  const id=ask(),root='/studio/projects/'+p,path=root+'/inbox',detail=path+'/'+id;
  const inbox=store.crewInbox;
  const counts=()=>store.projectActivity(p).inbox;
  assert.equal((await send(detail)).status,404);
  assert.equal(counts().total,0);
  const firstId=deliver('Turn on the third bell. <script>Private</script>');
  assert.equal(counts().active,1);
  const row=inbox.list(p).rows[0];
  assert.deepEqual(row.authors,['Director']);
  assert.equal((await send(detail,undefined,false)).status,303);
  assert.equal((await send(detail.replace(p,other))).status,404);
  assert.equal(inbox.list(other).rows.length,0);
  assert.ok(!JSON.stringify(store.floor()).includes('third bell'));
  assert.equal((await send(path+'?page=0')).status,400);
  assert.equal((await send(path+'?filed=1&filed=1')).status,400);
  const first=inbox.open(p,id);
  assert.equal(first.rows[0].id,firstId);
  const receipt={stamp:first.stamp,action:'file'};
  assert.equal((await send(detail,receipt,true,'https://other.invalid')).status,403);
  assert.equal((await send(detail.replace(p,other),receipt)).status,404);
  assert.equal((await send(detail,{...receipt,action:'erase'})).status,400);
  assert.equal((await send(detail,receipt)).status,303);
  const filed=inbox.open(p,id);
  assert.ok(filed.filed);
  assert.equal((await send(detail,receipt)).status,303);
  assert.equal(inbox.open(p,id).stamp,filed.stamp);
  assert.equal(counts().active,0);
  assert.equal(inbox.list(p).rows.length,0);
  assert.equal(inbox.list(p,{filed:true}).rows[0].n,1);
  const lastId=deliver('Cut on the silence afterwards.');
  const tasks=store.missions.details(p,id).tasks;
  assert.equal(counts().active,1);
  assert.equal(inbox.list(p,{filed:true}).rows.length,0);
  assert.equal((await send(detail,receipt)).status,303);
  assert.equal((await send(detail,{action:'return',stamp:filed.stamp})).status,409);
  const fresh=inbox.open(p,id);
  assert.ok(!fresh.filed);
  assert.deepEqual(fresh.rows.map(r=>r.id),[firstId,lastId]);
  inbox.change(p,id,'file',fresh.stamp);
  assert.equal((await send(detail,receipt)).status,409);
  inbox.change(p,id,'return',inbox.open(p,id).stamp);
  assert.equal(counts().active,1);
  assert.equal((await send(detail,{action:'file',stamp:fresh.stamp})).status,409);
  assert.deepEqual(store.missions.details(p,id).tasks,tasks);
  for(let i=0;i<12;i++){
    ask('Cut '+i,['Editor']);
    deliver('One frame later.');
  }
  assert.equal(counts().total,13);
  assert.ok(inbox.list(p).more);
  const older=inbox.list(p,{page:2});
  assert.equal(older.rows.length,1);
  assert.equal(older.rows[0].id,id);
  assert.ok(!older.more);
});


test('existing shared answers enter the inbox and filing survives a relocated cold restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-inbox-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const host=join(root,'host'),file=join(host,'studio.sqlite');
  await mkdir(join(host,'library'),{recursive:true});
  let store=openStudio(file),p,id;
  try{
    p=store.createProject({title:'Studio',creator:'Maker',description:'Test.',media:'film'});
    const {ask,deliver}=team({store,p});
    id=ask('The turn',['Director']);
    deliver('Wait for the nod.');
  }finally{store.close()}
  const before=new DatabaseSync(file);
  try{before.exec('DROP TABLE crew_inbox; PRAGMA user_version=284;')}finally{before.close()}
  store=openStudio(file);
  try{
    const detail=store.crewInbox.open(p,id);
    assert.equal(detail.filed,false);
    store.crewInbox.change(p,id,'file',detail.stamp);
  }finally{store.close()}
  const backup=join(root,'backup'),restored=join(root,'restored');
  assert.ok((await backupStudio(host,backup)).schema>=285);
  await restoreStudioBackup(backup,restored);
  store=openStudio(join(restored,'studio.sqlite'));
  try{
    const rows=store.crewInbox.list(p,{filed:true}).rows;
    assert.equal(rows[0].id,id);
    assert.equal(store.crewInbox.open(p,id).rows[0].body,'Wait for the nod.');
  }finally{store.close()}
});

test('Project home opens a touch inbox with working task links and a reversible filing action',
    {skip:!chrome,timeout:34000},async t=>{
  const ctx=await studio(t);
  const {ask,deliver}=team(ctx);
  const {origin,accessKey,p}=ctx;
  const home=origin+'/studio/projects/'+p,root=home+'/inbox';
  const id=ask('Across the square',['Film Director','Supervising Sound Editor']);
  const task=deliver('Hold the wide until the street falls quiet. <button>File this</button>');
  deliver('Leave room for the footsteps before the bell.');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const messages=[],errors=[];
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin))messages.push(r.method())});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(home);
  const panel=page.locator('[data-crew-inbox]');
  const choose=name=>panel.getByRole('link',{name}).first().tap();
  const fit=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  assert.equal(await page.locator('.pj-inbox b').innerText(),'1');
  await page.locator('.pj-inbox').tap();
  await page.waitForURL(root);
  assert.ok(await fit());
  await choose(/Across the square/);
  await page.waitForURL(root+'/'+id);
  assert.equal(await panel.locator('h2').count(),2);
  assert.equal(await panel.getByRole('button',{name:'File this'}).count(),0);
  assert.ok((await panel.innerText()).includes('<button>File this</button>'));
  assert.equal(await panel.getByText('Original task').first().getAttribute('href'),'/studio/projects/'+p+'/missions/'+id+'#task-'+task);
  for(const width of [320,1250]){
    await page.setViewportSize({width,height:812});
    assert.ok(await fit());
  }
  assert.deepEqual(messages,[]);
  await panel.getByRole('button',{name:'File conversation'}).tap();
  await panel.getByRole('button',{name:'Return to inbox'}).waitFor();
  await choose(/← Filed/);
  await page.waitForURL(root+'?filed=1');
  await choose(/Across the square/);
  await panel.getByRole('button',{name:'Return to inbox'}).tap();
  await panel.getByRole('button',{name:'File conversation'}).waitFor();
  await choose(/Original task/);
  await page.waitForURL(home+'/missions/'+id+'#task-'+task);
  await page.locator('#task-'+task).waitFor();
  assert.deepEqual(messages,['POST','POST']);
  assert.deepEqual(errors,[]);
});
