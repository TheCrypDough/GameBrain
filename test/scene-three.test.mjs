import assert from 'node:assert/strict';
import {test} from 'node:test';
import {exec,execFile} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {studio,unpack} from './fixtures/scene-studio.mjs';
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

async function extract(t,files){
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-three-scene-')));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  for(const [name,body] of Object.entries(files)){
    const target=join(root,name);
    await mkdir(dirname(target),{recursive:true});
    await writeFile(target,body,{flag:'wx'});
  }
  return {root,workspace:join(root,'project')};
}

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
