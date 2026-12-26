import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {publicScene,rubric} from '../src/story-lab/scene.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {empty} from '../src/rooms/plan.mjs';
import {shotPaths,markAt} from '../src/rooms/story-path.mjs';
import {sample} from '../src/rooms/transfer.mjs';
import {draftGodotWeb} from '../src/godot-web.mjs';
import {runGodotSmoke} from '../src/godot-smoke.mjs';

const run=promisify(execFile);
const godot=process.env.GAMEBRAIN_TEST_GODOT;

async function studio(t,options={}){
  const store=openStudio(':memory:'),key=uuid();
  const server=createStudioServer({store,accessKey:key,runner:{},...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();
    server.closeAllConnections();
    await done;
    store.close();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const project=title=>store.createProject({title,creator:'Private author',media:'content',description:'Secret ending.'});
  const p=project('Private book'),other=project('Wrong project'),lab=store.storyLab;
  const base='/studio/projects/'+p+'/story-lab';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{Origin:from,Cookie:auth?cookie:''},redirect:'manual',
    ...(fields?{method:'POST',body:new URLSearchParams(fields)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  function save(scene=borrowedHour,where=tideMarks,parent=null){
    return lab.save(p,{id:uuid(),parent,scene,fact:null},where);
  }
  function approve(take){
    const id=uuid();
    lab.review(p,take.id,{id,prior:null,decision:'approve',note:'Hidden author notes.',
      answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']))});
    return id;
  }
  return {p,other,lab,store,base,send,save,approve};
}

async function unpack(response){
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/zip');
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match(response.headers.get('content-disposition'),/^attachment; filename="story-godot-v\d+\.zip"$/u);
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const files={};
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.match(name,/^[a-zA-Z0-9_-]+\.[a-z]+$/u);
      assert.ok(!Object.hasOwn(files,name));
      files[name]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close()}
  return files;
}

test('only a current author approval exports a native set. Both cuts use their own 24 fps cameras',async t=>{
  const {p,other,base,save,approve,send,store}=await studio(t);
  const plain=save(borrowedHour,null);
  const prior=approve(plain);
  assert.equal((await send(base+'/'+plain.id+'/godot',{review:prior})).status,409);
  const take=save(),url=base+'/'+take.id;
  assert.doesNotMatch(await (await send(url)).text(),/data-engine-cut/u);
  assert.equal((await send(url+'/godot',{review:prior})).status,409);
  const review=approve(take),link=url+'/godot';
  assert.match(await (await send(url)).text(),/data-engine-cut/u);
  assert.equal((await send(link,{review},false)).status,401);
  assert.equal((await send(link,{review},true,'https://other.invalid')).status,403);
  assert.equal((await send(link,{review,scripts:'custom'})).status,400);
  assert.equal((await send(link.replace(p,other),{review})).status,404);
  store.postBrief(p,{id:uuid(),brief:'Private casting direction.'},undefined,undefined,{studioWork:'beat.'+take.id});
  const files=await unpack(await send(link,{review}));
  const cut=JSON.parse(files['story.json']),layout=JSON.parse(files['layout.json']);
  assert.deepEqual(cut.scene,publicScene(borrowedHour));
  const {scene,location}=take,paths=shotPaths(location.set);
  const end=scene.handoff+scene.reaction+scene.payoff;
  assert.equal(layout.film.fps,24);
  assert.equal(layout.film.frames.length,end);
  for(const branch of ['left','right']){
    const frames=[...cut.shots.opening,...cut.shots[branch]];
    assert.equal(frames.length,end);
    for(const [i,f] of frames.entries()){
      const pose=sample(markAt(paths,scene,i,i<scene.handoff?null:branch));
      assert.deepEqual(f.camera,JSON.parse(JSON.stringify(pose)));
      if(branch===scene.film)assert.deepEqual(layout.film.frames[i],f.camera);
    }
    assert.ok(frames.at(-1).boats[branch].size>.99);
    assert.equal(frames.at(-1).boats[branch==='left'?'right':'left'].size,0);
  }
  assert.deepEqual(cut.control.camera,JSON.parse(JSON.stringify(sample(paths.opening.at(-1)))));
  for(const name of ['layout.glb','collision.glb','ferry.glb','school.glb'])assert.equal(files[name].toString('ascii',0,4),'glTF');
  const presets=files['export_presets.cfg'].toString();
  assert.equal(presets.match(/include_filter="story.json,layout.json"/gu)?.length,4);
  for(const platform of ['Web','Windows Desktop','Linux','Android'])assert.ok(presets.includes('platform="'+platform+'"'));
  assert.match(presets,/package\/unique_name="dev\.gamebrain\.preview\.g[a-f\d]{24}"/u);
  assert.equal(JSON.parse(files['gamebrain-godot.json']).smokeScript,'smoke.gd');
  for(const bytes of Object.values(files)){
    for(const forbidden of [p,take.id,review,'Private author','Hidden author notes','Private casting',scene.prose,scene.secret,scene.want])
      assert.ok(!bytes.includes(forbidden));
  }
  save({...scene,film:'left'},undefined,take.id);
  assert.equal((await send(link,{review})).status,409);
  assert.equal(store.missions.list(p,5).length,0);
});

test('an approved custom room keeps sanitized geometry. User text is data and never a script or a filename',async t=>{
  const {p,store,save,approve,send,base}=await studio(t);
  const plan=observatory();
  plan.name='Private house';plan.source='Survey receipt';plan.walls[0].id='wall-private';
  const saved=store.library.places.rooms.save(p,'design','',JSON.stringify(plan));
  const line='Try "res://other.gd" → Café 猫 [link]';
  const take=save({...borrowedHour,film:'left',line},{...tideMarks,event:'none',source:saved.id,light:'blue'});
  const review=approve(take);
  const files=await unpack(await send(base+'/'+take.id+'/godot',{review}));
  const layout=JSON.parse(files['layout.json']),story=JSON.parse(files['story.json']);
  assert.equal(layout.light.time,'blue');
  assert.equal(story.scene.line,line);
  assert.equal(story.scene.film,'left');
  assert.equal(story.coast,false);
  assert.equal(story.control.boats,undefined);
  assert.equal(files['ferry.glb'],undefined);
  for(const [name,bytes] of Object.entries(files)){
    for(const hidden of [plan.name,plan.source,plan.walls[0].id,saved.id])assert.ok(!bytes.includes(hidden));
    if(name!=='story.json')assert.equal(bytes.includes('res://other.gd'),false);
  }
});

test('camera marks alone can rehearse, but cannot produce an empty engine download',async t=>{
  const {p,store,save,approve,send,base}=await studio(t);
  const plan={...empty(),stops:observatory().stops};
  const layout=store.library.places.rooms.save(p,'design','',JSON.stringify(plan));
  const take=save(borrowedHour,{...tideMarks,event:'none',source:layout.id});
  const review=approve(take),link=base+'/'+take.id;
  const page=await (await send(link)).text();
  assert.match(page,/Add a floor, wall or furnishing/u);
  assert.doesNotMatch(page,/data-engine-cut/u);
  assert.equal((await send(link+'/godot',{review})).status,409);
});

test('the scene download checks the current approval again after work starts',async t=>{
  const started=Promise.withResolvers(),finish=Promise.withResolvers();
  const {save,approve,send,base}=await studio(t,{layoutExporter:{
    async scene({recheck}){
      started.resolve();
      await finish.promise;
      recheck();
      assert.fail('a newer version should stop this export');
    }
  }});
  const take=save(),review=approve(take);
  const pending=send(base+'/'+take.id+'/godot',{review});
  await started.promise;
  save({...take.scene,film:'left'},undefined,take.id);
  finish.resolve();
  const stopped=await pending;
  assert.equal(stopped.status,409);
  assert.equal(stopped.headers.get('content-disposition'),null);
});

for(const withBoats of [true,false]){
  test('Godot imports and runs the downloaded '+(withBoats?'clock and boats':'custom set')+' with both paths and Skip',{skip:!godot},async t=>{
    const {save,approve,p,store,send,base}=await studio(t);
    const room=withBoats?null:store.library.places.rooms.save(p,'design','',JSON.stringify(observatory()));
    const take=withBoats?save():save({...borrowedHour,film:'left',line:'“Knock.”'},{...tideMarks,event:'none',source:room.id});
    const files=await unpack(await send(base+'/'+take.id+'/godot',{review:approve(take)}));
    const root=await mkdtemp(join(tmpdir(),'gb-native-story-')),cwd=join(root,'studio scene');
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
    await mkdir(cwd);
    for(const [name,content] of Object.entries(files))await writeFile(join(cwd,name),content);
    const check=async (args,directory=cwd)=>{
      const {stdout,stderr}=await run(godot,['--headless','--path',directory,...args],
        {cwd:directory,windowsHide:true,timeout:60000,maxBuffer:1024*1024}).catch(err=>{
          throw new Error('Native cut failed. '+(err.stdout+err.stderr).slice(-1300));
        });
      const failures=(stdout+stderr).split('\n').filter(l=>/ERROR:|SCRIPT ERROR|leaked at exit|Parse Error/u.test(l));
      assert.deepEqual(failures,[]);
      return stdout;
    };
    await check(['--import']);
    await check(['--quit-after','5']);
    const plan=await draftGodotWeb(cwd,{});
    assert.equal(plan.script,'smoke.gd');
    const smoke=await runGodotSmoke({directory:cwd,entry:plan.script,executable:godot});
    assert.ok(smoke.output.includes('Verified film, both actions and Skip.'));
    const pack=join(root,'story.pck');
    await check(['--export-pack',process.platform==='win32'?'Windows Desktop':'Linux Desktop',pack]);
    const boot=await check(['--main-pack',pack,'--quit-after','5'],root);
    assert.ok(boot.includes('GameBrain scene ready.'));
    await writeFile(join(cwd,'check.gd'),await readFile(new URL('fixtures/scene-engine.gd',import.meta.url)));
    const result=await check(['--script','res://check.gd']);
    assert.ok(result.includes('SCENE OK '+(withBoats?'right':'left')));
  });
}

async function workspace(t){
  const {save,approve,send,base}=await studio(t);
  const take=save();
  const files=await unpack(await send(base+'/'+take.id+'/godot',{review:approve(take)}));
  const root=await mkdtemp(join(tmpdir(),'gb-story-build-')),directory=join(root,'scene');
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  await mkdir(directory);
  for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);
  return {root,directory};
}

const desktop=process.env.GAMEBRAIN_TEST_PLAYER_DESKTOP;
test('GameBrain exports the approved scene with a desktop template and boots the packaged game',
  {skip:!desktop||!['win32','linux'].includes(process.platform)},async t=>{
    const {buildGodotDesktopRelease}=await import('../src/godot-release.mjs');
    const {root,directory}=await workspace(t);
    const {smokeScript,startupMarker}=JSON.parse(await readFile(join(directory,'gamebrain-godot.json')));
    await run(desktop,['--headless','--path',directory,'--import'],{cwd:directory,windowsHide:true,timeout:120000});
    const manifest=await buildGodotDesktopRelease(process.platform==='win32'?'windows':'linux',{
      directory,executable:desktop,entry:smokeScript,readyMarker:startupMarker,outputDirectory:join(root,'release')});
    assert.equal(manifest.boot.passed,true);
    assert.equal(manifest.smoke.passed,true);
    assert.equal(manifest.boot.marker,'GameBrain scene ready.');
  });

const web=process.env.GAMEBRAIN_TEST_GODOT_WEB;
test('the Studio Web builder stages the unmodified downloaded project and packs the complete game',{skip:!web},async t=>{
  const {freezeGodotWeb,buildGodotWeb}=await import('../src/godot-web.mjs');
  const {createWebBuilds}=await import('../src/web-build.mjs');
  const {root,directory}=await workspace(t);
  const state=join(root,'state');
  await mkdir(state);
  const webBuilds=createWebBuilds({storageDirectory:join(state,'builds')});
  const config={workspace:directory,executable:web,webBuilds,scratchRoot:join(root,'scratch'),studioState:state};
  const plan=await freezeGodotWeb({...config,preset:'Web'});
  const build=await buildGodotWeb({...config,plan});
  await webBuilds.verify(build);
  assert.equal(build.provenance.smoke,'res://smoke.gd');
  assert.equal(build.provenance.sourceSha256,plan.sourceSha256);
  assert.ok(build.files.some(f=>f.path==='index.wasm'&&f.bytes>1000000));
  const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
  if(!chrome)return;
  const {chromium}=await import('playwright-core');
  const {createServer}=await import('node:http');
  const server=createServer((request,response)=>{
    const path=request.url.split('?')[0];
    if(!path.startsWith('/play/'))return response.writeHead(404).end();
    webBuilds.serve(request,response,build,path.slice(6),origin,'/play/').catch(()=>response.writeHead(404).end());
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const page=await browser.newPage({viewport:{width:1024,height:640}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',request=>{if(!request.url().startsWith(origin+'/')&&/^https?:/u.test(request.url()))errors.push('unexpected request')});
    page.on('console',message=>{if(/SCRIPT ERROR|^ERROR:/u.test(message.text()))errors.push(message.text().slice(0,165))});
    const ready=page.waitForEvent('console',{predicate:m=>m.text().includes('GameBrain scene ready.'),timeout:45000});
    await page.goto(origin+'/play/');
    await ready.catch(error=>{throw new Error(errors.join(' ')||error.message)});
    const canvas=page.locator('canvas').first();
    await canvas.focus();
    const verify=async line=>{
      await page.waitForFunction(v=>document.querySelector('canvas')?.getAttribute('aria-label')?.includes(v),line,{timeout:17000});
      return canvas.getAttribute('aria-label');
    };
    await verify(borrowedHour.opening);
    for(const [digit,key,other] of [['Digit1','left','right'],['Digit2','right','left']]){
      await page.keyboard.press('KeyP');
      await verify(borrowedHour.opening);
      await page.keyboard.press('KeyK');
      const prompt=await verify(borrowedHour.reminder);
      assert.ok(prompt.includes(borrowedHour.clue)&&prompt.includes(borrowedHour[key]));
      assert.ok(!prompt.includes(borrowedHour[key+'Later']));
      await page.keyboard.press(digit);
      const reply=await verify(borrowedHour[key+'Reply']);
      assert.ok(reply.includes(borrowedHour[key+'Value']));
      await page.keyboard.press('KeyN');
      const ending=await verify(borrowedHour[key+'Later']);
      assert.ok(!ending.includes(borrowedHour[other+'Later']));
    }
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
});
