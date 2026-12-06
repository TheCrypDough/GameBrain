import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { appendFile, copyFile, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { readBuildProjects, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { checkGodotIOSReceipt } from '../src/godot-ios.mjs';
import { inspectIOSDeviceLauncher } from '../src/macos-launcher.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const executable = process.env.GAMEBRAIN_TEST_GODOT_IOS;
const template = process.env.GAMEBRAIN_TEST_GODOT_IOS_TEMPLATE;
const macOSTemplate = process.env.GAMEBRAIN_TEST_GODOT_MACOS_TEMPLATE;
const preset = 'iOS Device Archive';
const workspaceName = 'weather-signal';
const runFile = promisify(execFile);

test('registers the Godot iOS pipeline and binds the receipt to the reviewed pack and template', () => {
  const register = preset => readBuildProjects(JSON.stringify({ [workspaceName]: { directory: tmpdir(), pipeline: 'godot-ios', preset } }));
  assert.equal(register(preset).get(workspaceName).preset, preset);
  assert.throws(() => register('iOS\nArchive'), /preset name/u);
  const presetHash = 'a'.repeat(64);
  const templateSha256 = 'b'.repeat(64);
  const packSha256 = 'c'.repeat(64);
  const plan = { godotIOS: { preset, presetHash, template: { sha256: templateSha256 }, script: 'smoke.gd' },
    iosArchive: { scheme: 'WeatherSignal', app: 'WeatherSignal.app', version: '27.1 (27A9275)' } };
  const proof = { preset, presetSha256: presetHash, templateSha256, smoke: 'res://smoke.gd', xcode: plan.iosArchive.version,
    pack: 'WeatherSignal.pck', packSha256 };
  const receipt = { iosArchive: { archive: 'WeatherSignal.xcarchive', godot: proof }, artifacts: [
    { path: 'WeatherSignal.xcarchive/Products/Applications/WeatherSignal.app/WeatherSignal.pck', bytes: 100, sha256: packSha256 }
  ] };
  checkGodotIOSReceipt(receipt, plan);
  assert.throws(() => checkGodotIOSReceipt(receipt, {}), /reviewed Godot export/u);
  assert.throws(() => checkGodotIOSReceipt({ ...receipt, artifacts: [{ ...receipt.artifacts[0], sha256: 'd'.repeat(64) }] }, plan), /packed game/u);
  assert.throws(() => checkGodotIOSReceipt({ ...receipt, iosArchive: { ...receipt.iosArchive, godot: { ...proof, templateSha256: presetHash } } }, plan),
    /reviewed Godot export/u);
});

test('an approved Godot mission smoke-tests the game and delivers its unsigned Xcode device archive', {
  skip: (process.platform !== 'darwin' || !executable || !template) && 'Configure the native Mac Godot editor and its iOS template.', timeout: 600_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-ios-test-')));
  const workspace = join(root, 'workspace');
  const source = join(root, 'project');
  const state = join(root, 'studio');
  const workerState = join(root, 'worker');
  const savedTemplate = join(root, 'ios.zip');
  const keyFile = join(root, 'worker.key');
  const workerKey = 'gamebrain-godot-ios-fixture-worker';
  const studioKey = 'gamebrain-godot-ios-fixture-studio';
  const agentId = 'gamebrain-worker-mac';
  const desktopAgent = 'gamebrain-worker-mac-desktop';
  let worker, store, runner, missions, server;
  t.after(async () => {
    await missions?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await Promise.all([mkdir(workspace), mkdir(state), copyFile(template, savedTemplate),
    cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), source, { recursive: true }),
    writeFile(keyFile, workerKey + '\n', { mode: 0o600 })]);
  const projects = readBuildProjects(JSON.stringify({ [workspaceName]: { directory: source, pipeline: 'godot-ios', preset },
    ...(macOSTemplate && { desktop: { directory: source, pipeline: 'godot-desktop', preset: 'macOS' } }) }));
  worker = await startBuildWorker({ directory: workerState, projects, accessKey: workerKey, godotEditor: executable,
    godotIOSTemplate: savedTemplate, godotMacOSTemplate: macOSTemplate });
  const address = { url: `http://127.0.0.1:${worker.port}`, keyFile };
  const workers = readBuildWorkers(JSON.stringify({ mac: { ...address, workspaces: { [workspace]: workspaceName } },
    ...(macOSTemplate && { 'mac-desktop': { ...address, workspaces: { [workspace]: 'desktop' } } }) }));
  store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let now = Date.now();
  let deliveries = 0;
  const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs, outputRoot: join(state, 'packages'), clock: () => now,
    request(url, settings) {
      if (settings.method === 'POST' && url.includes('/v1/builds/')) deliveries++;
      return fetch(url, settings);
    } });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, networkBuild });
  missions = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  server = createStudioServer({ store, runner, accessKey: studioKey }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  const send = (path, fields, authenticated = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(authenticated && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: studioKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal iOS', creator: 'Godot fixture', media: 'game', description: 'Restore the station.' });
  const home = '/studio/projects/' + project;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [...workers.keys()], actions: ['test', 'build'] });
  const settingsPath = join(source, 'export_presets.cfg');
  const settings = await readFile(settingsPath, 'utf8');
  const draftFields = { worker: agentId, plan: 'test-build' };
  await writeFile(settingsPath, settings.replace('application/export_project_only=true', 'application/export_project_only=false'));
  const invalid = await send(home + '/missions/network-build', draftFields);
  assert.equal(invalid.status, 409);
  assert.match(await invalid.text(), /project-only preset/u);
  await writeFile(settingsPath, settings.replace('architectures/arm64=true', 'architectures/arm64=false'));
  const wrongArchitecture = await send(home + '/missions/network-build', draftFields);
  assert.equal(wrongArchitecture.status, 409);
  assert.match(await wrongArchitecture.text(), /arm64 iOS/u);
  await writeFile(settingsPath, settings);

  const draft = () => post(home + '/missions/network-build', draftFields);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  async function run(path) {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const deadline = Date.now() + 360_000;
    while (Date.now() < deadline) {
      await missions.tick();
      await runner.stop();
      now += 4500;
      const tasks = details(path).tasks;
      const failed = tasks.find(task => ['failed', 'interrupted', 'cancelled'].includes(task.run_state));
      if (failed) return failed;
      if (tasks.every(task => task.run_state === 'completed')) return tasks.find(task => task.action === 'build' && task.agent_id === agentId);
      await delay(400);
    }
    const task = details(path).tasks[0];
    assert.fail(`The Godot iOS mission did not finish. ${task.run_state} ${task.last_error ?? task.answer ?? ''}`);
  }
  const stale = await draft();
  const { size } = await stat(savedTemplate);
  await appendFile(savedTemplate, Buffer.from([0]));
  const rejected = await run(stale);
  assert.equal(rejected.run_state, 'failed');
  assert.match(rejected.answer ?? rejected.last_error, /Worker inputs changed after review/u);
  await truncate(savedTemplate, size);
  const mission = macOSTemplate ? await post(home + '/missions/network-matrix', { requestId: randomUUID(),
    scopeId: store.missions.scope(project).id, ['target-' + agentId]: 'yes', ['target-' + desktopAgent]: 'yes' }) : await draft();
  const plan = JSON.parse(details(mission).tasks[0].input).portable;
  assert.deepEqual([plan.engine, plan.platform, plan.iosArchive.bundleId], ['godot', 'ios', 'dev.gamebrain.weathersignal']);
  if (macOSTemplate) {
    const mac = JSON.parse(details(mission).tasks[1].input).portable;
    assert.equal(mac.inputs.contentSha256, plan.inputs.contentSha256);
    assert.notEqual(plan.inputs.sha256, plan.inputs.contentSha256);
  }
  assert.match(await (await send(mission)).text(), /Godot preset.*iOS Device Archive/u);
  assert.equal(await missions.tick(), false);
  assert.equal(deliveries, 1);

  const completed = await run(mission);
  assert.equal(completed.run_state, 'completed', completed.answer ?? completed.last_error);
  assert.equal(deliveries, macOSTemplate ? 5 : 3);
  assert.equal(details(mission).tasks[0].run_state, 'completed');
  assert.match(details(mission).tasks[0].answer, /passed res:\/\/smoke\.gd/u);
  if (macOSTemplate) {
    const other = details(mission).tasks.find(task => task.action === 'build' && task.agent_id === desktopAgent);
    assert.equal(store.portableEngines.get(project, other.delivery_id).evidence.desktopLauncher.architecture, 'universal');
    t.diagnostic('The macOS app and iOS archive came from one candidate after both shared source tests passed.');
  }
  assert.deepEqual(await readdir(join(workerState, 'godot-ios-work')), []);
  assert.deepEqual(await readdir(workspace), []);
  assert.equal((await readdir(source)).includes('.godot'), false);
  assert.equal(await readFile(settingsPath, 'utf8'), settings);
  if (macOSTemplate) {
    await post(mission + '/release-candidate', {});
    const { artifacts } = store.candidateReview(project, mission.split('/').at(-1));
    const ios = artifacts.find(artifact => artifact.run.evidence.iosArchive);
    const [privateRevision] = ios.revisions;
    assert.equal(privateRevision.primary, false);
    assert.equal(Boolean(privateRevision.additional), false);
    assert.equal((await send(mission + '/release-candidate?primary=' + privateRevision.id)).status, 409);
    assert.equal(artifacts.find(artifact => artifact.run.evidence.platform === 'macos').revisions[0].primary, true);
  } else {
    await post(home + '/revisions', { label: 'iOS archive', notes: 'Godot gameplay and archive reviewed.', destination: 'download', portableResultId: completed.delivery_id });
  }
  const revision = store.projectDetails(project).revisions.find(item => item.buildEvidence?.jobId === completed.delivery_id);
  const { artifacts, iosArchive } = revision.buildEvidence;
  assert.deepEqual([iosArchive.architecture, iosArchive.signing, iosArchive.godot.preset], ['arm64', 'disabled', preset]);
  assert.equal(iosArchive.godot.templateSha256, plan.godotIOS.template.sha256);
  assert.match(await (await send(home)).text(), /Packed game SHA-256/u);

  const path = home + '/revisions/' + revision.id;
  assert.equal((await send(path + '/package', undefined, false)).status, 401);
  await post(path + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Verified archive, pack and gameplay smoke.' });
  assert.equal((await send(path + '/publish', {})).status, 409);
  const download = await send(path + '/package');
  assert.equal(download.status, 200);
  const zip = join(root, 'archive.zip');
  await pipeline(Readable.fromWeb(download.body), createWriteStream(zip));
  const manifest = JSON.parse((await runFile('/usr/bin/unzip', ['-p', zip, 'build-evidence.json'])).stdout);
  assert.deepEqual(manifest.iosArchive, iosArchive);
  const app = `${iosArchive.archive}/Products/Applications/${iosArchive.app}`;
  const archiveFile = async leaf => (await runFile('/usr/bin/unzip', ['-p', zip, `build/${app}/${leaf}`],
    { encoding: 'buffer', maxBuffer: 128 * 1024 * 1024 })).stdout;
  const pack = await archiveFile(iosArchive.godot.pack);
  assert.equal(pack.subarray(0, 4).toString(), 'GDPC');
  assert.equal(createHash('sha256').update(pack).digest('hex'), iosArchive.godot.packSha256);
  const binary = await archiveFile(iosArchive.executable);
  const binaryPath = join(root, 'device-player');
  await writeFile(binaryPath, binary);
  assert.equal(await inspectIOSDeviceLauncher(binaryPath), 'arm64');
  assert.equal(createHash('sha256').update(binary).digest('hex'), artifacts.find(file => file.path === app + '/' + iosArchive.executable).sha256);
});
