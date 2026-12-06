import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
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
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { councilRubric, councilSpecialist } from '../src/review-council.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const marker = 'Mapped player ready';
const repairedMarker = 'Rebuilt player ready';

test('the original mapped worker checks the exact packaged player and keeps private startup evidence',
  { timeout: 60_000, skip: !desktopStartupPlatform }, t => exercise(t, false));

test('a mapped runtime launches the exact portable entry and keeps its startup evidence',
  { timeout: 90_000, skip: !desktopStartupPlatform }, t => exercise(t, true));

async function exercise(t, registeredRuntime) {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-startup-')));
    const local = join(root, 'studio-project');
    const remote = join(root, 'worker-project');
    const workerDirectory = join(root, 'worker');
    const stateDirectory = join(root, 'studio');
    const externalOrigin = !registeredRuntime && process.env.GAMEBRAIN_TEST_STARTUP_WORKER_ORIGIN || undefined;
    const keyFile = externalOrigin ? process.env.GAMEBRAIN_TEST_STARTUP_WORKER_KEY_FILE : join(root, 'worker.key');
    const key = 'gamebrain-mapped-startup-fixture-worker-key';
    const accessKey = 'gamebrain-mapped-startup-fixture-studio-key';
    const projectKey = 'startup-player';
    const platform = externalOrigin ? 'linux' : desktopStartupPlatform;
    const launcher = registeredRuntime ? 'relay.mjs' : platform === 'windows' ? 'relay.exe' : 'relay';
    const native = registeredRuntime || platform === 'macos' || process.env.GAMEBRAIN_TEST_DESKTOP_STARTUP === '1';
    const startupLine = join(remote, 'startup.txt');
    const executable = join(remote, registeredRuntime ? 'player.mjs' : platform === 'windows' ? 'player.exe' : 'player');
    const tools = new Map([['node', process.execPath]]);
    const runtime = registeredRuntime && { tool: 'node', entry: launcher, args: ['{package}', '{"verify":true}'] };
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
      await writeFile(startupLine, marker + '\n');
      if (registeredRuntime) {
        await writeFile(executable, `import assert from 'node:assert/strict';
          import { readFile } from 'node:fs/promises';
          assert.deepEqual(process.argv.slice(2), ['{"verify":true}']);
          assert.equal(process.env.GAMEBRAIN_BUILD_WORKER_KEY_FILE, undefined);
          process.stdout.write(await readFile('startup.txt', 'utf8'));`);
      } else if (native && platform === 'windows') {
        const source = join(root, 'Player.cs');
        await writeFile(source, `using System; class Player { static int Main(string[] args) {
          if (args.Length != 1 || args[0] != "--gamebrain-startup-check") return 2;
          Console.Write(System.IO.File.ReadAllText("startup.txt")); return 0;
        } }`);
        await promisify(execFile)(join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
          ['/nologo', '/platform:x64', '/out:' + executable, source], { timeout: 20_000, windowsHide: true });
      } else if (native) {
        const source = join(root, 'player.c');
        await writeFile(source, `#include <stdio.h>
          #include <string.h>
          int main(int argc, char **argv) {
            if (argc != 2 || strcmp(argv[1], "--gamebrain-startup-check")) return 2;
            FILE *input = fopen("startup.txt", "r");
            char line[256];
            if (!input || !fgets(line, sizeof line, input)) return 3;
            fclose(input);
            return fputs(line, stdout) < 0;
          }`);
        await promisify(execFile)('cc', [source, '-o', executable], { timeout: 20_000 });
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
      await writeFile(join(remote, 'package.mjs'), `import { copyFile, chmod, symlink } from 'node:fs/promises';
        import { join } from 'node:path';
        const file = join(process.argv[2], '${launcher}');
        await copyFile('${basename(executable)}', file);
        if (process.platform === 'darwin') {
          await copyFile('startup.txt', join(process.argv[2], 'startup-data.txt'));
          await symlink('startup-data.txt', join(process.argv[2], 'startup.txt'));
        } else {
          await copyFile('startup.txt', join(process.argv[2], 'startup.txt'));
        }
        await chmod(file, 0o755);`);
      await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Desktop Relay', version: process.versions.node,
        inputs: [basename(executable), 'package.mjs', 'startup.txt'], profiles: { [platform]: {
          ...(runtime ? { runtimeStartup: runtime } : { desktopLauncher: launcher }),
          probe: { tool: 'node', args: ['--version'], line: process.version },
          build: [{ tool: 'node', args: ['package.mjs', '{output}'] }] } } }));
      worker = await startBuildWorker({ directory: workerDirectory, accessKey: key, tools,
        projects: new Map([[projectKey, { directory: remote, pipeline: 'portable' }]]),
        ...(!native && { async startupExecute(file, args, { cwd }) {
          assert.equal(basename(file), launcher);
          assert.match(file, /desktop-startup-work/u);
          assert.deepEqual(args, ['--gamebrain-startup-check']);
          ran++;
          return { code: 0, consoleText: await readFile(join(cwd, 'startup.txt'), 'utf8') };
        } }) });
    }
    const workerOrigin = externalOrigin ?? 'http://127.0.0.1:' + worker.port;
    const workers = readBuildWorkers(JSON.stringify({ target: { url: workerOrigin, keyFile, workspaces: { [local]: projectKey } } }));
    store = openStudio(join(stateDirectory, 'studio.sqlite'), { stateDirectory });
    let at = Date.now();
    let forged = false;
    let loseReceipt = false;
    const submissions = [];
    const councilCalls = [];
    const producer = 'gamebrain-ollama-producer';
    const agentId = 'gamebrain-worker-target';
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
          if (receipt.result) {
            if (runtime) receipt.result.runtime.sha256 = '1'.repeat(64);
            else receipt.result.packageSha256 = '1'.repeat(64);
          }
          return Response.json(receipt);
        }
        return response;
      } });
    const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
      provider: 'ollama', model: 'council-fixture', installedDigest: async () => 'a'.repeat(64),
      async complete(request) {
        const payload = JSON.parse(request.messages[1].content);
        if (!payload.evidence) {
          const handoff = 'Use the approved mapped checkout and report the packaged startup result.';
          const option = (title, goal) => ({ title, goal, tradeoff: 'Review the exact package.',
            tasks: [{ assignment: payload.assignments[0].number, action: 'build', instructions: handoff }] });
          const answer = payload.assignments ? { recommendation: 1, rationale: handoff,
            options: [option('Build and check the player', 'Verify the expected startup.'), option('Review a second package', 'Repeat the same check.')]
          } : payload.eligibleSpecialists ? { report: handoff, nominee: '' } : handoff;
          return { complete: true, message: { role: 'assistant', content: typeof answer === 'string' ? answer : JSON.stringify(answer) } };
        }
        councilCalls.push({ payload, format: request.format });
        const plan = payload.assignments?.find(item => item.agentId === producer).number;
        const build = payload.assignments?.find(item => item.agentId === agentId).number;
        const answer = payload.judges ? {
          recommendation: 1, rationale: 'Confirm the startup discrepancy before repeating the check.',
          options: [
            { title: 'Investigate the missing startup line', goal: 'Explain the failed assertion.', tradeoff: 'Gather context first.',
              tasks: [{ assignment: plan, action: 'plan', instructions: 'Trace when the player emits its startup log.' }] },
            { title: 'Build the revised player', goal: 'Prepare a new startup candidate.', tradeoff: 'Requires another package.',
              tasks: [{ assignment: build, action: 'build', instructions: 'Build the reviewed source on the scoped worker.' }] }
          ]
        } : Object.fromEntries(Object.keys(councilRubric).map(key => [key,
          key === 'stability' ? { assessment: 'qa-2', observation: 'One of the two startup assertions failed.' }
            : { assessment: 'unrated', observation: 'This criterion was not covered by the startup reports.' }]));
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(answer) } };
      }
    } });
    runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild, localText });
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
    if (worker && platform === 'macos') {
      assert.equal(packageResult.evidence.artifacts.find(file => file.path === 'startup.txt').symbolicLink, 'startup-data.txt');
      assert.equal(await readFile(join(packageResult.output_directory, 'startup.txt'), 'utf8'), 'startup-data.txt');
    }
    if (runtime) assert.deepEqual(packageResult.evidence.runtimeStartup,
      { ...runtime, sha256: createHash('sha256').update(await readFile(process.execPath)).digest('hex') });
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

    const failed = await post(route, { ...fields, expectedLog: repairedMarker });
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

      if (runtime) {
        const changedRuntime = await post(route, fields);
        const replacement = join(root, platform === 'windows' ? 'different.exe' : 'different');
        await writeFile(replacement, 'A different runtime binary');
        tools.set('node', replacement);
        try {
          await authorize(changedRuntime);
          await until(() => details(changedRuntime).tasks[0].run_state === 'failed');
          assert.match(details(changedRuntime).tasks[0].answer, /runtime differs from the reviewed executable/u);
        } finally {
          tools.set('node', process.execPath);
        }
      }

      const unverified = await post(route, fields);
      forged = true;
      await authorize(unverified);
      await until(() => details(unverified).tasks[0].run_state === 'failed');
      forged = false;
      assert.match(details(unverified).tasks[0].answer, /startup report differs/u);
    }

    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    let passing, phone;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await phone.context().addCookies([{ name, value, url: origin }]);
      await phone.goto(origin + base);
      await phone.getByText('Desktop startup · Failed', { exact: true }).tap();
      await phone.getByLabel('Expected worker startup line').fill(marker);
      await phone.getByRole('button', { name: 'Draft worker startup check' }).tap();
      await phone.waitForURL('**/missions/*');
      passing = new URL(phone.url()).pathname;
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
    } else passing = await post(route, fields);
    const before = ran;
    const beforeSubmission = submissions.length;
    loseReceipt = true;
    await authorize(passing);
    await until(() => details(passing).complete);
    assert.ok(submissions.length >= beforeSubmission + 2);
    assert.equal(new Set(submissions.slice(beforeSubmission)).size, 1);
    if (worker && !native) assert.equal(ran, before + 1);
    const result = JSON.parse(details(passing).tasks[0].desktop_startup);
    assert.deepEqual([result.buildId, result.revisionId, result.worker, result.outcome, result.log], [buildId, revision.id, 'target', 'passed', marker]);
    if (runtime) assert.deepEqual(result.runtime, { tool: runtime.tool, sha256: packageResult.evidence.runtimeStartup.sha256 });
    assert.ok((await (await send(base)).text()).includes('Desktop startup · Passed'));

    const rebuildRoute = finding + '/desktop-rebuild';
    const rebuildFields = () => ({ scopeId: store.missions.scope(project).id, requestId: randomUUID() });
    const rebuildForm = await (await send(finding)).text();
    assert.match(rebuildForm, /Draft worker rebuild and retest/u);
    const staleForm = rebuildFields();
    store.missions.saveScope(project, { ...scope, actions: ['test'] });
    assert.equal((await send(rebuildRoute, staleForm)).status, 409);
    assert.doesNotMatch(await (await send(finding)).text(), /Draft worker rebuild and retest/u);
    store.missions.saveScope(project, scope);
    const failingRebuildFields = rebuildFields();
    const repeatFailure = await post(rebuildRoute, failingRebuildFields);
    assert.equal(await post(rebuildRoute, failingRebuildFields), repeatFailure);
    assert.deepEqual(details(repeatFailure).tasks.map(task => [task.action, task.run_state]), [['build', null], ['test', null]]);
    await authorize(repeatFailure);
    await until(() => details(repeatFailure).complete);
    const [rebuilt, rechecked] = details(repeatFailure).tasks;
    const repeatedReport = JSON.parse(rechecked.desktop_startup);
    assert.deepEqual([repeatedReport.buildId, repeatedReport.marker, repeatedReport.worker, repeatedReport.outcome],
      [rebuilt.delivery_id, repairedMarker, 'target', 'failed']);
    assert.notEqual(repeatedReport.revisionId, revision.id);
    assert.equal(await post(`${repeatFailure}/tasks/${rechecked.id}/desktop-finding`, {}), finding);
    assert.match(await (await send(finding)).text(), /Open desktop retest report/u);

    if (worker) {
      await writeFile(startupLine, repairedMarker + '\n');
      let repairedBuild;
      if (phone) {
        await phone.goto(origin + finding);
        await phone.getByRole('button', { name: 'Draft worker rebuild and retest' }).tap();
        await phone.waitForURL('**/missions/*');
        repairedBuild = new URL(phone.url()).pathname;
        assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
      } else repairedBuild = await post(rebuildRoute, rebuildFields());
      await authorize(repairedBuild);
      await until(() => details(repairedBuild).complete);
      const [newBuild, check] = details(repairedBuild).tasks;
      const repairedReport = JSON.parse(check.desktop_startup);
      assert.deepEqual([repairedReport.buildId, repairedReport.marker, repairedReport.worker, repairedReport.outcome, repairedReport.log],
        [newBuild.delivery_id, repairedMarker, 'target', 'passed', repairedMarker]);
      assert.notEqual(repairedReport.packageSha256, repeatedReport.packageSha256);
      assert.equal(store.revisionBuildEvidence(project, repairedReport.revisionId).jobId, newBuild.delivery_id);
      const history = store.workbench.details(project, finding.split('/').at(-1));
      assert.equal(history.desktopBaseline.revisionId, revision.id);
      assert.deepEqual(history.retests.map(retest => retest.result), ['passed', 'failed']);
    }

    if (worker && !native) {
      const originalBytes = await readFile(executable);
      const otherArchitecture = Buffer.from(originalBytes);
      if (platform === 'windows') otherArchitecture.writeUInt16LE(0xaa64, 68);
      else otherArchitecture.writeUInt16LE(0xb7, 18);
      await writeFile(executable, otherArchitecture);
      const incompatible = await post(rebuildRoute, rebuildFields());
      const delivered = submissions.length;
      await authorize(incompatible);
      await until(() => details(incompatible).tasks[1].run_state === 'failed');
      const [packaged, blocked] = details(incompatible).tasks;
      assert.equal(packaged.run_state, 'completed');
      assert.match(blocked.last_error, /original platform, CPU architecture, and startup profile/u);
      assert.equal(submissions.length, delivered);
      assert.equal(store.projectDetails(project).revisions.length, 3);
      await writeFile(executable, originalBytes);
    }

    assert.deepEqual(store.catalog(), []);
    store.missions.saveScope(project, { ...scope,
      agentIds: [agentId, producer, councilSpecialist.id], actions: ['build', 'test', 'plan'] });
    const councilPath = revisionPath + '/council';
    const observations = { observations: 'Review the two recorded startup assertions on the original package.' };
    const councilPage = await (await send(councilPath)).text();
    assert.match(councilPage, /Recorded desktop startup checks[\s\S]*Passed startup report[\s\S]*Failed startup report/u);
    const launcherFile = join(packageResult.output_directory, launcher);
    const originalPackage = await readFile(launcherFile);
    await writeFile(launcherFile, 'Changed after the startup report');
    try {
      assert.equal((await send(councilPath, observations)).status, 409);
    } finally {
      await writeFile(launcherFile, originalPackage);
    }
    let council;
    if (phone) {
      await phone.goto(origin + councilPath);
      const passedReportLink = phone.getByRole('link', { name: 'Passed startup report' });
      assert.equal(await passedReportLink.getAttribute('href'), `${passing}#task-${details(passing).tasks[0].id}`);
      await phone.getByLabel('Playtest or screening observations').fill(observations.observations);
      await phone.getByRole('button', { name: 'Draft council review' }).tap();
      await phone.waitForURL('**/missions/*');
      council = new URL(phone.url()).pathname;
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
    } else council = await post(councilPath, observations);
    assert.match(await (await send(council)).text(), /Recorded portable engine evidence · bytes checked/u);
    assert.equal(councilCalls.length, 0);
    await authorize(council);
    await until(() => details(council).complete);
    assert.equal(councilCalls.length, 3);
    const [first, second, improvement] = councilCalls;
    assert.deepEqual(first.payload, second.payload);
    assert.deepEqual(first.payload.evidence, improvement.payload.evidence);
    const { desktopStartup } = first.payload.evidence.qa;
    assert.deepEqual(desktopStartup.map(check => [check.outcome, check.marker, check.worker, check.platform, check.packageSha256]),
      [['passed', marker, 'target', platform, result.packageSha256], ['failed', repairedMarker, 'target', platform, result.packageSha256]]);
    assert.ok(desktopStartup.every(check => !('log' in check)));
    assert.ok(first.format.properties.stability.properties.assessment.enum.includes('qa-2'));
    assert.ok(!first.format.properties.engagement.properties.assessment.enum.includes('qa-2'));
    assert.equal(JSON.parse(details(council).tasks[0].council_judgment).stability.basis, 'qa');
    const retestCouncil = await post(base + '/revisions/' + repeatedReport.revisionId + '/council', observations);
    assert.deepEqual(JSON.parse(details(retestCouncil).tasks[0].input).council.packet.qa.desktopStartup
      .map(check => [check.taskId, check.outcome]), [[rechecked.id, 'failed']]);
    const signedOut = await fetch(origin + councilPath, { redirect: 'manual' });
    assert.equal(signedOut.status, 303);
    assert.equal(signedOut.headers.get('location'), '/studio/sign-in');

    const roundtableScope = store.missions.saveScope(project, { ...scope, mode: 'yolo',
      agentIds: [agentId, ...new Set(roundtableTeam.map(role => role.id))], actions: ['plan', 'build', 'test'] });
    const briefId = store.postBrief(project, { id: randomUUID(), brief: 'Package the player and check startup on its build host.' });
    const expected = worker ? repairedMarker : marker;
    const roundtable = await post(base + '/missions/lead-review', { group: 'production-roundtable', briefId,
      expectedScopeId: roundtableScope, requestId: randomUUID(), startupLog: expected });
    await until(() => details(roundtable).complete);
    const lead = details(roundtable).tasks.at(-1);
    const recommendation = JSON.parse(lead.proposal_missions ?? '{}')[0];
    assert.ok(recommendation, lead.last_error ?? lead.answer);
    const production = base + '/missions/' + recommendation;
    await until(() => details(production).complete);
    const [productionBuild, productionTest] = details(production).tasks;
    const productionReport = JSON.parse(productionTest.desktop_startup);
    assert.deepEqual(details(production).tasks.map(task => [task.agent_id, task.action]), [[agentId, 'build'], [agentId, 'test']]);
    assert.deepEqual([productionReport.buildId, productionReport.marker, productionReport.worker, productionReport.outcome],
      [productionBuild.delivery_id, expected, 'target', 'passed']);
    assert.equal(store.revisionBuildEvidence(project, productionReport.revisionId).platform, platform);
    assert.deepEqual(store.catalog(), []);
    await post(revisionPath + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'The exact worker package passed startup.' });
    await post(revisionPath + '/publish', {});
    const [release] = store.catalog();
    assert.doesNotMatch(await (await fetch(origin + '/releases/' + release.id + '/export')).text(), /Mapped player ready|Rebuilt player ready/u);
    assert.equal((await fetch(origin + '/releases/' + release.id + '/download')).status, 200);
}
