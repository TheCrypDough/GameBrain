import assert from 'node:assert/strict';
import { exec, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { createEarshotRunner, soundSpecialist } from '../src/earshot-runner.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const earshot = process.env.GAMEBRAIN_TEST_EARSHOT;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const ffmpeg = process.env.GAMEBRAIN_TEST_FFMPEG === '1';
const run = promisify(execFile);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function sample() {
  const wave = Buffer.alloc(44 + 144000);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(2, 22);
  wave.writeUInt32LE(48000, 24);
  wave.writeUInt32LE(288000, 28);
  wave.writeUInt16LE(6, 32);
  wave.writeUInt16LE(24, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(wave.length - 44, 40);
  wave.writeIntLE(-4194304, 44 + 28800 + 3, 3);
  return wave;
}

function report(seed = 21) {
  return { sound: 'bell/shop', files: ['cue.wav'], why: ['bell'], not_in_sound: [], unknown: ['platform', 'private-tool-data'],
    summary: 'private-tool-data', takes: [{ id: 'bell/shop', seed, dur_s: 0.5, file: 'cue.wav', ignored: ['dur'],
      peak_dbfs: -30, peak_s: 0.28, checks: { ok: true } }] };
}

test('a cue accepts one literal request and measures the returned samples', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-earshot-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const scratchRoot = join(root, 'scratch');
  const storageDirectory = join(root, 'audio');
  const reviewMedia = createReviewMedia({ storageDirectory });
  const prompt = '--out unexpected.json & a platform bell';
  let payload = report(), wave = sample(), extra = false, receipt;
  const jobs = {
    enqueue: job => ({ ...job, status: 'queued' }),
    claim: id => ({ id, input: { soundCue: cue } }),
    finish: (_id, _token, value) => { receipt = value; }
  };
  let args, env;
  const runner = createEarshotRunner({ executable: process.execPath, scratchRoot, jobs, reviewMedia,
    async execute(_file, argv, options) {
      if (argv[0] === '--version') return { stdout: 'earshot 1.0.0\n' };
      args = argv;
      env = options.env;
      if (payload === null) throw new Error('private-tool-data');
      await writeFile(join(options.cwd, 'cue.wav'), wave);
      if (extra) await writeFile(join(options.cwd, 'second.wav'), wave);
      return { stdout: JSON.stringify(payload) };
    } });
  const input = { title: 'Signal', prompt, seed: '21', seconds: '1.25' };
  const cue = runner.draft(input);
  for (const field of [{ seconds: '-5' }, { seed: '1.2' }, { seconds: '11' }, { prompt: 'x\n--out' }, { prompt: ' ' }]) {
    assert.throws(() => runner.draft({ ...input, ...field }));
  }
  assert.throws(() => runner.validate({ ...cue, tool: 'wrong' }));
  assert.throws(() => createEarshotRunner({ executable: 'earshot' }), /absolute/u);
  async function render() {
    receipt = undefined;
    runner.queue({ requestId: 'd'.repeat(64), action: 'render', taskId: 'sound', workspace: root, input: { soundCue: cue } });
    await runner.stop();

    assert.deepEqual(await readdir(scratchRoot), []);
    return receipt;
  }
  const done = await render();
  assert.equal(done.status, 'completed', done.answer);
  assert.deepEqual(args, ['make', '-o', 'cue.wav', '--seed', '21', '--dur', '1.25', '--threads', '1', '--json', '--', prompt]);
  assert.equal(Object.keys(env).some(key => /GAMEBRAIN|TOKEN|KEY/u.test(key)), false);
  assert.deepEqual(done.data.missing, ['platform']);
  assert.equal(done.data.durationIgnored, true);
  assert.equal(done.data.durationSeconds, 0.5);
  assert.equal(done.data.peakDbfs, -6.02);
  assert.equal(done.data.peakSeconds, 0.1);
  assert.equal(done.data.audio.sha256, digest(wave));
  assert.doesNotMatch(JSON.stringify(done), /private-tool-data/u);

  async function reject() {
    const failure = await render();
    assert.equal(failure.status, 'failed');
    assert.doesNotMatch(failure.answer, /private-tool-data/u);
    assert.deepEqual(await readdir(storageDirectory), [done.data.audio.id]);
  }
  for (payload of [null, {}, report(99), { ...report(), files: ['../elsewhere.wav'] }]) await reject();
  payload = report();
  extra = true;
  await reject();
  extra = false;
  for (const change of [bytes => bytes.fill(0, 44), bytes => bytes.writeUInt32LE(44100, 24),
    bytes => bytes.writeUInt32LE(29, 40), bytes => bytes.writeUInt16LE(16, 34),
    bytes => bytes.writeIntLE(-8388608, 44, 3)]) {
    wave = sample();
    change(wave);
    await reject();
  }
  wave = sample();
  payload.takes[0].dur_s = 2.4;
  await reject();
  payload = report();
  for (const invalid of [null, 'dur', {}, [42]]) {
    payload.takes[0].ignored = invalid;
    await reject();
  }
  payload.sound = payload.takes[0].id = 'note/church_bell';
  delete payload.takes[0].ignored;
  payload.takes[0].dur_s = 1.25;
  await reject();
  payload.takes[0].dur_s = .5;
  const note = await render();
  assert.equal(note.status, 'completed', note.answer);
  assert.equal(note.data.durationIgnored, false);
  assert.equal(note.data.durationSeconds, .5);
  assert.equal(note.data.sound, 'note/church_bell');
});

for (const live of [false, true]) {
  test((live ? 'native Earshot' : 'local sound mission') + ' gives games and films a private, pinnable WAV',
    { skip: live && !earshot, timeout: 160000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'gamebrain-sound-room-'));
    const scratchRoot = join(root, 'work');
    const sourceDirectory = join(root, 'sources');
    const storageDirectory = join(root, 'review');
    const database = join(root, 'studio.sqlite');
    const store = openStudio(database);
    const reviewMedia = createReviewMedia({ storageDirectory });
    const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library'), sourceDirectory });
    let generated = 0;
    const sound = createEarshotRunner({ jobs: store.soundJobs, scratchRoot, reviewMedia,
      executable: live ? earshot : process.execPath,
      async execute(tool, argv, options) {
        if (argv[0] === 'make') generated++;
        if (live) return run(tool, argv, options);
        if (argv[0] === '--version') return { stdout: 'earshot 1.0.0' };
        const response = report(Number(argv[4]));
        if (generated > 1) response.why = [];
        await writeFile(join(options.cwd, 'cue.wav'), sample());
        return { stdout: JSON.stringify(response) };
      } });
    const film = ffmpeg ? createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia }) : undefined;
    const openBot = { listAgents: async () => [{ id: soundSpecialist.id, name: 'Unverified remote' }] };
    const play = chrome && process.env.GAMEBRAIN_TEST_VITE === '1' && live;
    const studioState = join(root, 'browser-snapshots');
    if (play) await mkdir(studioState);
    const webBuilds = play ? createWebBuilds({ storageDirectory: studioState }) : undefined;
    const browserBuild = play ? createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState,
      scratchRoot: join(root, 'browser-work'), webBuilds, libraryFiles, loadAsset: store.library.browserAsset }) : undefined;
    const runner = createProductionRunner({ openBot, sound, ffmpeg: film, browserBuild });
    const accessKey = 'gamebrain-sound-room-test-only';
    const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles, webBuilds });
    let now = Date.now();
    const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    let browser;
    t.after(async () => {
      await browser?.close();
      await runner.stop();
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    });
    await mkdir(sourceDirectory);
    assert.deepEqual((await runner.listAgents()).filter(agent => agent.id === soundSpecialist.id), [soundSpecialist]);
    assert.deepEqual((await createProductionRunner({ openBot }).listAgents()).filter(agent => agent.id === soundSpecialist.id), []);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    let cookie;
    const send = (path, fields, anonymous = false, options = {}) => fetch(origin + path, {
      method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie, ...options }
    });
    const post = async (path, fields) => {
      const response = await send(path, fields);
      assert.equal(response.status, 303, (await response.text()).slice(-550));
      return response.headers.get('location');
    };
    cookie = (await send('/studio/sign-in', { key: accessKey }, true)).headers.get('set-cookie').split(';')[0];
    const newProject = media => store.createProject({ title: 'Last Train', media, creator: 'Studio', description: 'A platform at closing time.' });
    const project = newProject('film');
    const game = newProject('game');
    const base = '/studio/projects/' + project;
    const pagePath = base + '/content/sounds';
    const gamePath = pagePath.replace(project, game);
    const scope = (id, mode) => store.missions.saveScope(id, { workspace: root, mode,
      agentIds: [soundSpecialist.id, ...(film ? [ffmpegSpecialist.id] : [])], actions: ['render'] });
    const input = { scopeId: '', requestId: randomUUID(), title: 'Last Train · platform bell',
      prompt: 'a small brass bell', seconds: '2.5', seed: '21' };
    assert.equal((await send(pagePath, input)).status, 409);
    assert.equal((await send(pagePath, input, true)).status, 401);
    input.scopeId = scope(project, 'mission');
    assert.equal((await send(pagePath, { ...input, scopeId: 'older-scope' })).status, 409);
    assert.equal((await send(pagePath, { ...input, script: '--spec file.json' })).status, 400);
    assert.match(await (await send(base + '/team/sound-effects-designer')).text(), /content\/sounds/u);
    const initial = await (await send(pagePath + '?example=bell')).text();
    assert.match(initial, /Review sound mission/u);
    assert.match(initial, /example=signal#brief/u);
    assert.match(initial, /example=answer#brief/u);
    const answer = await (await send(pagePath + '?example=answer')).text();
    assert.match(answer, /single deep bronze church bell in D/u);
    assert.match(answer, /name="seed"[^>]*value="127"/u);
    const distant = await (await send(pagePath + '?example=signal')).text();
    assert.match(distant, /one strong strike with a long hum/u);
    assert.match(distant, /name="seed"[^>]*value="72"/u);
    input.requestId = /name="requestId" value="([0-9a-f-]{36})"/u.exec(initial)[1];
    const mission = await post(pagePath, input);
    assert.equal(await post(pagePath, input), mission);
    assert.equal((await send(pagePath, { ...input, seed: '22' })).status, 409);
    const details = (path, id = project) => store.missions.details(id, path.split('/').at(-1));
    const pageText = await (await send(mission)).text();
    assert.match(pageText, /a small brass bell/u);
    assert.doesNotMatch(pageText, /providerCredits|Add specialist task|Remove task|private-tool-data/u);
    assert.equal(await worker.tick(), false);
    assert.equal(generated, 0);
    const authorize = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const finish = async (path, id) => {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      now += 4000;
      assert.equal(await worker.tick(), true);
      const task = details(path, id).tasks[0];
      assert.equal(task.run_state, 'completed', task.answer);
      return task;
    };
    await authorize(mission);
    const task = await finish(mission);
    assert.equal(generated, 1);
    const take = store.content.soundTake(project, task.delivery_id);
    assert.equal(take.sound, 'bell/shop');
    assert.equal(take.durationIgnored, true);
    assert.equal(take.audio.type, 'audio/wav');
    assert.equal(store.content.musicCues(project).length, 0);
    const cuePath = pagePath + '/' + take.id;
    const preview = cuePath + '/preview';
    assert.equal((await send(preview, undefined, true)).status, 401);
    assert.equal((await send(preview.replace(project, game))).status, 404);
    assert.equal((await send(gamePath + '?from=' + take.id)).status, 404);
    assert.equal((await send(gamePath + '/' + take.id + '/library', {})).status, 404);
    const partial = await send(preview, undefined, false, { Range: 'bytes=0-11' });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-type'), 'audio/wav');
    assert.equal(Buffer.from(await partial.arrayBuffer()).toString('ascii', 8, 12), 'WAVE');
    const bytes = Buffer.from(await (await send(preview)).arrayBuffer());
    assert.equal(digest(bytes), take.audio.sha256);
    assert.equal(take.durationSeconds, (bytes.length - 44) / 288000);
    assert.match(await (await send(pagePath + '?from=' + take.id)).text(), /value="22"/u);
    t.diagnostic(`${take.sound} · ${take.durationSeconds.toFixed(6)} s · peak ${take.peakDbfs} dBFS at ${take.peakSeconds.toFixed(3)} s · ${take.audio.sha256}`);
    let pinned;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      await page.goto(origin + mission);
      await page.getByRole('link', { name: 'Listen and pin to Library' }).click();
      const audio = page.locator('audio');
      const duration = await audio.evaluate(async player => {
        player.muted = true;
        await player.play();
        return player.duration;
      });
      assert.ok(Math.abs(duration - take.durationSeconds) < 0.005);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.getByRole('link', { name: 'Try another take' }).click();
      assert.equal(await page.getByRole('spinbutton', { name: 'Seed', exact: true }).inputValue(), '22');
      assert.equal(await page.getByLabel('What makes the sound?').inputValue(), input.prompt);
      await page.getByRole('button', { name: 'Pin WAV to Library' }).click();
      await page.getByText('Source sound mission').waitFor();
      pinned = page.url().slice(origin.length);
    } else {
      pinned = await post(cuePath + '/library', {});
    }
    assert.equal(await post(cuePath + '/library', {}), pinned);
    const [asset, versionId] = pinned.split('#version-');
    assert.deepEqual(Buffer.from(await (await send(asset + '/versions/' + versionId + '/download')).arrayBuffer()), bytes);
    assert.equal(store.library.projectAssets(project).length, 1);
    if (film) {
      await run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi',
        '-i', 'color=blue:s=160x120:r=24:d=1.2', '-c:v', 'libx264', '-threads', '1', '-an', join(sourceDirectory, 'film.mp4')]);
      const [clip, id] = (await post('/studio/library/assets', { title: 'Picture', label: 'Original', file: 'film.mp4' })).split('#version-');
      await post(clip + '/versions/' + id + '/pin', { projectId: project });
      const cut = await post(base + '/content/cuts', { title: 'Station', format: 'landscape' });
      await post(cut + '/clips', { versionId: id, start: '0', end: '1' });
      await post(cut + '/audio-cues', { versionId, kind: 'effect', at: '0.25', start: '0', end: '0.45',
        level: '75', fadeIn: '0', fadeOut: '0.05' });
      let render;
      if (chrome) {
        const page = browser.contexts()[0].pages()[0];
        await page.goto(origin + cut);
        const rate = page.getByLabel('Output frame rate');
        assert.equal(await rate.inputValue(), '30');
        await rate.selectOption('24');
        await page.getByRole('button', { name: 'Draft render mission', exact: true }).click();
        await page.getByText('24 frames at 24 fps', { exact: true }).waitFor();
        render = page.url().slice(origin.length);
      } else render = await post(cut + '/render', { frameRate: '24' });
      await authorize(render);
      await finish(render);
      const [mixed] = store.content.renders(project);
      assert.deepEqual([mixed.frameRate, mixed.frameCount], [24, 24]);
      assert.match(await (await send(cut)).text(), /value="24" selected[\s\S]*24 frames at 24 fps/u);
      const tracks = (await inspectMedia(join(storageDirectory, mixed.preview.id))).streams;
      assert.deepEqual(tracks.map(track => track.startSeconds), [0, 0]);
      assert.deepEqual([tracks[0].frameRate, tracks[0].frameCount], ['24/1', 24]);
      assert.deepEqual(mixed.audioCues.map(item => [item.kind, item.version_id, item.sha256]), [['effect', versionId, digest(bytes)]]);
      const decoded = await run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-nostdin', '-v', 'error', '-i',
        join(storageDirectory, mixed.preview.id), '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { encoding: 'buffer' });
      const audible = (from, to) => {
        for (let offset = from * 96; offset < to * 96; offset += 2) if (Math.abs(decoded.stdout.readInt16LE(offset)) > 100) return true;
        return false;
      };
      assert.equal(audible(0, 205), false);
      assert.equal(audible(245, 550), true);
      assert.equal(audible(760, 950), false);
      if (!live) {
        const second = await post(cut + '/render', { frameRate: '30' });
        await authorize(second);
        await finish(second);
        const [standard, first] = store.content.renders(project);
        assert.deepEqual([standard.frameRate, standard.frameCount], [30, 30]);
        assert.equal(first.preview.sha256, mixed.preview.sha256);
      }
    }
    const auto = scope(game, 'yolo');
    const retry = { ...input, title: 'Power restored', prompt: live ? 'a soft UI tap' : 'a platform bell', scopeId: auto, seed: '29' };
    const autoMission = await post(gamePath, retry);
    assert.equal(details(autoMission, game).state, 'ready');
    await finish(autoMission, game);
    assert.equal(await post(gamePath, retry), autoMission);
    assert.equal(await worker.tick(), false);
    assert.equal(generated, 2);
    const [second] = store.content.soundTakes(game);
    assert.equal(second.seed, 29);
    if (!live) {
      const takePage = await (await send(gamePath)).text();
      assert.match(takePage, /Closest guess/u);
      assert.match(takePage, /Unmatched words · platform/u);
      assert.doesNotMatch(takePage, /private-tool-data/u);
    }
    if (live) {
      const bronze = await post(gamePath, { ...retry, title: 'The water answers', requestId: randomUUID(),
        prompt: 'a single deep bronze church bell in D, dark and distant, one strike', seed: '127', seconds: '2.4' });
      const service = await finish(bronze, game);
      const note = store.content.soundTake(game, service.delivery_id);
      assert.equal(note.sound, 'note/church_bell');
      assert.equal(note.seed, 127);
      assert.equal(note.durationMs, 2400);
      assert.equal(note.durationIgnored, false);
      assert.ok(note.durationSeconds > 2.4);
      const downloaded = Buffer.from(await (await send(gamePath + '/' + note.id + '/preview')).arrayBuffer());
      assert.equal(note.durationSeconds, (downloaded.length - 44) / 288000);
      assert.equal(digest(downloaded), note.audio.sha256);
      assert.match(await (await send(gamePath)).text(), /requested 2\.4 s/u);
      t.diagnostic(note.sound + ' · ' + note.durationSeconds + ' s · ' + note.audio.sha256);
    }
    const original = await readFile(join(storageDirectory, second.audio.id));
    original[48] ^= 1;
    await writeFile(join(storageDirectory, second.audio.id), original);
    assert.equal((await send(gamePath + '/' + second.id + '/library', {})).status, 409);
    assert.equal(store.library.projectAssets(game).length, 0);
    if (play) {
      // Deliberately share the exact film take with this private game.
      await post(asset + '/versions/' + versionId + '/pin', { projectId: game });
      const workspace = join(root, 'weather-signal');
      await cp(new URL('../fixtures/three/weather-signal/', import.meta.url), workspace, {
        recursive: true, filter: path => !/(?:^|[/\\])(?:node_modules|dist)$/u.test(path)
      });
      await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 60000 });
      store.missions.saveScope(game, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
      const gameBase = '/studio/projects/' + game;
      const entry = gameBase + '/missions/browser-assets?asset=' + versionId;
      assert.ok((await (await send(asset)).text()).includes(entry));
      assert.match(await (await send(entry)).text(), /value="signal\.wav"/u);
      const build = await post(gameBase + '/missions/browser-assets', { 'asset-0': versionId, 'path-0': 'signal.wav' });
      await post(build + '/authorize', { mode: 'mission', reviewed: details(build, game).reviewKey });
      const packaged = await finish(build, game);
      await post(gameBase + '/revisions', { label: 'Bell on restore', destination: 'browser', notes: 'Shared film and game cue.',
        browserBuildId: packaged.delivery_id });
      const [revision] = store.projectDetails(game).revisions;
      const url = gameBase + '/revisions/' + revision.id + '/play';
      const framePath = /src="(\/screen-assets\/[^"/]+\/)"/u.exec(await (await send(url)).text())[1];
      assert.deepEqual(Buffer.from(await (await send(framePath + 'gamebrain-assets/signal.wav')).arrayBuffer()), bytes);
      const phone = await browser.contexts()[0].newPage();
      phone.setDefaultTimeout(12000);
      await phone.goto(origin + url);
      const screen = phone.frameLocator('iframe');
      const player = screen.locator('audio');
      await player.evaluate(el => {
        el.volume = 0;
        el.dataset.starts = '0';
        el.addEventListener('playing', () => { el.dataset.starts = String(Number(el.dataset.starts) + 1); });
      });
      const pulse = () => screen.locator('#pulse').tap();
      const reset = () => screen.locator('#reset').tap();
      const restore = async () => {
        await screen.locator('#frequency').selectOption('7');
        for (let i = 0; i < 3; i++) await pulse();
        await screen.getByText('Signal restored.', { exact: true }).waitFor();
      };
      await pulse();
      assert.equal(await player.getAttribute('data-starts'), '0');
      await restore();
      await screen.locator('audio[data-starts="1"]').waitFor({ state: 'attached' });
      await pulse();
      await reset();
      assert.equal(await player.evaluate(el => el.paused), true);
      const toggle = screen.getByRole('button', { name: /Restoration sound/u });
      await toggle.tap();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
      await restore();
      assert.equal(await player.getAttribute('data-starts'), '1');
      await toggle.tap();
      await reset();
      await restore();
      await screen.locator('audio[data-starts="2"]').waitFor({ state: 'attached' });
      assert.equal(store.catalog().length, 0);
      t.diagnostic('Three.js · same pinned WAV · two restores with sound, one muted · private build');
    }
    assert.deepEqual(await readdir(scratchRoot), []);
  });
}
