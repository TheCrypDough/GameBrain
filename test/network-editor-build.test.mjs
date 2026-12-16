import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { buildDigest, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const windows = process.platform === 'win32';
const supported = windows || process.platform === 'linux';
const suite = 'Relay.Gameplay';
const settings = {
  unity: { testSuite: suite, testPlatform: 'EditMode' },
  unreal: { project: 'Relay.uproject', editorVersion: '5.9.0', editorChannel: 'stable', testSuite: suite }
};
const editorVersion = '6000.6.12f1';

async function fixturePackage(engine, output) {
  const binary = Buffer.alloc(72);
  if (windows) {
    binary.write('MZ');
    binary.writeUInt32LE(64, 0x3c);
    binary.write('PE\0\0', 64);
    binary.writeUInt16LE(0x8664, 68);
  } else {
    binary.writeUInt32BE(0x7f454c46);
    binary[4] = 2;
    binary[5] = 1;
    binary.writeUInt16LE(0x3e, 18);
  }
  if (engine === 'unity') {
    await mkdir(join(output, 'Game_Data'));
    await writeFile(join(output, 'Game_Data', 'game.assets'), 'Unity game content');
    await writeFile(join(output, windows ? 'Game.exe' : 'Game.x86_64'), binary, { mode: 0o755 });
    await writeFile(join(output, windows ? 'UnityPlayer.dll' : 'UnityPlayer.so'), binary);
  } else {
    const player = join(output, 'Relay/Binaries/Linux/Relay-Linux-Shipping');
    await mkdir(join(output, 'Relay/Content/Paks'), { recursive: true });
    await writeFile(join(output, 'Relay/Content/Paks/Relay.pak'), 'Unreal game content');
    if (windows) await writeFile(join(output, 'Relay.exe'), binary);
    else {
      await mkdir(dirname(player), { recursive: true });
      await writeFile(player, binary, { mode: 0o755 });
      await writeFile(join(output, 'Relay.sh'), '#!/bin/sh\nexec "./Relay/Binaries/Linux/Relay-Linux-Shipping" "$@"\n', { mode: 0o755 });
    }
  }
}

for (const engine of ['unity', 'unreal']) {
  test(`mapped ${engine} suites gate the release candidate and the verified package`, { skip: !supported, timeout: 50_000 }, async t => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-mapped-editor-')));
    const local = join(root, 'local');
    const remote = join(root, 'remote');
    const second = join(root, 'second');
    const state = join(root, 'studio');
    const keyFile = join(root, 'worker.key');
    const configName = `gamebrain-${engine}.json`;
    const gameFile = engine === 'unity' ? 'Assets/Relay.unity' : 'Content/Relay.umap';
    const key = 'gamebrain-mapped-editor-test-worker-key';
    const studioKey = 'gamebrain-mapped-editor-test-studio-key';
    const editor = engine === 'unity' ? process.execPath : join(root, 'Engine/Binaries/Host', windows ? 'UnrealEditor.exe' : 'UnrealEditor');
    const store = openStudio(':memory:', { stateDirectory: state });
    const workers = [];
    let runner, missionWorker, server, browser;
    t.after(async () => {
      await browser?.close();
      await missionWorker?.stop();
      await runner?.stop();
      if (server) await new Promise(resolve => server.close(resolve));
      await Promise.all(workers.map(worker => worker.close()));
      store.close();
      await rm(root, { recursive: true, force: true });
    });
    await Promise.all([local, dirname(join(remote, gameFile)), join(remote, engine === 'unity' ? 'Library' : 'Saved')]
      .map(path => mkdir(path, { recursive: true })));
    await writeFile(keyFile, key, { mode: 0o600 });
    await writeFile(join(remote, gameFile), 'Reviewed level');
    await writeFile(join(remote, configName), JSON.stringify(settings[engine]));
    if (engine === 'unity') {
      await mkdir(join(remote, 'ProjectSettings'));
      await mkdir(join(remote, 'Packages'));
      await writeFile(join(remote, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: ' + editorVersion + '\n');
      await writeFile(join(remote, 'Packages/manifest.json'), '{"dependencies":{}}');
    } else {
      const tools = join(root, 'Engine/Build/BatchFiles');
      await mkdir(tools, { recursive: true });
      await mkdir(dirname(editor), { recursive: true });
      await mkdir(join(remote, 'ProjectPlugins'));
      await writeFile(join(remote, 'ProjectPlugins/Readme.txt'), 'Included project dependency');
      await writeFile(editor, 'Editor fixture');
      await writeFile(join(tools, windows ? 'RunUAT.bat' : 'RunUAT.sh'), 'Tool fixture');
      await writeFile(join(root, 'Engine/Build/Build.version'), '{"MajorVersion":5,"MinorVersion":9,"PatchVersion":0}');
      await writeFile(join(remote, 'Relay.uproject'), '{"EngineAssociation":"5.9","AdditionalPluginDirectories":["ProjectPlugins"]}');
    }
    await cp(remote, second, { recursive: true });

    let clock = Date.now();
    let failedWorker, tamper = false;
    const executed = [];
    async function start(name, directory) {
      const worker = await startBuildWorker({ directory: join(root, name + '-state'), accessKey: key,
        projects: new Map([['relay', { directory, pipeline: engine }]]),
        [engine + 'Editor']: editor,
        async engineExecute(_tool, args, { cwd }) {
          const result = { stdout: '', stderr: '' };
          if (args[0] === '-version') return { ...result, stdout: 'Unity ' + editorVersion };
          assert.notEqual(cwd, directory);
          assert.equal(await readFile(join(cwd, gameFile), 'utf8'), 'Reviewed level');
          assert.equal(JSON.parse(await readFile(join(cwd, configName), 'utf8')).testSuite, suite);
          await assert.rejects(stat(join(cwd, engine === 'unity' ? 'Library' : 'Saved')), { code: 'ENOENT' });
          if (engine === 'unreal') assert.equal(await readFile(join(cwd, 'ProjectPlugins/Readme.txt'), 'utf8'), 'Included project dependency');
          const testRun = args.includes('-runTests') || args.some(arg => arg.startsWith('-ExecCmds='));
          executed.push([name, testRun ? 'test' : 'build']);
          if (testRun) {
            if (engine === 'unity' && name === 'first' && failedWorker === 'second') {
              // Keep this job in flight while the coordinator advances past
              // a full lease. The worker's heartbeat runs on wall time.
              const start = clock;
              await t.waitFor(() => assert.ok(clock - start > 120_000), { interval: 10, timeout: 6000 });
            }
            const failed = failedWorker === name;
            if (engine === 'unity') {
              assert.equal(args[args.indexOf('-testPlatform') + 1], 'EditMode');
              assert.equal(args[args.indexOf('-testFilter') + 1], '^Relay\\.Gameplay($|\\.|\\()');
              const outcome = failed ? 'Failed' : 'Passed';
              await writeFile(args[args.indexOf('-testResults') + 1], '\uFEFF<test-run total="1" passed="' + Number(!failed) +
                '" failed="' + Number(failed) + '" result="' + outcome + '"><test-case fullname="' + suite +
                '.Restore" result="' + outcome + '" /></test-run>');
            } else {
              assert.ok(args.includes('-ExecCmds=Automation RunTest ' + suite + ';Quit'));
              const folder = args.find(arg => arg.startsWith('-ReportExportPath=')).slice(18);
              await writeFile(join(folder, 'index.json'), JSON.stringify({ succeeded: Number(!failed), succeededWithWarnings: 0,
                failed: Number(failed), notRun: 0, inProcess: 0, tests: [{ fullTestPath: suite + '.Restore',
                  state: failed ? 'Fail' : 'Success', errors: Number(failed), warnings: 0 }] }));
            }
            await writeFile(join(cwd, gameFile), 'Only the test copy changed');
          } else {
            const output = engine === 'unity' ? dirname(args[args.findIndex(arg => /^-build(?:Windows|Linux)64Player$/u.test(arg)) + 1])
              : args.join(' ').match(/-archivedirectory=([^" ]+)/u)?.[1];
            assert.ok(output, args.join(' '));
            await fixturePackage(engine, output);
          }
          return result;
        } });
      workers.push(worker);
      return 'http://127.0.0.1:' + worker.port;
    }
    const firstOrigin = await start('first', remote);
    const secondOrigin = await start('second', second);
    const fingerprints = new Map();
    const registry = readBuildWorkers(JSON.stringify(Object.fromEntries([['first', firstOrigin], ['second', secondOrigin]]
      .map(([name, url]) => [name, { url, keyFile, workspaces: { [local]: 'relay' } }]))));
    const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs,
      outputRoot: join(state, 'portable-packages'), clock: () => clock, async request(url, options) {
        const other = new URL(url).origin === secondOrigin;
        if (other && options.method === 'POST' && url.includes('/v1/builds/')) {
          const body = JSON.parse(options.body);
          options = { ...options, body: JSON.stringify({ ...body, fingerprint: fingerprints.get(body.fingerprint) }) };
        }
        const response = await fetch(url, options);
        if (!response.ok) return response;
        if (other && url.endsWith('/v1/drafts')) {
          const { plan, fingerprint } = await response.json();
          plan.platform = windows ? 'linux' : 'windows';
          const adapted = buildDigest(plan);
          fingerprints.set(adapted, fingerprint);
          return Response.json({ plan, fingerprint: adapted });
        }
        if (options.method === 'GET' && /\/v1\/builds\/[a-f0-9]{64}$/u.test(url) && (tamper || other)) {
          const receipt = await response.json();
          if (receipt.evidence) {
            if (other) receipt.evidence.platform = windows ? 'linux' : 'windows';
            if (tamper === 'channel') receipt.evidence.editorTest.editorChannel = 'preview';
            else if (tamper) receipt.evidence.editorTest.suite = 'Other.Suite';
          }
          return Response.json(receipt);
        }
        return response;
      } });
    runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild });
    missionWorker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
    server = createStudioServer({ store, accessKey: studioKey, runner });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    let cookie;
    const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
      ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
    async function post(path, fields) {
      const response = await send(path, fields);
      assert.equal(response.status, 303, await response.text());
      return response.headers.get('location');
    }
    cookie = (await send('/studio/sign-in', { key: studioKey })).headers.get('set-cookie').split(';')[0];
    const projectId = store.createProject({ title: 'Relay', creator: 'Fixture', media: 'game', description: 'Mapped editor test gate.' });
    const base = '/studio/projects/' + projectId;
    const index = base + '/missions';
    const agents = ['gamebrain-worker-first', 'gamebrain-worker-second'];
    const scopeId = store.missions.saveScope(projectId, { workspace: local, mode: 'mission', agentIds: agents, actions: ['test', 'build'] });
    const details = path => store.missions.details(projectId, path.split('/').at(-1));
    const authorize = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const single = plan => post(index + '/network-build', { plan, worker: agents[0] });
    async function until(done) {
      for (let attempt = 0; attempt < 120; attempt++) {
        if (done()) return;
        await missionWorker.tick();
        await runner.stop();
        clock += 4000;
        await setTimeout(15);
      }
      assert.fail('Mapped editor mission did not settle.');
    }

    failedWorker = 'second';
    const matrix = await post(index + '/network-matrix',
      { scopeId, requestId: randomUUID(), ['target-' + agents[0]]: 'yes', ['target-' + agents[1]]: 'yes' });
    const [firstPlan, secondPlan] = details(matrix).tasks.map(task => JSON.parse(task.input).portable);
    assert.equal(firstPlan.inputs.contentSha256, secondPlan.inputs.contentSha256);
    assert.equal(firstPlan.editorTest.suite, suite);
    await authorize(matrix);
    await until(() => details(matrix).tasks.slice(0, 2).some(task => task.run_state === 'failed'));
    assert.equal(details(matrix).tasks[0].run_state, 'completed', details(matrix).tasks[0].answer);
    assert.match(details(matrix).tasks[1].answer, /reported 1 failed test/u);
    assert.deepEqual(executed, [['first', 'test'], ['second', 'test']]);
    assert.equal(details(matrix).tasks[2].delivery_id, null);
    failedWorker = null;

    const altered = await single('test');
    tamper = true;
    await authorize(altered);
    await until(() => details(altered).tasks[0].run_state === 'failed');
    assert.match(details(altered).tasks[0].answer, /editor report differs/u);
    if (engine === 'unreal') {
      const switched = await single('test');
      tamper = 'channel';
      await authorize(switched);
      await until(() => details(switched).tasks[0].run_state === 'failed');
      assert.match(details(switched).tasks[0].answer, /editor report differs/u);
    }
    tamper = false;

    const stale = await single('test-build');
    await authorize(stale);
    await until(() => details(stale).tasks[0].run_state === 'completed');
    await writeFile(join(remote, gameFile), 'Changed after test');
    await until(() => details(stale).tasks[1].run_state === 'failed');
    assert.match(details(stale).tasks[1].answer, /inputs changed/u);
    await writeFile(join(remote, gameFile), 'Reviewed level');

    executed.length = 0;
    const passed = await single('test-build');
    await authorize(passed);
    await until(() => details(passed).complete);
    const [check, packageTask] = details(passed).tasks;
    const receipt = JSON.parse(check.network_editor_test);
    assert.equal(receipt.editorChannel, settings[engine].editorChannel);
    assert.equal(receipt.suite, suite);
    assert.equal(receipt.passed, 1);
    assert.match(receipt.reportSha256, /^[a-f0-9]{64}$/u);
    assert.match(receipt.testsSha256, /^[a-f0-9]{64}$/u);
    assert.deepEqual(executed, [['first', 'test'], ['first', 'build']]);
    assert.equal(await readFile(join(remote, gameFile), 'utf8'), 'Reviewed level');
    const revisionForm = await send(base + '?portableResult=' + packageTask.delivery_id);
    assert.equal(revisionForm.status, 200);
    assert.ok((await revisionForm.text()).includes('value="' + packageTask.delivery_id + '" selected'));
    await post(base + '/revisions', { label: 'Reviewed mapped package', destination: 'download', hostedPackage: 'yes',
      portableResultId: packageTask.delivery_id, notes: 'Package built from the tested source.' });
    const [revision] = store.projectDetails(projectId).revisions;
    const target = base + '/revisions/' + revision.id;
    assert.equal((await send(target + '/publish', {})).status, 409);
    await post(target + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Checked the mapped package.' });
    await post(target + '/publish', {});
    const [release] = store.catalog();
    const download = await fetch(origin + '/releases/' + release.id + '/download');
    assert.equal(download.status, 200);
    assert.ok(Buffer.from(await download.arrayBuffer()).includes(Buffer.from(
      engine === 'unity' ? 'Game_Data/game.assets' : 'Relay/Content/Paks/Relay.pak')));
    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    if (chrome && engine === 'unity') {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const separator = cookie.indexOf('=');
      await page.context().addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: origin }]);
      await page.goto(origin + passed);
      await page.getByText('Verified editor test receipt', { exact: true }).click();
      assert.equal(await page.getByText(receipt.reportSha256, { exact: true }).isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    }
  });
}
