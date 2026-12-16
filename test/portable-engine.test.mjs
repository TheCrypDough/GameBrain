import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { appendFile, chmod, cp, mkdir, mkdtemp, readFile, realpath, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createDesktopStartupRunner, desktopStartupSpecialist } from '../src/desktop-startup.mjs';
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
const assembler = process.env.GAMEBRAIN_TEST_AS;
const linker = process.env.GAMEBRAIN_TEST_LD;
const marker = 'Signal Garden: the relay route passed.';
const desktopMarker = 'The standalone relay started from the Steam depot.';

async function exercise(t, live) {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-portable-test-')));
  const workspace = join(temp, 'project');
  const state = join(temp, 'original-studio');
  const outputRoot = join(state, 'portable-packages');
  const probe = { tool: 'node', args: ['--version'], line: process.version };
  const engine = live ? 'LÖVE' : 'Fixture engine';
  const platform = ({ win32: 'windows', linux: 'linux', darwin: 'macos' })[process.platform];
  const desktop = !live && ['linux', 'windows'].includes(platform);
  const nativeLinux = desktop && platform === 'linux' && process.arch === 'x64' && assembler && linker && python;
  const artifactPath = live ? 'signal-garden.love' : platform === 'windows' ? 'relay.exe' : 'relay';
  if (live) {
    await cp(new URL('../fixtures/love/signal-garden/', import.meta.url), workspace, { recursive: true });
  } else {
    await mkdir(join(workspace, 'src'), { recursive: true });
    const check = { tool: 'node', args: ['produce.mjs'], line: 'Fixture verified' };
    const build = nativeLinux
      ? [check, { tool: 'as', args: ['src/player.s', '-o', 'player.o'] },
        { tool: 'ld', args: ['player.o', '-o', '{output}/' + artifactPath] }]
      : [{ ...check, args: ['produce.mjs', '{output}/' + artifactPath] }];
    const profile = { probe, test: [check], build, ...(desktop && { desktopLauncher: artifactPath }) };
    await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine, version: process.version.slice(1),
      inputs: ['produce.mjs', 'src'], profiles: { linux: profile, windows: profile, macos: profile } }));
    await writeFile(join(workspace, 'src', 'source.txt'), 'Approved game data');
    if (nativeLinux) await writeFile(join(workspace, 'src', 'player.s'), [
      '.section .rodata', 'message: .ascii "' + desktopMarker + '\\n"', 'message_size = . - message',
      '.text', '.globl _start', '_start:',
      '  mov $1, %rax', '  mov $1, %rdi', '  lea message(%rip), %rsi', '  mov $message_size, %rdx', '  syscall',
      '  mov $60, %rax', '  xor %rdi, %rdi', '  syscall', ''
    ].join('\n'));
    await writeFile(join(workspace, 'produce.mjs'), `import assert from 'node:assert/strict';
      import { readFile, writeFile } from 'node:fs/promises';
      assert.equal(process.env.GAMEBRAIN_TEST_PRIVATE, undefined);
      const source = await readFile('src/source.txt');
      if (process.argv[2]) {
        const header = Buffer.alloc(72);
        if (process.platform === 'win32') {
          header.write('MZ');
          header.writeUInt32LE(64, 0x3c);
          header.write('PE\\0\\0', 64);
          header.writeUInt16LE(0x8664, 68);
        } else if (process.platform === 'linux') {
          header.writeUInt32BE(0x7f454c46);
          header[4] = 2;
          header[5] = 1;
          header.writeUInt16LE(0x3e, 18);
        }
        await writeFile(process.argv[2], Buffer.concat([header, source]), { mode: 0o755 });
      }
      console.log('Fixture verified');
      console.log('GAMEBRAIN_METRIC start_delay 123 ms');
    `);
  }
  const tools = readPortableTools(JSON.stringify(live ? { love, python } : { node: process.execPath,
    ...(nativeLinux && { as: assembler, ld: linker }) }));
  assert.throws(() => readPortableTools('{"engine":"not-an-absolute-path"}'), /absolute executable paths/u);
  await mkdir(state);
  let store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let clock = Date.now();
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot, tools, clock: () => clock });
  const desktopStartup = live ? createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state, tools, clock: () => clock }) : undefined;
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, portableEngine, desktopStartup });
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
  await post(index + '/scope', { workspace, mode: 'mission',
    agents: ['gamebrain-portable-engine', ...(live ? [desktopStartupSpecialist.id] : [])].join('\n'), 'allow-test': 'yes', 'allow-build': 'yes' });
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
    if (desktop) {
      const settings = JSON.parse(original);
      settings.profiles[platform].desktopLauncher = '../outside.exe';
      await writeFile(pipeline, JSON.stringify(settings));
      assert.equal((await send(draft, { plan: 'build' })).status, 400);
      settings.profiles[platform].desktopLauncher = platform === 'windows' ? 'absent.exe' : 'absent';
      await writeFile(pipeline, JSON.stringify(settings));
      const missing = await authorize(await post(draft, { plan: 'build' }), 2);
      assert.equal(missing.tasks[0].run_state, 'failed');
      assert.match(missing.tasks[0].answer, /desktop launcher is missing/u);
    }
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
    await page.getByText('Check the finished package', { exact: true }).click();
    await page.getByLabel('Expected desktop startup line').fill(marker);
    await Promise.all([page.waitForURL('**/missions/*'), page.getByRole('button', { name: 'Draft portable pipeline' }).click()]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    missionPath = new URL(page.url()).pathname;
  } else {
    missionPath = await post(draft, { plan: 'test-build', ...(live && { startupLog: marker }) });
  }
  const approvalPage = await (await send(missionPath)).text();
  assert.match(approvalPage, /Review pipeline commands and inputs/u);
  assert.match(approvalPage, /--version/u);
  if (desktop) assert.match(approvalPage, /Desktop launcher/u);
  if (live) assert.match(approvalPage, /Registered runtime [\s\S]*Runtime SHA-256/u);
  const completed = await authorize(missionPath, live ? 6 : 4);
  assert.equal(completed.complete, true, JSON.stringify(completed.tasks.map(task => task.answer)));
  const results = store.portableEngines.list(project);
  const build = results.find(run => run.action === 'build');
  const checked = results.find(run => run.action === 'test');
  if (!live) {
    const { records } = store.missions.researchOptions(project, completed.id);
    assert.deepEqual(records.find(r => r.kind === 'Pipeline test').metrics, [{ name: 'start_delay', value: 123, unit: 'ms' }]);
    assert.equal(records.find(r => r.kind === 'Package build').metrics, undefined);
  }
  assert.equal(checked.evidence.checks[0].line, live ? marker : 'Fixture verified');
  assert.equal(checked.evidence.inputs.sha256, build.evidence.inputs.sha256);
  assert.equal(checked.evidence.inputs.count, live || nativeLinux ? 3 : 2);
  if (desktop) assert.deepEqual(build.evidence.desktopLauncher, { path: artifactPath, architecture: 'x64' });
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
  if (!live) await post(base + '/revisions', revisionFields);
  const [revision] = store.projectDetails(project).revisions;
  if (live) {
    const report = JSON.parse(completed.tasks[2].desktop_startup);
    const runtime = { tool: 'love', sha256: createHash('sha256').update(await readFile(love)).digest('hex') };
    assert.deepEqual([report.outcome, report.marker, report.buildId, report.launcher, report.runtime],
      ['passed', marker, build.id, artifactPath, runtime]);
    assert.equal(revision.desktopStartupChecks[0].packageSha256, report.packageSha256);
    assert.deepEqual(revision.desktopStartupChecks[0].runtime, runtime);
  }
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
  assert.match(await (await send(base)).text(), live ? /Publish LÖVE desktop build/u : /Publish First release/u);
  const install = join(steamapps, 'common', 'Signal Garden');
  await mkdir(install, { recursive: true });
  const installedArtifact = join(install, artifactPath);
  const kitPath = base + '/marketing/steam';
  const steamTarget = { appId: '2000', [platform + 'Revision']: revision.id, [platform + 'Depot']: '2001' };
  if (desktop) {
    assert.match(await (await send(kitPath)).text(), /First release · Fixture engine ·\s*x64/u);
    assert.equal((await send(kitPath, steamTarget, false)).status, 401);
    assert.equal((await send('/studio/projects/' + other + '/marketing/steam', steamTarget)).status, 409);
    assert.equal((await send(kitPath, { ...steamTarget, [platform + 'Folder']: workspace })).status, 409);
    const kit = await send(kitPath, steamTarget);
    assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
    const preview = Buffer.from(await kit.arrayBuffer());
    assert.ok(preview.includes(Buffer.from('content/' + platform + '/' + artifactPath)));
    assert.ok(preview.includes(bytes));
    if (nativeLinux) {
      const zipPath = join(temp, 'steampipe.zip');
      await writeFile(zipPath, preview);
      const unpack = await execute(python, ['-c', [
        'import os, pathlib, sys, zipfile',
        'with zipfile.ZipFile(sys.argv[1]) as archive:',
        '    entry = archive.getinfo(sys.argv[2])',
        '    pathlib.Path(sys.argv[3]).write_bytes(archive.read(entry))',
        '    os.chmod(sys.argv[3], (entry.external_attr >> 16) & 0o777)',
        '    print(archive.read("steam-kit.json").decode())'
      ].join('\n'), zipPath, 'content/linux/' + artifactPath, installedArtifact], { timeout: 15_000 });
      const [depot] = JSON.parse(unpack.stdout).depots;
      assert.equal(depot.executable, artifactPath);
      assert.equal(depot.files[0].sha256, build.evidence.artifacts[0].sha256);
      const launch = await execute(installedArtifact, [], { timeout: 15_000 });
      assert.equal(launch.stdout.trim(), desktopMarker);
      t.diagnostic('Built the Linux launcher, extracted the reviewed SteamPipe ZIP with its execute permission, and ran the staged Steam install.');
    }
  } else if (live) {
    assert.deepEqual(store.steamRevisions(project), []);
  }
  if (!nativeLinux) await writeFile(installedArtifact, bytes, { mode: 0o755 });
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
  if (desktop) assert.equal((await send(kitPath, steamTarget)).status, 409);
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
