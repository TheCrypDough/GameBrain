import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { createGameplayIntake } from '../src/gameplay-footage.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { buildGodotDesktopRelease } from '../src/godot-release.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const execute = promisify(execFile);
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
const godotWindow = process.env.GAMEBRAIN_TEST_GODOT_WINDOW;
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const ffmpeg = (args, options) => execute(executable, ['-hide_banner', '-v', 'error', ...args],
  { timeout: 15000, windowsHide: true, ...options });

test('gameplay footage is checked, pinned to its source revision and reusable as footage', async t => {
  const encoding = await execute(executable, ['-encoders']).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!encoding || !/\blibx264\b/u.test(encoding.stdout)) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('Gameplay check requires FFmpeg with libx264.');
    return t.skip('Gameplay footage needs FFmpeg with libx264.');
  }
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-footage-'));
  const scratchRoot = join(root, 'scratch');
  const libraryDirectory = join(root, 'library');
  await mkdir(libraryDirectory);
  const libraryFiles = createLibraryFiles({ storageDirectory: libraryDirectory });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const gameplay = createGameplayIntake({ scratchRoot, libraryFiles });
  const store = openStudio(join(root, 'studio.sqlite'));
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review-media') });
  const ffmpegWorker = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, ffmpeg: ffmpegWorker });
  const accessKey = 'studio-gameplay-fixture-access';
  const server = createStudioServer({ store, libraryFiles, gameplay, webBuilds, runner, reviewMedia, accessKey }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  const origin = 'http://127.0.0.1:' + server.address().port;
  const login = await fetch(origin + '/studio/sign-in', { method: 'POST', headers: { Origin: origin },
    body: new URLSearchParams({ key: accessKey }), redirect: 'manual' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const send = (path, body, type = 'video/mp4', { from = origin, auth = cookie } = {}) => fetch(origin + path, {
    headers: { Origin: from, Cookie: auth, ...(body && { 'Content-Type': type }) },
    redirect: 'manual', ...(body && { method: 'POST', body })
  });
  const fields = { title: 'Capture Relay', creator: 'GameBrain', media: 'game', description: 'Record the relay change.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const native = store.addRevision(project, { label: 'Native release 0.1', destination: 'external',
    url: 'https://example.test/native-relay', notes: 'Record the external player.' });
  const nativePage = '/studio/projects/' + project + '/revisions/' + native + '/gameplay';
  const wrongPage = '/studio/projects/' + other + '/revisions/' + native + '/gameplay';
  const original = join(root, 'original.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'color=blue:s=320x180:r=30:d=1', '-f', 'lavfi', '-i', 'sine=d=1',
    '-c:v', 'libx264', '-threads', '1', '-c:a', 'aac', original]);
  const bytes = await readFile(original);
  assert.equal((await send(nativePage, bytes, 'video/mp4', { auth: '' })).status, 401);
  assert.equal((await send(nativePage, bytes, 'video/mp4', { from: 'https://elsewhere.invalid' })).status, 403);
  assert.equal((await send(wrongPage, bytes)).status, 404);
  assert.equal((await send(nativePage, bytes, 'application/octet-stream')).status, 415);
  assert.equal((await send(nativePage, Buffer.from('Broken video'))).status, 400);
  const long = join(root, 'long.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'color=green:s=32x32:r=2:d=32', '-c:v', 'libx264', '-threads', '1', long]);
  assert.equal((await send(nativePage, await readFile(long))).status, 400);
  assert.deepEqual(store.library.gameplayFootage(project, native), []);
  assert.deepEqual(await readdir(libraryDirectory), []);
  assert.deepEqual(await readdir(scratchRoot), []);

  let savedUrl;
  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.addInitScript(() => {
        navigator.mediaDevices.getDisplayMedia = async options => {
          const stream = document.createElement('canvas').captureStream(2);
          const [track] = stream.getVideoTracks();
          track.getSettings = () => ({ displaySurface: 'monitor' });
          window.captureAttempt = { options, track };
          return stream;
        };
      });
      await page.goto(origin + nativePage);
      await page.getByRole('button', { name: 'Record game window' }).click();
      await page.getByText('Choose a game window in a browser that supports window capture.', { exact: false }).waitFor();
      assert.deepEqual(await page.evaluate(() => {
        const { options, track } = window.captureAttempt;
        return [options.video.displaySurface, options.monitorTypeSurfaces, options.audio, track.readyState];
      }), ['window', 'exclude', false, 'ended']);
      assert.equal(await page.getByRole('button', { name: 'Save to Library' }).isEnabled(), false);
      await page.getByLabel('Upload a clip').setInputFiles({ name: 'mobile.mp4', mimeType: 'video/mp4', buffer: bytes });
      await page.locator('video').evaluate(video => video.play());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Save to Library' }).click();
      await page.waitForURL(url => url.pathname.startsWith('/studio/library/assets/'));
      savedUrl = page.url().slice(origin.length);
      await page.getByRole('link', { name: 'Source revision · Native release 0.1' }).waitFor();
    } finally { await browser.close(); }
  } else {
    const result = await send(nativePage, bytes);
    assert.equal(result.status, 201);
    savedUrl = (await result.json()).url;
  }
  const replay = await send(nativePage, bytes);
  assert.equal(replay.status, 201);
  assert.equal((await replay.json()).url, savedUrl);
  const [video] = store.library.gameplayFootage(project, native);
  assert.deepEqual(await readdir(libraryDirectory), [video.version_id]);
  const normalized = await inspectMedia(join(libraryDirectory, video.version_id));
  assert.deepEqual(normalized.streams.map(stream => stream.codec), ['h264', 'aac']);
  assert.equal(store.library.videoSource(project, video.version_id).asset_id, video.asset_id);
  assert.match(await (await send(nativePage)).text(), /Gameplay · Native release 0.1/u);
  assert.deepEqual(await readdir(scratchRoot), []);

  await t.test('records the private browser player through real Chromium tab capture', { skip: !chromiumPath }, async () => {
    const game = '<!doctype html><title>Relay</title><style>@keyframes light{to{opacity:.15}}' +
      '.light{width:20px;height:20px;background:white;animation:light .3s infinite alternate}</style>' +
      '<body style="margin:0;background:red"><div class="light"></div>' +
      '<button onclick="document.body.style.background=\'blue\';this.textContent=\'Online\'">Charge</button></body>';
    const browserRevision = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(game) }],
      build => store.addRevision(project, { label: 'Browser relay 0.1', destination: 'browser', notes: 'Record the player.' }, null, null, build));
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true,
      args: ['--auto-select-tab-capture-source-by-title=Play Capture Relay'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
      page.setDefaultTimeout(12_000);
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + '/studio/projects/' + project + '/revisions/' + browserRevision + '/play');
      await page.bringToFront();
      await page.getByRole('button', { name: 'Record gameplay' }).click();
      await page.getByText('Recording the player.', { exact: false }).waitFor();
      await page.waitForTimeout(700);
      await page.frameLocator('.web-player').getByRole('button', { name: 'Charge' }).click();
      await page.frameLocator('.web-player').getByRole('button', { name: 'Online' }).waitFor();
      await page.waitForTimeout(700);
      await page.getByRole('button', { name: 'Stop recording' }).click();
      const [saved] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/gameplay')),
        page.getByRole('button', { name: 'Save to Library' }).click()
      ]);
      assert.equal(saved.status(), 201, saved.status() === 201 ? undefined : await saved.text());
      await page.waitForURL(url => url.pathname.startsWith('/studio/library/assets/'));
      await page.getByRole('link', { name: 'Source revision · Browser relay 0.1' }).waitFor();
      const [recorded] = store.library.gameplayFootage(project, browserRevision);
      const path = join(libraryDirectory, recorded.version_id);
      const footage = await inspectMedia(path);
      assert.equal(footage.streams.length, 1);
      assert.ok(footage.streams[0].height < 768, 'Expected just the cropped player height.');
      for (const [time, channel] of [['0.15', 0], [String(footage.durationSeconds - 0.15), 2]]) {
        const { stdout: pixels } = await ffmpeg(['-ss', time, '-i', path, '-vf', 'crop=2:2,format=rgb24', '-frames:v', '1',
          '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
        assert.ok(pixels[channel] > 190, 'Expected game pixels before and after the play action.');
      }
      if (await runner.comparisonVideoReady().catch(() => false)) {
        store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] });
        async function postForm(target, fields) {
          const result = await send(target, new URLSearchParams(fields), 'application/x-www-form-urlencoded');
          assert.equal(result.status, 303, await result.text());
          return result.headers.get('location');
        }
        const comparison = await postForm('/studio/projects/' + project + '/comparisons', { id: randomUUID(),
          baseline: native, candidate: browserRevision, criterion: 'Show both revisions of the relay.' });
        const draft = await postForm(comparison + '/render', { title: 'Relay comparison', format: 'portrait', audio: 'mute',
          baselineSource: video.version_id, candidateSource: recorded.version_id, baselineStart: '0', candidateStart: '0', duration: '0.7' });
        const missionId = draft.split('/').at(-1);
        await postForm(draft + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, missionId).reviewKey });
        let at = Date.now();
        const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
        assert.equal(await worker.tick(), true);
        await runner.stop();
        at += 4000;
        assert.equal(await worker.tick(), true);
        const mission = store.missions.details(project, missionId);
        assert.equal(mission.complete, true, mission.tasks[0].answer);
        const [render] = store.content.comparisonRenders(project, comparison.split('/').at(-1));
        assert.deepEqual(render.comparisonVideo.sources.map(source => source.asset.version_id), [video.version_id, recorded.version_id]);
      }
    } finally { await browser.close(); }
  });

  await t.test('records a running Godot desktop export as private revision footage', {
    skip: process.platform !== 'win32' || !godotWindow || !chromiumPath, timeout: 55_000
  }, async t => {
    const workspace = join(root, 'godot-window-project');
    const output = join(root, 'godot-window-build');
    const log = join(root, 'godot-window.log');
    const trigger = join(root, 'send-pulses');
    const title = 'Weather Signal Studio Check ' + randomUUID().slice(0, 8);
    await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    const projectFile = join(workspace, 'project.godot');
    const panel = join(workspace, 'station-panel.gd');
    await writeFile(projectFile, (await readFile(projectFile, 'utf8')).replace('config/name="Weather Signal"', `config/name="${title}"`));
    const source = (await readFile(panel, 'utf8'))
      .replace('\tadd_child(center)', '\tadd_child(center)\n\tadd_child(capture_indicator)\n\tcapture_indicator.position = Vector2(32, 64)\n\tcapture_indicator.size = Vector2(96, 64)\n\tcapture_indicator.color = Color.RED\n\tcapture_indicator.mouse_filter = Control.MOUSE_FILTER_IGNORE')
      .replace('\tpulse.name = "SendPulse"', '\tpulse.name = "SendPulse"\n\tcapture_pulse = pulse\n\tcapture_picker = frequency_picker')
      .replace('\tprint("Weather Signal station panel ready.")', '\tprint("Weather Signal station panel ready.")\n\tcapture_state("ready")');
    await writeFile(panel, source + `

var capture_indicator := ColorRect.new()
var capture_pulse: Button
var capture_picker: OptionButton
var capture_started := false

func capture_state(phase: String) -> void:
	var base := OS.get_environment("GAMEBRAIN_FIXTURE_PULSE")
	if not base.is_empty():
		FileAccess.open(base + "." + phase, FileAccess.WRITE).store_string(phase)

func _process(_delta: float) -> void:
	var trigger := OS.get_environment("GAMEBRAIN_FIXTURE_PULSE")
	if capture_started or trigger.is_empty() or not FileAccess.file_exists(trigger):
		return
	capture_started = true
	capture_picker.select(2)
	capture_picker.item_selected.emit(2)
	for step in range(3):
		for pressed in [true, false]:
			var click := InputEventMouseButton.new()
			click.button_index = MOUSE_BUTTON_LEFT
			click.position = capture_pulse.get_global_rect().get_center()
			click.pressed = pressed
			Input.parse_input_event(click)
			await get_tree().process_frame
	if station.signal_restored():
		capture_indicator.color = Color.GREEN
		capture_state("restored")
`);
    const manifest = await buildGodotDesktopRelease('windows', { directory: workspace, entry: 'smoke.gd', outputDirectory: output,
      readyMarker: 'Weather Signal station panel ready.', executable: godotWindow });
    const revision = store.addRevision(project, { label: 'Weather Signal desktop', destination: 'external',
      url: 'https://example.test/weather-signal', notes: 'Record the exact desktop export.' }, manifest);
    const route = `/studio/projects/${project}/revisions/${revision}/gameplay`;
    const player = spawn(join(output, manifest.executable), ['--windowed', '--resolution', '640x480', '--audio-driver', 'Dummy', '--log-file', log], {
      cwd: output, env: { ...process.env, APPDATA: root, LOCALAPPDATA: root, GAMEBRAIN_FIXTURE_PULSE: trigger }, stdio: 'ignore'
    });
    const closed = new Promise(resolve => player.once('close', resolve));
    t.after(async () => {
      if (player.exitCode === null && player.signalCode === null) player.kill();
      await closed;
    });
    await once(player, 'spawn');
    async function waitForPlayState(phase) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const state = await readFile(trigger + '.' + phase, 'utf8').catch(error => {
          if (error.code === 'ENOENT') return '';
          throw error;
        });
        if (state === phase) return;
        await delay(100);
      }
      assert.fail('The exported game did not reach ' + phase + '.');
    }
    await waitForPlayState('ready');

    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true,
      args: [`--auto-select-window-capture-source-by-title=${title}`] });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(10_000);
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + route);
      await page.getByRole('button', { name: 'Record game window' }).click();
      await page.getByText('Recording the game window.', { exact: false }).waitFor();
      await delay(700);
      await writeFile(trigger, 'play');
      await waitForPlayState('restored');
      await delay(700);
      await page.getByRole('button', { name: 'Stop recording' }).click();
      assert.deepEqual(store.library.gameplayFootage(project, revision), []);
      await page.getByRole('button', { name: 'Save to Library' }).click();
      await page.getByRole('link', { name: 'Source revision · Weather Signal desktop' }).waitFor();
      const [recorded] = store.library.gameplayFootage(project, revision);
      const media = join(libraryDirectory, recorded.version_id);
      const clip = await inspectMedia(media);
      assert.ok(clip.streams[0].width < 850, 'Capture should contain the game window.');
      for (const [time, channel] of [['0.15', 0], [String(clip.durationSeconds - 0.15), 1]]) {
        const { stdout: pixel } = await ffmpeg(['-ss', time, '-i', media, '-vf', 'crop=2:2:64:100,format=rgb24', '-frames:v', '1',
          '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
        assert.ok(pixel[channel] > 180 && pixel[1 - channel] < 80, 'Expected the rendered station state before and after the pulses.');
      }
    } finally { await browser.close(); }
  });
});
