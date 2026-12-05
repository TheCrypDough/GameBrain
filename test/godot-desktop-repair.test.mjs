import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { createDesktopStartupRunner, desktopStartupSpecialist } from '../src/desktop-startup.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { releaseManifestName } from '../src/release-artifacts.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const executable = process.env.GAMEBRAIN_TEST_GODOT_DESKTOP_REPAIR;
const model = process.env.GAMEBRAIN_TEST_GODOT_DESKTOP_MODEL;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;

async function sha256(path) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}

test('Godot desktop checks pin the export recipe and repair an actual packaged failure', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-desktop-test-')));
  const workspace = join(root, 'game');
  const state = join(root, 'studio');
  await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const outputRoot = join(state, 'godot-builds');
  const scratchRoot = join(state, 'godot-desktop-work');
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot, executable: executable ?? process.execPath,
    desktopChecks: { studioState: state, scratchRoot } });
  const sourceReview = model ? createSourceReviewRunner({ jobs: store.sourceReviewJobs, scratchRoot: join(state, 'source-review'), model }) : {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      const [selected] = await readSelected(job.workspace, ['tuning.json'], true);
      const pulses = job.input.sourceReview.repair.tried.length ? 4 : 5;
      return sourceChangeProposal(selected, JSON.stringify({ before: '"pulses": 3', after: `"pulses": ${pulses}`,
        summary: `Require ${pulses} pulses.`, check: 'Launch the package and check the tuning.' }));
    } }),
    async ready() { return true; },
    validate() {},
    async draft(workspace, { paths, question }) {
      const [selected] = await readSelected(workspace, [paths], true);
      return { files: [selected.file], question, model: 'fixture-source', digest: 'a'.repeat(64), proposeChange: true };
    }
  };
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, sourceReview, desktopStartup });
  const key = 'fixture-desktop-repair-studio-key';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const project = store.createProject({ title: 'Weather Signal', creator: 'Fixture', media: 'game', description: 'Restore the relay.' });
  const base = `/studio/projects/${project}`;
  const expectedLog = 'Weather Signal tuning: channel 7, 4 pulses.';
  const checkRoute = base + '/missions/godot-desktop-check';
  const scopeFields = { mode: 'mission', workspace, agentIds: [godotSpecialist.id, sourceSpecialist.id, desktopStartupSpecialist.id],
    actions: ['build', 'test', 'plan', 'improve'] };
  let cookie;
  const send = (path, fields, authorized = true) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, ...(authorized && cookie && { Cookie: cookie }) }, body: fields && new URLSearchParams(fields) });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  async function runTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
  }
  const approve = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
  assert.equal((await send(checkRoute, { expectedLog }, false)).status, 401);
  assert.equal((await send(checkRoute, { expectedLog })).status, 409);
  store.missions.saveScope(project, { ...scopeFields, actions: ['plan', 'build'] });
  assert.equal((await send(checkRoute, { expectedLog })).status, 409);
  let scopeId = store.missions.saveScope(project, scopeFields);
  assert.equal((await send(checkRoute, { expectedLog: 'one\ntwo' })).status, 400);
  const changed = await post(checkRoute, { expectedLog });
  const settingsFile = join(workspace, 'gamebrain-godot.json');
  const settings = await readFile(settingsFile, 'utf8');
  await writeFile(settingsFile, settings + '\n');
  await approve(changed);
  await runTask();
  assert.match(details(changed).tasks[0].answer, /settings changed after review/u);
  assert.equal(details(changed).tasks[0].run_state, 'failed');
  await writeFile(settingsFile, settings);
  assert.deepEqual(await readdir(scratchRoot), []);

  await t.test('runs native repair and prepares the accepted package for Steam', { skip: !executable, timeout: 180_000 }, async t => {
    const check = await post(checkRoute, { expectedLog });
    await approve(check);
    await runTask();
    const [baselineTask] = details(check).tasks;
    assert.equal(baselineTask.run_state, 'completed', baselineTask.answer);
    const baseline = JSON.parse(baselineTask.desktop_check);
    const platform = godot.desktopPlatform;
    assert.deepEqual([baseline.outcome, baseline.ready, baseline.observed, baseline.errors, baseline.platform],
      ['failed', true, false, false, platform]);
    assert.match(baseline.log, /channel 7, 3 pulses/u);
    assert.deepEqual(store.godotJobs.builds(project), []);
    assert.deepEqual(await readdir(outputRoot), []);
    const repairRoute = `${check}/tasks/${baselineTask.id}/desktop-repair`;
    const fields = { scopeId, requestId: randomUUID(), file: 'tuning.json', attempts: '2', minutes: '15',
      question: 'Change the pulses value in tuning.json from 3 to 4 and keep channel 7.' };
    assert.equal((await send(repairRoute, { ...fields, file: 'smoke.gd' })).status, 400);
    assert.equal((await send(repairRoute, { ...fields, file: 'gamebrain-godot.json' })).status, 400);
    assert.equal((await send(repairRoute, { ...fields, scopeId: randomUUID() })).status, 409);
    let repair;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await context.addCookies([{ name, value, url: origin }]);
        const page = await context.newPage();
        await page.goto(origin + check);
        await page.getByText('Desktop repair loop', { exact: true }).click();
        await page.getByLabel('Godot gameplay source file').fill(fields.file);
        await page.getByLabel('Repair objective').fill(fields.question);
        fields.requestId = await page.locator('input[name=requestId]').inputValue();
        await page.getByRole('button', { name: 'Draft desktop repair' }).click();
        await page.getByRole('link', { name: 'Original packaged check' }).waitFor();
        repair = new URL(page.url()).pathname;
      } finally { await browser.close(); }
    } else repair = await post(repairRoute, fields);
    assert.equal(await post(repairRoute, fields), repair);
    assert.equal(await worker.tick(), false);
    const originalTuning = await readFile(join(workspace, 'tuning.json'));
    await approve(repair);
    for (let index = 0; index < 4; index += 1) {
      await runTask();
      const step = details(repair).tasks[index];
      assert.equal(step.run_state, 'completed', step.answer);
      if (details(repair).complete) break;
    }
    const repaired = details(repair);
    assert.equal(repaired.desktopRepair.status, 'Passed', JSON.stringify(repaired.tasks.map(task => task.answer)));
    if (!model) {
      assert.deepEqual(repaired.tasks.filter(task => task.desktop_outcome).map(task => task.desktop_outcome), ['failed', 'passed']);
      assert.equal((await send(`${repair}/tasks/${repaired.tasks[0].id}/source-change`, {})).status, 409);
    }
    const passing = repaired.tasks.at(-1);
    const replay = JSON.parse(passing.desktop_check);
    assert.equal(replay.version, baseline.version);
    assert.equal(replay.sourceSha256, baseline.sourceSha256);
    assert.notEqual(replay.candidateSha256, baseline.candidateSha256);
    assert.match(replay.log, /channel 7, 4 pulses/u);
    assert.deepEqual(await readFile(join(workspace, 'tuning.json')), originalTuning);
    assert.ok(!(await readdir(workspace)).includes('.godot'));
    assert.deepEqual(await readdir(scratchRoot), []);
    assert.equal(await worker.tick(), false);
    const [build] = store.godotJobs.builds(project);
    assert.equal(build.id, passing.delivery_id);
    const attachment = `${base}?nativeBuild=${build.id}#revisions`;
    assert.ok((await (await send(repair)).text()).includes(attachment));
    assert.match(await (await send(attachment.split('#')[0])).text(), new RegExp(`value="${build.id}" selected`, 'u'));
    assert.ok(await post(`${repair}/tasks/${repaired.tasks.at(-2).id}/source-change`, {}));
    await post(base + '/revisions', { nativeBuildId: build.id, label: 'Four pulses', destination: 'download', hostedPackage: 'yes',
      notes: 'Packaged desktop check passed.' });
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(revision.buildEvidence.jobId, build.id);
    assert.equal(revision.mission_id, build.mission_id);
    const revisionPath = `${base}/revisions/${revision.id}`;
    const packageRoute = revisionPath + '/package';
    assert.equal((await send(packageRoute, undefined, false)).status, 401);
    assert.equal((await send(revisionPath + '/publish', {})).status, 409);
    const downloaded = await send(packageRoute);
    assert.equal(downloaded.status, 200);
    const privateZip = join(root, 'private-desktop.zip');
    await pipeline(Readable.fromWeb(downloaded.body), createWriteStream(privateZip));
    const playerFolder = join(root, 'downloaded-player');
    await mkdir(playerFolder);
    const hashed = new Set();
    const packageArchive = await yauzl.openPromise(privateZip);
    for await (const entry of packageArchive.eachEntry()) {
      if (entry.fileName === 'build-evidence.json') {
        const summary = JSON.parse(await buffer(await packageArchive.openReadStreamPromise(entry)));
        assert.deepEqual(summary.artifacts, revision.buildEvidence.artifacts);
        assert.equal(summary.executable, revision.buildEvidence.executable);
        continue;
      }
      const path = entry.fileName.slice('build/'.length);
      assert.match(entry.fileName, /^build\/[^/]+$/u);
      const expectedHash = path === releaseManifestName ? build.manifest_hash
        : revision.buildEvidence.artifacts.find(file => file.path === path)?.sha256;
      assert.ok(expectedHash, entry.fileName);
      const mode = entry.externalFileAttributes >>> 16 & 0o777;
      const extracted = join(playerFolder, path);
      await pipeline(await packageArchive.openReadStreamPromise(entry), createWriteStream(extracted, { flags: 'wx', mode }));
      assert.equal(await sha256(extracted), expectedHash, entry.fileName);
      hashed.add(path);
    }
    assert.deepEqual(hashed, new Set([...revision.buildEvidence.artifacts.map(file => file.path), releaseManifestName]));
    const downloadedLog = join(root, 'downloaded-startup.log');
    await promisify(execFile)(join(playerFolder, revision.buildEvidence.executable), ['--headless', '--quit-after', '30',
      '--log-file', downloadedLog], { cwd: playerFolder, windowsHide: true, timeout: 15_000 });
    assert.match(await readFile(downloadedLog, 'utf8'), /channel 7, 4 pulses/u);
    const kitPath = base + '/marketing/steam';
    const kitFields = { appId: '123456', [`${platform}Depot`]: '123457', [`${platform}Revision`]: revision.id };
    assert.equal((await send(kitPath, kitFields)).status, 409);
    await post(revisionPath + '/review', { reviewer: 'Fixture owner', decision: 'accepted', evidence: 'Reviewed packaged boot evidence.' });
    await post(revisionPath + '/publish', {});
    const [listed] = store.catalog();
    assert.equal(listed.revision_id, revision.id);
    const publicFile = await send(`/releases/${listed.id}/download`, undefined, false);
    assert.equal(publicFile.status, 200);
    const publicHash = createHash('sha256');
    for await (const bytes of publicFile.body) publicHash.update(bytes);
    assert.equal(publicHash.digest('hex'), await sha256(privateZip));
    const kit = await send(kitPath, kitFields);
    assert.equal(kit.status, 200, kit.status === 200 ? '' : await kit.text());
    const archivePath = join(root, 'steam-preview.zip');
    await pipeline(Readable.fromWeb(kit.body), createWriteStream(archivePath));
    const archive = await yauzl.openPromise(archivePath);
    let manifest, digest;
    const launcher = revision.buildEvidence.executable;
    for await (const file of archive.eachEntry()) {
      if (file.fileName === 'steam-kit.json') manifest = JSON.parse(await buffer(await archive.openReadStreamPromise(file)));
      if (file.fileName === `content/${platform}/${launcher}`) {
        const hash = createHash('sha256');
        for await (const chunk of await archive.openReadStreamPromise(file)) hash.update(chunk);
        digest = hash.digest('hex');
      }
    }
    assert.equal(manifest.preview, true);
    assert.equal(digest, revision.buildEvidence.artifacts.find(file => file.path === launcher).sha256);
    if (!model) {
      const drift = await post(repairRoute, { ...fields, requestId: randomUUID() });
      const scene = join(workspace, 'station-panel.gd');
      const original = await readFile(scene, 'utf8');
      try {
        await writeFile(scene, original + '\n# An independent change after the baseline.\n');
        await approve(drift);
        await runTask();
        await runTask();
        assert.equal(details(drift).tasks[1].run_state, 'failed');
        assert.match(details(drift).tasks[1].answer, /workspace no longer matches/u);
        assert.equal(store.godotJobs.builds(project).length, 1);
      } finally { await writeFile(scene, original); }
    }
    scopeId = store.missions.saveScope(project, { ...scopeFields, mode: 'yolo' });
    const automatic = await post(repairRoute, { ...fields, scopeId, requestId: randomUUID() });
    assert.equal(details(automatic).state, 'ready');
    await post(automatic + '/pause', {});
    assert.equal(await worker.tick(), false);
    t.diagnostic(`The native ${platform} export booted from the private ZIP, matched the Discover download, and supplied the SteamPipe preview.`);

    await t.test('replays one assertion across the original and repaired Godot exports', async t => {
      scopeId = store.missions.saveScope(project, scopeFields);
      const originalLog = 'Weather Signal tuning: channel 7, 3 pulses.';
      const originalCheck = await post(checkRoute, { expectedLog: originalLog });
      await approve(originalCheck);
      await runTask();
      const original = details(originalCheck).tasks[0];
      assert.equal(original.desktop_outcome, 'passed', original.answer);
      await post(base + '/revisions', { nativeBuildId: original.delivery_id, label: 'Three pulses', destination: 'download',
        notes: 'Original weather station tuning.' });
      const originalRevision = store.projectDetails(project).revisions.find(item => item.buildEvidence?.jobId === original.delivery_id);
      const comparison = await post(base + '/comparisons', { id: randomUUID(), baseline: originalRevision.id, candidate: revision.id,
        criterion: 'Require four pulses to restore the weather station.' });
      const draft = await post(comparison + '/desktop-startup', { scopeId, requestId: randomUUID(), expectedLog });
      assert.equal(await worker.tick(), false);
      await approve(draft);
      await runTask();
      await runTask();
      const outcomes = details(draft).tasks.map(task => JSON.parse(task.desktop_startup));
      assert.deepEqual(outcomes.map(({ revisionId, profile, outcome, exitCode, observed }) => [revisionId, profile, outcome, exitCode, observed]), [
        [originalRevision.id, 'godot', 'failed', 0, false], [revision.id, 'godot', 'passed', 0, true]
      ]);
      assert.match(outcomes[0].log, /channel 7, 3 pulses/u);
      assert.match(outcomes[1].log, /channel 7, 4 pulses/u);
      assert.notEqual(outcomes[0].packageSha256, outcomes[1].packageSha256);
      assert.match(await (await send(comparison)).text(), /Baseline · Failed[\s\S]*Candidate · Passed/u);
      assert.deepEqual(await readdir(join(state, 'desktop-startup-work')), []);
      assert.deepEqual(await readFile(join(workspace, 'tuning.json')), originalTuning);
      t.diagnostic(`Godot ${replay.version} on ${platform}: three pulses failed the shared four-pulse assertion, and the repaired export passed.`);
    });
  });
});
