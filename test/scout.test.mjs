import assert from 'node:assert/strict';
import test from 'node:test';
import { worldPoint, sitePoint, streetLink, route, poseAt, measure } from '../src/scout/plan.mjs';
import { example } from '../src/scout/sample.mjs';
import { groundField } from '../src/scout/field.mjs';

const anchor={latitude:47.62,longitude:-122.345,radius:6371010};
const close=(a,b,eps=.00001)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);

test('the footprint frame reprojects to a separate map request even across longitude 180',()=>{
  for(const center of [anchor,{...anchor,latitude:-47,longitude:179.9999},{...anchor,latitude:85,longitude:-179.999}]) {
    for(const mark of [{east:0,north:0},{east:250,north:444},{east:-440,north:80}]) {
      const geo=worldPoint(center,mark);
      assert.ok(geo.longitude>=-180&&geo.longitude<180);
      const local=sitePoint(center,geo);
      close(mark.east,local.east); close(mark.north,local.north);
    }
  }
  const view={east:0,north:0,heading:357,pitch:-12,fov:54,label:'a private stop'};
  const dest=new URL(streetLink(anchor,view));
  assert.equal(dest.origin,'https://www.google.com');
  assert.deepEqual(Object.fromEntries(dest.searchParams),{
    api:'1',map_action:'pano',viewpoint:'47.6200000,-122.3450000',heading:'357',pitch:'-12',fov:'54'
  });
  assert.throws(()=>sitePoint(anchor,{latitude:-47.62,longitude:57.655}),/hemisphere/);
  assert.throws(()=>streetLink(null,view));
});

test('the scouting path has the same frames and floor on a map, on foot and in the camera',()=>{
  const demo=example(), field=groundField(demo);
  const plan=route(demo.plan,field);
  const report=measure(plan,field);
  assert.equal(report.blocked,0);
  assert.equal(report.frames,288);
  assert.equal(report.firstFailure,null);
  const a=poseAt(plan,field,0), b=poseAt(plan,field,report.frames-1);
  close(a.east,plan.stops[0].east);
  close(b.north,plan.stops.at(-1).north);
  close(a.up,field.ground(a.east,a.north)+plan.stops[0].height);
  const [one,two]=plan.stops;
  const turn=route({...plan,stops:[{...one,heading:350},{...two,heading:10}]},field);
  const mid=poseAt(turn,field,Math.floor((one.seconds*24-1)/2));
  assert.ok(mid.heading>359||mid.heading<1,'short turn over north');
  const building=demo.landmark;
  assert.ok(field.roof(building.east,building.north)>field.ground(building.east,building.north)+3);
  const bad=route({...plan,stops:[one,{...two,...building,height:1.7}]},field);
  assert.ok(measure(bad,field).blocked>0);
  assert.throws(()=>route({...plan,stops:[one]},field));
  for(const injected of [{east:'0'},{height:-10},{seconds:32},{heading:1e8},{fov:110},{pitch:91},{north:1e9}])
    assert.throws(()=>route({...plan,stops:[one,{...two,...injected}]},field));
});

import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { loadScene,sources } from '../src/scout/scene.mjs';
import { moveFoot } from '../src/scout/field.mjs';
import { studioWorkReview } from '../src/creative-review.mjs';

const project=(store,media='game')=>store.createProject({title:'The bell',description:'Find the tower.',media,creator:'Team'});

test('walking stops before the walls, cleared terrain follows triangles rather than bilinear samples',()=>{
  const scene=example();
  const field=groundField(scene);
  const start={east:0,north:1,up:field.walk(0,1)+1.65,heading:0};
  const end=moveFoot(field,start,40,0);
  assert.ok(end.north>17 && end.north<18.5);
  close(end.up,field.ground(end.east,end.north)+1.65);
  const tiny=groundField({terrain:[0,0,0,1,0,0,1,2,-1,0,0,0,1,2,-1,0,0,-1],city:[],street:[],
    bounds:{west:0,north:1,east:1,south:0}});
  close(tiny.ground(.5,.5),1);
  close(tiny.ground(.75,.25),.5);
  assert.ok(Number.isNaN(tiny.ground(1.1,0)));
  assert.throws(()=>groundField({...scene,terrain:[0,1,2]}));
});

test('a saved survey binds the route, project, pinned comparison and measurements to the version',async t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const p=project(store),other=project(store,'film'),s=store.scouts;
  const site=sources(store.library,p,'bell-hill'), data=await loadScene(site);
  const plan=structuredClone(data.scene.plan);
  plan.name='A private title';
  plan.review={allowance:5,requests:7,loading:'a private engine version'};
  Object.assign(plan.stops[0],{note:'a private observation',verdict:'lost'});
  const make=extra=>({key:site.key,stamp:site.digest,id:randomUUID(),latest:'',from:'',plan:JSON.stringify(plan),...extra});
  assert.throws(()=>s.input(p,site.key,'wrong'),/changed/);
  for(const input of ['tile-x','other','../..','tile-'+randomUUID(),'city-'+randomUUID()])
    assert.throws(()=>sources(store.library,p,input));
  const pin=store.library.save(null,{title:'My reference',label:'Approved draft',rights:'Original'},
    {kind:'image',id:randomUUID(),sha256:'e'.repeat(64),size:90,preview:'image/png',filename:'private.png'});
  plan.stops[0].photo=pin.versionId;
  assert.throws(()=>s.save(p,make(),data),/Pin/);
  store.library.pin(p,pin.assetId,pin.versionId);
  assert.throws(()=>s.save(p,make(),data),/rights/);
  assert.throws(()=>s.save(other,make({permissions:'yes'}),data),/Pin/);
  const first=make({permissions:'yes'});
  const a=s.save(p,first,data);
  assert.equal(a.version,1);
  assert.equal(a.report.blocked,0);
  assert.deepEqual(a.report.walkable,[true,true,true,true]);
  assert.equal(s.save(p,first,data).id,a.id);
  assert.throws(()=>s.save(p,make({permissions:'yes'}),data),/changed/);
  assert.throws(()=>s.save(p,make({stamp:'other'}),data),/changed/);
  assert.throws(()=>s.open(other,a.id));
  const draft=studioWorkReview(store,p,'scout.'+a.id);
  assert.equal(draft.crew.length,4);
  assert.doesNotMatch(JSON.stringify(draft),/a private|My reference|private.png|47[.]62/i);
  assert.throws(()=>studioWorkReview(store,other,'scout.'+a.id));
  store.library.unpin(p,pin.versionId);
  assert.throws(()=>s.choices(p,a),/pin the saved/);
  store.library.pin(p,pin.assetId,pin.versionId);
  assert.equal(s.choices(p,a)[0].id,pin.versionId);
  plan.stops[0].heading=90;
  const second=make({latest:a.id,from:a.id,permissions:'yes'});
  const b=s.save(p,second,data);
  assert.equal(b.version,2);
  assert.equal(s.open(p,b.id).parent,a.id);
  assert.notEqual(s.open(p,a.id).plan.stops[0].heading,b.plan.stops[0].heading);
  assert.equal(s.list(p).length,2);
  assert.throws(()=>s.save(p,{...first,plan:second.plan},data),/changed/);
});

async function visit(t) {
  const dir=await mkdtemp(join(tmpdir(),'gb-scout-check-'));
  const store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,runner:{},libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const p=project(store,'film'),base='/studio/projects/'+p+'/scout';
  t.after(async()=>{
    const closing=once(server,'close');
    server.close();server.closeAllConnections();await closing;
    store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const send=(path,fields,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie},
    ...(fields!==undefined&&{method:'POST',body:new URLSearchParams(fields)})});
  const signed=await send('/studio/sign-in',{key:accessKey});
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  return {store,p,base,origin,accessKey,send,cookie,libraryFiles};
}

test('a private location requires sign-in and origin, and path export excludes private material',async t=>{
  const {store,p,base,send,cookie}=await visit(t);
  const demo=example(),site=sources(store.library,p,'bell-hill');
  const shape=base+'/geometry?site=bell-hill&stamp='+site.digest;
  assert.equal((await send(shape)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(shape+'-wrong',undefined,cookie)).status,409);
  assert.equal((await send(shape,undefined,cookie)).status,200);
  const plan=demo.plan;
  Object.assign(plan.stops[0],{verdict:'lost',note:'private notes'});
  const fields={key:site.key,stamp:site.digest,id:randomUUID(),latest:'',from:'',plan:JSON.stringify(plan),permissions:''};
  assert.equal((await send(base,fields)).status,401);
  assert.equal((await send(base,fields,cookie,'https://other.invalid')).status,403);
  assert.equal((await send(base,{...fields,report:'{}'},cookie)).status,400);
  assert.equal((await send(base,{...fields,plan:'bad'},cookie)).status,400);
  assert.equal((await send(base,fields,cookie)).status,303);
  const file=base+'/'+fields.id+'/path.json';
  assert.equal((await send(file)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(file.replace(p,project(store)),undefined,cookie)).status,404);
  const res=await send(file,undefined,cookie);
  assert.equal(res.status,200);
  assert.equal(res.headers.get('cache-control'),'no-store');
  const path=await res.json();
  assert.equal(path.positions.length,288);
  assert.equal(path.positions.at(-1).east,32);
  assert.equal(path.anchor,null);
  assert.equal(path.checks.length,99.2);
  for(const hidden of ['private notes','lost',plan.name,fields.id,p])assert.ok(!JSON.stringify(path).includes(hidden));
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone can walk a route, compare a pinned reference, undo a move and ask the location team',
  {skip:!chrome,timeout:71000},async t=>{
    const {store,p,base,origin,accessKey,libraryFiles}=await visit(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(10000);
    const by=k=>page.locator('[data-scout] [data-'+k+']');
    const requests=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      if(new URL(r.request().url()).origin===origin)return r.continue();
      requests.push(r.request().url());return r.abort();
    });
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const bytes=await page.evaluate(()=>{
      const c=document.createElement('canvas');
      c.width=90;c.height=100;
      const ctx=c.getContext('2d');ctx.fillStyle='#a35930';ctx.fillRect(0,0,90,100);
      return c.toDataURL('image/png').split(',')[1];
    });
    const [pin]=await libraryFiles.retainGeneratedSet([{filename:'my-still.png',bytes:Buffer.from(bytes,'base64')}],
      files=>files.map(f=>store.library.save(null,{title:'My private still',label:'Verified',rights:'Original'},f)));
    store.library.pin(p,pin.assetId,pin.versionId);
    await page.goto(origin+base);
    const ready=()=>page.waitForFunction(()=>document.querySelector('[data-scout] [data-metrics]')?.textContent.includes('open ground'));
    await ready();
    assert.equal(await by('view').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    await by('play').tap();
    await page.waitForFunction(()=>document.querySelector('[data-scout] [data-frame]').valueAsNumber>0);
    await by('play').tap();
    assert.equal(await by('mode').textContent(),'Paused');
    await by('walk').tap();
    const start=await by('pose').textContent();
    await page.keyboard.down('w');
    await page.waitForFunction(before=>document.querySelector('[data-scout] [data-pose]').textContent!==before,start);
    await page.keyboard.up('w');
    await by('use').tap();
    close(+(await by('num=height').inputValue()),1.65);
    await by('undo').tap();
    close(+(await by('num=height').inputValue()),29);
    await by('add').tap();
    assert.equal(await by('marks').locator('button').count(),5);
    await by('remove').tap();
    await page.getByRole('button',{name:'Stop 3'}).tap();
    await by('compare').locator('summary').tap();
    await by('photo').selectOption(pin.versionId);
    await page.waitForFunction(()=>document.querySelector('[data-still] img').naturalWidth===90);
    await by('note').fill('A private clock note');
    await by('verdict').selectOption('lost');
    await by('log').locator('summary').tap();
    await by('review=service').fill('Private source');
    await by('review=allowance').fill('5');
    await by('review=requests').fill('8');
    assert.match(await by('budget').textContent(),/Above .* by 3/);
    await by('title').fill('A private test walk');
    await by('permit').check();
    await by('submit').tap();
    await page.waitForURL(/\/scout\/[\da-f-]{36}$/u);await ready();
    const saved=page.url(),id=saved.split('/').at(-1);
    assert.equal(store.scouts.open(p,id).plan.stops[2].photo,pin.versionId);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    await page.getByRole('link',{name:'Ask the location team'}).tap();
    await page.locator('[data-reference-crew]').tap();
    const question=await page.locator('#lc-text').inputValue();
    assert.match(question,/City Generation Specialist/);
    assert.doesNotMatch(question,/private (?:clock|test walk|still|source)|my-still[.]png/i);
    await page.goto(saved+'/edit');await ready();
    await page.getByRole('button',{name:'Stop 3'}).tap();
    assert.equal(await by('note').inputValue(),'A private clock note');
    await by('num=pitch').fill('12');
    await by('num=pitch').press('Tab');
    assert.equal(await by('photo').inputValue(),'');
    assert.equal(await by('review=requests').inputValue(),'0');
    assert.equal(await by('note').inputValue(),'');
    await by('submit').tap();
    await page.waitForURL(url=>url.href!==saved&&/\/scout\/[\da-f-]{36}$/u.test(url.pathname));await ready();
    assert.equal(store.scouts.open(p,id).plan.stops[2].verdict,'lost');
    assert.equal(store.scouts.open(p,page.url().split('/').at(-1)).plan.stops[2].verdict,'open');
    await page.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        return type.startsWith('webgl')?null:get.call(this,type,...args);
      };
    });
    await page.goto(saved);await ready();
    assert.equal(await by('view').isVisible(),false);
    assert.match(await by('status').textContent(),/3D unavailable/);
    await by('walk').tap();
    assert.equal(await by('mode').textContent(),'On foot');
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
});
