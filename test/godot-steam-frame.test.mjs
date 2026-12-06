import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, realpath, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createDesktopStartupRunner, desktopStartupSpecialist } from '../src/desktop-startup.mjs';
import { inspectDesktopLauncher } from '../src/godot-release.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const executable = process.env.GAMEBRAIN_TEST_GODOT_FRAME_ARM64;
const execute = promisify(execFile);
const marker = 'Frame Relay loaded the OpenXR scene.';

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const data of createReadStream(path)) hash.update(data);
  return hash.digest('hex');
}

test('native ARM64 Godot builds an OpenXR project through review, Discover and SteamPipe', {
  skip: (!executable || process.platform !== 'linux' || process.arch !== 'arm64') &&
    'Configure GAMEBRAIN_TEST_GODOT_FRAME_ARM64 and the Linux ARM64 export template on a native ARM64 host.',
  timeout: 120_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-frame-relay-')));
  const workspace = join(root, 'project');
  const state = join(root, 'studio');
  const scratch = join(state, 'godot-desktop-work');
  await cp(new URL('../fixtures/godot/frame-relay/', import.meta.url), workspace, { recursive: true });
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let now = Date.now();
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(state, 'godot-builds'), executable,
    desktopChecks: { studioState: state, scratchRoot: scratch }, clock: () => now });
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state, clock: () => now });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, desktopStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  const key = 'gamebrain-frame-relay-fixture';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  const send = (path, fields, authenticated = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(authenticated && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Frame Relay', creator: 'SDK fixture', media: 'game', description: 'Restore the relay.' });
  const home = `/studio/projects/${project}`;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [godotSpecialist.id, desktopStartupSpecialist.id], actions: ['build', 'test'] });
  const mission = await post(home + '/missions/godot-desktop-check', { preset: 'Steam Frame ARM64', expectedLog: marker });
  assert.equal(await worker.tick(), false);
  async function runMission(path) {
    const missionDetails = () => store.missions.details(project, path.split('/').at(-1));
    await post(path + '/authorize', { mode: 'mission', reviewed: missionDetails().reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 4000;
    assert.equal(await worker.tick(), true);
    return missionDetails().tasks[0];
  }
  const task = await runMission(mission);
  assert.equal(task.run_state, 'completed', task.answer);
  assert.equal(JSON.parse(task.desktop_check).outcome, 'passed', task.answer);
  assert.deepEqual(await readdir(scratch), []);
  assert.equal((await readdir(workspace)).includes('.godot'), false);
  await post(home + '/revisions', { nativeBuildId: task.delivery_id, label: 'Steam Frame ARM64', destination: 'download', hostedPackage: 'yes',
    notes: 'Headless check loaded the packaged OpenXR scene.' });
  const [revision] = store.projectDetails(project).revisions;
  const build = revision.buildEvidence;
  assert.deepEqual([build.platform, build.architecture, build.preset], ['linux', 'arm64', 'Steam Frame ARM64']);
  assert.equal(build.boot.xrMode, 'off');
  const revisionPath = home + '/revisions/' + revision.id;
  const replay = await post(revisionPath + '/desktop-startup', { expectedLog: marker });
  const replayTask = await runMission(replay);
  assert.equal(replayTask.run_state, 'completed', replayTask.answer);
  assert.equal(JSON.parse(replayTask.desktop_startup).outcome, 'passed');
  const steamPath = home + '/marketing/steam';
  const preview = { appId: '1200', linuxArm64Revision: revision.id, linuxArm64Depot: '1201' };
  assert.equal((await send(steamPath, preview)).status, 409);
  await post(revisionPath + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Native ARM64 package startup passed.' });
  assert.match(await (await send(steamPath)).text(), /Accepted Linux ARM64 revision/u);
  const response = await send(steamPath, preview);
  assert.equal(response.status, 200, response.ok ? undefined : await response.text());
  const archive = join(root, 'steam-preview.zip');
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
  const extracted = join(root, 'preview');
  await execute('unzip', ['-q', archive, '-d', extracted], { timeout: 15_000 });
  const manifest = JSON.parse(await readFile(join(extracted, 'steam-kit.json'), 'utf8'));
  const [depot] = manifest.depots;
  assert.deepEqual([manifest.preview, depot.platform, depot.architecture, depot.id, depot.content], [true, 'linux', 'arm64', '1201', 'content/linux-arm64']);
  const content = join(extracted, depot.content);
  const binary = join(content, depot.executable);
  assert.ok((await stat(binary)).mode & 0o111);
  assert.equal(await inspectDesktopLauncher('linux', binary), 'arm64');
  for (const file of build.artifacts) assert.equal(await hashFile(join(content, file.path)), file.sha256);
  const started = await execute(binary, ['--headless', '--xr-mode', 'off', '--quit-after', '30'], { cwd: content, timeout: 15_000 });
  assert.ok(started.stdout.split(/\r?\n/u).includes(marker));
  await post(revisionPath + '/publish', {});
  const [release] = store.catalog();
  const download = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(download.status, 200);
  const publicArchive = join(root, 'discover.zip');
  await pipeline(Readable.fromWeb(download.body), createWriteStream(publicArchive));
  const publishedManifest = await execute('unzip', ['-p', publicArchive, 'build-evidence.json'], { timeout: 15_000 });
  assert.equal(JSON.parse(publishedManifest.stdout).architecture, 'arm64');
});
