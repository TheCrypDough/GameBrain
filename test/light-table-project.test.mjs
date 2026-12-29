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
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {encodePng} from '../src/png.mjs';
import {empty,pose} from '../src/light-table/sequence.mjs';
import {pack,unpack} from '../src/light-table/file.mjs';
import {restoreTake,sourcePictures} from '../src/light-table/stock.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const picture=(r,g,b)=>({width:1,height:1,png:new Blob([encodePng(1,1,Buffer.from([0,r,g,b,255]),4)])});
const sample=()=>({plan:{...empty(),fps:12,screen:'tall',rows:[pose(0),pose(1),{...pose(0),hold:4}]},
  pictures:[picture(200,0,0),picture(0,90,180)]});

test('prepare only bounded raster data, consolidate identical frames and reject bogus dimensions or corrupt chunks',async()=>{
  const data=sample();
  data.pictures[1]=data.pictures[0];
  const normalized=await sourcePictures(pack(data));
  assert.equal(normalized.count,1);
  assert.deepEqual(normalized.plan.rows.map(r=>r.source),[0,0,0]);
  data.pictures[0].width=2;
  await assert.rejects(sourcePictures(pack(data)),/prepared PNG/);
  data.pictures[0].width=1;
  const bytes=Buffer.from(await data.pictures[0].png.arrayBuffer());
  bytes[44]^=3;
  data.pictures[0].png=new Blob([bytes]);
  await assert.rejects(sourcePictures(pack(data)),/prepared PNG/);
});

async function host(t,print=false){
  const root=await mkdtemp(join(tmpdir(),'gb-take-')),home=join(root,'owner');
  const path=join(home,'studio.sqlite'),storageDirectory=join(home,'library');
  await mkdir(storageDirectory,{recursive:true});
  const old=openStudio(path);
  const make=media=>old.createProject({title:'Shoot',description:'Take a step',media,creator:'Studio'});
  const p=make('film'),q=make('game');old.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE light_movie; DROP TABLE light_take; PRAGMA user_version=208;');db.close();
  const s=openStudio(path),key=randomUUID();
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=print?createFilmPrinter({browser,scratchRoot:join(root,'print'),enabled:true}):null;
  const server=createStudioServer({store:s,libraryFiles,filmPrinter,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  let stopped=false;
  const stop=()=>{
    if(stopped)return;
    server.closeAllConnections();server.close();s.close();stopped=true;
  };
  t.after(async()=>{stop();await rm(root,{recursive:true,force:true,maxRetries:2})});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/studio/projects/'+p+'/content/frames/animate';
  const signed=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  const post=(meta,file,from=origin)=>fetch(url+'/save',{method:'POST',redirect:'manual',
    headers:{cookie,accept:'application/json',origin:from,'content-type':'application/octet-stream',
      'x-gamebrain-take':encodeURIComponent(JSON.stringify(meta))},body:file});
  return {root,home,p,q,storageDirectory,s,libraryFiles,stop,origin,url,cookie,post};
}
const info=()=>({id:randomUUID(),parent:null,name:'Turn',mission:null,workflow:null});

test('an explicit private save reuses sources, protects other projects and keeps older versions immutable',async t=>{
  const {p,q,s,post,url,cookie}=await host(t);
  const one=info(),data=sample();
  const send=meta=>post(meta,pack(data)).then(r=>r.status);
  assert.equal((await post(one,pack(data),'https://example.org')).status,403);
  assert.equal((await post(one,new Blob(['not a take']))).status,400);
  assert.equal(s.lightTakes.list(p).length,0);
  assert.equal(await send(one),200);
  assert.equal(await send(one),200);
  const first=s.lightTakes.open(p,one.id);
  assert.equal(first.frames,8);
  assert.equal(s.lightTakes.list(q).length,0);
  assert.throws(()=>s.lightTakes.open(q,one.id),{status:404});
  assert.equal((await fetch(url.replace(p,q)+'/'+one.id+'/source',{redirect:'manual',headers:{cookie,accept:'application/json'}})).status,404);
  data.plan.rows[1].hold=5;
  assert.equal(await send(one),409);
  const two={...info(),parent:first.id};
  assert.equal(await send(two),200);
  const second=s.lightTakes.open(p,two.id);
  assert.equal(second.frames,11);
  assert.equal(second.edition,2);
  assert.deepEqual(second.version,first.version);
  assert.equal(second.family,first.id);
  assert.equal(s.lightTakes.open(p,one.id).frames,8);
  assert.throws(()=>s.content.fromLightTable(p,two.id),{status:409});
  const f=await fetch(url+'/'+two.id+'/source',{headers:{cookie}});
  assert.equal(f.status,200);
  const next=await unpack(await f.blob());
  assert.deepEqual(next.plan.rows.map(r=>r.hold),[2,5,4]);
  assert.equal(next.pictures.length,2);
  assert.notEqual(await send({...info(),mission:randomUUID(),workflow:randomUUID()}),200);
  assert.equal(s.lightTakes.list(p).length,2);
});

test('each prepared PNG filter recovers exact colors and straight alpha',async()=>{
  const {unfilter}=await import('../src/light-table/unfilter.mjs');
  const first=[20,60,40,255,40,50,45,128],last=[18,60,55,244,38,49,44,125];
  const encoded=[
    [...last],
    [18,60,55,244,20,245,245,137],
    [254,0,15,245,254,255,255,253],
    [8,30,35,117,9,250,250,195],
    [254,0,15,245,254,255,245,253]
  ];
  for(const [filter,row] of encoded.entries())
    assert.deepEqual([...unfilter(new Uint8Array([0,...first,filter,...row]),2,2,4)],[...first,...last],String(filter));
});

test('the exact photographed action and its background choice can share a level with a drawing',async t=>{
  const {p,q,s,post,origin,url,cookie,libraryFiles}=await host(t);
  const {initial}=await import('../src/levels/track.mjs');
  const {newClip,freshPose}=await import('../src/cels/model.mjs');
  const {gameArt}=await import('../src/levels/actor.mjs');
  const {platformHTML}=await import('../src/levels/route.mjs');
  const {inflateSync}=await import('node:zlib');
  const {boardFiles}=await import('../src/levels/board-kit.mjs');
  const {takeKey}=await import('../src/levels/action-id.mjs');
  const {id}=info();
  const colored=rgba=>({width:2,height:1,png:new Blob([encodePng(2,1,Buffer.from([0,0,255,0,255,...rgba]),4)])});
  const plan=sample().plan;
  const file=pack({plan,pictures:[colored([220,0,40,255]),colored([50,30,190,128])]});
  assert.equal((await post({...info(),id},file)).status,200);
  const key=takeKey(id,'green');
  const pose=freshPose(5,'not in the game');
  pose.ink=[{tool:'fillBox',color:'#1b3785',xy:[1400,600,9600,7800],width:5}];
  const drawing=s.cels.save(p,{id:randomUUID(),previous:null,workflow:null,clip:{...newClip(),name:'Drawing',poses:[pose]}});
  const actor={idle:key,run:takeKey(id),jump:drawing.id,fall:null};
  const draft={id:randomUUID(),data:initial,workflow:null,copied:null,previous:null,sources:[],actor};
  const level=s.levels.save(p,draft);
  assert.deepEqual(level.actor,actor);
  assert.throws(()=>s.levels.save(q,{...draft,id:randomUUID()}),{status:404});
  assert.throws(()=>s.levels.save(p,{...draft,id:randomUUID(),actor:{...actor,idle:takeKey(id,'red')}}));
  const get=path=>fetch(path,{headers:{cookie,accept:'application/json'},redirect:'manual'});
  assert.equal((await get(url+'/'+id+'/sprite?key=bad')).status,400);
  assert.equal((await get(url.replace(p,q)+'/'+id+'/sprite?key=green')).status,404);
  const art=await gameArt(s,p,actor,libraryFiles);
  const sprite=await (await get(url+'/'+id+'/sprite?key=green')).json();
  assert.deepEqual(sprite,art.actions[0]);
  assert.equal(sprite.fps,12);
  assert.deepEqual(sprite.holds,[2,2,4]);
  const pixels=inflateSync(Buffer.from(sprite.pixels,'base64'));
  const read=(x,y)=>[...pixels.subarray((x+y*96)*4,(x+y*96+1)*4)];
  assert.deepEqual(read(48,50),[220,0,40,255]);
  assert.deepEqual(read(48,146),[50,30,190,128]);
  assert.notEqual(art.actions[1].pixels,sprite.pixels);
  const result=await platformHTML(level.data,art);
  const {profile,assets}=boardFiles({genre:'scroll',art},{map:[['.']],total:0,ferries:[]},{});
  assert.deepEqual(profile.actor.slots,{idle:0,run:1,jump:2,fall:-1});
  assert.equal(assets['godot/player_1.png'].readUInt32BE(16),288);
  const frozen=takeKey(id,'green',2);
  const standing={idle:frozen,run:key,jump:null,fall:null};
  const posed=s.levels.save(p,{...draft,id:randomUUID(),actor:standing});
  assert.deepEqual(s.levels.open(p,posed.id).actor,standing);
  const two=await gameArt(s,p,posed.actor,libraryFiles);
  assert.deepEqual(two.actions[0].holds,[1]);assert.deepEqual(two.actions[1],sprite);
  const crop=inflateSync(Buffer.from(two.actions[0].pixels,'base64'));
  assert.deepEqual(crop,pixels.subarray(96*96*4,2*96*96*4));
  assert.deepEqual(await (await get(url+'/'+id+'/sprite?key=green&pose=2')).json(),two.actions[0]);
  for(const bad of ['0','4','-1','1.5','02','1&pose=2']){
    assert.equal((await get(url+'/'+id+'/sprite?key=green&pose='+bad)).status,400);
  }
  assert.throws(()=>s.levels.save(p,{...draft,id:randomUUID(),actor:{...standing,idle:takeKey(id,'keep',4)}}));
  const play=url.replace('/content/frames/animate','/levels?drawing='+key);
  for(const params of ['&move=fall','&rest=3','&move=idle&rest=1','&move=run&rest=4','&move=run&rest=1&cast=x'])
    assert.equal((await get(play+params)).status,400);
  const sheet=boardFiles({genre:'scroll',art:two},{map:[['.']],total:0,ferries:[]},{});
  assert.equal(sheet.assets['godot/player_1.png'].readUInt32BE(16),96);
  assert.equal(sheet.assets['godot/player_2.png'].readUInt32BE(16),288);
  assert.ok(!(await platformHTML(posed.data,two)).includes(id));
  for(const secret of [id,drawing.id,level.id,p,'not in the game','Wind & rain',origin])
    assert.equal((result+JSON.stringify(profile)).includes(secret),false);
  await assert.rejects(gameArt(s,p,actor,null),/Library/);
});

test('a phone edit opens a pinned movie and private cut that recover with the exact source pictures',
  {skip:!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:60000},async t=>{
  const {p,q,s,root,home,storageDirectory,stop,url,origin,cookie}=await host(t,true);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>{errors.push(d.type());return d.dismiss()});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const $=k=>page.locator('[data-'+k+']');
  await page.goto(url);
  await $('open').setInputFiles({name:'private.gbframes',mimeType:'application/octet-stream',
    buffer:Buffer.from(await pack(sample()).arrayBuffer())});
  await $('poses').getByRole('button').nth(2).waitFor();
  await page.locator('.lt-keep summary').tap();
  await $('keep').getByLabel('Take name').fill('Wind & rain');
  await $('commit').tap();
  await page.waitForURL(u=>u.href.startsWith(url+'/'));
  await $('print').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const id=page.url().split('/').at(-1);
  const post=(path,body)=>fetch(path,{method:'POST',headers:{cookie,origin,accept:'application/json'},body:new URLSearchParams(body)});
  assert.equal((await post(url+'/'+id+'/print',{id:randomUUID()})).status,409);
  assert.equal((await post(url.replace(p,q)+'/'+id+'/print',{id})).status,404);
  const corrupt=async key=>{
    await page.route(url+'/'+id+'/'+key,async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{}});
    },{times:1});
    await $(key).tap();
    await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('incomplete'));
    assert.ok(await $(key).isEnabled());
    assert.equal(await page.locator('a[href*="undefined"]').count(),0);
  };
  await corrupt('print');
  await $('print').tap();
  try{await $('cut').waitFor({timeout:30000})}catch(e){t.diagnostic(await $('status').innerText());throw e}
  const movie=s.lightTakes.movie(p,id);
  assert.equal(movie.pinned,1);
  const {streams:[video]}=await inspectMedia(join(storageDirectory,movie.id),{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameCount,video.frameRate],[720,1280,8,'12/1']);
  await $('hold').fill('7');await $('hold').blur();
  assert.match(await $('film-hint').innerText(),/new version/);
  await $('undo').tap();
  await corrupt('cut');
  await $('cut').tap();await $('edit').waitFor();
  const saved=s.lightTakes.open(p,id);
  assert.equal((await post(url+'/'+id+'/cut',{id})).status,200);
  assert.equal(s.content.fromLightTable(p,id),saved.movie.cut);
  await $('edit').tap();
  await page.waitForURL(origin+'/studio/projects/'+p+'/content/cuts/'+saved.movie.cut);
  assert.deepEqual(errors,[]);
  await page.close();
  stop();
  const archive=join(root,'backup'),to=join(root,'moved');
  assert.equal((await backupStudio(home,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const files=createLibraryFiles({storageDirectory:join(to,'library')});
    const back=copy.lightTakes.open(p,id);
    assert.deepEqual(back,saved);
    await files.verify(back.movie);
    assert.equal(copy.content.fromLightTable(p,id),saved.movie.cut);
    const {bytes,time}=await restoreTake(files,back);
    assert.equal(time.frames,8);
    assert.deepEqual((await unpack(new Blob([bytes]))).plan,saved.plan);
  }finally{copy.close()}
});
