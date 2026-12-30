import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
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
import { checkTranscript, localSpeechModel, reviewedSpeechTrack, speechTrack } from '../src/speech-captions.mjs';

const digest = 'a'.repeat(64);
const recording = { language: 'en', words: [[100, 400, ' Last'], [400, 730, ' taxi.'],
  [1200, 1500, ' Empty'], [1550, 1600, ' <streets>.']] };
const liveAudio = process.env.GAMEBRAIN_TEST_WHISPER_AUDIO;
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('times speech without crossing a pause, dropping joined words or extending the film', () => {
  const track = speechTrack({ language: 'en', words: [[100, 220, ' Don'], [220, 500, '’t'],
    [1500, 1700, ' go!'], [1800, 1800, ' Run.']] }, 1900);
  assert.deepEqual(track.cues, [{ start: 100, end: 850, text: 'Don’t' }, { start: 1500, end: 1800, text: 'go!' },
    { start: 1800, end: 1900, text: 'Run.' }]);
  for (const words of [[], [[-1, 1, ' No']], [[0, 400, ' Bad\ntext']], [[5, 10, ' Lost'], [2, 5, ' order']],
    [[0, 3000, ' Overflow']], [[0, 500, ' -->']]]) {
    assert.throws(() => speechTrack({ language: 'en', words }, 1900));
  }
  const input = { preview: { sha256: digest }, model: { digest }, durationMs: 1900 };
  const report = { track, sourceHash: digest, modelDigest: digest };
  assert.throws(() => checkTranscript(input, { ...report, modelDigest: 'other' }));
  assert.throws(() => checkTranscript(input, { ...report, sourceHash: 'other' }));
  assert.throws(() => checkTranscript(input, { ...report, track: { ...track, cues: [] } }));
  const fields = { label: 'Revised', language: 'en', sourceHash: digest, originalTrack: track.sha256,
    'line-1': ' ', 'line-2': 'First', 'start-2': '0', 'end-2': '0.9' };
  assert.equal(reviewedSpeechTrack({ input, track }, fields).cues[0].text, 'First');
  assert.throws(() => reviewedSpeechTrack({ input, track }, { ...fields, 'line-3': 'Overlaps', 'start-3': '0.4', 'end-3': '1.1' }));
  assert.throws(() => reviewedSpeechTrack({ input, track }, { ...fields, 'end-2': '0.9999' }));
});

test('review dialogue from a frozen private mix, keep a correction and release its exact timed text', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-speech-')));
  const sourceDirectory = join(root, 'in'), storageDirectory = join(root, 'media'), scratchRoot = join(root, 'work');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ storageDirectory });
  let heard = 0;
  const live = liveAudio && localSpeechModel({ python: process.env.GAMEBRAIN_TEST_WHISPER_PYTHON,
    model: process.env.GAMEBRAIN_TEST_WHISPER_MODEL });
  if (liveAudio) assert.ok(live);
  const speech = {
    async inspect() { return live ? live.inspect() : { digest, version: 'fixture' }; },
    async recognize(audio, key) {
      heard++;
      const bytes = await readFile(audio);
      assert.ok(bytes.length >= 9.9 * 32000 && bytes.length <= 10.1 * 32000);
      assert.ok(bytes.some(value => value !== 0));
      if (live) return live.recognize(audio, key);
      assert.equal(key, digest);
      return recording;
    }
  };
  const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, speech });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg: film });
  const accessKey = 'private-speech-test-fixture';
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles });
  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  if (!await film.ready().catch(() => false)) {
    if (live || process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('FFmpeg is unavailable.');
    return t.skip('Needs FFmpeg with AAC and H.264.');
  }
  await mkdir(sourceDirectory);
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-nostdin', '-v', 'error',
    '-f', 'lavfi', '-i', 'color=midnightblue:s=320x180:r=24:d=10',
    ...(live ? ['-i', liveAudio] : ['-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=10']),
    '-t', '10', '-c:a', 'aac', '-c:v', 'libx264', '-threads', '1', join(sourceDirectory, 'scene.mp4')]);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signed = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, Cookie: signed ? cookie : '' }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, (await result.text()).slice(-900));
    return result.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Night drive', media: 'film', creator: 'Studio', description: 'Last ride.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = '/studio/projects/' + project;
  const cut = await post(base + '/content/cuts', { title: 'Street', format: 'landscape' });
  const cutId = cut.split('/').at(-1);
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Night', file: 'scene.mp4', label: 'Raw' })).split('#version-');
  await post(asset + '/versions/' + versionId + '/pin', { projectId: project });
  await post(cut + '/clips', { versionId, start: '0', end: '10' });
  const scope = { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] };
  store.missions.saveScope(project, scope);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const approval = path => ({ mode: 'mission', reviewed: details(path).reviewKey });
  async function run(path) {
    await post(path + '/authorize', approval(path));
    assert.ok(await worker.tick());
    await runner.stop();
    at += 4000;
    assert.ok(await worker.tick());
    assert.ok(details(path).complete, JSON.stringify(details(path).tasks.map(t => [t.run_state, t.answer, t.last_error])));
  }
  await run(await post(cut + '/render', {}));
  const [render] = store.content.renders(project, cutId);
  const path = cut + '/transcribe';
  const request = { requestId: randomUUID(), renderId: render.id, scopeId: store.missions.scope(project).id, sha256: render.preview.sha256 };
  assert.match(await (await send(cut)).text(), /Draft transcription mission/u);
  assert.equal((await send(path, request, false)).status, 401);
  assert.equal((await send(path, { ...request, sha256: 'different' })).status, 409);
  assert.equal((await send(path.replace(project, other), request)).status, 409);
  const stale = await post(path, request);
  store.missions.saveScope(project, { ...scope, actions: ['plan', 'render'] });
  assert.equal((await send(stale + '/authorize', approval(stale))).status, 409);
  request.scopeId = store.missions.scope(project).id;
  assert.equal((await send(path, request)).status, 409);
  request.requestId = randomUUID();
  const mission = await post(path, request);
  assert.equal(await post(path, request), mission);
  const id = mission.split('/').at(-1);
  const url = base + '/content/transcripts/' + id;
  assert.equal((await send(url)).status, 409);
  assert.equal((await send(mission + '/tasks/' + details(mission).tasks[0].id + '/remove', {})).status, 409);
  assert.equal(await worker.tick(), false);
  assert.equal(heard, 0);
  assert.match(await (await send(mission)).text(), /Approved recording and model/u);
  const clip = store.content.details(project, cutId).clips[0];
  await post(cut + '/clips/' + clip.id + '/trim', { start: '2', end: '4' });
  await run(mission);
  assert.equal(heard, 1);
  assert.deepEqual(await readdir(scratchRoot), []);
  const { track } = store.missions.transcript(project, id);
  assert.equal(track.language, 'en');
  assert.ok(track.cues.length >= 2);
  if (live) {
    assert.match(track.cues.map(c => c.text).join(' '), /last taxi.*streets/iu);
    const street = track.cues.find(c => /streets/iu.test(c.text));
    assert.ok(street.start > 3500 && street.start < 5600);
    assert.ok(track.cues.find(c => /taxi/iu.test(c.text)).end < street.start);
    await assert.rejects(live.recognize(liveAudio, digest), /model changed/u);
  }
  assert.equal((await send(url.replace(project, other))).status, 404);
  assert.equal((await send(url, undefined, false)).status, 303);
  assert.match(await (await send(mission)).text(), /Review dialogue/u);
  assert.match(await (await send(cut)).text(), /Review dialogue/u);
  const html = await (await send(url)).text();
  if (!live) assert.match(html, /Empty &lt;streets&gt;/u);
  const correction = { originalTrack: track.sha256, sourceHash: request.sha256, label: 'English', language: 'en', revision: 'Drive',
    'start-1': '0.250', 'end-1': '1.250', 'line-1': 'Taxi & <keys>.' };
  const save = url + '/save';
  assert.equal((await send(save, correction, false)).status, 401);
  assert.equal((await send(save, { ...correction, originalTrack: 'wrong' })).status, 409);
  assert.equal((await send(save, { ...correction, 'end-1': '12' })).status, 400);
  const download = await send(url + '/download', correction);
  assert.match(download.headers.get('content-type'), /text\/vtt/u);
  const vtt = await download.text();
  assert.match(vtt, /00:00:00.250 --> 00:00:01.250\nTaxi &amp; &lt;keys&gt;\./u);
  const preview = await post(save, correction);
  const target = preview.slice(0, -8);
  assert.equal((await send(preview + '/captions', undefined, false)).status, 401);
  assert.equal(await (await send(preview + '/captions')).text(), vtt);
  assert.equal(store.projectDetails(project).revisions[0].mission_id, id);
  assert.deepEqual(await readdir(storageDirectory), [render.preview.id]);
  assert.equal((await send(save, correction)).status, 409);
  assert.deepEqual(await readdir(storageDirectory), [render.preview.id]);
  assert.equal((await send(target + '/publish', {})).status, 409);
  await post(target + '/review', { decision: 'accepted', reviewer: 'Fixture', evidence: 'Checked the mix and captions.' });
  const listing = await (await send(target + '/listing-preview')).text();
  const listingReviewKey = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(listing)[1];
  await post(target + '/publish', { listingReviewKey, packageSelection: 'yes' });
  const watch = '/releases/' + store.projectDetails(project).listing.release_id + '/watch';
  assert.equal(await (await send(watch + '/captions', undefined, false)).text(), vtt);
  const changed = await post(save, { ...correction, revision: 'Correction', 'line-1': 'Another take.' });
  assert.match(await (await send(changed + '/captions')).text(), /Another take/u);
  assert.equal(await (await send(watch + '/captions', undefined, false)).text(), vtt);
  assert.equal((await readdir(storageDirectory)).length, 2);
  assert.equal(store.content.renders(project, cutId).length, 1);
  assert.equal(store.content.details(project, cutId).captions, null);
  assert.equal(store.content.details(project, cutId).clips[0].start_ms, 2000);

  // Caption corrections own a new media ID but still point to the first
  // render through the transcription mission. Its live timeline has moved.
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(store.content.comparisonPreview(project, revision.id).render.id, render.id);
  const next = changed.slice(0, -8);
  await post(next + '/review', { decision: 'accepted', reviewer: 'Fixture', evidence: 'Checked revised captions.' });
  const key = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(await (await send(next + '/listing-preview')).text())[1];
  await post(next + '/publish', { listingReviewKey: key, packageSelection: 'yes',
    expectedReleaseId: store.projectDetails(project).listing.release_id });
  const released = store.projectDetails(project).listing.release_id;
  const atStart = store.addFeedback(released, { note: 'Listen to the opening.', positionMs: '0' });
  const finding = store.workbench.addFeedbackFinding(project, atStart, { title: 'Opening', observed: 'First frame', expected: 'Hear the first line.' });
  assert.equal(store.workbench.finding(project, finding).frame_ms, 0);
  const copy = store.content.copyForFeedback(project, finding);
  const copied = store.content.details(project, copy);
  assert.ok(copied.captions.cues.some(cue => cue.text === 'Another take.'));
  assert.equal(copied.clips[0].start_ms, clip.start_ms);
  assert.throws(() => store.addFeedback(released, { note: 'Invalid', positionMs: '99999' }), /within this video/u);

  if (chromiumPath) await checkPhone({ cookie, origin, mission, watch });
  store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const automatic = await post(path, { ...request, scopeId: store.missions.scope(project).id, requestId: randomUUID() });
  assert.equal(details(automatic).state, 'ready');
  const file = join(storageDirectory, render.preview.id);
  const before = await readFile(file);
  try {
    await writeFile(file, Buffer.alloc(before.length));
    assert.equal((await send(save, { ...correction, revision: 'Damaged' })).status, 409);
    assert.ok(await worker.tick());
    await runner.stop();
    at += 4000;
    assert.ok(await worker.tick());
    assert.equal(details(automatic).tasks[0].run_state, 'failed');
    assert.equal(heard, 1);
    assert.deepEqual(await readdir(scratchRoot), []);
  } finally { await writeFile(file, before); }
});

async function checkPhone({ cookie, origin, mission, watch }) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
  try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    phone.on('pageerror', error => errors.push(error.message));
    phone.setDefaultTimeout(10000);
    await phone.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await phone.goto(origin + mission);
    await phone.getByRole('link', { name: 'Review dialogue' }).tap();
    const video = phone.locator('video');
    await phone.waitForFunction(() => document.querySelector('video')?.textTracks[0]?.cues?.length >= 2);
    await video.evaluate(v => { v.muted = true; });
    assert.equal(await phone.evaluate(() => document.body.scrollWidth), 390);
    const caption = i => phone.getByLabel('Caption ' + i, { exact: true });
    await caption(1).fill('A <second> chance.');
    await phone.getByRole('button', { name: 'Play 1', exact: true }).tap();
    await phone.waitForFunction(() => document.querySelector('video').textTracks[0].activeCues.length > 0);
    assert.match(await video.evaluate(v => v.textTracks[0].activeCues[0].text), /&lt;second&gt;/u);
    await phone.waitForFunction(() => document.querySelector('video').paused);
    await phone.getByRole('button', { name: 'Add line after 1', exact: true }).tap();
    await caption(2).fill('New line.');
    await phone.locator('[name=start-2]').fill('0.1');
    await phone.getByText('Download edited WebVTT').tap();
    assert.match(await phone.locator('.transcript-player [role=status]').textContent(), /Check line 2/u);
    await phone.locator('[name=start-2]').fill(await phone.locator('[name=end-1]').inputValue());
    const downloading = phone.waitForEvent('download');
    await phone.getByText('Download edited WebVTT').tap();
    const file = await downloading;
    assert.equal(file.suggestedFilename(), 'dialogue.vtt');
    const written = await readFile(await file.path(), 'utf8');
    assert.match(written, /New line\./u);
    await phone.getByText('Save private revision').tap();
    await phone.waitForURL('**/revisions/*/preview');
    await phone.waitForFunction(() => document.querySelector('video')?.textTracks[0]?.cues?.length >= 3);
    assert.equal(await video.evaluate(v => v.textTracks[0].cues[1].text), 'New line.');
    await phone.context().clearCookies();
    await phone.goto(origin + watch);
    await phone.waitForFunction(() => document.querySelector('video')?.textTracks[0]?.cues?.length === 1);
    assert.match(await video.evaluate(v => v.textTracks[0].cues[0].text), /Taxi &amp; &lt;keys&gt;/u);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
