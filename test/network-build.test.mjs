import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { buildDigest, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner, readyForTouch } from '../src/browser-qa-runner.mjs';
import { desktopStartupPlatform } from '../src/desktop-startup.mjs';
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const marker = 'Remote relay ready';
const nativePlayer = process.platform === 'win32' && process.env.GAMEBRAIN_TEST_DESKTOP_STARTUP === '1';

async function writeTestPlayer(root, path) {
  if (nativePlayer) {
    const source = join(root, 'Relay.cs');
    await writeFile(source, `using System; class Relay { static int Main(string[] args) {
      if (args.Length != 1 || args[0] != "--gamebrain-startup-check") return 2;
      Console.WriteLine("${marker}"); return 0;
    } }`);
    const compiler = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    await promisify(execFile)(compiler, ['/nologo', '/platform:x64', '/out:' + path, source], { windowsHide: true, timeout: 30_000 });
    return;
  }
  const fixture = Buffer.alloc(72);
  if (desktopStartupPlatform === 'windows') {
    fixture.write('MZ');
    fixture.writeUInt32LE(64, 0x3c);
    fixture.write('PE\0\0', 64);
    fixture.writeUInt16LE(0x8664, 68);
  } else {
    fixture.writeUInt32BE(0x7f454c46);
    fixture[4] = 2;
    fixture[5] = 1;
    fixture.writeUInt16LE(0x3e, 18);
  }
  await writeFile(path, fixture);
  await chmod(path, 0o755);
}

test('a reviewed network build survives receipt loss and a worker restart, then publishes the checked package', {
  timeout: 90_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-build-')));
  const local = join(root, 'studio-project');
  const remote = join(root, 'worker-project');
  const workerDirectory = join(root, 'worker-state');
  const studioDirectory = join(root, 'studio-state');
  const keyFile = join(root, 'worker.key');
  const key = 'gamebrain-build-worker-fixture-key-with-independent-scope';
  const projectKey = 'isolated-relay';
  const tools = new Map([['node', process.execPath]]);
  await Promise.all([local, remote, studioDirectory].map(path => mkdir(path)));
  await writeFile(keyFile, key + '\n', { mode: 0o600 });
  await writeFile(join(remote, 'source.txt'), 'Checked worker output');
  await writeFile(join(remote, 'build.mjs'), `
    import assert from 'node:assert/strict';
    import { appendFile, chmod, copyFile, readFile, writeFile } from 'node:fs/promises';
    import { join } from 'node:path';
    assert.equal(process.env.GAMEBRAIN_BUILD_WORKER_KEY_FILE, undefined);
    await appendFile('calls', 'build\\n');
    await writeFile(join(process.argv[2], 'relay.dat'), await readFile('source.txt'));
    if (process.argv[3]) {
      const output = join(process.argv[2], process.argv[3]);
      await copyFile(process.argv[3], output);
      await chmod(output, 0o755);
    }
  `);
  const profile = { probe: { tool: 'node', args: ['--version'], line: process.version },
    build: [{ tool: 'node', args: ['build.mjs', '{output}'] }] };
  await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Relay fixture', version: process.version.slice(1),
    inputs: ['source.txt', 'build.mjs'], profiles: { windows: profile, linux: profile, macos: profile } }));
  let clock = Date.now();
  const workerOptions = { directory: workerDirectory, projects: new Map([[projectKey, { directory: remote, pipeline: 'portable' }]]),
    accessKey: key, tools, clock: () => clock,
    ...(!nativePlayer && { async startupExecute(_file, args, { cwd }) {
      assert.deepEqual(args, ['--gamebrain-startup-check']);
      assert.equal(await readFile(join(cwd, 'relay.dat'), 'utf8'), 'Checked worker output');
      return { code: 0, consoleText: marker + '\n' };
    } }) };
  let worker = await startBuildWorker(workerOptions);
  const workerPort = worker.port;
  const workerOrigin = 'http://127.0.0.1:' + workerPort;
  const unauthorized = await fetch(workerOrigin + '/v1/drafts', { method: 'POST', body: JSON.stringify({ workspace: projectKey }) });
  assert.equal(unauthorized.status, 401);
  const config = { url: workerOrigin, keyFile, workspaces: { [local]: projectKey } };
  assert.throws(() => readBuildWorkers(JSON.stringify({ peer: { ...config, url: 'http://192.0.2.1' } })), /HTTPS/u);
  const registry = readBuildWorkers(JSON.stringify({ peer: config }));
  const store = openStudio(join(studioDirectory, 'studio.sqlite'), { stateDirectory: studioDirectory });
  let loseReceipt = false;
  let loseArtifact = false;
  let delivery;
  let droppedArtifact = false;
  let corruptArtifact = false;
  let swapLauncher = false;
  let reportUnsupportedStartupPlatform = false;
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs,
    outputRoot: join(studioDirectory, 'portable-packages'), clock: () => clock, async request(url, options) {
      const response = await fetch(url, options);
      if (reportUnsupportedStartupPlatform && url.endsWith('/v1/drafts') && response.ok) {
        const { plan } = await response.json();
        plan.platform = 'android';
        return Response.json({ plan, fingerprint: buildDigest(plan) });
      }
      if (swapLauncher && options.method === 'GET' && /\/v1\/builds\/[a-f0-9]{64}$/u.test(url) && response.ok) {
        const delivery = await response.json();
        if (delivery.evidence?.desktopLauncher) delivery.evidence.desktopLauncher.path = 'relay.dat';
        return Response.json(delivery);
      }
      if (loseReceipt && options.method === 'POST' && url.includes('/v1/builds/') && response.ok) {
        loseReceipt = false;
        delivery = (await response.json()).id;
        throw new Error('Lost the build receipt during a connection drop.');
      }
      if (loseArtifact && url.includes('/files/') && response.ok) {
        loseArtifact = false;
        droppedArtifact = true;
        await response.body.cancel();
        throw new Error('Lost a package file during transfer.');
      }
      if (corruptArtifact && url.includes('/files/') && response.ok) {
        corruptArtifact = false;
        await response.body.cancel();
        return new Response('Corrupted worker data');
      }
      return response;
    } });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => clock, backend: {
    provider: 'ollama', model: 'network-roundtable-fixture', async installedDigest() { return 'e'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      let content = 'Use the scoped build worker.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        assert.deepEqual(packet.assignments.map(({ agentId, actions }) => [agentId, actions]), [['gamebrain-worker-peer', ['build']]]);
        assert.doesNotMatch(JSON.stringify(packet), /fingerprint|isolated-relay|worker-project|Remote relay ready/u);
        const option = (title, goal) => ({ title, goal, tradeoff: 'Review the private package.',
          tasks: [{ assignment: packet.assignments[0].number, action: 'build', instructions: 'Build on the mapped worker.' }] });
        content = JSON.stringify({ recommendation: 1, rationale: 'Check the distributed build.', options: [
          option('Build the relay', 'Return verified project files.'), option('Rehearse the build', 'Review the worker output.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild, localText });
  const missionWorker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const studioKey = 'gamebrain-studio-private-fixture-key';
  const server = createStudioServer({ store, accessKey: studioKey, runner });
  let browser;
  t.after(async () => {
    await browser?.close();
    await missionWorker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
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
  cookie = (await send('/studio/sign-in', { key: studioKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Remote Relay', media: 'game', creator: 'GameBrain', description: 'Network build fixture.' });
  const base = '/studio/projects/' + project;
  const missions = base + '/missions';
  const draft = missions + '/network-build';
  const workerId = 'gamebrain-worker-peer';
  const buildTask = { agentId: workerId, action: 'build' };
  assert.equal(await runner.canPrepareProposalTask(buildTask, remote), false);
  assert.equal(await runner.canPrepareProposalTask(buildTask, local), true);
  const proposedInput = await runner.prepareProposalTask(buildTask, local);
  assert.equal(proposedInput.workspace, local);
  assert.equal(proposedInput.networkBuild.key, projectKey);
  assert.deepEqual(proposedInput.portable.commands.build, profile.build);
  await assert.rejects(readFile(join(remote, 'calls')), { code: 'ENOENT' });
  assert.equal((await send(draft, { worker: workerId }, false)).status, 401);
  assert.equal((await send(draft, { worker: workerId })).status, 409);
  await post(missions + '/scope', { workspace: local, mode: 'mission', agents: workerId, 'allow-build': 'yes' });
  const stale = await post(draft, { worker: workerId });
  await writeFile(join(remote, 'source.txt'), 'Changed on remote worker after review');
  const staleId = stale.split('/').at(-1);
  await post(stale + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, staleId).reviewKey });
  assert.equal(await missionWorker.tick(), true);
  clock += 4000;
  await missionWorker.tick();
  const staleTask = store.missions.details(project, staleId).tasks[0];
  assert.equal(staleTask.run_state, 'failed', staleTask.answer);
  assert.match(staleTask.answer, /inputs changed/u);
  await assert.rejects(readFile(join(remote, 'calls')), { code: 'ENOENT' });
  await writeFile(join(remote, 'source.txt'), 'Checked worker output');

  let path;
  assert.match(await (await send(missions)).text(), /name="worker"/u);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + missions);
    await page.locator('select[name="worker"]').selectOption(workerId, { timeout: 5000 });
    await page.getByRole('button', { name: 'Draft network build' }).click();
    await page.waitForURL(url => url.pathname.startsWith(missions + '/'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    path = new URL(page.url()).pathname;
  } else {
    path = await post(draft, { worker: workerId });
  }
  assert.match(await (await send(path)).text(), /Worker workspace[\s\S]*isolated-relay/u);
  assert.equal(await missionWorker.tick(), false);
  const mission = path.split('/').at(-1);
  await post(path + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, mission).reviewKey });
  loseReceipt = true;
  assert.equal(await missionWorker.tick(), true);
  assert.ok(delivery);
  await worker.close();
  worker = await startBuildWorker({ ...workerOptions, port: workerPort });
  loseArtifact = true;
  clock += 32_000;
  for (let iteration = 0; iteration < 15 && !store.missions.details(project, mission).complete; iteration++) {
    await missionWorker.tick();
    await runner.stop();
    clock += 4000;
    await setTimeout(15);
  }
  const completed = store.missions.details(project, mission);
  assert.equal(completed.complete, true, completed.tasks[0].answer ?? completed.tasks[0].last_error);
  assert.equal(droppedArtifact, true);
  assert.equal(await readFile(join(remote, 'calls'), 'utf8'), 'build\n');
  const [result] = store.portableEngines.list(project);
  assert.equal(result.id, delivery);
  assert.equal(result.evidence.networkBuild.worker, 'peer');
  const checked = await readFile(join(result.output_directory, 'relay.dat'));
  assert.equal(checked.toString(), 'Checked worker output');
  assert.equal(createHash('sha256').update(checked).digest('hex'), result.evidence.artifacts[0].sha256);
  assert.equal(result.output_directory, join(studioDirectory, 'portable-packages', delivery, 'build'));
  await post(base + '/revisions', { label: 'Build from worker', destination: 'download', hostedPackage: 'yes',
    notes: 'Reviewed the received package.', portableResultId: delivery });
  const [revision] = store.projectDetails(project).revisions;
  const target = base + '/revisions/' + revision.id;
  assert.equal((await send(target + '/package', undefined, false)).status, 401);
  await post(target + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the exact worker build.' });
  await post(target + '/publish');
  const [release] = store.catalog();
  const response = await send('/releases/' + release.id + '/download', undefined, false);
  assert.equal(response.status, 200);
  assert.ok(Buffer.from(await response.arrayBuffer()).includes(Buffer.from('build/relay.dat')));

  const corrupted = await post(draft, { worker: workerId });
  const corruptedId = corrupted.split('/').at(-1);
  await post(corrupted + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, corruptedId).reviewKey });
  corruptArtifact = true;
  for (let iteration = 0; iteration < 15; iteration++) {
    await missionWorker.tick();
    await runner.stop();
    if (store.missions.details(project, corruptedId).tasks[0].run_state === 'failed') break;
    clock += 4000;
    await setTimeout(15);
  }
  const failed = store.missions.details(project, corruptedId).tasks[0];
  assert.equal(failed.run_state, 'failed', failed.answer);
  assert.match(failed.answer, /reviewed size or SHA-256/u);
  assert.deepEqual(store.portableEngines.list(project).map(run => run.id), [delivery]);

  const leadRoute = missions + '/lead-review';
  const briefId = store.postBrief(project, { id: randomUUID(), brief: 'Build the relay using the mapped workspace.' });
  const agents = [workerId, ...roundtableTeam.map(role => role.id)];
  const scope = { mode: 'yolo', agentIds: agents, actions: ['plan', 'build', 'test'] };
  const fields = { briefId, group: 'production-roundtable', requestId: randomUUID() };
  const unmapped = store.missions.saveScope(project, { ...scope, workspace: remote });
  assert.equal((await send(leadRoute, { ...fields, expectedScopeId: unmapped })).status, 409);
  fields.expectedScopeId = store.missions.saveScope(project, { ...scope, workspace: local });

  async function advance() {
    const worked = await missionWorker.tick();
    await runner.stop();
    clock += 4000;
    return worked;
  }
  const missionInfo = path => store.missions.details(project, path.split('/').at(-1));
  async function handoff(path) {
    for (let step = 0; step < roundtableTeam.length * 2; step++) assert.equal(await advance(), true);
    const lead = missionInfo(path).tasks.at(-1);
    const [id] = Object.values(JSON.parse(lead.proposal_missions));
    assert.ok(id, lead.answer);
    return { path: `${missions}/${id}`, option: `${path}/tasks/${lead.id}/proposal` };
  }
  async function finish(path) {
    for (let step = 0; step < 25; step++) {
      await advance();
      const mission = missionInfo(path);
      if (mission.complete || mission.tasks.some(task => task.run_state === 'failed')) return mission;
      await setTimeout(15);
    }
    assert.fail(JSON.stringify(missionInfo(path).tasks.map(({ run_state, answer, last_error }) => ({ run_state, answer, last_error }))));
  }
  const callsBefore = await readFile(join(remote, 'calls'), 'utf8');
  const remoteRoundtable = await post(leadRoute, fields);
  assert.equal(await post(leadRoute, fields), remoteRoundtable);
  await writeFile(join(remote, 'source.txt'), 'Changed after the production plan');
  const selected = await handoff(remoteRoundtable);
  const staleRecommendation = await finish(selected.path);
  assert.match(staleRecommendation.tasks[0].answer, /inputs changed/u);
  assert.equal(await readFile(join(remote, 'calls'), 'utf8'), callsBefore);
  await writeFile(join(remote, 'source.txt'), 'Checked worker output');
  const originalOption = await post(selected.option, { option: '1' });
  const selectedBuild = JSON.parse(staleRecommendation.tasks[0].input);
  assert.deepEqual(JSON.parse(missionInfo(originalOption).tasks[0].input), selectedBuild);
  assert.equal(selectedBuild.networkBuild.key, projectKey);
  assert.equal(missionInfo(originalOption).state, 'draft');
  await post(originalOption + '/authorize', { mode: 'yolo', reviewed: missionInfo(originalOption).reviewKey });
  const retriedBuild = await finish(originalOption);
  assert.equal(retriedBuild.complete, true);
  assert.match(await (await send(originalOption)).text(), /Use build in a revision/u);
  const revisionForm = await (await send(`${base}?portableResult=${retriedBuild.tasks[0].delivery_id}`)).text();
  assert.match(revisionForm, /<option value="download" selected>/u);
  assert.ok(revisionForm.includes(`<option value="${retriedBuild.tasks[0].delivery_id}" selected>`));
  assert.equal(await readFile(join(remote, 'calls'), 'utf8'), callsBefore + 'build\n');
  if (!desktopStartupPlatform || desktopStartupPlatform === 'macos') return;

  const player = desktopStartupPlatform === 'windows' ? 'relay.exe' : 'relay';
  await writeTestPlayer(root, join(remote, player));
  const desktopProfile = { ...profile, build: [{ tool: 'node', args: ['build.mjs', '{output}', player] }], desktopLauncher: player };
  await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Relay fixture', version: process.version.slice(1),
    inputs: ['source.txt', 'build.mjs', player], profiles: { [desktopStartupPlatform]: desktopProfile } }));
  const startupFields = { ...fields, requestId: randomUUID(), startupLog: marker };
  const buildOnlyScope = store.missions.saveScope(project, { ...scope, workspace: local, actions: ['plan', 'build'] });
  assert.equal((await send(leadRoute, { ...startupFields, expectedScopeId: buildOnlyScope })).status, 409);
  startupFields.expectedScopeId = store.missions.saveScope(project, { ...scope, workspace: local });
  reportUnsupportedStartupPlatform = true;
  assert.equal((await send(leadRoute, startupFields)).status, 409);
  reportUnsupportedStartupPlatform = false;
  let desktopRoundtable;
  if (browser) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + base);
    const brief = page.locator(`#brief-${briefId}`);
    await brief.getByText('Production roundtable', { exact: true }).click();
    await brief.getByText('Check the desktop build', { exact: true }).click();
    await brief.getByLabel('Expected desktop startup line').fill(marker);
    await brief.getByRole('button', { name: 'Convene and run the recommendation' }).click();
    await page.waitForURL(url => url.pathname.startsWith(missions + '/'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    desktopRoundtable = new URL(page.url()).pathname;
    await page.close();
  } else desktopRoundtable = await post(leadRoute, startupFields);
  const desktop = await handoff(desktopRoundtable);
  loseReceipt = true;
  assert.equal(await missionWorker.tick(), true);
  const lostDelivery = delivery;
  clock += 32_000;
  const checkedMission = await finish(desktop.path);
  assert.equal(checkedMission.complete, true, JSON.stringify(checkedMission.tasks.map(task => task.answer)));
  const [built, tested] = checkedMission.tasks;
  assert.equal(built.delivery_id, lostDelivery);
  assert.equal(tested.agent_id, workerId);
  const startup = JSON.parse(tested.desktop_startup);
  assert.deepEqual([startup.outcome, startup.buildId, startup.launcher, startup.worker], ['passed', lostDelivery, player, 'peer']);
  const saved = store.projectDetails(project).revisions.find(item => item.id === startup.revisionId);
  assert.equal(saved.buildEvidence.networkBuild.worker, 'peer');
  assert.equal(saved.desktopStartupChecks[0].buildId, lostDelivery);
  assert.equal(await readFile(join(remote, 'calls'), 'utf8'), callsBefore + 'build\nbuild\n');
  const privatePackage = await send(`${base}/revisions/${saved.id}/package`);
  assert.equal(privatePackage.status, 200);
  const bytes = Buffer.from(await privatePackage.arrayBuffer());
  assert.ok(bytes.includes(Buffer.from('build/' + player)));
  assert.equal((await send(`${base}/revisions/${saved.id}/publish`, {})).status, 409);
  assert.equal(store.catalog()[0].id, release.id);

  const substituted = await post(desktop.option, { option: '1' });
  await post(substituted + '/authorize', { mode: 'yolo', reviewed: missionInfo(substituted).reviewKey });
  swapLauncher = true;
  const rejected = await finish(substituted);
  swapLauncher = false;
  assert.match(rejected.tasks[0].answer, /launcher differs from its approved build plan/u);
  assert.equal(rejected.tasks[1].run_state, null);
  assert.equal(store.catalog()[0].id, release.id);
  const failureRoundtable = await post(leadRoute, { ...startupFields, requestId: randomUUID(), startupLog: marker + ' missing' });
  const failure = await handoff(failureRoundtable);
  const startupFailure = await finish(failure.path);
  assert.equal(startupFailure.complete, true);
  const failedReport = JSON.parse(startupFailure.tasks[1].desktop_startup);
  assert.deepEqual([failedReport.outcome, failedReport.worker], ['failed', 'peer']);
  const issue = store.workbench.details(project, startupFailure.tasks[1].desktop_finding_id);
  assert.equal(issue.desktopBaseline.revisionId, failedReport.revisionId);
  assert.equal(store.catalog()[0].id, release.id);
});

test('a mapped portable worker tests the reviewed source before delivering its package', { timeout: 60_000 }, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-test-')));
  const local = join(root, 'studio-project');
  const remote = join(root, 'worker-project');
  const directory = join(root, 'studio');
  const externalOrigin = process.env.GAMEBRAIN_TEST_PIPELINE_WORKER_ORIGIN;
  const keyFile = externalOrigin ? process.env.GAMEBRAIN_TEST_PIPELINE_WORKER_KEY_FILE : join(root, 'worker.key');
  const key = 'gamebrain-mapped-pipeline-test-fixture-key';
  const projectKey = 'portable-relay-test';
  await Promise.all([local, remote, directory].map(path => mkdir(path)));
  const source = join(remote, 'relay.txt');
  const ready = 'Reviewed relay source';
  let worker;
  if (!externalOrigin) {
    await writeFile(keyFile, key + '\n', { mode: 0o600 });
    await writeFile(source, ready);
    await writeFile(join(remote, 'test.mjs'), `import { appendFile, readFile } from 'node:fs/promises';
      await appendFile('calls', 'test\\n');
      console.log((await readFile('relay.txt', 'utf8')).trim() === 'Reviewed relay source' ? 'Relay test passed' : 'Relay test failed');`);
    await writeFile(join(remote, 'build.mjs'), `import { appendFile, copyFile } from 'node:fs/promises';
      import { join } from 'node:path';
      await appendFile('calls', 'build\\n');
      await copyFile('relay.txt', join(process.argv[2], 'relay.dat'));`);
    const profile = { probe: { tool: 'node', args: ['--version'], line: process.version },
      test: [{ tool: 'node', args: ['test.mjs'], line: 'Relay test passed' }],
      build: [{ tool: 'node', args: ['build.mjs', '{output}'] }] };
    await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Portable Relay', version: process.versions.node,
      inputs: ['relay.txt', 'test.mjs', 'build.mjs'], profiles: { windows: profile, linux: profile, macos: profile } }));
    worker = await startBuildWorker({ directory: join(root, 'worker'), projects: new Map([[projectKey, { directory: remote, pipeline: 'portable' }]]),
      accessKey: key, tools: new Map([['node', process.execPath]]) });
  }
  const store = openStudio(join(directory, 'studio.sqlite'), { stateDirectory: directory });
  const origin = externalOrigin ?? 'http://127.0.0.1:' + worker.port;
  const workers = readBuildWorkers(JSON.stringify({ testhost: { url: origin, keyFile, workspaces: { [local]: projectKey } } }));
  let at = Date.now();
  let tamper = false;
  let downloaded = 0;
  const deliveries = [];
  const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs, outputRoot: join(directory, 'portable-packages'),
    clock: () => at, async request(url, options) {
      const response = await fetch(url, options);
      if (options.method === 'POST' && url.includes('/v1/builds/')) deliveries.push(JSON.parse(options.body).action ?? 'build');
      if (url.includes('/files/') && response.ok) downloaded++;
      if (tamper && options.method === 'GET' && /\/v1\/builds\/[a-f0-9]{64}$/u.test(url) && response.ok) {
        const report = await response.json();
        if (report.evidence?.action === 'test') report.evidence.checks[0].line = 'A different assertion';
        return Response.json(report);
      }
      return response;
    } });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild });
  const missionWorker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const accessKey = 'gamebrain-mapped-test-studio-fixture';
  const server = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await missionWorker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  await once(server, 'listening');
  const studio = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  function send(path, fields) {
    return fetch(studio + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Cookie: cookie, Origin: studio, Connection: 'close' } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Portable Relay', media: 'game', creator: 'Fixture', description: 'Verify before packaging.' });
  const base = `/studio/projects/${project}`;
  const index = base + '/missions';
  const route = index + '/network-build';
  const agentId = 'gamebrain-worker-testhost';
  const scope = { workspace: local, mode: 'mission', agentIds: [agentId], actions: ['test', 'build'] };
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const phases = { worker: agentId, plan: 'test-build' };
  store.missions.saveScope(project, { ...scope, actions: ['build'] });
  assert.equal((await send(route, phases)).status, 409);
  store.missions.saveScope(project, scope);
  const authorize = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
  async function until(predicate) {
    for (let count = 0; count < 160; count++) {
      if (predicate()) return;
      await missionWorker.tick();
      await runner.stop();
      at += 4000;
      await setTimeout(20);
    }
    assert.fail('The mapped pipeline did not reach the expected state.');
  }

  if (worker) {
    await writeFile(source, 'Wrong relay data');
    const failed = await post(route, phases);
    await authorize(failed);
    await until(() => details(failed).tasks[0].run_state === 'failed');
    assert.match(details(failed).tasks[0].answer, /Expected a line.*Relay test passed/u);
    assert.equal(details(failed).tasks[1].delivery_id, null);
    assert.deepEqual(deliveries, ['test']);
    assert.equal(downloaded, 0);
    assert.equal(store.networkBuildJobs.status(details(failed).tasks[0].delivery_id, at).status, 'failed');

    await writeFile(source, ready);
    const altered = await post(route, phases);
    tamper = true;
    await authorize(altered);
    await until(() => details(altered).tasks[0].run_state === 'failed');
    tamper = false;
    assert.match(details(altered).tasks[0].answer, /test receipt differs/u);
    assert.equal(details(altered).tasks[1].delivery_id, null);
    assert.equal(downloaded, 0);
  }

  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let combined;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: studio }]);
    await page.goto(studio + index);
    await page.getByLabel('Worker pipeline actions').selectOption('test-build');
    await page.getByRole('button', { name: 'Draft mapped pipeline' }).tap();
    await page.waitForURL('**/missions/*');
    combined = new URL(page.url()).pathname;
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await browser.close();
    browser = undefined;
  } else combined = await post(route, phases);
  const state = details(combined);
  const [testStep, buildStep] = state.tasks;
  assert.deepEqual(state.tasks.map(task => task.action), ['test', 'build']);
  const plan = JSON.parse(testStep.input);
  assert.deepEqual(plan, JSON.parse(buildStep.input));
  assert.equal((await send(`${combined}/tasks/${testStep.id}/remove`, {})).status, 409);
  await authorize(combined);
  const previous = deliveries.length;
  await until(() => details(combined).tasks[0].run_state === 'completed');
  if (worker) {
    assert.equal(downloaded, 0);
    const stale = details(combined);
    await writeFile(source, 'Changed after the passing test');
    await until(() => details(combined).tasks[1].run_state === 'failed');
    assert.match(details(combined).tasks[1].answer, /inputs changed/u);
    assert.equal(await readFile(join(remote, 'calls'), 'utf8'), 'test\ntest\ntest\n');
    assert.equal(stale.tasks[0].run_state, 'completed');
    await writeFile(source, ready);
    combined = await post(route, phases);
    await authorize(combined);
  }
  await until(() => details(combined).complete);
  assert.deepEqual(deliveries.slice(previous), worker ? ['test', 'build', 'test', 'build'] : ['test', 'build']);
  const completed = details(combined);
  const [testResult, buildResult] = completed.tasks.map(task => store.portableEngines.get(project, task.delivery_id));
  assert.equal(testResult.evidence.networkBuild.worker, 'testhost');
  assert.equal(testResult.evidence.checks[0].line, 'Relay test passed');
  assert.deepEqual(testResult.evidence.inputs, buildResult.evidence.inputs);
  assert.deepEqual(testResult.evidence.artifacts, []);
  assert.equal(downloaded, 1);
  assert.equal(await readFile(join(buildResult.output_directory, 'relay.dat'), 'utf8'), ready);
  assert.deepEqual(store.catalog(), []);
  if (externalOrigin) assert.equal(testResult.evidence.platform, 'linux');

  await post(base + '/revisions', { label: 'Tested worker build', destination: 'download', hostedPackage: 'yes',
    notes: 'The mapped worker tested the same source before building.', portableResultId: buildResult.id });
  const [revision] = store.projectDetails(project).revisions;
  const target = base + '/revisions/' + revision.id;
  assert.equal((await send(target + '/publish', {})).status, 409);
  await post(target + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Verified the exact worker package.' });
  await post(target + '/publish', {});
  const [release] = store.catalog();
  const hosted = await fetch(`${studio}/releases/${release.id}/download`);
  assert.equal(hosted.status, 200);
  assert.ok(Buffer.from(await hosted.arrayBuffer()).includes(Buffer.from('build/relay.dat')));

  store.missions.saveScope(project, { ...scope, actions: ['test'] });
  assert.equal((await send(route, phases)).status, 409);
  const testing = await post(route, { worker: agentId, plan: 'test' });
  await authorize(testing);
  await until(() => details(testing).complete);
  assert.deepEqual(details(testing).tasks.map(task => task.action), ['test']);
  assert.equal(downloaded, 1);
});

test('a worker browser export resumes transfer and runs its saved playtest in Studio', { timeout: 90_000 }, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-web-')));
  const local = join(root, 'studio-project');
  const remote = join(root, 'worker-project');
  const state = join(root, 'studio');
  const projectKey = 'portable-web-proof';
  const externalOrigin = process.env.GAMEBRAIN_TEST_WEB_WORKER_ORIGIN;
  const keyFile = externalOrigin ? process.env.GAMEBRAIN_TEST_WEB_WORKER_KEY_FILE : join(root, 'worker.key');
  const key = 'gamebrain-portable-web-worker-fixture-key';
  await Promise.all([local, remote, state].map(path => mkdir(path)));
  let worker;
  const options = { directory: join(root, 'worker-state'), projects: new Map([[projectKey, { directory: remote, pipeline: 'portable' }]]),
    accessKey: key, tools: new Map([['node', process.execPath]]) };
  if (!externalOrigin) {
    await writeFile(keyFile, key + '\n', { mode: 0o600 });
    await writeFile(join(remote, 'index.html'), `<!DOCTYPE html><title>Signal Room</title><button id="pulse">Send pulse</button>
      <output id="status">Waiting</output><script type="module" src="./relay.js"></script>`);
    await writeFile(join(remote, 'relay.js'), `document.getElementById('pulse').onclick = () =>
      document.getElementById('status').textContent = 'Remote signal restored.';`);
    await writeFile(join(remote, 'build.mjs'), `import { appendFile, copyFile } from 'node:fs/promises';
      import { join } from 'node:path';
      await appendFile('calls', 'build\\n');
      for (const file of ['index.html', 'relay.js']) await copyFile(file, join(process.argv[2], file));`);
    const profile = { webExport: true, probe: { tool: 'node', args: ['--version'], line: process.version },
      build: [{ tool: 'node', args: ['build.mjs', '{output}'] }] };
    await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Signal Room Exporter', version: process.versions.node,
      inputs: ['index.html', 'relay.js', 'build.mjs'], profiles: { windows: profile, linux: profile, macos: profile } }));
    worker = await startBuildWorker(options);
  }
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const webBuilds = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
  const workbenchFiles = createWorkbenchFiles(join(state, 'workbench'));
  const origin = externalOrigin || 'http://127.0.0.1:' + worker.port;
  const registry = readBuildWorkers(JSON.stringify({ web: { url: origin, keyFile, workspaces: { [local]: projectKey } } }));
  let at = Date.now();
  let drop = true;
  let dropped = false;
  let corrupt = false;
  let draftRequests = 0;
  const queued = [];
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs, webBuilds, outputRoot: join(state, 'portable-packages'),
    clock: () => at, async request(url, settings) {
      if (url.endsWith('/v1/drafts')) draftRequests++;
      const response = await fetch(url, settings);
      if (settings.method === 'POST' && url.includes('/v1/builds/') && response.ok) queued.push(url);
      if (response.ok && url.endsWith('/files/1')) {
        if (drop) {
          drop = false;
          dropped = true;
          await response.body.cancel();
          throw new Error('Interrupted after receiving the first browser file.');
        }
        if (corrupt) {
          corrupt = false;
          const changed = new Uint8Array(await response.arrayBuffer());
          changed[0] ^= 1;
          return new Response(changed);
        }
      }
      return response;
    } });
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const browserQa = chrome && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable: chrome,
    getRevision: store.revisionWebBuild, getCandidate: store.browserBuildJobs.candidate });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: 'ollama', model: 'fixture-network-web', async installedDigest() { return 'd'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      let content = 'Review the browser playtest after the remote build.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        assert.deepEqual(packet.assignments.map(({ agentId, actions }) => [agentId, actions]), [['gamebrain-worker-web', ['build']]]);
        assert.equal(request.format.properties.options.items.properties.tasks.maxItems, 1);
        assert.doesNotMatch(JSON.stringify(packet), /portable-web-proof|fingerprint|worker-project/u);
        const option = (title, goal) => ({ title, goal, tradeoff: 'Check the retained revision.', tasks: [
          { assignment: 1, action: 'build', instructions: 'Export the mapped workspace for the saved playtest.' }
        ] });
        content = JSON.stringify({ recommendation: 1, rationale: 'Confirm the signal first.', options: [
          option('Check the signal', 'Run the saved pulse check.'), option('Review the control', 'Review the interaction on the phone profile.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild, localText, browserQa });
  const missionWorker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const accessKey = 'network-web-studio-fixture-key';
  const server = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  await once(server, 'listening');
  const studio = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  function send(path, fields, authenticated = true) {
    return fetch(studio + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: studio, Cookie: authenticated ? cookie : '' } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Signal Room', creator: 'Fixture', media: 'game', description: 'Restore the remote signal.' });
  const base = `/studio/projects/${project}`;
  const workerId = 'gamebrain-worker-web';
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const scope = { workspace: local, mode: 'mission', agentIds: [workerId], actions: ['build'] };
  store.missions.saveScope(project, scope);
  async function draft() {
    const path = await post(base + '/missions/network-build', { worker: workerId });
    assert.match(await (await send(path)).text(), /Browser export · Build host/u);
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    return path;
  }
  async function tick() {
    await missionWorker.tick();
    await runner.stop();
    at += 4000;
    await setTimeout(15);
  }
  async function until(check) {
    for (let turn = 0; turn < 100; turn++) {
      if (check()) return;
      await tick();
    }
    assert.fail('The worker mission did not reach the expected state.');
  }
  const manual = await draft();
  await until(() => dropped);
  assert.deepEqual(await readdir(join(state, 'web-builds')), []);
  if (worker) {
    const port = worker.port;
    await worker.close();
    worker = await startBuildWorker({ ...options, port });
  }
  await until(() => details(manual).complete);
  assert.equal(queued.length, 1);
  if (worker) assert.equal(await readFile(join(remote, 'calls'), 'utf8'), 'build\n');
  const completed = details(manual).tasks[0];
  const saved = store.browserBuildJobs.get(project, completed.delivery_id);
  assert.deepEqual(saved.build.files.map(file => file.path), ['index.html', 'relay.js']);
  assert.equal(saved.build.provenance.networkBuild.worker, 'web');
  if (externalOrigin) assert.equal(saved.build.provenance.platform, 'linux');
  assert.equal(store.portableEngines.list(project).length, 0);
  assert.match(await (await send(manual)).text(), /\?browserBuild=.*Use build in a revision/u);

  const damaged = await draft();
  corrupt = true;
  await until(() => details(damaged).tasks[0].run_state === 'failed');
  assert.match(details(damaged).tasks[0].answer, /does not match its reviewed size or SHA-256/u);
  assert.deepEqual(await readdir(join(state, 'web-builds')), [saved.build.id]);
  assert.deepEqual(store.catalog(), []);
  if (!browserQa) return;

  const briefId = randomUUID();
  await post(base + '/conversation', { id: briefId, brief: 'Build on the mapped worker and check the browser controls.' });
  const roundtableScope = store.missions.saveScope(project, { ...scope, mode: 'yolo', actions: ['build', 'plan', 'test'],
    agentIds: [workerId, browserQaSpecialist.id, ...roundtableTeam.map(role => role.id)] });
  assert.match(await (await send(base)).text(), /Playtest the browser build/u);
  const roundtable = await post(base + '/missions/lead-review', { group: 'production-roundtable', expectedScopeId: roundtableScope,
    requestId: randomUUID(), briefId, profile: 'phone', plan: 'tap #pulse\nexpect text #status | Remote signal restored.' });
  await until(() => details(roundtable).complete);
  const lead = details(roundtable).tasks.at(-1);
  const production = `${base}/missions/${JSON.parse(lead.proposal_missions)[0]}`;
  await until(() => details(production).complete);
  const report = store.browserQaJobs.get(project, details(production).tasks[1].delivery_id);
  assert.deepEqual([report.outcome, report.passed, report.profile], ['passed', 2, 'phone']);
  const { build } = store.revisionWebBuild(project, report.revisionId);
  assert.equal(build.provenance.networkBuild.worker, 'web');
  assert.equal(report.manifestSha256, webBuildFingerprint(build));
  const revision = `${base}/revisions/${report.revisionId}`;
  assert.equal((await send(revision + '/publish', {})).status, 409);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The worker export restored the signal in Chrome.' });
  await post(revision + '/publish', {});
  const [released] = store.catalog();
  const publicBytes = Buffer.from(await (await send(`/play-assets/${released.id}/index.html`, undefined, false)).arrayBuffer());
  assert.equal(createHash('sha256').update(publicBytes).digest('hex'), build.files[0].sha256);

  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  async function playRelease(id, expected) {
    await page.goto(`${studio}/releases/${id}/play`);
    const player = page.frameLocator('iframe');
    // A fresh release can paint before Chromium routes touch into the sandbox.
    // Use the playtest runner's readiness check and commit exactly one move.
    await readyForTouch(page);
    const outcome = player.getByText(expected, { exact: true });
    assert.equal(await outcome.isVisible(), false);
    await player.getByRole('button', { name: 'Send pulse' }).tap();
    await outcome.waitFor();
  }
  await playRelease(released.id, 'Remote signal restored.');
  if (!worker) return;

  const failingRoundtable = await post(base + '/missions/lead-review', { group: 'production-roundtable', expectedScopeId: roundtableScope,
    requestId: randomUUID(), briefId, profile: 'phone', plan: 'tap #pulse\nexpect text #status | Signal restored on channel two.' });
  await until(() => details(failingRoundtable).complete);
  const failingMission = `${base}/missions/${JSON.parse(details(failingRoundtable).tasks.at(-1).proposal_missions)[0]}`;
  await until(() => details(failingMission).complete);
  const original = store.browserQaJobs.get(project, details(failingMission).tasks[1].delivery_id);
  assert.equal(original.outcome, 'failed');
  assert.ok(original.finding_id);
  const finding = `${base}/workbench/${original.finding_id}`;
  const action = finding + '/browser-rebuild';
  const rebuildScope = store.missions.saveScope(project, { ...scope, agentIds: [workerId, browserQaSpecialist.id], actions: ['build', 'test'] });
  const fields = { scopeId: rebuildScope, requestId: randomUUID() };
  assert.match(await (await send(finding)).text(), /Draft rebuild and retest/u);
  const priorDrafts = draftRequests;
  await assert.rejects(networkBuild.draft(workerId, local, { agentId: workerId, key: 'different-checkout', origin }),
    /workspace mapping changed/u);
  assert.equal(draftRequests, priorDrafts);
  assert.equal((await send(action, { ...fields, scopeId: roundtableScope })).status, 409);
  const stale = await post(action, fields);
  assert.equal(details(stale).state, 'draft');
  const script = join(remote, 'relay.js');
  await writeFile(script, (await readFile(script, 'utf8')).replace('Remote signal restored.', 'Signal restored on channel two.'));
  assert.equal(await post(action, fields), stale);
  assert.equal(draftRequests, priorDrafts + 1);
  await post(stale + '/authorize', { mode: 'mission', reviewed: details(stale).reviewKey });
  await until(() => details(stale).tasks[0].run_state === 'failed');
  assert.match(details(stale).tasks[0].answer, /changed|differs/u);
  assert.equal(details(stale).tasks[1].delivery_id, null);
  assert.equal(store.workbench.details(project, original.finding_id).retests.length, 0);

  const rebuild = await post(action, { ...fields, requestId: randomUUID() });
  const prepared = details(rebuild);
  assert.equal(prepared.state, 'draft');
  assert.deepEqual(prepared.tasks.map(task => [task.agent_id, task.action]), [[workerId, 'build'], [browserQaSpecialist.id, 'test']]);
  const plan = JSON.parse(prepared.tasks[1].input).browserQa;
  assert.deepEqual([plan.baselineReport, plan.baselineRevision, plan.profile, plan.steps],
    [original.id, original.revisionId, original.profile, original.steps]);
  await post(rebuild + '/authorize', { mode: 'mission', reviewed: prepared.reviewKey });
  await until(() => details(rebuild).complete);
  const result = store.browserQaJobs.get(project, details(rebuild).tasks[1].delivery_id);
  assert.deepEqual([result.outcome, result.passed, result.finding_id], ['passed', 2, original.finding_id]);
  const rebuilt = store.revisionWebBuild(project, result.revisionId).build;
  assert.equal(result.manifestSha256, webBuildFingerprint(rebuilt));
  assert.equal(rebuilt.provenance.networkBuild.worker, 'web');
  assert.notEqual(rebuilt.provenance.sourceSha256, build.provenance.sourceSha256);
  assert.equal(store.workbench.details(project, original.finding_id).retests[0].report_id, result.id);
  assert.equal(store.browserQaJobs.get(project, original.id).outcome, 'failed');
  assert.equal(store.browserBuildJobs.list(project).length, 1);
  assert.deepEqual(store.catalog().map(release => release.id), [released.id]);
  const updatedRevision = `${base}/revisions/${result.revisionId}`;
  assert.equal((await send(updatedRevision + '/publish', {})).status, 409);
  await post(updatedRevision + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The same phone playtest passed on channel two.' });
  await post(updatedRevision + '/publish', {});
  const updated = store.catalog().find(release => release.id !== released.id);
  assert.ok(updated);
  await playRelease(updated.id, 'Signal restored on channel two.');
});
