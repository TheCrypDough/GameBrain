import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { ZipFile } from 'yazl';
import * as yauzl from 'yauzl';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';

// Chromium can discard the first input to a recently moved sandbox frame.
// Wait for the player's position in the outer viewport to settle, then send
// one real input. No retries and no simulated click handlers.
async function paintedGame(page) {
  const frame = page.frameLocator('iframe');
  await frame.getByRole('button').first().waitFor();
  await page.locator('iframe').evaluate(node => new Promise((resolve, reject) => {
    let previous, since, request;
    const deadline = setTimeout(() => {
      cancelAnimationFrame(request);
      reject(new Error('The game frame did not settle.'));
    }, 5000);
    function measure(now) {
      const { x, y, width, height } = node.getBoundingClientRect();
      const position = [x, y, width, height].join(',');
      if (!node.isConnected || !width || !height || position !== previous) since = now;
      previous = position;
      if (now - since >= 550) {
        clearTimeout(deadline);
        resolve();
      } else request = requestAnimationFrame(measure);
    }
    request = requestAnimationFrame(measure);
  }));
  return frame;
}

test('hosts the reviewed snapshot in a sandbox and tracks visibility per release', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-web-build-test-'));
  const incoming = join(root, 'incoming');
  const saved = join(root, 'saved');
  const exportDirectory = join(incoming, 'dist');
  const webBuilds = createWebBuilds({ sourceDirectory: incoming, storageDirectory: saved });
  const store = openStudio(':memory:');
  const accessKey = 'studio-fixture-web-build-key';
  const server = createStudioServer({ store, accessKey, webBuilds });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(exportDirectory, 'assets'), { recursive: true });
  const game = '<!doctype html><title>Original cut</title><script type="module" src="./assets/game.js"></script>';
  const script = `document.body.textContent = 'Initial release';
    for (const [phase, label] of [['start', 'Start test game'], ['complete', 'Solve test game']]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.onclick = () => window.parent.postMessage({ type: 'gamebrain:experience', phase }, '*');
      document.body.append(button);
    }`;
  await writeFile(join(exportDirectory, 'index.html'), game);
  await writeFile(join(exportDirectory, 'assets', 'game.js'), script);
  await mkdir(join(incoming, 'invalid'));
  await writeFile(join(incoming, 'invalid', 'script.js'), script);
  if (process.platform !== 'win32') {
    await symlink(join(exportDirectory, 'index.html'), join(incoming, 'invalid', 'index.html'));
  }

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  function send(path, { cookie = '', fields, opaque = false } = {}) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
      headers: { Origin: opaque ? 'null' : origin, Cookie: cookie }, redirect: 'manual' });
  }
  async function signIn(device) {
    const login = await send('/studio/sign-in', { fields: { key: accessKey, device } });
    return login.headers.get('set-cookie').split(';')[0];
  }

  const desktop = await signIn('Desktop');
  const phone = await signIn('Phone');
  const created = await send('/studio/projects', { cookie: desktop,
    fields: { title: 'Game build', media: 'game', creator: 'Studio', description: 'Test game.' } });
  const project = created.headers.get('location');
  const projectId = project.split('/').at(-1);
  const fields = { label: '0.1', destination: 'browser', notes: 'First web build.' };
  for (const invalid of ['../outside', 'invalid']) {
    assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, webBuildFolder: invalid } })).status, 400);
  }
  assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, webBuildFolder: 'dist' } })).status, 303);
  assert.equal((await readdir(saved)).length, 1);
  const revision = store.projectDetails(projectId).revisions[0].id;
  const path = `${project}/revisions/${revision}`;
  assert.equal((await send(`${path}/publish`, { cookie: desktop, fields: {} })).status, 409);
  assert.equal((await send(`${path}/web-download`, { cookie: desktop, fields: { visibility: 'public' } })).status, 409);
  assert.equal((await send(`${path}/play`)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${path}/play/export`)).status, 401);

  const screening = await send(`${path}/play`, { cookie: phone });
  assert.equal(screening.headers.get('referrer-policy'), 'same-origin');
  const screenHtml = await screening.text();
  const privateAssets = screenHtml.match(/src="(\/screen-assets\/[A-Za-z0-9_-]+\/)"/u)?.[1];
  assert.ok(privateAssets);
  assert.match(screenHtml, /sandbox="allow-scripts allow-pointer-lock"/u);
  assert.match(screenHtml, /View SHA-256 hashes/u);
  assert.match(screenHtml, /Record a finding/u);
  assert.ok(screenHtml.includes(`href="${path}/play/export"`));
  const download = await send(`${path}/play/export`, { cookie: phone });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'application/zip');
  assert.match(download.headers.get('content-disposition'), /attachment; filename="gamebrain-browser-build-/u);
  const downloadBytes = Buffer.from(await download.arrayBuffer());
  async function zipContents(bytes) {
    const zip = await yauzl.fromBufferPromise(bytes);
    const files = new Map();
    for await (const entry of zip.eachEntry()) files.set(entry.fileName, await buffer(await zip.openReadStreamPromise(entry)));
    return files;
  }
  const entries = await zipContents(downloadBytes);
  assert.deepEqual(entries, new Map([['assets/game.js', Buffer.from(script)], ['index.html', Buffer.from(game)]]));
  const other = store.createProject({ title: 'Mirror', media: 'game', creator: 'Studio', description: 'A copy on another project.' });
  assert.equal((await send(path.replace(projectId, other) + '/play/export', { cookie: desktop })).status, 404);
  const upload = new FormData();
  upload.set('label', 'Reimported build');
  upload.set('notes', 'The original ZIP from Studio.');
  upload.set('build', new Blob([downloadBytes]), 'browser.zip');
  const reimport = await fetch(`${origin}/studio/projects/${other}/web-import`, {
    method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: desktop }, body: upload
  });
  assert.equal(reimport.status, 303, await reimport.text());
  const imported = store.projectDetails(other).revisions[0].id;
  assert.equal(webBuildFingerprint(store.revisionWebBuild(other, imported).build),
    webBuildFingerprint(store.revisionWebBuild(projectId, revision).build));
  await t.test('the extracted ZIP runs on another web host', { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async () => {
    const prefix = '/games/signal/';
    const host = createServer((request, response) => {
      const file = request.url?.startsWith(prefix) ? request.url.slice(prefix.length) || 'index.html' : '';
      if (!entries.has(file)) return response.writeHead(404).end();
      response.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html' });
      return response.end(entries.get(file));
    }).listen(0, '127.0.0.1');
    let browser;
    try {
      await once(host, 'listening');
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(`http://127.0.0.1:${host.address().port}${prefix}`);
      assert.match(await page.locator('body').innerText(), /^Initial release/u);
    } finally {
      await browser?.close();
      await new Promise(resolve => host.close(resolve));
    }
  });
  assert.equal((await send(privateAssets)).headers.get('cache-control'), 'no-store');
  assert.equal(await (await send(`${privateAssets}assets/game.js`, { opaque: true })).text(), script);
  await send('/studio/sign-out', { cookie: phone, fields: {} });
  assert.equal((await send(privateAssets)).status, 404);

  await writeFile(join(exportDirectory, 'assets', 'game.js'), 'document.body.textContent = "The next release";');
  const review = { decision: 'accepted', reviewer: 'QA', evidence: 'Played the saved version.' };
  assert.equal((await send(`${path}/review`, { cookie: desktop, fields: review })).status, 303);
  assert.equal((await send(`${path}/publish`, { cookie: desktop, fields: {} })).status, 303);
  const first = store.catalog()[0].id;
  const assets = `/play-assets/${first}/`;
  const publicRelease = await (await send(`/releases/${first}`)).text();
  assert.ok(publicRelease.includes(`/releases/${first}/play`));
  const publicPlayer = await send(`/releases/${first}/play`);
  assert.equal(publicPlayer.headers.get('referrer-policy'), 'no-referrer');
  const player = await publicPlayer.text();
  assert.ok(player.includes(assets));
  assert.doesNotMatch(player, /hashes|screen-assets|studio\/projects|Record a finding/u);
  assert.doesNotMatch(screenHtml, /data-release-experience/u);
  const experience = `/releases/${first}/experience`;
  await t.test('attributes sandboxed game milestones to the campaign that received the start', async () => {
    const campaign = store.audience.createCampaign(projectId, { releaseId: first, label: 'Browser showcase' });
    const alternate = store.audience.createCampaign(projectId, { releaseId: first, label: 'Second outlet' });
    const browserId = randomUUID();
    const startDate = new Date('2026-12-06T23:55:00Z');
    const endDate = new Date('2026-12-07T00:02:00Z');
    store.audience.recordExperience(first, { phase: 'start', browser: browserId, campaign }, startDate);
    for (let index = 0; index < 2; index++) {
      store.audience.recordExperience(first, { phase: 'complete', browser: browserId, campaign: alternate }, endDate);
    }
    const counts = id => {
      const { starts, completions } = store.audience.campaignTotals(projectId).find(row => row.id === id);
      return [starts, completions];
    };
    assert.deepEqual([counts(campaign), counts(alternate)], [[1, 1], [0, 0]]);
    assert.equal((await send(experience, { opaque: true, fields: { phase: 'start', browser: randomUUID(), campaign } })).status, 403);
    assert.equal((await send(experience, { fields: { phase: 'unknown', browser: randomUUID(), campaign } })).status, 400);
    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    if (!chrome) return;
    const { chromium } = await import('playwright-core');
    const app = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await app.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(`${origin}/releases/${first}?campaign=${campaign}`);
      await page.locator('[data-destination-key="primary"]').click();
      await page.waitForURL(`${origin}/releases/${first}/play?campaign=${campaign}`);
      const frame = await paintedGame(page);
      const report = phase => page.waitForResponse(response => new URL(response.url()).pathname === experience && response.status() === 204 &&
        new URLSearchParams(response.request().postData()).get('phase') === phase);
      await frame.getByRole('button', { name: 'Solve test game' }).tap();
      await page.evaluate(() => window.postMessage({ type: 'gamebrain:experience', phase: 'start' }, '*'));
      assert.deepEqual(counts(campaign), [1, 1]);
      await Promise.all([report('start'), frame.getByRole('button', { name: 'Start test game' }).tap()]);
      assert.deepEqual(counts(campaign), [2, 1]);
      await page.goto(`${origin}/releases/${first}/play?campaign=${alternate}`);
      await paintedGame(page);
      await Promise.all([report('start'), frame.getByRole('button', { name: 'Start test game' }).tap()]);
      await Promise.all([report('complete'), frame.getByRole('button', { name: 'Solve test game' }).tap()]);
      assert.deepEqual([counts(campaign), counts(alternate)], [[2, 2], [0, 0]]);
      await page.context().addCookies([{ name: desktop.split('=')[0], value: desktop.split('=')[1], url: origin }]);
      await page.goto(`${origin}${project}/marketing/audience`);
      assert.match(await page.locator('#campaign-' + campaign).innerText(), /Hosted player · 2 starts · 2 completions/u);
    } finally { await app.close(); }
  });
  const entry = await send(assets);
  assert.equal(await entry.text(), game);
  assert.match(entry.headers.get('content-security-policy'), /^sandbox allow-scripts allow-pointer-lock;/u);
  assert.ok(entry.headers.get('content-security-policy').includes(`connect-src ${origin}${assets}`));
  const module = await send(`${assets}assets/game.js`, { opaque: true });
  assert.equal(module.headers.get('access-control-allow-origin'), '*');
  assert.match(module.headers.get('content-type'), /^text\/javascript/u);
  assert.equal(await module.text(), script);
  assert.equal((await send(`${assets}assets/missing.js`)).status, 404);
  const exported = await (await send(`/releases/${first}/export`)).json();
  assert.equal(exported.destination.url, `${origin}/releases/${first}/play`);
  assert.equal(exported.browserBuild, undefined);
  const publicZip = `/releases/${first}/download`;
  assert.equal((await send(publicZip)).status, 404);
  const visibility = path + '/web-download';
  assert.equal((await send(visibility, { fields: { visibility: 'public' } })).status, 401);
  assert.equal((await send(visibility, { cookie: desktop, opaque: true, fields: { visibility: 'public' } })).status, 403);
  assert.equal((await send(visibility, { cookie: desktop, fields: { visibility: 'public' } })).status, 303);
  assert.ok((await (await send(`/releases/${first}`)).text()).includes(`href="${publicZip}"`));
  assert.ok((await (await send(`/releases/${first}/play`)).text()).includes(`href="${publicZip}"`));
  assert.deepEqual((await (await send(`/releases/${first}/export`)).json()).browserBuild, { url: origin + publicZip, format: 'ZIP' });
  const releasedZip = await send(publicZip);
  assert.equal(releasedZip.status, 200);
  assert.deepEqual(Buffer.from(await releasedZip.arrayBuffer()), downloadBytes);

  const snapshot = store.revisionWebBuild(projectId, revision).build.id;
  const storedModule = join(saved, snapshot, 'assets', 'game.js');
  const replacedModule = join(saved, snapshot, 'assets', randomUUID());
  await writeFile(replacedModule, Buffer.alloc(Buffer.byteLength(script), 65));
  await rename(replacedModule, storedModule);
  assert.equal((await send(`${assets}assets/game.js`)).status, 409);
  assert.equal((await send(publicZip)).status, 409);
  assert.equal((await send(`${path}/play/export`, { cookie: desktop })).status, 409);
  assert.equal((await send(`${path}/publish`, { cookie: desktop, fields: {} })).status, 409);
  await writeFile(storedModule, script);
  assert.equal(await (await send(`${assets}assets/game.js`)).text(), script);

  assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, label: '0.2', webBuildFolder: 'dist' } })).status, 303);
  const next = store.projectDetails(projectId).revisions[0].id;
  store.review(projectId, next, review);
  const nextRelease = store.publish(projectId, next);
  assert.equal((await send(`/releases/${nextRelease}/download`)).status, 404);
  assert.equal((await send(publicZip)).status, 200);
  assert.equal((await send(visibility, { cookie: desktop, fields: { visibility: 'private' } })).status, 303);
  assert.equal((await send(publicZip)).status, 404);
  assert.equal((await (await send(`/releases/${first}/export`)).json()).browserBuild, undefined);
  assert.equal((await send(visibility, { cookie: desktop, fields: { visibility: 'public' } })).status, 303);
  assert.match(await (await send(`/play-assets/${nextRelease}/assets/game.js`)).text(), /The next release/u);
  assert.equal(await (await send(`${assets}assets/game.js`)).text(), script);
  assert.equal((await send(`${project}/withdraw`, { cookie: desktop, fields: { releaseId: nextRelease } })).status, 303);
  assert.equal((await send(assets)).status, 404);
  assert.equal((await send(`/releases/${nextRelease}/play`)).status, 404);
  assert.equal((await send(publicZip)).status, 404);
  assert.equal((await send(experience, { fields: { phase: 'start', browser: randomUUID() } })).status, 404);
});

test('an export uploaded from a browser becomes a private playable revision before publication', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-web-upload-'));
  const webBuilds = createWebBuilds({ storageDirectory: root });
  const store = openStudio(':memory:');
  const accessKey = 'studio-fixture-web-upload-key';
  const server = createStudioServer({ store, accessKey, webBuilds }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const projectId = store.createProject({ title: 'Signal Switch', creator: 'GameBrain', media: 'game', description: 'Find the signal.' });
  const base = '/studio/projects/' + projectId;
  const login = await fetch(origin + '/studio/sign-in', { method: 'POST', headers: { Origin: origin },
    body: new URLSearchParams({ key: accessKey }), redirect: 'manual' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const send = (path, body, key = cookie, from = origin) => fetch(origin + path, {
    ...(body && { method: 'POST', body }), headers: { Origin: from, Cookie: key }, redirect: 'manual'
  });
  const upload = (name, bytes, label) => {
    const form = new FormData();
    form.append('label', label);
    form.append('build', new Blob([bytes]), name);
    form.append('notes', 'Play and verify the switch.');
    return form;
  };
  async function zip(entries, options) {
    const archive = new ZipFile();
    const bytes = buffer(archive.outputStream);
    for (const [path, source] of entries) archive.addBuffer(Buffer.from(source), path, options);
    archive.end();
    return bytes;
  }
  const html = '<!doctype html><title>Signal Switch</title><button id="pulse">Pulse</button><output id="state">Ready</output>' +
    '<script type="module" src="./assets/game.js"></script>';
  const script = "document.querySelector('#pulse').onclick = () => { document.querySelector('#state').textContent = 'Signal found'; };";
  const files = [['dist/index.html', html], ['dist/assets/game.js', script]];
  const build = await zip(files);
  const path = base + '/web-import';
  assert.equal((await send(path, upload('dist.zip', build, 'Private ZIP'), '')).status, 401);
  assert.equal((await send(path, upload('dist.zip', build, 'Private ZIP'), cookie, 'https://elsewhere.invalid')).status, 403);
  assert.equal((await send(path, upload('dist.zip', Buffer.from('Incomplete archive'), 'Invalid'))).status, 400);
  const duplicates = await zip([...files, ['dist/assets/Game.js', 'Different case']]);
  assert.equal((await send(path, upload('case.zip', duplicates, 'Invalid'))).status, 400);
  const noEntry = await zip([['dist/assets/game.js', script]]);
  assert.equal((await send(path, upload('missing.zip', noEntry, 'Invalid'))).status, 400);
  const corrupted = await zip(files, { compress: false });
  const offset = corrupted.indexOf(script);
  assert.ok(offset > 0);
  corrupted[offset] ^= 1;
  const crcFailure = await send(path, upload('corrupted.zip', corrupted, 'Invalid'));
  assert.equal(crcFailure.status, 400);
  assert.match(await crcFailure.text(), /failed its integrity check/u);
  assert.deepEqual(await readdir(root), []);
  assert.deepEqual(store.projectDetails(projectId).revisions, []);

  let page;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + base);
    await page.getByText('Upload a browser build', { exact: true }).click();
    const form = page.locator('form[action="' + path + '"]');
    await form.getByLabel('Revision label').fill('Private ZIP');
    await form.getByLabel('Revision notes').fill('Play and verify the switch.');
    await form.getByLabel('Browser export').setInputFiles({ name: 'dist.zip', mimeType: 'application/zip', buffer: build });
    await Promise.all([page.waitForURL(url => url.pathname === base && url.hash.startsWith('#revision-')),
      form.getByRole('button', { name: 'Upload to review queue' }).click()]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  } else {
    assert.equal((await send(path, upload('dist.zip', build, 'Private ZIP'))).status, 303);
  }
  const [revision] = store.projectDetails(projectId).revisions;
  assert.equal(revision.label, 'Private ZIP');
  const revisionPath = base + '/revisions/' + revision.id;
  assert.equal((await send(revisionPath + '/publish', new URLSearchParams())).status, 409);
  assert.deepEqual(store.catalog(), []);
  assert.equal((await send(revisionPath + '/play', null, '')).headers.get('location'), '/studio/sign-in');
  if (page) {
    await page.goto(origin + revisionPath + '/play');
    const game = await paintedGame(page);
    await game.getByRole('button', { name: 'Pulse' }).tap();
    await game.getByText('Signal found', { exact: true }).waitFor();

    // Test mouse input on a desktop viewport separately from mobile touch.
    const desktop = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    try {
      await desktop.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await desktop.goto(origin + revisionPath + '/play');
      const player = await paintedGame(desktop);
      await player.getByRole('button', { name: 'Pulse' }).click();
      await player.getByText('Signal found', { exact: true }).waitFor();
    } finally {
      await desktop.close();
    }
  }
  assert.equal((await send(path, upload('dist.zip', build, 'Private ZIP'))).status, 409);
  assert.equal((await readdir(root)).length, 1);
  const single = '<!doctype html><title>Single file build</title><p>Waiting for signal.</p>';
  assert.equal((await send(path, upload('signal.html', single, 'HTML upload'))).status, 303);
  assert.equal((await readdir(root)).length, 2);

  const review = new URLSearchParams({ decision: 'accepted', reviewer: 'Owner', evidence: 'Played the checked export.' });
  assert.equal((await send(revisionPath + '/review', review)).status, 303);
  assert.equal((await send(revisionPath + '/publish', new URLSearchParams())).status, 303);
  const release = store.catalog()[0].id;
  assert.equal(await (await send('/play-assets/' + release + '/', null, '')).text(), html);
  assert.equal(await (await send('/play-assets/' + release + '/assets/game.js', null, '')).text(), script);
});
