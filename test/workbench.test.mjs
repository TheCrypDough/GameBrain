import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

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
});
