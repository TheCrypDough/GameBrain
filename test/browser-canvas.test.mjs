import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserQaPlan, browserQaSpecialist, browserQaStep } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { eventRoute, returnCheck, returnGoal, returnMove } from '../src/cinematic-check.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const browserExecutable = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a cinematic check keeps the exact event name and must finish the playtest', () => {
  const read = plan => browserQaPlan({ profile: 'desktop', plan });
  const steps = ['click #pulse', 'expect event | Signal.back-2_A'];
  assert.deepEqual(read(steps.join('\n')).steps.map(browserQaStep), steps);
  for (const suffix of ['../a', 'a b', 'x'.repeat(65), 'x\nclick #pulse', "call('x')"]) {
    assert.throws(() => read('expect event | ' + suffix), /cinematic event/u);
  }
});

test('only a matching event rehearsal can supply the moves for a saved scene', () => {
  const cue = { event: 'Gate.2', file: 'clip-2.mp4', sha256: 'clip' };
  const build = { files: [{ path: 'gb-cinematics/clip-2.mp4', sha256: cue.sha256 }],
    cinematic: { revisionId: 'original', fingerprint: 'source', kind: 'custom', cues: [cue] } };
  const report = { id: 'run', revisionId: 'original', manifestSha256: 'source', profile: 'phone',
    outcome: 'passed', passed: 2, total: 2, steps: browserQaPlan({ profile: 'phone', plan: 'tap #go\nexpect event | Gate.2' }).steps };
  const fields = { control: 'button', move: 'Return to shore', outcome: 'Home' };
  const plan = returnCheck(build, report, fields);
  assert.deepEqual(plan.route, [report.steps[0]]);
  assert.equal(returnMove(plan.action), fields.move);
  assert.equal(plan.action.operation, 'tap');
  assert.equal(returnGoal(plan.expected), fields.outcome);
  assert.equal(returnCheck(build, { ...report, profile: 'desktop' }, fields).action.operation, 'click');
  for (const change of [{ outcome: 'failed' }, { total: 4 }, { revisionId: 'newer' }, { manifestSha256: 'other' },
    { steps: [report.steps[0], { operation: 'expect event', value: 'gate.2' }] }]) {
    assert.equal(eventRoute(build, { ...report, ...change }), undefined);
  }
  for (const change of [{ control: 'step', move: 'expect visible #go' }, { control: 'key', move: 'Control+R' },
    { move: 'Go\ntap #go' }, { outcome: 'expect pixel #spot | -1,10,#000000' }]) {
    assert.throws(() => returnCheck(build, report, { ...fields, ...change }));
  }
  assert.equal(eventRoute({ ...build, files: [] }, report), undefined);
  assert.equal(eventRoute(build, report).sharedFile, false);
  build.cinematic.cues.push({ ...cue, event: 'Gate.1' });
  assert.equal(eventRoute(build, report).sharedFile, true);
});

test('canvas assertions have bounded colors, coordinates and literal console messages', () => {
  const lines = ['expect log | Station ready.', 'expect pixel #canvas | 16,20,#1122aa,8'];
  const parse = (plan) => browserQaPlan({ profile: 'phone', plan });
  assert.deepEqual(parse(lines.join('\n')).steps.map(browserQaStep), lines);
  for (const invalid of ['expect pixel #canvas | -1,20,#1122aa',
    'expect pixel #canvas | 16,20,#1122aa,33', 'expect pixel #canvas | 16,20,blue', 'expect log #canvas | Signal restored.',
    'expect log |', 'expect log | red\u0000green', 'expect log | ' + 'x'.repeat(201)]) {
    assert.throws(() => parse(invalid), /step 1/u);
  }
});

test('a canvas retest requires fresh console evidence and compares the rendered pixels', { skip: !browserExecutable }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-canvas-qa-'));
  const store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const browserQa = createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles,
    getRevision: store.revisionWebBuild, executable: browserExecutable });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, browserQa });
  const key = 'studio-canvas-playtest-fixture-key';
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const project = store.createProject({ title: 'Canvas Relay', media: 'game', creator: 'GameBrain', description: 'Restore the relay.' });
  const base = `/studio/projects/${project}`;
  const qa = base + '/workbench/browser-qa';
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
  async function save(label, reportsAfterInput) {
    const html = `<!doctype html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
      <canvas id="relay" tabindex="0" width="100" height="100" style="touch-action:none"></canvas>
      <script>
        const relay = document.getElementById('relay');
        const context = relay.getContext('2d');
        function color(fill) { context.fillStyle = fill; context.fillRect(0, 0, 100, 100); }
        color('#aa3311');
        console.log('Canvas initialized.');
        window.GameBrainCinematics?.play('Startup');
        relay.addEventListener('focus', () => window.GameBrainCinematics?.play('Focus'));
        relay.addEventListener('keydown', () => window.GameBrainCinematics?.play('Key'));
        ${reportsAfterInput ? '' : "console.log('Signal restored.');"}
        let taps = 0;
        relay.addEventListener('pointerdown', event => {
          if (!event.isTrusted || event.pointerType !== 'touch') return;
          color(++taps === 1 ? '#22aa66' : '#1122aa');
          window.GameBrainCinematics?.play('Signal.back');
          console.log('signal.back');
          ${reportsAfterInput ? "console.log('Signal restored.');" : ''}
        });
      </script>`;
    return webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }], build =>
      store.addRevision(project, { label, destination: 'browser', notes: 'Canvas fixture.' }, null, null, build));
  }
  const first = await save('Baseline', false);
  const candidate = await save('Candidate', true);
  let cookie;
  function send(path, fields) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, ...(cookie && { Cookie: cookie }) }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  let time = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => time });
  async function authorize(path) {
    const id = path.split('/').at(-1);
    assert.equal(await worker.tick(), false);
    await post(path + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, id).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    time += 4000;
    assert.equal(await worker.tick(), true);
    const [task] = store.missions.details(project, id).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
  }

  // Confirm even the failing baseline received a single real touch. A
  // dropped tap must not be mistaken for missing console evidence.
  const plan = ['expect log | Canvas initialized.', 'expect pixel #relay | 16,20,#aa3311', 'tap #relay | 16,20',
    'expect pixel #relay | 16,20,#22aa66',
    'expect log | Signal restored.', 'expect pixel #relay | 16,20,#22aa65,1'].join('\n');
  await authorize(await post(qa, { plan, profile: 'phone', revisionId: first }));
  const [failed] = store.browserQaJobs.list(project, first);
  assert.deepEqual([failed.outcome, failed.passed, failed.firstFailed], ['failed', 4, { operation: 'expect log', value: 'Signal restored.' }]);
  assert.deepEqual(failed.pixels, [{ step: 2, color: '#aa3311' }, { step: 4, color: '#22aa66' }]);
  const finding = await post(`${qa}/${failed.id}/finding`, {});
  await authorize(await post(finding + '/browser-retest', { revisionId: candidate }));
  const [passed] = store.browserQaJobs.list(project, candidate);
  assert.equal(passed.outcome, 'passed', JSON.stringify(passed));
  assert.deepEqual(passed.steps, failed.steps);
  assert.deepEqual(passed.pixels, [...failed.pixels, { step: 6, color: '#22aa66' }]);
  assert.equal((await send(`${qa}/${passed.id}/screenshot`)).headers.get('content-type'), 'image/png');
  assert.match(await (await send(finding)).text(), /Browser QA passed/u);
  assert.match(await (await send(qa + '?revision=' + candidate)).text(), /Measured canvas pixels[\s\S]*#22aa66/u);

  await authorize(await post(qa, { plan: 'expect pixel #relay | 16,20,#ffffff', profile: 'desktop', revisionId: candidate }));
  const [wrongColor] = store.browserQaJobs.list(project, candidate);
  assert.equal(wrongColor.outcome, 'failed');
  assert.deepEqual(wrongColor.pixels, [{ step: 1, color: '#aa3311' }]);

  // Startup, an earlier move, and a matching console log with the wrong
  // event case must never be evidence of a trigger on the requested move.
  const tap = 'tap #relay | 16,20\n';
  const press = 'press #relay | Enter\n';
  for (const [steps, event, expected] of [[tap, 'Signal.back', 'passed'], [tap, 'Startup', 'failed'],
    [press, 'Focus', 'failed'], [press, 'Key', 'passed'],
    [tap + tap, 'Signal.back', 'failed'], [tap, 'signal.back', 'failed']]) {
    const job = await post(qa, { profile: 'phone', revisionId: candidate, plan: steps + 'expect event | ' + event });
    await authorize(job);
    const [check] = store.browserQaJobs.list(project, candidate);
    assert.equal(check.outcome, expected);
    assert.equal((await (await send(job)).text()).includes('Add a clip at '), expected === 'passed');
  }
});
