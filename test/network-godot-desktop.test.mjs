import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { appendFile, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { readBuildProjects, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const godotEditor = process.env.GAMEBRAIN_TEST_GODOT_FRAME_ARM64;
const externalOrigin = process.env.GAMEBRAIN_TEST_GODOT_DESKTOP_WORKER_ORIGIN;
const x64Origin = process.env.GAMEBRAIN_TEST_GODOT_DESKTOP_X64_WORKER_ORIGIN;
const execute = promisify(execFile);
const workspaceKey = 'frame-relay';
const preset = 'Steam Frame ARM64';
const marker = 'Frame Relay loaded the OpenXR scene.';

test('mapped Godot desktop registration validates the optional preset', () => {
  const parse = preset => readBuildProjects(JSON.stringify({ [workspaceKey]: { directory: tmpdir(), pipeline: 'godot-desktop', preset } }));
  assert.equal(parse(preset).get(workspaceKey).preset, preset);
  assert.equal(parse(undefined).get(workspaceKey).pipeline, 'godot-desktop');
  assert.throws(() => parse('Steam Frame\nARM64'), /preset name/u);
});

test('Studio reviews, retests and ships a Godot OpenXR build from its mapped ARM64 worker', {
  skip: !externalOrigin && (!godotEditor || process.platform !== 'linux' || process.arch !== 'arm64') &&
    'Configure a mapped Frame Relay worker or install native ARM64 Godot and its export template.',
  timeout: 330_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-mapped-frame-')));
  const workspace = join(root, 'studio-project');
  const remote = join(root, 'worker-project');
  const state = join(root, 'studio');
  const workerState = join(root, 'worker');
  const workerKey = 'gamebrain-fixture-frame-relay-worker-key';
  const studioKey = 'gamebrain-fixture-frame-relay-studio';
  const keyFile = externalOrigin ? process.env.GAMEBRAIN_TEST_GODOT_DESKTOP_WORKER_KEY_FILE : join(root, 'worker.key');
  const agentId = 'gamebrain-worker-frame';
  const x64AgentId = 'gamebrain-worker-x64';
  const duplicateAgentId = 'gamebrain-worker-frame-copy';
  let worker, store, runner, missions, server;
  t.after(async () => {
    await missions?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await Promise.all([mkdir(workspace), mkdir(state)]);
  if (!externalOrigin) {
    await cp(new URL('../fixtures/godot/frame-relay/', import.meta.url), remote, { recursive: true });
    await writeFile(keyFile, workerKey + '\n', { mode: 0o600 });
    const projects = new Map([[workspaceKey, { directory: remote, pipeline: 'godot-desktop', preset }]]);
    const presets = join(remote, 'export_presets.cfg');
    const original = await readFile(presets, 'utf8');
    await writeFile(presets, original.replace('architecture="arm64"', 'architecture="x86_64"'));
    worker = await startBuildWorker({ directory: workerState, projects, accessKey: workerKey, godotEditor });
    const rejected = await fetch(`http://127.0.0.1:${worker.port}/v1/drafts`, { method: 'POST',
      headers: { Authorization: 'Bearer ' + workerKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace: workspaceKey, actions: ['build'] }) });
    assert.equal(rejected.status, 409);
    assert.match((await rejected.json()).error, /native architecture/u);
    await writeFile(presets, original);
  }
  const workerOrigin = externalOrigin ?? 'http://127.0.0.1:' + worker.port;
  const frame = { url: workerOrigin, keyFile, workspaces: { [workspace]: workspaceKey } };
  const workers = readBuildWorkers(JSON.stringify({ frame, 'frame-copy': frame,
    ...(x64Origin && { x64: { ...frame, url: x64Origin, keyFile: process.env.GAMEBRAIN_TEST_GODOT_DESKTOP_X64_WORKER_KEY_FILE } }) }));
  store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let now = Date.now();
  let forged = false;
  const startupDeliveries = [];
  const dispatched = [];
  const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs, outputRoot: join(state, 'portable-packages'),
    clock: () => now, async request(url, settings) {
      if (settings.method === 'POST' && url.includes('/v1/startups/')) startupDeliveries.push(JSON.parse(settings.body));
      if (settings.method === 'POST' && url.includes('/v1/builds/')) dispatched.push(JSON.parse(settings.body).action);
      const response = await fetch(url, settings);
      if (!forged || settings.method !== 'GET' || !response.ok || !/\/v1\/builds\/[a-f0-9]{64}$/u.test(url)) return response;
      const result = await response.json();
      if (result.evidence) delete result.evidence.godotDesktop.boot.xrMode;
      return Response.json(result);
    } });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, networkBuild });
  missions = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  server = createStudioServer({ store, runner, accessKey: studioKey }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields, authenticated = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(authenticated && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: studioKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Mapped Frame Relay', creator: 'SDK fixture', media: 'game', description: 'Restore the relay.' });
  const home = '/studio/projects/' + project;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [agentId], actions: ['build', 'test'] });
  const draft = () => post(home + '/missions/network-build', { worker: agentId, plan: 'build' });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  async function run(path) {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const deadline = Date.now() + (x64Origin ? 240_000 : 45_000);
    while (Date.now() < deadline) {
      await missions.tick();
      await runner.stop();
      now += 4500;
      const mission = details(path);
      const failure = mission.tasks.find(task => ['failed', 'interrupted', 'cancelled'].includes(task.run_state));
      if (failure || mission.complete) return failure ?? mission.tasks.at(-1);
      await delay(100);
    }
    const tasks = details(path).tasks.map(({ agent_id, action, run_state, answer, last_error }) =>
      ({ agent: agent_id, action, state: run_state, answer: answer?.slice(0, 300), error: last_error }));
    assert.fail('The mapped mission did not reach a result. ' + JSON.stringify(tasks));
  }
  const sourceOnly = await post(home + '/missions/network-build', { worker: agentId, plan: 'test' });
  const sourceResult = await run(sourceOnly);
  assert.equal(sourceResult.run_state, 'completed', sourceResult.answer);
  assert.match(sourceResult.answer, /passed res:\/\/smoke\.gd on arm64/u);
  assert.deepEqual(store.portableEngines.get(project, sourceResult.delivery_id).evidence.artifacts, []);
  if (!externalOrigin) {
    const stale = await draft();
    const scene = join(remote, 'relay.gd');
    const original = await readFile(scene);
    await appendFile(scene, '\n# Simulate an unreviewed checkout change\n');
    const blocked = await run(stale);
    assert.equal(blocked.run_state, 'failed');
    assert.match(blocked.answer ?? blocked.last_error, /Worker inputs changed after review/u);
    await writeFile(scene, original);

    const smokeScript = join(remote, 'smoke.gd');
    const approvedSmoke = await readFile(smokeScript);
    await writeFile(smokeScript, 'extends SceneTree\nfunc _initialize() -> void:\n\tpush_error("The fixture smoke test failed.")\n\tquit(1)\n');
    try {
      const failedPlan = await post(home + '/missions/network-build', { worker: agentId, plan: 'test-build' });
      const cutoff = dispatched.length;
      const failedSmoke = await run(failedPlan);
      assert.equal(failedSmoke.run_state, 'failed');
      assert.match(failedSmoke.answer, /The fixture smoke test failed/u);
      assert.deepEqual(dispatched.slice(cutoff), ['test']);
      assert.equal(details(failedPlan).tasks[1].delivery_id, null);
    } finally {
      await writeFile(smokeScript, approvedSmoke);
    }
  }
  const mission = await draft();
  const plan = JSON.parse(details(mission).tasks[0].input).portable;
  assert.equal(await missions.tick(), false);
  assert.deepEqual([plan.platform, plan.godotDesktop.architecture, plan.godotDesktop.preset], ['linux', 'arm64', preset]);
  assert.equal(plan.godotDesktop.headlessXrOff, true);
  assert.match(await (await send(mission)).text(), /Godot desktop preset Steam Frame ARM64/u);
  if (!externalOrigin) {
    // An authenticated worker must still return the exact evidence that this mission reviewed.
    forged = true;
    const rejected = await run(mission);
    assert.equal(rejected.run_state, 'failed');
    assert.match(rejected.answer ?? rejected.last_error, /startup evidence differs from the approved build plan/u);
    forged = false;
  }
  const built = await run(externalOrigin ? mission : await draft());
  assert.equal(built.run_state, 'completed', built.answer);
  assert.deepEqual(await readdir(workspace), []);
  if (!externalOrigin) assert.equal((await readdir(remote)).includes('.godot'), false);
  await post(home + '/revisions', { portableResultId: built.delivery_id, label: 'Mapped Steam Frame', destination: 'download', hostedPackage: 'yes',
    notes: 'The ARM64 worker ran the headless package.' });
  const [revision] = store.projectDetails(project).revisions;
  const build = revision.buildEvidence;
  assert.equal(build.networkBuild.worker, 'frame');
  assert.deepEqual(build.desktopLauncher, { path: 'game', architecture: 'arm64' });
  assert.equal(build.godotDesktop.boot.xrMode, 'off');
  const revisionPath = home + '/revisions/' + revision.id;
  assert.match(await (await send(home)).text(), /Headless startup passed with XR disabled/u);
  const replay = await post(revisionPath + '/desktop-startup', { location: 'worker', expectedLog: marker });
  const checked = await run(replay);
  assert.equal(checked.run_state, 'completed', checked.answer);
  assert.equal(JSON.parse(checked.desktop_startup).outcome, 'passed');
  assert.deepEqual(startupDeliveries.map(item => item.buildId), [built.delivery_id]);
  await post(revisionPath + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Mapped ARM64 startup passed.' });
  const response = await send(home + '/marketing/steam', { appId: '1200', linuxArm64Revision: revision.id, linuxArm64Depot: '1201' });
  assert.equal(response.status, 200, response.ok ? undefined : await response.text());
  const archive = join(root, 'steam-preview.zip');
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
  const { stdout } = await execute('unzip', ['-p', archive, 'steam-kit.json'], { timeout: 15_000 });
  const [depot] = JSON.parse(stdout).depots;
  assert.deepEqual([depot.architecture, depot.content], ['arm64', 'content/linux-arm64']);
  assert.equal(depot.files.find(file => file.path === 'game').sha256, build.artifacts.find(file => file.path === 'game').sha256);
  await post(revisionPath + '/publish', {});
  const [release] = store.catalog();
  const publicPackage = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(publicPackage.status, 200);
  await publicPackage.body.cancel();

  const matrix = home + '/missions/network-matrix';
  const scopeId = store.missions.saveScope(project, { workspace, mode: 'mission',
    agentIds: [agentId, duplicateAgentId, ...(x64Origin ? [x64AgentId] : [])], actions: ['build', 'test'] });
  const fields = second => ({ scopeId, requestId: randomUUID(), startupLog: marker,
    ['target-' + agentId]: 'yes', ['target-' + second]: 'yes' });
  const duplicate = await send(matrix, fields(duplicateAgentId));
  assert.equal(duplicate.status, 409);
  assert.match(await duplicate.text(), /distinct Godot architectures/u);
  if (!x64Origin) return;

  const candidate = await post(matrix, fields(x64AgentId));
  const reviewed = details(candidate).tasks.slice(0, 2).map(task => JSON.parse(task.input).portable);
  assert.deepEqual(reviewed.map(plan => [plan.platform, plan.godotDesktop.architecture]), [['linux', 'arm64'], ['linux', 'x64']]);
  assert.match(reviewed[0].inputs.contentSha256, /^[a-f0-9]{64}$/u);
  assert.deepEqual(reviewed[0].inputs, reviewed[1].inputs);
  const cutoff = dispatched.length;
  const last = await run(candidate);
  assert.equal(last.run_state, 'completed', last.answer);
  assert.deepEqual(dispatched.slice(cutoff), ['test', 'test', 'build', 'build']);
  const receipt = details(candidate);
  assert.equal(receipt.tasks.length, 6);
  assert.deepEqual(receipt.tasks.slice(4).map(task => JSON.parse(task.desktop_startup).outcome), ['passed', 'passed']);
  const packaged = store.projectDetails(project).revisions.filter(item => item.mission_id === candidate.split('/').at(-1));
  const x64 = packaged.find(item => item.buildEvidence.desktopLauncher.architecture === 'x64');
  const arm64 = packaged.find(item => item.buildEvidence.desktopLauncher.architecture === 'arm64');
  assert.ok(x64 && arm64);
  for (const item of [x64, arm64]) {
    assert.equal(item.buildEvidence.inputs.contentSha256, reviewed[0].inputs.contentSha256);
    await post(`${home}/revisions/${item.id}/review`, { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Shared source and packaged startup passed.' });
  }
  await post(`${home}/revisions/${x64.id}/publish`, { packageSelection: 'yes', expectedReleaseId: release.id, ['package-' + arm64.id]: 'yes' });
  const [listing] = store.catalog();
  const listingPath = '/releases/' + listing.id;
  const publicHtml = await (await send(listingPath, undefined, false)).text();
  assert.match(publicHtml, /Download Linux · x64/u);
  assert.match(publicHtml, /Download Linux · arm64/u);
  const delivery = await (await send(listingPath + '/export', undefined, false)).json();
  assert.deepEqual([delivery.destination.architecture, ...delivery.downloads.map(item => item.architecture)], ['x64', 'arm64']);
  for (const target of [delivery.destination, ...delivery.downloads]) {
    const response = await send(new URL(target.url).pathname, undefined, false);
    assert.equal(response.status, 200);
    const path = join(root, target.architecture + '.zip');
    await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
    const { stdout } = await execute('unzip', ['-p', path, 'build-evidence.json'], { timeout: 15_000 });
    assert.equal(JSON.parse(stdout).architecture, target.architecture);
  }
});
