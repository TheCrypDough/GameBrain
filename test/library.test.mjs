import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('pins exact private Library snapshots across projects and Studio restarts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-library-test-'));
  const source = join(root, 'incoming');
  const storage = join(root, 'stored');
  const database = join(root, 'studio.sqlite');
  const accessKey = 'fixture-library-studio-key';
  const first = Buffer.from('Original film fixture bytes');
  const last = Buffer.from('New film fixture bytes');
  let server;
  let store;
  let origin;
  let cookie;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  t.after(async () => {
    await stop();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(source);
  await writeFile(join(source, 'signal cut.mp4'), first);
  await writeFile(join(source, 'active.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(root, 'outside.mp4'), first);
  if (process.platform !== 'win32') await symlink(join(root, 'outside.mp4'), join(source, 'outside-link.mp4'));

  function send(path, { fields, authenticated = true, range, method = fields ? 'POST' : 'GET', from = origin } = {}) {
    return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields), headers: {
      Cookie: authenticated ? cookie ?? '' : '', Origin: from, ...(range ? { Range: range } : {})
    } });
  }
  async function start(sourceDirectory) {
    store = openStudio(database);
    server = createStudioServer({ store, accessKey, libraryFiles: createLibraryFiles({ sourceDirectory, storageDirectory: storage }) });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    const login = await send('/studio/sign-in', { fields: { key: accessKey }, authenticated: false });
    cookie = login.headers.get('set-cookie').split(';')[0];
  }
  await start(source);
  assert.match(await (await send('/studio')).text(), /\/studio\/library">Library/u);
  assert.equal((await send('/studio/library', { authenticated: false })).headers.get('location'), '/studio/sign-in');
  const route = '/studio/library/assets';
  const input = {
    title: 'Signal Cut', label: 'First cut', file: 'signal cut.mp4', credit: 'Original <Studio>',
    rights: 'Project owned', tool: 'FFmpeg', source: 'https://example.test/original'
  };
  assert.equal((await send(route, { fields: input, from: 'https://other.example.test' })).status, 403);
  const invalid = ['../outside.mp4', join(root, 'outside.mp4')];
  if (process.platform !== 'win32') invalid.push('outside-link.mp4');
  for (const file of invalid) assert.equal((await send(route, { fields: { ...input, file } })).status, 400);
  assert.equal((await send(route, { fields: { ...input, source: 'https://user@other.example.test' } })).status, 400);

  const imported = await send(route, { fields: input });
  assert.equal(imported.status, 303);
  const [asset, anchor] = imported.headers.get('location').split('#');
  const version = anchor.slice('version-'.length);
  const path = `${asset}/versions/${version}`;
  const page = await (await send(asset)).text();
  assert.match(page, /Original &lt;Studio&gt;/u);
  assert.match(page, /Project owned|FFmpeg|example\.test\/original/u);
  assert.doesNotMatch(page, /<Studio>/u);
  assert.ok(page.includes(`${path}/preview`));
  assert.match(await (await send('/studio/library?kind=video&q=signal')).text(), /Signal Cut/u);
  assert.doesNotMatch(await (await send('/studio/library?kind=audio&q=signal')).text(), /Signal Cut/u);
  assert.equal((await send('/studio/library?page=-1')).status, 400);
  assert.equal((await send(`${path}/preview`, { authenticated: false })).status, 401);

  const one = store.createProject({ title: 'First project', media: 'game', creator: 'GameBrain', description: 'Use the signal clip.' });
  const two = store.createProject({ title: 'Second project', media: 'film', creator: 'GameBrain', description: 'Reuse the signal clip.' });
  for (const projectId of [one, two, one]) assert.equal((await send(`${path}/pin`, { fields: { projectId } })).status, 303);
  assert.deepEqual(store.library.projectAssets(one).map(item => item.version_id), [version]);
  assert.equal((await readdir(storage)).length, 1);
  const projects = [one, two].map(id => `/studio/projects/${id}`);
  for (const project of projects) assert.match(await (await send(project)).text(), /First cut/u);
  const revision = store.addRevision(one, { label: '0.1', destination: 'browser', url: 'https://example.test/game', notes: 'Private notes' });
  store.review(one, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Fixture release confirmed.' });
  const release = store.publish(one, revision);
  for (const url of [`/releases/${release}`, `/releases/${release}/export`]) {
    assert.doesNotMatch(await (await send(url, { authenticated: false })).text(), /Signal Cut|Project owned|\/studio\/library/u);
  }

  await writeFile(join(source, 'signal cut.mp4'), last);
  assert.equal((await send(`${asset}/versions`, { fields: input })).status, 409);
  assert.equal((await readdir(storage)).length, 1);
  const newer = await send(`${asset}/versions`, { fields: { ...input, label: 'Second cut' } });
  const newVersion = newer.headers.get('location').split('#version-')[1];
  for (const project of projects) assert.doesNotMatch(await (await send(project)).text(), /Second cut/u);
  assert.deepEqual(store.library.projectAssets(two).map(item => item.version_id), [version]);
  const svg = await send(route, { fields: { ...input, title: 'SVG source', file: 'active.svg' } });
  const [svgAsset, svgAnchor] = svg.headers.get('location').split('#version-');
  assert.equal((await send(`${svgAsset}/versions/${svgAnchor}/preview`)).status, 404);
  const download = await send(`${svgAsset}/versions/${svgAnchor}/download`);
  assert.match(download.headers.get('content-disposition'), /^attachment/u);
  assert.equal(download.headers.get('content-type'), 'application/octet-stream');

  await stop();
  await start();
  const stored = await send(`${path}/download`);
  assert.equal(stored.headers.get('content-type'), 'application/octet-stream');
  assert.deepEqual(Buffer.from(await stored.arrayBuffer()), first);
  assert.deepEqual(Buffer.from(await (await send(`${asset}/versions/${newVersion}/download`)).arrayBuffer()), last);
  const partial = await send(`${path}/preview`, { range: 'bytes=0-7' });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-type'), 'video/mp4');
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), first.subarray(0, 8));
  const head = await send(`${path}/download`, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), String(first.length));
  assert.equal(await head.text(), '');

  const altered = join(storage, randomUUID());
  await writeFile(altered, Buffer.alloc(first.length, 97));
  await rename(altered, join(storage, version));
  assert.equal((await send(`${path}/download`)).status, 409);
  assert.equal((await send(`${projects[0]}/assets`, { fields: { versionId: version } })).status, 303);
  assert.deepEqual(store.library.projectAssets(one), []);
  assert.deepEqual(store.library.projectAssets(two).map(item => item.version_id), [version]);
});
