import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { readBuildProjects, readBuildWorkers, createBuildClient } from '../src/build-network.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const workerOrigin = process.env.GAMEBRAIN_TEST_GODOT_WORKER_ORIGIN;
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
const workspaceKey = 'weather-signal';
const preset = 'Browser QA';

test('Godot Web worker registration accepts an optional single-line preset', () => {
  const entry = { directory: tmpdir(), pipeline: 'godot-web' };
  const parse = options => readBuildProjects(JSON.stringify({ [workspaceKey]: { ...entry, ...options } }));
  assert.deepEqual(parse().get(workspaceKey), entry);
  assert.equal(parse({ preset }).get(workspaceKey).preset, preset);
  for (const invalid of [[], '', 'Web\nOther', 'x'.repeat(101)]) assert.throws(() => parse({ preset: invalid }), /preset name/u);
});

test('a mapped native Godot worker builds a private browser revision and Studio tests and publishes it', {
  skip: !workerOrigin && 'Configure a Godot Web build worker with Weather Signal and the Browser QA preset.',
  timeout: 150_000
}, async t => {
  assert.ok(chromiumPath, 'Set GAMEBRAIN_TEST_CHROMIUM for the mapped Godot release test.');
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-godot-')));
  const workspace = join(root, 'studio-project');
  await mkdir(workspace);
  const registry = readBuildWorkers(JSON.stringify({ godot: { url: workerOrigin, keyFile: process.env.GAMEBRAIN_TEST_GODOT_WORKER_KEY_FILE,
    workspaces: { [workspace]: workspaceKey } } }));
  const workerId = 'gamebrain-worker-godot';
  const client = createBuildClient(registry.get(workerId));
  await assert.rejects(client.draft(workspaceKey, ['test']), /Remote Test requires/u);
  const store = openStudio(join(root, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  let clock = Date.now();
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs, webBuilds,
    outputRoot: join(root, 'packages'), clock: () => clock });
  const browserQa = createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable: chromiumPath,
    getRevision: store.revisionWebBuild });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild, browserQa });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const key = 'mapped-godot-test-studio';
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const project = store.createProject({ title: 'Weather Signal', creator: 'Fixture', media: 'game', description: 'Restore the signal.' });
  const base = '/studio/projects/' + project;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [workerId, browserQaSpecialist.id], actions: ['build', 'test'] });
  let cookie = '';
  const send = (path, fields, signedIn = true) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: signedIn ? cookie : '' }, body: fields && new URLSearchParams(fields) });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  await page.goto(origin + base + '/missions');
  await page.getByRole('button', { name: /Draft mapped pipeline|Draft network build/u }).click();
  await page.waitForURL('**/missions/*');
  const mission = new URL(page.url()).pathname;
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const plan = JSON.parse(details(mission).tasks[0].input).portable;
  assert.equal(plan.godotWeb.preset, preset);
  assert.equal(plan.webExport, true);
  assert.equal(plan.platform, 'linux');
  assert.equal(await worker.tick(), false);
  await page.getByText('Review pipeline commands and inputs', { exact: true }).click();
  await page.getByText('Godot Web preset ' + preset).waitFor();

  async function run(path) {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const start = Date.now();
    while (Date.now() - start < 70_000) {
      await worker.tick();
      await runner.stop();
      clock += 4000;
      const [task] = details(path).tasks;
      if (task.run_state === 'completed' || task.run_state === 'failed') {
        assert.equal(task.run_state, 'completed', task.answer);
        return task;
      }
      await setTimeout(50);
    }
    assert.fail('The approved mission did not complete.');
  }

  const built = await run(mission);
  const { build } = store.browserBuildJobs.get(project, built.delivery_id);
  assert.equal(build.provenance.networkBuild.worker, 'godot');
  assert.equal(build.provenance.sourceSha256, plan.inputs.sha256);
  assert.equal(build.provenance.godotWeb.smoke, 'res://smoke.gd');
  assert.equal(build.provenance.godotWeb.presetSha256, plan.godotWeb.presetHash);
  await post(base + '/revisions', { label: 'Linux worker Web export', destination: 'browser', browserBuildId: built.delivery_id,
    notes: 'Review the mapped worker export.' });
  const [revision] = store.projectDetails(project).revisions;
  const path = base + '/revisions/' + revision.id;
  assert.equal((await send(path + '/publish', {})).status, 409);
  const keys = ['Tab', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Tab', 'Enter', 'Enter', 'Enter'];
  const steps = ['expect log | Weather Signal station panel ready.', 'click #canvas | 8,8',
    ...keys.map(key => 'press #canvas | ' + key), 'expect log | Signal restored.'].join('\n');
  const tested = await run(await post(base + '/workbench/browser-qa', { revisionId: revision.id, profile: 'phone', plan: steps }));
  const report = store.browserQaJobs.get(project, tested.delivery_id);
  assert.equal(report.outcome, 'passed', JSON.stringify(report.firstFailed ?? report.errors));
  assert.equal(report.passed, 12);
  assert.equal(report.manifestSha256, webBuildFingerprint(build));
  await post(path + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The mapped export restored the signal.' });
  await post(path + '/publish', {});
  const [release] = store.catalog();
  for (const { path, sha256 } of build.files) {
    const response = await send('/play-assets/' + release.id + '/' + path, undefined, false);
    assert.equal(response.status, 200, path);
    assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'), sha256, path);
  }
  const visitor = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ready = visitor.waitForEvent('console', message => message.text() === 'Weather Signal station panel ready.');
  await visitor.goto(origin + '/releases/' + release.id + '/play');
  await ready;
  const canvas = visitor.frameLocator('iframe').locator('#canvas');
  await canvas.tap({ position: { x: 8, y: 8 } });
  const restored = visitor.waitForEvent('console', message => message.text() === 'Signal restored.');
  for (const key of keys) await canvas.press(key);
  await restored;
});
