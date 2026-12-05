import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibraryFiles, libraryReferenceLoader } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('saves a completed handoff as a private document and gives a later mission only its selected version', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-library-handoff-'));
  const storageDirectory = join(root, 'library');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory });
  const accessKey = 'fixture-library-handoff-key';
  const modelRequests = [];
  let at = Date.now();
  const backend = { provider: 'ollama', model: 'library-fixture', installedDigest: async () => 'f'.repeat(64),
    async complete({ messages }) {
      const input = JSON.parse(messages[1].content);
      modelRequests.push(input);
      return { complete: true, message: { role: 'assistant', content: input.reference?.text ?? input.instructions } };
    } };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, loadReference: libraryReferenceLoader(store.library, libraryFiles), clock: () => at }) });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const server = createStudioServer({ store, runner, accessKey, libraryFiles }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, fields, authenticated = true) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
    body: fields && new URLSearchParams(fields), redirect: 'manual', headers: { Origin: origin, Cookie: authenticated ? cookie : '' } });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Radio fixture', media: 'game', creator: 'Studio', description: 'First loop.' });
  const other = store.createProject({ title: 'Other project', media: 'game', creator: 'Studio', description: 'Own context.' });
  for (const id of [project, other]) store.missions.saveScope(id,
    { workspace: process.cwd(), mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  const missions = `/studio/projects/${project}/missions`;
  const taskFields = { specialist: 'GDD Specialist', agentId: specialistConsultant.id, action: 'plan' };
  async function draft(instructions, referenceId = '') {
    const path = await post(missions, { title: 'Plan the radio loop', goal: 'Record a checkable decision.' });
    await post(`${path}/tasks`, { ...taskFields, instructions, referenceId });
    return path;
  }
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const authorize = path => post(`${path}/authorize`, { mode: 'mission', reviewed: details(path).reviewKey });
  async function run() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    at += 4000;
  }
  const first = await draft('# First loop\nRestore the relay with three pulses.');
  const firstSave = `${first}/tasks/${details(first).tasks[0].id}/library`;
  const firstFields = { title: 'Living GDD', label: 'First loop' };
  assert.equal((await send(firstSave, firstFields)).status, 404);
  await authorize(first);
  await run();
  assert.equal((await send(firstSave.replace(project, other), firstFields)).status, 404);
  const [saved, retry] = await Promise.all([post(firstSave, firstFields), post(firstSave, firstFields)]);
  assert.equal(saved, retry);
  const [assetPath, anchor] = saved.split('#version-');
  const firstId = anchor;
  assert.equal((await readdir(storageDirectory)).length, 1);
  assert.match(await (await send(assetPath)).text(), /Source specialist handoff/u);
  const download = `${assetPath}/versions/${firstId}/download`;
  assert.equal((await send(download, undefined, false)).status, 401);
  const response = await send(download);
  assert.match(response.headers.get('content-disposition'), /^attachment/u);
  assert.equal(await response.text(), details(first).tasks[0].answer);

  const crossProject = await post(`/studio/projects/${other}/missions`, { title: 'Separate project', goal: 'Test context isolation.' });
  assert.equal((await send(`${crossProject}/tasks`, { ...taskFields, instructions: 'Review.', referenceId: firstId })).status, 404);
  const later = await draft('Write a playtest note from this exact reference.', firstId);
  assert.match(await (await send(later)).text(), /Reviewed Library reference[\s\S]*Living GDD · First loop/u);
  const second = await draft('# Second loop\nA new requirement.');
  await authorize(second);
  await run();
  const secondSave = `${second}/tasks/${details(second).tasks[0].id}/library`;
  const existingAsset = assetPath.split('/').at(-1);
  assert.equal((await send(secondSave, { assetId: existingAsset, label: 'First loop' })).status, 409);
  await post(secondSave, { assetId: existingAsset, label: 'Second loop' });
  assert.equal(store.library.projectAssets(project).length, 2);
  await authorize(later);
  await run();
  assert.deepEqual(modelRequests.at(-1).reference,
    { title: 'Living GDD', version: 'First loop', text: details(first).tasks[0].answer });

  const revoked = await draft('Use the pinned text.', firstId);
  await authorize(revoked);
  store.library.unpin(project, firstId);
  const sent = modelRequests.length;
  await run();
  assert.equal(details(revoked).tasks[0].run_state, 'failed');
  assert.match(details(revoked).tasks[0].answer, /Pin a Markdown or text reference/u);
  assert.equal(modelRequests.length, sent);

  store.library.pin(project, existingAsset, firstId);
  const tampered = await draft('Use the saved GDD.', firstId);
  await authorize(tampered);
  await writeFile(join(storageDirectory, firstId), Buffer.alloc(Buffer.byteLength(details(first).tasks[0].answer), 'x'));
  await run();
  assert.equal(details(tampered).tasks[0].run_state, 'failed');
  assert.match(details(tampered).tasks[0].answer, /stored file no longer matches/u);
  assert.equal(modelRequests.length, sent);
});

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
