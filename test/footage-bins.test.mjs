import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id,createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';

const bytes=Buffer.from('A test version');
function pin(store,p,title,asset=null,label='Wide'){
  const file=id();
  const {assetId}=store.library.save(asset,{title,credit:'Unknown',rights:'Private',label},
    {id:file,filename:'harbor.mp4',kind:'video',preview:'video/mp4',size:bytes.length,
      sha256:createHash('sha256').update(bytes).digest('hex')});
  store.library.pin(p,assetId,file);
  return {file,assetId};
}
const create=(name,...files)=>({action:'create',name,id:id(),files:JSON.stringify(files),expected:'0'});
const edit=(bin,action,files,name='')=>({action,id:bin.id,expected:String(bin.revision),files:JSON.stringify(files),name});

test('bins isolate equal clips, restore exact pins, reject stale or partial changes and repeat safely',async t=>{
  const {p,other,store,send}=await studio(t);
  const {bins}=store.content.assembly;
  const path='/studio/projects/'+p+'/content/footage?bins';
  const {file:a,assetId}=pin(store,p,'Harbor');
  const {file:b}=pin(store,p,'Harbor',assetId,'Detail');
  const {file:c}=pin(store,other,'Elsewhere');
  const input=create('Storm <img> & sun',a);
  assert.equal((await send(path,input,true,'https://outside.invalid')).status,403);
  assert.ok((await send(path,input,false)).status>=300);
  assert.equal((await send(path.replace(p,other),input)).status,409);
  for(const bad of [{files:'[]'},{files:JSON.stringify([a,a])},{files:'['},{extra:'1'},{name:'two\nlines'},{expected:'1'}])
    assert.equal((await send(path,{...input,...bad})).status,400);
  assert.deepEqual(bins.list(p),[]);
  assert.equal((await send(path,input)).status,200);
  const [first]=bins.list(p);
  assert.deepEqual(first.files,[a]);
  assert.deepEqual(bins.change(p,input),[first]);
  assert.doesNotMatch(await (await send(path.split('?')[0])).text(),/Storm <img>/);
  assert.throws(()=>bins.change(p,create('STORM <img> & SUN',b)),/in use/);
  assert.throws(()=>bins.change(p,edit(first,'add',[b,c])),/pinned/);
  assert.throws(()=>bins.change(p,edit(first,'remove',[a,b])),/changed/);
  assert.deepEqual(bins.list(p),[first]);
  const [two]=bins.change(p,edit(first,'add',[b,a]));
  assert.deepEqual(two.files,[a,b]);
  assert.throws(()=>bins.change(p,edit(first,'remove',[a])),/changed/);
  store.library.pin(other,assetId,a);
  assert.throws(()=>bins.change(other,edit(two,'remove',[a])),/changed/);
  assert.deepEqual((await (await send(path.replace(p,other))).json()).bins,[]);
  store.library.unpin(p,a);
  assert.deepEqual(bins.list(p),[{...two,files:[b],missing:1}]);
  assert.ok(!(await (await send(path)).text()).includes(a));
  store.library.pin(p,assetId,a);
  assert.deepEqual(bins.list(p),[two]);
  assert.deepEqual(bins.change(p,edit(two,'remove',[a]))[0].files,[b]);
  assert.equal(store.content.assembly.footage(p).length,2);
});

test('bins upgrade with a populated project and recover with the original video bytes',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-bins-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const host=join(root,'host'),database=join(host,'studio.sqlite');
  await mkdir(join(host,'library'),{recursive:true});
  let p,file,store=openStudio(database);
  try{
    p=store.createProject({title:'Clips',media:'film',creator:'Test',description:'Private.'});
    ({file}=pin(store,p,'Fog'));
    await writeFile(join(host,'library',file),bytes);
  }finally{store.close()}
  const request=id(),other=id(),combined=id();
  const old=new DatabaseSync(database);
  try{old.exec('DROP TABLE assembly_origin; DROP TABLE assembly_draft; DROP TABLE footage_bin_member; DROP TABLE footage_bin; PRAGMA user_version=285;')}finally{old.close()}
  store=openStudio(database);
  try{
    assert.equal(store.content.assembly.footage(p)[0].id,file);
    store.content.assembly.bins.change(p,create('Water',file));
    await store.content.assembly.saveDraft(p,{request,title:'Scene',format:'landscape',parent:'',
      shots:JSON.stringify([[file,0,1000],[file,1500,3000]])},async()=>{},()=>{});
  }finally{store.close()}
  const before=new DatabaseSync(database);
  try{before.exec('DROP TABLE assembly_origin; PRAGMA user_version=287;')}finally{before.close()}
  store=openStudio(database);
  try{
    const assembly=store.content.assembly;
    const save=fields=>assembly.saveDraft(p,fields,async()=>{},()=>{});
    assert.equal(assembly.resume(p,request).saved.alternate,null);
    await save({request:other,title:'Scene',format:'portrait',parent:'',
      shots:JSON.stringify([[file,500,1500],[file,1500,3000]])});
    const revision={request:combined,title:'After trimming',format:'portrait',parent:request,origin:other+'.1',
      shots:JSON.stringify([[file,600,1400]])};
    await save(revision);
    await save(revision);
    await assert.rejects(save({...revision,origin:undefined}));
    await assert.rejects(save({...revision,request:id(),origin:other+'.2'}));
    await assert.rejects(save({...revision,request:id(),origin:id()+'.1'}));
    assert.equal(assembly.history(p,'').history.rows.length,3);
  }finally{store.close()}
  const backup=join(root,'backup'),target=join(root,'restore');
  assert.ok((await backupStudio(host,backup)).schema>=288);
  await restoreStudioBackup(backup,target);
  store=openStudio(join(target,'studio.sqlite'));
  try{
    const [bin]=store.content.assembly.bins.list(p);
    assert.deepEqual(store.content.assembly.resume(p,request).draft,[[file,0,1000],[file,1500,3000]]);
    const edited=store.content.assembly.resume(p,combined);
    assert.equal(edited.saved.alternate,other);
    assert.equal(edited.saved.parent,request);
    assert.deepEqual(edited.draft,[[file,600,1400]]);
    const start=store.content.assembly.reopenStart(p,combined);
    assert.deepEqual(start.draft,[[file,500,1500],[file,1500,3000]]);
    assert.equal(start.saved.format,'landscape');
    assert.equal(start.combined.pair,request+'.'+other);
    assert.equal(bin.name,'Water');
    assert.deepEqual(bin.files,[file]);
    assert.deepEqual(await readFile(join(target,'library',file)),bytes);
  }finally{store.close()}
});

test('paginated drafts keep repeated trims, skip newer saves and require exact pins',async t=>{
  const {store,p,other}=await studio(t);
  const assembly=store.content.assembly;
  const {file,assetId}=pin(store,p,'Out to sea');
  const shots=[[file,100,1100],[file,0,500]];
  const fields={request:id(),parent:'',title:'Waves',format:'portrait',shots:JSON.stringify(shots)};
  const save=input=>assembly.saveDraft(p,input,async()=>{},()=>{});
  await save(fields);
  for(let i=0;i<26;i++)await save({...fields,parent:fields.request,request:id()});
  const first=assembly.history(p,'').history;
  assert.ok(first.more);
  assert.equal(first.rows.length,24);
  assert.equal(first.rows[0].duration,1500);
  assert.equal(first.rows[0].earlier,1);
  await save({...fields,request:id()});
  const next=assembly.history(p,String(first.rows.at(-1).number)).history;
  assert.deepEqual(next.rows.map(r=>r.number),[3,2,1]);
  assert.equal(next.more,false);
  assert.deepEqual(assembly.history(other,'').history.rows,[]);
  store.library.unpin(p,file);
  pin(store,p,'Out to sea',assetId,'Version B');
  assert.throws(()=>assembly.resume(p,fields.request),/Pin the original/);
  store.library.pin(p,assetId,file);
  assert.deepEqual(assembly.resume(p,fields.request).draft,shots);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('file all matching pages on a phone and reconcile another tab without losing clips or loading video',
  {skip:!chrome,timeout:40000},async t=>{
  const {p,store,origin,accessKey}=await studio(t);
  const {bins}=store.content.assembly;
  for(let i=0;i<242;i++)pin(store,p,(i%2?'Dawn':'Night')+' '+i);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const path=origin+'/studio/projects/'+p+'/content/footage';
  const errors=[],videos=[],get=k=>page.locator('[data-fp-'+k+']');
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().includes('/preview'))videos.push(r.url())});
  const save=async()=>{
    await get('save-bin').tap();
    await get('folder').waitFor({state:'hidden'});
  };
  await page.goto(path);
  await get('search').fill('Night');
  await get('next').tap();
  await get('file-results').tap();
  assert.match(await get('summary').innerText(),/121 clips/);
  await get('name').fill('Scene 12');
  await save();
  assert.match(await get('count').innerText(),/11–20 of 121/);
  const [bin]=bins.list(p);
  assert.equal(bin.files.length,121);
  await page.reload();
  await get('bin').selectOption('none');
  assert.match(await get('count').innerText(),/of 121/);
  await get('list').locator('button').first().tap();
  await get('file-one').tap();
  await get('to').selectOption(bin.id);
  const [renamed]=bins.change(p,edit(bin,'rename',[],'Dusk'));
  await get('save-bin').tap();
  await get('refresh').waitFor();
  assert.match(await get('failure').innerText(),/changed/);
  assert.deepEqual(bins.list(p),[renamed]);
  await get('refresh').tap();
  await get('refresh').waitFor({state:'hidden'});
  assert.equal(await get('to').inputValue(),bin.id);
  await save();
  assert.match(await get('count').innerText(),/of 120/);
  await get('bin').selectOption(bin.id);
  await get('rename').tap();
  await get('name').fill('N'.repeat(64));
  await save();
  await page.setViewportSize({width:320,height:730});
  assert.ok(await page.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  await get('list').locator('button').first().tap();
  assert.equal(await get('member').innerText(),'N'.repeat(64));
  await get('file-one').tap();
  await get('to').selectOption('');
  await get('name').fill('Teaser');
  await save();
  assert.match(await get('member').innerText(),/Teaser/);
  await get('file-one').tap();
  await get('remove-bin').tap();
  await get('folder').waitFor({state:'hidden'});
  assert.match(await get('count').innerText(),/of 121/);
  await page.setViewportSize({width:1240,height:812});
  await get('bin').selectOption({label:'Teaser · 1'});
  assert.equal(await get('count').innerText(),'1 clip');
  assert.equal(await get('member').innerText(),'Teaser');
  assert.deepEqual(videos,[]);
  assert.deepEqual(errors,[]);
});
