import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, modelTrialSpecialist, readTrialModels } from '../src/model-trial.mjs';
import { createOmarchyModel } from '../src/omarchy-model.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('two local backends turn the same approved brief into independent playable browser revisions', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-model-trial-')));
  const recipe = 'candidate-recipe';
  const key = 'fixture_model_trial_omarchy_key_only';
  const state = join(workspace, '.local', 'state', 'omarchy', 'agent-local');
  const config = join(workspace, '.config', 'omarchy', 'agent-local');
  await mkdir(join(state, 'models'), { recursive: true });
  await mkdir(config, { recursive: true });
  const requests = [];
  let ollamaDigest = 'a'.repeat(64);
  const model = createServer(async (request, response) => {
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: 'baseline:7b', digest: ollamaDigest, size: 1 }] }));
    if (request.url === '/api/show') {
      request.resume();
      return response.end(JSON.stringify({ capabilities: ['completion'], details: { format: 'gguf' } }));
    }
    const omarchy = request.url.startsWith('/v1/');
    if (omarchy && request.headers.authorization !== 'Bearer ' + key) {
      response.writeHead(401);
      return response.end();
    }
    if (request.url === '/v1/models') return response.end(JSON.stringify({ data: [{ id: recipe }] }));
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push({ path: request.url, input: JSON.parse(body) });
    const output = omarchy ? 'Signal online' : 'Relay warming';
    const html = '<!doctype html><html><head><title>Relay trial</title></head><body><button id="charge" disabled>Charge</button><output></output>' +
      '<script>const button=document.querySelector("button");button.onclick=()=>{document.querySelector("output").textContent="' + output +
      '"};button.disabled=false;</script></body></html>';
    const message = { role: 'assistant', content: JSON.stringify({ html }) };
    response.end(JSON.stringify(omarchy ? { model: recipe, choices: [{ finish_reason: 'stop', message }] }
      : { model: 'baseline:7b', done: true, done_reason: 'stop', message }));
  }).listen(0, '127.0.0.1');
  await once(model, 'listening');
  const port = model.address().port;
  const image = 'ghcr.io/omacom/fixture@sha256:' + 'b'.repeat(64);
  await writeFile(join(config, 'key'), key, { mode: 0o600 });
  await writeFile(join(state, 'models', recipe + '.json'), JSON.stringify({ schema: 1, recipe_id: recipe, runtime_id: 'llamacpp',
    image, fileset: '1'.repeat(16), files: [{ dest: 'fixture.gguf', sha256: 'd'.repeat(64) }], runtime: {} }));
  await writeFile(join(state, 'status.json'), JSON.stringify({ models: { [recipe]: { recipe, endpoint: 'http://127.0.0.1:' + port + '/v1',
    kind: 'text', unit: 'active', runtime: 'llamacpp', image, port } } }));
  const modelConfig = { base: { provider: 'ollama', model: 'baseline:7b' }, compare: { provider: 'omarchy', model: recipe } };
  const backends = readTrialModels(JSON.stringify(modelConfig), 'http://127.0.0.1:' + port);
  backends.set('compare', createOmarchyModel({ model: recipe, home: workspace }));
  const store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: join(workspace, 'builds') });
  let clock = Date.now();
  const trial = createModelTrial({ jobs: store.modelTrialJobs, webBuilds, backends, clock: () => clock });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, modelTrial: trial });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const accessKey = 'studio-test-model-trial-access';
  const studio = createStudioServer({ store, runner, webBuilds, accessKey }).listen(0, '127.0.0.1');
  await once(studio, 'listening');
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => studio.close(resolve));
    await new Promise(resolve => model.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + studio.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { ...(fields && { method: 'POST', body: new URLSearchParams(fields) }),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  const post = async (path, fields) => {
    const reply = await send(path, fields);
    assert.equal(reply.status, 303, await reply.text());
    return reply.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Restore the relay', media: 'game', description: 'A puzzle.', creator: 'Studio' });
  const base = '/studio/projects/' + project;
  const prompt = 'Make a one-button relay game. Press Charge to restore the signal and report the result.';
  const briefId = store.postBrief(project, { id: randomUUID(), brief: prompt });
  const draft = base + '/missions/model-trial';
  const fields = { briefId, baseline: 'base', candidate: 'compare' };
  assert.equal((await send(draft, fields)).status, 409);
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [modelTrialSpecialist.id], actions: ['build'] });
  assert.equal((await send(draft, { ...fields, candidate: 'base' })).status, 400);
  assert.match(await (await send(base)).text(), /Compare local models/u);
  assert.match(await (await send(draft + '?brief=' + briefId)).text(), /Baseline model[\s\S]*Omarchy/u);
  const mission = await post(draft, fields);
  const id = mission.split('/').at(-1);
  const planned = store.missions.details(project, id);
  assert.equal(planned.state, 'draft');
  const approvedInputs = planned.tasks.map(task => JSON.parse(task.input).modelTrial);
  assert.deepEqual(approvedInputs[0].messages, approvedInputs[1].messages);
  assert.match(await (await send(mission)).text(), /Model SHA-256/u);
  assert.equal((await send(mission + '/tasks/' + planned.tasks[0].id + '/remove', {})).status, 409);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(requests, []);
  await post(mission + '/authorize', { mode: 'mission', reviewed: planned.reviewKey });
  async function stages(count) {
    for (let index = 0; index < count; index++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      clock += 4000;
    }
  }
  await stages(4);
  assert.deepEqual(requests.map(item => item.path), ['/api/chat', '/v1/chat/completions']);
  assert.deepEqual(requests[0].input.messages, requests[1].input.messages);
  assert.equal(requests[0].input.messages[1].content, prompt);
  assert.equal(requests[0].input.options.num_predict, requests[1].input.max_tokens);
  const done = store.missions.details(project, id);
  assert.equal(done.complete, true);
  const [baseline, candidate] = done.tasks.map(task => JSON.parse(task.model_trial_result));
  assert.equal(baseline.model, 'baseline:7b');
  assert.equal(candidate.model, recipe);
  assert.equal(baseline.promptSha256, candidate.promptSha256);
  assert.equal(baseline.promptSha256, approvedInputs[0].promptSha256);
  assert.ok(baseline.elapsedMs > 0 && candidate.elapsedMs > 0);

  for (const [index, task] of done.tasks.entries()) {
    await post(base + '/revisions', { label: 'Variant ' + index, notes: 'Compare the charge response.',
      destination: 'browser', browserBuildId: task.delivery_id });
  }
  const [newer, older] = store.projectDetails(project).revisions;
  assert.deepEqual(older.modelTrial, baseline);
  assert.deepEqual(newer.modelTrial, candidate);
  const comparison = await post(base + '/comparisons', { id: randomUUID(), baseline: older.id, candidate: newer.id,
    criterion: 'Each charge should report a visible result.' });
  assert.equal((await send(base + '/revisions/' + newer.id + '/publish', {})).status, 409);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(8000);
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + comparison);
      for (const [index, result] of ['Relay warming', 'Signal online'].entries()) {
        const game = page.frameLocator('iframe').nth(index);
        await game.getByRole('button', { name: 'Charge' }).click();
        await game.getByText(result, { exact: true }).waitFor();
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally { await browser.close(); }
  }
  const stale = await post(draft, fields);
  const staleId = stale.split('/').at(-1);
  ollamaDigest = 'f'.repeat(64);
  await post(stale + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, staleId).reviewKey });
  await stages(2);
  assert.equal(store.missions.details(project, staleId).tasks[0].run_state, 'failed');
  assert.equal(requests.length, 2);
  assert.equal(store.browserBuildJobs.list(project).length, 2);
});
