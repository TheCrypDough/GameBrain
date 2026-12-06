import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { androidWorkerTools, buildGodotAndroid, readAndroidEmulator } from '../src/godot-android.mjs';
import { draftGodotPackageCheck, freezeGodotPackage, runGodotPackageCheck } from '../src/godot-package-check.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from '../src/release-artifacts.mjs';
import { verifyRevisionBuild } from '../src/revision-build-evidence.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { fingerprintWorkspace, omitBrowserBuildSource } from '../src/staged-workspace.mjs';
import { createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const native = process.env.GAMEBRAIN_TEST_ANDROID_REPAIR === '1';
const headless = process.env.GAMEBRAIN_TEST_ANDROID_REPAIR_HEADLESS === '1';
const model = process.env.GAMEBRAIN_TEST_ANDROID_REPAIR_MODEL;
const run = promisify(execFile);
const originalStartupLog = 'Weather Signal tuning: channel 7, 3 pulses.';
const emulatorFixture = { serial: 'emulator-5580', api: 30, abi: 'x86_64' };
const appId = 'dev.gamebrain.weathersignal';

function androidRoundtableFixture({ base, jobs, outputRoot, state }) {
  const deliveries = new Set();
  const digest = workspace => fingerprintWorkspace(workspace, state, omitBrowserBuildSource('godot'));
  const fixture = createLocalWorker({ jobs, async perform(job) {
    const plan = job.input.godotPackage;
    const sourceSha256 = await digest(job.workspace);
    if (plan.sourceSha256 !== sourceSha256) throw new Error('The Godot source changed after the production roundtable was started.');
    const observed = plan.expectedLog === originalStartupLog;
    const certificateSha256 = 'c'.repeat(64);
    const report = { outcome: observed ? 'passed' : 'failed', version: plan.expectedVersion, platform: 'android',
      sourceSha256, expectedLog: plan.expectedLog, ready: true, observed, errors: false, log: originalStartupLog,
      android: { ...emulatorFixture, applicationId: appId, certificateSha256 } };
    const answer = `Godot Android check ${report.outcome}.`;
    if (!observed) return { status: 'completed', answer, data: { godotPackage: report } };
    const outputDirectory = join(outputRoot, job.id);
    await mkdir(outputDirectory, { recursive: true });
    await writeFile(join(outputDirectory, 'game.apk'), 'gamebrain-android-fixture-bytes');
    const manifest = releaseManifestText({ engine: 'godot', version: plan.expectedVersion, platform: 'android', architecture: emulatorFixture.abi,
      preset: plan.preset, smoke: { resource: 'res://smoke.gd', passed: true },
      boot: { target: 'android-emulator', api: emulatorFixture.api, abi: emulatorFixture.abi, marker: plan.startupMarker, passed: true },
      application: { id: appId, activity: '.Main', abis: [emulatorFixture.abi], mode: 'debug', certificateSha256 },
      executable: 'game.apk', artifacts: await exportedFiles(outputDirectory) });
    await writeFile(join(outputDirectory, releaseManifestName), manifest);
    const manifestHash = createHash('sha256').update(manifest).digest('hex');
    return { status: 'completed', answer, outputDirectory, manifestHash, data: { godotPackage: report,
      godotAndroidBuild: { ...await verifyRevisionBuild(outputDirectory, manifestHash), jobId: job.id } } };
  } });
  return { ...base,
    async freezeAndroid(workspace, fields) {
      return { ...await draftGodotPackageCheck(workspace, 'android', fields), sourceSha256: await digest(workspace),
        expectedVersion: '4.7.2.fixture', plannedEmulator: emulatorFixture };
    },
    queue(task) {
      if (!task.input.roundtableAndroidRevision) return base.queue(task);
      deliveries.add(task.requestId);
      return fixture.queue(task);
    },
    delivery(id) { return deliveries.has(id) ? fixture.delivery(id) : base.delivery(id); },
    async stop() { await Promise.all([fixture.stop(), base.stop()]); }
  };
}

test('Android package checks reject a changed emulator before exporting', { skip: process.platform !== 'linux' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-emulator-profile-'));
  t.after(() => rm(root, { recursive: true }));
  const adb = join(root, 'adb-fixture');
  await writeFile(adb, `#!/bin/sh
case "$*" in
  '-s emulator-5580 shell getprop ro.kernel.qemu'|'-s emulator-5580 shell getprop sys.boot_completed') printf '1\\n';;
  '-s emulator-5580 shell getprop ro.build.version.sdk') printf '30\\n';;
  '-s emulator-5580 shell getprop ro.product.cpu.abi') printf 'x86_64\\n';;
  *) exit 2;;
esac
`, { mode: 0o700 });
  const tools = { adb, serial: emulatorFixture.serial };
  assert.deepEqual(await readAndroidEmulator(tools), emulatorFixture);
  await assert.rejects(buildGodotAndroid({ tools, plannedEmulator: { ...emulatorFixture, api: 31 } }), /emulator, API or ABI changed/u);
  if (process.env.GAMEBRAIN_GODOT) {
    const workspace = join(root, 'project');
    const studioState = join(root, 'studio');
    await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    await mkdir(studioState);
    const options = { workspace, studioState, scratchRoot: join(studioState, 'scratch'), platform: 'android', android: tools,
      executable: process.env.GAMEBRAIN_GODOT, expectedLog: originalStartupLog };
    const plan = await freezeGodotPackage(options);
    assert.equal(plan.preset, 'Android');
    assert.match(plan.expectedVersion, /^4\./u);
    assert.match(plan.sourceSha256, /^[a-f0-9]{64}$/u);
    assert.deepEqual(plan.plannedEmulator, emulatorFixture);
    await assert.rejects(freezeGodotPackage({ ...options, preset: 'Web' }), /uniquely named Godot Android export preset/u);
    assert.deepEqual(await readdir(options.scratchRoot), []);
  }
});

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
  const baseGodot = createGodotRunner({ jobs: store.godotJobs, outputRoot, executable, android,
    desktopChecks: { studioState: state, scratchRoot } });
  const godot = native ? baseGodot : androidRoundtableFixture({ base: baseGodot, jobs: store.godotJobs, outputRoot, state });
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
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: 'ollama', model: 'android-roundtable-fixture', async installedDigest() { return 'b'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      let content = 'Check the Android build on the configured device.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        assert.deepEqual(packet.assignments.map(({ agentId, actions }) => [agentId, actions]), [[godotSpecialist.id, ['build']]]);
        assert.doesNotMatch(JSON.stringify(packet), /emulator-\d+|sourceSha256|expectedLog|channel 7, 3 pulses/u);
        const option = (title, goal) => ({ title, goal, tradeoff: 'Review the emulator report.',
          tasks: [{ assignment: packet.assignments[0].number, action: 'build', instructions: 'Build the saved Android preset.' }] });
        content = JSON.stringify({ recommendation: 1, rationale: 'Check the packaged app on the configured device.', options: [
          option('Build the Android relay', 'Verify startup on the emulator.'), option('Rehearse Android delivery', 'Inspect the verified APK.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, sourceReview, localText });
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

  await t.test('Android roundtable saves a private APK and retains failures for repair', { timeout: 180_000 }, async () => {
    const briefId = store.postBrief(project, { id: randomUUID(), brief: 'Check the packaged weather station on the Android emulator.' });
    const agents = [...scope.agentIds, ...roundtableTeam.map(role => role.id)];
    const permissions = { ...scope, mode: 'yolo', agentIds: agents };
    const fields = { briefId, requestId: randomUUID(), group: 'production-roundtable', androidLog: originalStartupLog, godotAndroidPreset: 'Android' };
    const start = base + '/missions/lead-review';
    const noTest = store.missions.saveScope(project, { ...permissions, actions: ['build', 'plan'] });
    assert.equal((await send(start, { ...fields, expectedScopeId: noTest }, false)).status, 401);
    assert.equal((await send(start, { ...fields, expectedScopeId: noTest })).status, 409);
    fields.expectedScopeId = store.missions.saveScope(project, permissions);
    assert.equal((await send(start, { ...fields, androidLog: originalStartupLog + '\nSecond line' })).status, 400);
    assert.equal((await send(start, { ...fields, startupLog: 'Desktop ready' })).status, 400);

    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    let roundtable;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + base);
        const brief = page.locator(`#brief-${briefId}`);
        await brief.getByText('Production roundtable', { exact: true }).click();
        await brief.getByText('Check the Android build', { exact: true }).click();
        await brief.getByLabel('Godot Android preset').fill(fields.godotAndroidPreset);
        await brief.getByLabel('Expected Android startup line').fill(fields.androidLog);
        fields.requestId = await brief.locator('[name=requestId]').inputValue();
        await brief.getByRole('button', { name: 'Convene and run the recommendation' }).click();
        await page.waitForURL(url => url.pathname.startsWith(`${base}/missions/`));
        roundtable = new URL(page.url()).pathname;
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      } finally { await browser.close(); }
    } else roundtable = await post(start, fields);
    assert.equal(await post(start, fields), roundtable);
    assert.equal((await send(start, { ...fields, androidLog: expectedLog })).status, 409);
    assert.equal((await send(start, { ...fields, godotAndroidPreset: 'Separate APK' })).status, 409);
    async function handoff(path) {
      for (let step = 0; step < roundtableTeam.length; step++) await runTask();
      const proposer = details(path).tasks.at(-1);
      const [id] = Object.values(JSON.parse(proposer.proposal_missions));
      assert.ok(id, proposer.answer);
      return { path: `${base}/missions/${id}`, choices: `${path}/tasks/${proposer.id}/proposal` };
    }
    const chosen = await handoff(roundtable);
    const recipe = JSON.parse(details(chosen.path).tasks[0].input);
    const plannedDevice = recipe.godotPackage.plannedEmulator;
    assert.equal(plannedDevice.serial, android.serial);
    assert.equal(recipe.packageScopeId, fields.expectedScopeId);
    assert.equal(recipe.godotPackage.expectedLog, originalStartupLog);
    assert.match(await (await send(chosen.path)).text(), /Emulator emulator-\d+ · API \d+ ·/u);
    const tuning = join(workspace, 'tuning.json');
    const originalTuning = await readFile(tuning);
    await writeFile(tuning, Buffer.concat([originalTuning, Buffer.from('\n')]));
    try {
      await runTask();
      const stale = details(chosen.path).tasks[0];
      assert.equal(stale.run_state, 'failed');
      assert.match(stale.answer, /Godot source changed/u);
      assert.equal(stale.android_roundtable_revision, null);
    } finally { await writeFile(tuning, originalTuning); }
    const alternate = await post(chosen.choices, { option: '1' });
    assert.equal(details(alternate).state, 'draft');
    assert.deepEqual(JSON.parse(details(alternate).tasks[0].input).godotPackage, recipe.godotPackage);
    await post(alternate + '/authorize', { mode: 'yolo', reviewed: details(alternate).reviewKey });
    await runTask();
    const task = details(alternate).tasks[0];
    assert.equal(task.desktop_outcome, 'passed', task.answer);
    assert.ok(task.android_roundtable_revision, task.last_error);
    const revision = store.projectDetails(project).revisions.find(item => item.id === task.android_roundtable_revision);
    assert.equal(revision.buildEvidence.jobId, task.delivery_id);
    assert.equal(revision.buildEvidence.boot.api, plannedDevice.api);
    assert.equal(revision.buildEvidence.boot.abi, plannedDevice.abi);
    const apkPath = `${base}/revisions/${revision.id}/android-apk`;
    assert.equal((await send(apkPath, undefined, false)).status, 401);
    const apk = await send(apkPath);
    assert.equal(apk.status, 200);
    assert.equal(createHash('sha256').update(Buffer.from(await apk.arrayBuffer())).digest('hex'), revision.buildEvidence.artifacts[0].sha256);
    assert.match(await (await send(alternate)).text(), /Open checked Android revision/u);
    await post(`${base}/revisions/${revision.id}/review`, { reviewer: 'Fixture owner', decision: 'accepted', evidence: 'Reviewed the private APK.' });
    assert.equal((await send(`${base}/revisions/${revision.id}/publish`, {})).status, 409);
    assert.deepEqual(store.catalog(), []);

    const failed = await handoff(await post(start, { ...fields, requestId: randomUUID(), androidLog: expectedLog }));
    await runTask();
    const result = details(failed.path).tasks[0];
    assert.equal(result.run_state, 'completed', result.answer);
    assert.equal(result.desktop_outcome, 'failed');
    assert.equal(result.android_roundtable_revision, null);
    assert.match(await (await send(failed.path)).text(), /Android repair loop/u);
    const failedRecipe = JSON.parse(result.input);
    const repair = await post(`${failed.path}/tasks/${result.id}/android-repair`, { scopeId: fields.expectedScopeId, requestId: randomUUID(),
      file: 'tuning.json', attempts: '2', minutes: '15', question: 'Find the cause of the missing Android startup line.' });
    assert.equal(details(repair).state, 'ready');
    assert.equal(JSON.parse(details(repair).tasks[1].input).godotPackage.expectedLog, failedRecipe.godotPackage.expectedLog);
    await post(repair + '/pause', {});
    assert.deepEqual(await readFile(tuning), originalTuning);
    if (native) {
      const { stdout } = await run(android.adb, ['-s', android.serial, 'shell', 'pm', 'list', 'packages', appId], { timeout: 15_000 });
      assert.doesNotMatch(stdout, new RegExp(`package:${appId}`, 'u'));
    }
  });
});
