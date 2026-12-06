import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { sourceChangeProposal, validateSourceChange } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { applyReviewedSource, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const godotExecutable = process.env.GAMEBRAIN_TEST_GODOT_WEB;
const nativeVite = process.env.GAMEBRAIN_TEST_VITE === '1';
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;

async function studio(t, specialist) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-roundtable-web-')));
  const workspace = join(root, 'workspace');
  const state = join(root, 'studio');
  await mkdir(workspace);
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const webBuilds = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
  const workbenchFiles = createWorkbenchFiles(join(state, 'workbench'));
  const models = [];
  const version = { studioState: state, scratchRoot: join(state, 'scratch'), webBuilds };
  let at = Date.now() - 60 * 60_000;
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: 'ollama', model: 'browser-roundtable-fixture', async installedDigest() { return 'c'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      let content = 'Keep the relay playable and review the browser build.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        models.push(packet);
        const assignment = packet.assignments.find(entry => entry.agentId === specialist.id);
        const option = (title, goal, instructions) => ({ title, goal, tradeoff: 'Review the saved browser output in Studio.',
          tasks: [{ assignment: assignment.number, action: 'build', instructions }] });
        content = JSON.stringify({ recommendation: 2, rationale: 'Review the working relay before marketing.', options: [
          option('Inspect the export', 'Confirm a browser asset exists.', 'Build and inspect its output.'),
          option('Run the browser pipeline', 'Save an export for playtesting.', 'Build the relay for a private playtest.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, ...version });
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(state, 'godot-builds'),
    executable: godotExecutable ?? process.execPath, web: version, clock: () => at });
  const browserQa = chrome ? createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable: chrome,
    getRevision: store.revisionWebBuild, getCandidate: store.browserBuildJobs.candidate }) : undefined;
  const sourceReview = {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, clock: () => at, async perform(job) {
      if (job.action === 'improve') return applyReviewedSource(job.workspace, job.input, state);
      const { repair, files } = job.input.sourceReview;
      const [selected] = await readSelected(job.workspace, [files[0].path], true);
      assert.equal(selected.file.sha256, files[0].sha256);
      const [before, after] = files[0].path === 'tuning.json' ? ['"pulses": 3', '"pulses": 4']
        : ['Relay fault.', repair.tried.length ? 'Signal restored.' : 'Still faulty.'];
      return sourceChangeProposal(selected, JSON.stringify({ before, after, summary: 'Restore the expected signal response.', check: 'Replay the owner’s browser check.' }));
    } }),
    async ready() { return true; },
    validate() {},
    validateChange: validateSourceChange,
    async draft(workspace, input) {
      const [selected] = await readSelected(workspace, [input.paths], true);
      return { question: input.question, files: [selected.file], model: 'fixture-source-review', digest: 'b'.repeat(64), proposeChange: true };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, browserBuild, godot, browserQa, sourceReview });
  const accessKey = 'gamebrain-web-roundtable-fixture';
  const app = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (app.listening) await new Promise(resolve => app.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(app, 'listening');
  const origin = `http://127.0.0.1:${app.address().port}`;
  let cookie = '';
  function send(path, fields, signedIn = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, ...(signedIn && { Cookie: cookie }) }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal', media: 'game', creator: 'GameBrain', description: 'Tune the relay.' });
  const base = `/studio/projects/${project}`;
  let briefId = store.postBrief(project, { id: randomUUID(), brief: 'Build a private browser version of the relay.' });
  function postPlaytestBrief() {
    briefId = store.postBrief(project, { id: randomUUID(), brief: 'Run the browser build and verify the station with the owner’s phone steps.' });
    return briefId;
  }
  const { missions } = store;
  const scope = { workspace, mode: 'yolo', actions: ['plan', 'build', 'improve', 'test'],
    agentIds: [...roundtableTeam.map(role => role.id), browserBuildSpecialist.id, godotSpecialist.id, browserQaSpecialist.id, sourceSpecialist.id] };
  const scopeId = missions.saveScope(project, scope);
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  async function tick() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const fields = () => ({ group: 'production-roundtable', briefId, expectedScopeId: scopeId, requestId: randomUUID() });
  const route = `${base}/missions/lead-review`;
  async function handoff(parent) {
    for (let step = 0; step < roundtableTeam.length * 2; step++) await tick();
    const lead = missions.details(project, parent.split('/').at(-1)).tasks.at(-1);
    const linked = JSON.parse(lead.proposal_missions);
    assert.deepEqual(Object.keys(linked), ['1']);
    const child = missions.details(project, linked[1]);
    assert.equal(child.state, 'ready');
    assert.deepEqual(models.at(-1).assignments.map(entry => [entry.agentId, entry.actions]), [[specialist.id, ['build']]]);
    assert.doesNotMatch(JSON.stringify(models.at(-1)), /sourceSha256|cliSha256|presetHash|roundtablePlaytest|fixture-source-review|QA-owner-sentinel/u);
    return { child, alternative: `${parent}/tasks/${lead.id}/proposal` };
  }
  async function build(child) {
    await tick();
    await tick();
    return missions.details(project, child.id).tasks[0];
  }
  async function attach(task) {
    assert.equal(task.run_state, 'completed', task.answer);
    assert.equal((await send(`${base}/missions/${task.mission_id}`)).status, 200);
    await post(`${base}/revisions`, { label: 'Automatic browser export', destination: 'browser', browserBuildId: task.delivery_id,
      notes: 'Ready for a private playtest.' });
    const [revision] = store.projectDetails(project).revisions;
    const { build } = store.revisionWebBuild(project, revision.id);
    await webBuilds.verify(build);
    assert.equal((await send(`${base}/revisions/${revision.id}/play`, undefined, false)).status, 303);
    assert.deepEqual(store.catalog(), []);
    return { build, play: `${base}/revisions/${revision.id}/play` };
  }
  async function runBrowserCheck(child, beforePoll) {
    await tick();
    await beforePoll?.();
    await tick();
    const qa = missions.details(project, child.id).tasks.at(-1);
    assert.equal(qa.run_state, 'completed', qa.answer);
    const report = store.browserQaJobs.get(project, qa.delivery_id);
    const { build: preview } = store.revisionWebBuild(project, report.revisionId);
    const candidate = store.browserBuildJobs.candidate(project, report.revisionId);
    assert.equal(candidate.build.id, preview.id);
    assert.equal(report.manifestSha256, webBuildFingerprint(candidate.build));
    assert.equal(candidate.mission_id, child.id);
    assert.throws(() => store.publish(project, report.revisionId), /Record acceptance/u);
    await webBuilds.verify(preview);
    return report;
  }
  async function runRepair(report, attempts) {
    assert.ok(report.finding_id);
    const finding = store.workbench.details(project, report.finding_id);
    const [repair] = finding.missions;
    const id = repair.id;
    assert.equal(store.missions.details(project, id).state, 'ready');
    for (let step = 0; step < attempts * 6; step++) await tick();
    const finished = store.missions.details(project, id);
    assert.equal(finished.browserRepair.status, 'Passed');
    assert.equal(finished.tasks.length, attempts * 3);
    return finished;
  }
  async function approveApply(path, ticks) {
    const id = path.split('/').at(-1);
    const info = missions.details(project, id);
    assert.equal(info.state, 'draft');
    assert.deepEqual(info.tasks.map(task => task.action), ['improve', 'build', 'test']);
    await post(`${path}/authorize`, { mode: 'yolo', reviewed: info.reviewKey });
    return finishApply(id, ticks);
  }
  async function finishApply(id, ticks) {
    for (let step = 0; step < ticks; step++) await tick();
    return missions.details(project, id);
  }
  async function verifyAppliedRepair(mission, stagedReport, originalReport) {
    assert.equal(mission.complete, true, JSON.stringify(mission.tasks.map(task => task.answer)));
    const report = store.browserQaJobs.get(project, mission.tasks[2].delivery_id);
    assert.equal(report.outcome, 'passed');
    assert.equal(report.mission_id, mission.id);
    assert.notEqual(report.revisionId, stagedReport.revisionId);
    assert.deepEqual(report.steps, originalReport.steps);
    const { build: rebuilt } = store.revisionWebBuild(project, report.revisionId);
    const { build: staged } = store.revisionWebBuild(project, stagedReport.revisionId);
    assert.notEqual(rebuilt.id, staged.id);
    assert.equal(rebuilt.provenance.sourceSha256, staged.provenance.sourceSha256);
    assert.equal(rebuilt.provenance.from.candidateRevisionId, stagedReport.revisionId);
    assert.equal(report.manifestSha256, webBuildFingerprint(rebuilt));
    await webBuilds.verify(rebuilt);
    assert.equal(store.workbench.details(project, originalReport.finding_id).retests.some(item =>
      item.revision_id === report.revisionId && item.result === 'passed'), true);
    assert.throws(() => store.publish(project, report.revisionId), /Record acceptance/u);
    return report;
  }
  return { workspace, store, worker, project, base, route, origin, cookie, scope, fields, post, postPlaytestBrief, send, handoff, build, attach,
    runBrowserCheck, runRepair, approveApply, finishApply, verifyAppliedRepair };
}

test('production roundtable builds a frozen Vite export for private browser play', { timeout: 150_000 }, async t => {
  const app = await studio(t, browserBuildSpecialist);
  const { workspace } = app;
  const html = join(workspace, 'index.html');
  const cli = join(workspace, 'node_modules/vite/bin/vite.js');
  if (nativeVite) {
    for (const file of ['index.html', 'station.mjs', 'radio.mjs', 'package.json', 'package-lock.json']) {
      await cp(new URL(`../fixtures/three/weather-signal/${file}`, import.meta.url), join(workspace, file));
    }
    await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 120_000 });
  } else {
    await mkdir(join(workspace, 'node_modules/vite/bin'), { recursive: true });
    await writeFile(join(workspace, 'package-lock.json'), '{"packages":{"node_modules/vite":{"version":"1.2.3"}}}');
    await writeFile(join(workspace, 'node_modules/vite/package.json'), '{"name":"vite","version":"1.2.3"}');
    await writeFile(cli, `const { mkdirSync, copyFileSync } = require('node:fs');
const output = process.argv.at(-1); mkdirSync(output); copyFileSync('index.html', output + '/index.html');`);
    await writeFile(html, `<!doctype html><h1>Weather Signal</h1><button id="pulse">Send a pulse</button><p id="status">Waiting</p>
<script>document.querySelector('#pulse').addEventListener('click', () => document.querySelector('#status').textContent = 'Signal restored.');</script>`);
  }
  const original = await readFile(html, 'utf8');
  const staleParent = await app.post(app.route, app.fields());
  await writeFile(html, original + '\n<!-- Changed after convening -->');
  const stale = await app.handoff(staleParent);
  assert.match((await app.build(stale.child)).answer, /Vite source changed/u);
  assert.deepEqual(app.store.browserBuildJobs.list(app.project), []);

  const toolParent = await app.post(app.route, app.fields());
  const originalCli = await readFile(cli);
  await writeFile(cli, Buffer.concat([originalCli, Buffer.from('\n// Changed launcher')]));
  const staleTool = await app.handoff(toolParent);
  assert.match((await app.build(staleTool.child)).answer, /Vite launcher or Node version changed/u);
  await writeFile(cli, originalCli);

  const current = await app.handoff(await app.post(app.route, app.fields()));
  const draft = await app.post(current.alternative, { option: '0' });
  const alternate = app.store.missions.details(app.project, draft.split('/').at(-1));
  assert.equal(alternate.state, 'draft');
  assert.deepEqual(JSON.parse(alternate.tasks[0].input).viteBuild, JSON.parse(current.child.tasks[0].input).viteBuild);
  const { build, play } = await app.attach(await app.build(current.child));
  assert.equal(build.provenance.tool, 'vite');
  assert.equal(build.provenance.sourceSha256, JSON.parse(current.child.tasks[0].input).viteBuild.sourceSha256);
  if (nativeVite && chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const [name, value] = app.cookie.split('=');
      await page.context().addCookies([{ name, value, url: app.origin }]);
      await page.goto(app.origin + play);
      const game = page.frameLocator('iframe');
      await game.getByLabel('Channel').selectOption('7');
      for (let pulse = 0; pulse < 3; pulse++) await game.getByRole('button', { name: 'Send a pulse' }).tap();
      await game.getByText('Signal restored.', { exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  }

  const passingSteps = [...(nativeVite ? ['select #frequency | 7', 'tap #pulse', 'tap #pulse'] : []),
    'tap #pulse', 'expect text #status | Signal restored.'].join('\n');
  const playtest = { profile: 'phone', plan: passingSteps };
  if (!chrome) {
    const unavailable = await app.send(app.route, { ...app.fields(), ...playtest });
    assert.equal(unavailable.status, 409);
    assert.match(await unavailable.text(), /Configure Chromium and allow Test/u);
  }
  await t.test('runs the owner’s phone playtest and feeds the revision and report to Workbench', { skip: !chrome }, async () => {
    const briefId = app.postPlaytestBrief();
    const invalid = { ...app.fields(), profile: 'phone', plan: 'tap #pulse' };
    const rejected = await app.send(app.route, invalid);
    assert.equal(rejected.status, 400);
    assert.match(await rejected.text(), /Add at least one expected result/u);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const fields = { ...app.fields(), ...playtest };
    let parent;
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const [name, value] = app.cookie.split('=');
      await page.context().addCookies([{ name, value, url: app.origin }]);
      await page.goto(app.origin + app.base);
      const brief = page.locator(`#brief-${briefId}`);
      await brief.getByText('Production roundtable', { exact: true }).click();
      await brief.getByText('Playtest the browser build', { exact: true }).click();
      await brief.getByLabel('Browser profile').selectOption(playtest.profile);
      await brief.getByLabel('Playtest steps').fill(playtest.plan);
      await brief.getByText('Try a staged repair on failure', { exact: true }).click();
      assert.equal(await brief.getByLabel('Attempt limit').inputValue(), '2');
      assert.equal(await brief.getByLabel('Repair source file').inputValue(), '');
      fields.requestId = await brief.locator('[name="requestId"]').inputValue();
      await brief.getByRole('button', { name: 'Convene and run the recommendation' }).click();
      await page.waitForURL(url => url.pathname.startsWith(`${app.base}/missions/`));
      parent = new URL(page.url()).pathname;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
    assert.equal(await app.post(app.route, fields), parent);
    assert.equal((await app.send(app.route, { ...fields, plan: 'expect text #status | Changed steps' })).status, 409);
    const { child, alternative } = await app.handoff(parent);
    assert.deepEqual(child.tasks.map(task => task.action), ['build', 'test']);
    const alternatePath = await app.post(alternative, { option: '0' });
    const alternativeMission = app.store.missions.details(app.project, alternatePath.split('/').at(-1));
    assert.equal(alternativeMission.state, 'draft');
    assert.deepEqual(alternativeMission.tasks.map(task => task.action), ['build', 'test']);
    const completedBuild = await app.build(child);
    assert.equal(completedBuild.run_state, 'completed');
    const testRecipe = JSON.parse(child.tasks[1].input).browserQa;
    assert.equal(JSON.parse(completedBuild.input).roundtableRevision, testRecipe.revisionId);
    assert.throws(() => app.store.revisionWebBuild(app.project, testRecipe.revisionId), /Revision not found/u);
    const report = await app.runBrowserCheck(child);
    assert.equal(report.outcome, 'passed');
    assert.equal(report.finding_id, null);
    assert.equal(report.passed, nativeVite ? 5 : 2);
    const workbench = `${app.base}/workbench/browser-qa`;
    assert.match(await (await app.send(`${workbench}?revision=${report.revisionId}&report=${report.id}`)).text(), /QA passed/u);
    assert.equal((await app.send(`${workbench}/${report.id}/screenshot`, undefined, false)).status, 401);

    const failed = await app.handoff(await app.post(app.route, { ...app.fields(), profile: 'phone', plan: 'expect text #status | QA-owner-sentinel' }));
    await app.build(failed.child);
    const failedReport = await app.runBrowserCheck(failed.child);
    assert.equal(failedReport.outcome, 'failed');
    assert.equal(failedReport.firstFailed.value, 'QA-owner-sentinel');
    assert.ok(failedReport.finding_id);
    const finding = await app.post(`${workbench}/${failedReport.id}/finding`, {});
    assert.equal(finding, `${app.base}/workbench/${failedReport.finding_id}`);
    assert.match(await (await app.send(finding)).text(), /QA-owner-sentinel/u);

    const repairFile = nativeVite ? 'station.mjs' : 'index.html';
    const repairPath = join(app.workspace, repairFile);
    const originalSource = await readFile(repairPath, 'utf8');
    const faultySource = originalSource.replace('Signal restored.', 'Relay fault.');
    await writeFile(repairPath, faultySource);
    const request = { ...app.fields(), ...playtest, repairFile, attempts: '2', minutes: '15' };
    const repairParent = await app.post(app.route, request);
    assert.equal(await app.post(app.route, request), repairParent);
    assert.equal((await app.send(app.route, { ...request, attempts: '1' })).status, 409);
    const started = await app.handoff(repairParent);
    await app.build(started.child);
    const failing = await app.runBrowserCheck(started.child, () => app.post(`${repairParent}/pause`, {}));
    assert.equal(failing.outcome, 'failed');
    const [heldRepair] = app.store.workbench.details(app.project, failing.finding_id).missions;
    assert.equal(app.store.missions.details(app.project, heldRepair.id).roundtable?.state, 'paused');
    assert.equal(await app.worker.tick(), false);
    assert.match(await (await app.send(`${repairParent}`)).text(), new RegExp(heldRepair.id, 'u'));
    await app.post(`${repairParent}/resume`, {});
    const repair = await app.runRepair(failing, 2);
    assert.deepEqual(repair.tasks.filter(task => task.browser_qa_outcome).map(task => task.browser_qa_outcome), ['failed', 'passed']);
    assert.match(await (await app.send(`${app.base}/missions/${started.child.id}`)).text(), /Open browser repair mission/u);
    assert.equal(await readFile(repairPath, 'utf8'), faultySource);
    const passingProposal = repair.tasks[3];
    const applyPath = await app.post(`${app.base}/missions/${repair.id}/tasks/${passingProposal.id}/source-change`, {});
    assert.equal(app.store.missions.details(app.project, applyPath.split('/').at(-1)).state, 'draft');

    const verifiedPath = `${app.base}/missions/${repair.id}/tasks/${passingProposal.id}/apply-browser-repair`;
    const failedProposal = `${app.base}/missions/${repair.id}/tasks/${repair.tasks[0].id}/apply-browser-repair`;
    assert.equal((await app.send(failedProposal, {})).status, 409);
    assert.match(await (await app.send(`${app.base}/missions/${repair.id}`)).text(), /Draft apply and retest/u);
    const staleDraft = await app.post(verifiedPath, {});
    assert.equal(await app.post(verifiedPath, {}), staleDraft);
    assert.notEqual(staleDraft, applyPath);
    const newFile = join(app.workspace, 'unreviewed-source.txt');
    await writeFile(newFile, 'Unreviewed workspace change');
    const staleApply = await app.approveApply(staleDraft, 2);
    assert.equal(staleApply.tasks[0].run_state, 'failed');
    assert.match(staleApply.tasks[0].answer, /working source no longer matches/u);
    assert.equal(staleApply.tasks[1].run_state, null);
    assert.equal(await readFile(repairPath, 'utf8'), faultySource);
    await rm(newFile);

    const paused = await app.handoff(await app.post(app.route, { ...request, requestId: randomUUID() }));
    await app.build(paused.child);
    const pausedReport = await app.runBrowserCheck(paused.child, () => app.post(`${app.base}/missions/${paused.child.id}/pause`, {}));
    assert.ok(pausedReport.finding_id);
    assert.deepEqual(app.store.workbench.details(app.project, pausedReport.finding_id).missions, []);
    assert.match(await (await app.send(`${app.base}/missions/${paused.child.id}`)).text(), /Automatic repair held/u);
    const applied = await app.approveApply(await app.post(verifiedPath, {}), 2);
    assert.equal(applied.tasks[0].run_state, 'completed', applied.tasks[0].answer);
    await writeFile(newFile, 'Changed after applying the repair');
    const rejectedBuild = await app.finishApply(applied.id, 2);
    assert.equal(rejectedBuild.tasks[1].run_state, 'failed');
    assert.match(rejectedBuild.tasks[1].answer, /working source no longer matches/u);
    assert.equal(rejectedBuild.tasks[2].run_state, null);
    assert.equal(await readFile(repairPath, 'utf8'), originalSource);
    await rm(newFile);
    const approved = await app.approveApply(await app.post(verifiedPath, {}), 6);
    assert.match(approved.tasks[0].answer, /already matches the approved result/u);
    const staged = app.store.browserQaJobs.get(app.project, repair.tasks.at(-1).delivery_id);
    const retest = await app.verifyAppliedRepair(approved, staged, failing);
    assert.equal(await readFile(repairPath, 'utf8'), originalSource);
    assert.match(await (await app.send(`${app.base}/missions/${approved.id}`)).text(), /Open rebuilt revision/u);
    assert.deepEqual(app.store.catalog(), []);
    const scopeWithoutRepair = app.store.missions.saveScope(app.project, { ...app.scope,
      agentIds: app.scope.agentIds.filter(id => id !== sourceSpecialist.id) });
    const deniedRepair = await app.send(app.route, { ...request, requestId: randomUUID(), expectedScopeId: scopeWithoutRepair });
    assert.equal(deniedRepair.status, 409);
    assert.match(await deniedRepair.text(), /allow Plan for the Project Source Review Specialist/u);
    const scopeWithoutQa = app.store.missions.saveScope(app.project, { ...app.scope,
      agentIds: app.scope.agentIds.filter(id => id !== browserQaSpecialist.id) });
    const denied = await app.send(app.route, { ...app.fields(), ...playtest, expectedScopeId: scopeWithoutQa });
    assert.equal(denied.status, 409);
    assert.match(await denied.text(), /allow Test for the Browser Playtest Specialist/u);
    app.store.review(app.project, retest.revisionId, { decision: 'accepted', reviewer: 'Fixture creator', evidence: 'Replayed the original steps.' });
    const published = app.store.publish(app.project, retest.revisionId);
    assert.equal((await app.send(`/releases/${published}`, undefined, false)).status, 200);

    async function authorizeOne(path) {
      const id = path.split('/').at(-1);
      const draft = app.store.missions.details(app.project, id);
      assert.equal(draft.state, 'draft');
      assert.equal(draft.tasks.length, 1);
      await app.post(`${path}/authorize`, { mode: 'yolo', reviewed: draft.reviewKey });
      const finished = await app.finishApply(id, 2);
      assert.equal(finished.complete, true, finished.tasks[0].answer);
      return finished.tasks[0];
    }
    const appliedMission = `${app.base}/missions/${approved.id}`;
    const undo = await app.post(`${appliedMission}/tasks/${approved.tasks[0].id}/undo-source`, { reason: 'Reproduce the original local behavior.' });
    assert.equal(await readFile(repairPath, 'utf8'), originalSource);
    const restored = await authorizeOne(undo);
    assert.equal(await readFile(repairPath, 'utf8'), faultySource);
    const rebuilt = await authorizeOne(await app.post(`${undo}/tasks/${restored.id}/browser-build`, {}));
    await app.post(`${app.base}/revisions`, { label: 'Rebuilt after undo', notes: 'Original workspace behavior.', destination: 'browser',
      browserBuildId: rebuilt.delivery_id });
    const [afterUndo] = app.store.projectDetails(app.project).revisions;
    assert.equal(afterUndo.label, 'Rebuilt after undo');
    assert.equal(app.store.catalog()[0].id, published);

    const reopened = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await reopened.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = app.cookie.split('=');
      await page.context().addCookies([{ name, value, url: app.origin }]);
      async function play(path, message) {
        await page.goto(app.origin + path);
        const game = page.frameLocator('iframe');
        if (nativeVite) await game.getByLabel('Channel').selectOption('7');
        for (let pulse = 0; pulse < (nativeVite ? 3 : 1); pulse++) await game.getByRole('button', { name: 'Send a pulse' }).tap();
        await game.getByText(message, { exact: true }).waitFor();
      }
      await play(`${app.base}/revisions/${afterUndo.id}/play`, 'Relay fault.');
      await page.context().clearCookies();
      await play(`/releases/${published}/play`, 'Signal restored.');
    } finally { await reopened.close(); }
  });
});

test('production roundtable checks the selected preset and builds a frozen Godot Web export', { skip: !godotExecutable, timeout: 150_000 }, async t => {
  const app = await studio(t, godotSpecialist);
  await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), app.workspace, { recursive: true });
  const presetPath = join(app.workspace, 'export_presets.cfg');
  await writeFile(presetPath, (await readFile(presetPath, 'utf8')).replace('name="Web"', 'name="Browser QA"'));
  const unselected = await app.send(app.route, app.fields());
  assert.equal(unselected.status, 409);
  assert.match(await unselected.text(), /uniquely named Godot Web export preset/u);
  const preset = { godotPreset: 'Browser QA' };
  const staleParent = await app.post(app.route, { ...app.fields(), ...preset });
  const tuning = join(app.workspace, 'tuning.json');
  await writeFile(tuning, (await readFile(tuning, 'utf8')) + '\n');
  const stale = await app.handoff(staleParent);
  assert.match((await app.build(stale.child)).answer, /Godot source changed/u);
  assert.deepEqual(app.store.browserBuildJobs.list(app.project), []);

  const keys = ['Tab', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Tab', 'Enter', 'Enter', 'Enter'];
  const plan = ['expect log | Weather Signal station panel ready.', 'click #canvas | 8,8',
    ...keys.map(key => 'press #canvas | ' + key), 'expect log | Signal restored.'].join('\n');
  const current = await app.handoff(await app.post(app.route, { ...app.fields(), ...preset,
    ...(chrome && { profile: 'phone', plan, repairFile: 'tuning.json', attempts: '1', minutes: '15' }) }));
  const input = JSON.parse(current.child.tasks[0].input).godotWeb;
  const completed = await app.build(current.child);
  let build;
  if (chrome) {
    assert.equal(completed.run_state, 'completed', completed.answer);
    const report = await app.runBrowserCheck(current.child);
    assert.equal(report.outcome, 'passed', JSON.stringify(report.firstFailed ?? report.errors));
    assert.equal(report.passed, 12);
    assert.equal(report.finding_id, null);
    ({ build } = app.store.revisionWebBuild(app.project, report.revisionId));

    const originalTuning = await readFile(tuning, 'utf8');
    const repairPlan = ['expect log | Weather Signal tuning: channel 7, 4 pulses.', 'expect log | Weather Signal station panel ready.',
      'click #canvas | 8,8', ...[...keys, 'Enter'].map(key => 'press #canvas | ' + key), 'expect log | Signal restored.'].join('\n');
    const parent = await app.post(app.route, { ...app.fields(), ...preset, profile: 'phone', plan: repairPlan,
      repairFile: 'tuning.json', attempts: '1', minutes: '15' });
    const staged = await app.handoff(parent);
    assert.equal((await app.build(staged.child)).run_state, 'completed');
    const failure = await app.runBrowserCheck(staged.child);
    assert.equal(failure.outcome, 'failed');
    const repair = await app.runRepair(failure, 1);
    assert.equal(repair.tasks[2].browser_qa_outcome, 'passed');
    const result = app.store.browserQaJobs.get(app.project, repair.tasks[2].delivery_id);
    assert.equal(result.passed, 14);
    assert.equal(await readFile(tuning, 'utf8'), originalTuning);
    const apply = `${app.base}/missions/${repair.id}/tasks/${repair.tasks[0].id}/apply-browser-repair`;
    const approved = await app.approveApply(await app.post(apply, {}), 6);
    const retest = await app.verifyAppliedRepair(approved, result, failure);
    assert.equal(retest.passed, 14);
    assert.equal(await readFile(tuning, 'utf8'), originalTuning.replace('"pulses": 3', '"pulses": 4'));
  } else ({ build } = await app.attach(completed));
  assert.equal(build.provenance.tool, 'godot');
  assert.equal(build.provenance.version, input.expectedVersion);
  assert.equal(build.provenance.sourceSha256, input.sourceSha256);
  assert.equal(build.provenance.preset, 'Browser QA');
  assert.equal(build.provenance.smoke, 'res://smoke.gd');
});
