import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {createStudioServer} from '../../src/studio-server.mjs';
import {createLibraryFiles} from '../../src/library-files.mjs';
import {motionTools} from '../../src/bloodshot/direct.mjs';

// Exercise the actual private workflow receipt → pinned clip → editor.
// Deliberately leave Bloodshot disabled to test the manual fallback.
export async function tryShot(t,{s:store,p,saved,runner},key){
  const root=await mkdtemp(join(tmpdir(),'gb-film-proposal-'));
  const sourceDirectory=join(root,'video');
  await mkdir(sourceDirectory);
  const libraryFiles=createLibraryFiles({sourceDirectory,storageDirectory:join(root,'library')});
  const accessKey=randomUUID(),film=key==='reframe';
  const workers=motionTools({libraryFiles,scratchRoot:join(root,'clips')});
  const server=createStudioServer({store,accessKey,runner,libraryFiles,...workers}).listen(0,'127.0.0.1');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();
    await done;
    await rm(root,{recursive:true,force:true,maxRetries:4});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p;
  const route=base+'/content/'+(film?'reframe':'details/new');
  const project=store.createProject({title:'Other',creator:'Elsewhere',media:'film',description:'Other film.'});
  const link=route+'?from='+saved.id;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')sent.push([r.url(),r.postData()]);});
  page.setDefaultTimeout(11000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  assert.equal((await page.request.get(origin+link.replace(p,project))).status(),404);
  assert.equal((await page.request.get(origin+link+'&from='+saved.id)).status(),400);
  assert.equal((await page.request.get(origin+link.replace(film?'reframe':'details/new',film?'details/new':'reframe'))).status(),409);
  assert.equal((await page.request.post(origin+link,{headers:{origin},form:{}})).status(),400);
  const qs=k=>page.locator('[data-qs-'+k+']');
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(origin+link);
  assert.equal(await qs('back').getAttribute('href'),base+'/workspace/'+saved.id);
  assert.equal(await qs('form').count(),0);
  const file='local-only.mp4';
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
    'testsrc2=size=352x198:rate=24:duration=4','-c:v','libx264','-threads','1',join(sourceDirectory,file)],{windowsHide:true});
  const {assetId,versionId}=await libraryFiles.attach(file,source=>store.library.save(null,{title:'Pier',label:'Night'},source));
  store.library.pin(p,assetId,versionId);
  await page.goto(origin+route);
  const plan=await qs('plan').getAttribute('href');
  assert.equal(plan,base+'/workspace?job='+key);
  assert.equal((await page.request.get(origin+plan)).status(),200);
  await page.goto(origin+base+'/workspace/'+saved.id);
  await page.locator('a[href="'+link+'"]').first().tap();
  await qs('try').waitFor();
  await fit();
  assert.equal(await qs('sound').inputValue(),'silent');
  assert.equal(await qs('method').inputValue(),'hold');
  assert.equal(await qs('source').inputValue(),versionId);
  assert.match(await qs('offer').innerText(),/Compare three paths needs Bloodshot/);
  await qs('offer').locator('summary').tap();
  assert.equal(await qs('offer').locator('details h3').count(),5);
  assert.match(await qs('offer').innerText(),/Choose the <lamp>/);
  assert.equal(await qs('offer').locator('lamp').count(),0);
  await fit();
  await qs('offer').locator('summary').tap();
  await qs('length').selectOption('2');
  await qs('try').tap();
  assert.equal(await qs('length').inputValue(),'3');
  assert.equal(await qs('size').inputValue(),'32');
  await qs('undo').tap();
  assert.equal(await qs('length').inputValue(),'2');
  assert.equal(await qs('size').inputValue(),'20');
  assert.equal(sent.length,0);
  await qs('try').tap();
  if(!film){
    const found=page.locator('[data-qs-line="found"]');
    await qs('swap').tap();
    assert.equal(await found.inputValue(),'The ferry pulls away.');
    await qs('original').tap();
    assert.equal(await found.inputValue(),'They lower the ramp.');
    await qs('words').check();
    await found.fill('The ferry pulls away.');
    await qs('run').tap();
    assert.equal(sent.length,0);
    await found.fill('The captain\ndrops the ramp.');
    await fit();
  }
  await qs('run').tap();
  await qs('edit').waitFor();
  assert.equal(sent.length,1);
  assert.equal(sent[0][0],origin+route);
  assert.deepEqual([...new URLSearchParams(sent[0][1]).keys()].sort(),['area','frame','length','method','rate','sound','source']);
  const camera=k=>page.locator('[data-rf-'+k+']');
  if(film){
    for(const [k,v] of Object.entries({ratio:'square',camera:'locked',anchor:'5',zoom:'130'}))
      assert.equal(await camera(k).inputValue(),v);
  }else{
    for(const [k,v] of Object.entries({prompt:'Flash the lamp?',found:'The captain drops the ramp.',missed:'The ferry pulls away.'}))
      assert.equal(await page.locator('[data-dt-'+k+']').inputValue(),v);
  }
  assert.equal(await qs('notes').locator('summary').count(),1);
  await fit();
  await qs('change').locator('summary').tap();
  await qs('again').tap();
  await qs('undo').tap();
  await qs('run').tap();
  await qs('edit').waitFor();
  if(film)assert.equal(await camera('ratio').inputValue(),'vertical');
  else assert.equal(await page.locator('[data-dt-prompt]').inputValue(),'What moves through the frame?');
  assert.equal(await qs('notes').locator('summary').count(),0);
  assert.equal(store.workflows.details(p,saved.id).threads.length,1);
  assert.deepEqual(errors,[]);
}
