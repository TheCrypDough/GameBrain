import assert from 'node:assert/strict';
import { researchReply } from '../fixtures/engine-investigation.mjs';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { blenderSpecialist, createBlenderRunner } from '../src/blender-runner.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createPortableEngineRunner, portableSpecialist, readPortableTools } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { changes, matchesStudy, measuredRun, runLabel } from '../src/research-evidence.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { evidenceAdvice } from '../src/engine-research.mjs';
import { smokeCadence } from '../src/godot-smoke.mjs';
import { compareMeasurements, pairedReadings, readingGroups, testMeasurements } from '../src/test-measurements.mjs';

const native = process.env.GAMEBRAIN_TEST_GODOT;
const blenderPath = process.env.GAMEBRAIN_TEST_BLENDER;
const model = process.env.GAMEBRAIN_TEST_REHEARSAL_LM_STUDIO;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a control must be explicit, unique and in the same units as every compared variation', () => {
  const item = (condition, value, unit = 'ms') => ({ name: 'turn__' + condition, value, unit });
  const control = item('control', 0.3);
  const a = item('turn_early', 0.1);
  const b = item('turn_late', 0.6);
  const [group] = readingGroups([a, control, b, { name: 'turn_backup', value: 2, unit: 'count' }]);
  assert.equal(group.metric, 'turn');
  assert.deepEqual(group.baseline, { ...control, variant: 'control' });
  assert.deepEqual(group.variants.map(v => [v.variant, v.difference]), [['turn_early', -0.2], ['turn_late', 0.3]]);
  for (const invalid of [[a, b], [control], [a, control, control], [a, control, item('other', 2, 'count')],
    [control, item('bad__name', 1)], [control, item('x', NaN)], [control, item('!ask', 1)]]) {
    assert.deepEqual(readingGroups(invalid), []);
  }
});

test('a paired reading explains only a measured change with a matching unchanged case', () => {
  const item = (name, value) => ({ name, value, unit: 'count' });
  const a = [item('cue__control', 2), item('cue__late', 2), item('cue__early', 1)];
  const b = [item('misses__control', 1), item('misses__early', 1), item('misses__late', 0)];
  const pair = values => pairedReadings(readingGroups(values));
  assert.equal(pair(a), undefined);
  assert.equal(pair([...a, ...b.slice(0, 2)]), undefined);
  assert.equal(pair([...a, ...b.slice(0, 2), item('misses__later', 3)]), undefined);
  const { rows, findings } = pair([...a, ...b]);
  assert.deepEqual(rows.map(row => row.map(r => r.value)), [[2, 1], [2, 0], [1, 1]]);
  assert.deepEqual(findings, ['Late changed misses from 1 to 0 while cue held at 2.',
    'Early changed cue from 2 to 1 while misses held at 1.']);
  assert.deepEqual(pair([...a, ...b.slice(0, 1), item('misses__early', 0), item('misses__late', 1)]).findings, []);
});

test('Godot fixed steps are opt-in, bounded and compared only at the same simulation rate', () => {
  const receipt = fixedFps => sample('godot', 'test', { godotSmoke: { version: '4.8', platform: 'linux', fixedFps },
    testMeasurements: [{ name: 'gap', value: 3, unit: 'frames' }] });
  assert.deepEqual(smokeCadence(), {});
  assert.deepEqual(smokeCadence(60), { fixedFps: 60 });
  assert.equal(receipt().fixedFps, undefined);
  assert.equal(receipt(60).fixedFps, 60);
  for (const bad of [0, -1, 0.1, '60', null, 1001, true, '60 --other']) {
    assert.throws(() => smokeCadence(bad), /smokeFixedFps/u);
    assert.equal(receipt(bad), undefined);
  }
  assert.equal(changes(receipt(), receipt(60)).metrics, undefined);
  assert.equal(changes(receipt(60), receipt(30)).metrics, undefined);
  assert.equal(changes(receipt(60), receipt(60)).metrics[0].difference, 0);
});

test('old evidence reports can finish an in-progress discussion with new control groups', () => {
  const packet = { engine: 'Godot', result: { kind: 'Headless smoke test', platform: 'linux',
    testReadings: [{ name: 'gap__control', value: 3, unit: 'frames' }, { name: 'gap__other', value: 0, unit: 'frames' }] } };
  const reports = [
    { report: 'Repeat the same steps from a clean start. Track gap  control (3 frames).\nDoes the gap  control reading stay at 3 across three runs?' },
    { report: 'Check gap  other in the running experience using the same steps.\nCompare what you observe with the test reading of 0 frames. Is the test counting the right thing?' }
  ];
  const request = { stage: 'lead', packet };
  assert.match(evidenceAdvice(request, reports).read('{"pick":"craft"}').answer, /gap  control/u);
  assert.throws(() => evidenceAdvice(request, [reports[0], { report: 'Use an arbitrary change.' }]), /handoff/u);
});

test('an approved test can report bounded measurements without forwarding its log', () => {
  const line = 'GAMEBRAIN_METRIC cue_delay 2.2 ms';
  const first = testMeasurements(['private\n' + line + '\r\n']);
  assert.deepEqual(first, [{ name: 'cue_delay', value: 2.2, unit: 'ms' }]);
  assert.deepEqual(compareMeasurements(first, testMeasurements(['GAMEBRAIN_METRIC cue_delay 1.1 ms'])),
    [{ name: 'cue_delay', unit: 'ms', earlier: 2.2, now: 1.1, difference: -1.1 }]);
  assert.deepEqual(compareMeasurements(first, testMeasurements(['GAMEBRAIN_METRIC cue_delay 2 frames'])), []);
  for (const bad of [line, 'GAMEBRAIN_METRIC location /private/test ms', 'GAMEBRAIN_METRIC score 103 percent',
    'GAMEBRAIN_METRIC cues 1.2 count', 'GAMEBRAIN_METRIC path/x 12 count', 'GAMEBRAIN_METRIC x NaN fps']) {
    assert.deepEqual(testMeasurements([line, bad]), []);
  }
  assert.deepEqual(testMeasurements(Array.from({ length: 9 }, (_, i) => 'GAMEBRAIN_METRIC item_' + i + ' 1 count')), []);
});
const sample = (provider, action, result) => measuredRun({ provider, action, result: JSON.stringify(result),
  missionId: randomUUID(), created: 2000, id: 'f'.repeat(64) });

test('the lead must pick an actual handoff and cannot invent a rollback, object or frame', () => {
  const packet = { engine: 'Blender', result: { kind: 'Camera render', frames: { start: 3, end: 7, fps: 24 } } };
  const consult = (stage, pick, reports) => evidenceAdvice({ stage, packet }, reports)
    .read(JSON.stringify({ pick, undo: 'Remove all connections and jump to frame 400.' })).answer;
  const reports = [{ report: consult('craft', 'timing') }, { report: consult('qa', 'continuity') }];
  assert.throws(() => consult('lead', 'qa', reports.toReversed()), /handoff/u);
  assert.throws(() => consult('lead', 'new', reports), /available check/u);
  const result = consult('lead', 'qa', reports);
  assert.ok(result.includes(reports[1].report));
  assert.match(result, /frames 3–7.*24 fps/u);
  assert.doesNotMatch(result, /Remove all|400/u);
  assert.throws(() => consult('craft', '__proto__'));
  packet.result.frames.end = 3;
  assert.throws(() => consult('craft', 'timing'));
});

test('a follow-up teaches from all three starts and retains a failure between two passes', () => {
  const record = value => ({ kind: 'Pipeline test', testReadings: [{ name: 'bell', value, unit: 'count' }] });
  const packet = { result: record(1), earlierResult: record(2), freshStarts: [record(1), record(2), record(1)] };
  const advice = stage => evidenceAdvice({ stage, packet });
  assert.deepEqual(advice('craft').format.properties.pick.enum, ['reading0']);
  assert.match(advice('craft').read('{"pick":"reading0"}').answer, /1 \/ 2 \/ 1 count\.\nTry .*one session/u);
  packet.result = { kind: 'Editor test', outcome: 'passed' };
  packet.freshStarts = [packet.result, { kind: 'Editor test', outcome: 'failed' }, packet.result];
  assert.match(advice('craft').read('{"pick":"reports"}').answer, /Failed starts · 2/u);
  assert.match(advice('qa').read('{"pick":"hold"}').answer, /Keep this build on hold/u);
});

test('a measured failure stays a failure and a build never counts as a passing playtest', () => {
  const editorCheck = { engine: 'unity', platform: 'win32', version: '6000.7.0f1', outcome: 'failed', failed: 1, passed: 2,
    suite: 'private.suite', reportFile: 'private.log', descriptor: 'private.project', sha256: 'a'.repeat(64) };
  const failed = sample('unity', 'test', { editorCheck, log: 'private', answer: 'passed' });
  assert.equal(failed.roleId, 'unity-specialist');
  assert.equal(failed.platform, 'windows');
  assert.equal(runLabel(failed), 'Editor test · failed · 2 passed, 1 failed');
  assert.ok(!JSON.stringify(failed).includes('private'));
  assert.equal(sample('unity', 'test', { editorCheck: { ...editorCheck, outcome: 'passed' } }), undefined);
  assert.equal(sample('unreal', 'test', { editorCheck }), undefined);
  const unreal = { ...editorCheck, engine: 'unreal', version: '5.9.0' };
  const stable = sample('unreal', 'test', { editorCheck: { ...unreal, editorChannel: 'stable' } });
  const preview = sample('unreal', 'test', { editorCheck: { ...unreal, editorChannel: 'preview' } });
  const unmarked = sample('unreal', 'test', { editorCheck: unreal });
  const question = { roleId: stable.roleId, engine: 'Unreal', version: '5.9.0', target: 'Windows', editorChannel: 'stable' };
  assert.ok(matchesStudy(question, stable));
  assert.ok(!matchesStudy(question, preview));
  assert.ok(!matchesStudy(question, unmarked));
  assert.match(runLabel(preview), /preview target/u);
  assert.equal(changes(preview, stable).version, 'different');
  const unrealBuild = sample('network-build', 'build', { portableEngine: { kind: 'portable-engine', action: 'build', engine: 'Unreal',
    version: '5.9.0', platform: 'windows', unrealDesktop: { editorChannel: 'preview' } } });
  assert.ok(!matchesStudy(question, unrealBuild));
  assert.equal(unrealBuild.editorChannel, 'preview');
  const godotPackage = { outcome: 'failed', version: '4.8.stable.official.6b1d9928d', platform: 'android' };
  const result = sample('godot', 'build', { godotPackage });
  assert.equal(result.outcome, 'failed');
  const study = { roleId: result.roleId, engine: result.engine, version: '4.8', target: 'Android' };
  assert.ok(matchesStudy(study, result));
  for (const version of ['4.8.rc2.official.6b1d9928d', '4.8.1.stable.official.6b1d9928d', '4.80.stable.official.6b1d9928d',
    '4.8.stable.official.abc.stable.official.def']) {
    assert.equal(matchesStudy(study, { ...result, version }), false);
  }
  assert.equal(matchesStudy({ ...study, target: 'Linux' }, result), false);
  for (const [engine, role] of [['Three.js', 'three-js-specialist'], ['My Engine', 'custom-engine-specialist']]) {
    const portableEngine = { engine, platform: 'linux', kind: 'portable-engine', action: 'build', version: '3.2', commands: 'private' };
    const built = sample('network-build', 'build', { portableEngine });
    assert.equal(built.roleId, role);
    assert.equal(built.outcome, 'built');
    assert.deepEqual(changes(built, built), { source: 'unknown', output: 'unknown', tests: 'unknown', version: 'same' });
    assert.equal(sample('network-build', 'test', { portableEngine }), undefined);
  }
  assert.equal(sample('godot', 'test', { answer: 'passed' }), undefined);
  assert.equal(sample('blender', 'render', { blender: { version: '4.4', frames: 3 } }), undefined);
});

function fixture(request) {
  const expected = request.format?.properties;
  const reply = expected?.weakestSource ? { weakestSource: 'docs', nextCheck: 'isolate' }
    : expected?.pick ? { pick: expected.pick.enum[0], undo: 'Remove all signal connections.' } : researchReply(expected);
  return { complete: true, message: { role: 'assistant', content: reply ? JSON.stringify(reply) : 'Investigate a single cue.' } };
}

async function studio(t, film = false, pipeline = false) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-result-review-')));
  const workspace = join(root, 'project');
  await mkdir(workspace);
  const database = join(root, 'studio.sqlite');
  const store = openStudio(database);
  const packets = [];
  const token = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const local = model ? createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: token ? (await readFile(token, 'utf8')).trim() : undefined })
    : { provider: 'ollama', model: 'study', async installedDigest() { return 'f'.repeat(64); }, complete: fixture };
  const observed = { ...local, complete(request) {
    packets.push(JSON.parse(request.messages[1].content));
    return local.complete(request);
  } };
  const backend = model || process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1'
    ? createOpenBotTextBackend({ backend: observed, scratchRoot: join(root, 'transport'),
      executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE }) : observed;
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend });
  const libraryFiles = createLibraryFiles({ sourceDirectory: root, storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review') });
  const blender = film && createBlenderRunner({ jobs: store.blenderJobs, executable: blenderPath,
    scratchRoot: join(root, 'render'), libraryFiles, reviewMedia });
  let triggers = 2;
  const godot = film ? undefined : native ? createGodotRunner({ jobs: store.godotJobs, executable: native, android: null,
    desktopChecks: { scratchRoot: join(root, 'stage'), studioState: root } }) :
    createLocalWorker({ jobs: store.godotJobs, perform: async () => ({ status: 'completed', answer: 'private log',
      data: { godotSmoke: { version: '4.8.stable.official.6b1d9928d', platform: 'linux' },
        testMeasurements: [{ name: 'return_cues', value: triggers--, unit: 'count' }] } }) });
  const portableEngine = pipeline ? createPortableEngineRunner({ jobs: store.portableEngines, outputRoot: join(root, 'packages'),
    tools: readPortableTools(JSON.stringify({ node: process.execPath })) }) : undefined;
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, blender: blender || undefined, godot,
    portableEngine });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const accessKey = 'evidence-' + randomUUID();
  const server = createStudioServer({ store, runner, accessKey, libraryFiles, reviewMedia }).listen(0, '127.0.0.1');
  let browser;
  let recovery;
  t.after(async () => {
    try {
      await browser?.close();
      await worker.stop();
      await runner.stop();
      await new Promise(resolve => server.close(resolve));
      store.close();
      if (recovery) {
        const reopened = openStudio(database);
        try { recovery(reopened.missions); } finally { reopened.close(); }
      }
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 4 });
    }
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const res = await send(path, fields);
    assert.equal(res.status, 303, (await res.text()).slice(-400));
    return res.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  let page;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    page.setDefaultTimeout(6000);
  }
  const project = store.createProject({ title: 'Last train', media: film ? 'film' : 'game', creator: 'Studio', description: 'private brief' });
  const base = '/studio/projects/' + project;
  const other = store.createProject({ title: 'Other project', media: 'game', creator: 'Studio', description: 'Separate workspace.' });
  const { missions } = store;
  const scope = mode => missions.saveScope(project, { workspace, mode,
    agentIds: [specialistConsultant.id, film ? blenderSpecialist.id : pipeline ? portableSpecialist.id : godotSpecialist.id],
    actions: ['plan', film ? 'render' : 'test'] });
  const get = path => missions.details(project, path.split('/').at(-1));
  const approve = path => post(path + '/authorize', { mode: 'mission', reviewed: get(path).reviewKey });
  async function finish(path) {
    for (const task of get(path).tasks) {
      assert.ok(await worker.tick(), task.specialist);
      await runner.stop();
      assert.ok(await worker.tick());
    }
    const done = get(path);
    assert.ok(done.complete, JSON.stringify(done.tasks.map(t => [t.run_state, t.last_error, t.answer?.slice(0, 120)])));
    if (model && done.engineStudy) {
      assert.ok(done.tasks.every(t => t.model_provider === 'OpenBot transport / LM Studio'));
      t.diagnostic(done.tasks.at(-1).answer);
    }
    return done;
  }
  return { root: film ? root : workspace, base, project, other, origin, page, packets, get, send, post, approve, finish, scope, missions,
    async startOne() { assert.ok(await worker.tick()); await runner.stop(); assert.ok(await worker.tick()); },
    recover: check => { recovery = check; } };
}

function verifyHandoffs(packets, result) {
  const [craft, qa, lead] = packets.slice(-3);
  for (const packet of [craft, qa, lead]) {
    assert.equal(packet.engineEvidence.result.measurement, runLabel(result));
    assert.ok(!packet.priorHandoff);
    assert.doesNotMatch(JSON.stringify(packet), /private brief|private log|private\.gd|Platform camera|\.blend|worker-log/u);
    assert.ok(!JSON.stringify(packet).includes(result.id));
  }
  assert.ok(!qa.engineEvidence.proposedExperiment);
  assert.ok(!qa.specialistReports);
  assert.equal(lead.specialistReports.length, 2);
  assert.equal(lead.specialistReports[1].specialist, 'QA & Playtest Lead');
}

test('a custom pipeline repeats only declared inputs and holds after source drift', { timeout: 120_000 }, async t => {
  const { root, base, project, post, send, finish, scope, missions, get, startOne, approve, recover } = await studio(t, false, true);
  const scopeId = scope('mission');
  const profile = { probe: { tool: 'node', args: ['--version'], line: process.version },
    test: [{ tool: 'node', args: ['check.mjs'], line: 'Signal recorded' }] };
  const settings = { engine: 'Custom rehearsal', version: process.version.slice(1), inputs: ['check.mjs'],
    profiles: { linux: profile, windows: profile, macos: profile } };
  await writeFile(join(root, 'gamebrain-pipeline.json'), JSON.stringify(settings));
  await writeFile(join(root, 'undeclared'), 'stays in the original');
  const script = `import { existsSync, writeFileSync } from 'node:fs';
    import { dirname, join } from 'node:path';
    if (!existsSync('undeclared')) {
      if (process.env.HOME !== join(dirname(process.cwd()), 'home')) throw new Error('Use a fresh profile.');
      writeFileSync(join(process.env.HOME, 'save'), 'only one start', { flag: 'wx' });
      writeFileSync('first-start', '1', { flag: 'wx' });
    }
    console.log('GAMEBRAIN_METRIC cues ' + (existsSync('undeclared') ? 2 : 1) + ' count');
    console.log('Signal recorded');`;
  await writeFile(join(root, 'check.mjs'), script);
  const pipeline = await post(base + '/missions/portable-engine', { plan: 'test' });
  await approve(pipeline);
  const original = await finish(pipeline);
  const [run] = missions.researchOptions(project, original.id).records;
  assert.equal(run.roleId, 'custom-engine-specialist');
  assert.equal(run.metrics[0].value, 2);
  const study = await post(pipeline + '/evidence', { scopeId, before: '', frame: '', requestId: randomUUID(), run: run.key,
    problem: 'Does the event count depend on local state?', observation: 'I hear two cues.' });
  await approve(study);
  const review = await finish(study);
  const { offer } = missions.researchOptions(project, review.id);
  assert.deepEqual(offer.actions, ['repeat']);
  const fields = { scopeId, key: offer.key, requestId: randomUUID(), action: 'repeat' };
  const stale = await post(study + '/trial', fields);
  const active = scope('yolo');
  assert.equal((await send(stale + '/authorize', { mode: 'yolo', reviewed: get(stale).reviewKey })).status, 409);
  const fresh = { ...fields, scopeId: active, requestId: randomUUID() };
  const replay = await post(study + '/trial', fresh);
  assert.equal(get(replay).state, 'ready');
  assert.equal(await post(study + '/trial', fresh), replay);
  const result = await finish(replay);
  const { trial } = missions.researchOptions(project, result.id);
  assert.deepEqual(trial.attempts.map(a => a.run.metrics[0].value), [1, 1, 1]);
  assert.match(await (await send(replay)).text(), /did not all match/u);
  await assert.rejects(readFile(join(root, 'first-start')), { code: 'ENOENT' });
  assert.equal(await readFile(join(root, 'undeclared'), 'utf8'), 'stays in the original');
  const changed = await post(study + '/trial', { ...fresh, requestId: randomUUID() });
  await writeFile(join(root, 'check.mjs'), 'throw new Error("MUST NOT RUN")');
  await startOne();
  assert.equal(get(changed).tasks[0].run_state, 'failed');
  assert.match(get(changed).tasks[0].answer, /changed after review/u);
  assert.equal(get(changed).tasks[1].run_state, null);
  recover(reopened => assert.deepEqual(reopened.researchOptions(project, result.id).trial, trial));
});

test('North Sound compares a Godot camera cut and an ordinary walk with independent QA and three fresh starts',
  { skip: !native, timeout: 360_000 }, async t => {
    const { root, base, project, origin, page, packets, send, post, approve, finish, scope, missions, recover } = await studio(t);
    const scopeId = scope('mission');
    for (const file of ['project.godot', 'camera.gd', 'gamebrain-godot.json']) {
      await writeFile(join(root, file), await readFile(new URL('../fixtures/film/north-sound/pier/' + file, import.meta.url)));
    }
    const testMission = await post(base + '/missions', { title: 'Pier cut', goal: 'Check for a glide between docks.' });
    await post(testMission + '/tasks', { agentId: godotSpecialist.id, action: 'test', specialist: 'QA',
      instructions: 'Play a normal walk and a cut with two different resets and a control.' });
    await approve(testMission);
    const result = await finish(testMission);
    const [run] = missions.researchOptions(project, result.id).records;
    assert.equal(run.fixedFps, 60);
    assert.ok(run.source);
    assert.match(runLabel(run), /simulated at 60 fps/u);
    assert.deepEqual(Object.fromEntries(run.metrics.map(m => [m.name, m.value])), {
      cut_steps__control: 5, cut_steps__camera_reset: 5, cut_steps__target_reset: 0,
      walk_steps__control: 5, walk_steps__camera_reset: 5, walk_steps__target_reset: 5
    });
    const study = await post(base + '/team/godot-specialist/research', {
      requestId: randomUUID(), scopeId, version: run.version, target: run.platform,
      problem: 'A Camera3D with interpolation off follows a target via get_global_transform_interpolated(). Which node should I reset at the teleport to stop a glide between docks while preserving a normal walk?',
      docs: 'Godot interpolation quick start. Reset physics interpolation after a teleport to prevent the transform from blending across the jump.',
      forum: '', reddit: '', repository: ''
    });
    await approve(study);
    await finish(study);
    const review = await post(study + '/evidence', { scopeId, requestId: randomUUID(), run: run.key,
      before: '', problem: '', frame: '', observation: 'Steps count positions strictly between endpoints. I want zero on a cut and the control count on a walk.' });
    assert.match(await (await send(review)).text(), /Target reset changed cut steps from 5 to 0 frames while walk steps held at 5 frames/u);
    await approve(review);
    const done = await finish(review);
    verifyHandoffs(packets, run);
    assert.ok(packets.at(-3).engineEvidence.proposedExperiment);
    for (const packet of packets.slice(-3)) {
      assert.equal(packet.engineEvidence.result.simulatedFps, 60);
      assert.deepEqual(packet.engineEvidence.result.testReadings, run.metrics);
      assert.doesNotMatch(JSON.stringify(packet), /PIER |camera\.gd|gamebrain-godot\.json/u);
    }
    if (!model) assert.match(done.tasks[0].answer, /Target reset changed cut steps from 5 to 0 frames while walk steps held at 5 frames/u);
    t.diagnostic(runLabel(run) + ' · ' + done.tasks.at(-1).answer);
    if (page) {
      await page.goto(origin + review);
      const rows = page.locator('#evidence .paired-readings').first().locator('tbody tr');
      assert.equal(await rows.count(), 3);
      assert.match(await page.locator('#evidence').innerText(), /Target reset changed cut steps from 5 to 0 frames while walk steps held at 5 frames/u);
      assert.deepEqual(await rows.first().locator('td').allInnerTexts(), ['5', '5']);
      assert.deepEqual(await rows.nth(1).locator('td').allInnerTexts(), ['5\nsame', '5\nsame']);
      assert.deepEqual(await rows.last().locator('td').allInnerTexts(), ['0\n-5', '5\nsame']);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    const offer = missions.researchOptions(project, done.id).offer;
    const replay = await post(review + '/trial', { scopeId, requestId: randomUUID(), key: offer.key, action: 'repeat' });
    await approve(replay);
    const repeated = await finish(replay);
    const { trial } = missions.researchOptions(project, repeated.id);
    assert.deepEqual(trial.attempts.map(a => a.run.metrics), [run.metrics, run.metrics, run.metrics]);
    assert.ok(trial.attempts.every(a => a.run.source === run.source && a.run.fixedFps === 60));
    recover(reopened => assert.deepEqual(reopened.researchOptions(project, repeated.id).trial, trial));
  });

test('a Godot investigation compares exact runs, reopens and guards scope and task changes', { timeout: 300_000 }, async t => {
  const { root, base, project, other, origin, page, packets, get, send, post, approve, finish, scope, missions, recover } = await studio(t);
  const scopeId = scope('mission');
  const path = base + '/missions';
  await writeFile(join(root, 'project.godot'), 'config_version=5\n[application]\nconfig/name="GameBrain Evidence Fixture"\n');
  await writeFile(join(root, 'gamebrain-godot.json'), '{"smokeScript":"private.gd"}');
  // Recreate an actual duplicate listener on the second visit. The same
  // smoke script reports a count, not a declaration that a fix works.
  await writeFile(join(root, 'private.gd'), `extends SceneTree
func _initialize():
    var path = ProjectSettings.globalize_path("res://").trim_suffix("/")
    if path.get_base_dir().get_file().begins_with("godot-package-"):
        if not OS.get_user_data_dir().begins_with(path.get_base_dir() + "/data/") or FileAccess.file_exists("user://save"):
            quit(1)
            return
        var file = FileAccess.open("user://save", FileAccess.WRITE)
        file.store_string("fresh start")
        file.close()
    var station = preload("res://station.gd").new()
    station.visit()
    if station.cues != 1:
        quit(1)
        return
    station.visit()
    print("worker-log")
    print("GAMEBRAIN_METRIC return_cues ", station.cues, " count")
    quit()
`);
  const station = onceOnly => writeFile(join(root, 'station.gd'), `extends RefCounted
signal arrival
var cues = 0
func sound():
    cues += 1
func visit():
    cues = 0
    if not arrival.is_connected(sound):
        arrival.connect(sound)
    ${onceOnly ? '' : 'else:\n        arrival.connect(func(): sound(), CONNECT_ONE_SHOT)'}
    arrival.emit()
`);
  await station(false);
  async function smoke() {
    const mission = await post(path, { title: 'Station cue', goal: 'Run the timing smoke test.' });
    await post(mission + '/tasks', { agentId: godotSpecialist.id, action: 'test', specialist: 'QA', instructions: 'Run the project smoke test.' });
    await approve(mission);
    const result = await finish(mission);
    const [run] = missions.researchOptions(project, result.id).records;
    if (native) t.diagnostic(run.engine + ' ' + run.version + ' · ' + run.platform + ' · ' + runLabel(run) +
      ' · return cues ' + run.metrics[0].value);
    return run;
  }
  const before = await smoke();
  const question = { requestId: randomUUID(), scopeId, version: before.version, target: before.platform,
    problem: 'The station bell rings twice on return. How can we isolate the cause?',
    docs: 'Check the number of signal connections and event handlers.', forum: '', reddit: '', repository: '' };
  const study = await post(base + '/team/godot-specialist/research', question);
  await approve(study);
  await finish(study);
  await station(true);
  const run = await smoke();
  const consult = study + '/evidence';
  const selection = { scopeId, requestId: randomUUID(), run: run.key, before: before.key, problem: '', frame: '',
    observation: 'I changed the event listener. I want to hear one bell per visit.' };
  const options = () => missions.researchOptions(project, get(study).id);
  assert.deepEqual(options().records, [run, before]);
  assert.equal((await send(consult.replace(project, other), selection)).status, 404);
  assert.equal((await send(consult, { ...selection, run: run.id + '.' + before.key.split('.')[1] })).status, 409);
  assert.equal((await send(consult, { ...selection, run: before.key })).status, 409);
  assert.equal((await send(consult, { ...selection, run: before.key, before: run.key })).status, 409);
  assert.equal((await send(consult, { ...selection, before: run.key.replace(/^./u, 'x') })).status, 409);
  assert.equal((await send(consult, { ...selection, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(consult, { ...selection, observation: ' ' })).status, 400);
  assert.equal((await send(consult, { ...selection, outcome: 'passed' })).status, 400);
  assert.equal((await send(consult, { ...selection, frame: '3' })).status, 409);
  assert.equal((await send(consult, { ...selection, problem: 'Override the question' })).status, 409);
  assert.equal((await send(path + '/' + before.missionId + '/evidence', { ...selection, problem: question.problem })).status, 409);
  let review;
  if (page) {
    await page.goto(origin + study);
    const form = page.locator('#evidence form').first();
    await form.locator('select').selectOption(before.key);
    await form.locator('textarea').fill(selection.observation);
    selection.requestId = await form.locator('[name=requestId]').inputValue();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await form.getByRole('button', { name: 'Draft result review' }).tap();
    await page.getByText('What the team can verify').waitFor();
    assert.equal(await page.locator('#evidence a').count(), 3);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    review = new URL(page.url()).pathname;
  } else review = await post(consult, selection);
  assert.equal(await post(consult, selection), review);
  assert.equal((await send(consult, { ...selection, observation: 'Changed' })).status, 409);
  assert.equal(get(review).state, 'draft');
  assert.deepEqual(get(review).tasks.map(t => t.specialist), ['Godot Specialist', 'QA & Playtest Lead', 'Project Lead']);
  assert.equal((await send(review + '/tasks/' + get(review).tasks[1].id + '/remove', {})).status, 409);
  assert.equal((await send(review + '/evidence', selection)).status, 409);
  await approve(review);
  const done = await finish(review);
  verifyHandoffs(packets, run);
  assert.ok(packets.at(-3).engineEvidence.proposedExperiment);
  assert.equal(packets.at(-1).engineEvidence.earlierResult.measurement, runLabel(before));
  assert.deepEqual(packets.at(-1).engineEvidence.change.metrics, [
    { name: 'return_cues', unit: 'count', earlier: 2, now: 1, difference: -1 }]);
  assert.match(await (await send(review)).text(), /return cues<\/dt><dd>2 → 1/u);
  assert.equal(options().discussions[0].id, done.id);
  assert.equal(options().discussions[0].state, 'completed');
  const offer = missions.researchOptions(project, done.id).offer;
  if (native) {
    assert.deepEqual(offer.actions, ['repeat']);
    assert.ok(offer.available && run.source);
    const request = { requestId: randomUUID(), scopeId, key: offer.key, action: 'repeat' };
    const endpoint = review + '/trial';
    assert.equal((await send(endpoint.replace(project, other), request)).status, 404);
    assert.equal((await send(endpoint, { ...request, action: 'wider' })).status, 409);
    assert.equal((await send(endpoint, { ...request, key: 'a'.repeat(64) })).status, 409);
    assert.equal((await send(endpoint, { ...request, command: 'unapproved' })).status, 400);
    assert.equal((await send(endpoint, { ...request, scopeId: randomUUID() })).status, 409);
    if (page) {
      await page.goto(origin + review);
      const form = page.locator('.trial-offer form');
      request.requestId = await form.locator('[name=requestId]').inputValue();
      await form.getByRole('button', { name: 'Draft three checks' }).tap();
      await page.locator('#evidence .repeat-table').waitFor();
    }
    const replay = await post(endpoint, request);
    if (page) assert.equal(new URL(page.url()).pathname, replay);
    assert.equal(await post(endpoint, request), replay);
    const draft = get(replay);
    assert.equal(draft.state, 'draft');
    assert.equal(draft.tasks.length, 3);
    assert.equal((await send(replay + '/tasks/' + draft.tasks[0].id + '/remove', {})).status, 409);
    assert.equal(missions.researchOptions(project, done.id).offer.history[0].id, draft.id);
    const original = await readFile(join(root, 'station.gd'));
    await approve(replay);
    await finish(replay);
    const { trial } = missions.researchOptions(project, draft.id);
    assert.deepEqual(trial.attempts.map(a => a.run.metrics[0].value), [1, 1, 1]);
    assert.ok(trial.attempts.every(a => a.run.source === run.source));
    assert.deepEqual(await readFile(join(root, 'station.gd')), original);
    t.diagnostic('Fresh Godot copies · ' + trial.attempts.map(a => a.run.metrics[0].value).join(' / '));
    const feedback = { ...selection, requestId: randomUUID(), problem: question.problem,
      run: trial.attempts[2].run.key, before: trial.original.key, observation: 'One bell per visit on this platform.' };
    assert.equal((await send(replay + '/evidence', { ...feedback, before: before.key })).status, 409);
    assert.equal((await send(replay + '/evidence', { ...feedback, run: trial.attempts[0].run.key })).status, 409);
    if (page) {
      await page.reload();
      await page.getByText('All three starts matched the original readings.').waitFor();
      assert.deepEqual(await page.locator('.repeat-table tr').last().locator('td').allTextContents(), ['1', '1', '1', '1']);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const form = page.locator('#evidence form');
      feedback.requestId = await form.locator('[name=requestId]').inputValue();
      await form.locator('textarea').fill(feedback.observation);
      await form.getByRole('button', { name: 'Draft crew follow-up' }).tap();
      await page.getByText('What the team can verify').waitFor();
    }
    const followup = await post(replay + '/evidence', feedback);
    if (page) assert.equal(new URL(page.url()).pathname, followup);
    await approve(followup);
    await finish(followup);
    verifyHandoffs(packets, trial.attempts[2].run);
    for (const p of packets.slice(-3)) {
      assert.deepEqual(p.engineEvidence.freshStarts.map(r => r.testReadings[0].value), [1, 1, 1]);
    }
  } else assert.equal(offer, undefined);
  const stale = await post(consult, { ...selection, requestId: randomUUID() });
  const fresh = scope('yolo');
  assert.equal((await send(stale + '/authorize', { mode: 'yolo', reviewed: get(stale).reviewKey })).status, 409);
  const repeat = await post(consult, { ...selection, requestId: randomUUID(), scopeId: fresh });
  assert.equal(get(repeat).state, 'ready');
  recover(reopened => {
    const saved = reopened.researchOptions(project, done.id).review;
    assert.deepEqual(saved.run, run);
    assert.deepEqual(saved.before, before);
    assert.equal(saved.observation, selection.observation);
    assert.ok(reopened.details(project, done.id).complete);
  });
});

test('a practice scene and its shot commit together under the current camera permission', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-camera-practice-')));
  const store = openStudio(join(root, 'studio.sqlite'));
  t.after(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const project = store.createProject({ title: 'First film', media: 'film', creator: 'Me', description: 'Learn camera framing.' });
  const allow = mode => store.missions.saveScope(project, { workspace: root, mode, agentIds: [blenderSpecialist.id], actions: ['render'] });
  const stale = allow('mission');
  const current = allow('yolo');
  const create = (id, validate = () => {}) => store.missions.startCameraLesson(project, id, '5.3.1', {
    id: randomUUID(), kind: 'model', filename: 'last-train.blend', size: 60, sha256: 'a'.repeat(64), preview: null
  }, validate);
  assert.throws(() => create(stale), /Reopen Blender shots/u);
  assert.throws(() => create(current, () => { throw new Error('worker offline'); }), /worker offline/u);
  assert.deepEqual(store.content.blenderSources(project), []);
  const saved = create(current);
  assert.equal(store.missions.details(project, saved.missionId).state, 'ready');
  assert.throws(() => create(current), /existing practice scene/u);
  assert.deepEqual(store.content.blenderSources(project).map(a => a.version_id), [saved.versionId]);
});

test('a film creator can watch a private Blender shot and bring a framing problem directly to the crew', {
  skip: !blenderPath, timeout: 540_000
}, async t => {
  const { root, project, base, packets, origin, page, post, send, approve, finish, scope, missions, recover } = await studio(t, true);
  const scopeId = scope('mission');
  const exercise = base + '/content/shots/practice';
  assert.equal((await send(exercise, { scopeId: randomUUID() })).status, 409);
  assert.equal((await send(exercise, { scopeId, script: 'unapproved.py' })).status, 400);
  if (page) {
    await page.goto(origin + base + '/content/shots');
    await page.getByRole('button', { name: 'Create scene and draft render' }).tap({ timeout: 50_000 });
    await page.waitForURL('**/missions/*', { timeout: 50_000 });
  }
  const shot = await post(exercise, { scopeId });
  if (page) assert.equal(new URL(page.url()).pathname, shot);
  assert.equal(await post(exercise, { scopeId }), shot);
  const { versionId } = missions.cameraLesson(project);
  const file = join(root, 'library', versionId);
  const source = await readFile(file);
  assert.equal(source.subarray(0, 7).toString(), 'BLENDER');
  assert.match(await (await send(base + '/content/shots')).text(), /Resume Last Train/u);
  const draft = missions.details(project, shot.split('/').at(-1));
  assert.equal(draft.state, 'draft');
  assert.equal((await send(shot + '/tasks/' + draft.tasks[0].id + '/remove', {})).status, 409);
  await approve(shot);
  const result = await finish(shot);
  const [render] = missions.researchOptions(project, result.id).records;
  t.diagnostic(render.engine + ' ' + render.version + ' · ' + render.platform + ' · ' + runLabel(render));
  assert.equal(render.roleId, 'blender-camera-and-shots-specialist');
  assert.equal(render.outcome, 'rendered');
  assert.ok(render.source && render.artifact);
  assert.equal(render.frames, 4);
  assert.equal(render.fps, 24);
  assert.doesNotMatch(JSON.stringify(render), /Platform camera|\.blend/u);
  const fields = { requestId: randomUUID(), scopeId, run: render.key, before: '', frame: '4',
    problem: 'Can we reveal the time without losing the suitcase?', observation: 'The right edge cuts through the clock at frame 4.' };
  for (const frame of ['1', '6', '4.5', '04', 'NaN']) {
    assert.equal((await send(shot + '/evidence', { ...fields, frame })).status, 409);
  }
  if (page) {
    await page.goto(origin + shot);
    const form = page.locator('#evidence form').first();
    assert.equal(await form.locator('[name=problem]').inputValue(), fields.problem);
    await form.getByRole('button', { name: 'Next frame' }).tap();
    await form.getByRole('button', { name: 'Next frame' }).tap();
    await form.getByRole('button', { name: 'Mark frame' }).tap();
    await form.getByRole('button', { name: 'Previous frame' }).tap();
    assert.equal(await form.locator('input[name=frame]').inputValue(), '4');
    await form.locator('[name=problem]').fill(fields.problem);
    await form.locator('[name=observation]').fill(fields.observation);
    fields.requestId = await form.locator('[name=requestId]').inputValue();
    await form.getByRole('button', { name: 'Draft result review' }).tap();
    await page.getByText('What the team can verify').waitFor();
  }
  const review = await post(shot + '/evidence', fields);
  if (page) assert.equal(new URL(page.url()).pathname, review);
  const html = await (await send(review)).text();
  assert.match(html, /frames 2–5 at 24 fps/u);
  assert.ok(html.includes(base + '/content/shots#render-' + render.id));
  await approve(review);
  const done = await finish(review);
  verifyHandoffs(packets, render);
  assert.ok(packets.every(packet => packet.engineEvidence.markedFrame === 4));
  assert.equal(packets[0].engineEvidence.proposedExperiment, undefined);
  assert.equal(done.tasks[0].specialist, 'Blender Camera and Shots Specialist');
  if (page) {
    await page.goto(origin + review);
    await page.getByRole('button', { name: 'Go to frame 4' }).tap();
    assert.equal(await page.locator('#evidence output').textContent(), 'Frame 4');
    await page.waitForFunction(() => {
      const video = document.querySelector('#evidence video');
      return !video.seeking && Math.floor(video.currentTime * 24) === 2;
    });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole('link', { name: 'Watch render' }).tap();
    await page.waitForURL('**/content/shots#render-' + render.id);
    await page.locator('#render-' + render.id + ' video').evaluate(async el => {
      el.muted = true;
      await el.play();
      el.pause();
    });
  }
  const offer = missions.researchOptions(project, done.id).offer;
  assert.deepEqual(offer.actions, ['wider', 'tighter']);
  assert.ok(offer.focusMm > 32 && offer.focusMm < 50 && offer.frame === 4);
  const request = { requestId: randomUUID(), scopeId, key: offer.key, action: 'wider' };
  if (page) {
    await page.goto(origin + review);
    const form = page.locator('.trial-offer form');
    request.requestId = await form.locator('[name=requestId]').inputValue();
    await form.locator('select').selectOption(request.action);
    await form.getByRole('button', { name: 'Draft lens trial' }).tap();
    await page.getByText('Compare the framing').waitFor();
  }
  const lens = await post(review + '/trial', request);
  if (page) assert.equal(new URL(page.url()).pathname, lens);
  assert.equal((await send(review + '/trial', { ...request, action: 'tighter' })).status, 409);
  assert.equal((await send(review + '/trial', { ...request, action: 'repeat' })).status, 409);
  await approve(lens);
  const variant = await finish(lens);
  const pair = missions.researchOptions(project, variant.id).trial;
  assert.deepEqual(await readFile(file), source);
  assert.equal(pair.original.artifact, render.artifact);
  assert.equal(pair.attempts[0].run.source, render.source);
  assert.notEqual(pair.attempts[0].run.artifact, render.artifact);
  assert.equal(pair.frame, 4);
  t.diagnostic('Frame 4 · ' + offer.focusMm.toFixed(2) + ' → ' + (offer.focusMm * 0.85).toFixed(2) + ' mm');
  if (page) {
    await page.reload();
    const focused = async (id, frame) => page.waitForFunction(({ id, frame }) => {
      const video = document.querySelector('#evidence video');
      return video.currentSrc.endsWith('/' + id + '/preview') && video.readyState >= 2 &&
        !video.seeking && Math.floor(video.currentTime * 24) === frame - 2;
    }, { id, frame });
    const step = name => page.locator('#evidence').getByRole('button', { name, exact: true }).tap();
    await focused(render.id, 4);
    await step('Wider lens');
    await focused(pair.attempts[0].run.id, 4);
    await step('Previous frame');
    await focused(pair.attempts[0].run.id, 3);
    await step('Original');
    await focused(render.id, 3);
    await step('Go to frame 4');
    await focused(render.id, 4);
    assert.equal(await page.locator('#evidence video').evaluate(el => el.controls), false);
    await step('Play shot');
    await page.waitForFunction(() => document.querySelector('#evidence video').ended);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const feedback = { ...fields, requestId: randomUUID(), run: pair.attempts[0].run.key, before: render.key,
    observation: 'I can read the clock and the red case still draws my eye.' };
  assert.equal((await send(lens + '/evidence', { ...feedback, frame: '3' })).status, 409);
  const followup = await post(lens + '/evidence', feedback);
  await approve(followup);
  await finish(followup);
  verifyHandoffs(packets, pair.attempts[0].run);
  for (const p of packets.slice(-3)) {
    const { originalMm, trialMm } = p.engineEvidence.lens;
    assert.equal(originalMm, offer.focusMm);
    assert.ok(Math.abs(originalMm * .85 - trialMm) < .0005);
  }
  recover(reopened => {
    const saved = reopened.researchOptions(project, done.id).review;
    assert.deepEqual(reopened.researchOptions(project, variant.id).trial, pair);
    assert.equal(saved.run.artifact, render.artifact);
    assert.equal(saved.observation, fields.observation);
    assert.equal(saved.frame, 4);
  });
});
