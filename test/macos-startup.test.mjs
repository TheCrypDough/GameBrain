import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { chmod, lstat, mkdir, mkdtemp, readFile, readlink, realpath, readdir, rename, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createDesktopStartupRunner, desktopStartupSpecialist } from '../src/desktop-startup.mjs';
import { inspectMacOSLauncher } from '../src/macos-launcher.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner, portableSpecialist, verifyPortableLinks } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { verifyRevisionPackage } from '../src/revision-package.mjs';
import { createSteamInstallCheck } from '../src/steam-install.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const intel = 0x01000007;
const arm = 0x0100000c;

test('validates macOS executable slices and rejects invalid universal tables', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-mach-o-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const binary = join(root, 'player');
  function slice(cpu, type = 2) {
    const bytes = Buffer.alloc(48);
    bytes.writeUInt32LE(0xfeedfacf, 0);
    bytes.writeUInt32LE(cpu, 4);
    bytes.writeUInt32LE(type, 12);
    bytes.writeUInt32LE(1, 16);
    bytes.writeUInt32LE(16, 20);
    return bytes;
  }
  for (const [cpu, arch] of [[intel, 'x64'], [arm, 'arm64']]) {
    await writeFile(binary, slice(cpu));
    assert.equal(await inspectMacOSLauncher(binary), arch);
  }
  for (const wide of [false, true]) {
    const recordBytes = wide ? 32 : 20;
    const table = Buffer.alloc(8 + recordBytes * 2);
    table.writeUInt32BE(wide ? 0xcafebabf : 0xcafebabe);
    table.writeUInt32BE(2, 4);
    for (const [index, cpu] of [intel, arm].entries()) {
      const record = 8 + index * recordBytes;
      const offset = table.length + index * 48;
      table.writeUInt32BE(cpu, record);
      if (wide) {
        table.writeBigUInt64BE(BigInt(offset), record + 8);
        table.writeBigUInt64BE(48n, record + 16);
      } else {
        table.writeUInt32BE(offset, record + 8);
        table.writeUInt32BE(48, record + 12);
      }
    }
    await writeFile(binary, Buffer.concat([table, slice(intel), slice(arm)]));
    assert.equal(await inspectMacOSLauncher(binary), 'universal');
    await writeFile(binary, Buffer.concat([table, slice(intel), slice(intel)]));
    await assert.rejects(inspectMacOSLauncher(binary), /architecture records differ/u);
    await writeFile(binary, Buffer.concat([table, slice(intel)]));
    await assert.rejects(inspectMacOSLauncher(binary), /invalid Mach-O slice/u);
  }
  await writeFile(binary, slice(arm, 6));
  await assert.rejects(inspectMacOSLauncher(binary), /Mach-O executable/u);
});

test('macOS package manifests admit only verified internal symbolic links', () => {
  const file = { path: 'Relay/Versions/A/ready.txt' };
  const link = (path, symbolicLink) => ({
    path, symbolicLink, executable: false, bytes: Buffer.byteLength(symbolicLink),
    sha256: createHash('sha256').update(symbolicLink).digest('hex')
  });
  const current = link('Relay/Versions/Current', './A');
  const ready = link('Relay/ready.txt', 'Versions/Current/ready.txt');
  assert.deepEqual(verifyPortableLinks([file, ready, current], 'macos'), [ready, current]);
  assert.throws(() => verifyPortableLinks([file, current], 'linux'), /supported in macOS/u);
  assert.throws(() => verifyPortableLinks([file, { ...current, bytes: 1 }], 'macos'), /differs from its package receipt/u);
  assert.throws(() => verifyPortableLinks([file, current, link('Relay/Versions/A', '../ready.txt')], 'macos'), /conflicting portable paths/u);
  for (const [target, reason] of [
    ['/absolute', /relative symbolic link/u],
    ['../../outside', /leaves the macOS package/u],
    ['missing', /missing package target/u],
    ['ready.txt', /loops/u],
    ['Versions/A/ready.txt/child', /crosses a file/u]
  ]) {
    assert.throws(() => verifyPortableLinks([file, link(ready.path, target)], 'macos'), reason);
  }
});

test('macOS ships an accepted universal app through Discover and a staged Steam depot', {
  skip: process.platform !== 'darwin' && 'Requires a Mac with the standard Xcode command-line tools.', timeout: 90_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-macos-app-')));
  const workspace = join(root, 'workspace');
  const state = join(root, 'studio');
  const steamapps = join(root, 'steamapps');
  const app = 'Relay Watch.app';
  const player = app + '/Contents/MacOS/relay';
  const framework = app + '/Contents/Frameworks/RelaySignal.framework';
  const marker = 'Relay Watch loaded its packaged resource.';
  const tools = new Map([['node', process.execPath], ['clang', '/usr/bin/clang'], ['codesign', '/usr/bin/codesign']]);
  await Promise.all([workspace, state].map(directory => mkdir(directory)));
  await writeFile(join(workspace, 'main.c'), `
    #include <stdio.h>
    #include <stdlib.h>
    #include <string.h>
    #include <unistd.h>
    extern int relay_loaded(void);
    int main(int argc, char **argv) {
      if (argc != 2 || strcmp(argv[1], "--gamebrain-startup-check")) return 2;
      if (!relay_loaded()) return 6;
      char cwd[4096], line[256];
      const char *home = getenv("HOME");
      if (!getcwd(cwd, sizeof(cwd))) return 3;
      if (strstr(cwd, "desktop-startup-work") && (!home || !strstr(home, "desktop-startup-work"))) return 4;
      FILE *resource = fopen("../Resources/ready.txt", "r");
      if (!resource || !fgets(line, sizeof(line), resource)) return 5;
      fclose(resource);
      fputs(line, stdout);
      return 0;
    }`);
  await writeFile(join(workspace, 'relay-signal.c'), 'int relay_loaded(void) { return 1; }\n');
  await writeFile(join(workspace, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
    <plist version="1.0"><dict>
    <key>CFBundleExecutable</key><string>relay</string>
    <key>CFBundleIdentifier</key><string>org.gamebrain.fixture.relay-watch</string>
    <key>CFBundleName</key><string>Relay Watch</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleVersion</key><string>1</string>
    </dict></plist>`);
  await writeFile(join(workspace, 'Framework.plist'), `<?xml version="1.0" encoding="UTF-8"?>
    <plist version="1.0"><dict>
    <key>CFBundleExecutable</key><string>RelaySignal</string>
    <key>CFBundleIdentifier</key><string>org.gamebrain.fixture.relay-signal</string>
    <key>CFBundleName</key><string>RelaySignal</string>
    <key>CFBundlePackageType</key><string>FMWK</string>
    <key>CFBundleVersion</key><string>1</string>
    </dict></plist>`);
  await writeFile(join(workspace, 'ready.txt'), marker + '\n');
  await writeFile(join(workspace, 'package.mjs'), `import { copyFile, mkdir, symlink } from 'node:fs/promises';
    import { join } from 'node:path';
    const target = join(process.argv[2], ${JSON.stringify(app)}, 'Contents');
    for (const folder of ['MacOS', 'Resources']) await mkdir(join(target, folder), { recursive: true });
    await copyFile('Info.plist', join(target, 'Info.plist'));
    await copyFile('ready.txt', join(target, 'Resources', 'ready.txt'));
    const framework = join(target, 'Frameworks', 'RelaySignal.framework');
    await mkdir(join(framework, 'Versions/A/Resources'), { recursive: true });
    await copyFile('Framework.plist', join(framework, 'Versions/A/Resources/Info.plist'));
    await symlink('A', join(framework, 'Versions/Current'));
    await symlink('Versions/Current/Resources', join(framework, 'Resources'));
    await symlink('Versions/Current/RelaySignal', join(framework, 'RelaySignal'));`);
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Relay Watch', version: process.versions.node,
    inputs: ['main.c', 'relay-signal.c', 'Info.plist', 'Framework.plist', 'ready.txt', 'package.mjs'], profiles: { macos: {
      probe: { tool: 'node', args: ['--version'], line: process.version },
      test: [{ tool: 'clang', args: ['-fsyntax-only', 'main.c'] }, { tool: 'node', args: ['--version'], line: process.version }],
      build: [
        { tool: 'node', args: ['package.mjs', '{output}'] },
        { tool: 'clang', args: ['-arch', 'arm64', '-arch', 'x86_64', '-dynamiclib', 'relay-signal.c', '-install_name',
          '@rpath/RelaySignal.framework/RelaySignal', '-o', '{output}/' + framework + '/Versions/A/RelaySignal'] },
        { tool: 'codesign', args: ['--force', '--sign', '-', '--timestamp=none', '{output}/' + framework] },
        { tool: 'clang', args: ['-arch', 'arm64', '-arch', 'x86_64', 'main.c', '-F{output}/' + app + '/Contents/Frameworks',
          '-framework', 'RelaySignal', '-Wl,-rpath,@executable_path/../Frameworks', '-o', '{output}/' + player] },
        { tool: 'codesign', args: ['--force', '--sign', '-', '--timestamp=none', '{output}/' + app] }
      ], desktopLauncher: player
    } } }));
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let at = Date.now();
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot: join(state, 'portable-packages'), tools, clock: () => at });
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state, tools, clock: () => at });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, portableEngine, desktopStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const key = 'gamebrain-macos-launch-fixture';
  const steamInstall = createSteamInstallCheck({ steamapps, clock: () => at });
  const server = createStudioServer({ store, runner, accessKey: key, steamInstall }).listen(0, '127.0.0.1');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(auth && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Relay Watch', media: 'game', creator: 'Fixture', description: 'A portable Mac build.' });
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [portableSpecialist.id, desktopStartupSpecialist.id], actions: ['test', 'build'] });
  const base = '/studio/projects/' + project;
  assert.match(await (await send(base + '/missions')).text(), /Expected desktop startup line/u);
  const draft = await post(base + '/missions/portable-engine', { plan: 'test-build', startupLog: marker });
  const missionId = draft.split('/').at(-1);
  const details = () => store.missions.details(project, missionId);
  assert.equal(await worker.tick(), false);
  await post(draft + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  for (let step = 0; step < 6; step++) {
    assert.equal(await worker.tick(), true, JSON.stringify(details().tasks.map(task => task.answer)));
    await runner.stop();
    at += 4000;
  }
  assert.equal(details().complete, true, JSON.stringify(details().tasks.map(task => task.answer)));
  const report = JSON.parse(details().tasks[2].desktop_startup);
  const [revision] = store.projectDetails(project).revisions;
  assert.deepEqual([report.outcome, report.exitCode, report.launcher, report.revisionId], ['passed', 0, player, revision.id]);
  assert.deepEqual(revision.buildEvidence.desktopLauncher, { path: player, architecture: 'universal', appBundle: app });
  assert.equal(revision.desktopStartupChecks[0].packageSha256, report.packageSha256);
  const build = store.portableEngines.get(project, report.buildId);
  const frameworkLink = framework + '/RelaySignal';
  const storedLink = join(build.output_directory, frameworkLink);
  assert.equal((await lstat(storedLink)).isFile(), true);
  assert.equal(await readFile(storedLink, 'utf8'), 'Versions/Current/RelaySignal');
  assert.equal(build.evidence.artifacts.filter(file => file.symbolicLink).length, 3);
  const revisionPath = base + '/revisions/' + revision.id;
  const steamPath = base + '/marketing/steam';
  const kitFields = { appId: '1100', macosRevision: revision.id, macosDepot: '1101' };
  assert.equal((await send(steamPath, kitFields)).status, 409);
  await writeFile(storedLink, 'Versions/Other/RelaySignal');
  assert.equal((await send(revisionPath + '/package')).status, 409);
  await writeFile(storedLink, 'Versions/Current/RelaySignal');
  assert.equal((await send(revisionPath + '/publish', {})).status, 409);
  const privateZip = Buffer.from(await (await send(revisionPath + '/package')).arrayBuffer());
  await post(revisionPath + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The checked Mac player read its packaged resource.' });
  await post(revisionPath + '/publish', {});
  const [release] = store.catalog();
  const publicZip = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(publicZip.status, 200);
  assert.deepEqual(Buffer.from(await publicZip.arrayBuffer()), privateZip);
  const zipPath = join(root, 'reviewed.zip');
  const extracted = join(root, 'extracted');
  await writeFile(zipPath, privateZip);
  await execute('/usr/bin/unzip', ['-q', zipPath, '-d', extracted], { timeout: 15_000 });
  const verifiedBundle = join(extracted, 'build', app);
  assert.equal(await readlink(join(extracted, 'build', frameworkLink)), 'Versions/Current/RelaySignal');
  assert.equal(await readlink(join(extracted, 'build', framework, 'Versions/Current')), 'A');
  await execute('/usr/bin/codesign', ['--verify', '--deep', '--strict', verifiedBundle], { timeout: 15_000 });
  const downloadedPlayer = join(extracted, 'build', player);
  assert.ok((await stat(downloadedPlayer)).mode & 0o111);
  assert.equal(await inspectMacOSLauncher(downloadedPlayer), 'universal');
  const launched = await execute(downloadedPlayer, ['--gamebrain-startup-check'], { cwd: dirname(downloadedPlayer), timeout: 15_000 });
  assert.equal(launched.stdout.trim(), marker);
  assert.equal(await readFile(join(extracted, 'build', app, 'Contents', 'Resources', 'ready.txt'), 'utf8'), marker + '\n');
  assert.deepEqual(await readdir(join(state, 'desktop-startup-work')), []);

  assert.match(await (await send(steamPath)).text(), /Accepted macOS revision/u);
  const kit = await send(steamPath, kitFields);
  assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
  const kitPath = join(root, 'steam-preview.zip');
  const kitDirectory = join(root, 'steam-preview');
  await writeFile(kitPath, Buffer.from(await kit.arrayBuffer()));
  await execute('/usr/bin/unzip', ['-q', kitPath, '-d', kitDirectory], { timeout: 15_000 });
  const receipt = JSON.parse(await readFile(join(kitDirectory, 'steam-kit.json'), 'utf8'));
  assert.equal(receipt.preview, true);
  const [depot] = receipt.depots;
  assert.deepEqual([depot.id, depot.platform, depot.launchOption, depot.executable, depot.architecture],
    ['1101', 'macos', app, player, 'universal']);
  assert.equal(depot.files.find(file => file.path === frameworkLink).symbolicLink, 'Versions/Current/RelaySignal');
  const appScript = await readFile(join(kitDirectory, receipt.appScript), 'utf8');
  assert.match(appScript, /"Preview" "1"/u);
  assert.match(appScript, /"1101" "depot_build_1101\.vdf"/u);
  const depotScript = await readFile(join(kitDirectory, depot.script), 'utf8');
  assert.match(depotScript, /"ContentRoot" "\.\.\/content\/macos"/u);
  const install = join(steamapps, 'common', 'Relay Watch');
  await mkdir(dirname(install), { recursive: true });
  await rename(join(kitDirectory, depot.content), install);
  await execute('/usr/bin/codesign', ['--verify', '--deep', '--strict', join(install, app)], { timeout: 15_000 });
  const installedPlayer = join(install, player);
  const launch = await execute(installedPlayer, ['--gamebrain-startup-check'], { cwd: dirname(installedPlayer), timeout: 15_000 });
  assert.equal(launch.stdout.trim(), marker);
  await writeFile(join(steamapps, 'appmanifest_1100.acf'), `"AppState" {
    "appid" "1100" "buildid" "1107" "StateFlags" "4" "installdir" "Relay Watch"
    "InstalledDepots" { "1101" { "manifest" "11009" } }
    "UserConfig" { "BetaKey" "qa-preview" } "MountedConfig" { "BetaKey" "qa-preview" }
  }`);
  const installFields = { revisionId: revision.id, appId: '1100', buildId: '1107', depotId: '1101', branch: 'qa-preview', expectedManifest: '11009' };
  await post(steamPath + '/install', installFields);
  const [installCheck] = store.steamInstalls.list(project);
  assert.deepEqual([installCheck.platform, installCheck.branch, installCheck.files], ['macos', 'qa-preview', depot.files.length]);
  const installedLink = join(install, frameworkLink);
  await unlink(installedLink);
  await symlink('Versions/A/RelaySignal', installedLink);
  const changedLink = await send(steamPath + '/install', installFields);
  assert.equal(changedLink.status, 409);
  assert.match(await changedLink.text(), /symbolic link differs from the accepted revision/u);
  await unlink(installedLink);
  await symlink('Versions/Current/RelaySignal', installedLink);
  await chmod(installedPlayer, 0o600);
  const changedMode = await send(steamPath + '/install', installFields);
  assert.equal(changedMode.status, 409);
  assert.match(await changedMode.text(), /macOS program file is missing execute permissions/u);

  const backup = join(root, 'backup');
  const recovered = join(root, 'recovered');
  await backupStudio(state, backup);
  await restoreStudioBackup(backup, recovered);
  const restored = openStudio(join(recovered, 'studio.sqlite'), { stateDirectory: recovered });
  try {
    const evidence = restored.revisionBuildEvidence(project, revision.id);
    const { files } = await verifyRevisionPackage(restored, project, evidence);
    assert.equal(files.find(file => file.path === frameworkLink).symbolicLink, 'Versions/Current/RelaySignal');
  } finally {
    restored.close();
  }
});
