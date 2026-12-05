import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserQaProposal, browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const executable = process.env.GAMEBRAIN_TEST_CHROMIUM;
const liveModel = process.env.GAMEBRAIN_TEST_VISION_MODEL;
const expected = 'Red relay confirmed.';
const objective = 'Tap the red half of the canvas. Then expect the exact console message ' + expected;
const action = { operation: 'tap', target: 1, value: '50,80' };
const assertion = { operation: 'expect log', target: 1, value: expected };

test('canvas proposals require observed coordinates and a result after input', () => {
  const planning = { visual: true, objective, profile: 'phone', frame: { width: 240, height: 180 },
    controls: [{ number: 1, selector: '#station', operations: ['tap', 'press', 'expect log', 'expect pixel'] }] };
  const propose = steps => browserQaProposal(planning, JSON.stringify({ rationale: 'Test the red relay.', steps }));
  assert.deepEqual(propose([action, assertion]).data.browserQaProposal.steps, [
    { operation: 'tap', selector: '#station', value: '50,80' }, { operation: 'expect log', value: expected }
  ]);
  for (const steps of [[{ ...action, value: '240,80' }, assertion], [{ ...action, value: '' }, assertion],
    [{ ...action, target: 2 }, assertion], [action, { ...assertion, value: 'Unreported success.' }], [assertion, action]]) {
    assert.throws(() => propose(steps), /valid test/u);
  }
});

test('the QA Lead reviews a private canvas frame and drafts a separate replay', { skip: !executable }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-vision-qa-test-'));
  const state = join(root, 'workbench');
  const workbenchFiles = createWorkbenchFiles(state);
  const store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const model = liveModel || 'vision-fixture';
  const digest = 'b'.repeat(64);
  const calls = [];
  const service = !liveModel && createServer(async (request, response) => {
    let body;
    if (request.method === 'POST') {
      const parts = [];
      for await (const chunk of request) parts.push(chunk);
      body = JSON.parse(Buffer.concat(parts));
    }
    const data = request.url === '/api/tags' ? { models: [{ name: model, digest, size: 1 }] }
      : request.url === '/api/show' ? { capabilities: ['vision', 'completion'], details: { format: 'gguf' } }
      : { done: true, done_reason: 'stop', model, message: { role: 'assistant', content: JSON.stringify({
        rationale: 'The left pad is red. A tap should confirm the relay.', steps: [action, assertion]
      }) } };
    if (request.url === '/api/chat') calls.push(body);
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  });
  if (service) {
    service.listen(0, '127.0.0.1');
    await once(service, 'listening');
  }
  const address = service ? 'http://127.0.0.1:' + service.address().port : process.env.GAMEBRAIN_TEST_VISION_ORIGIN;
  const backend = createOllamaBackend({ model, address, vision: true });
  let modelAnswer;
  const visionBackend = { ...backend, async complete(request) {
    const response = await backend.complete(request);
    if (liveModel) modelAnswer = response.message?.content;
    return response;
  } };
  const browserQa = createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles,
    executable, getRevision: store.revisionWebBuild });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: visionBackend, visionBackend,
    loadQaFrame: workbenchFiles.readImage });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, browserQa, localText });
  const key = 'gamebrain-private-vision-qa-test-key';
  const server = createStudioServer({ store, runner, webBuilds, workbenchFiles, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    if (service) await new Promise(resolve => service.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const fields = { title: 'Relay colors', creator: 'GameBrain', media: 'game', description: 'An original test puzzle.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = '/studio/projects/' + project;
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [browserQaSpecialist.id, specialistConsultant.id],
    actions: ['test', 'plan'] });
  const html = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <canvas width="240" height="180" style="touch-action:none"></canvas>
    <script>
      const canvas = document.querySelector('canvas');
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ef2929';
      ctx.fillRect(0, 0, 120, 180);
      ctx.fillStyle = '#1966eb';
      ctx.fillRect(120, 0, 120, 180);
      canvas.addEventListener('pointerdown', event => {
        if (event.offsetX < 120) console.log(${JSON.stringify(expected)});
      });
      setTimeout(() => console.log('Canvas ready.'), 75);
    </script>`;
  const revisionId = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }], build => store.addRevision(project,
    { label: 'Relay canvas', destination: 'browser', notes: 'Two colored pads.' }, null, null, build));
  let cookie;
  function send(path, fields, signedIn = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, ...(signedIn && cookie && { Cookie: cookie }) } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const qa = base + '/workbench/browser-qa';
  assert.match(await (await send(qa)).text(), /Plan from a canvas screenshot/u);
  const input = { intent: 'visual-plan', revisionId, objective, readyLog: 'Canvas ready.', profile: 'phone' };
  const planning = await post(qa, input);
  const planningId = planning.split('/').at(-1);
  const draft = () => store.missions.details(project, planningId);
  assert.match(await (await send(planning)).text(), /Canvas vision model/u);
  let time = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => time });
  async function start(path, id) {
    assert.equal(await worker.tick(), false);
    await post(path + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, id).reviewKey });
  }
  async function finishStep() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    time += 4_000;
    assert.equal(await worker.tick(), true);
  }
  await start(planning, planningId);
  await finishStep();
  const inspection = draft().tasks[0];
  assert.equal(inspection.run_state, 'completed', inspection.answer);
  const frame = store.browserQaJobs.inspectionFrame(project, inspection.delivery_id);
  const attachment = `${qa}/${inspection.delivery_id}/inspection`;
  assert.equal((await send(attachment, undefined, false)).status, 401);
  assert.equal((await send(attachment.replace(project, other))).status, 404);
  assert.equal((await send(attachment)).headers.get('content-type'), 'image/png');
  const screenshot = await readFile(join(state, frame.id));
  assert.deepEqual([screenshot.readUInt32BE(16), screenshot.readUInt32BE(20)], [240, 180]);

  if (!liveModel) {
    const framePath = join(state, frame.id);
    const corrupt = Buffer.from(screenshot);
    corrupt[corrupt.length - 1] ^= 1;
    await writeFile(framePath, corrupt);
    await finishStep();
    assert.equal(draft().tasks[1].run_state, 'failed');
    assert.match(draft().tasks[1].answer, /stored file no longer matches/u);
    assert.equal(calls.length, 0);
    await writeFile(framePath, screenshot);
  }
  const inspected = liveModel ? planning : await post(qa, input);
  const inspectedId = inspected.split('/').at(-1);
  if (!liveModel) {
    await start(inspected, inspectedId);
    await finishStep();
  }
  await finishStep();
  const completed = store.missions.details(project, inspectedId);
  const specialist = completed.tasks[1];
  assert.equal(specialist.run_state, 'completed', modelAnswer ? specialist.answer + '\nModel output: ' + modelAnswer.slice(0, 1200) : specialist.answer);
  assert.equal(specialist.local_model, model);
  assert.match(await (await send(inspected)).text(), /Open captured canvas frame[\s\S]*Draft this playtest/u);
  if (!liveModel) {
    const [request] = calls;
    assert.equal(calls.length, 1);
    const saved = store.browserQaJobs.inspectionFrame(project, completed.tasks[0].delivery_id);
    assert.equal(createHash('sha256').update(Buffer.from(request.messages[1].images[0], 'base64')).digest('hex'), saved.sha256);
    assert.deepEqual(JSON.parse(request.messages[1].content).canvas, {
      target: 1, width: 240, height: 180, operations: ['click', 'press', 'expect pixel', 'expect log', 'tap']
    });
    assert.equal(request.tools, undefined);
  }
  const replay = await post(inspected + '/tasks/' + specialist.id + '/qa-playtest', {});
  const replayId = replay.split('/').at(-1);
  assert.equal(store.missions.details(project, replayId).proposal.mission_id, inspectedId);
  await start(replay, replayId);
  await finishStep();
  const [report] = store.browserQaJobs.list(project, revisionId);
  assert.equal(report.outcome, 'passed', JSON.stringify(report));
  t.diagnostic('The vision plan tapped the red relay from the inspected frame and verified the fresh console result.');
});
