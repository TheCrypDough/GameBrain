import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { appendFile, chmod, cp, mkdir, mkdtemp, readFile, realpath, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner, readPortableTools, verifyPortableResult } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSteamInstallCheck } from '../src/steam-install.mjs';
import { managedJobOutput } from '../src/studio-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const love = process.env.GAMEBRAIN_TEST_LOVE;
const python = process.env.GAMEBRAIN_TEST_PYTHON;
const marker = 'Signal Garden: the relay route passed.';

async function exercise(t, live) {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-portable-test-')));
  const workspace = join(temp, 'project');
  const state = join(temp, 'original-studio');
  const outputRoot = join(state, 'portable-packages');
  const probe = { tool: 'node', args: ['--version'], line: process.version };
  const engine = live ? 'LÖVE' : 'Fixture engine';
  const artifactPath = live ? 'signal-garden.love' : 'fixture.bin';
  if (live) {
    await cp(new URL('../fixtures/love/signal-garden/', import.meta.url), workspace, { recursive: true });
  } else {
    await mkdir(join(workspace, 'src'), { recursive: true });
    const profile = { probe, test: [{ tool: 'node', args: ['produce.mjs'], line: 'Fixture verified' }],
      build: [{ tool: 'node', args: ['produce.mjs', '{output}/' + artifactPath], line: 'Fixture verified' }] };
    await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine, version: process.version.slice(1),
      inputs: ['produce.mjs', 'src'], profiles: { linux: profile, windows: profile, macos: profile } }));
    await writeFile(join(workspace, 'src', 'source.txt'), 'Approved game data');
    await writeFile(join(workspace, 'produce.mjs'), `import assert from 'node:assert/strict';
      import { readFile, writeFile } from 'node:fs/promises';
      assert.equal(process.env.GAMEBRAIN_TEST_PRIVATE, undefined);
      const source = await readFile('src/source.txt');
      if (process.argv[2]) await writeFile(process.argv[2], source);
      console.log('Fixture verified');
    `);
  }
  const tools = readPortableTools(JSON.stringify(live ? { love, python } : { node: process.execPath }));
  assert.throws(() => readPortableTools('{"engine":"not-an-absolute-path"}'), /absolute executable paths/u);
  await mkdir(state);
  let store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let clock = Date.now();
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot, tools, clock: () => clock });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, portableEngine });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const key = 'portable-engine-fixture-local-key';
  const steamapps = join(temp, 'steamapps');
  let server = createStudioServer({ store, runner, accessKey: key, steamInstall: createSteamInstallCheck({ steamapps }) });
  let browser;
  t.after(async () => {
    await browser?.close();
    await worker.stop();
    await runner.stop();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(temp, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(auth && cookie && { Cookie: cookie }) }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Signal Garden', media: 'game', creator: 'Fixture', description: 'Tune the relays.' });
  const other = store.createProject({ title: 'Other project', media: 'game', creator: 'Fixture', description: 'Permission checks.' });
  const base = '/studio/projects/' + project;
  const index = base + '/missions';
  const draft = index + '/portable-engine';
  assert.equal((await send(draft, { plan: 'test-build' }, false)).status, 401);
  assert.equal((await send(draft, { plan: 'test-build' })).status, 409);
  await post(index + '/scope', { workspace, mode: 'mission', agents: 'gamebrain-portable-engine', 'allow-test': 'yes', 'allow-build': 'yes' });
  assert.match(await (await send(index)).text(), /Draft portable pipeline/u);

  async function authorize(path, ticks) {
    const id = path.split('/').at(-1);
    assert.equal(await worker.tick(), false);
    const before = store.missions.details(project, id);
    assert.equal(before.state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: before.reviewKey });
    for (let next = 0; next < ticks; next++) {
      assert.equal(await worker.tick(), true, JSON.stringify(store.missions.details(project, id).tasks.map(task => task.answer)));
      await runner.stop();
      clock += 4000;
    }
    return store.missions.details(project, id);
  }

  if (!live) {
    const source = join(workspace, 'src', 'source.txt');
    const before = await readFile(source);
    const stale = await post(draft, { plan: 'test' });
    await appendFile(source, ' after draft');
    const rejected = await authorize(stale, 2);
    assert.equal(rejected.tasks[0].run_state, 'failed');
    assert.match(rejected.tasks[0].answer, /changed after review/u);
    await writeFile(source, before);

    const pipeline = join(workspace, 'gamebrain-pipeline.json');
    const original = await readFile(pipeline, 'utf8');
    const broken = JSON.parse(original);
    for (const profile of Object.values(broken.profiles)) profile.build[0].line = 'Missing package check';
    await writeFile(pipeline, JSON.stringify(broken));
    const failedBuild = await authorize(await post(draft, { plan: 'build' }), 2);
    assert.equal(failedBuild.tasks[0].run_state, 'failed');
    assert.match(failedBuild.tasks[0].answer, /Missing package check/u);
    assert.deepEqual(await readdir(outputRoot), []);
    await writeFile(pipeline, original);
  }

  let missionPath;
  const chrome = live && process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    await page.goto(origin + '/studio/sign-in');
    await page.getByLabel('Studio access key').fill(key);
    await Promise.all([page.waitForURL('**/studio'), page.getByRole('button', { name: 'Open Studio' }).click()]);
    await page.goto(origin + index);
    await page.getByLabel('Pipeline actions').selectOption('test-build');
    await Promise.all([page.waitForURL('**/missions/*'), page.getByRole('button', { name: 'Draft portable pipeline' }).click()]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    missionPath = new URL(page.url()).pathname;
  } else {
    missionPath = await post(draft, { plan: 'test-build' });
  }
  const approvalPage = await (await send(missionPath)).text();
  assert.match(approvalPage, /Review pipeline commands and inputs/u);
  assert.match(approvalPage, /--version/u);
  const completed = await authorize(missionPath, 4);
  assert.equal(completed.complete, true, JSON.stringify(completed.tasks.map(task => task.answer)));
  const results = store.portableEngines.list(project);
  const build = results.find(run => run.action === 'build');
  const checked = results.find(run => run.action === 'test');
  assert.equal(checked.evidence.checks[0].line, live ? marker : 'Fixture verified');
  assert.equal(checked.evidence.inputs.sha256, build.evidence.inputs.sha256);
  assert.equal(checked.evidence.inputs.count, live ? 3 : 2);
  assert.deepEqual(build.evidence.artifacts.map(file => file.path), [artifactPath]);
  assert.equal(await readdir(outputRoot).then(files => files.length), 1);
  let artifact = join(build.output_directory, artifactPath);
  const bytes = await readFile(artifact);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), build.evidence.artifacts[0].sha256);
  if (live) assert.equal(bytes.readUInt32LE(0), 0x04034b50);

  const revisionFields = { label: 'First release', notes: 'Review the package.', destination: 'download',
    portableResultId: build.id, hostedPackage: 'yes' };
  assert.equal((await send('/studio/projects/' + other + '/revisions', revisionFields)).status, 404);
  assert.equal((await send(base + '/revisions', { ...revisionFields, portableResultId: checked.id })).status, 400);
  await post(base + '/revisions', revisionFields);
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.buildEvidence.engine, engine);
  assert.equal(revision.mission_id, build.mission_id);
  assert.deepEqual(store.steamRevisions(project), []);
  const target = base + '/revisions/' + revision.id;
  const ownerPackage = target + '/package';
  assert.equal((await send(ownerPackage, undefined, false)).status, 401);
  const bundle = await send(ownerPackage);
  assert.equal(bundle.status, 200, bundle.ok ? undefined : await bundle.text());
  const archiveBytes = Buffer.from(await bundle.arrayBuffer());
  assert.ok(archiveBytes.includes(Buffer.from('build/' + artifactPath)));
  if (live) {
    const archiveName = join(temp, 'download.zip');
    await writeFile(archiveName, archiveBytes);
    await execute(python, ['-m', 'zipfile', '-e', archiveName, join(temp, 'extracted')], { timeout: 15000 });
    const extracted = join(temp, 'extracted', 'build', artifactPath);
    assert.deepEqual(await readFile(extracted), bytes);
    const boot = await execute(love, [extracted, '--verify'], { timeout: 15000, windowsHide: true });
    assert.ok(boot.stdout.split(/\r?\n/u).includes(marker));
  }

  assert.equal((await send(target + '/publish', {})).status, 409);
  await post(target + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Verified the exact package.' });
  assert.match(await (await send(base)).text(), /Publish First release/u);
  const install = join(steamapps, 'common', 'Signal Garden');
  await mkdir(install, { recursive: true });
  const installedArtifact = join(install, artifactPath);
  await writeFile(installedArtifact, bytes);
  await writeFile(join(steamapps, 'appmanifest_2000.acf'), '"AppState" { "appid" "2000" "buildid" "2007" "StateFlags" "4" ' +
    '"installdir" "Signal Garden" "InstalledDepots" { "2001" { "manifest" "7833456789000000123" } } }');
  await post(base + '/marketing/steam/install', { revisionId: revision.id, appId: '2000', depotId: '2001', buildId: '2007', branch: 'default' });
  const [steamCheck] = store.steamInstalls.list(project);
  assert.deepEqual([steamCheck.revision_id, steamCheck.platform, steamCheck.branch, steamCheck.files],
    [revision.id, revision.buildEvidence.platform, 'public', 1]);
  if (live) {
    const runInstalled = await execute(love, [installedArtifact, '--verify'], { timeout: 15000, windowsHide: true });
    assert.ok(runInstalled.stdout.split(/\r?\n/u).includes(marker));
    t.diagnostic('LÖVE launched the portable output after Studio verified its installed file against the accepted revision.');
  }
  await appendFile(artifact, 'unreviewed modification');
  assert.equal((await send(ownerPackage)).status, 409);
  assert.equal((await send(target + '/publish', {})).status, 409);
  await writeFile(artifact, bytes);
  await post(target + '/publish', {});
  const [entry] = store.catalog();
  const publicUrl = '/releases/' + entry.id + '/download';
  const share = await (await send('/releases/' + entry.id + '/export', undefined, false)).json();
  assert.equal(share.destination.url, origin + publicUrl);
  const published = await send(publicUrl, undefined, false);
  assert.equal(published.status, 200);
  assert.deepEqual(Buffer.from(await published.arrayBuffer()), archiveBytes);
  if (!live) {
    await browser?.close();
    browser = undefined;
    await new Promise(resolve => server.close(resolve));
    store.close();
    const relocated = join(temp, 'relocated-studio');
    await rename(state, relocated);
    store = openStudio(join(relocated, 'studio.sqlite'), { stateDirectory: relocated });
    server = createStudioServer({ store, accessKey: key });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await send(ownerPackage)).status, 401);
    cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
    assert.deepEqual(store.portableEngines.get(project, build.id).evidence, build.evidence);
    assert.deepEqual(Buffer.from(await (await send(ownerPackage)).arrayBuffer()), archiveBytes);
    assert.deepEqual(Buffer.from(await (await send(publicUrl, undefined, false)).arrayBuffer()), archiveBytes);
    artifact = join(relocated, 'portable-packages', build.id, 'build', artifactPath);
  }
  await appendFile(artifact, 'changed after publication');
  assert.equal((await send(publicUrl, undefined, false)).status, 409);
  await writeFile(artifact, bytes);
  await post(base + '/withdraw', { releaseId: entry.id });
  assert.equal((await send(publicUrl, undefined, false)).status, 404);
}

test('a portable pipeline ties framework commands and immutable packages to reviewed releases', { timeout: 90_000 }, t => exercise(t, false));

test('a Windows package saved under an old state path can be verified from the Linux state directory', {
  skip: process.platform !== 'linux' && 'Checks Windows package metadata on a Linux filesystem.'
}, async t => {
  const state = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-restored-package-')));
  t.after(() => rm(state, { recursive: true, force: true }));
  const id = 'c'.repeat(64);
  const output = join(state, 'portable-packages', id, 'build');
  const path = join(output, 'player.exe');
  const bytes = Buffer.from('fixture Windows player');
  await mkdir(output, { recursive: true });
  await writeFile(path, bytes);
  await chmod(path, 0o755);
  const evidence = { platform: 'windows', artifacts: [{ path: 'player.exe', bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'), executable: false }] };
  const job = { id, evidence, output_directory: ['C:', 'Studio Backup', 'portable-packages', id, 'build'].join('\\') };
  const restored = managedJobOutput(job, state, 'portable-packages', 'build');
  assert.equal(restored.output_directory, output);
  await verifyPortableResult(restored);
  const linuxEvidence = { ...evidence, platform: 'linux' };
  await assert.rejects(verifyPortableResult({ ...restored, evidence: linuxEvidence }), /Restore the reviewed package/u);
  await appendFile(path, 'changed');
  await assert.rejects(verifyPortableResult(restored), /Restore the reviewed package/u);
});

test('native LÖVE and Python build a reviewed package through the engine-neutral workflow', {
  skip: (!love || !python) && 'Set GAMEBRAIN_TEST_LOVE and GAMEBRAIN_TEST_PYTHON to native executable paths.', timeout: 90_000
}, t => exercise(t, true));
