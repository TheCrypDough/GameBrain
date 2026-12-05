import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('specialist conversations are scoped, persist across reopen and share only chosen replies with Canvas', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-specialist-test-')));
  const database = join(workspace, 'studio.sqlite');
  let store = openStudio(database);
  const model = 'fixture-fiction:7b';
  const accessKey = 'project-specialist-test-key';
  const calls = [];
  const modelServer = createServer(async (req, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: model, size: 1, digest: 'b'.repeat(64) }] }));
    if (req.url === '/api/show') {
      req.resume();
      return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    response.end(JSON.stringify({ done: true, done_reason: 'stop',
      message: { role: 'assistant', content: `Specialist fixture reply ${calls.length}` } }));
  }).listen(0, '127.0.0.1');
  await once(modelServer, 'listening');
  let at = Date.now();
  const ollama = createOllamaRunner({ jobs: store.ollamaJobs, model, address: `http://127.0.0.1:${modelServer.address().port}`, clock: () => at });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText: ollama });
  const studio = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
  await once(studio, 'listening');
  t.after(async () => {
    await new Promise(resolve => studio.close(resolve));
    await runner.stop();
    await new Promise(resolve => modelServer.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${studio.address().port}`;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const projectFields = { title: 'Tidal Archive', media: 'game', creator: 'Studio', description: 'A quiet puzzle game.' };
  const one = store.createProject(projectFields);
  const two = store.createProject({ ...projectFields, title: 'Second archive' });
  const base = `/studio/projects/${one}`;
  const directory = `${base}/team`;
  const other = `/studio/projects/${two}/team/npc-writer`;
  const writer = `${directory}/npc-writer`;
  const engineer = `${directory}/npc-behavior-engineer`;
  assert.equal((await send(directory)).headers.get('location'), '/studio/sign-in');
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const roster = await (await send(directory)).text();
  for (const role of [...studioLeadership, ...specialistTeams.flatMap(team => [team.lead, ...team.specialists])]) {
    assert.ok(roster.includes(`href="${directory}/${role.id}"`), role.id);
  }
  const filtered = await (await send(`${directory}?q=Blender`)).text();
  assert.match(filtered, /Blender Build Specialist|Blender Camera and Shots Specialist/u);
  assert.doesNotMatch(filtered, /NPC Writer/u);
  assert.equal((await send(`${directory}/invented-role`)).status, 404);
  assert.equal((await send(`${writer}?page=0`)).status, 400);

  const { missions } = store;
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const brief = 'Protect the catalogue of the Tide Archive.';
  store.postBrief(one, { id: randomUUID(), brief });
  const first = { id: randomUUID(), message: 'The archivist privately calls this ritual the salt orchard.' };
  const followUp = { id: randomUUID(), message: 'What was the ritual called?' };
  assert.equal((await send(writer, first)).status, 409);
  missions.saveScope(one, scope);
  const firstLocation = await post(writer, first);
  assert.equal(await post(writer, first), firstLocation);
  assert.equal((await send(writer, { ...first, message: 'Overwrite the existing question.' })).status, 409);
  await post(writer, followUp);
  const [firstSaved, secondSaved] = missions.consultations.thread(one, 'npc-writer', 1).messages;
  const firstMission = `${base}/missions/${firstSaved.mission_id}`;
  assert.equal((await send(`${writer}/${first.id}/share`, {})).status, 409);
  assert.match(await (await send(writer)).text(), /Awaiting approval/u);
  assert.doesNotMatch(await (await send(firstMission)).text(), /Add specialist task|Remove task/u);
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  for (const entry of [firstSaved, secondSaved]) {
    await post(`${base}/missions/${entry.mission_id}/authorize`, {
      mode: 'mission', reviewed: missions.details(one, entry.mission_id).reviewKey
    });
  }
  async function finishTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    at += 4000;
  }
  await finishTask();
  await finishTask();
  assert.match(calls[0].messages[0].content, /NPC Writer.*Narrative & Worlds/u);
  assert.equal(JSON.parse(calls[0].messages[1].content).canvasBrief, brief);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).history, [
    { question: first.message, reply: 'Specialist fixture reply 1' }
  ]);
  assert.doesNotMatch(await (await send(base)).text(), /Specialist fixture reply|salt orchard/u);
  assert.equal((await send(`${engineer}/${followUp.id}/share`, {})).status, 404);
  assert.equal((await send(`${other}/${followUp.id}/share`, {})).status, 404);
  await post(`${writer}/${followUp.id}/share`, {});
  await post(`${writer}/${followUp.id}/share`, {});
  const canvas = await (await send(base)).text();
  assert.equal([...canvas.matchAll(/Specialist fixture reply 2/gu)].length, 1);
  assert.doesNotMatch(canvas, /Specialist fixture reply 1|salt orchard|What was the ritual called/u);
  assert.match(canvas, /Shared specialist reply/u);

  missions.saveScope(one, { ...scope, mode: 'yolo' });
  missions.saveScope(two, { ...scope, mode: 'yolo' });
  await post(engineer, { id: randomUUID(), message: 'Describe the decision states for a gate guard.' });
  await post(other, { id: randomUUID(), message: 'Sketch a greeting for a different character.' });
  await finishTask();
  await finishTask();
  assert.match(calls[2].messages[0].content, /NPC Behavior Engineer.*Engineering/u);
  for (const call of calls.slice(2)) assert.deepEqual(JSON.parse(call.messages[1].content).history, []);
  assert.ok(calls.every(call => !call.tools && !JSON.stringify(call).includes(workspace)));
  store.close();
  store = openStudio(database);
  assert.ok(store.missions.consultations.thread(one, 'npc-writer', 1).messages[1].shared_at);
  assert.deepEqual(store.conversation(one).recent.filter(post => post.role_id).map(post => post.body), ['Specialist fixture reply 2']);
});
