import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { createDesktopStartupRunner, desktopStartupPlatform, desktopStartupSpecialist, desktopStartupTarget } from '../src/desktop-startup.mjs';
import { godotSpecialist } from '../src/godot-runner.mjs';
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner, portableSpecialist } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from '../src/release-artifacts.mjs';
import { verifyRevisionBuild } from '../src/revision-build-evidence.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const windows = desktopStartupPlatform === 'windows';
const classicDesktop = windows || desktopStartupPlatform === 'linux';
const player = windows ? 'relay.exe' : 'relay';
const godotPlayer = windows ? 'game.exe' : 'game';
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
          bool godot = args.Length == 5 && args[0] == "--headless" && args[1] == "--quit-after" && args[2] == "30" && args[3] == "--log-file";
          if ((!godot && (args.Length != 1 || args[0] != "--gamebrain-startup-check")) ||
              Environment.GetEnvironmentVariable("GAMEBRAIN_FIXTURE_PRIVATE") != null) return 8;
          File.WriteAllText("runtime-write.txt", "isolated");
          string mode = File.ReadAllText("mode.txt");
          if (mode == "sleep") Thread.Sleep(10000);
          if (godot) File.WriteAllText(args[4], "${marker}\\n" + (mode == "godot-error" ? "SCRIPT ERROR: Fixture error\\n" : ""));
          else Console.WriteLine("${marker}");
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
        int godot = argc == 6 && !strcmp(argv[1], "--headless") && !strcmp(argv[2], "--quit-after") && !strcmp(argv[3], "30") && !strcmp(argv[4], "--log-file");
        if ((!godot && (argc != 2 || strcmp(argv[1], "--gamebrain-startup-check"))) || getenv("GAMEBRAIN_FIXTURE_PRIVATE")) return 8;
        FILE *input = fopen("mode.txt", "r");
        char mode[24] = {0};
        if (!input || !fgets(mode, sizeof mode, input)) return 9;
        fclose(input);
        FILE *output = fopen("runtime-write.txt", "w");
        if (!output) return 10;
        fputs("isolated", output);
        fclose(output);
        if (!strcmp(mode, "sleep")) sleep(10);
        if (godot) {
          FILE *log = fopen(argv[5], "w");
          if (!log) return 11;
          fputs("${marker}\\n", log);
          if (!strcmp(mode, "godot-error")) fputs("SCRIPT ERROR: Fixture error\\n", log);
          fclose(log);
        } else puts("${marker}");
        return !strcmp(mode, "crash") ? 5 : 0;
      }`);
    await run('/usr/bin/cc', ['-o', binary, source], { timeout: 30_000 });
  }
  return readFile(binary);
}

test('a packaged Unreal check selects the verified inner player for the current platform', {
  skip: !classicDesktop && 'This fixture uses Unity and Unreal Windows and Linux profiles.'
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
  skip: !classicDesktop && 'This fixture also covers the managed Godot Windows and Linux export.', timeout: 45_000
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
      test: [{ tool: 'fixture', args: ['test'], line: 'Source check passed' }],
      build: [{ tool: 'fixture', args: ['{output}'] }], desktopLauncher: player } }
  };
  const modeFile = join(workspace, 'mode.txt');
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify(pipeline));
  await writeFile(modeFile, 'ready');
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot,
    tools: new Map([['fixture', process.execPath]]), async execute(file, args) {
      if (args[0] === 'version') return { stdout: 'Relay 1.0', stderr: '' };
      if (args[0] === 'test') return { stdout: 'Source check passed', stderr: '' };
      await writeFile(join(args[0], player), binary);
      await chmod(join(args[0], player), 0o755);
      await writeFile(join(args[0], 'mode.txt'), await readFile(modeFile));
      return { stdout: '', stderr: '' };
    } });
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state, timeoutMs: 2500,
    ...(!native && { async execute(file, args, { cwd, env }) {
      assert.equal(env[keyName], undefined);
      const godot = args[0] === '--headless';
      assert.deepEqual(godot ? args.slice(0, 4) : args, godot ? ['--headless', '--quit-after', '30', '--log-file'] : ['--gamebrain-startup-check']);
      assert.equal(file, join(cwd, godot ? godotPlayer : player));
      assert.match(cwd, /desktop-startup-work/u);
      await writeFile(join(cwd, 'runtime-write.txt'), 'isolated');
      const mode = await readFile(join(cwd, 'mode.txt'), 'utf8');
      launched += 1;
      if (godot) {
        await writeFile(args[4], marker + '\n' + (mode === 'godot-error' ? 'SCRIPT ERROR: Fixture error\n' : ''));
        return { code: 0, consoleText: '' };
      }
      return mode === 'sleep' ? { code: null, reason: 'startup timed out', consoleText: '' }
        : { code: mode === 'crash' ? 5 : 0, consoleText: marker + '\n' };
    } }) });
  const godot = { ...createLocalWorker({ jobs: store.godotJobs, async perform(job) {
    const outputDirectory = join(state, 'godot-builds', job.id);
    await mkdir(outputDirectory, { recursive: true });
    await writeFile(join(outputDirectory, godotPlayer), binary, { mode: 0o755 });
    await writeFile(join(outputDirectory, 'mode.txt'), await readFile(modeFile));
    const manifest = releaseManifestText({ engine: 'godot', version: 'Fixture 4', platform: desktopStartupPlatform, architecture: 'x64',
      preset: 'Desktop', executable: godotPlayer, smoke: { resource: 'res://smoke.gd', passed: true },
      boot: { headless: true, frameLimit: 30, marker, passed: true }, artifacts: await exportedFiles(outputDirectory) });
    await writeFile(join(outputDirectory, releaseManifestName), manifest);
    const manifestHash = createHash('sha256').update(manifest).digest('hex');
    const godotDesktopBuild = job.input.roundtableDesktopRevision ? { ...await verifyRevisionBuild(outputDirectory, manifestHash), jobId: job.id } : undefined;
    return { status: 'completed', outputDirectory, manifestHash, data: { godotDesktopBuild }, answer: 'Saved the fixture Godot package.' };
  } }), async ready() { return true; }, async freezeDesktop(_workspace, preset) {
    return { platform: desktopStartupPlatform, preset, script: 'smoke.gd', expectedVersion: '4.7.2', startupMarker: marker,
      expectedLog: marker, settingsHash: '1'.repeat(64), presetHash: '2'.repeat(64), sourceSha256: '3'.repeat(64) };
  } };
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: 'ollama', model: 'desktop-roundtable-fixture', async installedDigest() { return 'd'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      let content = 'Build the relay and inspect the first startup.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        const [assignment] = packet.assignments;
        assert.equal(packet.assignments.length, 1);
        assert.ok([portableSpecialist.id, godotSpecialist.id].includes(assignment.agentId));
        assert.deepEqual(assignment.actions, ['build']);
        assert.doesNotMatch(JSON.stringify(packet), /Relay station ready|desktopLauncher|roundtableStartup/u);
        const option = (title, goal) => ({ title, goal, tradeoff: 'Review the private package.',
          tasks: [{ assignment: packet.assignments[0].number, action: 'build', instructions: 'Build the scoped relay.' }] });
        content = JSON.stringify({ recommendation: 1, rationale: 'Check the first startup.', options: [
          option('Build the station', 'Review the initial startup.'), option('Build a packaging rehearsal', 'Inspect the packaged exercise.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, portableEngine, desktopStartup, godot, localText });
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
  async function buildRevision(mode, label = mode) {
    await writeFile(modeFile, mode);
    const draft = await post(home + '/missions/portable-engine', { plan: 'build' });
    const task = await approveAndRun(draft);
    assert.equal(task.run_state, 'completed', task.answer);
    const record = store.portableEngines.get(project, task.delivery_id);
    await post(home + '/revisions', { label, destination: 'download', hostedPackage: 'yes',
      notes: 'Checked desktop package.', portableResultId: record.id });
    const revision = store.projectDetails(project).revisions.find(item => item.label === label);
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
  let baseline;
  for (const [mode, reason] of [['crash', 'player exited unsuccessfully'], ['sleep', 'startup timed out']]) {
    const broken = await buildRevision(mode);
    const draft = await post(broken.path + '/desktop-startup', { expectedLog: marker });
    const task = await approveAndRun(draft);
    assert.equal(JSON.parse(task.desktop_startup).reason, reason);
    if (mode === 'crash') baseline = broken.revision;
  }
  const comparisonScope = store.missions.saveScope(project, { ...mixedScope, agentIds: [...mixedScope.agentIds, godotSpecialist.id] });
  async function buildGodotRevision(mode, hostPackage = false) {
    await writeFile(modeFile, mode);
    const draft = await post(home + '/missions', { title: 'Build Godot fixture', goal: 'Attach its exact exported player.' });
    await post(draft + '/tasks', { specialist: godotSpecialist.name, agentId: godotSpecialist.id, action: 'build', instructions: 'Build the desktop package.' });
    const task = await approveAndRun(draft);
    assert.equal(task.run_state, 'completed', task.answer);
    const release = hostPackage ? { destination: 'download', hostedPackage: 'yes' } : { destination: 'external', url: 'https://example.test/fixture' };
    await post(home + '/revisions', { label: 'Godot ' + mode, ...release,
      notes: 'Godot desktop revision', nativeBuildId: task.delivery_id });
    return store.projectDetails(project).revisions.find(item => item.buildEvidence?.jobId === task.delivery_id);
  }
  const candidate = await buildGodotRevision('ready', true);
  const invalid = await buildGodotRevision('godot-error');
  const errored = await approveAndRun(await post(`${home}/revisions/${invalid.id}/desktop-startup`, { expectedLog: marker }));
  assert.equal(JSON.parse(errored.desktop_startup).reason, 'Godot reported a runtime error');
  const comparison = await post(home + '/comparisons', { id: randomUUID(), baseline: baseline.id, candidate: candidate.id,
    criterion: 'Report Relay station ready and exit without an error.' });
  const compareRoute = comparison + '/desktop-startup';
  const fields = { scopeId: comparisonScope, requestId: randomUUID(), expectedLog: marker };
  assert.equal((await send(compareRoute, fields, false)).status, 401);
  assert.equal((await send(compareRoute, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(compareRoute, { ...fields, expectedLog: marker + '\ninvalid' })).status, 400);
  const candidateRun = store.godotJobs.build(project, candidate.buildEvidence.jobId);
  const packageRoute = `${home}/revisions/${candidate.id}/package`;
  assert.equal((await send(packageRoute, undefined, false)).status, 401);
  assert.equal((await send(packageRoute.replace(project, other))).status, 404);
  assert.equal((await send(home + '/revisions', { label: 'Local-only receipt', destination: 'download',
    notes: 'A manually selected directory.', hostedPackage: 'yes', buildDirectory: candidateRun.output_directory })).status, 400);
  const privateDownload = await send(packageRoute);
  assert.equal(privateDownload.status, 200);
  const privateZip = Buffer.from(await privateDownload.arrayBuffer());
  const zip = await yauzl.fromBufferPromise(privateZip);
  const zipNames = [];
  for await (const file of zip.eachEntry()) {
    zipNames.push(file.fileName);
    if (file.fileName === 'build/' + godotPlayer) assert.equal((file.externalFileAttributes >>> 16) & 0o777, windows ? 0o644 : 0o755);
  }
  assert.deepEqual(zipNames.sort(), ['build-evidence.json', 'build/' + releaseManifestName, 'build/' + godotPlayer, 'build/mode.txt'].sort());
  const candidateMode = join(candidateRun.output_directory, 'mode.txt');
  await writeFile(candidateMode, 'changed');
  try {
    assert.equal((await send(compareRoute, fields)).status, 409);
    assert.equal((await send(packageRoute)).status, 409);
  } finally {
    await writeFile(candidateMode, 'ready');
  }
  let mission;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + comparison);
      await page.getByText('Draft startup checks for both packages', { exact: true }).click();
      await page.getByLabel('Expected startup log line').fill(marker);
      fields.requestId = await page.locator('#comparison-startup [name=requestId]').inputValue();
      const [submission] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === compareRoute && response.request().method() === 'POST'),
        page.getByRole('button', { name: 'Draft comparison startup check' }).click()
      ]);
      assert.equal(submission.status(), 303);
      mission = await submission.headerValue('location');
    } finally { await browser.close(); }
  } else mission = await post(compareRoute, fields);
  assert.equal(await post(compareRoute, fields), mission);
  assert.equal((await send(compareRoute, { ...fields, expectedLog: 'Other line' })).status, 409);
  assert.equal(await worker.tick(), false);
  const draft = details(mission);
  const plans = draft.tasks.map(task => JSON.parse(task.input).desktopStartup);
  assert.deepEqual(plans.map(plan => plan.revisionId), [baseline.id, candidate.id]);
  assert.ok(plans.every(plan => plan.marker === marker));
  assert.ok(draft.tasks.every(task => JSON.parse(task.input).desktopStartupScopeId === comparisonScope));
  assert.notEqual(plans[0].packageSha256, plans[1].packageSha256);
  await post(mission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  for (let step = 0; step < 4; step++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
  }
  const report = details(mission).tasks.map(task => JSON.parse(task.desktop_startup));
  assert.deepEqual(report.map(result => result.outcome), ['failed', 'passed']);
  assert.deepEqual(report.map(result => result.profile), ['portable', 'godot']);
  const resultsPage = await (await send(comparison)).text();
  assert.match(resultsPage, /Baseline · Failed[\s\S]*Candidate · Passed/u);
  assert.match(resultsPage, /Candidate startup evidence/u);
  assert.equal((await send(`${home}/revisions/${candidate.id}/publish`, {})).status, 409);
  const [baselineTask, candidateTask] = details(mission).tasks;
  const findingRoute = `${mission}/tasks/${baselineTask.id}/desktop-finding`;
  assert.equal((await send(findingRoute, {}, false)).status, 401);
  assert.equal((await send(findingRoute.replace(project, other), {})).status, 404);
  assert.equal((await send(`${mission}/tasks/${candidateTask.id}/desktop-finding`, {})).status, 409);
  assert.match(await (await send(mission)).text(), /Save as Workbench finding/u);
  const finding = await post(findingRoute, {});
  assert.equal(await post(findingRoute, {}), finding);
  assert.match(await (await send(mission)).text(), /Open Workbench finding/u);
  const retestRoute = finding + '/desktop-retest';
  const fixed = await buildRevision('ready', 'Repaired portable build');
  const retestFields = { scopeId: comparisonScope, requestId: randomUUID(), revisionId: fixed.revision.id };
  assert.equal((await send(retestRoute, retestFields, false)).status, 401);
  assert.equal((await send(retestRoute, { ...retestFields, scopeId: randomUUID() })).status, 409);
  for (const revisionId of [revision.id, baseline.id, candidate.id]) {
    assert.equal((await send(retestRoute, { ...retestFields, revisionId })).status, 409);
  }
  let retest;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + finding);
      await page.getByRole('link', { name: 'Original failed desktop report' }).waitFor();
      await page.getByLabel('Desktop revision').selectOption(fixed.revision.id);
      retestFields.requestId = await page.locator(`form[action="${retestRoute}"] [name=requestId]`).inputValue();
      const [submission] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === retestRoute && response.request().method() === 'POST'),
        page.getByRole('button', { name: 'Draft desktop retest' }).click()
      ]);
      assert.equal(submission.status(), 303);
      retest = await submission.headerValue('location');
    } finally { await browser.close(); }
  } else retest = await post(retestRoute, retestFields);
  assert.equal(await post(retestRoute, { ...retestFields, expectedLog: 'Ignore this supplied line' }), retest);
  assert.match(await (await send(retest)).text(), /Source Workbench finding/u);
  const retestResult = JSON.parse((await approveAndRun(retest)).desktop_startup);
  assert.deepEqual([retestResult.marker, retestResult.outcome, retestResult.revisionId], [marker, 'passed', fixed.revision.id]);
  const findingDetails = store.workbench.details(project, finding.split('/').at(-1));
  assert.equal(findingDetails.item.revision_id, baseline.id);
  assert.equal(findingDetails.retests[0].kind, 'desktop');
  assert.equal(findingDetails.retests[0].revision_id, fixed.revision.id);
  const [passedStartup] = findingDetails.retests;
  const reviewPage = await (await send(finding + '/release?revision=' + fixed.revision.id + '&retest=' + passedStartup.id)).text();
  assert.match(reviewPage, /Desktop startup passed/u);
  assert.ok(reviewPage.includes('/missions/' + passedStartup.mission_id + '#task-' + passedStartup.task_id));
  assert.match(await (await send(finding)).text(), /Open desktop retest report[\s\S]*Desktop startup passed/u);
  assert.match(await (await send(home + '/workbench')).text(), /Desktop startup passed/u);
  const privateFinding = await send(finding, undefined, false);
  assert.equal(privateFinding.status, 303);
  assert.equal(privateFinding.headers.get('location'), '/studio/sign-in');
  assert.equal((await send(fixed.path + '/publish', {})).status, 409);
  const staleComparison = await post(compareRoute, { ...fields, requestId: randomUUID() });
  const staleRetest = await post(retestRoute, { ...retestFields, requestId: randomUUID() });
  store.missions.saveScope(project, mixedScope);
  const authorization = await send(staleComparison + '/authorize', { mode: 'mission', reviewed: details(staleComparison).reviewKey });
  assert.equal(authorization.status, 409);
  assert.equal((await send(staleRetest + '/authorize', { mode: 'mission', reviewed: details(staleRetest).reviewKey })).status, 409);
  assert.equal(await worker.tick(), false);
  const candidatePath = `${home}/revisions/${candidate.id}`;
  await post(candidatePath + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the managed package.' });
  await writeFile(candidateMode, 'changed');
  try {
    assert.equal((await send(candidatePath + '/publish', {})).status, 409);
  } finally {
    await writeFile(candidateMode, 'ready');
  }
  await post(candidatePath + '/publish', {});
  const [listed] = store.catalog();
  assert.equal(listed.revision_id, candidate.id);
  const publicRoute = `/releases/${listed.id}/download`;
  const publicDownload = await send(publicRoute, undefined, false);
  assert.equal(publicDownload.status, 200);
  assert.deepEqual(Buffer.from(await publicDownload.arrayBuffer()), privateZip);
  await post(home + '/withdraw', { releaseId: listed.id });
  assert.equal((await send(publicRoute, undefined, false)).status, 404);
  const stillPrivate = await send(packageRoute);
  assert.equal(stillPrivate.status, 200);
  await stillPrivate.arrayBuffer();
  assert.deepEqual(await readdir(join(state, 'desktop-startup-work')), []);

  const leadRoute = `${home}/missions/lead-review`;
  const briefId = store.postBrief(project, { id: randomUUID(), brief: 'Check the packaged station on this machine.' });
  const roundtableFields = { group: 'production-roundtable', briefId, expectedScopeId: randomUUID(), requestId: randomUUID(), startupLog: marker };
  assert.equal((await send(leadRoute, roundtableFields, false)).status, 401);
  assert.equal((await send(leadRoute, roundtableFields)).status, 409);
  roundtableFields.expectedScopeId = store.missions.saveScope(project, { ...mixedScope, mode: 'yolo', actions: ['plan', 'build', 'test'],
    agentIds: [...mixedScope.agentIds, ...roundtableTeam.map(role => role.id)] });
  assert.equal((await send(leadRoute, { ...roundtableFields, startupLog: marker + '\nSecond line' })).status, 400);
  assert.equal((await send(leadRoute, { ...roundtableFields, profile: 'phone', plan: 'expect log | Browser ready' })).status, 400);
  await writeFile(modeFile, 'ready');
  const pipelinePath = join(workspace, 'gamebrain-pipeline.json');
  const noLauncher = { ...pipeline, profiles: { [desktopStartupPlatform]: { ...pipeline.profiles[desktopStartupPlatform], desktopLauncher: undefined } } };
  await writeFile(pipelinePath, JSON.stringify(noLauncher));
  assert.equal((await send(leadRoute, roundtableFields)).status, 409);
  await writeFile(pipelinePath, JSON.stringify(pipeline));
  let roundtable;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + home);
      const brief = page.locator(`#brief-${briefId}`);
      await brief.getByText('Production roundtable', { exact: true }).click();
      await brief.getByText('Check the desktop build', { exact: true }).click();
      await brief.getByLabel('Expected desktop startup line').fill(marker);
      roundtableFields.requestId = await brief.locator('[name=requestId]').inputValue();
      await brief.getByRole('button', { name: 'Convene and run the recommendation' }).click();
      await page.waitForURL(url => url.pathname.startsWith(`${home}/missions/`));
      roundtable = new URL(page.url()).pathname;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally { await browser.close(); }
  } else roundtable = await post(leadRoute, roundtableFields);
  assert.equal(await post(leadRoute, roundtableFields), roundtable);
  assert.equal((await send(leadRoute, { ...roundtableFields, startupLog: 'Different marker' })).status, 409);
  async function ticks(count) {
    for (let step = 0; step < count; step++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
    }
  }
  async function recommended(parent) {
    await ticks(roundtableTeam.length * 2);
    const lead = details(parent).tasks.at(-1);
    const id = JSON.parse(lead.proposal_missions)[0];
    assert.ok(id, lead.answer);
    return { path: `${home}/missions/${id}`, alternative: `${parent}/tasks/${lead.id}/proposal` };
  }
  function checkedRevision(missionPath) {
    const { tasks } = details(missionPath);
    assert.deepEqual(tasks.map(task => task.action), ['build', 'test']);
    assert.ok(tasks.every(task => task.run_state === 'completed'), JSON.stringify(tasks.map(task => task.answer)));
    const startup = JSON.parse(tasks[1].desktop_startup);
    assert.equal(startup.buildId, tasks[0].delivery_id);
    const saved = store.projectDetails(project).revisions.find(item => item.id === startup.revisionId);
    assert.equal(saved.desktopStartupChecks[0].packageSha256, startup.packageSha256);
    assert.equal(saved.buildEvidence.jobId, startup.buildId);
    return { saved, startup, tasks };
  }
  const first = await recommended(roundtable);
  const alternative = await post(first.alternative, { option: '1' });
  assert.equal(details(alternative).state, 'draft');
  assert.equal(JSON.parse(details(alternative).tasks[1].input).desktopStartup.marker, marker);
  await ticks(4);
  const good = checkedRevision(first.path);
  assert.equal(good.startup.outcome, 'passed');
  assert.match(await (await send(first.path)).text(), /Checked revision[\s\S]*Passed/u);
  const automaticRevision = `${home}/revisions/${good.saved.id}`;
  const automaticZip = await send(automaticRevision + '/package');
  assert.equal(automaticZip.status, 200);
  const automaticBytes = Buffer.from(await automaticZip.arrayBuffer());
  assert.equal((await send(automaticRevision + '/publish', {})).status, 409);
  assert.deepEqual(store.catalog(), []);
  await post(automaticRevision + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Checked the roundtable package.' });
  await post(automaticRevision + '/publish', {});
  const [desktopRelease] = store.catalog();
  assert.equal(desktopRelease.revision_id, good.saved.id);
  const deployed = await send(`/releases/${desktopRelease.id}/download`, undefined, false);
  assert.equal(deployed.status, 200);
  assert.deepEqual(Buffer.from(await deployed.arrayBuffer()), automaticBytes);
  assert.doesNotMatch(await (await send(`/releases/${desktopRelease.id}/export`, undefined, false)).text(), /desktopStartup|Relay station ready/u);

  const secondParent = await post(leadRoute, { ...roundtableFields, requestId: randomUUID(), startupLog: marker + ' extra' });
  const second = await recommended(secondParent);
  await ticks(4);
  const bad = checkedRevision(second.path);
  assert.equal(bad.startup.outcome, 'failed');
  assert.ok(bad.tasks[1].desktop_finding_id);
  const automaticFinding = `${home}/workbench/${bad.tasks[1].desktop_finding_id}`;
  assert.equal(await post(`${second.path}/tasks/${bad.tasks[1].id}/desktop-finding`, {}), automaticFinding);
  assert.match(await (await send(automaticFinding)).text(), /expected line was absent[\s\S]*Original failed desktop report/u);

  const alternateDraft = details(alternative);
  await post(alternative + '/authorize', { mode: 'yolo', reviewed: alternateDraft.reviewKey });
  await ticks(2);
  const [built, next] = details(alternative).tasks;
  const { revisionId } = JSON.parse(next.input).desktopStartup;
  const changed = store.portableEngines.roundtableBuild(project, alternateDraft.id, built.id, revisionId);
  assert.equal(changed.id, built.delivery_id);
  assert.equal(store.portableEngines.roundtableBuild(other, alternateDraft.id, built.id, revisionId), null);
  await writeFile(join(changed.output_directory, 'mode.txt'), 'changed after packaging');
  await ticks(2);
  assert.equal(details(alternative).tasks[1].run_state, 'failed');
  assert.match(details(alternative).tasks[1].answer, /restore the reviewed package/iu);
  assert.equal(store.projectDetails(project).revisions.some(item => item.id === revisionId), false);
  assert.equal(store.catalog()[0].id, desktopRelease.id);
  assert.deepEqual(await readdir(join(state, 'desktop-startup-work')), []);

  const godotScope = store.missions.saveScope(project, { workspace, mode: 'yolo', actions: ['plan', 'build', 'test'],
    agentIds: [godotSpecialist.id, desktopStartupSpecialist.id, ...roundtableTeam.map(role => role.id)] });
  const godotRoundtable = await post(leadRoute, { ...roundtableFields, expectedScopeId: godotScope, requestId: randomUUID(),
    godotDesktopPreset: 'Desktop' });
  const godotExport = await recommended(godotRoundtable);
  await ticks(4);
  const autoGodot = checkedRevision(godotExport.path);
  assert.equal(autoGodot.startup.outcome, 'passed');
  assert.equal(autoGodot.startup.profile, 'godot');
  assert.equal(autoGodot.saved.buildEvidence.engine, 'godot');
  const autoGodotPackage = await send(`${home}/revisions/${autoGodot.saved.id}/package`);
  assert.equal(autoGodotPackage.status, 200);
  await autoGodotPackage.arrayBuffer();
  assert.equal(store.catalog()[0].id, desktopRelease.id);

  store.missions.saveScope(project, { ...scope, actions: ['test', 'build'], agentIds: [portableSpecialist.id, desktopStartupSpecialist.id] });
  const portableRoute = home + '/missions/portable-engine';
  assert.match(await (await send(home + '/missions')).text(), /Check the finished package[\s\S]*Expected desktop startup line/u);
  assert.equal((await send(portableRoute, { plan: 'test', startupLog: marker })).status, 409);
  for (const startupLog of [marker, marker + ' extra']) {
    const draft = await post(portableRoute, { plan: 'test-build', startupLog });
    const mission = details(draft);
    assert.deepEqual(mission.tasks.map(task => task.action), ['test', 'build', 'test']);
    assert.equal(await worker.tick(), false);
    assert.equal((await send(`${draft}/tasks/${mission.tasks[0].id}/remove`, {})).status, 409);
    await post(draft + '/authorize', { mode: 'mission', reviewed: mission.reviewKey });
    await ticks(4);
    const [, build, check] = details(draft).tasks;
    const { revisionId } = JSON.parse(check.input).desktopStartup;
    assert.equal(store.projectDetails(project).revisions.some(item => item.id === revisionId), false);
    await ticks(2);
    const qa = details(draft).tasks[2];
    const report = JSON.parse(qa.desktop_startup);
    assert.equal(report.buildId, build.delivery_id);
    const revision = store.projectDetails(project).revisions.find(item => item.id === revisionId);
    assert.equal(revision.buildEvidence.jobId, report.buildId);
    assert.equal(revision.desktopStartupChecks[0].packageSha256, report.packageSha256);
    assert.equal(report.outcome, startupLog === marker ? 'passed' : 'failed');
    assert.equal(Boolean(qa.desktop_finding_id), report.outcome === 'failed');
    assert.equal((await send(`${home}/revisions/${revisionId}/publish`, {})).status, 409);
  }
  assert.deepEqual(await readdir(join(state, 'desktop-startup-work')), []);
});
