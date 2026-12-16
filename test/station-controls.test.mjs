import assert from 'node:assert/strict';
import { exec, execFile } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { stationControlPath } from '../src/browser-assets.mjs';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { renderIcon } from '../src/icon-workshop.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const runGame = chrome && process.env.GAMEBRAIN_TEST_VITE === '1';

test('pinned controls keep their labels and exact artwork in a private Weather Signal build',
  { timeout: 125000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'gamebrain-controls-'));
    const workspace = join(root, 'weather-signal');
    await mkdir(workspace);
    const store = openStudio(join(root, 'studio.sqlite'));
    const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
    const studioState = join(root, 'browser-snapshots');
    await mkdir(studioState);
    const webBuilds = createWebBuilds({ storageDirectory: studioState });
    const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState, libraryFiles,
      scratchRoot: join(root, 'browser-work'), webBuilds, loadAsset: store.library.browserAsset });
    const runner = createProductionRunner({ browserBuild, openBot: { listAgents: async () => [] } });
    const accessKey = 'station-art-private-controls-test';
    const server = createStudioServer({ store, accessKey, libraryFiles, runner, webBuilds });
    let browser;
    t.after(async () => {
      await browser?.close();
      await runner.stop();
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    let cookie;
    const send = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
      redirect: 'manual', body: fields && new URLSearchParams(fields), headers: { Cookie: cookie ?? '', Origin: origin } });
    cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
    const create = media => store.createProject({ title: 'Station', media, creator: 'Studio', description: 'Listen for a call.' });
    const project = create('game'), film = create('film');
    const base = '/studio/projects/' + project;
    const path = base + '/missions/browser-assets';
    const scope = directory => store.missions.saveScope(project, { workspace: directory, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
    const first = scope(root);
    const art = [];
    const icons = [
      ['radio', 'speech', '#radio summary'], ['pulse', 'cloud', '#pulse'],
      ['reset', 'play', '#reset'], ['restored', 'star', '#status']
    ];
    for (const [slot, symbol, selector] of icons) {
      const design = { symbol, palette: 'brass', style: 'detail' };
      const output = renderIcon(design, 64);
      const response = await send(base + '/art-direction/icons', { ...design, size: '64', intent: 'pin', fingerprint: output.pixelHash });
      assert.equal(response.status, 303);
      const review = response.headers.get('location');
      art.push({ slot, review, selector, output, id: review.split('/').at(-1) });
    }
    const radio = art[0];
    const selected = path + '?asset=' + radio.id + '&control=';
    assert.match(await (await send(radio.review)).text(), /value="radio" selected>Station radio/u);
    assert.equal((await send(selected.replace(project, film) + 'pulse')).status, 404);
    assert.equal((await send(selected + 'constructor')).status, 400);
    assert.equal((await send(path + '?control=radio')).status, 400);
    assert.throws(() => stationControlPath('radio', { filename: 'radio.wav' }));
    const pageSource = await (await send(selected + 'radio')).text();
    assert.match(pageSource, /value="controls\/radio.png"/u);
    assert.ok(pageSource.includes(first));
    const stale = { scopeId: first, 'asset-0': radio.id, 'path-0': 'controls/radio.png' };
    scope(workspace);
    assert.equal((await send(path, stale)).status, 409);
    assert.equal(store.artDirection.pinnedImage(project, radio.id).decision, null);
    if (!chrome) {
      t.diagnostic('Set GAMEBRAIN_TEST_CHROMIUM and GAMEBRAIN_TEST_VITE to play the private build.');
      return;
    }
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const phone = await browser.newContext({ viewport: { width: 320, height: 812 }, hasTouch: true, isMobile: true });
    const [name, value] = cookie.split('=');
    await phone.addCookies([{ name, value, url: origin }]);
    const page = await phone.newPage();
    page.setDefaultTimeout(12500);
    const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320));
    await page.goto(origin + radio.review);
    await fit();
    await page.getByRole('button', { name: 'Try in Weather Signal' }).click();
    await page.waitForURL(origin + selected + 'radio');
    const slot = page.getByLabel('Weather Signal control');
    const paths = page.getByLabel('Path inside gamebrain-assets');
    const assets = page.getByLabel('Pinned asset version');
    await paths.first().fill('other.png');
    assert.equal(await slot.first().inputValue(), '');
    await slot.first().selectOption('controls/radio.png');
    for (const [i, { slot: name, id }] of art.entries()) {
      if (i) {
        await page.getByRole('button', { name: 'Add another asset' }).click();
        await assets.nth(i).selectOption(id);
        await slot.nth(i).selectOption('controls/' + name + '.png');
      }
      assert.equal(await assets.nth(i).inputValue(), id);
      assert.equal(await paths.nth(i).inputValue(), 'controls/' + name + '.png');
    }
    await fit();
    await page.getByRole('button', { name: 'Draft browser build' }).click();
    await page.waitForURL(/\/missions\/[0-9a-f-]{36}$/u);
    const mission = new URL(page.url()).pathname;
    const details = () => store.missions.details(project, mission.split('/').at(-1));
    assert.equal(details().state, 'draft');
    if (!runGame) return;
    await cp(new URL('../fixtures/three/weather-signal/', import.meta.url), workspace, {
      recursive: true, filter: f => !/(?:^|[/\\])(?:node_modules|dist)$/u.test(f)
    });
    await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 60000 });
    let now = Date.now();
    const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    assert.equal(await worker.tick(), false);
    assert.equal((await send(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey })).status, 303);
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 4000;
    assert.equal(await worker.tick(), true);
    const [task] = details().tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    assert.equal((await send(base + '/revisions', { label: 'Control artwork', destination: 'browser',
      notes: 'Try the four symbols on the station.', browserBuildId: task.delivery_id })).status, 303);
    const [revision] = store.projectDetails(project).revisions;
    const play = origin + base + '/revisions/' + revision.id + '/play';
    const screen = page.frameLocator('iframe');
    const shown = async ({ selector, output, slot }) => {
      const picture = screen.locator(selector + ' .control-icon');
      await picture.waitFor();
      const src = await picture.evaluate(img => {
        if (img.alt !== '' || img.width !== 24 || img.height !== 24 || img.naturalWidth !== 64) throw Error('Incorrect dimensions');
        return img.src;
      });
      assert.ok(src.endsWith('/gamebrain-assets/controls/' + slot + '.png'));
      const bytes = await (await phone.request.get(src)).body();
      assert.ok(bytes.equals(output.bytes), slot);
    };
    await page.goto(play);
    for (const item of art.slice(0, 3)) await shown(item);
    await screen.locator('#radio summary').tap();
    await screen.getByText(/Recorded message from the relay keeper/u).waitFor();
    await screen.locator('#frequency').selectOption('7');
    const pulse = screen.getByRole('button', { name: 'Send a pulse', exact: true });
    const reset = screen.getByRole('button', { name: 'Reset station', exact: true });
    for (let i = 0; i < 3; i++) {
      assert.equal(await screen.locator('#status img').count(), 0);
      await pulse.tap();
      assert.equal(await screen.locator('.meter .lit').count(), i + 1);
    }
    await shown(art[3]);
    assert.equal(await screen.locator('#status').textContent(), 'Signal restored.');
    await reset.tap();
    assert.equal(await screen.locator('#status img').count(), 0);
    assert.equal(await screen.locator('.meter .lit').count(), 0);
    assert.equal(await screen.locator('#status').textContent(), 'Signal charge 0 / 3');
    await page.route('**/controls/pulse.png', route => route.abort());
    await page.goto(play);
    await shown(radio);
    await pulse.tap();
    assert.equal(await screen.locator('#pulse img').count(), 0);
    assert.match(await screen.locator('#status').textContent(), /Pulse lost/u);
    assert.equal(store.artDirection.pinnedImage(project, radio.id).decision, null);
    assert.equal(store.catalog().length, 0);
  });

test('an offline station uses original control art and stays playable with no network or model', { timeout: 55000 }, async t => {
  const work = await mkdtemp(join(tmpdir(), 'gamebrain-offline-station-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(work, { recursive: true, force: true });
  });
  const pack = fileURLToPath(new URL('../fixtures/three/pack-weather-signal.mjs', import.meta.url));
  const output = join(work, 'North Sound.html');
  const bad = join(work, 'not-a-wave.wav');
  const run = (...args) => promisify(execFile)(process.execPath, [pack, output, ...args], { timeout: 24000, windowsHide: true });
  await writeFile(bad, 'Private text cannot become an audio attachment.');
  await assert.rejects(run(bad), /WAV/u);
  await assert.rejects(readFile(output), { code: 'ENOENT' });
  await run();
  const source = await readFile(output, 'utf8');
  assert.match(source, /Copyright .*three.js authors/iu);
  assert.ok(!source.includes(work));
  assert.doesNotMatch(source, /<script[^>]+src=|https?:\/\/127\.0\.0\.1|data:audio|not-a-wave/iu);
  assert.ok(source.includes(renderIcon({ symbol: 'speech', palette: 'brass', style: 'detail' }, 64).bytes.toString('base64')));
  if (!chrome) return;

  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  for (const width of [375, 1152]) {
    const phone = width === 375;
    const context = await browser.newContext({ viewport: { width, height: 812 }, offline: true,
      isMobile: phone, hasTouch: phone, reducedMotion: phone ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    page.setDefaultTimeout(11000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const url = pathToFileURL(output).href;
    page.on('request', r => {
      if (r.url() !== url && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) errors.push(r.url());
    });
    await page.goto(url);
    await page.locator('#scene canvas').waitFor();
    await page.locator('#pulse img').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.getByRole('combobox', { name: 'Channel' }).selectOption('7');
    for (let i = 0; i < 3; i++) await click('#pulse');
    const scene = page.locator('#scene');
    if (phone) assert.equal(await scene.getAttribute('data-fleet'), 'home');
    await page.locator('#scene[data-fleet="home"]').waitFor();
    assert.equal(await page.locator('#status').textContent(), 'Signal restored.');
    const other = await context.newPage();
    await page.bringToFront();
    await click('#reset');
    assert.equal(await scene.getAttribute('data-fleet'), 'away');
    await other.close();
    await click('summary');
    await page.getByText(/Recorded message/u).waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  }
});
