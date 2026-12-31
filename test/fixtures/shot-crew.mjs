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

import {previewSettings} from './bloodshot.mjs';

async function visit(t,{s:store,p,saved,runner},key){
  const capture=key==='capturemove',film=key==='reframe',print=key==='printmark';
  const root=await mkdtemp(join(tmpdir(),'gb-film-proposal-'));
  const sourceDirectory=join(root,'video');
  await mkdir(sourceDirectory);
  const libraryFiles=createLibraryFiles({sourceDirectory,storageDirectory:join(root,'library')});
  const accessKey=randomUUID();
  const workers=motionTools({libraryFiles,scratchRoot:join(root,'clips'),...(capture||print)&&previewSettings});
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
  const path=capture?'motion/perform':film?'reframe':'details/new';
  const route=base+'/content/'+path;
  const project=store.createProject({title:'Other',creator:'Elsewhere',media:'film',description:'Other film.'});
  const link=route+(print?'?artwork=1&from=':'?from=')+saved.id;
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
  assert.equal((await page.request.get(origin+(print?link.replace('artwork=1&',''):link.replace(path,film?'details/new':'reframe')))).status(),409);
  assert.equal((await page.request.post(origin+link,{headers:{origin},form:{}})).status(),400);
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const file='local-only.mp4';
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
    'testsrc2=size=352x198:rate=24:duration=4','-c:v','libx264','-threads','1',join(sourceDirectory,file)],{windowsHide:true});
  return {base,route,origin,link,page,sent,errors,fit,libraryFiles,sourceDirectory,file,film};
}

// Exercise the actual private workflow receipt → pinned clip → editor.
// Deliberately leave Bloodshot disabled to test the manual fallback.
export async function tryShot(t,ctx,key){
  const {s:store,p,saved}=ctx;
  const {base,route,origin,link,page,sent,errors,fit,libraryFiles,file,film}=await visit(t,ctx,key);
  const qs=k=>page.locator('[data-qs-'+k+']');
  await page.goto(origin+link);
  assert.equal(await qs('back').getAttribute('href'),base+'/workspace/'+saved.id);
  assert.equal(await qs('form').count(),0);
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

export async function tryCaptureCrew(t,ctx){
  const {s,p,saved}=ctx;
  const {base,route,origin,link,page,sent,errors,fit,sourceDirectory,file}=await visit(t,ctx,'capturemove');
  const q=k=>page.locator('[data-'+k+']');
  assert.equal((await page.request.get(origin+route+'/detect.mjs?from='+saved.id)).status(),400);
  await page.goto(origin+route);
  const plan=await q('move-plan').getAttribute('href');
  assert.equal(plan,base+'/workspace?job=capturemove');
  assert.equal((await page.request.get(origin+plan)).status(),200);
  await page.goto(origin+base+'/workspace/'+saved.id);
  await page.locator('a[href="'+link+'"]').first().tap();
  assert.equal(await q('move-back').getAttribute('href'),base+'/workspace/'+saved.id);
  const offer=q('move-offer');
  assert.match(await offer.innerText(),/space above the <hand>/);
  assert.equal(await offer.locator('hand').count(),0);
  await offer.locator('summary').tap();
  assert.equal(await offer.locator('details h3').count(),5);
  for(const width of [1280,375,320]){
    await page.setViewportSize({width,height:812});
    await fit();
  }
  await offer.locator('summary').tap();
  assert.equal(sent.length,0);
  if(previewSettings.executable){
    assert.match(await q('side-note').innerText(),/Right wrist.*left wrist/);
    assert.notEqual(await q('side-note').getAttribute('data-diff'),null);
    await q('reflect').tap();
    assert.match(await q('side-note').innerText(),/right wrist travels/);
    assert.equal(await q('side-note').getAttribute('data-diff'),null);
    await q('solve').tap();
    await q('move-inspect').waitFor({timeout:26000});
    const glb=await q('glb').getAttribute('href');
    assert.equal(await q('move-inspect').innerText(),'Inspect right wrist');
    await q('move-inspect').tap();
    assert.equal(await q('joint').inputValue(),'6');
    assert.match(await q('status').innerText(),/Right wrist .* pixels/);
    const pose=Number(await q('frame').inputValue())+1;
    assert.ok((await q('status').innerText()).includes('at pose '+pose+'.'));
    await q('prev').tap();
    assert.ok((await q('status').innerText()).includes('at pose '+pose+'.'));
    assert.equal(await q('glb').getAttribute('href'),glb);
    assert.ok(await q('undo').isDisabled());
    assert.ok(await q('move-try').isHidden());
    assert.equal(sent.length,1);
    const [[url,data]]=sent;
    assert.equal(url,origin+route);
    assert.deepEqual([...new URLSearchParams(data).keys()].sort(),['style','take']);
    assert.doesNotMatch(data,/courier|wrist/iu);
    await fit();
  }
  if(await q('file').count()){
    const clip=process.env.GAMEBRAIN_TEST_PERFORMANCE_CLIP;
    await q('file').setInputFiles(join(sourceDirectory,file));
    await q('move-try').waitFor();
    await q('rate').selectOption('30');
    await q('start').fill('.75');
    assert.match(await offer.innerText(),/Settle on both heels/);
    await q('move-try').tap();
    assert.match(await q('move-status').innerText(),/fits 4 seconds/);
    assert.equal(await q('duration').inputValue(),'4');
    assert.equal(await q('rate').inputValue(),'12');
    assert.equal(await q('start').inputValue(),'0');
    if(previewSettings.executable)assert.equal(await q('style').inputValue(),'ground');
    await q('move-undo').tap();
    assert.equal(await q('duration').inputValue(),'3');
    assert.equal(await q('rate').inputValue(),'30');
    assert.equal(await q('start').inputValue(),'0.75');
    if(previewSettings.executable)assert.equal(await q('style').inputValue(),'steady');
    if(clip){
      await q('file').setInputFiles(clip);
      await q('move-try').tap();
      await q('trace').tap();
      await q('player').waitFor({timeout:50000});
      assert.ok(await q('move-try').isHidden());
      assert.match(await offer.innerText(),/Check the right wrist/);
      assert.equal(await q('frame').getAttribute('max'),String(Number(await q('duration').inputValue())*12));
    }
    await fit();
    assert.equal(sent.length,previewSettings.executable?1:0);
  }
  assert.equal(s.workflows.details(p,saved.id).threads.length,1);
  assert.deepEqual(errors,[]);
}

export async function tryPrint(t,ctx){
  if(!previewSettings.executable)return;
  const {s,p,saved}=ctx;
  const {origin,base,page,route,link,sent,errors,fit,libraryFiles,file}=await visit(t,ctx,'printmark');
  const qs=k=>page.locator('[data-qs-'+k+']');
  const get=k=>page.locator('[data-su-'+k+']');
  const line=k=>page.locator('[data-qs-line="'+k+'"]');
  await page.goto(origin+link);
  assert.equal(await qs('back').getAttribute('href'),base+'/workspace/'+saved.id);
  assert.equal(await qs('form').count(),0);
  const {assetId,versionId}=await libraryFiles.attach(file,source=>s.library.save(null,{title:'Crest',label:'Pass'},source));
  s.library.pin(p,assetId,versionId);
  await page.goto(origin+route+'?artwork=1');
  const plan=await qs('plan').getAttribute('href');
  assert.equal(plan,base+'/workspace?job=printmark');
  assert.equal((await page.request.get(origin+plan)).status(),200);
  await page.goto(origin+base+'/workspace/'+saved.id);
  await page.locator('a[href="'+link+'"]').first().tap();
  await qs('try').waitFor();
  assert.equal(await qs('source').inputValue(),versionId);
  assert.equal(await qs('method').inputValue(),'surface');
  await page.locator('.gb-coach').tap();
  const guide=page.locator('.gb-tutor');
  assert.equal(await guide.locator('option:checked').innerText(),'Plan a moving print');
  assert.equal(await guide.locator('option').filter({hasText:'Make a playable shot'}).count(),0);
  await guide.locator('[data-next]').tap();
  await guide.getByText('Show me where').tap();
  assert.ok(await qs('try').evaluate(el=>el===document.activeElement));
  assert.match(await qs('kept').innerText(),/Emblem · When answered · When passed/);
  await qs('offer').locator('summary').tap();
  assert.equal(await qs('offer').locator('details h3').count(),6);
  assert.match(await qs('offer').innerText(),/Follow the <gold> stitches/);
  assert.equal(await qs('offer').locator('gold').count(),0);
  await fit();
  await qs('offer').locator('summary').tap();
  await qs('length').selectOption('2');
  await qs('try').tap();
  assert.equal(await qs('length').inputValue(),'3');
  assert.equal(await qs('size').inputValue(),'32');
  await qs('undo').tap();
  assert.equal(await qs('length').inputValue(),'2');
  assert.equal(await qs('size').inputValue(),'48');
  await qs('try').tap();
  await qs('swap').tap();
  assert.equal(await line('action').inputValue(),'Signal the tower');
  assert.equal(await line('found').inputValue(),'You slip through unseen.');
  await qs('original').tap();
  await qs('words').check();
  await line('action').fill('  ');
  await qs('run').tap();
  assert.equal(sent.length,0);
  await line('action').fill('Raise the light');
  await qs('time').fill('11');
  await qs('run').tap();
  await get('title').waitFor({timeout:45000});
  assert.equal(sent.length,1);
  assert.equal(sent[0][0],origin+route);
  assert.deepEqual([...new URLSearchParams(sent[0][1]).keys()].sort(),['area','frame','length','method','rate','sound','source']);
  assert.equal(await get('team').locator('details h3').count(),6);
  for(const [field,value] of Object.entries({preset:'swift',scale:'90',opacity:'85',shade:'65'}))
    assert.equal(await get(field).inputValue(),value);
  await fit();
  await get('movie').tap();
  await get('choice').waitFor({timeout:50000});
  await get('choice').tap();
  for(const [field,value] of Object.entries({action:'Raise the light',prompt:'Risk a signal?',found:'One hundred lights answer.',missed:'You slip through unseen.'}))
    assert.equal(await get(field).inputValue(),value);
  await fit();
  assert.equal(sent.length,1);
  assert.equal(s.workflows.details(p,saved.id).threads.length,1);
  assert.deepEqual(errors,[]);
}
