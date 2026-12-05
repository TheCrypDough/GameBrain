import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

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
    import { appendFile, readFile, writeFile } from 'node:fs/promises';
    import { join } from 'node:path';
    assert.equal(process.env.GAMEBRAIN_BUILD_WORKER_KEY_FILE, undefined);
    await appendFile('calls', 'build\\n');
    await writeFile(join(process.argv[2], 'relay.dat'), await readFile('source.txt'));
  `);
  const profile = { probe: { tool: 'node', args: ['--version'], line: process.version },
    build: [{ tool: 'node', args: ['build.mjs', '{output}'] }] };
  await writeFile(join(remote, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Relay fixture', version: process.version.slice(1),
    inputs: ['source.txt', 'build.mjs'], profiles: { windows: profile, linux: profile, macos: profile } }));
  let clock = Date.now();
  const workerOptions = { directory: workerDirectory, projects: new Map([[projectKey, { directory: remote, pipeline: 'portable' }]]),
    accessKey: key, tools, clock: () => clock };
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
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs,
    outputRoot: join(studioDirectory, 'portable-packages'), clock: () => clock, async request(url, options) {
      const response = await fetch(url, options);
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
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild });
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
});
