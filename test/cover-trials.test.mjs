import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {cropWindow,kept,shuffle,validChoices} from '../src/covers/model.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=','base64');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const project=(s,media)=>s.createProject({title:'Cold Station',media,description:'The final approach',creator:'Home'});
function pin(s,p,name='Blue tower',bytes=png,asset=null,label='Original',image=true){
  const file={id:randomUUID(),filename:'private-mock.'+(image?'png':'mp4'),kind:image?'image':'video',
    preview:image?'image/png':'video/mp4',size:bytes.length,sha256:digest(bytes)};
  const result=s.library.save(asset,{title:name,label,credit:'Private crew',rights:'Test only'},file);
  s.library.pin(p,result.assetId,file.id);
  return {...file,...result};
}
const option=(file,title,point=null)=>({version:file.id,sha256:file.sha256,title,point});
const plan=file=>({id:randomUUID(),format:'discover',pick:1,note:'The flare tells me where to look.',
  cards:[option(file,'Last signal'),option(file,'One minute to go',{x:.12,y:.48})]});

test('center crop predicts the visible subject for wide, vertical and square artwork',()=>{
  assert.deepEqual(cropWindow(320,200,'discover'),{x:0,y:0,width:1,height:1});
  const crop=cropWindow(1600,900,'vertical');
  assert.equal(crop.height,1);
  assert.equal(crop.width,81/256);
  assert.equal(crop.x,(1-81/256)/2);
  assert.equal(kept(crop,{x:.1,y:.5}),false);
  assert.equal(kept(crop,{x:.5,y:.05}),true);
  assert.equal(kept(crop,null),null);
  assert.equal(kept(cropWindow(900,1600,'wide'),{x:.5,y:.9}),false);
  assert.equal(kept(cropWindow(900,1600,'square'),{x:.5,y:.5}),true);
  for(const args of [[0,200,'wide'],[320,NaN,'discover'],[1,1,'constructor']])assert.throws(()=>cropWindow(...args));
});

test('a blind pass keeps titles with the right artwork and rejects indistinguishable duplicates',()=>{
  const file={id:randomUUID(),sha256:digest(png)},cards=plan(file).cards;
  const result=shuffle(cards,()=>0);
  assert.equal(result[0],cards[1]);
  assert.equal(result[1],cards[0]);
  assert.equal(cards[0].title,'Last signal');
  assert.equal(validChoices(cards),true);
  assert.equal(validChoices([cards[0]]),false);
  assert.equal(validChoices([...cards,cards[0]]),false);
  assert.equal(validChoices([cards[0],{...cards[0],version:randomUUID(),title:'  Last   signal '}]),false);
  assert.equal(validChoices([cards[0],{...cards[1],title:' '}]),false);
});

test('a saved preference keeps the exact pins and rationale private and grants no art or release approval',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const p=project(s,'game'),other=project(s,'film'),file=pin(s,p);
  const extra=pin(s,p,'New blue',png,file.assetId,'Newer');
  const foreign=pin(s,other),video=pin(s,p,'A game',png,null,'Take',false);
  const book=s.coverTrials,data=plan(file);
  assert.deepEqual(new Set(book.options(p).map(f=>f.id)),new Set([file.id,extra.id]));
  const first=book.save(p,data);
  assert.equal(first.version,1);
  assert.equal(first.cards[first.pick].title,'One minute to go');
  assert.deepEqual(book.save(p,data),first);
  assert.throws(()=>book.save(p,{...data,pick:0}),e=>e.status===409);
  assert.throws(()=>book.save(other,data));
  assert.throws(()=>book.open(other,first.id));
  const trySave=patch=>book.save(p,{...plan(file),...patch});
  for(const patch of [{note:''},{pick:2},{pick:'1'},{format:'__proto__'},{id:'bad'},{cards:null},
    {cards:[data.cards[0]]},{cards:Array(5).fill(data.cards[0])}])assert.throws(()=>trySave(patch));
  for(const item of [option(video,'Wrong'),option(foreign,'Other project'),data.cards[0],
    option(file,'',{x:.5,y:0}),option(file,'No',{x:1.4,y:0}),option(file,'Bad',{x:0,y:'1'}),
    {...data.cards[1],sha256:digest('other')}]){
    assert.throws(()=>trySave({cards:[data.cards[0],item]}));
  }
  const next=trySave({pick:0,format:'wide',note:'A different audience'});
  assert.equal(next.version,2);
  assert.equal(book.open(p,first.id).pick,1);
  assert.equal(s.artDirection.pinnedImage(p,file.id).decision,null);
  assert.equal(s.missions.list(p,4).length,0);
  const subject='covers.'+first.id;
  const review=studioWorkReview(s,p,subject);
  assert.equal(review.version,1);
  assert.match(review.link,new RegExp('/content/covers/'+first.id));
  assert.match(review.question,/130/);
  assert.doesNotMatch(review.question,/minute|signal|flare|[a-f0-9]{64}|private|tower/i);
  assert.throws(()=>studioWorkReview(s,other,subject));
  const post={id:randomUUID(),brief:'Review the crop.'};
  assert.equal(s.postBrief(p,post,undefined,undefined,{studioWork:subject}),post.id);
  s.library.unpin(p,file.id);
  assert.throws(()=>book.open(p,first.id));
  assert.throws(()=>book.save(p,data));
  s.library.pin(p,file.assetId,file.id);
  assert.deepEqual(book.open(p,first.id),first);
});

async function host(t,media='film',images=[png]){
  const dir=await mkdtemp(join(tmpdir(),'gb-cover-trial-')),s=openStudio(':memory:');
  const p=project(s,media),other=project(s,'game'),files=[];
  for(const [i,bytes] of images.entries()){
    const file=pin(s,p,'Draft '+(i+1),bytes);
    await writeFile(join(dir,file.id),bytes);
    files.push(file);
  }
  const accessKey=randomUUID(),libraryFiles=createLibraryFiles({storageDirectory:dir});
  const server=createStudioServer({store:s,accessKey,libraryFiles,runner:{validateTask(){}},missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();server.close();s.close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  const origin='http://127.0.0.1:'+server.address().port;
  const root='/studio/projects/'+p,path=root+'/content/covers';
  let cookie='';
  const send=(route,fields,auth=true,from=origin)=>fetch(origin+route,{redirect:'manual',
    headers:{cookie:auth?cookie:'',origin:from,accept:'application/json'},
    ...(fields&&{method:'POST',body:new URLSearchParams(fields)})});
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  return {s,p,other,files,dir,root,path,origin,send,cookie};
}
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function viewer(t,ctx,path=ctx.path){
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=ctx.cookie.split('=');
  await ui.context().addCookies([{name,value,url:ctx.origin}]);
  const errors=[];
  ui.on('request',r=>{if(!r.url().startsWith(ctx.origin)&&!r.url().startsWith('blob:'))errors.push(r.url());});
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(7500);
  const el=k=>ui.locator('[data-ct-'+k+']');
  await ui.goto(ctx.origin+path);
  return {ui,el,errors};
}

test('review routes require a session and every exact movie or game image, even after first save',async t=>{
  const {p,other,path,s,files,dir,send,root}=await host(t);
  const data=plan(files[0]),body={data:JSON.stringify(data)};
  const anonymous=await send(path,undefined,false);
  assert.equal(anonymous.status,303);
  assert.match(anonymous.headers.get('location'),/sign-in/);
  assert.equal((await send(path,body,false)).status,401);
  assert.equal((await send(path,body,true,'https://example.org')).status,403);
  assert.equal((await send(path,{data:'null'})).status,400);
  assert.equal((await send(path,{data:'{'})).status,400);
  assert.equal((await send(path+'?title=secret')).status,400);
  assert.equal((await send(path,body)).status,201);
  assert.equal(s.coverTrials.list(p).length,1);
  assert.equal((await send(path+'/'+data.id,body)).status,405);
  assert.equal((await send(path.replace(p,other)+'/'+data.id)).status,404);
  const saved=await send(path+'/'+data.id);
  assert.equal(saved.status,200);
  const text=await saved.text();
  assert.match(text,/The flare tells/);
  assert.doesNotMatch(text,/private-mock|Private crew/);
  const draft=await send(root+'/canvas?studioWork=covers.'+data.id);
  assert.equal(draft.status,200);
  const prompt=await draft.text();
  assert.match(prompt,/Open the cover comparison/);
  assert.doesNotMatch(prompt,/The flare tells|One minute to go|private-mock/);
  await writeFile(join(dir,files[0].id),'replacement');
  assert.equal((await send(path+'/'+data.id)).status,409);
  assert.equal((await send(path,body)).status,409);
});

test('a blind cover test on a phone preserves the chosen variant, exports the comparison and opens its exact artwork',
  {skip:!browser,timeout:50000},async t=>{
    const ctx=await host(t,'game');
    const {ui,el,errors}=await viewer(t,ctx);
    const file=ctx.files[0];
    await el('add').tap();
    await el('title').first().fill('First proposal');
    await el('add').tap();
    await el('title').last().fill('First proposal');
    assert.ok(await el('shuffle').isDisabled());
    await el('title').last().fill('<img src="https://outside.invalid"> Last proposal');
    await el('point').first().focus();
    await ui.keyboard.press('Home');
    await ui.keyboard.press('Enter');
    await el('format').selectOption('vertical');
    await ui.getByText(/outside this crop/i).first().waitFor();
    await el('format').selectOption('discover');
    await el('shuffle').tap();
    assert.equal(await el('pick').count(),2);
    assert.ok(await el('setup').isHidden());
    assert.doesNotMatch(await ui.locator('[data-cover-trials]').innerText(),/Draft 1|Original|approved/i);
    const box=await el('tile').first().boundingBox();
    assert.equal(Math.round(box.width),130);
    assert.ok(Math.abs(box.height-81.25)<.4);
    for(const width of [320,375,820,1250,375]){
      await ui.setViewportSize({width,height:812});
      assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    const option=await el('caption').first().textContent();
    await el('pick').first().tap();
    await el('save').tap();
    await el('reason').fill('A stronger first impression.');
    await Promise.all([ui.waitForURL(url=>url.pathname.startsWith(ctx.path+'/')),el('save').tap()]);
    const id=ui.url().split('/').at(-1),saved=ctx.s.coverTrials.open(ctx.p,id);
    assert.equal(saved.cards[saved.pick].title,option);
    assert.equal(saved.pick,0);
    assert.equal(await el('winner').textContent(),option);
    assert.ok(await el('save').isHidden());
    const [download]=await Promise.all([ui.waitForEvent('download'),el('sheet').tap()]);
    const content=await readFile(await download.path());
    assert.equal(content.subarray(1,4).toString(),'PNG');
    assert.ok(content.readUInt32BE(16)>=520);
    assert.doesNotMatch(content.toString('latin1'),/private-mock|stronger first/);
    await el('crew').tap();
    assert.doesNotMatch(await ui.locator('body').textContent(),/stronger first|Last proposal|First proposal/);
    await ui.getByText('Open the cover comparison',{exact:true}).first().click();
    await el('review').click();
    await ui.waitForURL(ctx.origin+ctx.root+'/art-direction/'+file.id);
    assert.equal(ctx.s.artDirection.pinnedImage(ctx.p,file.id).decision,null);
    await ui.goto(ctx.origin+ctx.path+'/'+id);await el('again').tap();
    await el('title').first().fill('A new test');
    assert.ok(await el('shuffle').isEnabled());
    assert.equal(ctx.s.coverTrials.list(ctx.p).length,1);
    assert.deepEqual(errors,[]);
  });

import {titleRows} from '../src/covers/picture.mjs';
import {DatabaseSync} from 'node:sqlite';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';

test('the exported sheet wraps whole words and visibly truncates long titles',()=>{
  const wrap=(text,size)=>titleRows(text,s=>Array.from(s).length<=size);
  assert.deepEqual(wrap('The Last Train at Dawn',21),['The Last Train at','Dawn']);
  assert.deepEqual(wrap('Seven Bells',11),['Seven Bells']);
  assert.deepEqual(wrap('The Last Train at Dawn',10),['The Last','Train at…']);
  assert.deepEqual(wrap('🏁🏁🏁🏁🏁🏁🏁🏁🏁',4),['🏁🏁🏁🏁','🏁🏁🏁…']);
});

test('schema 153 upgrades and a stopped restore retain the chosen title, mark and Library version',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-cover-restore-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=join(root,'source'),db=join(input,'studio.sqlite');
  await mkdir(join(input,'library'),{recursive:true});
  const before=openStudio(db),p=project(before,'film'),file=pin(before,p);
  await writeFile(join(input,'library',file.id),png);
  before.close();
  const old=new DatabaseSync(db);
  old.exec('DROP TABLE cover_trial; PRAGMA user_version=153;');old.close();
  const archive=join(root,'archive'),output=join(root,'restored'),prior=join(root,'prior');
  await backupStudio(input,prior);
  const after=openStudio(db),saved=after.coverTrials.save(p,plan(file));after.close();
  // Older rehearsal backups can retain tables for unrelated later features.
  const replay=new DatabaseSync(db);
  replay.exec('PRAGMA user_version=153;');replay.close();
  const again=openStudio(db);
  try{
    assert.deepEqual(again.coverTrials.open(p,saved.id),saved);
    assert.equal(again.coverTrials.list(p).length,1);
  }finally{again.close();}
  const manifest=await backupStudio(input,archive);
  assert.equal(manifest.schema,studioSchemaVersion);
  await restoreStudioBackup(archive,output);
  const copy=join(output,'studio.sqlite'),studio=openStudio(copy);
  try{
    assert.deepEqual(studio.coverTrials.open(p,saved.id),saved);
    assert.equal(digest(await readFile(join(output,'library',file.id))),file.sha256);
  }finally{studio.close();}
  const damaged=new DatabaseSync(copy);
  damaged.prepare("UPDATE cover_trial SET record=json_set(record,'$.pick',0) WHERE id=?").run(saved.id);
  damaged.close();
  const reread=openStudio(copy);
  try{assert.throws(()=>reread.coverTrials.open(p,saved.id),/backup/);}
  finally{reread.close();}
  const rollback=join(root,'rollback');
  await restoreStudioBackup(prior,rollback);
  const previous=new DatabaseSync(join(rollback,'studio.sqlite'),{readOnly:true});
  try{
    assert.equal(previous.prepare('PRAGMA user_version').get().user_version,153);
    assert.equal(digest(await readFile(join(rollback,'library',file.id))),file.sha256);
  }finally{previous.close();}
});
