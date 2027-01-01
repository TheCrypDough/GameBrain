import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {bodyPoints,observations,validateMotion,wave} from '../src/bloodshot/pose-take.mjs';
import {gestureJoint,leadingJoint} from '../src/bloodshot/shot-roles.mjs';
import {compareSides,reflectTake,opposite} from '../src/bloodshot/pose-sides.mjs';
import {imagePoint,correction,worstFit} from '../src/bloodshot/pose-adjust.mjs';
import {installedPose,poseComponent,components} from '../src/bloodshot/pose-tools.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';

const native=!!previewSettings.executable,chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const path=p=>'/studio/projects/'+p+'/content/motion/perform';
const fields={take:JSON.stringify(wave()),style:'steady'};

async function rehearsal(t,worker=true){
  const home=await mkdtemp(join(tmpdir(),'gb-gesture-'));
  t.after(()=>rm(home,{recursive:true,force:true,maxRetries:4}));
  const storageDirectory=join(home,'assets'),scratchRoot=join(home,'scratch');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const h=await studio(t,{libraryFiles,...worker&&motionTools({libraryFiles,scratchRoot,...previewSettings})});
  return {...h,scratchRoot,storageDirectory,url:path(h.p)};
}

test('a conflicting lead is a local observation and a two-sided action stays open',()=>{
  const left=wave(),right=reflectTake(left);
  assert.deepEqual(compareSides(left),{k:5,i:35});
  assert.deepEqual(compareSides(right),{k:6,i:35});
  assert.deepEqual(compareSides(right,6),compareSides(right));
  const both=structuredClone(left);
  for(const [i,row] of both.frames.entries()){
    row[6]=right.frames[i][6];row[2]=right.frames[i][2];
  }
  assert.equal(compareSides(both),undefined);
  const pan=structuredClone(left);
  pan.frames=pan.frames.map((_,i)=>left.frames[0].map(([x,y,...rest])=>[x+2*i,y,...rest]));
  assert.equal(compareSides(pan),undefined);
  pan.frames[17][5][1]-=180;
  assert.equal(compareSides(pan),undefined);
  const hidden=structuredClone(left);
  for(const row of hidden.frames.slice(0,31))row[6][5]=.2;
  assert.equal(compareSides(hidden),undefined);
  assert.equal(compareSides({...left,frames:left.frames.map((row,i)=>i%2?row:null)}),undefined);
  assert.equal(gestureJoint('Her right hand signals a stop.'),'Right wrist');
  assert.equal(gestureJoint('Plant the left foot.'),'Left ankle');
  for(const text of ['No right hand.','Swap the left wrist and right elbow.','Look left.','Both hands rise.'])
    assert.equal(gestureJoint(text),undefined);
  assert.equal(leadingJoint([{label:'Gesture',proposal:'Left hand'}]),undefined);
  assert.equal(leadingJoint([{label:'Gesture',proposal:'Left hand',fixed:true}]),'Left wrist');
});

test('reflecting a trace swaps sides, depth axes and reconstructed ears without touching the source',()=>{
  const src=wave();
  src.frames[0]=null;
  src.frames[1][0].splice(6,6,.75,.15,.5,.45,-.2,.8);
  src.frames[2][0].splice(6);
  const snapshot=structuredClone(src);
  const right=reflectTake(src);
  assert.deepEqual(src,snapshot);
  assert.equal(right.frames[0],null);
  assert.equal(right.frames[2][0].length,6);
  assert.deepEqual(right.frames[1][0].slice(6),[.75,-.15,-.5,-.45,-.2,.8]);
  const a=observations(src),b=observations(right);
  const pairs=[[0,0],[7,8],[8,7],[15,16],[16,15],[25,26],[30,29],[32,31]];
  for(const [i,j] of pairs){
    const [x,y,X,Y,Z,confidence]=a.frames[1][i];
    const [u,v,U,V,W,score]=b.frames[1][j];
    assert.ok(Math.abs(x+u-(src.width-1))<.0001);
    assert.equal(X+U,0);
    assert.deepEqual([v,V,W,score],[y,Y,Z,confidence]);
  }
  assert.deepEqual(reflectTake(right),src);
  assert.equal(opposite(opposite(5)),5);
  const edge=structuredClone(src);
  edge.frames[9][16][0]=src.width*2;
  validateMotion(reflectTake(edge));
});

test('an observation keeps a centre and directions without individual facial or finger positions',()=>{
  const pixels=Array.from({length:33},(_,i)=>({x:i/40,y:i/80,visibility:.93}));
  const world=pixels.map(p=>({...p,z:.44566}));
  const observed=bodyPoints({landmarks:[pixels],worldLandmarks:[world]},800,720);
  assert.equal(observed.length,17);
  assert.deepEqual(observed[0].slice(0,2),[150,67.5]);
  assert.equal(observed[0].length,12);
  assert.deepEqual(observed[1],[220,99,.275,-.1375,-.44566,.93]);
  assert.equal(bodyPoints({landmarks:[pixels,pixels]},800,720),null);
  const take=wave();
  take.frames[0]=observed;
  const out=observations({...take,filename:'private.mp4'});
  assert.equal(out.frames[0].length,33);
  assert.equal(out.filename,undefined);
  for(const n of [1,2,3,4,5,6,9,10,17,18,19,20,21,22])assert.ok(out.frames[0][n].every(x=>x===0));
  assert.notEqual(out.frames[0][7][0],pixels[7].x*800);
  for(const diff of [{fps:121},{width:8000},{height:-1},{frames:take.frames.slice(0,48)},
    {frames:Array(194).fill(observed)},{frames:Array(56).fill(null)},{frames:[...Array(14).fill(null),...take.frames]},
    {frames:[...take.frames,[]]}])assert.throws(()=>validateMotion({...take,...diff}));
  assert.equal(validateMotion({...take,frames:[null,...take.frames]}).worst,17);
});

test('manual correction changes one observed joint, preserves depth and never counts a tap in a side bar',()=>{
  const move=wave(),box={left:25,top:15,width:800,height:360};
  assert.equal(imagePoint(move,box,80,165),null);
  assert.deepEqual(imagePoint(move,box,405,165),[360,300]);
  const next=correction(move,18,5,360,300);
  assert.equal(next.frames[17],move.frames[17]);
  assert.notEqual(next.frames[18],move.frames[18]);
  assert.deepEqual(next.frames[18][5],[360,300,...move.frames[18][5].slice(2,5),1]);
  assert.equal(correction(next,18,1,8,9),undefined);
  const projected=next.frames.map(()=>Array(18).fill([0,0]));
  projected[18][6]=[2000,0];
  const peak=worstFit(next,projected);
  assert.equal(peak.i,18);
  assert.equal(peak.k,5);
});

test('a private project can practise without the tools and never falls back to a cloud detector',async t=>{
  const {url,send}=await rehearsal(t,false);
  const response=await send(url);
  const page=await response.text();
  assert.match(page,/Practice wave/u);
  assert.doesNotMatch(page,/data-solve|https?:\/\/[^" ]+\.task/u);
  assert.doesNotMatch(response.headers.get('content-security-policy'),/unsafe-eval/);
  assert.notEqual((await send(url,fields,false)).status,200);
  assert.equal((await send(url,fields,true,'https://other.invalid')).status,403);
  assert.equal((await send(url,fields)).status,409);
  assert.equal((await send(url+'/constructor')).status,404);
  assert.equal((await send(url+'/detector.py')).status,404);
  assert.notEqual((await send(url+'/detect.mjs',null,false)).status,200);
  assert.match((await send(url+'/detect.mjs')).headers.get('content-security-policy'),/wasm-unsafe-eval/);
  assert.equal(await poseComponent(null,'pose.task'),null);
  if(installedPose())for(const name of Object.keys(components)){
    const res=await send(url+'/'+name);
    assert.equal(res.status,200);
    assert.equal((await res.arrayBuffer()).byteLength,components[name][0]);
  }
});

test('real fit binds 73 poses, keeps just the reviewed actor once and respects project boundaries',
  {skip:!native,timeout:95000},async t=>{
  const {url,p,other,send,store,storageDirectory,scratchRoot}=await rehearsal(t);
  assert.equal((await send(url,{...fields,style:'--viewer'})).status,400);
  assert.equal((await send(url,{...fields,take:'{}'})).status,400);
  assert.equal((await send(url,{...fields,meta:'other'})).status,400);
  const out=await send(url,fields);
  assert.equal(out.status,200);
  const move=await out.json();
  assert.equal(move.frames,73);
  assert.equal(move.fps,24);
  assert.equal(move.projection.length,73);
  assert.equal(move.projection[0].length,18);
  const bytes=Buffer.from(move.glb,'base64');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),move.digest);
  assert.match(Buffer.from(move.bvh,'base64').toString(),/ROOT Hips[\s\S]*Frames: 73/u);
  const pin={...fields,keep:move.digest,title:'Open gate'};
  assert.equal((await send(url,{...pin,keep:'1'.repeat(64)})).status,409);
  assert.equal((await send(url,{...pin,take:JSON.stringify(correction(wave(),23,5,512,160))})).status,409);
  assert.deepEqual(store.library.projectAssets(p),[]);
  const saved=await (await send(url,pin)).json();
  assert.deepEqual(await(await send(url,pin)).json(),saved);
  assert.equal(store.library.projectAssets(p).length,1);
  const v=saved.versionId;
  const film=id=>'/studio/projects/'+id+'/film-stage?performance='+v;
  assert.equal((await send(film(p))).status,200);
  assert.equal((await send(film(other))).status,409);
  assert.deepEqual(await readdir(storageDirectory),[v]);
  assert.equal(store.library.performanceModel(p,v).sha256,move.digest);
  assert.ok(['0.1.1','0.1.2'].includes(move.release));
  assert.equal(store.library.projectAssets(p)[0].tool,'Bloodshot '+move.release+' · Performance');
  assert.equal(store.library.performances(p)[0].version_id,v);
  store.library.unpin(p,v);
  assert.equal((await send(film(p))).status,409);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('the phone can fit, step, correct, undo and direct a reviewed performance without uploading the video',
  {skip:!native||!chrome,timeout:100000},async t=>{
  const {url,p,store,origin,accessKey}=await rehearsal(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(17000);
  const faults=[],bodies=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))faults.push('offsite');
    if(r.url()===origin+url&&r.method()==='POST')bodies.push(new URLSearchParams(r.postData()));
  });
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  await page.goto(origin+url);
  const q=k=>page.locator('[data-'+k+']');
  const clip=process.env.GAMEBRAIN_TEST_PERFORMANCE_CLIP;
  if(clip){
    await q('file').setInputFiles(clip);
    await q('trace').waitFor();
    await q('rate').selectOption('12');
    await q('trace').tap();
    await q('solve').waitFor({timeout:50000});
    assert.equal(bodies.length,0);
    assert.match(await q('status').innerText(),/Review the trace/);
  }
  await q('solve').tap();
  await q('turn').waitFor();
  assert.deepEqual([...bodies[0].keys()],['style','take']);
  assert.deepEqual(Object.keys(JSON.parse(bodies[0].get('take'))).sort(),['fps','frames','height','width']);
  const src=await q('glb').getAttribute('href');
  assert.match(src,/^blob:/);
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await q('turn').tap();
  assert.equal(await q('turn').innerText(),'Front view');
  await q('only').tap();
  assert.ok(await q('source').isHidden());
  await q('gap').tap();
  assert.ok(await q('source').isVisible());
  await q('edit').locator('summary').tap();
  const before=await q('place').innerText();
  await page.getByRole('button',{name:'Nudge up'}).tap();
  assert.ok(await q('export').isHidden());
  assert.notEqual(await q('place').innerText(),before);
  await q('undo').tap();
  assert.equal(await q('place').innerText(),before);
  await q('solve').tap();
  await q('save').waitFor();
  assert.equal(bodies[1].get('take'),bodies[0].get('take'));
  await q('save').tap();await q('film').waitFor();
  const pin=store.library.projectAssets(p)[0];
  assert.equal(pin.filename,'performance.glb');
  assert.equal(bodies[2].get('keep'),store.library.performanceModel(p,pin.version_id).sha256);
  await q('film').tap();
  const motion=page.locator('[data-fs-act="a"]');
  await page.waitForFunction(()=>document.querySelector('[data-fs-act="a"]')?.value==='1');
  assert.equal(await page.locator('[data-fs-avatar="a"]').inputValue(),pin.version_id);
  assert.ok((await motion.locator('option').count())>=2);
  await q('fs-time').fill('25');
  assert.deepEqual(faults,[]);
});

test('side review preserves manual edits across a flip and only fits the chosen version',
  {skip:!native||!chrome,timeout:90000},async t=>{
  const {origin,url,accessKey,store,p}=await rehearsal(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(17500);
  const faults=[],sent=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))faults.push('offsite');
    if(r.url()===origin+url&&r.method()==='POST')sent.push(new URLSearchParams(r.postData()));
  });
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  await page.goto(origin+url);
  const q=k=>page.locator('[data-'+k+']');
  assert.match(await q('side-note').innerText(),/left wrist/);
  await q('reach').tap();
  assert.equal(await q('frame').inputValue(),'35');
  await q('edit').locator('summary').tap();
  const initial=await q('place').innerText();
  await page.getByRole('button',{name:'Nudge right'}).tap();
  await q('reflect').tap();
  assert.equal(await q('joint').inputValue(),'6');
  assert.match(await q('side-note').innerText(),/right wrist/);
  await page.getByRole('button',{name:'Nudge up'}).tap();
  await q('reflect').tap();
  await q('undo').tap();
  assert.notEqual(await q('place').innerText(),initial);
  await q('reflect').tap();
  await q('undo').tap();
  await q('reflect').tap();
  assert.equal(await q('place').innerText(),initial);
  assert.equal(sent.length,0);
  await q('solve').tap();await q('save').waitFor();
  const first=JSON.parse(sent[0].get('take'));
  assert.deepEqual(first,JSON.parse(JSON.stringify(wave())));
  await q('save').tap();await q('film').waitFor();
  const before=store.library.projectAssets(p)[0];
  await q('reflect').tap();
  assert.equal(sent.length,2);
  assert.ok(await q('export').isHidden());
  assert.equal(await q('glb').getAttribute('href'),null);
  await q('solve').tap();await q('save').waitFor();
  assert.deepEqual(JSON.parse(sent[2].get('take')),JSON.parse(JSON.stringify(reflectTake(first))));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('title').fill('Answer with the right hand');
  await q('save').tap();await q('film').waitFor();
  assert.notEqual(sent[1].get('keep'),sent[3].get('keep'));
  assert.equal(store.library.projectAssets(p).length,2);
  assert.equal(store.library.performanceModel(p,before.version_id).sha256,sent[1].get('keep'));
  await q('demo').tap();
  assert.equal(await q('reflect').getAttribute('aria-pressed'),'false');
  assert.equal(await q('video').getAttribute('data-reflected'),null);
  assert.deepEqual(faults,[]);
});
