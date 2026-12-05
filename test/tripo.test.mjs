import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTripoRunner, tripoModelVersion, tripoSpecialist } from '../src/tripo-runner.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const run = promisify(exec);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const withVite = process.env.GAMEBRAIN_TEST_VITE === '1';
const withBrowser = withVite && chrome;
const taskId = '123e4567-e89b-42d3-a456-426614174000';
const badTask = '123e4567-e89b-42d3-a456-426614174001';
const cdn = 'https://cdn.tripo3d.ai/output/relay.glb?signature=fixture';

async function texturedModel() {
  const image = await readFile(new URL('../fixtures/godot/weather-signal/weather-signal.png', import.meta.url));
  const positions = Buffer.alloc(36);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, index) => positions.writeFloatLE(value, index * 4));
  const uvs = Buffer.alloc(24);
  [0, 0, 1, 0, 0, 1].forEach((value, index) => uvs.writeFloatLE(value, index * 4));
  const payload = Buffer.concat([positions, uvs, image]);
  const geometry = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    buffers: [{ byteLength: payload.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 24, target: 34962 },
      { buffer: 0, byteOffset: 60, byteLength: image.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }],
    images: [{ bufferView: 2, mimeType: 'image/png' }], textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }] };
  const json = Buffer.from(JSON.stringify(geometry));
  const jsonPadding = Buffer.alloc((4 - json.length % 4) % 4, 32);
  const payloadPadding = Buffer.alloc((4 - payload.length % 4) % 4);
  const header = Buffer.alloc(20);
  const binary = Buffer.alloc(8);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + json.length + jsonPadding.length + binary.length + payload.length + payloadPadding.length, 8);
  header.writeUInt32LE(json.length + jsonPadding.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  binary.writeUInt32LE(payload.length + payloadPadding.length);
  binary.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, json, jsonPadding, binary, payload, payloadPadding]);
}

test('one approved Tripo task survives a polling restart and yields an exact reusable GLB', { timeout: 120_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-tripo-'));
  const database = join(root, 'studio.sqlite');
  const keyFile = join(root, 'tripo.key');
  const key = 'tsk_fixture_tripo_key';
  const accessKey = 'gamebrain-tripo-studio-key';
  const glb = await texturedModel();
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'browser-snapshots') });
  const requests = [];
  let posts = 0;
  let polls = 0;
  let now = Date.now();
  let store, runner, server, worker, origin, cookie;
  async function open() {
    store = openStudio(database);
    const tripo = createTripoRunner({ jobs: store.tripoJobs, scratchRoot: join(root, 'model-work'), libraryFiles,
      keyFile, clock: () => now, async request(url, options) {
        requests.push({ url, options });
        if (options.method === 'POST') return Response.json({ code: 0, data: { task_id: posts++ ? badTask : taskId } });
        if (url === cdn) return new Response(glb, { headers: { 'Content-Type': 'model/gltf-binary' } });
        if (url.endsWith(badTask)) return Response.json({ code: 0, data: { task_id: badTask, type: 'text_to_model',
          status: 'success', output: { model_url: 'https://cdn.tripo3d.ai.example.test/model.glb' } } });
        if (polls++ === 0) return Response.json({ code: 0, data: { task_id: taskId, type: 'text_to_model', status: 'running' } });
        if (polls === 2) return new Response('Busy', { status: 503 });
        return Response.json({ code: 0, data: { task_id: taskId, type: 'text_to_model',
          status: 'success', credits_consumed: 40, output: { model_url: cdn } } });
      } });
    const browserBuild = withBrowser ? createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState: join(root, 'browser-snapshots'),
      scratchRoot: join(root, 'browser-work'), webBuilds, libraryFiles, loadAsset: store.library.browserAsset }) : undefined;
    runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, tripo, browserBuild });
    server = createStudioServer({ store, accessKey, runner, webBuilds, libraryFiles });
    worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    const login = await fetch(origin + '/studio/sign-in', { method: 'POST', redirect: 'manual',
      headers: { Origin: origin }, body: new URLSearchParams({ key: accessKey }) });
    cookie = login.headers.get('set-cookie').split(';')[0];
  }
  async function close() {
    if (!store) return;
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    store = null;
  }
  t.after(async () => {
    await close();
    await rm(root, { recursive: true, force: true });
  });
  await writeFile(keyFile, key + '\n', { mode: 0o600 });
  if (withBrowser) await mkdir(join(root, 'browser-snapshots'));
  await open();

  function send(path, fields, anonymous = false) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function tick() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 4000;
  }
  const projectFields = { title: 'Weather Signal', media: 'game', creator: 'Studio', description: 'A playable relay station.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const base = '/studio/projects/' + project;
  const path = base + '/content/tripo';
  const fields = { title: 'Ceramic relay', prompt: 'A ceramic & copper relay marker.', faceLimit: '20000' };
  assert.equal((await send(path, fields)).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [tripoSpecialist.id], actions: ['build'] });
  assert.match(await (await send(base + '/missions?agents=1')).text(), /gamebrain-tripo/u);
  assert.equal((await send(path, { ...fields, faceLimit: '123' })).status, 409);
  const mission = await post(path, fields);
  const missionId = mission.split('/').at(-1);
  const review = { mode: 'yolo', reviewed: store.missions.details(project, missionId).reviewKey };
  assert.match(await (await send(mission)).text(), /Ceramic relay[\s\S]*20,000 target triangles[\s\S]*ceramic &amp; copper/u);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(mission + '/authorize', review)).status, 409);
  assert.equal(requests.length, 0);
  await post(mission + '/authorize', { ...review, providerCredits: 'tripo' });
  await tick();
  assert.equal(posts, 1);
  assert.equal(polls, 0);
  const jobId = store.missions.details(project, missionId).tasks[0].delivery_id;
  const interrupted = store.tripoJobs.claim(jobId, now);
  assert.equal(JSON.parse(interrupted.result).tripoTask.id, taskId);
  await close();
  now += 121_000;
  await open();
  for (let step = 0; step < 4; step++) await tick();
  const done = store.missions.details(project, missionId).tasks[0];
  assert.equal(done.run_state, 'completed', done.answer);
  assert.equal(done.tripo_task, taskId);
  assert.equal(done.tripo_credits, 40);
  assert.equal(posts, 1);
  assert.equal(polls, 3);
  const [submit] = requests;
  assert.equal(submit.url, 'https://openapi.tripo3d.ai/v3/generation/text-to-model');
  assert.equal(submit.options.headers.Authorization, 'Bearer ' + key);
  assert.deepEqual(JSON.parse(submit.options.body), { prompt: fields.prompt, model: tripoModelVersion, face_limit: 20000,
    texture: true, pbr: true, texture_quality: 'standard' });
  assert.deepEqual(requests.at(-1).options.credentials, 'omit');
  assert.equal(requests.at(-1).url, cdn);
  assert.equal(requests.at(-1).options.headers, undefined);
  const [model] = store.content.tripoModels(project);
  assert.equal(model.snapshot.sha256, digest(glb));
  assert.deepEqual([model.counts.meshes, model.counts.triangles, model.counts.materials, model.counts.images], [1, 1, 1, 1]);
  const modelPath = path + '/' + model.id;
  assert.equal((await send(modelPath + '/download', undefined, true)).status, 401);
  assert.equal((await send(modelPath.replace(project, other) + '/download')).status, 404);
  assert.deepEqual(Buffer.from(await (await send(modelPath + '/download')).arrayBuffer()), glb);
  const pin = await post(modelPath + '/library', {});
  assert.equal(await post(modelPath + '/library', {}), pin);
  assert.match(await (await send(pin.split('#')[0])).text(), /Source Tripo mission/u);
  const versionId = pin.split('#version-')[1];
  assert.equal(store.library.browserAsset(project, versionId).sha256, digest(glb));

  const rejected = await post(path, fields);
  const rejectedId = rejected.split('/').at(-1);
  await post(rejected + '/authorize', { mode: 'yolo', reviewed: store.missions.details(project, rejectedId).reviewKey, providerCredits: 'tripo' });
  for (let step = 0; step < 3; step++) await tick();
  const failed = store.missions.details(project, rejectedId).tasks[0];
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /documented asset host/u);
  assert.equal(requests.filter(entry => entry.url === cdn).length, 1);
  assert.equal(await worker.tick(), false);

  if (withBrowser) {
    const workspace = join(root, 'browser-source');
    await cp(new URL('../fixtures/three/weather-signal/', import.meta.url), workspace, {
      recursive: true, filter: name => !/(?:^|[/\\])(?:node_modules|dist)$/u.test(name)
    });
    await run('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 60_000 });
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
    const buildMission = await post(base + '/missions/browser-assets', { 'asset-0': versionId, 'path-0': 'beacon.glb' });
    const buildId = buildMission.split('/').at(-1);
    await post(buildMission + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, buildId).reviewKey });
    await tick();
    await tick();
    const buildTask = store.missions.details(project, buildId).tasks[0];
    assert.equal(buildTask.run_state, 'completed', buildTask.answer);
    await post(base + '/revisions', { label: 'Model in play', destination: 'browser', notes: 'Original test game.', browserBuildId: buildTask.delivery_id });
    const [revision] = store.projectDetails(project).revisions;
    const target = base + '/revisions/' + revision.id;
    await post(target + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Verified model in build.' });
    await post(target + '/publish', {});
    const release = store.catalog()[0].id;
    const linked = await send('/play-assets/' + release + '/gamebrain-assets/beacon.glb', undefined, true);
    assert.deepEqual(Buffer.from(await linked.arrayBuffer()), glb);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await phone.goto(origin + '/releases/' + release + '/play');
      const game = phone.frameLocator('iframe');
      await game.locator('#scene[data-beacon="loaded"]').waitFor({ timeout: 10000 });
      await game.getByLabel('Channel').selectOption('7');
      for (let pulse = 0; pulse < 3; pulse += 1) await game.getByRole('button', { name: 'Send a pulse' }).tap();
      await game.getByText('Signal restored.', { exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  }
});
