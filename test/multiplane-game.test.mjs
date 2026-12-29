import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {pathToFileURL} from 'node:url';
import {createWebBuilds} from '../src/web-build.mjs';
import {encodePng} from '../src/png.mjs';
import {session} from '../src/multiplane/session.mjs';
import {imageLayer} from '../src/multiplane/model.mjs';
import {newClip,freshPose} from '../src/cels/model.mjs';
import {artLayer,drawingLayer,startShot,initialCamera} from '../src/multiplane/model.mjs';
import {firstChoice,readChoice,pathOf} from '../src/multiplane/choice.mjs';

const project=(s,media)=>s.createProject({media,title:'Picture',creator:'Crew',description:'A moment in motion'});
const action=(clip,previous=null)=>({id:randomUUID(),previous,clip,workflow:null});
const save=(shot,previous=null)=>({request:randomUUID(),shot,previous});
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const playable=(data,previous=null)=>({id:randomUUID(),previous,data});

test('the handoff needs room on each side, an active performer and a bounded choice',()=>{
  const shot=startShot(),data=firstChoice(shot);
  assert.equal(readChoice(data,shot).actor,4);
  for(const changes of [{frame:-1},{frame:144},{actor:3},{pace:0},{pace:11},{notes:'No'},{question:'\n'},
    {right:{...data.left}},{left:{...data.left,take:'file:///local'}}])
    assert.throws(()=>readChoice({...data,...changes},shot));
  for(const change of [l=>l.visible=false,l=>l.keys[0].opacity=0,l=>l.keys[0].x=-4999]){
    const sample=structuredClone(shot);change(sample.layers[data.actor]);
    assert.throws(()=>readChoice({...data,frame:0},sample));
  }
  for(const sign of [-1,1]){
    const path=pathOf(shot,data);
    const start=path.view(0);
    assert.equal(path.step(sign,.25),null);
    const walk=path.view(.25);
    assert.ok(walk.dx*sign>0);
    assert.ok(Math.abs(walk.camera.x-start.camera.x-walk.dx/4)<1e-7);
    assert.equal(path.step(-sign,.25),null);
    assert.equal(path.view(.5).dx,0);
    assert.equal(path.step(sign,10),sign<0?'left':'right');
  }
});

test('branch choices and exact takes survive the schema 215 upgrade and relocation',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-plane-game-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'from'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const old=openStudio(path),p=project(old,'film'),q=project(old,'game');
  const shot=startShot(),opening=old.planes.save(p,save(shot)).id;
  const ending=old.planes.save(p,save(shot,opening)).id;
  const foreign=old.planes.save(q,save(shot)).id;
  old.close();
  const prior=new DatabaseSync(path);
  prior.exec('DROP TABLE plane_game; PRAGMA user_version=215;');prior.close();
  const studio=openStudio(path),data=firstChoice(shot);
  data.right.take=ending;
  const one=playable(data);
  try{
    const book=studio.planes.games;
    assert.equal(book.save(p,opening,one).id,one.id);
    assert.equal(book.save(p,opening,one).id,one.id);
    assert.throws(()=>book.save(q,opening,one),{status:404});
    assert.throws(()=>book.save(p,opening,{...one,data:{...data,pace:4}}),{status:409});
    assert.throws(()=>book.save(p,opening,playable({...data,right:{...data.right,take:foreign}})),{status:404});
    assert.throws(()=>book.save(p,ending,playable(data,one.id)),{status:400});
    book.save(p,opening,playable({...data,frame:60},one.id));
    assert.equal(book.history(p,opening,2).rows.length,1);
    assert.throws(()=>book.view(q,null,one.id),{status:404});
  }finally{studio.close();}
  const to=join(root,'to'),backup=join(root,'archive');
  assert.equal((await backupStudio(from,backup)).schema,studioSchemaVersion);
  await restoreStudioBackup(backup,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    const [last]=restored.planes.games.history(p,opening).rows;
    const scene=restored.planes.games.open(p,last.id);
    assert.equal(scene.previous,one.id);
    assert.equal(scene.data.right.take,ending);
    assert.equal(scene.data.frame,60);
  }finally{restored.close();}
});

async function host(t,options={}){
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/multiplane'};
}

test('a private film can become a reviewed browser game and a standalone, raster-only file',
  {skip:!browser,timeout:90000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-play-scene-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const webBuilds=createWebBuilds({storageDirectory:join(root,'builds')});
  const filmPrinter=createFilmPrinter({browser,enabled:true,scratchRoot:join(root,'print')});
  const {s,p,q,send,cookie,path,origin}=await host(t,{webBuilds,filmPrinter});
  const mark={tool:'fillBox',color:'#3c794b',xy:[2000,3500,8000,8000],width:4};
  const hidden={...mark,color:'#630f24'};
  const name='A private draft';
  const clip={...newClip(),name,size:'sprite',back:[hidden],poses:[
    {...freshPose(4,'private instruction'),ink:[mark]},
    {...freshPose(2),ink:[{...mark,color:'#c29928'}]}]};
  const row=s.cels.save(p,action(clip));
  const actor=drawingLayer(row,950,'figure');
  actor.keys[0].scale=16;
  const first={...startShot(),name,camera:[{...initialCamera}],frames:16,
    layers:[{...drawingLayer(row),visible:false},artLayer('sky',2400),actor]};
  const opening=s.planes.save(p,save(first)).id;
  const left=s.planes.save(p,save({...first,frames:8,paper:'#5e8f74',layers:[artLayer('peaks',2500)]})).id;
  const right=s.planes.save(p,save({...first,frames:20,layers:[artLayer('town',1900)]})).id;
  const stage=path+'/'+opening+'/play';
  assert.equal((await send(stage.replace(p,q))).status,404);
  assert.equal((await send(stage+'?frame=17')).status,400);
  assert.equal((await send(stage,{data:'{}'},'https://example.org')).status,403);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:1350,height:900},hasTouch:true});page.setDefaultTimeout(18000);
  const [key,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name:key,value}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const pc=k=>page.locator('[data-pc="'+k+'"]');
  const play=k=>page.locator('[data-scene="'+k+'"]');
  const phase=k=>page.waitForSelector('[data-phase="'+k+'"]');
  const field=(side,key)=>page.locator('[data-path="'+side+'"][data-key="'+key+'"]');
  const color=()=>play('stage').evaluate(c=>[...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data]);
  let allow;
  const pending=new Promise(resolve=>{allow=resolve;});
  await page.route('**/multiplane/play-client.mjs',async route=>{await pending;await route.continue();});
  const openingPage=page.goto(origin+stage+'?frame=5');
  assert.ok(await pc('question').isDisabled());
  assert.ok(await field('right','line').isDisabled());
  allow();await openingPage;
  await phase('idle');
  assert.equal(await pc('frame').inputValue(),'5');
  await page.getByRole('button',{name:'Open Studio guide'}).click();
  const tutor=page.locator('dialog.gb-tutor');
  await tutor.getByText('Ask a specialist or crew',{exact:true}).click();
  await tutor.getByText('Add settings from this editor',{exact:true}).click();
  await tutor.locator('.gb-editor').getByRole('button',{name:/Frame 5 after play or skip/}).waitFor();
  const settings=await tutor.locator('.gb-editor').innerText();
  assert.match(settings,/Frame 5 after play or skip/);
  assert.doesNotMatch(settings,/A private draft|Where will you go|private instruction/);
  await tutor.getByRole('button',{name:'Close guide'}).click();
  await pc('pace').fill('1');
  await pc('question').fill('Which way? <b>Choose</b>');
  await field('left','take').selectOption(left);
  await field('right','take').selectOption(right);
  await pc('save').click();await page.waitForURL(/\/plays\//);
  const [latest]=s.planes.games.history(p,opening).rows;
  const scene=path+'/plays/'+latest.id;
  assert.equal((await send(scene.replace(p,q)+'/play.html')).status,404);
  await play('start').click();await phase('walk');
  const center=await color();
  assert.deepEqual(center,[194,153,40,255]);
  await play('left').click();await phase('done');
  assert.equal(await play('message').innerText(),'You turn back.');
  await pc('build').click();await pc('canvas').waitFor();
  const revision=s.planes.games.built(p,latest.id);
  const {build,label}=s.revisionWebBuild(p,revision);
  await webBuilds.verify(build);
  assert.equal((await (await send(scene+'/build',{data:JSON.stringify({label})})).json()).id,revision);
  assert.equal((await send(scene+'/build',{data:JSON.stringify({label:'Changed'})})).status,409);
  s.cels.save(p,action(newClip(),row.id));
  const file=await send(scene+'/play.html');
  assert.match(file.headers.get('content-disposition'),/^attachment/);
  const html=await file.text();
  await webBuilds.withVerifiedAsset(build,build.files[0],async handle=>{
    assert.ok((await handle.readFile('utf8'))===html);
  });
  for(const needle of [p,row.id,latest.id,left,right,opening,name,'private instruction','#630f24','#3c794b','#c29928'])
    assert.equal(html.includes(needle),false,needle);
  const out=join(root,'game.html');await writeFile(out,html);
  await page.setViewportSize({width:320,height:710});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(out).href);
  await play('start').tap();await play('skip').tap();await phase('walk');
  assert.deepEqual(await color(),center);
  assert.equal(await play('message').textContent(),'Which way? <b>Choose</b>');
  assert.equal(await play('message').locator('b').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await play('pause').tap();assert.ok(await play('right').isDisabled());
  await play('pause').tap();
  await page.keyboard.down('ArrowRight');await phase('ending');await page.keyboard.up('ArrowRight');
  await phase('done');
  assert.equal(await play('message').innerText(),'You cross to the other side.');
  await play('start').tap();await phase('walk');
  assert.deepEqual(await color(),center);
  assert.deepEqual(errors,[]);
});

test('restoring a schema 217 project keeps the exact layer, source file and existing shot',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-plate-backup-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'owner'),path=join(from,'studio.sqlite'),to=join(root,'restored'),archive=join(root,'archive');
  const storageDirectory=join(from,'library');
  await mkdir(storageDirectory,{recursive:true});
  const files=createLibraryFiles({storageDirectory});
  const bytes=encodePng(3,1,Buffer.from([0,18,52,86,57,123,48,207,34,56]));
  const shot=startShot(),old=openStudio(path);
  let p,prior,pin;
  try{
    p=project(old,'film');
    prior=old.planes.save(p,save(shot)).id;
    [pin]=await files.retainGeneratedSet([{filename:'test.png',bytes}],
      ([file])=>[old.library.save(null,{title:'Signed proof',label:'1',rights:'Test'},file)]);
    old.library.pin(p,pin.assetId,pin.versionId);
  }finally{old.close();}
  const pre=new DatabaseSync(path);pre.exec('PRAGMA user_version=217;');pre.close();
  const studio=openStudio(path);
  const layer=imageLayer(studio.planes.images(p)[0]);
  const scene={...shot,layers:[layer]};
  let id;
  try{id=studio.planes.save(p,save(scene,prior)).id;}finally{studio.close();}
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const db=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(db.planes.open(p,prior).shot,shot);
    assert.deepEqual(db.planes.forPrint(p,id).shot,scene);
    const [picture]=db.planes.images(p);
    assert.equal(picture.id,pin.versionId);
    const restored=createLibraryFiles({storageDirectory:join(to,'library')});
    assert.deepEqual(await restored.readImage(picture),bytes);
  }finally{db.close();}
});

test('Undo keeps the most recent pictures within a decoded pixel budget',()=>{
  const replacement=()=>imageLayer({id:randomUUID(),title:'Artwork'});
  const edit=session({...startShot(),layers:[replacement()]}),drawings={};
  let keys;
  for(let i=0;i<24;i++){
    edit.edit(shot=>{shot.layers[0]=replacement();});
    const id=edit.state().shot.layers[0].source.version;
    drawings['picture-'+id]={image:{width:2048,height:2048}};
    keys=edit.compact(drawings);
  }
  assert.equal(keys.size,11);
  let count=0;
  while(edit.canUndo()){
    edit.undo();count++;
    assert.ok(keys.has('picture-'+edit.state().shot.layers[0].source.version));
  }
  assert.equal(count,10);
});

test('a pinned picture keeps its source version, alpha and framing through film and offline control',
  {skip:!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:90000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-plates-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(root,'assets');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,enabled:true,scratchRoot:join(root,'print')});
  const {s,p,q,send,cookie,path,origin}=await host(t,{libraryFiles,filmPrinter});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:390,height:834},hasTouch:true});page.setDefaultTimeout(14000);
  const [key,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name:key,value}]);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const el=k=>page.locator('[data-pl="'+k+'"]');
  const play=k=>page.locator('[data-scene="'+k+'"]');
  const color=(node,x=.5)=>node.evaluate((c,x)=>[...c.getContext('2d').getImageData(c.width*x,c.height/2,1,1).data],x);
  const add=async(title,filename,target)=>{
    const encoded=await page.evaluate(kind=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d');
      if(kind==='jpeg'){
        c.width=128;c.height=72;
        ctx.fillStyle='#1937aa';ctx.fillRect(0,0,128,72);
      }else{
        c.width=c.height=128;
        ctx.fillStyle=kind==='png'?'#f12345':'#33bc70';ctx.fillRect(40,40,48,48);
      }
      return c.toDataURL(kind==='jpeg'?'image/jpeg':'image/png').split(',')[1];
    },filename==='back.jpg'?'jpeg':target===p?'png':'hidden');
    const bytes=Buffer.concat([Buffer.from(encoded,'base64'),Buffer.from('private metadata')]);
    const [pin]=await libraryFiles.retainGeneratedSet([{filename,bytes}],
      ([file])=>[s.library.save(null,{title,label:'Original',rights:'Personal use',credit:'Private credit'},file)]);
    s.library.pin(target,pin.assetId,pin.versionId);
    return pin.versionId;
  };
  const plate=await add('Unpublished backdrop','back.jpg',p);
  const hidden=await add('Unreleased art','vault.png',q);
  await page.goto(origin+path+'?blank=1');
  await el('stack').getByRole('button',{name:/Evening sky/}).tap();
  assert.equal(await el('add-from').locator('[value="image:'+hidden+'"]').count(),0);
  await el('add-from').selectOption('image:'+plate);
  await el('replace').tap();
  await el('original').filter({hasText:'Unpublished backdrop'}).waitFor();
  assert.equal(+await el('depth').inputValue(),5000);
  const hero=await add('Hero <lighthouse>','cutout.png',p);
  await el('refresh').tap();
  await page.waitForFunction(id=>document.querySelector('[data-pl="add-from"]').value==='image:'+id,hero);
  await el('add').tap();
  await el('original').filter({hasText:'Hero <lighthouse>'}).waitFor();
  assert.match(await el('credit').textContent(),/Private credit/);
  const scale=page.locator('#pl-layer-scale');
  await el('fit').tap();assert.equal(await scale.inputValue(),'56');
  await el('fill').tap();assert.equal(await scale.inputValue(),'100');
  await el('undo').tap();assert.equal(await scale.inputValue(),'56');
  await el('frames').fill('6');await el('frames').press('Tab');
  const center=[241,35,69,255];
  assert.deepEqual(await color(el('image')),center);
  assert.ok((await color(el('image'),.35))[2]>150);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await el('save').tap();
  await page.waitForFunction(()=>document.querySelector('[data-pl="version"]').textContent==='Take 1');
  const [head]=s.planes.history(p).rows;
  const {shot}=s.planes.open(p,head.id);
  assert.equal(shot.layers[1].source.version,hero);
  await page.reload();await el('stack').getByRole('button',{name:/lighthouse/}).waitFor();
  assert.deepEqual(await color(el('image')),center);
  const extra={...shot.layers[1],source:{kind:'image',version:hidden},visible:false};
  const extended={...shot,layers:[...shot.layers,extra]};
  assert.equal((await send(path,{data:JSON.stringify(save(extended))})).status,409);
  assert.throws(()=>s.planes.save(q,save(shot)),{status:409});
  s.library.pin(p,s.planes.images(q)[0].assetId,hidden);
  const opening=s.planes.save(p,save(extended)).id;
  s.library.unpin(p,hidden);
  assert.equal(s.planes.forPrint(p,opening).shot.layers.length,2);
  const print=await send(path+'/'+opening+'/movie',{action:'print'});
  assert.equal(print.status,200,await print.text());
  const movie=s.planes.movies.find(p,opening);
  const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',
    ['-nostdin','-v','error','-i',join(storageDirectory,movie.id),'-vf','crop=4:4,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','pipe:1'],
    {encoding:'buffer',timeout:10000,windowsHide:true});
  assert.equal(stdout.length,6*3);
  assert.ok(stdout[0]>220&&stdout[1]<55&&stdout[2]<85);
  const data=firstChoice(extended);data.actor=1;data.left.take=head.id;
  const scene=s.planes.games.save(p,opening,{previous:null,id:randomUUID(),data});
  const url=path+'/plays/'+scene.id;
  await page.goto(origin+url);
  await play('start').tap();await page.waitForSelector('[data-phase="walk"]');
  assert.deepEqual(await color(play('stage')),center);
  const file=await send(url+'/play.html');
  assert.equal(file.status,200);
  const html=await file.text();
  for(const needle of [p,hero,hidden,plate,head.id,'Unpublished backdrop','lighthouse','cutout.png','vault.png','back.jpg',
    'Personal use','Private credit','private metadata','launch-clips/images'])assert.ok(!html.includes(needle),needle);
  const out=join(root,'scene.html');await writeFile(out,html);
  s.library.unpin(p,hero);
  assert.equal((await send(url+'/play.html')).status,409);
  assert.throws(()=>s.planes.games.save(p,opening,{previous:null,id:randomUUID(),data}),{status:409});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(out).href);

  await play('start').tap();await page.waitForSelector('[data-phase="walk"]');
  assert.deepEqual(await color(play('stage')),center);
  assert.ok((await color(play('stage'),.35))[2]>150);
  await play('left').tap();await page.waitForSelector('[data-phase="done"]');
  assert.deepEqual(errors,[]);
});
