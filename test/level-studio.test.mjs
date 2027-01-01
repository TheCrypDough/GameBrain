import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {DatabaseSync} from 'node:sqlite';
import {initial,layout,pack,unpack,options,columns,height,readLevel,mark,problem} from '../src/levels/track.mjs';
import {crossing,replay} from '../src/levels/crossing.mjs';
import {arc,begin,step} from '../src/levels/physics.mjs';
import {earlierPlatform,platformShapes} from '../src/levels/roles.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {workflows} from '../src/workspace/workflows.mjs';

test('terrain, draft boundaries and portable level data are independent of private Studio settings',()=>{
  for(const route of options.route[1]){
    const data=readLevel({...initial,route});
    assert.equal(problem(layout(data)),'');
    const encoded=JSON.stringify(pack(data));
    assert.ok(!encoded.includes(data.title));
    assert.deepEqual(unpack(JSON.parse(encoded),'Another title'),{...data,title:'Another title'});
  }
  const data=structuredClone(initial);
  mark(data,3,11,'.');
  assert.equal(layout(data).map[11][3],'.');
  mark(data,3,11,' ');
  assert.equal(layout(data).map[11][3],'#');
  mark(data,3,4,'@');
  assert.match(problem(layout(data)),/under Start/);
  mark(data,3,5,'=');
  assert.equal(problem(layout(data)),'');
  for(const bad of [{route:[]},{flags:'nowhere'},{theme:'__proto__'},{start:-1},{gate:initial.start},
    {paint:['a']},{paint:Array(height).fill('x'.repeat(columns))},{lead:8},{title:'Private\nline'},{file:'worker.js'}])
    assert.throws(()=>readLevel({...initial,...bad}));
  assert.throws(()=>unpack({...pack(data),url:'https://example.org'},'x'));
  for(const [id,earlier] of Object.entries(earlierPlatform)){
    assert.ok(expectedShape('scroll',id,earlier).startsWith('craft-'));
    const work=workflows.get('scroll').jobs.find(tuple=>tuple[0]===id);
    assert.equal(expectedShape('scroll',id,work[1]),platformShapes[id]);
  }
});

test('a run has a measurable apex, shorter taps, a single late jump and a single buffered jump',()=>{
  function play({tap,paint,edge=4,buffer=5}={}){
    const data=structuredClone({...initial,edge,buffer});
    paint?.(data);
    const r=begin(data,layout(data));
    for(let i=0;i<data.apex;i++)step(r,{axis:1,press:i===0,held:!tap||!i});
    return r;
  }
  const r=play();
  assert.ok(Math.abs(r.y-7.5)<1e-5);
  assert.ok(Math.abs(r.x-2.5-arc(r.data).distance/2)<1e-5);
  assert.ok(play({tap:true}).y>r.y);
  const hole=structuredClone(initial);
  for(let i=3;i<=6;i++)for(let j=11;j<height;j++)mark(hole,i,j,'.');
  for(const grace of [0,4]){
    const run=begin({...hole,edge:grace},layout(hole));
    while(run.onFloor&&run.tick<30)step(run,{axis:1});
    assert.equal(run.onFloor,false);
    step(run,{axis:1,press:true,held:true});
    assert.equal(run.vy<0,!!grace);
    const prior=run.vy;
    step(run,{axis:1,press:true,held:true});
    assert.ok(run.vy>prior);
  }
  for(const buffer of [0,5]){
    const run=begin({...initial,buffer},layout(initial));
    for(let i=0;i<51;i++)step(run,{press:i===0||i===46,held:true});
    assert.equal(run.vy<0,!!buffer);
  }
});

test('collisions include a moving platform, hazards, checkpoints, sparks, one-way ledges and springs',()=>{
  const d=structuredClone(initial);
  mark(d,4,10,'F');mark(d,5,10,'*');mark(d,7,10,'!');
  const run=begin(d,layout(d));
  for(let i=0;i<65&&!run.retries;i++)step(run,{axis:1});
  assert.equal(run.retries,1);
  assert.equal(run.x,4.5);
  assert.equal(run.stars.size,1);
  const move=tile=>{
    const grid=structuredClone(initial);
    mark(grid,2,8,tile);
    return begin(grid,layout(grid));
  };
  const ledge=move('='),solid=move('#'),spring=move('+');
  for(const a of [ledge,solid,spring])for(let i=0;i<50;i++)step(a,{press:!i,held:true});
  assert.equal(ledge.y,8);
  assert.equal(solid.y,11);
  assert.ok(spring.y<8);
  const ferry=move('~');
  ferry.y=8;ferry.onFloor=false;
  for(let i=0;i<35;i++)step(ferry,{});
  assert.ok(ferry.carry&&ferry.x>3);
  assert.equal(ferry.y,8);
});

test('a crossing is confirmed by exact replay while a short search can miss an edited route',()=>{
  function tryRoute(data){
    const it=crossing(data);
    let next;
    do{next=it.next();}while(!next.done);
    return next.value;
  }
  for(const route of ['Bridges','Islands','Terraces'])for(const pace of options.pace[1])for(const apex of options.apex[1]){
    const data={...initial,route,pace,apex};
    const test=tryRoute(data);
    assert.ok(test.ok&&test.jumps>0&&test.controls.length<=1800&&test.examined<=1650);
    const mid=Math.floor(test.controls.length/2);
    const run=replay(data,test.controls,mid);
    assert.equal(run.won,false);
    for(const input of test.controls.slice(mid))step(run,input);
    assert.ok(run.won&&!run.retries);
    assert.equal(run.stars.size,test.stars);
  }
  const blank=tryRoute({...initial,route:'Empty'});
  assert.ok(!blank.ok&&blank.controls.length>0&&blank.x<7);
});

test('version saves reject stale or foreign parents and cannot invent proposal credit',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const create=()=>s.createProject({title:'Private title',creator:'Studio',description:'Internal',media:'game'});
  const p=create(),q=create(),save=d=>s.levels.save(p,d);
  const body={id:randomUUID(),workflow:null,previous:null,copied:null,data:initial,sources:[]};
  const take=save(body);
  assert.deepEqual(save(body),take);
  assert.throws(()=>save({...body,id:randomUUID(),sources:['unknown']}),{status:409});
  const next={...body,id:randomUUID(),previous:take.id,data:{...initial,route:'Islands'}};
  assert.throws(()=>s.levels.save(q,next),{status:404});
  const later=save(next);
  assert.equal(later.version,2);
  assert.equal(s.levels.open(p,take.id).latest,later.id);
  assert.throws(()=>save({...next,id:randomUUID()}),{status:409});
  assert.equal(save({...body,id:randomUUID(),copied:take.id}).version,1);
  assert.throws(()=>s.levels.open(q,take.id),{status:404});
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone creator edits a level, plays offline, opens in private Canvas, needs review and restores the same approved revision',
  {skip:!browser,timeout:75000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-level-build-'));
  let release=()=>{};
  t.after(async()=>{
    try{await release();}
    finally{await rm(tmp,{recursive:true,force:true,maxRetries:3});}
  });
  const dir=join(tmp,'home'),to=join(tmp,'restore'),archive=join(tmp,'archive');
  await mkdir(dir);
  const storageDirectory=join(dir,'web-builds'),webBuilds=createWebBuilds({storageDirectory});
  const dbPath=join(dir,'studio.sqlite');
  openStudio(dbPath).close();
  const prior=new DatabaseSync(dbPath);
  prior.exec('DROP TABLE level_build; DROP TABLE level_take; PRAGMA user_version=194;');
  prior.close();
  const s=openStudio(dbPath),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,webBuilds,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  let closed=false;
  release=()=>{if(!closed){server.closeAllConnections();server.close();s.close();closed=true;}};
  const create=()=>s.createProject({title:'Private game',creator:'Studio',description:'Internal request',media:'game'});
  const p=create(),q=create();
  const {startingLook}=await import('../src/look/profiles.mjs');
  const look={...startingLook('anime'),name:'Private game colors',direction:'Private palette notes'};
  const chosen=s.looks.save(p,{action:'adopt',look,source:null,base:null}).active;
  const path=origin+'/studio/projects/'+p+'/levels';
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const dispose=release;
  release=async()=>{try{await app.close();}finally{dispose();}};
  const page=await app.newPage({acceptDownloads:true,hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(17000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  const at=k=>page.locator('[data-lv-'+k+']');
  const post=(path,label,from=origin)=>page.request.post(path+'/build',{form:{data:JSON.stringify({label})},headers:{origin:from}});
  await page.goto(path);
  await at('color').selectOption('project');
  await at('brush="*"').tap();
  const stage=at('screen');
  await stage.tap({position:{x:69,y:99}});
  await stage.focus();
  for(let i=0;i<24;i++)await page.keyboard.press('ArrowLeft');
  for(let i=0;i<14;i++)await page.keyboard.press('ArrowUp');
  for(let i=0;i<4;i++)await page.keyboard.press('ArrowRight');
  for(let i=0;i<10;i++)await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await at('undo').tap();await at('redo').tap();
  await at('tab="route"').tap();
  await at('setting="theme"').selectOption('Moonrise');
  await at('name').fill('Private test level');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const [json]=await Promise.all([page.waitForEvent('download'),at('export').tap()]);
  const draft=unpack(JSON.parse(await readFile(await json.path(),'utf8')),'Private test level');
  assert.ok(draft.paint.some(line=>line.includes('*')));
  await at('setting="route"').selectOption('Islands');
  await at('file').setInputFiles(await json.path());
  await page.waitForFunction(()=>document.querySelector('[data-lv-setting="route"]').value==='Bridges');
  await at('tab="motion"').tap();
  await at('guide').tap();
  await at('test').tap();
  await at('show').tap();
  await at('seek').fill('59');
  assert.equal(await at('signal').innerText(),'Route paused');
  assert.match(await at('tick').innerText(),/^Tick 59 /);
  await at('take').tap();
  assert.ok(await at('seek').isHidden());
  assert.ok(await at('pad="jump"').isVisible());
  await at('back').tap();
  await at('tab="route"').tap();
  await at('setting="route"').selectOption('Empty');
  assert.ok(await at('finding').isHidden());
  await at('test').tap();
  await at('locate').tap();
  assert.match(await at('progress').innerText(),/No crossing found/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await at('undo').tap();
  assert.ok(await at('finding').isHidden());
  await at('start').tap();
  for(const action of ['left','right','jump']){
    const pad=at('pad="'+action+'"');
    await pad.focus();
    for(const key of ['Enter','Space']){
      await page.keyboard.down(key);
      assert.equal(await pad.getAttribute('aria-pressed'),'true');
      if(action!=='jump')assert.equal(await at('pad="jump"').getAttribute('aria-pressed'),'false');
      await page.keyboard.up(key);
      await page.waitForFunction(a=>document.querySelector('[data-lv-pad="'+a+'"]').getAttribute('aria-pressed')==='false',action);
    }
    await pad.evaluate(b=>b.click());
    await page.waitForFunction(a=>document.querySelector('[data-lv-pad="'+a+'"]').getAttribute('aria-pressed')==='false',action);
  }
  await at('pause').tap();
  assert.equal(await at('signal').innerText(),'Paused');
  await at('back').tap();
  await at('save').tap();
  await at('html').waitFor();
  const url=page.url(),take=s.levels.open(p,url.split('/').at(-1));
  assert.deepEqual(take.data,draft);
  assert.equal(take.color.id,chosen.id);
  const label='Playable version';
  assert.equal((await post(url.replace(p,q),label)).status(),404);
  assert.equal((await post(url,label,'https://example.org')).status(),403);
  assert.ok(!(await page.request.get(url.replace(p,q)+'/play.html')).ok());
  assert.ok(!(await page.request.get(url+'/build')).ok());
  assert.equal(s.levels.built(p,take.id),null);
  await at('name').fill('Changed privately');
  assert.ok(await at('html').isHidden());
  await at('name').fill(take.data.title);
  const local=join(tmp,'level.html');
  const [download]=await Promise.all([page.waitForEvent('download'),at('html').click()]);
  await download.saveAs(local);
  const html=await readFile(local,'utf8');
  for(const text of [take.id,p,key,chosen.id,look.name,look.direction,'Private test level','Internal request','/studio/projects/']){
    assert.equal(html.includes(text),false,text);
  }
  assert.match(html,/Moonrise/u);
  await page.goto(pathToFileURL(local).href);
  await page.context().setOffline(true);
  await page.reload();
  await at('pause').waitFor();
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('[data-lv-stats]').textContent.startsWith('1 / '));
  await page.keyboard.up('ArrowRight');
  await at('pause').tap();
  assert.equal(await at('signal').innerText(),'Paused');
  await page.context().setOffline(false);
  await page.goto(url);
  await at('label').fill(label);
  await at('build').locator('button').click();
  await at('canvas').waitFor();
  const rid=s.levels.built(p,take.id);
  assert.ok(rid);
  assert.equal((await (await post(url,label)).json()).id,rid);
  assert.equal((await post(url,'Other')).status(),409);
  const review=await at('revision').getAttribute('href');
  const {build}=s.revisionWebBuild(p,rid);
  assert.equal(await readFile(join(storageDirectory,build.id,'index.html'),'utf8'),html);
  assert.throws(()=>s.publish(p,rid),/acceptance/);
  await at('canvas').click();
  const player=page.frameLocator('iframe.web-player');
  const crew=s.missions.revisionCrew.resolve(p,rid,'web');
  assert.deepEqual(crew.roles,['sidescroller-specialist','controls-designer','playability-specialist']);
  assert.equal(await page.locator('[data-crew-review]').getAttribute('data-crew-review'),crew.key);
  assert.ok(await player.locator('[data-lv-tones]').isChecked());
  await player.locator('[data-lv-pause]').click();
  assert.equal(await player.locator('[data-lv-signal]').textContent(),'Paused');
  await page.goto(origin+review);
  await page.getByRole('link',{name:'Open the source in Level Studio'}).click();
  assert.equal(page.url(),url);
  assert.ok(await at('canvas').isVisible());
  assert.deepEqual(errors,[]);
  await page.close();
  s.review(p,rid,{decision:'accepted',reviewer:'QA',evidence:'Synthetic level, controls and offline game reviewed.'});
  assert.ok(s.publish(p,rid));
  server.closeAllConnections();server.close();s.close();closed=true;
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.equal(copy.levels.built(p,take.id),rid);
    assert.deepEqual(copy.levels.open(p,take.id),take);
    const restored=copy.revisionWebBuild(p,rid).build;
    assert.deepEqual(restored,build);
    await createWebBuilds({storageDirectory:join(to,'web-builds')}).verify(restored);
  }finally{copy.close();}
});
