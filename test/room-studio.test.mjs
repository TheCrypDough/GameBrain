import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio,studioSchemaVersion } from '../src/studio-store.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { encodePng } from '../src/png.mjs';
import { observatory } from '../src/rooms/practice.mjs';
import { empty,layout } from '../src/rooms/plan.mjs';

const place={name:'North study',latitude:21.2468,longitude:12.332,heading:75,pitch:0,fov:68};
const project=(store,media)=>store.createProject({media,title:'New room',creator:'Studio',description:'Rehearsal'});
async function host(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-layout-'));
  const accessKey=randomUUID(),store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'files')});
  const server=createStudioServer({accessKey,store,libraryFiles,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(async()=>{
    const done=once(server,'close');server.close();server.closeAllConnections();
    await done;store.close();await rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const p=project(store,'film'),id=store.library.places.add(p,place);
  const base='/studio/projects/'+p+'/places',path=base+'/'+id;
  const send=(url,data,cookie='',from=origin)=>fetch(origin+url,{redirect:'manual',headers:{cookie,Origin:from},
    ...(data!=null&&{method:'POST',body:data instanceof FormData?data:new URLSearchParams(data)})});
  const login=await send('/studio/sign-in',{key:accessKey});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const request=(path,fields)=>send(path,fields,cookie);
  const form=new FormData();
  for(const [k,v] of Object.entries({role:'plan',note:'Survey marks',title:'Kitchen tracing',credit:'Architect',
    rights:'Own work',cleared:'yes'}))form.append(k,v);
  const image=encodePng(144,96,Buffer.alloc(96*(144*3+1)));
  form.append('photos',new File([image],'private-plan.png'));
  assert.equal((await request(path+'/upload',form)).status,303);
  const [picture]=store.library.places.pictures(p,id);
  return {store,p,id,base,path,dir,origin,accessKey,send,request,cookie,picture};
}
test('save against the current private revision, retry and restore without moving it to a different place',async t=>{
  const {p,id,base,path,store,request,send,cookie,picture}=await host(t);
  const url=path+'/layout',practice=base+'/design/layout';
  const game=project(store,'game');
  const trace=layout({...observatory(),sheet:{pin:picture.version,angle:-19,center:[.4,.2],aspect:1.5,width:13,measure:null}});
  const request1={record:JSON.stringify(trace),parent:''};
  const guest=await send(url);
  assert.equal(guest.status,303);
  assert.equal(guest.headers.get('location'),'/studio/sign-in');
  assert.equal((await send(url,request1)).status,401);
  assert.equal((await send(url,request1,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(url.replace(p,game))).status,404);
  assert.equal((await request(practice.replace(p,game))).status,200);
  assert.equal((await request(practice,request1)).status,409);
  for(const bad of ['{','null','[]',JSON.stringify({...trace,walls:[null]}),JSON.stringify({...trace,name:''})])
    assert.equal((await request(url,{record:bad,parent:''})).status,400);
  const first=await (await request(url,request1)).json();
  assert.equal(first.version.revision,1);
  assert.deepEqual(first.version.plan,trace);
  assert.deepEqual(await (await request(url,request1)).json(),first);
  assert.equal((await request(practice+'/'+first.version.id)).status,404);
  const request2={record:JSON.stringify(empty()),parent:first.version.id};
  const second=await (await request(url,request2)).json();
  assert.equal(second.version.revision,2);
  assert.equal((await request(url,request1)).status,409);
  assert.deepEqual(await (await request(url+'/'+first.version.id)).json(),first.version);
  const third=await (await request(url,{...request1,parent:second.version.id})).json();
  assert.equal(third.version.revision,3);
  assert.equal(third.version.sha256,first.version.sha256);
  assert.equal(third.history.length,3);
  store.library.unpin(p,picture.version);
  assert.equal((await request(url,{...request1,parent:third.version.id})).status,409);
  assert.equal(store.library.places.rooms.sources(p,id).length,0);
  assert.equal(store.library.places.rooms.latest(p,id).plan.name,trace.name);
});
test('schema 140 keeps locations intact and reopens a saved layout with the exact revision and draft note',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'gb-layout-upgrade-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:4}));
  const path=join(folder,'studio.sqlite'),before=openStudio(path);
  const p=project(before,'game'),site=before.library.places.add(p,place);
  before.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE place_layout; PRAGMA user_version=140;');db.close();
  const after=openStudio(path);
  const saved=after.library.places.rooms.save(p,site,'',JSON.stringify(observatory()));
  after.close();
  const reopened=openStudio(path);
  try{
    assert.equal(reopened.library.places.open(p,site).name,place.name);
    assert.deepEqual(reopened.library.places.rooms.latest(p,site),saved);
  }finally{reopened.close();}
  const read=new DatabaseSync(path);
  try{assert.equal(read.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);}
  finally{read.close();}
});
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function browser(t,phone){
  const h=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const width=phone?375:1280,faults=[];
  const page=await browser.newPage({viewport:{width,height:812},isMobile:phone,hasTouch:phone});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>faults.push(e.message));
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===h.origin)return r.continue();
    faults.push('outgoing request');return r.abort();
  });
  const q=s=>page.locator('[data-rooms] [data-'+s+']');
  const click=title=>page.locator('[data-rooms]').getByRole('button',{name:title,exact:true}).click();
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.request.post(h.origin+'/studio/sign-in',{headers:{origin:h.origin},form:{key:h.accessKey}});
  return {...h,q,page,fit,click,faults};
}

test('mobile plan drawing, calibration, opening inspector and a geometry-only round trip stay private',
  {skip:!chrome,timeout:70000},async t=>{
    const {origin,path,page,q,click,fit,store,p,id,picture,faults}=await browser(t,true);
    await page.goto(origin+path);
    await page.locator('a[href$="/layout"]').click();
    await q('map').waitFor();
    await fit();
    await q('trace').locator('summary').click();
    await q('sheet').selectOption(picture.version);
    await q('sheet-settings').waitFor();
    await click('Mark two points to set scale');
    const tap=async(x,y)=>{
      await q('map').scrollIntoViewIfNeeded();
      const rect=await q('map').boundingBox();
      await page.touchscreen.tap(rect.x+rect.width/2+x,rect.y+rect.height/2+y);
    };
    await tap(-70,0);await tap(70,0);
    await page.getByText('Measured span · 3 m').waitFor();
    await click('Room');await tap(-92,60);await tap(92,-60);
    await click('Door');await tap(0,60);
    await q('inspector').locator('[name="width"]').fill('1.46');
    await click('Apply');
    await click('Save plan');
    await page.getByText('Saved v1.').waitFor();
    const saved=store.library.places.rooms.latest(p,id);
    assert.equal(saved.plan.sheet.measure.metres,3);
    assert.equal(saved.plan.walls[0].openings[0].width,1.46);
    await page.reload();
    await q('versions').locator('summary').click();
    const task=page.waitForEvent('download');
    await click('Download geometry');
    const download=await task;
    const file=await download.path();
    const text=await readFile(file,'utf8');
    for(const secret of [picture.version,place.name,'Kitchen tracing','Survey marks',String(place.latitude),'private-plan.png',id])
      assert.equal(text.includes(secret),false);
    assert.deepEqual(JSON.parse(text).plan.walls,saved.plan.walls);
    await click('New blank');
    await q('import').setInputFiles(file);
    await q('totals').getByText(/1 doors?/).waitFor();
    await fit();assert.deepEqual(faults,[]);
});

test('walk through both actual doorways, replay the same standing frame in three finishes, and undo an edit',
  {skip:!chrome,timeout:90000},async t=>{
    const {page,q,origin,base,fit,click,faults}=await browser(t,false);
    await page.goto(origin+base+'/design/layout');
    const has=async(name,text)=>q(name).getByText(text).waitFor();
    await has('performance',/model triangles/);
    assert.equal(await q('revision').textContent(),'Draft');
    await fit();
    await page.keyboard.down('w');
    try{
      await page.waitForFunction(()=>Number(document.querySelector('[data-position]').textContent.split(' · ')[1].split(' ')[0])>5.8,
        undefined,{timeout:23000});
    }finally{await page.keyboard.up('w');}
    await click('Set start here');
    await click('Save plan');await page.getByText('Saved v1.').waitFor();
    await click('Film');
    await click('Mark 3');await has('timecode',/^169 \/ 288/);
    await q('eye').check();
    const frame=await q('timecode').textContent();
    const images=[];
    for(const quality of ['full','blockout','fast']){
      await q('quality').selectOption(quality);
      await page.waitForFunction(q=>{
        const n=Number(document.querySelector('[data-performance]').textContent.split(' ')[0].replace(/[^0-9]/g,''));
        return q==='blockout'?n<1000:q==='full'?n>40000:n>1000&&n<40000;
      },quality);
      assert.equal(await q('timecode').textContent(),frame);
      images.push(await q('world').screenshot());
    }
    assert.ok(!images[0].equals(images[1])&&!images[1].equals(images[2]));
    await click('Walk from here');
    await has('position',/5.65 N/);
    await click('Plan');await click('Window');
    await click('Cancel');
    await click('Undo');await click('Walk');
    await has('position',/-5 N/);
    await click('Redo');await has('position',/ · [56][.][0-9]+ N/);
    await click('Film');await click('Play');await click('Pause');
    await fit();assert.deepEqual(faults,[]);
});

test('a private two-metre door proposal opens an exact Canvas draft and restores without changing the source',
  {skip:!chrome,timeout:80000},async t=>{
    const {page,q,origin,base,fit,click,store,p,request,send,cookie,faults,dir}=await browser(t,true);
    const workspace=await mkdtemp(join(dir,'mission-'));
    store.missions.saveScope(p,{workspace,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
    const address=base+'/design/layout';
    await page.goto(origin+address);
    await click('Plan');
    const box=await q('map').boundingBox();
    await q('map').tap({position:{x:box.width/2,y:box.height*(.5+3.5/19.3)}});
    await q('propose').locator('[name=request]').fill('Make this 20% wider');
    await q('stage-width').click();
    await page.waitForURL('**/layout/change/*');
    const path=new URL(page.url()).pathname,trial=path.split('/').at(-1);
    const material=page.locator('[data-compare]');
    const act=title=>material.getByRole('button',{name:title,exact:true}).click();
    const mode=key=>page.locator('[data-rendered="'+key+'"]').waitFor();
    await mode('split');await fit();
    assert.match(await material.locator('h1').textContent(),/2 m → 2.4 m/);
    assert.equal((await request(path+'/keep',{})).status,400);
    assert.equal((await send(path+'/keep',{checked:'yes'},cookie,'https://example.invalid')).status,403);
    assert.equal((await request(path.replace(p,project(store,'film')))).status,404);
    const changes=store.library.places.rooms.changes;
    const cmp=changes.open(p,trial);
    assert.equal(cmp.choice,null);assert.equal(cmp.source.revision,1);
    const canvas=material.locator('canvas');
    await act('Before');await mode('before');
    const first=await canvas.screenshot();
    await act('After');await mode('after');
    const second=await canvas.screenshot();
    assert.ok(!first.equals(second));
    await material.locator('[data-comparison-angle]').selectOption('film');
    await material.locator('[data-frame-number]').fill('169');
    await material.getByText('Frame 169 of 288').waitFor();
    await act('Plan');await mode('plan');
    await material.locator('[data-layout-crew]').click();
    await page.waitForURL('**/canvas?studioWork=layout.*');
    const info=page.locator('[data-reference-crew]');
    assert.match(await info.getAttribute('data-reference-crew'),/level-designer,unreal-specialist,blender-camera-and-shots-specialist,performance-qa-specialist/);
    const question=await info.getAttribute('data-question');
    assert.match(question,/2 m → 2.4 m/);assert.doesNotMatch(question,/Tide Room|private|o1|latitude|longitude/i);
    await info.click();
    assert.equal(await page.locator('#lc-text').inputValue(),question);
    const roleIds=await info.getAttribute('data-reference-crew');
    assert.deepEqual(await page.locator('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),roleIds.split(',').sort());
    assert.equal(store.missions.list(p,4).length,0);
    await page.keyboard.press('Escape');
    const token='layout.'+trial,canvasUrl='/studio/projects/'+p+'/canvas';
    const draft={id:randomUUID(),brief:question,studioWork:token};
    assert.equal((await request(canvasUrl,draft)).status,303);
    assert.equal((await request(canvasUrl,{id:draft.id,brief:question})).status,409);
    const assignment={...draft,id:randomUUID(),askTeam:'yes',scopeId:store.missions.scope(p).id,
      ...Object.fromEntries(roleIds.split(',').map(role=>['role-'+role,'yes']))};
    assert.equal((await request(canvasUrl,assignment)).status,303);
    assert.equal((await (await request(canvasUrl)).text()).split('href="'+canvasUrl+'?studioWork='+token+'"').length-1,2);
    await page.locator('a[href="'+path+'"]').first().click();await mode('split');
    await page.locator('[name=checked]').check();await act('Keep as v2');
    await material.getByText('Kept as v2.').waitFor();
    const kept=changes.open(p,trial);
    assert.equal(kept.resultNumber,2);
    assert.equal(kept.head.plan.walls[0].openings.find(o=>o.id==='o1').width,2.4);
    await page.locator('[name=checked]').check();await act('Restore v1 as a new revision');
    await material.getByText('Reverted in a new revision.').waitFor();
    const back=changes.open(p,trial);
    assert.equal(back.head.revision,3);assert.equal(back.head.sha256,cmp.source.sha256);
    await fit();assert.deepEqual(faults,[]);
});

test('a creator can export the current view and light from the phone layout, with geometry only by default',
  {skip:!chrome,timeout:60000},async t=>{
    const {origin,base,page,q,fit,store,p,faults}=await browser(t,true);
    await page.goto(origin+base+'/design/layout');
    await q('quality').selectOption('fast');
    await q('sun').selectOption('blue');
    await q('engine').locator('summary').tap();
    assert.match(await q('kit-look').textContent(),/Lightweight · Blue hour · 288 frames/);
    assert.ok(await q('with-photo').isHidden());
    assert.equal(await q('blend').count(),0);
    assert.equal(await q('deliver').textContent(),'Save & download engine kit');
    const download=page.waitForEvent('download');
    await q('deliver').tap();
    const result=await download;
    assert.equal(result.suggestedFilename(),'layout-v1.zip');
    const bytes=await readFile(await result.path());
    assert.equal(bytes.toString('ascii',0,2),'PK');
    assert.ok(!bytes.includes('native/view.ply'));
    assert.match(await q('kit-status').textContent(),/v1 .*Geometry only/);
    assert.equal(store.library.places.rooms.latest(p,'design').revision,1);
    assert.equal(await q('deliver').textContent(),'Download engine kit');
    await q('output').selectOption('usd');
    assert.ok(await q('for-stage').isVisible());
    assert.ok(await q('native').isHidden());
    assert.equal(await q('deliver').textContent(),'Download USD stage');
    const stage=page.waitForEvent('download');
    await q('deliver').tap();
    const copy=await stage;
    assert.equal(copy.suggestedFilename(),'stage-v1.zip');
    const pack=await readFile(await copy.path());
    for(const file of ['Unreal/SetStudy.uproject','Unreal/Stage/Shot.usda','Unreal/Stage/Collision.usda',
      'Unreal/Stage/Walkthrough.usda','layout.glb','project.godot'])assert.ok(pack.includes(file));
    assert.ok(!pack.includes('native/view.ply'));
    assert.equal(store.library.places.rooms.latest(p,'design').revision,1);
    await fit();
    assert.deepEqual(faults,[]);
  });
