import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createPortableEngineRunner, portableSpecialist } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { draftAssignments, proposeTogether, validateSourceProposal } from '../src/source-team.mjs';
import { readSelected } from '../src/source-files.mjs';
import { applyReviewedSource, createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const godotExecutable = process.env.GAMEBRAIN_TEST_GODOT_WEB;
const nativeVite = process.env.GAMEBRAIN_TEST_VITE === '1';
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;

async function studio(t, specialist, teamModel, coordinate = false, sourceAddress) {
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
  const isPortable = specialist.id === portableSpecialist.id;
  const liveModel = isPortable && process.env.GAMEBRAIN_TEST_PORTABLE_WEB_LM_STUDIO;
  const tokenFile = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const live = coordinate && teamModel ? createOllamaBackend({ model: teamModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN })
    : liveModel && createLmStudioModel({ model: liveModel, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined });
  let at = Date.now() - 60 * 60_000;
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'browser-roundtable-fixture',
    async installedDigest() { return live ? live.installedDigest() : 'c'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      if (sourceAddress && packet.canvasReference?.tests?.some(item => item.exits)) {
        models.push(packet);
        const keys = request.format.properties;
        const landmark = JSON.stringify(packet).includes('Call rescue') ? 'Call rescue' : 'Reset the station';
        const visual = { landmark, position: 'top-center' };
        const audio = { sound: 'chime', caption: 'Chime · ' + landmark };
        const answer = keys.visual ? { visual, audio, recommendation: 1, priority: 'first input' } :
          keys.landmark ? visual : keys.sound ? audio : keys.check ? { check: keys.check.enum[0], first: 'Skip' } :
          Object.fromEntries(Object.entries(keys).map(([key, field]) => [key, field.enum[0]]));
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(answer) } };
      }
      if (packet.assignments || packet.shortlist || packet.expectedResult) models.push(packet);
      if (live) return live.complete(request);
      let content = 'Keep the relay playable and review the browser build.';
      if (packet.expectedResult) {
        const target = id => packet.controls.find(item => item.id === id ||
          (!item.id && ({ frequency: item.label === 'Channel', pulse: item.label === 'Pulse',
            canvas: item.kind === 'canvas', status: item.kind === 'output' || item.role === 'status' })[id])).number;
        const canvas = packet.expectedResult.operation === 'expect log';
        const actions = packet.requests.map(({ operation, key }) => {
          if (canvas) return { target: target('canvas'), operation, value: key ?? '' };
          if (operation === 'select') return { target: target('frequency'), operation, value: '7' };
          return { target: target('pulse'), operation, value: '' };
        });
        content = JSON.stringify({ actions, resultTarget: canvas || packet.expectedResult.operation === 'expect event' ? 0 : target('status'),
          rationale: 'Send pulses and check the signal.' });
      }
      if (packet.shortlist && packet.playtest) {
        content = JSON.stringify({
          'rules.js': { current: 'window.threshold = 1;', required: 'window.threshold = 2;', edit: true, roleId: 'gameplay-systems-engineer' },
          'hud.js': { current: 'Signal restored.', required: 'Channel secured.', edit: true, roleId: 'menu-and-hud-specialist' },
          'index.html': { current: '', required: '', edit: false, roleId: 'controls-designer' }
        });
      } else if (packet.shortlist) {
        const number = name => packet.shortlist.find(item => item.path === name).file;
        content = JSON.stringify({ reason: 'Coordinate the rule with the HUD.', work: [
          { file: number('rules.js'), roleId: 'gameplay-designer', instruction: JSON.stringify(['window.threshold = 1;', 'window.threshold = 2;']) },
          { file: number('hud.js'), roleId: 'menu-and-hud-specialist', instruction: JSON.stringify(['Signal restored.', 'Channel secured.']) }
        ] });
      }
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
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
  const portableEngine = isPortable ? createPortableEngineRunner({ jobs: store.portableEngines, webBuilds,
    outputRoot: join(state, 'portable-packages'), tools: new Map([['node', process.execPath]]), clock: () => at }) : undefined;
  const sourceReview = teamModel ? createSourceReviewRunner({ jobs: store.sourceReviewJobs, scratchRoot: join(state, 'codex'), studioState: state,
    model: teamModel, address: sourceAddress ?? process.env.GAMEBRAIN_OLLAMA_ORIGIN, executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE }) : {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, clock: () => at, async perform(job) {
      if (job.action === 'improve') return applyReviewedSource(job.workspace, job.input, state);
      const { repair, files } = job.input.sourceReview;
      const { team, question } = job.input.sourceReview;
      if (team) {
        const selected = await readSelected(job.workspace, files.map(file => file.path), true, true);
        return proposeTogether(team, selected, { question }, async ({ assignment, teamReview, teamDiagnosis, correction, verifiedMatch }) => {
          if (teamDiagnosis) return JSON.stringify({ file: 2, guidance: 'Correct just the success message.' });
          if (teamReview) return 'Check both changes together. <script>data</script>';
          const [before, after] = verifiedMatch ? [verifiedMatch.before, verifiedMatch.after] :
            JSON.parse(assignment.instruction);
          return JSON.stringify({ before, after: correction ? 'Relay online.' : after, summary: 'Update ' + assignment.path, check: 'Play the relay.' });
        }, job.input.sourceReview.correction);
      }
      const [selected] = await readSelected(job.workspace, [files[0].path], true);
      assert.equal(selected.file.sha256, files[0].sha256);
      if (job.input.sourceReview.question === 'Report only.') return { status: 'completed', answer: 'No change needed.' };
      const [before, after] = files[0].path === 'tuning.json' ? ['"pulses": 3', '"pulses": 4']
        : !repair ? ['Signal restored.', 'Channel secured.'] : ['Relay fault.', repair.tried.length ? 'Signal restored.' : 'Still faulty.'];
      const replacement = job.input.sourceReview.correction ? (files[0].path === 'tuning.json' ? '"pulses": 5' : 'Relay online.') : after;
      return sourceChangeProposal(selected, JSON.stringify({ before, after: replacement, summary: 'Restore the expected signal response.', check: 'Replay the owner’s browser check.' }));
    } }),
    async ready() { return true; },
    validate() {},
    validateChange: validateSourceProposal,
    async draft(workspace, input) {
      const paths = input.paths.split(/\r?\n/u);
      const coordinate = input.sourceLead === 'yes';
      const team = !coordinate && input.sourceTeam === 'yes' && draftAssignments(paths, input);
      const selected = await readSelected(workspace, paths, true, Boolean(team));
      return { question: input.question, files: selected.map(item => item.file), model: 'fixture-source-review', digest: 'b'.repeat(64),
        proposeChange: true, ...(team && { team }), ...(coordinate && { coordinate }) };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, browserBuild, godot, browserQa, sourceReview, portableEngine });
  const accessKey = 'gamebrain-web-roundtable-fixture';
  const libraryFiles = sourceAddress && createLibraryFiles({ sourceDirectory: root, storageDirectory: join(state, 'library') });
  const app = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles, libraryFiles }).listen(0, '127.0.0.1');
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
    agentIds: [...roundtableTeam.map(role => role.id), ...(isPortable ? [portableSpecialist.id] : [browserBuildSpecialist.id, godotSpecialist.id]),
      browserQaSpecialist.id, sourceSpecialist.id] };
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
    const id = parent.split('/').at(-1);
    for (let step = 0; step < roundtableTeam.length * 2; step++) {
      try { await tick(); } catch (error) {
        const blocked = missions.details(project, id).tasks.find(task => task.run_state !== 'completed');
        if (blocked?.answer) assert.fail(`${blocked.specialist}: ${blocked.answer}`);
        throw error;
      }
    }
    const roundtable = missions.details(project, id);
    assert.equal(roundtable.complete, true);
    if (live) assert.ok(roundtable.tasks.every(task => task.local_model === liveModel && task.model_provider === 'LM Studio'));
    const lead = roundtable.tasks.at(-1);
    const linked = JSON.parse(lead.proposal_missions);
    const recommendation = JSON.parse(lead.lead_proposal).recommendation - 1;
    assert.deepEqual(Object.keys(linked), [String(recommendation)]);
    const child = missions.details(project, linked[recommendation]);
    assert.equal(child.state, 'ready');
    assert.deepEqual(models.at(-1).assignments.map(entry => [entry.agentId, entry.actions]), [[specialist.id, ['build']]]);
    assert.doesNotMatch(JSON.stringify(models.at(-1)), /sourceSha256|cliSha256|presetHash|roundtablePlaytest|fixture-source-review|QA-owner-sentinel/u);
    return { child, alternative: `${parent}/tasks/${lead.id}/proposal`, alternateOption: String(1 - recommendation) };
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
  return { root, workspace, state, store, worker, tick, project, base, route, origin, cookie, scope, fields, post, postPlaytestBrief, send, handoff, build, attach, models,
    runBrowserCheck, runRepair, approveApply, finishApply, verifyAppliedRepair, setClock(ms) { at = ms; } };
}

async function prepareVite(workspace) {
  const html = join(workspace, 'index.html');
  const cli = join(workspace, 'node_modules/vite/bin/vite.js');
  if (nativeVite) {
    for (const file of ['index.html', 'station.css', 'station.mjs', 'station-view.mjs', 'radio.mjs', 'coast.mjs', 'package.json', 'package-lock.json']) {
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
  return { html, cli };
}

async function prepareRelay(workspace, sources) {
  const host = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
  await writeFile(join(workspace, 'rules.js'), 'window.threshold = 1;\n');
  await writeFile(join(workspace, 'hud.js'), 'window.message = "Signal restored.";\n');
  await writeFile(join(workspace, 'index.html'), '<!doctype html><button id="pulse">Pulse</button><p id="status">Waiting</p>' +
    '<script src="rules.js"></script><script src="hud.js"></script><script>let count = 0; document.querySelector("#pulse").onclick = () => {' +
    'if (++count >= window.threshold) document.querySelector("#status").textContent = window.message; };</script>');
  await writeFile(join(workspace, 'export.mjs'), "import { copyFile } from 'node:fs/promises'; import { join } from 'node:path';" +
    "for (const file of ['index.html', 'rules.js', 'hud.js']) await copyFile(file, join(process.argv[2], file));");
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Relay', version: process.versions.node,
    inputs: [...sources, 'index.html', 'export.mjs'], profiles: { [host]: { webExport: true,
      probe: { tool: 'node', args: ['--version'], line: process.version }, build: [{ tool: 'node', args: ['export.mjs', '{output}'] }] } } }));
}

async function submitTeamOnPhone({ origin, cookie }, route, fields) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + route);
    await page.getByLabel('Split the edit across specialists').check();
    if (fields.sourceLead) {
      await page.getByLabel('Let the Main Studio Agent assign the team').check();
      await page.getByRole('button', { name: 'Suggest gameplay files' }).tap();
      await page.getByText(/3 suggested/u).waitFor();
      const chosen = await page.locator('[name=paths]').inputValue();
      assert.deepEqual(chosen.split('\n').sort(), ['hud.js', 'index.html', 'rules.js']);
      assert.equal(await page.locator('[name=instruction0]').count(), 0);
    } else {
      for (const i of [0, 1]) {
        await page.getByText('Browse project files', { exact: true }).click();
        await page.getByRole('button', { name: new RegExp(fields['teamPath' + i]) }).tap();
        await page.locator('[name=role' + i + ']').selectOption(fields['role' + i]);
        await page.locator('[name=instruction' + i + ']').fill(fields['instruction' + i]);
      }
      const paths = page.locator('[name=paths]');
      await paths.fill(fields.teamPath1 + '\n' + fields.teamPath0);
      assert.equal(await page.locator('[name=role0]').inputValue(), fields.role1);
      await paths.fill(fields.paths);
      assert.equal(await page.locator('[name=instruction0]').inputValue(), fields.instruction0);
    }
    await page.getByLabel('Review question').fill(fields.question);
    await page.getByText('Propose and build in one mission').click();
    await page.getByLabel('Preview builder').selectOption(fields.builder);
    await page.getByText('Check the preview automatically (optional)').click();
    await page.getByLabel('Browser profile').selectOption('phone');
    if (fields.previewObjective) {
      await page.getByLabel('What should the player do?').fill(fields.previewObjective);
      await page.getByLabel('Exact expected result').fill(fields.previewExpected);
      await page.getByLabel('After a failed playtest').selectOption(fields.previewRetries);
      assert.equal(await page.getByLabel('Playtest steps').inputValue(), '');
    } else await page.getByLabel('Playtest steps').fill(fields.plan);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByRole('button', { name: /Start edit and preview/u }).tap();
    await page.waitForURL('**/missions/*');
    await page.getByText(fields.sourceLead ? 'Team assignment plan' : 'File assignments', { exact: true }).waitFor();
    return new URL(page.url()).pathname;
  } finally { await browser.close(); }
}

const correctionFields = (scopeId, model) => ({ scopeId, requestId: randomUUID(), previewAction: 'start', builder: portableSpecialist.id,
  sourceTeam: 'yes', paths: 'rules.js\nhud.js', role0: 'gameplay-designer', role1: 'menu-and-hud-specialist',
  teamPath0: 'rules.js', teamPath1: 'hud.js', instruction0: model ? 'Change only window.threshold = 1; to window.threshold = 2;'
    : JSON.stringify(['window.threshold = 1;', 'window.threshold = 2;']),
  instruction1: model ? 'Change only the window.message string to a short confirmation that a channel is secure. Use the exact expected text if given in playtest feedback.'
    : JSON.stringify(['Signal restored.', 'Channel secured.']),
  question: 'Require two pulses before the relay succeeds. Update the success message to match my playtest exactly. Preserve all other behavior.',
  profile: 'phone', plan: 'tap #pulse\nexpect text #status | Waiting\ntap #pulse\nexpect text #status | Relay online.',
  previewRetries: '2', previewMinutes: '15' });

const relayGoal = 'Players must tap twice to restore the relay. Keep Waiting after one tap. After two taps show exactly Channel secured. Keep the existing page and controls unchanged.';

test('a missing cinematic event goes through source review, staged Vite, the QA Lead and a real clip on both exits',
  { skip: !nativeVite || !chrome || !process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE || !process.env.GAMEBRAIN_TEST_FFMPEG,
    timeout: 200_000 }, async t => {
  // Real native Codex transport and build. Only the local model answers are scripted.
  const model = 'cinema-review:fixture';
  const forwarded = [];
  const local = createServer(async (req, res) => {
    const data = [];
    for await (const part of req) data.push(part);
    const reply = value => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    if (req.url === '/api/tags') return reply({ models: [{ name: model, size: 10, digest: 'b'.repeat(64) }] });
    if (req.url === '/api/show') return reply({ details: { format: 'gguf' }, capabilities: ['completion'] });
    if (req.url !== '/api/chat') return res.writeHead(404).end();
    const request = JSON.parse(Buffer.concat(data));
    forwarded.push(JSON.parse(request.messages[1].content));
    const before = "  const previous = charge;\n  charge = ready ? Math.min(charge + 1, 3) : 0;\n  update(ready ? undefined : 'Pulse lost. Tune to channel 7 and try again. Signal charge 0 / 3.');";
    // The first edit leaves the radio silent only after Skip.
    const fixing = forwarded.at(-1).question.startsWith('Repair the return');
    const after = `  if (window.GameBrainCinematics?.active) return;
${before}
  if (previous < 3 && charge === 3) window.GameBrainCinematics?.play('signal.restored')?.then(exit => {
    const radio = document.createElement('button');
    radio.textContent = 'Call rescue';
    radio.onclick = () => {
      ${fixing ? '' : "if (exit === 'ended') "}radio.textContent = 'Rescue online.';
      window.GameBrainCinematics?.reportMove?.('Call rescue', radio.textContent);
    };
    document.body.append(radio);
  });`;
    return reply({ done: true, done_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({
      summary: 'Play only on crossing to three. The game waits for input. The modal holds controls until the clip ends or is skipped.',
      before, after, check: 'Tune to 7, send three pulses, then try a fourth without restarting the clip.' }) } });
  }).listen(0, '127.0.0.1');
  await once(local, 'listening');
  t.after(() => new Promise(resolve => local.close(resolve)));
  // Close the live Canvas and its outstanding requests before the Studio
  // fixture waits for the HTTP server to drain.
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  t.after(() => browser.close());
  const app = await studio(t, browserBuildSpecialist, model, false, 'http://127.0.0.1:' + local.address().port);
  const { workspace, project, base, origin, cookie, send, post, tick, store, models } = app;
  await prepareVite(workspace);
  const file = join(workspace, 'station.mjs');
  const before = await readFile(file, 'utf8');
  assert.doesNotMatch(before, /GameBrainCinematics/u);
  const { child } = await app.handoff(await post(app.route, app.fields()));
  const { build, play } = await app.attach(await app.build(child));
  const original = play.split('/').at(-2);
  const editor = play.replace(/play$/u, 'cinematics');
  const review = base + '/workbench/source-review';
  const fields = { cinematic: original, scopeId: app.fields().expectedScopeId, fingerprint: webBuildFingerprint(build),
    paths: 'station.mjs', eventName: 'signal.restored', moment: 'The third pulse restores the signal on channel 7.' };
  for (const bad of [{ scopeId: randomUUID() }, { fingerprint: 'wrong' }, { eventName: 'x()' }, { moment: '' }]) {
    assert.ok([400, 409].includes((await send(review, { ...fields, ...bad })).status));
  }
  await promisify(exec)('ffmpeg -v error -f lavfi -i testsrc2=size=160x90:rate=12 -t 2 -threads 1 -c:v libx264 scene.mp4', { cwd: app.root });
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Private signal footage', file: 'scene.mp4',
    label: 'Station film' })).split('#version-');
  await post(asset + '/versions/' + versionId + '/pin', { projectId: project });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + editor);
  const link = page.getByRole('link', { name: /Ask the source specialist/u });
  assert.equal(await link.getAttribute('href'), review + '?cinematic=' + original);
  await page.goto(origin + await link.getAttribute('href'));
  await page.fill('[name=moment]', fields.moment);
  await page.fill('[name=eventName]', fields.eventName);
  await page.getByText('Browse project files').tap();
  await page.getByText('station.mjs', { exact: true }).tap();
  await page.getByText('Propose and build in one mission').tap();
  await page.selectOption('[name=profile]', 'phone');
  await page.fill('[name=previewObjective]', 'Select channel 7\nTap Send a pulse 3 times');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByText('Draft edit and preview').tap();
  await page.waitForURL('**/missions/*');
  const path = new URL(page.url()).pathname;
  const details = () => store.missions.details(project, path.split('/').at(-1));
  assert.equal(details().state, 'draft');
  assert.equal(forwarded.length, 0);
  await post(path + '/authorize', { mode: 'yolo', reviewed: details().reviewKey });
  await page.reload();
  assert.equal(await page.locator('[data-add-scene]').count(), 0);
  for (let i = 0; i < 5; i++) {
    await tick(); await tick();
    const task = details().tasks[i];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
  }
  assert.equal(forwarded.length, 1);
  assert.deepEqual(forwarded[0].files.map(item => item.path), ['station.mjs']);
  assert.match(forwarded[0].question, /third pulse.*\n.*play\('signal.restored'\).*pause gameplay.*skip or error/u);
  assert.doesNotMatch(JSON.stringify(forwarded), /Private signal footage|scene\.mp4|radio-dialogue/u);
  const qa = details().tasks.at(-1);
  const report = store.browserQaJobs.get(project, qa.delivery_id);
  assert.equal(report.outcome, 'passed', qa.answer);
  assert.deepEqual(report.steps.at(-1), { operation: 'expect event', value: 'signal.restored' });
  assert.equal(report.steps.length, 5);
  assert.deepEqual(models.at(-1).expectedResult, report.steps.at(-1));
  assert.equal((await send(editor + '?eventReport=' + report.id)).status, 409);
  await page.locator('.preview-progress').getByText('Add a clip at signal.restored').tap({ timeout: 15_000 });
  await page.waitForURL('**/cinematics?eventReport=*');
  assert.equal(await page.inputValue('[name=event0]'), 'signal.restored');
  await page.selectOption('[name=clip0]', versionId);
  await page.fill('[name=label]', 'Signal returns');
  await page.getByText('Save and play').tap();
  await page.waitForURL('**/canvas?revision=*');
  const savedGame = new URL(page.url()).searchParams.get('revision');
  const cut = store.revisionWebBuild(project, savedGame).build;
  assert.equal(cut.cinematic.revisionId, report.revisionId);
  const game = page.frameLocator('iframe.web-player');
  const pulse = game.locator('#pulse');
  const video = game.locator('#gb-cinematic video');
  for (const skip of [false, true]) {
    await pulse.tap();
    assert.match(await game.locator('#status').innerText(), /Pulse lost/u);
    await game.locator('#frequency').selectOption('7');
    await pulse.tap(); await pulse.tap();
    assert.equal(await video.count(), 0);
    await pulse.tap();
    await video.waitFor();
    if (skip) await game.locator('#gb-skip').tap();
    await video.waitFor({ state: 'detached' });
    assert.equal(await game.locator('#status').innerText(), 'Signal restored.');
    await pulse.tap();
    assert.equal(await video.count(), 0);
    await game.locator('#reset').tap();
    assert.equal(await game.locator('#status').innerText(), 'Signal charge 0 / 3');
  }
  assert.deepEqual(errors, []);
  const inspect = route => store.missions.details(project, route.split('/').at(-1));
  const returnPath = base + '/workbench/browser-qa';
  const check = page.locator('.lc-return-check');
  await check.locator('summary').first().tap();
  await check.locator('[name=move]').fill('Reset station');
  await check.locator('[name=outcome]').fill('Signal charge 0 / 3');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const form = await check.locator('form').evaluate(node => Object.fromEntries(new FormData(node)));
  assert.equal(form.reportId, report.id);
  assert.equal(form.revisionId, savedGame);
  for (const bad of [{ scopeId: randomUUID() }, { manifestSha256: 'changed' }, { revisionId: original,
    manifestSha256: webBuildFingerprint(build) }, { outcome: 'Ready\ntap #pulse' }, { move: 'x"] | 23,25' }]) {
    assert.ok([400, 409].includes((await send(returnPath, { ...form, ...bad })).status));
  }
  await check.getByText('Draft both checks').tap();
  await page.waitForURL('**/missions/*');
  const exitMission = new URL(page.url()).pathname;
  assert.equal(inspect(exitMission).state, 'draft');
  assert.equal(await post(returnPath, form), exitMission);
  assert.equal((await send(returnPath, { ...form, move: 'Send a pulse' })).status, 409);
  async function runCheck(route) {
    if (inspect(route).state === 'draft') await post(route + '/authorize', { mode: 'yolo', reviewed: inspect(route).reviewKey });
    await tick(); await tick();
    const task = inspect(route).tasks[0];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    return store.browserQaJobs.get(project, task.delivery_id);
  }
  const result = await runCheck(exitMission);
  assert.equal(result.outcome, 'passed', JSON.stringify(result.cinematicReturn));
  assert.equal(result.passed, 2);
  assert.equal(result.cinematicReturn.event, fields.eventName);
  assert.deepEqual(result.cinematicReturn.trials, [{ skip: false }, { skip: true }]);
  assert.equal(result.manifestSha256, webBuildFingerprint(cut));
  assert.deepEqual(result.steps, []);
  await page.reload();
  const panel = page.locator('.exit-report');
  assert.match(await panel.innerText(), /Watch · Passed.*Skip · Passed/su);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const qaReport = base + '/workbench/browser-qa?revision=' + savedGame + '&report=' + result.id;
  assert.match(await (await send(qaReport)).text(), /Return to play passed · 2 of 2 exits/u);
  const discuss = await panel.getByText('Review with the transition team').getAttribute('href');
  assert.equal((await send(editor + '?returnReport=' + result.id)).status, 409);
  await page.goto(origin + discuss);
  assert.equal(await page.inputValue('[name=transition]'), 'signal.restored');
  assert.equal(await page.inputValue('[name=nextAction]'), 'Reset station');
  assert.match(await page.inputValue('#return-to-play [name=question]'), /Watch · The expected change.*Skip · The expected change/su);
  const auto = await post(returnPath, { ...form, requestId: randomUUID(), start: 'yes', outcome: 'Signal restored.' });
  assert.equal(inspect(auto).state, 'ready');
  const stale = await runCheck(auto);
  assert.equal(stale.outcome, 'failed');
  assert.equal(stale.passed, 0);
  for (const trial of stale.cinematicReturn.trials) assert.match(trial.problem, /already visible/u);
  // Review first, then ask the builder to try the already inspected edit.
  const proposal = await post(review, fields);
  await post(proposal + '/authorize', { mode: 'yolo', reviewed: inspect(proposal).reviewKey });
  await tick(); await tick();
  const [chosen] = inspect(proposal).tasks;
  assert.equal(chosen.run_state, 'completed', chosen.answer);
  assert.match(await (await send(proposal)).text(), /name="eventCheck" value="signal.restored"/u);
  const preview = proposal + '/tasks/' + chosen.id + '/source-preview';
  const input = { scopeId: fields.scopeId, requestId: randomUUID(), builder: browserBuildSpecialist.id, profile: 'phone',
    plan: 'select #frequency | 7\ntap #pulse\ntap #pulse\ntap #pulse' };
  assert.equal((await send(preview, { ...input, eventCheck: 'different.event' })).status, 409);
  assert.equal((await send(preview, { ...input, plan: 'expect text #status | Ready' })).status, 409);
  const staged = await post(preview, { ...input, eventCheck: fields.eventName });
  await post(staged + '/authorize', { mode: 'yolo', reviewed: inspect(staged).reviewKey });
  for (let i = 0; i < 4; i++) await tick();
  const replay = store.browserQaJobs.get(project, inspect(staged).tasks.at(-1).delivery_id);
  assert.equal(replay.outcome, 'passed');
  assert.deepEqual(replay.steps, report.steps);
  assert.equal(forwarded.length, 2);
  const brief = await page.locator('#return-to-play form').evaluate(node => Object.fromEntries(new FormData(node)));
  const teamPath = await post(new URL(page.url()).pathname, brief);
  const team = inspect(teamPath);
  assert.equal(team.tasks.length, 5);
  const source = JSON.parse(team.tasks[0].input).specialistWork.canvasSource;
  assert.equal(source.canvasReference.revisionId, savedGame);
  assert.match(team.goal, /Watch · The expected change.*Skip · The expected change.*Reset station/su);
  assert.deepEqual(source.canvasReference.tests.map(item => item.id), [result.id]);
  assert.deepEqual(source.canvasReference.tests[0].exits, ['Watch passed', 'Skip passed']);
  assert.doesNotMatch(JSON.stringify(team.tasks[0].input), /station\.mjs|scene\.mp4|#pulse|private signal footage/iu);
  const previous = models.length;
  for (let i = 0; i < team.tasks.length; i++) {
    await tick(); await tick();
    const task = inspect(teamPath).tasks[i];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
  }
  const packets = models.slice(previous);
  assert.equal(packets.length, 5);
  assert.match(packets[0].missionGoal, /Watch · The expected change.*Skip · The expected change.*Reset station/su);
  assert.doesNotMatch(JSON.stringify(packets), /station\.mjs|scene\.mp4|#pulse|private signal footage/iu);
  const advice = JSON.parse(inspect(teamPath).tasks.at(-1).lead_proposal);
  assert.deepEqual(advice.options.map(item => item.returnCue.label), ['Reset the station', 'Chime · Reset the station']);
  const fault = await runCheck(await post(returnPath, { ...form, requestId: randomUUID(), move: 'Call rescue', outcome: 'Rescue online.' }));
  assert.equal(fault.passed, 1, JSON.stringify(fault.cinematicReturn));
  assert.ok(fault.cinematicReturn.trials[1].problem);
  const retest = returnPath + '/' + fault.id + '/retest';
  assert.equal((await send(retest + '?preview=' + replay.id)).status, 409);
  await page.goto(origin + retest);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByText('Ask the source specialist').tap();
  await page.waitForURL('**/source-review?*');
  assert.match(await page.locator('.cinematic-source').innerText(), /Watch passed, Skip failed.*Call rescue.*Rescue online/su);
  await page.fill('[name=paths]', fields.paths);
  await page.getByText('Propose and build in one mission').tap();
  assert.equal(await page.locator('[name=plan]').count(), 0);
  const repairFields = await page.locator('.cinematic-source').evaluate(node => Object.fromEntries(new FormData(node)));
  assert.equal((await send(review, { ...repairFields, previewAction: 'draft', plan: 'tap #reset' })).status, 409);
  assert.equal((await send(review, { ...repairFields, cinematic: original, fingerprint: fields.fingerprint })).status, 409);
  await page.getByText('Draft edit and preview').tap();
  await page.waitForURL('**/missions/*');
  const fixing = new URL(page.url()).pathname;
  assert.equal(inspect(fixing).tasks.length, 3);
  await post(fixing + '/authorize', { mode: 'yolo', reviewed: inspect(fixing).reviewKey });
  for (let i = 0; i < 3; i++) {
    await tick(); await tick();
    const task = inspect(fixing).tasks[i];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
  }
  assert.match(forwarded.at(-1).question, /Watch passed, Skip failed/u);
  assert.ok(forwarded.at(-1).question.includes(fault.cinematicReturn.trials[1].problem));
  assert.deepEqual(Object.keys(forwarded.at(-1)).sort(), ['files', 'proposeChange', 'question']);
  assert.deepEqual(forwarded.at(-1).files, forwarded[0].files);
  assert.doesNotMatch(forwarded.at(-1).question, /scene\.mp4|#pulse|Private signal footage|radio-dialogue/u);
  const repaired = store.browserQaJobs.get(project, inspect(fixing).tasks.at(-1).delivery_id);
  assert.equal(repaired.exit_repair, fault.id);
  assert.equal(repaired.outcome, 'passed');
  assert.deepEqual(repaired.steps, report.steps);
  assert.equal((await send(returnPath + '/' + result.id + '/retest?preview=' + repaired.id)).status, 409);
  // A separate preview of the reviewed proposal also has to keep this exact check.
  const separate = fixing + '/tasks/' + inspect(fixing).tasks[0].id + '/source-preview';
  const frozen = { builder: browserBuildSpecialist.id, requestId: randomUUID(), scopeId: fields.scopeId };
  assert.equal((await send(separate, frozen)).status, 409);
  assert.equal((await send(separate, { ...frozen, repairExit: result.id })).status, 409);
  const queued = inspect(await post(separate, { ...frozen, repairExit: fault.id }));
  assert.equal(queued.state, 'draft');
  const locked = JSON.parse(queued.tasks.at(-1).input).browserQa;
  assert.equal(locked.exitRepair, fault.id);
  assert.deepEqual(locked.steps, report.steps);
  await page.reload();
  await page.getByText('Reuse scenes and retest').first().tap();
  await page.waitForURL('**/retest?preview=*');
  const restore = await page.locator('form:has([name=previewId])').evaluate(node => Object.fromEntries(new FormData(node)));
  assert.equal((await send(retest, { ...restore, manifestSha256: 'stale' })).status, 409);
  await page.getByText('Save with original scenes').tap();
  await page.waitForURL('**/retest#game-*');
  const restored = new URL(page.url()).hash.slice(6);
  assert.equal(await post(retest, restore), retest + '#game-' + restored);
  const later = store.revisionWebBuild(project, restored).build;
  assert.deepEqual(later.cinematic.cues, cut.cinematic.cues);
  assert.equal(later.cinematic.revisionId, repaired.revisionId);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByText('Draft same check').tap();
  await page.waitForURL('**/missions/*');
  const corrected = new URL(page.url()).pathname;
  const fixed = await runCheck(corrected);
  assert.equal(fixed.passed, 2, JSON.stringify(fixed.cinematicReturn));
  assert.deepEqual(fixed.cinematicReturn.baseline.trials, fault.cinematicReturn.trials);
  assert.equal(fixed.cinematicReturn.baseline.id, fault.id);
  assert.equal(fixed.cinematicReturn.reportId, repaired.id);
  assert.equal(fixed.profile, 'phone');
  await page.reload();
  assert.match(await panel.innerText(), /Game source.*Watch · Still passes.*Skip · Fixed/su);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await firstTimePlayer({ app, page, browser, fixed, fault, returnPath, panel, inspect });
  assert.deepEqual(errors, []);
  assert.deepEqual(store.revisionWebBuild(project, savedGame).build, cut);
  assert.equal(await readFile(file, 'utf8'), before);
  assert.deepEqual(store.revisionWebBuild(project, original).build, build);
  assert.deepEqual(store.catalog(), []);
});

async function firstTimePlayer({ app, page, browser, fixed, fault, returnPath, panel, inspect }) {
  const { origin, send, post, models, tick, project, store } = app;
  const desk = returnPath + '/' + fixed.id + '/first-play';
  const earlier = returnPath + '/' + fault.id + '/first-play';
  const invite = report => ({ revisionId: report.revisionId, manifestSha256: report.manifestSha256 });
  const request = (action, token, fields = {}) => send('/first-play', { action, token, ...fields }, false);
  const feedback = store.returnFeedback;
  async function access(path, report) {
    assert.equal(await post(path, invite(report)), path);
    const text = await (await send(path)).text();
    const key = text.match(/\/first-play#([\w-]{32})/u)[1];
    const start = await (await request('start', key)).json();
    assert.equal(start.event, 'signal.restored');
    assert.doesNotMatch(JSON.stringify(start), /Rescue|station\.mjs|signal footage|cinematicReturn|reportId|manifestSha256|#pulse|expected/i);
    return start;
  }
  assert.equal((await send(desk, invite(fault))).status, 409);
  assert.ok([302, 303, 401, 403].includes((await send(desk, invite(fixed), false)).status));
  const old = await access(earlier, fault);
  const reply = { reaction: 'stuck', observation: 'I kept trying the call button.', exit: 'skipped', muted: 'false' };
  assert.equal((await request('send', old.token, { ...reply, reportId: fixed.id })).status, 200);
  assert.equal((await request('send', old.token, reply)).status, 410);
  const [past] = feedback.list(fault);
  assert.equal(past.qa, 'QA · Skip failed');
  assert.equal(feedback.list(fixed).length, 0);
  const left = await access(desk, fixed);
  assert.equal((await request('leave', left.token)).status, 200);
  assert.equal(feedback.list(fixed).length, 0);
  await panel.getByText('Invite a first-time player').tap();
  await page.waitForURL(origin + desk);
  await page.getByText('Create single-use link').tap();
  const link = await page.locator('[data-link]').inputValue();
  const guest = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  guest.setDefaultTimeout(8000);
  await guest.goto(link);
  assert.equal(new URL(guest.url()).hash, '');
  await guest.locator('[data-start]').tap();
  const game = guest.frameLocator('iframe');
  await game.locator('#frequency').selectOption('7');
  assert.equal((await request('start', new URL(link).hash.slice(1))).status, 410);
  const asset = await guest.locator('iframe').getAttribute('src');
  assert.doesNotMatch(await guest.locator('body').innerText(), /Call rescue|QA|Rescue online|station\.mjs|I kept trying|Signal returns/u);
  for (let i = 0; i < 3; i++) await game.locator('#pulse').tap();
  await game.locator('#gb-skip').tap();
  await game.getByRole('button', { name: 'Call rescue' }).tap();
  await game.getByText('Rescue online.').waitFor();
  await guest.locator('[data-finish]').tap();
  assert.match(await guest.locator('[data-exit]').innerText(), /Skip/u);
  const include = guest.locator('[data-include]');
  assert.equal(await include.isChecked(), false);
  await include.check();
  await guest.getByLabel('I guessed').check();
  const note = 'I guessed because the rescue control looked like a message.';
  await guest.locator('textarea').fill(note);
  assert.ok(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await guest.getByRole('button', { name: 'Share response' }).tap();
  await guest.getByText(/Response shared/u).waitFor();
  await guest.close();
  assert.ok([404, 410].includes((await send(asset, undefined, false)).status));
  const [first] = feedback.list(fixed);
  assert.match(first.move, /^Call rescue → Rescue online\./u);
  assert.equal(first.qa, 'QA · Skip passed');
  await page.reload();
  const responses = page.locator('#responses');
  await responses.getByText('I guessed', { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await responses.locator('summary').tap();
  assert.match(await responses.innerText(), /QA · Skip passed.*I guessed.*QA · Skip failed.*I kept trying/su);
  const base = app.base;
  const key = 'return.' + first.id;
  const direct = base + '?guest=' + key + '#guest-review';
  const inbox = page.locator('#guest-review');
  const reviewLink = await responses.getByText('Review with the transition team').getAttribute('href');
  assert.ok(!(await (await send(base)).text()).includes(note));
  assert.ok(!(await (await send(direct, undefined, false)).text()).includes(note));
  assert.ok([302, 303, 401, 403].includes((await send(base + '/guest-review', { guest: key, action: 'aside' }, false)).status));
  assert.equal((await send(base + '/guest-review', { guest: key, action: 'aside', report: fault.id })).status, 400);
  await page.goto(origin + '/studio?view=attention');
  assert.ok(!(await page.content()).includes(note));
  await page.getByText('Review 2 private responses').tap();
  await inbox.locator('blockquote').waitFor();
  assert.ok((await inbox.innerText()).includes(note));
  assert.doesNotMatch(await inbox.innerText(), /I kept trying/u);
  assert.match(await inbox.innerText(), /QA · Skip passed/u);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await inbox.getByText('Review with the transition team').getAttribute('href'), reviewLink);
  await inbox.getByText('Review with the transition team').tap();
  await page.waitForURL('**/cinematics?*#return-to-play');
  const form = page.locator('#return-to-play form');
  const selected = form.locator('[name=exitReplyId]');
  assert.equal(await selected.isChecked(), false);
  const endpoint = new URL(page.url()).pathname;
  const draft = await form.evaluate(node => Object.fromEntries(new FormData(node)));
  assert.equal(draft.exitReportId, fixed.id);
  assert.equal(draft.exitReplyId, undefined);
  const without = await post(endpoint, draft);
  assert.doesNotMatch(JSON.stringify(inspect(without)), /I guessed because|I kept trying/u);
  const unshared = models.length;
  for (let i = 0; i < 10; i++) await tick();
  assert.equal(models.length - unshared, 5);
  assert.doesNotMatch(JSON.stringify(models.slice(unshared)), /I guessed because|I kept trying/u);
  await selected.check();
  const share = await form.evaluate(node => Object.fromEntries(new FormData(node)));
  assert.equal(share.exitReplyId, first.id);
  assert.equal((await send(endpoint, share)).status, 409);
  share.requestId = randomUUID();
  for (const bad of [{ exitReplyId: past.id }, { exitReportId: '' }, { exitReportId: fault.id }]) {
    assert.equal((await send(endpoint, { ...share, ...bad })).status, 409);
  }
  const next = await access(desk, fixed);
  assert.equal((await request('send', next.token, { reaction: 'stuck', observation: 'I missed the channel.' })).status, 200);
  assert.equal(feedback.list(fixed)[0].qa, 'No matching path');
  const sent = await post(endpoint, share);
  const mission = inspect(sent);
  assert.equal(mission.tasks.length, 5);
  const source = JSON.parse(mission.tasks[0].input).specialistWork.canvasSource;
  assert.equal(source.exitReplyId, first.id);
  assert.equal(source.canvasReference.revisionId, fixed.revisionId);
  const before = models.length;
  for (let i = 0; i < 5; i++) {
    await tick(); await tick();
    const task = inspect(sent).tasks[i];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
  }
  const packets = models.slice(before);
  assert.equal(packets.length, 5);
  assert.ok(packets[0].sourcePost.text.includes(note));
  assert.match(packets[0].sourcePost.text, /QA · Skip passed.*Game reported.*Call rescue → Rescue online/su);
  assert.doesNotMatch(JSON.stringify(packets), /I kept trying|I missed the channel|scene\.mp4|#pulse|station\.mjs/u);
  assert.match(inspect(sent).tasks[3].answer, /what the player thought.*What did you expect/su);
  assert.ok(!JSON.stringify(packets).includes(new URL(link).hash.slice(1)));
  assert.equal(store.browserQaJobs.get(project, fixed.id).passed, 2);
  await page.goto(origin + desk);
  const selectedNote = responses.locator('article').filter({ hasText: note });
  assert.equal(await selectedNote.getByText('Team discussion · Cues proposed').getAttribute('href'), sent);
  assert.equal(await responses.getByText('Try both cues in the game').count(), 1);
  assert.doesNotMatch(await (await send(earlier)).text(), /Try both cues in the game|I guessed because/u);
  const compare = selectedNote.getByText('Try both cues in the game');
  assert.ok(await compare.evaluate(node => getComputedStyle(node).color !== getComputedStyle(node).backgroundColor));
  const tryBoth = await compare.getAttribute('href');
  await page.goto(origin + direct);
  assert.equal(await inbox.getByText('Open team discussion').getAttribute('href'), sent);
  assert.match(await inbox.locator('.guest-advice').innerText(), /Editor.*Call rescue.*Sound Effects Designer.*caption/su);
  assert.equal(await inbox.getByText('Try both cues in the game').getAttribute('href'), tryBoth);
  await inbox.getByText('Try both cues in the game').tap();
  await page.waitForURL('**/cinematics/returns?*');
  const setup = page.locator('#choose-cues');
  assert.equal(await setup.locator('[name=event]').inputValue(), 'signal.restored');
  assert.equal(await setup.locator('[name=fromMission]').inputValue(), mission.id);
  assert.equal(await setup.locator('[name=landmark]').inputValue(), 'Call rescue');
  await setup.locator('[name=name]').fill('Find the radio');
  await setup.getByText('Create playable comparison').tap();
  await page.waitForURL('**/comparisons/*');
  const pairId = new URL(page.url()).pathname.split('/').at(-1);
  const pair = store.comparisons.cuePair(project, pairId);
  assert.equal(pair.revisionId, fixed.revisionId);
  assert.equal(pair.event, 'signal.restored');
  assert.equal(pair.visual.label, 'Call rescue');
  assert.equal(pair.audio.label, 'Chime · Call rescue');
  assert.equal(store.comparisons.get(project, pairId).verdict, null);
  assert.equal(store.comparisons.firstPlays.list(project, pairId).length, 0);
  await page.goto(origin + direct);
  assert.equal(await inbox.getByText('Reopen cue comparison').getAttribute('href'), base + '/comparisons/' + pairId);
  await inbox.getByRole('button', { name: 'Set aside' }).tap();
  await inbox.getByText('Set aside (1)').waitFor();
  assert.match(await inbox.innerText(), /I missed the channel/u);
  assert.doesNotMatch(await inbox.innerText(), /Open team discussion|Reopen cue comparison/u);
  await inbox.getByText('Set aside (1)').tap();
  await inbox.getByRole('button', { name: 'Reopen' }).tap();
  await page.waitForURL(origin + direct);
  assert.equal(store.guestReview.read(project).pending, 3);
  await post(base + '/guest-review', { guest: key, action: 'aside' });
  const archive = join(app.root, 'backup');
  const relocated = join(app.root, 'restored');
  await backupStudio(app.state, archive);
  const manifest = await restoreStudioBackup(archive, relocated);
  assert.equal(manifest.schema, studioSchemaVersion);
  const restored = openStudio(join(relocated, 'studio.sqlite'), { stateDirectory: relocated });
  try {
    const report = restored.browserQaJobs.get(project, fixed.id);
    assert.equal(restored.guestReview.read(project, { guest: key }).selected.aside, 1);
    assert.equal(restored.guestReview.read(project).pending, 2);
    assert.deepEqual(restored.returnFeedback.get(report, first.id), first);
    assert.deepEqual(restored.returnFeedback.list(restored.browserQaJobs.get(project, fault.id)), [past]);
    const builds = createWebBuilds({ storageDirectory: join(relocated, 'web-builds') });
    await builds.verify(restored.revisionWebBuild(project, fixed.revisionId).build);
  } finally { restored.close(); }
}

test('a plain language preview assigns the team and the QA Lead checks the result without manual steps',
  { skip: !chrome, timeout: 500_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
  const app = await studio(t, portableSpecialist, model, true);
  const { project, workspace, base, store, send, post, fields, tick, worker, models } = app;
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const route = base + '/workbench/source-review';
  const input = { ...correctionFields(fields().expectedScopeId), plan: '', sourceLead: 'yes',
    question: relayGoal,
    previewObjective: 'Tap the Pulse button twice. Read the status after the second tap.', previewExpected: 'Channel secured.' };
  for (const invalid of [{ previewExpected: '' }, { previewObjective: '' }, { previewExpected: 'x\ny' },
    { previewOutcome: 'script' }, { plan: 'expect visible #pulse' }]) {
    assert.equal((await send(route, { ...input, ...invalid })).status, 400);
  }
  const path = await submitTeamOnPhone(app, route, input);
  const details = (mission = path) => store.missions.details(project, mission.split('/').at(-1));
  const step = async (index, mission) => {
    await tick(); await tick();
    const task = details(mission).tasks[index];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    return task;
  };
  assert.deepEqual(details().tasks.map(item => item.action), ['plan', 'plan', 'build', 'test', 'plan']);
  for (const i of [0, 1, 2]) await step(i);
  assert.equal(details().previewStatus.message, 'Inspecting the game controls');
  const inspect = await step(3);
  assert.ok(JSON.parse(inspect.browser_qa_controls).some(item => item.selector === '#pulse'));
  assert.equal(details().previewStatus.message, 'QA Lead is planning the player actions');
  const lead = await step(4);
  const proposal = JSON.parse(lead.browser_qa_proposal);
  t.diagnostic((model || 'Fixture') + ' · QA Lead ' + JSON.stringify(proposal.steps));
  const expected = [{ operation: 'tap', selector: '#pulse' }, { operation: 'tap', selector: '#pulse' },
    { operation: 'expect text', selector: '#status', value: input.previewExpected }];
  assert.deepEqual(proposal.steps, expected);
  assert.equal(models.at(-1).objective, input.previewObjective);
  assert.doesNotMatch(JSON.stringify(models.at(-1)), /hud\.js|rules\.js|window\.threshold|sha256|workspace/u);
  assert.equal(details().tasks.length, 6);
  assert.equal((await send(path + '/tasks/' + lead.id + '/qa-playtest', {})).status, 409);
  await post(path + '/pause', {});
  assert.equal(await worker.tick(), false);
  await post(path + '/resume', {});
  const checked = await step(5);
  assert.equal(checked.browser_qa_outcome, 'passed', checked.answer);
  assert.match(details().previewStatus.message, /Playtest passed/u);
  const html = await (await send(path)).text();
  assert.match(html, /Draft apply and retest/u);
  assert.match(html, /Draft apply mission/u);
  assert.doesNotMatch(html, /Draft this playtest/u);
  const apply = await post(path + '/tasks/' + checked.id + '/apply-preview', {});
  assert.equal(details(apply).state, 'draft');
  await post(apply + '/authorize', { mode: 'yolo', reviewed: details(apply).reviewKey });
  for (const i of [0, 1, 2]) await step(i, apply);
  const replay = details(apply).tasks.at(-1);
  assert.equal(replay.browser_qa_outcome, 'passed', replay.answer);
  assert.deepEqual(store.browserQaJobs.get(project, replay.delivery_id).steps, expected);
  assert.equal(models.filter(packet => packet.expectedResult).length, 1);
  assert.deepEqual(store.catalog(), []);
});

async function checkRebuiltMenu(app, missionPath, report, steps, originalPage) {
  const { project, workspace, base, store, post, approveApply } = app;
  const read = path => readFile(join(workspace, path), 'utf8');
  assert.equal(await read('rules.js'), 'window.threshold = 1;\n');
  assert.equal(await read('hud.js'), 'window.message = "Signal restored.";\n');
  const draft = await post(missionPath + '/tasks/' + report.id + '/apply-preview', {});
  const applied = await approveApply(draft, 6);
  assert.ok(applied.complete, JSON.stringify(applied.tasks.map(task => task.answer)));
  const replay = store.browserQaJobs.get(project, applied.tasks[2].delivery_id);
  assert.equal(replay.outcome, 'passed');
  assert.deepEqual(replay.steps, steps);
  assert.equal(await read('index.html'), originalPage);
  assert.equal(await read('rules.js'), 'window.threshold = 2;\n');
  assert.equal(await read('hud.js'), 'window.message = "Channel secured.";\n');
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const [name, value] = app.cookie.split('=');
    await page.context().addCookies([{ name, value, url: app.origin }]);
    await page.goto(app.origin + base + '/revisions/' + replay.revisionId + '/play');
    const game = page.frameLocator('iframe');
    const pulse = game.getByRole('button', { name: 'Pulse', exact: true });
    const status = game.locator('output');
    await pulse.tap();
    await pulse.tap();
    assert.equal(await status.innerText(), 'Waiting');
    await game.getByRole('combobox', { name: 'Channel' }).selectOption('7');
    await pulse.tap();
    assert.equal(await status.innerText(), 'Waiting');
    await pulse.tap();
    assert.equal(await status.innerText(), 'Channel secured.');
  } finally { await browser.close(); }
}

for (const automatic of [true, false]) test('a preview can play named controls without IDs but skips ambiguous, hidden and unsafe names · ' +
  (automatic ? 'lead assignments' : 'owner assignments'), { skip: !chrome, timeout: 500_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
  const app = await studio(t, portableSpecialist, model, true);
  const { project, workspace, base, store, fields, tick, models } = app;
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const originalPage = `<!doctype html>
    <label>Channel <select aria-label="Channel"><option value="2">Two</option><option value="7">Seven</option></select></label>
    <button aria-label="Pulse">♫</button><output>Waiting</output>
    <button>Repeat</button><button>Repeat</button><button hidden>Hidden</button>
    <button>Choice | decoy</button><button>Do &gt;&gt; not match</button>
    <button aria-hidden="true">Hidden role</button><button disabled>Locked</button>
    <script src="rules.js"></script><script src="hud.js"></script><script>
    let count = 0; document.querySelector('button').onclick = () => {
      if (document.querySelector('select').value === '7' && ++count === window.threshold)
        document.querySelector('output').textContent = window.message;
    };</script>`;
  await writeFile(join(workspace, 'index.html'), originalPage);
  const input = { ...correctionFields(fields().expectedScopeId, model), plan: '', question: relayGoal,
    ...(automatic ? { sourceLead: 'yes' } : model && { instruction1: 'Change only window.message from "Signal restored." to "Channel secured." Keep the period.' }),
    previewObjective: 'Select Seven in Channel\nTap Pulse twice', previewExpected: 'Channel secured.' };
  const path = await submitTeamOnPhone(app, base + '/workbench/source-review', input);
  const tasks = () => store.missions.details(project, path.split('/').at(-1)).tasks;
  const offset = Number(automatic);
  for (let i = 0; i < 3 + offset; i++) {
    await tick(); await tick();
    const task = tasks()[i];
    if (automatic && i === 0) t.diagnostic(task.answer ?? task.last_error);
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
  }
  if (automatic) {
    assert.deepEqual(models[0].playtest, { actions: [{ action: 'Select Seven in Channel', count: 1 }, { action: 'Tap Pulse', count: 2 }],
      expectedText: 'Channel secured.' });
    assert.deepEqual(JSON.parse(tasks()[1].source_change).team.map(member => member.path), ['rules.js', 'hud.js']);
  }
  assert.ok(tasks()[2 + offset].browser_qa_controls, tasks()[2 + offset].answer);
  const controls = JSON.parse(tasks()[2 + offset].browser_qa_controls);
  const channel = 'role=combobox[name="Channel"]', pulse = 'role=button[name="Pulse"]';
  assert.deepEqual(controls.map(control => control.selector), [channel, pulse, 'role=button[name="Locked"]', 'output']);
  assert.deepEqual(controls[2].operations, ['expect visible']);
  for (let i = 0; i < 4; i++) await tick();
  const report = tasks()[4 + offset];
  assert.ok(report, tasks()[3 + offset].last_error);
  const { steps, observedText } = store.browserQaJobs.get(project, report.delivery_id);
  t.diagnostic((model || 'Fixture') + ' · QA Lead ' + JSON.stringify(steps));
  assert.deepEqual(steps, [{ operation: 'select', selector: channel, value: '7' },
    { operation: 'tap', selector: pulse }, { operation: 'tap', selector: pulse },
    { operation: 'expect text', selector: 'output', value: input.previewExpected }]);
  assert.equal(report.browser_qa_outcome, 'passed', report.answer + ' Observed ' + observedText);
  assert.ok(models.at(-1).controls.every(control => !('id' in control) && !('selector' in control)));
  if (automatic) {
    await checkRebuiltMenu(app, path, report, steps, originalPage);
    assert.equal(models.filter(model => model.playtest).length, 1);
    assert.equal(models.filter(model => model.expectedResult).length, 1);
  }
  assert.deepEqual(store.catalog(), []);
});

test('crowded menus keep the original controls and status before filling the remaining slots', { skip: !chrome }, async t => {
  const { project, workspace, base, store, post, fields, tick } = await studio(t, portableSpecialist);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const html = join(workspace, 'index.html');
  const buttons = Array.from({ length: 24 }, (_, i) => '<button>Option ' + i + '</button>').join('');
  await writeFile(html, (await readFile(html, 'utf8')) + buttons);
  const input = { ...correctionFields(fields().expectedScopeId), plan: '', previewObjective: 'Tap Pulse twice',
    previewExpected: 'Channel secured.' };
  const path = await post(base + '/workbench/source-review', input);
  for (let i = 0; i < 10; i++) await tick();
  const { tasks } = store.missions.details(project, path.split('/').at(-1));
  const controls = JSON.parse(tasks[2].browser_qa_controls);
  assert.equal(controls.length, 24);
  assert.deepEqual(controls.slice(0, 2).map(control => control.selector), ['#pulse', '#status']);
  assert.equal(controls.at(-1).selector, 'role=button[name="Option 21"]');
  assert.equal(tasks[4].browser_qa_outcome, 'passed', tasks[4].answer);
});

test('a preview can use a sole canvas while skipping duplicate names beyond the scan limit', { skip: !chrome }, async t => {
  const { project, workspace, base, store, post, fields, tick } = await studio(t, portableSpecialist);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  await writeFile(join(workspace, 'index.html'), `<!doctype html>
    <canvas tabindex="0"></canvas><p role="status">Waiting</p>
    <output>One</output><output>Two</output><button>Double</button>
    ${'<button hidden>Unused</button>'.repeat(260)}<button>Double</button><button id="restart">Restart</button>
    <script src="rules.js"></script><script src="hud.js"></script><script>
    document.querySelector('canvas').onkeydown = event => { if (event.key === 'Enter') console.log(window.message); };
    </script>`);
  const input = { ...correctionFields(fields().expectedScopeId), plan: '', previewObjective: 'Press Enter',
    previewOutcome: 'log', previewExpected: 'Channel secured.' };
  const path = await post(base + '/workbench/source-review', input);
  for (let i = 0; i < 10; i++) await tick();
  const { tasks } = store.missions.details(project, path.split('/').at(-1));
  assert.deepEqual(JSON.parse(tasks[2].browser_qa_controls).map(c => c.selector), ['#restart', 'canvas', '[role="status"]']);
  assert.equal(tasks[4].browser_qa_outcome, 'passed', tasks[4].answer);
  assert.deepEqual(store.browserQaJobs.get(project, tasks[4].delivery_id).steps,
    [{ operation: 'press', selector: 'canvas', value: 'Enter' }, { operation: 'expect log', value: input.previewExpected }]);
});

test('a planned preview retains the first scenario for repairs and stops on a substituted test', { skip: !chrome, timeout: 120_000 }, async t => {
  const { project, workspace, base, store, send, post, fields, tick, worker, models, scope } = await studio(t, portableSpecialist);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const route = base + '/workbench/source-review';
  const input = { ...correctionFields(fields().expectedScopeId), plan: '', previewObjective: 'Tap Pulse twice', previewExpected: 'Relay online.' };
  const limited = store.missions.saveScope(project, { ...scope, agentIds: scope.agentIds.filter(id => id !== 'gamebrain-ollama-specialist') });
  assert.equal((await send(route, { ...input, scopeId: limited })).status, 409);
  input.scopeId = store.missions.saveScope(project, scope);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const run = async count => { for (let i = 0; i < count * 2; i++) await tick(); };
  const corrupt = await post(route, input);
  const finish = store.ollamaJobs.finish;
  const tamper = t.mock.method(store.ollamaJobs, 'finish', function (id, token, result, at) {
    result.data.browserQaProposal.steps.at(-1).value = 'Channel secured.';
    return finish.call(this, id, token, result, at);
  });
  await run(4);
  tamper.mock.restore();
  const rejected = details(corrupt);
  assert.equal(rejected.tasks.length, 4);
  assert.match(rejected.tasks.at(-1).last_error, /QA plan did not match/u);
  assert.equal(await worker.tick(), false);
  input.requestId = randomUUID();
  const path = await post(route, input);
  assert.equal(await post(route, input), path);
  assert.equal((await send(route, { ...input, previewExpected: 'Different' })).status, 409);
  await run(5);
  const failed = details(path).tasks[4];
  assert.equal(failed.browser_qa_outcome, 'failed', failed.answer);
  assert.equal(details(path).tasks.length, 8);
  await run(3);
  const result = details(path);
  assert.equal(result.tasks[7].browser_qa_outcome, 'passed', result.tasks[7].answer);
  assert.equal(result.tasks.filter(step => step.browser_qa_proposal).length, 1);
  assert.equal(models.filter(packet => packet.expectedResult).length, 2);
  const original = JSON.parse(failed.input).browserQa;
  const retry = JSON.parse(result.tasks[7].input).browserQa;
  assert.deepEqual(retry.steps, original.steps);
  assert.equal(retry.profile, original.profile);
  assert.equal(retry.steps.at(-1).value, input.previewExpected);
  assert.equal((await send(path + '/tasks/' + result.tasks[0].id + '/source-change', {})).status, 409);
  const apply = await post(path + '/tasks/' + result.tasks[7].id + '/apply-preview', {});
  assert.deepEqual(JSON.parse(details(apply).tasks[2].input).browserQa.steps, original.steps);
  assert.deepEqual(store.catalog(), []);
});

test('repair a team preview by changing only the failing assignment under one approval', { skip: !chrome, timeout: 480_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
  const { project, base, workspace, fields, store, send, post, worker, tick } = await studio(t, portableSpecialist, model);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const read = () => Promise.all(['rules.js', 'hud.js'].map(name => readFile(join(workspace, name), 'utf8')));
  const original = await read();
  const input = correctionFields(fields().expectedScopeId, model);
  const route = base + '/workbench/source-review';
  for (const bad of [{ plan: '' }, { previewRetries: '9' }, { previewMinutes: '90' }]) {
    assert.equal((await send(route, { ...input, ...bad })).status, 400);
  }
  const path = await post(route, input);
  const details = value => store.missions.details(project, (value ?? path).split('/').at(-1));
  assert.equal(await post(route, input), path);
  assert.equal((await send(route, { ...input, previewRetries: '3' })).status, 409);
  const advance = async index => {
    await tick();
    await tick();
    const task = details().tasks[index];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    return task;
  };
  const initial = await advance(0);
  const proposal = JSON.parse(initial.source_change);
  t.diagnostic('Initial team edits ' + JSON.stringify(proposal.changes.map(edit => edit.after)));
  await advance(1);
  const first = await advance(2);
  assert.equal(first.browser_qa_outcome, 'failed', first.answer);
  const failed = store.browserQaJobs.get(project, first.delivery_id);
  const findingId = first.browser_finding_id;
  assert.ok(findingId);
  assert.equal(failed.passed, 3);
  assert.equal(details().tasks.length, 6);
  assert.equal(details().previewStatus.revisionId, failed.revisionId);
  assert.equal((await send(path + '/tasks/' + initial.id + '/source-change', {})).status, 409);
  assert.equal((await send(path + '/tasks/' + initial.id + '/source-preview', { ...input, requestId: randomUUID() })).status, 409);
  assert.equal((await send(path + '/tasks/' + initial.id + '/browser-candidate', {})).status, 409);
  await post(path + '/pause', {});
  assert.equal(await worker.tick(), false);
  await post(path + '/resume', {});
  const fixed = await advance(3);
  const correction = JSON.parse(fixed.source_change);
  const request = JSON.parse(fixed.input).sourceReview.correction;
  assert.equal(request.feedback.observedText, failed.observedText);
  assert.equal(request.feedback.firstFailed, 'expect text #status | Relay online.');
  assert.equal(correction.diagnosis.index, 1);
  assert.deepEqual(correction.changes[0], proposal.changes[0]);
  assert.notEqual(correction.changes[1].resultHash, proposal.changes[1].resultHash);
  t.diagnostic(correction.diagnosis.guidance + ' · ' + correction.changes[1].after);
  const applyRoute = path + '/tasks/' + fixed.id + '/source-change';
  assert.equal((await send(applyRoute, {})).status, 409);
  await advance(4);
  const last = await advance(5);
  assert.equal(last.browser_qa_outcome, 'passed', last.answer);
  assert.equal(details().tasks.length, 6);
  const passed = store.browserQaJobs.get(project, last.delivery_id);
  assert.deepEqual(passed.steps, failed.steps);
  assert.equal(passed.profile, failed.profile);
  assert.notEqual(passed.manifestSha256, failed.manifestSha256);
  assert.notEqual(passed.revisionId, failed.revisionId);
  assert.deepEqual(await read(), original);
  assert.equal(store.projectDetails(project).revisions.length, 2);
  assert.equal(details().previewStatus.revisionId, passed.revisionId);
  assert.equal(details().previewStatus.findingId, findingId);
  const finding = store.workbench.details(project, findingId);
  assert.deepEqual(finding.retests.map(item => [item.report_id, item.result]), [[passed.id, 'passed']]);
  const html = await (await send(path)).text();
  assert.match(html, /Kept from previous preview/u);
  assert.match(html, /QA lead selected hud\.js/u);
  assert.match(html, /Game showed/u);
  assert.match(html, /Read the lead’s suggestion/u);
  assert.equal(html.match(/Draft apply mission/gu).length, 1);
  assert.equal(html.match(/Draft apply and retest/gu).length, 1);
  assert.equal((await send(path + '/tasks/' + first.id + '/apply-preview', {})).status, 409);
  assert.equal((await send(path + '/tasks/' + fixed.id + '/apply-preview', {})).status, 409);
  const retest = path + '/tasks/' + last.id + '/apply-preview';
  const apply = await post(retest, {});
  assert.equal(await post(retest, {}), apply);
  assert.notEqual(await post(applyRoute, {}), apply);
  assert.deepEqual(details(apply).tasks.map(task => task.action), ['improve', 'build', 'test']);
  assert.deepEqual(JSON.parse(details(apply).tasks[0].input).sourceChange, correction);
  assert.match(await (await send(apply)).text(), /Passing preview report/u);
  assert.equal(details(apply).state, 'draft');
  assert.equal(await worker.tick(), false);
  await post(apply + '/authorize', { mode: 'yolo', reviewed: details(apply).reviewKey });
  await tick();
  await tick();
  const applied = details(apply).tasks[0];
  assert.equal(applied.run_state, 'completed', applied.last_error ?? applied.answer);
  assert.deepEqual(await read(), original.map((text, i) => text.replace(correction.changes[i].before, () => correction.changes[i].after)));
  for (const i of [1, 2]) {
    await tick(); await tick();
    const task = details(apply).tasks[i];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
  }
  const rebuilt = store.browserQaJobs.get(project, details(apply).tasks[2].delivery_id);
  const result = store.revisionWebBuild(project, rebuilt.revisionId).build;
  const candidate = store.revisionWebBuild(project, passed.revisionId).build;
  assert.equal(rebuilt.outcome, 'passed');
  assert.notEqual(result.id, candidate.id);
  assert.equal(result.provenance.sourceSha256, candidate.provenance.sourceSha256);
  assert.equal(result.provenance.stagedChange, undefined);
  assert.deepEqual(result.provenance.from.files, JSON.parse(applied.applied_files));
  assert.deepEqual(rebuilt.steps, failed.steps);
  assert.equal(rebuilt.profile, failed.profile);
  assert.equal(details(apply).previewStatus.revisionId, rebuilt.revisionId);
  assert.equal(store.projectDetails(project).revisions.length, 3);
  assert.deepEqual(store.workbench.details(project, findingId).retests.map(item => item.report_id).sort(), [passed.id, rebuilt.id].sort());
  assert.throws(() => store.publish(project, rebuilt.revisionId), /Record acceptance/u);
  const done = await (await send(apply)).text();
  for (const link of ['/revisions/' + rebuilt.revisionId + '/listing-preview', '/revisions/' + rebuilt.revisionId + '/council',
    '/marketing?revision=' + rebuilt.revisionId + '#launch-team']) {
    assert.ok(done.includes('href="' + base + link + '"'), link);
    assert.equal((await send(base + link)).status, 200, link);
  }
  assert.deepEqual(store.catalog(), []);
  const revision = base + '/revisions/' + rebuilt.revisionId;
  assert.equal((await send(revision + '/publish', {})).status, 409);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'Repeated both taps on the saved project.' });
  assert.deepEqual(store.catalog(), []);
  await post(revision + '/publish', {});
  const [release] = store.catalog();
  const published = await (await send('/releases/' + release.id + '/export', undefined, false)).json();
  assert.equal(published.revision, JSON.parse(details(apply).tasks[2].input).browserQa.revisionLabel);
  const undo = await post(apply + '/tasks/' + applied.id + '/undo-source', { reason: 'Return to original game.' });
  await post(undo + '/authorize', { mode: 'yolo', reviewed: details(undo).reviewKey });
  await tick(); await tick();
  assert.deepEqual(await read(), original);
  for (const [i, file] of ['rules.js', 'hud.js'].entries()) {
    const asset = await send('/play-assets/' + release.id + '/' + file, undefined, false);
    assert.equal(asset.status, 200);
    assert.equal(await asset.text(), original[i].replace(correction.changes[i].before, () => correction.changes[i].after));
  }
  await post(base + '/withdraw', { releaseId: release.id });
  assert.deepEqual(store.catalog(), []);
});

for (const limit of ['the exact deadline', 'time after dispatch', 'attempts', 'mismatched receipt']) {
  test('automatic preview repairs stop on ' + limit, { skip: !chrome, timeout: 120_000 }, async t => {
    const { workspace, base, fields, store, project, tick, post, send, setClock, worker } = await studio(t, portableSpecialist);
    await prepareRelay(workspace, ['rules.js', 'hud.js']);
    const input = correctionFields(fields().expectedScopeId);
    const path = await post(base + '/workbench/source-review', { ...input, sourceLead: 'yes',
      previewRetries: limit === 'time after dispatch' ? '2' : '1', plan: input.plan.replace('Relay online.', 'No matching text.') });
    const details = () => store.missions.details(project, path.split('/').at(-1));
    if (limit === 'mismatched receipt') {
      const finish = store.browserQaJobs.finish;
      t.mock.method(store.browserQaJobs, 'finish', function (id, token, result, at) {
        result.data.browserQa.manifestSha256 = 'a'.repeat(64);
        return finish.call(this, id, token, result, at);
      });
    }
    for (let i = 0; i < 8; i++) await tick();
    const first = details().tasks[3];
    if (limit === 'mismatched receipt') {
      assert.equal(first.run_state, 'failed');
      assert.match(first.last_error, /did not match the staged preview/u);
      assert.equal(details().tasks.length, 4);
    } else {
      assert.equal(first.browser_qa_outcome, 'failed');
      assert.equal(details().tasks.length, 7);
      const retry = JSON.parse(details().tasks[4].input).sourceReview;
      assert.deepEqual(retry.team, JSON.parse(details().tasks[1].source_change).team);
      assert.equal(retry.leadTaskId, undefined);
      const deadline = Date.parse(details().ready_at) + Number(input.previewMinutes) * 60_000;
      assert.ok(Number.isFinite(deadline));
      if (limit === 'the exact deadline') {
        setClock(deadline);
        assert.equal(await worker.tick(), false);
        assert.equal(details().tasks[4].run_state, 'cancelled');
        assert.equal(store.projectDetails(project).revisions.length, 1);
      } else {
        if (limit === 'time after dispatch') setClock(deadline - 1);
        for (let i = 0; i < 6; i++) await tick();
        assert.equal(details().tasks.length, 7);
        assert.match(details().previewStatus.message, limit === 'attempts' ? /Repair limit reached/u : /Repair time expired/u);
        assert.equal(store.projectDetails(project).revisions.length, 2);
        assert.deepEqual(store.workbench.details(project, first.browser_finding_id).retests.map(item => item.result), ['failed']);
        assert.equal((await send(path + '/tasks/' + details().tasks[4].id + '/source-change', {})).status, 409);
      }
    }
    assert.equal(await worker.tick(), false);
    assert.doesNotMatch(await (await send(path)).text(), /Draft apply mission/u);
    assert.deepEqual(store.catalog(), []);
  });
}

test('a failed replay leaves a private rebuilt game, finding and undo path for the applied team',
  { skip: !chrome, timeout: 100_000 }, async t => {
  const { workspace, state, base, fields, store, project, tick, post, send } = await studio(t, portableSpecialist);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  // Simulate an exporter producing a different game on the second run with identical source files.
  const exporter = join(workspace, 'export.mjs');
  const flag = join(state, 'simulate-export-regression');
  await writeFile(exporter, (await readFile(exporter, 'utf8')) +
    "import { existsSync, writeFileSync } from 'node:fs'; if (existsSync(" + JSON.stringify(flag) +
    ")) writeFileSync(join(process.argv[2], 'hud.js'), 'window.message = \"Export failed.\";');");
  const files = () => Promise.all(['rules.js', 'hud.js'].map(name => readFile(join(workspace, name), 'utf8')));
  const before = await files();
  const input = correctionFields(fields().expectedScopeId);
  const path = await post(base + '/workbench/source-review', { ...input, plan: input.plan.replace('Relay online.', 'Channel secured.') });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const run = async count => { for (let i = 0; i < count * 2; i++) await tick(); };
  await run(3);
  const passed = details(path).tasks.at(-1);
  assert.equal(passed.browser_qa_outcome, 'passed', passed.answer);
  const apply = await post(path + '/tasks/' + passed.id + '/apply-preview', {});
  await post(apply + '/authorize', { mode: 'yolo', reviewed: details(apply).reviewKey });
  await run(1);
  const saved = await files();
  assert.notDeepEqual(saved, before);
  await writeFile(flag, 'Simulate a broken export for this test only.');
  await run(2);
  const { tasks, previewStatus } = details(apply);
  const replay = tasks.at(-1);
  assert.equal(replay.browser_qa_outcome, 'failed', replay.answer ?? replay.last_error);
  assert.equal(replay.run_state, 'completed');
  assert.ok(previewStatus.findingId);
  assert.match(previewStatus.message, /Review the failed check/u);
  assert.equal(store.browserQaJobs.get(project, replay.delivery_id).observedText, 'Export failed.');
  const original = store.revisionWebBuild(project, details(path).previewStatus.revisionId).build;
  const rebuilt = store.revisionWebBuild(project, previewStatus.revisionId).build;
  assert.equal(original.provenance.sourceSha256, rebuilt.provenance.sourceSha256);
  assert.notEqual(webBuildFingerprint(original), webBuildFingerprint(rebuilt));
  assert.equal((await send(base + '/workbench/' + previewStatus.findingId)).status, 200);
  const html = await (await send(apply)).text();
  assert.match(html, /Play rebuilt project/u);
  assert.match(html, /Undo this edit/u);
  assert.match(html, /The edit remains in your project/u);
  assert.doesNotMatch(html, /Prepare launch copy|Preview listing/u);
  assert.deepEqual(await files(), saved);
  const undo = await post(apply + '/tasks/' + tasks[0].id + '/undo-source', { reason: 'Restore prior behavior after a failed export.' });
  await post(undo + '/authorize', { mode: 'yolo', reviewed: details(undo).reviewKey });
  await run(1);
  assert.deepEqual(await files(), before);
  assert.deepEqual(store.catalog(), []);
});

test('apply a passing preview only under fresh scope and stop on source, pipeline or receipt drift',
  { skip: !chrome, timeout: 160_000 }, async t => {
  const { workspace, base, fields, store, project, tick, post, send, worker, scope } = await studio(t, portableSpecialist);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const fieldsForPreview = correctionFields(fields().expectedScopeId);
  const preview = await post(base + '/workbench/source-review', { ...fieldsForPreview, sourceLead: 'yes',
    previewRetries: '', plan: fieldsForPreview.plan.replace('Relay online.', 'Channel secured.') });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  for (let i = 0; i < 8; i++) await tick();
  const test = details(preview).tasks.at(-1);
  assert.equal(test.browser_qa_outcome, 'passed', test.answer);
  const route = preview + '/tasks/' + test.id + '/apply-preview';
  const stale = await post(route, {});
  store.missions.saveScope(project, { ...scope, actions: ['plan', 'improve', 'build'] });
  assert.equal((await send(route, {})).status, 409);
  store.missions.saveScope(project, scope);
  assert.equal((await send(stale + '/authorize', { mode: 'yolo', reviewed: details(stale).reviewKey })).status, 409);
  const dispatch = async () => {
    const apply = await post(route, {});
    assert.notEqual(apply, stale);
    await post(apply + '/authorize', { mode: 'yolo', reviewed: details(apply).reviewKey });
    return apply;
  };
  const editedFiles = () => Promise.all(['rules.js', 'hud.js'].map(path => readFile(join(workspace, path), 'utf8')));
  const before = await editedFiles();
  for (const file of ['index.html', 'gamebrain-pipeline.json']) {
    const apply = await dispatch();
    const path = join(workspace, file);
    const original = await readFile(path, 'utf8');
    await writeFile(path, original + '\n');
    await tick(); await tick();
    const task = details(apply).tasks[0];
    assert.equal(task.run_state, 'failed', task.answer);
    assert.match(task.answer, /working source no longer matches|portable web pipeline changed/u);
    assert.deepEqual(await editedFiles(), before);
    assert.equal(await worker.tick(), false);
    await writeFile(path, original);
  }
  for (const [stage, jobs, damage, reason] of [
    [0, store.sourceReviewJobs, data => data.sourceApplied.files.pop(), /saved project files/u],
    [1, store.portableEngines, data => { data.browserBuild.provenance.sourceSha256 = '0'.repeat(64); }, /rebuild receipt/u],
    [2, store.browserQaJobs, data => { data.browserQa.passed = 0; }, /complete replay/u]
  ]) {
    const apply = await dispatch();
    const finish = jobs.finish;
    const mock = t.mock.method(jobs, 'finish', function (id, token, result, at) {
      damage(result.data);
      return finish.call(this, id, token, result, at);
    });
    for (let i = 0; i <= stage; i++) { await tick(); await tick(); }
    mock.mock.restore();
    if (stage < 2) await tick();
    const stopped = details(apply).tasks[Math.min(stage + 1, 2)];
    assert.equal(stopped.run_state, 'failed', stopped.answer);
    assert.match(stopped.last_error ?? stopped.answer, reason);
    assert.equal(await worker.tick(), false);
    assert.equal(store.projectDetails(project).revisions.length, 1);
    assert.deepEqual(store.catalog(), []);
  }
});

test('source delegation honors scope, draft approval, changed inputs and incomplete handoffs', async t => {
  const { workspace, base, fields, send, post, store, project, models, tick, worker, scope } = await studio(t, portableSpecialist);
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  const route = base + '/workbench/source-review';
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const form = { paths: 'rules.js\nhud.js', sourceTeam: 'yes', sourceLead: 'yes', scopeId: fields().expectedScopeId,
    question: 'Two pulses to show Channel secured.' };
  const without = store.missions.saveScope(project, { ...scope, agentIds: scope.agentIds.filter(id => id !== 'gamebrain-ollama-studio-lead') });
  assert.equal((await send(route, { ...form, scopeId: without })).status, 409);
  assert.equal((await send(route + '/files', { scopeId: without, suggest: 'yes' })).status, 409);
  assert.doesNotMatch(await (await send(route)).text(), /Let the Main Studio Agent assign/u);
  const policy = { ...scope, mode: 'mission' };
  const old = store.missions.saveScope(project, policy);
  const stale = await post(route, { ...form, scopeId: old });
  const scopeId = store.missions.saveScope(project, { ...policy, actions: ['plan', 'build'] });
  assert.notEqual(scopeId, old);
  assert.equal((await send(stale + '/authorize', { mode: 'mission', reviewed: details(stale).reviewKey })).status, 409);
  const draft = await post(route, { ...form, scopeId });
  assert.equal(details(draft).state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.equal(models.length, 0);
  await post(draft + '/authorize', { mode: 'mission', reviewed: details(draft).reviewKey });
  const file = join(workspace, 'hud.js');
  const original = await readFile(file, 'utf8');
  await writeFile(file, original + '\n');
  await tick();
  await tick();
  assert.match(details(draft).tasks[0].answer, /shortlist changed/u);
  assert.equal(models.length, 0);
  await writeFile(file, original);
  const broken = await post(route, { ...form, scopeId });
  const finish = store.ollamaJobs.finish;
  const partial = t.mock.method(store.ollamaJobs, 'finish', function (id, token, result, at) {
    result.data.sourceDelegation.team[1].path = 'export.mjs';
    return finish.call(this, id, token, result, at);
  });
  await post(broken + '/authorize', { mode: 'mission', reviewed: details(broken).reviewKey });
  await tick();
  await tick();
  partial.mock.restore();
  await tick();
  const [, stopped] = details(broken).tasks;
  assert.equal(stopped.run_state, 'failed');
  assert.ok(!stopped.source_change && !stopped.delivery_id);
  assert.deepEqual(store.projectDetails(project).revisions, []);
  assert.equal(await readFile(file, 'utf8'), original);
});

test('Main Studio Agent chooses a team from a shortlist and drives one private playable preview', { timeout: 400_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
  const app = await studio(t, portableSpecialist, model, true);
  const { workspace, base, fields, send, post, store, project, models, tick, worker } = app;
  await prepareRelay(workspace, ['rules.js', 'hud.js']);
  await writeFile(join(workspace, 'private-token.js'), 'excluded');
  const route = base + '/workbench/source-review';
  const input = { scopeId: fields().expectedScopeId, sourceTeam: 'yes', sourceLead: 'yes', requestId: randomUUID(),
    paths: 'hud.js\nrules.js\nindex.html', previewAction: 'start', builder: portableSpecialist.id,
    question: relayGoal,
    ...(chrome && { profile: 'phone', plan: 'tap #pulse\nexpect text #status | Waiting\ntap #pulse\nexpect text #status | Channel secured.' }) };
  assert.equal((await send(route + '/files', { ...input, suggest: 'yes' }, false)).status, 401);
  assert.equal((await send(route, { ...input, paths: 'hud.js' })).status, 400);
  const read = () => Promise.all(['rules.js', 'hud.js', 'index.html'].map(name => readFile(join(workspace, name), 'utf8')));
  const original = await read();
  const path = chrome ? await submitTeamOnPhone(app, route, input) : await post(route, input);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const mission = details(path);
  assert.equal(mission.state, 'ready');
  assert.deepEqual(mission.tasks.map(item => item.action), ['plan', 'plan', 'build', ...(chrome ? ['test'] : [])]);
  assert.equal(mission.previewStatus.message, 'Assigning specialists');
  for (const [i] of mission.tasks.entries()) {
    await tick();
    await tick();
    const task = details(path).tasks[i];
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    if (i === 0) {
      assert.equal(models.length, 1);
      assert.equal(models[0].ownerGoal, input.question);
      assert.deepEqual(models[0].shortlist.map(item => item.path).sort(), ['hud.js', 'index.html', 'rules.js']);
      assert.doesNotMatch(JSON.stringify(models[0]), /excluded|export\.mjs|private-token|sha256/u);
      const progress = await (await send(path + '?previewProgress=1')).json();
      assert.match(progress.message, /^Proposing edits · .+ \+ .+/u);
      assert.doesNotMatch(JSON.stringify(progress), /threshold|rules\.js|hud\.js|window\.message/u);
      await post(path + '/pause', {});
      assert.equal(await worker.tick(), false);
      await post(path + '/resume', {});
    }
  }
  const [lead, edit, build, qa] = details(path).tasks;
  t.diagnostic((model || 'Fixture') + ' · ' + lead.answer);
  const change = JSON.parse(edit.source_change);
  if (model) t.diagnostic(JSON.stringify(change.changes.map(item => [item.file.path, item.before, item.after])));
  assert.deepEqual(change.team.map(item => item.path).sort(), ['hud.js', 'rules.js'], lead.answer);
  assert.equal(new Set(change.team.map(item => item.roleId)).size, 2);
  assert.ok(change.review);
  assert.equal(JSON.parse(edit.input).sourceReview.leadTaskId, lead.id);
  const revision = store.revisionWebBuild(project, JSON.parse(build.input).sourcePreview.revisionId);
  assert.deepEqual(revision.build.provenance.stagedChange.files.map(item => item.file.sha256), change.changes.map(item => item.resultHash));
  if (chrome) assert.equal(qa.browser_qa_outcome, 'passed', qa.answer);
  assert.deepEqual(await read(), original);
  assert.deepEqual(store.catalog(), []);
  const task = path + '/tasks/' + edit.id;
  const second = await post(task + '/source-preview', { ...input, requestId: randomUUID() });
  assert.equal(details(second).state, 'draft');
  const apply = await post(task + '/source-change', {});
  const held = details(apply);
  assert.equal(held.state, 'draft');
  assert.equal(await worker.tick(), false);
  await post(apply + '/authorize', { mode: 'yolo', reviewed: held.reviewKey });
  await tick();
  await tick();
  const applied = details(apply).tasks[0];
  assert.equal(applied.run_state, 'completed', applied.answer);
  const saved = await read();
  const expected = ['rules.js', 'hud.js'].map((path, i) => {
    const replacement = change.changes.find(item => item.file.path === path);
    return original[i].replace(replacement.before, () => replacement.after);
  });
  assert.deepEqual(saved, [...expected, original[2]]);
  assert.match(saved[0], /^window\.threshold\s*=\s*2;?\s*$/u);
  assert.match(saved[1], /^window\.message\s*=\s*(["'])Channel secured\.\1;?\s*$/u);
  const undo = await post(apply + '/tasks/' + applied.id + '/undo-source', { reason: 'Restore the original relay.' });
  await post(undo + '/authorize', { mode: 'yolo', reviewed: details(undo).reviewKey });
  await tick();
  await tick();
  assert.deepEqual(await read(), original);
});

for (const [label, builder] of [['portable web', portableSpecialist], ['Vite', browserBuildSpecialist], ['Godot Web', godotSpecialist]]) {
  const portable = builder === portableSpecialist;
  const godot = builder === godotSpecialist;
  test('preview team edits in ' + label, { skip: (godot && !godotExecutable) || (builder === browserBuildSpecialist && !nativeVite),
    timeout: 300_000 }, async t => {
    const model = portable && process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
    const app = await studio(t, builder, model);
    const { base, store, project, workspace, fields, post, send, tick } = app;
    const route = base + '/workbench/source-review';
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const sources = portable ? ['rules.js', 'hud.js'] : godot ? ['tuning.json', 'station-panel.gd'] : ['station.mjs', 'index.html'];
    const replacements = portable ? [['window.threshold = 1;', 'window.threshold = 2;'], ['Signal restored.', 'Channel secured.']]
      : godot ? [['"pulses": 3', '"pulses": 4'], ['Weather Signal tuning:', 'Relay tuning:']]
      : [['Signal restored.', 'Channel secured.'], ['Send a pulse', 'Link channel']];
    if (portable) {
      await prepareRelay(workspace, sources);
    } else if (godot) await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    else await prepareVite(workspace);
    const plan = portable ? 'tap #pulse\nexpect text #status | Waiting\ntap #pulse\nexpect text #status | Channel secured.'
      : godot ? 'expect log | Relay tuning: channel 7, 4 pulses.'
      : 'expect text #pulse | Link channel\nselect #frequency | 7\ntap #pulse\ntap #pulse\ntap #pulse\nexpect text #status | Channel secured.';
    const read = () => Promise.all(sources.map(file => readFile(join(workspace, file), 'utf8')));
    const originals = await read();
    const expected = originals.map((text, i) => text.replace(...replacements[i]));
    const input = { sourceTeam: 'yes', paths: sources.join('\n'), scopeId: fields().expectedScopeId, requestId: randomUUID(),
      question: 'Update the relay interaction. Follow your file brief exactly and keep all other behavior unchanged.',
      role0: 'gameplay-designer', role1: 'menu-and-hud-specialist', teamPath0: sources[0], teamPath1: sources[1],
      instruction0: model ? 'Change only window.threshold = 1; to window.threshold = 2; so the relay requires two pulses.' : JSON.stringify(replacements[0]),
      instruction1: model ? 'In window.message change only Signal restored. to Channel secured. Keep the quotation marks.' : JSON.stringify(replacements[1]),
      builder: builder.id, previewAction: 'start', ...(godot && { preset: 'Web' }), ...(chrome && { profile: 'phone', plan }) };
    for (const invalid of [{ role1: 'qa-playtest-lead' }, { role1: input.role0 }, { teamPath1: input.teamPath0 }, { instruction1: '' }]) {
      assert.equal((await send(route, { ...input, ...invalid })).status, 400);
    }
    if (portable) {
      await writeFile(join(workspace, 'outside.js'), 'outside');
      assert.equal((await send(route, { ...input, paths: 'rules.js\noutside.js', teamPath1: 'outside.js' })).status, 409);
    }
    const path = chrome && portable ? await submitTeamOnPhone(app, route, input) : await post(route, input);
    const mission = details(path);
    assert.equal(mission.state, 'ready');
    assert.equal(mission.tasks.length, chrome ? 3 : 2);
    for (const [i] of mission.tasks.entries()) {
      await tick();
      await tick();
      const task = details(path).tasks[i];
      assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    }
    const [edit, build, qa] = details(path).tasks;
    const change = JSON.parse(edit.source_change);
    assert.equal(change.changes.length, 2);
    assert.ok(change.review);
    const html = await (await send(path)).text();
    assert.match(html, /QA &amp; Playtest Lead · Advisory review/u);
    assert.doesNotMatch(html, /<script>data<\/script>/u);
    const { revisionId } = JSON.parse(build.input).sourcePreview;
    const { provenance } = store.revisionWebBuild(project, revisionId).build;
    assert.deepEqual(provenance.stagedChange.files.map(item => item.file.sha256), change.changes.map(item => item.resultHash));
    if (chrome) assert.equal(qa.browser_qa_outcome, 'passed', qa.answer);
    assert.deepEqual(await read(), originals);
    assert.deepEqual(store.catalog(), []);
    const taskRoute = path + '/tasks/' + edit.id;
    const preview = { ...input, requestId: randomUUID() };
    await writeFile(join(workspace, sources[1]), originals[1] + '\n');
    assert.equal((await send(taskRoute + '/source-preview', preview)).status, 409);
    await writeFile(join(workspace, sources[1]), originals[1]);
    const draft = await post(taskRoute + '/source-preview', preview);
    assert.equal(details(draft).state, 'draft');
    if (portable) {
      const finish = store.portableEngines.finish;
      const missing = t.mock.method(store.portableEngines, 'finish', function (id, token, result, at) {
        result.data?.browserBuild?.provenance.stagedChange.files.pop();
        return finish.call(this, id, token, result, at);
      });
      await post(draft + '/authorize', { mode: 'yolo', reviewed: details(draft).reviewKey });
      await tick();
      await tick();
      missing.mock.restore();
      const [rejected] = details(draft).tasks;
      assert.equal(rejected.run_state, 'failed');
      assert.match(rejected.last_error, /receipt did not match/u);
      assert.equal(store.projectDetails(project).revisions.length, 1);
      assert.deepEqual(await read(), originals);
    }
    const approve = async path => {
      const held = details(path);
      assert.equal(held.state, 'draft');
      await post(path + '/authorize', { mode: 'yolo', reviewed: held.reviewKey });
      await tick();
      await tick();
      const [task] = details(path).tasks;
      assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
      return task;
    };
    const apply = await post(chrome ? path + '/tasks/' + qa.id + '/apply-preview' : taskRoute + '/source-change', {});
    assert.deepEqual(await read(), originals);
    const applied = await approve(apply);
    assert.deepEqual(await read(), expected);
    if (chrome) {
      for (const index of [1, 2]) {
        await tick(); await tick();
        const task = details(apply).tasks[index];
        assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
      }
      const checked = details(apply).tasks.at(-1);
      assert.equal(checked.browser_qa_outcome, 'passed', checked.answer);
      const report = store.browserQaJobs.get(project, checked.delivery_id);
      const fresh = store.revisionWebBuild(project, report.revisionId).build.provenance;
      assert.notEqual(report.revisionId, revisionId);
      assert.equal(fresh.sourceSha256, provenance.sourceSha256);
      assert.equal(fresh.from.candidateRevisionId, revisionId);
      assert.deepEqual(fresh.from.files, JSON.parse(applied.applied_files));
    }
    assert.match(await (await send(apply)).text(), /Undo this edit/u);
    const undo = await post(apply + '/tasks/' + applied.id + '/undo-source', { reason: 'Return to the original relay.' });
    await approve(undo);
    assert.deepEqual(await read(), originals);
    t.diagnostic([model || 'Fixture', label, ...change.changes.map(edit => edit.startedMs + '–' + edit.finishedMs + 'ms')].join(' · '));
  });
}

for (const godot of [false, true]) {
  const leadModel = process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
  test('local leads assign, build and play ' + (godot ? 'Godot Web' : 'Three.js'),
    { skip: !leadModel || !chrome || (godot ? !godotExecutable : !nativeVite), timeout: 550_000 }, async t => {
    const builder = godot ? godotSpecialist : browserBuildSpecialist;
    const app = await studio(t, builder, leadModel, true);
    const { workspace, base, store, project, fields, tick, post } = app;
    if (godot) await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    else await prepareVite(workspace);
    const files = godot ? ['tuning.json', 'station-panel.gd'] : ['station.mjs', 'index.html'];
    const read = () => Promise.all(files.map(path => readFile(join(workspace, path), 'utf8')));
    const originals = await read();
    const input = { scopeId: fields().expectedScopeId, requestId: randomUUID(), builder: builder.id, paths: files.join('\n'),
      sourceLead: 'yes', sourceTeam: 'yes', previewAction: 'start', profile: 'phone', previewExpected: 'Channel secured.',
      ...(godot ? { preset: 'Web', previewOutcome: 'log', previewReady: 'Weather Signal station panel ready.', previewExpected: 'Signal restored.',
        question: 'Require four pulses instead of three. Rename the Send a pulse button to Link channel. Keep channel 7 and the success message unchanged.',
        previewObjective: ['Press Tab', 'Press Enter', 'Press ArrowDown twice', 'Press Enter', 'Press Tab', 'Press Enter four times'].join('\n') }
        : { question: 'Rename the Send a pulse button to Link channel. Change the success message from Signal restored. to Channel secured. Keep channel 7 and the three pulses unchanged.',
          previewObjective: 'Choose channel 7\nTap Link channel three times' }) };
    const path = await post(base + '/workbench/source-review', input);
    const tasks = () => store.missions.details(project, path.split('/').at(-1)).tasks;
    for (let i = 0; i < 6; i++) {
      await tick(); await tick();
      const task = tasks()[i];
      if (i === 0) t.diagnostic(task.answer ?? task.last_error);
      assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
      if (i === 1) t.diagnostic(JSON.stringify(JSON.parse(task.source_change).changes.map(edit => [edit.before, edit.after])));
    }
    const preview = tasks()[5];
    const report = store.browserQaJobs.get(project, preview.delivery_id);
    t.diagnostic(JSON.stringify(report.steps));
    assert.equal(report.outcome, 'passed', preview.answer);
    assert.deepEqual(await read(), originals);
    const apply = await post(path + '/tasks/' + preview.id + '/apply-preview', {});
    const saved = await app.approveApply(apply, 6);
    assert.ok(saved.complete, JSON.stringify(saved.tasks.map(task => task.answer)));
    const replay = store.browserQaJobs.get(project, saved.tasks[2].delivery_id);
    assert.deepEqual(replay.steps, report.steps);
    assert.equal(replay.outcome, 'passed');
    const expected = godot ? [originals[0].replace('"pulses": 3', '"pulses": 4'), originals[1].replace('Send a pulse', 'Link channel')]
      : [originals[0].replace('Signal restored.', 'Channel secured.'), originals[1].replace('Send a pulse', 'Link channel')];
    assert.deepEqual(await read(), expected);
    assert.deepEqual(store.catalog(), []);
  });

  test('QA Lead maps a preview scenario to ' + (godot ? 'Godot Web' : 'Vite'),
    { skip: !chrome || (godot && !godotExecutable), timeout: 180_000 }, async t => {
    const builder = godot ? godotSpecialist : browserBuildSpecialist;
    const { workspace, base, store, project, scope, tick, post, worker } = await studio(t, builder);
    if (godot) await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    else await prepareVite(workspace);
    const paths = godot ? 'tuning.json' : nativeVite ? 'station.mjs' : 'index.html';
    const scopeId = store.missions.saveScope(project, { ...scope, mode: 'mission' });
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const approve = async path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const proposal = await post(base + '/workbench/source-review', { question: 'Adjust the relay.', paths, proposeChange: 'yes' });
    await approve(proposal);
    await tick(); await tick();
    const origin = details(proposal).tasks[0];
    const input = { scopeId, builder: builder.id, requestId: randomUUID(), profile: 'phone',
      ...(godot ? { preset: 'Web', previewOutcome: 'log', previewExpected: 'Signal restored.', previewReady: 'Weather Signal station panel ready.',
        previewObjective: ['Press Tab', 'Press Enter', 'Press ArrowDown twice', 'Press Enter', 'Press Tab', 'Press Enter four times'].join('\n') }
        : { previewExpected: 'Channel secured.', previewObjective: nativeVite ? 'Choose channel 7\nTap Pulse three times' : 'Tap Pulse' }) };
    const path = await post(proposal + '/tasks/' + origin.id + '/source-preview', input);
    assert.equal(details(path).state, 'draft');
    assert.equal(await worker.tick(), false);
    await approve(path);
    for (const index of [0, 1, 2, 3]) {
      await tick(); await tick();
      const task = details(path).tasks[index];
      assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    }
    const replay = details(path).tasks[3];
    const report = store.browserQaJobs.get(project, replay.delivery_id);
    t.diagnostic(JSON.stringify(report.steps));
    assert.equal(report.outcome, 'passed', replay.answer);
    assert.equal(report.steps.at(-1).value, input.previewExpected);
    const apply = await post(path + '/tasks/' + replay.id + '/apply-preview', {});
    assert.equal(details(apply).state, 'draft');
    assert.deepEqual(JSON.parse(details(apply).tasks[2].input).browserQa.steps, report.steps);
    assert.deepEqual(store.catalog(), []);
  });

  test(`retry a staged preview in ${godot ? 'Godot Web' : 'Vite'} and follow the repair on a phone`,
    { skip: !chrome || (godot && !godotExecutable), timeout: 180_000 }, async t => {
    const builder = godot ? godotSpecialist : browserBuildSpecialist;
    const { base, store, project, workspace, post, tick, origin, cookie, scope } = await studio(t, builder);
    if (godot) store.missions.saveScope(project, { ...scope, mode: 'mission' });
    if (godot) await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    else await prepareVite(workspace);
    const paths = godot ? 'tuning.json' : nativeVite ? 'station.mjs' : 'index.html';
    const original = await readFile(join(workspace, paths), 'utf8');
    const plan = godot ? 'expect log | Weather Signal tuning: channel 7, 5 pulses.'
      : [...(nativeVite ? ['select #frequency | 7', 'tap #pulse', 'tap #pulse'] : []), 'tap #pulse', 'expect text #status | Relay online.'].join('\n');
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const approve = async path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      const review = base + '/workbench/source-review';
      if (godot) {
        const proposal = await post(review, { paths, proposeChange: 'yes', question: 'Try a different pulse.' });
        await approve(proposal);
        await tick(); await tick();
        await page.goto(origin + proposal);
        await page.getByText('Preview without applying', { exact: true }).tap();
      } else {
        await page.goto(origin + review);
        await page.getByLabel('Relative paths').fill(paths);
        await page.getByLabel('Review question').fill('Use the response from my playtest.');
        await page.getByText('Propose and build in one mission', { exact: true }).tap();
      }
      await page.getByLabel('Preview builder').selectOption(builder.id);
      await page.getByText('Check the preview automatically (optional)', { exact: true }).tap();
      await page.getByLabel('Browser profile').selectOption('phone');
      await page.getByLabel('Playtest steps').fill(plan);
      const repairs = page.getByLabel('After a failed playtest');
      assert.equal(await repairs.inputValue(), '');
      await repairs.selectOption('1');
      await page.getByRole('button', { name: godot ? 'Draft playable preview' : 'Start edit and preview · Scoped YOLO' }).tap();
      const panel = page.getByRole('region', { name: 'Preview progress' });
      await panel.waitFor();
      const path = new URL(page.url()).pathname;
      if (godot) {
        assert.equal(details(path).state, 'draft');
        await approve(path);
        await page.reload();
      }
      let navigations = 0;
      page.on('framenavigated', () => { navigations++; });
      const count = godot ? 2 : 3;
      for (let i = 0; i < count * 2; i++) await tick();
      const first = details(path).previewStatus;
      assert.match(first.message, /Repair 1 of 1/u);
      await panel.getByText(/Repair 1 of 1/u).waitFor();
      assert.equal(await panel.locator('[data-state]').count(), count + 3);
      const play = panel.getByRole('link', { name: 'Play staged change' });
      assert.equal(await play.getAttribute('href'), base + '/canvas?revision=' + first.revisionId);
      for (let i = 0; i < 6; i++) await tick();
      const result = details(path);
      assert.match(result.previewStatus.message, /Playtest passed/u);
      assert.notEqual(result.previewStatus.revisionId, first.revisionId);
      await panel.getByText(/Playtest passed/u).waitFor();
      await page.getByRole('button', { name: 'Draft apply mission' }).waitFor();
      assert.equal(await page.locator('.mission-steps > li').count(), count + 3);
      assert.equal(await page.getByRole('link', { name: 'Play this attempt' }).count(), 2);
      assert.equal(await play.getAttribute('href'), base + '/canvas?revision=' + result.previewStatus.revisionId);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      assert.equal(navigations, 0);
      assert.equal(await readFile(join(workspace, paths), 'utf8'), original);
      await page.getByRole('button', { name: 'Draft apply and retest' }).tap();
      await page.getByRole('heading', { name: 'Apply preview and retest' }).waitFor();
      const apply = new URL(page.url()).pathname;
      assert.equal(details(apply).state, 'draft');
      assert.equal(await readFile(join(workspace, paths), 'utf8'), original);
      await page.getByRole('button', { name: godot ? 'Approve mission and queue work' : 'Mark ready to dispatch' }).tap();
      await panel.getByText('Checking and applying the preview').waitFor();
      navigations = 0;
      for (const i of [0, 1, 2]) {
        await tick(); await tick();
        const step = details(apply).tasks[i];
        assert.equal(step.run_state, 'completed', step.last_error ?? step.answer);
      }
      const checked = details(apply).tasks[2];
      const target = store.browserQaJobs.get(project, checked.delivery_id);
      assert.equal(target.outcome, 'passed', checked.answer);
      assert.equal(target.profile, 'phone');
      assert.deepEqual(target.steps, JSON.parse(result.tasks.at(-1).input).browserQa.steps);
      assert.notEqual(target.revisionId, result.previewStatus.revisionId);
      assert.notEqual(await readFile(join(workspace, paths), 'utf8'), original);
      await page.getByRole('link', { name: 'Open rebuilt revision' }).waitFor();
      assert.equal(await panel.getByRole('status').textContent(), 'Project rebuilt · Playtest passed');
      assert.equal(await panel.getByRole('link', { name: 'Play rebuilt project' }).getAttribute('href'),
        base + '/canvas?revision=' + target.revisionId);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      assert.equal(navigations, 0);
      assert.deepEqual(store.catalog(), []);
    } finally { await browser.close(); }
  });

  test(`preview one source proposal in ${godot ? 'Godot Web' : 'Vite'} without modifying the project`,
    { skip: godot && !godotExecutable, timeout: 180_000 }, async t => {
    const builder = godot ? godotSpecialist : browserBuildSpecialist;
    const { base, store, project, workspace, fields, post, send, tick, scope, worker } = await studio(t, builder);
    if (godot) await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), workspace, { recursive: true });
    else await prepareVite(workspace);
    const paths = godot ? 'tuning.json' : nativeVite ? 'station.mjs' : 'index.html';
    const file = join(workspace, paths);
    const original = await readFile(file, 'utf8');
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const approve = async path => {
      const draft = details(path);
      assert.equal(draft.state, 'draft');
      await post(path + '/authorize', { mode: 'yolo', reviewed: draft.reviewKey });
    };
    const proposal = await post(base + '/workbench/source-review', { paths, proposeChange: 'yes', question: 'Try a different pulse.' });
    await approve(proposal);
    await tick();
    await tick();
    const [task] = details(proposal).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    const route = proposal + '/tasks/' + task.id + '/source-preview';
    const plan = godot ? 'expect log | Weather Signal tuning: channel 7, 4 pulses.'
      : [...(nativeVite ? ['select #frequency | 7', 'tap #pulse', 'tap #pulse'] : []), 'tap #pulse', 'expect text #status | Channel secured.'].join('\n');
    const preview = () => ({ builder: builder.id, scopeId: fields().expectedScopeId, requestId: randomUUID(),
      ...(godot && { preset: 'Web' }), ...(chrome && { profile: 'phone', plan }) });
    await writeFile(file, original + '\n');
    assert.equal((await send(route, preview())).status, 409);
    await writeFile(file, original);
    const stale = await post(route, preview());
    await writeFile(file, original + '\n');
    await approve(stale);
    await tick();
    await tick();
    assert.equal(details(stale).tasks[0].run_state, 'failed');
    assert.equal(store.projectDetails(project).revisions.length, 0);
    await writeFile(file, original);
    const path = await post(route, preview());
    await approve(path);
    await tick();
    await tick();
    const [built] = details(path).tasks;
    assert.equal(built.run_state, 'completed', built.last_error ?? built.answer);
    const [revision] = store.projectDetails(project).revisions;
    const { build } = store.revisionWebBuild(project, revision.id);
    assert.equal(build.provenance.stagedChange.taskId, task.id);
    assert.equal(build.provenance.stagedChange.file.sha256, JSON.parse(task.source_change).resultHash);
    if (chrome) {
      await tick();
      await tick();
      const check = details(path).tasks[1];
      assert.equal(check.browser_qa_outcome, 'passed', check.answer);
    }
    assert.equal(await readFile(file, 'utf8'), original);
    assert.deepEqual(store.catalog(), []);
    assert.throws(() => store.publish(project, revision.id), /Record acceptance/u);
    const review = base + '/workbench/source-review';
    const policy = { ...scope, mode: 'mission', actions: ['plan', 'build', 'test'] };
    const scopeId = store.missions.saveScope(project, policy);
    const combined = { ...preview(), scopeId, paths, question: 'Try a different pulse.', previewAction: 'draft' };
    const form = await (await send(review)).text();
    assert.match(form, /Draft edit and preview/u);
    assert.doesNotMatch(form, /Start edit and preview/u);
    assert.equal((await send(review, { ...combined, previewAction: 'start' })).status, 409);
    assert.equal((await send(review, { ...combined, builder: 'unknown' })).status, 409);
    const mission = await post(review, combined);
    assert.equal(await post(review, combined), mission);
    assert.equal((await send(review, { ...combined, question: 'Change it again.' })).status, 409);
    const draft = details(mission);
    assert.equal(draft.state, 'draft');
    assert.equal(await worker.tick(), false);
    assert.equal((await send(mission + '/tasks/' + draft.tasks[1].id + '/remove', {})).status, 409);
    assert.equal((await send(mission + '/authorize', { mode: 'mission', reviewed: 'stale' })).status, 409);
    await post(mission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
    for (const _task of draft.tasks) { await tick(); await tick(); }
    const [edit, staged, qa] = details(mission).tasks;
    assert.equal(staged.run_state, 'completed', staged.last_error ?? staged.answer);
    const stage = JSON.parse(staged.input);
    assert.equal(stage.browserCandidate.change, undefined);
    const saved = store.revisionWebBuild(project, stage.sourcePreview.revisionId);
    assert.equal(saved.build.provenance.stagedChange.missionId, draft.id);
    assert.equal(saved.build.provenance.stagedChange.taskId, edit.id);
    assert.equal(saved.build.provenance.stagedChange.file.sha256, JSON.parse(edit.source_change).resultHash);
    if (chrome) assert.equal(qa.browser_qa_outcome, 'passed', qa.last_error ?? qa.answer);
    assert.equal(await readFile(file, 'utf8'), original);
    assert.equal(store.projectDetails(project).revisions.length, 2);
    assert.deepEqual(store.catalog(), []);
    t.diagnostic(`Previewed ${paths} in ${build.provenance.tool} ${build.provenance.version}.`);
  });
}

test('combined preview stops on missing proposals, scope changes and stale build inputs', async t => {
  const { base, store, project, workspace, post, send, tick, scope, worker } = await studio(t, browserBuildSpecialist);
  const { html } = await prepareVite(workspace);
  const original = await readFile(html, 'utf8');
  const review = base + '/workbench/source-review';
  const fields = (question, previewAction = 'start') => ({ scopeId: store.missions.scope(project).id, requestId: randomUUID(),
    builder: browserBuildSpecialist.id, paths: nativeVite ? 'station.mjs' : 'index.html', previewAction, question });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const staleScope = await post(review, fields('Try another response.', 'draft'));
  store.missions.saveScope(project, { ...scope, actions: ['plan'] });
  assert.equal((await send(review, fields('Try another response.'))).status, 409);
  store.missions.saveScope(project, { ...scope, actions: ['plan', 'build'] });
  assert.equal((await send(staleScope + '/authorize', { mode: 'yolo', reviewed: details(staleScope).reviewKey })).status, 409);
  if (chrome) assert.equal((await send(review, { ...fields('Try it.'), profile: 'phone', plan: 'expect visible #pulse' })).status, 409);
  const noChange = await post(review, fields('Report only.'));
  await tick(); await tick(); await tick();
  const stopped = details(noChange).tasks;
  assert.equal(stopped[0].run_state, 'completed');
  assert.equal(stopped[1].run_state, 'failed');
  assert.match(stopped[1].last_error, /did not propose a usable change/u);
  assert.equal(await worker.tick(), false);
  const changed = await post(review, fields('Try another response.'));
  await tick(); await tick();
  await writeFile(html, original + '\n');
  await tick(); await tick();
  assert.equal(details(changed).tasks[1].run_state, 'failed');
  assert.equal(await readFile(html, 'utf8'), original + '\n');
  assert.equal(store.projectDetails(project).revisions.length, 0);
});

test('a phone follows a private edit through build and a failed playtest without reloading', { skip: !chrome }, async t => {
  const { store, project, workspace, base, origin, cookie, send, tick } = await studio(t, browserBuildSpecialist);
  await prepareVite(workspace);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + base + '/workbench/source-review');
    await page.getByLabel('Relative paths').fill(nativeVite ? 'station.mjs' : 'index.html');
    await page.getByLabel('Review question').fill('Use a different signal response.');
    await page.getByText('Propose and build in one mission', { exact: true }).tap();
    await page.getByLabel('Preview builder').selectOption(browserBuildSpecialist.id);
    await page.getByText('Check the preview automatically (optional)', { exact: true }).tap();
    await page.getByLabel('Browser profile').selectOption('phone');
    await page.getByLabel('Playtest steps').fill('tap #pulse\nexpect text #status | Original response.');
    await page.getByRole('button', { name: 'Start edit and preview · Scoped YOLO' }).tap();
    const panel = page.getByRole('region', { name: 'Preview progress' });
    const status = panel.getByRole('status');
    await panel.getByText('Proposing the edit').waitFor();
    const location = new URL(page.url()).pathname;
    const progress = location + '?previewProgress=1';
    const hidden = await send(progress, undefined, false);
    assert.notEqual(hidden.status, 200);
    const initial = await (await send(progress)).json();
    assert.equal(initial.live, true);
    assert.equal(initial.revisionId, null);
    assert.doesNotMatch(JSON.stringify(initial), /sourceReview|reviewKey|sha256|instructions|workspace|Original response/u);
    let navigations = 0;
    page.on('framenavigated', () => { navigations++; });
    await tick(); await tick();
    await panel.getByText('Building a private copy').waitFor();
    await tick(); await tick();
    const play = panel.getByRole('link', { name: 'Play staged change' });
    await play.waitFor();
    assert.equal(await status.textContent(), 'Testing the preview');
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(await play.getAttribute('href'), base + '/canvas?revision=' + revision.id);
    const sourceLink = page.getByRole('link', { name: 'Open the source proposal' });
    await sourceLink.focus();
    await tick(); await tick();
    const finding = panel.getByRole('link', { name: 'Review failed check' });
    await finding.waitFor();
    assert.equal(await status.textContent(), 'Preview ready · Playtest failed');
    await page.locator('.mission-steps').getByText('Check failed', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-awaiting-report]').count(), 0);
    assert.equal(await sourceLink.evaluate(link => document.activeElement === link), true);
    assert.equal(await page.getByRole('button', { name: 'Pause dispatch' }).count(), 0);
    assert.equal(await page.getByText('Waiting to start', { exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: /^Refresh/u }).count(), 1);
    const final = await (await send(progress)).json();
    assert.deepEqual(final.steps.map(item => item.state), ['completed', 'completed', 'failed']);
    assert.equal(final.live, false);
    assert.equal(await finding.getAttribute('href'), base + '/workbench/' + final.findingId);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(navigations, 0);
    await finding.tap();
    await page.waitForURL(origin + base + '/workbench/' + final.findingId);
    assert.deepEqual(store.catalog(), []);
  } finally { await browser.close(); }
});

test('production roundtable builds a frozen Vite export for private browser play', { timeout: 150_000 }, async t => {
  const app = await studio(t, browserBuildSpecialist);
  const { workspace } = app;
  const { html, cli } = await prepareVite(workspace);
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

test('a registered portable browser export enters Studio review and the production roundtable', { timeout: 150_000 }, async t => {
  const app = await studio(t, portableSpecialist);
  const { workspace, state, base, store, project } = app;
  const platform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[process.platform];
  const config = join(workspace, 'gamebrain-pipeline.json');
  const scene = `<!doctype html><html lang="en"><title>Beacon Signals</title><main>
    <h1>Beacon Signals</h1><button id="pulse">Send pulse</button><output id="status">Waiting</output>
    <script>let pulse = 0; document.getElementById('pulse').addEventListener('click', () => {
      document.getElementById('status').value = ++pulse === 2 ? 'Beacon restored.' : 'One pulse received.';
    });</script></main></html>`;
  await writeFile(join(workspace, 'scene.html'), scene);
  await writeFile(join(workspace, 'export.mjs'), `import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const [folder, entry] = process.argv.slice(2);
const scene = await readFile('scene.html', 'utf8');
if (folder === '--test') {
  if (!scene.includes('Send pulse')) throw new Error('Missing pulse control.');
  console.log('Pulse control present.');
} else {
  await writeFile(join(folder, entry), scene);
}`);
  function configure(webExport, entry = 'index.html') {
    return writeFile(config, JSON.stringify({ engine: 'Beacon Browser Toolkit', version: process.versions.node,
      inputs: ['export.mjs', 'scene.html'], profiles: {
        [platform]: { webExport, probe: { tool: 'node', args: ['--version'], line: process.version },
          test: [{ tool: 'node', args: ['export.mjs', '--test'], line: 'Pulse control present.' }],
          build: [{ tool: 'node', args: ['export.mjs', '{output}', entry] }] }
      } }));
  }
  const manualRoute = base + '/missions/portable-engine';
  async function draftManual() {
    const path = await app.post(manualRoute, { plan: 'build' });
    const mission = store.missions.details(project, path.split('/').at(-1));
    assert.equal(mission.state, 'draft');
    assert.match(await (await app.send(path)).text(), /Browser export/u);
    await app.post(path + '/authorize', { mode: 'yolo', reviewed: mission.reviewKey });
    return mission;
  }
  await configure(true, 'readme.txt');
  const invalid = await app.build(await draftManual());
  assert.equal(invalid.run_state, 'failed');
  assert.match(invalid.answer, /Include an index\.html/u);
  assert.deepEqual(await readdir(join(state, 'web-builds')), []);
  await configure(true);
  const stale = await draftManual();
  assert.equal((await app.send(`${base}/missions/${stale.id}/debrief`)).status, 409);
  const source = join(workspace, 'scene.html');
  await writeFile(source, scene + '\n<!-- edited after review -->');
  const refused = await app.build(stale);
  assert.equal(refused.run_state, 'failed');
  assert.match(refused.answer, /changed after review/u);
  assert.equal(store.missions.debriefSource(project, stale.id).evidence.outcome, 'stopped');
  await writeFile(source, scene);

  const standalone = await app.build(await draftManual());
  const { build } = await app.attach(standalone);
  assert.equal(build.provenance.engine, 'Beacon Browser Toolkit');
  assert.equal(build.provenance.tool, 'portable');
  assert.equal(build.provenance.sourceSha256, JSON.parse(standalone.input).portable.inputs.sha256);
  assert.deepEqual(await readdir(join(state, 'portable-packages')), []);
  assert.equal(store.portableEngines.list(project).length, 0);
  assert.match(await (await app.send(base + '/missions/' + standalone.mission_id)).text(), /\?browserBuild=.*Use build in a revision/u);
  if (!chrome) return;

  const brief = app.postPlaytestBrief();
  const playtest = { profile: 'phone', plan: 'tap #pulse\nexpect text #status | One pulse received.\ntap #pulse\nexpect text #status | Beacon restored.' };
  await configure(false);
  const missingFlag = await app.send(app.route, { ...app.fields(), ...playtest });
  assert.equal(missingFlag.status, 409);
  assert.match(await missingFlag.text(), /Set webExport to true/u);
  await configure(true);
  const unavailableRepair = await app.send(app.route, { ...app.fields(), ...playtest, repairFile: 'scene.html', attempts: '1', minutes: '5' });
  assert.equal(unavailableRepair.status, 409);
  assert.match(await unavailableRepair.text(), /Staged source repair requires a Vite or Godot Web recipe/u);

  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const [name, value] = app.cookie.split('=');
    await page.context().addCookies([{ name, value, url: app.origin }]);
    await page.goto(app.origin + base);
    const card = page.locator('#brief-' + brief);
    await card.getByText('Production roundtable', { exact: true }).click();
    await card.getByText('Playtest the browser build', { exact: true }).click();
    assert.equal(await card.getByText('Try a staged repair on failure', { exact: true }).count(), 0);
    await card.getByLabel('Browser profile').selectOption('phone');
    await card.getByLabel('Playtest steps').fill(playtest.plan);
    await card.getByRole('button', { name: 'Convene and run the recommendation' }).click();
    await page.waitForURL('**/missions/*');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const roundtablePath = new URL(page.url()).pathname;
    const { child, alternative, alternateOption } = await app.handoff(roundtablePath);
    const alternate = await app.post(alternative, { option: alternateOption });
    assert.equal(store.missions.details(project, alternate.split('/').at(-1)).state, 'draft');
    assert.deepEqual(store.missions.details(project, alternate.split('/').at(-1)).tasks.map(task => task.action), ['build', 'test']);
    const completedBuild = await app.build(child);
    assert.equal(completedBuild.run_state, 'completed', completedBuild.answer);
    const report = await app.runBrowserCheck(child);
    assert.equal(report.outcome, 'passed', JSON.stringify(report.firstFailed));
    assert.equal(report.passed, 4);
    const portable = store.revisionWebBuild(project, report.revisionId).build;
    assert.equal(portable.provenance.sourceSha256, build.provenance.sourceSha256);
    assert.equal(portable.provenance.tool, 'portable');
    assert.equal(store.browserBuildJobs.list(project).length, 1);
    assert.deepEqual(await readdir(join(state, 'portable-packages')), []);

    const revision = `${base}/revisions/${report.revisionId}`;
    await app.post(revision + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The two pulses restored the beacon.' });
    const builtPath = join(state, 'web-builds', portable.id, 'index.html');
    await writeFile(builtPath, scene + '<!-- changed export -->');
    assert.equal((await app.send(revision + '/publish', {})).status, 409);
    await writeFile(builtPath, scene);
    await app.post(revision + '/publish', {});
    const release = store.catalog()[0].id;
    const publicBytes = await app.send('/play-assets/' + release + '/index.html', undefined, false);
    assert.equal(publicBytes.status, 200);
    assert.equal(await publicBytes.text(), scene);
    await page.goto(`${app.origin}/releases/${release}/play`);
    const game = page.frameLocator('iframe');
    await game.getByRole('button', { name: 'Send pulse' }).tap();
    await game.getByRole('button', { name: 'Send pulse' }).tap();
    await game.getByText('Beacon restored.', { exact: true }).waitFor();

    const checkedFields = { plan: 'test-build', profile: 'phone', playtestSteps: playtest.plan };
    assert.equal((await app.send(manualRoute, { ...checkedFields, plan: 'test' })).status, 409);
    assert.equal((await app.send(manualRoute, { ...checkedFields, startupLog: 'Ambiguous check' })).status, 400);
    await configure(false);
    assert.equal((await app.send(manualRoute, checkedFields)).status, 409);
    await configure(true);
    const details = path => store.missions.details(project, path.split('/').at(-1));
    async function authorize(path) {
      const mission = details(path);
      assert.equal(mission.state, 'draft');
      assert.deepEqual(mission.tasks.map(task => task.action), ['test', 'build', 'test']);
      assert.equal(await app.worker.tick(), false);
      await app.post(path + '/authorize', { mode: 'yolo', reviewed: mission.reviewKey });
      return mission;
    }
    async function runCheckedPipeline(path) {
      const mission = await authorize(path);
      assert.equal((await app.build(mission)).run_state, 'completed');
      await app.tick();
      await app.tick();
      assert.equal(details(path).tasks[1].run_state, 'completed');
      return app.runBrowserCheck(mission);
    }
    await writeFile(source, scene.replace('Send pulse', 'Missing'));
    const failedSource = await app.post(manualRoute, checkedFields);
    assert.equal((await app.build(await authorize(failedSource))).run_state, 'failed');
    assert.equal(await app.worker.tick(), false);
    assert.equal(details(failedSource).tasks[1].delivery_id, null);
    await writeFile(source, scene);

    await page.goto(app.origin + base + '/missions');
    const pipeline = page.locator('form[action$="/portable-engine"]');
    await pipeline.getByLabel('Pipeline actions').selectOption('test-build');
    await pipeline.getByText('Check the finished package', { exact: true }).click();
    await pipeline.getByLabel('Browser profile').selectOption('phone');
    await pipeline.getByLabel('Playtest steps').fill(playtest.plan);
    await pipeline.getByRole('button', { name: 'Draft portable pipeline' }).click();
    await page.waitForURL('**/missions/*');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const checkedPath = new URL(page.url()).pathname;
    const checked = await runCheckedPipeline(checkedPath);
    assert.deepEqual([checked.outcome, checked.passed], ['passed', 4]);
    assert.match(await (await app.send(checkedPath)).text(), /Open candidate revision/u);
    const checkedRevision = `${base}/revisions/${checked.revisionId}`;
    await app.post(checkedRevision + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'Passed the phone playtest.' });
    await app.post(checkedRevision + '/publish', {});
    const checkedRelease = store.catalog().find(item => item.revision_id === checked.revisionId).id;
    assert.equal(await (await app.send('/play-assets/' + checkedRelease + '/index.html', undefined, false)).text(), scene);

    const failedQa = await app.post(manualRoute, { ...checkedFields,
      playtestSteps: playtest.plan.replace('Beacon restored.', 'Beacon restored on reserve power.') });
    const original = await runCheckedPipeline(failedQa);
    assert.equal(original.outcome, 'failed');
    assert.ok(original.finding_id);
    const finding = `${base}/workbench/${original.finding_id}`;
    await writeFile(source, scene.replace('Beacon restored.', 'Beacon restored on reserve power.'));
    await page.goto(app.origin + finding);
    await page.getByRole('button', { name: 'Draft rebuild and retest' }).click();
    await page.waitForURL('**/missions/*');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const rebuildPath = new URL(page.url()).pathname;
    const rebuild = store.missions.details(project, rebuildPath.split('/').at(-1));
    assert.equal(rebuild.state, 'draft');
    await app.post(rebuildPath + '/authorize', { mode: 'yolo', reviewed: rebuild.reviewKey });
    assert.equal((await app.build(rebuild)).run_state, 'completed');
    const replay = await app.runBrowserCheck(rebuild);
    assert.deepEqual([replay.outcome, replay.passed, replay.finding_id, replay.steps], ['passed', 4, finding.split('/').at(-1), original.steps]);
    assert.match(await (await app.send(rebuildPath)).text(), /Open candidate revision/u);
    assert.deepEqual(store.catalog().map(item => item.id), [checkedRelease]);
    assert.equal(store.browserBuildJobs.list(project).length, 1);

    const failedId = failedQa.split('/').at(-1);
    const debriefPath = failedQa + '/debrief';
    assert.equal((await app.send(debriefPath, undefined, false)).headers.get('location'), '/studio/sign-in');
    const unrelated = store.createProject({ title: 'Another project', creator: 'Fixture', media: 'game', description: 'Separate evidence.' });
    assert.equal((await app.send(`/studio/projects/${unrelated}/missions/${failedId}/debrief`)).status, 404);
    const initial = store.missions.debriefSource(project, failedId);
    assert.deepEqual(initial.evidence.tasks.at(-1).checks, [{ name: 'Browser playtest', outcome: 'failed' }]);
    assert.equal(initial.evidence.tasks.at(-1).state, 'completed');
    assert.deepEqual(initial.evidence.revisions.map(item => item.id), [original.revisionId]);
    const reviewPath = `${base}/revisions/${original.revisionId}/review`;
    await app.post(reviewPath, { decision: 'changes', reviewer: 'Fixture QA', evidence: 'The final pulse assertion failed.' });
    const question = 'Recommend the next improvement after the failed final-pulse check.';
    const wrong = { scopeId: app.fields().expectedScopeId, requestId: randomUUID(), reviewed: initial.reviewKey, question };
    const staleDebrief = await app.send(debriefPath, wrong);
    assert.equal(staleDebrief.status, 409);
    assert.match(await staleDebrief.text(), /saved production evidence changed/u);

    await page.goto(app.origin + failedQa);
    await page.getByRole('link', { name: 'Debrief this work' }).click();
    await page.getByRole('heading', { name: 'Production debrief', exact: true }).waitFor();
    await page.getByText('Browser playtest · failed', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Convene debrief' }) });
    const verified = store.missions.debriefSource(project, failedId);
    const submitted = { ...wrong, reviewed: verified.reviewKey, requestId: await form.locator('[name="requestId"]').inputValue() };
    await form.getByLabel('Debrief focus').fill(question);
    await form.getByRole('button', { name: 'Convene debrief' }).click();
    await page.waitForURL(url => url.pathname !== debriefPath && url.pathname.startsWith(base + '/missions/'));
    const reviewMission = new URL(page.url()).pathname;
    assert.equal(details(reviewMission).state, 'ready');
    assert.equal(await app.post(debriefPath, submitted), reviewMission);
    assert.equal((await app.send(debriefPath, { ...submitted, question: 'Different request.' })).status, 409);

    await app.post(base + '/revisions', { label: 'Additional comparison revision', notes: 'Attached after the debrief was convened.',
      missionId: failedId, destination: 'browser', url: 'https://example.test/relay' });
    const expectedDebrief = { ...verified.evidence, question };
    for (let step = 0; step < roundtableTeam.length * 2; step++) await app.tick();
    const debrief = details(reviewMission);
    assert.equal(debrief.complete, true);
    assert.deepEqual(app.models.at(-1).productionDebrief, expectedDebrief);
    assert.equal(app.models.at(-1).brief, question);
    const lead = debrief.tasks.at(-1);
    assert.deepEqual(JSON.parse(lead.proposal_missions), {});
    assert.equal(await app.worker.tick(), false);
    const proposed = await app.post(`${reviewMission}/tasks/${lead.id}/proposal`, { option: '0' });
    assert.equal(details(proposed).state, 'draft');
    assert.deepEqual(details(proposed).productionDebrief, expectedDebrief);
    assert.match(await (await app.send(proposed)).text(), /Source production evidence[\s\S]*Browser playtest · failed/u);
    assert.deepEqual(store.catalog().map(item => item.id), [checkedRelease]);
    const approvalScope = store.missions.saveScope(project, { ...app.scope, mode: 'mission' });
    const next = store.missions.debriefSource(project, failedId);
    assert.equal((await app.send(debriefPath, { ...submitted, reviewed: next.reviewKey })).status, 409);
    const held = await app.post(debriefPath, { ...submitted, requestId: randomUUID(), scopeId: approvalScope, reviewed: next.reviewKey });
    assert.equal(details(held).state, 'draft');
    assert.equal(await app.worker.tick(), false);
  } finally { await browser.close(); }
});
