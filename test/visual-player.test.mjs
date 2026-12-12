import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial } from '../src/model-trial.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createPlaytestFootage } from '../src/playtest-footage.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { beaconRun } from '../fixtures/three/beacon-run/build.mjs';

const executable = process.env.GAMEBRAIN_TEST_CHROMIUM;
const live = process.env.GAMEBRAIN_TEST_LIVE_PLAYER_MODEL;
const relay = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
  <style>canvas{display:block;touch-action:none}</style>
  <canvas id="board" width="300" height="200" tabindex="0"></canvas>
  <output id="score"></output><p>DO NOT SEND THIS TEXT</p>
  <script>
  const c = document.querySelector('canvas'), ctx = c.getContext('2d');
  let n = 0;
  const route = [1, 0, 2];
  function draw() {
    ctx.fillStyle = '#161e2c'; ctx.fillRect(0,0,300,200);
    for(let i=0;i<3;i++){
      ctx.fillStyle = route[n] === i ? '#ffdc22' : '#b632ef';
      ctx.fillRect(i*100+20,70,60,60);
    }
    if(n===3) { ctx.fillStyle = '#22aa66'; ctx.fillRect(0,0,40,40); }
    document.querySelector('output').textContent = n===3 ? 'Connected' : String(n);
  }
  draw();
  c.onpointerdown = e => { if(Math.floor(e.offsetX/100)===route[n]) n++; draw(); };
  c.onkeydown = e => { if(e.key==='ArrowRight') n++; draw(); };
  </script>`;

async function fixture(t, { html = relay, backend, vision, pick, record } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-color-play-'));
  const store = openStudio(':memory:');
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'builds') });
  const requests = [];
  const player = { provider: 'ollama', model: 'color-fixture', installedDigest: async () => 'c'.repeat(64), ...backend,
    async complete(request) {
      requests.push(request);
      if (backend) return backend.complete(request);
      const state = JSON.parse(request.messages.at(-1).content);
      const choice = pick ? await pick(state) : state.choices.find(c => c.text.startsWith('yellow'))?.number;
      return { complete: true, message: { role: 'assistant', content: JSON.stringify({ choice }) } };
    } };
  const backends = new Map([['studio', player]]);
  const visionBackend = vision ? player : undefined;
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review-media') });
  const footage = record && createPlaytestFootage({ scratchRoot: join(root, 'scratch'), reviewMedia });
  const browserQa = createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable, backends,
    visionBackend, footage, getRevision: store.revisionWebBuild });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: player, visionBackend, loadQaFrame: workbenchFiles.readImage });
  const modelTrial = createModelTrial({ jobs: store.modelTrialJobs, backends, webBuilds });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, localText, modelTrial, browserQa });
  const accessKey = 'test-private-canvas-player-access-key';
  const server = createStudioServer({ store, runner, webBuilds, workbenchFiles, reviewMedia, accessKey }).listen(0, '127.0.0.1');
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const info = { title: 'Beacon Run', media: 'game', description: 'Reach the lighthouse.', creator: 'Studio' };
  const project = store.createProject(info);
  const other = store.createProject({ ...info, title: 'Other game' });
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [browserQaSpecialist.id, specialistConsultant.id],
    actions: ['test', 'plan'] });
  const revisionId = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }], build =>
    store.addRevision(project, { label: 'Dusk', destination: 'browser', notes: 'A private run.' }, null, null, build));
  const { build } = store.revisionWebBuild(project, revisionId);
  const qa = '/studio/projects/' + project + '/workbench/browser-qa';
  let cookie;
  const send = (path, fields, anonymous = false) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(!anonymous && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const post = async (path, fields) => {
    const res = await send(path, fields);
    assert.equal(res.status, 303, (await res.text()).slice(-500));
    return res.headers.get('location');
  };
  let now = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  const fields = { intent: 'player', scopeId: store.missions.scope(project).id, manifestSha256: webBuildFingerprint(build),
    revisionId, profile: 'phone', limit: '5', model: vision ? '@vision' : 'studio', control: 'targets', ...(record && { record: 'yes' }),
    goalId: '20,20', goalText: '#22aa66', objective: 'Tap the yellow patch on each turn. Avoid the purple ones.' };
  async function run(changes = {}) {
    const path = await post(qa, { ...fields, requestId: randomUUID(), ...changes });
    const details = () => store.missions.details(project, path.split('/').at(-1));
    assert.equal(await worker.tick(), false);
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 4000;
    assert.equal(await worker.tick(), true);
    const task = details().tasks[0];
    assert.equal(task.run_state, 'completed', task.answer ?? task.last_error);
    return { task, path, trace: JSON.parse(task.player_trace), report: task.browser_qa_outcome && store.browserQaJobs.get(project, task.delivery_id) };
  }
  return { run, send, post, qa, fields, other, project, requests, origin, cookie, store, root, webBuilds, worker };
}

test('Imported games preserve the challenge for a later canvas revision without granting edits', { skip: !executable }, async t => {
  const { run, send, post, qa, other, project, fields, webBuilds, store, worker } = await fixture(t);
  const { task } = await run();
  const path = qa + '/' + task.delivery_id + '/improve';
  assert.equal((await send(path.replace(project, other))).status, 404);
  assert.notEqual((await send(path, null, true)).status, 200);
  const before = await (await send(path)).text();
  assert.match(before, /For imported games/u);
  assert.doesNotMatch(before, /name="direction"|Review comparison run/u);
  const revisionId = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(relay.replace('#161e2c', '#202530')) }], build =>
    store.addRevision(project, { label: 'Higher contrast', destination: 'browser', notes: 'Lift the shadows.' }, null, null, build));
  const later = await (await send(path)).text();
  assert.match(later, /Higher contrast/u);
  assert.match(later, /Review comparison run/u);
  const input = { ...fields, requestId: randomUUID(), revisionId, goalText: '#000000', control: 'arrows' };
  assert.equal((await send(path, { ...input, action: 'edit', direction: 'Change the game.', target: 'code' })).status, 409);
  const draft = await post(path, { ...input, action: 'repeat' });
  assert.equal(await worker.tick(), false);
  const next = store.missions.details(project, draft.split('/').at(-1)).tasks[0];
  assert.deepEqual(JSON.parse(next.input).browserQa.player, JSON.parse(task.input).browserQa.player);
});

test('Measured canvas regions drive a fresh choice per turn and a private verified replay', { skip: !executable }, async t => {
  const { run, send, qa, other, project, fields, requests } = await fixture(t);
  assert.match(await (await send(qa)).text(), /Tap color targets/u);
  for (const change of [{ control: 'javascript' }, { goalText: 'red' }, { goalId: '-2,10' }, { model: '@vision' }]) {
    assert.ok([400, 409].includes((await send(qa, { ...fields, requestId: randomUUID(), ...change })).status));
  }
  const { task, trace, report, path } = await run();
  assert.equal(report?.outcome, 'passed', JSON.stringify([task.answer, trace]));
  assert.deepEqual(report.steps.map(step => step.value), ['149,99', '49,99', '249,99', '20,20,#22aa66,12']);
  assert.equal(report.pixels[0].color, '#22aa66');
  assert.equal(requests.length, 3);
  assert.doesNotMatch(JSON.stringify(requests), /DO NOT SEND|images|route|board|pointerdown/u);
  const sheet = qa + '/' + task.delivery_id + '/inspection';
  const page = await send(path);
  assert.match(page.headers.get('content-security-policy'), /img-src 'self'/u);
  assert.ok((await page.text()).includes(sheet));
  const image = await send(sheet);
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.equal((await image.arrayBuffer()).byteLength, trace.sheet.size);
  assert.equal((await send(sheet.replace(project, other))).status, 404);
  assert.notEqual((await send(sheet, null, true)).status, 200);
  const early = await run({ goalText: '#161e2c' });
  assert.equal(early.report, null);
  assert.equal(early.trace.moves.length, 0);
  assert.equal(requests.length, 3);
});

test('Vision player receives successive canvas PNGs and can use a keyboard against a text goal', { skip: !executable }, async t => {
  const { run, requests } = await fixture(t, { vision: true, pick: state => state.choices.find(entry => entry.text === 'ArrowRight').number });
  const { report, trace } = await run({ profile: 'desktop', control: 'arrows', goalId: '#score', goalText: 'Connected',
    objective: 'Press the right arrow three times.' });
  assert.equal(report?.outcome, 'passed', JSON.stringify(trace));
  assert.deepEqual(report.steps.map(step => step.operation), ['press', 'press', 'press', 'expect text']);
  const images = requests.map(req => req.messages.at(-1).images[0]);
  assert.equal(new Set(images).size, 3);
  for (const image of images) assert.equal(Buffer.from(image, 'base64').readUInt32BE(16), 300);
});

test('An unfocusable canvas stops keyboard play before the first model call', { skip: !executable }, async t => {
  const { run, requests } = await fixture(t, { html: relay.replace('tabindex="0"', '') });
  const { task, trace } = await run({ control: 'arrows' });
  assert.match(task.answer, /tabindex="0"/u);
  assert.equal(requests.length, 0);
  assert.equal(trace.moves.length, 0);
  assert.equal(task.browser_qa_outcome, null);
});

test('A visual choice expires when a different target moves into its place', { skip: !executable }, async t => {
  const { run } = await fixture(t, { html: relay.replace('draw();\n  c.onpointerdown', 'draw(); setTimeout(()=>{n=1;draw()},550);\n  c.onpointerdown'),
    async pick(state) { await new Promise(resolve => setTimeout(resolve, 750)); return state.choices.find(c => c.text.startsWith('yellow')).number; } });
  const { task, trace } = await run();
  assert.match(task.answer, /canvas changed/u);
  assert.equal(trace.moves.length, 0);
  assert.equal(task.browser_qa_outcome, null);
});

async function cross(t, model) {
  const html = await beaconRun();
  const record = Boolean(model && process.env.GAMEBRAIN_TEST_FFMPEG === '1');
  const { run, requests } = await fixture(t, { html, backend: model && createOllamaBackend({ model }), record });
  const { task, trace, report } = await run({ goalId: '#status', goalText: 'Safely moored',
    objective: 'Choose the yellow diamond beacon each time. Avoid purple. Only click yellow.' });
  t.diagnostic(trace.moves.map(move => move.picked + ' → ' + move.status).join(' / '));
  assert.equal(report?.outcome, 'passed', JSON.stringify([task.answer, trace.reason, trace.moves.at(-1)?.screen]));
  assert.equal(requests.length, 3);
  assert.deepEqual(trace.moves.map(move => move.status), ['Second light', 'Last light', 'Safely moored']);
  assert.equal(report.steps.filter(step => step.operation === 'tap').length, 3);
  if (record) assert.equal(report.clip?.width, 390, report.recordingError);
}
test('Three.js Beacon Run changes course after every choice and replays all three crossings',
  { skip: !executable }, t => cross(t));
test('Local model navigates Three.js Beacon Run using measured color targets',
  { skip: !executable || !live }, t => cross(t, live));
