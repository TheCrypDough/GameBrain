import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

test('upgrading keeps manual evidence on schema 81 projects without inventing team checks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-workbench-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'studio.sqlite');
  const studio = openStudio(file);
  let project, id;
  try {
    project = studio.createProject({ title: 'Channel', media: 'game', creator: 'QA', description: 'Signal.' });
    const [original, later] = ['First', 'Second'].map(label => studio.addRevision(project,
      { label, destination: 'external', url: 'https://example.test/', notes: 'Game.' }));
    id = randomUUID();
    studio.workbench.add(project, original, { id, title: 'Signal', observed: 'No flash.', expected: 'Flash.' }, null);
    studio.workbench.retest(project, id, { revisionId: later, notes: 'One flash.', result: 'passed' });
  } finally { studio.close(); }
  const prior = new DatabaseSync(file);
  try { prior.exec('DROP TABLE team_check_retest; DROP TABLE team_check_note; PRAGMA user_version = 81;'); }
  finally { prior.close(); }
  const upgraded = openStudio(file);
  try {
    const { retests } = upgraded.workbench.details(project, id);
    assert.deepEqual(retests.map(row => [row.kind, row.notes, row.check_id]), [['manual', 'One flash.', null]]);
  } finally { upgraded.close(); }
  const db = new DatabaseSync(file);
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});

test('stores a verified private finding on the observed revision and tracks its mission and later retests', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-workbench-')));
  const storage = join(root, 'images');
  const store = openStudio(':memory:');
  const accessKey = 'workbench-fixture-access-key';
  const server = createStudioServer({ store, accessKey, workbenchFiles: createWorkbenchFiles(storage) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, { fields, form, auth = true, method = fields || form ? 'POST' : 'GET', range } = {}) => fetch(origin + path, {
    method, body: form ?? (fields && new URLSearchParams(fields)), redirect: 'manual',
    headers: { Origin: origin, Cookie: auth ? cookie : '', ...(range ? { Range: range } : {}) }
  });
  async function post(path, options) {
    const response = await send(path, options);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { fields: { key: accessKey } })).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Signal project', creator: 'Fixture artist', media: 'game', description: 'A receiver station.' };
  const first = store.createProject(fields);
  const second = store.createProject(fields);
  const project = `/studio/projects/${first}`;
  const add = (projectId, label) => store.addRevision(projectId, {
    label, destination: 'browser', url: 'https://example.test/game', notes: 'Fixture.'
  });
  const earlier = add(first, 'Earlier');
  const observedRevision = add(first, 'Observed');
  const later = add(first, 'Retest');
  const unrelated = add(second, 'Other project');
  const captured = `${project}/revisions/${observedRevision}/findings`;
  const id = randomUUID();
  const title = 'Signal button lacks feedback';
  const observed = 'At the first gate I press Pulse while the channel is wrong; the status stays unchanged.';
  const expected = 'Show a clear wrong-channel hint after the pulse.';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/n1sAAAAASUVORK5CYII=', 'base64');
  function form({ screenshot = new Blob([png], { type: 'image/png' }), frameMs = '', findingId = id } = {}) {
    const data = new FormData();
    for (const [key, value] of Object.entries({ id: findingId, title, observed, expected, frameMs })) data.set(key, value);
    if (screenshot) data.set('image', screenshot, 'screenshot.png');
    return data;
  }
  assert.equal((await send(captured, { form: form(), auth: false })).status, 401);
  assert.equal((await send(captured, { form: form({ screenshot: new Blob(['<svg>unsafe type</svg>'], { type: 'image/svg+xml' }) }) })).status, 400);
  assert.equal((await send(captured, { form: form({ frameMs: '250' }) })).status, 400);
  assert.equal((await send(`${project}/revisions/${unrelated}/findings`, { form: form() })).status, 404);
  const finding = await post(captured, { form: form() });
  assert.equal(finding, `${project}/workbench/${id}`);
  assert.equal((await send(captured, { form: form() })).status, 409);
  assert.equal((await readdir(storage)).length, 1);
  assert.match(await (await send(finding)).text(), /Observed on[\s\S]*Observed[\s\S]*wrong-channel hint/u);
  assert.doesNotMatch(await (await send(`${project}/workbench?revision=${later}`)).text(), /Signal button lacks feedback/u);
  assert.equal((await send(`${finding}/image`, { auth: false })).status, 401);
  assert.equal((await send(`/studio/projects/${second}/workbench/${id}/image`)).status, 404);
  const image = await send(`${finding}/image`, { range: 'bytes=0-7' });
  assert.equal(image.status, 206);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png.subarray(0, 8));
  assert.equal((await send(`${finding}/image`, { method: 'HEAD' })).headers.get('content-length'), String(png.length));

  const request = { agentId: 'fixture-qa', action: 'test', specialist: 'Test Engineer', instructions: 'Check adverse input.' };
  assert.equal((await send(`${finding}/mission`, { fields: request })).status, 409);
  store.missions.saveScope(first, { workspace: root, mode: 'yolo', agentIds: [request.agentId], actions: [request.action] });
  const draft = await post(`${finding}/mission`, { fields: request });
  assert.equal(await post(`${finding}/mission`, { fields: request }), draft);
  const mission = store.missions.details(first, draft.split('/').at(-1));
  assert.equal(mission.state, 'draft');
  assert.equal(mission.workbenchFinding.finding_id, id);
  assert.ok(mission.tasks[0].instructions.includes(observedRevision));
  assert.match(await (await send(draft)).text(), /Source Workbench finding/u);
  for (const revisionId of [observedRevision, earlier, unrelated]) {
    assert.equal((await send(`${finding}/retest`, { fields: { revisionId, result: 'passed', notes: 'Verified.' } })).status, 409);
  }
  await post(`${finding}/retest`, { fields: { revisionId: later, result: 'failed', notes: 'Hint still missing.' } });
  assert.match(await (await send(finding)).text(), /Still reproducible/u);
  await post(`${finding}/retest`, { fields: { revisionId: later, result: 'passed', notes: 'Hint appears on the first pulse.' } });
  assert.match(await (await send(finding)).text(), /Hint appears on the first pulse[\s\S]*Passed[\s\S]*Hint still missing/u);
  assert.equal(store.councilSource(first, observedRevision).findings[0].title, title);
  assert.deepEqual(store.councilSource(first, later).findings, []);

  store.review(first, observedRevision, { reviewer: 'Fixture reviewer', decision: 'accepted', evidence: 'Accepted manually.' });
  const release = store.publish(first, observedRevision);
  for (const path of [`/releases/${release}`, `/releases/${release}/export`]) {
    assert.doesNotMatch(await (await send(path, { auth: false })).text(), /Signal button lacks feedback|workbench|screenshot\.png/u);
  }

  await t.test('audience feedback can become a private finding on an older release', async () => {
    const accepted = { reviewer: 'Fixture reviewer', decision: 'accepted', evidence: 'Checked the candidate.' };
    store.review(first, later, accepted);
    const currentRelease = store.publish(first, later);
    const releasePath = `/releases/${release}`;
    const visitor = { kind: 'friction', note: 'The dial reads <off> after I turn it.',
      steps: 'Select channel 7 and press Pulse twice.', expected: 'The dial should show channel 7.' };
    await post(`${releasePath}/feedback`, { auth: false, fields: visitor });
    await post(`${releasePath}/feedback`, { auth: false, fields: { note: 'An older plain note.' } });
    assert.equal((await send(`${releasePath}/feedback`, { auth: false, fields: { ...visitor, positionMs: '0' } })).status, 409);
    assert.equal((await send(`${releasePath}/feedback`, { auth: false, fields: { ...visitor, kind: 'unknown' } })).status, 400);
    const [legacy, report] = store.projectDetails(first).feedback;
    assert.equal(legacy.kind, 'general');
    assert.equal(report.kind, 'friction');
    assert.equal(report.steps, visitor.steps);
    assert.equal(report.expected, visitor.expected);
    assert.equal(report.label, 'Observed');

    const ownerPage = await (await send(project)).text();
    assert.match(ownerPage, /Observed · Problem or friction[\s\S]*The dial reads &lt;off&gt;[\s\S]*Select channel 7/u);
    for (const publicPath of [releasePath, `${releasePath}/export`, `/releases/${currentRelease}`]) {
      assert.doesNotMatch(await (await send(publicPath, { auth: false })).text(), /The dial reads|An older plain note|press Pulse twice/u);
    }
    const promote = `${project}/feedback/${report.id}/finding`;
    const summary = { title: 'Channel dial stuck',
      observed: `${visitor.note}\n${visitor.steps}`, expected: visitor.expected };
    assert.equal((await send(promote, { auth: false, fields: summary })).status, 401);
    assert.equal((await send(`/studio/projects/${second}/feedback/${report.id}/finding`, { fields: summary })).status, 404);
    const findingPath = await post(promote, { fields: summary });
    assert.equal(await post(promote, { fields: summary }), findingPath);
    const findingId = findingPath.split('/').at(-1);
    const saved = store.workbench.finding(first, findingId);
    assert.equal(saved.revision_id, observedRevision);
    assert.equal(saved.feedback_id, report.id);
    assert.equal(store.projectDetails(first).feedback.find(item => item.id === report.id).finding_id, findingId);
    assert.match(await (await send(findingPath)).text(), new RegExp(`#feedback-${report.id}"[^>]*>Original audience feedback`, 'u'));
    assert.deepEqual(store.workbench.list(first, observedRevision, 1).rows.filter(item => item.title === summary.title)
      .map(item => item.id), [findingId]);

    const followUp = await post(`${findingPath}/mission`, { fields: request });
    const followUpMission = store.missions.details(first, followUp.split('/').at(-1));
    assert.equal(followUpMission.state, 'draft');
    assert.equal(followUpMission.workbenchFinding.finding_id, findingId);
    assert.ok(followUpMission.tasks[0].instructions.includes(observedRevision));
    assert.match(followUpMission.tasks[0].instructions, /Verify the reported behavior[\s\S]*Select channel 7/u);
    await post(`${findingPath}/retest`, { fields: { revisionId: later, result: 'passed', notes: 'The dial displays 7.' } });
    assert.match(await (await send(findingPath)).text(), /The dial displays 7/u);
    assert.equal(store.projectDetails(first).listing.release_id, currentRelease);

    store.withdraw(first, currentRelease);
    const legacyPath = `${project}/feedback/${legacy.id}/finding`;
    assert.equal((await send(legacyPath, { fields: { ...summary, expected: '' } })).status, 400);
    const legacyFinding = await post(legacyPath, { fields: { ...summary, observed: legacy.note } });
    assert.match(await (await send(legacyFinding)).text(), /An older plain note/u);
  });
});
