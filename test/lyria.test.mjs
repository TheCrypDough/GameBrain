import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLyriaRunner, musicModel, musicSpecialist } from '../src/lyria-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const ffmpeg = args => execute(executable, ['-nostdin', '-v', 'error', ...args], { timeout: 15_000 });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('an explicitly approved Lyria request yields private music and a verified cut', { timeout: 45_000 }, async t => {
  const encoders = await execute(executable, ['-encoders']).then(result => result.stdout).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (!encoders.includes('libmp3lame') || !encoders.includes('libx264')) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The music test needs FFmpeg with MP3 and H.264 encoders.');
    return t.skip('Music test needs FFmpeg with MP3 and H.264 encoders.');
  }
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-lyria-test-'));
  const sourceDirectory = join(root, 'inbox');
  const musicDirectory = join(root, 'review');
  const scratchRoot = join(root, 'scratch');
  const keyFile = join(root, 'gemini.key');
  const key = 'fixture-google-gemini-key';
  const accessKey = 'gamebrain-lyria-test-access-key';
  const prompt = 'Slow & spacious glass harmonics, entirely instrumental.';
  const store = openStudio(join(root, 'studio.sqlite'));
  const reviewMedia = createReviewMedia({ storageDirectory: musicDirectory });
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory: join(root, 'library') });
  const requests = [];
  let fixture;
  let blocked = false;
  const music = createLyriaRunner({ jobs: store.musicJobs, scratchRoot, reviewMedia, keyFile, ffmpeg: executable, probe,
    async request(url, options) {
      requests.push({ url, options });
      return Response.json(blocked ? { error: { message: key } } : {
        status: 'completed', model: musicModel, steps: [
          { type: 'model_output', content: [{ type: 'text', text: 'Instrumental with glass harmonics.' }] },
          { type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/mpeg', data: fixture.toString('base64') }] }
        ]
      }, { status: blocked ? 503 : 200 });
    } });
  const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, executable, probe });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, music, ffmpeg: film });
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles });
  let now = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(sourceDirectory);
  const mp3 = join(root, 'mock-score.mp3');
  await Promise.all([
    writeFile(keyFile, key + '\n', { mode: 0o600 }),
    ffmpeg(['-f', 'lavfi', '-i', 'sine=f=660:r=44100:d=1.2', '-ac', '2', '-c:a', 'libmp3lame', mp3]),
    ffmpeg(['-f', 'lavfi', '-i', 'color=blue:s=160x120:r=30:d=1.2', '-c:v', 'libx264',
      '-threads', '1', '-an', join(sourceDirectory, 'film.mp4')])
  ]);
  fixture = await readFile(mp3);

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, anonymous = false, method = fields ? 'POST' : 'GET') => fetch(origin + path, {
    method, redirect: 'manual', body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, Cookie: anonymous ? '' : cookie }
  });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Sound of the relay', media: 'film', creator: 'Studio', description: 'An original short.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const base = '/studio/projects/' + project;
  const pagePath = base + '/content/music';
  const input = { title: 'Glass Relay', prompt };
  assert.equal((await send(pagePath, input)).status, 409);
  assert.equal((await send(pagePath, input, true)).status, 401);
  store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [musicSpecialist.id, ffmpegSpecialist.id], actions: ['render'] });
  assert.match(await (await send(base + '/missions?agents=1')).text(), /gamebrain-lyria/u);
  const path = await post(pagePath, input);
  const missionId = path.split('/').at(-1);
  const html = await (await send(path)).text();
  assert.match(html, /Slow &amp; spacious glass harmonics/u);
  assert.match(html, /authorize one billable Lyria request/u);
  assert.doesNotMatch(html, /fixture-google|Remove task|Add specialist task/u);
  const fields = { mode: 'yolo', reviewed: store.missions.details(project, missionId).reviewKey };
  assert.equal(await worker.tick(), false);
  assert.equal((await send(path + '/authorize', fields)).status, 409);
  assert.equal((await send(path + '/authorize', { ...fields, providerCredits: 'elevenlabs' })).status, 409);
  assert.equal(requests.length, 0);
  await post(path + '/authorize', { ...fields, providerCredits: 'lyria' });
  assert.equal((await send(path + '/authorize', { ...fields, providerCredits: 'lyria' })).status, 409);
  async function finish(id) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 4000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, id).tasks[0];
  }
  const task = await finish(missionId);
  assert.equal(task.run_state, 'completed', task.answer);
  assert.equal(requests.length, 1);
  const [{ url, options }] = requests;
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(options.headers['x-goog-api-key'], key);
  assert.equal(options.headers['Api-Revision'], '2026-05-20');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(JSON.parse(options.body), { model: musicModel, input: prompt, stream: false, store: false });
  const [cue] = store.content.musicCues(project);
  const cuePath = pagePath + '/' + cue.id;
  assert.equal(cue.audio.sha256, digest(fixture));
  assert.equal((await send(cuePath + '/preview', undefined, true)).status, 401);
  assert.equal((await send(cuePath.replace(project, other) + '/preview')).status, 404);
  assert.equal((await send(cuePath + '/preview', undefined, false, 'HEAD')).headers.get('content-length'), String(fixture.length));
  assert.deepEqual(Buffer.from(await (await send(cuePath + '/preview')).arrayBuffer()), fixture);
  let pinned;
  if (testChromium) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + pagePath);
      const audio = page.locator('audio');
      await audio.evaluate(async player => { player.muted = true; await player.play(); });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('button', { name: 'Pin music to Library' }).click();
      await page.getByText('Source music mission').waitFor();
      pinned = page.url().slice(origin.length);
    } finally { await browser.close(); }
  } else {
    pinned = await post(cuePath + '/library', {});
  }
  assert.equal(await post(cuePath + '/library', {}), pinned);
  const [asset, versionId] = pinned.split('#version-');
  assert.deepEqual(Buffer.from(await (await send(asset + '/versions/' + versionId + '/download')).arrayBuffer()), fixture);

  const [footage, footageVersion] = (await post('/studio/library/assets', { title: 'Picture', label: 'Original', file: 'film.mp4' })).split('#version-');
  await post(footage + '/versions/' + footageVersion + '/pin', { projectId: project });
  const cut = await post(base + '/content/cuts', { title: 'Scored cut', format: 'landscape' });
  await post(cut + '/clips', { versionId: footageVersion, start: '0', end: '1' });
  await post(cut + '/audio-cues', { versionId, kind: 'music', at: '0.15', start: '0.2', end: '0.9', level: '50', fadeIn: '0', fadeOut: '0.1' });
  const cutMission = await post(cut + '/render', {});
  const cutMissionId = cutMission.split('/').at(-1);
  await post(cutMission + '/authorize', { mode: 'yolo', reviewed: store.missions.details(project, cutMissionId).reviewKey });
  const rendered = await finish(cutMissionId);
  assert.equal(rendered.run_state, 'completed', rendered.answer);
  assert.deepEqual(store.content.renders(project)[0].audioCues.map(cue => [cue.version_id, cue.sha256]), [[versionId, digest(fixture)]]);

  blocked = true;
  const blockedMission = await post(pagePath, input);
  const blockedId = blockedMission.split('/').at(-1);
  await post(blockedMission + '/authorize', { mode: 'yolo', reviewed: store.missions.details(project, blockedId).reviewKey, providerCredits: 'lyria' });
  const failed = await finish(blockedId);
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /Check Gemini API usage/u);
  assert.doesNotMatch(failed.answer, /fixture-google/u);
  assert.equal(await worker.tick(), false);
  assert.equal(requests.length, 2);
  assert.equal(store.content.musicCues(project).length, 1);
  assert.deepEqual(await readdir(scratchRoot), []);
});
