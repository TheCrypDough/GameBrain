import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { unrealInvocation } from '../src/unreal-desktop.mjs';

const windows = process.platform === 'win32';
const platform = windows ? 'windows' : 'linux';

test('an Unreal Shipping package links a verified build mission to revision review and SteamPipe', {
  skip: !['win32', 'linux'].includes(process.platform) && 'Run on an Unreal desktop build host.', timeout: 90_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain unreal build-')));
  const workspace = join(root, 'Original Project');
  const descriptor = 'Relay.uproject';
  const build = join(root, 'UE Fixture', 'Engine', 'Build');
  const editor = join(root, 'UE Fixture', 'Engine', 'Binaries', windows ? 'Win64/UnrealEditor-Cmd.exe' : 'Linux/UnrealEditor');
  const uat = join(build, 'BatchFiles', windows ? 'RunUAT.bat' : 'RunUAT.sh');
  const outputRoot = join(root, 'portable-packages');
  const version = join(build, 'Build.version');
  const mode = join(workspace, 'Config', 'fixture-mode.txt');
  const fixture = join(root, 'mock-automation-tool.mjs');
  const versionInfo = JSON.stringify({ MajorVersion: 5, MinorVersion: 9, PatchVersion: 0, Changelist: 17 });
  await Promise.all([dirname(editor), dirname(uat), join(workspace, 'Config'), join(workspace, 'Content'),
    join(workspace, 'Saved')].map(folder => mkdir(folder, { recursive: true })));
  await writeFile(editor, 'Editor installation fixture');
  await writeFile(version, versionInfo);
  await writeFile(join(workspace, descriptor), '{"FileVersion":3,"EngineAssociation":"5.9"}');
  await writeFile(join(workspace, 'gamebrain-unreal.json'), JSON.stringify({ project: descriptor, editorVersion: '5.9.0' }));
  await writeFile(join(workspace, 'Content', 'Relay.umap'), 'Original map content');
  await writeFile(join(workspace, 'Saved', 'local-cache'), 'Exclude the generated editor cache');
  await writeFile(mode, 'valid');
  const script = windows ? '@echo off\r\n"' + process.execPath + '" "' + fixture + '" %*\r\nexit /b %ERRORLEVEL%\r\n'
    : '#!/bin/sh\nexec "' + process.execPath + '" "' + fixture + '" "$@"\n';
  await writeFile(uat, script, { mode: 0o755 });
  await writeFile(fixture, `
    import assert from 'node:assert/strict';
    import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
    import { dirname, join, resolve } from 'node:path';
    const args = process.argv.slice(2);
    const windows = process.platform === 'win32';
    const project = args.find(arg => arg.startsWith('-project=')).slice(9);
    const output = args.find(arg => arg.startsWith('-archivedirectory=')).slice(18);
    assert.deepEqual(args, ['BuildCookRun', '-project=' + project, '-platform=' + (windows ? 'Win64' : 'Linux'),
      '-clientconfig=Shipping', '-unattended', '-nop4', '-utf8output',
      '-build', '-cook', '-stage', '-pak', '-package', '-archive', '-archivedirectory=' + output]);
    assert.equal(resolve(dirname(project)), process.cwd());
    assert.equal(await readFile(join(process.cwd(), 'Content', 'Relay.umap'), 'utf8'), 'Original map content');
    await assert.rejects(stat(join(process.cwd(), 'Saved')), { code: 'ENOENT' });
    const mode = await readFile(join(process.cwd(), 'Config', 'fixture-mode.txt'), 'utf8');
    await writeFile(join(process.cwd(), 'Content', 'Relay.umap'), 'Generated import in the copied workspace');
    const folder = join(output, windows ? 'Windows' : 'Linux');
    const cooked = join(folder, 'Relay', 'Content', 'Paks');
    await mkdir(cooked, { recursive: true });
    if (mode !== 'uncooked') {
      await writeFile(join(cooked, 'Relay.utoc'), 'Cooked package directory');
      await writeFile(join(cooked, 'Relay.ucas'), 'Cooked game content');
    }
    const binary = Buffer.alloc(72);
    if (windows) {
      binary.write('MZ');
      binary.writeUInt32LE(64, 0x3c);
      binary.write('PE\\0\\0', 64);
      binary.writeUInt16LE(mode === 'wrong-arch' ? 0xaa64 : 0x8664, 68);
      await writeFile(join(folder, 'Relay.exe'), binary);
      const inner = join(folder, 'Relay', 'Binaries', 'Win64', 'Relay-Win64-Shipping.exe');
      await mkdir(dirname(inner), { recursive: true });
      await writeFile(inner, binary);
    } else {
      binary.writeUInt32BE(0x7f454c46);
      binary[4] = 2;
      binary[5] = 1;
      binary.writeUInt16LE(mode === 'wrong-arch' ? 0xb7 : 0x3e, 18);
      const path = join(folder, 'Relay/Binaries/Linux/Relay-Linux-Shipping');
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, binary);
      await chmod(path, 0o755);
      await writeFile(join(folder, 'Relay.sh'), '#!/bin/sh\\nexec "./Relay/Binaries/Linux/Relay-Linux-Shipping" "$@"\\n', { mode: 0o755 });
    }
  `);
  if (windows) assert.throws(() => unrealInvocation(platform, uat, ['-project=C:/Test/%PATH%/Relay.uproject'], process.env), /command characters/u);
  const store = openStudio(':memory:');
  let clock = Date.now();
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot, unrealEditor: editor, clock: () => clock });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, portableEngine });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const key = 'local-unreal-fixture-access-key';
  const server = createStudioServer({ store, accessKey: key, runner });
  let browser;
  t.after(async () => {
    await browser?.close();
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(auth && cookie && { Cookie: cookie }) }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields = {}) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Unreal Relay', media: 'game', creator: 'GameBrain', description: 'Unreal build fixture.' });
  const base = '/studio/projects/' + project;
  const missions = base + '/missions';
  const draft = missions + '/unreal-desktop';
  assert.equal((await send(draft, {}, false)).status, 401);
  assert.equal((await send(draft, {})).status, 409);
  assert.deepEqual((await runner.listAgents()).map(agent => agent.id), ['gamebrain-unreal-build']);
  await post(missions + '/scope', { workspace, mode: 'mission', agents: 'gamebrain-unreal-build', 'allow-build': 'yes' });
  async function run(path) {
    const id = path.split('/').at(-1);
    assert.equal(await worker.tick(), false);
    const mission = store.missions.details(project, id);
    assert.equal(mission.state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: mission.reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 4000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, id).tasks[0];
  }
  const stale = await post(draft);
  await writeFile(version, versionInfo.replace('17', '18'));
  const staleResult = await run(stale);
  assert.equal(staleResult.run_state, 'failed');
  assert.match(staleResult.answer, /changed after review/u);
  await writeFile(version, versionInfo);
  for (const [label, message] of [['uncooked', /cooked content/u], ['wrong-arch', /x86-64 player/u]]) {
    await writeFile(mode, label);
    const failed = await run(await post(draft));
    assert.equal(failed.run_state, 'failed');
    assert.match(failed.answer, message);
    assert.deepEqual(await readdir(outputRoot), []);
  }
  await writeFile(mode, 'valid');
  let mission;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + missions);
    await page.getByRole('button', { name: 'Draft Unreal desktop build' }).click();
    await page.waitForURL(url => url.pathname.startsWith(missions + '/'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    mission = new URL(page.url()).pathname;
  } else {
    mission = await post(draft);
  }
  assert.match(await (await send(mission)).text(), /Build\.version SHA-256[\s\S]*BuildCookRun/u);
  const completed = await run(mission);
  assert.equal(completed.run_state, 'completed', completed.answer);
  assert.equal(await readFile(join(workspace, 'Content', 'Relay.umap'), 'utf8'), 'Original map content');
  const [result] = store.portableEngines.list(project);
  const launcher = windows ? 'Windows/Relay.exe' : 'Linux/Relay.sh';
  assert.equal(result.evidence.desktopLauncher.path, launcher);
  assert.equal(result.evidence.desktopLauncher.architecture, 'x64');
  assert.equal(result.evidence.desktopLauncher.binary, windows ? 'Windows/Relay/Binaries/Win64/Relay-Win64-Shipping.exe'
    : 'Linux/Relay/Binaries/Linux/Relay-Linux-Shipping');
  assert.deepEqual(await readdir(join(outputRoot, result.id)), ['build']);
  await post(base + '/revisions', { label: 'Unreal desktop', destination: 'download', hostedPackage: 'yes',
    portableResultId: result.id, notes: 'Review the exact archive.' });
  const [revision] = store.projectDetails(project).revisions;
  const route = base + '/revisions/' + revision.id;
  const steam = base + '/marketing/steam';
  const request = { appId: '4300', [platform + 'Revision']: revision.id, [platform + 'Depot']: '4301' };
  assert.equal((await send(route + '/package', undefined, false)).status, 401);
  assert.equal((await send(steam, request)).status, 409);
  await post(route + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Verified the archive.' });
  const kit = await send(steam, request);
  assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
  assert.ok(Buffer.from(await kit.arrayBuffer()).includes(Buffer.from('content/' + platform + '/' + launcher)));
  await post(route + '/publish');
  const [release] = store.catalog();
  const downloadable = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(downloadable.status, 200);
  assert.ok(Buffer.from(await downloadable.arrayBuffer()).includes(Buffer.from('build/' + launcher)));
});
