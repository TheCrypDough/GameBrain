import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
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
import { inspectMacOSLauncher } from '../src/macos-launcher.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const godot = process.env.GAMEBRAIN_TEST_GODOT_MACOS;
const template = process.env.GAMEBRAIN_TEST_GODOT_MACOS_TEMPLATE;
const execute = promisify(execFile);
const marker = 'Weather Signal station panel ready.';
const app = 'Game.app';
const player = `${app}/Contents/MacOS/Weather Signal`;

async function hashStream(stream) {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

test('an approved Godot macOS build ships a universal app through Discover and SteamPipe preview', {
  skip: (process.platform !== 'darwin' || !godot || !template) && 'Configure the native Mac Godot editor and its macOS template.', timeout: 420_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-macos-test-')));
  const workspace = join(root, 'workspace');
  const source = join(root, 'project');
  const state = join(root, 'studio');
  const workerState = join(root, 'worker');
  const savedTemplate = join(root, 'macos.zip');
  const keyFile = join(root, 'worker.key');
  const workerKey = 'gamebrain-godot-macos-fixture-worker';
  const studioKey = 'gamebrain-godot-macos-fixture-studio';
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
  await Promise.all([mkdir(workspace), mkdir(state), copyFile(template, savedTemplate),
    cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), source, { recursive: true }),
    writeFile(keyFile, workerKey + '\n', { mode: 0o600 })]);
  const projects = readBuildProjects(JSON.stringify({ relay: { directory: source, pipeline: 'godot-desktop', preset: 'macOS' } }));
  worker = await startBuildWorker({ directory: workerState, projects, accessKey: workerKey, godotEditor: godot, godotMacOSTemplate: savedTemplate });
  const workers = readBuildWorkers(JSON.stringify({ mac: { url: `http://127.0.0.1:${worker.port}`, keyFile, workspaces: { [workspace]: 'relay' } } }));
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
  const project = store.createProject({ title: 'Weather Signal for Mac', creator: 'GameBrain fixture', media: 'game', description: 'Restore the relay.' });
  const home = '/studio/projects/' + project;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [agentId], actions: ['build', 'test'] });
  const draft = () => post(home + '/missions/network-build', { worker: agentId, plan: 'build' });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  async function run(path) {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const deadline = Date.now() + 240_000;
    while (Date.now() < deadline) {
      await missions.tick();
      await runner.stop();
      now += 4500;
      const task = details(path).tasks[0];
      if (['completed', 'failed', 'interrupted', 'cancelled'].includes(task.run_state)) return task;
      await delay(350);
    }
    const task = details(path).tasks[0];
    assert.fail(`The Godot macOS mission did not finish. ${task.run_state} ${task.last_error ?? task.answer ?? ''}`);
  }

  const stale = await draft();
  const { size } = await stat(savedTemplate);
  await appendFile(savedTemplate, Buffer.from([0]));
  const rejected = await run(stale);
  assert.equal(rejected.run_state, 'failed');
  assert.match(rejected.answer ?? rejected.last_error, /Worker inputs changed after review/u);
  await truncate(savedTemplate, size);
  const mission = await draft();
  const plan = JSON.parse(details(mission).tasks[0].input).portable;
  assert.deepEqual([plan.engine, plan.platform, plan.desktopLauncher, plan.godotDesktop.architecture], ['godot', 'macos', player, 'universal']);
  assert.match(await (await send(mission)).text(), /macOS template SHA-256/u);
  assert.equal(await missions.tick(), false);
  assert.equal(deliveries, 1);
  const completed = await run(mission);
  assert.equal(completed.run_state, 'completed', completed.answer ?? completed.last_error);
  assert.equal(deliveries, 2);
  assert.equal((await readdir(source)).includes('.godot'), false);
  assert.deepEqual(await readdir(workspace), []);
  assert.deepEqual(await readdir(join(workerState, 'godot-desktop-work')), []);

  await post(home + '/revisions', { label: 'Universal Mac player', notes: 'Passed Godot smoke and boot.', destination: 'download',
    hostedPackage: 'yes', portableResultId: completed.delivery_id });
  const [revision] = store.projectDetails(project).revisions;
  const evidence = revision.buildEvidence;
  assert.deepEqual(evidence.desktopLauncher, { path: player, architecture: 'universal', appBundle: app });
  assert.deepEqual(evidence.godotDesktop.macOS, { appBundle: app, bundleId: 'dev.gamebrain.weathersignal',
    templateSha256: plan.godotDesktop.macOS.template.sha256, signing: 'ad-hoc' });
  assert.match(await (await send(home)).text(), /Ad hoc signature verified/u);
  const path = home + '/revisions/' + revision.id;
  const startup = await post(path + '/desktop-startup', { location: 'worker', expectedLog: marker });
  const replay = await run(startup);
  assert.equal(replay.run_state, 'completed', replay.answer ?? replay.last_error);
  assert.equal(JSON.parse(replay.desktop_startup).outcome, 'passed');

  await post(path + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'The reviewed app and Mac retest passed.' });
  await post(path + '/publish', {});
  const [release] = store.catalog();
  const publicZip = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(publicZip.status, 200);
  const publicDigest = await hashStream(publicZip.body);
  const privateZip = await send(path + '/package');
  assert.equal(privateZip.status, 200);
  assert.equal(publicDigest, await hashStream(privateZip.body));
  const kit = await send(home + '/marketing/steam', { appId: '1200', macosRevision: revision.id, macosDepot: '1201' });
  assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
  const zip = join(root, 'steam-preview.zip');
  const extracted = join(root, 'steam-preview');
  await pipeline(Readable.fromWeb(kit.body), createWriteStream(zip));
  await execute('/usr/bin/unzip', ['-q', zip, '-d', extracted], { timeout: 30_000 });
  const { preview, depots: [depot] } = JSON.parse(await readFile(join(extracted, 'steam-kit.json'), 'utf8'));
  assert.equal(preview, true);
  assert.deepEqual([depot.architecture, depot.launchOption, depot.executable], ['universal', app, player]);
  const depotRoot = join(extracted, depot.content);
  await execute('/usr/bin/codesign', ['--verify', '--deep', '--strict', join(depotRoot, app)], { timeout: 30_000 });
  const shipped = join(depotRoot, player);
  assert.equal(await inspectMacOSLauncher(shipped), 'universal');
  assert.equal(await hashStream(createReadStream(shipped)), evidence.artifacts.find(file => file.path === player).sha256);
});
