import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { inspectIOSSimulatorLauncher } from '../src/macos-launcher.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const fixture = new URL('../fixtures/ios/pocket-relay/', import.meta.url);

test('registers an iOS Simulator worker and verifies Mach-O device and simulator platforms separately', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-ios-launcher-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(readBuildProjects(JSON.stringify({ relay: { directory: root, pipeline: 'ios-simulator' } })).get('relay').directory, root);
  const launcher = join(root, 'relay');
  const macho = Buffer.alloc(56);
  macho.writeUInt32LE(0xfeedfacf, 0);
  macho.writeUInt32LE(0x0100000c, 4);
  macho.writeUInt32LE(2, 12);
  macho.writeUInt32LE(1, 16);
  macho.writeUInt32LE(24, 20);
  macho.writeUInt32LE(0x32, 32);
  macho.writeUInt32LE(24, 36);
  macho.writeUInt32LE(7, 40);
  await writeFile(launcher, macho);
  assert.equal(await inspectIOSSimulatorLauncher(launcher), 'arm64');
  for (const other of [1, 2, 6]) {
    macho.writeUInt32LE(other, 40);
    await writeFile(launcher, macho);
    await assert.rejects(inspectIOSSimulatorLauncher(launcher), /does not target the iOS Simulator/u);
  }
});

async function temporaryDevices() {
  const { stdout } = await execute('/usr/bin/xcrun', ['simctl', 'list', 'devices', '-j'], { timeout: 30_000 });
  return Object.values(JSON.parse(stdout).devices).flat().filter(device => device.name.startsWith('GameBrain iOS ')).map(device => device.udid).sort();
}

test('builds, launches and reviews the exact iOS Simulator app through an approved mapped mission', {
  skip: (process.platform !== 'darwin' || process.env.GAMEBRAIN_TEST_IOS_SIMULATOR !== '1') && 'Requires a Mac with Xcode and the Pocket Relay simulator runtime.',
  timeout: 600_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-ios-review-')));
  const workspace = join(root, 'studio-project');
  const remote = join(root, 'worker-project');
  const workerState = join(root, 'worker');
  const state = join(root, 'studio');
  const keyFile = join(root, 'worker.key');
  const accessKey = 'gamebrain-ios-simulator-fixture-studio';
  const workerKey = 'gamebrain-ios-simulator-fixture-worker-key';
  const agentId = 'gamebrain-worker-mac';
  let worker, store, runner, missions, server;
  t.after(async () => {
    await missions?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await Promise.all([mkdir(workspace), mkdir(state), cp(fixture, remote, { recursive: true }), writeFile(keyFile, workerKey + '\n', { mode: 0o600 })]);
  const originalDevices = await temporaryDevices();
  worker = await startBuildWorker({ directory: workerState, accessKey: workerKey,
    projects: new Map([['pocket-relay', { directory: remote, pipeline: 'ios-simulator' }]]) });
  const workers = readBuildWorkers(JSON.stringify({ mac: { url: 'http://127.0.0.1:' + worker.port, keyFile,
    workspaces: { [workspace]: 'pocket-relay' } } }));
  store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let now = Date.now();
  let deliveries = 0;
  const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs,
    outputRoot: join(state, 'portable-packages'), clock: () => now, request(url, settings) {
      if (settings.method === 'POST' && url.includes('/v1/builds/')) deliveries++;
      return fetch(url, settings);
    } });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, networkBuild });
  missions = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  server = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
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
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Pocket Relay', creator: 'Xcode fixture', media: 'game', description: 'Restore the station.' });
  const home = '/studio/projects/' + project;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [agentId], actions: ['build'] });
  const draft = () => post(home + '/missions/network-build', { worker: agentId, plan: 'build' });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  async function run(path) {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const deadline = Date.now() + 460_000;
    while (Date.now() < deadline) {
      await missions.tick();
      await runner.stop();
      now += 4500;
      const task = details(path).tasks[0];
      if (['completed', 'failed', 'interrupted', 'cancelled'].includes(task.run_state)) return task;
      await delay(400);
    }
    const { run_state, last_error, answer } = details(path).tasks[0];
    assert.fail(`The Xcode mission did not finish. ${run_state} ${last_error ?? ''} ${answer ?? ''}`);
  }
  const stale = await draft();
  const source = join(remote, 'main.m');
  const original = await readFile(source);
  await appendFile(source, '\n// Checkout changed after review.\n');
  const rejected = await run(stale);
  assert.equal(rejected.run_state, 'failed');
  assert.match(rejected.answer ?? rejected.last_error, /Worker inputs changed after review/u);
  await writeFile(source, original);
  const mission = await draft();
  assert.match(await (await send(mission)).text(), /iOS Simulator · iPhone 17 · iOS 26.5/u);
  const plan = JSON.parse(details(mission).tasks[0].input).portable;
  assert.equal(plan.iosSimulator.bundleId, 'games.gamebrain.pocketrelay');
  assert.equal(await missions.tick(), false);
  assert.equal(deliveries, 1);
  const checked = await run(mission);
  assert.equal(checked.run_state, 'completed', checked.answer ?? checked.last_error);
  assert.deepEqual(await temporaryDevices(), originalDevices);
  assert.deepEqual(await readFile(source), original);
  assert.deepEqual(await readdir(workspace), []);
  assert.deepEqual(await readdir(join(workerState, 'ios-simulator-work')), []);
  const fields = { label: 'Verified Pocket Relay', notes: 'The reviewed app launched in iOS Simulator.', destination: 'download',
    portableResultId: checked.delivery_id };
  await post(home + '/revisions', fields);
  const refusedHosting = await send(home + '/revisions', { ...fields, hostedPackage: 'yes' });
  assert.equal(refusedHosting.status, 409);
  assert.match(await refusedHosting.text(), /only be downloaded from a private revision/u);
  const [revision] = store.projectDetails(project).revisions;
  const { iosSimulator, artifacts } = revision.buildEvidence;
  assert.equal(iosSimulator.startup.passed, true);
  assert.equal(iosSimulator.architecture, process.arch);
  assert.equal(iosSimulator.bundleId, plan.iosSimulator.bundleId);
  assert.equal(iosSimulator.buildNumber, '1');
  assert.equal(iosSimulator.runtime.id, plan.iosSimulator.runtime.id);
  assert.match(await (await send(home)).text(), /iOS Simulator startup passed on iPhone 17/u);
  const revisionPath = home + '/revisions/' + revision.id;
  await post(revisionPath + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Installed and started the reviewed app.' });
  assert.equal((await send(revisionPath + '/publish', {})).status, 409);
  assert.equal((await send(revisionPath + '/destination', { destination: 'store', url: 'https://apps.apple.com/us/app/id123456' })).status, 409);
  assert.deepEqual(store.catalog(), []);
  assert.equal((await send(revisionPath + '/package', undefined, false)).status, 401);
  const download = await send(revisionPath + '/package');
  assert.equal(download.status, 200);
  const archive = join(root, 'ios-simulator.zip');
  await pipeline(Readable.fromWeb(download.body), createWriteStream(archive));
  const { stdout } = await execute('/usr/bin/unzip', ['-p', archive, 'build-evidence.json']);
  const evidence = JSON.parse(stdout);
  assert.deepEqual([evidence.target, evidence.platform, evidence.architecture], ['ios-simulator', 'ios', process.arch]);
  assert.deepEqual(evidence.iosSimulator, iosSimulator);
  const entry = 'PocketRelay.app/' + iosSimulator.executable;
  const player = await execute('/usr/bin/unzip', ['-p', archive, 'build/' + entry], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(createHash('sha256').update(player.stdout).digest('hex'), artifacts.find(file => file.path === entry).sha256);
});
