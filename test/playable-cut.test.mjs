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
