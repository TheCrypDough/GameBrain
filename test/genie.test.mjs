import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { WebSocketServer } from 'ws';
import { createGenieRunner, genieSpecialist } from '../src/genie-runner.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';

async function genieFixture(key, events, calls) {
  const sockets = new WebSocketServer({ noServer: true });
  const dispositions = new EventEmitter();
  const cancelled = new Set();
  const server = createServer(async (request, response) => {
    assert.equal(request.headers['x-goog-api-key'], key);
    assert.equal(request.method, 'POST');
    assert.equal(request.url, '/v1beta/interactions');
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    calls.push(['create', JSON.parse(Buffer.concat(chunks))]);
    response.setHeader('Content-Type', 'application/json');
    if (events.rejectCreate) {
      response.writeHead(503).end(JSON.stringify({ error: { message: 'Fixture unavailable.' } }));
      return;
    }
    response.end(JSON.stringify({ id: events.corrupt ? 'fixture_corrupt' : 'fixture_world', status: 'in_progress', model: 'genie-4' }));
  });
  server.on('upgrade', (request, socket, head) => {
    assert.equal(request.url, '/v1beta/interactions/live');
    assert.equal(request.headers['x-goog-api-key'], key);
    sockets.handleUpgrade(request, socket, head, ws => {
      let interactionId;
      ws.on('message', bytes => {
        const event = JSON.parse(bytes);
        calls.push(['live', event]);
        if (event.event_type === 'interaction.connect') interactionId = event.id;
        if (event.event_type === 'world_setup') {
          for (const delta of events.media()) ws.send(JSON.stringify(delta));
        }
        if (event.event_type === 'interaction.complete') {
          ws.send(JSON.stringify({ event_type: 'interaction.completed', interaction: { id: 'fixture_world', status: 'completed' } }));
        }
        if (event.event_type === 'interaction.cancel') {
          cancelled.add(interactionId);
          dispositions.emit(interactionId);
        }
      });
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    async waitForCancellation(id) {
      if (!cancelled.has(id)) await once(dispositions, id, { signal: AbortSignal.timeout(3000) });
    },
    async close() {
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      await new Promise(resolve => server.close(resolve));
    }
  };
}

test('approves one Genie session, completes the stream, and pins only checked project footage', { timeout: 90_000 }, async t => {
  const encoders = await run(ffmpeg, ['-encoders']).then(result => result.stdout).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (!encoders.includes('libx264') || !encoders.includes('mjpeg') || !encoders.includes('aac')) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('Genie verification needs FFmpeg with H.264, AAC and JPEG encoders.');
    return t.skip('Genie verification needs FFmpeg with H.264, AAC and JPEG encoders.');
  }
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-genie-'));
  const keyFile = join(root, 'genie.key');
  const fixtureKey = 'mock-genie-api-key-not-a-secret';
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review') });
  const calls = [];
  let browser;
  const frameFile = join(root, 'frame.jpeg');
  const audioFile = join(root, 'tone.pcm');
  const media = (type, data) => ({ event_type: 'step.delta', delta: { type, data } });
  const events = {
    *media() {
      if (events.corrupt) {
        yield media('video', 'AAAA');
        return;
      }
      for (let second = 0; second < 6; second++) {
        for (let frame = 0; frame < 24; frame++) yield media('video', events.jpeg);
        yield media('audio', events.tone);
      }
    }
  };
  await writeFile(keyFile, fixtureKey, { mode: 0o600 });
  const provider = await genieFixture(fixtureKey, events, calls);
  const interactions = key => new GoogleGenAI({ apiKey: key, apiVersion: 'v1beta',
    httpOptions: { baseUrl: provider.url } }).interactions;
  let at = Date.now();
  const config = { jobs: store.genieJobs, scratchRoot, reviewMedia, keyFile, interactions, ffmpeg, probe, clock: () => at };
  const genieWorld = createGenieRunner(config);
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, genieWorld });
  const accessKey = 'gamebrain-genie-fixture-studio';
  const server = createStudioServer({ store, runner, accessKey, libraryFiles, reviewMedia }).listen(0, '127.0.0.1');
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    await provider.close();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  await once(server, 'listening');
  await Promise.all([
    run(ffmpeg, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=teal:s=1280x720:r=24', '-frames:v', '1', '-c:v', 'mjpeg', '-threads:v', '1', frameFile]),
    run(ffmpeg, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=f=410:r=48000:d=1', '-ac', '2', '-c:a', 'pcm_s16le', '-f', 's16le', audioFile])
  ]);
  events.jpeg = (await readFile(frameFile)).toString('base64');
  events.tone = (await readFile(audioFile)).toString('base64');
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, { from = origin, anonymous = false } = {}) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
    headers: { Origin: from, Cookie: anonymous ? '' : cookie, Connection: 'close' }
  });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Lantern Studio', media: 'game', creator: 'Studio', description: 'An original world.' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Other project' });
  const base = '/studio/projects/' + project;
  const genie = base + '/content/project-genie';
  const fields = { title: 'Lantern walk', prompt: 'Walk along the lantern path and hear wind in the leaves.', direction: 'walk' };
  assert.equal((await send(genie + '/preview', fields, { anonymous: true })).status, 401);
  assert.equal((await send(genie + '/preview', fields, { from: 'https://external.example' })).status, 403);
  assert.equal((await send(genie + '/preview', fields)).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [genieSpecialist.id], actions: ['render'] });
  let mission;
  let page;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + genie);
    await page.getByLabel('World preview title').fill(fields.title);
    await page.getByLabel('World description').fill(fields.prompt);
    await page.getByLabel('Camera movement').selectOption(fields.direction);
    await page.getByRole('button', { name: 'Draft Genie world preview' }).click();
    await page.waitForURL('**/missions/*');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    mission = new URL(page.url()).pathname;
  } else mission = await post(genie + '/preview', fields);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const approval = path => ({ mode: 'yolo', reviewed: details(path).reviewKey });
  assert.equal(details(mission).state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.equal((await send(mission + '/authorize', approval(mission))).status, 409);
  assert.equal((await send(mission + '/authorize', { ...approval(mission), providerCredits: 'google-image' })).status, 409);
  assert.equal((await send(mission + '/tasks/' + details(mission).tasks[0].id + '/remove', {})).status, 409);
  assert.deepEqual(calls, []);
  async function runTask() {
    for (let step = 0; step < 2; step++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 12_000;
    }
  }
  await post(mission + '/authorize', { ...approval(mission), providerCredits: 'genie' });
  await runTask();
  const [task] = details(mission).tasks;
  assert.equal(task.run_state, 'completed', task.answer);
  assert.deepEqual(calls, [
    ['create', { model: 'genie-4' }],
    ['live', { event_type: 'interaction.connect', id: 'fixture_world' }],
    ['live', { event_type: 'world_setup', world_prompt: { text: fields.prompt } }],
    ['live', { event_type: 'user_action', action: 'key_down', input: 'key_w' }],
    ['live', { event_type: 'user_action', action: 'key_up', input: 'key_w' }],
    ['live', { event_type: 'interaction.complete' }]
  ]);
  const result = store.content.geniePreview(project, task.delivery_id);
  assert.equal(result.interactionId, 'fixture_world');
  const file = join(root, 'checked.mp4');
  const source = genie + '/preview/' + task.delivery_id;
  assert.equal((await send(source + '/video', undefined, { anonymous: true })).status, 401);
  assert.equal((await send(source.replace(project, other) + '/video')).status, 404);
  const response = await send(source + '/video');
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(file, bytes);
  const checked = await inspectMedia(file, { executable: probe });
  assert.equal(checked.durationSeconds, 6);
  assert.deepEqual(checked.streams.map(stream => stream.codec), ['h264', 'aac']);
  if (page) {
    await page.goto(origin + genie);
    const video = page.getByLabel(fields.title, { exact: true });
    await video.evaluate(element => new Promise((resolve, reject) => {
      if (element.readyState >= 1) return resolve();
      element.addEventListener('loadedmetadata', resolve, { once: true });
      element.addEventListener('error', reject, { once: true });
    }));
    assert.equal(await video.evaluate(element => element.duration), 6);
    await video.evaluate(async element => { element.muted = true; await element.play(); });
    await page.waitForFunction(title => {
      const element = document.querySelector('video[aria-label="' + title + '"]');
      return element && element.currentTime > 0.1 && element.videoWidth === 1280;
    }, fields.title);
  }
  const pin = await post(source + '/library', {});
  assert.equal(await post(source + '/library', {}), pin);
  assert.match(await (await send(pin)).text(), /Source Genie mission/u);
  const download = pin.replace('#version-', '/versions/') + '/download';
  assert.deepEqual(Buffer.from(await (await send(download)).arrayBuffer()), bytes);
  assert.equal(store.library.projectAssets(project).length, 1);

  events.corrupt = true;
  const failed = await post(genie + '/preview', fields);
  await post(failed + '/authorize', { ...approval(failed), providerCredits: 'genie' });
  await runTask();
  assert.equal(details(failed).tasks[0].run_state, 'failed');
  assert.match(details(failed).tasks[0].answer, /Check Gemini API usage.*fixture_corrupt/u);
  await provider.waitForCancellation('fixture_corrupt');
  assert.deepEqual(calls.at(-1), ['live', { event_type: 'interaction.cancel' }]);
  events.rejectCreate = true;
  const unavailable = await post(genie + '/preview', fields);
  await post(unavailable + '/authorize', { ...approval(unavailable), providerCredits: 'genie' });
  await runTask();
  assert.equal(details(unavailable).tasks[0].run_state, 'failed');
  assert.equal(calls.filter(([method]) => method === 'create').length, 3);
  assert.equal(store.content.geniePreviews(project).length, 1);
  assert.equal(await worker.tick(), false);

  const replayId = 'a'.repeat(64);
  store.genieJobs.enqueue({ id: replayId, taskId: task.id, workspace: root, action: 'render', input: JSON.parse(task.input) }, at);
  const claim = store.genieJobs.claim(replayId, at);
  assert.equal(store.genieJobs.checkpoint(replayId, claim.token, { interactionId: 'fixture_recovery' }, at), true);
  at += 120_001;
  const restarted = createGenieRunner(config);
  restarted.delivery(replayId);
  await restarted.stop();
  assert.match(restarted.delivery(replayId).answer, /attempted to cancel the original session.*fixture_recovery/u);
  await provider.waitForCancellation('fixture_recovery');
  assert.deepEqual(calls.slice(-2), [
    ['live', { event_type: 'interaction.connect', id: 'fixture_recovery' }],
    ['live', { event_type: 'interaction.cancel' }]
  ]);
  assert.equal(calls.filter(([method]) => method === 'create').length, 3);
  assert.deepEqual(await readdir(scratchRoot), []);
});
