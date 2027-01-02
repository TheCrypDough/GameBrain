import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { androidWorkerTools } from '../src/godot-android.mjs';
import { draftGodotPackageCheck } from '../src/godot-package-check.mjs';
import { playerApplicationId } from '../src/player-android.mjs';
import { createDesktopStartupRunner, desktopStartupSpecialist } from '../src/desktop-startup.mjs';
import { withPlayerProject } from '../src/player-desktop.mjs';
import { storyGame } from '../src/story-game.mjs';
import { fly, newFlight } from '../src/environment/three/flight-course.mjs';
import { advanceLaunch, guideRescue, launchHull, rescueRun } from '../src/environment/three/launch-physics.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { frameCrop } from '../src/environment/three/shot-camera.mjs';
import { createGameplayIntake } from '../src/gameplay-footage.mjs';
import { createBlenderSequenceIntake, sequenceFrames } from '../src/blender-sequence.mjs';
import { blenderSpecialist, createBlenderRunner } from '../src/blender-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { unityEnvironmentVersion } from '../src/environment-unity.mjs';
import { unrealEnvironmentStable, unrealEnvironmentPreview } from '../src/environment-unreal.mjs';
import { clothDefaults, environmentWaves, stormDefaults, sampleEnvironment, sampleWater, sampleWind } from '../src/environment-sampler.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createAutomaticRevisionReview, createStudioServer } from '../src/studio-server.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createOllamaBackend, createOllamaRunner } from '../src/ollama-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { councilPacket, councilSpecialist, simulationReview } from '../src/review-council.mjs';
import { checkFlightRuntime, checkRescueRuntime, flightRuleSha256, rescueRuleSha256, simulatorSha256 } from '../src/flight-runtime.mjs';
import { seaInputs } from '../src/flight-source.mjs';
import { rehearseRescue } from '../src/rescue-rehearsal.mjs';
import { previousEditors } from '../src/engine-releases.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const engines = { unity: unityEnvironmentVersion, unreal: unrealEnvironmentStable, 'unreal-preview': unrealEnvironmentPreview };
const formats = ['godot', ...Object.keys(engines)];

async function projectFiles(response, activity = 'flight') {
  assert.equal(response.status, 200);
  assert.ok(response.headers.get('content-disposition').startsWith('attachment; filename="gamebrain-' + activity + '-'));
  assert.match(response.headers.get('content-disposition'), /\.zip"$/u);
  const archive = await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()));
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      assert.equal(files.has(entry.fileName), false);
      const chunks = [];
      for await (const part of await archive.openReadStreamPromise(entry)) chunks.push(part);
      files.set(entry.fileName, Buffer.concat(chunks));
    }
  } finally { archive.close(); }
  return files;
}

async function worldStudio(t, { record = false, textBackend, executable, desktop, playerWeb = false, android = null, title = 'Tide race' } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-portable-'));
  const storageDirectory = join(root, 'builds');
  const scratch = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'), { stateDirectory: root });
  const key = 'portable-world-private-test-key';
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const reviewMedia = executable && createReviewMedia({ storageDirectory: join(root, 'review') });
  const blender = executable && createBlenderRunner({ jobs: store.blenderJobs, scratchRoot: scratch, libraryFiles, reviewMedia, executable });
  const webBuilds = createWebBuilds({ storageDirectory });
  const playerGames = { store, webBuilds, libraryFiles };
  const godot = desktop && createGodotRunner({ jobs: store.godotJobs, outputRoot: join(root, 'godot-builds'), executable: desktop,
    desktopChecks: { studioState: root, scratchRoot: scratch }, playerGames, android,
    web: playerWeb && {studioState:root, scratchRoot:scratch, webBuilds} });
  const workbenchFiles = playerWeb ? createWorkbenchFiles(join(root, 'workbench')) : undefined;
  const browserQa = playerWeb ? createBrowserQaRunner({jobs:store.browserQaJobs, webBuilds, workbenchFiles,
    getRevision:store.revisionWebBuild, getCandidate:store.browserBuildJobs.candidate, executable:chrome}) : undefined;
  const runner = textBackend || desktop ? createProductionRunner({ openBot: { async listAgents() { return []; } }, blender, godot, browserQa,
    desktopStartup: desktop && createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: root }),
    localText: textBackend && createLocalTextRunner({ jobs: store.ollamaJobs, backend: textBackend }) }) : undefined;
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds,
    gameplay: record && createGameplayIntake({ libraryFiles, scratchRoot: join(root, 'footage') }),
    blenderSequence: executable && createBlenderSequenceIntake({ executable, scratchRoot: scratch, libraryFiles }),
    reviewMedia, libraryFiles, workbenchFiles, environmentScratchRoot: scratch });
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner?.stop();
    if (server.listening) await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4 });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (route, fields, owner = true) => fetch(origin + route, { redirect: 'manual',
    headers: { Cookie: owner ? cookie : '', Origin: origin }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const read = path => send(path, null, false);
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, (await response.text()).slice(-550));
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const fields = { title, creator: 'Studio', media: 'game', description: 'A port in the storm.' };
  const id = store.createProject(fields);
  const other = store.createProject({ ...fields, title: 'Other world' });
  const project = '/studio/projects/' + id;
  const path = project + '/content/environment';
  async function launch() {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    return browser;
  }
  return { path, project, id, other, root, storageDirectory, scratch, store, send, post, read, origin, cookie, launch, runner, playerGames };
}

async function crewFixture(t, model, executable) {
  const opening = { move: 'travel', subject: 'launch', weather: 'main', cue: 0, intent: 'Skim <the bay>.' };
  const turn = { ...opening, move: 'orbit', cue: 15, intent: 'Circle the buoy.' };
  const ending = { ...turn, move: 'track', subject: 'center', weather: 'alternate', cue: 30, intent: 'Leave the storm behind.' };
  const lens = { side: 'south', framing: 'medium', direction: 'clockwise' };
  const parts = [{ opening, turn, ending, note: 'Reveal the harbor.' },
    { opening: lens, turn: { ...lens, side: 'east' }, ending: lens, note: 'Keep the horizon clear.' },
    { opening: 'even', turn: 'ease', ending: 'even', rhythm: '5-5-5', note: 'Three steady cuts.' }];
  const direction = 'Open with travel over launch in main weather at 0 s. Orbit the center in main weather at 15 s. End with track on launch in alternate weather at 30 s. Rhythm 5-5-5.';
  const seen = [];
  let broken = false;
  const textBackend = model ? createOllamaBackend({ model }) : {
    provider: 'ollama', model: 'crew:fixture', async installedDigest() { return 'c'.repeat(64); },
    async complete({ messages, structured, format }) {
      const { cameraCrew, missionGoal, priorHandoff } = JSON.parse(messages[1].content);
      const { stage, scene, director, camera } = cameraCrew;
      assert.equal(missionGoal, direction);
      assert.equal(priorHandoff, undefined);
      assert.equal(structured, true);
      assert.equal(format.additionalProperties, false);
      assert.deepEqual(director, stage ? parts[0] : undefined);
      assert.deepEqual(camera, stage === 2 ? parts[1] : undefined);
      assert.equal(scene.weather.main.peakRainAt, 15);
      assert.equal(scene.weather.alternate.rain, 0);
      seen.push(stage);
      const part = broken && stage === 1 ? { ...parts[stage], unexpected: true } : parts[stage];
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(part) } };
    }
  };
  const world = await worldStudio(t, { record: true, textBackend, executable });
  const { path, store, runner, send, post, origin, root, id, other } = world;
  const { missions } = store;
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const drain = async () => {
    for (let i = 0; i < 10; i++) {
      if (!await worker.tick()) return;
      await runner.stop();
    }
    assert.fail('Camera crew did not settle');
  };
  const save = async (title, profile) => new URL(await post(path, { title, timeline: JSON.stringify(profile) }), origin).searchParams.get('timeline');
  const main = await save('Coast', environmentDefaults);
  const clear = structuredClone(environmentDefaults);
  for (const key of clear.keyframes) key.rain = 0;
  const alternateVersion = await save('Clear', clear);
  const build = path + '/' + main + '/browser';
  const play = await post(build, { label: 'Dawn', portable: 'yes', alternateVersion });
  const staged = await post(build, { label: 'Sunset', portable: 'no', alternateVersion });
  const revisionId = play.split('/').at(-2);
  const manifest = webBuildFingerprint(store.revisionWebBuild(id, revisionId).build);
  const target = play + '?direct=sequence';
  const form = { manifest, requestId: randomUUID(), direction, frame: 'wide' };
  assert.equal((await send(target, form, false)).status, 401);
  assert.equal((await send(target, form)).status, 409);
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  missions.saveScope(id, scope);
  form.scopeId = missions.scope(id).id;
  assert.match(await (await send(play)).text(), /Draft camera mission/u);
  assert.equal((await send(target.replace(id, other), form)).status, 404);
  assert.equal((await send(target, { ...form, manifest: 'stale' })).status, 409);
  const mission = await post(target, form);
  assert.equal(await post(target, form), mission);
  assert.equal((await send(target, { ...form, frame: 'tall' })).status, 409);
  const missionId = mission.split('/').at(-1);
  const draft = missions.details(id, missionId);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.tasks.map(task => task.specialist), ['Film Director', 'Blender Camera and Shots Specialist', 'Editor']);
  assert.equal((await send(mission + '/tasks/' + draft.tasks[0].id + '/remove', {})).status, 409);
  assert.equal(await worker.tick(), false);
  const review = play + '?sequence=' + missionId;
  assert.equal((await send(review)).status, 409);
  assert.doesNotMatch(await (await send(mission)).text(), /Add specialist task|Review camera sequence/u);
  await post(mission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  await drain();
  const done = missions.details(id, missionId);
  for (const task of done.tasks) assert.equal(task.run_state, 'completed', task.last_error);
  assert.match(await (await send(mission)).text(), /Review camera sequence/u);
  assert.equal((await send(staged + '?sequence=' + missionId)).status, 404);
  const signedOut = await send(review, null, false);
  assert.equal(signedOut.status, 303);
  assert.equal(signedOut.headers.get('location'), '/studio/sign-in');
  const { sequence } = missions.cameraSequence(id, revisionId, missionId);
  const html = await (await send(review)).text();
  assert.match(html, /Open in viewfinder/u);
  const cameraCopy = play + '/export?format=camera-player&sequence=' + missionId;
  assert.equal((await send(cameraCopy, null, false)).status, 401);
  assert.equal((await send(cameraCopy.replace(id, other))).status, 404);
  const original = await (await send(play + '/export?format=html')).text();
  const portable = await (await send(cameraCopy)).text();
  assert.equal(digest(portable), digest(original.replace('name="gamebrain-sequence" content=""',
    'name="gamebrain-sequence" content="' + Buffer.from(JSON.stringify(sequence)).toString('base64') + '"')));
  assert.ok(!portable.includes(direction));
  const file = join(root, 'camera-player.html');
  await writeFile(file, portable);
  if (model) {
    t.diagnostic(JSON.stringify(sequence));
    assert.deepEqual(sequence.shots.map(s => s.plan.move), ['travel', 'orbit', 'track']);
    assert.equal(sequence.shots[2].alternate, true);
  } else {
    assert.match(html, /Skim &lt;the bay&gt;/u);
    assert.deepEqual(seen, [0,1,2]);
    assert.equal(sequence.duration, 15);
    missions.saveScope(id, { ...scope, mode: 'yolo' });
    broken = true;
    const second = await post(target, { ...form, scopeId: missions.scope(id).id, requestId: randomUUID() });
    await drain();
    assert.deepEqual(seen, [0,1,2,0,1]);
    assert.equal((await send(play + '?sequence=' + second.split('/').at(-1))).status, 409);
  }
  return { ...world, mission, review, sequence, portableFile: file, manifest, play, staged, revisionId, drain, main };
}

test('three approved crew handoffs produce a revision-bound sequence and reject a broken YOLO handoff', async t => {
  const { sequence, send, play, manifest } = await crewFixture(t);
  assert.equal((await send(play + '/export?format=blender', { manifest, plan: JSON.stringify(sequence) })).status, 409);
  const second = structuredClone(environmentDefaults);
  second.keyframes.forEach(key => { key.rain = 0; });
  const origin = { east: 300, north: -412, up: 27 };
  const { cuts, frames } = sequenceFrames({ sequence, profile: environmentDefaults, second, origin });
  assert.deepEqual(cuts, [1, 121, 241]);
  assert.equal(frames.length, 360);
  for (const [i, { plan }] of sequence.shots.entries()) {
    const first = frames[cuts[i] - 1];
    assert.deepEqual(first.eye, [300 + plan.from.east, -412 + plan.from.north, 27 + environmentDefaults.waterLevel + plan.from.height]);
    assert.equal(first.time, plan.cue);
    assert.equal(frames[cuts[i] + 118].time, plan.cue + 119 / 24);
  }
  assert.ok(frames[120].rain > 0);
  assert.equal(frames[240].rain, 0);
  assert.equal(frames[240].traffic, sequence.shots[2].plan.cue);
  const waves = environmentWaves(environmentDefaults.seed, origin.east, origin.north);
  for (const i of [0, 100, 119, 120, 226, 240, 359]) {
    const row = frames[i], forecast = i >= 240 ? second : environmentDefaults;
    const state = sampleEnvironment(forecast, row.time);
    const level = sampleWater(forecast, waves, state, -7, -4);
    const displacement = waves.reduce((sum, wave, j) => {
      const phase = wave.phase + wave.waveNumber * (-7 * wave.east - 4 * wave.north);
      return sum + row.swell[2*j] * Math.sin(phase) + row.swell[2*j+1] * Math.cos(phase);
    }, 0);
    assert.ok(Math.abs(level - forecast.waterLevel - displacement) < 1e-10);
    assert.equal(row.buoy[0], origin.up + level + .13);
  }
});
const blenderExe = process.env.GAMEBRAIN_TEST_BLENDER;
test('pin a crew scene, edit the sequence and render across the cut with the approved Blender worker',
  { skip: !blenderExe, timeout: 180000 }, async t => {
    const { store, id, other, root, project, review, manifest, play, staged, send, post, sequence, revisionId,
      drain, main, scratch, launch, origin, cookie } = await crewFixture(t, undefined, blenderExe);
    const endpoint = play + '/export?format=blender';
    const fields = { manifest, plan: JSON.stringify(sequence) };
    assert.match(await (await send(review)).text(), /Pin crew’s Blender scene/u);
    assert.equal((await send(endpoint, fields, false)).status, 401);
    assert.equal((await send(endpoint.replace(id, other), fields)).status, 404);
    assert.equal((await send(endpoint, { ...fields, manifest: 'stale' })).status, 409);
    assert.equal((await send(endpoint, { ...fields, plan: JSON.stringify(sequence.shots[0].plan) })).status, 400);
    const preview = await post(endpoint, fields);
    if (chrome) {
      const browser = await launch();
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + review);
      const pin = page.getByRole('button', { name: 'Pin crew’s Blender scene' });
      await center(pin);
      const [tab] = await Promise.all([page.context().waitForEvent('page'), pin.tap()]);
      await tab.waitForURL(origin + preview);
      await tab.getByText('Download editable .blend').waitFor();
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 390);
      assert.equal(page.url(), origin + review);
      await browser.close();
    }
    const [scene] = store.library.cameraSequences(id, revisionId);
    assert.equal(preview, project + '/content/shots?sequence=' + scene.version_id);
    assert.equal((await send(preview.replace(id, other))).status, 409);
    const result = await (await send(preview)).text();
    assert.match(result, /Cameras start at frames 1, 121 and 241/u);
    const download = /href="([^"]+)">Download editable .blend/u.exec(result)[1];
    const bytes = Buffer.from(await (await send(download)).arrayBuffer());
    assert.equal(bytes.subarray(0,7).toString(), 'BLENDER');
    assert.equal(digest(bytes), store.library.version(scene.asset_id, scene.version_id).sha256);
    assert.match(await (await send(play)).text(), /Pinned Blender sequences/u);
    store.library.unpin(id, scene.version_id);
    assert.equal((await send(preview)).status, 409);
    assert.equal(await post(endpoint, fields), preview);
    assert.equal(store.library.cameraSequences(id, revisionId).length, 1);
    const edited = structuredClone(sequence);
    edited.shots[0].plan.duration = 10;
    edited.shots.forEach(shot => { shot.plan.frame = 'square'; });
    const change = { ...fields, plan: JSON.stringify(edited) };
    const changed = await post(endpoint, change);
    assert.notEqual(changed, preview);
    assert.match(await (await send(changed)).text(), /Cameras start at frames 1, 241 and 361/u);
    assert.equal(store.library.cameraSequences(id, revisionId).length, 2);
    const stagedId = staged.split('/').at(-2);
    const folder = await post(staged + '/export?format=blender', {
      ...change, manifest: webBuildFingerprint(store.revisionWebBuild(id, stagedId).build)
    });
    assert.notEqual(folder, changed);
    store.missions.saveScope(id, { workspace: root, mode: 'mission', agentIds: [blenderSpecialist.id], actions: ['render'] });
    const page = await (await send(changed)).text();
    assert.match(page, /name="timelineCameras" value="yes" checked/u);
    assert.match(page, /value="square" selected/u);
    assert.match(page, /name="startFrame"[^>]+value="229"/u);
    const versionId = changed.split('=').at(-1);
    assert.ok(page.includes('value="' + versionId + '" selected'));
    const shots = project + '/content/shots';
    const shot = { versionId, format: 'square', title: 'Across the cut', startFrame: '240', endFrame: '241', timelineCameras: 'yes' };
    assert.equal((await send(shots, { ...shot, camera: 'Wrong' })).status, 400);
    const mission = await post(shots, shot);
    const details = () => store.missions.details(id, mission.split('/').at(-1));
    assert.equal(details().state, 'draft');
    assert.match(await (await send(mission)).text(), /Timeline cameras/u);
    await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await drain();
    assert.equal(details().complete, true, details().tasks[0].answer);
    const [render] = store.content.blenderRenders(id);
    assert.deepEqual([render.blender.camera, render.blender.frames, render.width, render.height], ['Timeline cameras', 2, 960, 960]);
    assert.deepEqual(render.blender.cuts, [{ frame: 240, camera: '01 · Travel' }, { frame: 241, camera: '02 · Orbit' }]);
    const clip = join(root, 'cut.mp4');
    await writeFile(clip, Buffer.from(await (await send(project + '/content/renders/' + render.id + '/preview')).arrayBuffer()));
    const { stdout } = await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', [
      '-loglevel', 'error', '-i', clip, '-an', '-vf', 'scale=32:32', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'
    ], { windowsHide: true, encoding: 'buffer' });
    assert.equal(stdout.length, 2048);
    assert.ok(stdout.subarray(0,1024).some((value, i) => Math.abs(value - stdout[i + 1024]) > 20));
    assert.deepEqual(await readdir(scratch), []);
    assert.deepEqual(Buffer.from(await (await send(download)).arrayBuffer()), bytes);
    store.library.unpin(id, store.library.pinnedEnvironment(id, main).kit.id);
    assert.equal((await send(endpoint, fields)).status, 409);
  });

test('native Blender renders a whole crew film in Studio', {
  skip: !blenderExe || process.env.GAMEBRAIN_TEST_BLENDER_FILM !== '1', timeout: 1800000
}, async t => {
  const { store, root, id, project, play, post, manifest, sequence, drain, scratch } = await crewFixture(t, undefined, blenderExe);
  const preview = await post(play + '/export?format=blender', { manifest, plan: JSON.stringify(sequence) });
  store.missions.saveScope(id, { workspace: root, mode: 'mission', agentIds: [blenderSpecialist.id], actions: ['render'] });
  const path = await post(project + '/content/shots', { renderFilm: 'yes', versionId: preview.split('=').at(-1),
    scopeId: store.missions.scope(id).id, requestId: randomUUID(), quality: 'study', title: 'The whole bay' });
  const details = () => store.missions.details(id, path.split('/').at(-1));
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await drain();
  assert.equal(details().complete, true, details().tasks[0].answer);
  const [render] = store.content.blenderRenders(id);
  assert.deepEqual(render.blender.cuts.map(cut => cut.frame), [1,121,241]);
  assert.deepEqual([render.width, render.height, render.durationSeconds, render.blender.frames], [640,360,15,360]);
  assert.deepEqual(await readdir(scratch), []);
});

const crewModel = process.env.GAMEBRAIN_TEST_CAMERA_MODEL;
test('installed local film crew turns the brief into three directed camera moves', { skip: !crewModel, timeout: 360000 }, async t => {
  const world = await crewFixture(t, crewModel);
  if (chrome && process.env.GAMEBRAIN_TEST_FFMPEG) await screenSequence(t, world);
});

test('a creator edits the camera crew sequence and records all three views to the private Library', {
  skip: !chrome || !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 100000
}, async t => {
  await screenSequence(t, await crewFixture(t));
});

// Let the compositor move the game surface out of the way before clicking a
// control below it. An immediate auto-scroll and click can hit the canvas.
async function center(target) {
  await target.evaluate(async element => {
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function screenSequence(t, { store, root, id, cookie, origin, launch, mission, review, sequence, portableFile }) {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + mission);
  await page.getByText('Review camera sequence', { exact: true }).click();
  await page.waitForURL(origin + review);
  const view = page.frameLocator('iframe');
  await center(page.locator('[data-save-sequence]'));
  const [saved] = await Promise.all([page.waitForEvent('download'), page.locator('[data-save-sequence]').click()]);
  assert.deepEqual(JSON.parse(await readFile(await saved.path())), sequence);
  await page.locator('[data-open-sequence]').tap();
  const ready = () => view.locator('#shot-note').filter({ hasText: 'Recording starts at shot 1' }).waitFor();
  await ready();
  assert.equal(await view.locator('#shot-move').inputValue(), 'sequence');
  assert.ok(await view.locator('#camera-roll').evaluate(d => d.scrollWidth <= d.clientWidth + 1));
  await view.locator('#sequence-shots button').nth(1).press('Enter');
  await view.locator('#move-height').fill('12');
  await view.locator('#shot-note').filter({ hasText: 'Recording starts at A' }).waitFor();
  await view.locator('#keep-shot').click();
  await ready();
  const changed = JSON.parse(await view.locator('#move-recipe').inputValue());
  assert.equal(changed.shots[1].plan.from.height, 12);
  assert.notDeepEqual(sequence, changed);
  await page.getByText('Camera export · Blender and glTF').press('Enter');
  await page.locator('[data-read-plan]').click();
  const [revised] = await Promise.all([page.waitForEvent('download'), page.getByText('Download edited sequence').click()]);
  assert.deepEqual(JSON.parse(await readFile(await revised.path())), changed);
  // Return from the export panel to the player. Some mobile Chromium builds
  // suspend offscreen frames and cannot scroll back from an inner control.
  await center(page.locator('iframe'));
  await view.locator('#play-move').click();
  await view.locator('#move-counter').filter({ hasText: /0\.[2-9] s/u }).waitFor();
  const samples = [];
  for (const [index, fraction] of [.16,.5,.83].entries()) {
    await view.locator('#move-time').fill(String(fraction));
    await view.locator('#sequence-at').filter({ hasText: 'Shot ' + (index + 1) }).waitFor();
    assert.equal(await view.locator('#other-take').getAttribute('aria-pressed'), String(sequence.shots[index].alternate));
    const shot = sequence.shots[index];
    const elapsed = sequence.duration * fraction - sequence.shots.slice(0,index).reduce((n,s) => n + s.plan.duration, 0);
    const rain = shot.alternate ? 0 : Math.round(sampleEnvironment(environmentDefaults, shot.plan.cue + elapsed).rain);
    // The explorer applies this sample to live cloth and buoy forces after drawing the weather.
    await view.locator('#conditions').filter({ hasText: 'Rain ' + rain + ' mm/h' }).waitFor({ state: 'attached' });
    const reference = await view.locator('#composition').evaluate(async canvas => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const out = document.createElement('canvas');
      out.width = out.height = 16;
      const ctx = out.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas,0,0,16,16);
      return Array.from(ctx.getImageData(0,0,16,16).data).filter((v,i) => i % 4 !== 3);
    });
    samples.push({ reference, time: fraction * sequence.duration });
  }
  await view.locator('#start-shot').click();
  await view.locator('body[data-directed]').waitFor({ state: 'attached' });
  await view.locator('#shot-preview').waitFor({ timeout: 34000 });
  const revision = review.split('/').at(-2);
  assert.deepEqual(store.library.gameplayFootage(id, revision), []);
  await page.locator('[data-camera-take]').press('Enter');
  await page.locator('.footage-preview').waitFor();
  await page.locator('[data-save]').click();
  await page.waitForURL(/\/studio\/library\/assets\//u);
  const [clip] = store.library.gameplayFootage(id, revision);
  const file = join(root, 'library', clip.version_id);
  const media = await inspectMedia(file);
  assert.ok(Math.abs(media.durationSeconds - sequence.duration) < 1, String(media.durationSeconds));
  for (const { reference, time } of samples) {
    const { stdout } = await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
      ['-v','error','-ss',String(time),'-i',file,'-vf','scale=16:16,format=rgb24','-frames:v','1','-f','rawvideo','-'],
      { encoding: 'buffer', windowsHide: true });
    assert.equal(stdout.length, reference.length);
    const deviation = reference.reduce((sum, x, i) => sum + Math.abs(x - stdout[i]), 0) / stdout.length;
    t.diagnostic(`Shot at ${time} s · average preview to recording difference ${deviation.toFixed(2)}/255`);
    assert.ok(deviation < 24);
  }
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(portableFile).href);
  const openSequence = page.getByText('View sequence', { exact: true }).filter({ visible: true });
  await openSequence.click();
  await page.locator('#shot-note').filter({ hasText: 'Recording starts at shot 1' }).waitFor();
  assert.deepEqual(JSON.parse(await page.locator('#move-recipe').inputValue()), sequence);
  await page.locator('#shot-path summary').click();
  await page.locator('#open-plan').setInputFiles(await revised.path());
  await page.locator('#plan-result').filter({ hasText: 'Plan loaded' }).waitFor();
  assert.deepEqual(JSON.parse(await page.locator('#move-recipe').inputValue()), changed);
  assert.deepEqual(errors, []);
}

test('the viewfinder crops both orientations around the middle of the actual drawing buffer', () => {
  assert.deepEqual(frameCrop(1920, 1080, 1), [420, 0, 1080, 1080]);
  assert.deepEqual(frameCrop(720, 1280, 16/9), [0, 437.5, 720, 405]);
  assert.deepEqual(frameCrop(1280, 720, 9/16), [437.5, 0, 405, 720]);
});

test('a director marks a route, previews both weathers, films it, and exports a verified camera on a phone', {
  timeout: 80_000, skip: !chrome || !process.env.GAMEBRAIN_TEST_FFMPEG
}, async t => {
  const { path, id, other, root, store, send, post, origin, cookie, launch } = await worldStudio(t, { record: true });
  const save = async (title, profile) => new URL(await post(path, { title, timeline: JSON.stringify(profile) }), origin).searchParams.get('timeline');
  const main = await save('Lagoon', environmentDefaults);
  const cloudy = structuredClone(environmentDefaults);
  cloudy.keyframes[0].rain = 46;
  const alternateVersion = await save('Storm', cloudy);
  const build = path + '/' + main + '/browser';
  const play = await post(build, { label: 'Camera', portable: 'yes', alternateVersion });
  const staged = await post(build, { label: 'Camera folder', portable: 'no', alternateVersion });
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  await page.goto(origin + play);
  const view = page.frameLocator('iframe');
  await view.locator('#time').fill('3.2');
  await view.locator('[data-film]:visible').click();
  await view.locator('#shot-move').selectOption('orbit');
  await view.locator('#shot-limit').selectOption('5');
  await view.locator('#move-height').fill('9');
  await view.locator('#move-map').tap();
  await view.locator('#move-east').fill('-12');
  await view.locator('#move-north').fill('-7');
  await view.locator('#move-sweep').fill('-90');
  const recipe = await view.locator('#move-recipe').inputValue();
  assert.equal(JSON.parse(recipe).cue, 3.2);
  assert.deepEqual(JSON.parse(recipe).from, { east: -12, north: -7, height: 9 });
  await view.locator('#play-move').click();
  await view.locator('#move-counter').filter({ hasText: /[1-5]\.\d s/u }).waitFor();
  await view.locator('#move-time').fill('0.8');
  assert.equal(await view.locator('#move-counter').textContent(), '4.0 s');
  await view.locator('#move-weather').click();
  await view.locator('#shot-note').filter({ hasText: 'Alternate weather' }).waitFor();
  assert.equal(await view.locator('#move-counter').textContent(), '4.0 s');
  assert.equal(await view.locator('#move-recipe').inputValue(), recipe);
  await view.locator('#move-sweep').fill('0');
  assert.ok(await view.locator('#start-shot').isDisabled());
  await view.locator('#shot-move').selectOption('travel');
  await view.locator('#shot-note').filter({ hasText: 'Recording starts at A' }).waitFor();
  await view.locator('#move-height').fill('-1');
  assert.ok(await view.locator('#start-shot').isDisabled());
  await view.locator('#shot-path summary').click();
  await view.locator('#move-recipe').fill(recipe);
  await view.locator('#apply-plan').click();
  await view.locator('#shot-note').filter({ hasText: 'Recording starts at A' }).waitFor();
  assert.ok(await view.locator('#camera-roll').evaluate(d => d.scrollWidth <= d.clientWidth + 1));
  await view.locator('#start-shot').click();
  await view.locator('body[data-directed]').waitFor({ state: 'attached' });
  await page.keyboard.press('f');
  await view.locator('#shot-preview').waitFor();
  const duration = await view.locator('#shot-preview').evaluate(async v => {
    await v.play(); v.pause();
    return v.duration;
  });
  assert.ok(duration > 3.5, String(duration));
  assert.equal(await view.locator('body').getAttribute('data-directed'), null);
  const form = page.locator('[data-camera-export]');
  await page.getByText('Camera export · Blender and glTF').press('Enter');
  await view.locator('body').evaluate(() => parent.postMessage({ type: 'gamebrain:camera-plan', token: 'wrong', plan: 'bad' }, '*'));
  assert.equal(await form.locator('textarea').inputValue(), '');
  await form.locator('[data-read-plan]').click();
  await form.getByText(/Plan received/u).waitFor();
  assert.equal(await form.locator('textarea').inputValue(), recipe);
  const [download] = await Promise.all([page.waitForEvent('download'), form.locator('.action').click()]);
  const file = join(root,'camera.gltf');
  await download.saveAs(file);
  const gltf = JSON.parse(await readFile(file));
  assert.deepEqual(gltf.extras.gamebrainCamera, JSON.parse(recipe));
  await view.locator('#new-shot').press('Enter');
  await view.locator('#reset-move').press('Enter');
  assert.notEqual(await view.locator('#move-recipe').inputValue(), recipe);
  await view.locator('#open-plan').setInputFiles(file);
  await view.locator('#plan-result').filter({ hasText: 'Plan loaded' }).waitFor();
  assert.equal(await view.locator('#move-recipe').inputValue(), recipe);
  await view.locator('#open-plan').setInputFiles({ name: 'bad.gltf', mimeType: 'model/gltf+json',
    buffer: Buffer.from('{"extras":{"gamebrainCamera":{"move":"bogus"}}}') });
  await view.locator('#plan-result').filter({ hasText: 'Choose a GameBrain camera plan' }).waitFor();
  assert.equal(await view.locator('#move-recipe').inputValue(), recipe);
  for (const route of [play, staged]) {
    const revision = store.revisionWebBuild(id, route.split('/').at(-2));
    const url = route + '/export?format=camera';
    const fields = { manifest: webBuildFingerprint(revision.build), plan: recipe };
    assert.equal((await send(url, fields, false)).status, 401);
    assert.equal((await send(url.replace(id, other), fields)).status, 404);
    assert.equal((await send(url, { ...fields, manifest: 'stale' })).status, 409);
    assert.equal((await send(url, { ...fields, plan: '{"bad":true}' })).status, 400);
    assert.deepEqual(await (await send(url, fields)).json(), gltf);
  }
  assert.deepEqual(errors, []);
});

test('a private game camera records only the 3D picture and the creator opens a pinned cut', {
  timeout: 90_000, skip: !chrome || !process.env.GAMEBRAIN_TEST_FFMPEG
}, async t => {
  const { path, root, id, other, store, send, post, origin, cookie, launch } = await worldStudio(t, { record: true });
  const saved = await post(path, { title: 'Morning patrol', timeline: JSON.stringify(environmentDefaults) });
  const build = path + '/' + new URL(saved, origin).searchParams.get('timeline') + '/browser';
  const play = await post(build, { label: 'Private shot', portable: 'yes' });
  const play2 = await post(build, { label: 'Second version', portable: 'no' });
  const revision = play.split('/').at(-2);
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && message.location().url !== origin + '/favicon.ico') {
      errors.push(message.location().url + ' ' + message.text().slice(0, 220));
    }
  });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  await page.goto(origin + play);
  const view = page.frameLocator('iframe');
  await view.locator('#time').fill('3.2');
  await center(page.locator('iframe'));
  const film = view.getByRole('button', { name: 'Film shot' });
  const frame = await film.boundingBox();
  assert.ok(frame.y >= 0 && frame.y + frame.height <= page.viewportSize().height);
  await film.tap();
  await view.locator('#shot-frame').selectOption('tall');
  await view.locator('#shot-limit').selectOption('5');
  await view.locator('#start-shot').tap();
  await view.locator('#end-shot').waitFor();
  // A DOM overlay on top of the viewport must never be part of the shot.
  await view.locator('header').evaluate(node => {
    node.style.cssText = 'position:fixed;inset:0;z-index:1000;max-width:none;width:100%;background:#ff00ff';
  });
  await view.locator('#shot-preview').waitFor();
  await view.locator('#shot-preview').evaluate(async video => { await video.play(); video.pause(); });
  assert.equal(await view.locator('#download-shot').isVisible(), false);
  const hostPreview = page.locator('.footage-preview');
  const save = page.getByRole('button', { name: 'Save to Library' });
  await view.locator('body').evaluate(() => parent.postMessage({ type: 'gamebrain:camera-take', token: 'wrong',
    blob: new Blob(['unsolicited'], { type: 'video/webm' }) }, '*'));
  await page.waitForTimeout(100);
  assert.equal(await save.isEnabled(), false);
  assert.equal(await hostPreview.isVisible(), false);
  const request = page.getByRole('button', { name: 'Preview camera take' });
  await center(request);
  await request.tap();
  await hostPreview.waitFor();
  assert.deepEqual(store.library.gameplayFootage(id, revision), []);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/gameplay') && r.request().method() === 'POST'), save.tap()
  ]);
  assert.equal(response.status(), 201, response.ok() ? undefined : await response.text());
  await page.waitForURL(/\/studio\/library\/assets\//u);
  const [recorded] = store.library.gameplayFootage(id, revision);
  const file = join(root, 'library', recorded.version_id);
  const media = await inspectMedia(file);
  assert.equal(media.streams.length, 1);
  const [picture] = media.streams;
  assert.deepEqual([picture.codec, picture.width, picture.height], ['h264', 720, 1280]);
  assert.ok(media.durationSeconds > 3 && media.durationSeconds < 6);
  const { stdout: pixels } = await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
    ['-v', 'error', '-ss', '2', '-i', file, '-vf', 'scale=16:16,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-'],
    { encoding: 'buffer', windowsHide: true });
  assert.ok(pixels.some((x, i) => i % 3 === 1 && x > 40), 'Expected the 3D world, without the magenta overlay');
  assert.equal(await page.getByRole('link', { name: 'Use as announcement trailer' }).getAttribute('href'),
    '/studio/projects/' + id + '/marketing/announcement?trailer=' + recorded.version_id);
  await page.getByLabel('Cut format').selectOption('portrait');
  await page.getByRole('button', { name: 'Open as editable cut' }).tap();
  await page.waitForURL(/\/content\/cuts\/[^/]+$/u);
  await page.getByRole('heading', { name: 'Timeline' }).waitFor();
  const cut = new URL(page.url()).pathname;
  await page.close();
  const edit = store.content.details(id, cut.split('/').at(-1));
  assert.equal(edit.cut.format, 'portrait');
  assert.deepEqual(edit.clips.map(x => [x.version_id, x.start_ms, x.end_ms]),
    [[recorded.version_id, 0, Math.round(recorded.duration * 1000)]]);
  const target = play.slice(0, -5) + '/gameplay/cut';
  const fields = { versionId: recorded.version_id, format: 'portrait' };
  assert.equal(await post(target, fields), cut);
  assert.equal((await send(target, fields, false)).status, 401);
  assert.equal((await send(target.replace(id, other), fields)).status, 404);
  assert.equal((await send(play2.slice(0, -5) + '/gameplay/cut', fields)).status, 409);
  assert.equal((await send(target, { ...fields, format: 'other' })).status, 400);
  await writeFile(file, 'tampered');
  assert.equal((await send(target, fields)).status, 409);
  assert.deepEqual(errors, []);
});

test('a portable world carries the reviewed weather takes from the private player through Discover and offline', { timeout: 80_000 }, async t => {
  const { path, project, id, other, root, storageDirectory, scratch, store, send, post, read, origin, cookie, launch } = await worldStudio(t);
  let browser;
  const main = { ...environmentDefaults, storm: stormDefaults, cloth: clothDefaults };
  const alternate = structuredClone(environmentDefaults);
  Object.assign(alternate.keyframes[1], { at: 20, rain: 88, visibility: 18, waveHeight: 0.5 });
  Object.assign(alternate.keyframes[2], { at: 44, waveHeight: 2.7 });
  alternate.seed = 511999;
  const save = async (title, profile, route = path) => new URL(await post(route,
    { title, timeline: JSON.stringify(profile) }), origin).searchParams.get('timeline');
  const unsafeTitle = 'Dársena </script><script>window.broken=true</script>';
  const first = await save(unsafeTitle, main);
  const second = await save('Private alternate title', alternate);
  const wrongLength = await save('Short', { ...alternate, keyframes: alternate.keyframes.slice(0, 2) });
  const outside = await save('Elsewhere', alternate, path.replace(id, other));
  const builder = path + '/' + first + '/browser';
  const buildFields = { label: 'Crossing', portable: 'yes', alternateVersion: second };
  assert.equal((await send(builder, buildFields, false)).status, 401);
  for (const [alternateVersion, status] of [[outside, 404], [first, 400], [wrongLength, 400]]) {
    assert.equal((await send(builder, { ...buildFields, alternateVersion })).status, status);
  }
  const selected = store.library.environment(id, second);
  store.library.unpin(id, second);
  assert.equal((await send(builder, buildFields)).status, 409);
  store.library.pin(id, selected.asset_id, second);
  const regular = await post(builder, { label: 'Standard edition' });
  assert.equal((await send(regular.slice(0, -5) + '/flight')).status, 404);
  assert.equal((await send(regular + '/export?format=html')).status, 404);
  for (const format of formats) assert.equal((await send(regular + '/export?format=' + format)).status, 404);
  assert.doesNotMatch(await (await send(regular)).text(), /Editable flight projects/u);
  let play;
  const errors = [];
  if (chrome) {
    browser = await launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 360)); });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + path + '?timeline=' + first);
    await page.getByLabel('Browser revision label').fill(buildFields.label);
    await page.getByLabel('Alternate weather').selectOption(second);
    await page.getByLabel('Build format').selectOption('yes');
    await page.getByRole('button', { name: 'Build Three.js revision' }).click();
    await page.waitForURL(/\/play$/u);
    play = new URL(page.url()).pathname;
    const view = page.frameLocator('iframe');
    await view.locator('#other-take').click();
    assert.equal(await view.locator('#trial-enter').isVisible(), false);
    await view.getByRole('button', { name: 'Peak rain' }).click();
    await view.locator('#sea').filter({ hasText: /Visibility 18 m · Waves 0.50 m/u }).waitFor();
    await view.getByRole('button', { name: 'Main take' }).click();
    await view.locator('#sea').filter({ hasText: /Visibility 43 m · Waves 1.25 m/u }).waitFor();
    assert.equal(await view.locator('#title').textContent(), unsafeTitle);
    await page.close();
  } else play = await post(builder, buildFields);
  const revision = play.slice(0, -5);
  const { build } = store.revisionWebBuild(id, revision.split('/').at(-1));
  assert.equal(build.provenance.alternateWeather.versionId, second);
  assert.equal(build.provenance.environmentVersion, first);
  assert.deepEqual(build.files.map(file => file.path), ['index.html']);
  assert.deepEqual(await readdir(scratch), []);
  const download = play + '/export?format=html';
  assert.equal((await read(download)).status, 401);
  assert.equal((await send(download.replace(id, other))).status, 404);
  assert.match(await (await send(play)).text(), /Download offline HTML/u);
  const response = await send(download);
  assert.match(response.headers.get('content-disposition'), /^attachment; filename="gamebrain-world-.*\.html"$/u);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(digest(bytes), build.files[0].sha256);
  const html = bytes.toString();
  assert.doesNotMatch(html, /window\.broken|Private alternate title|<script[^>]* src=|<link rel="stylesheet"/u);
  assert.match(html, /third-party-licenses/u);
  const data = name => JSON.parse(Buffer.from(html.split('id="file:' + name + '">')[1].split('<')[0], 'base64'));
  assert.deepEqual(data('alternate-weather.json'), alternate.keyframes);
  assert.deepEqual(data('environment.json'), main);
  assert.equal(data('environment-build.json').alternateWeather, undefined);
  assert.equal((await send(revision + '/web-download', { visibility: 'public' })).status, 409);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Creator', evidence: 'Tested both takes in the player.' });
  assert.match(await (await send(project)).text(), /Offer ZIP and offline HTML on Discover/u);
  await post(revision + '/publish', {});
  const [release] = store.catalog();
  const listing = '/releases/' + release.id;
  const publicly = listing + '/download?format=html';
  const click = () => send(listing + '/activity', { kind: 'open', browser: randomUUID(), destination: 'offline-html' }, false);
  assert.equal((await read(publicly)).status, 404);
  assert.equal((await click()).status, 404);
  assert.doesNotMatch(await (await read(listing)).text(), /offline HTML/u);
  await post(revision + '/web-download', { visibility: 'public' });
  assert.equal((await click()).status, 204);
  assert.equal(store.audience.projectReport(id).releases[0].destinations[0].label, 'Offline HTML');
  assert.deepEqual((await (await read(listing + '/export')).json()).offlineWorld, { url: origin + publicly, format: 'HTML' });
  for (const url of [listing, listing + '/play']) assert.ok((await (await read(url)).text()).includes('href="' + publicly + '"'));
  const archived = await read(listing + '/download');
  assert.equal(archived.headers.get('content-type'), 'application/zip');
  await archived.arrayBuffer();
  const shared = Buffer.from(await (await read(publicly)).arrayBuffer());
  assert.deepEqual(shared, bytes);
  assert.equal(digest(Buffer.from(await (await read('/play-assets/' + release.id + '/')).arrayBuffer())), digest(bytes));
  if (browser) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(10_000);
    const file = join(root, 'reviewed.html');
    await writeFile(file, shared);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 360)); });
    page.on('request', req => { if (/^https?:/u.test(req.url())) errors.push(req.url()); });
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    await page.getByRole('button', { name: 'Alternate' }).tap();
    await page.getByRole('button', { name: 'High waves' }).tap();
    await page.locator('#conditions').filter({ hasText: /44.0 s/u }).waitFor();
    await page.getByRole('button', { name: 'Inspect cape' }).tap();
    await page.getByRole('button', { name: 'Return to wide view' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
  }
  await post(revision + '/web-download', { visibility: 'private' });
  assert.equal((await read(publicly)).status, 404);
  assert.equal((await (await read(listing + '/export')).json()).offlineWorld, undefined);
  await post(revision + '/web-download', { visibility: 'public' });
  const stored = join(storageDirectory, build.id, 'index.html');
  await writeFile(stored, 'tampered');
  assert.equal((await read(publicly)).status, 409);
  assert.equal((await send(download)).status, 409);
  await writeFile(stored, bytes);
  await post(project + '/withdraw', { releaseId: release.id });
  assert.equal((await read(publicly)).status, 404);
  const restored = await send(download);
  assert.equal(restored.status, 200);
  assert.equal(digest(Buffer.from(await restored.arrayBuffer())), digest(bytes));
});

test('start at sea, steer by the instruments and finish all three rescues offline', { timeout: 120_000 }, async t => {
  const title = 'Breakwater Rescue along the northern channels and the outer islands · '.repeat(2).slice(0, 120);
  const { path, id, root, origin, store, post, send, cookie, launch } = await worldStudio(t, { title, record: true });
  const main = { ...environmentDefaults, keyframes: environmentDefaults.keyframes.map((frame, i) =>
    ({ ...frame, visibility: [1250, 170, 720, 1100][i], waveHeight: [.75, 1.6, .95, .5][i], rain: [0, 14, 7, 0][i] })) };
  const version = new URL(await post(path, { title: 'Breakwater Rescue', timeline: JSON.stringify(main) }), origin).searchParams.get('timeline');
  const build = path + '/' + version + '/browser';
  const fields = { label: 'First crossing with the storm forecast and a following current · '.repeat(2).slice(0, 80), atSea: 'yes' };
  assert.equal((await send(build, { ...fields, flightGame: 'yes' })).status, 400);
  const play = await post(build, fields);
  const saved = store.revisionWebBuild(id, play.split('/').at(-2)).build;
  assert.equal(saved.provenance.atSea, true);
  assert.ok(saved.files.some(entry => entry.path === 'launch-physics.mjs'));
  if (!chrome) return;
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split('=');
  const errors = [];
  page.setDefaultTimeout(12_000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 400)); });
  await page.context().addCookies([{ name, value, url: origin }]);
  await page.goto(origin + play);
  const player = page.frameLocator('iframe');
  await player.getByText('0 / 3', { exact: true }).waitFor();
  const box = await page.locator('iframe').boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 780, 'The controls must fit on first load before any scroll.');
  await player.getByRole('button', { name: 'Move forward' }).tap();
  await player.locator('#knots').filter({ hasText: /[1-9]/u }).waitFor();
  await player.getByText('Boat tools').tap();
  const detail = player.getByRole('combobox', { name: 'Sea detail' });
  await detail.selectOption('full');
  const canvas = player.locator('#view canvas');
  const original = await canvas.evaluate(el => el.clientWidth);
  const full = player.locator('#view canvas[width="' + original + '"]');
  const fast = player.locator('#view canvas[width="' + Math.floor(original * .65) + '"]');
  await full.waitFor();
  await detail.selectOption('fast');
  await fast.waitFor();
  assert.equal(await canvas.evaluate(el => el.getBoundingClientRect().width), original);
  await player.getByRole('button', { name: 'Film shot' }).tap();
  await player.locator('#camera-roll').waitFor();
  await player.getByText(/Full sea detail for filming/u).waitFor();
  await full.waitFor();
  await player.locator('#shot-frame').selectOption('tall');
  await player.locator('#shot-limit').selectOption('5');
  await player.locator('#start-shot').tap();
  await player.locator('#end-shot').waitFor();
  // Check an actual gameplay frame after the dialog closes.
  await canvas.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok()))));
  assert.equal(await canvas.evaluate(el => el.width), original);
  const preview = player.locator('#shot-preview');
  await preview.waitFor();
  await preview.evaluate(video => video.play());
  assert.deepEqual(await preview.evaluate(video => [video.videoWidth, video.videoHeight]), [720, 1280]);
  await player.locator('#close-shot').tap();
  await fast.waitFor();
  await player.getByText('Boat sound off').tap();
  await player.getByText('Boat sound on').waitFor();
  await player.getByText('Bow view').tap();
  await player.getByText('Chase view').waitFor();
  await player.getByText('Leave boat').tap();
  await player.getByText('Fly over').waitFor();
  await detail.waitFor({ state: 'hidden' });
  await full.waitFor();
  await player.getByText('Sea rescue', { exact: true }).filter({ visible: true }).tap();
  await player.getByText('Boat tools').tap();
  await player.getByText('Boat sound off').waitFor();
  const revision = play.slice(0, -5);
  await post(revision + '/release-details', { instructions: 'Follow the compass to three rafts.' });
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Creator', evidence: 'Checked the launch.' });
  await post(revision + '/publish', {});
  await page.goto(origin + '/releases/' + store.catalog()[0].id + '/play');
  await page.getByText('Release details', { exact: true }).waitFor();
  const publicBox = await page.locator('iframe').boundingBox();
  assert.ok(publicBox.y >= 0 && publicBox.y + publicBox.height <= 780);
  await page.frameLocator('iframe').getByRole('button', { name: 'Move forward' }).tap();
  await page.goto(origin + path + '?timeline=' + version);
  await page.getByLabel('Start with a sea rescue').check();
  await page.getByLabel('Build format').selectOption('yes');
  await page.getByRole('button', { name: 'Build Three.js revision' }).tap();
  await page.waitForURL(/\/play$/u);
  const route = new URL(page.url()).pathname + '/export?format=html';
  const file = join(root, 'rescue.html');
  const response = await send(route);
  assert.equal(response.status, 200);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
  await page.context().setOffline(true);
  page.on('request', req => { if (/^https?:/u.test(req.url())) errors.push(req.url()); });
  await page.goto(pathToFileURL(file).href);
  await page.locator('#aboard').filter({ hasText: '0 / 3' }).waitFor();
  await page.evaluate(() => {
    window.finished = 0;
    window.addEventListener('message', event => {
      if (event.data?.type === 'gamebrain:experience' && event.data.phase === 'complete') window.finished++;
    });
  });
  // Follow only the range, compass and speed shown to the player.
  const held = new Set(), crews = new Set();
  for (let i = 0; i < 790; i++) {
    const { count, angle, speed, distance } = await page.evaluate(() => ({
      count: document.querySelector('#aboard').textContent,
      angle: parseFloat(document.querySelector('#beacon span').style.transform.slice(7)),
      speed: parseFloat(document.querySelector('#knots').textContent),
      distance: parseFloat(document.querySelector('#bearing').textContent)
    }));
    crews.add(count);
    if (count === '3 / 3') break;
    const keys = new Set();
    if (distance > 5 && Math.abs(angle) > .14) keys.add(angle > 0 ? 'ArrowRight' : 'ArrowLeft');
    const target = distance <= 5 ? 0 : Math.abs(angle) > .68 ? 1.2 : Math.min(11, Math.max(2.5, (distance - 3) * .9));
    if (speed < target - .45) keys.add('ArrowUp');
    if (speed > target + 1.45) keys.add('ArrowDown');
    for (const key of held) if (!keys.has(key)) { await page.keyboard.up(key); held.delete(key); }
    for (const key of keys) if (!held.has(key)) { await page.keyboard.down(key); held.add(key); }
    await page.waitForTimeout(75);
  }
  for (const key of held) await page.keyboard.up(key);
  assert.deepEqual([...crews], ['0 / 3', '1 / 3', '2 / 3', '3 / 3']);
  await page.getByText(/All three crews safe/u).waitFor();
  t.diagnostic('Rescue complete in ' + await page.locator('#bearing').textContent());
  await page.getByRole('button', { name: 'Reset', exact: true }).tap();
  await page.locator('#aboard').filter({ hasText: '0 / 3' }).waitFor();
  assert.equal(await page.locator('#bearing').textContent(), '44 m');
  assert.equal(await page.evaluate(() => window.finished), 1);
  assert.deepEqual(errors, []);
});

test('design a course, fly it offline and count only finished flights on Discover', { timeout: 80_000 }, async t => {
  const { path, root, id, store, send, post, origin, cookie, launch } = await worldStudio(t);
  const saved = await post(path, { title: 'Island', timeline: JSON.stringify(environmentDefaults) });
  const version = new URL(saved, origin).searchParams.get('timeline');
  const builder = path + '/' + version + '/browser';
  const fields = { label: 'Trial', flightGame: 'yes', courseTitle: 'Dusk <pilot>', coursePace: 'easy',
    courseGates: '[[3,0],[6,0]]', portable: 'yes' };
  for (const invalid of [{ courseGates: '[' }, { courseGates: '[[3,0],[70,0]]' }, { coursePace: 'constructor' }]) {
    assert.equal((await send(builder, { ...fields, ...invalid })).status, 400);
  }
  assert.equal((await send(path + '/' + version + '/course-map')).status, 404);
  assert.equal((await send(path + '/' + version + '/course-map', null, false)).status, 401);
  const regular = await post(builder, { ...fields, label: 'Separate files', portable: 'no' });
  const { build } = store.revisionWebBuild(id, regular.split('/').at(-2));
  const digest = build.provenance.files['flight-course.json'];
  assert.equal(build.files.find(item => item.path === 'flight-course.json').sha256, digest);
  const unity = await projectFiles(await send(regular + '/export?format=unity'));
  const single = await (await send(regular.slice(0, -5) + '/flight')).text();
  assert.match(single, /2 \/ 2/u);
  assert.doesNotMatch(single, /Replay weather/u);
  const scene = JSON.parse(unity.get('Assets/GameBrain/EnvironmentData/scene.json'));
  assert.deepEqual(scene.flight.alternate, []);
  assert.equal(scene.flight.title, fields.courseTitle);
  assert.equal(unity.has('Assets/GameBrain/EnvironmentData/alternate-weather.json'), false);
  const browser = chrome && await launch();
  const errors = [];
  async function screen() {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(12_000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.location().url + ' ' + m.text().slice(0, 160)); });
    return page;
  }
  let play;
  if (browser) {
    const page = await screen();
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + regular);
    const projects = page.getByRole('region', { name: 'Editable flight projects' });
    const targets = () => projects.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')));
    const link = format => regular + '/export?format=' + format;
    const defaults = [link('godot'), link('unity&version=' + unityEnvironmentVersion),
      link('unreal&version=' + unrealEnvironmentStable + '&channel=stable')];
    assert.deepEqual(await targets(), defaults);
    const otherTargets = projects.getByText('Editor versions and earlier targets', { exact: true });
    assert.ok((await otherTargets.boundingBox()).height >= 44);
    await otherTargets.scrollIntoViewIfNeeded();
    await otherTargets.tap();
    const previewTarget = projects.getByRole('link', { name: 'Download Unreal 5.9 Preview flight project' });
    await previewTarget.waitFor();
    assert.deepEqual(await targets(), [...defaults, link('unity&version=6000.7.0f1'), link('unity&version=6000.6.12f1'),
      link('unreal&version=' + previousEditors.unreal + '&channel=stable'),
      link('unreal-preview&version=' + unrealEnvironmentPreview + '&channel=preview'), link('godot&version=' + previousEditors.godot)]);
    await otherTargets.tap();
    await previewTarget.waitFor({ state: 'hidden' });
    const privateGame = page.frameLocator('iframe');
    await privateGame.locator('#trial-go').waitFor();
    assert.equal(await privateGame.locator('#trial-title').textContent(), fields.courseTitle);
    await page.goto(origin + path + '?timeline=' + version);
    await page.getByLabel('Add a flight time trial').check();
    await page.getByLabel('Course title').fill(fields.courseTitle);
    await page.getByLabel('Time allowance').selectOption(fields.coursePace);
    await page.locator('[data-course-clear]').click();
    await page.locator('[data-course-editor] canvas').tap();
    await page.locator('[data-course-add]').click();
    const points = page.locator('[data-course-points] input');
    for (const [index, coordinate] of ['3', '0', '6', '0'].entries()) await points.nth(index).fill(coordinate);
    assert.match(await page.locator('[data-course-summary]').textContent(), /2 checkpoints · 6 m/u);
    await page.getByLabel('Build format').selectOption('yes');
    await page.getByRole('button', { name: 'Build Three.js revision' }).click();
    await page.waitForURL(/\/play$/u);
    play = new URL(page.url()).pathname;
    await page.close();
  } else play = await post(builder, fields);
  assert.equal(store.revisionWebBuild(id, play.split('/').at(-2)).build.provenance.files['flight-course.json'], digest);
  const revision = play.slice(0, -5);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Creator', evidence: 'Checked the route.' });
  await post(revision + '/publish', {});
  if (!browser) return;
  const offline = await screen();
  const file = join(root, 'game.html');
  await writeFile(file, Buffer.from(await (await send(play + '/export?format=html')).arrayBuffer()));
  await offline.context().setOffline(true);
  offline.on('request', req => { if (/^https?:/u.test(req.url())) errors.push(req.url()); });
  await offline.goto(pathToFileURL(file).href);
  await offline.locator('#trial-card [data-film]').tap();
  await offline.locator('#shot-frame').selectOption('square');
  await offline.locator('#start-shot').tap();
  const right = offline.locator('[data-direction="right"]');
  const box = await right.boundingBox();
  await offline.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await offline.mouse.down();
  await offline.locator('#trial-title').filter({ hasText: 'Course complete' }).waitFor();
  await offline.mouse.up();
  const take = offline.locator('#shot-preview');
  await take.waitFor();
  assert.deepEqual(await take.evaluate(async v => {
    await v.play();
    v.pause();
    return [v.videoWidth, v.videoHeight];
  }), [960, 960]);
  const [shot] = await Promise.all([offline.waitForEvent('download'), offline.locator('#download-shot').tap()]);
  const bytes = await readFile(await shot.path());
  assert.ok(bytes.length > 1000);
  assert.match(shot.suggestedFilename(), /^GameBrain-shot\.(webm|mp4)$/u);
  await offline.locator('#close-shot').tap();
  assert.match(await offline.locator('#trial-best').textContent(), /Session best/u);
  await offline.locator('#trial-exit').tap();
  await offline.locator('#trial-enter').tap();
  await offline.locator('#trial-go').tap();
  await offline.locator('#trial-pause').tap();
  await offline.locator('#trial-retry').tap();
  await offline.locator('#trial-message').filter({ hasText: 'Steer' }).waitFor();
  assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth), 390);
  await offline.close();
  const listing = '/releases/' + store.catalog()[0].id;
  const viewer = await screen();
  let attempts = 0;
  await viewer.route(origin + listing + '/experience', route => {
    if (new URLSearchParams(route.request().postData()).get('phase') === 'complete' && ++attempts === 1) {
      return route.fulfill({ status: 503 });
    }
    return route.continue();
  });
  const report = phase => viewer.waitForResponse(response => new URL(response.url()).pathname === listing + '/experience' &&
    response.status() === 204 && new URLSearchParams(response.request().postData()).get('phase') === phase);
  await viewer.goto(origin + listing + '/play');
  const game = viewer.frameLocator('iframe');
  await game.locator('#trial-go').waitFor();
  assert.equal(await game.locator('#trial-card [data-film]').isVisible(), false);
  const audience = () => store.audience.projectReport(id).releases[0];
  await Promise.all([report('start'), game.locator('#trial-go').click()]);
  await viewer.keyboard.press('KeyM');
  assert.equal(await game.locator('#flight-map').isVisible(), false);
  assert.deepEqual([audience().starts, audience().completions], [1, 0]);
  await Promise.all([viewer.waitForResponse(response => response.status() === 503), viewer.keyboard.down('ArrowRight')]);
  await viewer.keyboard.up('ArrowRight');
  await game.locator('#trial-title').filter({ hasText: 'Course complete' }).waitFor();
  assert.equal(audience().completions, 0);
  await game.locator('#trial-go').click();
  await Promise.all([report('complete'), viewer.keyboard.down('ArrowRight')]);
  await viewer.keyboard.up('ArrowRight');
  await game.locator('#trial-title').filter({ hasText: 'Course complete' }).waitFor();
  assert.deepEqual([audience().starts, audience().completions], [1, 1]);
  assert.equal(attempts, 2);
  assert.deepEqual(errors.filter(error => !(error.startsWith(origin + listing + '/experience ') && error.includes('503'))), []);
});

function flightTime(course, profile) {
  const run = newFlight();
  while (run.status === 'ready' || run.status === 'running') {
    const [e, n] = course.gates[run.reached];
    const wind = sampleWind(profile, sampleEnvironment(profile, run.elapsed), run.east, run.north);
    const length = Math.hypot(e - run.east, n - run.north);
    fly(course, run, { east: (e - run.east) / length, north: (n - run.north) / length }, wind, 0.05, () => true);
  }
  assert.equal(run.status, 'finished');
  return run.elapsed;
}

async function playPacked(executable, root, directory, game) {
  const pack = join(root, 'trial.pck');
  const probe = fileURLToPath(new URL('./fixtures/godot-' + game + '.gd', import.meta.url));
  const run = async args => {
    const { stdout, stderr } = await promisify(execFile)(executable, ['--headless', ...args], { cwd: root, timeout: 30_000, windowsHide: true });
    assert.doesNotMatch(stdout + stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
    return stdout;
  };
  await run(['--path', directory, '--import']);
  await run(['--path', directory, '--export-pack', process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop', pack]);
  const output = await run(['--main-pack', pack, '--script', probe]);
  return JSON.parse(output.match(/(?:FLIGHT_ALTERNATE|LAUNCH_RESULT) (.+)/u)[1]);
}

function launchMotion(profile) {
  const hull = launchHull(0, 0, profile.waterLevel), rescue = rescueRun(0, 0);
  const waves = environmentWaves(profile.seed);
  for (let i = 0; i < 120; i++) {
    const state = sampleEnvironment(profile, i / 60);
    advanceLaunch(hull, 1 / 60, i < 90 ? 1 : 0, i < 90 ? 0 : 1, state,
      (x, z) => sampleWater(profile, waves, state, x, -z));
    guideRescue(rescue, hull, state, 1 / 60);
  }
  return [hull.x, hull.z, hull.y, hull.pitch, hull.roll, hull.heading, hull.speed, rescue.rafts[0].x, rescue.rafts[0].z];
}

test('phone-width private player opens a scoped Android draft from the game being played', {
  skip: !chrome || !['linux', 'win32'].includes(process.platform), timeout: 60_000
}, async t => {
  const { path, root, store, id, project, origin, scratch, post, runner, playerGames, cookie, launch, send } =
    await worldStudio(t, { desktop: process.execPath });
  const version = new URL(await post(path, { title: 'Phone rehearsal', timeline: JSON.stringify(environmentDefaults) }), origin)
    .searchParams.get('timeline');
  const play = await post(path + '/' + version + '/browser', { label: 'Beacon patrol', atSea: 'yes', portable: 'yes' });
  const workspace = join(root, 'workspace');
  await mkdir(workspace);
  const scope = { workspace, mode: 'mission', agentIds: [godotSpecialist.id], actions: ['build', 'test'] };
  store.missions.saveScope(id, scope);
  const sourceId = play.split('/').at(-2);
  const manifest = webBuildFingerprint(store.revisionWebBuild(id, sourceId).build);
  const unavailable = await (await send(play)).text();
  assert.match(unavailable, /running test emulator/u);
  assert.doesNotMatch(unavailable, /direct=android/u);
  assert.equal((await send(play + '?direct=android', { scopeId: store.missions.scope(id).id, platform: 'android',
    requestId: randomUUID(), manifest })).status, 409);
  runner.freezePlayerAndroid = source => withPlayerProject({ ...playerGames, scratchRoot: scratch, android: true }, source, async directory => {
    const { startupMarker } = JSON.parse(await readFile(join(directory, 'gamebrain-godot.json')));
    return { ...await draftGodotPackageCheck(directory, 'android', { expectedLog: startupMarker }),
      playerApplicationId: playerApplicationId(source.manifest), expectedVersion: '4.7.fixture', sourceSha256: '1'.repeat(64),
      plannedEmulator: { serial: 'emulator-5584', api: 30, abi: 'x86_64' } };
  });
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  page.setDefaultTimeout(10000);
  await page.goto(origin + play);
  const panel = page.getByText('Build an Android test APK', { exact: true });
  await center(panel);
  await panel.tap();
  const draft = page.getByRole('button', { name: 'Draft Android build and test' });
  await center(draft);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await draft.tap();
  await page.waitForURL(origin + project + '/missions/*');
  await page.getByText('Emulator emulator-5584', { exact: false }).first().waitFor();
  assert.ok((await page.locator('body').innerText()).includes(playerApplicationId(manifest)));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const latest = store.missions.playerAndroid(id, sourceId);
  assert.equal(latest.state, 'draft');
  assert.equal(latest.revisionId, null);
  await page.goto(origin + play);
  await page.getByRole('link', { name: 'Latest Android mission · Review draft' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Download private test APK' }).count(), 0);
  await page.close();
});

const androidGodot = process.env.GAMEBRAIN_TEST_PLAYER_ANDROID;
const apkGodot = !androidGodot && process.env.GAMEBRAIN_TEST_PLAYER_APK;
test('a private story, boat or flight builds for the reviewed Android emulator' +
  (androidGodot ? '' : apkGodot ? ' with signed APKs and simulated ADB' : ' with simulated SDK and APK'),
{ skip: process.platform !== 'linux', timeout: 420_000 }, async t => {
  const tools = await mkdtemp(join(tmpdir(), 'gamebrain-player-sdk-'));
  t.after(() => rm(tools, { recursive: true, force: true }));
  const tool = name => join(tools, name + '.mjs');
  const mode = value => writeFile(join(tools, 'mode'), value);
  const realPack = !androidGodot && !apkGodot && process.env.GAMEBRAIN_TEST_PLAYER_PACK;
  const android = androidGodot ? androidWorkerTools() :
    { adb: tool('adb'), serial: 'emulator-5584', aapt2: apkGodot ? process.env.GAMEBRAIN_ANDROID_AAPT2 : tool('aapt2'),
      apksigner: apkGodot ? process.env.GAMEBRAIN_ANDROID_APKSIGNER : tool('apksigner') };
  if (!androidGodot) {
    const fixture = new URL('../fixtures/android-player-worker.mjs', import.meta.url);
    const program = '#!/usr/bin/env node\nimport ' + JSON.stringify(fixture.href) + ';\n';
    for (const name of apkGodot ? ['adb'] : ['godot', 'adb', 'aapt2', 'apksigner']) await writeFile(tool(name), program, { mode: 0o700 });
    await mode('normal');
  }
  assert.ok(android?.aapt2 && android?.apksigner, 'Set the required Android SDK tool paths and emulator for device tests.');
  const { path, root, store, id, other, project, origin, scratch, storageDirectory, post, send, read, playerGames, runner, cookie, launch } =
    await worldStudio(t, { desktop: androidGodot || apkGodot || tool('godot'), android });
  const workspace = join(root, 'unrelated');
  await mkdir(workspace);
  await writeFile(join(workspace, 'project.godot'), 'unrelated workspace');
  const scope = { workspace, mode: 'mission', actions: ['build', 'test'], agentIds: [godotSpecialist.id] };
  const version = new URL(await post(path, { title: 'Night watch', timeline: JSON.stringify(environmentDefaults) }), origin).searchParams.get('timeline');
  const builder = path + '/' + version + '/browser';
  const plain = await post(builder, { label: 'Harbor' });
  const rain = structuredClone(environmentDefaults);
  rain.keyframes[0].rain = 29;
  const alternateVersion = new URL(await post(path, { title: 'Rain', timeline: JSON.stringify(rain) }), origin).searchParams.get('timeline');
  const boat = await post(builder, { label: 'Harbor rescue', atSea: 'yes', portable: 'yes', alternateVersion });
  // The flight probe checks opposing inputs in still air, then races in the crosswind.
  const calm = structuredClone(environmentDefaults);
  for (const key of calm.keyframes) Object.assign(key, { windEast: 0, windNorth: 0, gust: 0 });
  const calmVersion = new URL(await post(path, { title: 'Still air', timeline: JSON.stringify(calm) }), origin).searchParams.get('timeline');
  const flight = await post(path + '/' + calmVersion + '/browser', { label: 'Gull', flightGame: 'yes', courseTitle: 'Gull', coursePace: 'easy', alternateVersion,
    courseGates: JSON.stringify([[3, 0], [3, 8], [12, 8], [12, 0]]) });
  const game = storyGame({ title: 'Fog signals', theme: 'harbor', objective: 'Lead the ferry home.', ending: 'Safe in port.', endingSound: 'bell',
    turns: ['A wave rolls in.', 'The fog closes.', 'Port lights glimmer.'].map((scene, i) =>
      ({ scene, sound: 'wave', advance: 'Hold course ' + i, mistake: 'Turn ' + i, setback: 'Lost the signal.' })) });
  const storyId = await playerGames.webBuilds.assemble([{ path: 'index.html', content: Buffer.from(game) }], build =>
    store.addRevision(id, { label: 'Fog signals', destination: 'browser', notes: 'Story' }, null, null, { ...build, modelTrial: { storyVersion: 1 } }));
  const story = project + '/revisions/' + storyId + '/play';
  const preview = async url => (await send(url)).text();
  const revision = url => url.split('/').at(-2);
  const buildFor = url => store.revisionWebBuild(id, revision(url)).build;
  const target = url => url + '?direct=android';
  const fields = url => ({ scopeId: store.missions.scope(id)?.id, requestId: randomUUID(), platform: 'android', manifest: webBuildFingerprint(buildFor(url)) });
  const details = url => store.missions.details(id, url.split('/').at(-1));
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const run = async url => {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    return details(url).tasks[0];
  };
  assert.doesNotMatch(await preview(plain), /Build an Android test APK/u);
  assert.match(await preview(story), /Allow Build and Test for the Local Godot worker/u);
  store.missions.saveScope(id, { ...scope, actions: ['build'] });
  const old = fields(boat);
  assert.equal((await send(target(boat), old)).status, 409);
  store.missions.saveScope(id, scope);
  assert.equal((await send(target(boat), old)).status, 409);
  assert.equal((await send(target(boat), fields(boat), false)).status, 401);
  assert.equal((await send(target(boat), { ...fields(boat), manifest: '0'.repeat(64) })).status, 409);
  assert.equal((await send(target(boat), { ...fields(boat), platform: 'linux' })).status, 409);
  assert.equal((await send(target(plain), fields(plain))).status, 409);
  store.missions.saveScope(other, scope);
  assert.equal((await send(target(boat.replace(id, other)), { ...fields(boat), scopeId: store.missions.scope(other).id })).status, 404);
  const ids = new Set();
  for (const play of [story, boat, flight]) {
    const auto = play === flight;
    if (auto) store.missions.saveScope(id, { ...scope, mode: 'yolo' });
    const page = await preview(play);
    assert.ok(page.includes((auto ? 'Start' : 'Draft') + ' Android build and test'));
    const form = page.match(/<form method="post" action="[^"]+\?direct=android">([\s\S]*?)<\/form>/u)[1];
    const request = Object.fromEntries([...form.matchAll(/name="(\w+)" value="([^"]+)"/gu)].map(([, key, value]) => [key, value]));
    assert.deepEqual(request, { ...fields(play), requestId: request.requestId });
    const app = playerApplicationId(request.manifest);
    const kit = await projectFiles(await send(play + '/export?format=' + (play === story ? 'godot-story' : 'godot')),
      play === story ? 'story' : play === boat ? 'launch' : 'flight');
    assert.ok(kit.get('export_presets.cfg').includes('package/unique_name="' + app + '"'));
    assert.ok(kit.get('project.godot').includes('textures/vram_compression/import_etc2_astc=true'));
    assert.ok(kit.get('project.godot').includes('config/icon="res://player-icon.svg"'));
    assert.ok(kit.has('player-icon.svg'));
    for (const layer of ['player-symbol.svg', 'player-sky.svg', 'player-themed.svg']) {
      assert.ok(kit.has(layer) && kit.get('export_presets.cfg').includes('="res://' + layer + '"'));
    }
    assert.ok(kit.get('project.godot').includes('import/use_multiple_threads=false'));
    ids.add(app);
    const url = await post(target(play), request);
    assert.equal(await post(target(play), request), url);
    const mission = details(url);
    assert.equal(mission.tasks.length, 1);
    const plan = JSON.parse(mission.tasks[0].input).godotPackage;
    assert.equal(plan.playerApplicationId, app);
    assert.equal(plan.plannedEmulator.serial, android.serial);
    assert.equal(plan.presetHash, digest(kit.get('export_presets.cfg')));
    assert.equal(plan.expectedLog, plan.startupMarker);
    if (apkGodot) await writeFile(join(tools, 'application.json'), JSON.stringify({ id: app, startupMarker: plan.startupMarker }));
    assert.ok((await preview(url)).includes(play));
    assert.ok((await preview(play)).includes(url));
    if (!auto) {
      assert.equal(await worker.tick(), false);
      await post(url + '/authorize', { mode: 'mission', reviewed: mission.reviewKey });
    }
    const task = await run(url);
    assert.equal(task.run_state, 'completed', task.answer);
    assert.match(task.answer, /matched the reviewed game data and resource references/u);
    const latest = store.missions.playerAndroid(id, revision(play));
    assert.equal(latest.outcome, 'passed');
    assert.ok(latest.revisionId, task.last_error || task.answer);
    assert.equal(store.missions.playerDesktop(id, revision(play)), undefined);
    const evidence = store.revisionBuildEvidence(id, latest.revisionId);
    assert.equal(evidence.application.id, app);
    assert.deepEqual(evidence.application.abis.toSorted(), ['arm64-v8a', 'x86_64']);
    assert.match(evidence.application.certificateSha256, /^[a-f0-9]{64}$/u);
    assert.equal(evidence.jobId, task.delivery_id);
    const base = project + '/revisions/' + latest.revisionId;
    const download = base + '/android-apk';
    assert.ok((await preview(play)).includes(download));
    assert.ok((await preview(url)).includes(download));
    assert.equal((await read(download)).status, 401);
    assert.equal((await send(download.replace(id, other))).status, 404);
    const apk = await send(download);
    assert.equal(apk.status, 200);
    const bytes = Buffer.from(await apk.arrayBuffer());
    assert.equal(digest(bytes), evidence.artifacts.find(file => file.path === 'game.apk').sha256);
    if (apkGodot || androidGodot) {
      const saved = join(tools, 'download.apk');
      await writeFile(saved, bytes);
      const { stdout } = await promisify(execFile)(android.apksigner, ['verify', '--print-certs', saved]);
      assert.ok(stdout.includes('certificate SHA-256 digest: ' + evidence.application.certificateSha256));
      t.diagnostic(app + ' · ' + bytes.length + ' bytes · signature verified after private download');
      await rm(saved);
    }
    await post(base + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Tested startup.' });
    assert.equal((await send(base + '/publish', {})).status, 409);
    assert.equal(webBuildFingerprint(buildFor(play)), request.manifest);
    if (realPack) {
      const script = play === story ? '../src/story-godot/smoke.gd' : play === boat ? './fixtures/godot-launch.gd' : './fixtures/godot-flight.gd';
      const { stdout, stderr } = await promisify(execFile)(realPack, ['--headless', '--main-pack', join(tools, 'mobile.pck'),
        '--script', fileURLToPath(new URL(script, import.meta.url)), ...(play === story ? ['--fixed-fps', '60'] : [])],
      { cwd: tools, timeout: 45_000 });
      assert.doesNotMatch(stdout + stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      if (play === story) {
        assert.match(stdout, /Story checks passed: \d+ checks, 3 decisions, harbor/u);
        t.diagnostic(stdout.match(/Story checks passed:.+/u)[0]);
      } else if (play === boat) {
        const result = JSON.parse(stdout.match(/LAUNCH_RESULT (.+)/u)[1]);
        assert.deepEqual(result.crews, [0, 1, 2, 3]);
        assert.ok(result.finish > 0 && result.restore && result.bow && result.cleared);
        assert.equal(result.alternate, 29);
        t.diagnostic('Android resource pack · rescued all crews in ' + result.finish.toFixed(2) + ' s');
      } else {
        const result = JSON.parse(stdout.match(/FLIGHT_ALTERNATE (.+)/u)[1]);
        assert.equal(result.beacons, 4);
        assert.equal(result.result, 'finished');
        assert.ok(Math.abs(result.elapsed - flightTime(JSON.parse(kit.get('flight-course.json')), rain)) < 1 / 90);
        t.diagnostic('Android resource pack · four beacons in ' + result.elapsed.toFixed(2) + ' s');
      }
    }
    t.diagnostic((androidGodot ? 'Android emulator' : apkGodot ? 'Signed debug APK, simulated ADB' :
      realPack ? 'Native Godot pack, simulated SDK' : 'Fixture') + ' · ' + plan.startupMarker);
  }
  assert.equal(ids.size, 3);
  if (realPack) assert.equal((await readFile(join(tools, 'packs'), 'utf8')).trimEnd().split('\n').length, 3);
  if (chrome) {
    const browser = await launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ url: origin, name, value }]);
    await page.goto(origin + story);
    await page.getByRole('link', { name: 'Download private test APK' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.close();
  }
  if (!androidGodot && !apkGodot) {
    const installs = async () => (await readFile(join(tools, 'installations'), 'utf8')).trimEnd().split('\n');
    assert.equal((await installs()).length, 6);
    await mode('unsupported-abi');
    assert.equal((await send(target(story), fields(story))).status, 409);
    for (const [fault, message] of [['changed-api', /emulator, API or ABI changed/u],
      ['wrong-app', /application ID differs/u], ['missing-arm', /include both arm64-v8a/u],
      ['missing-data', /story\.json/u], ['changed-data', /story\.json/u], ['extra-data', /alternate-weather\.json/u],
      ['duplicate-data', /story\.json/u], ['missing-sound', /sounds\/bell\.wav/u],
      ['occupied', /existing installation/u], ['crash', /startup error/u]]) {
      await mode('normal');
      const draft = await post(target(story), fields(story));
      await mode(fault);
      const task = await run(draft);
      assert.equal(task.run_state, 'failed', task.answer);
      assert.match(task.answer, message);
      assert.equal(store.missions.playerAndroid(id, storyId).revisionId, null);
      assert.doesNotMatch(await preview(story), /Download private test APK/u);
      assert.equal((await installs()).length, fault === 'crash' ? 8 : 6);
    }
    assert.ok((await installs()).at(-1).startsWith('uninstall '));
    await mode('normal');
  }
  const original = buildFor(boat);
  const stale = await post(target(boat), fields(boat));
  await writeFile(join(storageDirectory, original.id, 'index.html'), 'changed');
  assert.equal((await run(stale)).run_state, 'failed');
  assert.equal(store.missions.playerAndroid(id, revision(boat)).revisionId, null);
  assert.equal((await send(target(boat), fields(boat))).status, 409);
  assert.deepEqual(store.catalog(), []);
  assert.deepEqual(await readdir(scratch), []);
  assert.deepEqual(await readdir(workspace), ['project.godot']);
  assert.equal(await readFile(join(workspace, 'project.godot'), 'utf8'), 'unrelated workspace');
});

async function attachPlayerFilms({ id, root, store, playerGames }, pairs) {
  const {assembleCinematics, cinematicSource} = await import('../src/game-cinematics.mjs');
  const {parseCaptions} = await import('../src/captions.mjs');
  const {webBuilds, libraryFiles} = playerGames;
  const reel = 'private-shot-' + randomUUID() + '.mp4';
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-nostdin',
    '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=330',
    '-c:v', 'libx264', '-c:a', 'aac', '-t', '1.4', '-threads', '1', join(root, reel)], {windowsHide:true, timeout:12000});
  const importer = createLibraryFiles({sourceDirectory:root, storageDirectory:join(root, 'library')});
  const {assetId, versionId} = await importer.attach(reel, source => store.library.save(null,
    { title: 'Take', label: 'For the opening', credit: 'Private production' }, source));
  store.library.pin(id, assetId, versionId);
  const captions = parseCaptions({label:'English', language:'en', cues:'00:00.000 --> 00:01.100\nWatch the light.'});
  const scenes = new Map([[versionId, {durationSeconds:1.4, captions}]]);
  const ids = [];
  for (const [revisionId, when0] of pairs) {
    const {build} = store.revisionWebBuild(id, revisionId);
    const source = await cinematicSource(webBuilds, build);
    const fields = { label: 'Cut', fingerprint: source.fingerprint, when0, clip0: versionId };
    ids.push(await assembleCinematics({projectId:id, revisionId, build, source, fields, store, webBuilds, libraryFiles, scenes},
      (_label,movie) => store.addRevision(id,{destination:'browser',label:'With movie ' + when0,notes:'First cut'}, null,null,movie)));
  }
  store.library.unpin(id, versionId);
  return ids;
}

const webGodot = process.env.GAMEBRAIN_TEST_GODOT_WEB;
test('an owner builds and checks a saved game as a private Godot Web revision',
  { skip: !chrome || !['linux', 'win32'].includes(process.platform), timeout: 180000 }, async t => {
  const {project, id, other, root, scratch, store, runner, playerGames, send, read, post} =
    await worldStudio(t, {desktop:webGodot ?? process.execPath, playerWeb:true});
  const workspace = join(root, 'unrelated');
  await mkdir(workspace);
  await writeFile(join(workspace, 'project.godot'), 'do not open');
  const {challenge} = await import('../src/rule-lab/starter.mjs');
  const {levelKind} = await import('../src/levels/kinds.mjs');
  const {id: rule} = store.workflows.rules.start(id, {key:'puzzle', fields:challenge('puzzle').game.settings, request:randomUUID()});
  const rules = await post(project + '/workspace/' + rule + '/rules-build', {label:'Switch room'});
  const puzzle = store.workflows.ruleGames.built(id, rule);
  const base = project + '/revisions/';
  const player = revision => base + revision + '/play';
  const target = revision => player(revision) + '?direct=web';
  const preview = async url => (await send(url)).text();
  assert.ok((await preview(rules)).includes(player(puzzle) + '#web-game'));
  assert.ok((await preview(player(puzzle))).includes('Local Godot worker and Browser Playtest Specialist'));
  const scope = {workspace, agentIds:[godotSpecialist.id, browserQaSpecialist.id], actions:['build','test'], mode:'mission'};
  const fields = (revision, profile) => ({profile, requestId:randomUUID(), platform:'web',
    scopeId:store.missions.scope(id).id, manifest:webBuildFingerprint(store.revisionWebBuild(id, revision).build)});
  store.missions.saveScope(id, {...scope, agentIds:[godotSpecialist.id]});
  assert.equal((await send(target(puzzle), fields(puzzle, 'desktop'))).status, 409);
  store.missions.saveScope(id, scope);
  store.missions.saveScope(other, scope);
  const request = fields(puzzle, 'desktop');
  assert.equal((await send(target(puzzle), request, false)).status, 401);
  assert.equal((await send(target(puzzle).replace(id, other), {...request, scopeId:store.missions.scope(other).id})).status, 404);
  assert.equal((await send(target(puzzle), {...request, manifest:'0'.repeat(64)})).status, 409);
  const copy = store.addRevision(id, {label:'Mirror', notes:'No kit', destination:'browser'}, null, null, store.revisionWebBuild(id,puzzle).build);
  assert.equal((await send(target(copy), request)).status, 409);
  assert.doesNotMatch(await preview(player(copy)), /direct=web/);
  const tasks = url => store.missions.details(id, url.split('/').at(-1));
  const worker = createMissionWorker({missions:store.missions, runner, interval:0});
  if (!webGodot) runner.freezePlayerWeb = source => withPlayerProject({...playerGames, scratchRoot:scratch, webOnly:true},
    source, async directory => {
      const settings = JSON.parse(await readFile(join(directory, 'gamebrain-godot.json')));
      return {expectedVersion:'4.8.fixture', preset:'Web', script:settings.smokeScript, startupMarker:settings.startupMarker,
        sourceSha256:'1'.repeat(64), presetHash:'2'.repeat(64), settingsHash:'3'.repeat(64)};
    });
  const list = [[puzzle, 'desktop']];
  const ruleChecks = new Set([puzzle]);
  if (webGodot && process.env.GAMEBRAIN_TEST_STARTER_EXPORTS === 'all') {
    for(const key of ['tactics','squad','survival','runmap','racing']) {
      const {id: workflow} = store.workflows.rules.start(id, {key, fields:challenge(key).game.settings, request:randomUUID()});
      await post(project + '/workspace/' + workflow + '/rules-build', {label:'Ready ' + key});
      const revision = store.workflows.ruleGames.built(id,workflow);
      ruleChecks.add(revision);
      list.push([revision,'desktop']);
    }
  }
  let platformer;
  if (webGodot) {
    const level = store.levels.save(id,{id:randomUUID(),workflow:null,previous:null,copied:null,data:levelKind('scroll').initial,sources:[]});
    const saved = await send(project+'/levels/'+level.id+'/build', {data:JSON.stringify({label:'Over the water'})});
    assert.equal(saved.status,201);
    platformer = (await saved.json()).id;
    list.push([platformer, 'desktop'], [platformer, 'phone']);
  }
  if (process.env.GAMEBRAIN_TEST_FFMPEG) {
    const level = store.levels.save(id, {id:randomUUID(),workflow:null,previous:null,copied:null,data:levelKind('stealth').initial,sources:[]});
    const saved = await send(project+'/levels/'+level.id+'/build', {data:JSON.stringify({label:'Patrol'})});
    assert.equal(saved.status, 201);
    const [film] = await attachPlayerFilms({id, root, store, playerGames}, [[(await saved.json()).id, 'alert']]);
    list.push([film,'phone']);
    if (webGodot) {
      const [switchFilm] = await attachPlayerFilms({id, root, store, playerGames}, [[puzzle,'first-switch']]);
      ruleChecks.add(switchFilm);
    }
  }
  if (webGodot) for (const revision of ruleChecks) list.push([revision, 'phone']);
  for (const [revision, profile] of list) {
    const auto = profile === 'phone';
    if (auto) store.missions.saveScope(id, {...scope, mode:'yolo'});
    const page = await preview(player(revision));
    assert.ok(page.includes((auto ? 'Start' : 'Draft') + ' Web build and test'));
    const html = page.match(/<form method="post" action="[^"]+\?direct=web">([\s\S]+?)<\/form>/u)[1];
    const form = Object.fromEntries([...html.matchAll(/name="(\w+)" value="([^"]+)"/gu)].map(([, k, v]) => [k, v]));
    assert.ok(html.includes('value="' + profile + '"'));
    const body = {...form, profile};
    assert.deepEqual(body, {...fields(revision, profile), requestId:body.requestId});
    const url = await post(target(revision),body);
    const mission = tasks(url);
    assert.equal(mission.tasks.length, 2);
    assert.ok((await preview(url)).includes(player(revision)));
    assert.ok((await preview(player(revision))).includes(url));
    if (!auto) {
      assert.equal(await post(target(revision),body),url);
      assert.equal((await send(target(revision), {...body, profile:'phone'})).status,409);
      assert.equal(await worker.tick(),false);
      if (!webGodot) continue;
      await post(url + '/authorize', {mode:'mission', reviewed:mission.reviewKey});
    }
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    const first = tasks(url).tasks[0];
    if (!webGodot) {
      assert.equal(first.run_state,'failed');
      assert.equal(store.missions.playerWeb(id,revision).revisionId,null);
      continue;
    }
    assert.equal(first.run_state,'completed',first.answer);
    assert.equal(store.missions.playerWeb(id,revision).revisionId,null);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    const check = tasks(url).tasks[1];
    assert.equal(check.run_state,'completed',check.answer);
    const latest = store.missions.playerWeb(id,revision);
    assert.equal(latest.outcome,'passed',check.answer);
    const saved = store.revisionWebBuild(id,latest.revisionId).build;
    assert.equal(saved.provenance.tool,'godot');
    assert.equal(saved.provenance.sourceSha256,JSON.parse(first.input).godotWeb.sourceSha256);
    assert.equal(webBuildFingerprint(store.revisionWebBuild(id,revision).build),body.manifest);
    const report = store.browserQaJobs.get(id,latest.report);
    assert.equal(report.profile,profile);
    const original = store.revisionWebBuild(id,revision).build;
    assert.equal(report.steps[1].operation, profile === 'phone' ? 'tap' : 'click');
    if (ruleChecks.has(revision)) {
      assert.equal(report.steps[2].value, 'First action accepted.');
      assert.equal(report.steps.length, original.cinematic ? 3 : 5);
      if (!original.cinematic) assert.equal(report.steps.at(-1).value, 'Opening restored.');
    } else {
      assert.equal(report.steps.at(-1).value, revision === platformer ? 'Jump started.' : 'Decoy launched.');
    }
    assert.ok(report.image);
    assert.ok((await preview(url)).includes(player(latest.revisionId)));
    assert.ok((await preview(player(revision))).includes(player(latest.revisionId)));
    assert.ok((await preview(player(latest.revisionId))).includes(player(revision) + '#web-game'));
    const signedOut = await read(player(latest.revisionId));
    assert.equal(signedOut.status,303);
    assert.equal(signedOut.headers.get('location'),'/studio/sign-in');
    t.diagnostic([profile, saved.provenance.version, check.answer].join(' '));
  }
  assert.deepEqual(store.catalog(),[]);
  assert.deepEqual(await readdir(scratch),[]);
  assert.deepEqual(await readdir(workspace),['project.godot']);
  assert.equal(await readFile(join(workspace,'project.godot'),'utf8'),'do not open');
});

const desktopGodot = process.env.GAMEBRAIN_TEST_PLAYER_DESKTOP;
test('a private story, boat or flight ' + (desktopGodot ? 'builds and passes independent desktop startup' : 'stages only approved desktop sources'),
  { skip: !['linux', 'win32'].includes(process.platform), timeout: 300_000 }, async t => {
  const { path, project, id, other, root, storageDirectory, scratch, store, send, post, read, origin, runner, playerGames } =
    await worldStudio(t, { desktop: desktopGodot ?? process.execPath });
  const workspace = join(root, 'unrelated-workspace');
  await mkdir(workspace);
  await writeFile(join(workspace, 'project.godot'), 'never use this project');
  const platform = runner.godotDesktopPlatform;
  const system = platform === 'windows' ? 'Windows' : 'Linux';
  const scope = { workspace, agentIds: [godotSpecialist.id, desktopStartupSpecialist.id], actions: ['build', 'test'], mode: 'mission' };
  const profile = new URL(await post(path, { title: 'Twin cliffs', timeline: JSON.stringify(environmentDefaults) }), origin);
  const builder = path + '/' + profile.searchParams.get('timeline') + '/browser';
  const plain = await post(builder, { label: 'Environment only' });
  const boat = await post(builder, { label: 'The launch', atSea: 'yes', portable: 'yes' });
  const flight = await post(builder, { label: 'Windward', flightGame: 'yes', courseTitle: 'Windward', coursePace: 'expert',
    courseGates: JSON.stringify([[3, 0], [3, 8], [12, 8], [12, 0]]) });
  const game = storyGame({ title: 'Night watch', theme: 'harbor', objective: 'Lead the ferry home.', ending: 'Safe in port.', endingSound: 'bell',
    turns: ['A wave rolls in.', 'The fog closes.', 'Port lights glimmer.'].map((scene, i) =>
      ({ scene, sound: 'wave', advance: 'Hold course ' + i, mistake: 'Turn ' + i, setback: 'Lost the signal.' })) });
  const storyId = await playerGames.webBuilds.assemble([{ path: 'index.html', content: Buffer.from(game) }], build =>
    store.addRevision(id, { label: 'Night watch', destination: 'browser', notes: 'Story' }, null, null, { ...build, modelTrial: { storyVersion: 1 } }));
  const story = project + '/revisions/' + storyId + '/play';
  const {levelKind} = await import('../src/levels/kinds.mjs');
  const {challenge} = await import('../src/rule-lab/starter.mjs');
  const take = store.levels.save(id, { id: randomUUID(), workflow: null, previous: null, copied: null,
    data: levelKind('stealth').initial, sources: [] });
  const browserVersion = await send(project + '/levels/' + take.id + '/build', { data: JSON.stringify({ label: 'Quiet passage' }) });
  assert.equal(browserVersion.status, 201);
  const stealthId = (await browserVersion.json()).id;
  const {id: rule} = store.workflows.rules.start(id, { key: 'puzzle', fields: challenge('puzzle').game.settings, request: randomUUID() });
  const rulePage = await post(project + '/workspace/' + rule + '/rules-build', { label: 'First switch' });
  const puzzleId = store.workflows.ruleGames.built(id, rule);
  const stealth = project + '/revisions/' + stealthId + '/play';
  const puzzle = project + '/revisions/' + puzzleId + '/play';
  const cuts = process.env.GAMEBRAIN_TEST_FFMPEG ? await attachPlayerFilms({id, root, store, playerGames},
    [[stealthId, 'alert'], [puzzleId, 'first-switch']]) : [];
  const films = cuts.map(cut => project + '/revisions/' + cut + '/play');
  const preview = async play => (await send(play)).text();
  assert.ok((await preview(rulePage)).includes(puzzle + '#desktop-game'));
  assert.ok((await preview(project + '/levels/' + take.id)).includes(stealth + '#desktop-game'));
  const copy = store.addRevision(id, { label: 'No saved origin', destination: 'browser', notes: 'Same bytes' },
    null, null, store.revisionWebBuild(id, puzzleId).build);
  assert.doesNotMatch(await preview(project + '/revisions/' + copy + '/play'), /Build a desktop game/u);
  for (const play of [stealth, puzzle]) {
    const page = await preview(play);
    assert.match(page, /Allow Build and Test/u);
    assert.doesNotMatch(page, /Build an Android test APK/u);
  }
  const revision = play => play.split('/').at(-2);
  const buildFor = play => store.revisionWebBuild(id, revision(play)).build;
  const target = play => play + '?direct=desktop';
  const fields = play => ({ scopeId: store.missions.scope(id)?.id, requestId: randomUUID(), platform, manifest: webBuildFingerprint(buildFor(play)) });
  const details = url => store.missions.details(id, url.split('/').at(-1));
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  async function runTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
  }
  assert.doesNotMatch(await preview(plain), /Build a desktop game/u);
  assert.match(await preview(boat), /Allow Build and Test/u);
  assert.equal((await send(target(boat), fields(boat), false)).status, 401);
  store.missions.saveScope(id, { ...scope, agentIds: [godotSpecialist.id] });
  assert.equal((await send(target(boat), fields(boat))).status, 409);
  store.missions.saveScope(id, scope);
  const draft = fields(boat);
  assert.equal((await send(target(boat), { ...draft, manifest: '0'.repeat(64) })).status, 409);
  assert.equal((await send(target(boat), { ...draft, platform: 'android' })).status, 409);
  store.missions.saveScope(other, scope);
  assert.equal((await send(target(boat.replace(id, other)), { ...draft, scopeId: store.missions.scope(other).id })).status, 404);
  assert.equal((await send(target(plain), fields(plain))).status, 409);
  if (!desktopGodot) {
    // Exercise the approval boundary and actual source regeneration without an installed editor.
    runner.freezePlayerGame = source => withPlayerProject({ ...playerGames, scratchRoot: scratch }, source, async directory => {
      const settings = JSON.parse(await readFile(join(directory, 'gamebrain-godot.json')));
      if ([stealthId, puzzleId, ...cuts].includes(source.revisionId)) {
        const names = await readdir(directory);
        const rules = [puzzleId, cuts[1]].includes(source.revisionId);
        assert.ok(names.includes(rules ? 'rules.json' : 'course.json'));
        if (cuts.includes(source.revisionId)) {
          const data = JSON.parse(await readFile(join(directory, rules ? 'films.json' : 'course.json')));
          assert.deepEqual((rules ? data : data.films)[0].captions, [[0, 1100, 'Watch the light.']]);
          assert.ok(names.includes('clip-1.ogv') && !names.some(name => /\.(mp4|webm)$/u.test(name)));
        }
        assert.ok(!names.some(name => ['index.html', 'level.json', 'README.md'].includes(name)));
      } else {
        const receipt = JSON.parse(await readFile(join(directory, source.revisionId === storyId ? 'story-build.json'
          : source.revisionId === revision(boat) ? 'launch-build.json' : 'flight-build.json')));
        assert.equal(receipt.browserFingerprint, source.manifest);
      }
      return { platform, expectedVersion: '4.7.fixture', preset: 'Desktop', sourceSha256: '1'.repeat(64), script: settings.smokeScript,
        startupMarker: settings.startupMarker, expectedLog: settings.startupMarker, settingsHash: '2'.repeat(64), presetHash: '3'.repeat(64) };
    });
  }
  assert.equal((await send(target(project + '/revisions/' + copy + '/play'), fields(puzzle))).status, 409);
  await assert.rejects(withPlayerProject({ ...playerGames, scratchRoot: scratch, android: true },
    { projectId: id, revisionId: puzzleId, manifest: fields(puzzle).manifest }, () => assert.fail()), /desktop build/);
  if (films.length) {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(withPlayerProject({ ...playerGames, scratchRoot: scratch },
      { projectId: id, revisionId: cuts[0], manifest: fields(films[0]).manifest, signal: controller.signal },
      () => assert.fail()), /build stopped/);
    assert.deepEqual(await readdir(scratch), []);
  }
  for (const play of [boat, flight, stealth, ...films, puzzle, story]) {
    const auto = play === story || play === puzzle || play === films[1];
    if (auto) store.missions.saveScope(id, { ...scope, mode: 'yolo' });
    const page = await preview(play);
    assert.equal(page.includes('Includes saved film scenes'), films.includes(play));
    assert.ok(page.includes((auto ? 'Start ' : 'Draft ') + system + ' build and test'));
    const form = page.match(/<form method="post" action="[^"]+\?direct=desktop">([\s\S]*?)<\/form>/u)[1];
    const request = Object.fromEntries([...form.matchAll(/name="(\w+)" value="([^"]+)"/gu)].map(([, key, value]) => [key, value]));
    assert.deepEqual(request, { ...fields(play), requestId: request.requestId });
    const url = await post(target(play), request);
    assert.equal(await post(target(play), request), url);
    if (play === boat) assert.equal((await send(target(flight), { ...fields(flight), requestId: request.requestId })).status, 409);
    const mission = details(url);
    assert.equal(mission.tasks.length, 2);
    assert.ok((await preview(url)).includes(play));
    assert.ok((await preview(play)).includes(url));
    assert.equal(await worker.tick(), auto);
    if (!auto && desktopGodot) {
      await post(url + '/authorize', { mode: 'mission', reviewed: mission.reviewKey });
      await runTask();
    }
    if (!desktopGodot && !auto) continue;
    if (auto) {
      await runner.stop();
      assert.equal(await worker.tick(), true);
    }
    const first = details(url).tasks[0];
    if (!desktopGodot) {
      assert.equal(first.run_state, 'failed');
      assert.match(first.answer, /settings changed after review/u);
      assert.equal(store.missions.playerDesktop(id, revision(play)).revisionId, null);
      continue;
    }
    assert.equal(first.run_state, 'completed', first.answer);
    assert.equal(JSON.parse(first.desktop_check).outcome, 'passed');
    assert.equal(store.missions.playerDesktop(id, revision(play)).revisionId, null);
    await runTask();
    const second = details(url).tasks[1];
    assert.equal(second.run_state, 'completed', second.answer);
    const report = JSON.parse(second.desktop_startup);
    assert.equal(report.outcome, 'passed', report.log);
    const latest = store.missions.playerDesktop(id, revision(play));
    assert.equal(latest.revisionId, report.revisionId);
    const evidence = store.revisionBuildEvidence(id, latest.revisionId);
    assert.equal(evidence.hostedPackage, true);
    assert.equal(evidence.jobId, first.delivery_id);
    const download = project + '/revisions/' + latest.revisionId + '/package';
    assert.ok((await preview(play)).includes(download));
    assert.ok((await preview(url)).includes(download));
    assert.equal((await read(download)).status, 401);
    const packageResponse = await send(download);
    assert.equal(packageResponse.status, 200);
    const archive = await yauzl.fromBufferPromise(Buffer.from(await packageResponse.arrayBuffer()));
    const names = [];
    try { for await (const entry of archive.eachEntry()) names.push(entry.fileName); } finally { archive.close(); }
    assert.ok(names.includes('build/' + evidence.executable), names.join(', '));
    assert.ok(names.includes('build/game.pck') && names.includes('build-evidence.json'));
    assert.equal(webBuildFingerprint(buildFor(play)), request.manifest);
    t.diagnostic(system + ' · ' + report.marker + ' · ' + report.packageSha256);
  }
  assert.deepEqual(store.catalog(), []);
  assert.deepEqual(await readdir(workspace), ['project.godot']);
  assert.equal(await readFile(join(workspace, 'project.godot'), 'utf8'), 'never use this project');
  assert.deepEqual(await readdir(scratch), []);
  const original = buildFor(boat);
  const planned = await post(target(boat), fields(boat));
  await writeFile(join(storageDirectory, original.id, 'index.html'), 'changed');
  await runTask();
  assert.equal(details(planned).tasks[0].run_state, 'failed');
  assert.equal(store.missions.playerDesktop(id, revision(boat)).revisionId, null);
  assert.equal((await send(target(boat), fields(boat))).status, 409);
  assert.deepEqual(await readdir(scratch), []);
});

test('private rescue projects preserve either browser format and the packed Godot rescue plays to completion', { timeout: 100_000 }, async t => {
  const { path, root, id, other, store, send, read, post, origin, scratch, storageDirectory } = await worldStudio(t);
  const save = async (title, profile) => new URL(await post(path, { title, timeline: JSON.stringify(profile) }), origin).searchParams.get('timeline');
  const profile = { ...environmentDefaults, keyframes: environmentDefaults.keyframes.map((frame, i) =>
    ({ ...frame, visibility: [1250, 170, 720, 1100][i], waveHeight: [.75, 1.6, .95, .5][i], rain: [0, 14, 7, 0][i] })) };
  const version = await save('Breakwater Rescue', profile);
  const wet = structuredClone(environmentDefaults);
  wet.keyframes[0].rain = 29;
  const alt = await save('Private storm notes', wet);
  const builder = path + '/' + version + '/browser';
  const plain = await post(builder, { label: 'Free exploration' });
  assert.equal((await send(plain + '/export?format=godot')).status, 404);
  for (const portable of ['no', 'yes']) {
    const play = await post(builder, { label: 'Rescue ' + portable, portable, atSea: 'yes', ...(portable === 'yes' && { alternateVersion: alt }) });
    const url = play + '/export?format=godot';
    const { build } = store.revisionWebBuild(id, play.split('/').at(-2));
    const page = await (await send(play)).text();
    assert.match(page, /Download Godot boat project/u);
    assert.match(page, /format=unreal&amp;version=5\.9\.0&amp;channel=stable/u);
    assert.match(page, /format=unity&amp;version=6000\.7\.1f1/u);
    assert.match(page, /format=unity&amp;version=6000\.7\.0f1/u);
    assert.match(page, /format=unity&amp;version=6000\.6\.12f1/u);
    const download = format => play + '/export?format=' + format;
    for (const format of Object.keys(engines)) {
      assert.ok(page.includes(download(format)));
      assert.equal((await read(download(format))).status, 401);
      assert.equal((await send(download(format).replace(id, other))).status, 404);
    }
    assert.equal((await read(url)).status, 401);
    assert.equal((await send(url.replace(id, other))).status, 404);
    const pinned = store.library.pinnedEnvironment(id, version);
    store.library.unpin(id, version);
    assert.equal((await send(url)).status, 409);
    for (const format of Object.keys(engines)) assert.equal((await send(download(format))).status, 409);
    store.library.pin(id, pinned.timeline.asset_id, version);
    const files = await projectFiles(await send(url), 'launch');
    const receipt = JSON.parse(files.get('launch-build.json'));
    assert.equal(receipt.version, '4.8');
    const prior = await projectFiles(await send(download('unreal&version=5.8.4')), 'launch');
    const archived = JSON.parse(prior.get('environment-unreal.json'));
    assert.equal(archived.version, '5.8.4');
    assert.equal(archived.preview, false);
    assert.equal(archived.browserFingerprint, receipt.browserFingerprint);
    assert.equal(receipt.browserFingerprint, webBuildFingerprint(build));
    assert.equal(receipt.files['environment.json'], build.provenance.files['environment.json']);
    assert.equal(files.size, Object.keys(receipt.files).length + 1);
    for (const [name, hash] of Object.entries(receipt.files)) assert.equal(digest(files.get(name)), hash, name);
    assert.match(files.get('project.godot').toString(), /res:\/\/launch\.tscn/u);
    for (const model of ['launch.glb', 'raft.glb']) assert.equal(files.get(model).toString('ascii', 0, 4), 'glTF');
    assert.deepEqual(JSON.parse(files.get('launch.json')).rafts, rescueRun(0, 0).rafts);
    assert.ok([...files.values()].every(bytes => !bytes.includes('Private storm notes')));
    assert.equal(files.has('alternate-weather.json'), portable === 'yes');
    if (portable === 'yes') assert.deepEqual(JSON.parse(files.get('alternate-weather.json')), wet.keyframes);
    for (const [format, target] of Object.entries(engines)) {
      const project = await projectFiles(await send(download(format)), 'launch');
      const unity = format === 'unity';
      const data = unity ? 'Assets/GameBrain/EnvironmentData/' : 'Content/GameBrainData/';
      const stamp = JSON.parse(project.get(unity ? 'environment-unity.json' : 'environment-unreal.json'));
      assert.equal(stamp.version, target);
      if (!unity) assert.equal(stamp.preview, format === 'unreal-preview');
      assert.equal(stamp.browserFingerprint, receipt.browserFingerprint);
      assert.equal(stamp.convertedSha256, digest(project.get(data + 'scene.json')));
      assert.deepEqual(project.get(data + 'environment.json'), files.get('environment.json'));
      assert.deepEqual(JSON.parse(project.get(data + 'scene.json')).rescue, {
        ...JSON.parse(files.get('launch.json')), moored: false, buildings: false,
        alternate: portable === 'yes' ? wet.keyframes : []
      });
      assert.ok(project.has(unity ? 'Assets/GameBrain/Runtime/RescueRules.cs' : 'Source/GameBrainEnvironment/RescueRules.h'));
      assert.ok(project.has(unity ? 'Assets/GameBrain/Runtime/RescuePlayer.cs' : 'Source/GameBrainEnvironment/RescueStage.cpp'));
      if (!unity) assert.ok(project.has('Source/GameBrainEnvironment/StageControls.h'));
      assert.ok([...project.values()].every(bytes => !bytes.includes('Private storm notes')));
    }
    await t.waitFor(async () => assert.deepEqual(await readdir(scratch), []), { timeout: 3000 });
    const executable = process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT;
    if (executable) {
      const directory = join(root, 'launch-' + portable);
      await mkdir(directory);
      for (const [name, bytes] of files) {
        assert.match(name, /^[\w.-]+$/u);
        await writeFile(join(directory, name), bytes);
      }
      const smoke = await runGodotSmoke({ directory, entry: 'smoke.gd', executable });
      assert.match(smoke.output, /GameBrain launch smoke passed/u);
      if (portable === 'yes') {
        const packed = await playPacked(executable, root, directory, 'launch');
        assert.deepEqual(packed.crews, [0, 1, 2, 3]);
        assert.ok(packed.finish > 0 && packed.finish < 35 && !packed.visible && packed.restore);
        assert.ok(packed.motor && packed.bow && packed.foam && packed.cleared);
        assert.equal(packed.alternate, 29);
        const expected = launchMotion(profile);
        for (const [i, value] of expected.entries()) assert.ok(Math.abs(value - packed.motion[i]) < 0.0003,
          `Boat sample ${i} differs between Three.js (${value}) and Godot (${packed.motion[i]}).`);
        t.diagnostic(`Packed rescue · all three crews in ${packed.finish.toFixed(2)} s · nine motion comparisons`);
      }
    }
    const revision = play.slice(0, -5);
    await post(revision + '/review', { decision: 'accepted', reviewer: 'Creator', evidence: 'Tested all pickups.' });
    await post(revision + '/web-download', { visibility: 'public' });
    await post(revision + '/publish', {});
    const listing = '/releases/' + store.catalog()[0].id;
    assert.doesNotMatch(await (await read(listing + '/play')).text(), /Download Godot boat project|rescue project|Build a desktop game|direct=desktop/u);
    for (const format of Object.keys(engines)) assert.equal((await read(listing + '/download?format=' + format)).status, 404);
    assert.equal((await read(listing + '/download?format=godot')).status, 404);
    await writeFile(join(storageDirectory, build.id, portable === 'yes' ? 'index.html' : 'environment-build.json'), 'changed');
    assert.equal((await send(url)).status, 409);
    for (const format of Object.keys(engines)) assert.equal((await send(download(format))).status, 409);
  }
});

test('all private native exports preserve the route, timeline and alternate take of either browser format', { timeout: 120_000 }, async t => {
  const { path, root, id, other, store, send, read, post, origin, scratch, storageDirectory } = await worldStudio(t);
  const save = async (title, profile) => new URL(await post(path, { title, timeline: JSON.stringify(profile) }), origin).searchParams.get('timeline');
  const profile = structuredClone(environmentDefaults);
  for (const key of profile.keyframes) Object.assign(key, { windEast: 0, windNorth: 0, gust: 0 });
  const version = await save('Pier', profile);
  const alternateVersion = await save('Private alternate brief', environmentDefaults);
  const builder = path + '/' + version + '/browser';
  const route = [[3, 0], [3, 8], [12, 8], [12, 0]];
  for (const portable of ['no', 'yes']) {
    const play = await post(builder, { label: 'Flight ' + portable, portable, flightGame: 'yes', courseTitle: 'Ferry ✦',
      coursePace: 'expert', courseGates: JSON.stringify(route), alternateVersion });
    const download = format => play + '/export?format=' + format;
    const { build } = store.revisionWebBuild(id, play.split('/').at(-2));
    for (const format of formats) {
      assert.equal((await read(download(format))).status, 401);
      assert.equal((await send(download(format).replace(id, other))).status, 404);
    }
    const pinned = store.library.pinnedEnvironment(id, version);
    store.library.unpin(id, version);
    for (const format of formats) assert.equal((await send(download(format))).status, 409);
    store.library.pin(id, pinned.timeline.asset_id, version);
    const files = await projectFiles(await send(download('godot')));
    assert.equal((await send(download('unreal-preview&channel=stable'))).status, 400);
    assert.equal((await send(download('unity&version=5.9.0'))).status, 400);
    const firstPatch = await projectFiles(await send(download('unity&version=6000.7.0f1')));
    assert.equal(JSON.parse(firstPatch.get('environment-unity.json')).version, '6000.7.0f1');
    const older = await projectFiles(await send(download('unity&version=6000.6.12f1')));
    assert.equal(JSON.parse(older.get('environment-unity.json')).version, '6000.6.12f1');
    assert.equal(older.get('ProjectSettings/ProjectVersion.txt').toString().trim(), 'm_EditorVersion: 6000.6.12f1');
    const directory = join(root, 'godot-' + portable);
    await mkdir(directory);
    for (const [name, bytes] of files) {
      assert.match(name, /^[\w.-]+$/u);
      await writeFile(join(directory, name), bytes);
    }
    const receipt = JSON.parse(files.get('flight-build.json'));
    // The client can finish reading the ZIP before withPinnedEnvironment's finally block finishes.
    await t.waitFor(async () => assert.deepEqual(await readdir(scratch), []), { timeout: 3000 });
    assert.equal(files.size, Object.keys(receipt.files).length + 1);
    for (const [name, hash] of Object.entries(receipt.files)) assert.equal(digest(files.get(name)), hash, name);
    for (const name of ['environment.json', 'flight-course.json', 'alternate-weather.json']) {
      assert.equal(receipt.files[name], build.provenance.files[name]);
    }
    const course = JSON.parse(files.get('flight-course.json'));
    assert.deepEqual(course.gates, route);
    assert.deepEqual(JSON.parse(files.get('alternate-weather.json')), environmentDefaults.keyframes);
    assert.match(files.get('project.godot').toString(), /res:\/\/flight-game\.tscn/u);
    assert.equal(files.get('export_presets.cfg').toString().match(/flight-course.json,alternate-weather.json/gu).length, 3);
    assert.ok([...files.values()].every(bytes => !bytes.includes('Private alternate brief')));
    for (const [format, target] of Object.entries(engines)) {
      const project = await projectFiles(await send(download(format)));
      const isUnity = format === 'unity';
      const data = isUnity ? 'Assets/GameBrain/EnvironmentData/' : 'Content/GameBrainData/';
      const stamp = JSON.parse(project.get(isUnity ? 'environment-unity.json' : 'environment-unreal.json'));
      assert.equal(stamp.version, target);
      if (!isUnity) assert.equal(stamp.preview, format === 'unreal-preview');
      assert.equal(stamp.browserFingerprint, receipt.browserFingerprint);
      assert.equal(stamp.convertedSha256, digest(project.get(data + 'scene.json')));
      for (const name of ['environment.json', 'flight-course.json', 'alternate-weather.json']) {
        assert.equal(stamp.files[name], build.provenance.files[name]);
        assert.deepEqual(project.get(data + name), files.get(name));
      }
      const { title, pace, seconds, speed, radius, bounds } = course;
      assert.deepEqual(JSON.parse(project.get(data + 'scene.json')).flight, {
        title, pace, seconds, speed, radius, ...bounds, alternate: environmentDefaults.keyframes,
        gates: route.map(([east, north]) => ({ east, north }))
      });
      assert.ok(project.has(isUnity ? 'Assets/GameBrain/Runtime/FlightRules.cs' : 'Source/GameBrainEnvironment/FlightRules.h'));
      assert.ok(project.has(isUnity ? 'Assets/GameBrain/Runtime/FlightPlayer.cs' : 'Source/GameBrainEnvironment/FlightStage.cpp'));
      assert.ok([...project.values()].every(bytes => !bytes.includes('Private alternate brief')));
      await t.waitFor(async () => assert.deepEqual(await readdir(scratch), []), { timeout: 3000 });
    }
    if (process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT) {
      const result = await runGodotSmoke({ directory, entry: 'smoke.gd', executable: process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT });
      const native = JSON.parse(result.output.match(/GAMEBRAIN_FLIGHT (.+)/u)[1]);
      assert.equal(native.title, 'Ferry ✦');
      assert.equal(native.takes, 2);
      assert.equal(native.beacons, route.length);
      assert.equal(native.result, 'finished');
      assert.ok(Math.abs(native.elapsed - flightTime(course, profile)) < 1 / 90);
      if (portable === 'yes') {
        const packed = await playPacked(process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT, root, directory, 'flight');
        assert.equal(packed.beacons, route.length);
        assert.equal(packed.result, 'finished');
        assert.ok(Math.abs(packed.elapsed - flightTime(course, environmentDefaults)) < 1 / 90);
        assert.ok(Math.abs(packed.elapsed - native.elapsed) > 0.1);
        t.diagnostic(`Packed crosswind course finished in ${packed.elapsed.toFixed(3)} s`);
      }
      t.diagnostic(`${result.version} completed ${portable === 'yes' ? 'embedded' : 'separate'} route in ${native.elapsed.toFixed(3)} s`);
    }
    const revision = play.slice(0, -5);
    await post(revision + '/review', { decision: 'accepted', reviewer: 'Creator', evidence: 'Checked course and weather.' });
    await post(revision + '/web-download', { visibility: 'public' });
    await post(revision + '/publish', {});
    const listing = '/releases/' + store.catalog()[0].id;
    assert.doesNotMatch(await (await read(listing + '/play')).text(), /Editable flight projects|Test flight balance/u);
    for (const format of formats) assert.equal((await read(listing + '/download?format=' + format)).status, 404);
    await writeFile(join(storageDirectory, build.id, portable === 'yes' ? 'index.html' : 'flight-course.json'), 'changed');
    for (const format of formats) assert.equal((await send(download(format))).status, 409);
  }
});

async function crossing({ post, path, origin }) {
  const save = async (title, profile) => new URL(await post(path, { title, timeline: JSON.stringify(profile) }), origin).searchParams.get('timeline');
  const wind = structuredClone(environmentDefaults);
  for (const k of wind.keyframes) Object.assign(k, { windEast: -45, windNorth: -37, gust: 5 });
  const version = await save('Main', environmentDefaults);
  const alternateVersion = await save('Director private notes', wind);
  const gates = [[-13, 4], [-2, -7], [-21, 0], [3, 9], [-9, -8], [9, 4]];
  return { version, alternateVersion, gates, wind };
}

const flightModel = process.env.GAMEBRAIN_TEST_FLIGHT_MODEL;
test('an installed local council reads the crosswind results and proposes the next test', {
  skip: !flightModel, timeout: 500_000
}, t => liveCouncil(t, flightModel, false));
const rescueModel = process.env.GAMEBRAIN_TEST_RESCUE_MODEL;
test('an installed local council proposes controlled human tests for the rescue', {
  skip: !rescueModel, timeout: 500_000
}, t => liveCouncil(t, rescueModel, true));

async function liveCouncil(t, model, rescue) {
  const studio = await worldStudio(t);
  const { store, root, id, post, path, storageDirectory } = studio;
  const { version, alternateVersion, gates } = await crossing(studio);
  let now = Date.now();
  const clock = () => now;
  const localText = createOllamaRunner({ jobs: store.ollamaJobs, model, clock });
  const runner = createProductionRunner({ localText, openBot: { async listAgents() { return []; } } });
  const webBuilds = createWebBuilds({ storageDirectory });
  const reviewNewRevision = createAutomaticRevisionReview({ store, runner, webBuilds, clock });
  const worker = createMissionWorker({ missions: store.missions, runner, reviewNewRevision, clock });
  try {
    store.missions.saveScope(id, { mode: 'yolo', workspace: root, automaticCouncil: true,
      agentIds: [councilSpecialist.id, 'gamebrain-ollama-producer', 'gamebrain-ollama-design'], actions: ['plan'] });
    const play = await post(path + '/' + version + '/browser', rescue ? { label: 'Rough water', atSea: 'yes', alternateVersion }
      : { label: 'Crosswind', flightGame: 'yes', courseTitle: 'Crosswind',
      coursePace: 'expert', courseGates: JSON.stringify(gates), alternateVersion });
    const revision = play.split('/').at(-2);
    for (let i = 0; i < 6; i++) {
      if (!await worker.tick()) break;
      await runner.stop();
      now += 4000;
    }
    const [review] = store.missions.revisionCouncils(id, revision);
    assert.ok(review, JSON.stringify(store.missions.automaticCouncilStatus(id, revision)));
    const result = store.missions.details(id, review.id);
    assert.ok(result.complete, JSON.stringify(result.tasks.map(task => task.answer)));
    assert.equal(result.tasks.length, 3);
    for (const task of result.tasks.slice(0, 2)) {
      assert.equal((task.answer.match(/Unrated/gu) ?? []).length, 5);
      t.diagnostic(task.answer.slice(0, 180));
    }
    const advice = result.tasks[2].answer;
    t.diagnostic(advice.slice(0, 900));
    const plan = JSON.parse(result.tasks[2].lead_proposal);
    for (const option of plan.options) t.diagnostic(option.goal + ' ' + option.tasks[0].instructions);
    const proposals = JSON.stringify(plan.options);
    if (rescue) {
      assert.match(proposals, /6 m and [57] m pickup circles/u);
      assert.match(proposals, /combined steering/u);
      assert.match(proposals, /each weather take separately/u);
    } else {
      assert.match(proposals, /\b72(?:s|[ -]second[s]?)?\b/iu);
      assert.match(proposals, /\b97(?:s|[ -]second[s]?)?\b/iu);
    }
    assert.match(proposals, /single[ -]key/iu);
    assert.deepEqual(store.catalog(), []);
  } finally {
    await worker.stop();
    await runner.stop();
  }
}

test('plan and preview a rerouted pickup only when replaying every pilot improves the finish count', async t => {
  const { path, id, store, post, send, origin, storageDirectory } = await worldStudio(t);
  const profile = { ...environmentDefaults, keyframes: environmentDefaults.keyframes.map((frame, i) =>
    ({ ...frame, visibility: [1250, 170, 720, 1100][i], waveHeight: [.75, 1.6, .95, .5][i], rain: [0, 14, 7, 0][i] })) };
  const second = { ...profile, keyframes: profile.keyframes.map((frame, i) => ({ ...frame, windEast: -21, windNorth: 7,
    waveHeight: [1.2, 2.1, 1.9, .9][i], rain: [4, 36, 12, 6][i], currentEast: 1.1, currentNorth: -.4 })) };
  const save = async (title, weather) => new URL(await post(path, { title, timeline: JSON.stringify(weather) }), origin).searchParams.get('timeline');
  const version = await save('Passage', profile);
  const alternateVersion = await save('Squall', second);
  const play = await post(path + '/' + version + '/browser', { label: 'Harbour', atSea: 'yes', alternateVersion });
  const fingerprint = webBuildFingerprint(store.revisionWebBuild(id, play.split('/').at(-2)).build);
  const fields = { label: 'Outer Channel', fingerprint, crews: 4, operation: 'save', radius: 6, speed: 3, hold: .75,
    east0: 0, north0: 36, east1: -52, north1: 74, east2: 22, north2: 125, east3: 86, north3: 56 };
  const route = await post(play.slice(0, -5) + '/rescue', fields);
  const webBuilds = createWebBuilds({ storageDirectory });
  const evidence = report => councilPacket(store.councilSource(id, report.split('/').at(-2)), null, { webBuilds, automatic: true });
  const packet = await evidence(route);
  const test = packet.rescueSimulation;
  assert.equal(test.finishes, 3);
  assert.equal(test.move.crew, 4);
  assert.equal(test.move.finishes, 4);
  const plan = simulationReview({ packet, seat: 'improvement', assignments: [{ actions: ['plan'], number: 1, name: 'Design', agentId: 'design' }] });
  assert.match(plan.nextTest, /Compare crew 4 at 86 m east, 56 m north and 116 m east, 125 m north/u);
  const experiment = { assignment: 1, measure: 'time to each pickup', tradeoff: 'More sessions to compare.' };
  const { options } = plan.proposal(JSON.stringify({ recommendation: 1, rationale: 'Verify the change with players.',
    approach: experiment, steering: experiment })).data.leadProposal;
  assert.equal(options.length, 2);
  for (const option of options) {
    const instructions = option.tasks[0].instructions;
    assert.ok(instructions.length <= 320);
    assert.match(instructions, /each weather take separately/u);
    assert.match(instructions, /3 m\/s limit and 0\.75 s hold/u);
  }
  assert.match(options[0].tasks[0].instructions, /other crews, steering and the 6 m radius fixed/u);
  const preview = await send(route, { operation: 'approach', fingerprint: test.manifestSha256 });
  assert.equal(preview.status, 200);
  const markup = await preview.text();
  assert.match(markup, /Unsaved preview/u);
  assert.match(markup, /4 \/ 4/u);
  assert.match(markup, /Crew 4 moved from 86 m east, 56 m north to 116 m east, 125 m north/u);
  const revised = await post(route, { ...fields, label: 'North passage', fingerprint: test.manifestSha256, east3: 116, north3: 125 });
  assert.deepEqual((await evidence(revised)).rescueSimulation.results, test.move.results);
  assert.deepEqual((await evidence(route)).rescueSimulation, test);
  assert.equal((await send(revised, { operation: 'approach', fingerprint: (await evidence(revised)).rescueSimulation.manifestSha256 })).status, 409);
});

const originalRescue = process.env.GAMEBRAIN_TEST_LEGACY_RESCUE_HTML;
test('rehearse the fixed three-raft offline player without a receipt', {
  skip: !originalRescue && 'Supply the first Three.js rescue HTML.'
}, async () => {
  const html = await readFile(originalRescue, 'utf8');
  const provenance = JSON.parse(Buffer.from(html.split('id="file:environment-build.json">')[1].split('<')[0], 'base64'));
  const build = { files: [{ path: 'index.html' }], provenance };
  const webBuilds = { archiveChunks: () => createReadStream(originalRescue) };
  await checkRescueRuntime(build, webBuilds);
  const { summary } = await rehearseRescue(await seaInputs(build, webBuilds));
  assert.equal(summary.finishes, 2);
  assert.equal(summary.results[0].reached, 3);
  await assert.rejects(checkRescueRuntime({ ...build, provenance: { ...provenance, rescue: summary.rules } }, webBuilds),
    /match this player/u);
});

test('test, compare and revise drifting crews in both formats without altering the saved rescue', { timeout: 120000 }, async t => {
  const studio = await worldStudio(t);
  const { id, path, root, other, post, send, read, store, origin, launch, storageDirectory, cookie } = studio;
  const webBuilds = createWebBuilds({ storageDirectory });
  const { version, alternateVersion, wind } = await crossing(studio);
  const packet = revision => councilPacket(store.councilSource(id, revision), null, { webBuilds, automatic: true });
  for (const portable of ['no', 'yes']) {
    const label = 'Bells ' + portable + ' </h1><script>window.injected=true</script>';
    const play = await post(path + '/' + version + '/browser', { label, portable, atSea: 'yes', alternateVersion });
    const report = play.slice(0, -5) + '/rescue';
    const revision = play.split('/').at(-2);
    const { build } = store.revisionWebBuild(id, revision);
    const fingerprint = webBuildFingerprint(build);
    assert.deepEqual(build.rescueRuntime, { rules: rescueRuleSha256, manifest: fingerprint });
    assert.match(await (await send(play)).text(), /Test and edit rescue/u);
    assert.ok((await (await send(studio.project + '/canvas?revision=' + revision)).text()).includes(`href="${report}"`));
    assert.equal((await send(report.replace('/rescue', '/flight'))).status, 404);
    const first = (await packet(revision)).rescueSimulation;
    assert.equal(first.manifestSha256, fingerprint);
    assert.equal(first.results.length, 4);
    assert.deepEqual(first.results.map(run => run.take), ['Main', 'Main', 'Alternate', 'Alternate']);
    assert.ok(first.results.some(r => r.finished));
    assert.ok(first.results.some(r => !r.finished && r.missed && Number.isFinite(r.closest)));
    const fields = { label: 'Harbor reach ' + portable, operation: 'save', fingerprint, crews: '1', radius: '8', speed: '3.5',
      hold: '0.75', east0: '0', north0: '32' };
    assert.equal((await read(report)).headers.get('location'), '/studio/sign-in');
    assert.equal((await send(report, fields, false)).status, 401);
    assert.equal((await send(report.replace(id, other), fields)).status, 404);
    assert.equal((await send(report, { ...fields, fingerprint: '0'.repeat(64) })).status, 409);
    for (const invalid of [{ crews: 7 }, { north0: 1 }, { north0: '' }, { east0: 'NaN' }, { hold: 0 }, { radius: 10 },
      { speed: 1.1 }, { crews: 2, east1: '8', north1: '34' }, { north0: 190 }]) {
      assert.equal((await send(report, { ...fields, ...invalid })).status, 400, JSON.stringify(invalid));
    }
    const prior = store.library.pinnedEnvironment(id, version);
    store.library.unpin(id, version);
    assert.equal((await send(report, fields)).status, 409);
    const preview = await send(report, { ...fields, operation: 'preview' });
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /Unsaved preview/u);
    const replay = await send(report + '?format=html');
    assert.match(replay.headers.get('content-disposition'), /gamebrain-rescue-/u);
    const html = await replay.text();
    assert.ok(html.includes(fingerprint));
    for (const value of [label, 'Director private notes', '<form', '/studio/projects/', 'src="/environment/', id, version]) {
      assert.ok(!html.includes(value), value);
    }
    store.library.pin(id, prior.timeline.asset_id, version);
    let next;
    if (chrome && portable === 'yes') {
      const browser = await launch();
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(10000);
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const file = join(root, 'rescue-chart.html');
      await writeFile(file, html);
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(file).href);
      assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), label);
      assert.equal(await page.evaluate(() => window.injected), undefined);
      await page.getByLabel('Replay weather').selectOption('2');
      await page.getByRole('button', { name: 'Replay', exact: true }).tap();
      await page.getByRole('button', { name: 'Pause' }).tap();
      assert.ok(Number(await page.getByRole('slider').inputValue()) < 8);
      await page.getByLabel('Replay weather').selectOption('0');
      await page.getByRole('button', { name: /Replay Combined keys pickup 1 /u }).tap();
      assert.equal(+await page.getByRole('slider').inputValue(), first.results[0].splits[0]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.context().setOffline(false);
      await page.goto(origin + report);
      await page.locator('[value="compare"]').tap();
      await page.getByText(/Unsaved preview/u).waitFor();
      assert.equal(+await page.getByLabel('Radius').inputValue(), first.radius);
      await page.getByLabel('Crews', { exact: true }).selectOption('4');
      await page.getByText('Place on chart').tap();
      await page.getByLabel('Select raft').selectOption('3');
      await page.locator('canvas').tap({ position: { x: 105, y: 205 } });
      await page.getByRole('button', { name: 'Done' }).tap();
      assert.ok(+await page.getByLabel('Crew 4 north').inputValue() < 0);
      await page.getByLabel('Crews', { exact: true }).selectOption('1');
      await page.getByLabel('Crew 1 north').fill('32');
      await page.getByLabel('Radius').selectOption('8');
      await page.getByLabel('Max speed').selectOption('3.5');
      await page.getByLabel('Hold', { exact: true }).selectOption('0.75');
      await page.getByLabel('New revision name').fill(fields.label);
      await page.getByRole('button', { name: 'Test changes' }).tap();
      await page.getByText(/1 crew · 8 m radius/u).waitFor();
      await page.getByRole('button', { name: 'Save new revision' }).tap();
      await page.getByText('Open previous chart').waitFor();
      next = new URL(page.url()).pathname;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      const response = await send(next.replace(/rescue$/u, 'play/export?format=html'));
      const game = join(root, 'edited.html');
      await writeFile(game, Buffer.from(await response.arrayBuffer()));
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(game).href);
      await page.locator('#aboard').filter({ hasText: '0 / 1' }).waitFor();
      assert.match(await page.locator('#helm-hint').textContent(), /3\.5 m\/s within 8 m/u);
      assert.equal(await page.locator('#bearing').textContent(), '32 m');
      await page.keyboard.down('ArrowUp');
      await page.waitForFunction(() => parseFloat(document.querySelector('#bearing').textContent) < 15);
      await page.keyboard.up('ArrowUp');
      await page.keyboard.down('ArrowDown');
      await page.waitForFunction(() => parseFloat(document.querySelector('#knots').textContent) < 2);
      await page.keyboard.up('ArrowDown');
      await page.getByText(/Rescue complete/u).waitFor();
      assert.deepEqual(errors, []);
    } else next = await post(report, fields);
    const nextId = next.split('/').at(-2);
    const updated = store.revisionWebBuild(id, nextId).build;
    assert.notEqual(nextId, revision);
    assert.equal(Boolean(updated.provenance.offlineHtml), portable === 'yes');
    assert.deepEqual(updated.provenance.files, build.provenance.files);
    const { manifestSha256, ...summary } = first;
    assert.deepEqual(updated.rescueParent, { fingerprint: manifestSha256, revisionId: revision, summary });
    const current = (await packet(nextId)).rescueSimulation;
    assert.deepEqual(current.rules, { rafts: [{ x: 0, z: -32 }], pickupSpeed: 3.5, pickupRadius: 8, alongsideSeconds: .75 });
    assert.deepEqual((await packet(revision)).rescueSimulation, first);
    const files = await projectFiles(await send(next.replace(/rescue$/u, 'play/export?format=godot')), 'launch');
    assert.deepEqual(JSON.parse(files.get('launch.json')), current.rules);
    assert.deepEqual(JSON.parse(files.get('alternate-weather.json')), wind.keyframes);
    if (portable === 'yes' && process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT) {
      const folder = join(root, 'revised-boat');
      await mkdir(folder);
      for (const [name, bytes] of files) {
        assert.match(name, /^[\w.-]+$/u);
        await writeFile(join(folder, name), bytes);
      }
      const packed = await playPacked(process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT, root, folder, 'launch');
      assert.deepEqual(packed.crews, [0, 1]);
      assert.ok(packed.restore && packed.finish > 0 && packed.finish < 15, JSON.stringify(packed));
      assert.equal(packed.alternate, wind.keyframes[0].rain);
    }
    assert.equal(store.catalog().length, 0);
    const wrong = { ...build, rescueRuntime: { ...build.rescueRuntime, rules: '0'.repeat(64) } };
    await assert.rejects(checkRescueRuntime(wrong, webBuilds), /match this player/u);
    await assert.rejects(seaInputs({ ...build, provenance: { ...build.provenance, rescue: current.rules } }, webBuilds), /differs/u);
    await writeFile(join(storageDirectory, build.id, portable === 'yes' ? 'index.html' : 'launch-physics.mjs'), 'changed');
    assert.equal((await send(report)).status, 409);
    assert.equal((await send(report, fields)).status, 409);
    assert.equal((await send(next)).status, 200);
  }
});

const originalFlight = process.env.GAMEBRAIN_TEST_LEGACY_FLIGHT_HTML;
test('the original offline player can still be rehearsed without a receipt', {
  skip: !originalFlight && 'Supply an HTML export with the pre-receipt flight player.'
}, async () => {
  await checkFlightRuntime({ files: [{ path: 'index.html' }], provenance: { offlineHtml: true } },
    { archiveChunks: () => createReadStream(originalFlight) });
});

test('rehearse both weathers, change the time allowance and verify an independent revision', { timeout: 90_000 }, async t => {
  const studio = await worldStudio(t);
  const { id, path, root, other, post, send, read, store, origin, launch, storageDirectory, cookie } = studio;
  const webBuilds = createWebBuilds({ storageDirectory });
  const { version, alternateVersion, gates, wind } = await crossing(studio);
  const alternate = store.library.pinnedEnvironment(id, alternateVersion);
  const title = 'Night </h1><script>window.injected=true</script>';
  const packet = revision => councilPacket(store.councilSource(id, revision), null, { webBuilds, automatic: true });
  for (const portable of ['no', 'yes']) {
    const play = await post(path + '/' + version + '/browser', { label: 'Crosswind ' + portable, portable,
      flightGame: 'yes', courseTitle: title, coursePace: 'expert', courseGates: JSON.stringify(gates), alternateVersion });
    const report = play.slice(0, -5) + '/flight';
    const revision = play.split('/').at(-2);
    const { build } = store.revisionWebBuild(id, revision);
    const first = (await packet(revision)).flightSimulation;
    const fingerprint = webBuildFingerprint(build);
    assert.equal(first.manifestSha256, fingerprint);
    assert.equal(first.flightRuleSha256, flightRuleSha256);
    assert.equal(first.simulatorSha256, simulatorSha256);
    assert.deepEqual(build.flightRuntime, { rules: flightRuleSha256, manifest: fingerprint });
    const prior = { rules: 'c3d566ffbb712762cef292704ec19d76f6b739e26a1a205a854e96c041377bf4', manifest: fingerprint };
    await checkFlightRuntime({ ...build, flightRuntime: prior }, webBuilds);
    await assert.rejects(checkFlightRuntime({ ...build, flightRuntime: { ...prior, manifest: '0'.repeat(64) } }, webBuilds),
      /flight rules do not match/u);
    await assert.rejects(checkFlightRuntime({ ...build, flightRuntime: { rules: '0'.repeat(64), manifest: fingerprint } }, webBuilds),
      /flight rules do not match/u);
    const legacy = { ...build, flightRuntime: undefined };
    // A current bundle with its receipt stripped is different from the one pre-receipt player.
    // A multi-file revision can still be checked directly against the flight rule modules.
    if (portable === 'yes') await assert.rejects(checkFlightRuntime(legacy, webBuilds), /flight rules do not match/u);
    else await checkFlightRuntime(legacy, webBuilds);
    assert.deepEqual(first.options.map(o => o.finishes), [3, 4, 4]);
    assert.equal(first.results[3].missed, 6);
    assert.equal(first.results[3].extraSeconds, .67);
    assert.equal(first.seconds, 72);
    assert.match(first.advice, /Try Standard/u);
    const fields = { label: 'Retimed ' + portable, pace: 'normal', fingerprint };
    assert.equal((await read(report)).headers.get('location'), '/studio/sign-in');
    assert.equal((await send(report, fields, false)).status, 401);
    assert.equal((await send(report.replace(id, other))).status, 404);
    assert.equal((await send(report.replace(id, other), fields)).status, 404);
    assert.equal((await send(report, { ...fields, fingerprint: 'a'.repeat(64) })).status, 409);
    for (const pace of ['expert', 'other', 'constructor']) {
      assert.equal((await send(report, { ...fields, pace })).status, 400);
    }
    const pinned = store.library.pinnedEnvironment(id, version);
    store.library.unpin(id, version);
    store.library.unpin(id, alternateVersion);
    assert.equal((await send(report, fields)).status, 409);
    const replay = await send(report + '?format=html');
    assert.match(replay.headers.get('content-disposition'), /attachment; filename="gamebrain-flight-report-.+\.html"/u);
    const html = await replay.text();
    assert.ok(html.includes(fingerprint));
    for (const word of [title, 'Director private notes', '<form', '/studio/projects/', 'src="/environment/', version, id]) {
      assert.ok(!html.includes(word), word);
    }
    assert.match(html, /Missed beacon 6/u);
    store.library.pin(id, pinned.timeline.asset_id, version);
    let next;
    if (chrome && portable === 'yes') {
      const browser = await launch();
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(8500);
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const file = join(root, 'report.html');
      await writeFile(file, html);
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(file).href);
      assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), title);
      assert.equal(await page.evaluate(() => window.injected), undefined);
      await page.getByRole('combobox').selectOption('2');
      assert.equal(await page.getByRole('slider').inputValue(), '72');
      await page.getByRole('button', { name: 'Replay' }).tap();
      await page.getByRole('button', { name: 'Pause' }).tap();
      assert.ok(Number(await page.getByRole('slider').inputValue()) < 10);
      await page.locator('summary').filter({ hasText: 'Alternate · Single key' }).tap();
      assert.equal(await page.locator('details[open] li').count(), 5);
      await page.context().setOffline(false);
      await page.goto(origin + play);
      const flightLink = page.getByRole('link', { name: 'Test flight balance' });
      // The player fills the first viewport. Wait for the scrolled host to
      // own this touch target before the first tap, including over a cross-
      // origin iframe. Both actions need a separate finger-sized target.
      await flightLink.scrollIntoViewIfNeeded();
      assert.ok(await flightLink.evaluate(async link => {
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const b = link.getBoundingClientRect();
        const offline = link.nextElementSibling.getBoundingClientRect();
        return b.height >= 44 && offline.height >= 44 && offline.top >= b.bottom + 8 &&
          document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === link;
      }));
      await flightLink.tap();
      await page.getByRole('button', { name: 'Replay' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByLabel('New revision label').fill(fields.label);
      await page.getByRole('button', { name: 'Save Standard revision' }).tap();
      await page.getByText('Time allowance changed from 72 s to 97 s.', { exact: false }).waitFor();
      assert.equal(await page.getByRole('link', { name: 'Compare with the Expert test' }).getAttribute('href'), report);
      next = new URL(page.url()).pathname;
      assert.deepEqual(errors, []);
    } else next = await post(report, { ...fields, courseGates: '[[1,1]]', alternateVersion: other });
    store.library.pin(id, alternate.timeline.asset_id, alternateVersion);
    const changedId = next.split('/').at(-2);
    assert.notEqual(changedId, revision);
    const updated = store.revisionWebBuild(id, changedId).build;
    assert.equal(updated.flightParent.fingerprint, fingerprint);
    assert.equal(updated.provenance.offlineHtml, build.provenance.offlineHtml);
    assert.deepEqual(updated.provenance.alternateWeather, build.provenance.alternateWeather);
    assert.notEqual(updated.provenance.files['flight-course.json'], build.provenance.files['flight-course.json']);
    const after = (await packet(changedId)).flightSimulation;
    assert.equal(after.seconds, 97);
    assert.equal(after.results.filter(r => r.finished).length, 4);
    assert.deepEqual((await packet(revision)).flightSimulation, first);
    const godot = await projectFiles(await send(next.slice(0, -7) + '/play/export?format=godot'));
    const retimed = JSON.parse(godot.get('flight-course.json'));
    assert.deepEqual(retimed.gates, gates);
    assert.equal(retimed.seconds, 97);
    assert.deepEqual(JSON.parse(godot.get('alternate-weather.json')), wind.keyframes);
    assert.deepEqual(store.catalog(), []);
    // A valid but different historical player must not receive the current simulator's score.
    const file = portable === 'yes' ? 'index.html' : 'flight-course.mjs';
    const location = join(storageDirectory, build.id, file);
    const original = await readFile(location, 'utf8');
    const modified = Buffer.from(original.replace('0.19 / Math.max(25', '0.29 / Math.max(25'));
    assert.notEqual(modified.toString(), original);
    await writeFile(location, modified);
    const older = { ...legacy, files: legacy.files.map(asset => asset.path === file ?
      { ...asset, sha256: digest(modified) } : asset) };
    await webBuilds.verify(older);
    await assert.rejects(checkFlightRuntime(older, webBuilds), /flight rules do not match/u);
    const historical = await councilPacket({ ...store.councilSource(id, revision), build: older,
      browserTests: [{ manifestSha256: webBuildFingerprint(older), profile: 'phone', passed: 1, total: 1,
        steps: [{ operation: 'expect visible' }], errors: [], outcome: 'passed' }] }, 'I played the earlier revision.', { webBuilds });
    assert.equal(historical.flightSimulation, undefined);
    assert.match(historical.flightSimulationUnavailable, /flight rules do not match/u);
    assert.equal(historical.observations, 'I played the earlier revision.');
    assert.equal(historical.qa.browser[0].outcome, 'passed');
    await assert.rejects(checkFlightRuntime({ ...older, flightRuntime: build.flightRuntime }, webBuilds), /flight rules do not match/u);
    await writeFile(location, original);
    await writeFile(join(storageDirectory, build.id, portable === 'yes' ? 'index.html' : 'alternate-weather.json'), 'changed');
    assert.equal((await send(report)).status, 409);
    assert.equal((await send(report, fields)).status, 409);
    await assert.rejects(packet(revision));
    assert.equal((await send(next)).status, 200);
  }
});
