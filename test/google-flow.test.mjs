import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createFlowIntake, createGenieIntake } from '../src/google-media-intake.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('imports Google Flow media and Project Genie playthroughs and uses exact pinned versions in a cut', { timeout: 70_000 }, async t => {
  const encoders = await run(executable, ['-encoders']).then(result => result.stdout).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (!encoders.includes('libx264') || !encoders.includes('mjpeg')) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The Flow test needs FFmpeg with H.264 and JPEG encoders.');
    return t.skip('The Flow test needs FFmpeg with H.264 and JPEG encoders.');
  }
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-flow-'));
  const database = join(root, 'studio.sqlite');
  const accessKey = 'flow-media-studio-test-access';
  const scratchRoot = join(root, 'flow-work');
  const libraryDirectory = join(root, 'library');
  const store = openStudio(database);
  const libraryFiles = createLibraryFiles({ storageDirectory: libraryDirectory });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review') });
  const flow = createFlowIntake({ scratchRoot, ffmpeg: executable });
  const genie = createGenieIntake({ scratchRoot, ffmpeg: executable });
  const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot: join(root, 'render-work'), libraryFiles, reviewMedia, executable, probe });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg: film });
  const server = createStudioServer({ store, accessKey, runner, flow, genie, libraryFiles, reviewMedia });
  let now = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const shotFile = join(root, 'flow-clip.mp4');
  const imageFile = join(root, 'flow-still.jpg');
  const soundFile = join(root, 'flow-audio.wav');
  const make = args => run(executable, ['-nostdin', '-v', 'error', ...args], { timeout: 15_000 });
  await Promise.all([
    make(['-f', 'lavfi', '-i', 'color=gold:s=160x120:r=24:d=1', '-an', '-c:v', 'libx264', '-threads', '1', '-movflags', '+faststart', shotFile]),
    make(['-f', 'lavfi', '-i', 'color=blue:s=160x120:r=1:d=1', '-frames:v', '1', '-c:v', 'mjpeg', '-threads', '1', imageFile]),
    make(['-f', 'lavfi', '-i', 'sine=f=410:r=44100:d=1', '-c:a', 'pcm_s16le', soundFile])
  ]);
  const [video, image, audio] = await Promise.all([shotFile, imageFile, soundFile].map(file => readFile(file)));
  const metadata = Buffer.from('{\n  "prompt": "A gold window <fixture>",\n  "aspect_ratio": "4:3"\n}\n', 'utf8');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, { anonymous = false, from = origin } = {}) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: from, Cookie: anonymous ? '' : cookie },
    body: fields instanceof FormData ? fields : fields && new URLSearchParams(fields)
  });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Window at low tide', media: 'film', creator: 'Studio', description: 'A short original scene.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const base = '/studio/projects/' + project;
  const flowPath = base + '/content/flow';
  const fixture = { title: 'Gold window', bytes: video, filename: 'flow-clip.mp4', metadata, sidecar: 'flow-clip_metadata.json' };
  const form = ({ title, bytes, filename, metadata, sidecar }) => {
    const parts = new FormData();
    parts.set('title', title);
    parts.set('media', new Blob([bytes]), filename);
    if (metadata) parts.set('metadata', new Blob([metadata]), sidecar);
    return parts;
  };
  assert.match(await (await send(base + '/content')).text(), /Google Flow media/u);
  assert.equal((await send(flowPath, form(fixture), { anonymous: true })).status, 401);
  assert.equal((await send(flowPath, form(fixture), { from: 'https://external.example' })).status, 403);
  assert.equal((await send(flowPath, {})).status, 415);
  assert.equal((await send(flowPath, form({ ...fixture, sidecar: 'other_metadata.json' }))).status, 400);
  assert.equal((await send(flowPath, form({ ...fixture, metadata: Buffer.from('[]') }))).status, 400);
  const oversized = await send(flowPath, form({ ...fixture, metadata: Buffer.alloc(256 * 1024 + 1) }));
  assert.equal(oversized.status, 413, await oversized.text());
  assert.equal((await send(flowPath, form({ ...fixture, bytes: image }))).status, 400);
  const repeatedPart = form(fixture);
  repeatedPart.append('media', new Blob([video]), fixture.filename);
  assert.equal((await send(flowPath, repeatedPart)).status, 400);
  const invalidRights = form(fixture);
  invalidRights.set('rights', 'x'.repeat(401));
  assert.equal((await send(flowPath, invalidRights)).status, 400);
  assert.deepEqual(await readdir(libraryDirectory), []);
  assert.equal(store.library.flowImports(project).length, 0);

  let imported;
  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + flowPath);
      await page.getByLabel('Asset title').fill(fixture.title);
      await page.getByLabel('Flow media', { exact: true }).setInputFiles(shotFile);
      await page.getByLabel('Takeout metadata (optional)').setInputFiles({ name: fixture.sidecar, mimeType: 'application/json', buffer: metadata });
      await page.getByRole('button', { name: 'Import and pin' }).click();
      await page.getByRole('link', { name: 'Gold window' }).waitFor();
      imported = page.url().slice(origin.length);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('link', { name: 'Gold window' }).click();
      await page.getByRole('link', { name: 'View paired metadata' }).waitFor();
      assert.equal(await page.locator('video').evaluate(async player => { player.muted = true; await player.play(); return player.videoWidth; }), 160);
    } finally {
      await browser.close();
    }
  } else {
    imported = await post(flowPath, form(fixture));
  }
  assert.equal(await post(flowPath, form(fixture)), imported);
  const [shot] = store.library.flowImports(project);
  const mediaPath = '/studio/library/assets/' + shot.asset_id + '/versions/' + shot.id + '/download';
  const metadataPath = '/studio/library/assets/' + shot.metadata_asset + '/versions/' + shot.metadata_version + '/download';
  assert.equal((await send(mediaPath, undefined, { anonymous: true })).status, 401);
  assert.equal((await send(metadataPath, undefined, { anonymous: true })).status, 401);
  assert.deepEqual(Buffer.from(await (await send(mediaPath)).arrayBuffer()), video);
  assert.deepEqual(Buffer.from(await (await send(metadataPath)).arrayBuffer()), metadata);
  assert.doesNotMatch(await (await send(flowPath.replace(project, other))).text(), /Gold window/u);
  assert.equal((await readdir(libraryDirectory)).length, 2);
  await post(flowPath, form({ title: 'Window still', bytes: image, filename: 'flow-still.jpg' }));
  await post(flowPath, form({ title: 'Window tone', bytes: audio, filename: 'flow-audio.wav' }));
  const [tone, still] = store.library.flowImports(project);
  assert.equal(tone.preview, 'audio/wav');
  assert.equal(still.preview, 'image/jpeg');
  const reopened = openStudio(database);
  try {
    assert.deepEqual(reopened.library.flowImports(project).map(item => item.sha256), [audio, image, video].map(hash));
    assert.equal(reopened.library.projectAssets(project).length, 4);
  } finally {
    reopened.close();
  }

  const geniePath = base + '/content/project-genie';
  const game = store.createProject({ ...projectFields, media: 'game' });
  const experience = 'https://labs.google/fx/projectgenie?experience=gamebrain-fixture';
  const genieForm = ({ source = experience, playthrough = video, name = 'Exploration.mp4' } = {}) => {
    const upload = form({ title: 'Gold window exploration', bytes: playthrough, filename: name });
    upload.set('source', source);
    upload.set('credit', 'Example creator');
    return upload;
  };
  assert.match(await (await send(`/studio/projects/${game}/game-design`)).text(), /Project Genie playthroughs/u);
  assert.equal((await send(geniePath, genieForm(), { anonymous: true })).status, 401);
  assert.equal((await send(geniePath, genieForm(), { from: 'https://external.example' })).status, 403);
  assert.equal((await send(geniePath, genieForm({ source: 'http://labs.google/fx/projectgenie' }))).status, 400);
  assert.equal((await send(geniePath, genieForm({ name: 'Audio.wav', playthrough: audio }))).status, 400);
  assert.equal((await send(geniePath, genieForm({ playthrough: image }))).status, 400);
  assert.equal(store.library.geniePlaythroughs(project).length, 0);
  assert.equal((await readdir(libraryDirectory)).length, 4);
  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + base + '/content');
      await page.getByRole('link', { name: 'Project Genie playthroughs' }).click();
      await page.getByLabel('Playthrough title').fill('Gold window exploration');
      await page.getByLabel('Playthrough video').setInputFiles({ name: 'Exploration.mp4', mimeType: 'video/mp4', buffer: video });
      await page.getByLabel('Experience share link (optional)').fill(experience);
      await page.getByLabel('Credit (optional)').fill('Example creator');
      const [saved] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' && response.url() === origin + geniePath),
        page.getByRole('button', { name: 'Import and pin playthrough' }).click()
      ]);
      assert.equal(saved.status(), 303, saved.status() === 303 ? '' : await saved.text());
      assert.equal(await page.getByRole('link', { name: 'Open Experience ↗' }).getAttribute('href'), experience);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('link', { name: 'Gold window exploration' }).click();
      await page.getByText('Google Project Genie', { exact: true }).waitFor();
      assert.equal(await page.locator('video').evaluate(async player => { player.muted = true; await player.play(); return player.videoWidth; }), 160);
    } finally { await browser.close(); }
  } else {
    await post(geniePath, genieForm());
  }
  const [playthrough] = store.library.geniePlaythroughs(project);
  assert.deepEqual([playthrough.source, playthrough.sha256, playthrough.tool], [experience, hash(video), 'Google Project Genie']);
  const genieDownload = `/studio/library/assets/${playthrough.asset_id}/versions/${playthrough.id}/download`;
  assert.equal((await send(genieDownload, undefined, { anonymous: true })).status, 401);
  assert.deepEqual(Buffer.from(await (await send(genieDownload)).arrayBuffer()), video);
  assert.equal(await post(geniePath, genieForm()), geniePath + '#genie-' + playthrough.id);
  assert.equal((await readdir(libraryDirectory)).length, 5);
  assert.doesNotMatch(await (await send(geniePath.replace(project, other))).text(), /Gold window exploration/u);
  assert.equal(store.library.flowImports(project).length, 3);
  if (encoders.includes('libvpx-vp9')) {
    const webm = join(root, 'Exploration.webm');
    await make(['-f', 'lavfi', '-i', 'color=green:s=160x120:r=24:d=1', '-an', '-c:v', 'libvpx-vp9', '-threads', '1', webm]);
    const webmBytes = await readFile(webm);
    await post(geniePath, genieForm({ source: '', playthrough: webmBytes, name: 'Exploration.webm' }));
    const [latest] = store.library.geniePlaythroughs(project);
    assert.deepEqual([latest.preview, latest.sha256, latest.source], ['video/webm', hash(webmBytes), '']);
  }

  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  const cut = await post(base + '/content/cuts', { title: 'Gold window cut', format: 'landscape' });
  await post(cut + '/clips', { versionId: shot.id, start: '0', end: '0.8' });
  await post(cut + '/clips', { versionId: playthrough.id, start: '0', end: '0.7' });
  await post(cut + '/audio-cues', { versionId: tone.id, kind: 'effect', at: '0', start: '0', end: '0.65', level: '70',
    fadeIn: '0', fadeOut: '0' });
  const mission = await post(cut + '/render', {});
  const missionId = mission.split('/').at(-1);
  const renderInput = JSON.parse(store.missions.details(project, missionId).tasks[0].input);
  assert.deepEqual(renderInput.clips.map(clip => clip.version_id), [shot.id, playthrough.id]);
  await post(mission + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, missionId).reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  now += 4000;
  assert.equal(await worker.tick(), true);
  const result = store.missions.details(project, missionId).tasks[0];
  assert.equal(result.run_state, 'completed', result.answer);
  const [render] = store.content.renders(project);
  assert.equal(render.clipCount, 2);
  assert.deepEqual(render.audioCues.map(cue => [cue.version_id, cue.sha256]), [[tone.id, hash(audio)]]);
  assert.equal((await send(base + '/content/renders/' + render.id + '/preview')).status, 200);
  assert.deepEqual(await readdir(scratchRoot), []);
});
