import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import yauzl from 'yauzl';
import { godotSpecialist } from '../src/godot-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from '../src/release-artifacts.mjs';
import { releaseDownloadSchema } from '../src/release-targets.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('publishes one listing with reviewed Windows and Linux packages and revision-specific feedback', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-release-downloads-')));
  const database = join(root, 'studio.sqlite');
  const studio = openStudio(database, { stateDirectory: root });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const godot = { ...createLocalWorker({ jobs: studio.godotJobs, async perform(job) {
    const platform = job.workspace.endsWith('windows') ? 'windows' : 'linux';
    const outputDirectory = join(root, 'godot-builds', job.id);
    await mkdir(outputDirectory, { recursive: true });
    const executable = platform === 'windows' ? 'game.exe' : 'game';
    await writeFile(join(outputDirectory, executable), 'Fixture launcher', { mode: 0o755 });
    await writeFile(join(outputDirectory, 'game.pck'), 'Reviewed game data for ' + platform);
    const manifest = releaseManifestText({ engine: 'godot', version: 'Fixture 4', platform, architecture: 'x64', preset: platform,
      executable, smoke: { resource: 'res://smoke.gd', passed: true }, boot: { headless: true, frameLimit: 30, marker: 'Ready', passed: true },
      artifacts: await exportedFiles(outputDirectory) });
    await writeFile(join(outputDirectory, releaseManifestName), manifest);
    return { status: 'completed', outputDirectory, manifestHash: createHash('sha256').update(manifest).digest('hex'), answer: 'Checked sample package.' };
  } }), async ready() { return true; } };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot });
  const worker = createMissionWorker({ missions: studio.missions, runner, interval: 0 });
  const key = 'multi-platform-release-test-key';
  const server = createStudioServer({ store: studio, accessKey: key, runner, webBuilds }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    studio.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: auth ? cookie : '' } });
  async function post(path, fields, auth) {
    const response = await request(path, fields, auth);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await request('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const projectInfo = { title: 'Relay Crossroads', creator: 'GameBrain', media: 'game', description: 'Restore the station.' };
  const project = studio.createProject(projectInfo);
  const other = studio.createProject({ ...projectInfo, title: 'Separate project' });
  const otherRevision = studio.addRevision(other, { label: 'Other build', destination: 'external',
    url: 'https://example.test/other', notes: 'Separate project.' });
  const base = '/studio/projects/' + project;
  const review = { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed this exact target.' };
  const main = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from('<title>Relay Crossroads</title>') }],
    build => studio.addRevision(project, { label: 'Browser playtest', notes: 'Start the station.', destination: 'browser' }, null, null, build));
  const mainPath = base + '/revisions/' + main;
  await post(mainPath + '/review', review);
  async function packageRevision(platform) {
    const workspace = join(root, platform);
    await mkdir(workspace);
    studio.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [godotSpecialist.id], actions: ['build'] });
    const draft = await post(base + '/missions', { title: 'Export ' + platform, goal: 'Package the exact station build.' });
    await post(draft + '/tasks', { specialist: godotSpecialist.name, agentId: godotSpecialist.id, action: 'build', instructions: 'Export reviewed files.' });
    const id = draft.split('/').at(-1);
    await post(draft + '/authorize', { mode: 'mission', reviewed: studio.missions.details(project, id).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [task] = studio.missions.details(project, id).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    const label = platform === 'windows' ? 'Windows build' : 'Linux build';
    await post(base + '/revisions', { label, notes: 'Checked desktop package.', destination: 'download',
      hostedPackage: 'yes', nativeBuildId: task.delivery_id });
    return studio.projectDetails(project).revisions.find(item => item.label === label);
  }
  const windows = await packageRevision('windows');
  const linux = await packageRevision('linux');
  const windowsPath = base + '/revisions/' + windows.id;
  const linuxPath = base + '/revisions/' + linux.id;
  await post(windowsPath + '/review', review);
  const selected = { packageSelection: 'yes', expectedReleaseId: '',
    ['package-' + windows.id]: 'yes', ['package-' + linux.id]: 'yes' };
  assert.equal((await request(mainPath + '/publish', selected, false)).status, 401);
  assert.equal((await request(mainPath + '/publish', selected)).status, 409);
  assert.deepEqual(studio.catalog(), []);
  await post(linuxPath + '/review', review);
  assert.equal((await request(mainPath + '/publish', { ...selected, ['package-' + otherRevision]: 'yes' })).status, 404);
  const duplicate = studio.addRevision(project, { label: 'Second Linux build', destination: 'download', notes: 'Same target.' }, linux.buildEvidence);
  studio.review(project, duplicate, review);
  assert.equal((await request(mainPath + '/publish', { ...selected, ['package-' + duplicate]: 'yes' })).status, 409);
  const payload = join(studio.godotJobs.build(project, linux.buildEvidence.jobId).output_directory, 'game.pck');
  await writeFile(payload, 'Changed game data');
  try {
    assert.equal((await request(mainPath + '/publish', selected)).status, 409);
    assert.deepEqual(studio.catalog(), []);
  } finally {
    await writeFile(payload, 'Reviewed game data for linux');
  }

  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base);
      const primary = page.locator('#revision-' + main);
      await primary.getByText('Additional release destinations', { exact: true }).click();
      await primary.getByLabel('Windows · x64 · Windows build').check();
      await primary.getByLabel('Linux · x64 · Linux build').check();
      const [published] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === mainPath + '/publish' && response.request().method() === 'POST'),
        primary.getByRole('button', { name: 'Publish Browser playtest' }).click()
      ]);
      assert.equal(published.status(), 303);
      await page.goto(origin + '/releases/' + studio.catalog()[0].id);
      await page.getByRole('link', { name: 'Download Windows · x64' }).waitFor();
      await page.getByRole('link', { name: 'Download Linux · x64' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      const [download, activity] = await Promise.all([
        page.waitForEvent('download'),
        page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/activity') &&
          new URLSearchParams(response.request().postData()).get('kind') === 'open'),
        page.getByRole('link', { name: 'Download Windows · x64' }).click()
      ]);
      assert.equal(activity.status(), 204);
      assert.match(download.suggestedFilename(), /^gamebrain-package-/u);
    } finally { await browser.close(); }
  } else await post(mainPath + '/publish', selected);

  const [release] = studio.catalog();
  assert.equal(studio.catalog().length, 1);
  assert.equal(release.revision_id, main);
  await post(mainPath + '/publish', selected);
  assert.equal(studio.catalog()[0].id, release.id);
  for (const platform of ['windows', 'linux']) assert.equal(studio.catalog({ platform })[0].id, release.id);
  const releasePath = '/releases/' + release.id;
  const delivery = await (await request(releasePath + '/export', undefined, false)).json();
  assert.deepEqual(delivery.downloads.map(item => item.platform), ['linux', 'windows']);
  assert.equal(delivery.destination.url, origin + releasePath + '/play');
  assert.equal(studio.audience.projectReport(project).releases.filter(item => item.current).length, 3);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    assert.equal(studio.audience.projectReport(project).releases.find(item => item.id === release.id).opens, 1);
  }
  for (const { platform, url, releaseUrl } of delivery.downloads) {
    const response = await request(new URL(url).pathname, undefined, false);
    assert.equal(response.status, 200);
    const archive = await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()));
    for await (const file of archive.eachEntry()) {
      if (file.fileName === 'build/game.pck') {
        assert.equal((await buffer(await archive.openReadStreamPromise(file))).toString(), 'Reviewed game data for ' + platform);
      }
    }
    const page = new URL(releaseUrl).pathname;
    assert.match(await (await request(page, undefined, false)).text(), /Main release/u);
    await post(page + '/feedback', { kind: 'friction', note: 'Window mode on ' + platform }, false);
  }
  const feedback = studio.projectDetails(project).feedback;
  for (const item of feedback) {
    const target = item.note.endsWith('windows') ? windows : linux;
    const finding = studio.workbench.addFeedbackFinding(project, item.id, { title: 'Window mode',
      observed: item.note, expected: 'Open the window.' });
    assert.equal(studio.workbench.finding(project, finding).revision_id, target.id);
  }
  const signup = await request('/community/join', { handle: 'fixture-platform', password: 'A strong fixture password.' }, false);
  assert.equal(signup.status, 303);
  const reporter = studio.community.viewer(origin, signup.headers.get('set-cookie').split(';')[0]);
  const heldDownload = delivery.downloads.find(item => item.platform === 'linux');
  studio.moderation.fileReport(new URL(heldDownload.releaseUrl).pathname.split('/').at(-1), reporter.id,
    { category: 'rights', details: 'Check the rights on Linux.' });
  const [report] = studio.moderation.dashboard().pending.rows;
  studio.moderation.decide(report.id, { action: 'hold', note: 'Hold the Linux package for review.' });
  assert.equal((await request(new URL(heldDownload.url).pathname, undefined, false)).status, 404);
  assert.deepEqual(studio.catalog({ platform: 'linux' }), []);
  assert.match(await (await request(releasePath, undefined, false)).text(), /Download Windows · x64/u);
  assert.doesNotMatch(await (await request(releasePath, undefined, false)).text(), /Download Linux · x64/u);
  const [hold] = studio.moderation.dashboard().holds.rows;
  studio.moderation.restore(linux.id, { heldBy: hold.id, note: 'Linux rights verified.' });
  assert.equal((await request(mainPath + '/publish', { packageSelection: 'yes', expectedReleaseId: '' })).status, 409);
  await post(mainPath + '/publish', { packageSelection: 'yes', expectedReleaseId: release.id, ['package-' + windows.id]: 'yes' });
  const [updated] = studio.catalog();
  assert.notEqual(updated.id, release.id);
  assert.equal(studio.releaseDownloads(updated.id).length, 1);
  assert.equal(studio.releaseDownloads(release.id).length, 2);
  const legacyPath = join(root, 'previous-schema.sqlite');
  const reader = new DatabaseSync(database, { readOnly: true });
  try { await backup(reader, legacyPath); } finally { reader.close(); }
  const previous = new DatabaseSync(legacyPath);
  try {
    previous.exec(releaseDownloadSchema);
    previous.exec(`INSERT INTO release_download SELECT release_id, target_release_id FROM release_target;
      DROP TABLE release_target;`);
  } finally { previous.close(); }
  const migrated = openStudio(legacyPath);
  try {
    assert.deepEqual(migrated.releaseTargets(release.id), studio.releaseTargets(release.id));
    assert.deepEqual(migrated.releaseTargets(updated.id), studio.releaseTargets(updated.id));
    assert.equal(migrated.catalog({ platform: 'windows' })[0].id, updated.id);
  } finally { migrated.close(); }
  await post(base + '/withdraw', { releaseId: updated.id });
  for (const item of delivery.downloads) assert.equal((await request(new URL(item.url).pathname, undefined, false)).status, 404);
  assert.deepEqual(studio.catalog(), []);
});
