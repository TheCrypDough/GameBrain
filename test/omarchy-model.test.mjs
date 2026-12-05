import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNpcPreview } from '../src/npc-preview.mjs';
import { createOmarchyModel } from '../src/omarchy-model.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('Omarchy local recipes serve scoped text handoffs with recorded model provenance', async t => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-omarchy-model-')));
  const state = join(home, '.local', 'state', 'omarchy', 'agent-local');
  const config = join(home, '.config', 'omarchy', 'agent-local');
  await mkdir(join(state, 'models'), { recursive: true });
  await mkdir(config, { recursive: true });
  const model = 'studio-fixture';
  const key = 'fixture_omarchy_local_key_for_tests_only';
  const manifest = { schema: 1, recipe_id: model, runtime_id: 'llamacpp',
    image: `ghcr.io/omacom/fixture@sha256:${'a'.repeat(64)}`, fileset: '1'.repeat(16),
    files: [{ dest: 'fixture.gguf', sha256: 'b'.repeat(64) }], variant: { ctx: 8192 }, runtime: {} };
  const setupPath = join(state, 'models', `${model}.json`);
  const statusPath = join(state, 'status.json');
  let listedModel = model;
  let replaceOnList = false;
  const requests = [];
  const chats = [];
  const service = createServer(async (request, response) => {
    requests.push({ route: request.url, authorized: request.headers.authorization === `Bearer ${key}` });
    if (request.url === '/v1/models') {
      if (replaceOnList) {
        replaceOnList = false;
        await writeFile(setupPath, JSON.stringify({ ...manifest, fileset: '2'.repeat(16) }));
      }
      return response.end(JSON.stringify({ data: [{ id: listedModel }] }));
    }
    let text = '';
    for await (const chunk of request) text += chunk;
    chats.push(JSON.parse(text));
    const chat = chats.at(-1);
    const content = chat.response_format ? '{"answer":"structured"}' :
      chat.max_tokens === 130 ? 'The rain has stopped at the relay.' : 'Draft a tutorial and verify completion.';
    response.end(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] }));
  }).listen(0, '127.0.0.1');
  await once(service, 'listening');
  const store = openStudio(':memory:');
  let at = Date.now();
  const backend = createOmarchyModel({ home, model });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend, clock: () => at });
  const runner = createProductionRunner({ localText, openBot: { async listAgents() { return []; } } });
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => service.close(resolve));
    store.close();
    await rm(home, { recursive: true });
  });
  const port = service.address().port;
  const status = { recipe: model, kind: 'text', unit: 'active', image: manifest.image, runtime: manifest.runtime_id,
    port, endpoint: `http://127.0.0.1:${port}/v1` };
  const writeStatus = entry => writeFile(statusPath, JSON.stringify({ models: { [model]: entry } }));
  const keyFile = join(config, 'key');
  await writeFile(keyFile, `${key}\n`, { mode: 0o600 });
  await writeFile(setupPath, JSON.stringify(manifest));
  await writeStatus({ ...status, endpoint: `http://localhost:${port}/v1` });
  assert.deepEqual(await runner.listAgents(), []);
  assert.equal(requests.length, 0);
  await writeStatus(status);
  await writeFile(setupPath, JSON.stringify({ ...manifest, pair: { host: 'peer' } }));
  assert.deepEqual(await runner.listAgents(), []);
  assert.equal(requests.length, 0);
  await writeFile(setupPath, JSON.stringify(manifest));
  if (process.platform !== 'win32') {
    await chmod(keyFile, 0o644);
    assert.deepEqual(await runner.listAgents(), []);
    assert.equal(requests.length, 0);
    await chmod(keyFile, 0o600);
  }
  listedModel = 'other-model';
  assert.deepEqual(await runner.listAgents(), []);
  listedModel = model;
  const producer = 'gamebrain-ollama-producer';
  assert.ok((await runner.listAgents()).some(agent => agent.id === producer));

  const { missions } = store;
  const project = store.createProject({ title: 'Signal', media: 'game', creator: 'GameBrain', description: 'Fix the relay.' });
  missions.saveScope(project, { workspace: home, mode: 'mission', agentIds: [producer], actions: ['plan'] });
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  function draft() {
    const mission = missions.create(project, { title: 'Onboarding', goal: 'Teach relay repair.' });
    missions.addTask(project, mission, { specialist: 'Producer', agentId: producer, action: 'plan', instructions: 'Plan a tutorial.' });
    return mission;
  }
  async function run(mission) {
    missions.authorize(project, mission, 'mission', missions.details(project, mission).reviewKey);
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    return missions.details(project, mission).tasks[0];
  }
  const mission = draft();
  assert.equal(await worker.tick(), false);
  assert.equal(chats.length, 0);
  const completed = await run(mission);
  assert.equal(completed.run_state, 'completed');
  assert.equal(completed.local_model, model);
  assert.equal(completed.model_provider, 'Omarchy');
  assert.match(completed.model_digest, /^[a-f0-9]{64}$/u);
  assert.match(completed.answer, /Draft a tutorial/u);
  assert.deepEqual(JSON.parse(chats[0].messages[1].content), { goal: 'Teach relay repair.', instructions: 'Plan a tutorial.' });
  assert.equal(chats[0].stream, false);
  assert.equal(chats[0].tools, undefined);
  assert.ok(!JSON.stringify(chats).includes(home));
  assert.ok(!JSON.stringify(chats).includes(key));

  replaceOnList = true;
  const changed = await run(draft());
  assert.equal(changed.run_state, 'failed');
  assert.match(changed.answer, /approved local model or assignment changed/u);
  assert.equal(chats.length, 1);

  const digest = await backend.installedDigest();
  const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] };
  const structured = await backend.complete({ digest, messages: [], structured: true, format: schema });
  assert.equal(structured.complete, true);
  assert.deepEqual(chats[1].response_format, { type: 'json_schema', json_schema: { name: 'gamebrain_handoff', schema } });
  assert.equal(chats[1].max_tokens, 1100);

  const preview = createNpcPreview(backend);
  const snapshot = { ...(await preview.modelRef()), characters: [{ id: 'keeper', name: 'Mara',
    persona: 'Weather keeper', canon: 'The rain stopped.', greeting: 'Mara at the radio.', fallback: 'Try the radio later.' }] };
  const screen = preview.start(snapshot);
  const line = await preview.reply(screen, 'keeper', { message: 'Is it still raining?', turn: '0' }, () => true, new AbortController().signal);
  assert.equal(line.source, 'live');
  assert.equal(line.reply, 'The rain has stopped at the relay.');
  assert.equal(chats[2].max_tokens, 130);
  assert.match(chats[2].messages[0].content, /The rain stopped/u);
  assert.equal(chats[2].response_format, undefined);
  assert.equal(chats[2].tools, undefined);
  assert.ok(requests.every(request => request.authorized && ['/v1/models', '/v1/chat/completions'].includes(request.route)));
});
