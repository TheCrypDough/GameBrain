import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { releaseManifestName } from '../src/release-artifacts.mjs';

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
  const studioHome = await (await get('/studio', true)).text();
  assert.match(studioHome, /Release &amp; Distribution/);
  assert.match(studioHome, /Marketing &amp; Audience/);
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

async function checkRevisionBuild(t, { platform, label, launcher }) {
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-build-review-'));
  const filename = join(dir, 'studio.sqlite');
  let store = openStudio(filename);
  const projectId = store.createProject(project);
  store.addRevision(projectId, first);
  store.close();
  const legacy = new DatabaseSync(filename);
  legacy.exec(`
    ALTER TABLE mission DROP COLUMN brief_id;
    DROP TABLE project_brief;
    ALTER TABLE revision DROP COLUMN build_evidence;
    PRAGMA user_version = 2;
  `);
  legacy.close();
  store = openStudio(filename);
  assert.equal(store.projectDetails(projectId).revisions[0].buildEvidence, null);

  const folder = join(dir, 'build');
  await mkdir(folder);
  const executable = Buffer.from(`fixture ${label} launcher`);
  const pack = Buffer.from('original game data');
  const artifact = (path, data) => ({ path, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  const report = {
    engine: 'godot', version: '4.7.2.stable.official.ed1daf0bf', platform, architecture: 'x64', preset: `${label} Desktop`,
    smoke: { resource: 'res://smoke.gd', passed: true }, boot: { headless: true, frameLimit: 30, marker: '<station ready>', passed: true },
    executable: launcher, artifacts: [artifact(launcher, executable), artifact('game.pck', pack)]
  };
  await Promise.all([
    writeFile(join(folder, releaseManifestName), JSON.stringify(report)),
    writeFile(join(folder, launcher), executable),
    writeFile(join(folder, 'game.pck'), 'modified game data')
  ]);

  const server = createStudioServer({ store, accessKey: loginKey });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(dir, { recursive: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const path = `/studio/projects/${projectId}`;
  let cookie = '';
  const post = (route, fields) => fetch(origin + route, {
    method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: cookie }, body: new URLSearchParams(fields)
  });
  const candidate = { ...first, label: `${label} 0.2`, destination: 'download', buildDirectory: folder };
  assert.equal((await post(`${path}/revisions`, candidate)).status, 401);
  const signIn = await post('/studio/sign-in', { key: loginKey });
  cookie = signIn.headers.get('set-cookie').split(';')[0];
  const rejected = await post(`${path}/revisions`, candidate);
  assert.equal(rejected.status, 409);
  assert.match(await rejected.text(), /build files differ from the release manifest/);
  assert.equal(store.projectDetails(projectId).revisions.length, 1);

  await writeFile(join(folder, 'game.pck'), pack);
  await writeFile(join(folder, 'unexpected-file'), 'extra file');
  assert.equal((await post(`${path}/revisions`, candidate)).status, 409);
  await rm(join(folder, 'unexpected-file'));
  assert.equal((await post(`${path}/revisions`, candidate)).status, 303);
  const revision = store.projectDetails(projectId).revisions.find(item => item.label === candidate.label);
  const stored = openStudio(filename);
  try {
    assert.deepEqual(stored.projectDetails(projectId).revisions.find(item => item.id === revision.id).buildEvidence.artifacts, report.artifacts);
  } finally {
    stored.close();
  }
  const privatePage = await (await fetch(origin + path, { headers: { Cookie: cookie } })).text();
  assert.match(privatePage, /Build files matched the manifest/);
  assert.ok(privatePage.includes(`${label} x64`));
  assert.match(privatePage, /&lt;station ready&gt;/);
  assert.ok(privatePage.includes(report.artifacts[1].sha256));
  assert.ok(!privatePage.includes(folder));
  const revisionPath = `${path}/revisions/${revision.id}`;
  assert.equal((await post(`${revisionPath}/publish`)).status, 409);
  assert.equal((await post(`${revisionPath}/review`, approval)).status, 303);
  assert.equal((await post(`${revisionPath}/publish`)).status, 303);
  const releasePath = `/releases/${store.catalog()[0].id}`;
  for (const route of [releasePath, `${releasePath}/export`]) {
    const text = await (await fetch(origin + route)).text();
    assert.ok(!text.includes(report.artifacts[1].sha256));
    assert.ok(!text.includes(report.version));
  }
}

test('a Windows build attaches private, byte-checked evidence to a Studio revision', t =>
  checkRevisionBuild(t, { platform: 'windows', label: 'Windows', launcher: 'game.exe' }));

test('a Linux build attaches private, byte-checked evidence to a Studio revision', t =>
  checkRevisionBuild(t, { platform: 'linux', label: 'Linux', launcher: 'game' }));
