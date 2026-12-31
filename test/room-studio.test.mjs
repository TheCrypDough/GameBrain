import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID,createHash } from 'node:crypto';
import { createFilmPrinter } from '../src/film-print/printer.mjs';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio,studioSchemaVersion } from '../src/studio-store.mjs';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { encodePng } from '../src/png.mjs';
import { observatory } from '../src/rooms/practice.mjs';
import { court } from '../src/rooms/join.mjs';
import { empty,layout } from '../src/rooms/plan.mjs';

const place={name:'North study',latitude:21.2468,longitude:12.332,heading:75,pitch:0,fov:68};
const project=(store,media)=>store.createProject({media,title:'New room',creator:'Studio',description:'Rehearsal'});
async function host(t,render=false){
  const dir=await mkdtemp(join(tmpdir(),'gb-layout-'));
  const home=await mkdtemp(join(dir,'live-'));
  const accessKey=randomUUID(),store=openStudio(join(home,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(home,'library')});
  const filmPrinter=render?createFilmPrinter({enabled:true,browser:chrome,scratchRoot:join(dir,'renders')}):null;
  const server=createStudioServer({accessKey,store,libraryFiles,filmPrinter,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  async function stop(){
    if(!server.listening)return;
    const done=once(server,'close');server.close();server.closeAllConnections();
    await done;store.close();
  }
  t.after(async()=>{
    await stop();await rm(dir,{recursive:true,force:true,maxRetries:4});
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
  return {store,p,id,base,path,dir,home,stop,origin,accessKey,send,request,cookie,picture};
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
test('a schema 143 width decision gains private drawings and survives relocation with a later revision',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-mark-backup-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const home=await mkdtemp(join(dir,'live-')),path=join(home,'studio.sqlite');
  const store=openStudio(path);
  const p=project(store,'game'),rooms=store.library.places.rooms;
  const first=rooms.save(p,'design','',JSON.stringify(observatory()));
  const id=rooms.changes.propose(p,'design',first.id,{target:'o1',width:2.4,time:'sunset',coast:false,quality:'fast',focus:'auto'});
  rooms.changes.decide(p,'design',id,'keep',true);
  store.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE layout_mark; PRAGMA user_version=143;');db.close();
  const next=openStudio(path);
  const mark=next.library.places.rooms.marks.save(p,'design',id,{
    mode:'plan',angle:'submitted',frame:null,split:23,tint:false,topic:'clearance',
    note:'Check both steps',strokes:[[[123,5412],[354,8090]]]
  });
  next.close();
  const archive=join(dir,'backup'),target=join(dir,'relocated');
  const result=await backupStudio(home,archive);
  assert.equal(result.schema,studioSchemaVersion);
  await restoreStudioBackup(archive,target);
  const restored=openStudio(join(target,'studio.sqlite'));
  try{
    const review=restored.library.places.rooms.marks.open(p,mark.id);
    assert.deepEqual(review.mark,mark);
    assert.equal(review.trial.source.sha256,first.sha256);
    assert.equal(review.trial.head.revision,2);
    assert.equal(review.trial.choice,'keep');
  }finally{restored.close();}
});
async function browser(t,phone,render=false){
  const h=await host(t,render);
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
    const canvas=material.getByLabel('Width comparison',{exact:true});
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
    for(const file of ['Unreal/Check.html','Unreal/SetStudy.uproject','Unreal/Stage/Shot.usda','Unreal/Stage/Collision.usda',
      'Unreal/Stage/Walkthrough.usda','layout.glb','project.godot'])assert.ok(pack.includes(file));
    assert.ok(!pack.includes('native/view.ply'));
    assert.equal(store.library.places.rooms.latest(p,'design').revision,1);
    await fit();
    assert.deepEqual(faults,[]);
  });

test('mark an exact camera view on a phone, export its PNG, and reopen the private drawing from the crew brief',
  {skip:!chrome,timeout:90000},async t=>{
    const {origin,page,store,p,send,cookie,request,base,fit,faults}=await browser(t,true);
    const rooms=store.library.places.rooms;
    const saved=rooms.save(p,'design','',JSON.stringify(observatory()));
    const trial=rooms.changes.propose(p,'design',saved.id,{target:'o1',width:2.4,time:'sunset',coast:false,quality:'fast',focus:'auto'});
    const path=base+'/design/layout/change/'+trial;
    const q=key=>page.locator('[data-compare] [data-'+key+']');
    await page.goto(origin+path);
    await q('comparison-angle').selectOption('film');
    await q('frame-number').fill('169');
    await q('current').getByText('Frame 169 of 288').waitFor();
    await q('split').fill('42');
    await q('pen').tap();await fit();
    assert.ok(await q('split').isDisabled());
    assert.ok(await q('save-mark').isDisabled());
    assert.ok(await page.getByRole('button',{name:'Keep as v2'}).isDisabled());
    const pic=q('diff');
    await pic.tap({position:{x:94,y:55}});
    await q('undo-line').tap();
    assert.ok(await q('save-mark').isDisabled());
    await pic.press('ArrowRight');await pic.press('Space');
    await pic.tap({position:{x:63,y:83}});
    const note='Private words </textarea><script>window.fail=1</script>';
    await q('direction').fill(note);
    await q('topic').selectOption('light');
    await page.route('**/layout/change/*/mark',r=>r.abort(),{times:1});
    await q('save-mark').click();
    await q('ink-status').getByText(/drawing is still here/).waitFor();
    assert.equal(rooms.marks.comparison(p,'design',trial).marks.length,0);
    assert.equal(await q('direction').inputValue(),note);
    await q('save-mark').click();
    await q('annotation').waitFor();await fit();
    const [item]=rooms.marks.comparison(p,'design',trial).marks;
    assert.ok(page.url().endsWith('#mark-'+item.id));
    assert.equal(item.record.frame,168);assert.equal(item.record.split,42);
    assert.equal(item.record.strokes.length,2);
    assert.equal(item.record.note,note);
    const form={record:JSON.stringify(item.record)};
    assert.equal((await send(path+'/mark',form)).status,401);
    assert.equal((await send(path+'/mark',form,cookie,'https://example.invalid')).status,403);
    assert.equal((await request(path+'/mark',{record:'{'})).status,400);
    assert.equal((await request(path.replace(p,project(store,'game'))+'/mark',form)).status,404);
    const file=page.waitForEvent('download');
    await q('plate').click();
    const bytes=await readFile(await (await file).path());
    assert.equal(bytes.readUInt32BE(16),1280);
    assert.equal(bytes.readUInt32BE(20),774);
    assert.ok(!bytes.includes('Private words'));
    await q('mark-crew').click();
    await page.waitForURL('**/canvas?studioWork=markup.*');
    const btn=page.locator('[data-reference-crew]');
    const text=await btn.getAttribute('data-question');
    assert.match(text,/Light and readability/);assert.match(text,/frame 169 \(USD 168\)/);
    assert.match(await btn.getAttribute('data-reference-crew'),/^lighting-artist,/);
    assert.doesNotMatch(text,/Private words|script>|latitud|Tide Room/);
    assert.equal(store.missions.list(p,5).length,0);
    await page.locator('a[href="'+path+'#mark-'+item.id+'"]').first().click();
    await q('annotation').waitFor();
    assert.equal(await q('comment').textContent(),note);
    assert.equal(await page.evaluate(()=>window.fail),undefined);
    assert.equal(await q('frame-number').inputValue(),'169');
    assert.equal(await q('split').inputValue(),'42');
    await page.setViewportSize({width:1280,height:812});
    const again=page.waitForEvent('download');
    await q('plate').click();
    assert.equal(Buffer.compare(await readFile(await (await again).path()),bytes),0);
    await q('split').fill('70');
    assert.ok(await q('annotation').isHidden());
    await q('previous').selectOption(item.id);
    await q('annotation').waitFor();
    assert.equal(await q('split').inputValue(),'42');
    const returned=await request('/studio/projects/'+p+'/canvas',{
      id:randomUUID(),brief:'Hold the frame for the team',studioWork:'markup.'+item.id
    });
    assert.equal(returned.status,303);
    assert.equal(rooms.latest(p,'design').revision,1);
    assert.deepEqual(faults,[]);
  });

test('only the chosen project and location can open that revision as a block set',async t=>{
  const {path,base,store,p,id,send,request,picture}=await host(t);
  const data={...observatory(),name:'hidden-locale',source:'survey-secret',
    sheet:{pin:picture.version,angle:1,center:[.4,.3],width:13,aspect:1.5,measure:null}};
  const rooms=store.library.places.rooms;
  const saved=rooms.save(p,id,'',JSON.stringify(data));
  const next=rooms.save(p,id,saved.id,JSON.stringify(empty()));
  const game=project(store,'game');
  const route='/layout/blocks/'+saved.id;
  assert.equal((await send(path+route)).status,303);
  assert.equal((await request(base+'/design'+route)).status,404);
  assert.equal((await request((path+route).replace(p,game))).status,404);
  assert.equal((await request(path+route,{})).status,405);
  assert.equal((await request(path+'/layout/blocks')).status,404);
  assert.equal((await request(path+'/layout/blocks/'+next.id)).status,400);
  const result=await request(path+route);
  assert.equal(result.status,200);
  assert.match(result.headers.get('content-security-policy'),/script-src 'self' 'sha256-/);
  assert.match(result.headers.get('cache-control'),/no-store/);
  const html=await result.text();
  assert.match(html,/Block workshop/);
  for(const term of [id,p,saved.id,picture.version,'hidden-locale','survey-secret','private-plan.png','21.2468,12.332'])
    assert.ok(!html.includes(term));
  assert.equal(rooms.latest(p,id).id,next.id);
});

test('a phone opens a private cutaway, tests repeatable edits, and reopens the changed copy offline',
  {skip:!chrome,timeout:130000},async t=>{
    const {origin,base,page:studio,q,store,p,dir,faults}=await browser(t,true);
    let page=studio;
    const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    const path=origin+base+'/design/layout';
    const el=id=>page.locator('#'+id);
    const save=async id=>{
      const task=page.waitForEvent('download');
      await el(id).tap();
      return readFile(await (await task).path());
    };
    page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,125));});
    await page.goto(path);
    await q('block-tools').locator('summary').tap();
    await q('blocks').tap();
    await page.waitForURL('**/blocks/*');
    await fit();
    await page.locator('.gb-coach').waitFor({state:'attached'});
    const initial=await el('count').textContent();
    assert.match(initial,/blocks/);
    const source=store.library.places.rooms.latest(p,'design');
    assert.equal(source.revision,1);
    await el('walk').tap();await el('pad').waitFor();
    await el('orbit').tap();await el('zoom').waitFor();
    assert.equal(await el('notice').textContent(),'');
    await page.locator('[data-tool="cut"]').tap();
    await page.locator('[data-width="7"]').tap();
    const rect=await el('scene').boundingBox();
    await page.touchscreen.tap(rect.x+rect.width*.50,rect.y+rect.height*.50);
    assert.match(await el('notice').textContent(),/Ground is protected/);
    await page.touchscreen.tap(rect.x+rect.width*.56,rect.y+rect.height*.58);
    assert.equal(await el('notice').textContent(),'');
    const cut=await el('count').textContent();
    assert.notEqual(cut,initial);
    await el('undo').tap();
    assert.equal(await el('count').textContent(),initial);
    await el('redo').tap();
    assert.equal(await el('count').textContent(),cut);
    await el('light').selectOption('warm');
    await el('save').tap();await fit();
    const file=await save('page'),model=await save('vox');
    assert.equal(model.subarray(0,4).toString(),'VOX ');
    assert.equal((await save('still')).subarray(1,4).toString(),'PNG');
    for(const word of [source.id,p,origin,'studio-guide.js','The Tide Room','private-plan','studio.sqlite'])
      assert.equal(file.includes(word),false);
    const name=join(dir,'saved-island.html');
    await (await import('node:fs/promises')).writeFile(name,file);
    await el('dismiss').tap();
    await el('back').tap();await page.waitForURL(path);
    assert.deepEqual(store.library.places.rooms.latest(p,'design'),source);
    // Open the file on a clean device. Switching the signed-in tab offline
    // mid-navigation can cancel its last Studio requests and share its cache.
    await q('blocks').waitFor({state:'attached'});
    const browserHost=studio.context().browser();
    await studio.close();
    page=await browserHost.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,offline:true});
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>faults.push(e.message));
    page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,125));});
    page.on('request',r=>{if(!r.url().startsWith('file:'))faults.push('network in offline file');});
    await page.goto((await import('node:url')).pathToFileURL(name).href);
    await fit();
    assert.equal(await el('count').textContent(),cut);
    assert.equal(await el('light').inputValue(),'warm');
    assert.ok(await el('back').isHidden());
    await page.locator('[data-tab="test"]').tap();
    await el('run').tap();
    await el('cancel').tap();
    await el('cancel').waitFor({state:'hidden'});
    assert.match(await el('status').textContent(),/Stopped/);
    assert.equal(await el('count').textContent(),cut);
    await el('first').selectOption('nearby');
    await el('run').tap();
    await el('results').waitFor({timeout:85000});
    assert.equal(await el('count').textContent(),cut);
    const report=JSON.parse(await save('report'));
    assert.equal(report.first,'nearby');
    const {captures}=await import('../src/rooms/frame-budget.mjs');
    assert.equal(captures(JSON.stringify(report)).length,6);
    assert.deepEqual(report.trials.map(t=>t.strategy),['full','nearby']);
    const [a,b]=report.trials.map(t=>t.samples);
    assert.ok(a[2].removed>500&&a[2].chunks>b[2].chunks);
    for(const [index,sample] of a.entries()){
      assert.equal(sample.faces,b[index].faces);
      assert.equal(sample.removed,b[index].removed);
      assert.equal(sample.intervalsMs.length,sample.report.count);
      assert.ok(sample.report.p95>0);
    }
    assert.ok(report.differentPixels<500,'the preview changed at more than 500 pixels');
    assert.equal((await save('sheet')).subarray(1,4).toString(),'PNG');
    const question=(await save('crew')).toString();
    assert.match(question,/Voxel Specialist/);
    assert.doesNotMatch(question,/The Tide Room|private-plan|[0-9a-f-]{36}/);
    await fit();
    await page.locator('[data-tab="shape"]').tap();
    await el('light').selectOption('clear');
    await page.locator('[data-tab="test"]').tap();
    assert.ok(await el('results').isHidden());
    assert.deepEqual(faults,[]);
  });

test('a private block take needs its project, source and host session for every write',async t=>{
  const {p,id,base,path,request,send,store,cookie}=await host(t);
  const rooms=store.library.places.rooms;
  const src=rooms.save(p,id,'',JSON.stringify(observatory()));
  const next=rooms.save(p,id,src.id,JSON.stringify({...src.plan,name:'A later layout'}));
  const start=path+'/layout/blocks/'+src.id;
  const html=await (await request(start)).text();
  const {blocks}=JSON.parse(html.match(/<script id="seed"[^>]*>([^<]+)<\/script>/)[1]);
  const data={blocks,light:'cool',camera:{yaw:.45,tilt:.75,scale:1},score:false,test:null};
  const fields={record:JSON.stringify(data)};
  const save=start+'/save';
  assert.equal((await send(save,fields)).status,401);
  assert.equal((await send(save,fields,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(save,{record:'{'})).status,400);
  assert.equal((await request(save,{record:'null'})).status,409);
  assert.equal((await request(save,{record:'x'.repeat(3*1024*1024)})).status,413);
  assert.equal((await request(save.replace(path,base+'/design'),fields)).status,404);
  assert.equal((await request(save)).status,405);
  const first=await (await request(save,fields)).json();
  assert.deepEqual(await (await request(save,fields)).json(),first);
  const saved=store.blocks.open(p,first.id);
  assert.equal(store.blocks.history(p,id).length,1);
  const take=start+'/'+saved.id,render=take+'/render';
  const proof={digest:saved.digest,confirm:'yes'};
  assert.equal((await request(take.replace(src.id,next.id))).status,404);
  assert.equal((await request(take.replace(p,project(store,'game')))).status,404);
  assert.equal((await request(render.replace(src.id,next.id),proof)).status,404);
  assert.equal((await request(render)).status,405);
  assert.equal((await request(render,{...proof,confirm:'no'})).status,400);
  assert.equal((await request(render,{...proof,digest:'bad'})).status,409);
  assert.equal((await request(render,proof)).status,409);
  assert.equal((await send(render,proof)).status,401);
  assert.equal((await send(render,proof,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(take+'/progress',proof)).status,405);
  assert.equal(await (await request(take+'/progress')).json(),null);
  assert.equal(store.blocks.movie(p,saved),null);
  assert.equal(rooms.latest(p,id).id,next.id);
});

test('save a played edit, reopen its timing draft, pin the orbit and recover the exact take with its MP4',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:285000},async t=>{
    const {p,path,id,origin,request,store,page,fit,faults,home,dir,stop,picture}=await browser(t,true,true);
    const parent=store.library.places.rooms.save(p,id,'',JSON.stringify({...observatory(),name:'Hidden address'}));
    const base=path+'/layout/blocks/'+parent.id;
    await page.goto(origin+base);
    const el=name=>page.locator('#'+name);
    const tab=name=>page.locator('[data-tab="'+name+'"]').tap();
    await el('light').selectOption('warm');
    await page.locator('[data-tool="paint"]').tap();
    await page.locator('[data-width="3"]').tap();
    await el('scene').press('Space');
    assert.ok(await el('undo').isEnabled());
    await el('in').tap();
    await tab('test');await el('run').tap();
    await el('results').waitFor({timeout:85000});
    await el('save').tap();await el('private-save').tap();
    await el('music').check();
    const text=await el('evidence').innerText();
    assert.match(text,/P95/);
    await page.route('**/blocks/*/save',r=>r.abort(),{times:1});
    await el('store').tap();
    await el('private-status').getByText(/still here/).waitFor();
    assert.equal(store.blocks.history(p,id).length,0);
    await el('store').tap();
    await page.waitForURL('**/blocks/*/*#project');
    await fit();
    const [saved]=store.blocks.history(p,id);
    const take=store.blocks.open(p,saved.id,parent.id,id);
    assert.equal(take.record.test.trials.length,2);
    assert.equal(take.record.light,'warm');
    assert.equal(take.record.camera.scale,.82);
    assert.equal(take.record.score,true);
    assert.equal(await el('evidence').innerText(),text);
    assert.ok(await el('render').isDisabled());
    await el('permit').check();await el('out').tap();
    assert.ok(await el('ask').isHidden());
    assert.ok(await el('permit').isHidden());
    await page.reload();
    assert.ok(await el('music').isChecked());
    await el('permit').check();
    await el('render').tap();
    await el('rendered').waitFor();
    const url=base+'/'+saved.id;
    assert.equal((await request(url+'/progress')).status,200);
    await el('download').waitFor({timeout:200000});await fit();
    const movie=store.blocks.movie(p,take);
    assert.equal(movie.report.frames,240);
    const proof={digest:take.digest,confirm:'yes'};
    const retried=await (await request(url+'/render',proof)).json();
    assert.equal(await el('download').getAttribute('href'),retried.movie+'/download');
    assert.equal(await el('screen').getAttribute('src'),retried.movie+'/preview');
    assert.ok(movie.size>10000);
    const bytes=await (await request(retried.movie+'/download')).arrayBuffer();
    assert.equal(createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),movie.sha256);
    await el('save').tap();
    const file=page.waitForEvent('download');await el('page').tap();
    const html=await readFile(await (await file).path(),'utf8');
    for(const word of [id,p,picture.version,saved.id,take.digest,movie.id,origin,'<template id="private-controls"','Hidden address','id="host"','id="private-tab"'])
      assert.ok(!html.includes(word),word);
    const portable=JSON.parse(html.match(/<script id="seed"[^>]*>([^<]+)<\/script>/)[1]);
    assert.deepEqual(Object.keys(portable).sort(),['blocks','cell','light']);
    assert.deepEqual(portable.blocks,take.record.blocks);
    await el('dismiss').tap();
    await el('ask').tap();await page.waitForURL('**/canvas?studioWork=blocks.*');
    const draft=page.locator('[data-reference-crew]');
    assert.equal(await draft.getAttribute('data-reference-crew'),'voxel-specialist,terrain-generation-specialist,performance-qa-specialist,blender-camera-and-shots-specialist');
    const question=await draft.getAttribute('data-question');
    assert.match(question,/Moving cuts · full and nearby P95/);
    assert.doesNotMatch(question,/Hidden address|Kitchen tracing|North study|private-plan|intervalsMs/);
    assert.equal(store.missions.list(p,5).length,0);
    await page.locator('a[href="'+url+'#project"]').first().click();
    await el('download').waitFor();await el('back').tap();
    await page.locator('[data-block-tools] summary').tap();
    await page.locator('[data-block-versions] a').filter({hasText:'Layout 1 · Take 1 · MP4'}).tap();
    await el('download').waitFor();await tab('shape');await el('light').selectOption('cool');await tab('project');
    assert.ok(await el('ask').isHidden());
    assert.match(await el('evidence').innerText(),/No timing/);
    await el('store').tap();
    await page.waitForURL(u=>u.hash==='#project'&&!u.pathname.endsWith(saved.id));
    const [next]=store.blocks.history(p,id);
    assert.equal(next.version,2);
    assert.equal(next.movie,0);
    assert.equal(store.blocks.open(p,next.id).record.test,null);
    assert.deepEqual(store.library.places.rooms.latest(p,id),parent);
    assert.deepEqual(faults,[]);
    await page.close();await stop();
    const archive=join(dir,'backup'),target=join(dir,'relocated');
    await backupStudio(home,archive);await restoreStudioBackup(archive,target);
    const recovered=openStudio(join(target,'studio.sqlite'));
    try{
      const reloaded=recovered.blocks.open(p,saved.id,parent.id,id);
      assert.deepEqual(reloaded,take);
      const restored=recovered.blocks.movie(p,reloaded);
      assert.deepEqual(restored,movie);
      await createLibraryFiles({storageDirectory:join(target,'library')}).verify(restored);
      assert.equal(recovered.blocks.history(p,id).length,2);
    }finally{recovered.close();}
  });

test('connect reads saved shapes across this project only, without reference images or donor identifiers',async t=>{
  const {base,p,id,store,request,send,picture}=await host(t);
  const rooms=store.library.places.rooms;
  const donor=court();donor.name='Practice courtyard';donor.source='Hidden measurements';
  donor.sheet={pin:picture.version,angle:0,center:[.4,.3],width:13,aspect:1.5,measure:null};
  donor.props[0].id='private-lamp';
  const saved=rooms.save(p,id,'',JSON.stringify(donor));
  const game=project(store,'game');
  const outside=rooms.save(game,'design','',JSON.stringify({...donor,sheet:null}));
  rooms.save(p,'design','',JSON.stringify(empty()));
  const where=base+'/design/layout/joins';
  assert.equal((await send(where)).status,303);
  assert.equal((await request(where+'/'+outside.id)).status,404);
  assert.equal((await request(where+'/'+saved.id+'/mark')).status,404);
  assert.equal((await request(where+'/'+saved.id,{})).status,405);
  const list=await (await request(where)).json();
  assert.deepEqual(list,[{id:saved.id,revision:1,name:donor.name,place:place.name}]);
  const visit=await request(where+'/'+saved.id);
  assert.match(visit.headers.get('cache-control'),/no-store/);
  const data=await visit.text();
  for(const s of [donor.source,donor.name,picture.version,'private-lamp',id,saved.id,'private-plan.png',place.name])
    assert.ok(!data.includes(s),s);
  const shapes=JSON.parse(data);
  assert.equal(shapes.props.length,donor.props.length);
  assert.equal(shapes.sheet,null);
  assert.equal(shapes.source,'');
});

test('preview two private layouts on a phone, correct an invalid side, walk and reverse before saving one version',
  {skip:!chrome,timeout:65000},async t=>{
    const {base,origin,p,id,store,page,q,fit,faults}=await browser(t,true);
    const rooms=store.library.places.rooms,where=origin+base+'/design/layout';
    const source=rooms.save(p,'design','',JSON.stringify(observatory()));
    const donor={...court(),name:'Quiet courtyard',source:'Keep this private'};
    const other=rooms.save(p,id,'',JSON.stringify(donor));
    await page.goto(where);
    await q('link-tools').locator('summary').tap();
    await q('connect').tap();
    await fit();
    assert.equal(await q('base-name').textContent(),'The Tide Room');
    assert.equal(await q('here').textContent(),'Set start here');
    const dialog=q('connect-dialog');
    assert.ok(await dialog.evaluate(el=>el.clientWidth>=el.scrollWidth));
    await q('other').selectOption(other.id);
    await q('join-report').getByText(/144 clear/).waitFor();
    await q('side-b').selectOption('-1');
    assert.ok(await q('use-join').isDisabled());
    assert.match(await q('join-report').innerText(),/Nothing on this side/);
    await q('side-b').selectOption('1');
    await q('direction').selectOption('intoB');
    await q('use-join').tap();
    await q('play').waitFor();await fit();
    assert.equal(await q('seek').getAttribute('max'),'143');
    assert.equal(rooms.latest(p,'design').id,source.id);
    await q('seek').fill('75');
    await q('take').tap();assert.equal(await q('mode="walk"').getAttribute('aria-pressed'),'true');
    await q('undo').tap();await q('mode="film"').tap();
    assert.equal(await q('seek').getAttribute('max'),'287');
    await q('redo').tap();
    assert.equal(await q('seek').getAttribute('max'),'143');
    await q('save').tap();await q('revision').getByText('v2',{exact:true}).waitFor();
    const joined=rooms.latest(p,'design');
    assert.equal(joined.revision,2);
    assert.ok(joined.plan.start.north>0);
    assert.equal(joined.plan.floors.length,3);
    assert.doesNotMatch(JSON.stringify(joined),/Keep this private|Quiet courtyard/);
    assert.deepEqual(rooms.latest(p,id),other);
    await page.reload();await q('mode="film"').tap();
    assert.match(await q('path-test').innerText(),/144 frames/);
    assert.deepEqual(faults,[]);
  });

for(const light of ['sunset','measured'])test('render a private location movie in '+light+' light, review an exact frame and take control from a prior layout on a phone',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:150000},async t=>{
    const {p,base,path,origin,page,store,q,fit,faults,request,send,cookie,home,dir,stop}=await browser(t,true,true);
    const rooms=store.library.places.rooms,url=base+'/design/layout';
    const study=observatory();
    study.name='Hidden address';study.source='Confidential direction';
    study.stops=study.stops.slice(0,2);
    study.stops[0].seconds=.75;
    if(light==='measured')study.daylight={sun:{toward:[0,.6,-.8],beam:[5,5,5],radius_deg:.3},
      fill:[1,1,1],exposure:Math.PI/4,turn:45,stops:-.25};
    const first=rooms.save(p,'design','',JSON.stringify(study));
    const fields={source:first.id,digest:first.sha256,scan:'omit',editor:'film',sound:'steps',coast:'sea',time:light,quality:'fast'};
    const render=opts=>request(url+'/kit',{...fields,...opts});
    assert.equal((await render({})).status,400);
    assert.equal((await render({confirm:'yes',sound:'noise'})).status,400);
    assert.equal((await render({confirm:'yes',digest:'0'.repeat(64)})).status,409);
    assert.equal(store.roomMovies.list(p,'design').length,0);
    await page.goto(origin+url);
    await q('mode="film"').tap();
    await q('sun').selectOption(light);
    await q('quality').selectOption('fast');
    await q('coast').selectOption('sea');
    await q('print-film').tap();
    assert.equal(await q('output').inputValue(),'film');
    await q('approve-film').check();
    await q('film-sound').selectOption('steps');
    assert.ok(!await q('approve-film').isChecked());
    await q('approve-film').check();await q('deliver').tap();
    const waitFrame=n=>page.waitForFunction(i=>{
      const v=document.querySelector('[data-screen]');
      return !v.seeking&&v.readyState>=2&&document.querySelector('[data-film-frame]').textContent==='Frame '+i+' / 18';
    },n,{timeout:15000});
    await q('screen').waitFor({timeout:90000});
    await waitFrame(1);await fit();
    assert.ok(!await q('approve-film').isChecked());
    const [item]=store.roomMovies.list(p,'design');
    const movie=store.roomMovies.open(p,item.id,'design');
    assert.equal(movie.source,first.id);assert.equal(movie.report.frames,18);
    assert.equal(movie.report.branch,'walk');assert.equal(movie.style.sound,'steps');
    assert.equal(movie.style.time,light);assert.equal(movie.style.coast,true);
    assert.equal((await request(url+'/film/'+first.id+'/progress')).status,200);
    const endpoint=url+'/film/'+item.id,ask=endpoint+'/ask';
    const other=project(store,'game');
    assert.equal((await send(endpoint)).status,303);
    assert.equal((await request(endpoint.replace(p,other))).status,404);
    assert.equal((await request(path+'/layout/film/'+item.id)).status,404);
    const info=await (await request(endpoint)).json();
    assert.equal(info.id,item.id);
    assert.equal((await (await render({confirm:'yes'})).json()).movie.id,item.id);
    assert.equal(store.roomMovies.list(p,'design').length,1);
    assert.equal(await q('save-movie').getAttribute('href'),info.media+'/download');
    const hash=async response=>createHash('sha256').update(new Uint8Array(await response.arrayBuffer())).digest('hex');
    assert.equal(await hash(await request(info.media+'/download')),movie.pin.sha256);
    assert.equal((await send(info.media+'/preview')).status,401);
    const note={focus:'sound',at:'1'};
    assert.equal((await send(ask,note)).status,401);
    assert.equal((await send(ask,note,cookie,'https://example.invalid')).status,403);
    for(const at of ['18','-1','1.1','00'])assert.equal((await request(ask,{...note,at})).status,400);
    assert.equal((await request(ask,{...note,focus:'any'})).status,400);
    const pending=await q('next-frame').evaluate(button=>{
      button.click();
      const $=k=>document.querySelector('[data-'+k+']');
      return {seeking:$('screen').seeking,open:$('to-frame').disabled,ask:$('film-ask').disabled};
    });
    assert.deepEqual(pending,{seeking:true,open:true,ask:true});
    await waitFrame(2);
    assert.ok(await q('film-ask').isEnabled()&&await q('to-frame').isEnabled());
    await q('prev-frame').tap();await waitFrame(1);
    await q('next-frame').tap();await waitFrame(2);
    const review=k=>page.locator('[data-frame-notes] [data-'+k+']');
    await q('frame-notes-link').tap();await page.waitForURL('**/content/frame-notes/*#frame-1');
    await page.waitForFunction(()=>document.querySelector('[data-listen]')?.disabled===false);
    assert.equal(await review('jump').inputValue(),'1');
    assert.match(await review('clock').textContent(),/Render.*Frames 0–17/);
    await review('seek').press('End');
    await page.waitForFunction(()=>document.querySelector('[data-listen]')?.disabled===false);
    assert.match(await review('return').getAttribute('href'),new RegExp('#film-'+item.id+'-17$'));
    await review('return').tap();await waitFrame(18);
    await q('frame-notes-link').tap();await page.waitForURL('**/content/frame-notes/*#frame-17');
    await page.waitForFunction(()=>document.querySelector('[data-listen]')?.disabled===false);
    await review('jump').fill('1');await review('jump').press('Enter');
    await review('return').tap();await waitFrame(2);
    await q('film-topic').selectOption('sound');
    await q('film-ask').tap();await page.waitForURL('**/canvas?studioWork=walk.*');
    const draft=page.locator('[data-reference-crew]');
    const question=await draft.getAttribute('data-question');
    assert.match(question,/Frame 2 \/ 18 at 24 fps/);
    assert.match(question,/nearest footstep/);
    assert.doesNotMatch(question,/Hidden address|Confidential direction|Kitchen tracing|North study|private-plan|12\.332/);
    assert.match(await draft.getAttribute('data-reference-crew'),/^sound-effects-designer,/);
    const subject=new URL(page.url()).searchParams.get('studioWork');
    assert.equal((await (await request(ask,note)).json()).subject,subject);
    const id=subject.slice(5);
    const savedNote=store.roomMovies.note(p,id);
    assert.equal(savedNote.frame,1);assert.equal(savedNote.focus,'sound');
    assert.throws(()=>store.roomMovies.note(other,id));
    assert.equal(store.missions.list(p,5).length,0);
    const post=await request('/studio/projects/'+p+'/canvas',{id:randomUUID(),studioWork:subject,brief:'Check the footstep'});
    assert.equal(post.status,303);
    const next=rooms.save(p,'design',first.id,JSON.stringify(empty()));
    assert.equal((await render({confirm:'yes'})).status,409);
    await page.locator('a[href="'+url+'#film-'+item.id+'-1"]').first().click();
    await waitFrame(2);
    await q('to-frame').tap();
    await page.waitForFunction(()=>document.querySelector('[data-message]').textContent.includes('older draft'));
    assert.equal(await q('seek').inputValue(),'1');
    assert.equal(await q('quality').inputValue(),'fast');
    assert.equal(await q('sun').inputValue(),light);
    await q('take').tap();assert.match(await q('message').innerText(),/Walking from frame 2/);
    await q('to-frame').tap();assert.match(await q('screen-note').innerText(),/Save your changes/);
    await q('undo').tap();
    assert.deepEqual(rooms.latest(p,'design'),next);
    await fit();assert.deepEqual(faults,[]);
    await page.close();await stop();
    const archive=join(dir,'backup'),destination=join(dir,'relocated');
    await backupStudio(home,archive);await restoreStudioBackup(archive,destination);
    const recovered=openStudio(join(destination,'studio.sqlite'));
    try{
      assert.deepEqual(recovered.roomMovies.note(p,id),savedNote);
      await createLibraryFiles({storageDirectory:join(destination,'library')}).verify(movie.pin);
    }finally{recovered.close();}
    const db=new DatabaseSync(join(destination,'studio.sqlite'));
    db.prepare("UPDATE room_movie SET style=json_set(style,'$.sound','silent') WHERE id=?").run(item.id);
    db.close();
    const changed=openStudio(join(destination,'studio.sqlite'));
    try{assert.throws(()=>changed.roomMovies.note(p,id),e=>e.status===409);}
    finally{changed.close();}
  });

test('plan the linked set with four specialists from a phone, reopen the correct layout and undo the recall',
  {skip:!chrome,timeout:60000},async t=>{
    const {origin,base,p,page,q,fit,store,request,faults,dir}=await browser(t,true);
    const workspace=await mkdtemp(join(dir,'mission-'));
    store.missions.saveScope(p,{workspace,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
    const path=base+'/design/layout',rooms=store.library.places.rooms;
    const url='/studio/projects/'+p+'/canvas';
    await page.goto(origin+path);
    await q('engine').locator('summary').tap();
    await q('output').selectOption('linked');
    assert.ok(await q('deliver').isDisabled());
    assert.match(await q('set-ask').textContent(),/Save/);
    await fit();
    await q('set-ask').tap();
    await page.waitForURL('**/canvas?studioWork=departments.*');
    const before=rooms.latest(p,'design'),token='departments.'+before.id;
    const team=page.locator('[data-reference-crew]');
    assert.equal(await team.getAttribute('data-reference-crew'),
      'level-designer,blender-build-specialist,texture-and-materials-artist,blender-camera-and-shots-specialist');
    const question=await team.getAttribute('data-question');
    assert.match(question,/16 furnishings/);assert.match(question,/288 frames/);
    assert.doesNotMatch(question,/Tide Room|observatory|latitude|model-1|8\.8|coastal/i);
    assert.equal((await request(url,{id:randomUUID(),brief:question,studioWork:token})).status,303);
    assert.ok((await request('/studio/projects/'+project(store,'game')+'/canvas?studioWork='+token)).status>=400);
    const settings={quality:'full',time:'afternoon',editor:'linked',scan:'omit',digest:before.sha256,source:before.id};
    assert.equal((await request(path+'/kit',settings)).status,409);
    await team.tap();
    assert.equal(await page.locator('#lc-text').inputValue(),question);
    assert.equal(await page.locator('[data-member]:checked').count(),4);
    assert.equal(store.missions.list(p,2).length,0);
    await page.keyboard.press('Escape');
    const latest=rooms.save(p,'design',before.id,JSON.stringify({...before.plan,name:'Newer layout'}));
    await page.locator('a[href="'+path+'#linked-'+before.id+'"]').first().click();
    await q('for-linked').waitFor();
    await q('set-note').filter({hasText:/v1.*draft/i}).waitFor();
    assert.equal(await q('title').textContent(),before.plan.name);
    assert.match(await q('set-note').textContent(),/v1.*draft/i);
    assert.equal(rooms.latest(p,'design').id,latest.id);
    await q('undo').click();
    assert.equal(await q('title').textContent(),'Newer layout');
    assert.doesNotMatch(await q('set-note').textContent(),/v1/);
    await fit();assert.deepEqual(faults,[]);
});

test('bring a single placement into a film, check the shot and revert without sending the selected GLB',
  {skip:!chrome,timeout:80000},async t=>{
    const {origin,base,p,page,q,fit,store,faults,request}=await browser(t,true);
    const {stampProps}=await import('../src/rooms/prop-source.mjs');
    const {encodeGlbDocument}=await import('../src/glb-model.mjs');
    const path=base+'/design/layout',rooms=store.library.places.rooms;
    const src=rooms.save(p,'design','',JSON.stringify(observatory()));
    const tag=stampProps(src)['bench-1'];
    const node={mesh:0,name:'bench-1',rotation:[0,.1305262,0,.9914449],translation:[-2.7,0,-2.35],
      extras:{gamebrain_part:'bench-1',gamebrain_set:tag,notes:'Artist notes stay private'}};
    const file=(changes={})=>({name:'private-artist.glb',mimeType:'model/gltf-binary',
      buffer:encodeGlbDocument({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],meshes:[{}],
        nodes:[{...node,...changes}],buffers:[{byteLength:22}]},Buffer.from('Private model geometry'))});
    const posts=[];
    page.on('request',r=>{if(r.method()==='POST')posts.push([new URL(r.url()).pathname,r.postData()]);});
    await page.goto(origin+path);
    await q('engine').locator('summary').tap();
    await q('output').selectOption('linked');
    await q('prop-open').tap();
    await q('prop-file').setInputFiles(file({scale:[2,1,1]}));
    await q('prop-result').filter({hasText:/original scale/}).waitFor();
    assert.ok(await q('prop-compare').isDisabled());
    await q('prop-file').setInputFiles(file());
    await q('prop-result').filter({hasText:/bench-1/}).waitFor();
    assert.equal(await q('prop-file').inputValue(),'');
    await q('output').selectOption('kit');
    await q('output').selectOption('linked');
    assert.ok(await q('prop-compare').isDisabled());
    await q('prop-file').setInputFiles(file());
    await q('prop-result').filter({hasText:/bench-1/}).waitFor();
    assert.equal(posts.length,0);
    await q('prop-frame').fill('38');
    await fit();
    await q('prop-compare').tap();
    await page.waitForURL('**/layout/change/*');
    assert.equal(posts.length,1);
    assert.equal(posts[0][0],path+'/change');
    assert.doesNotMatch(decodeURIComponent(posts[0][1]),/notes|private-artist|geometry|glb|camera/i);
    assert.ok(posts[0][1].length<1400);
    const trial=page.locator('[data-compare]'),id=new URL(page.url()).pathname.split('/').pop();
    await trial.locator('[data-current]').filter({hasText:/Frame 38 of 288/}).waitFor();
    assert.equal(await trial.locator('[data-comparison-angle]').inputValue(),'film');
    assert.match(await trial.locator('h1').innerText(),/placement.*0\.1803 m.*15°/);
    const divider=Number(await trial.locator('[data-split]').inputValue());
    assert.ok(divider>0&&divider<25,'find the edited bench on the left');
    await trial.locator('[data-split]').fill('61');
    await trial.locator('[data-frame-number]').fill('39');
    await trial.locator('[data-current]').filter({hasText:/Frame 39 of 288/}).waitFor();
    assert.equal(await trial.locator('[data-split]').inputValue(),'61');
    await trial.locator('[data-frame-number]').fill('38');
    assert.doesNotMatch(await trial.innerText(),/width|undefined|NaN|Artist notes/iu);
    assert.equal(rooms.latest(p,'design').id,src.id);
    const action=name=>trial.getByRole('button',{name,exact:true}).click();
    await action('Before');await page.locator('[data-rendered="before"]').waitFor();
    const before=await trial.locator('[data-diff]').screenshot();
    await action('After');await page.locator('[data-rendered="after"]').waitFor();
    const after=await trial.locator('[data-diff]').screenshot();
    assert.ok(!after.equals(before));
    await action('Plan');await page.locator('[data-rendered="plan"]').waitFor();
    await fit();
    const canvas='/studio/projects/'+p+'/canvas?studioWork=layout.'+id;
    const draft=await (await request(canvas)).text();
    assert.match(draft,/Review a prop placement/);
    assert.doesNotMatch(draft,/private-artist|Artist notes/);
    assert.ok(!draft.includes(tag));
    await trial.locator('[name=checked]').check();await action('Keep as v2');
    await trial.getByText('Kept as v2.').waitFor();
    const next=rooms.latest(p,'design');
    assert.deepEqual(next.plan.props[2].at,[-2.7,2.35]);assert.equal(next.plan.props[2].angle,105);
    assert.deepEqual(next.plan.stops,src.plan.stops);
    await trial.locator('[name=checked]').check();await action('Restore v1 as a new revision');
    await trial.getByText('Reverted in a new revision.').waitFor();
    assert.equal(rooms.latest(p,'design').sha256,src.sha256);
    assert.deepEqual(faults,[]);
  });

test('upgrade an existing width review, keep a placement and restore the exact revision through a cold backup',async t=>{
  const {stampProps}=await import('../src/rooms/prop-source.mjs');
  const dir=await mkdtemp(join(tmpdir(),'gb-prop-upgrade-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const home=await mkdtemp(join(dir,'studio-')),path=join(home,'studio.sqlite');
  const store=openStudio(path);
  const p=project(store,'film'),rooms=store.library.places.rooms,plan=observatory();
  const initial=rooms.save(p,'design','',JSON.stringify(plan));
  const look={time:'sunset',quality:'full',coast:true,focus:37};
  const width=rooms.changes.propose(p,'design',initial.id,{...look,target:plan.props[2].id,width:1.6});
  store.close();
  const db=new DatabaseSync(path);
  db.exec('PRAGMA user_version=150;');db.close();
  let move;
  const upgraded=openStudio(path);
  try{
    const changes=upgraded.library.places.rooms.changes;
    assert.equal(changes.open(p,width).oldWidth,1.5);
    move=changes.propose(p,'design',initial.id,{...look,fromBlender:{
      name:'bench-1',stamp:stampProps(initial)['bench-1'],east:-2.7,north:2.35,turn:15}});
    assert.deepEqual(changes.open(p,move).blockers,[]);
    changes.decide(p,'design',move,'keep',true);
  }finally{upgraded.close();}
  const read=new DatabaseSync(path);
  try{assert.equal(read.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);}
  finally{read.close();}
  const backup=join(dir,'snapshot'),target=join(dir,'restored');
  await backupStudio(home,backup);
  await restoreStudioBackup(backup,target);
  const restored=openStudio(join(target,'studio.sqlite'));
  try{
    const changes=restored.library.places.rooms.changes;
    assert.equal(changes.open(p,width).oldWidth,1.5);
    const trial=changes.open(p,move);
    assert.equal(trial.resultNumber,2);
    assert.equal(trial.job.focus,37);
    assert.deepEqual(trial.next.props[2].at,[-2.7,2.35]);
    changes.decide(p,'design',move,'revert',true);
    const record=restored.library.places.rooms.latest(p,'design');
    assert.equal(record.revision,3);assert.equal(record.sha256,initial.sha256);
  }finally{restored.close();}
});

test('tap through the window on a phone, direct the bench at frame 38 and compare the same crop without moving the markup',
  {skip:!chrome,timeout:70000},async t=>{
    const {origin,base,page,q,fit,store,p,faults}=await browser(t,true);
    const posts=[],rooms=store.library.places.rooms,path=base+'/design/layout';
    page.on('request',r=>{if(r.method()==='POST')posts.push([new URL(r.url()).pathname,r.postData()]);});
    await page.goto(origin+path+'#tide-room');
    await q('timecode').filter({hasText:'38 / 288'}).waitFor();
    const tap=async(u,v)=>{
      const board=q('world'),{width,height}=await board.boundingBox();
      await board.tap({position:{x:Math.round(u*width),y:Math.round(v*height)}});
    };
    await tap(.21,.8);
    assert.equal(await q('actor-prop').inputValue(),'','the opaque jamb blocks selection');
    await tap(.087,.795);
    await q('prop-direction').waitFor();
    const bench=observatory().props[2].id;
    assert.equal(await q('actor-prop').inputValue(),bench);
    assert.match(await q('message').innerText(),/Bench 1/);
    await q('move-request').fill('10 cm east and move a lamp');
    assert.ok(await q('move-compare').isDisabled());
    await q('move-request').fill('8 cm west');
    await q('actor-prop').selectOption({label:'Bench 2'});
    assert.match(await q('message').innerText(),/Bench 2/);
    assert.equal(await q('move-request').inputValue(),'15° left');
    await q('actor-prop').selectOption(bench);
    assert.equal(await q('move-request').inputValue(),'8 cm west');
    await q('eye').check();
    await q('move-status').filter({hasText:'standing height'}).waitFor();
    assert.ok(await q('move-compare').isDisabled());
    await q('eye').uncheck();
    await q('move-status').filter({hasText:'8 cm'}).waitFor();
    await q('move-sample').tap();
    assert.equal(await q('move-request').inputValue(),'15 cm east, 10 cm north, 15° left');
    assert.equal(posts.length,0);await fit();
    await q('move-compare').tap();await page.waitForURL('**/layout/change/*');
    assert.deepEqual(posts.map(a=>a[0]),[path,path+'/change']);
    const job=JSON.parse(new URLSearchParams(posts[1][1]).get('job'));
    assert.deepEqual(job,{target:bench,move:{east:.15,north:.1,turn:15},focus:37,
      quality:'full',time:'sunset',coast:true});
    const r=s=>page.locator('[data-compare] [data-'+s+']');
    await r('current').filter({hasText:'38 of 288'}).waitFor();
    await r('crops').waitFor();
    const [a,b]=await r('crops').locator('canvas').evaluateAll(cs=>cs.map(c=>c.toDataURL()));
    assert.notEqual(a,b);
    const split=await r('split').inputValue();
    assert.ok(Number(split)>0&&Number(split)<25);
    await r('frame-number').fill('113');
    await r('crop-note').filter({hasText:'No clear difference'}).waitFor();
    assert.ok(!await r('crops').isVisible());
    await r('frame-number').fill('38');
    await r('crops').waitFor();await fit();
    assert.equal(await r('split').inputValue(),split);
    await r('pen').tap();
    assert.ok(!await r('closeup').isVisible());
    await r('diff').tap({position:{x:29,y:148}});
    await r('direction').fill('Leave this note behind');
    await r('save-mark').tap();
    await r('comment').filter({hasText:'Leave this note behind'}).waitFor();
    const id=new URL(page.url()).pathname.split('/').pop();
    const trial=rooms.changes.open(p,id);
    assert.equal(rooms.latest(p,'design').id,trial.source.id);
    assert.equal(trial.job.focus,37);
    assert.deepEqual(trial.job.placement,{at:[-2.7,2.35],angle:105});
    const [mark]=rooms.marks.comparison(p,'design',id).marks;
    assert.equal(mark.record.frame,37);
    assert.equal(mark.record.split,Number(split));
    assert.ok(mark.record.strokes[0][0][0]<1200);
    assert.ok(await r('crops').isVisible());
    assert.deepEqual(faults,[]);
  });

test('direction follows the displayed camera, keeps a local draft while scrubbing and holds on touch down',
  {skip:!chrome,timeout:60000},async t=>{
    const {origin,base,page,q,store,p,faults}=await browser(t,true);
    await page.goto(origin+base+'/design/layout#tide-room');
    await q('timecode').filter({hasText:'38 / 288'}).waitFor();
    await q('play').tap();
    await q('play').filter({hasText:'Pause'}).waitFor();
    await q('world').dispatchEvent('pointerdown',{button:0,pointerId:2,pointerType:'touch',isPrimary:true});
    assert.equal(await q('play').innerText(),'Play');
    await q('direct').locator('summary').focus();
    await page.keyboard.press('Enter');
    await q('actor-prop').selectOption({label:'Bench 1'});
    await q('move-request').fill('Turn left 15 degrees and move 8 cm to the east');
    await q('seek').fill('43');
    await q('move-compare').filter({hasText:/frame 44/}).waitFor();
    assert.equal(await q('move-request').inputValue(),'Turn left 15 degrees and move 8 cm to the east');
    await q('move-request').press('Enter');
    await page.waitForURL('**/layout/change/*');
    const id=new URL(page.url()).pathname.split('/').pop();
    const {job}=store.library.places.rooms.changes.open(p,id);
    assert.equal(job.focus,43);
    assert.deepEqual(job.placement,{at:[-2.77,2.25],angle:105});
    assert.deepEqual(faults,[]);
  });
