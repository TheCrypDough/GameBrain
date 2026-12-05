import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { ZipFile } from 'yazl';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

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
  const script = 'document.body.textContent = "Initial release";';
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
  assert.equal((await send(`${path}/play`)).headers.get('location'), '/studio/sign-in');

  const screening = await send(`${path}/play`, { cookie: phone });
  assert.equal(screening.headers.get('referrer-policy'), 'same-origin');
  const screenHtml = await screening.text();
  const privateAssets = screenHtml.match(/src="(\/screen-assets\/[A-Za-z0-9_-]+\/)"/u)?.[1];
  assert.ok(privateAssets);
  assert.match(screenHtml, /sandbox="allow-scripts allow-pointer-lock"/u);
  assert.match(screenHtml, /View SHA-256 hashes/u);
  assert.match(screenHtml, /Record a finding/u);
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

  const [snapshot] = await readdir(saved);
  const storedModule = join(saved, snapshot, 'assets', 'game.js');
  const replacedModule = join(saved, snapshot, 'assets', randomUUID());
  await writeFile(replacedModule, Buffer.alloc(Buffer.byteLength(script), 65));
  await rename(replacedModule, storedModule);
  assert.equal((await send(`${assets}assets/game.js`)).status, 409);
  await writeFile(storedModule, script);
  assert.equal(await (await send(`${assets}assets/game.js`)).text(), script);

  assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, label: '0.2', webBuildFolder: 'dist' } })).status, 303);
  const next = store.projectDetails(projectId).revisions[0].id;
  store.review(projectId, next, review);
  const nextRelease = store.publish(projectId, next);
  assert.match(await (await send(`/play-assets/${nextRelease}/assets/game.js`)).text(), /The next release/u);
  assert.equal(await (await send(`${assets}assets/game.js`)).text(), script);
  assert.equal((await send(`${project}/withdraw`, { cookie: desktop, fields: { releaseId: nextRelease } })).status, 303);
  assert.equal((await send(assets)).status, 404);
  assert.equal((await send(`/releases/${nextRelease}/play`)).status, 404);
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
    const game = page.frameLocator('iframe');
    await game.getByRole('button', { name: 'Pulse' }).click();
    await game.getByText('Signal found', { exact: true }).waitFor();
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
