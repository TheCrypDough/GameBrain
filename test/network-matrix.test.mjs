import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildDigest, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a mapped release candidate tests every target against shared source before packaging', { timeout: 60_000 }, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-matrix-')));
  const workspace = join(root, 'studio-project');
  const stateDirectory = join(root, 'studio');
  const store = openStudio(':memory:', { stateDirectory });
  const fixture = fileURLToPath(new URL('../fixtures/portable/relay/', import.meta.url));
  const key = 'gamebrain-network-matrix-fixture-worker-key';
  const keyFile = join(root, 'worker.key');
  const accessKey = 'gamebrain-network-matrix-fixture-studio-key';
  const projectKey = 'portable-relay';
  const externalOrigin = process.env.GAMEBRAIN_TEST_MATRIX_WORKER_ORIGIN;
  const localPlatform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[process.platform];
  const secondPlatform = localPlatform === 'linux' ? 'windows' : 'linux';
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
  await mkdir(workspace);
  await writeFile(keyFile, key + '\n', { mode: 0o600 });
  async function startWorker(name) {
    const project = join(root, name);
    await cp(fixture, project, { recursive: true });
    const worker = await startBuildWorker({ directory: join(root, name + '-state'), accessKey: key,
      projects: new Map([[projectKey, { directory: project, pipeline: 'portable' }]]), tools: new Map([['node', process.execPath]]) });
    workers.push(worker);
    return { origin: 'http://127.0.0.1:' + worker.port, project };
  }
  const first = await startWorker('first');
  const second = externalOrigin ? { origin: externalOrigin } : await startWorker('second');
  const localConfig = { keyFile, workspaces: { [workspace]: projectKey } };
  const registry = readBuildWorkers(JSON.stringify({ first: { ...localConfig, url: first.origin },
    second: { ...localConfig, url: second.origin, ...(externalOrigin && { keyFile: process.env.GAMEBRAIN_TEST_MATRIX_WORKER_KEY_FILE }) } }));
  let simulateDistinctPlatform = false;
  let at = Date.now();
  const originalFingerprints = new Map();
  const dispatched = [];
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs,
    outputRoot: join(stateDirectory, 'portable-packages'), clock: () => at, async request(url, options) {
      const isSecond = new URL(url).origin === second.origin;
      const adapt = !externalOrigin && isSecond && simulateDistinctPlatform;
      const deliveryUrl = /\/v1\/builds\/[a-f0-9]{64}$/u.test(url);
      if (options.method === 'POST' && deliveryUrl) {
        const payload = JSON.parse(options.body);
        dispatched.push([isSecond ? 'second' : 'first', payload.action]);
        if (adapt) {
          assert.ok(originalFingerprints.has(payload.fingerprint));
          options = { ...options, body: JSON.stringify({ ...payload, fingerprint: originalFingerprints.get(payload.fingerprint) }) };
        }
      }
      const response = await fetch(url, options);
      if (!adapt || !response.ok) return response;
      if (url.endsWith('/v1/drafts')) {
        const { plan, fingerprint } = await response.json();
        plan.platform = secondPlatform;
        const adaptedFingerprint = buildDigest(plan);
        originalFingerprints.set(adaptedFingerprint, fingerprint);
        return Response.json({ plan, fingerprint: adaptedFingerprint });
      }
      if (options.method === 'GET' && deliveryUrl) {
        const result = await response.json();
        if (result.evidence) result.evidence.platform = secondPlatform;
        return Response.json(result);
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
  const project = store.createProject({ title: 'Portable Relay', media: 'game', creator: 'Fixture', description: 'A multi-platform release candidate.' });
  const base = `/studio/projects/${project}`;
  const index = base + '/missions';
  const route = index + '/network-matrix';
  const scope = { workspace, mode: 'mission', agentIds: ['gamebrain-worker-first', 'gamebrain-worker-second'], actions: ['test', 'build'] };
  const scopeId = store.missions.saveScope(project, scope);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const fields = () => ({ scopeId, requestId: randomUUID(), ...Object.fromEntries(scope.agentIds.map(id => ['target-' + id, 'yes'])) });
  const authorize = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
  async function until(predicate) {
    for (let turn = 0; turn < 160; turn++) {
      if (predicate()) return;
      await missionWorker.tick();
      await runner.stop();
      at += 4000;
      await setTimeout(20);
    }
    assert.fail('The mapped release candidate did not reach the expected state.');
  }

  assert.equal((await send(route, { ...fields(), scopeId: randomUUID() })).status, 409);
  if (!externalOrigin) {
    const duplicate = await send(route, fields());
    assert.equal(duplicate.status, 409);
    assert.match(await duplicate.text(), /different package platforms/u);
    simulateDistinctPlatform = true;
    const relay = join(second.project, 'relay.txt');
    const source = await readFile(relay);
    await writeFile(relay, 'A different checkout.');
    const mismatch = await send(route, fields());
    assert.equal(mismatch.status, 409);
    assert.match(await mismatch.text(), /same declared source files/u);
    await writeFile(relay, source);
    assert.deepEqual(store.missions.list(project), []);
    assert.deepEqual(dispatched, []);

    const pipeline = join(second.project, 'gamebrain-pipeline.json');
    const original = await readFile(pipeline, 'utf8');
    const wrong = JSON.parse(original);
    wrong.profiles[localPlatform].test[0].line = 'The second target failed';
    await writeFile(pipeline, JSON.stringify(wrong));
    const failed = await post(route, fields());
    await authorize(failed);
    await until(() => details(failed).tasks[1].run_state === 'failed');
    assert.deepEqual(dispatched, [['first', 'test'], ['second', 'test']]);
    assert.equal(details(failed).tasks[2].delivery_id, null);
    assert.deepEqual(store.portableEngines.list(project), []);
    await writeFile(pipeline, original);
  }

  let request = fields();
  let candidate;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + index);
    const form = page.locator('form[action$="/network-matrix"]');
    request = { ...request, requestId: await form.locator('[name="requestId"]').inputValue() };
    await form.getByRole('checkbox', { name: 'first', exact: true }).check();
    await form.getByRole('checkbox', { name: 'second', exact: true }).check();
    await form.getByRole('button', { name: 'Draft release candidate' }).tap();
    await page.waitForURL('**/missions/*');
    candidate = new URL(page.url()).pathname;
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await browser.close();
    browser = undefined;
  } else candidate = await post(route, request);
  assert.equal(await post(route, request), candidate);
  const draft = details(candidate);
  assert.deepEqual(draft.tasks.map(task => task.action), ['test', 'test', 'build', 'build']);
  const inputs = draft.tasks.map(task => JSON.parse(task.input).portable.inputs);
  assert.equal(new Set(inputs.map(input => input.contentSha256)).size, 1);
  assert.match(inputs[0].contentSha256, /^[a-f0-9]{64}$/u);
  if (externalOrigin && process.platform === 'win32') assert.notEqual(inputs[0].sha256, inputs[1].sha256);
  const cutoff = dispatched.length;
  await authorize(candidate);
  await until(() => details(candidate).complete);
  assert.deepEqual(dispatched.slice(cutoff), [['first', 'test'], ['second', 'test'], ['first', 'build'], ['second', 'build']]);
  assert.deepEqual(store.catalog(), []);

  const releases = [];
  for (const task of details(candidate).tasks.slice(2)) {
    const run = store.portableEngines.get(project, task.delivery_id);
    const { platform } = run.evidence;
    assert.equal(run.evidence.inputs.contentSha256, inputs[0].contentSha256);
    assert.equal((await readFile(join(run.output_directory, 'relay.dat'), 'utf8')).trim(), 'Shared relay source');
    await post(base + '/revisions', { label: 'Relay ' + platform, destination: 'download', hostedPackage: 'yes',
      notes: 'Reviewed the shared source candidate.', portableResultId: run.id });
    const [revision] = store.projectDetails(project).revisions;
    const path = base + '/revisions/' + revision.id;
    await post(path + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Checked this worker package.' });
    releases.push({ id: revision.id, path, platform });
  }
  const [primary, alternate] = releases;
  await post(primary.path + '/publish', { packageSelection: 'yes', expectedReleaseId: '', ['package-' + alternate.id]: 'yes' });
  const [publicRelease] = store.catalog();
  const [download] = store.releaseDownloads(publicRelease.id);
  assert.equal(download.platform, alternate.platform);
  for (const id of [publicRelease.id, download.id]) {
    const response = await fetch(origin + '/releases/' + id + '/download');
    assert.equal(response.status, 200);
    assert.ok(Buffer.from(await response.arrayBuffer()).includes(Buffer.from('build/relay.dat')));
  }
});
