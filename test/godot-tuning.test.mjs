import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyGodotTuning, readGodotTuning, tuningProposal } from '../src/godot-tuning.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const initial = '{"channel":7,"pulses":3}\r\n';
const response = JSON.stringify({ values: { channel: 7, pulses: 4 }, reason: 'Increase the timing challenge.' });

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-tuning-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'gamebrain-godot.json'), JSON.stringify({ smokeScript: 'smoke.gd', tuning: {
    file: 'tuning.json', fields: { channel: { description: 'Target channel', choices: [3, 7] }, pulses: { description: 'Pulse count', min: 2, max: 6 } }
  } }));
  await writeFile(join(root, 'tuning.json'), initial);
  return root;
}

test('checks bounded tuning values and restores the exact saved file after failed verification', async t => {
  const root = await fixture(t);
  const path = join(root, 'tuning.json');
  const current = await readGodotTuning(root);
  const { tuning } = tuningProposal(current, response).data;
  assert.throws(() => tuningProposal(current, '{"values":{"channel":7,"pulses":999},"reason":"Too many"}'), /permitted integer/u);
  await writeFile(path, initial.trim());
  await assert.rejects(applyGodotTuning(root, tuning, async () => assert.fail('Stale change ran')), /settings changed/u);
  assert.equal(await readFile(path, 'utf8'), initial.trim());
  await writeFile(path, initial);

  await assert.rejects(applyGodotTuning(root, tuning, async () => {
    assert.equal(JSON.parse(await readFile(path, 'utf8')).pulses, 4);
    throw new Error('The station controls failed.');
  }), /Studio restored the original tuning/u);
  assert.equal(await readFile(path, 'utf8'), initial);

  await assert.rejects(applyGodotTuning(root, tuning, async () => {
    await writeFile(path, '{"channel":3,"pulses":5}');
    throw new Error('The station controls failed again.');
  }), /automatic restoration could not complete/u);
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { channel: 3, pulses: 5 });
  await writeFile(path, initial);
  const result = await applyGodotTuning(root, tuning, async () => 'Smoke verified');
  assert.equal(result, 'Smoke verified');
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { channel: 7, pulses: 4 });
});

test('drafts an exact edit from a completed same-project proposal and holds it for authorization', async t => {
  const workspace = await fixture(t);
  const store = openStudio(':memory:');
  const accessKey = 'fixture-tuning-studio-key';
  const server = createStudioServer({ store, accessKey });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  function send(path, fields) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
      headers: { Cookie: cookie, Origin: origin }, redirect: 'manual' });
  }

  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Relay', media: 'game', creator: 'GameBrain', description: 'Restore a station.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const agent = 'gamebrain-ollama-tuning';
  const { missions } = store;
  const scope = { workspace, mode: 'mission', agentIds: [agent, 'gamebrain-godot'], actions: ['plan', 'improve'] };
  missions.saveScope(project, { ...scope, actions: ['plan'] });
  const source = missions.create(project, { title: 'Plan the tuning', goal: 'Increase the challenge.' });
  const path = `/studio/projects/${project}/missions/${source}`;
  missions.addTask(project, source, { specialist: 'Godot Tuning', agentId: agent, action: 'plan', instructions: 'Recommend four pulses.' });
  const task = missions.details(project, source).tasks[0];
  const edit = `${path}/tasks/${task.id}/tuning`;
  assert.equal((await send(edit, {})).status, 404);
  missions.authorize(project, source, 'mission', missions.details(project, source).reviewKey);
  const at = Date.now();
  const transmission = missions.claim(at);
  const jobId = 'c'.repeat(64);
  store.ollamaJobs.enqueue({ id: jobId, taskId: task.id, workspace, action: 'plan' }, at);
  missions.record(transmission, { state: 'queued', deliveryId: jobId, nextAt: at + 1 }, at);
  const job = store.ollamaJobs.claim(jobId, at);
  store.ollamaJobs.finish(jobId, job.token, tuningProposal(await readGodotTuning(workspace), response), at + 1);
  assert.equal((await send(edit, {})).status, 404);
  const receipt = missions.claim(at + 2);
  missions.record(receipt, { state: 'completed', answer: 'Increase the timing challenge.', nextAt: at + 2 }, at + 2);
  assert.equal((await send(edit.replace(project, other), {})).status, 404);
  assert.equal((await send(edit, {})).status, 409);
  missions.saveScope(project, scope);
  const form = await send(edit, {});
  assert.equal(form.status, 303);
  const draftPath = form.headers.get('location');
  const draftId = draftPath.split('/').at(-1);
  assert.match(await (await send(draftPath)).text(), /pulses · 3 → 4/u);
  assert.equal(missions.claim(at + 3), null);
  assert.equal(await readFile(join(workspace, 'tuning.json'), 'utf8'), initial);
  assert.equal((await send(`${draftPath}/authorize`, { mode: 'mission', reviewed: 'stale' })).status, 409);
  const draft = missions.details(project, draftId);
  assert.equal((await send(`${draftPath}/authorize`, { mode: 'mission', reviewed: draft.reviewKey })).status, 303);
  const dispatched = missions.dispatchInput(missions.claim(at + 4)).mission.tasks[0];
  assert.equal(dispatched.action, 'improve');
  assert.deepEqual(dispatched.input.tuning.after, { channel: 7, pulses: 4 });
});
