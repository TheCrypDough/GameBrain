import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('turns a private campaign and marketing handoff into versioned, approved release copy', async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-marketing-test-')));
  const accessKey = 'studio-fixture-marketing-key';
  const filename = join(directory, 'studio.sqlite');
  const sent = [];
  const report = 'Rough positioning pass. <Private note from the specialist.>';
  const runner = {
    async queue(message) { sent.push(message); return { deliveryId: 'marketing-delivery' }; },
    async delivery() { return { id: 'marketing-delivery', status: 'completed', answer: report }; }
  };
  let store;
  let server;
  let studio;
  let cookie;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  t.after(async () => {
    await stop();
    await rm(directory, { recursive: true });
  });
  function send(path, fields, { authorized = true, origin = studio } = {}) {
    return fetch(studio + path, {
      method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
      headers: { Origin: origin, Cookie: authorized ? cookie : '' }
    });
  }
  async function start() {
    store = openStudio(filename);
    server = createStudioServer({ store, accessKey, runner });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    studio = `http://127.0.0.1:${server.address().port}`;
    const login = await send('/studio/sign-in', { key: accessKey }, { authorized: false });
    cookie = login.headers.get('set-cookie').split(';')[0];
  }
  await start();
  const projectFields = { title: 'Quiet Beacon', media: 'game', creator: 'Foxtail Studio', description: 'Restore a lonely station.' };
  const create = await send('/studio/projects', projectFields);
  const project = create.headers.get('location');
  const projectId = project.split('/').at(-1);
  const marketing = `${project}/marketing`;
  const otherId = store.createProject({ ...projectFields, title: 'Another game' });
  const other = `/studio/projects/${otherId}/marketing`;
  const brief = { audience: 'Late-night arcade players', positioning: 'Tuning and timing', goal: 'Invite fifty private playtesters', version: '0' };
  assert.match(await (await send(project)).text(), /\/marketing">Marketing/u);
  assert.equal((await send(marketing, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${marketing}/brief`, brief, { origin: 'https://example.test' })).status, 403);
  assert.equal((await send(`${marketing}/mission`, {})).status, 409);
  assert.equal((await send(`${marketing}/brief`, brief)).status, 303);
  assert.equal((await send(`${marketing}/brief`, { ...brief, goal: 'A stale edit' })).status, 409);

  const mission = (await send(`${marketing}/mission`, {})).headers.get('location');
  const missionId = mission.split('/').at(-1);
  assert.match(await (await send(mission)).text(), /Invite fifty private playtesters/u);
  const task = { specialist: 'Social Media Specialist', agentId: 'social', action: 'prepare-marketing', instructions: 'Prepare short social copy.' };
  assert.equal((await send(`${project}/missions/scope`, { workspace: directory, agents: 'social', mode: 'mission', 'allow-prepare-marketing': 'yes' })).status, 303);
  assert.equal((await send(`${mission}/tasks`, task)).status, 303);
  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  const details = store.missions.details(projectId, missionId);
  const taskId = details.tasks[0].id;
  assert.equal((await send(`${marketing}?source=${taskId}`)).status, 404);
  assert.equal((await send(`${mission}/authorize`, { mode: 'mission', reviewed: details.reviewKey })).status, 303);
  assert.equal(await worker.tick(), true);
  at += 4000;
  assert.equal(await worker.tick(), true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Invite fifty private playtesters/u);
  assert.match(sent[0].text, /Prepare reviewable drafts/u);
  assert.equal(store.missions.details(projectId, missionId).complete, true);
  assert.match(await (await send(mission)).text(), /Use report as marketing draft/u);
  assert.equal((await send(`${other}?source=${taskId}`)).status, 404);

  const revision = { label: '0.1', destination: 'browser', url: 'https://example.test/play', notes: 'Private revision notes' };
  assert.equal((await send(`${project}/revisions`, revision)).status, 303);
  const revisionId = store.projectDetails(projectId).revisions[0].id;
  const staged = await (await send(`${marketing}?source=${taskId}`)).text();
  assert.match(staged, /&lt;Private note from the specialist\.&gt;/u);
  assert.doesNotMatch(staged, /<Private note/u);
  const draft = { revisionId, sourceTaskId: taskId, channel: 'social', title: 'Launch post', copy: 'Draft launch copy' };
  assert.equal((await send(`${other}/assets`, draft)).status, 404);
  const asset = await send(`${marketing}/assets`, draft);
  assert.equal(asset.status, 303);
  const assetId = asset.headers.get('location').split('#asset-')[1];
  const assetPath = `${marketing}/assets/${assetId}`;
  const releaseCopy = 'After dark, the signal is yours. Play Quiet Beacon.';
  assert.equal((await send(`${assetPath}/save`, { ...draft, copy: releaseCopy, version: '1' })).status, 303);
  assert.equal((await send(`${assetPath}/approve`, { version: '1' })).status, 409);
  assert.equal((await send(`${assetPath}/approve`, { version: '2' })).status, 303);
  assert.equal((await send(`${assetPath}/save`, { ...draft, version: '2' })).status, 409);
  const revisionPath = `${project}/revisions/${revisionId}`;
  assert.equal((await send(`${revisionPath}/publish`, {})).status, 409);
  const review = { decision: 'accepted', reviewer: 'QA', evidence: 'The station completes.' };
  assert.equal((await send(`${revisionPath}/review`, review)).status, 303);
  assert.equal((await send(`${revisionPath}/publish`, {})).status, 303);
  const release = store.catalog()[0].id;
  const kit = `${marketing}/releases/${release}/export`;
  assert.equal((await send(kit, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${other}/releases/${release}/export`)).status, 404);
  assert.equal((await send(`${marketing}/assets`, { ...draft, title: 'Still private', copy: 'Draft excluded from the kit.' })).status, 303);
  assert.doesNotMatch(await (await send(`/releases/${release}/export`, null, { authorized: false })).text(), /Launch post|Campaign goal|Private revision notes/u);

  await stop();
  await start();
  const download = await send(kit);
  assert.match(download.headers.get('content-disposition'), /attachment; filename="gamebrain-share-.*\.txt"/u);
  const text = await download.text();
  assert.ok(text.includes(releaseCopy));
  assert.ok(text.includes(`${studio}/releases/${release}`));
  assert.doesNotMatch(text, /Private note|private playtesters|Draft excluded|Private revision notes/u);
  assert.deepEqual((await (await send(`${kit}?format=json`)).json()).copy,
    [{ channel: 'social', title: 'Launch post', copy: releaseCopy }]);

  const next = store.addRevision(projectId, { ...revision, label: '0.2' });
  store.review(projectId, next, review);
  const newRelease = store.publish(projectId, next);
  assert.equal((await send(`${marketing}/releases/${newRelease}/export`)).status, 404);
  assert.equal((await send(kit)).status, 200);
  assert.equal((await send(`${assetPath}/retire`, {})).status, 303);
  assert.equal((await send(kit)).status, 404);
  assert.match(await (await send(marketing)).text(), /Retired/u);
});
