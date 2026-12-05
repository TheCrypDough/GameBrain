import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { openStudio } from '../src/studio-store.mjs';

const model = 'fixture-local:7b';
const producer = 'gamebrain-ollama-producer';
const marketing = 'gamebrain-ollama-marketing';

test('runs approved local model handoffs without sending the workspace path or enabling tools', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-ollama-test-')));
  const store = openStudio(':memory:');
  let digest = 'a'.repeat(64);
  let remote = true;
  let changeDigest = false;
  const chats = [];
  const service = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: model, size: 1, digest }] }));
    if (request.url === '/api/show') {
      if (changeDigest) digest = 'b'.repeat(64);
      const details = { format: 'gguf' };
      return response.end(JSON.stringify({ details, capabilities: ['completion'], remote_host: remote ? 'https://example.test' : '' }));
    }
    assert.equal(request.url, '/api/chat');
    chats.push(body);
    response.end(JSON.stringify({ done: true, done_reason: 'stop', message: { role: 'assistant', content: `Work product ${chats.length}` } }));
  }).listen(0, '127.0.0.1');
  await once(service, 'listening');
  let at = Date.now();
  const address = `http://127.0.0.1:${service.address().port}`;
  const options = { jobs: store.ollamaJobs, model, address, clock: () => at };
  const ollama = createOllamaRunner(options);
  const runner = createProductionRunner({ openBot: { async listAgents() { return [{ id: 'remote-engineer', name: 'Engineer' }]; } }, localText: ollama });
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => service.close(resolve));
    store.close();
    await rm(workspace, { recursive: true });
  });
  assert.throws(() => createOllamaRunner({ ...options, address: 'https://example.test' }), /local 127.0.0.1/u);
  assert.throws(() => createOllamaRunner({ ...options, model: 'fixture:cloud' }), /installed local model/u);
  assert.deepEqual((await runner.listAgents()).map(agent => agent.id), ['remote-engineer']);
  remote = false;
  assert.ok((await runner.listAgents()).some(agent => agent.id === producer));
  assert.throws(() => runner.validateTask({ agentId: producer, action: 'build' }), /supports plan/u);
  assert.equal(chats.length, 0);

  const project = store.createProject({ title: 'Signal', media: 'game', creator: 'GameBrain', description: 'Fix a relay.' });
  const { missions } = store;
  missions.saveScope(project, { workspace, mode: 'mission', agentIds: [producer, marketing], actions: ['plan', 'prepare-marketing'] });
  const mission = missions.create(project, { title: 'Production handoff', goal: 'Explain the relay.' });
  missions.addTask(project, mission, { specialist: 'Producer', agentId: producer, action: 'plan', instructions: 'Plan onboarding.' });
  missions.addTask(project, mission, { specialist: 'Marketing', agentId: marketing, action: 'prepare-marketing', instructions: 'Write a factual post.' });
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  missions.authorize(project, mission, 'mission', missions.details(project, mission).reviewKey);
  for (let i = 0; i < 4; i++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const tasks = missions.details(project, mission).tasks;
  assert.deepEqual(tasks.map(task => [task.local_model, task.answer]), [[model, 'Work product 1'], [model, 'Work product 2']]);
  assert.equal(chats.length, 2);
  assert.equal(chats[1].keep_alive, 0);
  assert.equal(chats[1].tools, undefined);
  assert.deepEqual(JSON.parse(chats[1].messages[1].content), { goal: 'Explain the relay.', instructions: 'Write a factual post.', previousReport: 'Work product 1' });
  assert.ok(!JSON.stringify(chats).includes(workspace));
  assert.ok(!JSON.stringify(chats).includes(tasks[0].id));
  assert.equal(store.marketing.source(project, tasks[1].id).answer, 'Work product 2');

  const changed = missions.create(project, { title: 'Digest changed', goal: 'Keep the model fixed.' });
  missions.addTask(project, changed, { specialist: 'Producer', agentId: producer, action: 'plan', instructions: 'Draft a brief.' });
  missions.authorize(project, changed, 'mission', missions.details(project, changed).reviewKey);
  changeDigest = true;
  assert.equal(await worker.tick(), true);
  await runner.stop();
  at += 4000;
  assert.equal(await worker.tick(), true);
  const failed = missions.details(project, changed).tasks[0];
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /approved local model or assignment changed/u);
  assert.equal(chats.length, 2);
});
