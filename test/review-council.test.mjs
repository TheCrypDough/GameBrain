import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { councilRubric, councilSpecialist, judgment } from '../src/review-council.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('two blind readings assess one checked version and produce an unauthorized improvement draft', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-council-')));
  const sourceDirectory = join(workspace, 'exports');
  const storageDirectory = join(workspace, 'stored');
  await mkdir(sourceDirectory);
  const html = '<!doctype html><title>Tide Gate</title><h1>Check the gate.</h1>';
  await writeFile(join(sourceDirectory, 'index.html'), html);
  const webBuilds = createWebBuilds({ sourceDirectory, storageDirectory });
  const store = openStudio(':memory:');
  const model = 'council-fixture:7b';
  const chats = [];
  const qa = 'qa-scope-agent';
  const producer = 'gamebrain-ollama-producer';
  const provider = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') {
      return response.end(JSON.stringify({ models: [{ name: model, size: 1, digest: 'a'.repeat(64) }] }));
    }
    if (request.url === '/api/show') {
      request.resume();
      return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const requestBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    chats.push(requestBody);
    const { assignments } = JSON.parse(requestBody.messages[1].content);
    const ratings = Object.fromEntries(Object.keys(councilRubric).map(key =>
      [key, key === 'clarity' ? { assessment: `owner-${chats.length}`, observation: `Judge ${chats.length} saw the missing clue in the owner’s note.` }
        : { assessment: 'unrated', observation: 'No evidence in the owner notes.' }]));
    const task = (agent, action, instructions) => ({
      assignment: assignments.find(item => item.agentId === agent).number, action, instructions
    });
    const result = assignments ? {
      recommendation: 1, rationale: 'Both judges saw a missing clue. Test its activation directly.',
      options: [
        { title: 'Retest the tide gate clue', goal: 'A new player can identify the opening clue.', tradeoff: 'Smallest check.',
          tasks: [task(qa, 'test', 'On a new build, verify the opening clue is visible before reaching the gate.')] },
        { title: 'Design a clearer opening', goal: 'Compare two ways to teach the player.', tradeoff: 'More design time.',
          tasks: [task(producer, 'plan', 'Describe two opening beats and how to verify player comprehension.')] }
      ]
    } : ratings;
    response.end(JSON.stringify({ done: true, done_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(result) } }));
  }).listen(0, '127.0.0.1');
  await once(provider, 'listening');
  let at = Date.now();
  const ollama = createOllamaRunner({ jobs: store.ollamaJobs, model, clock: () => at,
    address: `http://127.0.0.1:${provider.address().port}` });
  const runner = createProductionRunner({ openBot: { async listAgents() { return [{ id: qa, name: 'QA', actions: ['test'] }]; } }, localText: ollama });
  const accessKey = 'local-review-council-fixture';
  const server = createStudioServer({ store, runner, accessKey, webBuilds }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    await new Promise(resolve => provider.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, body) => fetch(origin + path, { method: body ? 'POST' : 'GET', body: body && new URLSearchParams(body),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  async function post(path, body) {
    const response = await send(path, body);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Tide Gate', media: 'game', creator: 'GameBrain', description: 'A browser puzzle.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  const old = store.addRevision(project, { label: 'v0.1', destination: 'browser', url: 'https://example.test/game', notes: 'Earlier build.' });
  store.review(project, old, { reviewer: 'Creator', evidence: 'Confirmed the opening.', decision: 'accepted' });
  const earlier = store.publish(project, old);
  store.addFeedback(earlier, 'Audience note for the earlier revision only.');
  await post(`${base}/revisions`, { label: 'v0.2', destination: 'browser', notes: 'Candidate build.', webBuildFolder: '.' });
  const current = store.projectDetails(project).revisions.find(revision => revision.label === 'v0.2').id;
  const revision = `${base}/revisions/${current}`;
  const councilPath = `${revision}/council`;
  const observations = 'A first-time player reached the gate without seeing the opening clue.';
  const { missions } = store;
  const scope = { mode: 'mission', workspace, agentIds: [councilSpecialist.id, qa, producer], actions: ['plan', 'test'] };
  assert.equal((await send(councilPath, { observations })).status, 409);
  missions.saveScope(project, scope);
  assert.equal((await send(`/studio/projects/${other}/revisions/${current}/council`, { observations })).status, 404);
  const { build } = store.revisionWebBuild(project, current);
  const snapshot = join(storageDirectory, build.id, 'index.html');
  await writeFile(snapshot, html.replace('Check', 'Touch'));
  assert.equal((await send(councilPath, { observations })).status, 409);
  await writeFile(snapshot, html);
  const missionPath = await post(councilPath, { observations });
  const missionId = missionPath.split('/').at(-1);
  const draft = missions.details(project, missionId);
  assert.equal(draft.council.revision_id, current);
  assert.match(await (await send(missionPath)).text(), /Saved web build manifest · bytes checked/u);
  assert.equal((await send(`${missionPath}/tasks/${draft.tasks[0].id}/remove`, {})).status, 409);
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  await post(`${missionPath}/authorize`, { mode: 'mission', reviewed: draft.reviewKey });
  for (let index = 0; index < 6; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const done = missions.details(project, missionId);
  assert.equal(done.complete, true);
  const payloads = chats.map(chat => JSON.parse(chat.messages[1].content));
  assert.deepEqual(payloads[0], payloads[1]);
  assert.equal(payloads[0].evidence.revision.id, current);
  assert.equal(payloads[0].evidence.observations, observations);
  assert.equal(payloads[0].judges, undefined);
  assert.deepEqual(payloads[2].audienceNotes, []);
  assert.match(payloads[2].judges[0].report, /Judge 1/u);
  assert.match(payloads[2].judges[1].report, /Judge 2/u);
  assert.ok(chats.every(chat => !chat.tools));
  assert.match(await (await send(missionPath)).text(), /Judge’s reading[\s\S]*Unrated/u);
  const option = `${missionPath}/tasks/${done.tasks[2].id}/proposal`;
  const selected = await post(option, { option: '0' });
  const next = missions.details(project, selected.split('/').at(-1));
  assert.equal(next.proposal.revision_id, current);
  assert.equal(next.state, 'draft');
  assert.equal(next.tasks[0].agent_id, qa);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(`${revision}/publish`, {})).status, 409);

  store.review(project, current, { reviewer: 'Creator', evidence: 'Second playtest confirmed the diagnostic.', decision: 'accepted' });
  const released = store.publish(project, current);
  store.addFeedback(released, 'Audience note on the selected v0.2.');
  missions.saveScope(project, { ...scope, mode: 'yolo' });
  const followup = (await post(councilPath, { observations })).split('/').at(-1);
  const followupMission = missions.details(project, followup);
  assert.equal(followupMission.state, 'ready');
  assert.deepEqual(JSON.parse(followupMission.tasks[2].input).council.audienceNotes, ['Audience note on the selected v0.2.']);
});

test('a judge cannot rate a criterion with an unavailable basis', () => {
  const valid = Object.fromEntries(Object.keys(councilRubric).map(key =>
    [key, { assessment: 'unrated', observation: 'No evidence.' }]));
  for (const assessment of ['none-3', 'owner-0', 'qa-3']) {
    const result = { ...valid, stability: { assessment, observation: 'Stability.' } };
    assert.throws(() => judgment({ qa: {} }, JSON.stringify(result)), /unavailable evidence/u);
  }
});
