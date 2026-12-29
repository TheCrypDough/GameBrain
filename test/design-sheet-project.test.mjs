import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {encodePng} from '../src/png.mjs';
import {restoreTake} from '../src/light-table/stock.mjs';
import {encodeDesign,layers} from '../src/sheets/packet.mjs';
import {blank} from '../src/sheets/paper.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {motionPlan} from '../src/sheets/motion.mjs';
import {unpack} from '../src/light-table/file.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const picture=(r,g,b)=>({width:1,height:1,png:new Blob([encodePng(1,1,Buffer.from([0,r,g,b,255]),4)])});

async function host(t){
  const root=await mkdtemp(join(tmpdir(),'gb-art-')),home=join(root,'owner');
  const path=join(home,'studio.sqlite'),storageDirectory=join(home,'library');
  await mkdir(storageDirectory,{recursive:true});
  const old=openStudio(path);
  const make=media=>old.createProject({title:'Shoot',description:'Take a step',media,creator:'Studio'});
  const p=make('film'),q=make('game');old.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE design_sheet; PRAGMA user_version=211;');db.close();
  const s=openStudio(path),key=randomUUID();
  const libraryFiles=createLibraryFiles({storageDirectory});
  const server=createStudioServer({store:s,libraryFiles,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  let stopped=false;
  const stop=()=>{
    if(stopped)return;
    server.closeAllConnections();server.close();s.close();stopped=true;
  };
  t.after(async()=>{stop();await rm(root,{recursive:true,force:true,maxRetries:2})});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/studio/projects/'+p+'/look/sheets';
  const signed=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  const post=(data,from=origin)=>fetch(url+'/save',{method:'POST',redirect:'manual',
    headers:{cookie,accept:'application/json',origin:from,'content-type':'application/octet-stream'},body:data});
  return {root,home,p,q,storageDirectory,s,libraryFiles,stop,origin,url,cookie,post};
}

const view=()=>({...blank(),image:false,ink:false});
const info=()=>({id:randomUUID(),parent:null,name:'Paper skyline',mission:null,workflow:null,
  look:null,study:'site',mode:'original',lines:[12,48,79],
  views:[{...view(),image:true,note:'Private first view'},view(),{...view(),image:true,flip:true,zoom:125}]});

test('versions isolate projects, reject unexpected layers and reuse identical source pictures',async t=>{
  const {p,q,s,post,origin,url,cookie,home,root,stop}=await host(t);
  const pic=picture(110,140,190);
  const send=(meta,images=[pic,pic],from=origin)=>post(encodeDesign(meta,images),from).then(res=>res.status);
  const one=info();
  assert.equal(await send(one,[pic,pic],'https://example.org'),403);
  assert.equal((await post(new Blob(['not a sheet']))).status,400);
  assert.equal(await send(one,[pic]),400);
  assert.equal(await send({...one,script:'unused'}),400);
  assert.equal(await send({...one,views:[{...view(),ink:true},...one.views.slice(1)]}),400);
  assert.equal(await send({...one,lines:[0,20,80]}),400);
  assert.equal(await send({...one,mode:'active'}),400);
  assert.notEqual(await send({...one,workflow:randomUUID()}),200);
  assert.equal(s.designSheets.page(p).rows.length,0);
  assert.equal(await send(one),200);assert.equal(await send(one),200);
  assert.equal(await send({...one,study:'prop'}),409);
  assert.equal(await send(one,[pic,picture(120,20,55)]),409);
  const first=s.designSheets.open(p,one.id);
  assert.equal(first.edition,1);
  assert.throws(()=>s.designSheets.open(q,one.id),{status:404});
  for(const suffix of ['','/source']){
    const other=await fetch(url.replace(p,q)+'/'+one.id+suffix,{headers:{cookie}});
    assert.equal(other.status,404);assert.doesNotMatch(await other.text(),/Private first view/);
  }
  const other=s.looks.save(q,{action:'adopt',source:null,base:null,look:{...startingLook('anime'),name:'Evening',direction:'Make the hand visible.'}});
  assert.equal(await send({...info(),mode:'active',look:other.selected.id}),404);
  const two={...info(),name:'Later',parent:one.id};
  two.views[2].x=-15;two.views[0].note='A changed note';
  assert.equal(await send(two),200);
  const three={...info(),parent:one.id,name:'Alternate <b> lighting'};
  assert.equal(await send(three),200);
  const last=s.designSheets.open(p,three.id);
  assert.equal(last.edition,3);
  assert.equal(last.family,one.id);
  assert.equal(last.parent,one.id);
  assert.equal(s.designSheets.open(p,two.id).settings.views[2].x,-15);
  assert.equal(s.designSheets.open(p,one.id).settings.views[2].x,0);
  assert.equal(s.designSheets.page(p,last.number).rows.length,2);
  assert.deepEqual(last.version,first.version);
  const orig=await fetch(url+'/'+one.id+'/source',{headers:{cookie}});
  const bytes=Buffer.from(await orig.arrayBuffer());
  assert.equal(orig.status,200);
  assert.doesNotMatch(bytes.toString('latin1'),/Private|skyline|site|sheet/);
  assert.equal((await layers(new Blob([bytes]),['image','image'])).length,2);
  stop();
  const archive=join(root,'backup'),to=join(root,'restored');
  assert.equal((await backupStudio(home,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const files=createLibraryFiles({storageDirectory:join(to,'library')});
    assert.deepEqual(copy.designSheets.open(p,three.id),last);
    const restored=await restoreTake(files,copy.designSheets.open(p,one.id));
    assert.deepEqual(restored.bytes,bytes);
  }finally{copy.close()}
});

test('animation steps compact only the chosen images and repeat a precise hold',()=>{
  const art=['first',null,'last'];
  const parts=[{view:2,hold:4},{view:0,hold:3},{view:2,hold:8}];
  const clip=motionPlan(12,parts,art);
  assert.deepEqual(clip.pictures,['last','first']);
  assert.deepEqual(clip.time.exposures.map(r=>[r.source,r.start,r.end]),[[0,0,4],[1,4,7],[0,7,15]]);
  for(const bad of [[],[{view:1,hold:2}],[{view:0,hold:0}],Array(13).fill(parts[0])])
    assert.throws(()=>motionPlan(24,bad,art));
});

test('time an animation, try the player and keep a separate film take from the same private desk',
  {skip:!browser,timeout:45000},async t=>{
  const {s,p,origin,url,cookie}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(7000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const d=k=>page.locator('[data-ds-'+k+']');
  await page.goto(url);await page.locator('[data-design-desk][data-ready]').waitFor();
  await d('title').fill('Jump study');await d('note').fill('Private notes.');
  const canLeave=()=>page.evaluate(()=>dispatchEvent(new Event('beforeunload',{cancelable:true})));
  await d('file').setInputFiles([35,151,242].map((n,i)=>({
    name:'unused-'+i+'.png',mimeType:'image/png',buffer:encodePng(1,1,Buffer.from([0,200,n,98,255]),4)})));
  await d('save').tap();await page.waitForURL(u=>u.pathname.includes('/sheets/'));
  assert.ok(await canLeave());
  await d('animate').tap();
  assert.ok(await d('motion').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await d('rate').selectOption('12');await d('pace').selectOption('4');await d('return-loop').tap();
  await d('parts').locator('input').first().fill('3');
  assert.match(await d('length').innerText(),/1.25 s/);
  await d('play').tap();await d('play').tap();
  await d('scrub').press('End');assert.match(await d('step').innerText(),/Profile.*15 \/ 15/);
  await d('add-step').tap();await d('parts').locator('input').last().fill('0');
  assert.ok(await d('make').isDisabled());
  await d('parts').getByRole('button',{name:'Remove step 5'}).tap();
  await d('parts').locator('input').first().fill('');
  await d('dismiss').tap();
  assert.ok(await d('pending').isVisible());
  assert.ok(!await canLeave());
  await d('animate').tap();
  assert.equal(await d('parts').locator('input').count(),4);
  assert.equal(await d('parts').locator('input').first().inputValue(),'');
  assert.ok(await d('make').isDisabled());
  await d('parts').locator('input').first().fill('3');
  const [dl]=await Promise.all([page.waitForEvent('download'),d('download').tap()]);
  const {readFile}=await import('node:fs/promises'),bytes=await readFile(await dl.path());
  assert.doesNotMatch(bytes.toString('latin1'),/Private notes|unused-|Jump study/);
  const {plan,pictures}=await unpack(new Blob([bytes]));
  assert.equal(pictures.length,3);assert.deepEqual(plan.rows.map(r=>r.hold),[3,4,4,4]);
  assert.equal(s.lightTakes.list(p).length,0);
  await page.route(origin+'/studio/projects/'+p+'/content/frames/animate/save',async route=>{
    const response=await route.fetch();await route.fulfill({response,json:{}});
  },{times:1});
  await d('make').tap();await page.waitForFunction(()=>document.querySelector('[data-ds-message]').textContent.includes('confirm'));
  await d('make').tap();await d('paths').waitFor();
  assert.ok(await d('make').isDisabled());
  const [clip]=s.lightTakes.list(p);
  assert.ok(await canLeave());
  assert.equal(s.lightTakes.list(p).length,1);assert.equal(clip.frames,15);assert.equal(clip.fps,12);
  await d('action').selectOption('jump');await d('rest').selectOption('2');
  const open=async k=>{
    const [next]=await Promise.all([page.context().waitForEvent('page'),d(k).click()]);
    next.setDefaultTimeout(7000);next.on('pageerror',e=>errors.push(e.message));
    return next;
  };
  const game=await open('game'),lv=k=>game.locator('[data-lv-'+k+']');
  await lv('preview').waitFor();
  assert.match(await lv('action').textContent(),/Jumping · 15 frames at 12 fps/);
  assert.equal(await lv('hold="idle"').inputValue(),'2');
  await lv('hold="idle"').selectOption('3');
  await game.waitForFunction(()=>document.querySelector('[data-lv-action]').textContent.includes('Holding step 3'));
  await lv('save').tap();await lv('html').waitFor();
  const record=s.levels.open(p,game.url().split('/').at(-1));
  assert.equal(record.actor.idle,'take.keep.'+clip.id+'.3');
  assert.equal(record.actor.jump,'take.keep.'+clip.id);
  await game.close();
  const film=await open('light');
  await film.locator('[data-play-level]').waitFor();
  assert.equal(film.url(),origin+'/studio/projects/'+p+'/content/frames/animate/'+clip.id);
  await film.close();
  await d('parts').locator('input').first().fill('7');
  assert.ok(await d('paths').isHidden());assert.ok(await d('make').isEnabled());
  await d('dismiss').tap();assert.equal(await d('note').inputValue(),'Private notes.');
  assert.deepEqual(errors,[]);
});

test('a phone reopens ink on its own layer, exact project colors and notes after an interrupted save',
  {skip:!browser,timeout:40000},async t=>{
  const {s,p,origin,url,cookie}=await host(t);
  const first=s.looks.save(p,{action:'adopt',source:null,base:null,look:{...startingLook('anime'),name:'Evening',direction:'Make the hand visible.'}});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(7500);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const d=k=>page.locator('[data-ds-'+k+']');
  const ready=()=>page.locator('[data-design-desk][data-ready]').waitFor();
  const idle=()=>page.waitForFunction(()=>!document.querySelector('[data-design-desk]').inert);
  const art=()=>d('paper').evaluate(c=>Array.from(c.getContext('2d').getImageData(440,440,16,16).data));
  await page.goto(url);await ready();
  await d('study').selectOption('site');
  await d('file').setInputFiles({name:'unused.png',mimeType:'image/png',buffer:encodePng(1,1,Buffer.from([0,200,155,98,255]),4)});
  await idle();
  await d('look').selectOption('active');
  const original=await art();
  await d('tool="0"').tap();await d('paper').tap();
  const drawn=await art();
  assert.notDeepEqual(drawn,original);
  await d('title').fill('Two <views> & three');
  await d('note').fill('Keep the hill.\n夕暮れ');
  await page.route(url+'/save',async route=>{
    const response=await route.fetch();assert.equal(response.status(),200);
    await route.fulfill({response,json:{}});
  },{times:1});
  await d('save').tap();await idle();
  assert.match(await d('state').innerText(),/confirm/);
  assert.ok(await d('save').isEnabled());
  await d('save').tap();await idle();
  const saved=s.designSheets.page(p).rows;
  assert.equal(saved.length,1);assert.equal(page.url(),url+'/'+saved[0].id);
  s.looks.save(p,{action:'adopt',source:null,base:first.base,look:{...startingLook('cartoon'),name:'Evening',direction:'Make the hand visible.'}});
  await page.reload();await ready();
  assert.equal(await d('title').inputValue(),'Two <views> & three');
  assert.equal(await d('note').inputValue(),'Keep the hill.\n夕暮れ');
  assert.equal(await d('look').inputValue(),'pinned');
  assert.equal(await d('study').inputValue(),'site');
  assert.deepEqual(await art(),drawn);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await d('width').press('End');await d('tool="1"').tap();await d('paper').tap();
  assert.deepEqual(await art(),original);
  await d('save').tap();await idle();
  const list=s.designSheets.page(p).rows;
  assert.equal(list.length,2);assert.equal(list[0].parent,saved[0].id);
  await d('versions').selectOption(saved[0].id);await d('browse').tap();
  await page.waitForURL(url+'/'+saved[0].id);await ready();assert.deepEqual(await art(),drawn);
  await page.route(url+'/'+saved[0].id+'/source',route=>route.fulfill({status:404}),{times:1});
  await page.reload();await d('recovery').waitFor();
  assert.equal(await d('save').isVisible(),false);
  assert.equal(s.designSheets.page(p).rows.length,2);assert.deepEqual(errors,[]);
});
