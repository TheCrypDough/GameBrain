import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {empty,addRoom,addProp,addOpening} from '../src/rooms/plan.mjs';
import {area,triangles,contains} from '../src/rooms/geometry.mjs';
import {connect,suggest,steps,along} from '../src/rooms/flights.mjs';
import {architecture,aperture,stagePlan} from '../src/rooms/stair-mesh.mjs';
import {ride,travel,distance,landing} from '../src/rooms/stair-walk.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' differs from '+b);

function shell(name,x=0,y=0){
  const plan=empty();plan.name=name;
  addRoom(plan,[x-6,y-6],[x+6,y+6]);
  return plan;
}
function levels(a=shell('Lower'),b=shell('Upper')){
  const first=id(),next=id();
  const plans=new Map([[first,a],[next,b]]);
  const flight=suggest(a,b);
  const inputs=s=>({name:'Gallery',levels:[first,next],stairs:[{...flight,...s}]});
  const build=s=>connect(inputs(s),plans);
  return {build,flight,plans,inputs};
}
test('stairs align distant drawings, open the actual ceiling and slab, and stay walkable both ways',()=>{
  const a=shell('Entry'),b=shell('Library',22,17);
  const {build,flight}=levels(a,b);
  assert.deepEqual(flight.from,[0,0]);
  assert.deepEqual(flight.to,[22,17]);
  for(const heading of [-35,0,45,90,123.4,180,270,360]){
    const set=build({heading});
    const [f]=set.flights;
    const parts=architecture(set);
    assert.equal(stagePlan(set).props.length,0);
    const pieces=parts.filter(p=>p.shape==='floor');
    const uncut=pieces.filter(p=>p.base<0||p.base>flight.rise);
    const hole=pieces.filter(p=>!uncut.includes(p));
    near(uncut.reduce((sum,s)=>sum+area(s.points),0),288);
    near(hole.reduce((sum,s)=>sum+area(s.points),0),288-2*1.5*f.run);
    for(const p of hole)assert.ok(!contains(p.points,...f.center));
    assert.equal(parts.filter(p=>p.id==='flight-1'&&p.surface==='oak'&&p.size[1]===.044).length,steps(f));
    for(const down of [false,true]){
      const at=landing(set,0,down),far=travel(set,at,distance(f),0),reverse=landing(set,0,!down);
      assert.equal(far.level,reverse.level);
      assert.equal(far.climb,null);
      for(const key of ['height','east','north'])near(far[key],reverse[key]);
      const start=travel(set,far,-distance(f),0);
      for(const key of ['height','east','north'])near(start[key],at[key]);
      for(const t of [0,.125,.5,.75,1]){
        const v=ride(set,0,down,t),q=travel(set,at,distance(f)*t*t*(3-2*t),0);
        for(const key of ['height','east','north'])near(q[key],v[key]);
      }
      const mid=travel(set,at,distance(f)/2,0);
      const side=travel(set,mid,0,4);
      assert.ok(Math.abs(along(f,[side.east,side.north])[0])<.4);
    }
  }
});

test('guards on the wrong ends, walls, upper edges and the stair void stop the player',()=>{
  const {build}=levels();
  const set=build(),f=set.flights[0];
  const below=landing(set,0,false),above=landing(set,0,true);
  for(const at of [below,above]){
    const atSide=travel(set,{...at,east:-2,north:0,heading:90},4,0);
    assert.ok(atSide.east<-1&&atSide.climb===null);
    const closed=travel(set,{...at,north:-at.north,heading:at.heading+180},3,0);
    assert.ok(Math.abs(closed.north)>f.run/2&&closed.climb===null);
    const blocked=travel(set,at,-10,0);
    assert.ok(Math.abs(blocked.north)<5.7);
  }
  const a=shell('No walls');a.walls=[];
  const bare=levels(a,a).build();
  const edge=travel(bare,landing(bare,0,true),-20,0);
  assert.ok(edge.north<5.75);
  const multi={name:'Long climb',levels:[...set.saved.levels,set.saved.levels[0]],stairs:[set.saved.stairs[0],set.saved.stairs[0]]};
  const plans=new Map(multi.levels.map(id=>[id,a]));
  assert.throws(()=>connect(multi,plans),/Separate this flight/u);
  multi.stairs[1]=suggest(a,a,multi.stairs[0]);
  const joined=connect(multi,plans);
  assert.equal(joined.layers.length,3);
  const up=travel(joined,landing(joined,1,false),distance(joined.flights[1]),0);
  near(up.height,2*f.rise+1.63);
  assert.equal(up.level,2);
});

test('a recess, thin wall, bookcase, low spacing and short run require correction',()=>{
  const wall=shell('Partition');
  wall.walls.push({...wall.walls[0],a:[-.04,.4],b:[1.5,.4],thickness:.06,id:'edge'});
  const prop=shell('Bookcase');
  addProp(prop,'cabinet',[0,.4]).angle=47;
  for(const plan of [wall,prop]){
    const {build}=levels(shell('Entry'),plan);
    assert.throws(()=>build({from:[0,0],to:[0,0]}),/Floor 2 .*Move/u);
    assert.doesNotThrow(()=>build());
  }
  const {build}=levels();
  assert.throws(()=>build({rise:2.7}),/at least/u);
  assert.throws(()=>build({run:2.4}),/Lengthen/u);
  assert.throws(()=>build({heading:NaN}),/compass/u);
  const a=shell('Notch');
  const points=[[-6,-6],[6,-6],[6,0],[.4,0],[.4,.2],[6,.2],[6,6],[-6,6]];
  a.floors[0].points=points;
  assert.throws(()=>levels(a,a).build({from:[0,0],to:[0,0]}),/edge/u);
  const opened=aperture({points,faces:triangles(points)},{center:[-3,0],heading:16,run:4});
  near(opened.reduce((sum,row)=>sum+area(row.points),0),area(points)-6);
  for(const row of opened)assert.ok(!contains(row.points,2,.1));
});

function assemble(store,p){
  const rooms=store.library.places.rooms;
  const plan=shell('Ground hall');
  addOpening(plan,plan.walls[2].id,6,'window');
  plan.source='Private floor details';
  plan.walls[0].id='private-wall';
  addProp(plan,'lamp',[-3,0]);
  const a=rooms.save(p,'design','',JSON.stringify(plan));
  const upper=shell('Upper gallery');
  upper.floors[0].finish='cedar';
  addProp(upper,'cabinet',[-3,0]);
  const b=rooms.save(p,'design',a.id,JSON.stringify(upper));
  const input={name:'The old house',levels:[a.id,b.id],stairs:[suggest(plan,upper)]};
  return {a,b,input,save:{id:id(),parent:'',record:JSON.stringify(input)}};
}

test('a connected location pins private versions and rejects stale, duplicate and cross-project edits',async t=>{
  const {p,other,store,send}=await studio(t);
  const path='/studio/projects/'+p+'/places/floors',bad=path.replace(p,other);
  const {a,b,input,save}=assemble(store,p);
  const wrong=assemble(store,other);
  assert.notEqual((await send(path,save,false)).status,200);
  assert.equal((await send(path,{...save,levels:'[]'})).status,400);
  const rows=await (await send(path+'/options')).json();
  assert.deepEqual(rows.map(row=>row.id),[b.id,a.id]);
  const geometry=await (await send(path+'/plan/'+a.id)).json();
  assert.equal(geometry.plan.source,'');
  assert.ok(!JSON.stringify(geometry).includes('private-wall'));
  assert.equal((await send(path+'/plan/'+wrong.a.id)).status,404);
  assert.equal((await send(path+'?plan='+wrong.a.id)).status,404);
  assert.equal((await send(bad,save)).status,404);
  const attempt=record=>send(path,{...save,record:JSON.stringify(record)});
  assert.equal((await attempt({...input,levels:[a.id,wrong.b.id]})).status,404);
  assert.equal((await attempt({...input,stairs:[{...input.stairs[0],to:[-3,0]}]})).status,400);
  assert.equal(store.connectedPlaces.history(p).length,0);
  const res=await send(path,save),{current}=await res.json();
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  assert.equal(current.id,save.id);
  assert.equal((await send(bad+'/'+current.id)).status,404);
  assert.equal((await send(path+'/'+current.id)).status,200);
  assert.deepEqual((await (await send(path,save)).json()).current,current);
  assert.equal((await attempt({...input,name:'Different'})).status,409);
  assert.equal((await send(path,{...save,id:id(),parent:save.id})).status,200);
  assert.equal(store.connectedPlaces.history(p).length,1);
  const v2={...input,name:'The new house'};
  const next=await send(path,{id:id(),parent:save.id,record:JSON.stringify(v2)});
  assert.equal((await next.json()).current.version,2);
  assert.equal((await send(path,{id:id(),parent:save.id,record:JSON.stringify({...input,name:'Lost edit'})})).status,409);
  assert.equal((await send(bad,{...wrong.save,parent:save.id})).status,404);
  assert.equal(store.connectedPlaces.history(p).length,2);
  assert.equal(store.connectedPlaces.history(other).length,0);
  assert.deepEqual(store.connectedPlaces.open(p,current.id).saved,input);
});

test('upgrade a flat project and recover all linked plans even after adding a newer room',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-connected-'));
  const host=join(dir,'host'),filename=join(host,'studio.sqlite'),archive=join(dir,'copy'),other=join(dir,'relocated');
  await mkdir(host);
  let store=openStudio(filename);
  t.after(async()=>{try{store.close()}catch{}await rm(dir,{recursive:true,force:true,maxRetries:3})});
  const p=store.createProject({title:'Project',creator:'Creator',description:'A location',media:'film'});
  const {save,input,a,b}=assemble(store,p);
  store.close();
  const old=new DatabaseSync(filename);
  try{old.exec('DROP TABLE connected_place; PRAGMA user_version=270;')}finally{old.close()}
  store=openStudio(filename);
  const {id}=store.connectedPlaces.save(p,save);
  const rooms=store.library.places.rooms;
  const later=rooms.save(p,'design',b.id,JSON.stringify(shell('Separate')));
  store.close();
  await backupStudio(host,archive);
  await restoreStudioBackup(archive,other);
  store=openStudio(join(other,'studio.sqlite'));
  const set=store.connectedPlaces.stage(p,id);
  assert.deepEqual(set.saved,input);
  assert.equal(store.library.places.rooms.latest(p,'design').id,later.id);
  assert.deepEqual(store.library.places.rooms.latest(p,'design',a.id),a);
  assert.deepEqual(store.library.places.rooms.latest(p,'design',b.id),b);
  assert.equal(set.layers[1].plan.props[0].kind,'cabinet');
  assert.equal(travel(set,landing(set,0,false),distance(set.flights[0]),0).level,1);
});

test('choose, save and edit exact floor plans on a phone, then take control on the stairs',{skip:!chrome},async t=>{
  const {p,store,origin,accessKey}=await studio(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const base=origin+'/studio/projects/'+p+'/places',path=base+'/floors';
  const el=name=>page.locator('[data-location-editor] [data-'+name+']');
  await page.goto(base);
  await page.locator('a[href$="/places/floors"]').first().tap();
  await el('empty').waitFor();
  const {a,b}=assemble(store,p);
  await el('refresh').tap();
  await el('from').selectOption(a.id);
  await page.waitForFunction(()=>document.querySelector('[data-from-edit]').href.endsWith(document.querySelector('[data-from]').value));
  assert.equal(await el('to').inputValue(),b.id);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByText('Set exact centres in metres',{exact:true}).tap();
  await el('from-east').fill('-3');
  await el('from-east').blur();
  assert.ok(await el('walk').isDisabled());
  await el('undo').tap();
  assert.ok(await el('walk').isEnabled());
  await el('add').tap();
  assert.equal(await el('flight').inputValue(),'1');
  await el('undo').tap();
  assert.equal(await el('flight').inputValue(),'0');
  await el('name').fill('Upper gallery');
  const guarded=page.waitForEvent('dialog').then(async d=>{await d.dismiss();return d.type()});
  await page.locator('#saved-locations a').first().tap({noWaitAfter:true});
  assert.equal(await guarded,'beforeunload');
  assert.equal(await el('name').inputValue(),'Upper gallery');
  await el('save').tap();
  const saved=store.connectedPlaces;
  await page.waitForURL(path+'/*');
  const savedPath=page.url();
  const [first]=saved.history(p);
  assert.deepEqual(saved.open(p,first.id).saved.levels,[a.id,b.id]);
  await page.reload();
  await el('walk').tap();
  const wait=text=>page.waitForFunction(text=>document.querySelector('[data-at]').textContent.includes(text),text);
  await wait('Floor 1');
  await el('reverse').tap();await wait('Floor 2');
  await el('preview').tap();await wait('Stairs');
  await el('preview').tap();
  assert.equal(await el('preview').innerText(),'Watch descent');
  try{await page.keyboard.down('w');await wait('Floor 1');}finally{await page.keyboard.up('w')}
  await el('plan').tap();
  const [tab]=await Promise.all([page.waitForEvent('popup'),el('from-edit').tap()]);
  await tab.locator('[data-rooms] [data-message]').filter({hasText:'Editing floor v1'}).waitFor();
  await tab.locator('[data-rooms] [data-save]').tap();
  await tab.locator('[data-rooms] [data-message]').filter({hasText:'Saved v3.'}).waitFor();
  const edited=store.library.places.rooms.latest(p,'design');
  await tab.close();
  await el('refresh').tap();
  await el('from').locator('option[value="'+edited.id+'"]').waitFor({state:'attached'});
  assert.equal(await el('from').inputValue(),a.id);
  await el('from').selectOption(edited.id);
  await el('save').tap();
  await page.waitForURL(u=>u.href!==savedPath);
  assert.equal(saved.history(p)[0].version,2);
  await page.goto(savedPath);
  await el('from').waitFor();
  assert.equal(await el('from').inputValue(),a.id);
  assert.deepEqual(errors,[]);
});

const settings={flight:0,down:false,light:'sunset',lens:81,input:null};
const walkInput=n=>Array.from({length:n},()=>[0,35,1000,0]);

test('saved route inputs replay at the exact landing, keep private sources separate and reject impossible moves',async t=>{
  const {store,p,other,send}=await studio(t);
  const {save,a,b}=assemble(store,p);
  const place=store.connectedPlaces.save(p,save);
  const path='/studio/projects/'+p+'/places/floors/'+place.id+'/direct';
  assert.equal((await send(path)).status,200);
  const record=patch=>send(path,{record:JSON.stringify({...settings,...patch})});
  for(const bad of [{flight:9},{light:'custom'},{lens:22},{down:'yes'},{input:[]},{input:walkInput(480)},
    {input:[[0,0,1001,1001]]},{input:[[3600,0,0,0]]},{input:[[0,855,0,0]]},{input:[[0,0,.5,0]]},
    {input:[[0,0,0,0,'private']]},{input:[{east:5,north:5}]}])assert.equal((await record(bad)).status,400);
  const walks=store.locationWalks;
  assert.equal(walks.list(p,place.id).length,0);
  const trial={input:walkInput(90),notes:'Unsent draft'};
  const saved=(await record(trial)).headers.get('location');
  assert.equal((await record(trial)).headers.get('location'),saved);
  const [row]=walks.list(p,place.id);
  assert.equal(saved,path+'/'+row.id);
  const walk=walks.open(p,place.id,row.id);
  assert.equal(walk.version,1);
  assert.equal(walk.frames.length,91);
  assert.equal(walk.frames.at(-1).level,1);
  assert.ok(walk.marks>0);
  assert.ok(walk.frames.at(-1).north<5.7);
  const built=JSON.stringify({clean:walk.clean,fields:walk.fields});
  for(const word of [p,place.id,a.id,b.id,'Ground hall','Upper gallery','private-wall','Private floor details','Unsent draft'])
    assert.ok(!built.includes(word));
  assert.equal((await send(saved.replace(p,other))).status,404);
  assert.equal((await send(saved+'/'+id())).status,404);
  const fork=store.connectedPlaces.save(p,{...save,id:id()});
  assert.equal((await send(saved.replace(place.id,fork.id))).status,404);
  assert.equal((await send(saved+'/game',{confirm:'yes',label:'one',title:'test',goal:'Go'})).status,409);
  await record({lens:65,input:walkInput(90)});
  assert.equal(walks.list(p,place.id).length,2);
  assert.equal(walks.open(p,place.id,row.id).digest,walk.digest);
});

test('a route film uses the exact stripped set and lens, holds stay quiet and the stairs sound like wood',async t=>{
  const {renderLocation,locationContacts,attest,audio}=await import('../src/rooms/film.mjs');
  const {p,store,send,other}=await studio(t);
  const {a,b,save}=assemble(store,p),place=store.connectedPlaces.save(p,save);
  const walks=store.locationWalks;
  const take=input=>walks.open(p,place.id,walks.save(p,place.id,JSON.stringify({...settings,input})));
  const still=take(Array.from({length:12},()=>[35,35,0,0]));
  assert.deepEqual(locationContacts(still),[]);
  assert.ok(!audio(renderLocation(still,'steps')).some(Boolean));
  const across=take(Array.from({length:19},()=>[1800,0,1000,0]));
  for(const [finish,surface] of [['stone','stone'],['oak','wood'],['cedar','wood']]){
    across.clean.plans[0].floors[0].finish=finish;
    assert.deepEqual(locationContacts(across).map(step=>step.surface),[surface,surface]);
  }
  const walk=take(walkInput(62));
  const style=renderLocation(walk,'steps'),mute=renderLocation(walk,'silent');
  const steps=locationContacts(walk);
  assert.ok(steps.length>=8);
  assert.ok(steps.some(v=>v.surface==='wood'&&walk.frames[v.frame].climb===0));
  assert.equal(steps[0].left,true);
  assert.ok(audio(style).some(Boolean));assert.ok(!audio(mute).some(Boolean));
  assert.notEqual(attest(style),attest(mute));
  assert.equal(style.time,settings.light);
  assert.equal(style.images.length,63);
  for(const [i,picture] of style.images.entries()){
    for(const k of ['east','north','height','heading','pitch','fov'])assert.equal(picture[k],walk.frames[i][k]);
    assert.equal(picture.fov,settings.lens);
  }
  for(const word of [p,place.id,a.id,b.id,walk.id,'Ground hall','Upper gallery','Private floor details','private-wall'])
    assert.ok(!JSON.stringify(style).includes(word));
  assert.throws(()=>renderLocation(walk,'voice'));
  style.images[1].heading++;
  assert.throws(()=>attest(style));
  const path='/studio/projects/'+p+'/places/floors/'+place.id+'/direct/'+walk.id;
  const fields={confirm:'yes',sound:'silent'};
  assert.equal((await send(path+'/movie',fields)).status,409);
  assert.equal((await send(path+'/movie',{...fields,sound:'voice'})).status,400);
  assert.equal((await send(path+'/movie',{...fields,confirm:'no'})).status,400);
  assert.equal((await send(path+'/movie',fields,false)).status,401);
  assert.equal((await send(path.replace(p,other)+'/progress')).status,404);
  assert.equal(await (await send(path+'/progress')).json(),null);
  assert.throws(()=>store.locationFilms.keep(p,walk,'silent',
    {filename:'walkthrough.mp4',kind:'video',preview:'video/mp4',size:1},{},attest(mute)));
  assert.equal(store.locationFilms.list(p,walk).length,0);
});

test('print the saved route on a phone, mark a frame, return to its lens and relocate the Library',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:120000},async t=>{
  const {chromium}=await import('playwright-core');
  const {createFilmPrinter}=await import('../src/film-print/printer.mjs');
  const {createLibraryFiles}=await import('../src/library-files.mjs');
  const {createWebBuilds}=await import('../src/web-build.mjs');
  const {createHash}=await import('node:crypto');
  const home=await mkdtemp(join(tmpdir(),'gb-route-film-'));
  const dir=join(home,'source'),archive=join(home,'copy'),out=join(home,'back');
  await mkdir(dir);
  const database=join(dir,'studio.sqlite');
  const close=[];
  t.after(async()=>{
    for(const dispose of close.splice(0).reverse())await dispose();
    await rm(home,{recursive:true,force:true,maxRetries:3});
  });
  const earlier=openStudio(database);
  const p=earlier.createProject({title:'Gallery',media:'film',creator:'Crew',description:'The journey'});
  const place=earlier.connectedPlaces.save(p,assemble(earlier,p).save);
  const key=earlier.locationWalks.save(p,place.id,JSON.stringify({...settings,input:walkInput(35)}));
  earlier.close();
  const old=new DatabaseSync(database);
  try{old.exec('DROP TABLE location_film; PRAGMA user_version=272;')}finally{old.close()}
  const filmPrinter=createFilmPrinter({enabled:true,browser:chrome,scratchRoot:join(home,'renders')});
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'games')});
  const {createReviewMedia}=await import('../src/review-media.mjs');
  const {specialistConsultant}=await import('../src/specialist-roster.mjs');
  const {studioLead}=await import('../src/lead-review.mjs');
  const reviewMedia=createReviewMedia({storageDirectory:join(dir,'review-media')});
  const runner={validateTask(){},listAgents:async()=>[studioLead,specialistConsultant]};
  const {origin,store,send,other,accessKey}=await studio({after:f=>close.push(f)},
    {filmPrinter,libraryFiles,webBuilds,reviewMedia,runner},database);
  store.missions.saveScope(p,{workspace:home,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id,studioLead.id]});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  close.push(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:792},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const base='/studio/projects/'+p,path=base+'/places/floors/'+place.id+'/direct/'+key;
  const walk=store.locationWalks.open(p,place.id,key);
  await page.goto(origin+path);
  const render=page.locator('[data-render]'),confirm=render.locator('[name=confirm]');
  const title=page.locator('[data-walk-game] [name=title]');
  await title.fill('An unsent title');
  await confirm.check();await render.locator('select').selectOption('steps');
  assert.ok(!await confirm.isChecked());
  await confirm.check();await render.locator('button').tap();
  const movie=page.locator('#movie-steps');
  await movie.waitFor({timeout:70000});
  assert.equal(await title.inputValue(),'An unsent title');
  const films=store.locationFilms;
  const [saved]=films.list(p,walk);
  assert.equal(films.byPin(other,saved.pin.id),null);
  assert.equal(saved.report.frames,36);assert.equal(saved.report.fps,24);
  assert.equal(saved.sound,'steps');assert.equal(saved.pinned,true);
  await libraryFiles.verify(saved.pin);
  const mp4=await send(await movie.locator('a[download],a[href$="/download"]').getAttribute('href'));
  assert.equal(mp4.status,200);
  assert.equal(createHash('sha256').update(Buffer.from(await mp4.arrayBuffer())).digest('hex'),saved.pin.sha256);
  assert.equal((await send(path+'/movie',{confirm:'yes',sound:'steps'})).headers.get('location'),path+'#movie-steps');
  assert.equal(films.list(p,walk).length,1);
  const notes=movie.locator('[data-annotate]'),video=movie.locator('video');
  // A decoder can truncate the 20/24 boundary to integer microseconds.
  await video.evaluate(v=>{v.currentTime=.833333;});
  await page.waitForFunction(()=>document.querySelector('[data-where]').textContent.includes('21 of 36'));
  assert.equal(await notes.getAttribute('href'),base+'/content/frame-notes/'+saved.pin.id+'#frame-20');
  await movie.locator('[data-view]').tap();
  await page.waitForFunction(()=>document.querySelector('#clock').textContent.startsWith('Frame 21 '));
  await notes.tap();
  await page.waitForURL(origin+base+'/content/frame-notes/'+saved.pin.id+'#frame-20');
  await page.locator('[data-return]').waitFor();
  assert.equal(await page.locator('[data-seek]').inputValue(),'20');
  await page.locator('[data-next]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-return]').href.endsWith('view-steps-21'));
  await page.locator('[data-return]').tap();
  await page.waitForURL(origin+path+'#view-steps-21');
  await page.waitForFunction(()=>document.querySelector('#clock').textContent.startsWith('Frame 22 '));
  const box=await page.locator('#stage').boundingBox();
  near(box.width/box.height,16/9);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  store.library.unpin(p,saved.pin.id);
  await send(path+'/movie',{confirm:'yes',sound:'steps'});
  assert.equal(films.list(p,walk)[0].pinned,false);
  await page.reload();
  await movie.getByRole('button',{name:'Pin this version again'}).tap();
  await notes.waitFor();
  assert.deepEqual(films.list(p,walk),[saved]);
  await movie.locator('[data-open-screen]').tap();
  const screen=page.locator('[data-pin-review]'),prompt='When does the window appear? <door>';
  await screen.locator('[name=label]').fill('Window light');
  await screen.locator('[name=focus]').fill(prompt);
  await screen.locator('[name=confirm]').check();
  await screen.locator('button').tap();
  await page.waitForURL(origin+base+'/canvas?revision=*');
  const screening=store.pinReviews.find(p,saved.pin.id);
  assert.equal(new URL(page.url()).searchParams.get('revision'),screening.id);
  assert.equal(screening.media.sha256,saved.pin.sha256);
  assert.equal(await page.locator('[data-screening-question]').textContent(),prompt);
  await page.locator('video.review-video').evaluate(v=>{v.currentTime=.875;});
  await page.waitForFunction(()=>document.querySelector('[data-screening-notes]').href.endsWith('#frame-21'));
  const crew=page.locator('[data-crew-review]');
  await crew.locator('summary').tap();
  const field=crew.locator('[name=question]');
  await field.fill('My draft.');
  await crew.locator('[data-question-from-pin]').tap();
  assert.equal(await field.inputValue(),'My draft.\n'+prompt);
  assert.ok(await crew.locator('[data-question-from-pin]').isDisabled());
  assert.equal(store.missions.list(p).length,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  for(const dispose of close.splice(0).reverse())await dispose();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,out);
  const restored=openStudio(join(out,'studio.sqlite'));
  try{
    const take=restored.locationWalks.open(p,place.id,key);
    assert.deepEqual(restored.locationFilms.list(p,take),[saved]);
    await createLibraryFiles({storageDirectory:join(out,'library')}).verify(saved.pin);
    assert.equal(restored.frameNotes.open(p,saved.pin.id).clock.frames,36);
    const media=restored.pinReviews.find(p,saved.pin.id);
    assert.deepEqual(media,screening);
    await createReviewMedia({storageDirectory:join(out,'review-media')}).verify(media.media);
  }finally{restored.close()}
  const db=new DatabaseSync(join(out,'studio.sqlite'));
  try{db.exec("UPDATE location_film SET sound='silent'")}finally{db.close()}
  const tampered=openStudio(join(out,'studio.sqlite'));
  try{assert.throws(()=>tampered.locationFilms.list(p,walk),/backup/)}finally{tampered.close()}
});

test('concurrent game requests keep one verified revision and discard the extra build',{timeout:20000},async t=>{
  const {createWebBuilds}=await import('../src/web-build.mjs');
  const {readdir}=await import('node:fs/promises');
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-route-race-'));
  t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
  const builds=createWebBuilds({storageDirectory});
  const firstCopy=Promise.withResolvers(),together=Promise.withResolvers();
  let count=0;
  const {store,p,send}=await studio(t,{webBuilds:{...builds,assemble(entries,save){
    return builds.assemble(entries,async build=>{
      if(++count===1)firstCopy.resolve();else together.resolve();
      await together.promise;
      return save(build);
    });
  }}});
  const place=store.connectedPlaces.save(p,assemble(store,p).save);
  const key=store.locationWalks.save(p,place.id,JSON.stringify({...settings,input:walkInput(60)}));
  const path='/studio/projects/'+p+'/places/floors/'+place.id+'/direct/'+key+'/game';
  const post=()=>send(path,{confirm:'yes',title:'Go',goal:'Find it',label:'Double tap'});
  const first=post();
  // Compilation has a separate single-worker guard. Overlap just the two commits.
  await firstCopy.promise;
  const second=post().finally(together.resolve);
  const results=await Promise.all([first,second]);
  assert.equal(count,2);
  const games=store.locationWalks.games(p,key);
  assert.equal(games.length,1);
  for(const reply of results)assert.equal(reply.headers.get('location'),'/studio/projects/'+p+'/canvas?revision='+games[0].id);
  assert.deepEqual(await readdir(storageDirectory),[store.revisionWebBuild(p,games[0].id).build.id]);
});

test('record a flight on a phone, save a Canvas game and recover the last view in the offline player',{skip:!chrome},async t=>{
  const {createWebBuilds}=await import('../src/web-build.mjs');
  const {pathToFileURL}=await import('node:url');
  const {writeFile}=await import('node:fs/promises');
  const {chromium}=await import('playwright-core');
  const tmp=await mkdtemp(join(tmpdir(),'gb-direct-trip-'));
  const gameFile=join(tmp,'game.html'),webBuilds=createWebBuilds({storageDirectory:join(tmp,'games')});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(async()=>{await browser.close();await rm(tmp,{recursive:true,force:true,maxRetries:3})});
  const {origin,store,send,accessKey}=await studio(t,{webBuilds});
  const p=store.createProject({title:'Private project',creator:'Owner',media:'game',description:'Private story'});
  const {save,a,b}=assemble(store,p);
  const place=store.connectedPlaces.save(p,save);
  const base='/studio/projects/'+p,path=base+'/places/floors/'+place.id;
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[],net=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(origin)&&!r.url().startsWith('file:'))net.push(r.url())});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+path);
  const el=k=>page.locator('#'+k);
  await page.locator('[data-direct]').tap();
  await page.waitForURL(origin+path+'/direct');
  await page.waitForFunction(()=>document.querySelector('#clock').textContent.includes('Frame'));
  assert.ok(await el('pad').isHidden());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('record').tap();
  await page.keyboard.down('w');
  try{await page.waitForFunction(()=>document.querySelector('#at').textContent.includes('Floor 2'))}
  finally{await page.keyboard.up('w')}
  await el('cut').tap();
  assert.ok(await el('pad').isHidden());
  await el('lens').selectOption('65');
  await el('keep').locator('button').tap();
  await page.waitForURL(origin+path+'/direct/*');
  const [record]=store.locationWalks.list(p,place.id);
  const walk=store.locationWalks.open(p,place.id,record.id);
  assert.equal(walk.frames.at(-1).level,1);
  assert.equal(walk.fields.lens,65);
  assert.ok(walk.fields.input.length>30);
  await el('scrub').fill('12');
  await page.waitForFunction(()=>document.querySelector('#clock').textContent.startsWith('Frame 13 '));
  const game=page.locator('[data-walk-game] form');
  const post=path+'/direct/'+record.id+'/game';
  const fields={title:'House <b>& lantern',goal:'Find the window.',label:'Private attempt',confirm:'yes'};
  for(const [name,value] of Object.entries(fields)){
    if(name==='confirm')continue;
    await game.locator('[name='+name+']').fill(value);
  }
  assert.equal((await send(post,{...fields,confirm:'no'})).status,400);
  await game.locator('[name=confirm]').check();
  await game.locator('button').tap();
  await page.waitForURL(origin+base+'/canvas?revision=*');
  const revision=new URL(page.url()).searchParams.get('revision');
  const revisionPath=base+'/revisions/'+revision;
  assert.deepEqual(store.missions.revisionCrew.resolve(p,revision,'web').roles,
    ['blender-camera-and-shots-specialist','controls-designer','playability-specialist']);
  const [saved]=store.locationWalks.games(p,record.id);
  assert.equal(saved.id,revision);
  assert.equal((await send(post,fields)).headers.get('location'),base+'/canvas?revision='+revision);
  assert.equal((await send(post,{...fields,title:'Changed'})).status,409);
  assert.equal(store.locationWalks.games(p,record.id).length,1);
  const play=await send(revisionPath+'/play-copy/download',{format:'zip'});
  assert.equal(play.status,200);
  await play.arrayBuffer();
  const res=await send(revisionPath+'/play/export?format=html');
  assert.equal(res.status,200);
  const html=await res.text();
  const payload=JSON.parse(Buffer.from(html.match(/id="file:route.json">([^<]+)/u)[1],'base64'));
  for(const word of [p,revision,a.id,b.id,record.id,accessKey,'Private project','Upper gallery','Private attempt','Private floor details'])
    assert.ok(!html.includes(word)&&!JSON.stringify(payload).includes(word));
  assert.equal(payload.title,fields.title);
  await writeFile(gameFile,html);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(gameFile).href);
  assert.equal(await el('title').textContent(),fields.title);
  assert.equal(await el('title').locator('b').count(),0);
  await el('demo').tap();
  await el('take').tap();
  await el('menu').tap();await el('resume').tap();
  await el('menu').tap();await el('startRun').tap();
  try{
    await page.keyboard.down('w');
    await page.waitForFunction(()=>!document.querySelector('#capture').hidden||document.querySelector('#face').textContent==='Match angle');
  }finally{await page.keyboard.up('w')}
  if(await el('capture').isHidden())await el('face').tap();
  await el('capture').tap();
  assert.match(await el('intro').textContent(),/View matched/u);
  await el('startRun').tap();
  assert.equal(await page.locator('body').getAttribute('data-mode'),'play');
  assert.deepEqual(errors,[]);
  assert.deepEqual(net,[]);
});
