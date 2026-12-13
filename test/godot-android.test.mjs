import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { appendFile, cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { ZipFile } from 'yazl';
import { createGodotRunner } from '../src/godot-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { verifyPlayerApk } from '../src/player-apk.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('the Android player binds water, terrain credits and Godot resource links to the staged game', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-apk-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = {
    'launch.json': '{}', 'regional-water.bin': Buffer.from([17, 9]), 'terrain-credits.txt': 'Cartographer',
    'terrain.glb': 'source mesh', 'launch.tscn': 'source scene', 'launch.gd': 'source script', 'shore.gdshader': 'shader'
  };
  const files = Object.entries(source).map(([path, content]) => ({
    path, bytes: Buffer.byteLength(content), sha256: createHash('sha256').update(content).digest('hex')
  }));
  const mesh = '.godot/imported/terrain.glb-abc.scn';
  const scene = '.godot/exported/42/export-abc-launch.scn';
  const link = target => '[remap]\n\npath="res://' + target + '"\n';
  const assets = {
    'project.binary': 'project', 'launch.json': '{}', 'terrain-credits.txt': 'Cartographer',
    'regional-water.bin': source['regional-water.bin'], 'shore.gdshader': 'shader',
    'terrain.glb.import': link(mesh), [mesh]: 'compiled model',
    'launch.tscn.remap': link(scene), [scene]: 'compiled scene',
    'launch.gd.remap': link('launch.gdc'), 'launch.gdc': 'compiled script'
  };
  async function check(changes = {}) {
    const apk = join(root, 'game.apk');
    const zip = new ZipFile();
    for (const [name, bytes] of Object.entries({ ...assets, ...changes })) {
      if (bytes !== null) zip.addBuffer(Buffer.from(bytes), 'assets/' + name);
    }
    zip.end();
    await pipeline(zip.outputStream, createWriteStream(apk));
    await verifyPlayerApk(apk, files);
  }
  await check();
  await assert.rejects(check({ 'regional-water.bin': Buffer.from([9, 17]) }), /regional-water\.bin/u);
  await assert.rejects(check({ 'terrain-credits.txt': null }), /terrain-credits\.txt/u);
  await assert.rejects(check({ [mesh]: null }), /terrain\.glb/u);
  await assert.rejects(check({ 'terrain.glb.import': link(scene) }), /terrain\.glb/u);
  await assert.rejects(check({ [scene]: '' }), /launch\.tscn/u);
  await assert.rejects(check({ 'launch.gd.remap': link('launch.gdc').repeat(2) }), /launch\.gd/u);
  await assert.rejects(check({ 'shore.gdshader': 'broken' }), /shore\.gdshader/u);
});

test('approved Godot mission exports, boots and delivers an independently verified Android APK', {
  skip: !process.env.GAMEBRAIN_TEST_ANDROID && 'Set GAMEBRAIN_TEST_ANDROID with the Linux Godot Android worker and test emulator configured.',
  timeout: 180_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-android-test-'));
  const workspace = join(root, 'weather-signal');
  const store = openStudio(':memory:');
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(root, 'output') });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, godot });
  const key = 'gamebrain-android-local-fixture';
  const server = createStudioServer({ store, accessKey: key, runner });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  t.after(async () => {
    try { await worker.stop(); await runner.stop(); }
    finally {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    }
  });
  assert.equal(runner.canBuildAndroid, true);
  await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  function send(path, { fields, cookie = '', method = fields ? 'POST' : 'GET', range } = {}) {
    return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: cookie, Connection: 'close', ...(range && { Range: range }) } });
  }
  const loggedIn = await send('/studio/sign-in', { fields: { key } });
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal', creator: 'GameBrain', media: 'game', description: 'Android test.' });
  const other = store.createProject({ title: 'Other project', creator: 'GameBrain', media: 'game', description: 'Isolation test.' });
  const base = `/studio/projects/${project}`;
  const index = `${base}/missions`;
  const create = `${index}/godot-android`;
  assert.equal((await send(create, { fields: { preset: 'Android' } })).status, 401);
  assert.equal((await send(create, { fields: { preset: 'Android' }, cookie })).status, 409);
  const scope = await send(`${index}/scope`, { fields: { workspace, mode: 'mission', agents: 'gamebrain-godot', 'allow-build': 'yes' }, cookie });
  assert.equal(scope.status, 303);
  assert.match(await (await send(index, { cookie })).text(), /Draft Godot Android build/u);
  const draft = await send(create, { fields: { preset: 'Android' }, cookie });
  assert.equal(draft.status, 303, await draft.text());
  const mission = draft.headers.get('location');
  const missionId = mission.split('/').at(-1);
  assert.match(await (await send(mission, { cookie })).text(), /Export a debug APK with the Android preset/u);
  assert.equal(await worker.tick(), false);
  const approval = await send(`${mission}/authorize`, { cookie,
    fields: { mode: 'mission', reviewed: store.missions.details(project, missionId).reviewKey } });
  assert.equal(approval.status, 303);
  assert.equal(await worker.tick(), true);
  let delivery;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    delivery = store.missions.details(project, missionId).tasks[0];
    if (['completed', 'failed', 'interrupted'].includes(delivery.run_state)) break;
    await setTimeout(1000);
    clock += 5000;
    await worker.tick();
  }
  assert.equal(delivery.run_state, 'completed', delivery.answer);
  const [job] = store.godotJobs.builds(project);
  assert.equal(job.mission_id, missionId);
  const apk = join(job.output_directory, 'game.apk');
  const bytes = await readFile(apk);
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.equal(bytes.toString('ascii', 0, 2), 'PK');
  const revisionFields = { label: 'Android test build', destination: 'download', notes: 'Emulator review.', nativeBuildId: job.id };
  assert.equal((await send(`/studio/projects/${other}/revisions`, { fields: revisionFields, cookie })).status, 404);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(origin + base);
      await page.getByLabel('Studio access key').fill(key);
      await page.getByRole('button', { name: 'Open Studio' }).click();
      await page.goto(origin + base);
      await page.getByLabel('Revision label').fill(revisionFields.label);
      await page.getByLabel('Destination type').selectOption(revisionFields.destination);
      await page.getByLabel('Revision notes').fill(revisionFields.notes);
      await page.getByText('Attach local build evidence', { exact: true }).click();
      await page.getByLabel('Completed Godot build').selectOption(job.id);
      await page.getByRole('button', { name: 'Add to review queue', exact: true }).click();
      await page.getByRole('link', { name: 'Download private Android APK' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    } finally { await browser.close(); }
  } else {
    const added = await send(`${base}/revisions`, { fields: revisionFields, cookie });
    assert.equal(added.status, 303, await added.text());
  }
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.buildEvidence.application.id, 'dev.gamebrain.weathersignal');
  assert.equal(revision.buildEvidence.boot.target, 'android-emulator');
  assert.ok(revision.buildEvidence.application.abis.includes('arm64-v8a'));
  assert.equal(revision.buildEvidence.artifacts.find(item => item.path === 'game.apk').sha256, hash);
  const revisionPath = `${base}/revisions/${revision.id}`;
  const download = `${revisionPath}/android-apk`;
  assert.match(await (await send(base, { cookie })).text(), /Download private Android APK/u);
  assert.equal((await send(download)).status, 401);
  const header = await send(download, { method: 'HEAD', cookie });
  assert.equal(header.status, 200);
  assert.equal(header.headers.get('content-type'), 'application/vnd.android.package-archive');
  assert.equal(Number(header.headers.get('content-length')), bytes.length);
  const range = await send(download, { cookie, range: 'bytes=0-11' });
  assert.equal(range.status, 206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), bytes.subarray(0, 12));
  assert.equal((await send(`${revisionPath}/publish`, { fields: {}, cookie })).status, 409);
  const review = { reviewer: 'QA', decision: 'accepted', evidence: 'Emulator boot reviewed.' };
  assert.equal((await send(`${revisionPath}/review`, { fields: review, cookie })).status, 303);
  assert.equal((await send(`${revisionPath}/publish`, { fields: {}, cookie })).status, 409);
  assert.deepEqual(store.catalog(), []);
  await appendFile(apk, 'changed');
  assert.equal((await send(download, { cookie, method: 'HEAD' })).status, 409);
  assert.equal((await send(`${base}/revisions`, { fields: { ...revisionFields, label: 'Modified APK' }, cookie })).status, 409);
});
