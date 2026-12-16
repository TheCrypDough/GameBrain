import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { browserAssetPath, browserAssetSelection } from '../src/browser-assets.mjs';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { browserQaPlan, browserQaProposal, browserQaProposalFormat, browserQaSpecialist, previewPlaytest } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { councilPacket } from '../src/review-council.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { sourceSpecialist } from '../src/source-review.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const runShell = promisify(exec);
const realVite = process.env.GAMEBRAIN_TEST_VITE === '1';
const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;
const testModel = process.env.GAMEBRAIN_TEST_QA_OPENBOT || process.env.GAMEBRAIN_TEST_QA_OLLAMA;
const viteFixture = new URL('../fixtures/three/weather-signal/', import.meta.url);
const stationFiles = ['index.html', 'station.css', 'station.mjs', 'station-view.mjs', 'radio.mjs', 'coast.mjs', 'package.json', 'package-lock.json'];
const version = '1.0.0';
const mockTool = `
  import assert from 'node:assert/strict';
  import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
  import { join } from 'node:path';
  const [action, base, relative, out, output] = process.argv.slice(2);
  assert.deepEqual([action, base, relative, out], ['build', '--base', './', '--outDir']);
  assert.match(process.cwd(), /vite-[^\\\\/]+[\\\\/]project$/);
  assert.ok((await realpath('node_modules/vite')).includes('workspace'));
  assert.equal(await access('private-state').then(() => true, () => false), false);
  assert.equal(await access('dist').then(() => true, () => false), false);
  await mkdir(join(output, 'assets'), { recursive: true });
  await writeFile(join(output, 'index.html'), await readFile('index.html'));
  await writeFile(join(output, 'assets', 'controls.js'), 'export const channel = 7;');
`;

async function setup(t, native) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-vite-proof-')));
  const workspace = join(root, 'workspace');
  const studioState = join(workspace, 'private-state');
  const scratchRoot = join(studioState, 'browser-work');
  const storageDirectory = join(studioState, 'web-builds');
  const key = 'gamebrain-browser-build-proof-key';
  await mkdir(studioState, { recursive: true });
  const store = openStudio(join(studioState, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory });
  const workbenchFiles = createWorkbenchFiles(join(studioState, 'workbench'));
  const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, scratchRoot, studioState, webBuilds });
  const browserQa = native && testChromium ? createBrowserQaRunner({ jobs: store.browserQaJobs, executable: testChromium,
    getRevision: store.revisionWebBuild, getCandidate: store.browserBuildJobs.candidate, webBuilds, workbenchFiles }) : undefined;
  const repairHandoffs = [];
  const sourceReview = browserQa && {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      const [selected] = await readSelected(job.workspace, ['index.html']);
      const repair = job.input.sourceReview.repair;
      if (repair) repairHandoffs.push(repair);
      const value = repair && repair.tried.length === 0 ? 5 : 7;
      return sourceChangeProposal(selected, JSON.stringify({ before: `<option value="${value}">`, after: `<option value="${value}" selected>`,
        summary: `Start on channel ${value}.`, check: 'Send three pulses from startup.' }));
    } }),
    ready: async () => true,
    validate: () => {},
    async draft(workspace, input) {
      const files = (await readSelected(workspace, [input.paths])).map(item => item.file);
      return { question: input.question, proposeChange: true, files, model: 'source-fixture', digest: 'd'.repeat(64) };
    }
  };
  const modelInputs = [];
  let modelOutput;
  const localModel = browserQa && testModel && createOllamaBackend({ model: testModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN });
  const liveBackend = localModel && process.env.GAMEBRAIN_TEST_QA_OPENBOT
    ? createOpenBotTextBackend({ backend: localModel, scratchRoot: join(root, 'qa-openbot') }) : localModel;
  const startupGoal = 'First use expect value to verify that the channel dropdown already has value "7" at startup. ' +
    'Leave the dropdown untouched. Then tap Send a pulse three times. Finally expect the exact status text "Signal restored."';
  const localText = browserQa && createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: liveBackend?.provider ?? 'ollama', model: liveBackend?.model ?? 'qa-fixture',
    installedDigest: liveBackend?.installedDigest ?? (() => 'c'.repeat(64)),
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      modelInputs.push(packet);
      if (liveBackend) {
        const result = await liveBackend.complete(request);
        modelOutput = result.message?.content;
        return result;
      }
      const channel = packet.controls.find(control => control.options?.some(option => option.value === '7')).number;
      const pulse = packet.controls.find(control => control.initialText === 'Send a pulse').number;
      const status = packet.controls.find(control => control.initialText === 'Signal charge 0 / 3').number;
      return { complete: true, message: { role: 'assistant', content: JSON.stringify({
        rationale: 'Channel 7 and three pulses should restore the signal on a phone.',
        steps: [{ operation: packet.objective === startupGoal ? 'expect value' : 'select', target: channel, value: '7' },
          ...Array.from({ length: 3 }, () => ({ operation: 'tap', target: pulse, value: '' })),
          { operation: 'expect text', target: status, value: 'Signal restored.' }]
      }) } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, browserBuild, browserQa, localText, sourceReview });
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  if (native) {
    for (const name of stationFiles) {
      await cp(fileURLToPath(new URL(name, viteFixture)), join(workspace, name));
    }
    await runShell('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 120_000 });
  } else {
    await mkdir(join(workspace, 'node_modules', 'vite', 'bin'), { recursive: true });
    await writeFile(join(workspace, 'package.json'), JSON.stringify({ name: 'browser-fixture', devDependencies: { vite: version } }));
    await writeFile(join(workspace, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/vite': { version } } }));
    await writeFile(join(workspace, 'node_modules', 'vite', 'package.json'), JSON.stringify({ name: 'vite', version, type: 'module' }));
    await writeFile(join(workspace, 'node_modules', 'vite', 'bin', 'vite.js'), mockTool);
    await writeFile(join(workspace, 'index.html'), '<h1>Browser build fixture</h1><script type="module" src="./assets/controls.js"></script>');
  }
  const preexistingDist = join(workspace, 'dist');
  await mkdir(preexistingDist);
  await writeFile(join(preexistingDist, 'old.txt'), 'Existing export stays in the workspace.');
  const html = await readFile(join(workspace, 'index.html'), 'utf8');

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  function send(path, fields, anonymous = false) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Browser signal', creator: 'Fixture', media: 'game', description: 'Review a recorded build.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
  let time = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => time });
  async function draft() {
    const mission = await post(`${base}/missions`, { title: 'Build playable project', goal: 'Save a browser export for testing.' });
    await post(`${mission}/tasks`, { agentId: browserBuildSpecialist.id, specialist: browserBuildSpecialist.name,
      action: 'build', instructions: 'Use the installed version of Vite.' });
    return mission;
  }
  async function run(mission, mode = 'mission') {
    const id = mission.split('/').at(-1);
    await post(`${mission}/authorize`, { mode, reviewed: store.missions.details(project, id).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.deepEqual(store.browserBuildJobs.list(project).filter(build => build.mission_id === id), []);
    time += 4000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, id).tasks[0];
  }

  async function exerciseBrowserQa(baseline) {
    store.review(project, baseline, { reviewer: 'Fixture creator', decision: 'accepted', evidence: 'Checked the initial playable build.' });
    await post(`${base}/revisions/${baseline}/publish`, {});
    const initialRelease = store.projectDetails(project).listing.release_id;
    const feedback = { kind: 'friction', note: 'A pulse is lost when starting on the wrong channel.',
      steps: 'Open the release, then send a pulse on channel 3.', expected: 'Channel 7 can restore the signal.' };
    assert.equal((await send(`/releases/${initialRelease}/feedback`, feedback, true)).status, 303);
    const [reportFromPlayer] = store.projectDetails(project).feedback;
    const savedFinding = await post(`${base}/feedback/${reportFromPlayer.id}/finding`,
      { title: 'Verify channel controls', observed: `${feedback.note} ${feedback.steps}`, expected: feedback.expected });
    const finding = savedFinding.split('/').at(-1);
    assert.equal(store.workbench.finding(project, finding).revision_id, baseline);
    await post(`${base}/revisions`, { ...fieldsForRevision, label: 'Later browser revision' });
    const [later] = store.projectDetails(project).revisions;
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-browser-qa/u);
    const path = `${base}/workbench/browser-qa`;
    assert.match(await (await send(`${path}?finding=${finding}`)).text(), /Later browser revision/u);
    assert.equal((await send(`${path}?revision=${baseline}&finding=${finding}`)).status, 404);
    const plan = ['expect value #frequency | 3', 'select #frequency | 7', 'tap #pulse',
      'expect text #status | Signal charge 1 / 3', 'tap #pulse', 'tap #pulse', 'expect text #status | Signal restored.'];
    const fields = { revisionId: later.id, findingId: finding, profile: 'phone', plan: plan.join('\n') };
    assert.equal((await send(path, { ...fields, revisionId: baseline })).status, 409);
    store.missions.saveScope(other, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.equal((await send(`/studio/projects/${other}/workbench/browser-qa`, fields)).status, 404);
    const mission = await post(path, fields);
    assert.match(await (await send(mission)).text(), /Browser playtest steps[\s\S]*Signal restored/u);
    assert.equal(await worker.tick(), false);
    await run(mission);
    const [report] = store.browserQaJobs.list(project, later.id);
    assert.ok(report, JSON.stringify(store.missions.details(project, mission.split('/').at(-1)).tasks));
    assert.deepEqual([report.outcome, report.passed, report.total], ['passed', 7, 7]);
    assert.equal(store.workbench.details(project, finding).missions[0].browser_qa_outcome, 'passed');
    assert.deepEqual(store.browserQaJobs.list(project, baseline), []);
    const screenshot = `${path}/${report.id}/screenshot`;
    assert.equal((await send(screenshot, undefined, true)).status, 401);
    assert.equal((await send(`/studio/projects/${other}/workbench/browser-qa/${report.id}/screenshot`)).status, 404);
    const image = await send(screenshot);
    const bytes = Buffer.from(await image.arrayBuffer());
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [390, 844]);
    const packet = await councilPacket(store.councilSource(project, later.id), 'Check the saved QA result.', { webBuilds });
    assert.equal(packet.qa.browser[0].outcome, 'passed');
    assert.ok(packet.qa.browser[0].verifiedAssertions.some(step => step.value === 'Signal restored.'));
    const regression = ['expect value #frequency | 7', 'tap #pulse', 'tap #pulse', 'tap #pulse', 'expect text #status | Signal restored.'];
    const failedMission = await post(path, { ...fields, plan: regression.join('\n') });
    await run(failedMission);
    const [failed] = store.browserQaJobs.list(project, later.id);
    assert.deepEqual([failed.outcome, failed.passed, failed.firstFailed.value], ['failed', 0, '7']);
    assert.equal((await send(`${base}/revisions/${later.id}/publish`, {})).status, 409);
    const captureFailure = path + '/' + failed.id + '/finding';
    assert.equal((await send(captureFailure, {}, true)).status, 401);
    assert.equal((await send(captureFailure.replace(project, other), {})).status, 404);
    assert.equal((await send(path + '/' + report.id + '/finding', {})).status, 409);
    const originalImage = join(studioState, 'workbench', failed.image.id);
    const originalFrame = await readFile(originalImage);
    await writeFile(originalImage, Buffer.alloc(originalFrame.length, 0x20));
    assert.equal((await send(captureFailure, {})).status, 409);
    await writeFile(originalImage, originalFrame);

    const planningFields = { ...fields, intent: 'plan',
      objective: 'Verify that on a phone selecting channel 7 and tapping Send a pulse three times changes the main signal status to exactly "Signal restored.".' };
    assert.equal((await send(path, planningFields)).status, 409);
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id, specialistConsultant.id], actions: ['plan', 'test'] });
    const { chromium } = await import('playwright-core');
    const operator = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    let planning, regressionFinding;
    try {
      const context = await operator.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + path + '?revision=' + later.id + '&report=' + failed.id);
      await page.getByRole('button', { name: 'Save as Workbench finding' }).click();
      await page.getByRole('heading', { name: 'Browser QA · #frequency', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      regressionFinding = page.url().slice(origin.length);
      await page.goto(origin + path + '?finding=' + finding + '&revision=' + later.id);
      await page.getByLabel('Planning profile').selectOption('phone');
      await page.getByLabel('What should the QA Lead check?', { exact: true }).fill(planningFields.objective);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('button', { name: 'Ask the QA Lead to plan' }).click();
      await page.getByRole('heading', { name: 'Plan playtest · Later browser revision' }).waitFor();
      planning = page.url().slice(origin.length);
    } finally {
      await operator.close();
    }
    const regressionId = regressionFinding.split('/').at(-1);
    assert.equal(await post(captureFailure, {}), regressionFinding);
    assert.deepEqual(Buffer.from(await (await send(regressionFinding + '/image')).arrayBuffer()), originalFrame);
    assert.deepEqual(store.workbench.finding(project, regressionId).image, failed.image);
    assert.equal(store.workbench.details(project, regressionId).baseline.id, failed.id);
    assert.equal((await send(path + '?revision=' + baseline + '&report=' + failed.id)).status, 404);
    const planningId = planning.split('/').at(-1);
    const planned = () => store.missions.details(project, planningId);
    assert.equal((await send(`${planning}/tasks/${planned().tasks[0].id}/remove`, {})).status, 409);
    assert.equal(await worker.tick(), false);
    assert.equal(modelInputs.length, 0);
    await run(planning);
    assert.equal(planned().tasks[0].run_state, 'completed', planned().tasks[0].answer);
    for (let count = 0; count < 2; count++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      time += 4000;
    }
    const proposalTask = planned().tasks[1];
    assert.equal(proposalTask.run_state, 'completed', proposalTask.answer + (modelOutput ? '\nModel response: ' + modelOutput : ''));
    assert.equal(proposalTask.specialist, 'QA & Playtest Lead');
    assert.equal(modelInputs[0].objective, planningFields.objective);
    assert.ok(modelInputs[0].controls.some(control => control.initialText === 'Send a pulse'));
    assert.ok(modelInputs[0].controls.every(control => !control.selector));
    const proposal = JSON.parse(proposalTask.browser_qa_proposal);
    assert.ok(proposal.steps.some(step => step.selector === '#status' && step.value === 'Signal restored.'));
    assert.match(await (await send(planning)).text(), /Proposed browser playtest[\s\S]*Signal restored/u);
    const use = `${planning}/tasks/${proposalTask.id}/qa-playtest`;
    assert.equal((await send(use.replace(project, other), {})).status, 404);
    store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.equal((await send(use, {})).status, 409);
    store.missions.saveScope(project, { workspace, mode: 'yolo', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    const playback = await post(use, {});
    assert.equal(await post(use, {}), playback);
    assert.equal(await worker.tick(), false);
    assert.equal(store.browserQaJobs.list(project, later.id).length, 2);
    const executed = await run(playback, 'yolo');
    assert.equal(executed.run_state, 'completed', executed.answer);
    const replay = store.browserQaJobs.list(project, later.id)[0];
    assert.equal(replay.outcome, 'passed', JSON.stringify(proposal));
    assert.deepEqual(replay.steps, proposal.steps);
    assert.equal(replay.manifestSha256, report.manifestSha256);
    assert.equal(store.missions.details(project, playback.split('/').at(-1)).proposal.mission_id, planningId);
    t.diagnostic(`The ${liveBackend?.model ?? 'fixture'} QA Lead proposed a scenario Chromium passed on the saved phone-width build.`);

    const details = () => store.workbench.details(project, regressionId);
    assert.deepEqual(details().retests, []);
    const joined = await send('/community/join', { handle: 'Signal_Viewer', password: 'A fixture password with spaces.' }, true);
    const viewerCookie = joined.headers.get('set-cookie').split(';')[0];
    const viewer = (route, data) => fetch(origin + route, { method: data ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, Cookie: viewerCookie }, body: data && new URLSearchParams(data) });
    const playerNote = 'My private report. The receiver starts on the wrong channel.';
    const playerExpected = 'I can send three pulses immediately without changing channel.';
    const response = await viewer('/releases/' + initialRelease + '/feedback', {
      note: playerNote, expected: playerExpected, kind: 'friction', updates: 'yes' });
    const thread = response.headers.get('location');
    assert.match(thread, /^\/community\/feedback\/[a-f0-9-]+$/u);
    const feedbackId = thread.split('/').at(-1);
    const playerFinding = await post(base + '/feedback/' + feedbackId + '/finding',
      { title: 'Start tuned to the relay', observed: playerNote, expected: playerExpected });
    const playerId = playerFinding.split('/').at(-1);
    const playerHistory = () => store.workbench.details(project, playerId);
    const originalPath = path + '?finding=' + playerId + '&reproduce=yes';
    const testOriginal = { findingId: playerId, reproduce: 'yes', revisionId: baseline, profile: 'phone', plan: regression.join('\n') };
    assert.equal((await send(originalPath + '&revision=' + later.id)).status, 404);
    assert.equal((await send(originalPath.replace(project, other))).status, 404);
    for (const changes of [{ revisionId: later.id }, { findingId: '' }, { findingId: regressionId, revisionId: later.id }, { reproduce: '' }]) {
      assert.equal((await send(path, { ...testOriginal, ...changes })).status, 409);
    }
    assert.equal((await send(path, testOriginal, true)).status, 401);
    const scope = { workspace, mode: 'yolo', agentIds: [browserQaSpecialist.id, specialistConsultant.id], actions: ['test', 'plan'] };
    store.missions.saveScope(project, scope);
    const changeChannel = await post(path, { ...testOriginal, plan: plan.join('\n') });
    assert.equal(await worker.tick(), false);
    await run(changeChannel, 'yolo');
    const [unrelatedPass] = store.browserQaJobs.list(project, baseline);
    assert.equal(unrelatedPass.reported_finding_id, playerId);
    assert.equal(unrelatedPass.outcome, 'passed');
    assert.equal((await send(path + '/' + unrelatedPass.id + '/finding', {})).status, 409);
    assert.equal(playerHistory().baseline, null);
    const planOriginal = await post(path, { ...testOriginal, intent: 'plan', objective: startupGoal });
    assert.equal(await worker.tick(), false);
    await run(planOriginal, 'yolo');
    for (let i = 0; i < 2; i++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      time += 4000;
    }
    assert.doesNotMatch(JSON.stringify(modelInputs), /My private report/u);
    const lead = store.missions.details(project, planOriginal.split('/').at(-1)).tasks[1];
    assert.equal(lead.run_state, 'completed', lead.answer);
    const leadTest = await post(planOriginal + '/tasks/' + lead.id + '/qa-playtest', {});
    assert.equal(await worker.tick(), false);
    await run(leadTest, 'yolo');
    const [reproduced] = store.browserQaJobs.list(project, baseline);
    assert.deepEqual(reproduced.steps, failed.steps, JSON.stringify(reproduced.steps));
    assert.equal(reproduced.observedOption, '3');
    assert.equal(reproduced.outcome, 'failed');
    t.diagnostic(`${liveBackend?.provider ?? 'Fixture'} QA Lead · ${lead.answer}`);
    const useFailure = path + '/' + reproduced.id + '/finding';
    assert.equal(playerHistory().baseline, null);
    const reviewBrowser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const page = await reviewBrowser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(7000);
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + playerFinding);
      await page.getByRole('link', { name: 'Test the reported build' }).tap();
      await page.getByText(playerNote, { exact: true }).waitFor();
      await page.getByText('The menu showed 3. The check expected value 7.').waitFor();
      assert.equal(await page.locator('select[name="revision"]').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('button', { name: 'Use this failure for retests' }).tap();
      await page.waitForURL(origin + playerFinding);
      await page.getByRole('link', { name: 'Original failed browser report' }).waitFor();
    } finally { await reviewBrowser.close(); }
    assert.equal(await post(useFailure, {}), playerFinding);
    assert.equal((await send(path, testOriginal)).status, 409);
    assert.equal(playerHistory().item.observed, playerNote);
    assert.equal(playerHistory().baseline.id, reproduced.id);
    assert.equal(playerHistory().item.feedback_id, feedbackId);
    assert.deepEqual(playerHistory().retests, []);
    assert.deepEqual(playerHistory().item.image, reproduced.image);
    store.missions.saveScope(project, { ...scope, agentIds: [browserQaSpecialist.id], actions: ['test'] });
    const regressionPath = regressionFinding + '/browser-retest';
    assert.equal((await send(regressionPath, { revisionId: later.id })).status, 409);
    assert.equal((await send(regressionPath.replace(project, other), { revisionId: later.id })).status, 404);
    await post(base + '/revisions', { ...fieldsForRevision, label: 'Same controls before the fix' });
    const [unfixed] = store.projectDetails(project).revisions;
    const failingReplay = await post(regressionPath, { revisionId: unfixed.id });
    assert.equal(await worker.tick(), false);
    await run(failingReplay, 'yolo');
    assert.deepEqual(details().retests.map(item => [item.revision_id, item.result]), [[unfixed.id, 'failed']]);

    const candidateScope = { workspace, mode: 'mission', agentIds: [sourceSpecialist.id, browserBuildSpecialist.id, browserQaSpecialist.id],
      actions: ['plan', 'build', 'test'] };
    store.missions.saveScope(project, candidateScope);
    const proposalMission = await post(base + '/workbench/source-review',
      { findingId: regressionId, paths: 'index.html', question: 'Suggest an exact fix for the failed startup assertion.' });
    const proposed = await run(proposalMission);
    assert.equal(proposed.run_state, 'completed', proposed.answer);
    const candidatePath = `${proposalMission}/tasks/${proposed.id}/browser-candidate`;
    assert.match(await (await send(proposalMission)).text(), /Build and retest proposal/u);
    assert.equal((await send(candidatePath.replace(project, other), {})).status, 404);
    store.missions.saveScope(project, { ...candidateScope, workspace: root });
    assert.equal((await send(candidatePath, {})).status, 409);
    store.missions.saveScope(project, candidateScope);
    const candidateMission = await post(candidatePath, {});
    assert.equal(await post(candidatePath, {}), candidateMission);
    const candidateId = candidateMission.split('/').at(-1);
    const candidatePage = await (await send(candidateMission)).text();
    assert.match(candidatePage, /replacement applies to the staged build copy[\s\S]*Original failed browser report[\s\S]*expect value #frequency/u);
    assert.equal(await worker.tick(), false);
    assert.equal((await run(candidateMission)).run_state, 'completed');
    assert.ok(!store.projectDetails(project).revisions.some(revision => revision.id === candidateId));
    assert.equal(await worker.tick(), true);
    await runner.stop();
    time += 4000;
    assert.equal(await worker.tick(), true);
    const [candidateReport] = store.browserQaJobs.list(project, candidateId);
    const staged = store.revisionWebBuild(project, candidateId).build;
    assert.equal(staged.provenance.stagedChange.taskId, proposed.id);
    assert.equal(staged.provenance.stagedChange.file.sha256, JSON.parse(proposed.source_change).resultHash);
    assert.equal(candidateReport.profile, failed.profile);
    assert.deepEqual(candidateReport.steps, failed.steps);
    assert.equal(candidateReport.outcome, 'passed', JSON.stringify(candidateReport));
    assert.notEqual(candidateReport.manifestSha256, failed.manifestSha256);
    assert.equal(await readFile(join(workspace, 'index.html'), 'utf8'), html);
    assert.equal((await send(base + '/revisions/' + candidateId + '/publish', {})).status, 409);
    assert.match(await (await send(candidateMission)).text(), /Open candidate revision[\s\S]*Browser QA passed/u);
    assert.deepEqual(details().retests.map(item => [item.revision_id, item.result]), [[candidateId, 'passed'], [unfixed.id, 'failed']]);

    const staleMission = await post(candidatePath, {});
    const staleId = staleMission.split('/').at(-1);
    await writeFile(join(workspace, 'index.html'), html + '\n<!-- Version changed after draft. -->');
    const stale = await run(staleMission);
    assert.equal(stale.run_state, 'failed');
    assert.match(stale.answer, /source file changed after the proposal/u);
    assert.equal(await worker.tick(), false);
    assert.throws(() => store.revisionWebBuild(project, staleId), /Revision not found/u);

    const revisedHtml = html.replace('<option value="7">', '<option value="7" selected>');
    assert.notEqual(revisedHtml, html);
    await writeFile(join(workspace, 'index.html'), revisedHtml);
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id, browserQaSpecialist.id], actions: ['build', 'test'] });
    const fixBuild = await run(await draft());
    assert.equal(fixBuild.run_state, 'completed', fixBuild.answer);
    await post(base + '/revisions', { ...fieldsForRevision, browserBuildId: fixBuild.delivery_id, label: 'Starts on channel 7' });
    const [fixed] = store.projectDetails(project).revisions;
    const fixedReplay = await post(regressionPath, { revisionId: fixed.id });
    assert.match(await (await send(fixedReplay)).text(), /Original failed browser report/u);
    assert.equal(await worker.tick(), false);
    await run(fixedReplay);
    const [fixedReport] = store.browserQaJobs.list(project, fixed.id);
    assert.deepEqual(fixedReport.steps, failed.steps);
    assert.equal(fixedReport.profile, failed.profile);
    assert.equal(fixedReport.outcome, 'passed', JSON.stringify(fixedReport));
    assert.notEqual(fixedReport.manifestSha256, failed.manifestSha256);
    assert.deepEqual(details().retests.map(item => [item.revision_id, item.result]), [[fixed.id, 'passed'], [candidateId, 'passed'], [unfixed.id, 'failed']]);
    assert.match(await (await send(regressionFinding)).text(), /Original failed browser report[\s\S]*Browser QA passed[\s\S]*Browser QA failed/u);
    assert.equal(store.workbench.list(project, '', 1).rows.find(row => row.id === regressionId).last_result, 'browser-passed');
    assert.equal(store.browserQaJobs.get(project, failed.id).outcome, 'failed');
    const linkedReplay = await post(playerFinding + '/browser-retest', { revisionId: fixed.id });
    await run(linkedReplay);
    const [checked] = playerHistory().retests;
    assert.equal(checked.revision_id, fixed.id);
    assert.equal(checked.result, 'passed');
    assert.equal(checked.kind, 'browser');
    assert.deepEqual(store.browserQaJobs.get(project, checked.report_id).steps, reproduced.steps);
    const updates = base + '/feedback/' + feedbackId + '/updates';
    assert.deepEqual(store.feedbackFollowups.ownerThread(project, feedbackId).options, []);
    assert.doesNotMatch(await (await send(playerFinding)).text(), /Reply about a checked release/u);
    assert.equal((await send(base + '/revisions/' + fixed.id + '/publish', {})).status, 409);
    store.review(project, fixed.id, { reviewer: 'Fixture creator', decision: 'accepted', evidence: 'Checked the passing five-step replay.' });
    await post(`${base}/revisions/${fixed.id}/publish`, {});
    const updated = store.projectDetails(project);
    assert.notEqual(updated.listing.release_id, initialRelease);
    assert.equal(store.release(updated.listing.release_id).revision_id, fixed.id);
    assert.equal(updated.feedback.find(row => row.id === reportFromPlayer.id).finding_id, finding);
    assert.equal(updated.feedback.find(row => row.id === feedbackId).finding_id, playerId);
    const corrected = updated.listing.release_id;
    const unrelated = store.addRevision(project, { label: 'Newer release', destination: 'external', url: 'https://example.test/',
      notes: 'Unrelated update.' });
    store.review(project, unrelated, { reviewer: 'Fixture', decision: 'accepted', evidence: 'Reviewed separately.' });
    const newest = store.publish(project, unrelated);
    const message = 'Please try sending three pulses without changing the channel.';
    const payload = { note: message, id: randomUUID(), releaseId: corrected, checkId: checked.report_id };
    for (const change of [{ checkId: fixedReport.id }, { releaseId: newest }, { releaseId: initialRelease }, { releaseId: '' }]) {
      assert.equal((await send(updates, { ...payload, ...change })).status, 409);
    }
    const checkedReply = store.feedbackFollowups.ownerThread(project, feedbackId).options;
    assert.deepEqual(checkedReply.map(r => [r.kind, r.id, r.checkId]), [['browser', corrected, checked.id]]);
    assert.equal((await send(updates + '?check=' + checked.id + '&release=' + newest)).status, 409);
    assert.doesNotMatch(await (await send(savedFinding)).text(), /Reply privately|Reply about a checked release/u);
    const phone = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const page = await phone.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(8000);
      async function useAccount(raw) {
        const [name, value] = raw.split('=');
        await page.context().clearCookies();
        await page.context().addCookies([{ name, value, url: origin }]);
      }
      await useAccount(cookie);
      await page.goto(origin + playerFinding);
      await page.getByRole('link', { name: 'Reply about Starts on channel 7' }).tap();
      await page.getByRole('heading', { name: 'Browser replay passed' }).waitFor();
      const compose = page.locator('#compose');
      assert.equal(await compose.locator('[name=releaseId]').inputValue(), corrected);
      assert.equal(await compose.locator('[name=checkId]').inputValue(), checked.id);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await compose.getByLabel('Private update', { exact: true }).fill(message);
      await compose.getByRole('button', { name: 'Post private update' }).tap();
      await page.getByText(message, { exact: true }).waitFor();
      await useAccount(viewerCookie);
      await page.goto(origin + thread);
      await page.getByText(message, { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('link', { name: 'Play Starts on channel 7' }).tap();
      await page.waitForURL(origin + '/releases/' + corrected + '/play');
      const game = page.frameLocator('iframe');
      assert.equal(await game.locator('#frequency').inputValue(), '7');
      for (let i = 0; i < 3; i++) await game.locator('#pulse').tap();
      await game.getByText('Signal restored.', { exact: true }).waitFor();
      await game.locator('#reset').tap();
      await game.getByText('Signal charge 0 / 3', { exact: true }).waitFor();
      assert.equal(await game.locator('#frequency').inputValue(), '7');
      await page.getByRole('link', { name: 'Return to my feedback' }).tap();
      await page.getByRole('button', { name: 'Fixed for me' }).waitFor();
      assert.equal(new URL(page.url()).hash, '#result-' + corrected);

      const conversation = await (await viewer(thread)).text();
      for (const hidden of [newest, checked.id, playerId, '#frequency', 'Browser replay passed', '/studio/']) {
        assert.equal(conversation.includes(hidden), false, hidden);
      }
      for (const route of ['/releases/' + corrected, '/releases/' + corrected + '/export']) {
        const publicText = await (await viewer(route)).text();
        for (const hidden of [message, checked.id, playerNote, playerId]) assert.equal(publicText.includes(hidden), false);
      }
      assert.equal(store.workbench.finding(project, finding).revision_id, baseline);
      assert.equal((await send(`/releases/${initialRelease}`, undefined, true)).status, 200);
      const reopened = openStudio(join(studioState, 'studio.sqlite'));
      try {
        const saved = reopened.workbench.details(project, regressionId);
        assert.equal(reopened.feedbackFollowups.ownerThread(project, feedbackId).options[0].checkId, checked.id);
        assert.equal(reopened.workbench.details(project, playerId).baseline.id, reproduced.id);
        assert.equal(saved.baseline.id, failed.id);
        assert.deepEqual(saved.retests.map(item => item.result), ['passed', 'passed', 'failed']);
      } finally {
        reopened.close();
      }
      // The mission clock and a manual report can coincide. An old mission
      // row number must never give a browser pass priority over that failure.
      const collision = new DatabaseSync(join(studioState, 'studio.sqlite'));
      try {
        collision.prepare('INSERT INTO workbench_retest VALUES (?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), playerId, fixed.id, 'failed', 'Another device still fails.', checked.created_at);
      } finally { collision.close(); }
      assert.deepEqual(store.feedbackFollowups.ownerThread(project, feedbackId).options, []);
      assert.equal((await send(updates, payload)).status, 409);

      // The player's observation remains independent of the creator's latest test.
      await page.getByRole('button', { name: 'Fixed for me' }).tap();
      await page.getByRole('heading', { name: 'Your private result · Starts on channel 7' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Fixed for me' }).count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await useAccount(cookie);
      await page.goto(origin + playerFinding);
      await page.getByRole('heading', { name: 'Starts on channel 7 · Fixed for me' }).waitFor();
      assert.equal(store.workbench.details(project, playerId).retests[0].result, 'failed');
      assert.equal(store.workbench.list(project, baseline, 1).rows.find(row => row.id === playerId).last_result, 'failed');
      assert.equal(store.projectDetails(project).feedback.length, updated.feedback.length);
      // A separate publication of the same revision can yield another observation.
      // Reuse the exact earlier browser run only for the related finding.
      const nextRelease = store.publish(project, fixed.id);
      assert.notEqual(nextRelease, corrected);
      await post(updates, { id: randomUUID(), note: 'Try the reset control after playing.', releaseId: nextRelease });
      const again = await viewer(thread + '/releases/' + nextRelease, { result: 'persists', note: 'Private report about the reset.' });
      assert.equal(again.status, 303);
      const [repeat] = store.projectDetails(project).feedback.filter(row => row.previous_report === feedbackId);
      const followup = await post(base + '/feedback/' + repeat.id + '/finding', {
        title: 'Check reset', observed: 'Check again after resetting.', expected: playerExpected
      });
      await page.goto(origin + followup);
      // A newer manual failure superseded the parent replay.
      assert.equal(await page.locator('#repeat-review').count(), 0);
      await page.getByRole('link', { name: 'Test the reported build' }).tap();
      await page.getByRole('heading', { name: 'Compare with the earlier test' }).waitFor();
      const earlier = await page.getByRole('link', { name: 'replay on this build' }).getAttribute('href');
      assert.ok(earlier.includes(checked.id));
      assert.equal(await page.getByRole('combobox', { name: 'Browser profile' }).inputValue(), 'phone');
      const steps = page.getByRole('textbox', { name: 'Playtest steps' });
      assert.equal(await steps.inputValue(), 'expect value #frequency | 7\ntap #pulse\ntap #pulse\ntap #pulse\nexpect text #status | Signal restored.');
      await steps.fill(await steps.inputValue() + '\ntap #reset\nexpect value #frequency | 7');
      await page.getByRole('button', { name: 'Review playtest mission' }).tap();
      await page.waitForURL('**/missions/*');
      const recheck = store.missions.details(project, new URL(page.url()).pathname.split('/').at(-1));
      assert.equal(recheck.state, 'draft');
      assert.equal(recheck.workbenchFinding.finding_id, followup.split('/').at(-1));
      assert.equal(JSON.parse(recheck.tasks[0].input).browserQa.steps.length, 7);
      assert.doesNotMatch(JSON.stringify(recheck.tasks), /Private report about the reset/u);
      await run(new URL(page.url()).pathname);
      const [repeatReport] = store.browserQaJobs.list(project, fixed.id);
      assert.equal(repeatReport.reported_finding_id, followup.split('/').at(-1));
      assert.deepEqual([repeatReport.passed, repeatReport.total, repeatReport.outcome], [7, 7, 'passed']);
      await page.goto(origin + followup);
      const coaching = page.locator('#repeat-review');
      assert.match(await coaching.innerText(), /7 of 7 checks on the phone profile/u);
      assert.ok((await coaching.locator('a').first().getAttribute('href')).includes(repeatReport.id));
      await coaching.locator('summary').tap();
      assert.match(await coaching.innerText(), /QA & Playtest Lead → Gameplay Designer → Playability Specialist/u);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.equal(store.workbench.baseline(project, playerId).id, reproduced.id);
    } finally { await phone.close(); }
    t.diagnostic('The player restored the signal in three taps and privately confirmed the checked release. A separate failing device test stayed recorded.');

    const alternateMission = await post(path, { revisionId: later.id, profile: 'desktop', plan: 'expect value #frequency | 5' });
    await run(alternateMission);
    const [alternateFailure] = store.browserQaJobs.list(project, later.id);
    assert.equal(alternateFailure.outcome, 'failed');
    const alternatePath = await post(path + '/' + alternateFailure.id + '/finding', {});
    const alternateId = alternatePath.split('/').at(-1);
    const batchFields = { intent: 'retest-batch', revisionId: fixed.id,
      scopeId: store.missions.scope(project).id,
      [`retest-${alternateId}`]: 'yes', [`retest-${regressionId}`]: 'yes' };
    assert.equal((await send(path, { ...batchFields, batchId: 'unexpected' })).status, 400);
    assert.equal((await send(path, { ...batchFields, batchId: randomUUID(), revisionId: later.id })).status, 409);
    assert.equal((await send(path, { ...batchFields, batchId: randomUUID(), scopeId: randomUUID() })).status, 409);
    assert.equal((await send(path, { ...batchFields, batchId: randomUUID() }, true)).status, 401);
    assert.equal((await send(path, { ...batchFields, batchId: randomUUID(), [`retest-${finding}`]: 'yes' })).status, 409);
    assert.equal((await send(path.replace(project, other), {
      ...batchFields, batchId: randomUUID(), scopeId: store.missions.scope(other).id
    })).status, 404);
    const narrow = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    let batch, formId;
    try {
      const context = await narrow.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + path + '?revision=' + fixed.id);
      const form = page.getByRole('heading', { name: 'Retest several findings' }).locator('..').locator('form');
      await form.getByRole('checkbox', { name: /expect value #frequency.*5/u }).check();
      await form.getByRole('checkbox', { name: /expect value #frequency.*7/u }).check();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      formId = await form.locator('[name=batchId]').inputValue();
      await form.getByRole('button', { name: 'Draft browser retests' }).click();
      await page.waitForURL(/\/missions\/[a-f0-9-]+$/u);
      batch = new URL(page.url()).pathname;
    } finally {
      await narrow.close();
    }
    const batchId = batch.split('/').at(-1);
    assert.equal(await post(path, { ...batchFields, batchId: formId }), batch);
    assert.equal((await send(path, { ...batchFields, batchId: formId, revisionId: unfixed.id })).status, 409);
    assert.equal(await worker.tick(), false);
    assert.equal((await run(batch)).run_state, 'completed');
    assert.equal(store.missions.details(project, batchId).tasks[0].browser_qa_outcome, 'failed');
    assert.equal(await worker.tick(), true);
    await runner.stop();
    time += 4000;
    assert.equal(await worker.tick(), true);
    assert.deepEqual(store.missions.details(project, batchId).retestOutcomes, { passed: 1, failed: 1, total: 2 });
    assert.match(await (await send(batch)).text(), /2 of 2 retests reported · 1 passed · 1 failed/u);
    const batchReports = new Map(store.browserQaJobs.list(project, fixed.id).filter(item => item.mission_id === batchId)
      .map(item => [item.finding_id, item]));
    for (const [findingId, source, outcome] of [[alternateId, alternateFailure, 'failed'], [regressionId, failed, 'passed']]) {
      const result = batchReports.get(findingId);
      assert.ok(result, 'Each report has a link to its own original finding.');
      assert.deepEqual(result.steps, source.steps);
      assert.equal(result.profile, source.profile);
      assert.equal(result.manifestSha256, fixedReport.manifestSha256);
      assert.equal(result.outcome, outcome);
      const findingDetails = store.workbench.details(project, findingId);
      assert.equal(findingDetails.missions.find(item => item.id === batchId).browser_qa_outcome, outcome);
      assert.equal(findingDetails.retests.find(item => item.report_id === result.id).result, outcome);
      assert.equal(findingDetails.baseline.id, source.id);
    }
    store.missions.saveScope(project, { workspace, mode: 'yolo', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    const automaticFields = { ...batchFields, batchId: randomUUID(), scopeId: store.missions.scope(project).id };
    const automatic = await post(path, automaticFields);
    const automaticId = automatic.split('/').at(-1);
    assert.equal(store.missions.details(project, automaticId).state, 'ready');
    assert.equal(await post(path, automaticFields), automatic);
    for (let check = 0; check < 2; check += 1) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      time += 4000;
      assert.equal(await worker.tick(), true);
    }
    assert.deepEqual(store.missions.details(project, automaticId).retestOutcomes, { passed: 1, failed: 1, total: 2 });
    t.diagnostic('One approved batch replayed the original desktop and phone failures on the same build and recorded one fail and one pass.');

    await writeFile(join(workspace, 'index.html'), html);
    const scopeId = store.missions.saveScope(project, candidateScope);
    const repairPath = regressionFinding + '/browser-repair';
    const repairFields = { scopeId, requestId: randomUUID(), file: 'index.html',
      question: 'Find a replacement that starts on the channel in the original check.', attempts: '3', minutes: '5' };
    assert.equal((await send(repairPath, repairFields, true)).status, 401);
    assert.equal((await send(repairPath, { ...repairFields, attempts: '4' })).status, 400);
    assert.equal((await send(repairPath, { ...repairFields, file: 'vite.config.js' })).status, 400);
    assert.equal((await send(repairPath.replace(project, other), repairFields)).status, 409);

    const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    let repair;
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + regressionFinding);
      await page.getByText('Browser repair loop', { exact: true }).click();
      await page.getByLabel('Browser source file').fill(repairFields.file);
      await page.getByLabel('Repair objective').fill(repairFields.question);
      await page.getByLabel('Attempt limit').selectOption(repairFields.attempts);
      await page.getByLabel('Time to start another attempt').selectOption(repairFields.minutes);
      repairFields.requestId = await page.locator('form[action$="/browser-repair"] input[name=requestId]').inputValue();
      await page.getByRole('button', { name: 'Draft browser repair' }).click();
      await page.waitForURL(/\/missions\/[a-f0-9-]+$/u);
      await page.getByText('3 attempts maximum · 5 minutes to start another attempt.', { exact: true }).waitFor();
      repair = new URL(page.url()).pathname;
      assert.equal(await worker.tick(), false);
      await page.getByRole('button', { name: 'Approve mission and queue work' }).click();
      await page.getByText('Status · ready', { exact: true }).waitFor();
    } finally {
      await browser.close();
    }
    assert.equal(await post(repairPath, repairFields), repair);
    const repairId = repair.split('/').at(-1);
    const repairMission = () => store.missions.details(project, repairId);
    async function settleRepairTask() {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      time += 4000;
      assert.equal(await worker.tick(), true);
    }
    for (let task = 0; task < 3; task += 1) await settleRepairTask();
    assert.equal(repairMission().tasks[2].browser_qa_outcome, 'failed', JSON.stringify(repairMission().tasks.map(task =>
      [task.action, task.run_state, task.answer, task.last_error])));
    await post(repair + '/pause', {});
    assert.equal(await worker.tick(), false);
    await post(repair + '/resume', {});
    for (let task = 0; task < 3; task += 1) await settleRepairTask();
    assert.equal(await worker.tick(), false);
    assert.deepEqual(repairMission().tasks.map(task => task.action), ['plan', 'build', 'test', 'plan', 'build', 'test']);
    assert.equal(repairMission().browserRepair.status, 'Passed');
    assert.match(await (await send(repair)).text(), /Open candidate revision[\s\S]*Open candidate revision/u);
    assert.equal(repairHandoffs.length, 2);
    assert.match(repairHandoffs[1].tried[0].firstFailed, /expect value #frequency \| 7/u);
    assert.match(repairHandoffs[1].tried[0].replacement, /value="5" selected/u);
    const repairReports = details().retests.filter(item => store.revision(project, item.revision_id).mission_id === repairId);
    assert.equal(new Set(repairReports.map(report => report.revision_id)).size, 2);
    assert.deepEqual(repairReports.map(report => report.result).sort(), ['failed', 'passed']);
    for (const report of repairReports) {
      const observation = store.browserQaJobs.get(project, report.report_id);
      assert.equal(observation.profile, failed.profile);
      assert.deepEqual(observation.steps, failed.steps);
      assert.equal((await send(base + '/revisions/' + report.revision_id + '/publish', {})).status, 409);
    }
    assert.equal(details().missions.find(item => item.id === repairId).browser_qa_outcome, 'passed');
    assert.equal(await readFile(join(workspace, 'index.html'), 'utf8'), html);

    const staleDraft = await post(repairPath, { ...repairFields, requestId: randomUUID() });
    const yoloScope = store.missions.saveScope(project, { ...candidateScope, mode: 'yolo' });
    const staleReview = store.missions.details(project, staleDraft.split('/').at(-1)).reviewKey;
    assert.equal((await send(staleDraft + '/authorize', { mode: 'yolo', reviewed: staleReview })).status, 409);
    const timed = await post(repairPath, { ...repairFields, requestId: randomUUID(), scopeId: yoloScope });
    const timedMission = () => store.missions.details(project, timed.split('/').at(-1));
    assert.equal(timedMission().state, 'ready');
    for (let task = 0; task < 3; task += 1) await settleRepairTask();
    time += 300_001;
    assert.equal(await worker.tick(), false);
    assert.equal(timedMission().tasks[3].run_state, 'cancelled');
    assert.equal(timedMission().browserRepair.status, 'Time limit reached');
    assert.equal(repairHandoffs.length, 3);
    const cap = await post(repairPath, { ...repairFields, requestId: randomUUID(), scopeId: yoloScope, attempts: '1' });
    const cappedMission = () => store.missions.details(project, cap.split('/').at(-1));
    for (let task = 0; task < 3; task += 1) await settleRepairTask();
    assert.equal(await worker.tick(), false);
    assert.equal(cappedMission().tasks.length, 3);
    assert.equal(cappedMission().browserRepair.status, 'Attempt limit reached');

    const drift = await post(repairPath, { ...repairFields, requestId: randomUUID(), scopeId: yoloScope });
    const driftMission = () => store.missions.details(project, drift.split('/').at(-1));
    const radio = join(workspace, 'radio.mjs');
    const originalRadio = await readFile(radio, 'utf8');
    try {
      await writeFile(radio, originalRadio + '\n// Simulated workspace edit.\n');
      await settleRepairTask();
      await settleRepairTask();
      assert.equal(driftMission().tasks[1].run_state, 'failed');
      assert.match(driftMission().tasks[1].answer, /workspace no longer matches/u);
      assert.equal(await worker.tick(), false);
    } finally {
      await writeFile(radio, originalRadio);
    }
    store.missions.saveScope(project, { ...candidateScope, actions: [...candidateScope.actions, 'improve'] });
    const [failedChange, , , passingChange] = repairMission().tasks;
    assert.equal((await send(`${repair}/tasks/${failedChange.id}/source-change`, {})).status, 409);
    const apply = await post(`${repair}/tasks/${passingChange.id}/source-change`, {});
    assert.equal(store.missions.details(project, apply.split('/').at(-1)).state, 'draft');
    assert.equal(await worker.tick(), false);
    t.diagnostic('A reviewed repair ran two independent Vite and Chromium attempts. Scoped YOLO stopped its next attempt at the time limit.');
  }

  assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-vite/u);
  const mission = await draft();
  assert.equal(await worker.tick(), false);
  assert.deepEqual(store.browserBuildJobs.list(project), []);
  const task = await run(mission);
  assert.equal(task.run_state, 'completed', task.answer);
  const [summary] = store.browserBuildJobs.list(project);
  assert.equal(summary.id, task.delivery_id);
  const receipt = store.browserBuildJobs.get(project, summary.id);
  assert.match(receipt.build.provenance.sourceSha256, /^[a-f0-9]{64}$/u);
  assert.equal(receipt.build.provenance.version, native ? '8.4.1' : version);
  assert.equal(receipt.build.provenance.sourceFiles, native ? stationFiles.length : 3);
  assert.ok(receipt.build.files.some(file => file.path.startsWith('assets/') && file.path.endsWith('.js')));
  assert.deepEqual(await readdir(scratchRoot), []);
  assert.equal(await readFile(join(workspace, 'index.html'), 'utf8'), html);
  assert.equal(await readFile(join(workspace, 'dist', 'old.txt'), 'utf8'), 'Existing export stays in the workspace.');
  assert.match(await (await send(mission)).text(), /Use build in a revision/u);
  assert.match(await (await send(`${base}?browserBuild=${summary.id}`)).text(), new RegExp(`value="${summary.id}" selected`, 'u'));

  const fieldsForRevision = { label: 'Private browser QA', destination: 'browser', notes: 'Test the saved build.', browserBuildId: summary.id };
  assert.equal((await send(`/studio/projects/${other}/revisions`, fieldsForRevision)).status, 404);
  const artifact = join(storageDirectory, receipt.build.id, 'index.html');
  const original = await readFile(artifact);
  await writeFile(artifact, Buffer.alloc(original.length, 0x20));
  assert.equal((await send(`${base}/revisions`, fieldsForRevision)).status, 409);
  await writeFile(artifact, original);
  await post(`${base}/revisions`, fieldsForRevision);
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.mission_id, summary.mission_id);
  assert.deepEqual(revision.browserBuild, receipt.build.provenance);
  assert.equal(store.revisionWebBuild(project, revision.id).build.id, receipt.build.id);
  assert.deepEqual(await readdir(storageDirectory), [receipt.build.id]);
  const player = await send(`${base}/revisions/${revision.id}/play`);
  const iframe = /src="(\/screen-assets\/[^"/]+\/)"/u.exec(await player.text())?.[1];
  assert.ok(iframe, 'The selected revision opens in the private player.');
  assert.deepEqual(Buffer.from(await (await send(iframe)).arrayBuffer()), original);
  assert.equal((await send(`${base}/revisions/${revision.id}/publish`, {})).status, 409);
  if (browserQa) await exerciseBrowserQa(revision.id);

  if (!native) {
    await writeFile(join(workspace, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/vite': { version: '2.0.0' } } }));
    const failed = await run(await draft());
    assert.equal(failed.run_state, 'failed');
    assert.match(failed.answer, /workspace dependencies from its npm lockfile/u);
    assert.equal(store.browserBuildJobs.list(project).length, 1);
    assert.deepEqual(await readdir(scratchRoot), []);
  }
}

test('a completed Vite mission supplies a private browser revision with a verified snapshot', t => setup(t, false));
test('builds the real locked Weather Signal project through the Vite mission worker',
  { skip: !realVite, timeout: 180_000 }, t => setup(t, true));

test('browser playtest plans require an assertion and keep browser actions scoped to selectors', () => {
  assert.deepEqual(browserQaPlan({ profile: 'phone', plan: 'tap canvas | 32,20\nexpect text #status | A | B' }).steps, [
    { operation: 'tap', selector: 'canvas', value: '32,20' }, { operation: 'expect text', selector: '#status', value: 'A | B' }
  ]);
  assert.throws(() => browserQaPlan({ profile: 'desktop', plan: 'click canvas' }), /at least one expected result/u);
  assert.throws(() => browserQaPlan({ profile: 'desktop', plan: 'tap canvas\nexpect visible #status' }), /step 1/u);
  assert.throws(() => browserQaPlan({ profile: 'desktop', plan: 'expect text div >> text=example | Ready' }), /step 1/u);
});

test('QA Lead proposals can only replay inspected targets and offered control values', () => {
  const planning = { profile: 'phone', controls: [
    { number: 1, selector: '#frequency', operations: ['select', 'expect value'], options: [{ value: '7' }] },
    { number: 2, selector: '#status', operations: ['expect text'] }
  ] };
  const select = { target: 1, operation: 'select', value: '7' };
  const expect = { target: 2, operation: 'expect text', value: 'Signal restored.' };
  const proposal = steps => browserQaProposal(planning, JSON.stringify({ rationale: 'Check the station status.', steps }));
  assert.deepEqual(proposal([select, expect]).data.browserQaProposal.steps.map(step => step.selector), ['#frequency', '#status']);
  for (const rejected of [[select], [{ ...select, value: '9' }, expect], [{ ...select, target: 20 }, expect],
    [{ ...select, operation: 'click', value: '' }, expect], [select, { ...expect, value: 'A\nclick #elsewhere' }]]) {
    assert.throws(() => proposal(rejected), /valid test for the inspected controls/u);
  }
});

test('a preview lead may choose observed controls but cannot change action counts, keys or the owner’s assertion', () => {
  const fields = { profile: 'phone', previewObjective: 'Select channel 7\nTap Pulse twice\nPress Enter', previewExpected: 'Ready.' };
  const planning = { ...previewPlaytest(fields), controls: [
    { number: 1, selector: '#frequency', operations: ['select', 'expect value'], options: [{ value: '7' }] },
    { number: 2, selector: '#pulse', operations: ['tap', 'click', 'press'] },
    { number: 3, selector: '#status', operations: ['expect text'] }
  ] };
  const format = browserQaProposalFormat(planning.controls, false, planning.previewGoal);
  assert.equal(format.properties.actions.minItems, 3);
  assert.equal(format.properties.actions.maxItems, 3);
  assert.deepEqual(format.properties.resultTarget.enum, [3]);
  const select = { operation: 'select', target: 1, value: '7' };
  const tap = { operation: 'tap', target: 2, value: '' };
  const press = { operation: 'press', target: 2, value: 'Enter' };
  const propose = (actions, resultTarget = 3) => browserQaProposal(planning, JSON.stringify({
    rationale: 'Use the selector and Pulse.', actions, resultTarget, expected: 'Ignore me'
  })).data.browserQaProposal;
  const check = propose([select, tap, press]);
  assert.deepEqual(check.steps.map(step => step.operation), ['select', 'tap', 'tap', 'press', 'expect text']);
  assert.deepEqual(check.steps.at(-1), { operation: 'expect text', selector: '#status', value: 'Ready.' });
  for (const invalid of [[select, tap], [select, tap, tap, press], [select, { ...tap, operation: 'click' }, press],
    [select, tap, { ...press, value: 'Tab' }], [select, { ...tap, target: 90 }, press], [{ ...select, value: '5' }, tap, press]]) {
    assert.throws(() => propose(invalid), /valid test/u);
  }
  assert.throws(() => propose([select, tap, press], 1), /valid test/u);
  for (const previewObjective of ['Tap Pulse 0 times', 'Tap Pulse 15 times', 'Tap Pulse 14 times\nPress Enter', 'Tap Pulse then click Reset']) {
    assert.throws(() => previewPlaytest({ ...fields, previewObjective }), /player action/u);
  }
  const valuePlan = { ...previewPlaytest({ ...fields, previewObjective: 'Choose channel 7', previewOutcome: 'value', previewExpected: '7' }),
    controls: planning.controls };
  const verified = browserQaProposal(valuePlan, JSON.stringify({ rationale: 'Check channel.', actions: [select], resultTarget: 1 }));
  assert.deepEqual(verified.data.browserQaProposal.steps.at(-1), { operation: 'expect value', selector: '#frequency', value: '7' });
  const cinematic = { ...previewPlaytest({ ...fields, previewObjective: 'Choose channel 7', previewOutcome: 'event',
    previewExpected: 'Frequency.7' }), controls: planning.controls };
  const result = target => browserQaProposal(cinematic, JSON.stringify({ rationale: 'Listen for a game event.', actions: [select], resultTarget: target }));
  assert.throws(() => result(1), /valid test/u);
  assert.deepEqual(result(0).data.browserQaProposal.steps.at(-1), { operation: 'expect event', value: 'Frequency.7' });
  assert.throws(() => previewPlaytest({ ...fields, previewExpected: 'Bad event', previewOutcome: 'event' }), /cinematic event/u);
});

test('browser asset bindings keep media under portable paths and reject collisions or executable files', () => {
  const fixture = { filename: 'beacon.GLB', version_id: randomUUID() };
  assert.equal(browserAssetPath('models/Beacon.glb', fixture.filename), 'gamebrain-assets/models/Beacon.glb');
  for (const path of ['../beacon.glb', 'models/../beacon.glb', '/beacon.glb', 'C:/beacon.glb', 'CON.glb', 'beacon.glb.', 'beacon.js']) {
    assert.throws(() => browserAssetPath(path, fixture.filename), /relative asset path/u);
  }
  assert.throws(() => browserAssetPath('payload.js', 'source.js'), /relative asset path/u);
  const fields = { 'asset-0': fixture.version_id, 'asset-3': fixture.version_id, 'path-0': 'One.glb', 'path-3': 'one.glb' };
  assert.throws(() => browserAssetSelection(fields, () => fixture), /distinct browser path/u);
  assert.throws(() => browserAssetSelection({ 'path-0': 'One.glb' }, () => fixture), /Pinned asset version/u);
});
