import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {renderGlb} from '../src/cast/glb-worker.mjs';
import {encodePng} from '../src/png.mjs';
import {audibleFrames} from '../src/figure/inside-save.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {coverage,shot,stageTime,avatarFor,plateFor} from '../src/figure/stage.mjs';
import {stageProfile} from '../src/figure/stage-style.mjs';

test('dialogue outside the playable frame ranges is omitted',()=>{
  const plan={...coverage(),shots:[shot('a',5),shot('a',4),shot('a',3)]};
  const play=firstPlay(plan);
  play.at=2;
  play.left.first=play.left.last=-1;
  assert.deepEqual([...audibleFrames(stageTime(plan),play)],[1,1,1,0,0,0,0,0,0,1,1,1]);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a Film stage revision keeps its choices and plays offline with a background and shared GLB',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:96000},async t=>{
  const s=openStudio(':memory:'),key=randomUUID();
  const tmp=await mkdtemp(join(tmpdir(),'gb-inside-'));
  const builds=join(tmp,'builds'),webBuilds=createWebBuilds({storageDirectory:builds});
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmp,'library')});
  const server=createStudioServer({store:s,accessKey:key,webBuilds,libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{
    try{await app?.close();}finally{
      server.closeAllConnections();server.close();s.close();
      await rm(tmp,{recursive:true,force:true,maxRetries:4});
    }
  });
  await once(server,'listening');
  const create=()=>s.createProject({title:'Private scene',creator:'Creator',description:'Private notes',media:'film'});
  const p=create(),other=create();
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const base=origin+'/studio/projects/'+p;
  const send=(target,body)=>fetch(target,{method:body?'POST':'GET',redirect:'manual',headers:{origin,cookie,accept:'application/json'},
    ...(body&&{body:new URLSearchParams({data:JSON.stringify(body)})})});
  async function pin(filename,bytes){
    const [pin]=await libraryFiles.retainGeneratedSet([{filename,bytes}],([file])=>[
      s.library.save(null,{title:'Private library',label:'Raw take'},file)]);
    s.library.pin(p,pin.assetId,pin.versionId);
    return pin.versionId;
  }
  const photo=await pin('hidden.png',Buffer.concat([encodePng(16,8,Buffer.alloc((16*3+1)*8)),Buffer.from('PRIVATE_PIXELS_SUFFIX')]));
  const actor=await pin('hidden.glb',await renderGlb({figure:{...defaultFigure,motion:'run'},game:true}));
  const cast=k=>s.actors.save(p,{id:randomUUID(),data:{...s.filmStage.standIn(k).data,name:'Private name '+k},workflow:null,design:null,previous:null}).id;
  const a=cast('a'),b=cast('b'),plan=coverage(true);
  plan.shots=[shot('a',9),shot('stage',8),shot('b',10)];
  plan.title='Private film title';plan.set='photo';plan.plate=plateFor(photo);
  plan.a.avatar={...avatarFor(actor),motion:1};
  plan.b.avatar={...avatarFor(actor),motion:2};
  plan.style=stageProfile('anime');
  const scene=s.filmStage.save(p,a,{id:randomUUID(),plan,partner:b});
  const entry=base+'/actors/'+a+'/stage/'+scene+'/inside';
  const settings=firstPlay(plan);
  settings.name='A </script> & <b>different</b> ending';
  const body={request:randomUUID(),settings,label:'Private label',include:true};
  assert.equal((await send(entry.replace(p,other),body)).status,404);
  assert.equal((await send(entry,{...body,include:false})).status,400);
  assert.equal((await send(entry,{...body,settings:{...settings,at:28}})).status,400);
  const result=await send(entry,body);
  const message=await result.text();
  assert.equal(result.status,201,message.slice(-250));
  const {id}=JSON.parse(message);
  assert.equal((await (await send(entry,body)).json()).id,id);
  assert.equal((await send(entry,{...body,label:'Different'})).status,409);
  assert.equal(s.filmStage.interactive(p,a,scene).length,1);
  const second=s.filmStage.save(p,a,{id:randomUUID(),plan,partner:b});
  assert.equal((await send(entry.replace(scene,second)+'?revision='+id)).status,404);
  const saved=s.revisionWebBuild(p,id);
  assert.deepEqual(saved.build.inside.settings,settings);
  assert.equal(saved.build.provenance.offlineHtml,true);
  const file=join(tmp,'interactive.html');
  const asset=await send(base+'/revisions/'+id+'/play/export?format=html');
  assert.equal(asset.status,200);
  const bytes=Buffer.from(await asset.arrayBuffer());
  assert.ok(bytes.equals(await readFile(join(builds,saved.build.id,'index.html'))));
  await writeFile(file,bytes);
  const html=bytes.toString();
  assert.equal(html.match(/data-slot="a b"/gu)?.length,1);
  const image=html.match(/data-slot="plate" data-type="image\/png">([^<]+)</u);
  assert.ok(image&&!Buffer.from(image[1],'base64').includes('PRIVATE_PIXELS_SUFFIX'));
  for(const value of [p,scene,a,b,photo,actor,id,body.request,body.label,plan.title,'Private name','Private library',
    'hidden.png','hidden.glb','A </script>','unsafe-inline'])assert.ok(!html.includes(value),value);
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(26000);
  const issues=[];
  page.on('request',r=>{if(/^https?:/u.test(r.url()))issues.push(r.url());});
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,180));});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(()=>document.querySelector('[data-ip-mode]')||document.querySelector('[data-ip-problem]').textContent);
  assert.equal(await page.locator('[data-ip-problem]').innerText(),'',issues.join(' '));
  assert.equal(await page.title(),settings.name);
  await page.locator('[data-ip-skip]').tap();
  await page.locator('[data-ip-left]').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
  await page.locator('[data-ip-choose]').tap();
  await page.locator('[data-ip-mode=done]').waitFor();
  assert.ok((await page.locator('[data-ip-clock]').innerText()).includes('Shot 2'));
  assert.deepEqual(issues,[]);
});
