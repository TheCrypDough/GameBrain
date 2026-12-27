import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {studio,unpack,extract} from './fixtures/scene-studio.mjs';
import {nextMorning,register,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {keepMorning} from '../src/story-lab/next-morning.mjs';
import {publicScene} from '../src/story-lab/scene.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {empty} from '../src/rooms/plan.mjs';
import {shotPaths,markAt} from '../src/rooms/story-path.mjs';
import {sample} from '../src/rooms/transfer.mjs';
import {draftGodotWeb} from '../src/godot-web.mjs';
import {runGodotSmoke} from '../src/godot-smoke.mjs';

const run=promisify(execFile);
const godot=process.env.GAMEBRAIN_TEST_GODOT;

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
  assert.doesNotMatch(page,/data-three-cut/u);
  assert.equal((await send(link+'/three',{review})).status,409);
  assert.doesNotMatch(page,/data-unity-cut/u);
  assert.equal((await send(link+'/unity',{review})).status,409);
  assert.doesNotMatch(page,/data-unreal-cut/u);
  assert.equal((await send(link+'/unreal',{review})).status,409);
  assert.equal((await send(link+'/godot',{review})).status,409);
});

for(const target of ['godot','three','unity','unreal','blender'])test(target+' checks the current approval again after work starts',async t=>{
  const started=Promise.withResolvers(),finish=Promise.withResolvers();
  const {save,approve,send,base}=await studio(t,{layoutExporter:{
    canBlend:true,
    async scene({recheck,engine}){
      assert.equal(engine,target);
      started.resolve();
      await finish.promise;
      recheck();
      assert.fail('a newer version should stop this export');
    }
  }});
  const take=save(),review=approve(take);
  const pending=send(base+'/'+take.id+'/'+target,{review});
  await started.promise;
  save({...take.scene,film:'left'},undefined,take.id);
  finish.resolve();
  const stopped=await pending;
  assert.equal(stopped.status,409);
  assert.equal(stopped.headers.get('content-disposition'),null);
});

for(const part of ['ferry','custom','school','post']){
  test('Godot imports and runs the downloaded '+part+' with both paths and Skip',{skip:!godot},async t=>{
    const {save,approve,p,store,send,base}=await studio(t);
    const room=part==='custom'?store.library.places.rooms.save(p,'design','',JSON.stringify(observatory())):null;
    const take=room?save({...borrowedHour,film:'left',line:'“Knock.”'},{...tideMarks,event:'none',source:room.id}):
      part==='ferry'?save():keepMorning(store.storyLab,p,{id:uuid(),part});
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
    assert.ok(result.includes('SCENE OK '+take.scene.film));
  });
}

async function storyFiles(t,kind){
  const host=await studio(t);
  const {first,fields}=nextMorning(host);
  if(kind==='shared')fields.left=fields.right;
  if(kind==='partial')fields.left='';
  return unpack(await host.send(host.base+'/'+first.id+'/paths',{...fields,intent:'godot'}),'godot',true);
}

test('a connected Godot download pins every set, collision, cut and approval without leaking the private drafts',async t=>{
  const host=await studio(t),{send,p,other,base,save,approve}=host;
  const {first,left,right,fields,layout,office}=nextMorning(host);
  const url=base+'/'+first.id+'/paths',data={...fields,intent:'godot'};
  const preview=async config=>(await send(url,{...config,intent:'rehearse'})).text();
  assert.match(await preview(data),/data-export-godot/u);
  assert.equal((await send(url,data,false)).status,401);
  assert.equal((await send(url,data,true,'https://other.invalid')).status,403);
  assert.equal((await send(url.replace(p,other),data)).status,404);
  assert.equal((await send(url,{...data,room:'other'})).status,400);
  assert.equal((await send(url,{...data,left:'',right:''})).status,400);
  const plain=save(register,null);
  const unstaged={...data,right:plain.id+'.'+approve(plain)};
  assert.doesNotMatch(await preview(unstaged),/data-export-godot/u);
  assert.equal((await send(url,unstaged)).status,409);
  const files=await unpack(await send(url,data),'godot',true);
  assert.deepEqual(JSON.parse(files['routes.json']),{format:'gamebrain.paths.v1',rooms:3,next:{left:1,right:2}});
  assert.equal(JSON.parse(files['gamebrain-godot.json']).startupMarker,'GameBrain linked story ready.');
  for(const [i,take] of [first,left,right].entries()){
    const scene=files['room'+i+'.tscn'].toString(),k=i||'';
    for(const path of ['layout'+k+'.glb','collision'+k+'.glb','layout'+k+'.json','story'+k+'.json']){
      assert.ok(files[path].length>100&&scene.includes('res://'+path),path);
    }
    assert.deepEqual(JSON.parse(files['story'+k+'.json']).scene,publicScene(take.scene));
    assert.equal(JSON.parse(files['layout'+k+'.json']).light.time,take.location.set.light);
  }
  assert.notDeepEqual(files['collision1.glb'],files['collision2.glb']);
  for(const [name,bytes] of Object.entries(files)){
    for(const hidden of [p,first.id,left.id,right.id,layout.id,office.id,fields.review,fields.left.split('.')[1],
      first.scene.want,left.scene.prose,right.scene.secret,'Private school floor plan','Private post office','Hidden author notes.'])
      assert.ok(!bytes.includes(hidden),name);
  }
  const tags=Array.from(files['export_presets.cfg'].toString().matchAll(/include_filter="([^"]+)"/gu),m=>m[1].split(','));
  assert.equal(tags.length,4);
  for(const tag of tags)assert.deepEqual(tag.sort(),['layout.json','layout1.json','layout2.json','routes.json','story.json','story1.json','story2.json']);
  const identity=f=>f['export_presets.cfg'].toString().match(/package\/unique_name="([^"]+)"/u)[1];
  const otherStory=await unpack(await send(url,{...data,left:fields.right,right:fields.left}),'godot',true);
  assert.notEqual(identity(otherStory),identity(files));
  const shared=await unpack(await send(url,{...data,left:fields.right}),'godot',true);
  assert.equal(shared['room2.tscn'],undefined);
  assert.deepEqual(JSON.parse(shared['routes.json']).next,{left:1,right:1});
  const one=await unpack(await send(url,{...data,left:''}),'godot',true);
  assert.deepEqual(JSON.parse(one['routes.json']).next,{left:null,right:1});
  assert.notEqual(identity(one),identity(shared));
  save({...right.scene,opening:'A second copy appears.'},null,right.id);
  assert.equal((await send(url,data)).status,409);
});

for(const kind of ['complete','shared','partial'])test('Godot plays and replays each '+kind+' story from the downloaded project',
  {skip:!godot},async t=>{
    const files=await storyFiles(t,kind);
    const {root:directory}=await extract(t,files);
    await run(godot,['--headless','--path',directory,'--import'],{cwd:directory,windowsHide:true,timeout:60000});
    const smoke=await runGodotSmoke({directory,entry:'smoke.gd',executable:godot});
    assert.ok(smoke.output.includes('Verified the linked film, all plays, Skip and replay.'));
    await writeFile(join(directory,'check.gd'),await readFile(new URL('fixtures/connected-engine.gd',import.meta.url)));
    const {stdout,stderr}=await run(godot,['--headless','--path',directory,'--script','res://check.gd'],
      {cwd:directory,windowsHide:true,timeout:30000});
    assert.doesNotMatch(stdout+stderr,/ERROR:|SCRIPT ERROR|leaked at exit|Parse Error/u);
    assert.ok(stdout.includes('ROUTES OK'));
  });

async function workspace(t,linked){
  let files;
  if(linked)files=await storyFiles(t,'complete');
  else{
    const {save,approve,send,base}=await studio(t);
    const take=save();
    files=await unpack(await send(base+'/'+take.id+'/godot',{review:approve(take)}));
  }
  const root=await mkdtemp(join(tmpdir(),'gb-story-build-')),directory=join(root,'scene');
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  await mkdir(directory);
  for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);
  return {root,directory};
}

const desktop=process.env.GAMEBRAIN_TEST_PLAYER_DESKTOP;
for(const linked of [false,true])test('GameBrain exports the approved '+(linked?'story':'scene')+' with a desktop template and boots the packaged game',
  {skip:!desktop||!['win32','linux'].includes(process.platform)},async t=>{
    const {buildGodotDesktopRelease}=await import('../src/godot-release.mjs');
    const {root,directory}=await workspace(t,linked);
    const {smokeScript,startupMarker}=JSON.parse(await readFile(join(directory,'gamebrain-godot.json')));
    await run(desktop,['--headless','--path',directory,'--import'],{cwd:directory,windowsHide:true,timeout:120000});
    const manifest=await buildGodotDesktopRelease(process.platform==='win32'?'windows':'linux',{
      directory,executable:desktop,entry:smokeScript,readyMarker:startupMarker,outputDirectory:join(root,'release')});
    assert.equal(manifest.boot.passed,true);
    assert.equal(manifest.smoke.passed,true);
    assert.equal(manifest.boot.marker,linked?'GameBrain linked story ready.':'GameBrain scene ready.');
  });

const web=process.env.GAMEBRAIN_TEST_GODOT_WEB;
for(const linked of [false,true])test('the Studio Web builder stages the unmodified downloaded '+(linked?'story':'project')+' and packs the complete game',{skip:!web},async t=>{
  const {freezeGodotWeb,buildGodotWeb}=await import('../src/godot-web.mjs');
  const {createWebBuilds}=await import('../src/web-build.mjs');
  const {root,directory}=await workspace(t,linked);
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
    const marker=linked?'GameBrain linked story ready.':'GameBrain scene ready.';
    const ready=page.waitForEvent('console',{predicate:m=>m.text().includes(marker),timeout:45000});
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
      if(linked)await page.waitForFunction(()=>document.querySelector('canvas')?.getAttribute('aria-description')?.includes('K to skip.'));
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
      if(linked){
        const next=key==='left'?register:postage;
        await page.keyboard.press('KeyN');
        await verify(next.opening);
        assert.ok((await canvas.getAttribute('aria-description')).includes(borrowedHour[key+'Value']));
        await page.keyboard.press('KeyK');
        await verify(next.reminder);
        assert.ok((await canvas.getAttribute('aria-description')).includes(borrowedHour[key+'Later']));
        await page.keyboard.press(digit);
        await verify(next[key+'Reply']);
        await page.keyboard.press('KeyN');
        await verify(next[key+'Later']);
        await page.keyboard.press('KeyN');
        await page.waitForFunction(()=>document.querySelector('canvas')?.getAttribute('aria-description')?.includes('W to watch my choices.'));
        await page.keyboard.press('KeyW');
        await verify(borrowedHour.opening);
        await page.keyboard.press('KeyN');
        await verify(borrowedHour.line);
        await page.keyboard.press('KeyN');
        await verify(borrowedHour[key+'Reply']);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
});
