import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createHiggsfieldRunner, higgsfieldModel, higgsfieldSpecialist } from '../src/higgsfield-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;
const api = 'https://api.higgsfield.ai/';
const cdn = 'https://cdn.higgsfield.ai/shot.mp4?signature=fixture';
const otherOrigin = 'https://assets.example.test';
const importedVideo = otherOrigin + '/shot.mp4?signature=other-fixture';
const generatedId = '10000000-0000-4000-8000-000000000001';
const importedId = '20000000-0000-4000-8000-000000000002';
const untrustedId = '30000000-0000-4000-8000-000000000003';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

test('Higgsfield generation survives restart and a read-only import becomes a checked cut', { timeout: 90_000 }, async t => {
  const encoders = await run(executable, ['-encoders']).then(result => result.stdout).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (!encoders.includes('libx264')) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The shot test needs FFmpeg with H.264 and AAC encoders.');
    return t.skip('The shot test needs FFmpeg with H.264 and AAC encoders.');
  }
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-higgsfield-'));
  const database = join(root, 'studio.sqlite');
  const keyFile = join(root, 'higgsfield.key');
  const scratchRoot = join(root, 'scratch');
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review') });
  const key = 'fixture-higgsfield-id:fixture-secret';
  const accessKey = 'gamebrain-higgsfield-test-key';
  const requests = [];
  let now = Date.now();
  let polls = 0;
  let store, server, runner, worker, origin, cookie, fixture;

  async function request(url, options) {
    requests.push({ url, options });
    if (options.method === 'POST') return Response.json({
      request_id: generatedId, status: 'queued', status_url: 'https://untrusted.example/status'
    });
    if ([cdn, importedVideo].includes(url)) return new Response(fixture);
    const id = new URL(url).pathname.split('/')[2];
    if (id === generatedId && ++polls === 1) return Response.json({ request_id: id, status: 'in_progress' });
    if (id === generatedId && polls === 2) return new Response('Busy', { status: 503 });
    return Response.json({ request_id: id, status: 'completed',
      video: { url: id === untrustedId ? 'https://cdn.higgsfield.ai.untrusted.example/shot.mp4' : id === importedId ? importedVideo : cdn } });
  }

  async function open() {
    store = openStudio(database);
    const higgsfield = createHiggsfieldRunner({ jobs: store.higgsfieldJobs, scratchRoot, reviewMedia, keyFile, mediaOrigin: otherOrigin,
      clock: () => now, request, ffmpeg: executable, probe });
    const ffmpeg = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, executable, probe });
    runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, higgsfield, ffmpeg });
    worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    server = createStudioServer({ store, accessKey, runner, reviewMedia, libraryFiles });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    const login = await send('/studio/sign-in', { key: accessKey }, true);
    cookie = login.headers.get('set-cookie').split(';')[0];
  }

  async function close() {
    if (!store) return;
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    store = null;
  }

  function send(path, fields, anonymous = false, method = fields ? 'POST' : 'GET') {
    return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie } });
  }

  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }

  async function tick() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 11_000;
  }

  t.after(async () => {
    await close();
    await rm(root, { recursive: true, force: true });
  });
  const file = join(root, 'shot.mp4');
  await Promise.all([
    writeFile(keyFile, key + '\n', { mode: 0o600 }),
    run(executable, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=navy:s=1280x720:r=24:d=4',
      '-f', 'lavfi', '-i', 'sine=f=480:r=44100:d=4', '-c:v', 'libx264', '-threads', '1',
      '-c:a', 'aac', '-movflags', '+faststart', file], { timeout: 15_000 })
  ]);
  fixture = await readFile(file);
  await open();
  const projectFields = { title: 'Midnight relay', media: 'film', creator: 'Studio', description: 'The last shift at a coastal relay.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const base = '/studio/projects/' + project;
  const shotsPath = base + '/content/higgsfield';
  const generation = { title: 'Blue hour', prompt: 'The sky & sea at blue hour.', duration: '4', resolution: '720p', ratio: '16:9', audio: 'yes' };
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const review = path => ({ mode: 'yolo', reviewed: details(path).reviewKey });
  assert.equal((await send(shotsPath, generation)).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [higgsfieldSpecialist.id, ffmpegSpecialist.id], actions: ['render'] });
  assert.match(await (await send(base + '/content')).text(), /\/content\/higgsfield/u);
  assert.match(await (await send(shotsPath)).text(), /Review generation[\s\S]*Review import/u);
  assert.equal((await send(shotsPath, { ...generation, duration: '31' })).status, 409);
  assert.equal((await send(shotsPath, { ...generation, existingId: importedId })).status, 400);
  assert.equal((await send(shotsPath, generation, true)).status, 401);
  const generated = await post(shotsPath, generation);
  const generatedReview = await (await send(generated)).text();
  assert.match(generatedReview, /4 s · 720p[\s\S]*16:9 · Generate audio[\s\S]*sky &amp; sea/u);
  assert.match(generatedReview, /authorize credits for one shot generation/u);
  assert.doesNotMatch(generatedReview, /fixture-secret|Add specialist task|Remove task/u);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(generated + '/authorize', review(generated))).status, 409);
  assert.equal((await send(generated + '/authorize', { ...review(generated), providerCredits: 'tripo' })).status, 409);
  assert.equal(requests.length, 0);
  await post(generated + '/authorize', { ...review(generated), providerCredits: 'higgsfield' });
  await tick();
  const interrupted = store.higgsfieldJobs.claim(details(generated).tasks[0].delivery_id, now);
  assert.equal(JSON.parse(interrupted.result).higgsfieldRequest.id, generatedId);
  assert.equal(requests.length, 1);
  await close();
  now += 121_000;
  await open();
  for (let step = 0; step < 4; step++) await tick();
  const generatedTask = details(generated).tasks[0];
  assert.equal(generatedTask.run_state, 'completed', generatedTask.answer);
  assert.equal(generatedTask.higgsfield_request, generatedId);
  assert.equal(polls, 3);
  assert.equal(requests[0].url, api + higgsfieldModel);
  assert.deepEqual(JSON.parse(requests[0].options.body), { prompt: generation.prompt, duration: 4, resolution: '720p',
    aspect_ratio: '16:9', generate_audio: true, output_format: 'mp4', draft: false });
  assert.deepEqual(requests.slice(1, -1).map(entry => entry.url), Array(3).fill(api + 'requests/' + generatedId + '/status'));

  const imported = await post(shotsPath, { title: 'Second angle', existingId: importedId });
  const importReview = await (await send(imported)).text();
  assert.match(importReview, new RegExp(importedId, 'u'));
  assert.doesNotMatch(importReview, /authorize credits/u);
  await post(imported + '/authorize', review(imported));
  for (let step = 0; step < 3; step++) await tick();
  const importedTask = details(imported).tasks[0];
  assert.equal(importedTask.run_state, 'completed', importedTask.answer);
  assert.equal(importedTask.higgsfield_request, importedId);

  const blocked = await post(shotsPath, { title: 'Wrong media host', existingId: untrustedId });
  await post(blocked + '/authorize', review(blocked));
  for (let step = 0; step < 3; step++) await tick();
  assert.match(details(blocked).tasks[0].answer, /outside the configured media origins/u);
  const apiRequests = requests.filter(entry => entry.url.startsWith(api));
  assert.equal(apiRequests.filter(entry => entry.options.method === 'POST').length, 1);
  assert.deepEqual(apiRequests.slice(-2).map(entry => entry.url), [importedId, untrustedId].map(id => api + 'requests/' + id + '/status'));
  for (const { options } of apiRequests) {
    assert.equal(options.headers.Authorization, 'Key ' + key);
    assert.equal(options.redirect, 'error');
  }
  const mediaRequests = requests.filter(entry => !entry.url.startsWith(api));
  assert.deepEqual(mediaRequests.map(entry => entry.url), [cdn, importedVideo]);
  for (const { options } of mediaRequests) {
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers, undefined);
  }
  const shots = store.content.higgsfieldShots(project);
  assert.equal(shots.length, 2);
  for (const shot of shots) {
    assert.equal(shot.preview.sha256, digest(fixture));
    assert.deepEqual([shot.width, shot.height, shot.hasAudio], [1280, 720, true]);
  }
  const shotPath = shotsPath + '/' + importedTask.delivery_id;
  assert.equal((await send(shotPath + '/preview', undefined, true)).status, 401);
  assert.equal((await send(shotPath.replace(project, other) + '/preview')).status, 404);
  assert.equal((await send(shotPath + '/preview', undefined, false, 'HEAD')).headers.get('content-length'), String(fixture.length));
  assert.deepEqual(Buffer.from(await (await send(shotPath + '/preview')).arrayBuffer()), fixture);
  const pinned = await post(shotPath + '/library', {});
  assert.equal(await post(shotPath + '/library', {}), pinned);
  const [asset, versionId] = pinned.split('#version-');
  assert.match(await (await send(asset)).text(), /Source Higgsfield mission/u);
  assert.deepEqual(Buffer.from(await (await send(asset + '/versions/' + versionId + '/download')).arrayBuffer()), fixture);

  const cut = await post(base + '/content/cuts', { title: 'The last signal', format: 'landscape' });
  await post(cut + '/clips', { versionId, start: '0', end: '1' });
  const cutMission = await post(cut + '/render', {});
  await post(cutMission + '/authorize', review(cutMission));
  await tick();
  await tick();
  const rendered = details(cutMission).tasks[0];
  assert.equal(rendered.run_state, 'completed', rendered.answer);
  const [render] = store.content.renders(project);
  await post(base + '/revisions', { label: 'First screening', destination: 'watch', notes: 'Check the opening shot.',
    filmRenderId: render.id, hostVideo: 'yes' });
  const [revision] = store.projectDetails(project).revisions;
  const revisionPath = base + '/revisions/' + revision.id;
  await post(revisionPath + '/review', { decision: 'accepted', reviewer: 'Screening', evidence: 'Picture and sound reviewed.' });
  await post(revisionPath + '/publish', {});
  const watch = '/releases/' + store.projectDetails(project).listing.release_id + '/watch';
  const publicPage = await send(watch, undefined, true);
  assert.equal(publicPage.status, 200);
  assert.doesNotMatch(await publicPage.text(), /fixture-secret|signature=fixture|\/content\/higgsfield/u);
  assert.equal((await send(watch + '/media', undefined, true, 'HEAD')).headers.get('content-length'), String(render.preview.size));

  if (testChromium) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + shotsPath);
      const player = page.getByLabel('Second angle');
      assert.equal(await player.evaluate(async video => { video.muted = true; await video.play(); return video.videoWidth; }), 1280);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await context.clearCookies();
      await page.goto(origin + watch);
      assert.equal(await page.locator('video').evaluate(async video => {
        video.muted = true;
        await video.play();
        return video.duration > 0;
      }), true);
    } finally { await browser.close(); }
  }
  assert.deepEqual(await readdir(scratchRoot), []);
});
