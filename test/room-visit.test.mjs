import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { observatory } from '../src/rooms/practice.mjs';
import { empty,addRoom,addOpening } from '../src/rooms/plan.mjs';
import { previewSize } from '../src/rooms/visit-preview.mjs';
import { sparseCapture } from '../src/reconstruction/coverage.mjs';
import { packageVisit } from '../src/rooms/visit.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const settings={time:'sunset',quality:'full',coast:true,label:'The Tide Room'};
async function folder(t){
  const root=await mkdtemp(join(tmpdir(),'gb-visit-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  return root;
}

test('the playable page includes the stripped plan, an original camera cue and no external scripts or source identifiers',async()=>{
  const plan=observatory();
  plan.name=plan.source='the-private-address';
  plan.props[2].id='hiddentoken';
  const file=await packageVisit({plan,settings});
  const html=file.toString();
  assert.match(html,/Content-Security-Policy/u);
  assert.match(html,/default-src 'none'/u);
  assert.doesNotMatch(html,/<script[^>]+src=|the-private-address|hiddentoken/u);
  const entry=k=>Buffer.from(html.split('id="file:'+k+'">')[1].split('<')[0],'base64');
  const data=JSON.parse(entry('visit.json'));
  assert.equal(data.label,'The Tide Room');
  assert.equal(data.plan.sheet,null);
  assert.equal(data.plan.anchor,undefined);
  assert.equal(data.credit,undefined);
  assert.equal(data.scan,undefined);
  assert.doesNotMatch(JSON.stringify(data),/the-private-address|hiddentoken/u);
  assert.equal(entry('sound.bin').length,44+288*2000*2);
  assert.ok(entry('sound.bin').subarray(44).some(v=>v!==0));
  assert.ok(file.length<5*1024*1024);
});

async function launch(t,config,{phone=false,disableGPU=false}={}){
  const root=await folder(t),file=join(root,'visit.html');
  await writeFile(file,await packageVisit(config));
  const {chromium}=await import('playwright-core');
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:disableGPU?['--disable-webgl']:[]});
  t.after(()=>b.close());
  const width=phone?375:1280;
  const page=await b.newPage({viewport:{width,height:812},isMobile:phone,hasTouch:phone,offline:true});
  page.setDefaultTimeout(18000);
  const faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('request',req=>{if(!/^(?:file:|blob:|data:)/.test(req.url()))faults.push(req.url());});
  await page.goto(pathToFileURL(file).href);
  const q=k=>page.locator('#'+k);
  await page.locator('body[data-ready]').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  return {page,q,faults};
}

test('take a matched still, compare two detail levels, seek to a camera, walk, and return to the same frame with no network',
  {skip:!chrome,timeout:70000},async t=>{
    const {page,q,faults}=await launch(t,{plan:observatory(),settings});
    await q('marks').getByRole('button',{name:'Camera mark 3'}).click();
    await page.waitForFunction(()=>document.body.dataset.frame==='169');
    await q('still').click();
    await q('layer').selectOption('plan');
    // Selecting a layer requests the next animation frame. Wait for its pixels.
    await q('map').waitFor();
    await q('divider').fill('36');
    assert.ok(await q('reference').isVisible());
    await q('layer').selectOption('room');
    await q('set').waitFor();
    await q('still').click();
    await q('switch').click();
    assert.equal(await page.locator('body').getAttribute('data-mode'),'walk');
    const read=()=>page.evaluate(()=>Number(document.body.dataset.north));
    assert.ok(Math.abs(await read()-5.65)<.001);
    await page.keyboard.down('w');
    try{await page.waitForFunction(()=>Number(document.body.dataset.north)>6.2);}
    finally{await page.keyboard.up('w');}
    await q('switch').click();
    await page.waitForFunction(()=>document.body.dataset.frame==='169'&&document.body.dataset.mode==='film');
    await q('sound').click();
    await q('play').click();
    await page.waitForFunction(()=>Number(document.body.dataset.frame)>173);
    await q('still').click();
    const held=await page.locator('body').getAttribute('data-frame');
    assert.equal(await q('play').textContent(),'Play');
    await q('layer').selectOption('lite');
    await page.waitForFunction(()=>document.querySelector('#set').width===960);
    await q('info').click();
    assert.equal(await page.locator('body').getAttribute('data-frame'),held);
    assert.ok(await q('prepare').isHidden());
    assert.match(await q('metrics').textContent(),/MiB/);
    assert.match(await q('metrics').textContent(),/ms/);
    const pending=page.waitForEvent('download');
    await q('save-stats').click();
    const file=await pending;
    const stats=JSON.parse(await readFile(await file.path()));
    assert.deepEqual(stats.layers.map(v=>v.layer),['Furnished','Plan','Lightweight']);
    assert.ok(stats.firstDrawMs>0&&stats.layers[0].baseBytes>1024*1024&&stats.layers[0].intervalsMs.length>0);
    assert.ok(!JSON.stringify(stats).includes('Tide Room'));
    assert.deepEqual(faults,[]);
  });

test('a held frame can compare measured light in an offline room without moving the camera',
  {skip:!chrome,timeout:65000},async t=>{
  const plan={...observatory(),daylight:{sun:null,fill:[1,1,1],exposure:Math.PI,turn:0,stops:-1}};
  const {page,q,faults}=await launch(t,{plan,settings:{...settings,time:'measured'}},{phone:true});
  await q('sky').waitFor();
  assert.match(await q('chapter').innerText(),/Measured sky/iu);
  await q('seek').fill('168');
  await page.waitForFunction(()=>document.body.dataset.frame==='169');
  await q('still').tap();
  await q('sky').tap();
  await page.waitForFunction(()=>document.querySelector('#chapter').textContent.includes('Afternoon'));
  assert.ok(await q('split').isVisible());
  assert.equal(await page.locator('body').getAttribute('data-frame'),'169');
  assert.equal(await q('divider').getAttribute('aria-label'),'Compare Measured on the left with Afternoon on the right');
  await q('divider').fill('24');
  await q('sky').tap();
  await page.waitForFunction(()=>document.querySelector('#chapter').textContent.includes('Measured sky'));
  await q('still').tap();
  await q('switch').tap();
  await page.waitForFunction(()=>document.body.dataset.mode==='walk');
  assert.equal(await q('sky').getAttribute('aria-pressed'),'true');
  await q('layer').selectOption('plan');
  await q('sky').waitFor({state:'hidden'});
  await q('layer').selectOption('room');
  await q('sky').waitFor();
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(faults,[]);
});

test('phone without WebGL keeps a playable overhead view and gives a reason when the camera is over furniture',
  {skip:!chrome,timeout:55000},async t=>{
    const plan=observatory();
    plan.stops[0].east=0;plan.stops[0].north=8.8;plan.stops[0].height=4;
    const {q,page,faults}=await launch(t,{plan,settings},{phone:true,disableGPU:true});
    assert.equal(await q('layer').inputValue(),'plan');
    await q('switch').tap();
    assert.equal(await page.locator('body').getAttribute('data-mode'),'film');
    assert.match(await q('hint').textContent(),/stand|solid|blocked/);
    await q('seek').fill('168');
    await q('switch').tap();
    await q('pad').waitFor();
    const xy=await q('pad').boundingBox();
    await page.mouse.move(xy.x+xy.width/2,xy.y+10);
    await page.mouse.down();
    try{await page.waitForFunction(()=>Number(document.body.dataset.north)>6.1);}
    finally{await page.mouse.up();}
    await q('info').tap();
    await q('close').tap();
    await q('reset').tap();
    await page.waitForFunction(()=>Number(document.body.dataset.north)===-5);
    const original=await q('bearing').evaluate(el=>el.style.transform);
    await q('position').tap();
    await page.waitForFunction(angle=>document.getElementById('bearing').style.transform!==angle,original);
    assert.equal(await page.evaluate(()=>Number(document.body.dataset.north)),-5);
    await q('position').tap();
    await page.waitForFunction(angle=>document.getElementById('bearing').style.transform===angle,original);
    assert.deepEqual(faults,[]);
  });

test('no marks leaves just the walk and inert titles stay text', {skip:!chrome},async t=>{
  const plan=empty();
  addRoom(plan,[-3,-2],[3,4]);addOpening(plan,'w1',3,'door');
  const label='</script><img onerror="window.lost=1">';
  const {page,q,faults}=await launch(t,{plan,settings:{...settings,label}},{phone:true});
  assert.equal(await q('title').textContent(),label);
  assert.equal(await page.locator('body').getAttribute('data-mode'),'walk');
  assert.ok(await q('play').isHidden());
  assert.ok(await q('sound').isHidden());
  assert.ok(await q('prepare').isHidden());
  assert.ok(await q('switch').isHidden());
  assert.equal(await page.evaluate(()=>window.lost),undefined);
  assert.deepEqual(faults,[]);
});

function cameraStudy(){
  const plan=observatory();
  plan.stops=plan.stops.slice(0,2);
  plan.stops[0].seconds=2;
  const data=Buffer.alloc(120*15);
  for(let i=0;i<120;i++){
    data.writeFloatLE(i/20-3,15*i);
    data.writeFloatLE(i%9*.36,15*i+4);
    data.writeFloatLE(-5-i%3,15*i+8);
    data.set([70+i,140,255-i],15*i+12);
  }
  const raw=sparseCapture(data,{retained:120,poses:[{center:[0,1.6,0]}],focal:110});
  const scan={kept:true,origin:[0,0,0],rows:[[1,0,0],[0,1,0],[0,0,1]],scale:1,metric:false};
  return {plan,settings,raw,scan,credit:'Shared study'};
}

test('a slow viewer can prepare the photo pass, cancel, take over mid-shot and return to full detail',
 {skip:!chrome,timeout:65000},async t=>{
  const {page,q,faults}=await launch(t,cameraStudy(),{phone:true});
  const frame=()=>page.locator('body').getAttribute('data-frame');
  const waitFor=k=>page.waitForFunction(n=>document.body.dataset.frame===String(n),k);
  await q('photo').waitFor();
  await q('seek').fill('3');await waitFor(4);
  await q('info').tap();
  assert.ok(await q('prepare').isVisible());
  assert.match(await q('preparation').innerText(),/48 frames.*MiB/);
  await q('prepare').tap();
  await q('meter').waitFor();
  await q('prepare').tap();
  assert.ok(await q('meter').isHidden());
  await q('prepare').tap();
  await page.keyboard.press('Escape');
  await q('notes').waitFor({state:'hidden'});
  await q('photo').waitFor();
  assert.equal(await frame(),'4');
  await q('info').tap();
  await q('prepare').tap();
  await q('prepare').filter({hasText:'Clear'}).waitFor();
  await q('close').tap();
  assert.equal(await frame(),'4');
  await q('sound').tap();
  await q('play').tap();
  await q('preview').waitFor();
  await page.waitForFunction(()=>Number(document.body.dataset.frame)>8);
  await q('still').tap();
  const at=await frame();
  assert.ok(Number(at)>8&&Number(at)<48);
  await q('photo').waitFor();
  assert.ok(await q('preview').isHidden());
  assert.ok(await q('reference').isVisible());
  await q('still').tap();
  await q('switch').tap();
  assert.equal(await page.locator('body').getAttribute('data-mode'),'walk');
  assert.ok(await q('preview').isHidden());
  await q('switch').tap();assert.equal(await frame(),at);
  await q('play').tap();await q('preview').waitFor();
  await q('layer').selectOption('plan');await q('map').waitFor();
  assert.ok(await q('preview').isHidden());
  await q('layer').selectOption('photo');
  await q('play').filter({hasText:'Replay'}).waitFor();
  await q('photo').waitFor();assert.equal(await frame(),'48');
  await q('info').tap();
  assert.match(await q('metrics').textContent(),/Prepared film/);
  await q('prepare').filter({hasText:'Clear'}).tap();
  assert.match(await q('prepare').innerText(),/Prepare/);
  await q('prepare').tap();
  await q('prepare').filter({hasText:'Clear'}).waitFor();
  await page.setViewportSize({width:320,height:740});
  await q('prepare').filter({hasText:'Prepare'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await q('close').tap();await q('photo').waitFor();
  assert.deepEqual(faults,[]);
});

test('preview pixels stay within the display and memory budget even at 20 seconds',()=>{
  for(const compact of [true,false]){
    for(const [w,h] of [[1800,1800],[1250,812],[375,308],[680,1200],[320,262],[1,1800]]){
      for(const frames of [6,48,288,480]){
        const {width,height,bytes}=previewSize(w,h,frames,compact);
        assert.ok(Number.isInteger(width)&&width>0&&width<=w);
        assert.ok(Number.isInteger(height)&&height>0&&height<=h);
        assert.ok(Math.abs(width*h-height*w)<=Math.max(w,h));
        assert.equal(4*width*height*frames,bytes);
        assert.ok(bytes<=(compact?24:48)*1024*1024);
      }
    }
  }
});

test('camera without WebGL can still play the route on the plan with no unusable preparation option',
 {skip:!chrome},async t=>{
  const {page,q,faults}=await launch(t,cameraStudy(),{disableGPU:true});
  await q('map').waitFor();
  assert.equal(await q('layer').inputValue(),'plan');
  await q('info').click();
  assert.ok(await q('smoother').isHidden());
  await q('close').click();await q('play').click();
  await page.waitForFunction(()=>Number(document.body.dataset.frame)>4);
  assert.ok(await q('map').isVisible());
  assert.deepEqual(faults,[]);
});

test('a cancelled resize or failed frame allocation cannot replace the live photo layer',
 {skip:!chrome,timeout:50000},async t=>{
  const {page,q,faults}=await launch(t,cameraStudy());
  await q('info').click();await q('prepare').click();await q('meter').waitFor();
  await page.setViewportSize({width:688,height:543});
  await q('meter').waitFor({state:'hidden'});
  assert.ok(await q('use-preview').isHidden());
  await q('preview').evaluate(canvas=>{
    const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false});
    const read=ctx.getImageData;
    ctx.getImageData=function(){ctx.getImageData=read;throw new Error('No memory');};
  });
  await q('prepare').click();
  await q('progress').filter({hasText:'Could not prepare'}).waitFor();
  assert.ok(await q('use-preview').isHidden());
  await q('prepare').click();await q('use-preview').click();
  await q('preview').waitFor();
  assert.equal(await q('chapter').innerText().then(s=>s.toLowerCase()),'film preview');
  await q('preview').evaluate(canvas=>{
    canvas.getContext('2d').putImageData=()=>{throw new Error('Failed playback');};
  });
  await q('photo').waitFor();
  assert.equal(await q('layer').inputValue(),'photo');
  await q('info').click();
  assert.ok(await q('use-preview').isHidden());
  assert.deepEqual(faults,[]);
});

test('walk out of photo coverage, face the model without moving and return to the film offline',
 {skip:!chrome,timeout:38000},async t=>{
  const setup=cameraStudy(),plan=empty();
  addRoom(plan,[-6,-8],[6,10]);
  const start={east:0,north:0,heading:0,pitch:0,fov:63,height:1.63,seconds:2};
  plan.stops=[start,{...start,north:1}];
  setup.plan=plan;
  const {page,q,faults}=await launch(t,setup,{phone:true});
  const turn=q('position'),find=q('face-model');
  await q('photo').waitFor();
  await q('seek').fill('47');
  await q('switch').tap();
  await turn.waitFor();
  await q('distance').filter({hasText:'from start'}).waitFor();
  const position=()=>page.evaluate(()=>document.body.dataset.north);
  const from=await position(),distance=await q('distance').innerText();
  assert.ok(await find.isHidden());
  assert.equal(from,'1');
  await turn.tap();await find.waitFor({timeout:3500});
  assert.equal(await position(),from);
  assert.match(await q('gap').innerText(),/photo/i);
  await q('layer').selectOption('plan');await q('map').waitFor();
  assert.ok(await find.isHidden());
  await q('layer').selectOption('photo');await find.waitFor();
  await find.tap();await find.waitFor({state:'hidden'});
  assert.equal(await position(),from);
  assert.equal(await q('distance').innerText(),distance);
  assert.equal(await q('layer').inputValue(),'photo');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'stage');
  await turn.tap();await find.waitFor();
  await q('switch').tap();await q('play').waitFor();
  assert.ok(await find.isHidden());
  assert.equal(await q('counter').textContent(),'48 / 48');
  assert.deepEqual(faults,[]);
});

test('walk on the plan when all photo points are too close for any direction to work',
 {skip:!chrome,timeout:30000},async t=>{
  const setup=cameraStudy(),plan=empty();
  addRoom(plan,[-2,-3],[2,3]);
  plan.start={east:0,north:0,heading:0,pitch:0};
  setup.plan=plan;
  const data=Buffer.alloc(120*15);
  for(let i=0;i<120;i++){
    data.writeFloatLE(1.63,15*i+4);
    data.set([i+20,50,90],15*i+12);
  }
  setup.raw=sparseCapture(data,{retained:120,poses:[{center:[0,1.63,0]}],focal:110});
  const {q,page,faults}=await launch(t,setup);
  await q('face-model').click();
  await q('map').waitFor();
  assert.equal(await q('layer').inputValue(),'plan');
  assert.ok(await q('face-model').isHidden());
  assert.match(await q('hint').innerText(),/Walk on the plan/);
  assert.equal(await page.locator('body').getAttribute('data-north'),'0');
  assert.deepEqual(faults,[]);
});
