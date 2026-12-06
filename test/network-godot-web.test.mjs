import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { buildDigest, readBuildProjects, readBuildWorkers, createBuildClient } from '../src/build-network.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { sourceSpecialist } from '../src/source-review.mjs';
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

test('a mapped native Godot worker builds, stages a proposal, and replays the original browser checks', {
  skip: !workerOrigin && 'Configure a Godot Web build worker with Weather Signal and the Browser QA preset.',
  timeout: 150_000
}, async t => {
  assert.ok(chromiumPath, 'Set GAMEBRAIN_TEST_CHROMIUM for the mapped Godot release test.');
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-godot-')));
  const workspace = join(root, 'studio-project');
  await mkdir(workspace);
  const tuning = join(workspace, 'tuning.json');
  await copyFile(new URL('../fixtures/godot/weather-signal/tuning.json', import.meta.url), tuning);
  const originalTuning = await readFile(tuning);
  const registry = readBuildWorkers(JSON.stringify({ godot: { url: workerOrigin, keyFile: process.env.GAMEBRAIN_TEST_GODOT_WORKER_KEY_FILE,
    workspaces: { [workspace]: workspaceKey } } }));
  const workerId = 'gamebrain-worker-godot';
  const client = createBuildClient(registry.get(workerId));
  await assert.rejects(client.draft(workspaceKey, ['test']), /Remote Test requires/u);
  const store = openStudio(join(root, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  let clock = Date.now();
  const candidateRequests = [];
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs, webBuilds,
    outputRoot: join(root, 'packages'), clock: () => clock,
    request(url, settings) {
      if (settings.method === 'POST' && url.includes('/v1/builds/')) {
        const body = JSON.parse(settings.body);
        if (body.candidate) candidateRequests.push(body);
      }
      return fetch(url, settings);
    } });
  const browserQa = createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable: chromiumPath,
    getRevision: store.revisionWebBuild, getCandidate: store.browserBuildJobs.candidate });
  const repairReviews = [];
  const sourceReview = {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      const [selected] = await readSelected(job.workspace, ['tuning.json'], true);
      const feedback = job.input.sourceReview.repair;
      if (feedback) repairReviews.push(feedback);
      const pulses = feedback && !feedback.tried.length ? 5 : 4;
      return sourceChangeProposal(selected, JSON.stringify({
        before: '"pulses": 3', after: '"pulses": ' + pulses, summary: 'Require ' + pulses + ' pulses to restore the signal.',
        check: 'Replay the four-pulse browser check.'
      }));
    } }),
    async ready() { return true; },
    validate() {},
    async draft(workspace, { paths, question }) {
      const [{ file }] = await readSelected(workspace, [paths], true);
      return { files: [file], question, model: 'fixture-source', digest: 'a'.repeat(64), proposeChange: true };
    }
  };
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild, browserQa, sourceReview });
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
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [workerId, browserQaSpecialist.id, sourceSpecialist.id],
    actions: ['build', 'test', 'plan'] });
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
      clock += 1000;
      const receipt = details(path);
      const stopped = receipt.tasks.find(task => ['failed', 'interrupted', 'cancelled'].includes(task.run_state));
      assert.ok(!stopped, stopped?.answer ?? stopped?.last_error);
      if (receipt.complete) return receipt.tasks.at(-1);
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

  const route = base + '/workbench/browser-qa';
  const fourPulse = ['expect log | Weather Signal tuning: channel 7, 4 pulses.', 'click #canvas | 8,8',
    ...[...keys, 'Enter'].map(key => 'press #canvas | ' + key), 'expect log | Signal restored.'].join('\n');
  const failed = await run(await post(route, { revisionId: revision.id, profile: 'phone', plan: fourPulse }));
  const baseline = store.browserQaJobs.get(project, failed.delivery_id);
  assert.equal(baseline.outcome, 'failed');
  assert.match(baseline.firstFailed.value, /4 pulses/u);
  const finding = await post(route + '/' + baseline.id + '/finding', {});
  const findingId = finding.split('/').at(-1);
  const proposal = await post(base + '/workbench/source-review', { findingId, paths: 'tuning.json',
    question: 'Make the station require four pulses as called for by the original check.', proposeChange: 'yes' });
  const proposed = await run(proposal);
  const replacement = JSON.parse(proposed.source_change);
  const candidateRoute = proposal + '/tasks/' + proposed.id + '/browser-candidate';
  assert.equal((await send(candidateRoute, {}, false)).status, 401);
  await page.goto(origin + proposal);
  await page.getByRole('button', { name: 'Build and retest on Godot worker' }).click();
  await page.waitForURL(url => url.pathname.startsWith(base + '/missions/') && url.pathname !== proposal);
  const candidate = new URL(page.url()).pathname;
  assert.equal(await post(candidateRoute, {}), candidate);
  assert.deepEqual(candidateRequests, []);
  const [assigned] = details(candidate).tasks;
  assert.equal(assigned.agent_id, workerId);
  assert.equal(JSON.parse(assigned.input).browserCandidate.baselineSource, build.provenance.sourceSha256);
  const retested = await run(candidate);
  const result = store.browserQaJobs.get(project, retested.delivery_id);
  assert.deepEqual([result.outcome, result.passed, result.profile, result.finding_id], ['passed', 13, 'phone', findingId]);
  assert.deepEqual(result.steps, baseline.steps);
  assert.equal(candidateRequests.length, 1);
  const [submission] = candidateRequests;
  assert.equal(submission.candidate.change.resultHash, replacement.resultHash);
  const buildId = details(candidate).tasks[0].delivery_id;
  assert.equal((await client.queue(buildId, submission)).status, 'completed');
  const different = { ...submission.candidate, change: { ...submission.candidate.change, after: 'Use another replacement' } };
  await assert.rejects(client.queue(buildId, { ...submission, candidate: different }), /fingerprint/u);
  await assert.rejects(client.queue(buildId, { ...submission, candidate: different, candidateFingerprint: buildDigest(different) }),
    /already belongs to another approved task/u);
  const corrected = base + '/revisions/' + result.revisionId;
  const revised = store.revisionWebBuild(project, result.revisionId).build;
  assert.equal(revised.provenance.baselineSourceSha256, build.provenance.sourceSha256);
  assert.equal(revised.provenance.stagedChange.file.sha256, replacement.resultHash);
  assert.notEqual(revised.provenance.sourceSha256, build.provenance.sourceSha256);
  assert.equal(result.manifestSha256, webBuildFingerprint(revised));
  assert.deepEqual(await readFile(tuning), originalTuning);
  assert.equal((await client.draft(workspaceKey)).plan.inputs.sha256, build.provenance.sourceSha256);
  assert.equal((await send(corrected + '/publish', {})).status, 409);
  await post(corrected + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The original four-pulse check passed.' });
  await post(corrected + '/publish', {});
  const [updatedRelease] = store.catalog();
  assert.equal(updatedRelease.revision_id, result.revisionId);

  await page.goto(origin + finding);
  const repairForm = page.locator('form[action$="/browser-repair"]');
  await page.getByText('Browser repair loop', { exact: true }).click();
  await repairForm.getByLabel('Browser source file').fill('tuning.json');
  await repairForm.getByLabel('Repair objective').fill('Require exactly four pulses to restore the signal.');
  await repairForm.getByLabel('Attempt limit').selectOption('2');
  await repairForm.getByLabel('Time to start another attempt').selectOption('30');
  await repairForm.getByRole('button', { name: 'Draft browser repair' }).click();
  await page.waitForURL('**/missions/*');
  const repair = new URL(page.url()).pathname;
  assert.equal(details(repair).tasks.length, 3);
  assert.equal(details(repair).tasks[1].agent_id, workerId);
  assert.equal(candidateRequests.length, 1);
  assert.equal(await worker.tick(), false);

  const repairedTask = await run(repair);
  const completed = details(repair);
  assert.equal(completed.tasks.length, 6);
  assert.equal(completed.browserRepair.status, 'Passed');
  const firstReport = store.browserQaJobs.get(project, completed.tasks[2].delivery_id);
  const passedReport = store.browserQaJobs.get(project, repairedTask.delivery_id);
  assert.deepEqual([firstReport.outcome, passedReport.outcome, passedReport.passed], ['failed', 'passed', 13]);
  assert.equal(firstReport.finding_id, findingId);
  assert.equal(passedReport.finding_id, findingId);
  assert.deepEqual(firstReport.steps, baseline.steps);
  assert.deepEqual(passedReport.steps, baseline.steps);
  assert.deepEqual(repairReviews.map(({ tried }) => tried.length), [0, 1]);
  assert.match(repairReviews[1].tried[0].firstFailed, /4 pulses/u);
  assert.equal(candidateRequests.length, 3);
  const [firstAttempt, secondAttempt] = candidateRequests.slice(1).map(request => request.candidate);
  assert.deepEqual([firstAttempt.baselineSource, secondAttempt.baselineSource], Array(2).fill(plan.inputs.sha256));
  assert.notEqual(firstAttempt.change.resultHash, secondAttempt.change.resultHash);
  assert.deepEqual(await readFile(tuning), originalTuning);
  assert.equal((await client.draft(workspaceKey)).plan.inputs.sha256, plan.inputs.sha256);
  assert.equal(store.catalog()[0].revision_id, updatedRelease.revision_id);
  const loopRevision = base + '/revisions/' + passedReport.revisionId;
  assert.equal((await send(loopRevision + '/publish', {})).status, 409);
  await post(loopRevision + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The bounded repair passed the original check.' });
  await post(loopRevision + '/publish', {});
  assert.equal(store.catalog()[0].revision_id, passedReport.revisionId);
});
