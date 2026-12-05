import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const project = {
  title: 'Quiet Beacon', media: 'game', creator: 'Foxtail Studio', description: 'Find and restore a missing signal.'
};
const first = { label: '0.1', destination: 'browser', url: 'https://example.com/beacon/1', notes: 'First build.' };
const approval = { reviewer: 'QA lead', decision: 'accepted', evidence: 'Checked the identified build.' };
const loginKey = 'test-local-key-for-studio-only';

test('reopening the Studio keeps review, release history, and version-bound feedback', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-studio-test-'));
  const filename = join(directory, 'studio.sqlite');
  let store = openStudio(filename);
  t.after(async () => {
    store.close();
    await rm(directory, { recursive: true });
  });
  const id = store.createProject(project);
  const v1 = store.addRevision(id, first);
  assert.throws(() => store.publish(id, v1), { status: 409 });
  assert.throws(() => store.addRevision(id, first), { status: 409 });
  store.review(id, v1, approval);
  const r1 = store.publish(id, v1);
  assert.equal(store.publish(id, v1), r1);
  store.addFeedback(r1, 'Signal disappeared after level one.');

  const rejected = store.addRevision(id, { ...first, label: '0.2 RC' });
  store.review(id, rejected, { ...approval, decision: 'changes' });
  assert.throws(() => store.publish(id, rejected), { status: 409 });
  assert.equal(store.catalog()[0].id, r1);
  const v2 = store.addRevision(id, { ...first, label: '0.2', url: 'https://example.com/beacon/2' });
  store.review(id, v2, approval);
  const r2 = store.publish(id, v2);
  assert.throws(() => store.withdraw(id, r1), { status: 409 });
  store.addFeedback(r1, 'A second note about the original build.');

  store.close();
  store = openStudio(filename);
  assert.equal(store.catalog({ filter: 'game', search: 'signal' })[0].id, r2);
  assert.equal(store.release(r1).url, first.url);
  assert.equal(store.release(r1).current, 0);
  assert.deepEqual(store.projectDetails(id).feedback.map(note => note.label), ['0.1', '0.1']);
  store.withdraw(id, r2);
  assert.equal(store.catalog().length, 0);
  assert.throws(() => store.release(r1), { status: 404 });
  assert.throws(() => store.addFeedback(r2, 'No longer listed.'), { status: 404 });
  assert.notEqual(store.publish(id, v2), r2);
  assert.throws(() => store.release(r2), { status: 404 });
});

test('normal HTTP routes keep studio actions gated and export only the published revision', async t => {
  const store = openStudio(':memory:');
  const server = createStudioServer({ store, accessKey: loginKey });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const get = (path, authorized = false) => fetch(origin + path, {
    headers: authorized ? { cookie } : {}, redirect: 'manual'
  });
  const post = (path, data = {}, options = {}) => fetch(origin + path, {
    method: 'POST',
    headers: { Origin: options.origin ?? origin, Cookie: options.anonymous ? '' : cookie },
    body: new URLSearchParams(data),
    redirect: 'manual'
  });

  assert.equal((await get('/studio')).headers.get('location'), '/studio/sign-in');
  assert.equal((await get('/studio/sign-in')).headers.get('referrer-policy'), 'same-origin');
  assert.equal((await post('/studio/projects', project)).status, 401);
  assert.equal((await post('/studio/sign-in', { key: 'wrong' })).status, 401);
  const signIn = await post('/studio/sign-in', { key: loginKey });
  cookie = signIn.headers.get('set-cookie').split(';')[0];
  assert.equal(signIn.status, 303);
  assert.match(await (await get('/studio', true)).text(), /Release &amp; Marketing/);
  assert.equal((await post('/studio/projects', project, { origin: 'https://example.com' })).status, 403);

  const created = await post('/studio/projects', { ...project, title: '<Quiet & Beacon>' });
  const projectUrl = created.headers.get('location');
  assert.equal(created.status, 303);
  assert.doesNotMatch(await (await get('/')).text(), /Quiet &amp; Beacon/);
  assert.equal((await post(`${projectUrl}/revisions`, { ...first, url: 'file:///private' })).status, 400);
  assert.equal((await post(`${projectUrl}/revisions`, first)).status, 303);
  const projectId = projectUrl.split('/').at(-1);
  const revisionId = store.projectDetails(projectId).revisions[0].id;
  const revisionUrl = `${projectUrl}/revisions/${revisionId}`;
  assert.equal((await post(`${revisionUrl}/publish`)).status, 409);
  assert.equal((await post(`${revisionUrl}/review`, approval)).status, 303);
  assert.equal((await post(`${revisionUrl}/publish`)).status, 303);
  const release = store.catalog()[0];
  const publicUrl = `/releases/${release.id}`;

  const home = await (await get('/?type=game&q=Foxtail')).text();
  assert.match(home, /&lt;Quiet &amp; Beacon&gt;/);
  assert.doesNotMatch(home, /<Quiet & Beacon>/);
  assert.doesNotMatch(await (await get('/?type=film')).text(), /Quiet/);
  const profile = await (await get('/creators?name=Foxtail%20Studio')).text();
  assert.match(profile, /<h1>Foxtail Studio<\/h1>/);
  const exportResponse = await get(`${publicUrl}/export`);
  assert.equal(exportResponse.status, 200);
  const manifest = await exportResponse.json();
  assert.equal(manifest.revision, first.label);
  assert.equal(manifest.destination.url, first.url);
  assert.equal(manifest.notes, undefined);
  assert.equal((await post(`${publicUrl}/feedback`, { note: 'Private feedback.' }, { anonymous: true })).status, 303);
  assert.doesNotMatch(await (await get(publicUrl)).text(), /Private feedback/);
  assert.match(await (await get(projectUrl, true)).text(), /Private feedback/);
  assert.equal((await post(`${projectUrl}/withdraw`, { releaseId: release.id })).status, 303);
  assert.equal((await get(publicUrl)).status, 404);
  assert.equal((await post('/studio/sign-out')).status, 303);
  assert.equal((await get('/studio', true)).headers.get('location'), '/studio/sign-in');
});
