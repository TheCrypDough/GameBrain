import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp,rm,writeFile,readdir,readFile,mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createFilmPrinter } from '../src/film-print/printer.mjs';
import { studioWorkReview } from '../src/creative-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio,studioSchemaVersion } from '../src/studio-store.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';
import { encodePng } from '../src/png.mjs';
import { decode } from '../src/splats/input.mjs';
import { aligned } from '../src/splats/align.mjs';
import { cameraBasis } from '../src/splats/renderer.mjs';
import { matchedBasis } from '../src/reconstruction/compare.mjs';
import { checkSettings,checkReport,connected,frameCapture,sparseCapture,trainingPoints } from '../src/reconstruction/coverage.mjs';
import { reconstructionWorker } from '../src/reconstruction/worker.mjs';
import { reconstructionTools } from '../src/reconstruction/tools.mjs';

const trial={count:6,baseline:null,fov:90};
function pose(index){
  const x=index-2;
  return {index,features:100,q:[0,1,0,0],t:[2-index,1.6,0],center:[x,1.6,0],forward:[0,0,-1]};
}
function demo(count=6){
  const poses=Array.from({length:count},(_,i)=>pose(i));
  const report={poses,width:256,height:192,focal:128,fov:90,eye:1.6,error:.4,tracks:3,found:120,retained:120};
  const data=Buffer.alloc(120*15);
  for(let i=0;i<120;i++){
    data.writeFloatLE(i/18-3,i*15);
    data.writeFloatLE(i%9*.36,i*15+4);
    data.writeFloatLE(-5-i%3,i*15+8);
    data.set([i+65,155,255-i],i*15+12);
  }
  return {report,data,ply:sparseCapture(data,report)};
}

test('sparse colours and coordinates survive the Library round trip and film marks share the same optical axes',()=>{
  const {data,ply,report}=demo();
  const result=checkReport(report,trial);
  assert.deepEqual(trainingPoints(ply,result),data);
  const view=frameCapture(ply,result,'coverage');
  assert.equal(view.plan.stops.length,6);
  assert.equal(view.plan.stops[0].heading,0);
  for(const [i,stop] of view.plan.stops.entries()){
    const basis=matchedBasis(result.poses[i],view.marks[i]);
    const film=cameraBasis({...stop,up:stop.height});
    for(const key of ['eye','right','up','forward'])for(let j=0;j<3;j++)
      assert.ok(Math.abs(basis[key][j]-film[key][j])<1e-6);
  }
  const {center}=aligned(decode(ply,'points.ply').points,view.plan.scale);
  assert.deepEqual(center,view.center);
  assert.equal(view.plan.stops[0].east+center[0],-2);
  assert.equal(center[1],0);
  assert.equal(view.plan.stops[0].north,center[2]);
  assert.throws(()=>sparseCapture(data.subarray(1),result));
  assert.throws(()=>trainingPoints(ply,{...result,retained:999}));
});
test('reject impossible poses, missing endpoints, distance mistakes, invalid focal lengths and false matches',()=>{
  const {report}=demo();
  assert.equal(checkReport(report,{...trial,baseline:5}).poses.length,6);
  assert.throws(()=>checkReport(report,{...trial,baseline:5.3}));
  for(const bad of [{count:49},{count:5},{baseline:0},{fov:101},{fov:NaN}])
    assert.throws(()=>checkSettings({...trial,...bad}));
  for(const bad of [{t:[0,0,0]},{forward:[0,1,0]},{q:[.5,.5,0,0]},{index:3},{center:[0,1,Infinity]},{features:0}]){
    const copy=structuredClone(report);
    Object.assign(copy.poses[2],bad);
    assert.throws(()=>checkReport(copy,trial));
  }
  for(const bad of [{focal:132},{fov:91},{height:3},{error:4},{tracks:1},{found:400},{poses:report.poses.slice(3)}])
    assert.throws(()=>checkReport({...report,...bad},trial));
  const sparse=[pose(0),pose(1),pose(3),pose(4),pose(5)];
  assert.deepEqual(connected(sparse),[3,4,5]);
  assert.deepEqual(connected([pose(0),pose(2),pose(4),pose(6),pose(8)]),[]);
  const tail=pose(5);tail.center[0]=70;
  assert.deepEqual(connected([...report.poses.slice(0,5),tail]),[0,1,2,3,4]);
  assert.throws(()=>checkReport({...report,poses:report.poses.slice(1)},{...trial,baseline:4}));
});
const hashes=v=>createHash('sha256').update(v).digest('hex');
function image(i){
  const body=Buffer.alloc(160*(240*3+1));
  for(let y=0;y<160;y++)for(let x=0;x<240;x++)
    body.set([30+i*8+y,80+x%90,180],y*(240*3+1)+1+3*x);
  return encodePng(240,160,body);
}
function group(count=6,title='Doorway'){
  const body=new FormData();
  for(const [k,v] of Object.entries({role:'outside',title,cleared:'yes',credit:'Test Studio',rights:'Permission for local training'}))body.set(k,v);
  for(let i=0;i<count;i++)body.append('photos',new File([image(i)],'private-'+i+'.png'));
  return body;
}
const makeProject=(store,media)=>store.createProject({title:'Walkthrough',creator:'Studio',media,description:'A room'});
async function host(t,worker,print=false,executable){
  const dir=await mkdtemp(join(tmpdir(),'gb-reconstruct-')),home=join(dir,'state'),folder=join(home,'library'),file=join(home,'studio.sqlite');
  await mkdir(home);
  const store=openStudio(file);
  const p=makeProject(store,'game'),film=makeProject(store,'film');
  const base='/studio/projects/'+p+'/places',api=store.library.places,book=api.reconstruction;
  const libraryFiles=createLibraryFiles({storageDirectory:folder}),accessKey=randomUUID();
  const calls=[];
  const fake=async job=>{
    calls.push(job.kind);
    if(fake.before)await fake.before(job);
    const {ply,report}=demo(job.options.count);
    for(const v of report.poses)assert.ok((await job.image(v.index)).length>30);
    if(job.kind==='targets'){
      assert.equal(job.points,null);
      const marks=[[-1,-6],[1,-6],[-1.5,-9],[1.5,-9]];
      return {targets:fake.badTargets??marks.flatMap(([x,z],id)=>report.poses.map(({index,center})=>({
        id,index,u:.5+(x-center[0])/(-z*2),v:.5+1.6*2/(-3*z),edge:14,margin:48,hamming:0
      })))};
    }
    if(job.kind!=='coverage'){
      assert.ok(job.points.equals(ply));
      assert.deepEqual(job.report,report);
    }
    if(job.kind==='locate'){
      const check=await job.image(48);
      assert.ok(check.equals(image(7)));
      const data=demo().data;
      const observations=Array.from({length:fake.weak?19:120},(_,i)=>{
        const [x,y,z]=[0,1,2].map(k=>data.readFloatLE(i*15+4*k));
        return [i,128+128*(x-.35)/-z,96+128*(1.6-y)/-z,[0,2,4]];
      });
      return {location:{q:[0,1,0,0],t:[-.35,1.6,0],observations}};
    }
    return {ply,report};
  };
  const filmPrinter=print?createFilmPrinter({enabled:true,browser:chrome,scratchRoot:join(dir,'renders')}):null;
  const layoutExporter=executable?(await import('../src/rooms/export.mjs')).createLayoutExporter({
    libraryFiles,executable,scratchRoot:join(dir,'native')}):undefined;
  const server=createStudioServer({store,libraryFiles,accessKey,filmPrinter,layoutExporter,reconstructionWorker:worker===undefined?fake:worker,
    runner:{},missionDispatch:false}).listen(0,'127.0.0.1');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();
    await done;store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const send=(path,data,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{cookie,Origin:from},
    ...(data!=null&&{method:'POST',body:data instanceof FormData?data:new URLSearchParams(data)})});
  const login=await send('/studio/sign-in',{key:accessKey});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const request=(path,fields)=>send(path,fields,cookie);
  const local=await request(base+'/local',{name:'The lobby'});
  assert.equal(local.status,303);
  const path=local.headers.get('location'),place=path.split('/').at(-2);
  const rows=()=>api.pictures(p,place).reverse();
  const fields=()=>({cleared:'yes',fov:'90',baseline:'',order:JSON.stringify(rows().map(({version,revision})=>({version,revision})))});
  return {store,api,book,dir,home,folder,file,p,film,base,place,path,cookie,origin,accessKey,send,request,calls,fake,fields,rows};
}
test('local-only sets, staged uploads, idempotent check, exact training, source export and matching film path',async t=>{
  const {store,api,book,folder,p,film,base,place,path,request,send,cookie,calls,fields,rows}=await host(t);
  assert.equal(api.open(p,place).localOnly,true);
  const privatePage=await send(path);
  assert.equal(privatePage.status,303);
  assert.match(privatePage.headers.get('location'),/sign-in/);
  assert.equal((await send(path+'/check',fields())).status,401);
  assert.equal((await send(path+'/check',fields(),cookie,'https://example.invalid')).status,403);
  for(const op of ['search','collect','thumbnail/'+randomUUID(),'place.kml'])
    assert.equal((await request(base+'/'+place+'/'+op)).status,405);
  assert.equal((await request(path.replace(p,film))).status,404);
  assert.equal((await request(path+'/check',fields())).status,400);
  const upload=await (await request(path+'/upload',group())).json();
  assert.equal(upload.versions.length,6);
  assert.deepEqual((await (await request(path+'/upload',group())).json()).versions,upload.versions);
  assert.equal(rows().length,6);
  const first=fields();
  assert.equal((await request(path+'/check',{...first,cleared:'no'})).status,400);
  const double=JSON.parse(first.order);double[2]=double[1];
  assert.equal((await request(path+'/check',{...first,order:JSON.stringify(double)})).status,400);
  assert.equal((await request(path+'/check',{...first,url:'file:///'})).status,400);
  assert.equal(calls.length,0);
  const {capture}=await (await request(path+'/check',first)).json();
  const sparse=book.get(p,place,capture);
  assert.equal(sparse.kind,'coverage');
  assert.equal(sparse.view.plan.stops.length,6);
  assert.deepEqual((await (await request(path+'/check',first)).json()),{capture});
  assert.deepEqual(calls,['coverage']);
  assert.equal((await readdir(folder)).length,7);
  const train=path+'/'+capture+'/train';
  const select={kind:'draft',cleared:'yes',digest:sparse.digest};
  assert.equal((await request(train,{...select,digest:'stale'})).status,409);
  assert.equal((await request(train,{...select,kind:'coverage'})).status,405);
  assert.equal((await request(train,{...select,kind:'constructor'})).status,400);
  const result=await (await request(train,select)).json();
  assert.ok(result.capture,result.error);
  const record=book.get(p,place,result.capture);
  assert.equal(record.parent,capture);
  assert.equal(record.training.steps,1800);
  assert.equal(record.sources[0].sha256,hashes(image(0)));
  assert.equal(record.sources[0].credit,'Test Studio');
  assert.equal(book.find(film,record.capture),null);
  assert.equal((await request(path.replace(p,film)+'/'+record.capture)).status,404);
  assert.deepEqual((await (await request(train,select)).json()),result);
  assert.equal((await readdir(folder)).length,8);
  assert.deepEqual(calls,['coverage','draft']);
  const manifest=await request(path+'/'+record.capture+'/cameras.json');
  assert.equal(manifest.status,200);
  const evidence=await manifest.json();
  assert.match(evidence.units,/Arbitrary/);
  assert.equal(evidence.sha256,hashes(await readFile(join(folder,record.capture))));
  assert.deepEqual(evidence.report,sparse.report);
  assert.deepEqual(evidence.view.plan,record.view.plan);
  assert.doesNotMatch(JSON.stringify(evidence),/latitude|private-\d|\.sqlite/u);
  const page=await (await request('/studio/projects/'+p+'/splats?source='+record.capture)).text();
  assert.match(page,/Recovered camera path/);
  assert.match(page,/Compare to source photos/);
  assert.equal(store.captures.source(p,record.capture).pin.sha256,evidence.sha256);
  assert.equal((await request(path+'/'+record.capture+'/train',{...select,digest:record.digest})).status,409);
  assert.equal((await request(path+'/check',{...first,fov:'NaN'})).status,400);
});

test('preflight rejects re-labelled images and a mid-solve unpin rolls back the staged PLY',async t=>{
  const {api,p,place,path,request,store,calls,folder,fields,rows,fake,book}=await host(t);
  await request(path+'/upload',group());
  const original=fields(),[one,two]=rows();
  api.edit(p,place,one.id,{revision:one.revision,role:'outside',note:'Look left'});
  assert.equal((await request(path+'/check',original)).status,409);
  assert.deepEqual(calls,[]);
  fake.before=()=>store.library.unpin(p,two.version);
  assert.equal((await request(path+'/check',fields())).status,409);
  assert.deepEqual(book.list(p,place),[]);
  assert.equal((await readdir(folder)).length,6);
  store.library.pin(p,two.asset_id,two.version);
  fake.before=undefined;
  const {capture}=await (await request(path+'/check',fields())).json();
  const scoped=book.get(p,place,capture);
  const train={cleared:'yes',kind:'draft',digest:scoped.digest};
  store.library.unpin(p,one.version);
  assert.equal((await request(path+'/'+capture+'/train',train)).status,409);
  store.library.pin(p,one.asset_id,one.version);
  store.library.unpin(p,capture);
  assert.equal((await request(path+'/'+capture+'/train',train)).status,409);
  assert.equal((await request(path+'/check',fields())).status,409);
  const without=await (await request(path+'/'+capture)).text();
  assert.match(without,/Pin the model again/);
  assert.equal((await readdir(folder)).length,7);
});
test('invalid original bytes, worker internals and no optional tools fail without exposing the workstation',async t=>{
  const {request,path,folder,rows,fields,fake,book,p,place}=await host(t);
  await request(path+'/upload',group());
  fake.before=()=>{throw new Error('This is a private host path.');};
  const failure=await request(path+'/check',fields());
  assert.equal(failure.status,422);
  assert.doesNotMatch(await failure.text(),/private host path/);
  fake.before=undefined;
  await writeFile(join(folder,rows()[1].version),Buffer.alloc(rows()[1].size,42));
  assert.ok((await request(path+'/check',fields())).status>=400);
  assert.equal(book.list(p,place).length,0);
  const plain=await host(t,null);
  assert.match(await (await plain.request(plain.path)).text(),/setup:reconstruction/);
  assert.equal((await plain.request(plain.path+'/check',{})).status,409);
  assert.equal(reconstructionWorker(null),null);
  assert.throws(()=>reconstructionTools({GAMEBRAIN_RECONSTRUCTION_TOOLS:'relative/path'}));
  assert.equal(reconstructionTools({XDG_DATA_HOME:folder},false).root,join(folder,'gamebrain','tools','reconstruction'));
  assert.equal(reconstructionTools({LOCALAPPDATA:folder},true).root,join(folder,'GameBrain','tools','reconstruction'));
});
test('closing the request stops native work before persistence and a busy worker rejects another set',async t=>{
  const {request,path,origin,cookie,fields,fake,book,p,place}=await host(t);
  await request(path+'/upload',group());
  const entered=Promise.withResolvers(),ended=Promise.withResolvers();
  fake.before=async job=>{
    entered.resolve();
    await new Promise(resolve=>job.signal.addEventListener('abort',resolve,{once:true}));
    ended.resolve();
    throw new Error('Cancelled');
  };
  const controller=new AbortController();
  const active=fetch(origin+path+'/check',{method:'POST',headers:{origin,cookie},body:new URLSearchParams(fields()),signal:controller.signal});
  await entered.promise;
  controller.abort();
  await assert.rejects(active);
  await ended.promise;
  assert.deepEqual(book.list(p,place),[]);
  const local=reconstructionWorker({});
  const busy=Promise.withResolvers(),release=Promise.withResolvers();
  const first=local({kind:'coverage',options:trial,image:async()=>{busy.resolve();await release.promise;return Buffer.alloc(0);}});
  await busy.promise;
  await assert.rejects(local({}),/another place/);
  release.resolve();
  await assert.rejects(first,/16 MiB/);
  await assert.rejects(local({signal:AbortSignal.abort()}),/Stopped/);
});
test('restore moves the exact PLY, pins, registered camera set and source terms to a new Studio',async t=>{
  const {home,dir,p,place,path,fields,book,request}=await host(t);
  await request(path+'/upload',group());
  const {capture}=await (await request(path+'/check',fields())).json();
  const sparse=book.get(p,place,capture);
  const {capture:model}=await (await request(path+'/'+capture+'/train',{cleared:'yes',digest:sparse.digest,kind:'detail'})).json();
  const before=book.get(p,place,model);
  const groundPlan=await (await request(path+'/'+model+'/floor',{checked:'yes',parent:'',anchor:JSON.stringify(ground(before))})).json();
  assert.equal(groundPlan.revision,1);
  const archive=join(dir,'archive'),target=join(dir,'restored');
  const saved=await backupStudio(home,archive);
  assert.equal(saved.files.length,9);
  assert.equal(saved.schema,studioSchemaVersion);
  await restoreStudioBackup(archive,target);
  const restored=openStudio(join(target,'studio.sqlite'));
  try{
    const after=restored.library.places.reconstruction.get(p,place,model);
    assert.deepEqual(after,before);
    assert.equal(after.training.steps,6000);
    const head=restored.library.places.rooms.latest(p,place);
    assert.equal(head.id,groundPlan.key);
    assert.deepEqual(head.plan.anchor,ground(after));
    const bytes=await readFile(join(target,'library',model));
    assert.equal(hashes(bytes),before.pin.sha256);
    for(const row of after.sources)assert.equal(row.sha256,hashes(await readFile(join(target,'library',row.version))));
    const work=restored.captures.source(p,model);
    assert.equal(work.pin.sha256,before.pin.sha256);
    assert.deepEqual(decode(bytes,work.pin.filename).count,before.view.count);
  }finally{restored.close();}
});

test('migration preserves an earlier saved place and a second open leaves the schema intact',async t=>{
  const home=await mkdtemp(join(tmpdir(),'gb-reconstruct-upgrade-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  const file=join(home,'studio.sqlite'),studio=openStudio(file),p=makeProject(studio,'film');
  const id=studio.library.places.add(p,{name:'Site',latitude:40,longitude:2,heading:3,pitch:0,fov:75});
  studio.close();
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE place_reconstruction; PRAGMA user_version=142;');
  db.close();
  for(let i=0;i<2;i++){
    const next=openStudio(file);
    try{
      assert.equal(next.library.places.open(p,id).heading,3);
      assert.deepEqual(next.library.places.reconstruction.list(p,id),[]);
    }finally{next.close();}
  }
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function display(t,{origin,accessKey}){
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===origin)return r.continue();
    faults.push('outgoing request');return r.abort();
  });
  const by=k=>page.locator('[data-reconstruction] [data-'+k+']');
  const fit=async()=>{
    // A locator can be visible in a new document before the stylesheet arrives.
    await page.waitForLoadState('domcontentloaded');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  };
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  return {page,by,fit,faults};
}
test('on a phone, choose the order, preview a registered frame, train, reopen an exact set and continue to film',
 {skip:!chrome,timeout:100000},async t=>{
  const app=await host(t),{page,by,fit,faults}=await display(t,app);
  await page.goto(app.origin+app.base);
  await page.locator('[data-local-set] summary').tap();
  await page.locator('[data-local-set] [name=name]').fill('The lobby');
  await page.locator('[data-local-set] button').tap();
  await page.waitForURL(app.origin+app.path);
  await fit();
  await by('guide').nth(1).tap();
  const upload=by('upload');
  assert.equal(await upload.locator('[name=role]').inputValue(),'inside');
  await upload.locator('[name=photos]').setInputFiles([7,4,5,6,2,3,1,0,8].map(i=>({
    name:'set-'+(6+i)+'.png',mimeType:'image/png',buffer:image(i)
  })));
  await upload.locator('[name=credit]').fill('Studio');
  await upload.locator('[name=rights]').fill('Local study');
  await upload.locator('[name=cleared]').check();
  await upload.locator('button').tap();
  await by('counter').waitFor();
  await fit();
  assert.match(await by('counter').innerText(),/^9 selected/);
  assert.equal(app.rows()[0].sha256,hashes(image(0)));
  assert.match(app.rows().at(-1).title,/09$/);
  await by('item').first().locator('canvas').waitFor();
  await by('thumbs').tap();
  await by('see').first().tap();
  await by('dialog').locator('button').tap();
  await by('later').first().tap();
  await by('item').last().locator('input').uncheck();
  const job=by('job');
  await job.locator('[name=fov]').fill('90');
  await job.locator('[name=cleared]').check();
  await by('start').tap();
  await by('report').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-wipe]')?.disabled===false);
  const record=app.book.get(app.p,app.place,page.url().split('/').at(-1));
  assert.equal(record.sources[0].sha256,hashes(image(1)));
  assert.equal(record.sources.length,8);
  await by('next').tap();
  assert.equal(await by('camera').inputValue(),'1');
  await by('prev').tap();
  await by('compare').tap({position:{x:19,y:12}});
  assert.ok(Number(await by('wipe').inputValue())<20);
  await fit();
  await job.locator('[name=cleared]').check();
  await by('start').tap();
  await page.locator('h2',{hasText:'Draft splat'}).waitFor();
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('[data-wipe]')?.disabled===false);
  const trained=page.url();
  await page.getByText('Change photo selection',{exact:true}).tap();
  await by('counter').waitFor();
  assert.match(await by('counter').innerText(),/^8 selected/);
  assert.equal(await by('item').first().getAttribute('data-version'),record.sources[0].version);
  assert.equal(await job.locator('[name=fov]').inputValue(),'90');
  await page.goto(trained);
  await page.locator('.rc-cta').tap();
  await page.waitForFunction(()=>document.querySelector('[data-splats] [data-play]')?.disabled===false);
  await fit();
  await page.getByText('Compare to source photos',{exact:true}).tap();
  await page.waitForURL(trained);
  assert.deepEqual(faults,[]);
});

const native=process.env.GAMEBRAIN_TEST_RECONSTRUCTION;
test('real host • solve a fresh set from the practice room and recover the measured camera separation',
 {skip:!chrome||!['cpu','gpu'].includes(native),timeout:900000},async t=>{
  const worker=reconstructionWorker();
  assert.ok(worker,'Run npm run setup:reconstruction on this test host.');
  const app=await host(t,worker),{page,by,fit,faults}=await display(t,app);
  await page.goto(app.origin+app.path);
  await page.locator('details:has(> [data-example]) summary').tap();
  await by('example').tap();
  await by('counter').waitFor({timeout:180000});
  await fit();
  assert.equal(app.rows().length,24);
  const job=by('job');
  assert.equal(await job.locator('[name=fov]').inputValue(),'75');
  await job.locator('[name=fov]').fill('');
  const position=i=>{
    const a=(-99+i*8.5)*Math.PI/180,r=2.55+.24*Math.sin(a*2.5);
    return [r*Math.sin(a),1.55+.47*Math.cos(a*2.18),-r*Math.cos(a)];
  };
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const baseline=distance(position(0),position(23));
  await job.locator('[name=baseline]').fill(baseline.toFixed(6));
  await job.locator('[name=cleared]').check();
  await by('start').tap();
  await by('report').waitFor({timeout:270000});
  const {report,view}=app.book.get(app.p,app.place,page.url().split('/').at(-1));
  assert.ok(report.poses.length>=22);
  assert.ok(report.retained>700);
  assert.ok(report.error<1);
  assert.ok(Math.abs(report.fov-75)<2);
  const first=report.poses[0].center;
  for(const {index,center} of report.poses)
    assert.ok(Math.abs(distance(first,center)-distance(position(0),position(index)))<.15);
  assert.ok(view.plan);
  const source=app.book.get(app.p,app.place,page.url().split('/').at(-1));
  const {lampCheck}=await import('../src/survey/lesson.mjs');
  assert.equal(lampCheck({...source,sources:source.sources.toReversed()},source.sources),null);
  await by('check-span').tap();
  const check=k=>page.locator('[data-distance] [data-'+k+']');
  await check('try').tap();
  assert.ok(await check('steps').isHidden());
  assert.match(await check('outcome').innerText(),/Within 5%/);
  await check('save').tap();
  await check('recorded').waitFor();await fit();
  const [measured]=app.store.spans.history(app.p,app.place,source.capture);
  assert.equal(measured.value.reference,null);
  assert.ok(Math.abs(measured.stats.estimate-6.4)<.25);
  await page.getByRole('link',{name:'Back to camera check'}).click();
  await by('report').waitFor();
  assert.match(await by('span-report').innerText(),/Last check · v1/);
  await by('new-view').locator('summary').first().tap();
  await by('example').tap();
  await by('locate').waitFor({timeout:30000});await fit();
  await by('locate').locator('[name=cleared]').check();
  await by('locate-go').tap();
  await page.waitForURL('**/reconstruct/*?extra=*',{timeout:250000});
  await by('location-result').waitFor();await fit();
  const extra=new URL(page.url()).searchParams.get('extra');
  const checkPose=app.store.viewChecks.open(app.p,extra,source.capture).pose;
  assert.equal(app.rows().length,25);
  assert.ok(checkPose.features>=50);
  assert.ok(checkPose.median<1);
  assert.equal(checkPose.nearby,false);
  for(const {index,center} of report.poses)
    assert.ok(Math.abs(distance(checkPose.center,center)-distance(position(10.5),position(index)))<.18);
  assert.deepEqual(app.book.get(app.p,app.place,source.capture),source);
  if(native==='gpu'){
    await by('train').locator('[name=cleared]').check();
    await by('start').tap();
    await page.locator('h2',{hasText:'Draft splat'}).waitFor({timeout:630000});
    assert.equal(new URL(page.url()).searchParams.get('extra'),extra);
    await by('differences').waitFor();await fit();
    const trained=app.book.get(app.p,app.place,new URL(page.url()).pathname.split('/').at(-1));
    assert.ok(trained.view.count>report.retained);
    assert.deepEqual(trained.report,report);
    await page.waitForFunction(()=>document.querySelector('[data-wipe]')?.disabled===false);
    await by('ground').tap();
    await page.locator('[data-survey] [data-example]').tap();
    const s=k=>page.locator('[data-survey] [data-'+k+']');
    assert.match(await s('size').textContent(),/6.4 m/);
    await s('confirm').check();
    await s('save').tap();
    await page.locator('[data-rooms] [data-plate]').waitFor();
    const {fit:groundFrame}=await import('../src/survey/frame.mjs');
    const {plan}=app.api.rooms.latest(app.p,app.place);
    const {cameras}=groundFrame(trained,plan.anchor);
    for(const c of cameras)assert.ok(distance([c.east-3.2,c.height,c.north+1.2],position(c.index))<.25);
    assert.equal(plan.stops.length,8);
  }
  await fit();
  assert.deepEqual(faults,[]);
});

function ground(record){
  const pair=(x,d)=>[1,3].map(index=>({index,u:.5+(x+2-index)/d/2,v:.5+1.6/d*2/3}));
  return {capture:record.capture,digest:record.digest,area:'path',span:2,pairs:[pair(-1,4),pair(1,4),pair(-1,7)]};
}
async function trainedFixture(t,print,executable){
  const app=await host(t,undefined,print,executable);
  const {request,path,fields,p,place,book}=app;
  await request(path+'/upload',group());
  const {capture}=await (await request(path+'/check',fields())).json();
  const select={cleared:'yes',digest:book.get(p,place,capture).digest,kind:'draft'};
  const model=await (await request(path+'/'+capture+'/train',select)).json();
  const trained=book.get(p,place,model.capture);
  return {...app,record:trained,trained:path+'/'+trained.capture};
}
test('a floor draft is bound to the exact place, source model, marked photos, match digest and layout revision',async t=>{
  const {request,send,api,store,p,film,path,place,base,cookie,rows,record,trained}=await trainedFixture(t);
  const route=trained+'/floor',dest=base+'/'+place+'/layout',anchor=ground(record);
  const body={parent:'',anchor:JSON.stringify(anchor),checked:'yes'};
  assert.equal((await request(path+'/'+record.parent+'/floor')).status,409);
  assert.equal((await send(route,body)).status,401);
  assert.equal((await send(route,body,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(route.replace(p,film))).status,404);
  assert.equal((await request(route,{...body,checked:'no'})).status,400);
  assert.equal((await request(route,{...body,anchor:'['})).status,400);
  assert.equal((await request(route,{...body,anchor:JSON.stringify({...anchor,digest:'a'.repeat(64)})})).status,400);
  assert.equal((await request(route+'?from='+randomUUID())).status,404);
  assert.equal((await send(trained+'/basis.json')).status,303);
  const model=await (await request(trained+'/basis.json')).json();
  assert.equal(model.digest,record.digest);
  assert.equal(model.sources,undefined);
  assert.equal(model.points.startsWith('/studio/projects/'+p+'/splats/points?source='),true);
  const image=rows()[1];
  store.library.unpin(p,image.version);
  assert.equal((await request(route,body)).status,409);
  store.library.pin(p,image.asset_id,image.version);
  assert.equal(api.rooms.latest(p,place),null);
  const result=await (await request(route,body)).json();
  const saved=api.rooms.latest(p,place);
  assert.equal(saved.revision,1);
  assert.deepEqual(result,{revision:1,key:saved.id,url:dest+'#capture'});
  assert.deepEqual(saved.plan.anchor,anchor);
  assert.equal(saved.plan.stops.length,6);
  assert.equal(saved.plan.walls.length,4);
  assert.equal((await request(route+'?from='+saved.id)).status,200);
  assert.deepEqual(await (await request(route,body)).json(),result);
  const next={...saved.plan,name:'My changes'};
  assert.equal((await request(dest,{record:JSON.stringify(next),parent:saved.id})).status,200);
  assert.equal((await request(route,{...body,parent:saved.id})).status,409);
  assert.equal(api.rooms.latest(p,place).plan.name,next.name);
  const other=api.add(p,{name:'Other'},null,true);
  const save=(key,plan)=>api.rooms.save(p,key,api.rooms.latest(p,key)?.id??'',JSON.stringify(plan));
  for(const key of ['design',other])assert.throws(()=>save(key,next),/this place/);
  assert.throws(()=>save(place,{...next,anchor:{...anchor,digest:'3'.repeat(64)}}));
  store.library.unpin(p,record.capture);
  assert.equal((await request(trained+'/basis.json')).status,409);
  assert.equal((await request(route,body)).status,409);
  assert.throws(()=>save(place,next),/pinned/);
  delete next.anchor;
  assert.equal(save(place,next).revision,3);
  assert.deepEqual(api.rooms.latest(p,place,saved.id).plan.anchor,anchor);
});

test('touch and keys match a ground plane, visit the aligned model and film, then remove private references from geometry',
 {skip:!chrome,timeout:90000},async t=>{
  const app=await trainedFixture(t),{page,fit,faults}=await display(t,app);
  const target=k=>page.locator('[data-survey] [data-'+k+']');
  const room=k=>page.locator('[data-rooms] [data-'+k+']');
  await page.goto(app.origin+app.trained);
  await page.locator('[data-ground]').tap();
  await target('image').first().waitFor();
  const camera=async(side,n)=>{
    await target('camera').nth(side).selectOption(''+n);
    assert.equal(await target('camera').nth(side).inputValue(),String(n));
    await page.waitForFunction(side=>!document.querySelectorAll('[data-zoom]')[side].disabled,side);
  };
  await camera(1,3);await camera(0,1);
  const {pairs}=ground(app.record);
  async function tap(i,m){
    const canvas=target('image').nth(i),r=await canvas.boundingBox();
    await canvas.tap({position:{x:m.u*r.width,y:m.v*r.height}});
  }
  await fit();
  for(const [i,pair] of pairs.entries()){
    await target('mark').nth(i).tap();
    for(const [j,m] of pair.entries())await tap(j,m);
    assert.match(await target('match').innerText(),/px miss/);
    if(!i){
      await target('zoom').first().tap();
      assert.equal(await target('zoom').first().innerText(),'3×');
      await target('image').first().press('ArrowRight');
      await target('image').first().press('ArrowLeft');
      await camera(0,0);
      await target('return').tap();
      assert.equal(await target('camera').first().inputValue(),'1');
    }
  }
  await target('span').fill('2');
  assert.match(await target('size').innerText(),/6 editable/);
  assert.equal(await target('save').isEnabled(),false);
  await target('confirm').check();
  await target('edge').tap();
  await tap(0,{u:.4,v:.85});await tap(0,{u:.56,v:.85});
  assert.match(await target('wall-info').innerText(),/1 traced/);
  assert.equal(await target('confirm').isChecked(),false);
  await target('confirm').check();
  await target('save').tap();
  await room('plate').waitFor();
  await fit();
  assert.match(await room('capture-info').innerText(),/Supplied scale/);
  await room('mode=film').tap();
  await room('seek').fill('71');
  await room('take').tap();
  assert.match(await room('message').innerText(),/frame 72/);
  await room('backdrop').selectOption('blend');
  await page.waitForFunction(()=>document.querySelector('[data-plate]').classList.contains('rm-blend'));
  await room('backdrop').selectOption('room');
  await room('plate').waitFor({state:'hidden'});
  await room('versions').locator('summary').tap();
  const ready=page.waitForEvent('download');
  await room('download').tap();
  const bytes=await readFile(await (await ready).path(),'utf8');
  assert.equal(JSON.parse(bytes).plan.walls.length,5);
  for(const field of ['"anchor"',app.record.capture,app.record.digest,'The lobby'])assert.equal(bytes.includes(field),false);
  await room('blank').tap();
  assert.equal(await room('registration').isVisible(),false);
  await room('undo').tap();
  await room('mode=walk').tap();
  await room('plate').waitFor();
  await room('detach').tap();
  assert.equal(await room('plate').isVisible(),false);
  await room('undo').tap();
  await room('plate').waitFor();
  await room('measure').tap();
  await target('preview').waitFor();
  assert.equal(await target('span').inputValue(),'2');
  assert.match(await target('wall-info').innerText(),/1 traced/);
  await fit();assert.deepEqual(faults,[]);
});

import yauzl from 'yauzl';
import { promisify } from 'node:util';

test('a registered set exports the exact pinned splat only by choice, with hand-entered credits and no source photos',async t=>{
  const {request,send,cookie,record,trained,store,api,folder,p,film,base,place,rows}=await trainedFixture(t);
  const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes'};
  assert.equal((await request(trained+'/floor',body)).status,200);
  const saved=api.rooms.latest(p,place),url=base+'/'+place+'/layout/kit';
  const fields={source:saved.id,digest:saved.sha256,quality:'fast',time:'blue',editor:'kit',scan:'omit'};
  const include={...fields,scan:'include',cleared:'yes',credit:'Studio · original practice material'};
  assert.equal((await send(url,include)).status,401);
  assert.equal((await send(url,include,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(url)).status,405);
  assert.equal((await request(url.replace(p,film),include)).status,404);
  assert.equal((await request(base+'/design/layout/kit',include)).status,409);
  assert.equal((await request(url,{...include,editor:'blender'})).status,409);
  for(const tweak of [{quality:'__proto__'},{time:'unknown'},{editor:'../../file'},
    {scan:'yes'},{credit:'  '},{credit:'a\0b'},{credit:'x'.repeat(1201)},{cleared:'no'},{sourceId:record.capture}])
    assert.equal((await request(url,{...include,...tweak})).status,400);
  async function download(options){
    const r=await request(url,options);
    assert.equal(r.status,200,r.ok?'':await r.text());
    assert.equal(r.headers.get('cache-control'),'no-store');
    assert.equal(r.headers.get('content-type'),'application/zip');
    assert.match(r.headers.get('content-disposition'),/layout-v1\.zip/);
    const zip=await yauzl.fromBufferPromise(Buffer.from(await r.arrayBuffer()),{strictFileNames:true});
    const list={};
    try{
      for await(const entry of zip.eachEntry()){
        const stream=await promisify(zip.openReadStream.bind(zip))(entry);
        const parts=[];
        for await(const part of stream)parts.push(part);
        const data=Buffer.concat(parts);
        for(const secret of [p,place,record.capture,record.digest,record.parent,saved.id,saved.sha256,rows()[0].version])
          assert.equal(data.includes(secret),false,entry.fileName);
        assert.ok(!Object.hasOwn(list,entry.fileName));
        list[entry.fileName]=data;
      }
    }finally{zip.close();}
    return list;
  }
  const geo=await download(fields),bundle=await download(include);
  assert.deepEqual(Object.keys(geo).sort(),['README.md','collision.glb','layout.gd','layout.glb','layout.json','layout.tscn','project.godot']);
  assert.deepEqual(Object.keys(bundle).sort(),[...Object.keys(geo),'native/.gdignore','native/CREDITS.txt','native/view.ply'].sort());
  for(const name of ['layout.glb','collision.glb'])assert.deepEqual(bundle[name],geo[name]);
  assert.equal(bundle['native/CREDITS.txt'].toString(),include.credit+'\n');
  assert.equal(hashes(bundle['native/view.ply']),record.pin.sha256);
  const manifest=JSON.parse(bundle['layout.json']);
  assert.equal(manifest.scan.sha256,record.pin.sha256);
  assert.equal(manifest.scan.metric,true);
  assert.equal(manifest.plan.anchor,undefined);
  assert.equal(manifest.plan.sheet,null);
  assert.equal(JSON.parse(geo['layout.json']).scan,undefined);
  assert.equal(geo['layout.json'].includes(record.pin.sha256),false);
  assert.equal((await request(url,{...include,digest:'0'.repeat(64)})).status,409);
  store.library.unpin(p,record.capture);
  assert.equal((await request(url,include)).status,409);
  store.library.pin(p,record.pin.asset_id,record.capture);
  const original=await readFile(join(folder,record.capture));
  original[original.length-1]^=1;
  await writeFile(join(folder,record.capture),original);
  assert.notEqual((await request(url,include)).status,200);
  const next=api.rooms.save(p,place,saved.id,JSON.stringify({...saved.plan,anchor:undefined}));
  assert.equal(next.revision,2);
  assert.equal((await request(url,fields)).status,409);
});

test('the one-file viewer strips calibration and private inputs and needs new permission to ship the model',
  {timeout:60000},async t=>{
    const {request,send,cookie,record,trained,api,store,p,place,base}=await trainedFixture(t);
    const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes'};
    assert.equal((await request(trained+'/floor',body)).status,200);
    const v=api.rooms.latest(p,place),url=base+'/'+place+'/layout/kit';
    const fields={source:v.id,digest:v.sha256,editor:'page',time:'sunset',quality:'full',coast:'flat',
      scan:'omit',label:'</script><img src="https://example.invalid/test">'};
    const withPhoto={...fields,scan:'include',credit:'A sample </script> · own work',cleared:'yes'};
    assert.equal((await send(url,withPhoto)).status,401);
    assert.equal((await send(url,withPhoto,cookie,'https://example.invalid')).status,403);
    for(const change of [{label:'x'.repeat(65)},{label:'new\nline'},{coast:'coast'},{scan:'include'},
      {credit:'unexpected'},{coast:'flat',editor:'kit'}])
      assert.equal((await request(url,{...fields,...change})).status,400);
    for(const form of [fields,withPhoto]){
      const reply=await request(url,form);
      assert.equal(reply.status,200);
      assert.equal(reply.headers.get('cache-control'),'no-store');
      assert.equal(reply.headers.get('content-type'),'application/octet-stream');
      assert.match(reply.headers.get('content-disposition'),/walkthrough-v1\.html/);
      const html=await reply.text();
      assert.ok(!html.includes(form.label)&&!html.includes(withPhoto.credit));
      const visit=JSON.parse(Buffer.from(html.split('id="file:visit.json">')[1].split('<')[0],'base64'));
      assert.equal(visit.label,form.label);
      assert.equal(visit.plan.anchor,undefined);
      assert.equal(visit.plan.sheet,null);
      assert.equal(visit.plan.source,'');
      assert.equal(visit.coast,false);
      assert.equal(visit.credit?.trim(),form.credit);
      assert.equal(html.includes('id="file:points.bin"'),form===withPhoto);
      assert.equal(!!visit.scan,form===withPhoto);
      for(const key of [p,place,v.id,record.digest,record.capture,record.pin.sha256,v.sha256])
        assert.ok(!JSON.stringify(visit).includes(key));
    }
    store.library.unpin(p,record.capture);
    assert.equal((await request(url,withPhoto)).status,409);
  });

async function pairedFixture(t,print){
  const app=await trainedFixture(t,print);
  const {request,api,p,base,place,book,record}=app;
  const {empty,addOpening,addRoom}=await import('../src/rooms/plan.mjs');
  const {joinSpaces}=await import('../src/rooms/join.mjs');
  const {exportPlan}=await import('../src/rooms/transfer.mjs');
  const second=await request(base+'/local',{name:'Private entrance'});
  const path=second.headers.get('location'),key=path.split('/').at(-2);
  await request(path+'/upload',group(6,'Private entrance'));
  const order=api.pictures(p,key).map(({version,revision})=>({version,revision}));
  const {capture}=await (await request(path+'/check',{cleared:'yes',fov:'90',baseline:'',order:JSON.stringify(order)})).json();
  const select={cleared:'yes',digest:book.get(p,key,capture).digest,kind:'detail'};
  const saved=await request(path+'/'+capture+'/train',select);
  const donor=book.get(p,key,(await saved.json()).capture);
  function room(source,back){
    const plan=empty();
    plan.anchor=ground(source);
    plan.name=back?'Lobby':'Private entrance';
    plan.start.north=back?4:-1;
    addRoom(plan,[-4,2],[4,back?9:-6]);
    Object.assign(addOpening(plan,back?'w1':'w3',4,'door'),{width:2,height:2.75});
    return api.rooms.save(p,source.place,'',JSON.stringify(plan));
  }
  const a=room(record,true),b=room(donor,false);
  const pair={primary:a.id,secondary:b.id,doorA:0,doorB:0,sideA:1,sideB:1};
  const shot=joinSpaces(a.plan,exportPlan(b.plan),{a:'o1',b:'door-1',sideA:1,sideB:1,intoA:true,depthA:2.6,depthB:4.4});
  assert.equal(shot.review.pass,true);
  shot.plan.anchor.pair=pair;
  return {...app,a,b,pair,plan:shot.plan,donor,key,where:base+'/'+place+'/layout'};
}

test('private passage binds both exact sources, scale and doors before save, preview and export',async t=>{
  const {api,store,a,b,key,p,film,place,record,donor,request,send,where,cookie,plan,pair}=await pairedFixture(t);
  const preview=where+'/pair',body={anchor:JSON.stringify(plan.anchor)};
  assert.equal((await send(preview,body)).status,401);
  assert.equal((await send(preview,body,cookie,'https://elsewhere.invalid')).status,403);
  assert.equal((await request(preview)).status,405);
  assert.equal((await request(preview.replace(p,film),body)).status,404);
  assert.equal((await request(preview.replace(place,key),body)).status,409);
  assert.equal((await request(preview,{anchor:'bad'})).status,400);
  const tryAnchor=anchor=>request(preview,{anchor:JSON.stringify(anchor)});
  assert.equal((await tryAnchor({...plan.anchor,span:4})).status,409);
  for(const change of [{secondary:randomUUID()},{secondary:a.id},{doorA:4},{doorB:0.2},{sideB:4},{primary:b.id}]){
    const anchor={...plan.anchor,pair:{...pair,...change}};
    assert.ok(!(await tryAnchor(anchor)).ok);
    assert.throws(()=>api.rooms.save(p,place,a.id,JSON.stringify({...plan,anchor})));
  }
  const updated=api.rooms.save(p,key,b.id,JSON.stringify({...b.plan,anchor:{...b.plan.anchor,span:null}}));
  assert.equal((await tryAnchor({...plan.anchor,pair:{...pair,secondary:updated.id}})).status,409);
  const r=await request(preview,body);
  assert.equal(r.status,200,r.ok?'':await r.text());
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.equal(r.headers.get('x-count'),'120');
  assert.equal(r.headers.get('x-first-count'),'80');
  assert.equal((await r.arrayBuffer()).byteLength,120*14*4);
  const saved=api.rooms.save(p,place,a.id,JSON.stringify(plan));
  const url=where+'/kit',fields={source:saved.id,digest:saved.sha256,quality:'fast',time:'blue',editor:'kit',scan:'omit'};
  const include={...fields,scan:'include',cleared:'yes',credit:'Original hall',partnerCredit:'Original court'};
  for(const change of [{partnerCredit:''},{partnerCredit:'x'.repeat(1201)},{credit:''},{cleared:'no'},{scan:'omit'}])
    assert.equal((await request(url,{...include,...change})).status,400);
  const unbox=async data=>{
    const response=await request(url,data);
    assert.equal(response.status,200,response.ok?'':await response.text());
    const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
    const list={};
    try{
      for await(const entry of zip.eachEntry()){
        const stream=await promisify(zip.openReadStream.bind(zip))(entry);
        const parts=[];
        for await(const chunk of stream)parts.push(chunk);
        const bytes=Buffer.concat(parts);
        for(const s of [a.id,b.id,key,place,donor.capture,donor.digest,record.capture,record.digest,'Private entrance'])
          assert.ok(!bytes.includes(s),entry.fileName);
        list[entry.fileName]=bytes;
      }
    }finally{zip.close();}
    return list;
  };
  const files=await unbox(include),scan=JSON.parse(files['layout.json']).scan;
  assert.deepEqual(scan.kept,[80,40]);assert.equal(scan.sha256,hashes(files['native/view.ply']));
  assert.equal(decode(files['native/view.ply'],'v.ply').count,120);
  assert.match(files['native/CREDITS.txt'].toString(),/Original hall\nB · Original court/);
  assert.equal(api.rooms.latest(p,key).id,updated.id);
  store.library.unpin(p,donor.capture);
  assert.equal((await request(url,include)).status,409);
  assert.equal((await request(preview,body)).status,409);
  assert.equal((await unbox(fields))['native/view.ply'],undefined);
  store.library.pin(p,donor.pin.asset_id,donor.capture);
  assert.equal((await request(preview,body)).status,200);
  store.library.unpin(p,record.capture);
  assert.equal((await request(url,include)).status,409);
});

test('two fitted photo models join by request on a phone, can be removed and need fresh permissions to leave Studio',
 {skip:!chrome,timeout:85000},async t=>{
  const app=await pairedFixture(t),{page,fit,faults}=await display(t,app);
  const {origin,where,b,record,donor,p,place,api,dir}=app;
  const q=k=>page.locator('[data-rooms] [data-'+k+']');
  await page.goto(origin+where);
  await q('link-tools').locator('summary').tap();await q('connect').tap();
  assert.ok(await q('join-scan').isHidden());
  await q('other').selectOption(b.id);
  await q('join-report').getByText(/144 clear/).waitFor();
  assert.ok(!await q('join-scan').isChecked());
  await q('join-scan').check();await fit();
  await q('use-join').tap();await q('plate').waitFor();
  await q('capture-info').getByText(/B · 40/).waitFor();await fit();
  await q('engine').locator('summary').tap();
  await q('with-scan').check();
  await q('attribution').fill('Hall');await q('partner-credit').fill('Court');await q('rights').check();
  await q('unpair').tap();
  assert.ok(!await q('with-scan').isChecked());
  assert.equal(await q('partner-credit').inputValue(),'');
  await q('undo').tap();await q('capture-info').getByText(/B · 40/).waitFor();
  assert.ok(!await q('rights').isChecked());
  await q('save').tap();await q('revision').getByText('v2',{exact:true}).waitFor();
  assert.deepEqual(api.rooms.latest(p,place).plan.anchor.pair,app.pair);
  await page.reload();await q('mode="film"').tap();
  await q('capture-info').getByText(/B · 40/).waitFor();
  await q('seek').fill('87');await q('take').tap();
  await q('engine').locator('summary').tap();
  await q('output').selectOption('page');
  await q('with-scan').check();await q('attribution').fill('Hall');await q('rights').check();
  assert.ok(!await q('kit').evaluate(v=>v.checkValidity()));
  await q('partner-credit').fill('Court');
  const task=page.waitForEvent('download');
  await q('deliver').tap();
  const file=join(dir,'joined.html');
  await (await task).saveAs(file);
  const bytes=await readFile(file);
  for(const s of [app.a.id,b.id,donor.digest,donor.capture,record.capture,record.digest,place,app.key])
    assert.equal(bytes.includes(s),false);
  await fit();assert.deepEqual(faults,[]);
  const offline=await page.context().browser().newPage({viewport:{width:375,height:812},offline:true,isMobile:true,hasTouch:true});
  offline.on('request',r=>{if(!r.url().startsWith('file:'))faults.push(r.url());});
  offline.on('pageerror',e=>faults.push(e.message));
  await offline.goto((await import('node:url')).pathToFileURL(file).href);
  await offline.selectOption('#layer','photo');
  await offline.locator('#photo').waitFor();
  await offline.locator('#info').tap();
  const text=await offline.locator('#notes').innerText();
  assert.ok(text.includes('Hall')&&text.includes('Court'));
  await offline.close();
  assert.deepEqual(faults,[]);
});

test('schema 146 surveys upgrade intact, then both measured sources and the derived view survive a relocated restore',async t=>{
  const {renderPair}=await import('../src/rooms/pair-render.mjs');
  const {home,dir,folder,p,place,key,a,b,plan,request,where}=await pairedFixture(t);
  const from=join(dir,'previous'),restored=join(dir,'first');
  await backupStudio(home,from);
  await restoreStudioBackup(from,restored);
  const dbPath=join(restored,'studio.sqlite'),old=new DatabaseSync(dbPath);
  old.exec('PRAGMA user_version=146');old.close();
  const upgraded=openStudio(dbPath);
  let view;
  try{
    const rooms=upgraded.library.places.rooms;
    assert.deepEqual(rooms.latest(p,place),a);assert.deepEqual(rooms.latest(p,key),b);
    view=rooms.save(p,place,a.id,JSON.stringify(plan));
  }finally{upgraded.close();}
  const result=await request(where+'/pair',{anchor:JSON.stringify(plan.anchor)});
  assert.ok(result.ok);
  const first=Buffer.from(await result.arrayBuffer());
  const next=join(dir,'paired'),later=join(dir,'moved');
  const backup=await backupStudio(restored,next);
  assert.ok(backup.schema>=147);
  await restoreStudioBackup(next,later);
  const final=openStudio(join(later,'studio.sqlite'));
  try{
    const files=createLibraryFiles({storageDirectory:join(later,'library')});
    assert.notEqual(folder,join(later,'library'));
    const rooms=final.library.places.rooms;
    const head=rooms.latest(p,place);
    assert.deepEqual(head,view);assert.deepEqual(rooms.latest(p,key),b);
    const fresh=await renderPair(rooms.pair(p,place,head.plan.anchor),files,true,()=>{});
    assert.ok(Buffer.from(fresh.points.buffer).equals(first));
  }finally{final.close();}
});

test('a location film in a game keeps both sets of credits private and shows the exact crossing in crew review',
 {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:200000},async t=>{
  const {store,p,api,request,where,a,place,plan,donor}=await pairedFixture(t,true);
  const first=api.rooms.save(p,place,a.id,JSON.stringify(plan));
  const fields={source:first.id,digest:first.sha256,editor:'film',time:'blue',quality:'fast',coast:'flat',
    sound:'silent',scan:'include',cleared:'yes',confirm:'yes',credit:'Terms A',partnerCredit:'Terms B'};
  const render=edit=>request(where+'/kit',{...fields,...edit});
  for(const edit of [{partnerCredit:''},{credit:''},{cleared:'no'},{confirm:'no'},{scan:'omit'}])
    assert.equal((await render(edit)).status,400);
  assert.equal(store.roomMovies.list(p,place).length,0);
  const response=await render({});
  assert.equal(response.status,200,response.ok?'':await response.text());
  const {movie}=await response.json();
  assert.equal(movie.mode,'pair');assert.equal(movie.sound,'silent');
  assert.equal(movie.frames,144);assert.match(movie.terms,/A · Terms A\nB · Terms B/);
  const same=await (await render({quality:'full',time:'sunset',coast:'sea'})).json();
  assert.equal(movie.id,same.movie.id);
  const review=focus=>{
    const id=store.roomMovies.mark(p,place,movie.id,71,focus);
    return studioWorkReview(store,p,'walk.'+id);
  };
  const leaders=new Set();
  for(const topic of ['camera','handoff','light','sound']){
    const draft=review(topic);
    leaders.add(draft.crew[0]);
    assert.equal(draft.link,'/places/'+place+'/layout#film-'+movie.id+'-71');
    assert.match(draft.question,/Frame 72 \/ 144/);
    assert.match(draft.question,/nearest doorway crossing at frame \d+/);
    assert.match(draft.question,/Silent/);
    assert.doesNotMatch(draft.question,/Private entrance|Terms [AB]|Lobby|\.png|\.ply/);
    for(const word of [first.id,donor.capture,place,p])assert.ok(!draft.question.includes(word));
  }
  assert.equal(leaders.size,4);
  store.library.unpin(p,donor.capture);
  assert.equal((await render({})).status,409);
  assert.equal((await request(where+'/film/'+movie.id)).status,200);
  assert.equal((await request(movie.media+'/preview')).status,200);
  assert.equal(review('handoff').version,1);
});

test('route photo check binds the saved survey and does not turn missing angles into measurements',async t=>{
  const {api,p,film,store,place,base,request,send,cookie,record,dir,home}=await trainedFixture(t);
  const plan={...(await import('../src/rooms/practice.mjs')).observatory(),anchor:ground(record)};
  const first=api.rooms.save(p,place,'',JSON.stringify(plan));
  const input={source:first.id,digest:first.sha256},url=base+'/'+place+'/layout/angles';
  assert.equal((await send(url,input)).status,401);
  assert.equal((await send(url,input,cookie,'https://other.invalid')).status,403);
  assert.equal((await request(url,{...input,cameras:'[]'})).status,400);
  assert.equal((await request(url,{...input,digest:'0'.repeat(64)})).status,409);
  assert.equal((await request(url.replace(p,film),input)).status,404);
  assert.equal((await request(url+'/'+first.id)).status,404);
  assert.equal(store.angles.exists(p,first.id),false);
  const r=await request(url,input);
  assert.equal(r.status,200,r.ok?'':await r.text());
  assert.match(r.headers.get('cache-control'),/no-store/);
  const {result}=await r.json();
  assert.deepEqual(Object.keys(result).sort(),['back','counts','film','metric','version']);
  assert.deepEqual(result.counts,[record.report.poses.length]);
  assert.ok(result.metric);
  assert.equal(result.film.length,288);assert.equal(result.back.length,288);
  for(const row of result.film.concat(result.back))assert.match(row,/^[-012]{108}$/);
  assert.equal((await request(url.replace(place,'design')+'/'+first.id)).status,404);
  assert.deepEqual((await (await request(url,input)).json()).result,result);
  assert.throws(()=>store.angles.keep(p,place,first.id,first.sha256,{...result,back:['missing']}));
  const less=api.rooms.save(p,place,first.id,JSON.stringify({...plan,anchor:{...plan.anchor,span:null}}));
  assert.equal((await request(url,input)).status,409);
  assert.equal((await (await request(url,{source:less.id,digest:less.sha256})).json()).result.metric,false);
  assert.equal((await (await request(url+'/'+first.id)).json()).layout.id,first.id);
  const backup=join(dir,'angles-copy'),dest=join(dir,'other-host');
  await backupStudio(home,backup);await restoreStudioBackup(backup,dest);
  const path=join(dest,'studio.sqlite');
  const after=openStudio(path);
  try{
    assert.deepEqual(after.angles.open(p,first.id).result,result);
    assert.throws(()=>after.angles.open(film,first.id));
  }finally{after.close();}
  const db=new DatabaseSync(path);
  db.prepare("UPDATE layout_angle_check SET digest=? WHERE source=?").run('0'.repeat(64),first.id);
  db.close();
  const replaced=openStudio(path);
  try{assert.throws(()=>replaced.angles.open(p,first.id),e=>e.status===409);}
  finally{replaced.close();}
});

test('photo check in a paired layout shows the return at eye height and takes a first step from that frame',
 {skip:!chrome,timeout:85000},async t=>{
  const app=await pairedFixture(t),{page,fit,faults}=await display(t,app);
  const {p,api,store,a,plan,place,where,origin,request,donor,key}=app;
  const head=api.rooms.save(p,place,a.id,JSON.stringify(plan)),url=where+'/angles';
  const q=k=>page.locator('[data-rooms] [data-'+k+']');
  await page.goto(origin+where+'#capture');
  await q('plate').waitFor();
  await q('mode="film"').tap();
  await q('angle-run').tap();await q('angle-panel').waitFor();await fit();
  const result=store.angles.open(p,head.id).result;
  assert.equal(result.counts.length,2);
  assert.equal(result.film.length,144);
  await q('look-back').tap();await q('angle-grid').waitFor();
  assert.equal(await q('look-back').getAttribute('aria-pressed'),'true');
  assert.ok(await q('eye').isDisabled());
  await q('angle-ink').uncheck();await q('angle-grid').waitFor({state:'hidden'});
  await q('angle-ink').check();
  await q('seek').fill('70');
  await page.waitForFunction(()=>document.querySelector('[data-angle-score]').textContent.startsWith('Frame 71 '));
  const back=await q('position').textContent();
  await q('look-film').tap();
  await page.waitForFunction(before=>document.querySelector('[data-position]').textContent!==before,back);
  const forward=await q('position').textContent();
  await q('look-back').tap();
  const download=page.waitForEvent('download');
  await q('field-notes').tap();
  const text=await readFile(await (await download).path(),'utf8');
  assert.match(text,/Look back · Frame/);assert.match(text,/local north/);
  for(const secret of [place,donor.capture,key,p,'Private entrance','Lobby',origin])assert.ok(!text.includes(secret));
  await q('take').tap();
  assert.match(await q('message').innerText(),/Walking from frame 71/);
  assert.equal(await q('position').textContent(),back);
  await q('look-behind').tap();
  await page.waitForFunction(before=>document.querySelector('[data-position]').textContent===before,forward);
  await q('mode="film"').tap();await q('angle-run').tap();
  await q('angle-ask').tap();await page.waitForURL('**/canvas?studioWork=angles.*');
  const draft=page.locator('[data-reference-crew]');
  assert.match(await draft.getAttribute('data-reference-crew'),/^geospatial-mapping-specialist,/);
  const question=await draft.getAttribute('data-question');
  assert.match(question,/Looking back, frame/);
  for(const secret of [place,donor.capture,key,p,'Private entrance','Lobby',origin,'heading','pitch','"forward"'])
    assert.ok(!question.includes(secret),secret);
  assert.equal(store.missions.list(p,5).length,0);
  const newer=api.rooms.save(p,place,head.id,JSON.stringify({...plan,stops:[]}));
  await page.locator('a[href="'+where+'#angles-'+head.id+'"]').first().click();
  await q('angle-panel').waitFor();await fit();
  assert.match(await q('message').textContent(),/earlier/);
  assert.equal(await q('seek').getAttribute('max'),'143');
  await q('undo').tap();
  assert.ok(await q('angle-panel').isHidden());
  assert.equal(api.rooms.latest(p,place).id,newer.id);
  assert.equal((await request(url,{source:newer.id,digest:newer.sha256})).status,400);
  const latest=api.rooms.save(p,place,newer.id,JSON.stringify(plan));
  store.library.unpin(p,donor.capture);
  assert.equal((await request(url,{source:latest.id,digest:latest.sha256})).status,409);
  assert.equal(store.angles.exists(p,latest.id),false);
  assert.deepEqual(faults,[]);
});

test('schema 148 upgrades and preserves a fitted doorway before the first angle check',async t=>{
  const {p,api,place,a,plan,dir,home}=await pairedFixture(t);
  const v=api.rooms.save(p,place,a.id,JSON.stringify(plan));
  const archive=join(dir,'old-angles'),out=join(dir,'upgraded-angles');
  await backupStudio(home,archive);await restoreStudioBackup(archive,out);
  const file=join(out,'studio.sqlite'),db=new DatabaseSync(file);
  db.exec('DROP TABLE layout_angle_check; PRAGMA user_version=148;');
  db.close();
  for(let i=0;i<2;i++){
    const studio=openStudio(file);
    try{
      assert.deepEqual(studio.library.places.rooms.latest(p,place),v);
      assert.equal(studio.angles.exists(p,v.id),false);
    }finally{studio.close();}
  }
});

test('a photo check waits for its own preview, refuses more queued work and rechecks a changed layout',async t=>{
  const {folder,store,p,place,a,plan,api}=await pairedFixture(t);
  const {createLayoutExporter}=await import('../src/rooms/export.mjs');
  const files=createLibraryFiles({storageDirectory:folder});
  let gate;
  const exporter=createLayoutExporter({libraryFiles:{...files,async *archiveChunks(pin){
    if(gate){
      gate.open.resolve();
      await gate.release.promise;
    }
    yield*files.archiveChunks(pin);
  }}});
  const head=api.rooms.save(p,place,a.id,JSON.stringify(plan));
  const input={store,p,key:place,rooms:api.rooms,check(){},anchor:plan.anchor,fields:{source:head.id,digest:head.sha256},
    response:{destroyed:false,writeHead(){},write(){},end(){}}};
  for(const action of ['hold','revise']){
    gate={open:Promise.withResolvers(),release:Promise.withResolvers()};
    const preview=exporter.preview(input);
    await gate.open.promise;
    await assert.rejects(exporter.angles({...input,key:'design'}),/in use/);
    const angles=exporter.angles(input);
    const settled=Promise.allSettled([preview,angles]);
    try{
      await assert.rejects(exporter.angles(input),/in use/);
      if(action==='revise')api.rooms.save(p,place,head.id,JSON.stringify({...plan,stops:[]}));
    }finally{gate.release.resolve();}
    const [one,two]=await settled;
    assert.equal(one.status,'fulfilled');
    if(action==='hold')assert.equal(two.value?.film.length,144,two.reason?.message);
    else assert.equal(two.reason?.status,409);
  }
});

test('leaving a pending photo check keeps the chosen mode and viewpoint',
 {skip:!chrome,timeout:60000},async t=>{
  const app=await pairedFixture(t),{page,fit,faults}=await display(t,app);
  const {api,a,place,plan,where,origin,p}=app;
  api.rooms.save(p,place,a.id,JSON.stringify(plan));
  const q=k=>page.locator('[data-rooms] [data-'+k+']');
  const ready=Promise.withResolvers(),next=Promise.withResolvers();
  await page.route('**/layout/angles',async route=>{
    const response=await route.fetch();
    ready.resolve(response.status());
    await next.promise;
    await route.fulfill({response});
  });
  await page.goto(origin+where+'#capture');await q('plate').waitFor();
  await q('mode="film"').tap();await q('angle-run').tap();
  try{
    assert.equal(await ready.promise,200);
    await q('mode="walk"').tap();await q('look-behind').tap();
  }finally{next.resolve();}
  await page.waitForFunction(()=>!document.querySelector('[data-angle-run]').disabled);
  assert.ok(await q('look-behind').isVisible());
  assert.ok(await q('angle-panel').isHidden());
  await fit();assert.deepEqual(faults,[]);
});

test('distance checks are verified locally, pinned to the original solve, recoverable and read from trained variants',
 async t=>{
  const app=await trainedFixture(t);
  const {p,film,book,place,record,store,cookie,request,send,trained,path,home,dir}=app;
  const source=book.get(p,place,record.parent);
  const view=path+'/'+source.capture,route=view+'/measure';
  const example={tolerance:5,reference:{kind:'cameras',indices:[0,5],actual:5},
    sample:{kind:'cameras',indices:[1,4],actual:3.2}};
  const post=value=>({digest:source.digest,measurement:JSON.stringify(value)});
  const fields=post(example);
  assert.equal((await send(route,fields)).status,401);
  assert.equal((await send(route,fields,cookie,'https://invalid.example')).status,403);
  assert.equal((await request(route.replace(p,film),fields)).status,404);
  assert.equal((await request(route,{...fields,pass:'yes'})).status,400);
  assert.equal((await request(route,{...fields,digest:record.digest})).status,409);
  assert.equal((await request(trained+'/measure',fields)).status,409);
  assert.equal((await request(route,post({...example,reference:example.sample}))).status,400);
  assert.equal((await request(route,post({...example,tolerance:-1}))).status,400);
  assert.equal((await request(route,{...fields,measurement:'null'})).status,400);
  assert.equal(store.spans.history(p,place,record.capture).length,0);
  const response=await request(route,fields);
  assert.equal(response.status,200,response.ok?'':await response.text());
  const result=await response.json();
  assert.equal(result.version,1);
  assert.deepEqual((await (await request(route,post({...example,pass:true,actual:0}))).json()),result);
  const one=store.spans.open(p,result.id);
  assert.equal(one.stats.pass,false);assert.equal(one.stats.estimate,3);
  assert.ok(Math.abs(one.stats.percent-6.25)<1e-7);
  const two=await (await request(route,post({...example,tolerance:7}))).json();
  assert.equal(two.version,2);assert.equal(store.spans.open(p,two.id).stats.pass,true);
  assert.equal(store.spans.open(p,result.id).stats.pass,false);
  assert.throws(()=>store.spans.open(film,result.id));
  assert.throws(()=>store.spans.open(p,result.id,record.capture));
  const saved=route+'?check='+result.id;
  assert.match(await (await request(saved)).text(),/Saved check v1/);
  assert.match(await (await request(trained)).text(),/Last check · v2/);
  assert.equal((await request(route+'?check=missing')).status,404);
  assert.equal((await request(saved.replace(p,film))).status,404);
  assert.equal(book.get(p,place,source.capture).digest,source.digest);
  assert.equal(store.missions.list(p,5).length,0);
  const backup=join(dir,'measure-backup'),dest=join(dir,'measure-result');
  await backupStudio(home,backup);await restoreStudioBackup(backup,dest);
  const file=join(dest,'studio.sqlite');
  const fresh=openStudio(file);
  try{assert.deepEqual(fresh.spans.open(p,result.id),one);}
  finally{fresh.close();}
  const db=new DatabaseSync(file);
  db.prepare('UPDATE camera_distance_check SET evidence=? WHERE id=?').run('null',result.id);
  db.close();
  const replaced=openStudio(file);
  try{assert.throws(()=>replaced.spans.open(p,result.id),e=>e.status===409);}
  finally{replaced.close();}
  store.library.unpin(p,source.sources[4].version);
  assert.equal((await request(route,fields)).status,409);
  assert.equal((await request(saved)).status,200);
  assert.deepEqual(store.spans.open(p,result.id),one);
});

test('phone distance check triangulates two features, shows a prediction and reopens its own crew draft',
 {skip:!chrome,timeout:60000},async t=>{
  const app=await trainedFixture(t);
  const {page,fit,faults}=await display(t,app);
  const {store,p,trained,path,origin,record,place,book}=app;
  const source=book.get(p,place,record.parent);
  const q=k=>page.locator('[data-distance] [data-'+k+']');
  await page.goto(origin+trained);
  await page.locator('[data-check-span]').tap();await q('metre').waitFor();await fit();
  await q('kind').selectOption('cameras');
  await q('camera').nth(0).selectOption('1');
  await q('camera').nth(1).selectOption('4');
  await q('metre').fill('3');
  assert.equal(await q('kind').inputValue(),'cameras');
  assert.equal(await q('next').isEnabled(),true,JSON.stringify([await q('match').innerText(),await q('help').innerText(),...faults]));
  await q('next').tap();
  assert.equal(await q('kind').inputValue(),'detail');
  await q('metre').fill('2.25');
  await q('camera').nth(0).selectOption('0');
  await q('camera').nth(1).selectOption('3');
  const {project}=await import('../src/survey/frame.mjs');
  for(const [j,x] of [-1,1].entries()){
    await q('point').nth(j).tap();
    for(const [side,i] of [0,3].entries()){
      const image=q('image').nth(side);
      await page.waitForFunction(index=>!document.querySelectorAll('[data-pane] [data-zoom]')[index].disabled,side);
      const {u,v}=project(source.report,[x,.4,-5],i);
      const box=await image.boundingBox();
      await image.tap({position:{x:u*box.width,y:v*box.height}});
    }
  }
  await page.waitForFunction(()=>!document.querySelector('[data-distance] [data-save]').disabled);
  assert.match(await q('outcome').innerText(),/Outside/);
  await q('camera').nth(0).selectOption('1');
  await q('return').tap();
  assert.equal(await q('camera').nth(0).inputValue(),'0');
  await q('image').nth(0).focus();
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowLeft');
  await q('save').tap();
  const where=path+'/'+source.capture+'/measure';
  await page.waitForURL('**/measure?check=*');await q('recorded').waitFor();await fit();
  const id=new URL(page.url()).searchParams.get('check');
  const saved=store.spans.open(p,id);
  assert.ok(Math.abs(saved.stats.estimate-2)<.08);
  assert.equal(saved.stats.pass,false);
  assert.equal(saved.value.sample.kind,'detail');
  await q('ask').tap();
  const draft=page.locator('[data-reference-crew]');
  assert.match(await draft.getAttribute('data-reference-crew'),/^geospatial-mapping-specialist,/);
  const question=await draft.getAttribute('data-question');
  assert.match(question,/outside/);
  for(const v of [id,place,record.capture,'The lobby','Doorway','2.25','Camera 1','"center"',origin])
    assert.equal(question.includes(v),false);
  assert.equal(store.missions.list(p,5).length,0);
  await page.locator('a[href="'+where+'?check='+id+'"]').first().click();await q('ask').waitFor();
  await q('tolerance').fill('30');await q('recorded').waitFor({state:'hidden'});
  assert.match(await q('outcome').textContent(),/Within/);
  await q('save').tap();
  await page.waitForFunction(old=>new URL(location.href).searchParams.get('check')!==old,id);
  assert.equal(store.spans.history(p,place,source.capture).length,2);
  assert.equal(store.spans.open(p,id).stats.pass,false);
  assert.deepEqual(faults,[]);
});

test('schema 149 upgrades to distance checks without changing a camera solve',async t=>{
  const {p,record,place,home,dir}=await trainedFixture(t);
  const backup=join(dir,'scale-old'),dest=join(dir,'scale-upgrade');
  await backupStudio(home,backup);await restoreStudioBackup(backup,dest);
  const file=join(dest,'studio.sqlite'),db=new DatabaseSync(file);
  db.exec('DROP TABLE camera_distance_check; PRAGMA user_version=149;');db.close();
  for(let i=0;i<2;i++){
    const studio=openStudio(file);
    try{
      assert.deepEqual(studio.library.places.reconstruction.get(p,place,record.capture),record);
      assert.deepEqual(studio.spans.history(p,place,record.capture),[]);
    }finally{studio.close();}
  }
});

test('linked departments keep the scan and credits in Stage and leave a geometry-only set for artists',
  {skip:!process.env.GAMEBRAIN_TEST_BLENDER,timeout:240000},async t=>{
    const {request,record,trained,api,dir,p,base,place,rows}=await trainedFixture(t,false,process.env.GAMEBRAIN_TEST_BLENDER);
    const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes'};
    assert.equal((await request(trained+'/floor',body)).status,200);
    const url=base+'/'+place+'/layout/kit',saved=api.rooms.latest(p,place);
    const draft={...saved.plan,name:'Secret workshop',source:'Private room concept',props:[],stops:[]};
    const source=api.rooms.save(p,place,saved.id,JSON.stringify(draft));
    const fields={source:source.id,digest:source.sha256,quality:'blockout',time:'blue',editor:'linked',scan:'omit'};
    const approval={...fields,scan:'include',credit:'Sample makers only',cleared:'yes'};
    assert.equal((await request(url,{...approval,cleared:'no'})).status,400);
    assert.equal((await request(url,{...approval,credit:''})).status,400);
    assert.equal((await request(url,{...approval,source:saved.id})).status,409);
    async function get(data){
      const result=await request(url,data);
      assert.equal(result.status,200,result.ok?'':await result.text());
      assert.match(result.headers.get('content-disposition'),/linked-v2\.zip/u);
      assert.equal(result.headers.get('cache-control'),'no-store');
      const zip=await yauzl.fromBufferPromise(Buffer.from(await result.arrayBuffer()),{strictFileNames:true});
      const entries={};
      try{
        for await(const file of zip.eachEntry()){
          const stream=await promisify(zip.openReadStream.bind(zip))(file),chunks=[];
          for await(const piece of stream)chunks.push(piece);
          const content=Buffer.concat(chunks);
          assert.equal(entries[file.fileName],undefined);
          entries[file.fileName]=content;
          for(const text of [p,place,source.id,record.digest,record.capture,'Secret workshop','Private room concept',rows()[0].version,dir])
            assert.ok(!content.includes(text),file.fileName);
          if(!['native/Stage.blend','native/CREDITS.txt'].includes(file.fileName))
            assert.ok(!content.includes(approval.credit),file.fileName);
        }
      }finally{zip.close();}
      for(const file of ['Props.blend','Architecture.blend','Ground.blend']){
        const bytes=entries['native/'+file];
        assert.ok(bytes?.includes('BLENDER'));
        for(const text of ['CREDITS.txt','Photo model','view.ply','layout.json'])assert.ok(!bytes.includes(text));
      }
      const info=JSON.parse(entries['native/parts.json']);
      assert.equal(info.frames,1);
      assert.deepEqual(info.images,[]);
      assert.equal(entries['native/layout.blend'],undefined);
      assert.ok(!entries['native/Inspect.html'].includes('view.ply'));
      return entries;
    }
    const included=await get(approval);
    assert.ok(included['native/Stage.blend'].includes(approval.credit));
    assert.ok(included['native/view.ply'].length);
    const plain=await get(fields);
    assert.equal(plain['native/view.ply'],undefined);
    assert.equal(plain['native/CREDITS.txt'],undefined);
    assert.ok(!plain['native/Stage.blend'].includes('Photo model'));
    for(const file of ['layout.glb','collision.glb','native/parts.json','native/Inspect.html'])
      assert.deepEqual(plain[file],included[file],file);
  });

async function moreImages(t){
  const app=await trainedFixture(t);
  const {request,path,rows,trained,record}=app;
  const result=await request(path+'/upload',group(8,'New location · Private'));
  assert.equal(result.status,200);
  const fields=({version,revision})=>({photo:version,revision,digest:record.digest,cleared:'yes'});
  const query=rows().at(-1);
  return {...app,locate:trained+'/locate',query,extra:fields(query),options:fields};
}

test('a separate photo can test every variant of one camera solution without being trained into it',async t=>{
  const app=await moreImages(t);
  const {p,film,place,record,trained,store,api,book,request,send,locate,extra,query,options,rows,calls,cookie,home,dir}=app;
  const {viewChecks}=store;
  const original=book.get(p,place,record.parent),base=app.path+'/'+record.parent;
  const route=(fields={})=>request(locate,{...extra,...fields});
  assert.equal((await send(locate,extra)).status,401);
  assert.equal((await send(locate,extra,cookie,'https://bad.example')).status,403);
  assert.equal((await request(locate.replace(p,film),extra)).status,404);
  assert.equal((await route({cleared:'no'})).status,400);
  assert.equal((await route({pose:'[]'})).status,400);
  assert.equal((await route({digest:original.digest})).status,409);
  assert.equal((await route({revision:randomUUID()})).status,409);
  assert.equal((await route(options(rows()[0]))).status,400);
  assert.equal((await route(options(rows()[6]))).status,400);
  assert.equal((await request(trained+'/train',{digest:record.digest,kind:'locate',cleared:'yes'})).status,400);
  assert.deepEqual(calls,['coverage','draft']);
  const response=await route();
  assert.equal(response.status,200,response.ok?'':await response.text());
  const {id}=await response.json();
  const check=viewChecks.open(p,id,original.capture);
  assert.equal(check.version,1);assert.equal(check.photo,query.version);assert.equal(check.pose.features,120);
  assert.ok(check.pose.median<1e-5);
  assert.deepEqual(viewChecks.history(p,place,record.capture),[check]);
  assert.deepEqual(viewChecks.history(p,place,original.capture),[check]);
  assert.throws(()=>viewChecks.open(p,id,record.capture));
  assert.throws(()=>viewChecks.open(film,id));
  assert.deepEqual(await (await request(base+'/locate',{...extra,digest:original.digest})).json(),{id});
  assert.deepEqual(calls,['coverage','draft','locate']);
  assert.equal((await request(trained+'?extra='+randomUUID())).status,404);
  assert.equal((await request(trained.replace(p,film)+'?extra='+id)).status,404);
  const {capture:another}=await (await request(app.path+'/check',{...app.fields(),order:JSON.stringify(original.sources
    .toReversed().map(({version,revision})=>({version,revision})))})).json();
  assert.ok(another);
  assert.equal((await request(app.path+'/'+another+'?extra='+id)).status,404);
  assert.deepEqual(book.get(p,place,record.capture),record);
  assert.deepEqual(book.get(p,place,original.capture),original);
  const cameras=await (await request(trained+'/cameras.json')).json();
  assert.equal(cameras.report.poses.length,6);
  assert.ok(!JSON.stringify(cameras).includes(query.version));
  assert.equal(store.missions.list(p,10).length,0);
  const backup=join(dir,'photo-backup'),dest=join(dir,'photo-result');
  await backupStudio(home,backup);await restoreStudioBackup(backup,dest);
  const again=openStudio(join(dest,'studio.sqlite'));
  try{assert.deepEqual(again.viewChecks.open(p,id),check);}
  finally{again.close();}
  assert.ok(studioSchemaVersion>=152);
  const db=new DatabaseSync(join(dest,'studio.sqlite'));
  db.exec('DROP TABLE camera_view_check; PRAGMA user_version=151;');db.close();
  const updated=openStudio(join(dest,'studio.sqlite'));
  try{
    assert.deepEqual(updated.viewChecks.history(p,place,record.capture),[]);
    assert.deepEqual(updated.library.places.reconstruction.get(p,place,record.capture),record);
  }finally{updated.close();}
  api.edit(p,place,query.id,{revision:query.revision,role:'plan',note:''});
  assert.equal((await route()).status,409);
  assert.equal((await route(options(rows().at(-1)))).status,409);
  assert.deepEqual(viewChecks.open(p,id),check);
});

test('no new view is saved for a weak match or changes while the worker runs',async t=>{
  const {fake,store,p,api,request,locate,extra,rows,place,record,query}=await moreImages(t);
  fake.weak=true;
  assert.equal((await request(locate,extra)).status,422);
  fake.weak=false;
  fake.before=()=>{
    const first=rows()[0];
    api.edit(p,place,first.id,{revision:first.revision,role:first.role,note:'Another note'});
  };
  assert.equal((await request(locate,extra)).status,409);
  fake.before=()=>store.library.unpin(p,query.version);
  assert.equal((await request(locate,extra)).status,409);
  assert.equal(store.viewChecks.history(p,place,record.capture).length,0);
});

test('an extra camera opens side by side crops, a colour difference view, another pass and a private crew draft',
 {skip:!chrome,timeout:65000},async t=>{
  const app=await moreImages(t);
  const {store,p,record,query,extra,trained,path,origin}=app;
  const {page,by,fit,faults}=await display(t,app);
  await page.goto(origin+trained);await fit();
  await by('new-view').getByText('Test a new angle',{exact:true}).tap();
  const job=by('locate');
  assert.equal(await job.locator('option').count(),2);
  await job.locator('select').selectOption(query.version);
  await by('sample-preview').waitFor();
  await job.locator('[name=cleared]').check();
  await by('locate-go').tap();
  await page.waitForURL('**/reconstruct/*?extra=*');
  const url=page.url(),id=new URL(url).searchParams.get('extra');
  const check=store.viewChecks.open(p,id);
  assert.equal(check.photo,extra.photo);
  await by('differences').waitFor();await fit();
  assert.ok(await by('camera').isHidden());
  assert.ok(await by('wipe').isEnabled());
  const cut=await by('compare').screenshot();
  await by('heat').tap();assert.ok(await by('wipe').isDisabled());
  assert.ok(!cut.equals(await by('compare').screenshot()));
  assert.equal(await by('region').locator('option').count(),12);
  const bounds=await by('compare').boundingBox();
  await by('compare').tap({position:{x:Math.round(.62*bounds.width),y:Math.round(.45*bounds.height)}});
  assert.equal(await by('region').inputValue(),'6');
  assert.ok(await by('detail-help').isVisible());
  await by('region').selectOption('0');
  assert.match(await by('difference-note').textContent(),/Top left/);
  await by('region').selectOption('11');
  assert.match(await by('difference-note').textContent(),/Bottom right/);
  await by('heat').tap();assert.ok(cut.equals(await by('compare').screenshot()));
  assert.ok(await by('detail-help').isHidden());
  const cells=[];
  for(const x of ['photo-detail','render-detail'])cells.push(await by(x).evaluate(c=>c.toDataURL()));
  assert.notEqual(...cells);
  const train=path+'/'+record.parent+'/train';
  const parent=app.book.get(p,app.place,record.parent);
  const {capture:fine}=await (await app.request(train,{digest:parent.digest,kind:'detail',cleared:'yes'})).json();
  assert.ok(fine);await page.reload();
  await by('differences').waitFor();
  await by('wipe').evaluate(el=>{el.value=33;el.dispatchEvent(new Event('input'));});
  await by('heat').tap();await by('region').selectOption('8');
  await by('same-angle').filter({hasText:'Fine detail'}).tap();
  await page.waitForURL('**/reconstruct/'+fine+'?extra='+id+'#detail=8,33,1');
  await by('differences').waitFor();await fit();
  assert.equal(await by('wipe').inputValue(),'33');
  assert.equal(await by('region').inputValue(),'8');
  assert.ok(await by('wipe').isDisabled());
  await by('same-angle').first().tap();
  await page.waitForURL(origin+path+'/'+record.parent+'?extra='+id);
  await by('location-result').waitFor();await fit();
  assert.equal(await by('heat').count(),0);
  assert.equal(await by('same-angle').filter({hasText:'Draft splat'}).getAttribute('href'),trained+'?extra='+id);
  const review=studioWorkReview(store,p,'viewpoint.'+id);
  assert.match(review.link,/extra=/);
  await by('ask-location').tap();
  await page.waitForURL('**/canvas?studioWork=viewpoint.*');
  const team=page.locator('[data-reference-crew]');
  assert.equal(await team.getAttribute('data-question'),review.question);
  assert.match(review.question,/120 distinct matches/);
  for(const secret of [p,record.capture,query.version,query.title,'The lobby','New location','Test Studio','.35',query.sha256])
    assert.ok(!review.question.includes(secret));
  assert.equal(store.missions.list(p,5).length,0);
  store.library.unpin(p,query.version);
  await page.goto(url);await fit();
  assert.match(await by('compare-state').innerText(),/unavailable/);
  assert.ok(await by('differences').isHidden());
  assert.deepEqual(faults,[]);
});

test('photo and floor controls cannot lose the first tap when a module takes longer than the page',
 {skip:!chrome,timeout:50000},async t=>{
  const app=await moreImages(t);
  const {page,by,fit,faults}=await display(t,app);
  for(const [path,module,control] of [
    [app.path,'reconstruction',by('example')],
    [app.trained,'reconstruction',by('locate-go')],
    [app.trained+'/floor','survey',page.locator('[data-survey] [data-confirm]')]
  ]){
    const gate=Promise.withResolvers(),pattern='**/'+module+'/client.mjs';
    const entered=Promise.withResolvers();
    await page.route(pattern,async route=>{
      entered.resolve();
      await gate.promise;
      await route.continue();
    });
    try{
      await page.goto(app.origin+path,{waitUntil:'commit'});
      await entered.promise;
      await control.waitFor({state:'attached'});
      assert.ok(await control.isDisabled());
      for(const form of await page.locator('[data-upload],[data-locate],[data-job]').all())
        assert.equal(await form.getAttribute('method'),'post');
    }finally{gate.resolve();}
    await page.waitForLoadState('domcontentloaded');await fit();
    assert.ok(await control.isEnabled());
    await page.unroute(pattern);
  }
  assert.deepEqual(faults,[]);
});

test('printed sheets are generic and the marker reader keeps the camera pass and photos private',async t=>{
  const {p,film,request,send,cookie,trained,record,store,path,place,book,fake,calls}=await trainedFixture(t);
  const paper=await send('/ground-markers');
  assert.equal(paper.status,200);
  const text=await paper.text();
  assert.equal(text.match(/<svg /g)?.length,4);
  assert.match(text,/Regents of The University of Michigan/);
  assert.doesNotMatch(text,/\/studio\/|The lobby|Doorway|https?:\/\//);
  const scan=trained+'/targets',fields={cleared:'yes',digest:record.digest};
  assert.equal((await send(scan,fields)).status,401);
  assert.equal((await send(scan,fields,cookie,'https://bad.example')).status,403);
  assert.equal((await request(scan.replace(p,film),fields)).status,404);
  assert.equal((await request(scan,{})).status,400);
  assert.equal((await request(scan,{...fields,cleared:'no'})).status,400);
  assert.equal((await request(scan,{...fields,urls:'[]'})).status,400);
  assert.equal((await request(scan,{...fields,digest:'0'.repeat(64)})).status,409);
  assert.equal((await request(trained+'/train',{...fields,kind:'targets'})).status,400);
  assert.deepEqual(calls,['coverage','draft']);
  const r=await request(scan,fields);
  assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
  const data=await r.json();
  assert.equal(data.targets.length,4);
  assert.doesNotMatch(JSON.stringify(data),/Doorway|The lobby|png|sha256|revision|credit|center|\/|[0-9a-f-]{36}/);
  const original=book.get(p,place,record.parent);
  const via=await request(path+'/'+record.parent+'/targets',{...fields,digest:original.digest});
  assert.deepEqual(await via.json(),data);
  assert.equal(store.library.places.rooms.latest(p,place),null);
  assert.equal(store.spans.history(p,place,record.capture).length,0);
  fake.badTargets=[{id:77,index:500}];
  assert.equal((await request(scan,fields)).status,422);
  fake.before=()=>store.library.unpin(p,record.sources[4].version);
  assert.equal((await request(scan,fields)).status,409);
  assert.equal((await request(scan,fields)).status,409);
  assert.deepEqual(calls,['coverage','draft','targets','targets','targets','targets']);
});

async function findTargets(page,root){
  const get=k=>page.locator('[data-'+root+'] [data-'+k+']');
  await get('targets').locator('summary').click();
  assert.ok(await get('read').isDisabled());
  await get('grant').check();
  await get('read').click();
  await get('target').waitFor({timeout:90000});
  assert.equal(await get('target').locator('option').count(),4);
  return get;
}

test('printed markers fill empty floor points, allow manual review and never silently replace a tap',
 {skip:!chrome,timeout:55000},async t=>{
  const app=await trainedFixture(t);
  const {page,fit,faults}=await display(t,app);
  await page.goto(app.origin+'/ground-markers');
  await fit();
  assert.equal(await page.locator('svg').count(),4);
  assert.ok(await page.locator('[data-print]').isVisible());
  await page.goto(app.origin+app.trained+'/floor');
  const by=await findTargets(page,'survey');
  await fit();
  await by('image').first().focus();
  await page.keyboard.press('Enter');
  assert.ok(await by('fill').isDisabled());
  await by('clear').first().tap();
  for(let i=0;i<3;i++){
    await by('mark').nth(i).tap();
    if(i===1){
      await by('target').selectOption('0');assert.ok(await by('fill').isDisabled());
      await by('target').selectOption('1');
    }
    assert.equal(await by('target').inputValue(),String(i));
    await by('fill').tap();
    assert.ok(await by('fill').isDisabled());
    assert.match(await by('match').textContent(),/0.00 px/);
  }
  await by('span').fill('2');
  await fit();
  assert.ok(await by('preview').isVisible());
  assert.ok(await by('save').isDisabled());
  await by('confirm').check();
  assert.ok(await by('save').isEnabled());
  await by('edge').tap();
  assert.ok(await by('targets').isHidden());
  await by('mark').first().tap();
  await by('save').click();
  await page.waitForURL('**/layout#capture');
  const {api,place,p}=app;
  const saved=api.rooms.latest(p,place);
  assert.equal(saved.plan.anchor.pairs.flat().length,6);
  assert.doesNotMatch(JSON.stringify(saved.plan),/hamming|edge":14|margin|target|Doorway/);
  assert.deepEqual(faults,[]);
});

async function measureTargets(page,fit){
  const by=await findTargets(page,'distance');
  await fit();
  for(let role=0;role<2;role++){
    for(const [i,v] of [role*2,role*2+1].entries()){
      await by('point').nth(i).click();
      assert.equal(await by('target').inputValue(),String(v));
      await by('fill').click();
    }
    await by('metre').fill(role?'3':'3.3');
    if(!role)await by('next').click();
  }
  return by;
}

test('printed markers compare two different spans, retain the original and allow manual changes',
 {skip:!chrome,timeout:55000},async t=>{
  const app=await trainedFixture(t);
  const {page,fit,faults}=await display(t,app);
  const url=app.origin+app.path+'/'+app.record.parent+'/measure';
  await page.goto(url);
  const by=await measureTargets(page,fit);
  assert.match(await by('outcome').innerText(),/Outside/);
  assert.match(await by('advice').innerText(),/15 cm/);
  await by('role').first().click();await by('metre').fill('2');
  await by('role').last().click();
  assert.match(await by('outcome').innerText(),/Within/);
  await by('save').click();
  await by('recorded').waitFor();
  assert.match(await by('recorded').textContent(),/3.00 m estimated/);
  assert.equal(await by('options').isHidden(),true);
  await by('kind').selectOption('cameras');
  assert.ok(await by('targets').isHidden());
  assert.equal(app.store.spans.history(app.p,app.place,app.record.capture).length,1);
  assert.deepEqual(faults,[]);
});

test('real host • printed markers on the practice floor survive the camera solve and check 3 m against 3.3 m',
 {skip:!chrome||!['cpu','gpu'].includes(native),timeout:480000},async t=>{
  const worker=reconstructionWorker();
  assert.ok(worker);
  const app=await host(t,worker),{page,by,fit,faults}=await display(t,app);
  await page.goto(app.origin+app.path);
  await page.locator('details:has(> [data-example]) summary').tap();
  await by('with-markers').check();await by('example').tap();
  await by('counter').waitFor({timeout:160000});
  await by('job').locator('[name=cleared]').check();
  await by('start').tap();
  await by('report').waitFor({timeout:260000});
  await by('check-span').click();
  const q=await measureTargets(page,fit);
  assert.match(await q('outcome').innerText(),/Within/);
  await q('save').click();await q('recorded').waitFor();
  const [mark]=app.store.spans.history(app.p,app.place,app.book.list(app.p,app.place)[0].capture);
  assert.ok(Math.abs(mark.stats.estimate-3)<.075,JSON.stringify(mark.stats.estimate));
  assert.deepEqual(faults,[]);
});

test('entering a photo respects model, project, photo, revision and check identity',async t=>{
  const app=await moreImages(t);
  const {p,film,place,store,api,trained,request,send,locate,extra,record,base}=app;
  const {id}=await (await request(locate,extra)).json();
  const route=trained+'/floor',path=base+'/'+place+'/layout';
  const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes'};
  for(const at of ['p8','p-1','b.p0','c'+randomUUID(),'p0&fake=1','../']){
    assert.equal((await request(route,{...body,at})).status,409);
    assert.equal((await request(route+'?at='+encodeURIComponent(at))).status,409);
  }
  assert.equal(api.rooms.latest(p,place),null);
  const {key,url}=await (await request(route,{...body,at:'c'+id})).json();
  assert.equal(url,path+'?on='+key+'&at=a.c'+id+'#capture');
  const imageAt=at=>path+'/reference?on='+key+'&at='+at;
  const photo=imageAt('a.c'+id);
  assert.equal((await send(photo)).status,401);
  assert.equal((await request(photo.replace(p,film))).status,404);
  assert.equal((await request(photo,{at:'a.p3'})).status,404);
  assert.equal((await request(photo.replace(key,randomUUID()))).status,409);
  for(const at of ['b.p0','a.p6','a.c'+randomUUID(),'a.c'+record.capture])
    assert.equal((await request(imageAt(at))).status,409);
  for(const [href,i] of [[photo,7],[imageAt('a.p2'),2]]){
    const res=await request(href);
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control'),/no-store/);
    assert.match(res.headers.get('content-type'),/^image\//);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),image(i));
  }
  const current=api.rooms.latest(p,place);
  assert.doesNotMatch(JSON.stringify(current.plan),new RegExp(id+'|'+extra.photo+'|/reference|origin-photo'));
  store.library.unpin(p,extra.photo);
  assert.equal((await request(photo)).status,409);
  assert.equal((await request(route,{...body,parent:key,at:'c'+id})).status,409);
  assert.equal((await request(imageAt('a.p2'))).status,200);
  api.rooms.save(p,place,key,JSON.stringify({...current.plan,name:'Second version'}));
  assert.equal((await request(imageAt('a.p2'))).status,409);
  store.library.unpin(p,record.parent);
  assert.equal((await request(route+'?at=p0')).status,409);
  assert.doesNotMatch(await (await request(trained)).text(),/data-go-photo/);
});

test('a combined layout resolves only retained cameras from the exact side of the doorway',async t=>{
  const {api,p,place,plan,a,donor,request,where,store}=await pairedFixture(t);
  const current=api.rooms.save(p,place,a.id,JSON.stringify(plan));
  const selected=where+'/reference?on='+current.id+'&at=';
  const text=await (await request(where)).text();
  assert.ok(!text.includes(donor.capture)&&!text.includes(donor.sources[0].version));
  assert.equal((await request(selected+'a.p2')).status,409);
  const pic=await request(selected+'b.p2');
  assert.equal(pic.status,200);
  assert.equal(hashes(Buffer.from(await pic.arrayBuffer())),donor.sources[2].sha256);
  store.library.unpin(p,donor.capture);
  assert.equal((await request(selected+'b.p2')).status,409);
  assert.equal((await request(where)).status,200);
});

test('step into a photo from a phone, compare, choose player height and direct one reversible mark',
 {skip:!chrome,timeout:75000},async t=>{
  const app=await moreImages(t),{page,by,fit,faults}=await display(t,app);
  const {p,place,origin,trained,request,locate,extra,record,api}=app;
  const {id}=await (await request(locate,extra)).json();
  const dest=origin+trained+'?extra='+id;
  const r=k=>page.locator('[data-rooms] [data-'+k+']');
  await page.goto(dest);
  await by('go-photo').tap();
  await page.locator('[data-arrival]').getByText('Extra photo v1').waitFor();await fit();
  const {key}=await (await request(trained+'/floor',{parent:'',anchor:JSON.stringify(ground(record)),checked:'yes'})).json();
  await page.goto(origin+trained);
  await by('camera').selectOption('3');
  assert.match(await by('go-photo').getAttribute('href'),new RegExp('on='+key+'&at=a.p3#capture$'));
  await page.goto(dest);
  const previews=[];
  page.on('request',v=>{if(v.url().includes('/layout/reference?'))previews.push(v.url());});
  await by('go-photo').tap();
  await r('plate').waitFor();await fit();
  const first=page.url();
  assert.ok(first.endsWith('on='+key+'&at=a.c'+id+'#capture'));
  assert.equal(await r('origin-photo').inputValue(),'a.c'+id);
  assert.equal(await r('origin-photo').locator('option').count(),7);
  assert.match(await r('position').textContent(),/1.35 E/);
  assert.match(await r('origin-info').innerText(),/Camera at 1.60 m/);
  assert.equal(previews.length,0);
  await r('origin-compare').tap();
  await r('photo').waitFor();await fit();
  assert.equal(previews.length,1);
  const covered=await r('photo').evaluate(el=>el.toDataURL());
  await r('origin-pct').press('End');
  await page.waitForFunction(value=>document.querySelector('[data-rooms] [data-photo]').toDataURL()!==value,covered);
  await r('look-behind').tap();
  await r('photo').waitFor({state:'hidden'});
  assert.ok(await r('origin-compare').isDisabled());
  await r('origin-feet').tap();
  assert.match(await r('origin-info').innerText(),/Player at 1.63 m/);
  await r('origin-eye').tap();
  await r('origin-film').locator('summary').tap();await fit();
  await r('origin-mark').selectOption('1');
  await r('origin-swap').tap();
  const version=api.rooms.latest(p,place),before=version.plan.stops[1];
  assert.equal(version.id,key);
  assert.match(await r('message').textContent(),/Mark 2.*Timing kept/);
  await r('timecode').filter({hasText:/^49 \/ 240/}).waitFor();
  const time=(await r('timecode').innerText()).split('/').at(-1);
  assert.ok(await r('photo').isHidden());
  await r('undo').tap();
  assert.match(await r('revision').textContent(),/^v1$/);
  await r('redo').tap();
  await r('save').tap();
  await r('revision').getByText('v2',{exact:true}).waitFor();
  assert.equal((await r('timecode').innerText()).split('/').at(-1),time);
  const after=api.rooms.latest(p,place).plan.stops;
  assert.ok(Math.abs(after[1].east-1.35)<.001);
  assert.equal(after[1].seconds,before.seconds);
  assert.deepEqual(after.filter((v,i)=>i!==1),version.plan.stops.filter((v,i)=>i!==1));
  await page.goto(dest);
  await page.goto(first);
  await r('origin-warning').filter({hasText:/photo or floor changed/}).waitFor();
  assert.ok(await r('origin-choices').isHidden());
  await fit();assert.deepEqual(faults,[]);
});

test('camera to player rehearses 48 frames, hits the walk start on the last frame and remains undoable',
 {skip:!chrome,timeout:65000},async t=>{
  const app=await trainedFixture(t);
  const {place,p,origin,api,request,trained,record}=app;
  const {page,fit,faults}=await display(t,app);
  const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes',at:'p4'};
  const {url,key}=await (await request(trained+'/floor',body)).json();
  await page.goto(origin+url);
  const r=k=>page.locator('[data-rooms] [data-'+k+']');
  await r('plate').waitFor();
  await page.getByRole('button',{name:'Open Studio guide'}).tap();
  const guide=page.locator('.gb-tutor');
  await guide.locator('select').selectOption({label:'From a photo to a player'});
  await guide.locator('[data-next]').tap();
  await guide.locator('[data-next]').tap();
  await guide.getByRole('button',{name:'Show me where'}).tap();
  assert.ok(await r('origin-landing').isVisible());
  assert.equal(await r('origin-landing').count(),1);
  await r('origin-landing').tap();
  await r('timecode').filter({hasText:/1 \/ 48/}).waitFor();
  await fit();
  assert.equal(api.rooms.latest(p,place).id,key);
  await r('seek').press('End');
  await r('timecode').filter({hasText:/48 \/ 48/}).waitFor();
  await r('take').tap();
  assert.match(await r('origin-info').textContent(),/Player at 1.63 m/);
  assert.match(await r('position').textContent(),/3 E/);
  await r('undo').tap();
  assert.equal(await r('revision').textContent(),'v1');
  await r('redo').tap();await r('save').tap();
  await r('revision').filter({hasText:/^v2$/}).waitFor();
  assert.equal(new URL(page.url()).searchParams.has('on'),false);
  const {plan}=api.rooms.latest(p,place);
  assert.equal(plan.stops.length,2);
  const [eye,standing]=plan.stops;
  assert.ok(Math.abs(eye.height-1.6)<1e-5);
  assert.equal(eye.fov,90);
  assert.deepEqual(standing,{...plan.start,height:1.63,fov:72,seconds:2});
  const {follow,inspection}=await import('../src/rooms/navigation.mjs');
  assert.equal(inspection(plan).issues.length,0);
  const frames=follow(plan);
  assert.equal(frames.length,48);
  for(const [i,f] of frames.entries()){
    assert.equal(f.east,standing.east);
    assert.equal(f.north,standing.north);
    assert.ok(!i||f.height>=frames[i-1].height);
  }
  assert.equal(frames.at(-1).height,standing.height);
  assert.equal(frames.at(-1).fov,standing.fov);
  await page.reload();await r('plate').waitFor();
  assert.ok(await r('origin-warning').isHidden());
  assert.deepEqual(faults,[]);
});

function livingRoom(record){
  const point=(index,x,d)=>({index,u:.5+(x+2-index)/d/2,v:.5+1.6/d*2/3});
  return {...ground(record),span:null,previewHeight:1.55,footprints:[{kind:'sofa',height:.86,
    marks:[point(2,-.8,3.5),point(2,.8,3.5),point(4,0,4.25)]}]};
}

test('estimated scale and traced furniture survive private recovery while the portable plan carries only the shape',async t=>{
  const {home,dir,p,api,request,trained,record,rows,store,place}=await trainedFixture(t);
  const input=livingRoom(record);
  const post=anchor=>request(trained+'/floor',{anchor:JSON.stringify(anchor),checked:'yes',parent:''});
  assert.equal((await post({...input,span:2})).status,400);
  const pin=rows()[4];
  store.library.unpin(p,pin.version);
  assert.equal((await post(input)).status,409);
  store.library.pin(p,pin.asset_id,pin.version);
  assert.equal((await post(input)).status,200);
  const saved=api.rooms.latest(p,place);
  assert.equal(saved.plan.props[0].kind,'sofa');
  assert.deepEqual(saved.plan.anchor,input);
  const printed=api.rooms.shapes(p,saved.id);
  assert.deepEqual(printed.props[0].at,saved.plan.props[0].at);
  for(const k of ['footprints','previewHeight','anchor',record.capture,record.digest,pin.version])
    assert.ok(!JSON.stringify(printed).includes(k));
  const archive=join(dir,'chairs'),other=join(dir,'moved-room');
  await backupStudio(home,archive);
  await restoreStudioBackup(archive,other);
  const reopened=openStudio(join(other,'studio.sqlite'));
  try{assert.deepEqual(reopened.library.places.rooms.latest(p,place),saved);}
  finally{reopened.close();}
});

test('mark a sofa across two photos, adjust it, preview the camera scale, save and reopen on a phone',
 {skip:!chrome,timeout:95000},async t=>{
  const app=await trainedFixture(t),{p,place,record,api}=app;
  const {page,fit,faults}=await display(t,app);
  const s=k=>page.locator('[data-survey] [data-'+k+']');
  const r=k=>page.locator('[data-rooms] [data-'+k+']');
  const anchor=livingRoom(record);
  const data={...anchor,footprints:[],previewHeight:1.63};
  const response=await app.request(app.trained+'/floor',{parent:'',checked:'yes',anchor:JSON.stringify(data)});
  assert.equal(response.status,200);
  const saved=api.rooms.latest(p,place);
  const open=key=>page.goto(app.origin+app.trained+'/floor?from='+key);
  await open(saved.id);
  await s('preview').waitFor();
  assert.ok(await s('fit-height').isChecked());
  assert.equal(await s('eye').inputValue(),'1.63');
  await s('span').fill('2.4');
  assert.ok(await s('approx').isHidden());
  await s('span').fill('');
  assert.ok(!await s('fit-height').isChecked());
  await s('fit-height').check();await s('eye').fill('1.55');
  assert.match(await s('size').innerText(),/Estimated.*1.55/);
  await s('confirm').check();await s('object').tap();
  await s('kind').selectOption('sofa');
  await s('height').fill('.86');
  const touch=async(side,m)=>{
    const canvas=s('image').nth(side),r=await canvas.boundingBox();
    await canvas.tap({position:{x:m.u*r.width,y:m.v*r.height}});
  };
  for(const [side,value] of [2,4].entries()){
    await s('camera').nth(side).selectOption(String(value));
    await page.waitForFunction(i=>!document.querySelectorAll('[data-zoom]')[i].disabled,side);
  }
  const [a,b,c]=anchor.footprints[0].marks;
  await touch(0,a);
  assert.ok(!await s('confirm').isChecked());
  await s('image').first().press('ArrowRight');
  await s('image').first().press('ArrowLeft');
  await touch(0,b);await touch(1,c);
  await fit();
  assert.match(await s('object-size').innerText(),/Sofa.*0.86/);
  await s('height').fill('0');
  assert.ok(await s('add-object').isDisabled());
  await s('height').fill('.86');
  await s('back-object').tap();
  assert.ok(await s('add-object').isDisabled());
  await s('confirm').check();
  assert.ok(await s('save').isDisabled());
  await s('mark').first().tap();
  assert.match(await s('match').innerText(),/cancel/);
  await touch(1,c);await s('add-object').tap();
  assert.ok(!await s('confirm').isChecked());
  assert.match(await s('solid-info').innerText(),/1 traced/);
  await s('confirm').check();
  await s('save').tap();
  await r('plate').waitFor();
  const v=api.rooms.latest(p,place);
  assert.equal(v.revision,2);
  assert.equal(v.plan.props[0].kind,'sofa');
  assert.equal(v.plan.props[0].height,.86);
  assert.ok(Math.abs(v.plan.props[0].width-1.55)<.08);
  assert.equal(v.plan.anchor.previewHeight,1.55);
  assert.match(await r('capture-info').innerText(),/Preview scale/);
  await r('measure').tap();await s('preview').waitFor();
  await s('object').tap();
  assert.match(await s('object-list').innerText(),/Sofa/);
  await s('object-list').selectOption('0');
  assert.equal(await s('camera').first().inputValue(),'2');
  assert.equal(await s('height').inputValue(),'0.86');
  await s('height').fill('1.2');
  await s('remove').tap();
  assert.match(await s('object-list').innerText(),/0.86/);
  await s('object-list').selectOption('0');
  await s('height').fill('1.1');
  await s('add-object').tap();
  assert.match(await s('object-list').innerText(),/1.10/);
  assert.equal(await s('object-list').locator('option').count(),2);
  await s('object-list').selectOption('0');
  await s('delete-object').tap();
  assert.equal(await s('object-list').innerText(),'');
  assert.equal(api.rooms.latest(p,place).plan.props.length,1);
  await fit();assert.deepEqual(faults,[]);
});

test('a photographer can keep the lens for player height and film takeover while the default stays wide',
 {skip:!chrome,timeout:48000},async t=>{
  const app=await trainedFixture(t),{page,fit,faults}=await display(t,app);
  const {request,trained,record,origin,p,place,api}=app;
  const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes',at:'p4'};
  const {url,key}=await (await request(trained+'/floor',body)).json();
  await page.goto(origin+url);
  const r=k=>page.locator('[data-rooms] [data-'+k+']');
  await r('plate').waitFor();
  assert.ok(!await r('origin-lens').isChecked());
  await r('origin-feet').tap();
  assert.match(await r('origin-info').innerText(),/straight/);
  await r('origin-lens').check();
  assert.match(await r('origin-info').innerText(),/90°/);
  await r('origin-lens').uncheck();
  assert.match(await r('origin-info').innerText(),/straight/);
  await r('origin-eye').tap();
  await r('origin-lens').check();
  await r('origin-film').locator('summary').tap();
  await r('origin-landing').tap();
  await r('seek').press('End');
  await r('take').tap();
  assert.match(await r('origin-info').innerText(),/90°/);
  await fit();
  assert.equal(api.rooms.latest(p,place).id,key);
  await r('save').tap();await r('revision').filter({hasText:'v2'}).waitFor();
  const {plan}=api.rooms.latest(p,place);
  const [first,last]=plan.stops;
  assert.equal(first.fov,90);assert.equal(last.fov,first.fov);
  assert.equal(last.pitch,first.pitch);assert.equal(last.height,1.63);
  assert.equal(plan.start.pitch,last.pitch);
  assert.deepEqual(faults,[]);
});

test('Studio offers a view back to the photo model without changing a saved camera or the player position',
 {skip:!chrome,timeout:42000},async t=>{
  const app=await trainedFixture(t),{page,fit,faults}=await display(t,app);
  const {request,trained,record,origin,p,place,api}=app;
  const body={parent:'',anchor:JSON.stringify(ground(record)),checked:'yes',at:'p2'};
  const {url}=await (await request(trained+'/floor',body)).json();
  await page.goto(origin+url);
  const r=k=>page.locator('[data-rooms] [data-'+k+']');
  const seek=r('face-model');
  await r('plate').waitFor();
  const saved=api.rooms.latest(p,place),position=await r('position').textContent();
  assert.ok(await seek.isHidden());
  await r('look-behind').tap();await seek.waitFor({timeout:4500});
  await fit();
  await r('backdrop').selectOption('room');await seek.waitFor({state:'hidden'});
  await r('backdrop').selectOption('photo');await seek.waitFor();
  await seek.tap();await seek.waitFor({state:'hidden'});
  assert.equal(await r('position').textContent(),position);
  assert.ok(await r('origin-compare').isEnabled());
  assert.equal(await r('world').evaluate(e=>e===document.activeElement),true);
  await r('look-behind').tap();await seek.waitFor();
  await r('mode').filter({hasText:'Film'}).tap();
  assert.ok(await seek.isHidden());
  assert.deepEqual(api.rooms.latest(p,place),saved);
  assert.deepEqual(faults,[]);
});
