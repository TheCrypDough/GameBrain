import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const windows = process.platform === 'win32';
const platform = windows ? 'windows' : 'linux';
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('Unity desktop missions produce a checked revision package from the approved source copy', {
  skip: !['linux', 'win32'].includes(process.platform) && 'Run on a supported desktop build host.', timeout: 90_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-unity-desktop-')));
  const workspace = join(root, 'Original Unity Project');
  const outputRoot = join(root, 'portable-packages');
  const editor = join(root, 'editor-fixture.mjs');
  const scene = join(workspace, 'Assets', 'Scene.unity');
  const manifest = join(workspace, 'Packages', 'manifest.json');
  for (const name of ['Assets', 'Packages', 'ProjectSettings', 'Library']) {
    await mkdir(join(workspace, name), { recursive: true });
  }
  await writeFile(scene, 'Approved scene');
  await writeFile(manifest, '{"dependencies":{}}');
  await writeFile(join(workspace, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.6.12f1\n');
  await writeFile(join(workspace, 'Library', 'cache'), 'Local editor cache');
  await writeFile(editor, `
    import assert from 'node:assert/strict';
    import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
    import { dirname, join } from 'node:path';
    const [mode, ...args] = process.argv.slice(2);
    if (args[0] === '-version') {
      console.log(mode === 'environment' ? 'Unity 6000.7.1f1' : mode === 'wrong-version' ? 'Unity 6000.6.11f1' : 'Unity 6000.6.12f1');
    } else {
      const windows = process.platform === 'win32';
      const project = args[args.indexOf('-projectPath') + 1];
      const output = args[args.indexOf(mode === 'environment' ? '-gamebrainOutput' : windows ? '-buildWindows64Player' : '-buildLinux64Player') + 1];
      const entry = mode === 'environment'
        ? ['-executeMethod', 'GameBrain.EnvironmentKit.Editor.EnvironmentProject.BuildDesktop', '-gamebrainOutput', output]
        : [windows ? '-buildWindows64Player' : '-buildLinux64Player', output];
      const log = args[args.indexOf('-logFile') + 1];
      assert.deepEqual(args, ['-batchmode', '-nographics', '-quit', '-projectPath', project,
        '-buildTarget', windows ? 'win64' : 'linux64', '-standaloneBuildSubtarget', 'Player',
        ...entry, '-logFile', log]);
      assert.equal(project, process.cwd());
      await assert.rejects(stat(join(project, 'Library')), { code: 'ENOENT' });
      if (mode === 'environment') {
        assert.equal(JSON.parse(await readFile(join(project, 'Assets/GameBrain/EnvironmentData/environment.json'), 'utf8')).seed, 318);
        assert.equal(JSON.parse(await readFile(join(project, 'ProjectSettings/GameBrainEnvironmentBuild.json'), 'utf8')).recipe,
          'gamebrain-environment');
        await writeFile(join(project, 'Assets/GameBrain/Environment.unity'), 'Only the staged scene was generated');
      } else {
        assert.equal(await readFile(join(project, 'Assets', 'Scene.unity'), 'utf8'), 'Approved scene');
        await writeFile(join(project, 'Assets', 'Scene.unity'), 'Only the staged edition was modified');
      }
      const binary = Buffer.alloc(72);
      if (windows) {
        binary.write('MZ');
        binary.writeUInt32LE(64, 0x3c);
        binary.write('PE\\0\\0', 64);
        binary.writeUInt16LE(mode === 'wrong-binary' ? 0xaa64 : 0x8664, 68);
      } else {
        binary.writeUInt32BE(0x7f454c46);
        binary[4] = 2;
        binary[5] = 1;
        binary.writeUInt16LE(mode === 'wrong-binary' ? 0xb7 : 0x3e, 18);
      }
      const folder = dirname(output);
      await writeFile(output, binary);
      await chmod(output, 0o755);
      if (mode !== 'missing-library') await writeFile(join(folder, windows ? 'UnityPlayer.dll' : 'UnityPlayer.so'), binary);
      await mkdir(join(folder, 'Game_Data'));
      await writeFile(join(folder, 'Game_Data', 'scene'), 'Compiled scene');
      const backup = join(folder, 'Game_BackUpThisFolder_ButDontShipItWithYourGame');
      await mkdir(backup);
      await writeFile(join(backup, 'debug.txt'), 'Unity marks this directory as unsuitable for distribution');
      await writeFile(log, 'Fixture completed');
    }
  `);
  const store = openStudio(':memory:');
  let clock = Date.now();
  let mode = 'valid';
  const commands = [];
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot, unityEditor: process.execPath,
    clock: () => clock, execute(file, args, options) {
      commands.push(args);
      return execute(file, [editor, mode, ...args], options);
    } });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, portableEngine });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const key = 'unity-desktop-fixture-private-key';
  const scratch = join(root, 'environment-work');
  const server = createStudioServer({ store, accessKey: key, runner, environmentScratchRoot: scratch,
    libraryFiles: createLibraryFiles({ storageDirectory: join(root, 'library') }) });
  server.listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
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
  const post = async (path, fields = {}) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Signal Rig', media: 'game', creator: 'GameBrain', description: 'Unity build fixture.' });
  const base = '/studio/projects/' + project;
  const missions = base + '/missions';
  const draft = missions + '/unity-desktop';
  assert.equal((await send(draft, {}, false)).status, 401);
  assert.equal((await send(draft, {})).status, 409);
  assert.deepEqual((await runner.listAgents()).map(agent => agent.id), ['gamebrain-unity-build']);
  await post(missions + '/scope', { workspace, mode: 'mission', agents: 'gamebrain-unity-build', 'allow-build': 'yes' });
  await writeFile(manifest, '{"dependencies":{"com.fixture.local":"file:../../Outside"}}');
  const escaped = await send(draft, {});
  assert.equal(escaped.status, 400);
  assert.match(await escaped.text(), /Place local Unity packages/u);
  await writeFile(manifest, '{"dependencies":{}}');

  async function run(path) {
    const id = path.split('/').at(-1);
    assert.equal(await worker.tick(), false);
    const record = store.missions.details(project, id);
    assert.equal(record.state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: record.reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 4000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, id).tasks[0];
  }

  const stale = await post(draft);
  await writeFile(scene, 'Source changed after the draft');
  const staleTask = await run(stale);
  assert.equal(staleTask.run_state, 'failed');
  assert.match(staleTask.answer, /changed after review/u);
  assert.equal(commands.length, 0);
  await writeFile(scene, 'Approved scene');

  for (const [failedMode, message] of [
    ['wrong-version', /6000\.6\.12f1/u], ['missing-library', /launcher, engine library and game data/u],
    ['wrong-binary', /x86-64 binaries/u]
  ]) {
    mode = failedMode;
    const failed = await run(await post(draft));
    assert.equal(failed.run_state, 'failed');
    assert.match(failed.answer, message);
    assert.deepEqual(await readdir(outputRoot), []);
  }
  mode = 'valid';
  let missionPath;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + missions);
    await page.getByRole('button', { name: 'Draft Unity desktop build' }).click();
    await page.waitForURL(url => url.pathname.startsWith(missions + '/'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    missionPath = new URL(page.url()).pathname;
  } else {
    missionPath = await post(draft);
  }
  const review = await (await send(missionPath)).text();
  assert.match(review, /Review pipeline commands and inputs/u);
  assert.match(review, windows ? /-buildWindows64Player/u : /-buildLinux64Player/u);
  const completed = await run(missionPath);
  assert.equal(completed.run_state, 'completed', completed.answer);
  assert.equal(await readFile(scene, 'utf8'), 'Approved scene');
  const [build] = store.portableEngines.list(project);
  const launcher = windows ? 'Game.exe' : 'Game.x86_64';
  assert.deepEqual(build.evidence.unityDesktop, { launcher, architecture: 'x64' });
  assert.equal(build.evidence.platform, platform);
  assert.deepEqual(await readdir(join(outputRoot, build.id)), ['build']);
  assert.deepEqual(build.evidence.artifacts.map(file => file.path).sort(),
    [launcher, 'Game_Data/scene', windows ? 'UnityPlayer.dll' : 'UnityPlayer.so'].sort());
  await post(base + '/revisions', { label: 'Unity desktop', destination: 'download', hostedPackage: 'yes',
    portableResultId: build.id, notes: 'Checked x86-64 package.' });
  const [revision] = store.projectDetails(project).revisions;
  const route = base + '/revisions/' + revision.id;
  assert.equal((await send(route + '/package', undefined, false)).status, 401);
  assert.equal((await send(route + '/publish', {})).status, 409);
  const steam = base + '/marketing/steam';
  const steamInput = { appId: '3000', [platform + 'Revision']: revision.id, [platform + 'Depot']: '3001' };
  assert.equal((await send(steam, steamInput)).status, 409);
  await post(route + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Checked the exact build.' });
  let preview;
  if (browser) {
    const page = browser.contexts()[0].pages()[0];
    await page.goto(origin + steam);
    const label = windows ? 'Windows' : 'Linux';
    await page.getByLabel('Accepted ' + label + ' revision').selectOption(revision.id);
    await page.getByLabel('Steam app ID').fill('3000');
    await page.getByLabel(label + ' depot ID').fill('3001');
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Download preview kit' }).click()
    ]);
    assert.equal(download.suggestedFilename(), 'gamebrain-steampipe-3000.zip');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    preview = await readFile(await download.path());
  } else {
    const kit = await send(steam, steamInput);
    assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
    preview = Buffer.from(await kit.arrayBuffer());
  }
  assert.ok(preview.includes(Buffer.from('content/' + platform + '/' + launcher)));
  assert.ok(preview.includes(Buffer.from('content/' + platform + '/Game_Data/scene')));
  assert.ok(!preview.includes(Buffer.from('DontShip')));
  assert.equal(store.catalog().length, 0);
  await post(route + '/publish');
  const [release] = store.catalog();
  const packageResponse = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(packageResponse.status, 200);
  const zip = Buffer.from(await packageResponse.arrayBuffer());
  assert.ok(zip.includes(Buffer.from('build/' + launcher)));
  assert.ok(!zip.includes(Buffer.from('DontShip')));

  await t.test('the downloaded environment project dispatches its fixed build entry point on the reviewed source copy', async () => {
    const source = await post(base + '/content/environment', { title: 'Unity harbor', timeline: JSON.stringify(environmentDefaults) });
    const timeline = new URL(source, origin).searchParams.get('timeline');
    const uri = base + '/content/environment/' + timeline + '/unity';
    const blocked = await send(uri, undefined, false);
    assert.ok(blocked.status === 401 || blocked.headers.get('location') === '/studio/sign-in');
    assert.equal((await send(uri + '?version=7000.0.0b1')).status, 400);
    assert.equal((await send(uri + '?version=6000.7.1f1&channel=preview')).status, 400);
    assert.equal((await send(uri + '?version=7000.0.0b2')).status, 400);
    assert.equal((await send(uri + '?version=6000.7.1f1&version=6000.7.0f1')).status, 400);
    const downloaded = await send(uri);
    assert.equal(downloaded.status, 200, downloaded.ok ? undefined : await downloaded.text());
    const archive = await yauzl.fromBufferPromise(Buffer.from(await downloaded.arrayBuffer()), { strictFileNames: true });
    const exported = join(root, 'Pinned environment project');
    for await (const entry of archive.eachEntry()) {
      assert.match(entry.fileName, /^[\w./-]+$/u);
      assert.ok(!entry.fileName.split('/').includes('..'));
      const target = join(exported, entry.fileName);
      await mkdir(dirname(target), { recursive: true });
      const chunks = [];
      for await (const chunk of await archive.openReadStreamPromise(entry)) chunks.push(chunk);
      await writeFile(target, Buffer.concat(chunks));
    }
    const receipt = JSON.parse(await readFile(join(exported, 'environment-unity.json'), 'utf8'));
    assert.equal(receipt.environmentVersion, timeline);
    assert.equal(receipt.version, '6000.7.1f1');
    assert.equal(await readFile(join(exported, 'ProjectSettings/ProjectVersion.txt'), 'utf8'), 'm_EditorVersion: 6000.7.1f1\n');
    assert.equal(receipt.gltfVersion, '6.21.0');
    assert.deepEqual(JSON.parse(await readFile(join(exported, 'gamebrain-unity.json'), 'utf8')),
      { testSuite: 'GameBrain.EnvironmentKit.Tests.EnvironmentChecks', testPlatform: 'EditMode' });
    assert.deepEqual(await readdir(scratch), []);
    await post(missions + '/scope', { workspace: exported, mode: 'mission', agents: 'gamebrain-unity-build', 'allow-build': 'yes' });
    const marker = join(exported, 'ProjectSettings/GameBrainEnvironmentBuild.json');
    const valid = await readFile(marker);
    await writeFile(marker, '{"schema":1,"recipe":"gamebrain-environment","method":"Other.Run"}');
    assert.equal((await send(draft, {})).status, 400);
    await writeFile(marker, valid);
    const outdated = await run(await post(draft));
    assert.equal(outdated.run_state, 'failed');
    assert.match(outdated.answer, /6000\.7\.1f1/u);
    mode = 'environment';
    const mission = await post(draft);
    assert.match(await (await send(mission)).text(), /GameBrain\.EnvironmentKit\.Editor\.EnvironmentProject\.BuildDesktop/u);
    const built = await run(mission);
    assert.equal(built.run_state, 'completed', built.answer);
    await assert.rejects(readFile(join(exported, 'Assets/GameBrain/Environment.unity')), { code: 'ENOENT' });
  });
});
