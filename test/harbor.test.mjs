import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {starters,blueprint,initial,travel,advance,replay,explain,can,actions,sites} from '../src/harbor/rules.mjs';
import {createHelms} from '../src/harbor/helms.mjs';

const status=code=>err=>err.status===code;
const makeProject=store=>store.createProject({title:'Harbor',media:'game',creator:'Studio',description:'A harbor at dusk.'});
const design=(custom={})=>({id:randomUUID(),parent:null,config:{...starters[1],...custom}});
const makeRun=(store,project,config={})=>{
  const build=store.harbor.save(project,design(config)),round=store.harbor.launch(project,build.id,randomUUID());
  return {build,round};
};
const send=(harbor,p,r,helm,action,turn)=>harbor.act(p,r,{id:randomUUID(),helm,action,expect:turn});
const route=['west','light','east','light','dome','recover','haven'];

test('each tide is playable. The chart stays submerged until both lights are on. The tide settles exactly on return',()=>{
  for(const preset of starters){
    const config=blueprint(preset);
    let state=initial(config);
    assert.equal(can(state,0,'dome'),false);
    assert.equal(can(state,0,'recover'),false);
    assert.equal(can(state,1,'light'),false);
    assert.equal(can(state,0,'haven'),false);
    assert.match(explain(state,0),/light|beacon/i);
    assert.equal(sites(config).length,4);
    assert.ok(travel(config,0,1)>0);
    for(const a of route){
      assert.ok(actions(state,0).includes(a));
      const snapshot=structuredClone(state);
      const changed=advance(state,0,a);
      assert.ok(changed);
      assert.deepEqual(state,snapshot);
      state=changed;
    }
    assert.equal(state.status,'home');
    assert.equal(state.remaining,config.tide-7);
    assert.deepEqual(state.beacons,[0,0]);
    assert.deepEqual(actions(state,1),[]);
    assert.equal(advance(state,0,'flare'),null);
  }
  const config=blueprint({...starters[1],tide:7});
  const failed=replay(config,['west','east','west','east','west','east','west'].map(action=>({helm:1,action})));
  assert.equal(failed.status,'flooded');
  assert.equal(failed.remaining,0);
  assert.equal(advance(failed,1,'light'),null);
  assert.throws(()=>replay(config,[{helm:1,action:'light'}]));
});
test('two crews can split the map. A flare is free once per boat. Pass the recovered chart at a shared site',()=>{
  const config=blueprint(starters[0]);
  const events=[[0,'west'],[1,'east'],[0,'light'],[1,'light'],[1,'flare'],[0,'dome'],[1,'dome'],[1,'recover'],[1,'pass'],[0,'haven']]
    .map(([helm,action])=>({helm,action}));
  const revealed=replay(config,events.slice(0,5));
  assert.deepEqual(revealed.beacons,[0,1]);
  assert.equal(can(revealed,1,'flare'),false);
  assert.equal(can(revealed,0,'flare'),true);
  assert.equal(revealed.remaining,config.tide-4);
  assert.equal(can(revealed,0,'pass'),false);
  const won=replay(config,events);
  assert.equal(won.status,'home');
  assert.equal(won.cargo,0);
  assert.equal(won.remaining,config.tide-8);
  const snapshot=structuredClone(won);
  won.beacons[0]=1;
  assert.deepEqual(replay(config,events),snapshot);
});

test('creator can vary map, light and tide while keeping the rule set bounded and repeatable',()=>{
  const config=blueprint(starters[1]);
  assert.ok(Object.isFrozen(starters));
  for(const x of [{tide:'12'},{tide:6},{tide:300},{tide:8.1},{tide:NaN},{seed:-4},{seed:null},
    {light:'constructor'},{title:' '},{west:' '},{east:config.west},{foo:0},{title:'x'.repeat(121)}]){
    assert.throws(()=>blueprint({...config,...x}));
  }
  const twin=blueprint({...config,seed:config.seed+159});
  assert.notDeepEqual(sites(config),sites(twin));
  for(let seed=1;seed<=500;seed++){
    const next=blueprint({...config,seed});
    for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)assert.ok(travel(next,i,j)>5);
  }
});

test('same command retries without double-spending, collisions are rejected, runs replay after reopen and tests cannot cross projects',t=>{
  const root=mkdtempSync(join(tmpdir(),'gb-tide-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const path=join(root,'studio.sqlite');
  const old=openStudio(path),project=makeProject(old),other=makeProject(old);
  old.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE harbor_build; DROP TABLE harbor_round; DROP TABLE harbor_world; PRAGMA user_version=118;');
  db.close();
  const store=openStudio(path),game=store.harbor;
  let key,version;
  try{
    const spec=design(),world=game.save(project,spec);
    version=world.id;
    assert.equal(game.save(project,spec).id,version);
    assert.throws(()=>game.save(other,spec),status(409));
    assert.throws(()=>game.save(project,design()),status(409));
    const b=game.save(project,{...design({seed:77}),parent:version});
    assert.equal(b.version,2);
    assert.equal(game.history(project).length,2);
    assert.throws(()=>game.open(other,version),status(404));
    assert.throws(()=>game.launch(other,version,randomUUID()),status(404));
    const seeded=game.launch(project,version,randomUUID());
    key=seeded.id;
    assert.deepEqual(game.launch(project,version,key),seeded);
    assert.throws(()=>game.launch(project,b.id,key),status(409));
    assert.throws(()=>game.round(other,key),status(404));
    assert.throws(()=>send(game,other,key,0,'west',0),status(404));
    const go=(helm,action,expect)=>send(game,project,key,helm,action,expect);
    assert.throws(()=>go(1,'dome',0),status(409));
    assert.throws(()=>go(2,'west',0),status(400));
    assert.throws(()=>go(0,'west','0'),status(400));
    assert.throws(()=>go(1,'toString',0),status(400));
    go(0,'west',0);
    go(1,'west',1);
    const click={id:randomUUID(),action:'light',helm:0,expect:2};
    const a=game.act(project,key,click);
    assert.throws(()=>go(1,'light',2),status(409));
    assert.throws(()=>go(1,'light',3),status(409));
    assert.throws(()=>game.act(project,key,{...click,action:'east'}),status(409));
    go(0,'east',3);
    assert.equal(game.act(project,key,click).events.length,4);
    assert.equal(a.state.remaining,world.config.tide-3);
    assert.equal(game.round(project,key).state.remaining,world.config.tide-4);
    assert.deepEqual(game.round(project,key).state.beacons,[0,null]);
  }finally{store.close()}
  const resumed=openStudio(path);
  try{
    const session=resumed.harbor.round(project,key);
    assert.equal(session.world.id,version);
    assert.equal(session.events.length,4);
    assert.equal(session.state.boats[0],2);
    const steps=['light','dome','recover','haven'];
    steps.forEach((action,i)=>send(resumed.harbor,project,key,0,action,4+i));
    const win=resumed.harbor.round(project,key);
    assert.equal(win.state.status,'home');
    assert.deepEqual(replay(session.world.config,win.events),win.state);
    assert.throws(()=>send(resumed.harbor,project,key,0,'haven',8),status(409));
    assert.equal(resumed.harbor.rounds(project,version)[0].status,'home');
    assert.equal(resumed.projectDetails(project).revisions.length,0);
  }finally{resumed.close()}
  const finalDb=new DatabaseSync(path);
  try{assert.equal(finalDb.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion)}finally{finalDb.close()}
});

test('helm leases are tied to session and round. A stale disconnect never releases a different player',()=>{
  let at=1000;
  const leases=createHelms(()=>at);
  const id=randomUUID(),a=randomUUID(),b=randomUUID(),token=leases.take(id,0,a);
  assert.ok(leases.check(id,0,a,token));
  assert.throws(()=>leases.take(id,0,b),status(409));
  assert.throws(()=>leases.check(id,0,b,token),status(409));
  assert.throws(()=>leases.check(id,1,a,token),status(409));
  assert.throws(()=>leases.check(randomUUID(),0,a,token),status(409));
  const t2=leases.take(id,1,b);
  assert.deepEqual(leases.occupied(id),[true,true]);
  assert.equal(leases.release(id,0,a,token),true);
  assert.deepEqual(leases.occupied(id),[false,true]);
  const t3=leases.take(id,0,b);
  assert.equal(leases.release(id,0,a,token),false);
  assert.ok(leases.check(id,0,b,t3));
  at+=30000;
  assert.deepEqual(leases.occupied(id),[false,false]);
  assert.throws(()=>leases.check(id,1,b,t2),status(409));
});

import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {chromium} from 'playwright-core';

async function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'gb-skippers-')),key=randomUUID();
  const store=openStudio(':memory:'),project=makeProject(store),other=makeProject(store);
  const webBuilds=createWebBuilds({storageDirectory:join(root,'web')});
  const server=createStudioServer({accessKey:key,store,webBuilds,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+project,home=base+'/harbor';
  const foreign='/studio/projects/'+other+'/harbor';
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();await done;
    store.close();rmSync(root,{recursive:true,force:true});
  });
  async function login(){
    let cookie='';
    const send=(path,fields,from=origin)=>fetch(origin+path,{headers:{origin:from,cookie},redirect:'manual',
      ...(fields?{method:'POST',body:new URLSearchParams(fields)}:{})});
    cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
    return send;
  }
  return {store,project,key,webBuilds,login,origin,base,home,foreign};
}
test('two signed-in clients compete for one beacon, rejoin at the same state and cannot use a helm from another session',async t=>{
  const {store,project,home,origin,foreign,login}=await fixture(t);
  const a=await login(),b=await login();
  const spec={id:randomUUID(),parent:'',...starters[1]};
  assert.equal((await a(home,spec,'https://outside.invalid')).status,403);
  assert.equal((await a(home,spec)).status,303);
  const url=home+'/'+spec.id,key=randomUUID();
  const run=(await a(url+'/start',{key})).headers.get('location');
  assert.equal(run,home+'/voyage/'+key);
  const live=run+'/live';
  assert.equal((await fetch(origin+run,{redirect:'manual'})).status,303);
  assert.equal((await fetch(origin+live,{method:'POST',body:new URLSearchParams({op:'watch'}),headers:{origin}})).status,401);
  assert.equal((await a(live,{op:'watch',helm:'0'})).status,400);
  assert.equal((await b(live.replace(home,foreign),{op:'watch'})).status,404);
  const take=(send,helm)=>send(live,{op:'take',helm});
  const c1=await (await take(a,0)).json();
  assert.equal((await take(b,0)).status,409);
  const c2=await (await take(b,1)).json();
  const one={helm:0,token:c1.token},two={helm:1,token:c2.token};
  assert.equal((await b(live,{op:'stay',...one})).status,409);
  const play=(send,fields,action,expect)=>send(live,{op:'act',...fields,action,expect,id:randomUUID()});
  assert.equal((await play(a,one,'west',0)).status,200);
  assert.equal((await play(b,two,'west',1)).status,200);
  const both=await Promise.all([play(a,one,'light',2),play(b,two,'light',2)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const now=await (await b(live,{op:'watch'})).json();
  assert.equal(now.events.length,3);
  assert.equal(now.state.remaining,7);
  assert.ok(!JSON.stringify(now).includes(c1.token));
  assert.equal(now.token,undefined);
  assert.equal((await b(live,{op:'leave',...two})).status,200);
  const returned=await (await take(b,1)).json();
  assert.notEqual(returned.token,two.token);
  assert.deepEqual(returned.state,now.state);
  assert.equal((await play(b,two,'east',3)).status,409);
  assert.equal(store.harbor.round(project,key).events.length,3);
  assert.equal(store.missions.list(project,2).length,0);
});

import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('build a standalone game. The HTML carries just this design, one local controller and an offline 3D victory', {skip:!chrome},async t=>{
  const {home,store,project,origin,login,webBuilds}=await fixture(t);
  const {build,round}=makeRun(store,project,{title:'Sun <Harbor> & tides',west:'West “Ember”'});
  send(store.harbor,project,round.id,0,'west',0);
  const a=await login(),url=home+'/'+build.id;
  assert.equal((await a(url+'/build',{solo:'no'})).status,400);
  const result=await a(url+'/build',{solo:'yes'});
  assert.equal(result.status,303);
  const path=result.headers.get('location');
  const key=store.harbor.built(project,build.id);
  assert.ok(path.endsWith('/'+key+'/play'));
  assert.equal((await a(url+'/build',{solo:'yes'})).headers.get('location'),path);
  assert.equal(store.projectDetails(project).revisions.length,1);
  assert.equal(store.revisionWebBuild(project,key).build.provenance.source,'harbor');
  await webBuilds.verify(store.revisionWebBuild(project,key).build);
  const urlForExport=path+'/export?format=html';
  assert.ok((await (await a(url)).text()).includes(urlForExport));
  const response=await a(urlForExport);
  assert.equal(response.status,200);
  const file=await response.text();
  assert.ok(file.length>100000&&!file.includes(origin)&&!file.includes(round.id)&&!file.includes(build.id));
  const dir=mkdtempSync(join(tmpdir(),'gb-voyage-offline-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const exported=join(dir,'voyage.html');
  writeFileSync(exported,file);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({offline:true,viewport:{width:360,height:800}});
  const ui=await ctx.newPage(),one=s=>ui.locator(s),issues=[];
  ui.setDefaultTimeout(8000);
  ui.on('pageerror',err=>issues.push(err.message));
  ui.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('Network request')});
  await ui.goto(pathToFileURL(exported).href);
  await one('[data-action="west"]').waitFor();
  assert.equal(await one('h1').innerText(),build.config.title);
  assert.equal(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  for(const step of route)await one('[data-action="'+step+'"]').click();
  assert.match(await one('[data-objective]').innerText(),/brought the chart home/);
  assert.equal(await one('[data-events] li').count(),7);
  await one('[data-restart]').click();
  assert.equal(await one('[data-events] li').count(),0);
  assert.equal(await one('[data-tide]').innerText(),'10 moves');
  assert.equal(store.harbor.round(project,round.id).events.length,1);
  assert.deepEqual(issues,[]);
});

test('replay an exact turn while another player moves. Resume, win and review as a crew across phone and desktop browsers', {skip:!chrome},async t=>{
  const {home,key,origin,store,project}=await fixture(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const issues=[];
  async function signed(width){
    const ui=await browser.newPage({viewport:{width,height:820}});
    ui.setDefaultTimeout(10000);
    ui.on('pageerror',err=>issues.push(err.message));
    ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))issues.push('Unexpected network request')});
    await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    return ui;
  }
  const a=await signed(1440),b=await signed(320);
  const find=(ui,key)=>ui.locator('[data-'+key+']');
  const fits=ui=>ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await a.goto(origin+home);
  await a.waitForFunction(()=>document.querySelector('[data-ready]').textContent!=='Preparing chart');
  await find(a,'preset="2"').click();
  assert.equal(await a.locator('[name=tide]').inputValue(),'7');
  await a.locator('[name=tide]').fill('10');
  await a.locator('[name=title]').fill('Private project');
  await a.locator('[data-blueprint] button.action').click();
  await a.locator('form[action$="/start"] button').click();
  await find(a,'helm="0"').click();
  await find(a,'action="west"').waitFor();
  const path=a.url();
  await b.goto(path);
  await find(b,'helm="1"').click();
  await find(b,'action="east"').waitFor();
  assert.ok(await fits(b));
  assert.ok(await fits(a));
  const play=async (ui,action,n)=>{
    await ui.locator('[data-action="'+action+'"]').click();
    const i=ui===a?b:a;
    await i.locator('[data-events] li').nth(n-1).waitFor({state:'attached'});
  };
  await play(a,'west',1);
  await play(b,'east',2);
  await play(a,'light',3);
  await find(a,'scrub').focus();
  await a.keyboard.press('Home');
  assert.equal(await find(a,'tide').innerText(),'10 moves');
  assert.equal(await a.locator('[data-action]').count(),0);
  await play(b,'light',4);
  assert.equal(await find(a,'tide').innerText(),'10 moves');
  await find(a,'live').click();
  assert.equal(await find(a,'tide').innerText(),'6 moves');
  await find(a,'leave').click();
  await a.locator('[data-leave]').waitFor({state:'hidden'});
  await a.reload();
  await find(a,'helm="0"').click();
  await find(a,'action="dome"').waitFor();
  if(await find(a,'flat').isVisible()){
    await find(a,'flat').click();
    assert.ok(await find(a,'chart').isVisible());
  }
  await play(a,'dome',5);
  await play(a,'recover',6);
  await play(a,'haven',7);
  assert.match(await find(b,'objective').innerText(),/brought the chart home/);
  assert.ok(await fits(b));
  assert.equal(store.harbor.round(project,path.split('/').at(-1)).state.status,'home');
  await a.locator('[data-voyage-review]').click();
  await find(a,'reference-crew').click();
  const text=await a.locator('#lc-text').inputValue();
  assert.match(text,/7 actions/);
  assert.doesNotMatch(text,/Private project|[0-9]{4}-\d\d-\d\d/);
  assert.equal(store.missions.list(project,4).length,0);
  assert.deepEqual(issues,[]);
});
