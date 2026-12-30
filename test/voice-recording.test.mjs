import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { readVoiceWave } from '../src/voice-recording.mjs';

function tone() {
  const wav = Buffer.alloc(44 + 48000);
  wav.write('RIFF');
  wav.write('WAVEfmt ', 8);
  wav.write('data', 36);
  for (const [offset, value] of [[4, wav.length - 8], [16, 16], [20, 65537], [24, 48000], [28, 96000], [32, 1048578], [40, 48000]]) {
    wav.writeUInt32LE(value, offset);
  }
  for (let i = 44; i < wav.length; i += 2) wav.writeInt16LE(Math.round(9000 * Math.sin(i * Math.PI / 100)), i);
  return wav;
}

async function studio(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-booth-')));
  const source = join(root, 'inbox');
  const library = join(root, 'library');
  const storageDirectory = join(root, 'renders');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory: source, storageDirectory: library });
  const reviewMedia = createReviewMedia({ storageDirectory });
  const ffmpeg = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot: join(root, 'scratch'), libraryFiles, reviewMedia });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg });
  const accessKey = 'recording-login-fixture';
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(source);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, body, headers) => fetch(origin + path, { redirect: 'manual', method: body ? 'POST' : 'GET', body,
    headers: { Origin: origin, Cookie: cookie, Accept: 'application/json', ...headers } });
  async function post(path, fields) {
    // This helper follows the form redirect. JSON caption saves return a receipt instead.
    const response = await send(path, new URLSearchParams(fields), { Accept: 'text/html' });
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key: accessKey }))).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Glasswater', creator: 'Fixture', media: 'film', description: 'A scene.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const content = '/studio/projects/' + project + '/content';
  const cut = await post(content + '/cuts', { title: 'The last cab', format: 'landscape' });
  const id = cut.split('/').at(-1);
  const details = () => store.content.details(project, id);
  return { root, source, library, storageDirectory, store, runner, ffmpeg, origin, cookie, send, post, project, other, content, cut, id, details };
}

test('recorded audio is private, scoped, retryable and atomically pinned with narration', async t => {
  const { send, post, content, cut, library, details, project, other } = await studio(t);
  const record = cut + '/record-voice';
  const booth = content + '/record-voice';
  const audio = tone();
  function take(bytes = audio, hash = '') {
    const form = new FormData();
    form.set('title', 'My line');
    form.set('sourceHash', hash);
    form.set('audio', new Blob([bytes], { type: 'audio/wav' }), 'ignored.mp4');
    return form;
  }
  assert.equal(readVoiceWave(audio), 0.5);
  assert.equal((await send(booth, take(), { Cookie: '' })).status, 401);
  assert.equal((await send(booth, take(), { Origin: 'https://example.org' })).status, 403);
  assert.equal((await send(record.replace(project, other), take())).status, 404);
  assert.equal((await send(booth, new URLSearchParams())).status, 415);
  const duplicate = take();
  duplicate.append('audio', new Blob([audio]));
  assert.equal((await send(booth, duplicate)).status, 400);
  for (const i of [0, 4, 8, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const bad = Buffer.from(audio);
    bad[i] ^= 255;
    assert.equal((await send(booth, take(bad))).status, 400);
  }
  assert.throws(() => readVoiceWave(Buffer.alloc(43)), /WAV/u);
  const page = await send(record);
  assert.match(page.headers.get('permissions-policy'), /microphone=\(self\), camera=\(\)/u);
  const hash = (await page.text()).match(/data-source="([a-f0-9]{64})"/u)[1];
  assert.match(await (await send(content + '/voice')).text(), /Record voice/u);
  assert.match(await (await send(content)).text(), /Record voice/u);
  const first = await send(booth, take());
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.equal(result.duration, 0.5);
  assert.equal(details().narration, null);
  assert.equal(details().audioSources.length, 1);
  assert.deepEqual(await readFile(join(library, result.versionId)), audio);
  const preview = `/studio/library/assets/${result.assetId}/versions/${result.versionId}/preview`;
  assert.equal((await send(preview, undefined, { Cookie: '' })).status, 401);
  assert.deepEqual(Buffer.from(await (await send(preview)).arrayBuffer()), audio);
  for (let i = 0; i < 2; i++) {
    const reply = await send(record, take(audio, hash));
    assert.equal(reply.status, 200);
    assert.equal((await reply.json()).versionId, result.versionId);
  }
  assert.equal(details().narration.version_id, result.versionId);
  const otherBytes = Buffer.from(audio);
  otherBytes[45] ^= 1;
  assert.equal((await send(record, take(otherBytes, hash))).status, 409);
  assert.deepEqual(await readdir(library), [result.versionId]);
  assert.equal(details().audioSources.length, 1);
  await post(cut + '/narration', { versionId: '' });
  assert.equal((await send(record, take(otherBytes, hash))).status, 200);
  assert.notEqual(details().narration.version_id, result.versionId);
  assert.equal(details().audioSources.length, 2);
});

test('a short voice take leaves the source sound audible through the last frame', t => scene(t, false));
test('phone records from a synthetic microphone, compares takes, trims a WAV and renders that exact voice', t => scene(t, true));

async function scene(t, browserTest) {
  if (browserTest && !process.env.GAMEBRAIN_TEST_CHROMIUM) return t.skip('Set GAMEBRAIN_TEST_CHROMIUM for the synthetic microphone test.');
  const { root, source, library, storageDirectory, store, runner, ffmpeg, origin, cookie, post, send, project, cut, id, details } = await studio(t);
  if (!await ffmpeg.ready().catch(() => false)) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('FFmpeg unavailable.');
    return t.skip('Needs FFmpeg.');
  }
  const run = (args, options) => promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
    ['-v', 'error', '-nostdin', ...args], { timeout: 20000, ...options });
  await run(['-f', 'lavfi', '-i', 'color=blue:s=320x180:r=30:d=2',
    ...(browserTest ? ['-an'] : ['-f', 'lavfi', '-i', 'sine=f=330:r=48000:d=2', '-c:a', 'aac']),
    '-c:v', 'libx264', '-threads', '1', join(source, 'street.mp4')]);
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Street', label: 'Take', file: 'street.mp4' })).split('#version-');
  await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
  await post(cut + '/clips', { versionId, start: '0', end: '2' });
  await post(cut + '/captions', { language: 'en', label: 'Words', cues: '00:00.010 --> 00:01.950\nWho was <driving>?' });
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  let now = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  async function render() {
    const mission = await post(cut + '/render', {});
    const state = () => store.missions.details(project, mission.split('/').at(-1));
    await post(mission + '/authorize', { mode: 'mission', reviewed: state().reviewKey });
    for (let i = 0; i < 4 && await worker.tick(); i++) { await runner.stop(); now += 4000; }
    assert.ok(state().complete, JSON.stringify(state().tasks.map(task => task.answer)));
    return store.content.renders(project, id)[0];
  }
  if (!browserTest) {
    const path = cut + '/record-voice';
    const page = await (await send(path)).text();
    const data = new FormData();
    data.set('title', 'Opening voice');
    data.set('sourceHash', page.match(/data-source="([a-f0-9]{64})"/u)[1]);
    data.set('audio', new Blob([tone()], { type: 'audio/wav' }), 'voice.wav');
    assert.equal((await send(path, data)).status, 200);
    const finished = await render();
    const { stdout } = await run(['-i', join(storageDirectory, finished.preview.id), '-map', '0:a',
      '-ar', '48000', '-ac', '1', '-f', 's16le', '-'], { encoding: 'buffer' });
    function energy(start) {
      let power = 0;
      for (let i = start; i < start + 4800; i++) power += stdout.readInt16LE(i * 2) ** 2;
      return power / 4800;
    }
    assert.ok(stdout.length >= 2 * 48000 * 2);
    assert.ok(energy(90000) > 10000);
    assert.ok(energy(4800) > energy(90000) * 4);
    return;
  }
  await render();
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true,
    args: ['--use-fake-device-for-media-stream'] });
  try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [], uploads = [];
    phone.on('pageerror', error => errors.push(error.message));
    phone.on('request', request => { if (request.method() === 'POST') uploads.push(request.url()); });
    phone.setDefaultTimeout(10000);
    await phone.context().grantPermissions(['microphone'], { origin });
    await phone.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await phone.addInitScript(() => {
      const media = navigator.mediaDevices;
      const request = media.getUserMedia.bind(media);
      window.streams = [];
      media.getUserMedia = async constraints => {
        if (constraints.video || !constraints.audio) throw new Error('Unexpected media request');
        const stream = await request(constraints);
        window.streams.push(stream);
        return stream;
      };
    });
    await phone.goto(origin + cut);
    await phone.getByText('Record voice for this cut').tap();
    await phone.waitForSelector('#record:enabled');
    assert.equal(await phone.evaluate(() => window.streams.length), 0);
    assert.match(await phone.innerText('#prompts'), /Who was <driving>\?/u);
    await phone.tap('#record');
    await phone.waitForFunction(() => document.querySelector('#stage').textContent.startsWith('Ready in'));
    await phone.tap('#stop');
    assert.equal(await phone.evaluate(() => window.streams[0].active), false);
    assert.equal(await phone.isVisible('#review'), false);
    await phone.uncheck('#count');
    for (let i = 1; i <= 2; i++) {
      await phone.tap('#record');
      await phone.waitForFunction(() => document.querySelector('#stage').textContent === 'Recording' &&
        document.querySelector('#clock').textContent >= '0:01.1' && document.querySelector('#prompts [aria-current]'));
      assert.ok(await phone.locator('video').evaluate(v => v.muted && v.currentTime > 0));
      await phone.tap('#stop');
      await phone.waitForSelector('#review audio');
      assert.equal(await phone.evaluate(() => window.streams.every(stream => !stream.active)), true);
      assert.equal(await phone.locator('#takes button').count(), i);
    }
    assert.deepEqual(uploads, []);
    assert.deepEqual(details().audioSources, []);
    await phone.locator('#takes button').first().tap();
    await phone.fill('#in', '0.1');
    await phone.fill('#out', '0.15');
    assert.ok(await phone.isDisabled('#attach'));
    await phone.fill('#out', '1');
    await phone.fill('#title', 'Taxi · live recording');
    await phone.waitForFunction(() => Math.abs(document.querySelector('audio').duration - 0.9) < 0.002);
    await phone.locator('audio').evaluate(a => a.play());
    await phone.waitForFunction(() => {
      const video = document.querySelector('video'), audio = document.querySelector('audio');
      return audio.currentTime > 0 && !video.paused && video.muted && Math.abs(video.currentTime - audio.currentTime) < 0.2;
    });
    const result = phone.waitForEvent('download');
    await phone.tap('#download');
    const local = await result;
    const wav = await readFile(await local.path());
    assert.equal(readVoiceWave(wav), 0.9);
    assert.ok(wav.subarray(44).some(Boolean));
    assert.deepEqual(uploads, []);
    assert.equal(await phone.evaluate(() => document.body.scrollWidth), 390);
    await phone.tap('#attach');
    await phone.waitForSelector('#links a');
    assert.deepEqual(uploads, [origin + cut + '/record-voice']);
    const selected = details().narration;
    assert.equal(selected.title, 'Taxi · live recording');
    assert.deepEqual(await readFile(join(library, selected.version_id)), wav);
    const finished = await render();
    assert.equal(finished.narration.version_id, selected.version_id);
    assert.deepEqual(finished.captions, details().captions);
    const { stdout } = await run(['-i', join(storageDirectory, finished.preview.id), '-map', '0:a', '-f', 's16le', '-'], { encoding: 'buffer' });
    assert.ok(stdout.some(Boolean));
    await phone.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    });
    await phone.tap('#record');
    await phone.waitForFunction(() => document.querySelector('#report').textContent.includes('denied'));
    assert.equal(await phone.locator('#takes button').count(), 2);
    assert.equal(await phone.inputValue('#title'), 'Taxi · live recording');
    assert.equal(uploads.length, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
