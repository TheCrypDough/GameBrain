import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {initial as patrol} from '../src/patrol/track.mjs';
import {initial,pack,unpack,cell,blank,layout,mark,options,problem,readLevel} from '../src/range/track.mjs';
import {aim,begin,step} from '../src/range/physics.mjs';
import {rehearsal} from '../src/range/guide.mjs';
import {earlierRange,rangeShapes} from '../src/range/roles.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';

test('the beacon course carries geometry and controls without creator or workflow data',()=>{
  const d={...initial,title:'Private test course',paint:blank()};
  mark(d,2,7,'G');
  assert.equal(d.start,initial.gate);
  const local=pack(d);
  assert.deepEqual(unpack(local,d.title),d);
  assert.equal(JSON.stringify(local).includes(d.title),false);
  assert.throws(()=>unpack({...local,format:'gamebrain.patrol'},d.title));
  for(const bad of [{extra:1},{turn:'14'},{fov:360},{feedback:'Unknown'},{start:d.gate},{title:'\n'},{paint:['*']}])
    assert.throws(()=>readLevel({...d,...bad}));
  for(const [role,job] of Object.entries(earlierRange)){
    assert.match(expectedShape('shooter',role,job),/^craft-/);
    const current=workflows.get('shooter').jobs.find(([key])=>key===role)[1];
    assert.equal(expectedShape('shooter',role,current),rangeShapes[role]);
  }
});

test('two levels of cover distinguish sight from collision, and each pulse takes time to recharge',()=>{
  const data={...initial,route:'Empty',motion:'Still',paint:blank()};
  assert.match(problem(layout(data)),/Add a Beacon/);
  mark(data,5,7,'*');mark(data,7,7,'*');mark(data,4,7,'#');
  const w=layout(data),hidden=begin(data,w);
  assert.equal(aim(hidden),null);
  step(hidden,{fire:true});
  assert.equal(hidden.shots,1);assert.equal(hidden.lit.size,0);
  mark(data,4,7,'=');
  const r=begin(data,layout(data));
  assert.equal(aim(r),cell(5,7));
  step(r,{fire:true});assert.equal(r.lit.size,1);
  assert.equal(aim(r),cell(7,7));
  for(let i=0;i<23;i++)step(r,{fire:true});
  assert.equal(r.shots,1);
  step(r,{fire:true});assert.equal(r.lit.size,2);
  for(let i=0;i<100;i++)step(r,{forward:1});
  assert.ok(r.x<4&&r.x>3.7);
  for(let y=0;y<14;y++)mark(data,4,y,'=');
  assert.match(problem(layout(data)),/route from Start/);
});

test('the practice recording is reproducible in all layouts and motion modes',()=>{
  for(const route of options.route[1].slice(0,3))for(const motion of options.motion[1]){
    const d={...initial,route,motion,pace:3,comfort:'Bob'};
    const w=layout(d),tour=rehearsal(d,w);
    assert.equal(problem(w),'');
    let result;
    do{result=tour.next();}while(!result.done);
    assert.equal(result.value.ok,true);
    const r=begin(d,w);
    for(const input of result.value.controls)step(r,input);
    assert.ok(r.won);
    assert.equal(r.lit.size,w.total);
    assert.equal(r.tick,result.value.controls.length);
    assert.ok(r.tick<7200);
  }
});

test('a first-person version cannot replace a patrol or copy a different genre',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const p=s.createProject({title:'Level',creator:'Studio',media:'game',description:'Test room'});
  const body={id:randomUUID(),workflow:null,previous:null,copied:null,sources:[],data:initial};
  const a=s.levels.save(p,body);
  assert.equal(a.genre,'shooter');
  for(const link of ['copied','previous']){
    assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),[link]:a.id,data:patrol}),{status:400});
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a first-person creator can rehearse a course, remap input, take over, play offline and review on Canvas',
  {skip:!browser,timeout:70000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-beacons-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(tmp,'web-builds'),webBuilds=createWebBuilds({storageDirectory});
  const s=openStudio(':memory:'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,webBuilds,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const create=()=>s.createProject({title:'Private game',creator:'Studio',description:'Internal request',media:'game'});
  const p=create();
  const path=origin+'/studio/projects/'+p+'/levels';
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({acceptDownloads:true,hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(17000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  const at=k=>page.locator('[data-lv-'+k+']');
  const rg=k=>page.locator('[data-rg-'+k+']');
  await page.goto(path);
  await page.getByRole('link',{name:'New first-person level'}).tap();
  await at('tab="motion"').tap();await at('setting="motion"').selectOption('Still');
  await at('name').fill('Private course with a name');
  await at('test').tap();
  await at('show').waitFor();
  assert.match(await at('progress').textContent(),/9 of 9 lit/);
  await at('show').tap();
  await at('seek').fill(await at('seek').getAttribute('max'));
  assert.equal(await at('signal').textContent(),'Course complete');
  await at('seek').fill('0');await at('take').tap();
  await rg('options').locator('summary').tap();
  await rg('bindings').getByText('Pulse · Space').tap();
  await page.keyboard.press('k');
  assert.match(await rg('note').textContent(),/updated/);
  await rg('invert').check();await rg('left').check();
  await rg('steady').check();
  await page.setViewportSize({width:320,height:812});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await at('pause').tap();await page.keyboard.press('k');
  await page.waitForFunction(()=>document.querySelector('[data-lv-stats]').textContent.startsWith('1 / 9'));
  await at('back').tap();await at('save').tap();
  await at('html').waitFor();
  const saved=page.url(),take=s.levels.open(p,saved.split('/').at(-1));
  assert.equal(take.data.motion,'Still');
  const file=join(tmp,'beacons.html');
  const [download]=await Promise.all([page.waitForEvent('download'),at('html').tap()]);
  await download.saveAs(file);
  const source=await readFile(file,'utf8');
  for(const text of [take.id,p,key,take.data.title,'/studio/projects/'])assert.ok(!source.includes(text));
  await page.goto(pathToFileURL(file).href);
  await page.context().setOffline(true);
  await page.reload();
  await rg('pulse').tap();
  await page.waitForFunction(()=>document.querySelector('[data-lv-stats]').textContent.startsWith('1 / 9'));
  await at('pause').tap();
  await page.context().setOffline(false);
  await page.goto(saved);
  await at('build').locator('button').tap();await at('canvas').waitFor();
  const rid=s.levels.built(p,take.id);
  const {build}=s.revisionWebBuild(p,rid);
  assert.equal(await readFile(join(storageDirectory,build.id,'index.html'),'utf8'),source);
  assert.throws(()=>s.publish(p,rid),/acceptance/);
  await at('canvas').tap();
  const player=page.frameLocator('iframe.web-player');
  await player.locator('[data-lv-pause]').click();
  assert.equal(await player.locator('[data-lv-signal]').textContent(),'Paused');
  await page.close();
  assert.deepEqual(errors,[]);
});
