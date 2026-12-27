import assert from 'node:assert/strict';
import {test} from 'node:test';
import {exec,execFile} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {studio,unpack,extract} from './fixtures/scene-studio.mjs';
import {nextMorning,register,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {publicScene} from '../src/story-lab/scene.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {createBrowserBuildRunner} from '../src/browser-build-runner.mjs';
import {createWebBuilds} from '../src/web-build.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const realVite=process.env.GAMEBRAIN_TEST_VITE==='1';
const line='Try “</script><script>window.ran=1</script>” by the pier. 猫';
const playCopy=files=>JSON.parse(Buffer.from(files['Play.html'].toString()
  .match(/id="file:scene\.json">([a-zA-Z0-9+/=]+)/u)[1],'base64'));

test('the editable web scene requires the current project, approval and a staged set',async t=>{
  const {p,other,base,save,approve,send,store}=await studio(t);
  const plain=save(borrowedHour,null),prior=approve(plain);
  assert.equal((await send(base+'/'+plain.id+'/three',{review:prior})).status,409);
  const plan=observatory();
  plan.name='Private villa';plan.source='Survey receipt';plan.walls[0].id='wall-private';
  const layout=store.library.places.rooms.save(p,'design','',JSON.stringify(plan));
  const take=save({...borrowedHour,film:'left',line},{...tideMarks,event:'none',source:layout.id,light:'blue'});
  const url=base+'/'+take.id,link=url+'/three';
  assert.doesNotMatch(await (await send(url)).text(),/data-three-cut/u);
  assert.equal((await send(link,{review:prior})).status,409);
  const review=approve(take);
  assert.match(await (await send(url)).text(),/data-download-three/u);
  assert.equal((await send(link,{review},false)).status,401);
  assert.equal((await send(link,{review},true,'https://other.invalid')).status,403);
  assert.equal((await send(link,{review,path:'my-code.mjs'})).status,400);
  assert.equal((await send(link.replace(p,other),{review})).status,404);
  const files=await unpack(await send(link,{review}),'three');
  const scene=JSON.parse(files['project/scene.json']),set=JSON.parse(files['project/set.json']);
  assert.deepEqual(scene,publicScene(take.scene));
  assert.deepEqual(set,take.location.set);
  assert.deepEqual(playCopy(files),{...scene,set});
  assert.ok(files['Film.vtt'].toString().includes('&lt;/script&gt;'));
  assert.ok(!files['Film.vtt'].toString().includes(scene.rightLater));
  const {dependencies,devDependencies}=JSON.parse(files['project/package.json']);
  const {packages}=JSON.parse(files['project/package-lock.json']);
  assert.equal(packages['node_modules/three'].version,dependencies.three);
  assert.equal(packages['node_modules/vite'].version,devDependencies.vite);
  assert.match(files['project/public/THREE-LICENSE.txt'].toString(),/Copyright/u);
  for(const [name,bytes] of Object.entries(files)){
    for(const hidden of [p,take.id,review,layout.id,plan.name,plan.source,plan.walls[0].id,'Private author',
      'Hidden author notes',take.scene.prose,take.scene.want,take.scene.secret])assert.ok(!bytes.includes(hidden),name);
    if(name!=='project/scene.json'&&name!=='Film.vtt')assert.ok(!bytes.includes('window.ran=1'),name);
    if(name==='Film.vtt')assert.ok(!bytes.includes('<script>'),name);
    if(name.endsWith('.mjs'))assert.ok(!bytes.includes('./vendor/'),name);
  }
  const {workspace}=await extract(t,files);
  const {stdout}=await promisify(execFile)(process.execPath,['check.mjs'],{cwd:workspace});
  assert.deepEqual(stdout.trim().split(/\r?\n/u).map(l=>l.split(' ')[0]),['film','play','play','skip','skip']);
  save({...take.scene,film:'right'},undefined,take.id);
  assert.equal((await send(link,{review})).status,409);
});

// Use the actual Studio Vite worker, keeping only job scheduling in memory.
async function build(root,workspace){
  const studioState=join(root,'studio'),storageDirectory=join(studioState,'builds');
  await mkdir(studioState);
  let pending,result;
  const jobs={
    enqueue:job=>pending={...job,status:'queued'},claim:()=>pending,renew(){},
    finish(id,token,output){result=output}
  };
  const webBuilds=createWebBuilds({storageDirectory});
  const worker=createBrowserBuildRunner({jobs,scratchRoot:join(studioState,'work'),webBuilds,studioState});
  const viteBuild=await worker.freeze(workspace);
  worker.queue({workspace,action:'build',requestId:'c'.repeat(64),taskId:'scene',input:{viteBuild}});
  await worker.stop();
  assert.equal(result.status,'completed',result.answer);
  const built=result.data.browserBuild;
  await webBuilds.verify(built);
  assert.equal(built.provenance.sourceSha256,viteBuild.sourceSha256);
  assert.ok(built.files.some(f=>f.path==='THREE-LICENSE.txt'));
  return {webBuilds,built};
}

test('edit the downloaded ending, build in Studio, then watch and play both ways in Three.js',
  {skip:!realVite||!chrome,timeout:240000},async t=>{
  const {base,save,approve,send}=await studio(t);
  const take=save({...borrowedHour,line});
  const files=await unpack(await send(base+'/'+take.id+'/three',{review:approve(take)}),'three');
  const {root,workspace}=await extract(t,files);
  const scene={...publicScene(take.scene),rightLater:'Two footprints end at the edge of the pier.'};
  await writeFile(join(workspace,'scene.json'),JSON.stringify(scene));
  await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund',{cwd:workspace,timeout:120000,windowsHide:true});
  const {webBuilds,built}=await build(root,workspace);
  const server=createServer((req,res)=>{
    webBuilds.serve(req,res,built,req.url.slice(1),origin,'/').catch(()=>res.writeHead(404).end());
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.outcomes=[];
    window.addEventListener('gamebrain:outcome',event=>window.outcomes.push(event.detail));
  });
  await page.goto(origin+'/');
  const click=s=>page.locator('[data-'+s+']').click();
  await page.waitForSelector('[data-stage-picture][data-view=world]');
  const advance=async stage=>{
    for(let n=0;n<5;n++){
      if(await page.locator('[data-beat]').getAttribute('data-beat')===stage)return;
      await click('next-beat');
    }
    assert.fail('Did not reach '+stage);
  };
  const results=[];
  for(const [mode,branch,skipped] of [['film','right',false],['play','left',false],['play','right',true]]){
    await click('begin='+mode);
    if(mode==='play'){
      if(skipped)await click('skip');
      await advance('choice');
      assert.equal(await page.locator('[data-line]').textContent(),skipped?scene.reminder:line);
      assert.equal(await page.locator('[data-walk]').isVisible(),true);
      assert.deepEqual(await page.evaluate(()=>window.outcomes),results);
      await click('choice='+branch);
    }
    await advance('payoff');
    assert.equal(await page.locator('[data-line]').textContent(),scene[branch+'Later']);
    results.push({mode,branch,skipped,action:scene[branch],value:scene[branch+'Value'],later:scene[branch+'Later']});
    assert.deepEqual(await page.evaluate(()=>window.outcomes),results);
    assert.equal(await page.evaluate(()=>window.ran),undefined);
  }
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(join(root,'Play.html')).href);
  await page.waitForSelector('[data-stage-picture][data-view=world]');
  await click('begin=play');
  await click('skip');
  await click('choice=right');
  await advance('payoff');
  assert.equal(await page.locator('[data-line]').textContent(),borrowedHour.rightLater);
  assert.equal(await page.evaluate(()=>window.ran),undefined);
  assert.deepEqual(errors,[]);
});

test('connected Three.js sources pin every approval, contain audience data only and preserve the film caption clock',async t=>{
  const host=await studio(t);
  const {first,left,right,fields}=nextMorning(host);
  const {p,base,other,send,save,store}=host;
  const url=base+'/'+first.id+'/paths',data={...fields,intent:'three'};
  const preview=await send(url,{...data,intent:'rehearse'});
  assert.match(await preview.text(),/Download Three.js project/u);
  assert.equal((await send(url,data,false)).status,401);
  assert.equal((await send(url,data,true,'https://other.invalid')).status,403);
  assert.equal((await send(url.replace(p,other),data)).status,404);
  assert.equal((await send(url,{...data,root:'custom'})).status,400);
  assert.equal((await send(url,{...data,left:'',right:''})).status,400);
  const files=await unpack(await send(url,data),'three',true);
  const story=JSON.parse(files['project/story.json']),sets=JSON.parse(files['project/sets.json']);
  assert.deepEqual(story,{scenes:[first,left,right].map(t=>publicScene(t.scene)),next:{left:1,right:2}});
  assert.deepEqual(sets,[first,left,right].map(t=>t.location.set));
  assert.deepEqual(playCopy(files),{scenes:[first,left,right].map(t=>publicScene(t.scene,t.location)),next:story.next});
  assert.ok(files['Film.vtt'].toString().includes('00:00:21.500 --> 00:00:27.500\n'+postage.opening));
  assert.ok(!files['Film.vtt'].toString().includes(register.opening));
  assert.equal((files['project/index.html'].toString().match(/data-stage[ >]/gu)||[]).length,3);
  for(const [name,bytes] of Object.entries(files)){
    for(const text of [p,fields.review,first.id,left.id,right.id,first.scene.prose,left.scene.secret,right.scene.want,
      'Private school floor plan','Private post office','Hidden author notes.','Private author'])
      assert.ok(!bytes.includes(text),name);
    if(name.endsWith('.mjs'))assert.ok(!bytes.includes('./vendor/'),name);
  }
  assert.deepEqual(store.projectDetails(p).revisions,[]);
  const {workspace}=await extract(t,files);
  const run=()=>promisify(execFile)(process.execPath,['check.mjs'],{cwd:workspace});
  assert.equal((await run()).stdout.trim().split(/\r?\n/u).length,9);
  await writeFile(join(workspace,'story.json'),JSON.stringify({...story,next:{left:0,right:2}}));
  await assert.rejects(run(),/Point to a later scene/u);
  const partial=await unpack(await send(url,{...data,right:''}),'three',true);
  assert.equal(JSON.parse(partial['project/story.json']).next.right,null);
  assert.equal((partial['Film.vtt'].toString().match(/ --> /gu)||[]).length,4);
  assert.equal(playCopy(partial).scenes.length,2);
  const shared=await unpack(await send(url,{...data,right:fields.left}),'three',true);
  assert.deepEqual(playCopy(shared).next,{left:1,right:1});
  assert.equal(JSON.parse(shared['project/sets.json']).length,2);
  save({...right.scene,opening:'A second copy appears.'},null,right.id);
  assert.equal((await send(url,data)).status,409);
});

test('a built Three.js story separates reversible decisions, finished play and watching a film',
  {skip:!realVite||!chrome,timeout:240000},async t=>{
  const host=await studio(t);
  const {first,fields}=nextMorning(host);
  const {base,send,accessKey,origin:local}=host;
  const url=base+'/'+first.id+'/paths';
  const files=await unpack(await send(url,{...fields,intent:'three'}),'three',true);
  const {root,workspace}=await extract(t,files);
  const story=JSON.parse(files['project/story.json']);
  story.scenes[1].rightLater=line;
  await writeFile(join(workspace,'story.json'),JSON.stringify(story));
  await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund',{cwd:workspace,timeout:120000,windowsHide:true});
  const {webBuilds,built}=await build(root,workspace);
  const server=createServer((req,res)=>{
    webBuilds.serve(req,res,built,req.url.slice(1),origin,'/').catch(()=>res.writeHead(404).end());
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(local+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:local},maxRedirects:0});
  await page.goto(local+url);
  const set=(key,value)=>page.locator('select[name='+key+']').selectOption(value);
  for(const side of ['left','right'])await set(side,fields[side]);
  const click=s=>page.locator(s).click();
  await click('[data-path-preview]');
  await page.locator('[data-story-run][data-ready]').waitFor();
  await click('[data-path-engines] summary');
  assert.ok(await page.locator('[data-export-paths]').isVisible());
  await set('right','');
  assert.ok(await page.locator('[data-export-paths]').isHidden());
  await page.addInitScript(()=>{
    window.actions=[];
    window.finishes=[];
    window.addEventListener('gamebrain:outcome',event=>{
      window.actions.push({...event.detail});
      event.detail.branch='changed by listener';
    });
    window.addEventListener('gamebrain:complete',event=>window.finishes.push(event.detail));
  });
  await page.goto(origin+'/');
  const visible='[data-stage]:not([hidden]) ';
  const go=key=>click(visible+'[data-'+key+']');
  async function choose(side){
    await go('skip');
    await go('choice='+side);
    await go('next-beat');
    await go('next-beat');
  }
  await page.locator(visible+'[data-stage-picture][data-view=world]').waitFor();
  await click('[data-play-story]');
  await choose('right');
  assert.equal(await page.locator('[data-path-title]').textContent(),postage.title);
  assert.equal(await page.evaluate(()=>window.finishes.length),0);
  await click('[data-reconsider]');
  await go('choice=left');
  await go('next-beat');
  await go('next-beat');
  assert.equal(await page.locator('[data-path-title]').textContent(),register.title);
  await choose('right');
  assert.equal(await page.locator(visible+'[data-line]').textContent(),line);
  const plays=await page.evaluate(()=>window.finishes);
  assert.equal(plays.length,1);
  assert.equal(plays[0].route,'left-right');
  assert.deepEqual(plays[0].choices.map(r=>[r.index,r.branch,r.destination,r.skipped]),[[0,'left',1,false],[1,'right',null,true]]);
  assert.equal(plays[0].choices[1].later,line);
  for(const watch of ['route','story']){
    await click('[data-watch-'+watch+']');
    for(let i=0;i<8;i++)await go('next-beat');
    assert.equal(await page.locator(visible+'[data-line]').textContent(),watch==='route'?line:postage.rightLater);
    assert.equal(await page.evaluate(()=>window.finishes.length),1);
    assert.deepEqual(await page.evaluate(()=>window.actions.slice(-2).map(e=>e.mode)),['film','film']);
  }
  assert.equal(await page.evaluate(()=>window.ran),undefined);
  assert.equal(await page.evaluate(()=>window.actions.length),7);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(join(root,'Play.html')).href);
  await click('[data-play-story]');
  await choose('left');
  await choose('right');
  assert.equal(await page.locator(visible+'[data-line]').textContent(),register.rightLater);
  assert.deepEqual(errors,[]);
});
