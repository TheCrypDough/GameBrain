import assert from 'node:assert/strict';
import { reachCanvasControl } from './fixtures/canvas-viewport.mjs';
import { researchReply } from '../fixtures/engine-investigation.mjs';
import { exec, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { comparisonPlanSource } from '../src/comparison-coaching.mjs';
import { leadReviewTeam, studioLead } from '../src/lead-review.mjs';
import { revisionReply } from '../fixtures/revision-discussion.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { adviceQuestion } from '../src/advice-check.mjs';
import { copyAdvice } from '../src/copy-review.mjs';
import { observationAdvice, releaseAdvice } from '../src/release-guide.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { applyReviewedSource, createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { readSelected } from '../src/source-files.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { draftAssignments, proposeTogether, validateSourceProposal } from '../src/source-team.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, modelTrialSpecialist } from '../src/model-trial.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createOllamaBackend, createOllamaRunner } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { canvasBackend, canvasModel } from './fixtures/canvas-model.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createPortableEngineRunner, portableSpecialist } from '../src/portable-engine.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { findSpecialist, specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { StudioError } from '../src/studio-fields.mjs';
import { e as escapeHTML } from '../src/studio-pages.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const ffmpeg = process.env.GAMEBRAIN_TEST_FFMPEG === '1'
  ? process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg' : process.env.GAMEBRAIN_TEST_FFMPEG;
const who = { title: 'Night watch', creator: 'Test studio', media: 'game', description: 'Watch for a signal.' };
const version = { label: 'First light', notes: 'Time the first pulse.', destination: 'browser' };
const game = `<!doctype html><button>Signal</button><output>0</output>
  <script>document.querySelector('button').onclick = () => document.querySelector('output').value++</script>`;

async function fixture(t, createRunner, screeningClock, planning = false) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-live-canvas-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const originFiles = { sourceDirectory: root };
  const webBuilds = createWebBuilds({ ...originFiles, storageDirectory: join(root, 'builds') });
  const reviewMedia = createReviewMedia({ ...originFiles, storageDirectory: join(root, 'previews') });
  const libraryFiles = createLibraryFiles({ ...originFiles, storageDirectory: join(root, 'library') });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const runner = createRunner?.(store, root, webBuilds, workbenchFiles) ?? { listAgents: async () => leadReviewTeam, validateTask() {} };
  const key = 'private-live-canvas-fixture';
  const server = createStudioServer({ store, runner, webBuilds, reviewMedia, libraryFiles, accessKey: key, screeningClock,
    prototypeWorkspace: planning ? join(root, 'planning') : undefined, workbenchFiles }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const request = (path, body, headers) => fetch(origin + path, { method: body ? 'POST' : 'GET',
    redirect: 'manual', body: body && new URLSearchParams(body),
    headers: { Origin: origin, Cookie: cookie ?? '', Accept: 'application/json', ...headers } });
  cookie = (await request('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject(who);
  const other = store.createProject({ ...who, title: 'Other title' });
  const base = '/studio/projects/' + project;
  const path = base + '/canvas';
  await mkdir(join(root, 'game'));
  await writeFile(join(root, 'game', 'index.html'), game);
  let index = 0;
  const build = () => webBuilds.attach('game', data => store.addRevision(project,
    { ...version, label: index++ ? 'Next light ' + index : version.label }, null, null, data));
  const page = async width => {
    const { chromium } = await import('playwright-core');
    browser ??= await chromium.launch({ executablePath: chrome });
    const tab = await browser.newPage({ viewport: { width, height: 845 }, hasTouch: width < 600 });
    tab.setDefaultTimeout(7500);
    const [name, value] = cookie.split('=');
    await tab.context().addCookies([{ name, value, url: origin }]);
    return tab;
  };
  return { store, project, other, origin, root, base, path, request, build, page, reviewMedia, libraryFiles, runner };
}

function sourceEditor(studio, directory, clock) {
  const jobs = studio.sourceReviewJobs;
  if (process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL) {
    return createSourceReviewRunner({ jobs, studioState: directory, scratchRoot: join(directory, 'source-review'),
      executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE, model: process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL });
  }
  return {
    ...createLocalWorker({ jobs, clock, async perform(job) {
      if (job.action === 'improve') return applyReviewedSource(job.workspace, job.input, directory);
      const { question, files, team } = job.input.sourceReview;
      const selected = await readSelected(job.workspace, files.map(file => file.path), true, Boolean(team));
      assert.deepEqual(selected.map(item => item.file), files);
      const proposal = path => JSON.stringify({ before: path === 'theme.css' ? 'blue' : 'Signal',
        after: path === 'theme.css' ? 'green' : 'Flash', summary: 'Clarify the pulse.', check: 'Tap the button twice.' });
      if (team) return proposeTogether(team, selected, { question }, async ({ teamReview, assignment }) =>
        teamReview ? 'Check the new label and color together.' : proposal(assignment.path));
      return sourceChangeProposal(selected[0], proposal(files[0].path));
    } }),
    async ready() { return true; },
    validate(review) { assert.ok(review.proposeChange && review.question); },
    validateChange: validateSourceProposal,
    async draft(workspace, input) {
      const paths = input.paths.split(/\r?\n/u);
      const coordinate = input.sourceLead === 'yes';
      const team = !coordinate && input.sourceTeam === 'yes' && draftAssignments(paths, input);
      const files = (await readSelected(workspace, paths, true, Boolean(team || coordinate))).map(item => item.file);
      return { question: input.question, files, model: 'fixture', digest: 'b'.repeat(64),
        proposeChange: input.proposeChange === 'yes', ...(team && { team }), ...(coordinate && { coordinate }) };
    }
  };
}

async function launchStudio(t, model, developer) {
  const packets = [];
  let now = Date.now();
  const clock = () => now;
  const { store, project, other, origin, root, base, request, build, page, runner, libraryFiles } = await fixture(t, (studio, directory, webBuilds, workbenchFiles) => {
    const browserQa = chrome && createBrowserQaRunner({ executable: chrome, webBuilds, workbenchFiles,
      jobs: studio.browserQaJobs, getRevision: studio.revisionWebBuild, getCandidate: studio.browserBuildJobs.candidate });
    const portableEngine = chrome && createPortableEngineRunner({ jobs: studio.portableEngines, webBuilds,
      outputRoot: join(directory, 'portable-output'), tools: new Map([['node', process.execPath]]), clock });
    const browserBuild = chrome && createBrowserBuildRunner({ jobs: studio.browserBuildJobs, webBuilds,
      studioState: directory, scratchRoot: join(directory, 'scratch') });
    const live = model && createOpenBotTextBackend({ scratchRoot: join(directory, 'writers'), backend: createOllamaBackend({ model }) });
    const localText = createLocalTextRunner({ jobs: studio.ollamaJobs, clock, backend: {
      provider: 'ollama', model: 'test-writers', async installedDigest() { return 'e'.repeat(64); }, ...live,
      async complete(request) {
        const packet = JSON.parse(request.messages[1].content);
        packets.push(packet);
        if (live) return live.complete(request);
        if (packet.shortlist) return { complete: true, message: { role: 'assistant', content: JSON.stringify({
          reason: 'Coordinate the button and color.', work: [
            { file: packet.shortlist.find(item => item.path === 'scene.html').file, roleId: 'gameplay-designer', instruction: 'Rename the button.' },
            { file: packet.shortlist.find(item => item.path === 'theme.css').file, roleId: 'menu-and-hud-specialist', instruction: 'Use green text.' }
          ] }) } };
        if (packet.canvasReference?.source?.endsWith('· Revision comparison')) return revisionReply(packet, request);
        if (packet.releaseObservation) {
          if (packet.releaseObservation.kind === 'other' || packet.releaseObservation.stage === 'copy') {
            const review = packet.priorHandoff ? { edit: 'clarity', question: 'Can you find the first step?' }
              : { hypothesis: 'The first step could be unclear.', alternative: 'The link might be hard to find.' };
            return { complete: true, message: { role: 'assistant', content: JSON.stringify(review) } };
          }
          const follow = packet.priorHandoff ?
            { edit: 'response' } :
            { inputCause: 'An input might be missed.', feedbackCause: 'overlap' };
          return { complete: true, message: { role: 'assistant', content: JSON.stringify(follow) } };
        }
        if (packet.releaseBriefing) {
          const report = packet.priorHandoff ? { choice: 'second', question: 'Which promise would a new player read into the invitation?' }
            : { choice: packets.length === 1 ? 'unsupported' : 'first' };
          return { complete: true, message: { role: 'assistant', content: JSON.stringify(report) } };
        }
        if (packet.invitationReview) return { complete: true, message: { role: 'assistant',
          content: JSON.stringify({ side: 'a', check: request.format.properties.check.enum[0] }) } };
        if (packet.copyReview) {
          const result = packet.copyReview.stage === 'check'
            ? { excerpt: packets.length === 1 ? '999' : '1', risk: 'platform' }
            : { question: 'Which signal would you send with a single tap?', questionFirst: false, title: who.title };
          return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
        }
        if (packet.channel && packets.filter(p => p.channel).length === 1) {
          return { complete: true, message: { role: 'assistant', content: '{"title":"Wrong","question":"Unreviewed claims","questionFirst":true}' } };
        }
        // Deliberately ignore the lead's constraints once to exercise the retry.
        const content = packet.channel ? JSON.stringify({ title: packet.channel, question: 'How would you mark the beat?', questionFirst: true })
          : JSON.stringify(Object.fromEntries(packet.crew.map(member => {
            const options = request.format.properties[member.id].enum;
            return [member.id, options && packets.length > 1 ? options[0] : 'Explore the pulse as ' + member.role];
          })));
        return { complete: true, message: { role: 'assistant', content } };
      }
    } });
    const modelTrial = developer && createModelTrial({ jobs: studio.modelTrialJobs, webBuilds, clock,
      backends: new Map([['studio', developer]]) });
    return createProductionRunner({ localText, browserQa, browserBuild, portableEngine, modelTrial,
      sourceReview: chrome && sourceEditor(studio, directory, clock), openBot: { async listAgents() { return []; } } });
  });
  t.after(() => runner.stop());
  const worker = createMissionWorker({ missions: store.missions, runner, clock });
  async function post(url, fields) {
    const response = await request(url, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function complete(id, owner = project, afterReply, count = store.missions.details(owner, id).tasks.length) {
    for (let i = 0; i < 2 * count; i++) {
      assert.ok(await worker.tick(), JSON.stringify(store.missions.details(owner, id).tasks.map(task => task.answer)));
      await runner.stop();
      now += 4000;
      if (afterReply && i % 2) await afterReply((i + 1) / 2);
    }
  }
  return { store, project, other, origin, root, base, request, build, page, runner, packets, worker, post, complete, libraryFiles,
    advance: () => { now += 4000; } };
}

test('release coaching explains the order of both checks and requires the actual specialist handoff', () => {
  const brief = { kind: 'film', stage: 'review', lead: 'Cinematics & Editorial Lead' };
  const main = 'Main studio agent';
  assert.throws(() => releaseAdvice(brief, main, 'An invented screening result'), /specialist/u);
  const lead = releaseAdvice(brief, brief.lead).read('{"choice":"first"}');
  const agent = releaseAdvice(brief, main, lead.answer);
  for (const choice of ['first', 'second']) {
    const result = agent.read(JSON.stringify({ choice, question: 'When can you first hear the change?' }));
    assert.match(result.answer, choice === 'first' ? /^Start with the specialist/u : /^I’d do this first/u);
    assert.match(result.answer, /listen without watching/iu);
    assert.ok(!result.answer.includes(lead.answer));
  }
  assert.throws(() => agent.read('{"choice":"second","question":"It passed."}'));
});

test('observation follow-ups keep the test fixed and restrict suggestions to the work under review', () => {
  const report = { lead: 'Playability Specialist', kind: 'game', stage: 'review', positionMs: null };
  const main = 'Main studio agent';
  assert.throws(() => observationAdvice(report, main), /specialist/u);
  const specialist = observationAdvice(report, report.lead);
  assert.throws(() => specialist.read('{"inputCause":"Missed input","feedbackCause":"Missed input"}'));
  assert.throws(() => specialist.read('{"inputCause":"A tap could be missed.","feedbackCause":"One tap was lost."}'));
  const handoff = specialist.read('{"inputCause":"A tap could be missed.","feedbackCause":"overlap"}').answer;
  assert.match(handoff, /What the game registered[\s\S]*What the player noticed[\s\S]*two responses/u);
  const measured = observationAdvice(report, main, handoff);
  assert.deepEqual(measured.format.properties.edit.enum, ['response', 'trace']);
  assert.deepEqual(measured.format.required, ['edit']);
  assert.match(measured.read('{"edit":"trace"}').answer, /a separate dot for each accepted input[\s\S]*how many distinct responses/iu);
  assert.throws(() => measured.read('{"edit":"clarity","question":"What changes?"}'));
  const advice = observationAdvice(report, main, 'Input or feedback?');
  assert.throws(() => advice.read('{"edit":"Add a third tap","question":"Which one?"}'));
  assert.throws(() => advice.read('{"edit":"sync","question":"What happens?"}'));
  assert.throws(() => advice.read('{"edit":"response","question":"Was it missed? Is it late?"}'));
  const answer = advice.read('{"edit":"response","question":"Do the counts agree? ?"}').answer;
  assert.ok(answer.endsWith('Do the counts agree?') && answer.includes('accepted input'));
  assert.deepEqual(observationAdvice({ ...report, stage: 'hold' }, main, 'Hold').format.properties.edit.enum, ['evidence']);
});

// Make sure the first tap landed before doing anything that tests player continuity.
async function signalOnce(frame) {
  const signal = frame.getByRole('button', { name: 'Signal' });
  // A return link can land at the wording below the cross-origin player.
  // Bring the iframe on screen before asking Chrome to interact inside it.
  await frame.owner().scrollIntoViewIfNeeded();
  await signal.tap();
  await frame.locator('output').filter({ hasText: /^1$/u }).waitFor();
}

// Wait for the initial Canvas update before aiming into the game. Check
// that the single input landed separately from checking it survives edits.
async function startDesktopSignal(desktop, player) {
  await desktop.locator('[data-state]', { hasText: /^Live$/u }).waitFor();
  await player.owner().scrollIntoViewIfNeeded();
  await desktop.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await player.getByRole('button', { name: 'Signal' }).click();
  await player.locator('output', { hasText: /^1$/u }).waitFor();
  assert.equal(await player.locator('output').textContent(), '1', 'Establish a played move before changing the project.');
}

async function checkDirectionBuild({ store, project, other, root, base, origin, page, request, post, run, complete, worker,
  details, path, chosenPlan, revisionId, packets }) {
  const workspace = join(root, 'engine');
  const platform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[process.platform];
  const source = join(workspace, 'scene.html');
  const prepared = '<style>output{color:blue}</style>' + await readFile(join(root, 'game', 'index.html'), 'utf8');
  await mkdir(workspace);
  await writeFile(source, prepared);
  await writeFile(join(workspace, 'export.mjs'), `import { copyFile } from 'node:fs/promises';
    import { join } from 'node:path';
    await copyFile('scene.html', join(process.argv[2], 'index.html'));`);
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({
    engine: 'Signal Studio', version: process.versions.node, inputs: ['export.mjs', 'scene.html'],
    profiles: { [platform]: { webExport: true, probe: { tool: 'node', args: ['--version'], line: process.version },
      build: [{ tool: 'node', args: ['export.mjs', '{output}'] }] } }
  }));
  const scope = { workspace, agentIds: [portableSpecialist.id, browserQaSpecialist.id, specialistConsultant.id, studioLead.id],
    actions: ['build', 'test', 'plan'] };
  const scopeId = store.missions.saveScope(project, { ...scope, mode: 'mission' });
  const tab = await page(375);
  const url = origin + base + '/comparisons?experiment=' + chosenPlan.noteId;
  const previousComparison = store.releaseExperiment(project, chosenPlan.noteId).latest;
  const reviewPath = base + '/canvas?comparison=' + chosenPlan.comparisonId + '&revision=' + chosenPlan.revisionId +
    '&discussion=' + chosenPlan.missionId;
  await tab.goto(origin + reviewPath);
  const entry = tab.locator('[data-saved-note="' + chosenPlan.noteId + '"]');
  assert.ok((await entry.innerText()).includes(chosenPlan.direction));
  const startUrl = await entry.getByRole('link', { name: /Build and compare/u }).getAttribute('href');
  assert.equal(origin + startUrl, url + '&build=1#direction-build');
  const response = await tab.goto(origin + startUrl);
  assert.equal(response.status(), 200, await tab.locator('body').innerText());
  const panel = tab.locator('#direction-build');
  assert.ok(await panel.locator('form').isVisible());
  const fields = await panel.locator('form').evaluate(form => Object.fromEntries(new FormData(form)));
  assert.equal(fields.scopeId, scopeId);
  assert.equal(fields.profile, 'phone');
  assert.equal(fields.plan.replaceAll('\r', ''), 'tap button\ntap button\nexpect text output | 4');
  assert.equal(fields.baseline, chosenPlan.revisionId);
  assert.equal(fields.builder, portableSpecialist.id);
  assert.ok((await panel.innerText()).includes(chosenPlan.repeat));
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const action = path + '/build';
  assert.equal((await request(action, { ...fields, sourceEdit: 'yes', paths: 'scene.html', question: 'Edit.' })).status, 409);
  for (const change of [{ builder: studioLead.id }, { scopeId: randomUUID() }, { baseline: revisionId },
    { experimentNoteId: randomUUID() }]) {
    assert.equal((await request(action, { ...fields, ...change })).status, 409);
  }
  assert.equal((await request(action.replace(project, other), fields)).status, 409);
  assert.equal((await request(action, { ...fields, plan: '' })).status, 400);
  assert.equal((await request(action, { ...fields, plan: 'tap button' })).status, 400);
  await panel.getByRole('button', { name: 'Draft build and comparison' }).click();
  assert.match(tab.url(), /\/missions\//u, await tab.locator('body').innerText());
  const mission = tab.url().split('/').at(-1);
  assert.equal(await post(action, fields), base + '/missions/' + mission);
  assert.equal((await request(action, { ...fields, plan: 'expect text output | 0' })).status, 409);
  assert.equal(details(mission).state, 'draft');
  assert.equal(details(mission).comparisonQa, undefined);
  assert.equal(details(mission).directionBuild.direction, chosenPlan.direction);
  const active = store.reviewDirections(project, chosenPlan.missionId).find(row => row.noteId === chosenPlan.noteId);
  assert.equal(active.work.id, mission);
  assert.equal(active.work.state, 'draft');
  assert.equal(active.work.next.specialist, browserQaSpecialist.name);
  assert.deepEqual(active.latest, previousComparison);
  assert.ok(!(await worker.tick()));
  const tasks = await run(mission);
  assert.deepEqual(tasks.map(task => task.action), ['test', 'build', 'test']);
  assert.equal(await readFile(source, 'utf8'), prepared);
  const comparisonId = details(mission).comparisonQa.comparisonId;
  const pair = store.comparisons.get(project, comparisonId);
  assert.equal(pair.baseline_id, chosenPlan.revisionId);
  assert.equal(pair.criterion, chosenPlan.question);
  assert.equal(pair.verdict, null);
  assert.equal(store.comparisons.experimentLink(project, comparisonId).brief_id, chosenPlan.noteId);
  const chosen = store.reviewDirections(project, chosenPlan.missionId).find(row => row.noteId === chosenPlan.noteId);
  assert.equal(chosen.latest.id, comparisonId);
  assert.equal(chosen.work.next, undefined);
  assert.equal(chosen.contributor, chosenPlan.contributor);
  const reviewPage = await (await request(reviewPath)).text();
  assert.ok(reviewPage.includes('href="' + base + '/comparisons/' + comparisonId + '"'));
  const [check] = store.missions.comparisonPlaytests(project, comparisonId);
  assert.deepEqual(check.results.map(test => [test.revisionId, test.outcome, test.deliveryId]), [
    [pair.baseline_id, 'passed', tasks[0].delivery_id], [pair.candidate_id, 'passed', tasks[2].delivery_id]]);
  const guide = store.missions.comparisonGuide(project, pair);
  assert.ok(guide.evidence.sameSteps);
  assert.deepEqual(guide.frames.filter(frame => frame.available).map(frame => frame.id),
    check.results.map(test => test.deliveryId));
  await tab.reload();
  await tab.getByRole('link', { name: 'Compare checked builds' }).click();
  assert.equal(tab.url(), origin + base + '/comparisons/' + comparisonId);
  assert.ok((await tab.locator('body').innerText()).includes(chosenPlan.direction));
  const comparison = base + '/comparisons/' + comparisonId;
  const decision = tab.locator('#comparison-verdict');
  const practice = decision.locator('[data-pair-practice]');
  assert.ok((await practice.innerText()).includes(chosenPlan.lesson.compare));
  await practice.locator('summary').tap();
  assert.ok((await practice.innerText()).includes(chosenPlan.lesson.hint));
  const privateNote = 'I could only see one change at first.';
  const publicNote = 'Now I can follow the count.';
  await practice.locator('[data-pass-note=baseline]').fill(privateNote);
  await practice.getByRole('button', { name: 'Try revision' }).tap();
  const session = tab.frameLocator('[data-compare-pair] iframe');
  await session.owner().scrollIntoViewIfNeeded();
  await session.getByRole('button', { name: 'Signal' }).tap();
  assert.equal(await session.locator('output').innerText(), '2');
  await tab.getByRole('button', { name: 'Back to notes' }).tap();
  assert.equal(await tab.evaluate(() => document.activeElement.dataset.passNote), 'candidate');
  await practice.locator('[data-pass-note=candidate]').fill(publicNote);
  const verdict = decision.locator('[name=observations]');
  const add = practice.locator('[data-add-passes]');
  await verdict.fill('x'.repeat(1799));
  await add.tap();
  assert.equal(await verdict.inputValue(), 'x'.repeat(1799));
  const privateVerdict = 'I counted two. The type needs a little more space.\n\nOriginal · ' + privateNote + '\nRevision · ' + publicNote;
  await verdict.fill(privateVerdict.split('\n')[0]);
  await add.tap();
  await add.tap();
  assert.equal(await verdict.inputValue(), privateVerdict);
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await decision.locator('[name=verdict]').selectOption('inconclusive');
  const record = decision.getByRole('button', { name: 'Record verdict' });
  const attempt = { verdict: 'inconclusive', observations: privateVerdict, evidence: guide.signature };
  assert.equal((await request(comparison, { ...attempt, evidence: 'stale' }, { 'X-Comparison-Review': comparisonId })).status, 412);
  assert.equal((await request(comparison, attempt, { 'X-Comparison-Review': randomUUID() })).status, 400);
  assert.equal((await request(comparison, { ...attempt, message: publicNote }, { 'X-Comparison-Review': comparisonId })).status, 400);
  await tab.route(origin + comparison, route => route.abort(), { times: 1 });
  await record.tap();
  await decision.getByText(/Save unconfirmed/u).waitFor();
  assert.equal(store.comparisons.get(project, comparisonId).verdict, null);
  assert.equal(await verdict.inputValue(), privateVerdict);
  await record.tap();
  await decision.locator('[data-recorded]').waitFor();
  assert.equal(await session.locator('output').innerText(), '2');
  assert.equal(await practice.locator('[data-pass-note=baseline]').inputValue(), privateNote);
  await post(comparison, { verdict: 'inconclusive', observations: privateVerdict });
  const reviewed = store.comparisons.get(project, comparisonId);
  const study = store.missions.comparisonDiscussion(project, reviewed);
  const chat = decision.locator('#revision-discussion');
  const message = chat.locator('[name=message]');
  assert.equal(await message.inputValue(), '');
  await chat.locator('[name=revisionId]').selectOption(pair.candidate_id);
  await message.fill('What should I check on this version?');
  await chat.getByRole('button', { name: 'Copy revision note into message' }).tap();
  assert.equal(await message.inputValue(), 'What should I check on this version?\n\n' + publicNote);
  const requestId = await chat.locator('[name=requestId]').inputValue();
  await chat.getByRole('button', { name: 'Draft revision discussion' }).tap();
  const follow = await chat.getByRole('link', { name: /Review draft/u }).getAttribute('href');
  assert.equal(follow, await post(comparison + '/plan', { requestId, scopeId, signature: study.signature,
    revisionId: pair.candidate_id, message: await message.inputValue() }));
  assert.equal(await session.locator('output').innerText(), '2');
  assert.equal(await chat.getByRole('link', { name: /Follow on Canvas/u }).getAttribute('href'),
    base + '/canvas?comparison=' + comparisonId + '&revision=' + pair.candidate_id + '&discussion=' + follow.split('/').at(-1) + '#lc-chat');
  await tab.close();
  const start = packets.length;
  const replies = await run(follow.split('/').at(-1));
  assert.deepEqual(replies.map(task => task.specialist),
    ['Game Systems Lead', 'Gameplay Designer', 'Playability Specialist', studioLead.name]);
  assert.ok(JSON.stringify(packets.slice(start)).includes(publicNote));
  const discussion = packets.slice(start);
  assert.ok(discussion.length >= replies.length);
  for (const packet of discussion) {
    assert.equal(packet.canvasReference.tests[0].outcome, 'passed');
    for (const excluded of [chosenPlan.direction, privateVerdict, privateNote, 'tap button', 'expect text output', workspace]) {
      assert.ok(!JSON.stringify(packet).includes(excluded), excluded);
    }
  }
  assert.deepEqual(discussion.at(-1).canvasReference.priorIdea, { status: 'unverified', suggestion: chosenPlan.change });

  await writeFile(source, game);
  assert.equal((await request(action, fields)).status, 409);
  const yolo = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const params = { ...fields, scopeId: yolo, requestId: randomUUID() };
  const location = await post(action, params);
  assert.equal(await post(action, params), location);
  const second = location.split('/').at(-1);
  await complete(second);
  const failed = details(second).comparisonQa.comparisonId;
  assert.ok(details(second).tasks[2].browser_finding_id);
  assert.notEqual(failed, comparisonId);
  assert.deepEqual(store.missions.comparisonPlaytests(project, failed)[0].results.map(test => test.outcome), ['passed', 'failed']);
  assert.equal(store.comparisons.get(project, failed).verdict, null);
  assert.deepEqual(store.comparisons.get(project, comparisonId), reviewed);

  const stale = (await post(action, { ...params, requestId: randomUUID() })).split('/').at(-1);
  await writeFile(source, prepared);
  await complete(stale, project, undefined, 2);
  assert.equal(details(stale).tasks[1].run_state, 'failed');
  assert.ok(!details(stale).tasks[2].delivery_id);
  assert.equal(details(stale).comparisonQa, undefined);
  assert.equal(store.releaseExperiment(project, chosenPlan.noteId).latest.id, failed);
  assert.ok(!(await worker.tick()));

  // A mismatched first report must never become the evidence for a new pair.
  const changed = (await post(action, { ...params, requestId: randomUUID() })).split('/').at(-1);
  await complete(changed, project, position => {
    if (position !== 1) return;
    const db = new DatabaseSync(join(root, 'studio.sqlite'));
    try {
      db.prepare("UPDATE local_job SET result = json_set(result, '$.browserQa.manifestSha256', ?) WHERE id = ?")
        .run('a'.repeat(64), details(changed).tasks[0].delivery_id);
    } finally { db.close(); }
  });
  assert.equal(details(changed).tasks[2].run_state, 'failed');
  assert.equal(details(changed).comparisonQa, undefined);
  assert.equal(store.releaseExperiment(project, chosenPlan.noteId).latest.id, failed);
  assert.ok(!(await worker.tick()));

  await checkSpecialistEdit({ store, project, scope, page, url, action, source, prepared, request, post, details, run, complete, chosenPlan, origin, base });

  if (process.env.GAMEBRAIN_TEST_VITE === '1') {
    const vite = join(root, 'vite');
    await mkdir(vite);
    for (const file of ['package.json', 'package-lock.json']) {
      await copyFile(new URL(`../fixtures/three/weather-signal/${file}`, import.meta.url), join(vite, file));
    }
    await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: vite, timeout: 120_000 });
    await writeFile(join(vite, 'index.html'), prepared + `<script type="module">
      import { Color } from 'three';
      document.querySelector('output').style.color = new Color('green').getStyle();
    </script>`);
    const viteScope = store.missions.saveScope(project, { workspace: vite, mode: 'mission',
      agentIds: [browserBuildSpecialist.id, browserQaSpecialist.id], actions: ['build', 'test'] });
    const result = await post(action, { ...fields, builder: browserBuildSpecialist.id, scopeId: viteScope, requestId: randomUUID() });
    const id = result.split('/').at(-1);
    await run(id);
    const checked = details(id).comparisonQa.comparisonId;
    assert.deepEqual(store.missions.comparisonPlaytests(project, checked)[0].results.map(test => test.outcome), ['passed', 'passed']);
    assert.equal(store.comparisons.get(project, checked).baseline_id, chosenPlan.revisionId);
    const editScope = store.missions.saveScope(project, { workspace: vite, mode: 'mission',
      agentIds: [browserBuildSpecialist.id, browserQaSpecialist.id, sourceSpecialist.id], actions: ['build', 'test', 'plan'] });
    const viteEdit = { ...fields, builder: browserBuildSpecialist.id, scopeId: editScope, requestId: randomUUID(),
      sourceEdit: 'yes', paths: 'index.html', question: 'Change only the button label from Signal to Flash.' };
    const original = await readFile(join(vite, 'index.html'), 'utf8');
    const editedId = (await post(action, viteEdit)).split('/').at(-1);
    await run(editedId);
    const edited = store.comparisons.get(project, details(editedId).comparisonQa.comparisonId);
    assert.match(store.missions.comparisonSourceEdit(project, edited, chosenPlan.noteId).change.after, /Flash/u);
    assert.deepEqual(store.missions.comparisonPlaytests(project, edited.id)[0].results.map(test => test.outcome), ['passed', 'passed']);
    assert.equal(await readFile(join(vite, 'index.html'), 'utf8'), original);
  }
}

async function checkSpecialistEdit({ store, project, scope, page, url, action, source, prepared, request, post,
  details, run, complete, chosenPlan, origin, base }) {
  const permissions = { ...scope, agentIds: [...scope.agentIds, sourceSpecialist.id], actions: [...scope.actions, 'improve'] };
  const scopeId = store.missions.saveScope(project, { ...permissions, mode: 'mission' });
  const tab = await page(375);
  await tab.goto(url);
  const panel = tab.locator('#direction-build');
  await panel.getByText('Build and compare from your workspace').click();
  const ask = panel.getByLabel('Ask specialists to edit the copy');
  assert.equal(await panel.getByRole('button', { name: 'Draft edit and comparison' }).count(), 0);
  await ask.check();
  assert.equal(await panel.getByRole('button', { name: 'Draft build and comparison' }).count(), 0);
  const question = 'Replace the button label Signal with Flash. Keep the script unchanged.';
  const brief = panel.getByLabel('Brief for the source team');
  assert.equal(await brief.inputValue(), chosenPlan.direction);
  await brief.fill(question);
  await panel.getByText('Browse project files').click();
  await panel.getByRole('button', { name: /scene\.html/u }).click();
  const readForm = () => panel.locator('form').evaluate(form => Object.fromEntries(new FormData(form)));
  const fields = await readForm();
  assert.equal(fields.scopeId, scopeId);
  assert.equal(fields.paths, 'scene.html');
  assert.equal(fields.sourceEdit, 'yes');
  await ask.uncheck();
  assert.equal(await panel.getByRole('button', { name: 'Draft edit and comparison' }).count(), 0);
  assert.equal((await readForm()).question, undefined);
  assert.equal((await readForm()).paths, undefined);
  await ask.check();
  assert.equal(await brief.inputValue(), question);
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal((await request(action, { ...fields, sourceLead: 'yes' })).status, 409);
  await panel.getByRole('button', { name: 'Draft edit and comparison' }).click();
  assert.match(tab.url(), /\/missions\//u, await tab.locator('body').innerText());
  const id = tab.url().split('/').at(-1);
  const mission = base + '/missions/' + id;
  assert.equal(await post(action, fields), mission);
  assert.equal((await request(action, { ...fields, question: 'Try a different color.' })).status, 409);
  assert.equal(details(id).state, 'draft');
  const sourceTask = details(id).tasks[1];
  assert.equal(JSON.parse(sourceTask.input).sourceReview.question, question);
  assert.ok(!sourceTask.input.includes(chosenPlan.direction));
  await tab.getByRole('button', { name: 'Approve mission and queue work' }).click();
  assert.ok(details(id).previewStatus.live);
  await complete(id);
  const steps = details(id).tasks;
  assert.ok(details(id).complete, JSON.stringify(steps.map(step => [step.run_state, step.answer, step.last_error])));
  assert.deepEqual(steps.map(step => step.action), ['test', 'plan', 'build', 'test']);
  assert.equal(await readFile(source, 'utf8'), prepared);
  assert.equal((await request(mission + '/tasks/' + sourceTask.id + '/source-change', {})).status, 409);
  const comparisonId = details(id).comparisonQa.comparisonId;
  const saved = store.comparisons.get(project, comparisonId);
  assert.equal(saved.verdict, null);
  assert.equal(saved.baseline_id, chosenPlan.revisionId);
  assert.equal(store.missions.comparisonGuide(project, saved).evidence.sameSteps, true);
  await tab.getByRole('link', { name: 'Compare checked builds' }).click();
  assert.equal(tab.url(), origin + base + '/comparisons/' + comparisonId);
  await tab.getByText('Inspect the specialist edit').click();
  const replacement = await tab.locator('.source-snippet').allTextContents();
  assert.ok(replacement.some(line => line.includes('Flash')), JSON.stringify(replacement));
  await tab.getByRole('link', { name: 'Review the preview and retest options' }).click();
  await tab.getByRole('button', { name: 'Draft apply and retest' }).click();
  const apply = tab.url().split('/').at(-1);
  assert.equal(details(apply).state, 'draft');
  assert.equal(await readFile(source, 'utf8'), prepared);
  const applied = await run(apply);
  assert.equal(applied.at(-1).browser_qa_outcome, 'passed');
  assert.equal(await readFile(source, 'utf8'), prepared.replace('Signal', 'Flash'));
  assert.deepEqual(store.comparisons.get(project, comparisonId), saved);
  const teamRoot = join(scope.workspace, '..', 'team');
  await mkdir(teamRoot);
  const scene = '<link rel="stylesheet" href="./theme.css">' + prepared.replace('<style>output{color:blue}</style>', '');
  await writeFile(join(teamRoot, 'scene.html'), scene);
  await writeFile(join(teamRoot, 'theme.css'), 'output { color: blue; }');
  await writeFile(join(teamRoot, 'export.mjs'), `import { copyFile } from 'node:fs/promises';
    import { join } from 'node:path';
    await copyFile('scene.html', join(process.argv[2], 'index.html'));
    await copyFile('theme.css', join(process.argv[2], 'theme.css'));`);
  const config = JSON.parse(await readFile(join(scope.workspace, 'gamebrain-pipeline.json'), 'utf8'));
  config.inputs.push('theme.css');
  await writeFile(join(teamRoot, 'gamebrain-pipeline.json'), JSON.stringify(config));
  store.missions.saveScope(project, { ...permissions, workspace: teamRoot, mode: 'yolo' });
  await tab.goto(url);
  await panel.getByText('Build and compare from your workspace').click();
  await ask.check();
  await brief.fill('Change the button label from Signal to Flash in scene.html. In theme.css change blue to green.');
  await panel.getByLabel('Split the edit across specialists').check();
  await panel.getByLabel('Let the Main Studio Agent assign the team').check();
  await panel.locator('[name=paths]').fill('scene.html\ntheme.css');
  await panel.locator('[name=plan]').fill('tap button\nexpect text button | Signal');
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const teamFields = await readForm();
  await panel.getByRole('button', { name: 'Edit and compare · Scoped YOLO' }).click();
  assert.match(tab.url(), /\/missions\//u, await tab.locator('body').innerText());
  const teamId = tab.url().split('/').at(-1);
  const teamPath = base + '/missions/' + teamId;
  assert.equal(await post(action, teamFields), teamPath);
  assert.equal(details(teamId).state, 'ready');
  await complete(teamId);
  const team = details(teamId);
  assert.ok(team.complete, JSON.stringify(team.tasks.map(task => [task.run_state, task.answer, task.last_error])));
  assert.deepEqual(team.tasks.map(task => task.action), ['test', 'plan', 'plan', 'build', 'test']);
  assert.equal(team.tasks[1].specialist, studioLead.name);
  const proposal = JSON.parse(team.tasks[2].source_change);
  assert.equal(new Set(proposal.team.map(item => item.roleId)).size, 2);
  assert.deepEqual(proposal.team.map(item => item.path).sort(), ['scene.html', 'theme.css']);
  assert.ok(proposal.review.trim());
  assert.ok(team.tasks[4].browser_finding_id);
  assert.equal((await request(teamPath + '/tasks/' + team.tasks[4].id + '/apply-preview', {})).status, 409);
  assert.equal((await request(teamPath + '/tasks/' + team.tasks[2].id + '/source-change', {})).status, 409);
  const teamComparison = team.comparisonQa.comparisonId;
  assert.deepEqual(store.missions.comparisonPlaytests(project, teamComparison)[0].results.map(test => test.outcome), ['passed', 'failed']);
  assert.equal(await readFile(join(teamRoot, 'scene.html'), 'utf8'), scene);
  assert.equal(await readFile(join(teamRoot, 'theme.css'), 'utf8'), 'output { color: blue; }');
  await tab.getByRole('link', { name: 'Compare checked builds' }).click();
  assert.equal(tab.url(), origin + base + '/comparisons/' + teamComparison);
  await tab.getByText('Inspect the specialist edit').click();
  const changes = await tab.locator('.source-snippet').allTextContents();
  assert.ok(changes.some(line => line.includes('Flash')) && changes.some(line => line.includes('green')));
  const pair = store.comparisons.get(project, teamComparison);
  assert.equal(pair.verdict, null);
  assert.deepEqual(store.missions.comparisonSourceEdit(project, pair, chosenPlan.noteId).change, proposal);
  assert.equal(store.missions.comparisonSourceEdit(project, { ...pair, candidate_id: saved.candidate_id }, chosenPlan.noteId), undefined);
  assert.equal(store.missions.comparisonSourceEdit(project, saved, chosenPlan.noteId).change.changes, undefined);
  assert.equal(store.missions.comparisonSourceEdit(project, saved, randomUUID()), undefined);
  await tab.close();
}

test('the original team plans from a creator-selected build after an experiment without reading the private verdict',
  { timeout: 300_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_DISCUSSION_OPENBOT;
  const { store, root, project, other, base, origin, page, build, complete, worker, packets, request, post } = await launchStudio(t, model);
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id, ...(chrome ? [browserQaSpecialist.id] : [])],
    actions: chrome ? ['plan', 'test'] : ['plan'] });
  const revisionId = await build();
  const details = id => store.missions.details(project, id);
  async function run(id, afterReply) {
    await post(base + '/missions/' + id + '/authorize', { mode: 'mission', reviewed: details(id).reviewKey });
    await complete(id, project, afterReply);
    assert.ok(details(id).complete, JSON.stringify(details(id).tasks.map(task => [task.run_state, task.last_error])));
    return details(id).tasks;
  }
  const check = await post(base + '/conversation/release-check', { revisionId, scopeId, key: store.releaseGuide(project, revisionId).key });
  const tasks = await run(check.split('/').at(-1));
  const noteId = randomUUID();
  const brief = 'When I tap Signal twice quickly, I can only see one pulse.';
  const response = await request(base + '/canvas', { id: noteId, checkInTask: tasks[1].id, scopeId, revisionId, source: 'web', brief });
  assert.equal(response.status, 201, await response.clone().text());
  await run((await response.json()).id);
  await writeFile(join(root, 'game', 'index.html'), game.replace('value++', "value=Number(document.querySelector('output').value)+2"));
  const candidate = await build();
  const id = randomUUID();
  const criterion = 'Can I count two responses to two taps?';
  const path = await post(base + '/comparisons', { id, baseline: revisionId, candidate, criterion, experimentNoteId: noteId });
  let reports;
  if (chrome) {
    const qa = await post(path + '/playtest', { scopeId, requestId: randomUUID(),
      profile: 'phone', plan: 'tap button\ntap button\nexpect text output | 4' });
    reports = (await run(qa.split('/').at(-1))).map(task => task.delivery_id);
  }
  const route = path + '/plan';
  const canvas = base + '/canvas?comparison=' + id + '&revision=' + candidate;
  assert.equal((await request(canvas)).status, 409);
  assert.equal((await request(route, {})).status, 409);
  const observations = 'Private experiment result. One more look tomorrow.';
  await post(path, { verdict: 'inconclusive', observations });
  const pair = store.comparisons.get(project, id);
  const study = store.missions.comparisonDiscussion(project, pair);
  if (!chrome) assert.equal(store.missions.comparisonGuide(project, pair), undefined);
  else {
    const original = comparisonPlanSource(pair, study, revisionId);
    assert.equal(original.canvasReference.gameCheck, 'stopped');
    const consoleError = structuredClone(study);
    consoleError.guided.evidence.tests[1].outcome = 'failed';
    const finished = comparisonPlanSource(pair, consoleError, candidate);
    assert.equal(finished.canvasReference.gameCheck, undefined);
    assert.equal(finished.canvasReference.tests[0].passed, 3);
    assert.deepEqual(original.canvasReference.tests, [{ id: reports[0], profile: 'phone', passed: 2,
      outcome: 'failed', sequence: 'Tap → Tap → Stopped at step 3 · Text check' }]);
  }
  const message = 'Keep the two taps. How could I make each response easier to count?';
  const plan = { requestId: randomUUID(), scopeId, signature: study.signature, revisionId: candidate, message };
  assert.equal((await request(canvas, null, { Cookie: '' })).headers.get('location'), '/studio/sign-in');
  assert.equal((await request(canvas.replace(project, other))).status, 404);
  assert.equal((await request(canvas.replace(candidate, randomUUID()))).status, 409);
  for (const extra of ['view=revision', 'recheck=' + randomUUID(), 'revision=' + revisionId, 'discussion=', 'note=' + noteId]) {
    assert.equal((await request(canvas + '&' + extra)).status, 400);
  }
  const open = await (await request(canvas)).text();
  assert.ok(open.includes('Discuss this version') && open.includes(criterion) && !open.includes(observations));
  assert.equal((await request(route, { ...plan, intent: 'discuss', observations })).status, 400);
  for (const changes of [{ signature: 'stale' }, { scopeId: randomUUID() }, { revisionId: randomUUID() }]) {
    assert.equal((await request(route, { ...plan, ...changes })).status, 409);
  }
  assert.equal((await request(route.replace(project, other), plan)).status, 404);
  const tab = chrome && await page(375);
  const channels = tab && tab.getByRole('group', { name: 'Conversation', exact: true });
  if (tab) {
    await tab.goto(origin + path + '#revision-discussion');
    const panel = tab.locator('#revision-discussion');
    assert.ok((await panel.innerText()).includes('Playability Specialist'));
    assert.equal(await panel.locator('[name=revisionId]').inputValue(), '');
    assert.equal(await panel.locator('[name=message]').inputValue(), '');
    await panel.getByRole('link', { name: 'Discuss revision on Canvas' }).tap();
    await tab.waitForURL(origin + canvas);
    const side = tab.locator('.lc-discussion');
    assert.ok((await side.textContent()).includes('Playability Specialist'));
    assert.ok((await side.textContent()).includes('Tap → Tap → Text check'));
    assert.equal(await side.locator('[name=message]').inputValue(), '');
    plan.requestId = await side.locator('[name=requestId]').inputValue();
    const game = tab.frameLocator('iframe.web-player');
    await game.owner().scrollIntoViewIfNeeded();
    await game.getByRole('button', { name: 'Signal' }).tap();
    await game.locator('output').filter({ hasText: /^2$/u }).waitFor();
    await side.locator('[name=message]').fill(message);
    assert.equal(await tab.locator('#lc-text').isVisible(), false);
    await channels.getByRole('button', { name: 'Project chat' }).tap();
    assert.equal(await side.isVisible(), false);
    await tab.locator('#lc-text').fill('Keep my project chat draft separate.');
    await channels.getByRole('button', { name: 'Team review' }).tap();
    assert.equal(await side.locator('[name=message]').inputValue(), message);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await side.getByRole('button', { name: 'Draft team discussion' }).tap();
    await tab.waitForURL(url => url.searchParams.has('discussion'));
    await side.getByText(/Awaiting approval/u).waitFor({ timeout: 5000 });
    await side.locator('[name=message]').fill('Keep this next question unsent.');
  }
  const before = packets.length;
  const location = await post(route, plan);
  assert.equal(await post(route, plan), location);
  assert.equal((await request(route, { ...plan, revisionId })).status, 409);
  const fromMission = location.split('/').at(-1);
  const pinned = canvas + '&discussion=' + fromMission;
  if (tab) assert.equal(tab.url(), origin + pinned);
  assert.equal((await request(route, { ...plan, intent: 'discuss' }, { Accept: 'text/html' })).headers.get('location'), pinned);
  assert.equal((await request(pinned.replace(candidate, revisionId))).status, 404);
  const headers = { 'X-Canvas-Revision': candidate, 'X-Canvas-Comparison': id, 'X-Canvas-Followup': fromMission };
  const progress = extra => request(base + '/canvas/feed', null, { ...headers, ...extra });
  for (const change of [{ 'X-Canvas-Revision': revisionId }, { 'X-Canvas-Followup': randomUUID() },
    { 'X-Canvas-Comparison': randomUUID() }]) assert.equal((await progress(change)).status, 404);
  assert.equal((await progress({ 'X-Canvas-Recheck': fromMission })).status, 400);
  const pendingTeam = (await (await progress()).json()).replay;
  assert.ok(pendingTeam.includes(message) && pendingTeam.includes('Awaiting approval') && !pendingTeam.includes(observations));
  assert.equal(details(fromMission).state, 'draft');
  assert.equal(await worker.tick(), false);
  await build();
  const replies = await run(fromMission);
  const completeReply = (await (await progress()).json()).replay;
  assert.ok(completeReply.includes('data-replay-edit') && !completeReply.includes(observations));
  assert.ok((await (await request(pinned)).text()).includes('data-replay-edit'));
  if (tab) {
    const side = tab.locator('.lc-discussion');
    await side.locator('[data-replay-edit]').waitFor({ state: 'attached' });
    assert.equal(await tab.frameLocator('iframe.web-player').locator('output').innerText(), '2');
    assert.equal(await side.locator('[name=message]').inputValue(), 'Keep this next question unsent.');
    assert.equal(await tab.locator('.lc').getAttribute('data-revision'), candidate);
    assert.equal(await side.locator('[data-team-reply]').getAttribute('data-team-reply'), fromMission);
    await tab.getByRole('button', { name: 'Project chat', exact: true }).tap();
    assert.equal(await tab.locator('#lc-text').inputValue(), 'Keep my project chat draft separate.');
    const resume = tab.locator('[data-posts]').getByRole('link', { name: 'Team review · Next light 2' });
    assert.equal(await resume.getAttribute('href'), pinned + '#lc-chat');
    await resume.scrollIntoViewIfNeeded();
    await resume.tap();
    await side.waitFor();
    assert.equal(await side.locator('[name=message]').inputValue(), 'Keep this next question unsent.');
    assert.equal(await tab.frameLocator('iframe.web-player').locator('output').innerText(), '2');
    assert.equal(await channels.getByRole('button', { name: 'Team review' }).evaluate(button => button === document.activeElement), true);
    await side.locator('[name=message]').fill('');
    await channels.getByRole('button', { name: 'Project chat' }).tap();
    await tab.locator('#lc-text').fill('');
    await tab.goto(origin + location);
    assert.equal(await tab.getByText('Continue the discussion on Canvas').getAttribute('href'), pinned + '#lc-chat');
  }
  assert.deepEqual(replies.map(task => task.specialist), ['Game Systems Lead', 'Gameplay Designer', 'Playability Specialist', studioLead.name]);
  if (model) for (const task of replies) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer);
  }
  const sent = packets.slice(before);
  assert.ok(!JSON.stringify(sent).includes('Keep my project chat draft separate.'));
  assert.equal(sent[0].missionGoal, message);
  assert.ok(sent[0].sourcePost.text.includes(criterion));
  const sequence = 'Tap → Tap → Text check';
  for (const packet of sent) {
    assert.deepEqual(packet.canvasReference.tests, chrome ? [{ profile: 'phone', passed: 3, outcome: 'passed', sequence }] : []);
    assert.match(packet.canvasReference.evidenceLimit, chrome ? /browser matched the text/u : /no matched browser test/u);
    assert.doesNotMatch(JSON.stringify(packet), /tap button|expect text output/u);
    if (packet.assignments) assert.deepEqual(packet.canvasReference.priorIdea, { status: 'unverified', suggestion: study.evidence.suggestion });
    else assert.equal(packet.canvasReference.priorIdea, undefined);
  }
  for (const key of reports ?? []) assert.ok(!JSON.stringify(sent).includes(key));
  for (const excluded of [brief, observations, 'inconclusive', who.description, version.notes, candidate, revisionId, noteId]) {
    assert.ok(!JSON.stringify(sent).includes(excluded), excluded);
  }
  assert.deepEqual(sent.at(-1).canvasReply.replies.map(reply => reply.text), replies.slice(0, -1).map(task => task.answer.slice(0, 1600)));
  const last = replies.at(-1);
  const { options, contribution } = JSON.parse(last.lead_proposal);
  assert.equal(contribution.postId, replies[1].id);
  assert.equal(contribution.author, 'Gameplay Designer');
  assert.ok(replies[1].answer.includes(contribution.change) && replies[1].answer.includes(contribution.tradeoff));
  assert.ok(!JSON.stringify(sent).includes(contribution.postId));
  if (!model) assert.equal(contribution.change, 'Hold the first response longer.');
  if (model) t.diagnostic(JSON.stringify(options));
  assert.deepEqual(options.map(option => option.tasks.map(task => task.action)), [['plan'], ['plan']]);
  assert.deepEqual(options.map(option => option.tasks[0].specialist), ['Playability Specialist', 'Gameplay Designer']);
  assert.match(options[0].goal, /^Without editing/u);
  assert.match(options[1].goal, /^In a separate revision/u);
  assert.ok(options.every(option => option.goal.includes('Repeat the same inputs at the same pace.')));
  assert.equal(options[0].tasks[0].instructions, replies[2].answer);
  assert.equal(options[1].tasks[0].instructions, 'Use the same check · ' + replies[2].answer);
  const recheck = base + '/canvas?recheck=' + fromMission;
  const follow = { scopeId, requestId: randomUUID(), intent: 'recheck', ideaStatus: 'absent', message: 'I counted four after two taps. What should I try next?' };
  const count = store.missions.list(project).length;
  assert.equal((await request(recheck.replace(project, other))).status, 404);
  assert.equal((await request(recheck.replace(fromMission, check.split('/').at(-1)))).status, 404);
  assert.equal((await request(recheck, follow, { Cookie: '' })).status, 401);
  assert.equal((await request(recheck, follow, { Origin: 'https://elsewhere.test' })).status, 403);
  for (const extra of ['revision=' + revisionId, 'question=' + fromMission, 'check=' + fromMission, 'view=revision', 'recheck=' + fromMission]) {
    assert.equal((await request(recheck + '&' + extra)).status, 400);
  }
  assert.equal((await request(recheck.replace('canvas?', 'canvas/restart?'), { revisionId })).status, 400);
  for (const [change, status] of [[{ scopeId: randomUUID() }, 409], [{ revisionId }, 400], [{ intent: 'replay' }, 400],
    [{ ideaStatus: 'verified' }, 400], [{ earlierSuggestion: 'Other change' }, 400],
    [{ message: ' ' }, 400], [{ 'role-director': 'yes' }, 400]]) {
    assert.equal((await request(recheck, { ...follow, ...change })).status, status);
  }
  const initial = await request(recheck);
  assert.equal(initial.status, 200, await initial.clone().text());
  const html = await initial.text();
  assert.ok(html.includes('data-revision="' + candidate + '"') && html.includes(recheck));
  assert.ok(!html.includes(observations));
  assert.equal(store.missions.list(project).length, count);
  const report = tab && tab.locator('.lc-recheck');
  const player = tab && tab.frameLocator('iframe.web-player');
  if (tab) {
    await tab.reload();
    assert.ok((await tab.locator('body').innerText()).includes('The team worked from text.'));
    assert.equal(await tab.locator('[id^="direction-"]').count(), 2);
    const idea = tab.locator('#direction-' + last.id + '-specialist');
    assert.equal(await idea.locator('textarea').inputValue(), contribution.change);
    assert.equal(await idea.locator('[name=contributorTask]').inputValue(), replies[1].id);
    assert.equal(await tab.locator('#direction-' + last.id + '-1 [name=contributorTask]').count(), 0);
    await tab.getByRole('link', { name: 'Try this check on Canvas', exact: true }).tap();
    await tab.waitForURL(origin + recheck);
    assert.ok((await report.innerText()).includes(replies[2].answer));
    assert.ok((await report.innerText()).includes(sequence));
    const link = await report.getByRole('link', { name: 'Phone emulation report ↗' }).getAttribute('href');
    assert.ok(link.includes('revision=' + candidate) && link.includes('report=' + reports[1]) && !link.includes(reports[0]));
    assert.equal((await request(link)).status, 200);
    await report.locator('[name=ideaStatus]').selectOption(follow.ideaStatus);
    const practice = report.locator('[data-practice]');
    // Let Chrome paint the scrolled page before tapping where the game iframe was.
    await practice.locator('summary').scrollIntoViewIfNeeded();
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await practice.locator('summary').tap();
    await practice.locator('[data-practice-note]').first().waitFor({ timeout: 4000 });
    if (!model) {
      assert.match(replies[2].answer, /Compare the text result/u);
      assert.match(await practice.innerText(), /Text result[\s\S]+During play/u);
    }
    await practice.getByRole('button', { name: /Back to player/u }).tap();
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (let i = 0; i < 2; i++) await player.getByRole('button', { name: 'Signal' }).tap();
    assert.equal(await player.locator('output').innerText(), '4');
    await tab.locator('#lc-text').fill('Keep this unsent note.');
    follow.requestId = await report.locator('[name=requestId]').inputValue();
    const fields = practice.locator('[data-practice-note]');
    const message = report.locator('[name=message]');
    const move = practice.getByRole('button', { name: 'Move notes into report' });
    await move.tap();
    assert.match(await practice.getByRole('status').innerText(), /observation first/u);
    const labels = await fields.evaluateAll(notes => notes.map(note => note.dataset.practiceNote));
    assert.equal(labels.length, 2);
    await fields.first().fill('The output read four.');
    await practice.getByRole('button', { name: 'Restart for second pass' }).tap();
    await player.getByText('0', { exact: true }).waitFor();
    assert.equal(await fields.first().inputValue(), 'The output read four.');
    assert.equal(await tab.locator('#lc-text').inputValue(), 'Keep this unsent note.');
    for (let i = 0; i < 2; i++) await player.getByRole('button', { name: 'Signal' }).tap();
    assert.equal(await player.locator('output').innerText(), '4');
    await fields.last().fill('I noticed two changes.');
    await message.fill('x'.repeat(1590));
    await move.tap();
    assert.match(await practice.getByRole('status').innerText(), /Both drafts are unchanged/u);
    assert.equal(await message.inputValue(), 'x'.repeat(1590));
    assert.equal(await fields.first().inputValue(), 'The output read four.');
    await message.fill(follow.message);
    await move.tap();
    assert.equal(await fields.first().inputValue(), '');
    assert.equal(await fields.last().inputValue(), '');
    const composed = follow.message + '\n' + labels[0] + ' · The output read four.\n' + labels[1] + ' · I noticed two changes.';
    assert.equal(await message.inputValue(), composed);
    follow.message = composed.replace('I noticed two changes.', 'I saw two changes.');
    await message.fill(follow.message);
    await fields.last().fill('Private rehearsal note.');
    assert.equal(store.missions.list(project).length, count);
    await report.getByRole('button', { name: 'Draft a team follow-up' }).tap();
    await report.getByRole('link', { name: 'Review draft ↗' }).waitFor();
    assert.equal(await message.inputValue(), '');
    assert.equal(await fields.last().inputValue(), 'Private rehearsal note.');
    assert.equal(await player.locator('output').innerText(), '4');
    assert.equal(await tab.locator('#lc-text').inputValue(), 'Keep this unsent note.');
  }
  const submitted = await request(recheck, follow);
  assert.equal(submitted.status, 201, await submitted.clone().text());
  const { id: replyId, mode } = await submitted.json();
  assert.equal(mode, 'mission');
  assert.equal(details(replyId).state, 'draft');
  assert.equal(details(replyId).canvasReference.revisionId, candidate);
  assert.equal(details(replyId).canvasQuestion.source.recheckMissionId, fromMission);
  assert.equal((await request(canvas + '&discussion=' + replyId)).status, 404);
  assert.equal((await progress({ 'X-Canvas-Followup': replyId })).status, 404);
  assert.equal(details(replyId).canvasQuestion.source.ideaStatus, follow.ideaStatus);
  assert.equal((await request(recheck, { ...follow, ideaStatus: 'tried' })).status, 409);
  const watch = { 'X-Canvas-Recheck': fromMission, 'X-Canvas-Revision': candidate, 'X-Canvas-Followup': replyId };
  const poll = (changes = {}, projectBase = base) => request(projectBase + '/canvas/feed', undefined, { ...watch, ...changes });
  const waiting = await poll();
  assert.equal(waiting.status, 200, await waiting.clone().text());
  const preview = (await waiting.json()).replay;
  assert.match(preview, /0\/4 replies · Awaiting approval/u);
  assert.match(preview, /You left the earlier idea out/u);
  assert.ok(preview.includes(follow.message) && !preview.includes('data-replay-edit'));
  assert.equal((await poll({ 'If-None-Match': waiting.headers.get('etag') })).status, 304);
  for (const update of [{ 'X-Canvas-Revision': revisionId }, { 'X-Canvas-Recheck': replyId },
    { 'X-Canvas-Followup': fromMission }, { 'X-Canvas-Followup': randomUUID() }]) assert.equal((await poll(update)).status, 404);
  assert.equal((await poll({}, base.replace(project, other))).status, 404);
  const signedOut = await poll({ Cookie: '' });
  assert.equal(signedOut.status, 303);
  assert.equal(signedOut.headers.get('location'), '/studio/sign-in');
  assert.equal((await (await request(base + '/canvas/feed')).json()).replay, undefined);
  assert.equal((await request(recheck, { ...follow, message: 'Another observation' })).status, 409);
  assert.equal(await worker.tick(), false);
  assert.equal(store.missions.list(project).length, count + 1);
  const replyPath = base + '/missions/' + replyId;
  assert.ok((await (await request(replyPath)).text()).includes(recheck));
  assert.ok((await (await request(recheck)).text()).includes(replyPath));
  if (tab) assert.equal(await report.locator('[data-recheck-latest]').getAttribute('href'), replyPath);
  const checkpoint = packets.length;
  let lastTag = waiting.headers.get('etag');
  const sameTeam = await run(replyId, async count => {
    if (count === 4) return;
    const step = await poll({ 'If-None-Match': lastTag });
    assert.equal(step.status, 200);
    lastTag = step.headers.get('etag');
    const { replay } = await step.json();
    const members = details(replyId).tasks;
    assert.ok(replay.includes(count + '/4 replies') && replay.includes(members[count].specialist));
    assert.ok(!replay.includes('data-replay-edit') && !replay.includes('data-replay-craft'));
    for (const member of members.slice(0, count)) {
      assert.equal(member.run_state, 'completed');
      assert.ok(replay.includes(escapeHTML(member.answer)), member.specialist);
    }
    assert.equal((await poll({ 'If-None-Match': lastTag })).status, 304);
  });
  assert.deepEqual(sameTeam.map(task => task.specialist), replies.map(task => task.specialist));
  const responseCard = await poll({ 'If-None-Match': waiting.headers.get('etag') });
  assert.equal(responseCard.status, 200);
  const card = (await responseCard.json()).replay;
  const lead = JSON.parse(sameTeam.at(-1).lead_proposal);
  if (!model) {
    assert.equal(lead.prepared, true);
    assert.ok(card.includes('The lead chose from Studio’s suggested experiments.'));
    assert.equal(packets.slice(checkpoint).length, 5);
    assert.doesNotMatch(card, /unfinished/u);
  }
  assert.ok(card.includes(lead.rationale) && card.includes('You reported') && card.includes('Saved version'));
  assert.ok(card.includes('data-replay-edit') && card.includes(follow.message) && card.includes(sameTeam[2].answer));
  assert.ok((await (await request(replyPath)).text()).includes(lead.rationale));
  for (const excluded of [brief, observations, 'inconclusive', 'Keep this unsent note.', message]) assert.ok(!card.includes(excluded));
  assert.equal((await poll({ 'If-None-Match': responseCard.headers.get('etag') })).status, 304);
  const followPackets = packets.slice(checkpoint);
  for (const packet of followPackets) assert.deepEqual(packet.canvasReference.priorIdea, { status: 'creator-says-absent' });
  assert.ok(!JSON.stringify(followPackets).includes(study.evidence.suggestion));
  assert.equal(followPackets[0].missionGoal, follow.message);
  assert.ok(followPackets[0].sourcePost.precedingQuestion.includes(replies[2].answer));
  assert.ok(followPackets.at(-1).canvasReply.precedingQuestion.includes(replies[2].answer));
  for (const excluded of [observations, brief, 'inconclusive', 'Keep this unsent note.', 'Private rehearsal note.', 'I noticed two changes.', fromMission, candidate, message]) {
    assert.ok(!JSON.stringify(followPackets).includes(excluded), excluded);
  }
  assert.equal((await request(base + '/canvas?recheck=' + replyId)).status, 200);
  if (!model) {
    const fresh = await request(base + '/canvas?recheck=' + replyId, { ...follow,
      requestId: randomUUID(), message: 'What should I check if I am unsure?', ideaStatus: '' });
    assert.equal(fresh.status, 201);
    const child = details((await fresh.json()).id);
    assert.equal(child.canvasQuestion.source.ideaStatus, undefined);
    assert.equal(child.canvasQuestion.source.earlierSuggestion, study.evidence.suggestion);
    assert.deepEqual(child.canvasReference, details(replyId).canvasReference);
  }
  if (tab) {
    const summary = report.locator('[data-team-reply="' + replyId + '"]');
    await summary.locator('summary').first().tap({ timeout: 10000 });
    assert.ok((await summary.innerText()).includes(lead.rationale));
    assert.match(await report.locator('[data-recheck-notice]').innerText(), /Team reply ready below/u);
    const edit = summary.locator('[data-replay-edit]');
    const directionId = await edit.locator('[name=requestId]').inputValue();
    assert.ok(directionId && directionId !== 'undefined');
    await edit.locator('textarea').fill('Give each tap a separate flash.');
    const craft = summary.locator('[data-replay-craft]');
    await summary.getByText('Use or adjust this edit · Gameplay Designer', { exact: true }).tap();
    assert.equal(await craft.locator('textarea').inputValue(), lead.contribution.change);
    const craftId = await craft.locator('[name=requestId]').inputValue();
    assert.ok(craftId && craftId !== 'undefined' && craftId !== directionId);
    const myEdit = 'Show the response for one beat <after> the tap.';
    await craft.locator('textarea').fill(myEdit);
    const watchEdit = { fromMission: replyId, fromTask: sameTeam.at(-1).id, option: '1',
      requestId: directionId, brief: 'Give each tap a separate flash.' };
    assert.equal((await request(path + '/direction', watchEdit, { 'X-Canvas-Followup': fromMission })).status, 409);
    if (!model) {
      const another = 'What if I count <twice> & wait?';
      const form = report.locator('[data-trial]');
      assert.equal(await form.locator('[name=ideaStatus]').inputValue(), '');
      await form.locator('textarea').fill(another);
      await form.getByRole('button', { name: 'Draft a team follow-up' }).tap();
      const pending = report.locator('[data-replay-reply] [data-team-reply]');
      await pending.getByText(another, { exact: true }).waitFor();
      const pendingId = await pending.getAttribute('data-team-reply');
      assert.notEqual(pendingId, replyId);
      assert.ok(await report.locator('[data-replay-drafts]').getByText('Earlier direction').isVisible());
      assert.ok((await (await poll()).json()).replay.includes(follow.message));
      await run(pendingId);
      await pending.locator('summary').first().waitFor({ timeout: 10000 });
      assert.equal(await edit.locator('textarea').inputValue(), watchEdit.brief);
      assert.equal(await craft.locator('textarea').inputValue(), myEdit);
      assert.notEqual(await pending.locator('[data-replay-craft] [name=requestId]').inputValue(), craftId);
      assert.notEqual(await pending.locator('[data-replay-edit] [name=requestId]').inputValue(), directionId);
    }
    await craft.getByRole('button', { name: 'Save direction' }).tap();
    await craft.getByRole('link', { name: 'Continue with this edit ↗' }).waitFor();
    const original = store.releaseExperiment(project, craftId);
    assert.equal(original.direction, myEdit);
    assert.equal(original.change, lead.contribution.change);
    assert.equal(original.missionId, replyId);
    assert.equal(original.contributor, 'Gameplay Designer');
    assert.equal(await edit.locator('textarea').inputValue(), watchEdit.brief);
    await edit.getByRole('button', { name: 'Save direction' }).tap();
    const next = edit.getByRole('link', { name: 'Continue with this edit ↗' });
    await next.waitFor({ timeout: 5000 });
    assert.equal(await next.getAttribute('href'), base + '/canvas?note=' + directionId);
    assert.equal(store.releaseExperiment(project, directionId).direction, 'Give each tap a separate flash.');
    assert.equal(store.canvasNote(project, directionId).revision_id, candidate);
    assert.equal(store.releaseExperiment(project, directionId).missionId, replyId);
    assert.equal((await request(path + '/direction', watchEdit, { 'X-Canvas-Followup': replyId })).status, 201);
    assert.equal((await request(path + '/direction', { ...watchEdit, brief: 'Overwrite' }, { 'X-Canvas-Followup': replyId })).status, 409);
    assert.equal(tab.url(), origin + recheck);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await player.locator('output').innerText(), '4');
    assert.equal(await tab.locator('#lc-text').inputValue(), 'Keep this unsent note.');
    assert.equal(await report.locator('[data-practice-note]').last().inputValue(), 'Private rehearsal note.');
  }
  const draft = await request(location + '/tasks/' + last.id + '/proposal', { option: '0' });
  assert.equal(draft.status, 201);
  const { id: next } = await draft.json();
  assert.ok((await (await request(base + '/missions/' + next)).text()).includes(recheck));
  assert.equal(details(next).state, 'draft');
  assert.equal(details(next).canvasReference.revisionId, candidate);
  const [checkAgain] = await run(next);
  assert.equal(checkAgain.specialist, 'Playability Specialist');
  for (const excluded of [brief, observations, who.description, candidate, noteId]) {
    assert.ok(!JSON.stringify(packets.at(-1)).includes(excluded), excluded);
  }
  const pick = { fromMission, fromTask: last.id, option: '1', requestId: randomUUID(), revisionId,
    brief: 'Show a separate flash for each tap.' };
  for (const change of [{ 'X-Canvas-Revision': revisionId }, { 'X-Canvas-Comparison': randomUUID() },
    { 'X-Canvas-Followup': replyId }]) {
    assert.equal((await request(path + '/direction', pick, { ...headers, ...change })).status, 409);
    assert.ok(!store.canvasNote(project, pick.requestId));
  }
  const target = await post(path + '/direction', pick);
  assert.equal(target, base + '/canvas?note=' + pick.requestId);
  assert.equal(store.canvasNote(project, pick.requestId).revision_id, candidate);
  const reopened = await request(target);
  assert.equal(reopened.status, 200);
  const nextPlan = store.releaseExperiment(project, pick.requestId);
  assert.equal(nextPlan.direction, pick.brief);
  assert.equal(nextPlan.question, criterion);
  assert.ok(nextPlan.repeat.includes(replies[2].answer));
  if (!model && !tab) {
    // Rehearse an upgrade of a stopped copy that already has a direction,
    // before the creator could pick a specialist's edit separately.
    const archive = await mkdtemp(join(tmpdir(), 'gamebrain-contribution-'));
    t.after(() => rm(archive, { recursive: true, force: true }));
    await backupStudio(root, join(archive, 'snapshot'));
    await restoreStudioBackup(join(archive, 'snapshot'), join(archive, 'restored'));
    const file = join(archive, 'restored', 'studio.sqlite');
    const prior = new DatabaseSync(file);
    try {
      assert.equal(prior.prepare('SELECT count(*) AS n FROM experiment_direction').get().n, 1);
      prior.exec(`DROP TABLE experiment_contribution;
        UPDATE local_job SET input = json_remove(input, '$.canvasReplyPlan.team.replies[1].replayEdit')
          WHERE input -> '$.canvasReplyPlan.team.replies[1].replayEdit' IS NOT NULL;
        UPDATE local_job SET result = json_remove(result, '$.leadProposal.contribution', '$.replayEdit')
          WHERE result -> '$.leadProposal.contribution' IS NOT NULL OR result -> '$.replayEdit' IS NOT NULL;
        PRAGMA user_version = 84;`);
    } finally { prior.close(); }
    const restored = openStudio(file);
    try {
      assert.deepEqual(restored.releaseExperiment(project, pick.requestId), nextPlan);
      assert.equal(restored.missions.experimentRecheck(project, fromMission).contribution, undefined);
    } finally { restored.close(); }
  }
  assert.ok((await reopened.text()).includes('/comparisons?experiment=' + pick.requestId));
  assert.equal(await post(path + '/direction', pick), target);
  const memberPick = { ...pick, requestId: randomUUID(), contributorTask: contribution.postId };
  for (const contributorTask of [replies[2].id, sameTeam[1].id, randomUUID(), '']) {
    assert.equal((await request(path + '/direction', { ...memberPick, contributorTask })).status, 409);
    assert.ok(!store.canvasNote(project, memberPick.requestId));
  }
  assert.equal((await request(path + '/direction', { ...memberPick, option: '0' })).status, 409);
  const chosen = await post(path + '/direction', memberPick);
  const chosenPlan = store.releaseExperiment(project, memberPick.requestId);
  assert.equal(chosenPlan.contributor, contribution.author);
  const savedEdits = (await (await progress()).json()).directions;
  assert.ok(savedEdits.includes('data-saved-note="' + memberPick.requestId + '"'));
  assert.ok(savedEdits.includes('data-saved-note="' + pick.requestId + '"'));
  assert.ok(savedEdits.includes(contribution.author) && savedEdits.includes('Build and compare'));
  assert.ok(!savedEdits.includes(observations) && !savedEdits.includes('Give each tap a separate flash.'));
  assert.deepEqual(store.reviewDirections(other, fromMission), []);
  assert.equal(chosenPlan.direction, pick.brief);
  assert.equal(chosenPlan.change, contribution.change);
  assert.equal(chosenPlan.repeat, nextPlan.repeat);
  assert.equal(await post(path + '/direction', memberPick), chosen);
  assert.equal((await request(path + '/direction', { ...pick, requestId: memberPick.requestId })).status, 409);
  assert.equal((await request(path + '/direction', { ...memberPick, requestId: pick.requestId })).status, 409);
  assert.equal((await request(path + '/direction', { ...pick, option: '0' })).status, 409);
  assert.equal((await request(path + '/direction', { ...pick, fromMission: replyId,
    fromTask: sameTeam.at(-1).id })).status, 409);
  assert.ok((await (await request(path)).text()).includes(location));
  if (!model) {
    if (chrome) {
      const original = await post(route, { ...plan, requestId: randomUUID(), revisionId,
        message: 'Where should I begin when the test stops?' });
      const missionId = original.split('/').at(-1);
      const start = packets.length;
      const originalTasks = await run(missionId);
      assert.match(originalTasks[2].answer, /first unfinished step/u);
      const stopped = await (await request(base + '/canvas?recheck=' + missionId)).text();
      assert.ok(stopped.includes('At the stop') && stopped.includes('report=' + reports[0]));
      assert.ok(!stopped.includes('data-practice-restart') && !stopped.includes('Private rehearsal note.'));
      for (const packet of packets.slice(start)) {
        assert.match(packet.canvasReference.evidenceLimit, /browser stopped/u);
        assert.equal(packet.canvasReference.tests[0].sequence, 'Tap → Tap → Stopped at step 3 · Text check');
        assert.doesNotMatch(JSON.stringify(packet), /tap button|expect text output|Private rehearsal note/u);
      }
      // A new paired playtest replaces the evidence for new questions only.
      const retest = await post(path + '/playtest', { scopeId, requestId: randomUUID(),
        profile: 'phone', plan: 'tap button\nexpect text output | 2' });
      const fresh = (await run(retest.split('/').at(-1)))[1].delivery_id;
      const earlier = await (await request(pinned)).text();
      assert.ok(earlier.includes('Open current evidence') && !earlier.includes('value="discuss"'));
      assert.ok(earlier.includes('report=' + reports[1]) && !earlier.includes('report=' + fresh));
      const updated = await (await request(canvas)).text();
      assert.ok(updated.includes('report=' + fresh) && updated.includes('value="discuss"'));
      assert.equal((await request(route, { ...plan, requestId: randomUUID(), intent: 'discuss' })).status, 409);
    }
    const latest = await build();
    const link = randomUUID();
    const pairPath = await post(base + '/comparisons', { id: link, baseline: candidate, candidate: latest,
      criterion, experimentNoteId: memberPick.requestId });
    await post(pairPath, { verdict: 'baseline', observations: 'An unrelated private thought.' });
    const saved = store.missions.comparisonDiscussion(project, store.comparisons.get(project, link));
    const handoff = await post(pairPath + '/plan', { requestId: randomUUID(), scopeId, signature: saved.signature,
      revisionId: candidate, message: 'How should I check this edit?' });
    const after = packets.length;
    await run(handoff.split('/').at(-1));
    const context = packets.slice(after);
    assert.ok(!JSON.stringify(context[0]).includes(contribution.change));
    assert.deepEqual(context.at(-1).canvasReference.priorIdea, { status: 'unverified', suggestion: contribution.change });
    for (const excluded of [pick.brief, 'An unrelated private thought.', 'Try a shorter delay.', contribution.postId]) {
      assert.ok(!JSON.stringify(context).includes(excluded), excluded);
    }
  }
  if (chrome) await checkDirectionBuild({ store, project, other, root, base, origin, page, request, post, run, complete,
    worker, details, path, chosenPlan, revisionId, packets });
  // A creator can still try the specialist's check with planning turned off.
  store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  const offline = await request(recheck);
  assert.equal(offline.status, 200);
  const offlinePage = await offline.text();
  assert.ok(offlinePage.includes('Set up local planning') && offlinePage.includes('data-revision="' + candidate + '"'));
  assert.ok(offlinePage.includes('Guide me through this check') && !offlinePage.includes('data-move-notes'));
  assert.ok(!offlinePage.includes('name="intent" value="recheck"'));
  const blocked = await request(recheck, { ...follow, requestId: randomUUID() });
  assert.equal(blocked.status, 409, await blocked.clone().text());
  assert.deepEqual(store.comparisons.get(project, id), pair);
});

for (const source of ['revision', 'clip']) test('the original team plans from a download with a saved ' + source,
  { skip: source === 'clip' && !ffmpeg }, async t => {
  const { store, root, project: gameId, complete, request, post, libraryFiles, packets, page, origin } = await launchStudio(t);
  const clip = source === 'clip';
  const project = clip ? gameId : store.createProject({ ...who, media: 'content' });
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'yolo',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan'] });
  const add = label => store.addRevision(project, { ...version, label, destination: 'download', url: 'https://example.test/private' });
  const baseline = add('First version');
  const candidate = add('Second version');
  const view = { source };
  if (clip) {
    await promisify(execFile)(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x180:rate=24:duration=1', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'cut.mp4')]);
    const footage = await libraryFiles.attach('cut.mp4', data => store.library.saveGameplayFootage(project, baseline, data,
      { inputSha256: data.sha256, durationSeconds: 1 }));
    Object.assign(view, { clipId: footage.versionId, positionMs: '0' });
  }
  const check = await post(base + '/conversation/release-check', { scopeId, revisionId: baseline, key: store.releaseGuide(project, baseline).key });
  const checkId = check.split('/').at(-1);
  await complete(checkId, project);
  const experimentNoteId = randomUUID();
  const response = await request(base + '/canvas', { id: experimentNoteId, scopeId, revisionId: baseline, ...view,
    checkInTask: store.missions.details(project, checkId).tasks[1].id, brief: 'The first step is hard to follow.' });
  assert.equal(response.status, 201, await response.clone().text());
  await complete((await response.json()).id, project);
  const id = randomUUID();
  const path = await post(base + '/comparisons', { id, baseline, candidate, criterion: 'Is the first step clear?', experimentNoteId });
  await post(path, { verdict: 'candidate', observations: 'I prefer the second.' });
  const discussion = store.missions.comparisonDiscussion(project, store.comparisons.get(project, id));
  const before = packets.length;
  const location = await post(path + '/plan', { requestId: randomUUID(), scopeId, signature: discussion.signature,
    revisionId: baseline, message: 'Teach me how to check the first action.' });
  const fromMission = location.split('/').at(-1);
  await complete(fromMission, project);
  const { tasks } = store.missions.details(project, fromMission);
  assert.equal(tasks[2].specialist, clip ? 'Playability Specialist' : 'QA & Playtest Lead');
  assert.equal(tasks[0].specialist, clip ? 'Game Systems Lead' : 'Marketing & Audience Lead');
  const pinned = await request(base + '/canvas?comparison=' + id + '&revision=' + baseline + '&discussion=' + fromMission);
  assert.equal(pinned.status, 200);
  const conversation = await pinned.text();
  assert.ok(conversation.includes('data-team-reply="' + fromMission + '"'));
  assert.ok(conversation.includes(clip ? 'data-seek="0"' : 'Open external destination'));
  assert.ok(!conversation.includes('I prefer the second.'));
  const trial = base + '/canvas?recheck=' + fromMission;
  const screen = await request(trial);
  assert.equal(screen.status, 200, await screen.clone().text());
  const markup = await screen.text();
  assert.ok(markup.includes(clip ? 'data-seek="0"' : 'Open external destination'));
  if (clip) {
    for (const packet of packets.slice(before)) {
      assert.deepEqual(packet.canvasReference.view, { source: 'clip', marked: true });
      assert.doesNotMatch(JSON.stringify(packet), /0\.000 s/u);
    }
  }
  if (chrome && clip) {
    const mobile = await page(375);
    await mobile.goto(origin + trial);
    assert.ok((await mobile.locator('video.review-video').getAttribute('src')).includes(view.clipId));
    await mobile.getByRole('button', { name: 'Replay around 0.000 s' }).tap();
    await mobile.waitForFunction(() => document.querySelector('video.review-video').currentTime > 0);
    const form = mobile.locator('.lc-recheck form');
    const message = 'I can now see both pulses.';
    await form.locator('textarea').fill(message);
    const scope = { workspace: root, agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan'] };
    const total = store.missions.list(project).length;
    store.missions.saveScope(project, { ...scope, mode: 'mission' });
    await form.getByRole('button', { name: 'Ask the team · Scoped YOLO' }).tap();
    await form.getByRole('button', { name: 'Use approval before replies' }).tap();
    assert.equal(await form.locator('textarea').inputValue(), message);
    store.missions.saveScope(project, { ...scope, mode: 'yolo' });
    await form.getByRole('button', { name: 'Draft a team follow-up' }).tap();
    await form.getByRole('button', { name: 'Use Scoped YOLO for this follow-up' }).tap();
    assert.equal(await form.locator('textarea').inputValue(), message);
    assert.equal(store.missions.list(project).length, total);
    await form.getByRole('button', { name: 'Ask the team · Scoped YOLO' }).tap();
    await form.getByRole('link', { name: 'Open mission ↗' }).waitFor();
    assert.equal(store.missions.list(project).length, total + 1);
    const follow = store.missions.experimentRecheck(project, fromMission).recent;
    assert.equal(store.missions.details(project, follow.id).state, 'ready');
    assert.equal(store.missions.details(project, follow.id).goal, message);
  }
  assert.doesNotMatch(JSON.stringify(packets.slice(before)), /example\.test|clipId|first step is hard|I prefer the second/u);
  const requestId = randomUUID();
  assert.equal(await post(path + '/direction', { requestId, fromMission, fromTask: tasks.at(-1).id, option: '0',
    brief: 'Check the first step again.' }), base + '/canvas?note=' + requestId);
  const note = store.canvasNote(project, requestId);
  assert.equal(note.revision_id, baseline);
  assert.equal(note.clip_id, view.clipId ?? null);
  assert.equal(note.position_ms, clip ? 0 : null);
  assert.equal(store.comparisons.get(project, id).verdict, 'candidate');
});

test('a release observation saves the open version and asks the original team without retyping the note',
  { timeout: 240_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_OBSERVATION_OPENBOT;
  const { store, project, other, root, base, origin, post, build, request, page, packets, worker, complete } = await launchStudio(t, model);
  const revisionId = await build();
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const scopeId = store.missions.saveScope(project, scope);
  const check = await post(base + '/conversation/release-check', { revisionId, scopeId, key: store.releaseGuide(project, revisionId).key });
  const checkId = check.split('/').at(-1);
  const earlier = () => store.missions.details(project, checkId);
  const path = base + '/canvas';
  const brief = 'When I tap Signal twice quickly, I can only see one pulse.';
  const fields = { scopeId, checkInTask: earlier().tasks[1].id, brief, id: randomUUID(), revisionId, source: 'web' };
  assert.equal((await request(path, fields)).status, 404);
  await post(check + '/authorize', { mode: 'mission', reviewed: earlier().reviewKey });
  await complete(checkId);
  const newer = await build();
  const [specialist, main] = earlier().tasks;
  const respond = path + '?respond=' + main.id;
  assert.ok((await (await request(check)).text()).includes(respond + '#lc-chat'));
  assert.equal((await request(respond.replace(project, other))).status, 404);
  assert.equal((await request(respond + '&revision=' + newer)).status, 409);
  assert.equal((await request(path + '?respond=' + specialist.id)).status, 404);
  assert.equal((await request(path, fields, { Cookie: '' })).status, 401);
  assert.equal((await request(path, fields, { Origin: 'https://elsewhere.test' })).status, 403);
  for (const [changes, code] of [[{ revisionId: newer }, 409], [{ checkInTask: specialist.id }, 404],
    [{ scopeId: randomUUID() }, 409], [{ source: 'clip' }, 409], [{ 'role-editor': 'yes' }, 400],
    [{ standalone: 'yes' }, 400], [{ brief: '' }, 400], [{ positionMs: '230' }, 400]]) {
    assert.equal((await request(path, { ...fields, ...changes })).status, code, JSON.stringify(changes));
  }
  assert.equal((await request(path.replace(project, other), fields)).status, 409);
  assert.throws(() => store.missions.draftReleaseObservation(project, fields, task => {
    if (task.specialist === 'Main Studio Agent') throw new Error('Second role unavailable');
  }), /Second role unavailable/u);
  assert.equal(store.canvasNote(project, fields.id), undefined);
  assert.equal(store.missions.list(project).length, 1);
  const tab = chrome && await page(375);
  const teamButton = tab && tab.getByRole('button', { name: 'Report what I noticed' });
  const player = tab && tab.frameLocator('iframe.web-player');
  if (tab) {
    await tab.goto(origin + path + '?revision=' + newer);
    assert.equal(await teamButton.count(), 0);
    await tab.goto(origin + path + '?revision=' + revisionId);
    await signalOnce(player);
    const editor = tab.locator('#lc-text');
    await editor.fill(brief);
    await teamButton.tap();
    assert.equal(await editor.inputValue(), brief);
    await tab.locator('[data-clear-team]').tap();
    assert.equal(await editor.inputValue(), brief);
    await teamButton.tap();
    fields.id = await tab.locator('[data-compose] [name=id]').inputValue();
    await tab.getByRole('button', { name: 'Save and draft follow-up' }).tap();
    await tab.getByText(/Observation saved/u).waitFor();
    await tab.getByRole('link', { name: 'Review observation', exact: true }).waitFor();
    assert.equal(await editor.inputValue(), '');
    assert.equal(await player.locator('output').innerText(), '1');
  }
  const sent = await request(path, fields);
  assert.equal(sent.status, 201, await sent.clone().text());
  const { id } = await sent.json();
  const detail = () => store.missions.details(project, id);
  assert.equal(detail().state, 'draft');
  assert.deepEqual(detail().tasks.map(task => task.specialist), ['Playability Specialist', 'Main Studio Agent']);
  assert.equal(store.missions.list(project).length, 2);
  assert.equal(store.canvasNote(project, fields.id).revision_id, revisionId);
  assert.equal(detail().releaseObservation.coaching, main.answer);
  const index = base + '/comparisons';
  const start = index + '?experiment=' + fields.id;
  assert.equal((await request(start)).status, 409);
  assert.equal((await request(path, { ...fields, brief: 'Changed text.' })).status, 409);
  assert.equal((await request(path, { ...fields, source: 'revision' })).status, 409);
  const mission = base + '/missions/' + id;
  const panel = await (await request(mission)).text();
  assert.ok(panel.includes(check + '#task-' + main.id) && panel.includes(path + '?note=' + fields.id));
  assert.equal(await worker.tick(), false);
  await post(mission + '/authorize', { mode: 'mission', reviewed: detail().reviewKey });
  await complete(id);
  const [lead, coach] = detail().tasks;
  const follow = packets.filter(packet => packet.releaseObservation);
  assert.equal(follow.at(-1).priorHandoff, lead.answer);
  assert.ok(follow.every(p => p.releaseObservation.observation === brief && p.releaseObservation.specialistCheck === specialist.answer));
  assert.doesNotMatch(JSON.stringify(follow), /First light|Next light|Watch for a signal|Time the first pulse/u);
  assert.match(coach.answer, /\?$/u);
  if (model) {
    for (const task of [lead, coach]) assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(lead.answer + '\n' + coach.answer);
  }
  const posts = store.conversation(project).recent.filter(row => row.observation_note === fields.id);
  assert.deepEqual(posts.map(row => row.kind).sort(), ['brief', 'handoff', 'handoff']);
  assert.ok(posts.every(row => row.original_check === checkId));
  const testPlan = store.releaseExperiment(project, fields.id);
  assert.equal(testPlan.observation, brief);
  assert.equal(testPlan.revisionId, revisionId);
  assert.ok(coach.answer.includes(testPlan.change) && coach.answer.endsWith(testPlan.question));
  assert.deepEqual(posts.filter(row => row.experiment).map(row => row.id), [coach.id]);
  assert.equal((await request(start.replace(project, other))).status, 409);
  assert.equal((await request(start, undefined, { Cookie: '' })).status, 303);
  assert.ok((await (await request(mission)).text()).includes(start));
  const pair = { id: randomUUID(), baseline: revisionId, candidate: newer, criterion: testPlan.question, experimentNoteId: fields.id };
  for (const changes of [{ baseline: newer, candidate: revisionId }, { experimentNoteId: randomUUID() },
    { experimentTime: '1.2' }]) assert.equal((await request(index, { ...pair, ...changes })).status, 409);
  assert.equal(store.comparisons.list(project).rows.length, 0);
  // An unrelated review of precisely this pair is independent, even with identical wording.
  const { experimentNoteId, ...plain } = pair;
  const otherPair = await post(index, { ...plain, id: randomUUID() });
  assert.ok(!(await (await request(otherPair)).text()).includes('data-experiment'));
  const myVerdict = { verdict: 'inconclusive', observations: 'I saw one pulse in both versions. Try a slower pair of signals.' };
  if (tab) {
    const links = tab.getByRole('link', { name: 'Reopen observation', exact: true });
    await links.last().waitFor({ timeout: 14000 });
    assert.equal(await links.last().getAttribute('href'), path + '?note=' + fields.id);
    assert.equal(await player.locator('output').innerText(), '1');
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const tryIt = tab.getByRole('link', { name: 'Try this experiment' });
    await tryIt.waitFor();
    assert.equal(await tryIt.getAttribute('href'), start);
    await tab.goto(origin + start);
    assert.equal(await tab.locator('[name=baseline]').inputValue(), revisionId);
    assert.equal(await tab.locator('[name=criterion]').inputValue(), testPlan.question);
    assert.equal(await tab.locator('[name=candidate]').inputValue(), '');
    assert.equal(await tab.locator('[name=candidate] option').count(), 2);
    pair.id = await tab.locator('form[action="' + index + '"] [name=id]').inputValue();
    await tab.locator('[name=candidate]').selectOption(newer);
    await tab.getByRole('button', { name: 'Open comparison' }).tap();
    await tab.waitForURL(origin + index + '/' + pair.id);
    const advice = tab.locator('[data-experiment]');
    assert.ok((await advice.innerText()).includes(testPlan.change.split('. ')[0]));
    assert.ok((await tab.getByRole('link', { name: /Review both versions ↓/u }).boundingBox()).y < tab.viewportSize().height);
    await advice.locator('summary').tap();
    assert.ok((await advice.innerText()).includes(brief));
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const role of ['baseline', 'candidate']) await signalOnce(tab.frameLocator('iframe[title^="Play ' + role + '"]'));
    await tab.locator('[name=verdict]').selectOption(myVerdict.verdict);
    await tab.locator('[name=observations]').fill(myVerdict.observations);
    await tab.getByRole('button', { name: 'Record verdict' }).tap();
    await tab.getByText(myVerdict.observations, { exact: true }).waitFor();
  }
  const paired = await post(index, pair);
  if (!tab) await post(paired, myVerdict);
  assert.equal((await request(index, { ...plain, id: pair.id })).status, 409);
  assert.equal(store.comparisons.get(project, pair.id).observations, myVerdict.observations);
  assert.deepEqual(store.comparisons.list(project, 1, experimentNoteId).rows.map(row => row.id), [pair.id]);
  assert.equal(store.comparisons.get(project, otherPair.split('/').at(-1)).verdict, null);
  assert.ok((await (await request(start)).text()).includes(paired));
  assert.ok((await (await request(mission)).text()).includes('Next light 2 · Needs another check'));
  assert.ok((await (await request(path)).text()).includes(paired));
  // Exercise both a relocated restore and a real schema 82 upgrade from a
  // second stopped copy, retaining old handoffs without inventing links.
  const archive = await mkdtemp(join(tmpdir(), 'gamebrain-experiment-'));
  t.after(() => rm(archive, { recursive: true, force: true }));
  await backupStudio(root, join(archive, 'snapshot'));
  for (const version of [95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82]) {
    const dir = join(archive, 'schema-' + version);
    await restoreStudioBackup(join(archive, 'snapshot'), dir);
    const db = join(dir, 'studio.sqlite');
    if (version < 95) {
      const prior = new DatabaseSync(db);
      try {
        assert.ok(prior.prepare("SELECT 1 FROM local_job WHERE result ->> '$.experiment.question' = ?").get(testPlan.question));
        prior.exec('DROP TABLE teaser_kit; PRAGMA user_version = 94;');
        if (version < 94) prior.exec('DROP TABLE teaser_response; PRAGMA user_version = 93;');
        if (version < 93) prior.exec('DROP TABLE impression_edit; PRAGMA user_version = 92;');
        if (version < 92) prior.exec('DROP TABLE retest_response; DROP TABLE impression_retest; PRAGMA user_version = 91;');
        if (version < 91) prior.exec('DROP TABLE impression_review; PRAGMA user_version = 90;');
        if (version < 90) prior.exec('DROP TABLE first_screening; PRAGMA user_version = 89;');
        if (version < 89) prior.exec('DROP TABLE first_play; PRAGMA user_version = 88;');
        if (version < 88) prior.exec('DROP TABLE playable_origin; PRAGMA user_version = 87;');
        if (version < 87) prior.exec('DROP TABLE studio_idea; PRAGMA user_version = 86;');
        if (version < 86) prior.exec('DROP TABLE comparison_option_note; DROP INDEX experiment_directions_by_mission; PRAGMA user_version = 85;');
        if (version < 85) prior.exec('DROP TABLE experiment_contribution; PRAGMA user_version = 84;');
        if (version < 84) prior.exec('DROP TABLE screening_assembly; DROP TABLE screening_copy; DROP TABLE experiment_direction; PRAGMA user_version = 83;');
        if (version === 82) prior.exec(`DROP TABLE release_experiment_comparison;
          UPDATE local_job SET result = json_remove(result, '$.experiment') WHERE result ->> '$.experiment' IS NOT NULL;
          PRAGMA user_version = 82;`);
      } finally { prior.close(); }
    }
    const restored = openStudio(db);
    try {
      const plan = restored.releaseExperiment(project, fields.id);
      assert.equal(plan.change, testPlan.change);
      assert.equal(plan.question, testPlan.question);
      assert.equal(plan.latest?.id, version < 83 ? undefined : pair.id);
      assert.equal(restored.comparisons.get(project, pair.id).observations, myVerdict.observations);
    } finally { restored.close(); }
    const check = new DatabaseSync(db);
    try {
      assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
      for (const table of ['teaser_kit', 'teaser_response', 'impression_edit', 'retest_response', 'impression_retest', 'impression_review', 'first_screening', 'first_play', 'playable_origin', 'studio_idea', 'comparison_option_note', 'experiment_contribution', 'experiment_direction', 'screening_copy', 'screening_assembly']) {
        assert.equal(check.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0);
      }
      assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
    } finally { check.close(); }
  }
  assert.equal(store.canvasVersions.state(project).current.id, newer);
  assert.equal(store.catalog().length, 0);
  // Older questions remain actionable after they fall out of the recent feed.
  // The worker clock advances four seconds per tick, independent of wall time.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  try {
    for (let i = 0; i < 31; i++) store.postBrief(project, { id: randomUUID(), brief: 'Other scene ' + i });
  } finally { t.mock.timers.reset(); }
  assert.ok(!store.conversation(project).recent.some(row => row.id === main.id));
  const archived = await (await request(respond)).text();
  assert.ok(archived.includes('data-saved-check="' + main.id + '"'));
  assert.ok((await (await request(base + '?chat=2')).text()).includes(respond + '#lc-chat'));
  if (tab) {
    await tab.goto(origin + check);
    await tab.getByRole('link', { name: 'Answer in Canvas' }).tap();
    await tab.waitForURL(origin + respond + '#lc-chat');
    await tab.locator('[data-saved-check] summary').tap();
    assert.ok((await tab.locator('[data-saved-check]').innerText()).includes(specialist.answer));
    assert.equal(await tab.locator('[data-compose] [name=revisionId]').inputValue(), revisionId);
    await tab.locator('#lc-text').fill('A late observation about the same pulse.');
  }
  const auto = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.equal((await request(path, { ...fields, id: randomUUID() })).status, 409);
  if (tab) {
    await tab.getByRole('button', { name: 'Save and draft follow-up' }).tap();
    await tab.getByText(/Permissions changed/u).waitFor();
    assert.equal(await tab.locator('#lc-text').inputValue(), 'A late observation about the same pulse.');
    assert.equal(store.missions.list(project).length, 2);
    await tab.locator('[data-clear-team]').tap();
    await tab.getByRole('button', { name: 'Resume check-in', exact: true }).tap();
    assert.equal(await tab.locator('#lc-text').inputValue(), 'A late observation about the same pulse.');
    assert.equal(store.missions.list(project).length, 2);
    await tab.getByRole('button', { name: 'Save and ask · Scoped YOLO' }).tap();
    await tab.getByText('Observation saved. Team queued.', { exact: false }).waitFor();
    assert.equal(store.missions.list(project).length, 3);
  }
  const next = await request(path, { ...fields, id: randomUUID(), scopeId: auto });
  assert.equal(store.missions.details(project, (await next.json()).id).state, 'ready');
});

test('a creator can carry an experiment into a private game edit and compare it without a first-move plan', async t => {
  const prompts = [];
  const developer = { provider: 'ollama', model: 'test-developer', async installedDigest() { return 'b'.repeat(64); },
    async complete({ messages }) {
      prompts.push(messages[1].content);
      const result = prompts.length === 1 ? { html: `<!doctype html><html><body>
        <button id="action">Signal</button><button id="reset">Reset</button>
        <output id="moves">0</output><p id="pulse"></p>
        <script>let count=0;action.onclick=()=>{moves.value=++count;pulse.textContent="●"};
        reset.onclick=()=>{moves.value=count=0;pulse.textContent=""}</script></body></html>` } :
        prompts.length === 3 ? { summary: 'Use a star for every tap.', before: 'pulse.textContent+="●"', after: 'pulse.textContent+="★"',
          check: 'Tap twice and count the stars.' } :
        { summary: 'Draw each pulse separately.', before: 'pulse.textContent="●"', after: 'pulse.textContent+="●"',
          check: 'Tap twice and count the dots.' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
    } };
  const { store, project, root, base, post, request, complete, origin, page, packets } = await launchStudio(t, null, developer);
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'yolo',
    agentIds: [modelTrialSpecialist.id, specialistConsultant.id, studioLead.id], actions: ['build', 'plan'] });
  async function run(url, fields) {
    const id = (await post(url, fields)).split('/').at(-1);
    await complete(id);
    const done = store.missions.details(project, id);
    assert.ok(done.complete, JSON.stringify(done.tasks.map(task => task.answer)));
    return done;
  }
  const prototype = base + '/prototype/';
  const canvas = base + '/canvas';
  const briefId = randomUUID();
  store.postBrief(project, { id: briefId, brief: 'Send a signal and watch for one pulse per tap.' });
  const build = { action: 'yolo', crew: 'solo', style: 'custom', model: 'studio', scopeId, requestId: randomUUID() };
  const original = await run(prototype + briefId, build);
  const revisionId = original.prototype.revisionId;
  const check = await run(base + '/conversation/release-check', { revisionId, scopeId, key: store.releaseGuide(project, revisionId).key });
  const id = randomUUID();
  const observation = { id, brief: 'Two quick taps give one pulse.', scopeId, source: 'web', revisionId, checkInTask: check.tasks[1].id };
  await complete((await (await request(canvas, observation)).json()).id);
  const plan = store.releaseExperiment(project, id);
  const start = base + '/comparisons?experiment=' + id;
  assert.ok((await (await request(start)).text()).includes(prototype + id));
  assert.ok((await (await request(prototype + id)).text()).includes(plan.change));
  const edit = { ...build, requestId: randomUUID(), sourceId: revisionId, sourceSha256:
    store.revisionWebBuild(project, revisionId).build.files[0].sha256, target: 'code', experimentChange: 'Keep a dot for every tap.' };
  const updated = await run(prototype + id, edit);
  assert.equal((await request(prototype + id, { ...edit, experimentChange: 'Change the score.' })).status, 409);
  assert.ok(prompts.at(-1).includes(edit.experimentChange) && prompts.at(-1).includes(observation.brief));
  assert.ok(!prompts.at(-1).includes(plan.change));
  const candidate = updated.prototype.revisionId;
  async function testTwoTaps(tab, expected) {
    const player = tab.frameLocator('iframe.web-player');
    const signal = player.locator('#action');
    // Finish positioning the new revision before injecting either touch.
    // A later comparison can start at a different scroll position.
    await tab.locator('iframe.web-player').scrollIntoViewIfNeeded();
    await signal.scrollIntoViewIfNeeded();
    assert.equal(await player.locator('#moves').innerText(), '0');
    const box = await signal.boundingBox();
    const { width, height } = tab.viewportSize();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
    // Keep both taps back to back. Touch injection may resolve before the
    // iframe handles the second click. Check the independent move counter
    // before comparing the pulse, even for the one-dot original.
    for (let i = 0; i < 2; i++) await signal.tap();
    await player.locator('#moves').filter({ hasText: /^2$/u }).waitFor({ state: 'attached', timeout: 3000 });
    assert.equal(await player.locator('#pulse').innerText(), expected);
  }
  const html = await (await request(canvas + '?revision=' + candidate)).text();
  assert.ok(html.includes(plan.question) && html.includes('name="experimentNoteId" value="' + id + '"'));
  if (chrome) {
    const tab = await page(375);
    await tab.goto(origin + canvas + '?revision=' + candidate);
    await testTwoTaps(tab, '●●');
    const compare = tab.getByRole('button', { name: 'Compare with original' });
    await compare.scrollIntoViewIfNeeded();
    const response = tab.waitForResponse(r => r.url() === origin + base + '/comparisons');
    await compare.tap();
    const posted = await response;
    assert.equal(posted.status(), 303, posted.status() === 303 ? '' : (await posted.text()).slice(-800));
    await tab.waitForURL(origin + base + '/comparisons/*');
    const pair = store.comparisons.get(project, tab.url().split('/').at(-1));
    assert.deepEqual([pair.baseline_id, pair.candidate_id, pair.criterion], [revisionId, candidate, plan.question]);
    assert.equal(store.comparisons.experimentLink(project, pair.id).brief_id, id);
    const changes = tab.locator('[data-saved-changes]');
    await changes.getByText('Inspect the edit').tap({ timeout: 3000 });
    assert.deepEqual(await changes.locator('code').allTextContents(), ['pulse.textContent="●"', 'pulse.textContent+="●"']);
    assert.deepEqual(await changes.locator('mark').allTextContents(), ['+']);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  const first = store.releaseExperiment(project, id).latest?.id ?? randomUUID();
  const comparisons = base + '/comparisons';
  const path = comparisons + '/' + first;
  if (!chrome) await post(comparisons, { id: first, baseline: revisionId, candidate, criterion: plan.question, experimentNoteId: id });
  const observations = 'The second dot is hard to see on this phone.';
  await post(path, { verdict: 'candidate', observations });
  const before = store.comparisons.get(project, first);
  const propose = (pair, revisionId) => run(comparisons + '/' + pair.id + '/plan', {
    requestId: randomUUID(), revisionId, scopeId, message: 'Can I make each pulse stand out?',
    signature: store.missions.comparisonDiscussion(project, pair).signature });
  const advice = await propose(before, candidate);
  const direction = { fromMission: advice.id, fromTask: advice.tasks[3].id, option: '1',
    requestId: randomUUID(), brief: 'Use one star per tap.' };
  const destination = await post(path + '/direction', direction);
  assert.equal(destination, prototype + direction.requestId);
  const editor = await (await request(destination)).text();
  assert.ok(editor.includes(plan.question) && editor.includes(advice.tasks[2].answer));
  assert.ok(editor.includes(direction.brief) && !editor.includes('name="experimentChange"'));
  assert.equal((await request(destination, edit)).status, 409);
  const next = await run(destination, { ...build, requestId: randomUUID(), sourceId: candidate,
    sourceSha256: store.revisionWebBuild(project, candidate).build.files[0].sha256, target: 'code' });
  assert.ok(prompts.at(-1).includes(direction.brief) && !prompts.at(-1).includes(observations));
  const third = next.prototype.revisionId;
  const compare = store.productionDirection(project, { id: third, mission_id: next.id }).comparison;
  assert.deepEqual([compare.baseline, compare.candidate, compare.noteId, compare.criterion],
    [candidate, third, direction.requestId, plan.question]);
  if (chrome) {
    const tab = await page(375);
    for (const [version, expected] of [[third, '★★'], [candidate, '●●'], [revisionId, '●']]) {
      await tab.goto(origin + canvas + '?revision=' + version);
      await testTwoTaps(tab, expected);
      if (version === third) {
        assert.ok((await tab.locator('[data-experiment]').innerText()).includes(advice.tasks[2].answer));
        assert.equal(await tab.locator('[name=experimentNoteId]').inputValue(), direction.requestId);
      }
    }
  }
  const another = randomUUID();
  const pair = { id: another, baseline: candidate, candidate: third, criterion: plan.question, experimentNoteId: direction.requestId };
  assert.equal((await request(comparisons, { ...pair, baseline: revisionId })).status, 409);
  const review = await post(comparisons, pair);
  const diff = await (await request(review)).text();
  assert.match(diff, /Game code changed in the saved edit/u);
  assert.ok(diff.includes('★') && diff.includes('●'));
  await post(review, { verdict: 'equivalent', observations: 'Both taps count.' });
  const boundary = packets.length;
  const team = await propose(store.comparisons.get(project, another), third);
  assert.deepEqual(team.tasks.map(t => t.specialist), advice.tasks.map(t => t.specialist));
  const mission = await (await request(base + '/missions/' + team.id)).text();
  assert.match(mission, /Saved changes shared with the team[\s\S]*Game code changed in the saved edit/u);
  assert.doesNotMatch(mission, /pulse\.textContent|[●★]/u);
  assert.equal(packets.length - boundary, 4);
  for (const packet of packets.slice(boundary)) {
    assert.deepEqual(packet.canvasReference.recordedChanges, ['Game code changed in the saved edit.', 'Game files from original to revision · 1 changed.']);
    assert.doesNotMatch(JSON.stringify(packet), /pulse\.textContent|[●★]|index\.html/u);
  }
  for (const privateText of [direction.brief, observations, observation.brief, 'Both taps count.']) {
    assert.ok(!JSON.stringify(packets.slice(boundary)).includes(privateText));
  }
  assert.deepEqual(store.comparisons.get(project, first), before);
  assert.equal(store.releaseExperiment(project, id).latest.id, first);
  assert.equal(store.releaseExperiment(project, direction.requestId).latest.id, another);
});

test('the release check-in stays with the open version and brings specialist advice back to the conversation',
  { timeout: 180_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_RELEASE_CHECK_OPENBOT;
  const { store, project, other, origin, root, base, request, build, page, packets, worker, post, complete } = await launchStudio(t, model);
  const revisionId = await build();
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const scopeId = store.missions.saveScope(project, scope);
  const path = base + '/conversation/release-check';
  const room = base + '/canvas?revision=' + revisionId;
  const feed = base + '/canvas/feed';
  const headers = { 'X-Canvas-Revision': revisionId };
  const read = () => store.releaseGuide(project, revisionId, scopeId);
  const fields = () => ({ revisionId, scopeId, key: read().key });
  const next = () => request(feed, null, headers);
  const initial = fields();
  assert.equal(read().stage, 'review');
  const wait = await post(path, initial);
  const waiting = store.missions.details(project, wait.split('/').at(-1));
  assert.equal(waiting.tasks[0].specialist, 'Playability Specialist');
  store.review(project, revisionId, { reviewer: 'QA', decision: 'accepted', evidence: 'Private reviewer evidence' });
  assert.equal(read().stage, 'listing');
  assert.equal((await request(path, initial)).status, 409);
  assert.equal((await request(wait + '/authorize', { mode: 'mission', reviewed: waiting.reviewKey })).status, 409);
  const asset = store.marketing.addCopy(project, { revisionId, title: 'Private headline', channel: 'social', copy: 'Private wording.' });
  const check = fields();
  const copyPath = base + '/marketing/assets/' + asset + '/review';
  assert.equal(read().href, copyPath);
  const newer = await build();
  store.canvasVersions.change(project, { revisionId, expected: store.canvasVersions.state(project).key, action: 'keep' });
  assert.equal((await request(path, check, { Cookie: '' })).status, 401);
  assert.equal((await request(path, check, { Origin: 'https://example.test' })).status, 403);
  assert.equal((await request(path, { ...check, revisionId: newer })).status, 409);
  assert.equal((await request(path, { ...check, key: 'invalid' })).status, 409);
  assert.equal((await request(path.replace(project, other), check)).status, 409);
  const history = await (await request(base)).text();
  assert.ok(history.includes('Review social post') && history.includes(check.key));
  const cross = await request(feed.replace(project, other), null, headers);
  assert.equal((await cross.json()).releaseStep, '');
  const current = await next();
  const before = await current.json();
  assert.ok(before.releaseStep.includes(copyPath) && before.releaseStep.includes('First light'));
  assert.equal((await request(feed, null, { ...headers, 'If-None-Match': current.headers.get('etag') })).status, 304);
  const tab = chrome && await page(375);
  const panel = tab && tab.locator('[data-release-step]');
  const composer = tab && tab.locator('#lc-text');
  const frame = tab && tab.frameLocator('iframe.web-player');
  if (tab) {
    await tab.goto(origin + room);
    await signalOnce(frame);
    await composer.fill('Keep this note while the team works');
    await panel.locator('summary').tap();
    assert.equal(await panel.getByRole('link', { name: 'Review social post' }).getAttribute('href'), copyPath);
    const [popup] = await Promise.all([tab.waitForEvent('popup'), panel.getByRole('button', { name: 'Draft release check-in' }).tap()]);
    await popup.waitForURL('**/missions/*');
    await popup.getByRole('heading', { name: 'Release check-in · First light' }).first().waitFor();
    assert.equal(await popup.getByText('Add specialist task', { exact: true }).count(), 0);
    await popup.close();
  }
  const mission = await post(path, check);
  assert.equal(await post(path, check), mission);
  const id = mission.split('/').at(-1);
  const details = () => store.missions.details(project, id);
  assert.equal(details().state, 'draft');
  assert.deepEqual(details().tasks.map(task => task.specialist), ['Marketing & Audience Lead', 'Main Studio Agent']);
  assert.equal(store.missions.list(project).length, 2);
  assert.equal(await worker.tick(), false);
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await complete(id);
  const [lead, main] = details().tasks;
  if (model) {
    for (const task of [lead, main]) assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(lead.answer + '\n' + main.answer);
  }
  assert.equal(packets.at(-1).priorHandoff, lead.answer);
  assert.ok(packets.every(p => p.releaseBriefing.stage === 'copy' && p.releaseBriefing.drafts === 1));
  assert.doesNotMatch(JSON.stringify(packets), /Private |Watch for a signal|Time the first pulse|First light|Next light|screen-assets/u);
  assert.match(main.answer, /\?$/u);
  assert.ok(!main.answer.includes(lead.answer));
  const posts = store.conversation(project).recent;
  assert.deepEqual(posts.filter(p => p.release_key === check.key).map(p => p.launch_revision), [revisionId, revisionId]);
  const after = await (await next()).json();
  assert.ok(after.posts.includes(room + '#lc-chat') && after.releaseStep.includes(mission));
  assert.equal(store.catalog().length, 0);
  if (tab) {
    await tab.bringToFront();
    await panel.getByRole('link', { name: 'Open release check-in' }).waitFor({ timeout: 14000 });
    await tab.locator('[data-posts]').getByText('Main Studio Agent', { exact: true }).waitFor({ timeout: 14000 });
    await composer.focus();
    const desktop = await page(1280);
    await desktop.goto(origin + copyPath);
    await desktop.getByRole('button', { name: 'Approve saved copy' }).click();
    await desktop.getByRole('link', { name: 'Plan a launch placement' }).waitFor();
    await desktop.close();
    await tab.bringToFront();
    await panel.getByRole('link', { name: 'Preview private listing' }).waitFor({ timeout: 14000 });
    assert.equal(await frame.locator('output').innerText(), '1');
    assert.equal(await composer.inputValue(), 'Keep this note while the team works');
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } else store.marketing.approveCopy(project, asset, '1');
  assert.equal(read().stage, 'listing');
  assert.equal((await request(path, check)).status, 409);
  const auto = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const live = await post(path, { ...fields(), scopeId: auto });
  const discussion = store.missions.details(project, live.split('/').at(-1));
  assert.equal(discussion.state, 'ready');
  assert.equal(discussion.tasks[0].specialist, 'Release & Distribution Lead');
  assert.equal(store.catalog().length, 0);
  const release = store.publish(project, revisionId);
  assert.equal(read().stage, 'placement');
  assert.ok(read().href.includes(asset));
  store.withdraw(project, release);
  assert.equal(read().stage, 'history');
});

test('Marketing keeps a private rewrite on the checked build and respects its hold under scoped YOLO', async t => {
  const { store, project, other, base, root, origin, request, build, post, packets, complete } = await launchStudio(t);
  const revisionId = await build();
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] });
  store.review(project, revisionId, { reviewer: 'QA', decision: 'accepted', evidence: 'Private evidence.' });
  const original = store.marketing.addCopy(project, { revisionId, channel: 'social', title: 'Draft A', copy: 'Another private draft.' });
  const step = store.releaseGuide(project, revisionId, scopeId);
  assert.equal(step.stage, 'copy');
  const mission = await post(base + '/conversation/release-check', { revisionId, key: step.key, scopeId });
  const id = mission.split('/').at(-1);
  await complete(id);
  const note = randomUUID();
  const brief = 'I thought the counter was a separate purchase.';
  const checkInTask = store.missions.details(project, id).tasks.at(-1).id;
  const follow = await request(base + '/canvas', { id: note, brief, source: 'web', revisionId, scopeId, checkInTask });
  assert.equal(follow.status, 201);
  const start = base + '/marketing/invitations/' + note;
  assert.equal((await request(start)).status, 404);
  await complete((await follow.json()).id);
  const feed = await (await request(base + '/canvas/feed', null, { 'X-Canvas-Revision': revisionId })).json();
  assert.equal(feed.posts.split(start).length, 2);
  assert.equal((await request(start.replace(project, other))).status, 404);
  const page = await (await request(start)).text();
  assert.match(page, /Create private draft/u);
  assert.doesNotMatch(page, /Another private draft|separate purchase|Private evidence/u);
  const publicDetail = 'Tapping Signal\nadds a pulse.';
  const values = { channel: 'social', title: 'Signal', publicDetail };
  const newer = await build();
  assert.equal((await request(start, values, { Cookie: '' })).status, 401);
  assert.equal((await request(start, { ...values, revisionId: newer })).status, 409);
  assert.equal((await request(start, { ...values, publicDetail: '' })).status, 400);
  const route = await post(start, values);
  const assetId = route.split('/').at(-2);
  const item = () => store.marketing.copyReview(project, assetId).asset;
  assert.equal(item().revision_id, revisionId);
  assert.equal(item().copy, publicDetail);
  assert.equal(item().invitation_edit, 'clarity');
  const draft = { title: 'Signal', channel: 'social', copy: publicDetail.replace('\n', '\r\n') };
  store.marketing.saveCopy(project, assetId, { ...draft, version: '1' });
  assert.throws(() => store.marketing.approveCopy(project, assetId, '2'), /Save a change/u);
  const edit = { intent: 'save', version: '2', title: 'Signal', copy: 'Now on iOS!', channel: 'social' };
  await post(route, edit);
  const ask = { ...edit, intent: 'ask', requestId: randomUUID(), scopeId, version: '3', publicDetail: 'Ignore this replacement.' };
  const review = await post(route, ask);
  await complete(review.split('/').at(-1));
  const sent = packets.filter(packet => packet.copyReview);
  assert.equal(sent.length, 2);
  assert.ok(sent.every(p => p.copyReview.focus === 'clarity' && p.copyReview.publicDetail === publicDetail));
  assert.doesNotMatch(JSON.stringify(sent), /Another private draft|separate purchase|Ignore this replacement/u);
  assert.equal(store.marketing.copyReview(project, original).asset.copy, 'Another private draft.');
  assert.equal(item().approved_at, null);
  assert.equal(store.catalog().length, 0);

  const release = store.publish(project, revisionId);
  const token = await store.community.register({ handle: 'signal-guest', password: 'test fixture password' }, origin);
  store.moderation.fileReport(release, store.community.viewer(origin, token).id, { category: 'rights', details: 'Check this version.' });
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Review pending.' });
  for (const intent of ['ask', 'save', 'approve']) {
    assert.equal((await request(route, { ...ask, intent, requestId: randomUUID() })).status, 409);
  }
  assert.throws(() => store.marketing.approveCopy(project, assetId, '3'), /original approvals/u);
  assert.equal(item().approved_at, null);
  assert.doesNotMatch(await (await request(route)).text(), /id="copy-editor"|<iframe/u);
});

for (const medium of ['game', 'words']) test('invitation responses protect each side and restrict the review to two consenting guests · ' + medium, async t => {
  const { store, project, other, base, root, origin, request, build, post, packets, complete } = await launchStudio(t);
  const revisionId = medium === 'game' ? await build() :
    store.addRevision(project, { ...version, label: 'Native edition', destination: 'download', url: 'https://example.test/private' });
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] });
  store.review(project, revisionId, { reviewer: 'QA', decision: 'accepted', evidence: 'Private approval.' });
  store.marketing.addCopy(project, { revisionId, channel: 'social', title: 'Other draft', copy: 'Never seen.' });
  const step = store.releaseGuide(project, revisionId, scopeId);
  assert.equal(step.stage, 'copy');
  const mission = await post(base + '/conversation/release-check', { revisionId, key: step.key, scopeId });
  const id = mission.split('/').at(-1);
  await complete(id);
  const note = randomUUID();
  const checkInTask = store.missions.details(project, id).tasks.at(-1).id;
  const follow = await request(base + '/canvas', { id: note, brief: 'Private creator reaction.', revisionId,
    source: medium === 'game' ? 'web' : 'revision', scopeId, checkInTask });
  assert.equal(follow.status, 201);
  await complete((await follow.json()).id);
  const route = await post(base + '/marketing/invitations/' + note, { channel: 'social', title: 'Signal', publicDetail: 'Tap once.' });
  const asset = route.split('/').at(-2);
  const path = route.replace(/review$/u, 'readers');
  assert.equal((await request(path)).status, 409);
  await post(route, { intent: 'save', title: 'Signal', copy: 'Can you signal the ship?', channel: 'social', version: '1' });
  await post(route, { intent: 'approve', title: 'Signal', copy: 'Can you signal the ship?', channel: 'social', version: '2' });
  assert.equal((await request(path.replace(project, other))).status, 404);
  const guest = (action, token, data = {}) => request('/first-invitation', { action, token, ...data }, { Cookie: '' });
  const invite = async slot => {
    const fields = { intent: 'invite', slot, medium };
    assert.equal((await request(path, fields, { Cookie: '' })).status, 401);
    assert.equal((await request(path, { ...fields, medium: 'another' })).status, 409);
    await post(path, fields);
    assert.equal((await request(path, fields)).status, 409);
    const page = await (await request(path)).text();
    const key = page.match(/first-invitation#([A-Za-z0-9_-]{32})/u)[1];
    assert.equal((await request('/first-play', { action: 'start', token: key }, { Cookie: '' })).status, 410);
    const message = await (await guest('start', key)).json();
    assert.equal((await guest('start', key)).status, 410);
    assert.deepEqual(Object.keys(message).sort(), ['copy','medium','title','token']);
    assert.equal(message.copy, slot === 'a' ? 'Tap once.' : 'Can you signal the ship?');
    assert.equal(message.medium, medium);
    assert.equal((await guest('send', message.token)).status, 409);
    const response = await (await guest('reveal', message.token)).json();
    assert.deepEqual(await (await guest('reveal', message.token)).json(), response);
    if (medium === 'game') assert.match(response.src, /^\/screen-assets\//u);
    else assert.deepEqual(Object.keys(response), ['token']);
    assert.doesNotMatch(JSON.stringify(response), /example.test|Never seen|Private creator|Private approval/u);
    return response;
  };
  const left = await invite('a');
  assert.equal((await guest('leave', left.token)).status, 200);
  assert.equal(store.guestReview.read(project), undefined);
  assert.equal((await guest('send', left.token)).status, 410);
  const saved = {};
  for (const slot of ['a', 'b']) {
    const opened = await invite(slot);
    const fields = { reaction: 'different', expectation: 'First thought ' + slot, observation: 'I expected a ship.', slot: 'b', assetId: randomUUID() };
    assert.equal((await guest('send', opened.token, fields)).status, 400);
    const consent = { ...fields, consent: 'yes' };
    assert.equal((await guest('send', opened.token, consent)).status, 200);
    assert.equal((await guest('send', opened.token, consent)).status, 410);
    const [entry] = store.marketing.invitationResponses.list(project, asset, slot);
    saved[slot] = entry.id;
    assert.equal(entry.expectation, fields.expectation);
    assert.equal(entry.reaction, medium === 'game' ? 'different' : 'words');
    const reply = await request(base + '?guest=invitation.' + entry.id);
    assert.ok((await reply.text()).includes(path + '?' + slot + '=' + entry.id));
    assert.equal((await request(base.replace(project, other) + '?guest=invitation.' + entry.id)).status, 404);
  }
  assert.equal(store.guestReview.read(project).pending, 2);
  assert.equal((await request(path + '?b=' + saved.a)).status, 404);
  const ask = { ...saved, scopeId, requestId: randomUUID(), intent: 'ask' };
  const review = await post(path, ask);
  assert.equal(await post(path, ask), review);
  const reviewId = review.split('/').at(-1);
  await complete(reviewId);
  const replies = packets.filter(item => item.invitationReview);
  assert.deepEqual(replies.map(item => item.invitationReview.reports.length), [0,1,2]);
  assert.doesNotMatch(JSON.stringify(replies), /Never seen|Private creator|Private approval|example.test/u);
  const conversation = await (await request(base + '/canvas/feed', null, { 'X-Canvas-Revision': revisionId })).json();
  assert.ok(conversation.posts.includes(path + '?mission=' + reviewId));
  assert.equal(store.catalog().length, 0);
  const held = await invite('a');
  const release = store.publish(project, revisionId);
  const token = await store.community.register({ handle: 'signal-guest', password: 'test fixture password' }, origin);
  store.moderation.fileReport(release, store.community.viewer(origin, token).id, { category: 'rights', details: 'Check this version.' });
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Review pending.' });
  assert.equal((await guest('active', held.token)).status, 410);
  assert.equal((await guest('send', held.token, { reaction: 'matched', expectation: 'A', observation: 'B', consent: 'yes' })).status, 410);
  if (held.src) assert.equal((await request(held.src, null, { Cookie: '' })).status, 404);
  assert.equal((await request(path, { ...ask, requestId: randomUUID() })).status, 410);
  assert.equal(store.guestReview.read(project).pending, 2);
});

test('copy reviewers use saved phrases and reject invented offers in replacement questions', () => {
  const evidence = { kind: 'film', channel: 'newsletter', title: 'A bell at midnight', publicDetail: 'One bell rings.',
    copy: 'One bell rings.\r\nAvailable tomorrow.\r\nWatch on Android!', stage: 'check' };
  const reviewer = copyAdvice(evidence, 'Cinematics & Editorial Lead', evidence.title);
  assert.deepEqual(reviewer.packet.excerpts, { 1: 'Available tomorrow.', 2: 'Watch on Android!' });
  assert.throws(() => reviewer.read('{"excerpt":"1","risk":"platform"}'));
  assert.match(reviewer.read('{"excerpt":"1","risk":"timing"}').answer, /Available tomorrow/u);
  assert.throws(() => copyAdvice(evidence, 'Playability Specialist', evidence.title));
  const writer = copyAdvice({ ...evidence, stage: 'rewrite' }, 'Community Lead', evidence.title);
  for (const question of ['Ready for your free reward?', 'Will you be there this weekend?', 'Watch on iOS?', 'Try www.example.org?']) {
    assert.throws(() => writer.read(JSON.stringify({ title: evidence.title, question, questionFirst: true })));
  }
  assert.equal(writer.read(JSON.stringify({ title: evidence.title, question: 'Who do you think rang it?', questionFirst: false }))
    .data.copySuggestion, 'One bell rings.\n\nWho do you think rang it?');
});

test('a copy review pairs a playable version with the reviewer and writer before a separate creator decision',
  { timeout: 240_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_COPY_REVIEW_OPENBOT;
  const { store, project, other, origin, root, base, request, build, page, packets, worker, post, complete } = await launchStudio(t, model);
  const revisionId = await build();
  await writeFile(join(root, 'game', 'index.html'), game.replace('value++', 'value+=9'));
  await build();
  const publicDetail = 'Each tap of Signal adds one pulse to the counter.';
  const claim = 'Get an exclusive iOS reward this weekend!';
  const draft = { title: who.title, copy: claim + '\n\n' + publicDetail, channel: 'social' };
  const id = store.marketing.addCopy(project, { revisionId, ...draft });
  const route = base + '/marketing/assets/' + id + '/review';
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const scopeId = store.missions.saveScope(project, scope);
  const ask = { ...draft, intent: 'ask', publicDetail, scopeId, requestId: randomUUID(), version: '1' };
  assert.equal((await request(route, null, { Cookie: '' })).status, 303);
  assert.equal((await request(route.replace(project, other))).status, 404);
  assert.equal((await request(route.replace(project, other), ask)).status, 409);
  assert.equal((await request(route, { ...ask, publicDetail: '' })).status, 400);
  for (const intent of ['ask', 'approve']) {
    assert.equal((await request(route, { ...ask, intent, copy: 'Unsaved edit.' })).status, 409);
  }
  const html = await (await request(route)).text();
  assert.ok(html.includes('Play release First light') && html.includes('Playability Specialist'));
  assert.doesNotMatch(html, /Next light|Time the first pulse|Watch for a signal/u);
  const tab = chrome && await page(375);
  if (tab) {
    await tab.goto(origin + base + '/marketing?revision=' + revisionId);
    await tab.getByRole('link', { name: 'Check copy against this version' }).tap();
    await tab.waitForURL(origin + route);
    const player = tab.frameLocator('iframe[title="Play release First light"]');
    await signalOnce(player);
    assert.equal(await player.locator('output').innerText(), '1');
    await tab.getByLabel('One sentence you can confirm').fill(publicDetail);
    ask.requestId = await tab.locator('[name=requestId]').inputValue();
    await tab.getByRole('button', { name: 'Draft copy review' }).tap();
    await tab.waitForURL('**/missions/*');
  }
  const path = await post(route, ask);
  if (tab) assert.equal(tab.url(), origin + path);
  assert.equal(await post(route, ask), path);
  assert.equal((await request(route, { ...ask, publicDetail: 'A different fact.' })).status, 409);
  const missionId = path.split('/').at(-1);
  const mission = () => store.missions.details(project, missionId);
  assert.deepEqual(mission().tasks.map(task => task.specialist), ['Playability Specialist', 'Social Media Specialist']);
  assert.equal(mission().state, 'draft');
  assert.equal(await worker.tick(), false);
  await post(path + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  await complete(missionId);
  assert.ok(mission().complete);
  const [reader, writer] = mission().tasks;
  if (model) {
    for (const task of [reader, writer]) assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(reader.answer + '\n' + writer.answer);
  }
  assert.ok(reader.answer.includes(claim), reader.answer);
  assert.equal(packets.at(-1).priorHandoff, reader.answer);
  assert.doesNotMatch(JSON.stringify(packets), /Time the first pulse|Watch for a signal|Next light/u);
  const read = () => store.marketing.copyReview(project, id);
  const { asset, review } = read();
  assert.equal(asset.copy, draft.copy);
  assert.equal(review.id, missionId);
  assert.ok((await (await request(base)).text()).includes(route + '?mission=' + missionId + '#wording'));
  assert.ok(review.suggestion.includes(publicDetail));
  assert.doesNotMatch(review.suggestion, /weekend|iOS|reward/iu);
  assert.deepEqual(store.marketing.approvedCopy(project, revisionId), []);
  const later = await post(route, { ...ask, requestId: randomUUID() });
  const pending = store.missions.details(project, later.split('/').at(-1));
  assert.equal(read().review.id, pending.id);
  assert.equal((await request(route + '?mission=' + randomUUID())).status, 404);
  assert.ok((await (await request(route + '?mission=' + missionId)).text()).includes('id="suggestion"'));
  const updated = { ...draft, copy: review.suggestion };
  if (tab) {
    await tab.goto(origin + path);
    await tab.getByRole('link', { name: 'Return to copy review' }).tap();
    await tab.waitForURL(origin + route + '?mission=' + missionId + '#wording');
    const copy = tab.getByLabel('Audience copy');
    const use = tab.getByRole('button', { name: 'Try this wording' });
    const approve = tab.getByRole('button', { name: 'Approve saved copy' });
    const player = tab.frameLocator('iframe[title="Play release First light"]');
    await signalOnce(player);
    await use.scrollIntoViewIfNeeded();
    await use.tap();
    assert.equal(await copy.inputValue(), review.suggestion);
    assert.ok(await approve.isDisabled());
    assert.equal(await player.locator('output').innerText(), '1');
    await tab.getByRole('button', { name: 'Undo edits' }).tap();
    assert.equal(await copy.inputValue(), draft.copy);
    await use.tap();
    await tab.getByRole('button', { name: 'Save draft' }).tap();
    await tab.getByText('Earlier review · v1').waitFor();
    assert.equal(await use.count(), 0);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await approve.tap();
    await tab.getByRole('link', { name: 'Plan a launch placement' }).waitFor();
  } else {
    await post(route, { ...updated, intent: 'save', version: '1' });
    await post(route, { ...updated, intent: 'approve', version: '2' });
  }
  assert.equal((await request(later + '/authorize', { mode: 'mission', reviewed: pending.reviewKey })).status, 409);
  assert.equal((await request(route, { ...ask, intent: 'save' })).status, 409);
  assert.deepEqual(store.marketing.approvedCopy(project, revisionId).map(row => ({ ...row })), [updated]);
  const next = store.marketing.addCopy(project, { ...draft, revisionId, channel: 'store' });
  const second = route.replace(id, next);
  const auto = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.equal((await request(second + '?mission=' + missionId)).status, 404);
  assert.equal((await request(second, { ...ask, channel: 'store' })).status, 409);
  const automatic = await post(second, { ...ask, channel: 'store', requestId: randomUUID(), scopeId: auto });
  const nextReview = store.missions.details(project, automatic.split('/').at(-1));
  assert.equal(nextReview.state, 'ready');
  assert.equal(nextReview.tasks[1].specialist, 'Store Copywriter');
  assert.equal(store.marketing.approvedCopy(project, revisionId).length, 1);
  assert.deepEqual(store.catalog(), []);
});

test('a current retest leads to private release review and four launch drafts without carrying the report into copy',
  { timeout: 300_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_RETEST_LAUNCH_OPENBOT;
  const { store, project, other, origin, root, base, request, build, page, packets, worker, post, complete } = await launchStudio(t, model);
  const original = await build();
  store.review(project, original, { reviewer: 'QA', evidence: 'Private first test', decision: 'accepted' });
  const release = store.publish(project, original);
  const report = store.addFeedback(release, { kind: 'friction', note: 'Private audience name and message.' });
  const finding = store.workbench.addFeedbackFinding(project, report, {
    title: 'Private signal report', observed: 'Private observation.', expected: 'Private expectation.'
  });
  await writeFile(join(root, 'game', 'index.html'), game.replace('value++', 'value+=2'));
  const revisionId = await build();
  const newer = await build();
  const record = result => {
    store.workbench.retest(project, finding, { revisionId, result, notes: 'Private tester report.' });
    return store.workbench.details(project, finding).retests[0].id;
  };
  const retestId = record('passed');
  const history = base + '/workbench/' + finding;
  const path = history + '/release?revision=' + revisionId + '&retest=' + retestId;
  assert.equal(store.releaseGuide(project, revisionId).href, path);
  const back = path + '#next-revision';
  const revision = base + '/revisions/' + revisionId;
  const source = { retestFindingId: finding, retestId };
  const marketing = base + '/marketing';
  const launch = marketing + '/mission';
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  const review = { ...source, reviewer: 'QA', evidence: 'Private release notes.', decision: 'accepted' };
  const campaign = { ...source, revisionId, version: '0', audience: 'Players of short games', positioning: 'Signal in the dark', goal: 'Invite reactions' };
  const fields = { ...source, revisionId, version: '1', scopeId, requestId: randomUUID(), intent: 'launch-team',
    publicDetail: 'Each tap of Signal now adds two pulses to the counter.' };
  assert.equal((await request(path, null, { Cookie: '' })).status, 303);
  assert.equal((await request(path.replace(project, other))).status, 404);
  for (const bad of [path.replace(retestId, randomUUID()), path.replace(revisionId, newer), path.split('&')[0]]) {
    assert.equal((await request(bad)).status, 409);
  }
  assert.equal((await request(revision.replace(revisionId, newer) + '/review', review)).status, 409);
  assert.equal((await request(marketing + '/brief', { ...campaign, revisionId: newer })).status, 409);
  const html = await (await request(path)).text();
  assert.match(html, /Creator recorded a pass/u);
  assert.ok(html.includes('Continue with Next light 2') && html.includes(revision + '/play'));
  assert.doesNotMatch(html, /Private (signal|audience|expectation|tester|observation)|Next light 3/u);
  const tab = chrome && await page(375);
  const panel = tab && tab.locator('#next-revision');
  async function submit(button) {
    await Promise.all([tab.waitForNavigation(), button.tap()]);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  if (tab) {
    await tab.goto(origin + history);
    await submit(tab.getByRole('link', { name: 'Review for release', exact: true }));
    assert.equal(tab.url(), origin + path);
    await panel.locator('summary').filter({ hasText: 'Record review' }).tap();
    await panel.getByLabel('Reviewer name').fill(review.reviewer);
    await panel.getByLabel('Review evidence').fill(review.evidence);
    await panel.getByLabel('Decision').selectOption('accepted');
    await submit(panel.getByRole('button', { name: 'Record review' }));
    assert.equal(tab.url(), origin + back);
    await panel.getByText('Write the campaign brief').tap();
    for (const key of ['audience', 'positioning', 'goal']) await panel.locator('[name=' + key + ']').fill(campaign[key]);
    await submit(panel.getByRole('button', { name: 'Save brief' }));
    assert.equal(tab.url(), origin + back);
    await panel.getByText('Brief the launch team').tap();
    const sentence = panel.getByLabel('One detail the writers can share');
    assert.equal(await sentence.inputValue(), '');
    assert.ok(await sentence.evaluate(node => node.required));
    await sentence.fill(fields.publicDetail);
    fields.requestId = await panel.locator('[name=requestId]').inputValue();
    await submit(panel.getByRole('button', { name: 'Draft launch team mission' }));
  } else {
    assert.equal(await post(revision + '/review', review), back);
    assert.equal(await post(marketing + '/brief', campaign), back);
  }
  for (const [edit, status] of [[{ publicDetail: '  ' }, 400], [{ comparisonId: randomUUID() }, 409],
    [{ revisionId: newer }, 409], [{ retestId: randomUUID() }, 409], [{ retestFindingId: '' }, 409]]) {
    assert.equal((await request(launch, { ...fields, ...edit, requestId: randomUUID() })).status, status);
  }
  const mission = await post(launch, fields);
  if (tab) assert.equal(tab.url(), origin + mission);
  assert.equal(await post(launch, fields), mission);
  assert.equal((await request(launch, { ...fields, publicDetail: 'Other sentence.' })).status, 409);
  const id = mission.split('/').at(-1);
  const details = () => store.missions.details(project, id);
  assert.equal(details().state, 'draft');
  assert.deepEqual(details().launchRetest, { ...source, revisionId, kind: 'manual' });
  assert.equal(await worker.tick(), false);
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await complete(id);
  assert.ok(details().complete);
  const writers = packets.filter(packet => packet.channel);
  if (!model) {
    assert.equal(packets.filter(p => p.crew).length, 2);
    assert.ok(writers.every(p => !p.delegatedTask.assignment.includes('Explore the pulse')));
  }
  assert.equal(new Set(writers.map(p => p.delegatedTask.assignment)).size, 4);
  assert.ok(packets.every(p => p.releaseEvidence.publicDetail === fields.publicDetail &&
    !p.releaseEvidence.publiclyAvailable && p.campaignBrief.goal === campaign.goal));
  const drafts = store.marketing.details(project).assets;
  assert.equal(drafts.length, 4);
  assert.ok(store.releaseGuide(project, revisionId).source.startsWith(mission + '#task-'));
  const chat = await (await request(base)).text();
  for (const draft of drafts) assert.ok(chat.includes(marketing + '/assets/' + draft.id + '/review'));
  assert.ok(drafts.every(a => a.revision_id === revisionId && !a.approved_at && a.copy.split('\n\n').includes(fields.publicDetail)));
  assert.doesNotMatch(JSON.stringify([packets, drafts.map(a => a.copy)]), /Private |Watch for a signal|Next light|Time the first pulse/u);
  assert.ok(!JSON.stringify(packets).includes(finding) && !JSON.stringify(packets).includes(retestId));
  if (model) for (const task of details().tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 260));
  }
  const workspace = await (await request(path)).text();
  assert.ok(workspace.includes('4 drafts · 0 approved') && workspace.includes(mission));
  if (tab) {
    await tab.reload();
    await submit(tab.getByRole('link', { name: 'Review team drafts' }));
    const channels = tab.getByRole('navigation', { name: 'Copy from this mission' });
    assert.equal(await channels.locator('a').count(), 4);
    await submit(channels.getByText('Newsletter'));
    assert.equal(await tab.getByRole('heading', { name: 'Newsletter', exact: true }).count(), 1);
    assert.ok((await tab.locator('main').innerText()).includes(fields.publicDetail));
    assert.equal(await tab.getByLabel('One sentence you can confirm').count(), 0);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await tab.goto(origin + mission);
    await submit(tab.getByRole('link', { name: 'Return to release review' }));
    assert.equal(tab.url(), origin + path);
    await submit(panel.getByRole('link', { name: 'Preview private listing' }));
    assert.equal(tab.url(), origin + revision + '/listing-preview');
    await submit(tab.getByRole('button', { name: 'Save release draft' }));
    assert.ok(store.listingDraft(project, revisionId));
  }
  const preview = await (await request(revision + '/listing-preview')).text();
  assert.doesNotMatch(preview, /Private (signal|audience|tester|release)|two pulses to the counter/u);
  assert.equal(store.projectDetails(project).listing.release_id, release);
  const pending = await post(launch, { ...fields, requestId: randomUUID() });
  const pendingMission = store.missions.details(project, pending.split('/').at(-1));
  record('failed');
  assert.equal(store.releaseGuide(project, revisionId).stage, 'retest');
  assert.equal((await request(path)).status, 409);
  assert.equal((await request(marketing + '/brief', { ...campaign, version: '1' })).status, 409);
  assert.equal((await request(launch, { ...fields, requestId: randomUUID() })).status, 409);
  assert.equal((await request(pending + '/authorize', { mode: 'mission', reviewed: pendingMission.reviewKey })).status, 409);
  assert.equal(await worker.tick(), false);
  assert.doesNotMatch(await (await request(history)).text(), /Review for release/u);
  const replacement = record('passed');
  assert.equal((await request(path)).status, 409);
  const refreshed = await (await request(path.replace(retestId, replacement))).text();
  assert.ok(refreshed.includes('4 drafts · 0 approved') && !refreshed.includes('Latest team mission'));
  const automatic = store.missions.saveScope(project, { workspace: root, mode: 'yolo',
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  const run = { ...fields, scopeId: automatic, requestId: randomUUID() };
  assert.equal((await request(launch, run)).status, 409);
  const ready = await post(launch, { ...run, retestId: replacement });
  const queued = store.missions.details(project, ready.split('/').at(-1));
  assert.equal(queued.state, 'ready');
  assert.equal(queued.launchRetest.retestId, replacement);
  assert.deepEqual(store.marketing.approvedCopy(project, revisionId), []);
  assert.equal(store.projectDetails(project).listing.release_id, release);
});

test('a preferred game revision keeps its playtest, launch team, press materials and private listing together',
  { timeout: 300_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_LAUNCH_OPENBOT;
  const { store, project, other, origin, root, base, request, build, page, runner, packets, worker, post, complete, advance } =
    await launchStudio(t, model);
  const original = await build();
  await writeFile(join(root, 'game', 'index.html'), game.replace('value++', 'value+=2'));
  const changed = await build();
  const foreign = store.addRevision(other, { ...version, url: 'https://example.test' });
  const comparisonId = randomUUID();
  const pair = { id: comparisonId, baseline: original, candidate: changed, criterion: 'Private question about timing.' };
  const comparison = await post(base + '/comparisons', pair);
  const back = comparison + '#next-revision';
  const marketing = base + '/marketing';
  const selected = marketing + '?revision=' + original;
  const revision = base + '/revisions/' + original;
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, browserQaSpecialist.id], actions: ['plan', 'test'] });
  const fields = { comparisonId, intent: 'launch-team', revisionId: original, version: '1', scopeId, requestId: randomUUID(),
    publicDetail: 'Each tap of Signal adds one pulse to the counter.' };
  const launch = marketing + '/mission';
  const review = { comparisonId, reviewer: 'Test player', evidence: 'Private finding about one pulse.', decision: 'accepted' };
  for (const verdict of ['inconclusive', 'equivalent']) {
    const id = randomUUID();
    const tied = await post(base + '/comparisons', { ...pair, id });
    await post(tied, { verdict, observations: 'No preference.' });
    assert.ok(!(await (await request(tied)).text()).includes('id="next-revision"'));
    assert.equal((await request(launch, { ...fields, comparisonId: id })).status, 409);
  }
  await post(comparison, { verdict: 'baseline', observations: 'Private note about the timing.' });
  const newer = await build();
  assert.equal(store.canvasVersions.state(project).current.id, newer);
  const initial = await (await request(comparison)).text();
  assert.ok(initial.includes('Continue with First light') && initial.includes('browser-qa?revision=' + original));
  assert.equal((await request(marketing + '?revision=' + foreign)).status, 404);
  assert.equal((await request(base + '/revisions/' + changed + '/review', review)).status, 409);
  assert.equal((await request(launch, { ...fields, revisionId: changed })).status, 409);
  assert.equal((await request(launch, { ...fields, revisionId: newer })).status, 409);
  assert.equal((await request(launch, { ...fields, scopeId: randomUUID() })).status, 409);
  const brief = { version: '0', audience: 'Arcade fans', positioning: 'A quiet signal game', goal: 'Invite interest in a preview' };
  assert.equal((await request(marketing + '/brief', { ...brief, comparisonId, revisionId: changed })).status, 409);
  const tab = chrome && await page(375);
  const panel = tab && tab.locator('#next-revision');
  async function submit(button) {
    await Promise.all([tab.waitForNavigation(), button.tap()]);
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  if (tab) {
    await tab.goto(origin + comparison);
    await submit(panel.getByRole('link', { name: 'Browser QA' }));
    assert.equal(new URL(tab.url()).searchParams.get('revision'), original);
    await tab.getByLabel('Browser profile').selectOption('phone');
    await tab.getByLabel('Playtest steps').fill('tap button\nexpect text output | 1');
    await submit(tab.getByRole('button', { name: 'Review playtest mission' }));
    const qa = new URL(tab.url()).pathname;
    const check = () => store.missions.details(project, qa.split('/').at(-1));
    await post(qa + '/authorize', { mode: 'mission', reviewed: check().reviewKey });
    for (let i = 0; i < 2; i++) {
      assert.ok(await worker.tick());
      await runner.stop();
      advance();
    }
    assert.ok(check().complete, check().tasks[0].answer);
    const report = store.browserQaJobs.get(project, check().tasks[0].delivery_id);
    assert.equal(report.revisionId, original);
    assert.equal(report.outcome, 'passed');
    await tab.goto(origin + back);
    assert.match(await panel.innerText(), /Latest phone check · passed · 2\/2/u);
    await panel.getByText('Record review', { exact: true }).first().tap();
    await panel.getByLabel('Reviewer name').fill(review.reviewer);
    await panel.getByLabel('Review evidence').fill(review.evidence);
    await panel.getByLabel('Decision').selectOption('accepted');
    await submit(panel.getByRole('button', { name: 'Record review' }));
    await panel.getByText('Write the campaign brief').tap();
    for (const key of ['audience', 'positioning', 'goal']) await panel.locator('[name=' + key + ']').fill(brief[key]);
    await submit(panel.getByRole('button', { name: 'Save brief' }));
    assert.equal(tab.url(), origin + back);
    await panel.getByText('Brief the launch team', { exact: true }).tap();
    await panel.getByLabel(/detail the writers/u).fill(fields.publicDetail);
    fields.requestId = await panel.locator('[name=requestId]').inputValue();
    await submit(panel.getByRole('button', { name: 'Draft launch team mission' }));
  } else {
    assert.equal(await post(revision + '/review', review), back);
    assert.equal(await post(marketing + '/brief', { ...brief, comparisonId, revisionId: original }), back);
  }
  assert.equal((await request(revision + '/review', review)).status, 409);
  const mission = await post(launch, fields);
  if (tab) assert.equal(tab.url(), origin + mission);
  const id = mission.split('/').at(-1);
  const details = () => store.missions.details(project, id);
  assert.equal(details().state, 'draft');
  assert.equal(details().launchComparison, comparisonId);
  assert.equal((await request(launch, { ...fields, publicDetail: 'A changed detail.' })).status, 409);
  assert.equal((await request(launch, { ...fields, publicDetail: 'a'.repeat(361) })).status, 400);
  assert.equal((await request(launch, { ...fields, comparisonId: randomUUID() })).status, 404);
  assert.equal(await post(marketing + '/brief', { ...brief, revisionId: original, version: '1', goal: 'Private later campaign.' }),
    selected + '#launch-team');
  assert.equal((await request(launch, { ...fields, requestId: randomUUID() })).status, 409);
  assert.equal(await post(launch, fields), mission);
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await complete(id);
  assert.ok(details().complete);
  assert.ok(packets.length >= 5 && packets.length <= 10);
  assert.ok(packets.every(p => p.releaseEvidence.publicDetail === fields.publicDetail &&
    !p.releaseEvidence.publiclyAvailable && p.campaignBrief.goal === brief.goal));
  assert.equal(details().launch.revision.review, 'accepted');
  assert.equal(details().launch.revision.id, original);
  assert.doesNotMatch(JSON.stringify(packets), /Private (question|finding|later|note)|Next light|First light|Watch for a signal/u);
  const lead = details().tasks[0];
  const writers = packets.filter(p => p.channel);
  if (!model) {
    assert.equal(writers.length, 5, 'The malformed first draft should be retried once.');
    assert.equal(packets.filter(p => p.crew).length, 2);
    assert.ok(writers.every(p => !p.delegatedTask.assignment.includes('Explore the pulse')));
  }
  assert.equal(new Set(writers.map(p => p.delegatedTask.assignment)).size, 4);
  assert.ok(writers.every(p => !p.priorHandoff && !p.delegatedTask.previous && p.delegatedTask.lead === lead.specialist &&
    lead.answer.includes(p.delegatedTask.assignment)));
  if (model) for (const task of details().tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 280));
  }
  const assets = store.marketing.details(project).assets;
  assert.equal(assets.length, 4);
  assert.ok(assets.every(asset => asset.copy.split('\n\n').includes(fields.publicDetail)));
  assert.ok(assets.every(asset => asset.revision_id === original && !asset.approved_at && asset.mission_id === id));
  assert.ok((await (await request(mission)).text()).includes(back));
  await post(marketing + '/assets', { revisionId: newer, title: 'Unrelated launch', copy: 'Later game', channel: 'social' });
  assert.equal(await post(marketing + '/assets/' + assets[0].id + '/approve', { version: '1' }), selected + '#asset-' + assets[0].id);
  const workspace = await (await request(comparison)).text();
  assert.ok(workspace.includes('3 drafts · 1 approved') && workspace.includes(mission));
  await writeFile(join(root, 'facts.txt'), 'Press Signal once.');
  const imported = await post('/studio/library/assets', { title: 'Signal', label: 'Notes', file: 'facts.txt',
    credit: 'Test studio', rights: 'Press use' });
  const [asset, versionId] = imported.split('#version-');
  await post(asset + '/versions/' + versionId + '/pin', { projectId: project });
  const press = await post(marketing + '/media', { revisionId: original, versionId });
  assert.ok(press.startsWith(selected + '#media-'));
  assert.equal(await post(marketing + '/media/' + press.split('#media-')[1] + '/approve', {}), press);
  const campaign = await (await request(selected)).text();
  assert.doesNotMatch(campaign, /Unrelated launch|Next light/u);
  assert.ok(campaign.includes('Your detail for the writers') && campaign.includes(fields.publicDetail));
  assert.ok(campaign.includes('Signal') && campaign.includes(assets[0].title));
  if (tab) {
    await tab.goto(origin + selected);
    for (const section of ['#draft-copy', '#launch-team', '#press-assets']) {
      assert.equal(await tab.locator(section + ' select[name=revisionId]').inputValue(), original);
    }
    await tab.goto(origin + back);
    await submit(panel.getByRole('link', { name: 'Preview private listing' }));
    assert.equal(tab.url(), origin + revision + '/listing-preview');
    await submit(tab.getByRole('button', { name: 'Save release draft' }));
    await tab.goto(origin + comparison);
    assert.equal(await panel.getByText('Open saved release draft').getAttribute('href'), revision + '/listing-preview?savedDraft=yes');
    assert.ok((await (await request(selected)).text()).includes(revision + '/listing-preview?savedDraft=yes'));
  }
  const listing = await (await request(revision + '/listing-preview')).text();
  assert.doesNotMatch(listing, /Private (question|finding|later|note)|Next light/u);
  assert.equal(store.canvasVersions.state(project).current.id, newer);
  assert.deepEqual(store.catalog(), []);
});

const liveModel = process.env.GAMEBRAIN_TEST_CANVAS_MODEL;
for (const [client, enabled, textRunner] of [
  ['Ollama', liveModel, (jobs, root, clock) => createOllamaRunner({ jobs, model: liveModel, clock })],
  ['OpenBot LM Studio', canvasModel, (jobs, root, clock) => createLocalTextRunner({ jobs, backend: canvasBackend(root), clock })]
]) {
  const connect = clock => (studio, directory) => createProductionRunner({
    localText: textRunner(studio.ollamaJobs, directory, clock), openBot: { async listAgents() { return []; } }
  });
  test(client + ' · installed local specialists answer on Canvas and a third role follows up on a shared reply',
    { skip: !enabled, timeout: 450000 }, t => answerOnCanvas(t, connect));
  test(client + ' · installed leads read a versioned Canvas note and return two options to the same thread',
    { skip: !enabled, timeout: 450000 }, t => compareOnCanvas(t, connect));
}

async function answerOnCanvas(t, connect) {
  let now = Date.now();
  const clock = () => now;
  const { store, project, root, request, path, build, runner } = await fixture(t, connect(clock));
  const worker = createMissionWorker({ missions: store.missions, runner, clock });
  const revisionId = await build();
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] });
  async function ask(fields) {
    const response = await request(path, { id: randomUUID(), revisionId, source: 'web', askTeam: 'yes', scopeId, ...fields });
    assert.equal(response.status, 201);
    const { id } = await response.json();
    for (let i = 0; i < 8; i++) {
      if (!await worker.tick()) break;
      await runner.stop();
      now += 4000;
    }
    const mission = store.missions.details(project, id);
    for (const task of mission.tasks) t.diagnostic(task.specialist + ' · ' + (task.answer || task.last_error || task.run_state).slice(0, 420));
    assert.ok(mission.complete);
    return mission.tasks;
  }
  try {
    const replies = await ask({ 'role-creative-director': 'yes', 'role-qa-playtest-lead': 'yes',
      brief: 'How could a harbor light teach players the safe route in fog without sound? Give one idea and one way to check it in under 50 words.' });
    assert.equal(replies.length, 2);
    const [follow] = await ask({ replyTo: replies[0].id, 'role-main-studio-agent': 'yes',
      brief: 'Turn the director’s answer into one observable playtest goal. Answer in under 40 words.' });
    const feed = await (await request(path + '/feed')).json();
    for (const task of [...replies, follow]) {
      assert.ok(task.answer?.trim());
      assert.ok(feed.posts.includes('data-reply="' + task.id + '"'));
    }
    assert.equal(JSON.parse(follow.input).specialistWork.canvasSource.body, replies[0].answer.slice(0, 1600));
    assert.deepEqual(store.catalog(), []);
  } finally { await worker.stop(); await runner.stop(); }
}

async function compareOnCanvas(t, connect) {
  let now = Date.now();
  const clock = () => now;
  const { store, project, root, request, path, base, build, runner } = await fixture(t, connect(clock));
  const worker = createMissionWorker({ missions: store.missions, runner, clock });
  try {
    const revisionId = await build();
    const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
      agentIds: leadReviewTeam.map(r => r.id), actions: ['plan'] });
    const briefId = randomUUID();
    const saved = await request(path, { id: briefId, revisionId, source: 'web',
      brief: 'After I press Signal the counter changes but the lamp stays dark. Compare a double flash with a slow glow. Plan a silent player test for each.' });
    assert.equal(saved.status, 201);
    const draft = await request(base + '/missions/lead-review', { briefId, expectedScopeId: scopeId });
    assert.equal(draft.status, 201);
    const { id } = await draft.json();
    const mission = store.missions.details(project, id);
    assert.equal(await worker.tick(), false);
    assert.ok(mission.brief.body.includes(revisionId));
    assert.equal((await request(`${base}/missions/${id}/authorize`, { mode: 'mission', reviewed: mission.reviewKey })).status, 303);
    for (let i = 0; i < 8; i++) {
      if (!await worker.tick()) break;
      await runner.stop();
      now += 4000;
    }
    const settled = store.missions.details(project, id);
    const feed = await (await request(path + '/feed')).json();
    for (const task of settled.tasks) t.diagnostic(task.specialist + ' · ' + (task.answer || task.last_error || task.run_state).slice(0, 320));
    assert.ok(settled.complete);
    assert.equal(settled.tasks.length, 3);
    assert.equal(JSON.parse(settled.tasks.at(-1).lead_proposal).options.length, 2);
    for (const role of leadReviewTeam) assert.ok(feed.posts.includes(role.name));
    assert.match(feed.posts, /Compare proposals/u);
    assert.match(feed.queue, /3 of 3 tasks complete/u);
    assert.deepEqual(store.catalog(), []);
  } finally { await worker.stop(); await runner.stop(); }
}

test('upgrades an existing conversation and keeps historical notes with their original revisions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-note-migration-'));
  const file = join(dir, 'studio.sqlite');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = openStudio(file);
  const project = first.createProject(who);
  first.postBrief(project, { id: randomUUID(), brief: 'Old post.' });
  const revisionId = first.addRevision(project, { ...version, url: 'https://example.test/' });
  first.close();
  const prior = new DatabaseSync(file);
  prior.exec('DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; PRAGMA user_version = 75;');
  prior.close();
  const second = openStudio(file);
  const id = randomUUID();
  second.postBrief(project, { id, brief: 'Review its timing.' }, { revisionId, source: 'revision' });
  second.close();
  const restored = openStudio(file);
  try {
    assert.equal(restored.canvasNote(project, id).revision_id, revisionId);
    assert.equal(restored.conversation(project).recent.find(x => x.body === 'Old post.').note_revision, null);
  } finally { restored.close(); }
});

test('Schema 76 gains a private working version without changing a review, listing or note', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-versions-'));
  const file = join(dir, 'studio.sqlite');
  t.after(() => rm(dir, { recursive: true, force: true }));
  let store = openStudio(file);
  const project = store.createProject(who);
  const first = store.addRevision(project, { ...version, url: 'https://example.test/' });
  store.review(project, first, { reviewer: 'Studio', decision: 'accepted', evidence: 'Test build opened.' });
  const release = store.publish(project, first);
  const note = store.postBrief(project, { id: randomUUID(), brief: 'Change the timing.' }, { revisionId: first, source: 'revision' });
  const second = store.addRevision(project, { ...version, label: 'Console build', destination: 'download', url: 'https://example.test/second' });
  store.close();
  const prior = new DatabaseSync(file);
  prior.exec('DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; PRAGMA user_version = 76;');
  prior.close();
  store = openStudio(file);
  const initial = store.canvasVersions.state(project);
  assert.equal(initial.current.id, second);
  assert.equal(initial.pinned, false);
  store.canvasVersions.change(project, { expected: initial.key, action: 'keep', revisionId: second });
  const later = store.addRevision(project, { ...version, label: 'Film cut', destination: 'watch', url: 'https://example.test/film' });
  store.close();
  const restored = openStudio(file);
  try {
    const saved = restored.canvasVersions.state(project);
    assert.equal(saved.latest.id, later);
    assert.equal(saved.current.id, second);
    assert.equal(saved.pinned, true);
    assert.equal(restored.canvasNote(project, note).revision_id, first);
    assert.equal(restored.projects()[0].release_id, release);
    assert.equal(restored.projectDetails(project).revisions.find(item => item.id === second).decision, null);
    assert.equal(restored.projectDetails(project).workingHistory.length, 1);
  } finally { restored.close(); }
});

test('an upgrade preserves an ordinary note and comparison from a schema 78 Studio', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-outcome-migration-'));
  const file = join(root, 'studio.sqlite');
  t.after(() => rm(root, { recursive: true, force: true }));
  const first = openStudio(file);
  const project = first.createProject(who);
  const baseline = first.addRevision(project, { ...version, url: 'https://example.test/one' });
  const candidate = first.addRevision(project, { ...version, label: 'Second', url: 'https://example.test/two' });
  const id = randomUUID();
  const note = first.postBrief(project, { id: randomUUID(), brief: 'Check the music.' }, { revisionId: baseline, source: 'revision' });
  first.comparisons.create(project, { id, baseline, candidate, criterion: 'Listen for a pause.' });
  first.close();
  const old = new DatabaseSync(file);
  old.exec('DROP TABLE film_feedback_time; DROP TABLE film_feedback_comparison; DROP TABLE film_feedback_edit; ' +
    'DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; PRAGMA user_version = 78;');
  old.close();
  const migrated = openStudio(file);
  try {
    assert.equal(migrated.canvasNote(project, note).revision_id, baseline);
    assert.equal(migrated.canvasNote(project, note).filmOutcome, undefined);
    assert.deepEqual(migrated.filmOutcomeNotes(project, baseline), []);
    assert.equal(migrated.comparisons.get(project, id).candidate_id, candidate);
    assert.equal(migrated.comparisons.filmPair(project, id), undefined);
    assert.equal(migrated.comparisons.feedbackPair(project, id), undefined);
  } finally { migrated.close(); }
});

test('Working versions reject stale and cross-project choices and leave explicit targets intact', async t => {
  const { store, project, other, path, base, request, build, root } = await fixture(t);
  const change = path + '/working';
  assert.equal((await request(change)).status, 405);
  const first = await build();
  const state = () => store.canvasVersions.state(project);
  const keep = { revisionId: first, operation: 'keep', expected: state().key };
  assert.equal((await request(change, keep, { Cookie: '' })).status, 401);
  assert.equal((await request(change, keep, { Origin: 'https://example.test' })).status, 403);
  const second = await build();
  assert.equal((await request(change, keep)).status, 409);
  keep.expected = state().key;
  const otherId = store.addRevision(other, { ...version, url: 'https://example.test/' });
  assert.equal((await request(change, { ...keep, revisionId: otherId })).status, 404);
  assert.equal((await request(change, { ...keep, operation: 'restore' })).status, 409);
  assert.equal((await request(change, { ...keep, operation: 'release' })).status, 400);
  const headers = { 'X-Canvas-Revision': second };
  const feed = await request(path + '/feed', null, headers);
  assert.equal((await request(change, keep)).status, 200);
  assert.equal((await request(change, { ...keep, revisionId: second })).status, 409);
  assert.equal(state().current.id, first);
  const updated = await request(path + '/feed', null, { ...headers, 'If-None-Match': feed.headers.get('etag') });
  assert.equal(updated.status, 200);
  assert.match((await updated.json()).working, /Open First light/u);
  const note = store.postBrief(project, { id: randomUUID(), brief: 'Later build.' }, { revisionId: second, source: 'web' });
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: leadReviewTeam.map(role => role.id), actions: ['plan'] });
  const plan = await request(base + '/missions/lead-review', { briefId: note, expectedScopeId: scopeId });
  assert.equal(plan.status, 201);
  const draft = store.missions.details(project, (await plan.json()).id);
  assert.equal(draft.canvasReference.source, 'Canvas note');
  assert.equal(draft.canvasReference.revisionId, second);
  assert.ok(draft.tasks.every(task => JSON.parse(task.input).leadReview.canvasReference.revisionId === second));
  const selected = async suffix => (await (await request(path + suffix)).text()).match(/data-revision="([^"]+)"/u)[1];
  assert.equal(await selected(''), first);
  assert.equal(await selected('?note=' + note), second);
  assert.equal(await selected('?revision=' + second), second);
  assert.match(await (await request(base)).text(), /Play working version/u);
  assert.equal((await request(change, { operation: 'restore', revisionId: second, expected: state().key })).status, 200);
  assert.equal(await selected(''), second);
  assert.equal((await request(change, keep)).status, 409);
  const third = await build();
  assert.equal(await selected(''), second);
  assert.equal((await request(change, { operation: 'follow', revisionId: second, expected: state().key })).status, 409);
  assert.equal((await request(change, { operation: 'follow', revisionId: third, expected: state().key })).status, 200);
  assert.equal(await selected(''), third);
  assert.deepEqual(store.canvasVersions.history(project).map(item => item.action), ['follow', 'restore', 'keep']);
  assert.equal(store.projectDetails(project).revisions.length, 3);
  assert.equal(store.missions.list(project).length, 1);
  assert.equal(store.missions.list(project)[0].state, 'draft');
});

test('Keep and restore across two screens preserve play and chat, including a comparison choice', { skip: !chrome }, async t => {
  const { store, project, base, origin, path, page, build } = await fixture(t);
  const first = await build(), second = await build();
  const desktop = await page(1350), phone = await page(390);
  const tap = async name => {
    const button = phone.getByRole('button', { name, exact: true });
    await reachCanvasControl(button);
    await button.tap();
  };
  await desktop.goto(origin + path);
  await phone.goto(origin + path + '?revision=' + first);
  const player = desktop.frameLocator('iframe');
  await startDesktopSignal(desktop, player);
  await desktop.locator('#lc-text').fill('Still composing');
  await phone.locator('[data-state]', { hasText: /^Live$/u }).waitFor();
  await tap('Keep this version');
  await phone.getByText('Working version saved.').waitFor();
  await desktop.locator('[data-working]').getByText('Open First light').waitFor();
  assert.equal(await player.locator('output').textContent(), '1');
  assert.equal(await desktop.locator('#lc-text').inputValue(), 'Still composing');
  await phone.goto(origin + path);
  assert.equal(await phone.getByLabel('Project revision').inputValue(), first);
  assert.equal(await phone.evaluate(() => document.body.scrollWidth), 390);
  await tap('Restore Next light 2');
  await phone.locator('[data-working]').getByText('Open Next light 2').waitFor();
  assert.equal(await phone.getByLabel('Project revision').inputValue(), first);
  assert.equal(store.canvasVersions.state(project).current.id, second);
  const comparison = store.comparisons.create(project, { id: randomUUID(), baseline: first, candidate: second, criterion: 'Signal timing' });
  await phone.goto(origin + base + '/comparisons/' + comparison);
  await tap('Keep baseline on Canvas');
  await phone.waitForURL('**/canvas?revision=' + first);
  assert.equal(store.comparisons.get(project, comparison).verdict, null);
  assert.equal(store.canvasVersions.state(project).current.id, first);
  await tap('Follow latest');
  await phone.locator('[data-working]').getByText('Following latest').waitFor();
  assert.equal(store.canvasVersions.state(project).pinned, false);
  assert.equal(await player.locator('output').textContent(), '1');
});

test('Canvas uses private screenings, validates note identity, scope and source, and polls without issuing new players', async t => {
  const { store, project, other, base, path, request, build, root } = await fixture(t);
  assert.match(await (await request(path)).text(), /Start with a brief/u);
  const revisionId = await build();
  const id = randomUUID();
  const fields = { id, revisionId, source: 'web', brief: 'Try a much shorter <script>pulse</script>.' };
  const otherPath = '/studio/projects/' + other + '/canvas';
  const wrong = store.addRevision(other, { ...version, url: 'https://example.test/' });
  assert.equal((await request(path, null, { Cookie: '' })).status, 303);
  assert.equal((await request(path + '/feed', null, { Cookie: '' })).status, 303);
  assert.equal((await request(path, fields, { Cookie: '' })).status, 401);
  assert.equal((await request(path, fields, { Origin: 'https://example.test' })).status, 403);
  assert.equal((await request(path + '?revision=' + wrong)).status, 404);
  assert.equal((await request(otherPath, fields)).status, 404);
  assert.equal((await request(path, { ...fields, source: 'preview' })).status, 409);
  assert.equal((await request(path, { ...fields, positionMs: '1500' })).status, 400);
  assert.equal((await request(path + '?view=preview')).status, 404);
  assert.equal((await request(path + '/feed', fields)).status, 405);
  const first = await request(path + '/feed');
  assert.equal((await request(path + '/feed', null, { 'If-None-Match': first.headers.get('etag') })).status, 304);
  assert.equal((await request(path, fields)).status, 201);
  assert.equal((await request(path, fields)).status, 201);
  assert.equal((await request(path, { ...fields, source: 'revision' })).status, 409);
  const body = store.projectBrief(project, id).body;
  assert.ok(body.includes(revisionId) && body.endsWith(fields.brief));
  assert.equal((await request(base + '/conversation', { id, brief: body })).status, 409);
  assert.equal(store.conversation(project).recent.length, 1);
  const later = await build();
  assert.equal((await request(path, { ...fields, revisionId: later })).status, 409);
  const updated = await request(path + '/feed', null, { 'If-None-Match': first.headers.get('etag') });
  assert.equal(updated.status, 200);
  const feed = await updated.json();
  assert.equal(feed.latest.id, later);
  assert.match(feed.posts, /&lt;script&gt;pulse/u);
  assert.doesNotMatch(feed.posts, /screen-assets|<script>/u);
  assert.equal((await request(otherPath + '?note=' + id)).status, 404);
  const html = await (await request(path + '?note=' + id)).text();
  assert.ok(html.includes('data-revision="' + revisionId + '"'));
  assert.match(html, /sandbox="allow-scripts allow-pointer-lock"/u);
  assert.match(await (await request(base)).text(), /Reopen First light/u);
  const scope = { workspace: root, mode: 'mission', agentIds: leadReviewTeam.map(role => role.id), actions: ['plan'] };
  store.missions.saveScope(project, scope);
  const expectedScopeId = store.missions.scope(project).id;
  store.missions.saveScope(project, { ...scope, actions: ['plan', 'test'] });
  assert.equal((await request(base + '/missions/lead-review', { briefId: id, expectedScopeId })).status, 409);
  assert.equal(store.missions.list(project).length, 0);
  const yolo = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.match((await (await request(path + '/feed')).json()).posts, /Run studio leads · Scoped YOLO/u);
  const ready = await (await request(base + '/missions/lead-review', { briefId: id, expectedScopeId: yolo })).json();
  assert.equal(ready.mode, 'yolo');
  assert.equal(store.missions.details(project, ready.id).state, 'ready');
});

test('only a matching signed-in Canvas can extend the private screening and restart after a long absence', async t => {
  let now = Date.now();
  const { path, project, other, request, build } = await fixture(t, undefined, () => now);
  const revisionId = await build();
  const html = await (await request(path)).text();
  const [, url, token] = html.match(/src="(\/screen-assets\/([^/]+)\/)"/u);
  const headers = { 'X-Canvas-Screening': token, 'X-Canvas-Revision': revisionId };
  const initial = await request(path + '/feed', null, headers);
  now += 14 * 60000;
  const ping = await request(path + '/feed', null, { ...headers, 'If-None-Match': initial.headers.get('etag') });
  assert.equal(ping.status, 304);
  assert.equal(ping.headers.has('x-canvas-expired'), false);
  now += 14 * 60000;
  assert.equal(await (await request(url)).text(), game);
  const different = await request('/studio/sign-in', { key: 'private-live-canvas-fixture' }, { Cookie: '' });
  for (const [endpoint, options] of [[path, { ...headers, Cookie: different.headers.get('set-cookie').split(';')[0] }],
    [path.replace(project, other), headers], [path, { ...headers, 'X-Canvas-Revision': randomUUID() }]]) {
    const ignored = await request(endpoint + '/feed', null, options);
    assert.equal(ignored.status, 200);
    assert.equal(ignored.headers.get('x-canvas-expired'), 'yes');
  }
  now += 2 * 60000;
  assert.equal((await request(url)).status, 404);
  assert.equal((await request(path + '/feed', null, headers)).headers.get('x-canvas-expired'), 'yes');
  assert.equal((await request(path.replace(project, other) + '/restart', { revisionId })).status, 404);
  const next = await (await request(path + '/restart', { revisionId })).json();
  assert.notEqual(next.src, url);
  assert.equal(await (await request(next.src)).text(), game);
});

test('chat, findings, specialist drafts and new revisions leave an active game and a second device draft intact',
  { skip: !chrome }, async t => {
  const { store, project, root, base, origin, path, page, build } = await fixture(t);
  const revisionId = await build();
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: leadReviewTeam.map(role => role.id), actions: ['plan'] });
  const desktop = await page(1350);
  const phone = await page(390);
  await desktop.goto(origin + base);
  await desktop.getByRole('link', { name: 'Open live Canvas' }).click();
  await phone.goto(origin + path);
  assert.ok((await phone.locator('iframe').boundingBox()).height > 500);
  const player = desktop.frameLocator('iframe');
  await startDesktopSignal(desktop, player);
  await phone.locator('#lc-text').fill('Draft on my phone');
  await phone.getByText('Preview ↑').tap();
  await phone.getByText('Chat ↓').tap();
  await desktop.locator('#lc-text').fill('Bring back the light after one second.');
  await desktop.getByText('Post to chat').click();
  await desktop.getByText('Ask studio leads').click();
  await desktop.getByText('Review mission ↗').waitFor();
  const [mission] = store.missions.list(project);
  assert.equal(mission.state, 'draft');
  assert.ok(store.missions.details(project, mission.id).brief.body.includes(revisionId));
  await phone.getByText('Bring back the light after one second.').waitFor();
  assert.equal(await phone.locator('#lc-text').inputValue(), 'Draft on my phone');
  await phone.getByText('Post to chat').tap();
  await phone.getByText('Posted to the project conversation.').waitFor();
  const finding = desktop.locator('.lc-finding summary');
  // Let Chrome finish scrolling past the running game before sending the click.
  await finding.scrollIntoViewIfNeeded();
  await finding.click();
  assert.equal(await desktop.locator('.lc-finding').evaluate(panel => panel.open), true);
  await desktop.getByLabel('Finding title').fill('A missing cue');
  await desktop.getByLabel('What happened and how to reproduce it').fill('Signal once and wait.');
  await desktop.getByLabel('Expected result').fill('A new light.');
  await desktop.getByText('Save to Workbench').click();
  await desktop.getByText('Open finding ↗').waitFor();
  assert.equal(store.workbench.list(project, revisionId, 1).rows.length, 1);
  const nextVersion = await build();
  await desktop.locator('[data-latest]').waitFor();
  const versions = desktop.getByLabel('Project revision');
  assert.equal(await versions.inputValue(), revisionId);
  assert.equal(await versions.locator('option').first().getAttribute('value'), nextVersion);
  assert.equal(await versions.locator('option').filter({ hasText: 'Latest · ' }).count(), 1);
  assert.equal(await desktop.locator('[data-latest]').getAttribute('href'), path + '?revision=' + nextVersion);
  assert.equal(await player.locator('output').textContent(), '1');
  assert.equal(await desktop.locator('.lc').getAttribute('data-revision'), revisionId);
  await desktop.getByText('Restart', { exact: true }).click();
  await player.getByText('0', { exact: true }).waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.equal(await desktop.evaluate(() => document.documentElement.scrollWidth), 1350);
});

test('team posts keep one identity, validate every recipient and never silently change permission mode', async t => {
  let reject = true;
  const { project, other, store, path, request, root, build } = await fixture(t, () => ({
    validateTask(task) {
      if (reject && task.specialist === 'Creative Director') throw new StudioError('This model is offline.', 409);
    }
  }));
  const fields = { id: randomUUID(), brief: 'What belongs in the first scene?', askTeam: 'yes',
    'role-main-studio-agent': 'yes', 'role-creative-director': 'yes' };
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  assert.match(await (await request(path)).text(), /Set up team chat/u);
  assert.equal((await request(path, fields)).status, 409);
  fields.scopeId = store.missions.saveScope(project, scope);
  assert.equal((await request(path, { ...fields, standalone: 'yes' })).status, 400);
  assert.equal((await request(path, { ...fields, 'role-unknown': 'yes' })).status, 400);
  assert.equal((await request(path, { ...fields, 'role-main-studio-agent': 'no', 'role-creative-director': 'no' })).status, 400);
  assert.equal((await request(path, { ...fields, positionMs: '0' })).status, 400);
  const refused = await request(path, fields);
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).error, 'This model is offline.');
  assert.equal(store.missions.list(project).length, 0);
  assert.equal(store.conversation(project).recent.length, 0);
  reject = false;
  const first = await (await request(path, fields)).json();
  assert.equal(first.mode, 'mission');
  assert.ok(!store.missions.details(project, first.id).canvasReference);
  const revisionId = await build();
  assert.equal((await (await request(path, fields)).json()).id, first.id);
  assert.equal((await request(path, { ...fields, revisionId, source: 'web' })).status, 409);
  assert.equal((await request(path + '?question=' + first.id)).status, 404);
  const brief = { id: first.nextId, brief: fields.brief };
  assert.equal((await request(path, brief)).status, 201);
  assert.equal((await request(path, { ...fields, ...brief })).status, 409);
  const scopeId = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const next = { ...fields, id: randomUUID(), revisionId, source: 'web' };
  assert.equal((await request(path, next)).status, 409);
  assert.equal((await request(path, { ...next, scopeId, positionMs: '1' })).status, 400);
  assert.equal(store.missions.list(project).length, 1);
  const second = await (await request(path, { ...next, scopeId })).json();
  assert.equal(second.mode, 'yolo');
  assert.equal((await request(path.replace(project, other) + '?question=' + second.id)).status, 404);
  assert.match(await (await request(path + '?question=' + second.id)).text(), /Play First light/u);
  assert.ok(store.missions.details(project, second.id).tasks.every(task => task.action === 'plan'));
});

test('a creator directs an ordered Canvas handoff across departments and each role receives the approved task', async t => {
  const packets = [];
  const people = ['fashion-and-costume-designer','cloth-and-deformation-specialist','animator'];
  const names = ['Fashion and Costume Designer','Cloth and Deformation Specialist','Animator'];
  const jobs = ['Choose a hem length.','Check the hem against the boots.','Test one step and a turn.'];
  const replies = ['Above the ankle.','Allow space for the boot.','Check the left boot on the turn.'];
  const { store, project, root, base, path, request, build, runner } = await fixture(t, studio =>
    createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: studio.ollamaJobs, backend: {
        provider:'ollama', model:'crew:fixture', async installedDigest() { return 'a'.repeat(64); },
        async complete({ messages, format }) {
          const packet = JSON.parse(messages[1].content);
          packets.push(packet);
          const content = packet.crew ? JSON.stringify(Object.fromEntries(people.map((id,i) => [id,jobs[i]])))
            : JSON.stringify({ response:packets.length === 3 ? 'change' : 'keep',
              reason:jobs[packets.length - 2], proposal:replies[packets.length - 2],
              next:'Try take ' + packets.length + ' with movement before the bell.' });
          if (packet.crew) assert.deepEqual(format.required, people);
          return { complete:true, message:{ role:'assistant', content } };
        }
      } }) }));
  const { missions } = store;
  const worker = createMissionWorker({ missions, runner, interval:0 });
  const scope = { workspace:root, mode:'mission', agentIds:[specialistConsultant.id,...leadReviewTeam.map(role=>role.id)], actions:['plan'] };
  const revisionId = await build();
  const scopeId = missions.saveScope(project, scope);
  const envelope = { askTeam:'yes', scopeId, brief:'Can she turn in a long coat?', revisionId, source:'web',
    id:randomUUID(), handoffLead:'technical-art-lead' };
  const recipients = roles => Object.fromEntries(roles.map(id => ['role-' + id,'yes']));
  const fields = { ...envelope, ...recipients(people) };
  for (const bad of [ { handoffLead:'unknown' }, { handoffLead:'npc-writer' }, { handoffLead:'' },
    { 'role-technical-art-lead':'yes' }, { delegate:'game' }, { askTeam:'' },
    { watchPlay:'true' }, { playCue:'No handoff' }, { watchPlay:'yes',filmCue:'x'.repeat(73) }, { watchPlay:'yes',playCue:'a\nb' },
    { 'role-animator':'no', 'role-cloth-and-deformation-specialist':'no' },
    recipients(['npc-writer','editor','rigging-specialist','makeup-designer']) ]) {
    assert.equal((await request(path,{ ...fields,...bad })).status,400,JSON.stringify(bad));
  }
  assert.equal(missions.list(project).length,0);
  const start = await request(path,fields);
  assert.equal(start.status,201);
  const { id } = await start.json();
  assert.equal((await (await request(path,fields)).json()).id,id);
  assert.equal((await request(path,{ ...envelope, ...recipients([...people].reverse()) })).status,409);
  assert.equal((await request(path,{ ...fields,handoffLead:'producer-coordinator' })).status,409);
  assert.equal((await request(path,{ ...fields,watchPlay:'yes' })).status,409);
  const draft = missions.details(project,id);
  assert.equal(draft.state,'draft');
  assert.deepEqual(draft.canvasQuestion.recipients, ['Technical Art Lead',...names]);
  assert.equal(draft.canvasReference.revisionId,revisionId);
  assert.ok(draft.tasks.every(task => task.action === 'plan'));
  assert.equal(await worker.tick(),false);
  const url = base + '/missions/' + id;
  assert.match(await (await request(url)).text(), /Handoff order/u);
  assert.equal((await request(url + '/authorize',{ mode:'mission', reviewed:draft.reviewKey })).status,303);
  for (let i=0;i<8;i++) {
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  const done = missions.details(project,id);
  for (const task of done.tasks) assert.equal(task.run_state,'completed',task.last_error ?? task.answer);
  assert.deepEqual(packets[0].crew.map(job => job.id),people);
  for (const [i,packet] of packets.slice(1).entries()) {
    assert.equal(packet.delegatedTask.assignment,jobs[i]);
    assert.equal(packet.delegatedTask.lead,'Technical Art Lead');
    assert.equal(packet.delegatedTask.previous?.text,i ? done.tasks[i].answer : undefined);
    assert.ok(done.tasks[i+1].answer.includes(replies[i]));
    assert.equal(packet.priorHandoff,undefined);
    assert.equal(packet.canvasReference.revisionId,revisionId);
  }
  const again = { ...fields, replyTo:done.tasks.at(-1).id, brief:'What should we try next?', id:randomUUID(), teamPlan:'yes' };
  const automatic = missions.saveScope(project, { ...scope,mode:'yolo' });
  assert.equal((await request(path,again)).status,409);
  const second = await request(path,{ ...again,scopeId:automatic });
  assert.equal(second.status,201);
  const cross = missions.details(project,(await second.json()).id);
  assert.equal(cross.state,'ready');
  assert.equal(cross.tasks.length,5);
  assert.equal(cross.canvasQuestion.source.body,done.tasks.at(-1).answer);
});

test('a stopped lead handoff resumes twice with original assignments and exact preceding answers', async t=>{
  const people=['fashion-and-costume-designer','cloth-and-deformation-specialist','animator'];
  const jobs=['Choose a hem.','Check clearance.','Test the turn.'];
  const packets=[];
  let stop=1;
  const {store,project,root,base,path,request,build,runner,page,origin}=await fixture(t,studio=>
    createProductionRunner({openBot:{async listAgents(){return [];}},
      localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
        provider:'ollama',model:'lead:fixture',async installedDigest(){return 'a'.repeat(64);},
        async complete({messages}){
          const packet=JSON.parse(messages[1].content);
          packets.push(packet);
          const i=jobs.indexOf(packet.delegatedTask?.assignment);
          if(i===stop)throw Error('Studio fixture interruption');
          const reply=packet.crew?Object.fromEntries(people.map((id,i)=>[id,jobs[i]])):
            {response:'keep',reason:jobs[i],proposal:['Raise the hem.','Leave two fingers of space.','Slow the left step.'][i],
              next:['Watch the boot.','Turn at the waist.','Check clearance on the landing.'][i]};
          return {complete:true,message:{role:'assistant',content:JSON.stringify(reply)}};
        }
      }})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  const scope={workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']};
  const revisionId=await build(),scopeId=missions.saveScope(project,scope);
  const submit=await request(path,{askTeam:'yes',scopeId,brief:'Can she turn?',revisionId,source:'web',
    id:randomUUID(),handoffLead:'technical-art-lead',...Object.fromEntries(people.map(id=>['role-'+id,'yes']))});
  assert.equal(submit.status,201);
  const {id}=await submit.json(),url=id=>base+'/missions/'+id;
  const details=id=>missions.details(project,id);
  async function run(id){
    assert.equal((await request(url(id)+'/authorize',{mode:'mission',reviewed:details(id).reviewKey})).status,303);
    for(let i=0;i<12;i++){
      if(!await worker.tick())return details(id).tasks;
      await runner.stop();
    }
    assert.fail('handoff did not finish');
  }
  const first=await run(id);
  assert.deepEqual(first.map(t=>t.run_state),['completed','completed','failed','failed']);
  const view=missions.catchUp.view(project,id);
  assert.equal(view?.ordered,true);
  assert.deepEqual(view.choices.map(t=>t.member),people.slice(1));
  assert.match(await (await request(url(id))).text(),/Continue in order/);
  assert.match(await (await request(path)).text(),/Check missing replies/);
  if(chrome){
    const tab=await page(375);
    await tab.goto(origin+url(id)+'#catch-up');
    const panel=tab.locator('#catch-up');
    assert.equal(await panel.getByRole('button',{name:/Draft for 2 missing/}).count(),1);
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const resume=async (prior,key)=>{
    const res=await request(url(prior)+'/catch-up',{key});
    assert.equal(res.status,303);
    return res.headers.get('location').split('/').at(-1).split('#')[0];
  };
  await build();
  const second=await resume(id,view.key);
  assert.equal(await resume(id,view.key),second);
  assert.equal(missions.catchUp.view(project,id).next,second);
  assert.equal(details(second).state,'draft');
  assert.equal(await worker.tick(),false);
  stop=2;
  const middle=await run(second);
  assert.deepEqual(middle.map(t=>t.run_state),['completed','failed']);
  const third=await resume(second,missions.catchUp.view(project,second).key);
  stop=99;
  const final=await run(third);
  assert.deepEqual(final.map(t=>t.run_state),['completed']);
  assert.deepEqual(packets.map(p=>p.delegatedTask?.assignment),[undefined,jobs[0],jobs[1],jobs[1],jobs[2],jobs[2]]);
  assert.equal(packets.at(-1).delegatedTask.previous.text,middle[0].answer);
  assert.equal(packets[3].delegatedTask.previous.text,first[1].answer);
  assert.ok(packets.every(p=>p.canvasReference.revisionId===revisionId));
  const result=missions.catchUp.view(project,third);
  assert.equal(result.answered,4);
  assert.equal(result.key,undefined);
  const html=await (await request(url(third))).text();
  assert.ok(html.includes(url(id)+'#task-'+first[0].id));
  assert.ok(html.includes(url(second)+'#task-'+middle[0].id));
  assert.deepEqual(details(id).tasks.map(t=>t.run_state),first.map(t=>t.run_state));
});

test('a finished dual handoff opens its crew exercise without moving the revision or exporting the conversation', async t => {
  const packets=[];
  const { store, project, other, root, base, origin, path, request, build, runner, page } = await fixture(t, studio =>
    createProductionRunner({ openBot:{ async listAgents() { return []; } },
      localText:createLocalTextRunner({ jobs:studio.ollamaJobs, backend:{
        provider:'ollama', model:'bell:fixture', async installedDigest(){ return 'b'.repeat(64); },
        async complete({messages}){
          const packet=JSON.parse(messages[1].content);
          packets.push(packet);
          const first=!packet.delegatedTask?.previous;
          const response=packet.crew ? {
            'cloth-and-deformation-specialist':'Try a pinned edge with a loose hem.',
            animator:'Test the turn while keeping the cloth fixed.'
          } : {
            response:'keep',
            reason:first?'The brim might cover the eyes in the gust.':'The angle can make the gaze hard to see.',
            playerResponse:first?'Expose one cheek and let the edge rise.':'Keep the gaze on the horizon as the shoulders turn.',
            filmDirection:first?'Pin the fabric at both sides of the chin.':'Turn the eyes before the shoulders.',
            next:first?'Check that the head stays clear of the collar.':packet.practice?'isolate':'wait'
          };
          return {complete:true,message:{role:'assistant',content:JSON.stringify(response)}};
        }
      }}) }));
  const {missions}=store;
  const revisionId=await build();
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{ await worker.stop(); await runner.stop(); });
  const scopeId=missions.saveScope(project,{ workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan'] });
  const body={ askTeam:'yes',scopeId,brief:'An unshared cue on the quay.',revisionId,source:'web',
    id:randomUUID(),handoffLead:'technical-art-lead','role-cloth-and-deformation-specialist':'yes','role-animator':'yes',
    watchPlay:'yes',filmCue:'A private signal',playCue:'A private gesture' };
  const draft=await request(path,body);
  assert.equal(draft.status,201);
  const {id}=await draft.json();
  const url=base+'/missions/'+id;
  const detail=()=>missions.details(project,id);
  const exercise=url+'/second-bell';
  assert.doesNotMatch(await (await request(url)).text(),/Practice both timings/u);
  assert.equal((await request(exercise)).status,409);
  assert.equal((await request(url+'/authorize',{mode:'mission',reviewed:detail().reviewKey})).status,303);
  for(let i=0;i<6;i++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  for(const task of detail().tasks) assert.equal(task.run_state,'completed',task.last_error ?? task.answer);
  assert.ok((await (await request(url)).text()).includes('href="'+exercise+'"'));
  assert.equal((await request(exercise.replace(project,other))).status,404);
  const practice=await request(exercise);
  assert.equal(practice.status,200);
  assert.match(practice.headers.get('content-security-policy'),/script-src 'self'/u);
  const html=await practice.text();
  assert.ok(html.includes('href="'+url+'"'));
  assert.doesNotMatch(html,/unshared cue/iu);
  assert.match(html,/Film · A private signal<br>Play · A private gesture/u);
  assert.match(html,/Draft crew review/u);
  assert.equal((await request(exercise,{})).status,400);
  const direct='/studio/second-bell';
  assert.doesNotMatch(await (await request(direct)).text(),/unshared cue|private signal|private gesture|return-crew/iu);
  assert.equal((await request(direct,undefined,{Cookie:''})).headers.get('location'),'/studio/sign-in');
  assert.equal((await request(direct,{}, {Cookie:''})).status,401);
  assert.equal((await request(direct,{project})).status,400);
  const file=await request(direct,{});
  assert.equal(file.status,200);
  assert.equal(file.headers.get('content-disposition'),'attachment; filename="the-second-bell.html"');
  const source=await file.text();
  assert.ok(source.includes('connect-src blob:'));
  assert.match(source,/third-party-licenses/u);
  assert.doesNotMatch(source,/unshared cue|private signal|private gesture|\/studio\/|\/cast\//iu);
  for (const value of [project,id,scopeId,revisionId]) assert.ok(!source.includes(value));
  assert.equal(store.latestRevision(project).id,revisionId);
  assert.equal(missions.list(project).length,1);
  const report={scopeId,requestId:randomUUID(),frameA:'0',frameB:'171',fitA:'loose',fitB:'secured',
    observation:'The second turn felt like a decision because the actor waited.'};
  if (chrome) {
    const phone=await page(375);
    const errors=[];
    phone.on('pageerror',e=>errors.push(e.message));
    await phone.goto(origin+exercise);
    await phone.waitForFunction(()=>document.querySelector('#position').max==='143');
    const turns=phone.locator('#choose-turns');
    const note=phone.locator('[name=observation]');
    const act=async ()=>{
      await phone.locator('#play').tap();
      await phone.locator('#turn').tap();
      await phone.locator('#pause').tap();
    };
    await act();
    assert.ok(await turns.isDisabled());
    await phone.locator('#loose').tap();
    await act();
    await phone.getByRole('link',{name:'Review with this crew'}).tap();
    await turns.tap();
    const selected=phone.locator('#pair-summary');
    const original=await selected.innerText();
    assert.match(original,/Turn 1 · secured/u);
    assert.match(original,/Turn 2 · loose/u);
    await note.fill(report.observation);
    await act();
    assert.equal(await selected.innerText(),original);
    assert.equal(await note.inputValue(),report.observation);
    await turns.tap();
    assert.match(await selected.innerText(),/Turn 3 · loose/u);
    assert.equal(await note.inputValue(),report.observation);
    const preview=await phone.locator('#return-crew').evaluate(form=>Object.fromEntries(new FormData(form)));
    assert.ok(Number.isInteger(Number(preview.frameA)));
    assert.equal(preview.fitA,'loose');
    assert.equal(preview.fitB,'loose');
    assert.deepEqual(errors,[]);
    await phone.close();
  }
  assert.equal((await request(exercise.replace(project,other), report)).status,404);
  for(const bad of [
    {frameA:'-1'}, {frameB:'1.5'}, {frameA:'03'}, {frameB:'9007199254740992'}, {fitA:'dark'},
    {observation:' '}, {observation:'a'.repeat(261)}, {postId:randomUUID()},
    {handoffLead:'project-lead'}, {teamPlan:'yes'}, {film:'Signal'}, {'role-author':'yes'}
  ]){
    assert.equal((await request(exercise,{...report,...bad})).status,400,JSON.stringify(bad));
  }
  assert.equal(missions.list(project).length,1);
  await build();
  const response=await request(exercise,report,{Accept:'text/html'});
  assert.equal(response.status,303);
  const location=response.headers.get('location');
  const retry=await request(exercise,report);
  assert.equal(retry.status,201);
  assert.equal((await retry.json()).id,location.split('/').pop());
  assert.equal((await request(exercise,{...report,frameB:'54'})).status,409);
  const review=missions.details(project,location.split('/').pop());
  assert.equal(review.state,'draft');
  assert.deepEqual(review.canvasQuestion.recipients,detail().canvasQuestion.recipients);
  assert.deepEqual(review.canvasQuestion.watchPlay,detail().canvasQuestion.watchPlay);
  assert.deepEqual(review.canvasReference,detail().canvasReference);
  assert.equal(review.canvasReference.revisionId,revisionId);
  assert.equal(review.canvasQuestion.source.missionId,id);
  assert.equal(review.canvasQuestion.source.postId,detail().tasks.at(-1).id);
  assert.equal(review.canvasQuestion.source.body,detail().tasks.at(-1).answer);
  assert.ok(review.goal.includes(report.observation));
  assert.match(review.goal,/offset 0 \(54 frames before\).*offset 171 \(117 frames after\)/u);
  assert.ok(review.tasks.every(task=>task.action==='plan'));
  assert.equal((await request(location+'/authorize',{mode:'mission',reviewed:review.reviewKey})).status,303);
  for(let i=0;i<6;i++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  const finished=missions.details(project,location.split('/').pop());
  for(const task of finished.tasks) assert.equal(task.run_state,'completed',task.last_error ?? task.answer);
  assert.match(finished.tasks.at(-1).answer,/Try this · Keep the action/u);
  assert.equal(packets.length,6);
  for(const packet of packets.slice(3)){
    assert.equal(packet.missionGoal,body.brief);
    assert.equal(packet.practice.note,report.observation);
    assert.deepEqual(packet.practice.turns,[{fit:'loose',frame:0},{fit:'secured',frame:171}]);
    assert.ok(packet.practice.timingChanged && packet.practice.fitChanged);
  }
  assert.equal(missions.list(project).length,2);
  const nextScope=missions.saveScope(project,{ workspace:root,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan'] });
  assert.equal((await request(exercise,{...report,requestId:randomUUID()})).status,409);
  assert.equal(missions.list(project).length,2);
  assert.match(await (await request(exercise)).text(),/Queue crew review · Scoped YOLO/u);
  const automatic=await request(exercise,{...report,requestId:randomUUID(),scopeId:nextScope},{Accept:'text/html'});
  assert.equal(missions.details(project,automatic.headers.get('location').split('/').pop()).state,'ready');
  if (chrome) {
    const phone=await page(375);
    const follow=origin+location+'/second-bell';
    await phone.goto(follow);
    await phone.waitForFunction(()=>document.querySelector('#position').max==='143');
    for(const i of [1,2]) {
      await phone.locator('#play').tap();
      await phone.locator('#turn').tap();
      await phone.locator('#pause').tap();
    }
    await phone.locator('#choose-turns').tap();
    const submit=phone.getByRole('button',{name:/Queue crew review/u});
    const note=phone.locator('[name=observation]');
    await note.fill('My quiet replay made the turn easier to see.');
    const pair=await phone.locator('#pair-summary').innerText();
    let saved;
    await phone.route(follow,async route=>{
      // The server commits, but a phone can lose the reply on its way back.
      saved=(await (await route.fetch()).json()).id;
      await route.abort();
    },{times:1});
    await submit.tap();
    await phone.getByText(/could not confirm the review/u).waitFor();
    assert.equal(await note.inputValue(),'My quiet replay made the turn easier to see.');
    assert.equal(await phone.locator('#pair-summary').innerText(),pair);
    assert.equal(missions.list(project).length,4);
    await submit.tap();
    await phone.waitForURL(origin+base+'/missions/'+saved);
    assert.equal(missions.list(project).length,4);
    const repeat=missions.details(project,saved);
    assert.equal(repeat.state,'ready');
    assert.equal(JSON.parse(repeat.tasks[0].input).specialistWork.creatorHandoff.practice.brief,body.brief);
    await phone.close();
  }
});

test('watch, wait, act and replay work inside Studio and in a disconnected browser', {skip:!chrome,timeout:60000},async t=>{
  const {request,page,origin,root}=await fixture(t);
  const tab=await page(375);
  const errors=[];
  tab.on('pageerror',error=>errors.push(error.message));
  tab.on('console',msg=>{if(/shader error|content security policy/iu.test(msg.text())) errors.push(msg.text());});
  const entry='/studio/second-bell';
  await tab.goto(origin+'/studio');
  await tab.locator('a[href="'+entry+'"]').tap();
  await tab.waitForURL(origin+entry);
  await tab.waitForFunction(()=>document.querySelector('#position')?.max==='143');
  assert.equal(await tab.locator('canvas').isVisible(),true);
  const pause=tab.locator('#pause'),rail=tab.locator('#position');
  await tab.locator('#watch').tap();
  await tab.waitForFunction(()=>document.querySelector('#position').valueAsNumber>=54);
  await pause.tap();
  assert.equal(await tab.locator('#prompt').textContent(),'On the second bell');
  const hold=await rail.inputValue();
  await tab.locator('#loose').tap();
  assert.equal(await rail.inputValue(),hold);
  await tab.locator('#play').tap();
  await tab.locator('#turn').tap();
  await tab.getByText('Replay 1 · Loose',{exact:true}).waitFor();
  await tab.locator('#secured').tap();
  await tab.locator('#play').tap();
  await tab.waitForFunction(()=>document.querySelector('#position').valueAsNumber>145,null,{timeout:12000});
  assert.equal(await tab.locator('#caption').textContent(),'Mina waits');
  assert.ok(await rail.isDisabled());
  await tab.locator('#turn').press('Space');
  await tab.getByText('Replay 2 · Secured',{exact:true}).waitFor();
  assert.match(await tab.locator('#prompt').textContent(),/frames after/u);
  await tab.getByText('Replay 1 · Loose',{exact:true}).tap();
  assert.equal(await tab.locator('#loose').getAttribute('aria-pressed'),'true');
  await tab.locator('summary').tap();
  await tab.locator('[data-fit="secured"]').tap();
  assert.equal(await rail.inputValue(),'68');
  await rail.press('ArrowRight');
  assert.equal(await rail.inputValue(),'69');
  assert.equal(await tab.locator('#records button').count(),2);
  for(const [width,height] of [[320,680],[375,812],[720,360],[1024,768]]){
    await tab.setViewportSize({width,height});
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const offline=join(root,'exercise.html');
  await writeFile(offline,await (await request(entry,{})).text());
  const outbound=[];
  tab.on('request',r=>{ if(/^https?:/u.test(r.url())) outbound.push(r.url()); });
  await tab.context().setOffline(true);
  const {pathToFileURL}=await import('node:url');
  await tab.goto(pathToFileURL(offline).href);
  await tab.waitForFunction(()=>document.querySelector('#position')?.max==='143');
  assert.equal(await tab.locator('canvas').isVisible(),true);
  assert.equal(await tab.locator('form, a, #records button').count(),0);
  await tab.locator('#play').click();
  await tab.locator('#turn').click();
  await tab.locator('#records button').waitFor();
  assert.deepEqual(outbound,[]);
  assert.deepEqual(errors,[]);
});

test('OpenBot recommends a lead, waits for direction and lets that crew answer', {
  skip:!chrome || !(process.env.GAMEBRAIN_TEST_CREW_LM_STUDIO_MODEL || process.env.GAMEBRAIN_TEST_CREW_OLLAMA_MODEL), timeout:1200000
},async t=>{
  const {createLmStudioModel}=await import('../src/lm-studio-model.mjs');
  const model=process.env.GAMEBRAIN_TEST_CREW_LM_STUDIO_MODEL;
  const backend=model?createLmStudioModel({model,address:process.env.GAMEBRAIN_LM_STUDIO_ORIGIN}):
    createOllamaBackend({model:process.env.GAMEBRAIN_TEST_CREW_OLLAMA_MODEL});
  const {store,project,root,path,base,origin,build,page,runner,request}=await fixture(t,(studio,directory)=>
    createProductionRunner({openBot:{async listAgents(){return [];}},
      localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:createOpenBotTextBackend({
        backend,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,scratchRoot:join(directory,'crew')
      })})}),undefined,true);
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const revisionId=await build();
  assert.equal(missions.scope(project),undefined);
  const approve=async id=>{
    const details=()=>missions.details(project,id);
    const draft=details();
    assert.equal(draft.state,'draft');
    assert.equal(draft.canvasReference.revisionId,revisionId);
    assert.equal((await request(base+'/missions/'+id+'/authorize',{mode:'mission',reviewed:draft.reviewKey})).status,303);
    for(const task of draft.tasks){
      assert.equal(await worker.tick(),true);
      await runner.stop();
      assert.equal(await worker.tick(),true);
      await runner.stop();
      const done=details().tasks.find(item=>item.id===task.id);
      assert.equal(done.run_state,'completed',done.last_error??done.answer);
      console.log(done.specialist,done.answer);
    }
    return details();
  };
  const phone=await page(375);
  const errors=[];
  phone.on('pageerror',error=>errors.push(error.message));
  await phone.goto(origin+path);
  const field=phone.locator('#lc-text');
  const send=phone.locator('[data-send]');
  const brief='In the film Mina faces the wind at the second bell. In play she waits for the player to turn. Keep her cheek visible as the raincoat hood lifts. How should costume, cloth and animation work together?';
  await field.fill(brief);
  await phone.getByRole('button',{name:'Set up team chat'}).tap();
  await phone.getByRole('button',{name:'Enable planning with approval'}).tap();
  await phone.getByRole('dialog',{name:'Ask the team'}).waitFor();
  assert.equal(await field.inputValue(),brief);
  assert.equal(missions.list(project).length,0);
  await phone.getByRole('button',{name:'Suggest a crew'}).tap();
  await send.tap();
  await phone.waitForFunction(()=>!document.querySelector('#lc-text').value);
  const [first]=missions.list(project);
  const suggestion=await approve(first.id);
  assert.equal(suggestion.tasks.length,1);
  assert.equal(missions.list(project).length,1);
  const review=phone.getByRole('button',{name:'Review suggested crew'});
  await review.waitFor({timeout:15000});
  assert.match(await phone.locator('[data-result]').innerText(),/Crew suggestion ready/u);
  const proposal=JSON.parse(await review.getAttribute('data-recommendation'));
  assert.ok(proposal.split);
  for(const id of ['fashion-and-costume-designer','cloth-and-deformation-specialist','animator'])assert.ok(proposal.people.includes(id));
  await review.tap();
  const dialog=phone.getByRole('dialog');
  await dialog.locator('[data-film-cue]').fill('At the second bell');
  await dialog.locator('[data-play-cue]').fill('When I choose to turn');
  await dialog.locator('[data-apply]').tap();
  assert.equal(await field.inputValue(),brief);
  assert.equal(missions.list(project).length,1);
  await send.tap();
  await phone.waitForFunction(()=>!document.querySelector('#lc-text').value);
  const next=missions.list(project).find(row=>row.id!==first.id);
  const crew=await approve(next.id);
  assert.equal(crew.canvasQuestion.source.postId,suggestion.tasks[0].id);
  assert.equal(crew.tasks.length,proposal.people.length+1);
  for(const task of crew.tasks.slice(1)){
    assert.ok(task.answer.includes('Film · At the second bell'));
    assert.ok(task.answer.includes('Play · When I choose to turn'));
  }
  assert.match(crew.tasks.at(-1).answer,/Try this ·/u);
  assert.equal(missions.list(project).length,2);
  assert.deepEqual(errors,[]);
});

test('a saved crew suggestion opens a private, editable investigation for the right engine', {timeout:90000},async t=>{
  const calls=[];
  const {store,project,other,root,base,path,request,runner,page,origin,build}=await fixture(t,studio=>
    createProductionRunner({openBot:{async listAgents(){return [];}},
      localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
        provider:'ollama',model:'crew:study',async installedDigest(){return 'b'.repeat(64);},
        async complete({messages,format}){
          const packet=JSON.parse(messages[1].content);
          calls.push(packet);
          const stage=packet.engineStudy?.stage;
          const content=stage==='review' ? JSON.stringify({weakestSource:'forum',nextCheck:'regression'}) :
            stage ? JSON.stringify(researchReply(format?.properties)) : JSON.stringify({
              lead:'engineering-lead',rationale:'Isolate the change in lift movement and camera timing.',
              ...Object.fromEntries(Object.keys(packet.named).map((id,i)=>[id,{order:i+1,why:'Propose one check for jitter in situation '+(i+1)+'.'}])),
              check:'Does the camera still shake while you leave the lift?'
            });
          return {complete:true,message:{role:'assistant',content}};
        }
      }})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const policy={workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']};
  const scopeId=missions.saveScope(project,policy);
  const revisionId=await build();
  const enable=async id=>{
    const mission=()=>missions.details(project,id);
    if(mission().state==='draft')assert.equal((await request(base+'/missions/'+id+'/authorize',
      {mode:'mission',reviewed:mission().reviewKey})).status,303);
    for(let i=0;i<mission().tasks.length*2;i++){
      assert.equal(await worker.tick(),true);
      await runner.stop();
    }
    for(const task of mission().tasks)assert.equal(task.run_state,'completed',task.last_error??task.answer);
    return mission();
  };
  const engine=base+'/team/godot-specialist';
  const brief='In Godot 4.8 on Linux our secret <stage> jitters when the lift stops. Check docs, Reddit, forums, fixes and open source.';
  const prepare=async (brief,active=scopeId)=>{
    const reply=await request(path,{askTeam:'yes',scopeId:active,brief,revisionId,source:'web',
      id:randomUUID(),suggestCrew:'yes','role-project-lead':'yes'});
    assert.equal(reply.status,201);
    return (await reply.json()).id;
  };
  const initial=await prepare(brief);
  const taskId=missions.details(project,initial).tasks[0].id;
  const suffix='?crewSource='+taskId;
  const source=engine+suffix;
  const action=engine+'/research'+suffix;
  assert.equal((await request(source)).status,404);
  await enable(initial);
  assert.equal((await request(source.replace(project,other))).status,404);
  assert.equal((await request(base+'/content/sounds/design'+suffix)).status,404);
  assert.equal((await request(source.replace('godot','unity'))).status,404);
  assert.equal((await request(source+'&crewSource='+taskId)).status,400);
  assert.equal((await request(source+'&performance='+initial)).status,400);
  const html=await (await request(path)).text();
  assert.ok(html.includes('href="'+source+'#research"'));
  assert.ok(!html.includes('unity-specialist'+suffix));
  const study=await (await request(source)).text();
  assert.ok(study.includes('action="'+action+'"'));
  assert.match(study,/From your crew request · First light/u);
  assert.ok(study.includes('secret &lt;stage&gt;'));
  assert.ok(!study.includes('secret <stage>'));
  assert.match(study,/name="version"[^>]+value="4\.8"/u);
  assert.match(study,/name="target"[^>]+value="Linux"/u);
  assert.equal(missions.list(project).length,1);
  const input={scopeId,requestId:randomUUID(),version:'4.8',target:'Windows',problem:'Check the door jitter on a second platform.',
    docs:'Manual dated yesterday. Observe the fixed timestep.',forum:'Public thread. Reproduce after stopping.',reddit:'',repository:''};
  assert.equal((await request(action,{...input,docs:'',forum:''})).status,400);
  assert.equal((await request(action.replace('godot','unity'),input)).status,404);
  assert.equal((await request(action+'&performance='+initial,input)).status,400);
  assert.equal((await request(action,{...input,crewSource:taskId})).status,400);
  const result=await request(action,input);
  assert.equal(result.status,303);
  const location=result.headers.get('location');
  assert.equal((await request(action,input)).headers.get('location'),location);
  assert.equal((await request(engine+'/research',input)).status,409);
  const id=location.split('/').pop();
  const mission=missions.details(project,id);
  assert.equal(mission.state,'draft');
  assert.equal(mission.engineStudy.problem,input.problem);
  assert.equal(mission.engineStudy.target,input.target);
  assert.deepEqual(mission.crewSource,{taskId,missionId:initial});
  assert.deepEqual(mission.tasks.map(task=>task.specialist),['Documentation Researcher','Forum Researcher','Godot Specialist',
    'Workarounds and Fixes Specialist','Independent Evidence Reviewer']);
  assert.ok((await (await request(location)).text()).includes('href="'+base+'/missions/'+initial+'#task-'+taskId+'"'));
  const db=new DatabaseSync(join(root,'studio.sqlite'));
  try {
    const receipt=db.prepare('SELECT result FROM local_job WHERE task_id=?').get(taskId);
    const write=db.prepare('UPDATE local_job SET result=? WHERE task_id=?');
    write.run('{}',taskId);
    assert.equal((await request(source)).status,404);
    assert.equal((await request(location+'/authorize',{mode:'mission',reviewed:mission.reviewKey})).status,404);
    assert.equal(missions.details(project,id).state,'draft');
    write.run(receipt.result,taskId);
  } finally {db.close();}
  await enable(id);
  const research=calls.slice(1);
  assert.equal(research.length,5);
  assert.ok(!JSON.stringify(research).includes('secret'));
  assert.ok(!JSON.stringify(research).includes(taskId));
  assert.ok(!JSON.stringify(research).includes(who.title));
  assert.deepEqual(Object.values(research[0].engineStudy.sources),[input.docs]);
  assert.deepEqual(Object.values(research[1].engineStudy.sources),[input.forum]);
  assert.ok(!JSON.stringify(research).includes('Isolate the change'));
  const automatic=missions.saveScope(project,{...policy,mode:'yolo'});
  assert.equal((await request(action,{...input,requestId:randomUUID()})).status,409);
  const long=brief+' Keep the supporting detail. '.repeat(23);
  const next=await enable(await prepare(long,automatic));
  const nextUrl=engine+'?crewSource='+next.tasks[0].id;
  const full=await (await request(nextUrl)).text();
  assert.match(full,/Choose one problem from this longer brief/u);
  assert.match(full,/name="problem"[^>]*><\/textarea>/u);
  if(!chrome)return;
  const phone=await page(375);
  await phone.goto(origin+path);
  const launch=phone.locator('a[href="'+source+'#research"]');
  // Let the first feed settle. Center the earlier post inside the scrollable
  // chat before tapping, so the phone has actually painted that link.
  await phone.locator('[data-state]',{hasText:/^Live$/u}).waitFor();
  await launch.evaluate(link=>new Promise(resolve=>{
    link.scrollIntoView({block:'center',behavior:'instant'});
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
  }));
  const [form]=await Promise.all([phone.context().waitForEvent('page'),launch.tap()]);
  form.setDefaultTimeout(6500);
  await form.waitForURL(origin+source+'#research');
  const field=name=>form.locator('#research [name='+name+']');
  assert.equal(await field('problem').inputValue(),brief);
  assert.equal(await field('version').inputValue(),'4.8');
  assert.equal(await field('forum').inputValue(),'');
  assert.equal(await field('docs').inputValue(),'');
  assert.ok(await form.locator('#research').evaluate(el=>el.open));
  assert.ok(await field('problem').evaluate(el=>el.getBoundingClientRect().bottom <= innerHeight));
  assert.equal(await form.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await field('target').fill('Windows');
  await field('problem').fill(input.problem);
  await field('docs').fill(input.docs);
  await form.getByRole('button',{name:'Ask the research team now'}).tap();
  await form.waitForURL(url=>url.pathname.startsWith(base+'/missions/'));
  const saved=missions.details(project,new URL(form.url()).pathname.split('/').pop());
  assert.equal(saved.state,'ready');
  assert.deepEqual(saved.crewSource,mission.crewSource);
  assert.deepEqual(Object.keys(saved.engineStudy.sources),['docs']);
  assert.equal(saved.engineStudy.target,'Windows');
  assert.equal(saved.tasks.length,4);
  assert.equal(calls.length,7);
});

test('roles after the first six are available to review separately on the original brief', {skip:!chrome}, async t=>{
  const {store,project,root,path,origin,page,runner}=await fixture(t,studio=>createProductionRunner({
    openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
      provider:'ollama',model:'lead:overflow',async installedDigest(){return 'a'.repeat(64);},
      async complete({messages}){
        const {named}=JSON.parse(messages[1].content);
        assert.equal(Object.keys(named).length,6);
        const jobs=Object.fromEntries(Object.keys(named).map((id,i)=>[id,{order:i+1,why:'Compare setup and results for study '+(i+1)+'.'}]));
        return {complete:true,message:{role:'assistant',content:JSON.stringify({lead:'project-lead',
          rationale:'The departments need one setup for comparing motion.',...jobs,check:'Can you see the leaves move in the wind?'})}};
      }
    }})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  missions.saveScope(project,{workspace:root,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const phone=await page(375);
  await phone.goto(origin+path);
  const brief='Three.js, voxels, lighting, wind physics, water physics, weather physics and foliage physics.';
  await phone.locator('[data-address]').tap();
  await phone.locator('[data-suggest-crew]').tap();
  await phone.locator('#lc-text').fill(brief);
  await phone.locator('[data-send]').tap();
  await phone.waitForFunction(()=>!document.querySelector('#lc-text').value);
  const [original]=missions.list(project);
  for(let step=0;step<2;step++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  const lead=missions.details(project,original.id).tasks[0];
  assert.equal(lead.run_state,'completed',lead.last_error??lead.answer);
  await phone.getByText('More roles in your brief · 1').tap();
  await phone.getByRole('button',{name:'Review Foliage Physics Specialist'}).tap();
  const dialog=phone.getByRole('dialog');
  assert.equal(await dialog.locator('[data-member]:checked').count(),1);
  assert.ok(await dialog.getByLabel('Foliage Physics Specialist').isChecked());
  await dialog.locator('[data-apply]').tap();
  assert.equal(await phone.locator('#lc-text').inputValue(),brief);
  assert.equal(missions.list(project).length,1);
  await phone.locator('[data-send]').tap();
  await phone.waitForFunction(()=>!document.querySelector('#lc-text').value);
  const extra=missions.details(project,missions.list(project).find(row=>row.id!==original.id).id);
  assert.deepEqual(extra.canvasQuestion.recipients,['Foliage Physics Specialist']);
  assert.equal(extra.canvasQuestion.source.postId,lead.id);
  assert.equal(extra.state,'ready');
  assert.equal(extra.goal,brief);
});

test('a staffed sound brief reaches the named designer without starting a render', async t => {
  const packets=[];
  const original='Sound Effects Designer and Editor, plan a signal for the empty ferry.';
  const {store,project,other,root,path,base,origin,build,request,page,runner}=await fixture(t,studio=>
    createProductionRunner({openBot:{async listAgents(){return [];}},
      localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
        provider:'ollama',model:'lead:sound',async installedDigest(){return 'b'.repeat(64);},
        async complete({messages}){
          const packet=JSON.parse(messages[1].content);
          packets.push(packet);
          const suggestion=packet.soundBrief ? {pair:'bell',first:'A',listen:'space'} : {
            lead:'audio-performance-lead', rationale:'Coordinate the signal and the reveal on the ferry.',
            'sound-effects-designer':{order:1,why:'Compare a distant call with a close signal.'},
            editor:{order:2,why:'Try the reveal after the signal.'},
            others:[],check:'Can you tell where the signal comes from?'
          };
          return {complete:true,message:{role:'assistant',content:JSON.stringify(suggestion)}};
        }}})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const scopeId=missions.saveScope(project,{workspace:root,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const revisionId=await build();
  const reply=await request(path,{askTeam:'yes',scopeId,brief:original,revisionId,source:'web',
    id:randomUUID(),suggestCrew:'yes','role-project-lead':'yes'});
  assert.equal(reply.status,201);
  const id=(await reply.json()).id;
  const task=missions.details(project,id).tasks[0].id;
  const url=base+'/content/sounds/design?crewSource='+task;
  assert.equal((await request(url)).status,404);
  const advance=async()=>{
    for(let i=0;i<2;i++) { assert.equal(await worker.tick(),true);await runner.stop(); }
  };
  await advance();
  assert.ok(missions.details(project,id).complete,missions.details(project,id).tasks[0].answer);
  assert.ok((await (await request(path)).text()).includes(url));
  assert.equal((await request(url.replace(project,other))).status,404);
  const direction=await (await request(url)).text();
  assert.ok(direction.includes(original));
  const brief='Compare two bells before the cut.';
  let plan;
  if (chrome) {
    const phone=await page(375);
    await phone.goto(origin+path);
    const link=phone.locator('a[href="'+url+'"]');
    assert.equal(await link.getAttribute('target'),'_blank');
    await phone.goto(origin+url);
    await phone.getByLabel('Sound brief').fill(brief);
    assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await phone.locator('form:has([name=brief]) button').click();
    await phone.waitForURL('**/missions/*');
    plan=phone.url().split('/').at(-1);
  } else {
    const result=await request(url,{scopeId,brief,requestId:randomUUID()});
    assert.equal(result.status,303,await result.text());
    plan=result.headers.get('location').split('/').at(-1);
  }
  assert.equal(missions.details(project,plan).state,'ready');
  await advance();
  assert.ok(missions.details(project,plan).complete);
  const packet=packets.at(-1);
  assert.equal(packet.soundBrief.question,brief);
  assert.equal(packet.soundBrief.direction.brief,original);
  assert.ok(!JSON.stringify(packet).includes('Coordinate the signal'));
  assert.equal(missions.list(project).length,2);
  assert.equal(store.content.soundTakes(project).length,0);
});

test('a decision from a shared reply follows the creator through later work, revision and restore', { timeout: 75_000 }, async t => {
  const packets = [];
  const answer = 'The ferryman folds the ticket into a bird.\nThe copper key stays hidden under the bench.';
  const { store, project, other, base, root, origin, page, path, request, runner, libraryFiles } = await fixture(t, host =>
    createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: host.ollamaJobs, backend: {
        provider: 'ollama', model: 'studio:decision', async installedDigest() { return 'a'.repeat(64); },
        async complete({ messages }) {
          packets.push(JSON.parse(messages[1].content));
          return { complete: true, message: { role: 'assistant', content: answer } };
        }
      } }) }));
  const { missions, projectDecisions } = store;
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  t.after(async () => { await worker.stop(); await runner.stop(); });
  missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] });
  async function ask(member, message) {
    const id = randomUUID();
    const response = await request(base + '/team/' + member, { id, message });
    assert.equal(response.status, 303, await response.text());
    const missionId = missions.list(project)[0].id;
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const detail = missions.details(project, missionId);
    assert.equal(detail.tasks[0].answer, answer, detail.tasks[0].last_error);
    return { id, detail, task: detail.tasks[0].id };
  }
  const proposal = await ask('npc-writer', 'A private prompt for a quiet departure at the ferry.');
  const route = base + '/decisions';
  const source = route + '?reply=' + proposal.task;
  assert.equal((await request(source)).status, 404);
  assert.equal((await request(source, { id: randomUUID(), digest: '0'.repeat(64), title: 'No', direction: 'No',
    rationale: 'No', outcome: 'accepted' })).status, 404);
  assert.equal((await request(base + '/team/npc-writer/' + proposal.id + '/share', {})).status, 303);
  assert.equal((await request(source.replace(project, other))).status, 404);
  assert.match(await (await request(path)).text(), new RegExp('decisions\\?reply=' + proposal.task));
  const review = await (await request(source)).text();
  assert.ok(review.includes(answer));
  assert.ok(!review.includes('A private prompt'));
  const fields = { id: review.match(/name="id" value="([^"]+)"/u)?.[1],
    digest: review.match(/name="digest" value="([a-f0-9]{64})"/u)?.[1], title: 'A quiet farewell',
    direction: 'The ferryman folds the ticket into a bird.', outcome: 'accepted', rationale: 'A gesture is easier to read.\nLeave the destination visible.' };
  assert.ok(fields.id && fields.digest);
  for (const [change, status] of [[{ outcome:'' },400],[{ rationale:'' },400],[{ digest:'a'.repeat(64) },409],
    [{ digest:'' },400],[{ supersedes:randomUUID() },400],[{ reply:proposal.task },400]]) {
    assert.equal((await request(source, { ...fields, ...change })).status, status, JSON.stringify(change));
  }
  assert.equal((await request(source.replace(project, other), fields)).status, 404);
  assert.deepEqual(projectDecisions.context(project), []);
  const anchor = base + '/missions/' + proposal.detail.id + '#task-' + proposal.task;
  if (chrome) {
    const tab = await page(320);
    await tab.goto(origin + path);
    const link = tab.locator('a[href="' + source + '"]');
    assert.equal(await link.getAttribute('target'), '_blank');
    await tab.goto(origin + source);
    assert.equal(await tab.getByLabel('Outcome').inputValue(), '');
    const direction = tab.getByLabel('Direction or option');
    const add = tab.getByRole('button', { name: 'Add to direction' });
    assert.equal(await direction.inputValue(), '');
    await direction.fill('My own draft');
    await add.tap();
    await add.tap();
    assert.equal(await direction.inputValue(), 'My own draft\n' + fields.direction);
    await direction.fill('d'.repeat(237));
    await add.tap();
    assert.equal(await direction.inputValue(), 'd'.repeat(237));
    await direction.fill('');
    await add.tap();
    assert.equal(await direction.inputValue(), fields.direction);
    await tab.getByLabel('Decision title').fill(fields.title);
    await tab.getByLabel('Outcome').selectOption(fields.outcome);
    await tab.getByLabel('Reason for deciding').fill(fields.rationale);
    fields.id = await tab.locator('[name=id]').inputValue();
    for (const width of [320, 375, 1280]) {
      await tab.setViewportSize({width, height:812});
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await tab.getByRole('button',{ name:'Record decision' }).click();
    await tab.waitForURL(origin + route + '#decision-' + fields.id);
    await tab.locator('a[href="'+anchor+'"]').first().waitFor();
  }
  assert.equal((await request(source, fields)).headers.get('location'), route + '#decision-' + fields.id);
  assert.equal((await request(source, fields)).status, 303);
  assert.equal((await request(source, { ...fields, direction:'Change the reply.' })).status, 409);
  const { digest, ...entry } = fields;
  assert.equal((await request(route, entry)).status, 409);
  assert.deepEqual(projectDecisions.context(project), [entry]);
  assert.deepEqual(projectDecisions.context(other), []);
  assert.equal(missions.list(project).length, 1);
  const next = await ask('screenwriter', 'How can I stage a farewell?');
  assert.deepEqual(packets.at(-1).projectDecisions, [entry]);
  assert.doesNotMatch(JSON.stringify(packets.at(-1)), /private prompt|copper key/u);
  const revised = { ...entry, id:randomUUID(), supersedes:entry.id, outcome:'rejected',
    rationale:'Folding the ticket hides the destination.' };
  assert.equal((await request(route, revised)).status, 303);
  const { supersedes, ...current } = revised;
  assert.deepEqual(projectDecisions.context(project), [current]);
  assert.deepEqual(missions.details(project, next.detail.id).projectDecisions, [entry]);
  await ask('storyboard-artist', 'What should the audience see?');
  assert.deepEqual(packets.at(-1).projectDecisions, [current]);
  assert.ok((await (await request(route)).text()).includes(anchor));
  const history = projectDecisions.history(project, 1);
  assert.equal(history.decisions.length, 2);
  assert.ok(history.decisions.every(d => d.origin.taskId === proposal.task));
  const script = 'Departure, draft one. The punched destination must be readable.';
  await writeFile(join(root,'farewell.md'),script);
  const pinned = await libraryFiles.attach('farewell.md', file =>
    store.library.save(null,{title:'Farewell',label:'First reading'}, file));
  store.library.pin(project,pinned.assetId,pinned.versionId);
  const recovery = await mkdtemp(join(tmpdir(), 'gamebrain-decision-restore-'));
  t.after(() => rm(recovery, {recursive:true,force:true}));
  const { backupStudio, restoreStudioBackup } = await import('../src/studio-recovery.mjs');
  const snapshot = join(recovery, 'snapshot');
  const target = join(recovery, 'relocated');
  assert.equal((await backupStudio(root, snapshot)).schema, studioSchemaVersion);
  assert.equal((await restoreStudioBackup(snapshot, target)).schema, studioSchemaVersion);
  const restored = openStudio(join(target, 'studio.sqlite'));
  try {
    assert.deepEqual(restored.projectDecisions.context(project), [current]);
    assert.deepEqual(restored.projectDecisions.history(project, 1).decisions, history.decisions);
    assert.equal(restored.projectDecisions.fromReply(project, proposal.task).body, answer);
    assert.equal(restored.projectDecisions.fromReply(project, proposal.task).digest, fields.digest);
    assert.equal(restored.library.details(pinned.assetId).versions[0].id,pinned.versionId);
    assert.equal(await readFile(join(target,'library',pinned.versionId),'utf8'),script);
    // Change only this throwaway copy. The earlier decision must never point to
    // replacement text, and a stale form must not save against it.
    const altered = new DatabaseSync(join(target, 'studio.sqlite'));
    try {
      altered.prepare('UPDATE mission_run SET answer = ? WHERE task_id = ?').run('A different idea.', proposal.task);
    } finally { altered.close(); }
    assert.equal(restored.projectDecisions.history(project,1).decisions[0].origin.unavailable,true);
    assert.throws(() => restored.projectDecisions.record(project,{...fields,id:randomUUID(),reply:proposal.task}),/reply changed/u);
    assert.deepEqual(restored.projectDecisions.context(project), [current]);
  } finally { restored.close(); }
});

test('the Project Lead can propose an editable crew without dispatching it', {timeout:60000}, async t => {
  const packets=[];
  const brief='Plan the cloth and animation for a playable film. Ask the Technical Art Lead and Producer. Council of Judges and Improvement Council.';
  const response={
    lead:'technical-art-lead',rationale:'The wind needs one shared pose for character and cloth.',
    'cloth-and-deformation-specialist':{order:2,why:'Use two anchor points and leave the back loose.'},
    animator:{order:1,why:'Turn the shoulders before the head comes around.'},
    others:[],beat:1,method:'motion'
  };
  const {store,project,other,root,path,base,origin,build,request,page,runner}=await fixture(t,studio=>
    createProductionRunner({openBot:{async listAgents(){return [];}},
      localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
        provider:'ollama',model:'lead:fixture',async installedDigest(){return 'a'.repeat(64);},
        async complete({messages,format,structured}){
          const packet=JSON.parse(messages[1].content);
          packets.push(packet);
          assert.ok(structured);
          if (format.properties.exercise) {
            assert.deepEqual(format.required,['exercise','focus']);
            assert.equal(packet.sourcePost.precedingQuestion,brief);
            assert.deepEqual(packet.creatorCues,{film:'The first gust',play:'Only on my turn'});
            return {complete:true,message:{role:'assistant',content:'{"exercise":"delay","focus":"loose hood"}'}};
          }
          if (format.properties.idea || format.properties.comparison?.enum?.includes('delay')) {
            const producer=messages[0].content.includes('You are the Producer.');
            assert.deepEqual(format.required,producer?['comparison','reason']:['idea','reason','check']);
            assert.deepEqual(packet.creatorCues,{film:'The first gust',play:'Only on my turn'});
            assert.equal(packet.sourcePost.precedingQuestion,brief);
            assert.equal(packet.missionGoal,'Give me one test for the loose hood.');
            return {complete:true,message:{role:'assistant',content:JSON.stringify({
              ...(producer ? {comparison:'delay'} : {idea:'Frame the loose hood with one cheek visible.',check:'wait'}),
              reason:producer?'The first gust triggers the change in both versions.':'The fabric could hide the reaction.'

            })}};
          }
          assert.ok(format.properties.lead.enum.includes('technical-art-lead'));
          return {complete:true,message:{role:'assistant',content:JSON.stringify(packets.length===1 ? {...response,lead:'bad-id'} : response)}};
        }
      }})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const revisionId=await build();
  const policy={workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']};
  const scopeId=missions.saveScope(project,policy);
  const fields={askTeam:'yes',suggestCrew:'yes','role-project-lead':'yes',scopeId,brief,id:randomUUID(),revisionId,source:'web'};
  for(const bad of [
    {askTeam:''},{suggestCrew:'true'},{'role-project-lead':'no'},{'role-animator':'yes'},
    {teamPlan:'yes'},{replyTo:randomUUID()},{handoffLead:'project-lead'},{delegate:'film'},
    {practice:'yes'},{watchPlay:'yes'},{checkAdvice:'yes'},{'role-project-lead':'','role-animator':'yes'}
  ])assert.equal((await request(path,{...fields,...bad})).status,400,JSON.stringify(bad));
  assert.equal(missions.list(project).length,0);
  const start=await request(path,fields);
  assert.equal(start.status,201);
  const {id}=await start.json();
  assert.equal((await (await request(path,fields)).json()).id,id);
  const ordinary={...fields};
  delete ordinary.suggestCrew;
  assert.equal((await request(path,ordinary)).status,409);
  const draft=missions.details(project,id);
  assert.equal(draft.state,'draft');
  assert.deepEqual(draft.canvasQuestion.recipients,['Project Lead']);
  assert.equal(draft.tasks.length,1);
  assert.equal(draft.tasks[0].action,'plan');
  assert.equal(await worker.tick(),false);
  assert.ok(!(await (await request(path)).text()).includes('data-recommendation='));
  const authorization=await request(base+'/missions/'+id+'/authorize',{mode:'mission',reviewed:draft.reviewKey});
  assert.equal(authorization.status,303);
  for(let phase=0;phase<2;phase++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  const lead=missions.details(project,id).tasks[0];
  assert.equal(lead.run_state,'completed',lead.last_error??lead.answer);
  assert.equal(packets.length,2);
  assert.deepEqual(packets[0],packets[1]);
  assert.deepEqual(Object.keys(packets[0].named),['cloth-and-deformation-specialist','animator']);
  assert.equal(packets[0].missionGoal,brief);
  assert.equal(packets[0].canvasReference.revisionId,revisionId);
  assert.match(lead.answer,/1\. Animator/u);
  assert.equal(missions.list(project).length,1);
  const html=await (await request(path)).text();
  assert.match(html,/Review suggested crew/u);
  assert.doesNotMatch(await (await request(path.replace(project,other))).text(),/Review suggested crew|wind needs/u);
  if(!chrome)return;
  const phone=await page(320);
  const errors=[];
  phone.on('pageerror',error=>errors.push(error.message));
  await phone.goto(origin+path);
  const dialog=phone.getByRole('dialog');
  const field=phone.locator('#lc-text');
  const send=phone.locator('[data-send]');
  const open=phone.locator('[data-address]');
  const review=phone.getByRole('button',{name:'Review suggested crew'});
  const startCrew=dialog.getByRole('button',{name:'Suggest a crew'});
  const duties=phone.locator('details[data-option="crew-duties"]');
  // The control is inside two scrollable areas. Let both reach the finger
  // before issuing a single tap, then check it stays open across a reply.
  const orderControl=duties.locator('summary');
  await orderControl.scrollIntoViewIfNeeded();
  await phone.waitForFunction(async ()=>{
    const control=document.querySelector('details[data-option="crew-duties"] summary');
    if(!control)return false;
    const center=()=>{
      const {x,y,width,height}=control.getBoundingClientRect();
      return [x+width/2,y+height/2];
    };
    const [x,y]=center();
    await new Promise(requestAnimationFrame);
    const [nextX,nextY]=center();
    return x===nextX && y===nextY && control.contains(document.elementFromPoint(x,y));
  });
  await orderControl.tap();
  await duties.locator('li').first().waitFor();
  assert.deepEqual(await duties.locator('li').allTextContents(),[
    'Animator — '+response.animator.why,
    'Cloth and Deformation Specialist — '+response['cloth-and-deformation-specialist'].why
  ]);
  const player=phone.locator('iframe.web-player');
  await player.evaluate(el=>el.dataset.playing='same');
  const unsent='Keep my new ending. Let the hood fall.';
  await field.fill(unsent);
  const councils=phone.locator('.lc-crew-options a[href$="/council"]');
  const councilUrl=base+'/revisions/'+revisionId+'/council';
  assert.equal(await councils.getAttribute('href'),councilUrl);
  assert.equal(await councils.getAttribute('target'),'_blank');
  const councilPage=await request(councilUrl);
  assert.equal(councilPage.status,200);
  assert.match(await councilPage.text(),/Council of Judges/u);
  assert.equal(missions.list(project).length,1);
  await phone.getByRole('button',{name:'Ask the named leads'}).tap();
  assert.ok(await dialog.locator('.lc-order').isHidden());
  assert.deepEqual((await dialog.locator('[data-member]:checked').evaluateAll(inputs=>inputs.map(el=>el.dataset.member))).sort(),
    ['producer-coordinator','technical-art-lead']);
  const search=dialog.getByRole('searchbox');
  for (const [query,who] of [['3d sims style','3d-life-simulation-specialist'],['GDD BMAD?','gdd-specialist'],
    ['Earshot','sound-effects-designer'],['QA','qa-playtest-lead'],['Polyhaven','texture-and-materials-artist'],
    ['metal gear solid type','stealth-action-specialist'],['UI/UX / Menus','menu-and-hud-specialist']]) {
    await search.fill(query);
    assert.ok(await dialog.locator('[data-member="'+who+'"]').isVisible(),query);
  }
  for(const title of ['Council of Judges','Improvement Council']){
    await search.fill(title);
    const council=dialog.locator('[data-council]');
    assert.ok(await council.isVisible());
    assert.equal(await council.locator('a').getAttribute('href'),councilUrl);
    assert.ok(await dialog.locator('[data-no-match]').isHidden());
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await dialog.locator('[data-cancel]').tap();
  assert.equal(missions.list(project).length,1);
  assert.equal(await field.inputValue(),unsent);
  await review.tap();
  assert.deepEqual(await dialog.locator('[data-order] li strong').allTextContents(),['Animator','Cloth and Deformation Specialist']);
  assert.equal(await dialog.locator('[data-lead]').inputValue(),'technical-art-lead');
  assert.ok(await dialog.locator('[data-watch-play]').isChecked());
  await dialog.locator('[data-cancel]').tap();
  assert.equal(await field.inputValue(),unsent);
  assert.equal(await send.textContent(),'Post to chat');
  await review.tap();
  await dialog.getByLabel('Move Animator later').tap();
  await dialog.locator('[data-lead]').selectOption('creative-director');
  await dialog.locator('[data-film-cue]').fill('Second bell');
  await dialog.locator('[data-play-cue]').fill('When I turn');
  await dialog.locator('[data-apply]').tap();
  assert.equal(await field.inputValue(),unsent);
  assert.equal(missions.list(project).length,1);
  await send.tap();
  await phone.getByRole('button',{name:'Reuse this crew'}).first().waitFor();
  assert.ok(await duties.evaluate(details=>details.open));
  const next=missions.details(project,missions.list(project).find(row=>row.id!==id).id);
  assert.equal(next.state,'draft');
  assert.equal(next.goal,unsent);
  assert.deepEqual(next.canvasQuestion.recipients,['Creative Director','Cloth and Deformation Specialist','Animator']);
  assert.equal(next.canvasQuestion.source.body,lead.answer);
  assert.equal(next.canvasQuestion.source.postId,lead.id);
  assert.deepEqual(next.canvasQuestion.watchPlay,{film:'Second bell',play:'When I turn'});
  await review.tap();
  await dialog.locator('[data-apply]').tap();
  assert.equal(await field.inputValue(),brief);
  await phone.locator('[data-clear-team]').tap();
  for(const [width,height] of [[320,670],[820,370],[1280,780]]){
    await phone.setViewportSize({width,height});
    await open.tap();
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await startCrew.tap();
    assert.equal(await field.inputValue(),brief);
    assert.equal(await send.textContent(),'Draft request');
  }
  assert.equal(await player.getAttribute('data-playing'),'same');
  missions.saveScope(project,{...policy,mode:'yolo'});
  await send.click();
  await phone.getByRole('status').filter({hasText:/permissions changed|scope changed/iu}).first().waitFor();
  assert.equal(await field.inputValue(),brief);
  assert.equal(missions.list(project).length,2);
  await open.click();
  await startCrew.click();
  assert.equal(await send.textContent(),'Ask lead · Scoped YOLO');
  await send.click();
  await phone.waitForFunction(()=>!document.querySelector('#lc-text').value);
  const question=missions.details(project,missions.list(project).find(row=>row.id!==id&&row.id!==next.id).id);
  assert.equal(question.state,'ready');
  assert.deepEqual(question.canvasQuestion.recipients,['Project Lead']);
  assert.equal(JSON.parse(question.tasks[0].input).specialistWork.suggestCrew,true);
  await field.fill('Leave this thought for later.');
  for(let step=0;step<2;step++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  await phone.locator('[data-result]').filter({hasText:'Crew suggestion ready'}).waitFor();
  assert.equal(await field.inputValue(),'Leave this thought for later.');
  assert.equal(await phone.locator('[data-result] a').getAttribute('href'),base+'/missions/'+question.id);
  const responses=phone.locator('[data-post="handoff-'+lead.id+'"]');
  await responses.locator('[data-option="crew-reply"] summary').click();
  assert.ok(await responses.locator('[data-check-advice]').isVisible());
  await responses.getByRole('button',{name:'Ask the named leads'}).click();
  await dialog.locator('[data-apply]').click();
  assert.equal(await field.inputValue(),'Leave this thought for later.');
  const follow='Give me one test for the loose hood.';
  const cueBox=phone.locator('[data-lead-cues]');
  await cueBox.locator('summary').click();
  const useCues=cueBox.locator('[data-use-cues]');
  assert.ok(await useCues.isChecked());
  await useCues.uncheck();
  assert.ok(await cueBox.locator('[data-triggers]').isHidden());
  await useCues.check();
  await cueBox.getByLabel('Film cue').fill('The first gust');
  await cueBox.getByLabel('Player action').fill('Only on my turn');
  await open.click();
  await dialog.locator('[data-cancel]').click();
  assert.equal(await cueBox.getByLabel('Film cue').inputValue(),'The first gust');
  await open.click();
  await dialog.locator('[data-apply]').click();
  assert.equal(await cueBox.getByLabel('Player action').inputValue(),'Only on my turn');
  for (const [width,height] of [[320,670],[820,370],[1280,780]]) {
    await phone.setViewportSize({width,height});
    assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await cueBox.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  const cueId=await phone.locator('[data-compose] [name=id]').inputValue();
  await field.fill(follow);
  await send.click();
  await phone.waitForFunction(()=>!document.querySelector('#lc-text').value);
  const peers=missions.list(project).find(row=>![id,next.id,question.id].includes(row.id));
  const replies=()=>missions.details(project,peers.id);
  assert.equal(replies().state,'ready');
  assert.equal(replies().canvasQuestion.source.postId,lead.id);
  assert.deepEqual(replies().canvasQuestion.watchPlay,{film:'The first gust',play:'Only on my turn'});
  assert.equal(replies().canvasQuestion.delegate,undefined);
  assert.ok(await cueBox.isHidden());
  assert.equal(await cueBox.locator('[data-lead-play]').inputValue(),'');
  const saved=await (await request(base+'/missions/'+peers.id)).text();
  assert.match(saved,/Separate replies[\s\S]*?Film · The first gust[\s\S]*?Play · Only on my turn/u);
  const ask={askTeam:'yes',id:cueId,replyTo:lead.id,scopeId:missions.scope(project).id,brief:follow,revisionId,source:'web',
    'role-producer-coordinator':'yes','role-technical-art-lead':'yes',watchPlay:'yes',filmCue:'The first gust',playCue:'Only on my turn'};
  assert.equal((await (await request(path,ask)).json()).id,peers.id);
  assert.equal((await request(path,{...ask,playCue:'Even without a turn'})).status,409);
  const invalid={...ask,id:randomUUID()};
  for (const bad of [{replyTo:''},{'role-technical-art-lead':'no'},{'role-animator':'yes'},{teamPlan:'yes'},
    {filmCue:'x'.repeat(73)},{playCue:'a\nb'},{watchPlay:'no'}]) {
    const status=(await request(path,{...invalid,...bad})).status;
    assert.ok([400,409].includes(status),JSON.stringify({bad,status}));
  }
  assert.equal(missions.list(project).length,4);
  assert.equal(replies().tasks.length,2);
  for(const task of replies().tasks){
    assert.equal(JSON.parse(task.input).specialistWork.leadPerspective,true);
    assert.deepEqual(JSON.parse(task.input).specialistWork.leadCues,replies().canvasQuestion.watchPlay);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  assert.notEqual(replies().tasks[0].answer,replies().tasks[1].answer);
  const source=base+'/decisions?reply='+replies().tasks[0].id;
  const otherTab=await page(375);
  await otherTab.goto(origin+source);
  const use=otherTab.getByRole('button',{name:'Add to direction'});
  await use.tap();
  assert.equal(await otherTab.getByLabel('Direction or option').inputValue(),'Film · The first gust\nPlay · Only on my turn');
  assert.equal(await otherTab.getByLabel('Outcome').inputValue(),'');
  assert.ok(await otherTab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(missions.list(project).length,4);
  assert.deepEqual(store.projectDecisions.context(project),[]);
  await otherTab.getByLabel('Decision title').fill('A hood in the wind');
  await otherTab.getByLabel('Outcome').selectOption('accepted');
  await otherTab.getByLabel('Reason for deciding').fill('Wait until the audience can see it.');
  const chosenId=await otherTab.locator('[name=id]').inputValue();
  await otherTab.getByRole('button',{name:'Record decision'}).click();
  await otherTab.waitForURL(origin+base+'/decisions#decision-'+chosenId);
  assert.equal(store.projectDecisions.context(project)[0].direction,'Film · The first gust\nPlay · Only on my turn');
  assert.equal(replies().projectDecisions,undefined);
  await otherTab.close();
  const unrelated=await request(path,{...invalid,replyTo:replies().tasks[0].id});
  assert.equal(unrelated.status,409);
  assert.match(await unrelated.text(),/original crew suggestion/u);
  for(const row of replies().tasks) {
    const labels=row.specialist==='Producer'?['Focus','A','B','Keep fixed','Why','Try this']:['Idea','Why','Try this'];
    if (row.specialist==='Producer') {
      assert.match(row.answer,/Focus · “loose hood”/u);
      assert.match(row.answer,/\(Studio exercise\)$/u);
      assert.doesNotMatch(row.answer,/triggers the change/u);
    }
    assert.deepEqual(row.answer.split('\n').slice(0,2),['Film · The first gust','Play · Only on my turn']);
    assert.deepEqual(row.answer.split('\n').map(line=>line.split(' · ')[0]),['Film','Play',...labels]);
  }
  assert.ok(await responses.locator('[data-option="crew-reply"]').evaluate(el=>el.open));
  assert.equal(await player.getAttribute('data-playing'),'same');
  assert.deepEqual(errors,[]);
});

test('a project can assemble and reuse a crew before the first build without inheriting a brief or approval',
  { skip:!chrome }, async t => {
  const {store,project,other,root,base,origin,request,page}=await fixture(t);
  const {missions}=store;
  const policy={workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']};
  const directory=base+'/team';
  assert.notEqual((await request(directory,undefined,{Cookie:''})).status,200);
  const tab=await page(375);
  const errors=[];
  tab.on('pageerror',err=>errors.push(err.message));
  const at=id=>tab.locator('#team-'+id);
  const order=()=>tab.locator('#team-order li').evaluateAll(rows=>rows.map(row=>row.dataset.chosen));
  const fit=async()=>assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const add=id=>tab.locator('[data-person="'+id+'"] [data-add]');
  await tab.goto(origin+directory+'?q=Blender');
  await at('compose').waitFor();
  assert.equal(await tab.locator('[data-person]').count(),studioLeadership.length+specialistTeams.reduce((n,t)=>n+1+t.specialists.length,0));
  assert.equal(await tab.locator('[data-group]').count(),13);
  assert.equal(await at('lead').locator('option').count(),17);
  assert.equal(await at('send').count(),0);
  assert.ok(await add('npc-writer').isHidden());
  const question='Should a ferry captain answer a call on the second bell?';
  await at('question').fill(question);
  await at('query').fill('NPCs');
  await add('npc-writer').tap();
  await at('query').fill('Creative Director');
  await add('creative-director').tap();
  await tab.locator('[data-person="creative-director"] [data-lead]').tap();
  assert.deepEqual(await order(),['npc-writer','project-lead']);
  await at('query').fill('earshot');
  await add('sound-effects-designer').tap();
  await at('clear').tap();
  await at('jump').tap();
  assert.equal(await at('lead').inputValue(),'creative-director');
  await tab.getByLabel('Move Sound Effects Designer earlier').tap();
  await tab.getByLabel('Remove Project Lead from crew').tap();
  const people=['npc-writer','sound-effects-designer'];
  assert.deepEqual(await order(),people);
  await at('split').check();
  await tab.getByLabel('Film cue').fill('The second bell');
  await tab.getByLabel('Player action').fill('When I turn');
  for(const [width,height] of [[320,700],[844,390],[1024,768],[1350,920],[375,812]]) {
    await tab.setViewportSize({width,height});
    await fit();
  }
  missions.saveScope(project,policy);
  await at('check').tap();
  await at('send').waitFor();
  assert.equal(await at('send').textContent(),'Draft mission');
  missions.saveScope(project,{...policy,mode:'yolo'});
  await at('send').tap();
  await at('check').waitFor();
  assert.equal(missions.list(project).length,0);
  assert.equal(await at('question').inputValue(),question);
  assert.deepEqual(await order(),people);
  await at('check').tap();
  await tab.getByRole('button',{name:'Start crew now'}).waitFor();
  assert.equal(missions.list(project).length,0);
  await at('send').tap();
  await tab.waitForURL(origin+base+'/missions/*');
  const id=tab.url().split('/').at(-1);
  const sent=missions.details(project,id);
  assert.equal(sent.state,'ready');
  assert.deepEqual(sent.canvasQuestion.watchPlay,{film:'The second bell',play:'When I turn'});
  assert.deepEqual(sent.tasks.map(x=>x.specialist),['Creative Director','NPC Writer','Sound Effects Designer']);
  assert.ok(!sent.canvasReference);
  missions.saveScope(project,policy);
  await tab.goto(origin+directory);
  await at('preset').selectOption('recent-0');
  await at('load').tap();
  assert.deepEqual(await order(),people);
  assert.equal(await at('question').inputValue(),'');
  assert.ok(!await at('split').isChecked());
  assert.equal(await tab.getByLabel('Film cue').inputValue(),'');
  assert.equal(await tab.locator('.tr-recent a').getAttribute('href'),base+'/missions/'+id);
  await at('question').fill('Try a different answer.');
  await at('send').tap();
  await tab.waitForURL(origin+base+'/missions/*');
  assert.equal(missions.details(project,tab.url().split('/').at(-1)).state,'draft');
  assert.equal(missions.consultations.directoryHistory(project).crews.length,1);
  assert.deepEqual(missions.consultations.directoryHistory(other).crews,[]);
  assert.deepEqual(errors,[]);
});

test('engine lineups distinguish planning from a study of cited material',
  { skip:!chrome }, async t=>{
  const {store,project,root,origin,base,page}=await fixture(t);
  store.missions.saveScope(project,{workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']});
  const view=await page(375);
  const errors=[];
  view.on('pageerror',error=>errors.push(error.message));
  view.context().on('request',req=>{if(!req.url().startsWith(origin+'/')) errors.push(req.url());});
  const target=origin+base+'/team';
  const at=id=>view.locator('#team-'+id);
  await view.goto(target);
  await at('preset').selectOption({label:'Engine problem'});
  assert.ok(await at('load').isDisabled());
  assert.equal(await at('platform').locator('option').count(),25);
  await at('platform').selectOption('godot-specialist');
  await at('question').fill('The door opens twice. What should I check?');
  await at('load').tap();
  assert.equal(await at('size').innerText(),'6 of 6');
  assert.ok(await view.locator('[data-person="animator"] [data-add]').isDisabled());
  const next=view.waitForEvent('popup');
  await at('study').tap();
  const study=await next;
  await study.waitForURL(target+'/godot-specialist#research');
  await study.locator('#research [name=docs]').waitFor({timeout:3500});
  await study.close();
  assert.deepEqual(store.missions.list(project),[]);
  await at('send').tap();
  await view.waitForURL(origin+base+'/missions/*');
  const job=store.missions.details(project,view.url().split('/').at(-1));
  assert.equal(job.state,'draft');
  assert.deepEqual(job.tasks.map(t=>JSON.parse(t.input).specialistWork.roleId),
    ['engineering-lead','documentation-researcher','forum-researcher','reddit-researcher','open-source-scout',
      'godot-specialist','workarounds-and-fixes-specialist']);
  assert.deepEqual(errors,[]);
});

test('cross-department handoff on a phone keeps its draft, order and open game when a crew returns',
  { skip:!chrome }, async t => {
  const { store, project, root, path, origin, page, build } = await fixture(t, () => ({
    localTextConfigured:true, validateTask() {}, async listAgents() { return []; }
  }));
  const scope = { workspace:root,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan'] };
  await build();
  store.missions.saveScope(project,scope);
  const phone = await page(320);
  const errors = [];
  phone.on('pageerror',e => errors.push(e.message));
  await phone.goto(origin + path);
  const dialog = phone.getByRole('dialog');
  const field = phone.locator('#lc-text');
  const open = phone.locator('[data-address]');
  const send = phone.locator('[data-send]');
  const roster = dialog.getByRole('searchbox');
  const lead = dialog.locator('[data-lead]');
  const apply = dialog.locator('[data-apply]');
  const arranged = dialog.locator('[data-order] li strong');
  const names = ['Fashion and Costume Designer','Cloth and Deformation Specialist','Animator'];
  const draft = 'Can the sailor turn in a long coat?';
  const player = phone.locator('iframe.web-player');
  await player.waitFor();
  await player.evaluate(el=>el.dataset.playing='same');
  await field.fill(draft);
  await reachCanvasControl(open);
  await open.tap();
  for (const name of [names[0], names[2], names[1]]) {
    await roster.fill(name);
    await dialog.getByLabel(name,{ exact:true }).check();
  }
  await dialog.locator('[data-arrange]').tap();
  assert.equal(await lead.inputValue(),'project-lead');
  await lead.selectOption('technical-art-lead');
  await dialog.getByLabel('Give separate film and gameplay advice').check();
  await dialog.getByLabel('Film cue').fill('Second bell');
  await dialog.getByLabel('Player action').fill('Turn whenever I choose');
  await dialog.getByLabel('Move Animator later').tap();
  assert.deepEqual(await arranged.allTextContents(),names);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth),true);
  await apply.tap();
  assert.equal(await field.inputValue(),draft);
  assert.equal(await send.textContent(),'Draft handoff · 4');
  await reachCanvasControl(open);
  await open.tap();
  assert.deepEqual(await arranged.allTextContents(),names);
  await dialog.locator('[data-roster]').tap();
  await dialog.getByText('Clear',{exact:true}).tap();
  await dialog.locator('[data-cancel]').tap();
  assert.equal(await send.textContent(),'Draft handoff · 4');
  await send.tap();
  const reuse = phone.locator('[data-reuse-crew]').first();
  await reuse.waitFor();
  const [record] = store.missions.list(project);
  const mission = store.missions.details(project,record.id);
  assert.deepEqual(mission.canvasQuestion.recipients,['Technical Art Lead',...names]);
  assert.equal(mission.state,'draft');
  assert.equal(await field.inputValue(),'');
  await field.fill('How about climbing onto the boat?');
  await reachCanvasControl(reuse);
  await reuse.tap();
  assert.equal(await lead.inputValue(),'technical-art-lead');
  assert.ok(await dialog.locator('[data-watch-play]').isChecked());
  assert.deepEqual(mission.canvasQuestion.watchPlay, { film:'Second bell',play:'Turn whenever I choose' });
  assert.equal(await dialog.getByLabel('Film cue').inputValue(),'');
  assert.equal(await dialog.getByLabel('Player action').inputValue(),'');
  assert.deepEqual(await arranged.allTextContents(),names);
  await dialog.getByLabel('Move Animator earlier').press('Enter');
  await lead.selectOption('creative-director');
  await apply.tap();
  assert.equal(await field.inputValue(),'How about climbing onto the boat?');
  assert.equal(store.missions.list(project).length,1);
  assert.equal(await player.getAttribute('data-playing'),'same');
  assert.equal(await phone.locator('[data-recipients] p').textContent(),[ 'Creative Director',names[0],names[2],names[1] ].join(' → ') +
    '\nFilm · At the film cue\nPlay · When the player acts');
  await phone.locator('[data-clear-team]').tap();
  assert.equal(await send.textContent(),'Post to chat');
  assert.deepEqual(errors,[]);
});

test('mobile group chat selects every lead or individual roles and continues a live answer without restarting play',
  { skip: !chrome }, async t => {
  const { store, project, origin, path, page, root, runner, build } = await fixture(t, studio =>
    createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: studio.ollamaJobs, backend: {
        provider: 'ollama', model: 'canvas-fiction:fixture', async installedDigest() { return 'a'.repeat(64); },
        async complete() { return { complete: true, message: { role: 'assistant', content: 'Shelter the sails behind the tower.' } }; }
      } }) }));
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id, ...leadReviewTeam.map(role => role.id)], actions: ['plan'] };
  const revisionId = await build();
  store.missions.saveScope(project, scope);
  const phone = await page(390);
  const desktop = await page(1250);
  const errors = [];
  phone.on('pageerror', error => errors.push(error.message));
  try {
    await phone.goto(origin + path);
    const text = phone.locator('#lc-text');
    const team = phone.locator('[data-address]');
    const selected = phone.locator('[data-selected]');
    const picker = phone.getByRole('dialog');
    const send = phone.locator('[data-send]');
    const draft = 'How do we keep the flags readable in a gale?';
    await text.fill(draft);
    await team.scrollIntoViewIfNeeded();
    await team.tap();
    await picker.getByText('All leads').tap();
    assert.equal(await picker.locator('[data-member]:checked').count(), studioLeadership.length + specialistTeams.length);
    assert.equal(await picker.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await picker.getByText('Studio leaders').tap();
    assert.equal(await picker.locator('[data-member]:checked').count(), studioLeadership.length);
    await picker.getByLabel(/compare replies/u).check();
    await picker.getByText('Use team').tap();
    assert.match(await selected.textContent(), /Studio leaders · Compare replies/u);
    assert.equal(await phone.locator('[data-recipients] p').textContent(), 'Main studio agent, Project Lead, Producer, Creative Director');
    await team.tap();
    await picker.getByText('Clear', { exact: true }).tap();
    await picker.getByText('Cancel').tap();
    assert.match(await selected.textContent(), /Studio leaders · Compare replies/u);
    await send.tap();
    await phone.getByText('Review mission ↗').waitFor();
    const [item] = store.missions.list(project);
    const first = store.missions.details(project, item.id);
    assert.equal(first.state, 'draft');
    assert.equal(first.canvasQuestion.teamPlan, true);
    assert.equal(first.tasks.length, 5);
    assert.equal(first.canvasReference.revisionId, revisionId);
    assert.equal(await send.textContent(), 'Post to chat');
    assert.equal(await worker.tick(), false);
    await text.fill(draft + ' Again.');
    await team.tap();
    await picker.getByRole('searchbox').fill('wind');
    await picker.getByLabel('Wind Systems Specialist').check();
    await picker.getByText('Use team').tap();
    store.missions.saveScope(project, { ...scope, mode: 'yolo' });
    await send.tap();
    await phone.locator('[data-result]').getByText(/Permissions changed/u).waitFor();
    assert.equal(await text.inputValue(), draft + ' Again.');
    assert.match(await selected.textContent(), /Wind Systems Specialist/u);
    assert.equal(store.missions.list(project).length, 1);
    await team.tap();
    await picker.getByText(/Permissions changed.*Scoped YOLO/u).waitFor();
    await picker.getByText('Cancel').tap();
    assert.match(await send.textContent(), /Draft question/u);
    await team.tap();
    await picker.getByText('Use team').tap();
    assert.match(await send.textContent(), /Scoped YOLO/u);
    assert.equal(await text.inputValue(), draft + ' Again.');
    assert.equal(store.missions.list(project).length, 1);
    await desktop.goto(origin + path);
    const player = desktop.frameLocator('iframe');
    await startDesktopSignal(desktop, player);
    await desktop.locator('#lc-text').fill('Which flags need shelter?');
    await desktop.locator('[data-address]').click();
    await desktop.getByRole('searchbox').fill('wind');
    await desktop.getByLabel('Wind Systems Specialist').check();
    await desktop.getByText('Use team').click();
    await desktop.getByText('Ask 1 · Scoped YOLO').click();
    await desktop.getByText('Team queued', { exact: false }).waitFor();
    for (let i = 0; i < 4 && await worker.tick(); i++) await runner.stop();
    await desktop.getByText('Reply', { exact: true }).click();
    await desktop.locator('#lc-text').fill('Where should I put the tower?');
    await desktop.getByText('Ask 1 · Scoped YOLO').click();
    await desktop.getByText(/In reply to Wind Systems Specialist/u).waitFor();
    const [follow, prior] = store.missions.list(project);
    const source = store.missions.details(project, follow.id).canvasQuestion.source;
    assert.equal(source.missionId, prior.id);
    assert.equal(source.previousQuestion, 'Which flags need shelter?');
    assert.equal(source.body, 'Shelter the sails behind the tower.');
    assert.equal(await player.locator('output').textContent(), '1');
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
  } finally { await worker.stop(); await runner.stop(); }
});

test('Check advice keeps the original handoff and version, holds approval and preserves the mobile draft',
  { skip: !chrome }, async t => {
  const recommendation = 'Use a steady glow. Count the flashes to check it.';
  const correction = 'A steady light has no flashes to count. Check visibility with sound muted.';
  const turns = [];
  const { store, project, origin, base, path, page, root, runner, build, request } = await fixture(t, studio =>
    createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: studio.ollamaJobs, backend: {
        provider: 'ollama', model: 'advice:fixture', async installedDigest() { return 'c'.repeat(64); },
        async complete({ messages }) {
          turns.push({ system: messages[0].content, packet: JSON.parse(messages[1].content) });
          return { complete: true, message: { role: 'assistant', content: turns.length === 1 ? recommendation : JSON.stringify({
            designEffect: 'Continuous light.', testRequirement: 'Brightness changes.',
            verdict: 'conflict', reason: correction, passCondition: 'Look for a continuous glow.'
          }) } };
        }
      } }) }));
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const scope = { workspace: root, mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const drain = async () => { for (let i = 0; i < 5 && await worker.tick(); i++) await runner.stop(); };
  try {
    const first = await build();
    const brief = 'Which light pattern works in fog, and how would we check it?';
    const original = await request(path, { scopeId: store.missions.saveScope(project, scope), askTeam: 'yes',
      id: randomUUID(), revisionId: first, source: 'web', brief, 'role-qa-playtest-lead': 'yes' });
    const { id } = await original.json();
    await drain();
    const [answer] = store.missions.details(project, id).tasks;
    const second = await build();
    const phone = await page(390);
    await phone.goto(origin + path);
    const player = phone.frameLocator('iframe');
    await player.getByText('Signal').tap();
    await player.locator('output', { hasText: /^1$/u }).waitFor();
    const draft = 'A different note for revision two.';
    await phone.locator('#lc-text').fill(draft);
    const button = phone.getByRole('button', { name: 'Check advice', exact: true });
    await button.tap();
    const dialog = phone.getByRole('dialog');
    assert.equal(await dialog.getByLabel('Recommendation').inputValue(), '1');
    assert.equal(await dialog.getByLabel('Proposed test').inputValue(), '2');
    const question = dialog.getByLabel('Question for the reviewer');
    assert.equal(await question.inputValue(), adviceQuestion);
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    const edit = 'Is counting flashes consistent with this recommendation?';
    await question.fill(edit);
    await dialog.getByText('Try it here').tap();
    await phone.locator('[data-try-game]').tap();
    assert.equal(await player.locator('output').textContent(), '1');
    assert.equal(await phone.locator('#lc-text').inputValue(), draft);
    await phone.locator('[data-end-trial]').tap();
    await button.tap();
    assert.equal(await question.inputValue(), edit);
    const scopeId = store.missions.saveScope(project, { ...scope, mode: 'mission' });
    await dialog.getByText('Check · Scoped YOLO').tap();
    await dialog.getByText(/Reopen the Canvas question/u).waitFor();
    assert.equal(store.missions.list(project).length, 1);
    await dialog.getByText('Cancel').tap();
    await phone.locator('[data-check-advice][data-mode="mission"]').tap();
    assert.equal(await question.inputValue(), edit);
    const requestId = await dialog.locator('input[name="requestId"]').inputValue();
    await dialog.getByText('Draft check').tap();
    await phone.getByText('Review mission ↗').waitFor();
    const [item] = store.missions.list(project);
    const check = store.missions.details(project, item.id);
    assert.equal(check.state, 'draft');
    assert.equal(check.canvasReference.revisionId, first);
    assert.equal(check.canvasQuestion.source.postId, answer.id);
    assert.deepEqual(check.canvasQuestion.recipients, ['Independent Evidence Reviewer']);
    assert.equal(await worker.tick(), false);
    const retry = await request(base + '/conversation/question/handoff/' + answer.id,
      { requestId, scopeId, question: edit, 'role-independent-evidence-reviewer': 'yes', checkAdvice: 'yes', designChoice: '1', testChoice: '2' });
    assert.equal((await retry.json()).id, item.id);
    const changed = await request(base + '/conversation/question/handoff/' + answer.id,
      { requestId, scopeId, question: edit, 'role-independent-evidence-reviewer': 'yes', checkAdvice: 'yes', designChoice: '2', testChoice: '1' });
    assert.equal(changed.status, 409);
    await button.tap();
    assert.equal(await dialog.getByLabel('Proposed test').inputValue(), '2');
    assert.equal(await question.inputValue(), adviceQuestion);
    await dialog.getByText('Cancel').tap();
    await request(base + '/missions/' + item.id + '/authorize', { mode: 'mission', reviewed: check.reviewKey });
    await drain();
    await phone.getByText(correction, { exact: false }).waitFor();
    assert.equal(await button.count(), 1);
    assert.equal(turns.length, 2);
    assert.match(turns[1].system, /You are GameBrain’s Independent Evidence Reviewer/u);
    assert.equal(turns[1].packet.sourcePost.recommendation + ' ' + turns[1].packet.sourcePost.test, recommendation);
    assert.equal(turns[1].packet.sourcePost.precedingQuestion, brief);
    assert.equal(turns[1].packet.canvasReference.revisionId, first);
    assert.equal(turns[1].packet.missionGoal, edit);
    assert.equal(await phone.locator('#lc-text').inputValue(), draft);
    assert.equal(await phone.locator('.lc').getAttribute('data-revision'), second);
    assert.equal(await player.locator('output').textContent(), '1');
  } finally { await worker.stop(); await runner.stop(); }
});

test('try a suggestion on video replays the current beat both ways without using the chat mark',
  {skip:!chrome||!ffmpeg},async t=>{
  const {project,store,request,path,page,origin,root,reviewMedia,runner}=await fixture(t,studio=>
    createProductionRunner({openBot:{async listAgents(){return [];}},
      localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
        provider:'ollama',model:'rehearsal:fixture',async installedDigest(){return 'e'.repeat(64);},
        async complete(){return {complete:true,message:{role:'assistant',content:'Show the exit light. Compare in silence.'}};}
      }})}));
  const worker=createMissionWorker({missions:store.missions,runner,interval:0});
  try {
    await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i',
      'testsrc2=size=320x180:rate=24:duration=5','-an','-c:v','libx264','-pix_fmt','yuv420p',join(root,'beat.mp4')]);
    const revisionId=await reviewMedia.attach('beat.mp4',m=>store.addRevision(project,{...version,destination:'watch'},null,m));
    const scopeId=store.missions.saveScope(project,{workspace:root,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
    await request(path,{scopeId,id:randomUUID(),askTeam:'yes',brief:'How should the exit read?',
      'role-editor':'yes',revisionId,source:'preview'});
    for(let i=0;i<4&&await worker.tick();i++)await runner.stop();
    const phone=await page(375);
    await phone.goto(origin+path);
    const video=phone.locator('video'),panel=phone.locator('.lc-try');
    const seek=async time=>{
      await video.evaluate((v,time)=>{v.pause();v.currentTime=time;},time);
      await phone.waitForFunction(()=>!document.querySelector('video').seeking);
    };
    await phone.waitForFunction(()=>document.querySelector('video')?.readyState>0);
    await seek(.5);
    await phone.locator('[data-mark]').tap();
    await seek(2.5);
    await phone.locator('[data-check-advice]').tap();
    await phone.locator('[data-try-advice]').tap();
    assert.equal(await panel.locator('output').textContent(),'2.500 s');
    await seek(3);
    await panel.locator('[data-hold]').tap();
    await panel.getByText('Replay muted').tap();
    await phone.waitForFunction(()=>{const v=document.querySelector('video');return v.muted&&!v.paused&&v.currentTime>=2;});
    await phone.waitForFunction(()=>{const v=document.querySelector('video');return v.paused&&!v.muted&&v.currentTime>=4&&v.currentTime<4.8;});
    await panel.getByText('Replay with sound').tap();
    await phone.waitForFunction(()=>{const v=document.querySelector('video');return !v.muted&&!v.paused&&v.currentTime>=2;});
    await panel.locator('[name=observed]').fill('I lost the exit.');
    await panel.getByText('Prepare reply').tap();
    assert.match(await panel.locator('[role=status]').innerText(),/marked time/);
    assert.equal(await panel.locator('output').textContent(),'3.000 s');
    assert.equal(await phone.locator('[data-compose] [name=positionMs]').inputValue(),'500');
    await phone.locator('[data-mark]').tap();
    await panel.getByText('Replay muted').tap();
    await panel.getByText('Prepare reply').tap();
    await phone.waitForFunction(()=>{const v=document.querySelector('video');return v.paused&&!v.muted;});
    assert.match(await phone.locator('#lc-text').inputValue(),/lost the exit/);
    assert.equal(store.missions.list(project).length,1);
    assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth),375);
  } finally {await worker.stop();await runner.stop();}
});

test('time notes reopen the exact preview frame or captured gameplay clip, including at zero',
  { skip: !chrome || !ffmpeg }, async t => {
  const { project, store, request, path, page, origin, root, reviewMedia, libraryFiles } = await fixture(t);
  await promisify(execFile)(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'testsrc2=size=320x180:rate=24:duration=3', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'cut.mp4')]);
  const take = await reviewMedia.attach('cut.mp4', m => store.addRevision(project, { ...version, destination: 'watch' }, null, m));
  const native = store.addRevision(project, { ...version, label: 'Console capture', destination: 'download', url: 'https://example.test/private' });
  const { versionId } = await libraryFiles.attach('cut.mp4', data => store.library.saveGameplayFootage(project, native, data,
    { inputSha256: data.sha256, durationSeconds: 3 }));
  const wrong = { id: randomUUID(), brief: 'Do not save', revisionId: take, source: 'clip', clipId: versionId };
  assert.equal((await request(path, wrong)).status, 409);
  const badFinding = { id: randomUUID(), clipId: versionId, title: 'Cue', expected: 'One', observed: 'Two' };
  assert.throws(() => store.workbench.add(project, take, badFinding, null), /Choose a saved source/u);
  assert.throws(() => store.workbench.add(project, native, { ...badFinding, frameMs: '3001' }, {}), /Choose a time/u);
  assert.equal((await request(path, { ...wrong, revisionId: native, positionMs: '3001' })).status, 400);
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  const phone = await page(390);
  for (const [id, ms] of [[take, 1250], [native, 0]]) {
    await phone.goto(origin + path + '?revision=' + id);
    await phone.waitForFunction(() => document.querySelector('video')?.readyState > 0);
    await phone.locator('video').evaluate((video, time) => { video.currentTime = time; }, ms / 1000);
    await phone.waitForFunction(() => !document.querySelector('video').seeking);
    await phone.getByText('Mark time').tap();
    await phone.locator('#lc-text').fill('Tighten the pause before the signal ' + ms);
    await phone.getByText('Post to chat').tap();
    await phone.getByText('Posted to the project conversation.').waitFor();
    const note = store.conversation(project).recent.find(row => row.note_revision === id);
    assert.equal(note.note_ms, ms);
    assert.equal(store.canvasNote(project, note.id).clip_id, id === native ? versionId : null);
    await phone.locator('a.lc-reference[href$="' + note.id + '"]').tap();
    await phone.waitForFunction(time => {
      const video = document.querySelector('video');
      return video && video.readyState > 0 && !video.seeking && Math.abs(time - video.currentTime) < .01;
    }, ms / 1000);
    assert.equal(await phone.locator('.lc').getAttribute('data-revision'), id);
    await phone.getByText('Mark time').tap();
    await phone.locator('#lc-text').fill('Where should the tide turn?');
    await phone.locator('[data-address]').tap();
    await phone.getByRole('searchbox').fill('water simulation');
    await phone.getByLabel('Water Simulation Specialist').check();
    await phone.getByText('Use team').tap();
    await phone.locator('[data-send]').tap();
    await phone.getByText('Review mission ↗').waitFor();
    const [mission] = store.missions.list(project);
    const ref = store.missions.details(project, mission.id).canvasReference;
    assert.equal(ref.revisionId, id);
    assert.deepEqual(ref.view, { source: id === native ? 'clip' : 'preview', clipId: id === native ? versionId : null, ms });
    await phone.locator('a.lc-reference[href$="' + mission.id + '"]').tap();
    await phone.waitForFunction(time => {
      const video = document.querySelector('video');
      return video?.readyState && !video.seeking && Math.abs(time - video.currentTime) < .01;
    }, ms / 1000);
    assert.equal(await phone.locator('.lc').getAttribute('data-revision'), id);
    if (id === native) assert.ok((await phone.locator('video').getAttribute('src')).includes(versionId));
    {
      await phone.locator('.lc-finding summary').tap();
      await phone.getByText('Capture current video frame').tap();
      await phone.getByText('Screenshot attached to the draft finding.').waitFor();
      await phone.getByLabel('Finding title').fill('Slow cut');
      await phone.getByLabel('What happened and how to reproduce it').fill('Look at this frame.');
      await phone.getByLabel('Expected result').fill('Faster transition.');
      await phone.getByText('Save to Workbench').tap();
      await phone.getByText('Open finding ↗').waitFor();
      const finding = store.workbench.finding(project, store.workbench.list(project, id, 1).rows[0].id);
      assert.equal(finding.frame_ms, ms);
      assert.equal(finding.clip_id, id === native ? versionId : null);
      assert.ok(finding.image);
      await phone.goto(origin + path.replace(/canvas$/u, 'workbench/') + finding.id);
      await phone.getByText('Reopen footage on Canvas').tap();
      await phone.waitForFunction(time => {
        const v = document.querySelector('video');
        return v?.readyState && !v.seeking && Math.abs(time - v.currentTime) < .01;
      }, ms / 1000);
      if (id === native) assert.ok((await phone.locator('video').getAttribute('src')).includes(versionId));
    }
  }
});

test('Studio opens independent workflow tasks and can put the crew into a discussion without sending a draft',
  {skip:!chrome},async t=>{
  const {origin,base,page}=await fixture(t);
  const tab=await page(375);
  let posts=0;
  tab.on('request',req=>{if(req.method()==='POST')posts++;});
  const at=id=>tab.locator('#team-'+id);
  await tab.goto(origin+base+'/team?q=voxel#workflow-voxel');
  await at('job-body').waitFor();
  await at('question').fill('Keep this question and the order separate.');
  await at('split').check();
  await at('cues').locator('[name="filmCue"]').fill('At the bridge');
  await at('cues').locator('[name="playCue"]').fill('After I turn around');
  assert.equal(await at('job-list').inputValue(),'voxel');
  await at('job-use').click();
  assert.equal(await at('lead').inputValue(),'environment-simulation-lead');
  assert.equal(await at('order').locator('li').count(),4);
  assert.equal(await at('question').inputValue(),'Keep this question and the order separate.');
  assert.equal(await at('cues').locator('[name="filmCue"]').inputValue(),'At the bridge');
  assert.equal(await at('cues').locator('[name="playCue"]').inputValue(),'After I turn around');
  const [work]=await Promise.all([tab.context().waitForEvent('page'),at('job-open').click()]);
  await work.waitForLoadState('domcontentloaded');
  assert.equal(work.url(),origin+base+'/workspace?job=voxel');
  // The workspace requests its roster after DOMContentLoaded.
  const workflow=work.locator('[data-ws-title]');
  await workflow.waitFor();
  assert.equal(await workflow.innerText(),'Make an editable voxel world');
  await work.close();
  assert.equal(await at('question').inputValue(),'Keep this question and the order separate.');
  assert.equal(posts,0);
  await tab.close();
});

test('Team downloads a project-free planner, previews a lineup and keeps the current brief, cues and permission',
  {skip:!chrome},async t=>{
  const {store,project,root,origin,base,request,page}=await fixture(t);
  const {missions}=store;
  const route='/studio/crew-planner.html';
  assert.notEqual((await request(route,undefined,{Cookie:''})).status,200);
  const download=await request(route);
  assert.equal(download.status,200);
  assert.match(download.headers.get('content-disposition'),/attachment; filename="GameBrain-Crew-planner.html"/u);
  const html=await download.text();
  assert.ok(!html.includes(project) && !html.includes(store.project(project).title));
  const tab=await page(375);
  const errors=[];
  tab.on('pageerror',error=>errors.push(error.message));
  let posts=0;
  tab.on('request',req=>{if(req.method()==='POST')posts++;});
  const at=id=>tab.locator('#team-'+id);
  const order=()=>at('order').locator('li').evaluateAll(nodes=>nodes.map(li=>li.dataset.chosen));
  const brief='The courier hears the bell. Does it belong to the same boat?';
  const crew={type:'GameBrain crew',version:1,lead:'creative-director',members:['npc-writer','sound-effects-designer','editor']};
  const exportFromPlanner=async()=>{
    const file=join(root,'Planner.html');
    await tab.goto(origin+base+'/team');
    const [planner]=await Promise.all([tab.waitForEvent('download'),
      tab.getByRole('link',{name:/Download offline planner/u}).tap()]);
    await planner.saveAs(file);
    assert.ok((await readFile(file,'utf8'))===html);
    const offline=await tab.context().browser().newPage({offline:true,hasTouch:true,viewport:{width:375,height:812}});
    offline.setDefaultTimeout(5500);
    offline.on('pageerror',error=>errors.push(error.message));
    try {
      await offline.goto((await import('node:url')).pathToFileURL(file).href);
      await offline.locator('#team-compose').waitFor();
      await offline.locator('#team-lead').selectOption(crew.lead);
      for (const role of crew.members) {
        const person=offline.locator('[data-person="'+role+'"]');
        const label=findSpecialist(role).name;
        await offline.locator('#team-query').fill(label);
        await person.getByText(label,{exact:true}).first().waitFor();
        await person.locator('[data-add]').tap();
      }
      await offline.locator('#team-files summary').tap();
      await offline.locator('#team-save-jump').tap();
      const [saved]=await Promise.all([offline.waitForEvent('download'),offline.locator('#team-file-save').tap()]);
      const bytes=await readFile(await saved.path());
      assert.deepEqual(JSON.parse(bytes),crew);
      return bytes;
    } finally {await offline.context().close();}
  };
  const fromPlanner=await exportFromPlanner();
  const upload=buffer=>at('file-open').setInputFiles({name:'roster.json',mimeType:'application/json',buffer});
  const policy={workspace:root,agentIds:[specialistConsultant.id],actions:['plan']};
  for (const mode of ['mission','yolo']) {
    const scope=missions.saveScope(project,{...policy,mode});
    const count=missions.list(project).length;
    await tab.goto(origin+base+'/team?q=Blender');
    await at('compose').waitFor();
    assert.equal(await tab.getByRole('link',{name:/Download offline planner/u}).getAttribute('href'),route);
    await at('preset').selectOption({label:'Short film'});
    await at('load').tap();
    const before=await order();
    assert.match(await at('sample').innerText(),/single shot/u);
    await at('example-add').tap();
    assert.equal(await at('question').inputValue(),await at('sample').textContent());
    assert.ok(await at('example-add').isHidden());
    assert.equal(missions.list(project).length,count);
    await at('question').fill(brief);
    await at('split').check();
    await tab.getByLabel('Film cue').fill('On the foghorn');
    await tab.getByLabel('Player action').fill('When I wave');
    await at('files').locator('summary').tap();
    const submitted=posts;
    await at('compare').locator('> summary').tap();
    await at('problem').selectOption('film-director+screenwriter');
    assert.match(await at('compare').locator('.tr-task').first().innerText(),/sightline/u);
    await at('problem').selectOption('audience-experience-judge+production-evidence-judge');
    assert.equal(await at('compare').getByRole('button').count(),0);
    assert.deepEqual(await order(),before);
    assert.equal(await at('query').inputValue(),'Blender');
    assert.equal(await at('question').inputValue(),brief);
    assert.equal(posts,submitted);
    await at('compare').locator('> summary').tap();
    await upload(Buffer.from(JSON.stringify({...crew,brief})));
    await at('file-message').getByText(/unchanged/u).waitFor();
    assert.deepEqual(await order(),before);
    await upload(fromPlanner);
    await at('file-use').waitFor();
    assert.deepEqual(await order(),before);
    assert.match(await at('file-message').textContent(),/Creative Director/u);
    assert.deepEqual(await at('file-preview').locator('li').allTextContents(),['NPC Writer','Sound Effects Designer','Editor']);
    await at('file-use').tap();
    assert.deepEqual(await order(),crew.members);
    assert.ok(await at('example').isHidden());
    assert.equal(await at('lead').inputValue(),crew.lead);
    assert.equal(await at('question').inputValue(),brief);
    assert.equal(await at('query').inputValue(),'Blender');
    assert.equal(await tab.getByLabel('Film cue').inputValue(),'On the foghorn');
    assert.equal(await tab.getByLabel('Player action').inputValue(),'When I wave');
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const pending=tab.waitForEvent('download');
    await at('file-save').tap();
    const local=await pending;
    const data=await readFile(await local.path(),'utf8');
    assert.deepEqual(JSON.parse(data),crew);
    for (const value of [project,scope,brief,'foghorn','wave']) assert.ok(!data.includes(value));
    assert.ok((await request(route).then(r=>r.text()))===html);
    assert.equal(missions.list(project).length,count);
    assert.equal(posts,submitted);
    assert.equal(await at('send').textContent(),mode==='mission'?'Draft mission':'Start crew now');
    await at('send').tap();
    await tab.waitForURL(origin+base+'/missions/*');
    const result=missions.details(project,tab.url().split('/').at(-1));
    assert.equal(result.state,mode==='mission'?'draft':'ready');
    assert.equal(result.goal,brief);
    assert.equal(result.canvasQuestion.source.body,'Watch for a signal.');
    assert.deepEqual(result.canvasQuestion.watchPlay,{film:'On the foghorn',play:'When I wave'});
    assert.deepEqual(result.tasks.map(task=>task.specialist),['Creative Director','NPC Writer','Sound Effects Designer','Editor']);
    assert.equal(posts,submitted+1);
  }
  assert.deepEqual(errors,[]);
});

test('a local crew repairs an incomplete pair privately before the next specialist can use it',async t=>{
  const turns=[];
  const draft={
    'storyboard-artist':'Frame the listener beside the radio.',
    'sound-effects-designer':'Choose a distinct response for the listener.'
  };
  const assignment={...draft,'sound-effects-designer':'Start a chime at 3 seconds.'};
  const broken='Do not forward this cut-off phrase.'.padEnd(320,'Z');
  const pair={filmDirection:'Show the dial against the empty cabin.',playerResponse:'Reveal a coat hanging behind the cabin door.'};
  const responses=[assignment,draft,
    {response:'keep',...pair,playerResponse:broken,reason:'A bright dial might distract from the coat.',next:'Keep the coat movement distinct from the static.'},
    pair,
    {response:'change',filmDirection:'Let the last syllable fall into dry static.',playerResponse:'Let the coat buckle hit the wooden door.',
      reason:'Loud static could hide the metallic tap.',next:'control'}];
  const {store,project,root,path,request,runner}=await fixture(t,studio=>createProductionRunner({
    openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
      provider:'ollama',model:'cue:repair',async installedDigest(){return 'c'.repeat(64);},
      async complete({messages,format}){
        const packet=JSON.parse(messages[1].content);
        turns.push({packet,format,messages});
        return {complete:true,message:{role:'assistant',content:JSON.stringify(responses[turns.length-1])}};
      }
    }})
  }));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  const scopeId=missions.saveScope(project,{workspace:root,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const fields={scopeId,id:randomUUID(),brief:'What can the listener discover when the radio goes quiet?',
    handoffLead:'creative-director',askTeam:'yes','role-storyboard-artist':'yes','role-sound-effects-designer':'yes',
    watchPlay:'yes',filmCue:'As the radio falls silent',playCue:'Only when I turn'};
  const saved=await request(path,fields);
  assert.equal(saved.status,201);
  const {id}=await saved.json();
  for(let turn=0;turn<6;turn++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  const {tasks}=missions.details(project,id);
  assert.equal(tasks.length,3);
  for (const task of tasks) assert.equal(task.run_state,'completed',task.last_error??task.answer);
  assert.equal(turns.length,5);
  assert.equal(turns[0].packet.crew[1].id,'sound-effects-designer');
  assert.doesNotMatch(turns[0].packet.crew[1].craft,/duration and onset/u);
  assert.deepEqual(turns[0].packet,turns[1].packet);
  assert.match(turns[1].messages[0].content,/only the timing/u);
  assert.deepEqual(turns[2].packet,turns[3].packet);
  assert.deepEqual(turns[3].format.required,['filmDirection','playerResponse']);
  assert.equal(turns[4].packet.delegatedTask.previous.text,tasks[1].answer);
  assert.equal(turns[4].packet.delegatedTask.assignment,draft['sound-effects-designer']);
  assert.ok(!JSON.stringify(turns).includes('Do not forward'));
  assert.ok(!JSON.stringify(tasks).includes('3 seconds'));
  assert.ok(tasks[1].answer.includes('Film · '+fields.filmCue+' — '+pair.filmDirection));
  assert.ok(tasks[1].answer.includes('Play · '+fields.playCue+' — '+pair.playerResponse));
});

async function rehearseClarification(t,{paired=true}={}) {
  const packets=[];
  const crew=['storyboard-artist','gameplay-designer'];
  const revised='The receiver stays on. Look behind me. What should a player who keeps looking ahead miss?';
  const f=await fixture(t,studio=>createProductionRunner({
    openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend:{
      provider:'ollama',model:'crew:clarify',async installedDigest(){return 'f'.repeat(64);},
      async complete({messages}){
        const packet=JSON.parse(messages[1].content);
        const change=packet.missionGoal===revised;
        const image=change?'Put a second coat behind the listening chair.':'Put the switch beside the dial.';
        const response=change?'A shadow moves on the wall behind the chair.':'Turn on the radio to hear the voice.';
        const lead={[crew[0]]:image,[crew[1]]:change?'Decide how the shadow reacts.':'Describe the switch.'};
        const first=packet.delegatedTask?.assignment===image;
        const choice=first?image:response;
        packets.push({packet,system:messages[0].content});
        const body=packet.crew?lead:{response:'change',reason:first?'A bright dial might draw attention.':'The voice could disclose the surprise.',
          ...(paired?{filmDirection:first?'Show the dial against the empty cabin.':'A thin whistle follows the voice.',playerResponse:choice}:{proposal:choice}),
          next:first?'Choose a signal the listener can discover.':paired?'control':'Try a second run without touching the switch.'};
        return {complete:true,message:{role:'assistant',content:JSON.stringify(body)}};
      }
    }})
  }));
  const {store,project,root,base,path,runner,request}=f;
  const { missions }=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const scope=mode=>missions.saveScope(project,{workspace:root,mode,agentIds:[specialistConsultant.id],actions:['plan']});
  const open=id=>missions.details(project,id);
  const run=async id=>{
    for(let i=0;i<6;i++){
      if(!await worker.tick()) break;
      await runner.stop();
    }
    const result=open(id);
    for(const task of result.tasks) assert.equal(task.run_state,'completed',task.last_error??task.answer);
    return result;
  };
  const scopeId=scope('yolo');
  const fields={scopeId,id:randomUUID(),brief:'What happens if I turn near the radio? <outside>',
    handoffLead:'creative-director',askTeam:'yes','role-storyboard-artist':'yes','role-gameplay-designer':'yes',
    ...(paired&&{revisionId:await f.build(),source:'web',watchPlay:'yes',filmCue:'As the radio falls silent',playCue:'When I turn'})};
  const start=await request(path,fields);
  assert.equal(start.status,201);
  const {id}=await start.json();
  const link=base+'/missions/'+id;
  const target=link+'/clarify/'+open(id).tasks[2].id;
  assert.equal((await request(target)).status,409);
  const original=await run(id);
  const post=original.tasks[2];
  const form=async()=>{
    const response=await request(target);
    assert.equal(response.status,200);
    const body=await response.text();
    const hidden=name=>body.match(new RegExp('name="'+name+'" value="([^"]+)"','u'))[1];
    return {requestId:hidden('requestId'),stamp:hidden('stamp'),scopeId:hidden('scopeId'),question:revised};
  };
  return {...f,revised,link,target,post,worker,scope,open,run,packets,original,form};
}

test('clarify with this crew protects the chosen post, cues, scope and exact earlier revision',async t=>{
  const {project,other,request,build,base,link,target,open,run,scope,packets,original,post,form,store,worker,revised}=await rehearseClarification(t);
  const fields=await form();
  const later=await build();
  assert.equal((await request(target,undefined,{Cookie:''})).headers.get('location'),'/studio/sign-in');
  assert.equal((await request(target,fields,{Cookie:''})).status,401);
  assert.equal((await request(target.replace(project,other))).status,404);
  assert.equal((await request(target.replace(project,other),fields)).status,404);
  assert.equal((await request(link+'/clarify/'+original.tasks[1].id,fields)).status,409);
  for(const invalid of [{question:original.goal},{question:original.goal.replace(' ','    ')},{question:' '},
      {question:'k'.repeat(1601)},{filmCue:'New cue'},{handoffLead:'main-studio-agent'},
      {teamPlan:'yes'},{'role-editor':'yes'},{postId:post.id},{revisionId:later}]){
    assert.equal((await request(target,{...fields,...invalid})).status,400,JSON.stringify(Object.keys(invalid)));
  }
  assert.equal((await request(target,{...fields,stamp:'0'.repeat(64)})).status,409);
  scope('mission');
  assert.equal((await request(target,fields)).status,409);
  assert.equal(store.missions.list(project).length,1);
  const ready=await form();
  const reply=await request(target,ready);
  assert.equal(reply.status,303);
  const url=reply.headers.get('location');
  assert.ok(url.startsWith(base+'/missions/'));
  assert.equal((await request(target,ready)).headers.get('location'),url);
  assert.equal((await request(target,{...ready,question:'Another direction.'})).status,409);
  const id=url.split('/').at(-1);
  const draft=open(id);
  assert.equal(draft.state,'draft');
  assert.equal(await worker.tick(),false);
  assert.equal(draft.goal,revised);
  assert.equal(draft.canvasQuestion.source.postId,post.id);
  assert.equal(draft.canvasQuestion.source.missionId,original.id);
  assert.equal(draft.canvasQuestion.source.body,post.answer);
  assert.deepEqual(draft.canvasQuestion.watchPlay,original.canvasQuestion.watchPlay);
  assert.deepEqual(draft.canvasQuestion.recipients,original.canvasQuestion.recipients);
  assert.deepEqual(draft.canvasReference,original.canvasReference);
  assert.notEqual(draft.canvasReference.revisionId,later);
  assert.ok(draft.tasks.every(task=>task.action==='plan'));
  assert.match(await (await request(url)).text(),/No new reply yet/u);
  assert.equal((await request(url+'/authorize',{mode:'mission',reviewed:draft.reviewKey})).status,303);
  const updated=await run(id);
  const after=packets.slice(3);
  assert.equal(after.length,3);
  for(const {packet,system} of after){
    assert.equal(packet.missionGoal,revised);
    assert.equal(packet.sourcePost.precedingQuestion,original.goal);
    assert.equal(packet.sourcePost.text,post.answer);
    assert.deepEqual(packet.creatorCues,original.canvasQuestion.watchPlay);
    assert.match(system,/revised missionGoal/u);
    assert.ok(!JSON.stringify(packet).includes(ready.stamp));
  }
  assert.equal(after[2].packet.delegatedTask.previous.text,updated.tasks[1].answer);
  assert.match(updated.tasks[2].answer,/shadow moves/u);
  const page=await (await request(url)).text();
  assert.ok(page.includes(link+'#task-'+post.id));
  assert.ok(page.includes('#task-'+updated.tasks[2].id));
  assert.ok(!page.includes('<outside>'));
  assert.deepEqual(open(original.id).tasks.map(task=>task.answer),original.tasks.map(task=>task.answer));
  assert.equal(store.missions.list(project).length,2);
});

test('a single-format crew clarification honors automatic planning and can be clarified again',async t=>{
  const {original,request,post,form,run,target,store,project}=await rehearseClarification(t,{paired:false});
  const fields=await form();
  const url=(await request(target,fields)).headers.get('location');
  assert.ok(url);
  assert.equal((await request(target,fields)).headers.get('location'),url);
  const saved=await run(url.split('/').at(-1));
  assert.equal(saved.canvasQuestion.watchPlay,undefined);
  assert.equal(saved.canvasQuestion.source.postId,post.id);
  assert.deepEqual(saved.canvasQuestion.recipients,original.canvasQuestion.recipients);
  assert.equal((await request(url+'/clarify/'+saved.tasks[0].id)).status,200);
  assert.equal(store.missions.list(project).length,2);
});

test('clarifying a reply stops on changed history at submission, approval and dispatch',async t=>{
  const {form,open,request,target,post,root,scope,worker,packets}=await rehearseClarification(t);
  scope('mission');
  const body=await form();
  const alter=answer=>{
    const db=new DatabaseSync(join(root,'studio.sqlite'));
    try{ db.prepare('UPDATE mission_run SET answer = ? WHERE task_id = ?').run(answer,post.id); }
    finally{ db.close(); }
  };
  alter('Another answer.');
  assert.equal((await request(target,body)).status,409);
  alter(post.answer);
  const url=(await request(target,body)).headers.get('location');
  const draft=()=>open(url.split('/').at(-1));
  const approve=()=>request(url+'/authorize',{mode:'mission',reviewed:draft().reviewKey});
  alter('Another answer.');
  assert.equal((await approve()).status,409);
  assert.equal(draft().state,'draft');
  alter(post.answer);
  assert.equal((await approve()).status,303);
  alter('An answer from another run.');
  assert.equal(await worker.tick(),true);
  assert.equal(draft().tasks[0].run_state,'failed');
  assert.match(draft().tasks[0].last_error,/earlier reply/u);
  assert.equal(packets.length,3);
});

test('a phone creator clarifies the exact specialist reply and can return to it after comparing', {skip:!chrome},async t=>{
  const {original,post,page,origin,link,open,run,revised,target,base}=await rehearseClarification(t);
  const phone=await page(375);
  const errors=[];
  phone.on('pageerror',error=>errors.push(error.message));
  const onScreen=async()=>assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await phone.goto(origin+link);
  const card=phone.locator('#task-'+post.id);
  await card.getByRole('link',{name:'Clarify with this crew'}).tap();
  await phone.waitForURL(origin+target);
  await onScreen();
  const question=phone.getByLabel('Revised brief');
  assert.equal(await question.inputValue(),original.goal);
  assert.ok((await phone.locator('.clarify-crew').innerText()).includes('Turn on the radio'));
  await question.fill(revised);
  await phone.getByRole('button',{name:'Ask crew now · Scoped YOLO'}).tap();
  await phone.waitForURL(origin+base+'/missions/*');
  const id=phone.url().split('/').at(-1);
  assert.equal(open(id).state,'ready');
  const current=await run(id);
  await phone.reload();
  const pair=phone.getByRole('region',{name:'Gameplay Designer · Compare replies'});
  await pair.waitFor();
  const panels=pair.locator('.crew-pair > div');
  assert.ok((await panels.first().innerText()).includes('Turn on the radio'));
  assert.ok((await panels.last().innerText()).includes('A shadow moves'));
  assert.ok(!(await panels.first().innerText()).includes('thin whistle'));
  await pair.getByText('Unchanged lines',{exact:true}).tap();
  assert.ok((await pair.innerText()).includes('A thin whistle'));
  assert.equal(await pair.getByRole('link',{name:'Go to Gameplay Designer'}).getAttribute('href'),'#task-'+current.tasks[2].id);
  await onScreen();
  for(const width of [320,1280]) {
    await phone.setViewportSize({width,height:800});
    const [first,last]=await Promise.all([panels.first().boundingBox(),panels.last().boundingBox()]);
    if(width===320) assert.ok(first.y+first.height<=last.y);
    else assert.ok(first.x+first.width<=last.x);
    await onScreen();
  }
  await phone.setViewportSize({width:375,height:812});
  await pair.getByRole('link',{name:'Original handoff'}).tap();
  await phone.waitForURL(origin+link+'#task-'+post.id);
  assert.ok((await card.innerText()).includes('Turn on the radio'));
  assert.deepEqual(errors,[]);
});
