import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cameraStamp, framePreview } from '../src/panel-preview.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const entry = {
  id: 'private-card', missionId: 'private-mission', page: 1, title: 'private-script',
  shots: { film: { size: 'medium', focus: 'center', move: 'pull' }, play: { size: 'close', focus: 'left', move: 'still' } }
};
const selected = { id: 'private-music', stamp: 'private-pin', params: {
  key: 'D', mode: 'minor', instrument: 'bow', rhythm: 'hesitant', dynamics: 'swell',
  opening: 'five', answer: 'six', pivot: 'seven', return: 'one', landing: 'two', variation: 'ending'
} };

test('Watch & play never turns on a skip, repeated key or silence and replays both camera cues', {
  skip: !chrome, timeout: 75000
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-cut-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const file = join(dir, 'scene.html');
  const scene = framePreview('/private-project', '/private-path', entry, false, { selected });
  const bytes = await scene.download({ stamp: cameraStamp(entry, selected) });
  for (const secret of [entry.id, entry.missionId, selected.id, selected.stamp, entry.title, '/private-project']) {
    assert.equal(bytes.includes(secret), false);
  }
  await writeFile(file, bytes);
  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ executablePath: chrome });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
  const errors = [], requests = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/u.test(r.url())) requests.push(r.url()); });
  const epoch = Date.UTC(2026,11,17);
  await page.clock.install({ time: new Date(epoch) });
  await page.clock.pauseAt(new Date(epoch + 1000));
  await page.goto(pathToFileURL(file).href);
  const button = page.locator('#takeover');
  const camera = async side => assert.equal(await page.locator('[data-camera=' + side + ']').getAttribute('aria-pressed'), 'true');
  const count = async n => assert.equal(await page.locator('#records button').count(), n);
  const step = ms => page.clock.fastForward(ms);
  await page.locator('#side-b').tap();
  await button.tap();
  await camera('film');
  await count(0);
  await step(1000);
  assert.equal(await button.textContent(), 'Skip to play');
  await page.keyboard.down('Space');
  await camera('play');
  assert.equal(await button.textContent(), 'Turn now');
  await step(11000);
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await count(0);
  await page.keyboard.press('Space');
  await count(1);
  const take = page.locator('#records button').first();
  assert.match(await take.innerText(), /Skip F24 · Turn F288/u);
  await take.tap();
  await camera('film');
  await step(999);
  await camera('film');
  await step(17);
  await camera('play');
  await step(12000);
  assert.equal(await page.locator('#side-b').getAttribute('aria-pressed'), 'true');
  await count(1);

  await button.tap();
  await step(2000);
  const bounds = await button.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await step(500);
  await camera('play');
  await page.mouse.up();
  assert.equal(await button.textContent(), 'Turn now');
  await count(1);
  await step(6500);
  await count(1);
  await button.tap();
  await count(2);
  assert.match(await page.locator('#records button').last().innerText(), /Control F54 · Turn F216/u);
  await page.locator('#no-score').tap();
  await page.locator('#replay-score').tap();
  await step(2100);
  await camera('film');
  await page.locator('#pause').tap();
  await step(7000);
  await camera('film');
  await page.locator('#pause').tap();
  await step(200);
  await camera('play');
  assert.equal(await page.locator('#no-score').getAttribute('aria-pressed'), 'true');

  for (const [width,height] of [[320,812],[390,844],[844,390],[1280,800]]) {
    await page.setViewportSize({width, height});
    await button.tap();
    await step(420);
    await button.tap();
    await step(300);
    assert.equal(await button.textContent(), 'Turn now');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await button.boundingBox()).height >= 44);
    await button.tap();
    assert.match(await page.locator('#records button').last().innerText(), /Skip F10 · Turn F17/u);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
});

test('camera cue and label can change independently during the same handoff and its replay', {
  skip: !chrome, timeout: 75000
}, async t => {
  const {bellFile} = await import('../src/cast/gust.mjs');
  const {chromium} = await import('playwright-core');
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-cue-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const file = join(dir,'offline.html');
  await writeFile(file,await bellFile(undefined,undefined,{picture:'title',prompt:'fresh'}));
  browser=await chromium.launch({executablePath:chrome});
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
  const traffic=[],errors=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if (/^https?:/u.test(r.url())) traffic.push(r.url());});
  const epoch=Date.UTC(2026,11,17);
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+1000));
  await page.goto(pathToFileURL(file).href);
  const advance=ms=>page.clock.fastForward(ms);
  const button=page.locator('#takeover'), cue=page.locator('#crew-cue');
  const records=page.locator('#records button');
  const position=page.locator('#position');
  const choice=id=>page.locator('[data-view="'+id+'"]');
  await button.tap();
  await advance(500);
  assert.equal(await cue.innerText(),'Watching');
  const initial=await button.boundingBox();
  await page.keyboard.down('Space');
  await advance(10000);
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.equal(await records.count(),0);
  assert.equal(await button.innerText(),'Press again to turn');
  assert.equal(await cue.innerText(),'Your move');
  assert.equal((await button.boundingBox()).y,initial.y);
  assert.ok(await page.evaluate(()=>['figure','.transport','#cue-compare'].every(s=>
    document.querySelector(s).getBoundingClientRect().bottom<=innerHeight)));
  await choice('original').tap();
  assert.ok(await cue.isHidden());
  await choice('picture').tap();
  assert.equal(await cue.innerText(),'Your move');
  assert.equal(await button.innerText(),'Turn now');
  await choice('prompt').tap();
  assert.ok(await cue.isHidden());
  assert.equal(await button.innerText(),'Press again to turn');
  assert.equal(await position.inputValue(),'252');
  await button.tap();
  assert.match(await records.first().innerText(),/Skip F12 · Turn F252/u);
  await choice('both').tap();
  await records.first().tap();
  const summary=page.locator('#cue-summary');
  assert.equal(await summary.innerText(),'Replay · Skip');
  await advance(1000);
  assert.equal(await summary.innerText(),'Replay · Press again to turn');
  assert.equal(await cue.innerText(),'Your move');
  assert.equal(await button.innerText(),'Watch & play');
  await position.press('Home');
  assert.equal(await cue.innerText(),'Watching');
  await position.press('End');
  assert.ok(await cue.isHidden());
  await button.tap();
  await advance(3500);
  assert.equal(await button.innerText(),'Press to turn');
  assert.equal(await records.count(),1);
  assert.deepEqual(errors,[]);
  assert.deepEqual(traffic,[]);
});
