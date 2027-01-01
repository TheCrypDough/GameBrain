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

test('private art follows an exact pin, rejects a stale phone and stays off public pages',async t=>{
  const {s,p,other,root,send,files,dir}=await host(t,'game',[second,png]);
  const [one,two]=files,path=root+'/project-art',url=path+'/image/'+one.id;
  const submit={prior:'',version:one.id,action:'set',position:0};
  assert.equal((await send(url,null,false)).status,303);
  assert.equal((await send(path,submit,false)).status,401);
  assert.equal((await send(path,submit,true,'https://example.org')).status,403);
  assert.equal((await send(url.replace(p,other))).status,404);
  assert.equal((await send(path,{...submit,position:'10.0'})).status,400);
  assert.equal((await send(path+'?page=1&page=2')).status,400);
  assert.equal((await send(path,submit)).headers.get('location'),root);
  const current=s.homeArt.current(p),image=path+'/current/'+current.token;
  assert.equal(current.version,one.id);
  assert.equal(current.position,0);
  assert.ok((await (await send(root)).text()).includes(image));
  assert.equal((await send(image,null,false)).status,303);
  assert.equal((await send(image.replace(p,other))).status,404);
  const pic=await send(image);
  assert.equal(pic.headers.get('cache-control'),'no-store');
  assert.deepEqual(Buffer.from(await pic.arrayBuffer()),second);
  for(const publicPath of ['/','/community','/studio/floor']){
    const body=await (await send(publicPath)).text();
    assert.ok(!body.includes(current.token)&&!body.includes(one.id));
  }
  assert.equal((await send(path,{...submit,version:two.id})).status,409);
  assert.equal(s.coverTrials.list(p).length,0);
  assert.equal(s.artDirection.pinnedImage(p,one.id).decision,null);
  s.library.unpin(p,one.id);
  s.library.pin(p,one.assetId,one.id);
  assert.equal(s.homeArt.current(p).version,null);
  assert.equal((await send(image)).status,404);
  assert.equal((await send(path,{...submit,prior:current.token})).status,409);
  await writeFile(join(dir,one.id),png);
  assert.ok((await send(path,{...submit,prior:s.homeArt.current(p).token})).status>=400);
  assert.equal(s.homeArt.current(p).version,null);
});

test('only bounded private device pixels become a PNG and repeated taps reuse the same portrait',async t=>{
  const {s,p,root,cookie,origin,dir}=await host(t,'film',[]);
  const url=origin+root+'/project-art/frame?source=film&w=720&h=1280&frame=43&shot=2';
  const body=Buffer.alloc(1280*720*4,240);
  const post=(target=url,data=body,fields={})=>fetch(target,{method:'POST',body:data,redirect:'manual',
    headers:{cookie,origin,'content-type':'application/octet-stream',...fields}});
  assert.equal((await post(url,body,{cookie:''})).status,401);
  assert.equal((await post(url,body,{origin:'https://example.org'})).status,403);
  assert.equal((await post(url+'&note=x')).status,400);
  assert.equal((await post(url,body.subarray(0,8))).status,400);
  assert.equal((await post(url.replace('w=720','w=8192'))).status,400);
  assert.equal((await post(url.replace('frame=43','frame=0'))).status,400);
  assert.equal(s.motion.images(p).length,0);
  const kept=await post();
  assert.equal(kept.status,201);
  const {versionId}=await kept.json();
  const bytes=await readFile(join(dir,versionId));
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[720,1280]);
  assert.equal((await (await post()).json()).versionId,versionId);
  assert.equal(s.motion.images(p).length,1);
  assert.equal(s.homeArt.current(p).version,null);
});

test('a phone can crop a still on the second page, return home and restore the room',{skip:!browser},async t=>{
  const ctx=await host(t,'content',Array(7).fill(second));
  const {ui,errors}=await viewer(t,ctx,ctx.root);
  const art=ctx.origin+ctx.root+'/project-art';
  await ui.setViewportSize({width:320,height:780});
  await ui.getByText('Set project art',{exact:true}).tap();
  await ui.waitForURL(art);
  await ui.getByRole('link',{name:'Next',exact:true}).tap();
  await ui.waitForURL('**/*page=2*');
  await ui.locator('.ha-grid a').tap();
  await ui.waitForURL('**/*#ha-preview');
  await ui.locator('#ha-align').press('End');
  assert.equal(await ui.locator('.pj-still').getAttribute('data-align'),'10');
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await ui.locator('[value=set]').tap();
  await ui.waitForURL(ctx.origin+ctx.root);
  assert.equal(ctx.s.homeArt.current(ctx.p).version,ctx.files[0].id);
  assert.equal(await ui.locator('.pj-still').evaluate(el=>getComputedStyle(el).objectPosition),'100% 100%');
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await ui.locator('.pj-picture').tap();
  await ui.waitForURL(art);
  await ui.locator('[value=room]').tap();
  await ui.waitForURL(ctx.origin+ctx.root);
  await ui.locator('.pj-art svg').waitFor({state:'attached'});
  assert.equal(ctx.s.homeArt.current(ctx.p).version,null);
  assert.deepEqual(errors,[]);
});

test('an offline 261 upgrade and relocated restore preserve project art and the original Library bytes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-home-art-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const source=join(dir,'source'),db=join(source,'studio.sqlite'),archive=join(dir,'archive'),copy=join(dir,'restored');
  await mkdir(join(source,'library'),{recursive:true});
  const s=openStudio(db),p=project(s,'film'),file=pin(s,p,'Light',second);
  s.close();
  await writeFile(join(source,'library',file.id),second);
  const old=new DatabaseSync(db);
  old.exec('DROP TRIGGER remove_home_art; DROP TABLE project_home_art; PRAGMA user_version=261');old.close();
  const fresh=openStudio(db);
  try{fresh.homeArt.choose(p,'',file.id,3)}finally{fresh.close()}
  assert.equal((await backupStudio(source,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,copy);
  const restored=openStudio(join(copy,'studio.sqlite'));
  try{
    const art=restored.homeArt.current(p);
    assert.equal(art.version,file.id);
    assert.equal(art.position,3);
    assert.deepEqual(await createLibraryFiles({storageDirectory:join(copy,'library')}).readImage(
      restored.homeArt.picture(p,art.version)),second);
  }finally{restored.close()}
});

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

import {encodePng} from '../src/png.mjs';
const second=encodePng(48,32,Buffer.from(Array.from({length:32*145},(_,i)=>i%145===0?0:142)));
const encoded=bytes=>digest(bytes.toString('base64'));
const packageNote=(variant='A',id='fb_a')=>({id,variant,text:'Keep the bear on the chair.',category:'subject',resolved:false,
  marks:[{kind:'point',points:[{x:.55,y:.25}],color:'#ffc244'}]});
const imported=(index=1)=>[{index,label:'A',digest:encoded(second),notes:[packageNote()]}];
const paired=files=>({...plan(files[0]),cards:[option(files[0],'Do not show this title'),option(files[1],'Who was here?')]});

test('a saved review stays private, resists a stale overwrite and a repeated import preserves completed work',async t=>{
  const {s,p,other,files,dir,path,send}=await host(t,'film',[png,second]);
  const pick=s.coverTrials.save(p,paired(files)),uri=path+'/'+pick.id+'/feedback';
  const post=(groups,parent=null,mode='import')=>({data:JSON.stringify({mode,parent,groups})});
  const data=post(imported());
  assert.equal((await send(uri)).status,200);
  assert.notEqual((await send(uri,undefined,false)).status,200);
  assert.notEqual((await send(uri,data,false)).status,201);
  assert.notEqual((await send(uri,data,true,'https://unrelated.example')).status,201);
  assert.equal((await send(uri.replace(p,other),data)).status,404);
  assert.equal((await send(uri,post(imported(0)))).status,400);
  const bare=imported();bare[0].digest=files[1].sha256;
  assert.equal((await send(uri,post(bare))).status,400);
  const saved=await send(uri,data);
  assert.equal(saved.status,201);
  const {id}=await saved.json(),book=s.coverTrials.feedback,original=book.open(p,id);
  assert.equal(original.groups[0].index,1);
  assert.equal(original.groups[0].notes[0].resolved,false);
  assert.doesNotMatch(JSON.stringify(original.groups),/fb_a|private-mock/);
  assert.equal((await send(uri+'/'+id)).status,200);
  const otherPick=s.coverTrials.save(p,paired(files));
  assert.equal((await send(path+'/'+otherPick.id+'/feedback/'+id)).status,404);
  assert.equal((await send(uri+'/'+id,data)).status,405);
  const done=structuredClone(original.groups);done[0].notes[0].resolved=true;
  const altered=structuredClone(done);altered[0].notes[0].text='Changed elsewhere';
  assert.equal((await send(uri,post(altered,id,'progress'))).status,409);
  const next=await send(uri,post(done,id,'progress'));
  assert.equal(next.status,201);
  const nextId=(await next.json()).id;
  assert.notEqual(nextId,id);
  assert.equal(book.open(p,nextId).groups[0].notes[0].resolved,true);
  assert.equal(book.open(p,id).groups[0].notes[0].resolved,false);
  assert.equal((await send(uri,post(original.groups,id,'progress'))).status,409);
  assert.equal((await (await send(uri,post(imported(),nextId))).json()).id,nextId);
  assert.equal(book.list(p,pick.id).length,2);
  assert.deepEqual(s.coverTrials.open(p,pick.id),pick);
  const work=studioWorkReview(s,p,'feedback.'+nextId);
  assert.equal(work.link,'/content/covers/'+pick.id+'/feedback/'+nextId);
  const resumes=s.projectActivity(p).recent;
  assert.equal(resumes.find(r=>r.desk==='cover_feedback').path,work.link);
  // New notes on the older comparison must not redirect the newer comparison to its parent.
  assert.equal(resumes.find(r=>r.desk==='cover_trial').path,'/content/covers/'+otherPick.id);
  assert.doesNotMatch(JSON.stringify(s.floor()),/Do not show|bear|Who was|flare|fb_a|private-mock/);
  assert.match(work.question,/Concept Artist/);
  assert.match(work.parts.asks['store-copywriter'],/keep the picture fixed.*flip a coin.*What does this title promise you/i);
  assert.doesNotMatch(JSON.stringify(work),/Do not show|bear|Who was|flare|fb_a|private-mock/);
  assert.equal((await send('/studio/projects/'+p+'/canvas?studioWork=feedback.'+nextId)).status,200);
  await writeFile(join(dir,files[1].id),'damaged');
  assert.equal((await send(uri+'/'+id)).status,409);
  assert.equal((await send(uri,post(done,nextId,'progress'))).status,409);
  s.library.unpin(p,files[0].id);
  const repair=await send(uri+'/'+id);
  assert.equal(repair.status,409);
  const page=await repair.text();
  assert.ok(page.includes('#version-'+files[0].id));
  assert.ok(page.includes(uri+'/'+id));
  assert.throws(()=>book.open(p,id),{status:409});
});

const reviewWith=(images,notes)=>({tool:'vibe-package',format:'vibe-note',version:1,
  media:{kind:'image',label:'A'},images,notes,activeTitle:'Private claim',permanentRules:[{rule:'Do not share'}]});
const upload=(el,review)=>el('file').setInputFiles({name:'private.json',mimeType:'application/json',
  buffer:Buffer.from(JSON.stringify(review))});

test('cover review follows the shuffled picture, keeps only selected notes and returns only checked corrections',
  {skip:!browser,timeout:45000},async t=>{
  const ctx=await host(t,'film',[png,second]);
  const pick=ctx.s.coverTrials.save(ctx.p,paired(ctx.files));
  const base=ctx.path+'/'+pick.id;
  const {ui,el:cover,errors}=await viewer(t,ctx,base);
  await cover('feedback').tap();
  await ui.waitForURL(u=>u.pathname===base+'/feedback');
  const el=k=>ui.locator('[data-cf-'+k+']');
  const data=reviewWith([{id:'v1',label:'A',digest:encoded(second)},{id:'v2',label:'B',digest:encoded(png)}],[
    {...packageNote(),promoteToRule:true,author:'Private name',text:'<img src="https://outside.invalid"> Move left.'},
    packageNote('B','fb_b'),packageNote('C','fb_unknown')]);
  await upload(el,data);
  await el('desk').waitFor();
  assert.match(await el('status').textContent(),/1 held back/);
  assert.match(await el('title').textContent(),/Their A → Your B/);
  assert.match(await el('caption').textContent(),/Who was here/);
  assert.equal(await el('text').locator('img').count(),0);
  assert.match(await el('text').textContent(),/Move left/);
  await el('mark').waitFor();
  assert.ok((await el('image').getAttribute('src')).includes(ctx.files[1].id));
  await el('toggle').tap();
  assert.equal(await el('mark').isHidden(),true);
  await el('toggle').tap();
  assert.equal(await el('save').isDisabled(),true);
  await el('include').check();
  await el('next').tap();
  assert.match(await el('title').textContent(),/Their B → Your A/);
  assert.equal(await el('include').isChecked(),false);
  await el('save').tap();
  await ui.waitForURL(u=>u.pathname.startsWith(base+'/feedback/'));
  const first=ui.url();
  await el('resolve').waitFor();
  assert.equal(await el('note').locator('option').count(),1);
  assert.equal(await el('include').isChecked(),false);
  assert.doesNotMatch(await ui.locator('body').innerText(),/Private name|Private claim|Do not share|Keep the bear/);
  await el('resolve').tap();
  await el('save').tap();
  await ui.waitForURL(u=>u.href!==first);
  await el('resolve').waitFor();
  assert.equal(await el('resolve').innerText(),'Reopen');
  await el('include').check();
  await el('exchange').locator('summary').tap();
  assert.match(await el('exchange').innerText(),/replaces its feedback list/);
  const [download]=await Promise.all([ui.waitForEvent('download'),el('download').tap()]);
  const output=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(output.notes.length,1);
  assert.equal(output.notes[0].variant,'A');
  assert.equal(output.notes[0].resolved,true);
  assert.equal(output.notes[0].marks[0].kind,'point');
  assert.equal(output.gamebrain.images[0].digest,encoded(second));
  assert.doesNotMatch(JSON.stringify(output),/Private|fb_a|var_|promoteToRule|bear|Do not share|Who was|rules/);
  await ui.goto(first);
  await el('desk').waitFor();
  assert.equal(await el('resolve').count(),0);
  assert.match(await el('topic').textContent(),/Open/);
  await el('crew').click();
  await ui.getByText('Open these cover notes',{exact:true}).waitFor();
  assert.doesNotMatch(await ui.locator('body').innerText(),/Move left|Private claim|Who was here/);
  assert.deepEqual(errors,[]);
});

test('same picture with two titles stays unresolved until the creator chooses the intended option',
  {skip:!browser,timeout:35000},async t=>{
  const ctx=await host(t,'game');
  const pick=ctx.s.coverTrials.save(ctx.p,plan(ctx.files[0]));
  const {ui,errors}=await viewer(t,ctx,ctx.path+'/'+pick.id+'/feedback');
  const el=k=>ui.locator('[data-cf-'+k+']');
  await upload(el,reviewWith([{id:'src',label:'A',digest:encoded(second)}],[packageNote()]));
  await ui.getByText(/No matching notes/).waitFor();
  assert.ok(await el('desk').isHidden());
  const data=reviewWith([{id:'src',label:'A',digest:encoded(png)}],[packageNote()]);
  await upload(el,data);await el('target').waitFor();
  assert.ok(await el('include').isDisabled());
  assert.ok(await el('all').isDisabled());
  assert.ok(await el('save').isDisabled());
  await el('target').selectOption('0');
  await el('all').tap();
  await el('target').selectOption('1');
  assert.equal(await el('include').isChecked(),false);
  assert.match(await el('caption').textContent(),/One minute to go/);
  await el('include').check();
  await el('save').tap();
  await ui.waitForURL(u=>u.pathname.includes('/feedback/'));
  await el('resolve').waitFor();
  assert.match(await el('title').innerText(),/Your B/);
  assert.match(await el('caption').textContent(),/One minute to go/);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

test('a stopped schema 155 upgrade and rollback retain the chosen artwork and separate review history',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-feedback-restore-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=join(root,'source'),db=join(input,'studio.sqlite');
  await mkdir(join(input,'library'),{recursive:true});
  const before=openStudio(db),p=project(before,'game'),image=pin(before,p,'A small light',second);
  const pick=before.coverTrials.save(p,plan(image));
  await writeFile(join(input,'library',image.id),second);
  before.close();
  const old=new DatabaseSync(db);
  old.exec('DROP TABLE cover_feedback; PRAGMA user_version=155;');old.close();
  const backup=join(root,'before'),archive=join(root,'after'),output=join(root,'restored');
  assert.equal((await backupStudio(input,backup)).schema,155);
  const studio=openStudio(db),book=studio.coverTrials.feedback;
  const fingerprints=[encoded(second),encoded(second)];
  let first,last;
  try{
    first=book.save(p,pick.id,fingerprints,{mode:'import',parent:null,groups:imported()});
    const edits=structuredClone(first.groups);edits[0].notes[0].resolved=true;
    last=book.save(p,pick.id,fingerprints,{mode:'progress',parent:first.id,groups:edits});
    const subject='feedback.'+last.id;
    const post={id:randomUUID(),brief:'Ask which part to test.'};
    assert.equal(studio.postBrief(p,post,undefined,undefined,{studioWork:subject}),post.id);
  }finally{studio.close();}
  assert.equal((await backupStudio(input,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,output);
  const copy=join(output,'studio.sqlite'),fresh=openStudio(copy);
  try{
    assert.deepEqual(fresh.coverTrials.open(p,pick.id),pick);
    assert.deepEqual(fresh.coverTrials.feedback.open(p,first.id,fingerprints),first);
    assert.deepEqual(fresh.coverTrials.feedback.open(p,last.id,fingerprints),last);
    assert.equal(digest(await readFile(join(output,'library',image.id))),image.sha256);
  }finally{fresh.close();}
  const bad=new DatabaseSync(copy);
  bad.prepare("UPDATE cover_feedback SET record=json_set(record,'$[0].index',0) WHERE id=?").run(last.id);
  bad.close();
  const reopened=openStudio(copy);
  try{
    assert.throws(()=>reopened.coverTrials.feedback.open(p,last.id),{status:409});
    assert.deepEqual(reopened.coverTrials.feedback.open(p,first.id),first);
  }finally{reopened.close();}
  const prior=join(root,'rollback');
  await restoreStudioBackup(backup,prior);
  const original=new DatabaseSync(join(prior,'studio.sqlite'),{readOnly:true});
  try{
    assert.equal(original.prepare('PRAGMA user_version').get().user_version,155);
    assert.equal(original.prepare('SELECT id FROM cover_trial').get().id,pick.id);
    assert.equal(digest(await readFile(join(prior,'library',image.id))),image.sha256);
  }finally{original.close();}
});

test('a creator can start with no file, draw a cover correction and keep notes on two distinct titles',
  {skip:!browser,timeout:45000},async t=>{
  const ctx=await host(t,'game',[second]),trial=ctx.s.coverTrials.save(ctx.p,plan(ctx.files[0]));
  const path=ctx.path+'/'+trial.id+'/feedback';
  const {ui,errors}=await viewer(t,ctx,path),el=k=>ui.locator('[data-'+k+']');
  const posts=[];
  ui.on('request',r=>{if(r.method()==='POST')posts.push(r.url());});
  const gate=Promise.withResolvers();
  await ui.route('**/versions/*/preview',async route=>{
    await gate.promise;
    await route.continue();
  });
  await el('cf-write').tap();
  await el('cf-compose').waitFor();
  try{
    assert.equal(await el('tool').isDisabled(),true);
    assert.equal(await el('centre').isDisabled(),true);
    assert.equal(await el('draw').getAttribute('data-ready'),null);
  }finally{gate.resolve();}
  assert.equal(await el('cw-card').inputValue(),String(trial.pick));
  await el('cw-card').selectOption('0');
  await el('cw-topic').selectOption('title_sync');
  await el('tool').selectOption('arrow');
  await el('draw').focus();
  await el('draw').press('Enter');
  await el('draw').press('Shift+ArrowRight');
  await el('draw').press('Enter');
  assert.equal(await el('cw-card').isDisabled(),true);
  await el('cw-text').fill('Keep the ring visible behind the short title.');
  await el('cw-add').tap();
  assert.equal(await el('cw-list').locator('li').count(),1);
  assert.equal(posts.length,0);
  await el('cw-card').selectOption('1');
  await el('draw').tap();
  await el('cw-text').fill('Check the left edge.');
  await el('cw-add').tap();
  await el('cw-list').getByRole('button',{name:/Edit/}).last().tap();
  await el('cw-text').fill('Move the second title clear of the circle.');
  await el('undo').tap();
  await el('centre').tap();
  await el('cw-add').tap();
  assert.equal(await el('cw-list').locator('li').count(),2);
  await el('cw-text').fill('A third note to discard');
  assert.ok(await el('cw-finish').isDisabled());
  await el('cw-discard').tap();
  assert.deepEqual(posts,[]);
  await el('cw-finish').tap();
  await ui.waitForURL(u=>u.pathname.startsWith(path+'/'));
  await el('cf-resolve').waitFor();
  assert.deepEqual(posts,[ctx.origin+path]);
  const review=ctx.s.coverTrials.feedback.open(ctx.p,ui.url().split('/').at(-1));
  assert.deepEqual(review.groups.map(g=>[g.index,g.label,g.notes[0].marks[0].kind]),[[0,'A','arrow'],[1,'B','point']]);
  assert.equal(review.groups[0].authored,true);
  assert.equal(review.groups[0].notes[0].category,'title_sync');
  assert.match(await el('cf-text').innerText(),/short title/);
  await el('cf-next').tap();
  assert.match(await el('cf-text').innerText(),/second title/);
  assert.match(await el('cf-caption').innerText(),/One minute to go/);
  await el('cf-resolve').tap();
  await el('cf-save').tap();
  await ui.waitForURL(u=>!u.href.endsWith(review.id));
  await el('cf-resolve').waitFor();
  await el('cf-all').tap();
  await el('cf-exchange').locator('summary').tap();
  const [download]=await Promise.all([ui.waitForEvent('download'),el('cf-download').tap()]);
  const returned=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.deepEqual(returned.notes.map(n=>[n.variant,n.resolved]),[['A',false],['B',true]]);
  assert.doesNotMatch(JSON.stringify(returned),/One minute|Last signal|discard|authored/);
  assert.deepEqual(ctx.s.coverTrials.open(ctx.p,trial.id),trial);
  assert.equal(ctx.s.missions.list(ctx.p,10).length,0);
  assert.deepEqual(errors,[]);
});

test('identical artwork still needs the exact title for a local note and import keeps a separate origin',async t=>{
  const {s,p,files,path,send}=await host(t,'film',[second]);
  const trial=s.coverTrials.save(p,plan(files[0])),uri=path+'/'+trial.id+'/feedback';
  const submit=(mode,groups,parent=null)=>send(uri,{data:JSON.stringify({mode,parent,groups})});
  const group={...imported(0)[0],authored:true};
  const local=[group];
  assert.equal((await submit('import',local)).status,400);
  assert.equal((await submit('write',imported(0))).status,400);
  assert.equal((await submit('write',[{...group,index:1}])).status,400);
  assert.equal((await submit('write',[{...group,notes:[{...packageNote(),resolved:true}]}])).status,400);
  const first=await submit('write',local);assert.equal(first.status,201);
  const {id}=await first.json();
  assert.equal((await submit('progress',imported(0),id)).status,409);
  const done=structuredClone(local);done[0].notes[0].resolved=true;
  const next=(await (await submit('progress',done,id)).json()).id;
  assert.ok(next&&next!==id);
  assert.equal((await (await submit('write',local,id)).json()).id,next);
  const book=s.coverTrials.feedback;
  assert.equal(book.open(p,next).groups[0].notes[0].resolved,true);
  const incoming=(await (await submit('import',imported(0),next)).json()).id;
  assert.ok(incoming&&incoming!==next);
  assert.equal(book.open(p,incoming).groups[0].authored,undefined);
  assert.equal(book.list(p,trial.id).length,3);
  assert.equal((await submit('write',[{...group,index:1,label:'B'}],next)).status,409);
  assert.equal((await submit('write',[{...group,index:1,label:'B'}],incoming)).status,201);
});

test('a new review in another tab can be checked twice without losing the local draft or replacing either save',
  {skip:!browser,timeout:45000},async t=>{
  const ctx=await host(t,'film',[second]),trial=ctx.s.coverTrials.save(ctx.p,plan(ctx.files[0]));
  const path=ctx.path+'/'+trial.id+'/feedback',book=ctx.s.coverTrials.feedback;
  const {ui,errors}=await viewer(t,ctx,path),el=k=>ui.locator('[data-cw-'+k+']');
  await ui.locator('[data-cf-write]').tap();
  await ui.locator('[data-draw][data-ready]').waitFor();
  await ui.locator('[data-centre]').tap();
  await el('text').fill('Keep the green light in frame.');
  await el('add').tap();
  let parent=null;
  for(const index of [0,1]){
    const data=JSON.stringify({mode:'import',parent,groups:imported(index)});
    parent=(await (await ctx.send(path,{data})).json()).id;
    assert.ok(parent);
    await el('finish').tap();
    await ui.getByRole('link',{name:'Open review '+(index+1)+' in a new tab',exact:true}).waitFor();
    assert.equal(await el('latest').getAttribute('href'),path+'/'+parent);
    assert.equal(await el('latest').getAttribute('target'),'_blank');
    assert.match(await el('list').innerText(),/green light/);
    assert.equal(book.list(ctx.p,trial.id).length,index+1);
    assert.equal(book.open(ctx.p,parent).groups[0].index,index);
  }
  const [other]=await Promise.all([ui.waitForEvent('popup'),el('latest').click()]);
  await other.locator('[data-cf-resolve]').waitFor();
  assert.match(await other.locator('[data-cf-text]').innerText(),/bear/);
  await other.close();
  assert.equal(await el('finish').innerText(),'Save as review 3');
  await el('finish').tap();
  await ui.waitForURL(u=>u.pathname.startsWith(path+'/'));
  await ui.locator('[data-cf-resolve]').waitFor();
  const [next,prior]=book.list(ctx.p,trial.id);
  assert.equal(next.version,3);
  assert.equal(prior.id,parent);
  const [kept]=book.open(ctx.p,next.id).groups[0].notes;
  assert.equal(kept.text,'Keep the green light in frame.');
  assert.equal(kept.marks[0].kind,'point');
  assert.deepEqual(errors,[]);
});

test('a populated schema 156 keeps imported decisions separate from local notes through upgrade, restore and rollback',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-cover-origin-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const source=join(dir,'studio'),db=join(source,'studio.sqlite'),before=join(dir,'before'),after=join(dir,'after');
  await mkdir(join(source,'library'),{recursive:true});
  const s=openStudio(db),p=project(s,'game'),file=pin(s,p,'Beacon',second),trial=s.coverTrials.save(p,plan(file));
  const hashes=[encoded(second),encoded(second)],book=s.coverTrials.feedback;
  const original=book.save(p,trial.id,hashes,{mode:'import',groups:imported(0),parent:null});
  await writeFile(join(source,'library',file.id),second);
  s.close();
  const old=new DatabaseSync(db);
  old.exec('PRAGMA user_version=156');old.close();
  assert.equal((await backupStudio(source,before)).schema,156);
  const upgraded=openStudio(db);
  let resolved,local;
  try{
    const current=upgraded.coverTrials.feedback;
    assert.deepEqual(current.open(p,original.id,hashes),original);
    const done=structuredClone(original.groups);done[0].notes[0].resolved=true;
    resolved=current.save(p,trial.id,hashes,{mode:'progress',parent:original.id,groups:done});
    local=current.save(p,trial.id,hashes,{mode:'write',parent:resolved.id,groups:[{...imported(0)[0],authored:true}]});
    assert.notEqual(local.id,resolved.id);
  }finally{upgraded.close();}
  assert.equal((await backupStudio(source,after)).schema,studioSchemaVersion);
  const copy=join(dir,'copy'),rollback=join(dir,'rollback');
  await restoreStudioBackup(after,copy);
  const reopened=openStudio(join(copy,'studio.sqlite'));
  try{
    for(const review of [original,resolved,local])assert.deepEqual(reopened.coverTrials.feedback.open(p,review.id,hashes),review);
    assert.deepEqual(reopened.coverTrials.open(p,trial.id),trial);
    assert.equal(digest(await readFile(join(copy,'library',file.id))),file.sha256);
  }finally{reopened.close();}
  await restoreStudioBackup(before,rollback);
  const prior=new DatabaseSync(join(rollback,'studio.sqlite'),{readOnly:true});
  try{
    assert.equal(prior.prepare('PRAGMA user_version').get().user_version,156);
    assert.deepEqual(prior.prepare('SELECT id FROM cover_feedback').all().map(r=>r.id),[original.id]);
    assert.equal(digest(await readFile(join(rollback,'library',file.id))),file.sha256);
  }finally{prior.close();}
});

import {realpath} from 'node:fs/promises';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';

test('a private review and its team comparison do not volunteer project context as cover ideas',async t=>{
  const {s,p,files,dir}=await host(t,'game',[second]),{missions}=s;
  s.projectDecisions.record(p,{id:randomUUID(),title:'Hidden identity',direction:'Secret clockwork in the lift.',
    rationale:'Save this for the finale.',outcome:'accepted'});
  s.gameDesign.save(p,{previous:'0','lens-puzzle':'yes',fantasy:'Secret clockwork detective.',
    loop:'Look for the secret clockwork.',scope:'Build one clock.',playtest:'Check one clue.'});
  const guide={id:randomUUID(),filename:'unseen.txt',kind:'document',preview:null,size:17,sha256:'8'.repeat(64)};
  const {assetId}=s.library.save(null,{title:'Secret clockwork guide',label:'Finale'},guide);
  s.library.pin(p,assetId,guide.id);
  for(const role of ['concept-artist',studioLead.guideRoleId])missions.consultations.changeGuide(p,role,guide.id,'add');
  const scopeId=missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',
    agentIds:[specialistConsultant.id,studioLead.id],actions:['plan']});
  const trial=s.coverTrials.save(p,plan(files[0]));
  const saved=s.coverTrials.feedback.save(p,trial.id,[encoded(second),encoded(second)],
    {mode:'write',parent:null,groups:[{...imported(0)[0],authored:true}]});
  function packets(options={}){
    const id=missions.draftCanvasQuestion(p,{scopeId,requestId:randomUUID(),kind:'direct',teamPlan:true,
      assignments:[{number:1,name:'Artist',actions:['plan']}],roleIds:['concept-artist','store-copywriter'],
      question:'Compare only the contrast.',...options},()=>{});
    return missions.details(p,id).tasks.map(task=>JSON.parse(task.input));
  }
  const secret=/Cold Station|final approach|clockwork|bear|flare|Last signal|One minute|private-mock/i;
  function limited(inputs){
    assert.equal(inputs.length,3);
    for(const input of inputs){
      const item=input.specialistWork??input.leadReview;
      assert.deepEqual(item.project,{media:'game'});
      assert.equal(input.projectDecisions,undefined);
      assert.equal(item.gameDesign,undefined);
      assert.deepEqual(input.specialistGuides,[]);
      assert.ok(input.specialistSkill?.id);
      assert.doesNotMatch(JSON.stringify(input),secret);
    }
  }
  for(const subject of ['covers.'+trial.id,'feedback.'+saved.id]){
    const review=studioWorkReview(s,p,subject);
    const asks=packets({studioWork:subject,question:review.question});
    limited(asks);
    const postId=randomUUID();
    s.postBrief(p,{id:postId,brief:'Try a silhouette.'},undefined,undefined,{studioWork:subject});
    const fromPost=packets({kind:'brief',postId});
    limited(fromPost);
    assert.equal(fromPost[0].specialistWork.canvasSource.body,'Try a silhouette.');
  }
  for(const input of packets()){
    assert.equal((input.specialistWork??input.leadReview).project.title,'Cold Station');
    assert.ok((input.specialistWork??input.leadReview).gameDesign);
    assert.equal(input.projectDecisions.length,1);
    if(input.specialistWork?.roleId!=='store-copywriter')assert.equal(input.specialistGuides.length,1);
  }
});

test('the default comparison asks each specialist their own question and edited wording stays whole',async t=>{
  const {s,p,dir,root,files,send}=await host(t,'film',[second]);
  const trial=s.coverTrials.save(p,plan(files[0]));
  const scopeId=s.missions.saveScope(p,{workspace:await realpath(dir),mode:'mission',
    agentIds:[specialistConsultant.id],actions:['plan']});
  const saved=s.coverTrials.feedback.save(p,trial.id,[encoded(second),encoded(second)],
    {mode:'write',parent:null,groups:[{...imported(0)[0],authored:true}]});
  const ask=async(studioWork,brief)=>{
    const result=await send(root+'/canvas',{id:randomUUID(),brief,studioWork,scopeId,askTeam:'yes',
      'role-concept-artist':'yes','role-store-copywriter':'yes','role-audience-researcher':'yes'});
    assert.equal(result.status,201);
    return s.missions.details(p,(await result.json()).id).tasks.map(t=>JSON.parse(t.input));
  };
  for(const subject of ['covers.'+trial.id,'feedback.'+saved.id]){
    const {question}=studioWorkReview(s,p,subject);
    const inputs=await ask(subject,question.replaceAll('\n','\r\n'));
    assert.equal(inputs.length,3);
    for(const item of inputs){
      const line=item.canvasQuestion.part;
      assert.match(line.shared,/130 × 81.25/);
      assert.equal(line.ask,question.split('\n').find(row=>row.startsWith({
        'concept-artist':'Concept Artist,','store-copywriter':'Store Copywriter,','audience-researcher':'Audience Researcher,'
      }[item.specialistWork.roleId])));
      assert.ok(question.startsWith(line.shared));
    }
    const edited=question+'\nEveryone, use five seconds.';
    for(const item of await ask(subject,edited)){
      assert.equal(item.canvasQuestion.part,undefined);
      assert.equal(item.specialistWork.canvasSource.body,edited);
      assert.deepEqual(item.specialistWork.project,{media:'film'});
    }
  }
});
