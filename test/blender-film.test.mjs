import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { filmBatches, filmDimensions, renderBlenderFilm } from '../src/blender-film.mjs';
import { blenderSpecialist } from '../src/blender-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const execute = promisify(execFile);
const run = (file, args, timeout, cwd) => execute(file, args, { timeout, cwd, windowsHide: true });
const fingerprint = 'f'.repeat(64);

test('film chunks never straddle a cut or allow arbitrary preview extensions', () => {
  for (const quality of ['study', 'hd', 'full']) {
    const shot = { film: { starts: [1, 241, 361], quality, fingerprint }, format: 'portrait',
      timelineCameras: true, startFrame: 1, endFrame: 600 };
    const batches = filmBatches(shot);
    assert.equal(batches.reduce((n, b) => n + b.endFrame - b.startFrame + 1, 0), 600);
    assert.deepEqual([1,2,3].map(i => batches.find(b => b.shot === i).startFrame), shot.film.starts);
    assert.ok(batches.every(b => b.endFrame - b.startFrame < 72));
    for (const changed of [{ startFrame: 2 }, { endFrame: 720 }, { storyboard: {} }, { camera: 'Custom' },
      { timelineCameras: false }, { film: { ...shot.film, starts: [1, 221, 361] } }]) {
      assert.throws(() => filmBatches({ ...shot, ...changed }));
    }
  }
  assert.deepEqual(filmDimensions('full', 'portrait'), [1080,1920]);
  assert.deepEqual(filmDimensions('study', 'square'), [480,480]);
  assert.deepEqual(filmDimensions('hd', 'landscape'), [1280,720]);
});

async function fixture(t, { expireAt } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-film-')));
  const scratchRoot = join(root, 'renders');
  await mkdir(scratchRoot);
  const store = openStudio(':memory:');
  const libraryFiles = createLibraryFiles({ sourceDirectory: root, storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review') });
  const jobs = store.blenderJobs;
  const checkpoints = [], requests = [];
  const blender = { ready: async () => true, ...createLocalWorker({ jobs, perform: async job => {
    const scratch = await mkdtemp(join(scratchRoot, 'worker-'));
    // Only the camera images are synthetic. Request validation, checkpoints, encoding,
    // audio, approval, persistence and re-entry use the production implementations.
    async function render(spec) {
      const { startFrame, endFrame, width, height } = spec;
      const index = spec.film.starts.filter(f => f <= startFrame).length;
      requests.push(startFrame);
      await run(ffmpeg, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi',
        '-i', `color=c=${['red','blue','green'][index - 1]}:s=${width}x${height}:r=24`,
        '-frames:v', String(endFrame - startFrame + 1), '-start_number', String(startFrame), '-threads', '1', 'frame-%04d.png'], 30000, scratch);
      await writeFile(join(scratch, 'shot.json'), JSON.stringify({ version: 'test', fps: 24,
        cuts: [{ frame: startFrame, camera: 'Camera ' + index }] }));
    }
    try {
      return await renderBlenderFilm({ job, jobs: { checkpoint(...args) {
        const completed = args[2].filmWork.completed;
        if (completed) checkpoints.push(completed);
        const saved = jobs.checkpoint(...args);
        if (saved && expireAt && completed === expireAt) {
          expireAt = 0;
          assert.equal(jobs.status(job.id, Date.now() + 130000).status, 'queued');
          return false;
        }
        return saved;
      } }, scratchRoot, scratch, run, render, ffmpeg, probe, libraryFiles, reviewMedia });
    } finally { await rm(scratch, { recursive: true, force: true }); }
  } }) };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, blender });
  const key = randomUUID();
  const server = createStudioServer({ store, accessKey: key, libraryFiles, reviewMedia, runner });
  t.after(async () => {
    await runner.stop();
    server.closeAllConnections();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4 });
  });
  const project = title => store.createProject({ title, creator: 'Studio', media: 'film', description: 'Three cuts.' });
  const id = project('Production'), other = project('Private');
  const revision = store.addRevision(id, { label: 'Crew world', destination: 'external', url: 'https://example.test/film', notes: 'Test sequence.' });
  const scene = store.library.pinCameraSequence(id, revision, { fingerprint, frame: 'tall', cuts: [1,121,241],
    frames: 360, version: 'test', credit: 'Scenery' }, { id: randomUUID(), filename: 'city.blend', kind: 'model',
    size: 42, sha256: 'b'.repeat(64), preview: null });
  const allow = (mode = 'mission') => {
    store.missions.saveScope(id, { workspace: root, mode, agentIds: [blenderSpecialist.id], actions: ['render'] });
    return store.missions.scope(id).id;
  };
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signedIn = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Cookie: signedIn ? cookie : '', Origin: origin }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, (await response.text()).slice(-380));
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const base = '/studio/projects/' + id;
  const shots = base + '/content/shots';
  const fields = { renderFilm: 'yes', versionId: scene.versionId, quality: 'study', title: 'Into the bay',
    scopeId: allow(), requestId: randomUUID() };
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  return { id, other, base, fields, shots, send, post, store, allow, worker, runner, libraryFiles, root,
    scratchRoot, checkpoints, requests, origin, cookie };
}

test('only the pinned sequence can select a full-film range, with fixed approval and idempotent YOLO', async t => {
  const { id, other, store, shots, fields, send, post, allow, worker } = await fixture(t);
  assert.equal((await send(shots, fields, false)).status, 401);
  assert.equal((await send(shots.replace(id, other), fields)).status, 409);
  assert.equal((await send(shots, { ...fields, scoreId: randomUUID() })).status, 409);
  assert.equal((await send(shots, { ...fields, quality: 'arbitrary' })).status, 400);
  assert.equal((await send(shots, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(shots, { ...fields, renderFilm: '', startFrame: '1', endFrame: '360', format: 'portrait' })).status, 400);
  const path = await post(shots, { ...fields, startFrame: '55', endFrame: '9999', format: 'landscape', camera: 'Bad' });
  assert.equal(await post(shots, fields), path);
  assert.equal((await send(shots, { ...fields, quality: 'full' })).status, 409);
  const details = store.missions.details(id, path.split('/').at(-1));
  const { blenderShot } = JSON.parse(details.tasks[0].input);
  assert.equal(details.state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.deepEqual([blenderShot.startFrame, blenderShot.endFrame, blenderShot.format, blenderShot.camera], [1,360,'portrait','']);
  const next = { ...fields, scopeId: allow('yolo'), requestId: randomUUID() };
  const updated = store.missions.details(id, path.split('/').at(-1));
  assert.equal((await send(path + '/authorize', { mode: 'yolo', reviewed: updated.reviewKey })).status, 409);
  const automatic = await post(shots, next);
  assert.equal(await post(shots, next), automatic);
  assert.equal(store.missions.details(id, automatic.split('/').at(-1)).state, 'ready');
  store.library.unpin(id, fields.versionId);
  assert.equal((await send(shots, next)).status, 409);
  await worker.tick();
  assert.equal(store.missions.details(id, automatic.split('/').at(-1)).tasks[0].run_state, 'failed');
});

test('a replacement lease reuses verified frames, rerenders a damaged batch and clears its cache',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 60000 }, async t => {
    const { id, store, shots, fields, post, worker, runner, scratchRoot, requests } = await fixture(t, { expireAt: 120 });
    const path = await post(shots, fields);
    const details = () => store.missions.details(id, path.split('/').at(-1));
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await worker.tick();
    await runner.stop();
    assert.deepEqual(requests, [1,73]);
    const [first, second] = (await readdir(scratchRoot)).sort();
    assert.ok(first.endsWith('-0.mp4') && second.endsWith('-1.mp4'));
    await writeFile(join(scratchRoot, first), 'Damaged');
    assert.equal(details().tasks[0].film_frames, 120);
    await worker.tick();
    await runner.stop();
    await worker.tick();
    assert.equal(details().complete, true, details().tasks[0].answer);
    assert.deepEqual(requests, [1,73,1,121,193,241,313]);
    assert.deepEqual(await readdir(scratchRoot), []);
  });

test('a scored portrait film survives all batch boundaries and opens a private trailer draft',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 120000 }, async t => {
    const { id, base, store, shots, fields, send, post, worker, runner, root, scratchRoot,
      checkpoints, requests, libraryFiles, origin, cookie } = await fixture(t);
    await run(ffmpeg, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=18', 'music.wav'], 30000, root);
    const score = await libraryFiles.attach('music.wav', file => store.library.save(null, { title: 'Lights', label: 'Take 2', credit: 'Composer' }, file));
    store.library.pin(id, score.assetId, score.versionId);
    Object.assign(fields, { scoreId: score.versionId, offset: '2.125', level: '85' });
    assert.equal((await send(shots, { ...fields, level: '101' })).status, 400);
    const path = await post(shots, fields);
    assert.equal(await post(shots, fields), path);
    const details = () => store.missions.details(id, path.split('/').at(-1));
    const progress = path + '?filmProgress=' + details().tasks[0].id;
    assert.equal((await send(path + '?filmProgress=' + randomUUID())).status, 404);
    assert.match(await (await send(path)).text(), /2.125 s, 85%/u);
    store.library.unpin(id, score.versionId);
    assert.equal((await send(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey })).status, 409);
    store.library.pin(id, score.assetId, score.versionId);
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await worker.tick();
    const html = await (await send(path)).text();
    assert.ok(html.includes('data-film-progress="' + progress + '"'));
    if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + shots + '?sequence=' + fields.versionId);
        await page.getByText('Render the full film', { exact: false }).first().tap();
        assert.equal(await page.getByLabel('Picture quality').inputValue(), 'study');
        await page.getByRole('combobox', { name: 'Score', exact: true }).selectOption(score.versionId, { timeout: 5000 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        await page.goto(origin + path);
        await page.locator('[data-film-progress] [role=status]').filter({ hasText: /verified ·/u }).waitFor();
      } finally { await browser.close(); }
    }
    await runner.stop();
    await worker.tick();
    assert.equal(details().complete, true, details().tasks[0].answer);
    assert.deepEqual(await (await send(progress)).json(), { state: 'completed', total: 360, completed: 360 });
    assert.deepEqual(requests, [1,73,121,193,241,313]);
    assert.deepEqual([...new Set(checkpoints)], [72,120,192,240,312,360]);
    assert.deepEqual(await readdir(scratchRoot), []);
    const [render] = store.content.blenderRenders(id);
    assert.deepEqual(render.blender.cuts.map(c => c.frame), [1,121,241]);
    assert.equal(render.blender.film.score.version_id, score.versionId);
    const target = base + '/content/renders/' + render.id + '/library';
    assert.equal((await send(target, { next: 'trailer', sha256: 'stale' })).status, 409);
    const pin = { next: 'trailer', sha256: render.preview.sha256 };
    const trailer = await post(target, pin);
    assert.equal(await post(target, pin), trailer);
    assert.ok(trailer.startsWith(base + '/marketing/announcement?trailer='));
    assert.equal((await send(trailer)).status, 200);
    assert.equal(store.announcements.details(id).published, undefined);
    const { assetId, versionId } = store.library.savedRender(render.id, render.preview);
    assert.equal(store.library.version(assetId, versionId).credit, 'Scenery · Composer');
    const file = join(root, 'review', render.preview.id);
    const { stderr } = await execute(ffmpeg, ['-nostdin', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { windowsHide: true });
    assert.ok(Number(/mean_volume: ([-.\d]+)/u.exec(stderr)?.[1]) > -40);
  });
