import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { observatory } from '../src/rooms/practice.mjs';
import { empty,addRoom,addOpening } from '../src/rooms/plan.mjs';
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
  assert.ok(await q('switch').isHidden());
  assert.equal(await page.evaluate(()=>window.lost),undefined);
  assert.deepEqual(faults,[]);
});
