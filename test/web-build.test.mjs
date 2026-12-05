import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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
