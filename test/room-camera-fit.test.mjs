import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {landmark,closeView} from '../src/rooms/camera-inspection.mjs';
import {screenPoint,matchInput,matchingArgs,matchedCamera,cameraReading} from '../src/rooms/camera-fit.mjs';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';

const prior={east:-.6,north:-4,height:1.5,fov:73,pitch:-4,heading:8};
const goal={east:-.36,north:-4.35,height:1.62,fov:65,pitch:-5,heading:5};
const xyz=[[-1,0,0],[2,0,0],[2,2,0],[-1,2,0],[-2,0,-2],[1,1,-2],[3,3,-2],[-2,3,-2]];
const size=[1024,576];
const pairs=xyz.map(q=>[...q,...screenPoint(goal,q,size)]);
const input=matchInput(prior,size,pairs,false);

test('fit a room lens with numeric landmarks and reserve a genuinely separate check',()=>{
  assert.equal(input.points.length,7);
  const args=matchingArgs(input);
  assert.ok(!args.includes('--lock-fov'));
  assert.equal(args[args.indexOf('--points')+1].split(';').length,7);
  assert.ok(matchingArgs({...input,locked:true}).includes('--lock-fov'));
  const fit=matchedCamera({eye:[-.36,1.62,4.35],target:[-.012704,1.271377,.380387],fov_y_deg:39.4305},input);
  for(const k in goal)assert.ok(Math.abs(fit[k]-goal[k])<.0001,k);
  const reading=cameraReading(fit,pairs,size);
  assert.ok(reading.usable&&reading.rms<.001&&reading.check<.001);
  const off=structuredClone(pairs);
  off.at(-1)[3]+=100;
  assert.deepEqual(matchInput(prior,size,off,false),input);
  const second=cameraReading(fit,off,size);
  assert.ok(!second.usable&&second.check>99&&second.worst===7&&second.rms===reading.rms);
});

test('choose details and widen a close view enough to include both sides of a bad pair',()=>{
  const reading={...cameraReading(goal,pairs,size),camera:goal};
  const lengths=pairs.map(([x,y,z])=>Math.hypot(x-goal.east,y-goal.height,z+goal.north));
  assert.equal(landmark(reading,pairs,'Farthest detail'),lengths.indexOf(Math.max(...lengths)));
  assert.equal(landmark(reading,pairs,'Nearest detail'),lengths.indexOf(Math.min(...lengths)));
  assert.equal(landmark(reading,pairs,'Last pair'),pairs.length-1);
  assert.equal(landmark(reading,pairs,'4'),4);
  const item=closeView(goal,pairs[0],size,'4×');
  assert.equal(item.scale,4);
  assert.deepEqual(item.hit,item.tap);
  const side=closeView(goal,[...xyz[0],size[0]-3,30],size,'4×');
  assert.ok(side.scale<2&&side.scale>=1);
  for(const p of [side.tap,side.hit])assert.ok(p.every((x,i)=>x>=0&&x<=size[i]));
  const back=closeView(goal,[0,0,10,300,20],size,'4×');
  assert.equal(back.hit,null);
  assert.ok(back.tap.every((x,i)=>x>=0&&x<=size[i]));
});

test('refuse degenerate, malformed or offscreen correspondences before invoking Bloodshot',()=>{
  const bad=[{points:pairs.slice(0,5)},{points:[...pairs,...pairs]},{view:[0,1,0,0,0,NaN]},
    {view:[0,1,0,0,0,46]},{size:[0,0]},{size:[1024,2000]},{size:[1024,600.3]},
    {locked:'--json'},{photo:'secret'},{points:input.points.map(row=>row.map(String))},
    {points:input.points.map(row=>[...row.slice(0,3),300,300])},{points:[...input.points,input.points[0]]}];
  for(const spec of bad)assert.throws(()=>matchingArgs({...input,...spec}));
  const flat=input.points.map(([x,y,z,u,v])=>[x,y,-1,u,v]);
  assert.throws(()=>matchingArgs({...input,points:flat}),/different heights/);
  const frame={eye:[0,1,5],target:[0,1,4],fov_y_deg:32};
  for(const overrides of [{eye:[0,20,0]},{eye:[0,NaN,4]},{target:[0,1,8]},{target:[0,1,5]},{fov_y_deg:150}])
    assert.throws(()=>matchedCamera({...frame,...overrides},input));
  assert.throws(()=>matchedCamera(frame,{...input,locked:true}));
});

test('native fit recovers a translated, tilted camera and verifies a held point without staging pictures',
  {skip:!previewSettings.executable},async t=>{
    const root=await mkdtemp(join(tmpdir(),'gb-room-lens-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    const {cameraFit}=motionTools({...previewSettings,scratchRoot:root});
    const response=new EventEmitter();
    let checks=0;
    const solve=data=>cameraFit({alignment:JSON.stringify(data),response,check(){checks++;}});
    for(const params of [input,matchInput({...prior,fov:goal.fov},size,pairs,true)]){
      const camera=await solve(params);
      const reading=cameraReading(camera,pairs,size);
      assert.ok(reading.rms<.005&&reading.check<.005);
      for(const k in goal)assert.ok(Math.abs(camera[k]-goal[k])<.001,k);
    }
    assert.ok(checks>=6);
    await assert.rejects(solve({...input,locked:'no'}),/Choose a view/);
    assert.equal(response.listenerCount('close'),0);
    assert.deepEqual(await readdir(root),[]);
  });

async function roomHost(t,enabled){
  const root=await mkdtemp(join(tmpdir(),'gb-camera-taps-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:join(root,'library')});
  const h=await studio(t,{libraryFiles,...enabled&&motionTools({libraryFiles,scratchRoot:root,...previewSettings})});
  return {...h,path:'/studio/projects/'+h.p+'/places/design/layout'};
}

test('a private camera match is optional and refuses extra fields or query settings',async t=>{
  const h=await roomHost(t,true);
  const url=h.path+'/camera',body={alignment:JSON.stringify(input)};
  assert.equal((await h.send(url,body,false)).status,401);
  assert.equal((await h.send(url,body,true,'https://other.invalid')).status,403);
  for(const error of [await h.send(url),await h.send(url+'?file=test',body)]){
    assert.equal(error.status,405);
    assert.match(error.headers.get('cache-control'),/no-store/);
  }
  if(previewSettings.executable){
    for(const invalid of [{...body,file:'picture'},{alignment:'{'},{alignment:JSON.stringify({...input,dir:'user-text'})}])
      assert.equal((await h.send(url,invalid)).status,400);
    const match=await h.send(url,body);
    assert.equal(match.status,200);
    const {camera}=await match.json();
    assert.deepEqual(Object.keys(camera).sort(),Object.keys(goal).sort());
    assert.ok(cameraReading(camera,pairs,size).check<.005);
    assert.equal(h.store.library.places.rooms.latest(h.p,'design'),null);
  }
  const disabled=await roomHost(t,false);
  assert.equal((await disabled.send(disabled.path+'/camera',body)).status,409);
  assert.doesNotMatch(await (await disabled.send(disabled.path)).text(),/data-camera-open/);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a local photo remains in the browser through a failed check, correction, walk and saved camera mark',
  {skip:!chrome||!previewSettings.executable,timeout:100000},async t=>{
    const {path,p,store,accessKey,origin}=await roomHost(t,true);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const errors=[],posts=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(18000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const q=k=>page.locator('[data-rooms] [data-camera-'+k+']');
    const click=name=>page.locator('[data-rooms]').getByRole('button',{name,exact:true}).tap();
    await page.goto(origin+path+'#match-camera');
    await q('dialog').waitFor();
    const bytes=Buffer.from(await q('scene').evaluate(el=>el.toDataURL().split(',')[1]),'base64');
    page.on('request',r=>{if(r.method()==='POST')posts.push({url:r.url(),body:r.postData()});});
    await q('file').setInputFiles({name:'private still.png',mimeType:'image/png',buffer:bytes});
    await q('target').waitFor();
    const point=async(name,x,y)=>{
      const [w,h]=await q(name).evaluate(el=>[el.clientWidth,el.clientHeight]);
      await q(name).tap({position:{x:w*x,y:h*y}});
    };
    const picks=[[.12,.18],[.85,.89],[.42,.63],[.69,.18],[.12,.89],[.57,.89],[.42,.18],[.57,.36],[.27,.49]];
    for(const [i,[x,y]] of picks.entries()){
      await point('scene',x,y);
      assert.match(await q('step').textContent(),/same spot/);
      await point('target',i===8?.83:x,y);
    }
    assert.equal(posts.length,0);
    await q('run').tap();
    await q('review').waitFor();
    assert.equal(await q('film').isDisabled(),true);
    assert.equal(await q('walk').isDisabled(),true);
    assert.equal(await q('worst').textContent(),'Fix pair 9');
    assert.ok(await q('answer').isHidden()&&await q('practice').isHidden());
    await q('tools').locator('summary').tap();
    await q('zoom').selectOption('4×');
    await q('light').selectOption('Lift dark areas');
    await q('color').selectOption('Black and white');
    assert.equal(await q('detail').inputValue(),'Largest miss');
    assert.match(await q('observation').textContent(),/Pair 9 \(check\).*to fit both marks/);
    assert.equal(await q('film').isDisabled(),true);
    assert.equal(await q('walk').isDisabled(),true);
    await q('correct').tap();
    assert.match(await q('step').textContent(),/Fix pair 9/);
    await point('scene',.27,.49);
    await point('target',.27,.49);
    await q('run').tap();
    await q('review').waitFor();
    assert.equal(posts.length,2);
    assert.deepEqual(posts[0],posts[1]);
    assert.equal(posts[0].url,origin+path+'/camera');
    const spec=JSON.parse(new URLSearchParams(posts[0].body).get('alignment'));
    assert.deepEqual(Object.keys(spec).sort(),['locked','points','size','view']);
    assert.equal(spec.points.length,8);
    assert.ok(spec.points.every(row=>row.length===5&&row.every(Number.isFinite)));
    assert.doesNotMatch(posts[0].body,/private|still|base64|data:|\\.png/);
    await q('walk').tap();
    assert.equal(store.library.places.rooms.latest(p,'design'),null);
    await q('open').tap();
    await q('demo').tap();
    await q('run').tap();
    await q('review').waitFor();
    assert.ok(parseFloat(await q('check').textContent())<.1);
    for(const width of [320,1280,375]){
      await page.setViewportSize({width,height:812});
      assert.ok(await q('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    }
    await q('mark').selectOption('1');
    await q('film').tap();
    await click('Undo');
    await click('Redo');
    await click('Save plan');
    await page.locator('[data-rooms] [data-message]').getByText(/Saved v1/).waitFor();
    const {plan}=store.library.places.rooms.latest(p,'design');
    assert.equal(plan.stops.length,5);
    assert.equal(plan.stops[1].seconds,3.5);
    assert.ok(Math.abs(plan.stops[1].fov-67.68)<.6);
    assert.equal(plan.stops[0].fov,70);
    assert.doesNotMatch(JSON.stringify(plan),/base64|private still|alignment|\\.png/);
    assert.deepEqual(errors,[]);
  });

test('camera lessons follow the open dialog, repair just the independent point and return keyboard focus',
  {skip:!chrome||!previewSettings.executable,timeout:90000},async t=>{
    const {path,p,store,accessKey,origin}=await roomHost(t,true);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(16000);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+path+'#match-camera');
    const q=k=>page.locator('[data-rooms] [data-camera-'+k+']');
    page.on('request',r=>{if(r.method()==='POST')requests.push(r.url());});
    const help=page.locator('dialog.gb-tutor[open]');
    const open=async label=>{
      await q('guide').tap();
      await help.waitFor();
      assert.equal(await help.locator('select').first().locator('option:checked').textContent(),label);
      assert.doesNotMatch(await help.locator('select').first().textContent(),/Review a camera proposal/);
    };
    await open('Match a photo');
    await help.locator('.gb-actions button').tap();
    assert.ok(await q('practice').evaluate(el=>el===document.activeElement));
    await q('practice').tap();
    await q('run').tap();
    await q('answer').waitFor();
    assert.ok(await q('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    const angle=await q('angle').textContent(),error=await q('error').textContent();
    assert.ok(parseFloat(await q('check').textContent())>300);
    assert.ok(await q('film').isDisabled()&&await q('walk').isDisabled()&&await q('team').isHidden());
    await open('Check the camera');
    await help.locator('[data-next]').tap();
    await help.locator('[data-next]').tap();
    await help.locator('.gb-actions button').tap();
    assert.ok(await q('answer').evaluate(el=>el===document.activeElement));
    await q('answer').tap();
    assert.ok(parseFloat(await q('check').textContent())<.1);
    assert.equal(await q('angle').textContent(),angle);
    assert.equal(await q('error').textContent(),error);
    assert.ok(await q('answer').isHidden()&&await q('film').isEnabled());
    await q('team').locator('summary').tap();
    await open('Ask the camera crew');
    await help.locator('.gb-specialist summary').tap();
    // The menu is created by the native details toggle event.
    await help.locator('.gb-specialist select[name=recipient]').waitFor();
    const picks=await help.locator('.gb-specialist select[name=recipient] optgroup').first()
      .locator('option').evaluateAll(options=>options.map(option=>option.value));
    assert.ok(picks.includes('platefit')&&picks.includes('@photoreal-integration-supervisor'));
    await page.keyboard.press('Escape');
    assert.ok(await q('dialog').isVisible()&&await q('guide').evaluate(el=>el===document.activeElement));
    assert.equal(store.library.places.rooms.latest(p,'design'),null);
    assert.deepEqual(requests,[origin+path+'/camera']);
    assert.deepEqual(errors,[]);
  });
