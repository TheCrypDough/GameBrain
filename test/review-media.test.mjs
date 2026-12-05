import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('private previews preserve the imported revision and never enter the public release', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-preview-test-'));
  const source = join(root, 'incoming');
  const storage = join(root, 'managed');
  const filename = join(root, 'studio.sqlite');
  const key = 'test-local-key-for-studio-only';
  const video = Buffer.from('0000ftypmp42review fixture bytes');
  const hash = createHash('sha256').update(video).digest('hex');
  let server;
  let store;
  async function closeStudio() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  t.after(async () => {
    await closeStudio();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(source);
  await writeFile(join(source, 'cut.mp4'), video);
  await writeFile(join(root, 'outside.mp4'), video);
  await writeFile(join(source, 'not-video.mp4'), 'ordinary file bytes');

  async function startStudio(sourceDirectory) {
    store = openStudio(filename);
    const reviewMedia = createReviewMedia({ sourceDirectory, storageDirectory: storage });
    server = createStudioServer({ store, accessKey: key, reviewMedia });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    return function send(path, { cookie, fields, method = fields ? 'POST' : 'GET', range } = {}) {
      const headers = fields ? { Origin: origin } : {};
      if (cookie) headers.Cookie = cookie;
      if (range) headers.Range = range;
      return fetch(origin + path, { method, headers, body: fields && new URLSearchParams(fields), redirect: 'manual' });
    };
  }

  let send = await startStudio(source);
  async function signIn(device) {
    const response = await send('/studio/sign-in', { fields: { key, device } });
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie').split(';')[0];
  }

  let desktop = await signIn('Desktop');
  const created = await send('/studio/projects', { cookie: desktop,
    fields: { title: 'Private cut', media: 'film', creator: 'Studio', description: 'An original film.' } });
  assert.equal(created.status, 303);
  const project = created.headers.get('location');
  const fields = { label: 'First cut', destination: 'watch', notes: 'Review the edit.', url: '' };
  const rejectedPaths = ['../outside.mp4', join(root, 'outside.mp4'), 'not-video.mp4'];
  if (process.platform !== 'win32') {
    await symlink(join(root, 'outside.mp4'), join(source, 'outside-link.mp4'));
    rejectedPaths.push('outside-link.mp4');
  }
  for (const path of rejectedPaths) {
    assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, previewFile: path } })).status, 400);
  }
  assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, previewFile: 'cut.mp4' } })).status, 303);
  assert.equal((await send(`${project}/revisions`, { cookie: desktop, fields: { ...fields, previewFile: 'cut.mp4' } })).status, 409);
  assert.equal((await readdir(storage)).length, 1);
  const page = await (await send(project, { cookie: desktop })).text();
  const player = page.match(/href="(\/studio\/projects\/[a-f0-9-]+\/revisions\/[a-f0-9-]+\/preview)"/u)?.[1];
  assert.ok(player);
  assert.doesNotMatch(page, /cut\.mp4/u);
  const media = `${player}/media`;
  const revision = player.slice(0, -'/preview'.length);
  const wrongProject = (await send('/studio/projects', { cookie: desktop,
    fields: { title: 'Different project', media: 'film', creator: 'Studio', description: 'Another film.' } })).headers.get('location');
  assert.equal((await send(media.replace(project, wrongProject), { cookie: desktop })).status, 404);
  assert.equal((await send(player)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(media, { range: 'bytes=0-7' })).status, 401);

  await closeStudio();
  await writeFile(join(source, 'cut.mp4'), Buffer.alloc(video.length));
  send = await startStudio();
  desktop = await signIn('Desktop');
  const phone = await signIn('Phone');
  const screen = await send(player, { cookie: phone });
  assert.equal(screen.status, 200);
  assert.match(screen.headers.get('content-security-policy'), /media-src 'self'/u);
  assert.match(await screen.text(), new RegExp(hash, 'u'));
  const full = await send(media, { cookie: phone });
  assert.equal(full.headers.get('cache-control'), 'no-store');
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  assert.equal(full.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), video);
  const partial = await send(media, { cookie: phone, range: 'bytes=4-7' });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 4-7/${video.length}`);
  assert.equal(await partial.text(), 'ftyp');
  const tail = await send(media, { cookie: phone, range: 'bytes=-5' });
  assert.deepEqual(Buffer.from(await tail.arrayBuffer()), video.subarray(-5));
  const invalid = await send(media, { cookie: phone, range: `bytes=${video.length}-` });
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get('content-range'), `bytes */${video.length}`);
  const head = await send(media, { cookie: phone, method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), String(video.length));
  assert.equal(await head.text(), '');

  const postRevision = (operation, fields = {}) => send(`${revision}/${operation}`, { cookie: desktop, fields });
  assert.equal((await postRevision('review', { reviewer: 'Editor', decision: 'accepted', evidence: 'The intended cut.' })).status, 303);
  assert.equal((await postRevision('publish')).status, 409);
  assert.equal((await postRevision('destination', { destination: 'watch', url: 'https://example.test/cut' })).status, 303);
  assert.equal((await postRevision('destination', { destination: 'watch', url: 'https://example.test/other' })).status, 409);
  assert.equal((await postRevision('publish')).status, 303);
  const release = `/releases/${store.catalog()[0].id}`;
  for (const route of [release, `${release}/export`]) {
    const response = await send(route);
    const body = await response.text();
    assert.equal(response.status, 200);
    assert.match(body, /https:\/\/example\.test\/cut/u);
    assert.doesNotMatch(body, /\/preview|cut\.mp4|revision_preview/u);
    assert.ok(!body.includes(hash));
  }
  for (const route of ['/watch', '/watch/media', '/watch/captions']) {
    assert.equal((await send(release + route)).status, 404);
  }
  await send('/studio/sign-out', { cookie: phone, fields: {} });
  assert.equal((await send(media, { cookie: phone })).status, 401);
  assert.equal((await send(media, { cookie: desktop, method: 'HEAD' })).status, 200);
});
