import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {pathToFileURL} from 'node:url';
import {createWebBuilds} from '../src/web-build.mjs';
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
