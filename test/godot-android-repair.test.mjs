import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { androidWorkerTools } from '../src/godot-android.mjs';
import { runGodotPackageCheck } from '../src/godot-package-check.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const native = process.env.GAMEBRAIN_TEST_ANDROID_REPAIR === '1';
const headless = process.env.GAMEBRAIN_TEST_ANDROID_REPAIR_HEADLESS === '1';
const model = process.env.GAMEBRAIN_TEST_ANDROID_REPAIR_MODEL;
const run = promisify(execFile);

test('Godot Android repair replays a failed package check and retains the matching APK', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-android-repair-test-')));
  const workspace = join(root, 'game');
  const state = join(root, 'studio');
  const scratchRoot = join(state, 'packages-work');
  const outputRoot = join(state, 'godot-builds');
  await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
  const preset = join(workspace, 'export_presets.cfg');
  if (native && headless) {
    const presets = await readFile(preset, 'utf8');
    assert.match(presets, /^gradle_build\/use_gradle_build=false$/mu);
    await writeFile(preset, presets.replace(/^gradle_build\/use_gradle_build=false$/mu,
      '$&\ncommand_line/extra_args="--headless"'));
  }
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const android = native ? androidWorkerTools() : { serial: 'emulator-5580' };
  assert.ok(android, 'The native Android test requires the dedicated emulator and SDK tools.');
  const executable = native ? process.env.GAMEBRAIN_GODOT : process.execPath;
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot, executable, android,
    desktopChecks: { studioState: state, scratchRoot } });
  const sourceReview = model ? createSourceReviewRunner({ jobs: store.sourceReviewJobs, scratchRoot: join(state, 'source'), model }) : {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      const [selected] = await readSelected(job.workspace, ['tuning.json'], true);
      const pulses = job.input.sourceReview.repair.tried.length ? 4 : 5;
      return sourceChangeProposal(selected, JSON.stringify({ before: '"pulses": 3', after: `"pulses": ${pulses}`,
        summary: `Require ${pulses} pulses.`, check: 'Read the packaged Android tuning log.' }));
    } }),
    async ready() { return true; },
    validate() {},
    async draft(workspace, { paths, question }) {
      const [selected] = await readSelected(workspace, [paths], true);
      return { files: [selected.file], question, model: 'fixture-source', digest: 'a'.repeat(64), proposeChange: true };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, sourceReview });
  const key = 'fixture-android-repair-studio-key';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const project = store.createProject({ title: 'Weather Signal', creator: 'Fixture', media: 'game', description: 'Repair the relay.' });
  const base = `/studio/projects/${project}`;
  const expectedLog = 'Weather Signal tuning: channel 7, 4 pulses.';
  const checkRoute = base + '/missions/godot-android-check';
  const scope = { mode: 'mission', workspace, agentIds: [godotSpecialist.id, sourceSpecialist.id], actions: ['build', 'test', 'plan', 'improve'] };
  let cookie = '';
  const send = (path, fields, authorized = true, range) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Connection: 'close', ...(authorized && { Cookie: cookie }), ...(range && { Range: range }) },
    body: fields && new URLSearchParams(fields) });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  async function runTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
  }
  const approve = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
  assert.equal((await send(checkRoute, { expectedLog }, false)).status, 401);
  store.missions.saveScope(project, { ...scope, actions: ['plan', 'build'] });
  assert.equal((await send(checkRoute, { expectedLog })).status, 409);
  const scopeId = store.missions.saveScope(project, scope);
  assert.match(await (await send(base + '/missions')).text(), /Draft Godot Android check/u);
  const stale = await post(checkRoute, { expectedLog });
  const originalPreset = await readFile(preset);
  try {
    await writeFile(preset, Buffer.concat([originalPreset, Buffer.from('\n; updated after review\n')]));
    await approve(stale);
    await runTask();
    assert.match(details(stale).tasks[0].answer, /settings changed after review/u);
  } finally { await writeFile(preset, originalPreset); }
  assert.deepEqual(await readdir(scratchRoot), []);

  await t.test('exports, exercises and verifies the native Android repair on the dedicated emulator', { skip: !native, timeout: 420_000 }, async t => {
    const adb = async (...args) => (await run(android.adb, ['-s', android.serial, ...args], { timeout: 15_000 })).stdout.trim();
    const app = 'dev.gamebrain.weathersignal';
    const installed = () => adb('shell', 'pm', 'list', 'packages', app);
    assert.doesNotMatch(await installed(), new RegExp(`package:${app}`, 'u'));
    const check = await post(checkRoute, { expectedLog });
    await approve(check);
    await runTask();
    const [baselineTask] = details(check).tasks;
    assert.equal(baselineTask.run_state, 'completed', baselineTask.answer);
    const baseline = JSON.parse(baselineTask.desktop_check);
    assert.equal(baseline.outcome, 'failed');
    assert.equal(baseline.ready, true, baseline.log);
    assert.equal(baseline.observed, false);
    assert.equal(baseline.android.serial, android.serial);
    assert.match(baseline.log, /channel 7, 3 pulses/u);
    assert.equal(await installed(), '');
    assert.deepEqual(store.godotJobs.builds(project), []);
    const routePrefix = `${check}/tasks/${baselineTask.id}`;
    const repairRoute = routePrefix + '/android-repair';
    const fields = { scopeId, requestId: randomUUID(), file: 'tuning.json', attempts: '2', minutes: '15',
      question: 'Change the pulses value in tuning.json from 3 to 4 and keep channel 7.' };
    assert.match(await (await send(check)).text(), /Android repair loop/u);
    assert.equal((await send(repairRoute, { ...fields, file: 'smoke.gd' })).status, 400);
    assert.equal((await send(routePrefix + '/desktop-repair', fields)).status, 409);
    const repair = await post(repairRoute, fields);
    assert.equal(await post(repairRoute, fields), repair);
    assert.equal(await worker.tick(), false);
    const tuning = join(workspace, 'tuning.json');
    const original = await readFile(tuning);
    await approve(repair);
    for (let index = 0; index < 4; index += 1) {
      await runTask();
      const step = details(repair).tasks[index];
      assert.equal(step.run_state, 'completed', step.answer);
      assert.equal(await installed(), '');
      if (details(repair).complete) break;
    }
    const repaired = details(repair);
    assert.equal(repaired.androidRepair.status, 'Passed', JSON.stringify(repaired.tasks.map(step => step.answer)));
    const passing = repaired.tasks.at(-1);
    const replay = JSON.parse(passing.desktop_check);
    assert.deepEqual(replay.android, baseline.android);
    assert.match(replay.log, /channel 7, 4 pulses/u);
    assert.deepEqual(await readFile(tuning), original);
    assert.deepEqual(await readdir(scratchRoot), []);
    if (!model) {
      assert.deepEqual(repaired.tasks.filter(step => step.desktop_outcome).map(step => step.desktop_outcome), ['failed', 'passed']);
      const { godotPackage } = JSON.parse(passing.input);
      const change = JSON.parse(repaired.tasks.at(-2).source_change);
      await assert.rejects(runGodotPackageCheck({ workspace, platform: 'linux', plan: godotPackage, executable, scratchRoot,
        studioState: state, android, outputDirectory: join(outputRoot, 'wrong-emulator'),
        candidate: { change, baselineSource: baseline.sourceSha256, expectedVersion: replay.version, expectedDevice: { ...baseline.android, api: 123 } } }),
      /original emulator, Android API and ABI/u);
      assert.equal(await installed(), '');
    }
    const [build] = store.godotJobs.builds(project);
    assert.equal(build.id, passing.delivery_id);
    await post(base + '/revisions', { nativeBuildId: build.id, label: 'Four pulses on Android', destination: 'download', notes: 'Verified emulator package.' });
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(revision.buildEvidence.application.certificateSha256, baseline.android.certificateSha256);
    assert.equal(revision.buildEvidence.boot.api, baseline.android.api);
    const apk = await readFile(join(build.output_directory, 'game.apk'));
    const digest = createHash('sha256').update(apk).digest('hex');
    assert.equal(digest, revision.buildEvidence.artifacts.find(item => item.path === 'game.apk').sha256);
    const download = `${base}/revisions/${revision.id}/android-apk`;
    assert.equal((await send(download, undefined, false)).status, 401);
    const range = await send(download, undefined, true, 'bytes=0-11');
    assert.equal(range.status, 206);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), apk.subarray(0, 12));
    assert.equal((await send(`${base}/revisions/${revision.id}/publish`, {})).status, 409);
    t.diagnostic(`${model ?? 'Fixture specialist'} repaired the signed APK and passed the original ${headless ? 'headless ' : ''}check on Android API ${replay.android.api} ${replay.android.abi}.`);
  });
});
