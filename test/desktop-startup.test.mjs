import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createDesktopStartupRunner, desktopStartupPlatform, desktopStartupSpecialist, desktopStartupTarget } from '../src/desktop-startup.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const windows = desktopStartupPlatform === 'windows';
const player = windows ? 'relay.exe' : 'relay';
const marker = 'Relay station ready';
const native = process.env.GAMEBRAIN_TEST_DESKTOP_STARTUP === '1';

async function testBinary(root) {
  if (!native) {
    const mock = Buffer.alloc(72);
    if (windows) {
      mock.write('MZ');
      mock.writeUInt32LE(64, 0x3c);
      mock.write('PE\0\0', 64);
      mock.writeUInt16LE(0x8664, 68);
    } else {
      mock.writeUInt32BE(0x7f454c46);
      mock[4] = 2;
      mock[5] = 1;
      mock.writeUInt16LE(0x3e, 18);
    }
    return mock;
  }
  const binary = join(root, player);
  if (windows) {
    const source = join(root, 'Relay.cs');
    await writeFile(source, `using System;
      using System.IO;
      using System.Threading;
      class Relay {
        static int Main(string[] args) {
          if (args.Length != 1 || args[0] != "--gamebrain-startup-check" ||
              Environment.GetEnvironmentVariable("GAMEBRAIN_FIXTURE_PRIVATE") != null) return 8;
          File.WriteAllText("runtime-write.txt", "isolated");
          string mode = File.ReadAllText("mode.txt");
          if (mode == "sleep") Thread.Sleep(10000);
          Console.WriteLine("${marker}");
          return mode == "crash" ? 5 : 0;
        }
      }`);
    const compiler = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    await run(compiler, ['/nologo', '/platform:x64', '/out:' + binary, source], { windowsHide: true, timeout: 30_000 });
  } else {
    const source = join(root, 'relay.c');
    await writeFile(source, `#include <stdio.h>
      #include <stdlib.h>
      #include <string.h>
      #include <unistd.h>
      int main(int argc, char **argv) {
        if (argc != 2 || strcmp(argv[1], "--gamebrain-startup-check") || getenv("GAMEBRAIN_FIXTURE_PRIVATE")) return 8;
        FILE *input = fopen("mode.txt", "r");
        char mode[24] = {0};
        if (!input || !fgets(mode, sizeof mode, input)) return 9;
        fclose(input);
        FILE *output = fopen("runtime-write.txt", "w");
        if (!output) return 10;
        fputs("isolated", output);
        fclose(output);
        if (!strcmp(mode, "sleep")) sleep(10);
        puts("${marker}");
        return !strcmp(mode, "crash") ? 5 : 0;
      }`);
    await run('/usr/bin/cc', ['-o', binary, source], { timeout: 30_000 });
  }
  return readFile(binary);
}

test('a packaged Unreal check selects the verified inner player for the current platform', {
  skip: !desktopStartupPlatform && 'Run on a Windows or Linux host.'
}, () => {
  const inner = windows ? 'Windows/Relay/Binaries/Win64/Relay-Win64-Shipping.exe' : 'Linux/Relay/Binaries/Linux/Relay-Linux-Shipping';
  const wrapper = windows ? 'Windows/Relay.exe' : 'Linux/Relay.sh';
  const evidence = { kind: 'portable-engine', action: 'build', platform: desktopStartupPlatform,
    unrealDesktop: { project: 'Relay.uproject' }, desktopLauncher: { path: wrapper, architecture: 'x64' },
    artifacts: [{ path: wrapper, bytes: 100, executable: true }, { path: inner, bytes: 100, executable: true }] };
  assert.equal(desktopStartupTarget(evidence, desktopStartupPlatform), null);
  evidence.desktopLauncher.binary = inner;
  assert.deepEqual(desktopStartupTarget(evidence, desktopStartupPlatform), { path: inner, architecture: 'x64', profile: 'unreal' });
  assert.equal(desktopStartupTarget(evidence, windows ? 'linux' : 'windows'), null);
  assert.deepEqual(desktopStartupTarget({ ...evidence, unrealDesktop: undefined,
    unityDesktop: { launcher: inner, architecture: 'x64' } }, desktopStartupPlatform), { path: inner, architecture: 'x64', profile: 'unity' });
});

test('Studio verifies and checks the packaged desktop player from a reviewed revision', {
  skip: !desktopStartupPlatform && 'Run on a Windows or Linux host.', timeout: 45_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain desktop startup-')));
  const workspace = join(root, 'game');
  const state = join(root, 'studio');
  await mkdir(workspace);
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let launched = 0;
  const binary = await testBinary(root);
  const keyName = 'GAMEBRAIN_FIXTURE_PRIVATE';
  const originalVariable = process.env[keyName];
  process.env[keyName] = 'fixture-private';
  const outputRoot = join(state, 'portable-packages');
  const pipeline = {
    engine: 'Relay fixture', version: '1.0', inputs: ['mode.txt'],
    profiles: { [desktopStartupPlatform]: { probe: { tool: 'fixture', args: ['version'], line: 'Relay 1.0' },
      build: [{ tool: 'fixture', args: ['{output}'] }], desktopLauncher: player } }
  };
  const modeFile = join(workspace, 'mode.txt');
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify(pipeline));
  await writeFile(modeFile, 'ready');
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot,
    tools: new Map([['fixture', process.execPath]]), async execute(file, args) {
      if (args[0] === 'version') return { stdout: 'Relay 1.0', stderr: '' };
      await writeFile(join(args[0], player), binary);
      await chmod(join(args[0], player), 0o755);
      await writeFile(join(args[0], 'mode.txt'), await readFile(modeFile));
      return { stdout: '', stderr: '' };
    } });
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state, timeoutMs: 2500,
    ...(!native && { async execute(file, args, { cwd, env }) {
      assert.equal(env[keyName], undefined);
      assert.deepEqual(args, ['--gamebrain-startup-check']);
      assert.equal(file, join(cwd, player));
      assert.match(cwd, /desktop-startup-work/u);
      await writeFile(join(cwd, 'runtime-write.txt'), 'isolated');
      const mode = await readFile(join(cwd, 'mode.txt'), 'utf8');
      launched += 1;
      return mode === 'sleep' ? { code: null, reason: 'startup timed out', consoleText: '' }
        : { code: mode === 'crash' ? 5 : 0, consoleText: marker + '\n' };
    } }) });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, portableEngine, desktopStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'desktop-startup-fixture-key';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (originalVariable === undefined) delete process.env[keyName];
    else process.env[keyName] = originalVariable;
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, fields, authorized = true) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
    body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: authorized ? cookie : '' }, redirect: 'manual' });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Relay startup', creator: 'Fixture', media: 'game', description: 'Check a packaged player.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const home = `/studio/projects/${project}`;
  const scope = { workspace, mode: 'mission', agentIds: ['gamebrain-portable-engine'], actions: ['build'] };
  store.missions.saveScope(project, scope);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  async function approveAndRun(path) {
    assert.equal(await worker.tick(), false);
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    return details(path).tasks[0];
  }
  async function buildRevision(mode) {
    await writeFile(modeFile, mode);
    const draft = await post(home + '/missions/portable-engine', { plan: 'build' });
    const task = await approveAndRun(draft);
    assert.equal(task.run_state, 'completed', task.answer);
    const record = store.portableEngines.get(project, task.delivery_id);
    await post(home + '/revisions', { label: mode, destination: 'download', hostedPackage: 'yes',
      notes: 'Checked desktop package.', portableResultId: record.id });
    const revision = store.projectDetails(project).revisions.find(item => item.label === mode);
    return { revision, record, path: `${home}/revisions/${revision.id}` };
  }
  const { revision, record, path } = await buildRevision('ready');
  const checkRoute = path + '/desktop-startup';
  assert.equal((await send(checkRoute, { expectedLog: marker }, false)).status, 401);
  assert.equal((await send(checkRoute, { expectedLog: marker })).status, 409);
  const mixedScope = { ...scope, agentIds: [...scope.agentIds, desktopStartupSpecialist.id], actions: ['build', 'test'] };
  store.missions.saveScope(project, mixedScope);
  store.missions.saveScope(other, mixedScope);
  assert.equal((await send(`/studio/projects/${other}/revisions/${revision.id}/desktop-startup`, { expectedLog: marker })).status, 404);
  assert.equal((await send(checkRoute, { expectedLog: marker + '\nSecond line' })).status, 400);
  const stale = await post(checkRoute, { expectedLog: marker });
  const packagedMode = join(record.output_directory, 'mode.txt');
  await writeFile(packagedMode, 'changed');
  const rejected = await approveAndRun(stale);
  assert.equal(rejected.run_state, 'failed');
  assert.match(rejected.answer, /restore the reviewed package/iu);
  assert.equal(launched, 0);
  await writeFile(packagedMode, 'ready');
  const missing = await post(checkRoute, { expectedLog: marker + ' extra' });
  const failed = await approveAndRun(missing);
  assert.equal(JSON.parse(failed.desktop_startup).outcome, 'failed');
  const passing = await post(checkRoute, { expectedLog: marker });
  assert.match(await (await send(passing)).text(), /Expected log line/u);
  const completed = await approveAndRun(passing);
  const check = JSON.parse(completed.desktop_startup);
  assert.equal(check.outcome, 'passed', completed.answer);
  assert.equal(check.buildId, record.id);
  assert.equal(check.revisionId, revision.id);
  assert.equal(check.exitCode, 0);
  assert.equal(check.observed, true);
  if (!native) assert.equal(launched, 2);
  assert.deepEqual((await readdir(record.output_directory)).sort(), ['mode.txt', player]);
  assert.deepEqual(await readdir(join(state, 'desktop-startup-work')), []);
  assert.match(await (await send(home)).text(), /Desktop startup · Passed/u);
  assert.equal((await send(path + '/publish', {})).status, 409);
  await post(path + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Startup check and package verified.' });
  await post(path + '/publish', {});
  const [release] = store.catalog();
  assert.doesNotMatch(await (await send(`/releases/${release.id}/export`, undefined, false)).text(), /desktopStartup|Relay station ready/u);
  for (const [mode, reason] of [['crash', 'player exited unsuccessfully'], ['sleep', 'startup timed out']]) {
    const broken = await buildRevision(mode);
    const draft = await post(broken.path + '/desktop-startup', { expectedLog: marker });
    const task = await approveAndRun(draft);
    assert.equal(JSON.parse(task.desktop_startup).reason, reason);
  }
});
