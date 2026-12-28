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
import {initial as platformer} from '../src/levels/track.mjs';
import {initial,layout,pack,unpack,options,blank,cell,center,readLevel,mark,problem} from '../src/patrol/track.mjs';
import {crossing,replay} from '../src/patrol/crossing.mjs';
import {begin,sees,step} from '../src/patrol/physics.mjs';
import {earlierPatrol,patrolShapes} from '../src/patrol/roles.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {workflows} from '../src/workspace/workflows.mjs';


const flat=overrides=>({...initial,guards:'One',route:'Empty',paint:blank(),...overrides});
const walk=(r,count,input)=>{for(let i=0;i<count;i++)step(r,input);};

test('every patrol starts out of sight and can reach all mandatory locations',()=>{
  for(const route of options.route[1]){
    const data=readLevel({...initial,route}),w=layout(data),r=begin(data,w);
    assert.equal(w.map.flat().length,24*14);
    assert.equal(problem(w),'');
    assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(data))),data.title),data);
    assert.ok(!JSON.stringify(pack(data)).includes(data.title));
    walk(r,1200);
    assert.equal(r.peak,0);
    assert.equal(r.retries,0);
  }
  for(const [id,job] of Object.entries(earlierPatrol)){
    assert.match(expectedShape('stealth',id,job),/^craft-/);
    const row=workflows.get('stealth').jobs.find(([key])=>id===key);
    assert.equal(expectedShape('stealth',id,row[1]),patrolShapes[id]);
  }
  const d=flat();
  mark(d,12,7,'C');assert.equal(d.guards,'Two');
  mark(d,3,7,'C');assert.equal(d.a,cell(12,7));
  for(let i=0;i<14;i++)mark(d,8,i,'#');
  assert.match(problem(layout(d)),/C and D/);
  mark(d,8,5,'.');assert.equal(problem(layout(d)),'');
  for(const bad of [{genre:'scroll'},{a:d.b},{pace:'1'},{signal:'No'},{extra:true},{paint:['#']},{title:'\n'}])
    assert.throws(()=>readLevel({...d,...bad}));
});

test('a quiet route is a replayable crossing, a partial attempt never proves impossibility',()=>{
  const solve=(d,limit)=>{
    const moves=crossing(d,limit);
    let output;
    do{output=moves.next();}while(!output.done);
    return output.value;
  };
  for(const route of options.route[1]){
    const data={...initial,route},result=solve(data);
    assert.ok(result.ok);
    const r=replay(data,result.controls);
    assert.equal(r.tick,result.controls.length);
    assert.equal(r.won,true);
    assert.deepEqual([r.alerts,r.heard,r.exposed,r.retries],[0,0,0,0]);
    assert.equal(result.route.filter(tile=>tile.picked).length,r.world.total);
    assert.equal(result.route.at(-1).tick,r.tick);
  }
  const prefix=solve(initial,8);
  assert.equal(prefix.ok,false);
  assert.ok(prefix.controls.length);
  assert.equal(replay(initial,prefix.controls).won,false);
});

test('sight, occlusion, cover, noise, full alert and return to patrol use the visible rules',()=>{
  const d=flat({a:cell(1,4),b:cell(14,4),start:cell(5,4)});
  const w=layout(d),r=begin(d,w);
  assert.ok(sees(w,r.guards[0],r,d));
  assert.ok(!sees(w,r.guards[0],center(cell(1,7)),d));
  walk(r,59);assert.equal(r.heat,'Suspicious');
  step(r);assert.equal(r.heat,'Alert');
  assert.equal(r.alerts,1);
  walk(r,43);assert.equal(r.retries,1);
  mark(d,3,4,'#');
  assert.equal(sees(layout(d),{...center(d.a),face:0},center(d.start),d),false);
  mark(d,3,4,'.');mark(d,6,4,'~');
  const hide=begin(d,layout(d));
  walk(hide,22,{axis:1,quiet:true});
  assert.ok(hide.hidden);
  assert.equal(hide.heat,'Searching');
  const sound=flat({a:cell(5,5),b:cell(14,5),start:cell(2,5),memory:2});
  const quiet=begin(sound,layout(sound));
  step(quiet,{axis:1,quiet:true});
  assert.equal(quiet.heat,'Clear');
  step(quiet,{axis:1});
  assert.equal(quiet.heat,'Searching');
  assert.equal(quiet.heard,1);
  const lure=begin(sound,layout(sound));
  step(lure,{press:true,target:cell(6,1)});
  assert.equal(lure.heat,'Searching');
  assert.equal(lure.guards[0].goal,cell(6,1));
  step(lure,{press:true,target:cell(4,7)});
  assert.equal(lure.guards[0].goal,cell(6,1));
  walk(lure,160);
  assert.equal(lure.heat,'Clear');
  assert.equal(lure.guards[0].mode,'Patrol');
});

test('a checkpoint restores banked keys and the exit waits for the complete set',()=>{
  const data=flat({a:cell(6,12),b:cell(19,12),gate:cell(1,11)});
  mark(data,2,12,'*');mark(data,3,12,'F');mark(data,5,12,'*');
  const w=layout(data),r=begin(data,w);
  walk(r,14,{vertical:-1});
  assert.equal(r.won,false);
  walk(r,14,{vertical:1});
  walk(r,48,{axis:1});
  assert.equal(r.keys.size,2);
  assert.equal(r.flag,cell(3,12));
  Object.assign(r,{x:r.guards[0].x,y:r.guards[0].y});
  step(r);
  assert.equal(r.retries,1);
  assert.deepEqual([...r.keys],[cell(2,12)]);
  assert.equal(r.x,3.5);
  walk(r,26,{axis:1,quiet:false});
  walk(r,50,{axis:-1,quiet:false});
  walk(r,14,{vertical:-1});
  assert.equal(r.won,true);
});

test('level versions preserve the genre across save, copy and review',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const p=s.createProject({title:'Private',creator:'Creator',description:'Internal',media:'game'});
  const body={id:randomUUID(),data:initial,previous:null,workflow:null,copied:null,sources:[]};
  const saved=s.levels.save(p,body);
  assert.equal(s.levels.view(p,saved.id,null).data.genre,'stealth');
  assert.equal(s.levels.page(p).rows[0].genre,'stealth');
  for(const link of ['previous','copied'])
    assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),data:platformer,[link]:saved.id}),{status:400});
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a touch creator edits a patrol, watches it, takes control and ships the same private game to Canvas and offline',
  {skip:!browser,timeout:40000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-patrol-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:4}));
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
  assert.equal((await page.request.get(path+'?genre=stealth&from='+randomUUID())).status(),400);
  await page.goto(path);
  await page.getByRole('link',{name:'New stealth level'}).tap();
  await at('noise').check();
  await at('test').tap();
  await at('show').waitFor();
  assert.match(await at('progress').textContent(),/Unseen.*4 of 4 keys/);
  await at('path').uncheck();
  await at('show').tap();
  await at('seek').fill(await at('seek').getAttribute('max'));
  assert.equal(await at('signal').textContent(),'Escaped');
  await at('seek').fill('240');
  await at('take').tap();
  await at('back').tap();
  await at('noise').uncheck();
  await at('brush="~"').tap();await at('screen').tap({position:{x:89,y:64}});
  assert.equal(await at('finding').isHidden(),true);
  await at('undo').tap();await at('redo').tap();
  await at('tab="route"').tap();
  await at('setting="theme"').selectOption('Orchid');
  await at('setting="guards"').selectOption('One');
  await at('tab="motion"').tap();
  await at('setting="signal"').selectOption('Knock');
  await at('name').fill('Private level by the docks');
  await at('watch').tap();
  await at('seek').fill('84');
  assert.match(await at('tick').textContent(),/Tick 84 /);
  assert.equal(await at('signal').textContent(),'Paused · Unseen');
  await at('take').tap();
  await at('sound').tap();
  assert.equal(await at('sound').getAttribute('aria-pressed'),'true');
  await at('screen').tap({position:{x:110,y:124}});
  await page.waitForFunction(()=>document.querySelector('[data-lv-pad="decoy"]').textContent.startsWith('Wait'));
  await at('back').tap();
  await at('save').tap();
  await at('html').waitFor();
  const url=page.url(),take=s.levels.open(p,url.split('/').at(-1));
  assert.equal(take.data.theme,'Orchid');
  assert.equal(take.data.signal,'Knock');
  assert.equal(take.data.guards,'One');
  assert.ok(take.data.paint.some(row=>row.includes('~')));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const local=join(tmp,'night.html');
  const [file]=await Promise.all([page.waitForEvent('download'),at('html').tap()]);
  await file.saveAs(local);
  const source=await readFile(local,'utf8');
  for(const text of [p,key,take.id,take.data.title,'/studio/projects/'])assert.ok(!source.includes(text));
  await page.goto(pathToFileURL(local).href);
  await page.context().setOffline(true);
  await page.reload();
  await at('pause').waitFor();
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.querySelector('[data-lv-signal]').textContent.includes('ecoy'));
  await at('pause').tap();
  assert.match(await at('signal').textContent(),/^Paused/);
  await page.context().setOffline(false);
  await page.goto(url);
  await at('build').locator('button').tap();
  await at('canvas').waitFor();
  const rid=s.levels.built(p,take.id);
  assert.ok(rid);
  assert.throws(()=>s.publish(p,rid),/acceptance/);
  const {build}=s.revisionWebBuild(p,rid);
  assert.equal(await readFile(join(storageDirectory,build.id,'index.html'),'utf8'),source);
  await at('canvas').tap();
  const player=page.frameLocator('iframe.web-player');
  await player.locator('[data-lv-pause]').click();
  assert.match(await player.locator('[data-lv-signal]').textContent(),/^Paused/);
  assert.deepEqual(errors,[]);
});
