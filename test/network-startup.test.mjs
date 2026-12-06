import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { desktopStartupPlatform } from '../src/desktop-startup.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const marker = 'Mapped player ready';

test('the original mapped worker checks the exact packaged player and keeps private startup evidence',
  { timeout: 60_000, skip: !desktopStartupPlatform }, async t => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-startup-')));
    const local = join(root, 'studio-project');
    const remote = join(root, 'worker-project');
    const workerDirectory = join(root, 'worker');
    const stateDirectory = join(root, 'studio');
    const externalOrigin = process.env.GAMEBRAIN_TEST_STARTUP_WORKER_ORIGIN;
    const keyFile = externalOrigin ? process.env.GAMEBRAIN_TEST_STARTUP_WORKER_KEY_FILE : join(root, 'worker.key');
    const key = 'gamebrain-mapped-startup-fixture-worker-key';
    const accessKey = 'gamebrain-mapped-startup-fixture-studio-key';
    const projectKey = 'startup-player';
    const platform = externalOrigin ? 'linux' : desktopStartupPlatform;
    const launcher = platform === 'windows' ? 'relay.exe' : 'relay';
    const nativeWindows = process.platform === 'win32' && process.env.GAMEBRAIN_TEST_DESKTOP_STARTUP === '1';
    let ran = 0;
    let worker, store, runner, server, missionWorker, browser;
    t.after(async () => {
      await browser?.close();
      await missionWorker?.stop();
      await runner?.stop();
      if (server) await new Promise(resolve => server.close(resolve));
      await worker?.close();
      store?.close();
      await rm(root, { recursive: true, force: true });
    });
    await Promise.all([local, remote, stateDirectory].map(path => mkdir(path)));
    if (!externalOrigin) {
      const executable = join(remote, platform === 'windows' ? 'player.exe' : 'player');
      if (nativeWindows) {
        const source = join(root, 'Player.cs');
        await writeFile(source, `using System; class Player { static int Main(string[] args) {
          if (args.Length != 1 || args[0] != "--gamebrain-startup-check") return 2;
          Console.WriteLine("${marker}"); return 0;
        } }`);
        await promisify(execFile)(join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
          ['/nologo', '/platform:x64', '/out:' + executable, source], { timeout: 20_000, windowsHide: true });
      } else {
        const bytes = Buffer.alloc(72);
        if (platform === 'windows') {
          bytes.write('MZ');
          bytes.writeUInt32LE(64, 0x3c);
          bytes.write('PE\0\0', 64);
          bytes.writeUInt16LE(0x8664, 68);
        } else {
          bytes.write('\x7fELF');
          bytes[4] = 2;
          bytes[5] = 1;
          bytes.writeUInt16LE(0x3e, 18);
        }
        await writeFile(executable, bytes);
      }
      await chmod(executable, 0o755);
      await writeFile(keyFile, key + '\n', { mode: 0o600 });
      await writeFile(join(remote, 'package.mjs'), `import { copyFile, chmod } from 'node:fs/promises';
        import { join } from 'node:path';
        const file = join(process.argv[2], '${launcher}');
        await copyFile('${basename(executable)}', file);
        await chmod(file, 0o755);`);
      await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Desktop Relay', version: process.versions.node,
        inputs: [basename(executable), 'package.mjs'], profiles: { [platform]: { desktopLauncher: launcher,
          probe: { tool: 'node', args: ['--version'], line: process.version },
          build: [{ tool: 'node', args: ['package.mjs', '{output}'] }] } } }));
      worker = await startBuildWorker({ directory: workerDirectory, accessKey: key, tools: new Map([['node', process.execPath]]),
        projects: new Map([[projectKey, { directory: remote, pipeline: 'portable' }]]),
        ...(!nativeWindows && { async startupExecute(file, args) {
          assert.equal(basename(file), launcher);
          assert.match(file, /desktop-startup-work/u);
          assert.deepEqual(args, ['--gamebrain-startup-check']);
          ran++;
          return { code: 0, consoleText: marker };
        } }) });
    }
    const workerOrigin = externalOrigin ?? 'http://127.0.0.1:' + worker.port;
    const workers = readBuildWorkers(JSON.stringify({ target: { url: workerOrigin, keyFile, workspaces: { [local]: projectKey } } }));
    store = openStudio(join(stateDirectory, 'studio.sqlite'), { stateDirectory });
    let at = Date.now();
    let forged = false;
    let loseReceipt = false;
    const submissions = [];
    const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs, outputRoot: join(stateDirectory, 'portable-packages'),
      clock: () => at, async request(url, settings) {
        const response = await fetch(url, settings);
        if (!url.includes('/v1/startups/') || !response.ok) return response;
        if (settings.method === 'POST') {
          assert.deepEqual(Object.keys(JSON.parse(settings.body)).sort(),
            ['buildId', 'marker', 'packageSha256', 'revisionId', 'taskId', 'workspace']);
          submissions.push(url);
          if (loseReceipt) {
            loseReceipt = false;
            await response.body.cancel();
            throw new Error('The approved startup delivery receipt was interrupted.');
          }
        } else if (forged) {
          const receipt = await response.json();
          if (receipt.result) receipt.result.packageSha256 = '1'.repeat(64);
          return Response.json(receipt);
        }
        return response;
      } });
    runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild });
    missionWorker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
    server = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    let cookie = '';
    function send(path, fields) {
      return fetch(origin + path, { redirect: 'manual', headers: { Origin: origin, Cookie: cookie, Connection: 'close' },
        ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
    }
    async function post(path, fields) {
      const response = await send(path, fields);
      assert.equal(response.status, 303, await response.text());
      return response.headers.get('location');
    }
    cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
    const project = store.createProject({ title: 'Desktop Relay', media: 'game', creator: 'Fixture', description: 'Verify the mapped player.' });
    const base = `/studio/projects/${project}`;
    const agentId = 'gamebrain-worker-target';
    const scope = { workspace: local, mode: 'mission', agentIds: [agentId], actions: ['build', 'test'] };
    store.missions.saveScope(project, { ...scope, actions: ['build'] });
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const authorize = async path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    async function until(check) {
      for (let turn = 0; turn < 180; turn++) {
        if (check()) return;
        await missionWorker.tick();
        await runner.stop();
        at += 4000;
        await setTimeout(20);
      }
      assert.fail('The packaged startup mission did not reach the expected state.');
    }
    const build = await post(base + '/missions/network-build', { worker: agentId });
    await authorize(build);
    await until(() => details(build).complete);
    const buildId = details(build).tasks[0].delivery_id;
    const packageResult = store.portableEngines.get(project, buildId);
    assert.equal(packageResult.evidence.platform, platform);
    await post(base + '/revisions', { label: 'Mapped player', destination: 'download', hostedPackage: 'yes',
      notes: 'Review the mapped launcher.', portableResultId: buildId });
    const [revision] = store.projectDetails(project).revisions;
    const revisionPath = base + '/revisions/' + revision.id;
    const route = revisionPath + '/desktop-startup';
    const fields = { location: 'worker', expectedLog: marker };
    assert.equal((await send(route, fields)).status, 409);
    store.missions.saveScope(project, { ...scope, workspace: remote });
    assert.equal((await send(route, fields)).status, 409);
    store.missions.saveScope(project, scope);
    assert.equal((await send(route, { expectedLog: marker })).status, 409);

    const failed = await post(route, { ...fields, expectedLog: 'Wrong worker marker' });
    await authorize(failed);
    await until(() => details(failed).complete);
    const report = JSON.parse(details(failed).tasks[0].desktop_startup);
    assert.deepEqual([report.outcome, report.worker, report.exitCode], ['failed', 'target', 0]);
    const finding = await post(`${failed}/tasks/${details(failed).tasks[0].id}/desktop-finding`, {});
    assert.match(await (await send(finding)).text(), /Original failed desktop report/u);

    if (worker) {
      const damaged = await post(route, fields);
      const localFile = join(packageResult.output_directory, launcher);
      const bytes = await readFile(localFile);
      await writeFile(localFile, 'Changed Studio package');
      const count = submissions.length;
      await authorize(damaged);
      await until(() => details(damaged).tasks[0].run_state === 'failed');
      assert.equal(submissions.length, count);
      await writeFile(localFile, bytes);

      const changedWorker = await post(route, fields);
      const remoteFile = join(workerDirectory, 'portable-packages', buildId, 'build', launcher);
      await writeFile(remoteFile, 'Changed worker package');
      await authorize(changedWorker);
      await until(() => details(changedWorker).tasks[0].run_state === 'failed');
      assert.match(details(changedWorker).tasks[0].answer, /Restore the reviewed package/u);
      await writeFile(remoteFile, bytes);
      await chmod(remoteFile, 0o755);

      const unverified = await post(route, fields);
      forged = true;
      await authorize(unverified);
      await until(() => details(unverified).tasks[0].run_state === 'failed');
      forged = false;
      assert.match(details(unverified).tasks[0].answer, /startup report differs/u);
    }

    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    let passing;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base);
      await page.getByText('Desktop startup · Failed', { exact: true }).tap();
      await page.getByLabel('Expected worker startup line').fill(marker);
      await page.getByRole('button', { name: 'Draft worker startup check' }).tap();
      await page.waitForURL('**/missions/*');
      passing = new URL(page.url()).pathname;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await browser.close();
      browser = undefined;
    } else passing = await post(route, fields);
    const before = ran;
    const beforeSubmission = submissions.length;
    loseReceipt = true;
    await authorize(passing);
    await until(() => details(passing).complete);
    assert.ok(submissions.length >= beforeSubmission + 2);
    assert.equal(new Set(submissions.slice(beforeSubmission)).size, 1);
    if (worker && !nativeWindows) assert.equal(ran, before + 1);
    const result = JSON.parse(details(passing).tasks[0].desktop_startup);
    assert.deepEqual([result.buildId, result.revisionId, result.worker, result.outcome, result.log], [buildId, revision.id, 'target', 'passed', marker]);
    assert.ok((await (await send(base)).text()).includes('Desktop startup · Passed'));
    assert.deepEqual(store.catalog(), []);
    await post(revisionPath + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'The exact worker package passed startup.' });
    await post(revisionPath + '/publish', {});
    const [release] = store.catalog();
    assert.doesNotMatch(await (await fetch(origin + '/releases/' + release.id + '/export')).text(), /Mapped player ready|Wrong worker marker/u);
    assert.equal((await fetch(origin + '/releases/' + release.id + '/download')).status, 200);
  });
