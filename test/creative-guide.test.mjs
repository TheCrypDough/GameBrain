import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { browserQaPlan, browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { creativeGuides, delegationReport } from '../src/creative-guide.mjs';
import { audienceComparison, playableComparison, repeatComparison, studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { findSpecialist, specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a saved film idea goes from guided specialist replies through a lead comparison to a chosen draft',
  { timeout: 600_000 }, t => exercise(t, false));
test('independent replies can also stage the interactive guide', { timeout: 600_000 }, t => exercise(t, false, 'interactive'));
test('a game brief can explore a first audience before a build exists', { timeout: 600_000 }, t => exercise(t, false, 'audience', true));
for (const guideId of Object.keys(creativeGuides)) {
  test(`the ${guideId} department lead delegates to the selected crew before the Main Studio Agent compares replies`,
    { timeout: 960_000 }, t => exercise(t, true, guideId));
}

function campaignOptions() {
  return { recommendation: 2, rationale: 'See if the silence invites a question.', options: [
    { audience: 'Fans of <quiet suspense>', hook: 'What sound would you hope to hear next?', cue: 'The motor dies.', check: 'question', tradeoff: 'The stakes may be unclear.' },
    { audience: 'Short film clubs', hook: 'What will you see when the doors open?', cue: 'A bell rings', check: 'image', tradeoff: 'The clue may give away the ending.' }
  ] };
}

test('first audience suggestions need two distinct pitches and permit planning only', () => {
  const roles = ['audience-researcher', 'positioning-strategist'];
  const assignments = roles.map((roleId, i) => ({ roleId, actions: ['plan', 'build'], number: i + 1 }));
  const { proposal } = audienceComparison(assignments, 'The motor dies. A bell rings.');
  const sample = campaignOptions();
  sample.options[0].tasks = [{ action: 'build', assignment: 2 }];
  sample.options[0].goal = 'Share a survey with 100 people.';
  sample.options[0].hook += ' ?';
  const plan = proposal(JSON.stringify(sample)).data.leadProposal;
  assert.deepEqual(plan.options.map(o => o.tasks.map(t => [t.roleId, t.action])), roles.map(id => [[id, 'plan']]));
  assert.deepEqual(Object.keys(plan.options[0].campaign), ['audience', 'positioning', 'goal']);
  assert.doesNotMatch(JSON.stringify(plan), /survey|\? \?/u);
  for (const update of [{ audience: 'Short film clubs!' }, { cue: 'A bell rings', hook: sample.options[1].hook },
    { cue: 'A horn blows' }, { check: 'constructor' }, { hook: 'Write an ad.' }, { check: 'action' }]) {
    assert.throws(() => proposal(JSON.stringify({ ...sample, options: [{ ...sample.options[0], ...update }, sample.options[1]] })));
  }
  assert.throws(() => audienceComparison(assignments.slice(1)));
});

function openingPlan(assignment) {
  const task = { tradeoff: 'More time can weaken the tension.', assignment, watchFor: 'Watch for a second tap.' };
  return { opening: 'Between floors', paths: [
    { action: 'Ring <once>', input: 'press', outcome: 'Sunrise' }, { action: 'Wait', input: 'wait', outcome: 'Moonlit platform' }
  ], hold: task, moving: task, recommendation: 1, rationale: 'Give time to decide.' };
}

test('playable proposals can name a fork but cannot select footage or add work', () => {
  const comparison = playableComparison([{ name: 'Editor', number: 2, actions: ['plan'] }]);
  const plan = openingPlan(2);
  const { options } = comparison.proposal(JSON.stringify(plan)).data.leadProposal;
  assert.match(options[0].goal, /Hold the final frame/u);
  assert.match(options[1].goal, /while the shot plays/u);
  for (const option of options) {
    assert.match(option.tasks[0].instructions, /Ring <once> → Sunrise\nWait \(no input\) → Moonlit platform/u);
  }
  for (const input of [{ paths: plan.paths.map(p => ({ ...p, input: 'wait' })) },
    { paths: plan.paths.map(p => ({ ...p, input: 'invalid' })) }, { paths: [plan.paths[0]] }, { paths: [plan.paths[0], plan.paths[0]] },
    { opening: 'Sunrise!' }, { opening: 'A truncated scene,' }, { opening: 'One long scene title that should be shorter' },
    { moving: { ...plan.moving, assignment: 3 } }]) {
    assert.throws(() => comparison.proposal(JSON.stringify({ ...plan, ...input })), /two distinct/u);
  }
  const answer = comparison.proposal(JSON.stringify({ ...plan, renderId: 'not-allowed',
    paths: plan.paths.map(p => ({ ...p, input: 'press' })) }));
  assert.equal(answer.data.leadProposal.options[0].filmOpening.waitChoice, 0);
  assert.ok(!JSON.stringify(answer).includes('not-allowed'));
  assert.deepEqual(answer.data.leadProposal.options.map(o => o.filmOpening.mode), ['after', 'during']);
});

test('the department lead can only address the selected roles with distinct plain assignments', () => {
  const crew = ['editor', 'film-director'];
  const plan = { editor: 'Trim the opening.', 'film-director': 'Choose the angle.' };
  assert.deepEqual(delegationReport(crew, JSON.stringify(plan)).data.delegation.map(job => job.id), crew);
  for (const invalid of [null, { editor: 'Unfinished.' }, { ...plan, producer: 'Send it.' }, { ...plan, editor: '' },
    { ...plan, editor: 'a'.repeat(241) }, { ...plan, editor: '{"task":"send"}' }, { ...plan, editor: plan['film-director'] }]) {
    assert.throws(() => delegationReport(crew, JSON.stringify(invalid)), /specialist/u);
  }
});

test('only the default delegated comparison limits each option to a single planning assignment', async t => {
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const project = store.createProject({ title: 'Ferry', creator: 'Studio', description: 'Find the landing.', media: 'game' });
  const { missions } = store;
  const postId = randomUUID();
  store.postBrief(project, { id: postId, brief: 'Land at the pier.' });
  const scopeId = missions.saveScope(project, { workspace: await realpath('.'), mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan', 'test'] });
  const assignments = [{ number: 1, name: 'Tester', actions: ['test'] }, { number: 2, name: 'Reviewer', actions: ['plan', 'test'] }];
  function review(changes = {}) {
    const id = missions.draftCanvasQuestion(project, {
      requestId: randomUUID(), kind: 'brief', postId, scopeId, teamPlan: true, assignments, delegate: 'game',
      roleIds: ['gameplay-designer', 'playability-specialist'], question: creativeGuides.game.question,
      focus: creativeGuides.game.focus, ...changes
    }, () => {});
    return JSON.parse(missions.details(project, id).tasks.at(-1).input).leadReview;
  }
  const plan = review();
  assert.equal(plan.maxTasks, 1);
  assert.deepEqual(plan.assignments, [{ number: 2, name: 'Reviewer', actions: ['plan'] }]);
  const audience = { delegate: 'audience', roleIds: creativeGuides.audience.team.map(([id]) => id),
    focus: creativeGuides.audience.focus, question: creativeGuides.audience.question };
  assert.equal(review(audience).audiencePlan, true);
  for (const change of [{ roleIds: ['editor', 'audience-researcher'] }, { focus: 'Custom plan.' }, { compareAction: 'test' }]) {
    assert.equal(review({ ...audience, ...change }).audiencePlan, undefined);
  }
  for (const change of [{ delegate: undefined }, { focus: 'Try two steps.' }, { compareAction: 'test' }]) {
    const custom = review(change);
    assert.equal(custom.maxTasks, undefined);
    assert.deepEqual(custom.assignments, assignments);
  }
});

test('Scoped YOLO preserves order across a pause, rejects altered retries and never skips over a failed handoff', async t => {
  const store = openStudio(':memory:');
  const { missions } = store;
  const project = store.createProject({ title: 'Drift', creator: 'Studio', description: 'Find the landing.', media: 'game' });
  const postId = randomUUID();
  store.postBrief(project, { id: postId, brief: 'Land on the platform.' });
  const scope = { workspace: await realpath('.'), mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const scopeId = missions.saveScope(project, scope);
  const packets = [];
  let fail = '';
  const backend = { provider: 'ollama', model: 'fixture', async installedDigest() { return 'b'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      packets.push(packet);
      if (packet.crew && fail === 'lead') return { complete: true, message: { role: 'assistant', content: '{"other":"Unselected"}' } };
      if (packet.delegatedTask && fail === 'member') return { complete: false };
      const content = packet.crew ? JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Decide ' + id]))) :
        packet.delegatedTask.previous ? 'Check the jump response.' : 'a'.repeat(3599) + ' b';
      return { complete: true, message: { role: 'assistant', content } };
    } };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  t.after(async () => { await worker.stop(); await runner.stop(); store.close(); });
  const request = { requestId: randomUUID(), kind: 'brief', postId, scopeId, question: 'How should landing feel?',
    roleIds: ['gameplay-designer', 'playability-specialist'], delegate: 'game' };
  const draft = (changes = {}) => missions.draftCanvasQuestion(project, { ...request, ...changes },
    (task, input) => runner.validateTask(task, input));
  const fullTeam = [...request.roleIds, 'dreamer', 'film-director', 'editor', 'sound-effects-designer'];
  assert.throws(() => draft({ roleIds: [...fullTeam, 'inspiration-researcher'] }), /up to 6/u);
  for (const change of [{ kind: 'direct' }, { delegate: 'constructor' }, { roleIds: ['game-systems-lead'] }]) {
    assert.throws(() => draft(change), /guide|already included/u);
  }
  const id = draft();
  assert.equal(draft(), id);
  assert.throws(() => draft({ delegate: 'interactive' }), /new Canvas question/u);
  assert.throws(() => draft({ delegate: undefined, roleIds: ['game-systems-lead', ...request.roleIds] }), /new Canvas question/u);
  async function advance(turns) {
    for (let i = 0; i < turns; i++) { await worker.tick(); await runner.stop(); }
  }
  await advance(2);
  missions.setPaused(project, id, true);
  assert.equal(await worker.tick(), false);
  assert.equal(packets.length, 1);
  missions.setPaused(project, id, false);
  await advance(4);
  // The local text limit falls on whitespace. The job and delivered reply must agree exactly.
  assert.equal(missions.details(project, id).tasks[1].answer, 'a'.repeat(3599));
  assert.equal(missions.details(project, id).complete, true);
  assert.equal(packets[2].delegatedTask.previous.text.length, 1600);
  assert.equal(packets[2].delegatedTask.previous.excerpt, true);
  assert.equal(packets[2].delegatedTask.lead, 'Game Systems Lead');
  assert.equal(packets[2].delegatedTask.assignment, 'Decide playability-specialist');
  for (fail of ['member', 'lead']) {
    packets.length = 0;
    const next = draft({ requestId: randomUUID(), delegate: 'interactive' });
    await advance(6);
    assert.equal(packets.length, 2);
    if (fail === 'lead') assert.deepEqual(packets[0], packets[1]);
    const { tasks } = missions.details(project, next);
    assert.equal(tasks.at(-1).run_state, 'failed');
    assert.match(tasks.at(-1).last_error, /preceding handoff/u);
    assert.equal(tasks.at(-1).delivery_id, null);
  }
  packets.length = 0;
  fail = '';
  const expanded = draft({ requestId: randomUUID(), roleIds: fullTeam });
  await advance(2 * (1 + fullTeam.length));
  assert.equal(missions.details(project, expanded).complete, true);
  assert.deepEqual(packets.slice(1).map(p => p.delegatedTask.assignment), fullTeam.map(id => 'Decide ' + id));
  packets.length = 0;
  draft({ requestId: randomUUID() });
  await advance(2);
  missions.saveScope(project, { ...scope, mode: 'mission' });
  await advance(3);
  assert.equal(packets.length, 1);
});

async function crewStudio(t, { model, delegate, fixture, packets }) {
  const store = openStudio(':memory:');
  const local = model ? createOllamaBackend({ model }) : fixture;
  const observed = { ...local, complete(request) {
    const packet = JSON.parse(request.messages[1].content);
    if ((packet.crew && packets.at(-1)?.crew) || (packet.assignments && packets.at(-1)?.assignments)) {
      assert.deepEqual(packets.pop(), packet);
      t.diagnostic('Retried the same request for a valid handoff.');
    }
    packets.push(packet);
    return local.complete(request);
  } };
  const scratchRoot = model && delegate && await mkdtemp(join(tmpdir(), 'gamebrain-openbot-crew-'));
  const backend = scratchRoot ? createOpenBotTextBackend({ backend: observed, scratchRoot,
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE }) : observed;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const mediaRoot = await mkdtemp(join(tmpdir(), 'gamebrain-guide-film-'));
  const webBuilds = createWebBuilds({ sourceDirectory: mediaRoot, storageDirectory: join(mediaRoot, 'web') });
  const workbenchFiles = createWorkbenchFiles(join(mediaRoot, 'workbench'));
  const browserQa = chrome && createBrowserQaRunner({ executable: chrome, webBuilds, workbenchFiles,
    jobs: store.browserQaJobs, getRevision: store.revisionWebBuild });
  const runner = createProductionRunner({ browserQa, openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'guided-specialists-fixture';
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles,
    reviewMedia: createReviewMedia({ storageDirectory: join(mediaRoot, 'media') })
  }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(mediaRoot, { recursive: true, force: true, maxRetries: 4 });
    if (scratchRoot) await rm(scratchRoot, { recursive: true, force: true, maxRetries: 4 });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const res = await send(path, fields);
    assert.equal(res.status, 303, (await res.text()).slice(-500));
    return res.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  let screen;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    screen = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    screen.setDefaultTimeout(7000);
    const [name, value] = cookie.split('=');
    await screen.context().addCookies([{ name, value, url: origin }]);
  }
  return { store, runner, worker, send, post, origin, screen, browser, scratchRoot, backend, mediaRoot, webBuilds };
}

test('the comparison needs two different experiments and cannot change the assigned crafts or use a production action', () => {
  const roles = ['editor', 'sound-effects-designer'];
  const assignments = roles.map((roleId, i) => ({ roleId, number: i + 1, actions: ['plan', 'render'] }));
  const { proposal } = repeatComparison(assignments, { roles, action: 'Play twice.' });
  const repeat = { tryThis: 'Discard this suggestion.', watchFor: 'Does the bell ring?', limitation: 'One device.' };
  const answer = { repeat, vary: { ...repeat, change: 'Lower the volume.', action: 'render', assignment: 1 },
    recommendation: 2, rationale: 'Check the mix.' };
  const report = proposal(JSON.stringify(answer));
  assert.match(report.answer, /Lower the volume/u);
  const current = repeatComparison(assignments, { roles, action: 'Play twice.', changes: ['Lower the volume.'] });
  assert.deepEqual(current.format.properties.vary.properties.change.enum, ['Lower the volume.']);
  assert.deepEqual(current.proposal(JSON.stringify(answer)), report);
  assert.throws(() => current.proposal(JSON.stringify({ ...answer, vary: { ...repeat, change: 'Edit the soundtrack.' } })));
  for (const option of report.data.leadProposal.options) {
    assert.match(option.goal, /^Play twice\./u);
    assert.match(option.tasks[0].instructions, /Play twice\./u);
  }
  assert.deepEqual(report.data.leadProposal.options.map(option => option.tasks.map(task => [task.roleId, task.action])),
    roles.map(id => [[id, 'plan']]));
  for (const changes of [{ vary: { ...repeat, change: 'PLAY twice!' } }, { repeat: {} }, { recommendation: 3 },
    { vary: { ...repeat, change: 'a'.repeat(80) + '.' } }, { rationale: 'This could mean the' },
    { repeat: { ...repeat, watchFor: 'Watch for the moment when the' } }]) {
    assert.throws(() => proposal(JSON.stringify({ ...answer, ...changes })), /both checks/u);
  }
  const long = repeatComparison(assignments, { roles, action: 'a'.repeat(140) }).proposal(JSON.stringify({
    ...answer, vary: { ...answer.vary, change: 'b'.repeat(79) + '.', watchFor: 'c'.repeat(109) + '?' }
  })).data.leadProposal.options[1];
  assert.ok(long.goal.includes('c'.repeat(109)) && long.tasks[0].instructions.includes('b'.repeat(79)));
});

test('a repeat report gets a private team comparison tied to the checked revision', { timeout: 600_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_REPEAT_OPENBOT;
  const packets = [];
  let comparisons = 0;
  const fixture = {
    provider: 'ollama', model: 'repeat-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      const answer = packet.assignments && !packet.experiment ? JSON.stringify({
        recommendation: 1, rationale: 'Keep the play session short.',
        options: ['Compare intervals', 'Ask a new player'].map((title, i) => ({ title, goal: 'Review the lamp cue.',
          tradeoff: 'One session.', tasks: [{ action: 'plan', assignment: packet.assignments[i].number, instructions: 'Plan another check.' }] }))
      }) : packet.crew ? JSON.stringify({
        'gameplay-designer': 'Isolate when the reset takes effect.',
        'playability-specialist': 'Find a visible cue that confirms the reset.'
      }) : packet.assignments ? JSON.stringify({
        recommendation: 1, rationale: ++comparisons === 1 ? 'Keep the same device and' : 'Keep the same device and vary the second tap.',
        repeat: { watchFor: 'Does the lamp light up each time?', limitation: 'Only tests quick taps.' },
        vary: { change: 'Pause between taps.', watchFor: 'A light after the first tap.', limitation: 'Only tests one device.' }
      }) : packet.delegatedTask.previous ? 'Compare the lamp after each tap.' : 'Try a short pause before the second tap.';
      return { complete: true, message: { role: 'assistant', content: answer } };
    }
  };
  const { store, runner, worker, send, post, origin, screen, mediaRoot, webBuilds } = await crewStudio(t, { model, delegate: true, fixture, packets });
  const session = await store.community.register({ handle: 'private-listener', password: 'A synthetic test passphrase.' }, origin);
  const account = store.community.viewer(origin, session.split(';')[0]).id;
  const project = store.createProject({ media: 'game', title: 'Radio', creator: 'Studio', description: 'Tap to reset a radio signal.' });
  const base = '/studio/projects/' + project;
  function publish(label) {
    const revision = store.addRevision(project, { label, destination: 'external', url: 'https://example.test/', notes: 'Test game.' });
    store.review(project, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Private review.' });
    return { revision, release: store.publish(project, revision) };
  }
  const initial = publish('First');
  const feedback = store.addFeedback(initial.release, { note: 'Private original.', updates: 'yes' }, account);
  const finding = id => store.workbench.addFeedbackFinding(project, id, {
    title: 'Private title', observed: 'Private observation', expected: 'Private expectation'
  });
  const original = finding(feedback);
  await mkdir(join(mediaRoot, 'radio'));
  await writeFile(join(mediaRoot, 'radio', 'index.html'), `<!doctype html><button>Reset</button><output>Ready</output>
    <script>let taps = 0;document.querySelector('button').onclick = () => {
      document.querySelector('output').value = ++taps === 2 ? 'Lamp dark' : 'Listening';
    };</script>`);
  const revision = await webBuilds.attach('radio', data => store.addRevision(project,
    { label: 'Second', destination: 'browser', notes: 'A radio signal.' }, null, null, data));
  store.review(project, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Private review.' });
  const release = store.publish(project, revision);
  const record = result => store.workbench.retest(project, original, { result, revisionId: revision, notes: 'Private check.' });
  record('passed');
  store.feedbackFollowups.send(project, feedback, { id: randomUUID(), releaseId: release, note: 'Private reply.' });
  store.feedbackFollowups.respond(account, feedback, release, { result: 'persists', note: 'Private repeat.' });
  const followup = store.projectDetails(project).feedback.find(row => row.previous_report === feedback);
  const id = finding(followup.id);
  const path = base + '/workbench/' + id;
  const route = path + '/repeat-review';
  const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
    actions: ['plan', 'test'], agentIds: [studioLead.id, specialistConsultant.id, ...(screen ? [browserQaSpecialist.id] : [])] });
  const check = () => store.workbench.repeatReview(project, id)?.checkId;
  const observation = 'The lamp stays dark. Can we distinguish a missed tap from a late lamp?';
  const actionToRepeat = 'Tap reset twice in quick succession.';
  const fields = { requestId: randomUUID(), scopeId, observation, actionToRepeat, checkId: check() };
  assert.ok(fields.checkId);
  assert.equal((await send(base + '/workbench/' + original + '/repeat-review', fields)).status, 409);
  assert.equal((await send(route, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(route, { ...fields, observation: '  ' })).status, 400);
  assert.equal((await send(route, { ...fields, actionToRepeat: '' })).status, 400);
  record('failed');
  assert.equal(check(), undefined);
  record('passed');
  assert.equal((await send(route, fields)).status, 409);
  fields.checkId = check();
  publish('Third');
  assert.equal(store.missions.list(project).length, 0);
  const firstTap = browserQaPlan({ profile: 'phone', plan: 'expect text output | Ready\ntap button\nexpect text output | Listening' });
  async function runQa(missionId) {
    const run = () => store.missions.details(project, missionId);
    assert.equal(run().state, 'draft');
    assert.equal(await worker.tick(), false);
    assert.deepEqual(JSON.parse(run().tasks[0].input).browserQa.steps, firstTap.steps);
    await post(base + '/missions/' + missionId + '/authorize', { mode: 'yolo', reviewed: run().reviewKey });
    for (let i = 0; i < 2; i++) { await worker.tick(); await runner.stop(); }
    const report = store.browserQaJobs.get(project, run().tasks[0].delivery_id);
    assert.equal(report.outcome, 'passed');
    assert.equal(report.revisionId, revision);
    assert.equal(report.reported_finding_id, id);
    return report.id;
  }
  if (screen) {
    const baseline = store.missions.draftBrowserQa(project, { revisionId: revision, findingId: id, reproduce: true, ...firstTap });
    fields.checkId = await runQa(baseline);
    assert.equal(check(), fields.checkId);
    await screen.goto(origin + path);
    const review = screen.locator('#repeat-review');
    await review.locator('summary').tap();
    const summary = review.getByLabel('Your summary for the team');
    await review.getByLabel('Action to repeat').fill(actionToRepeat);
    assert.equal(await summary.inputValue(), '');
    await summary.fill(observation);
    fields.requestId = await review.locator('[name=requestId]').inputValue();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await review.getByRole('button', { name: 'Draft team discussion' }).tap();
    await screen.waitForURL('**/missions/*');
  }
  const location = await post(route, { ...fields, 'role-editor': 'yes', delegate: 'film' });
  assert.equal(await post(route, fields), location);
  if (screen) assert.equal(new URL(screen.url()).pathname, location);
  assert.equal((await send(route, { ...fields, observation: 'Changed.' })).status, 409);
  const discussion = () => store.missions.details(project, location.split('/').at(-1));
  assert.equal(discussion().state, 'draft');
  assert.equal(discussion().canvasReference.revisionId, revision);
  assert.equal(discussion().workbenchFinding.finding_id, id);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(discussion().tasks.map(task => task.specialist), [
    'QA & Playtest Lead', 'Gameplay Designer', 'Playability Specialist', 'Main Studio Agent'
  ]);
  await post(location + '/authorize', { mode: 'yolo', reviewed: discussion().reviewKey });
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  const { complete, tasks } = discussion();
  assert.equal(complete, true, JSON.stringify(tasks.map(task => [task.run_state, task.last_error, task.answer?.slice(0, 120)])));
  assert.equal(packets[2].delegatedTask.previous.text, tasks[1].answer.slice(0, 1600));
  assert.deepEqual(packets[3].canvasReply.replies.map(item => item.text), tasks.slice(0, 3).map(task => task.answer.slice(0, 1600)));
  assert.ok(packets.every(packet => packet.canvasReference.revisionId === revision && JSON.stringify(packet).includes(observation)));
  const chat = await (await send(base + '/canvas/feed')).json();
  assert.ok(chat.posts.includes(observation) && chat.posts.includes(path + '#repeat-review'));
  assert.doesNotMatch(JSON.stringify([packets, tasks, chat.posts]), /Private (title|observation|expectation|original|repeat|check|reply|review)|private-listener/iu);
  if (model) for (const task of tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 320));
  }
  const planner = tasks.at(-1);
  if (!model) assert.equal(comparisons, 2);
  assert.doesNotMatch(planner.answer, /Keep the same device and$/u);
  const options = JSON.parse(planner.lead_proposal).options;
  for (const option of options) {
    assert.ok(option.goal.startsWith(actionToRepeat));
    assert.ok(option.tasks[0].instructions.includes(actionToRepeat));
    assert.deepEqual(option.tasks.map(task => task.action), ['plan']);
  }
  if (model) t.diagnostic(options.map(option => option.goal).join('\n'));
  const next = await post(location + '/tasks/' + planner.id + '/proposal', { option: '0' });
  const draft = store.missions.details(project, next.split('/').at(-1));
  assert.equal(draft.state, 'draft');
  assert.equal(draft.workbenchFinding.finding_id, id);
  assert.equal(await worker.tick(), false);
  const page = await (await send(path)).text();
  assert.ok(page.includes(location + '#checks-' + planner.id) && page.includes(next));
  assert.doesNotMatch(await (await send(location)).text(), /Propose a code change/u);
  if (screen) {
    await screen.goto(origin + path);
    await screen.getByRole('link', { name: 'Compare both checks' }).tap();
    await screen.waitForURL(origin + location + '#checks-' + planner.id);
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const trial = base + '/canvas?check=' + draft.id;
  assert.ok((await (await send(next)).text()).includes(trial));
  const trialPage = await send(trial);
  assert.equal(trialPage.status, 200);
  assert.match(await trialPage.text(), /Play Second/u);
  const other = store.createProject({ title: 'Elsewhere', media: 'film', description: 'A different place.', creator: 'Studio' });
  assert.equal((await send(trial.replace(project, other))).status, 404);
  assert.equal((await send(base + '/canvas?check=' + discussion().id)).status, 404);
  assert.equal((await send(trial + '&revision=' + initial.revision)).status, 400);
  const returned = { intent: 'observe', requestId: randomUUID(), scopeId, observed: 'The lamp stayed dark after two taps.' };
  for (const [bad, status] of [[{ observed: ' ' }, 400], [{ changed: 'Unrequested' }, 400],
    [{ scopeId: randomUUID() }, 409], [{ reportId: randomUUID() }, 409]]) {
    assert.equal((await send(trial, { ...returned, ...bad })).status, status);
  }
  if (screen) {
    await screen.goto(origin + next);
    await screen.getByRole('link', { name: 'Try this check on Canvas' }).tap();
    assert.equal(await screen.locator('[data-latest], [data-working], [aria-label="Revision source"]').count(), 0);
    const panel = screen.locator('.lc-check');
    await panel.locator('summary').tap();
    const replay = { intent: 'replay', scopeId, requestId: await panel.locator('details [name=requestId]').inputValue() };
    await panel.getByRole('button', { name: 'Draft browser replay' }).tap();
    const link = panel.locator('details [role=status] a');
    await link.waitFor();
    const run = await post(trial, replay);
    assert.equal(await link.getAttribute('href'), run);
    const repeatId = await runQa(run.split('/').at(-1));
    assert.notEqual(repeatId, fields.checkId);
    const heartbeat = screen.waitForResponse(response => response.url() === origin + base + '/canvas/feed' &&
      response.request().headers()['x-canvas-screening']);
    await screen.reload();
    const feed = await heartbeat;
    assert.equal(feed.request().headers()['x-canvas-revision'], revision);
    assert.equal(feed.headers()['x-canvas-expired'], undefined);
    assert.equal(await panel.getByLabel('Include the script result above').isChecked(), false);
    const game = screen.frameLocator('iframe[title="Play Second"]');
    for (let i = 0; i < 2; i++) await game.getByRole('button', { name: 'Reset' }).tap();
    assert.equal(await game.locator('output').innerText(), 'Lamp dark');
    const summary = screen.getByLabel('What happened the first time?');
    await summary.fill(returned.observed);
    const form = panel.locator('form').last();
    returned.requestId = await form.locator('[name=requestId]').inputValue();
    await screen.locator('[data-restart]').tap();
    await game.getByText('Ready').waitFor();
    assert.equal(await summary.inputValue(), returned.observed);
    await screen.getByRole('button', { name: 'Draft a team follow-up' }).tap();
    await form.locator('[role=status] a').waitFor();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const review = await post(trial, { ...returned, 'role-editor': 'yes', revisionId: initial.revision });
  assert.equal(await post(trial, returned), review);
  assert.equal((await send(trial, { ...returned, observed: 'Different.' })).status, 409);
  const report = () => store.missions.details(project, review.split('/').at(-1));
  assert.equal(report().state, 'draft');
  assert.deepEqual(report().tasks.map(task => task.specialist), tasks.map(task => task.specialist));
  assert.equal(report().workbenchFinding.finding_id, id);
  assert.equal(report().canvasReference.revisionId, revision);
  assert.deepEqual(report().canvasReference.tests, []);
  assert.match(report().canvasQuestion.source.body, /Tap reset twice/u);
  assert.equal(await worker.tick(), false);
  await post(review + '/authorize', { mode: 'yolo', reviewed: report().reviewKey });
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(report().complete, JSON.stringify(report().tasks.map(task => [task.run_state, task.answer?.slice(0, 95)])));
  assert.equal(packets.length, 8);
  assert.equal(packets[6].delegatedTask.previous.text, report().tasks[1].answer.slice(0, 1600));
  assert.ok(packets.slice(4).every(packet => JSON.stringify(packet).includes(returned.observed) &&
    packet.canvasReference.revisionId === revision));
  assert.doesNotMatch(JSON.stringify(packets), /private-listener|Private (observation|repeat|expectation|check|original)/iu);
  assert.ok((await (await send(base + '/canvas/feed')).json()).posts.includes(trial));
  if (model) t.diagnostic(report().tasks.at(-1).answer.slice(0, 280));
  record('failed');
  if (screen) assert.equal(check(), store.missions.teamChecks.recent(project, store.missions.teamChecks.open(project, draft.id)).result.id);
  else assert.doesNotMatch(await (await send(path)).text(), /id="repeat-review"/u);
  assert.equal(store.workbench.details(project, id).retests.length, 0);
  assert.equal(store.feedbackFollowups.viewerThread(account, followup.id).updates.length, 0);
});

async function exercise(t, delegate, guideId = 'film', game = guideId === 'game') {
  const guide = creativeGuides[guideId];
  const model = delegate ? process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT : process.env.GAMEBRAIN_TEST_GUIDE_OLLAMA;
  const packets = [];
  const fixture = {
    provider: 'ollama', model: 'guided-team-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      let content = ['Hold a wide shot of the doors.', 'Cut to the bell as the motor stops.', 'Leave one beat of silence.'][packets.length - 1 - Number(delegate)];
      if (packet.crew) content = JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Plan one cue for ' + id])));
      if (packet.assignments && guideId === 'audience') {
        const ideas = campaignOptions();
        if (game) {
          ideas.options[0].hook = 'Which pier will you steer towards?';
          ideas.options[1].audience = 'Simulation players';
          ideas.options[1].hook = 'Can you stop at the pier without overshooting?';
          ideas.options[0].cue = 'two lighted piers';
          ideas.options[1].cue = 'Stop at the landing';
          ideas.options[1].check = 'action';
        }
        content = JSON.stringify(ideas);
      } else if (packet.assignments && guideId === 'interactive') {
        content = JSON.stringify(openingPlan(packet.assignments.find(a => a.roleId === 'gameplay-designer').number));
      } else if (packet.assignments) {
        content = JSON.stringify({ recommendation: 1, rationale: 'Hear the pause before the bell.',
          options: guide.team.slice(-2).map(([id], i) => ({
            title: i ? 'Start with sound' : 'Start with the cut', goal: 'Choose the timing of the bell.',
            tradeoff: i ? 'Keep the audio cue flexible.' : 'Make the hesitation visible.',
            tasks: [{ assignment: packet.assignments.find(a => a.roleId === id).number,
              action: 'plan', instructions: 'Compare the pause with the instant cut.' }]
          })) });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  const { store, runner, worker, send, post, origin, screen, browser, scratchRoot, backend } =
    await crewStudio(t, { model, delegate, fixture, packets });
  const brief = {
    audience: game ? 'Steer a ferry between two lighted piers. Stop at the landing.' :
      'An elevator stalls. The motor dies. A bell rings before the doors open.',
    game: 'Steer a ferry between two lighted piers. Show the turn and stop the ferry at the landing.',
    film: 'An elevator stalls. The motor dies. A bell rings before the doors open.',
    interactive: 'An elevator stalls. The viewer can ring a bell to reveal the sunrise or wait for a moonlit platform.'
  }[guideId];
  const requestId = randomUUID();
  const canvas = await post(game ? '/studio/idea' : '/studio/idea/video', {
    ...(game ? { action: 'save', title: 'Night Ferry', description: 'Land at the pier.' } :
      { title: 'The Lift', description: 'An unexpected delay.' }), creator: 'Studio', brief, requestId });
  const project = canvas.split('/')[3];
  const base = '/studio/projects/' + project;
  const path = base + '/conversation/question/brief/' + requestId;
  const initial = await (await send(canvas)).text();
  assert.match(initial, /Plan with the team/u);
  assert.ok(initial.includes(path + '?guide=audience'));
  assert.doesNotMatch(initial, /Start with a brief/u);
  assert.match(await (await send(path + '?guide=film')).text(), /Allow Plan for Local specialist conversations/u);
  assert.equal((await send(path + '?guide=constructor')).status, 400);
  const workspace = await realpath('.');
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  store.missions.saveScope(project, scope);
  assert.doesNotMatch(await (await send(path + '?guide=game')).text(), /name="teamPlan"/u);
  const scopeId = store.missions.saveScope(project, { ...scope, agentIds: [...scope.agentIds, studioLead.id] });
  for (const [id, guide] of Object.entries(creativeGuides)) {
    const form = await (await send(path + '?guide=' + id)).text();
    assert.ok(form.includes(guide.question));
    assert.ok(form.includes('name="delegate" value="' + id + '"'));
    assert.match(form, /name="teamPlan" value="yes" checked/u);
    const selected = [...form.matchAll(/name="role-([^"]+)" value="yes" checked/gu)].map(m => m[1]);
    assert.deepEqual(selected, guide.team.map(([role]) => role));
    for (const role of selected) assert.equal(form.split('name="role-' + role + '"').length, 2);
  }
  assert.doesNotMatch(await (await send(path)).text(), /value="yes" checked/u);
  assert.equal(store.missions.list(project).length, 0);
  let location;
  if (screen) {
    await screen.goto(origin + canvas);
    const [team] = await Promise.all([screen.context().waitForEvent('page', { timeout: 8000 }),
      screen.getByRole('link', { name: guideId === 'audience' ? 'Find your first audience' : 'Plan with the team' }).tap()]);
    team.setDefaultTimeout(7000);
    if (guideId === 'audience') assert.equal(await team.getByLabel(/assign the work/u).isChecked(), true);
    await team.getByRole('link', { name: 'Playable film', exact: true }).tap();
    assert.equal(await team.getByLabel('Your question').inputValue(), creativeGuides.interactive.question);
    if (guideId !== 'interactive') await team.getByRole('link', { name: guide.name, exact: true }).tap();
    assert.equal(await team.getByLabel('Your question').inputValue(), guide.question);
    assert.equal(await team.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await team.locator('input[name^="role-"]:checked').count(), guide.team.length);
    const firstMember = team.locator('input[name="role-' + guide.team[0][0] + '"]');
    await firstMember.uncheck();
    assert.deepEqual(await team.evaluate(() => [...new FormData(document.querySelector('#guided-question')).keys()]
      .filter(name => name.startsWith('role-'))), guide.team.slice(1).map(([id]) => 'role-' + id));
    await firstMember.check();
    await team.getByLabel(/assign the work/u).setChecked(delegate);
    // The Canvas can move on while another tab keeps the original brief open.
    await screen.bringToFront();
    const later = 'A second idea <outside the lift>.';
    await screen.locator('#lc-text').fill(later);
    await screen.locator('[data-send]').tap();
    await screen.locator('[data-empty]').getByText(later, { exact: true }).waitFor();
    assert.ok(!(await screen.getByRole('link', { name: 'Plan with the team' }).getAttribute('href')).includes(requestId));
    await team.bringToFront();
    await team.getByRole('button', { name: 'Draft Canvas question' }).tap();
    await team.waitForURL('**/missions/*');
    location = new URL(team.url()).pathname;
  } else {
    location = await post(path, { scopeId, requestId: randomUUID(), question: guide.question, focus: guide.focus, teamPlan: 'yes',
      guide: guideId, ...(delegate && { delegate: guideId }),
      ...Object.fromEntries(guide.team.map(([role]) => ['role-' + role, 'yes'])) });
  }
  const mission = () => store.missions.details(project, location.split('/').at(-1));
  assert.equal(mission().state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.deepEqual(mission().tasks.map(item => item.specialist), [...(delegate ? [findSpecialist(guide.lead).name] : []),
    ...guide.team.map(([role]) => findSpecialist(role).name), studioLead.name]);
  await post(location + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  for (let i = 0; i < mission().tasks.length * 2; i++) {
    await worker.tick();
    await runner.stop();
  }
  const { complete, tasks } = mission();
  assert.equal(complete, true, JSON.stringify(tasks.map(task => [task.run_state, task.last_error, task.answer?.slice(0, 140)])));
  if (scratchRoot) for (const task of tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    assert.equal(task.model_digest, await backend.installedDigest());
  }
  assert.deepEqual(packets.at(-1).canvasReply.replies.map(r => r.text), tasks.slice(0, -1).map(task => task.answer.slice(0, 1600)));
  const replies = packets.slice(0, -1);
  assert.ok(replies.every(p => p.sourcePost.text === brief && p.missionGoal === guide.question));
  assert.equal(packets.at(-1).canvasReply.focus, guide.focus);
  if (delegate) {
    for (const option of JSON.parse(tasks.at(-1).lead_proposal).options) {
      assert.deepEqual(option.tasks.map(task => task.action), ['plan']);
    }
    const detail = await (await send(location)).text();
    assert.match(detail, /Handoff order/u);
    assert.ok(detail.includes('Check both plans against your brief</summary>'));
    assert.ok(detail.split('Check both plans against your brief</summary>')[1].split('</details>')[0].includes(brief));
    assert.ok(detail.includes('From ' + tasks[1].specialist));
    const activity = await (await send(canvas + '/feed')).json();
    assert.ok(activity.posts.includes(location + '#task-' + tasks[0].id));
    assert.ok(activity.posts.includes('Assigned by '));
    assert.ok(activity.posts.includes('Follows '));
    assert.ok(!tasks[0].answer.includes('— {'));
    const comparison = packets.at(-1).canvasReply;
    assert.equal(comparison.text, brief);
    assert.deepEqual(Object.keys(comparison).slice(-2), ['text', 'focus']);
    assert.deepEqual(replies[0].crew.map(item => item.role), tasks.slice(1, -1).map(task => task.specialist));
    for (const [i, task] of tasks.slice(1, -1).entries()) {
      const fields = Object.keys(replies[i + 1]);
      assert.ok(fields.indexOf('sourcePost') > fields.indexOf('delegatedTask'));
      const job = replies[i + 1].delegatedTask;
      assert.equal(job.lead, tasks[0].specialist);
      assert.ok(tasks[0].answer.includes(task.specialist + ' — ' + job.assignment));
      assert.deepEqual(job.previous, i ? { author: tasks[i].specialist, text: tasks[i].answer.slice(0, 1600),
        excerpt: tasks[i].answer.length > 1600 } : undefined);
    }
  } else assert.ok(replies.every(p => !p.crew && !p.delegatedTask && !p.priorHandoff));
  if (model) for (const task of tasks) t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 210));
  const next = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '0' });
  assert.equal(store.missions.details(project, next.split('/').at(-1)).state, 'draft');
  if (guideId === 'audience') {
    const proposed = JSON.parse(tasks.at(-1).lead_proposal).options;
    for (const option of proposed) {
      assert.ok(brief.includes(option.briefCue));
      assert.ok(option.campaign.positioning.startsWith('“' + option.briefCue + '” '));
      assert.match(option.campaign.goal, /Find it in the brief or revise the pitch\./u);
    }
    const open = path => base + '/marketing?fromPlan=' + path.split('/').at(-1);
    const current = () => store.marketing.details(project).brief;
    const other = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '1' });
    assert.equal((await send(open(location))).status, 404);
    assert.equal((await send(open(next) + '&revision=' + randomUUID())).status, 400);
    const alien = store.createProject({ title: 'Other', description: 'Other.', creator: 'Studio', media: 'film' });
    assert.equal((await send(open(next).replace(project, alien))).status, 404);
    const staged = await (await send(open(next))).text();
    if (!model) assert.ok(staged.includes('Fans of &lt;quiet suspense&gt;') && !staged.includes('Fans of <quiet suspense>'));
    assert.equal(current(), undefined);
    const expected = proposed[0].campaign;
    const mine = { ...expected, audience: 'My first audience' };
    if (screen) {
      await screen.goto(origin + next);
      await screen.getByRole('link', { name: 'Review campaign brief' }).tap();
      const form = screen.locator('#campaign-brief');
      for (const [field, value] of Object.entries(expected)) assert.equal(await form.locator('[name=' + field + ']').inputValue(), value);
      assert.ok(await form.locator('[name=goal]').evaluate(field => field.scrollHeight <= field.clientHeight));
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await form.locator('[name=audience]').fill(mine.audience);
      await Promise.all([screen.waitForNavigation(), form.getByRole('button', { name: 'Save brief' }).tap()]);
      await screen.goto(origin + open(other));
      assert.equal(await form.locator('[name=audience]').inputValue(), mine.audience);
      assert.ok((await form.innerText()).includes(proposed[1].campaign.audience));
    } else await post(base + '/marketing/brief', { ...mine, version: '0' });
    assert.equal((await send(base + '/marketing/brief', { ...proposed[1].campaign, version: '0' })).status, 409);
    assert.deepEqual({ ...current() }, { ...mine, version: 1 });
    assert.equal(store.marketing.details(project).revisions.length, 0);
    if (model) t.diagnostic(JSON.stringify(proposed.map(o => o.campaign)));
  }
  if (guideId === 'interactive') {
    const first = next.split('/').at(-1);
    const otherPlan = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '1' });
    const second = otherPlan.split('/').at(-1);
    const editor = base + '/content/playable-film';
    const open = editor + '?fromPlan=' + first;
    const missionPage = await (await send(next)).text();
    assert.ok(missionPage.includes(open));
    assert.equal((await send(editor + '?fromPlan=' + mission().id)).status, 404);
    assert.equal((await send(open + '&render=' + randomUUID())).status, 400);
    const alien = store.createProject({ title: 'Other', description: 'Other.', creator: 'Studio', media: 'film' });
    assert.equal((await send(open.replace(project, alien))).status, 404);
    const a = store.missions.playableProposal(project, first);
    const b = store.missions.playableProposal(project, second);
    assert.equal(a.brief, brief);
    assert.deepEqual([a.option, a.mode, b.option, b.mode], [0, 'after', 1, 'during']);
    assert.deepEqual(a.choices, b.choices);
    const staged = await (await send(open)).text();
    assert.ok(staged.includes('name="scene-s3-label"'));
    assert.ok(!staged.includes('Create private revision'));
    assert.equal(store.playableFilms.draft(project), null);
    if (model) {
      t.diagnostic(JSON.stringify({ opening: a.opening, choices: a.choices, waitChoice: a.waitChoice }));
      assert.match(a.choices[a.waitChoice - 1]?.outcome ?? '', /moon|night/iu);
      assert.match(a.choices[2 - a.waitChoice].outcome, /sunrise|dawn/iu);
    } else {
      assert.ok(staged.includes('Ring &lt;once&gt;'));
      assert.ok(!staged.includes('Ring <once>'));
      const save = { title: 'Night shift', version: '0', opening: 's1', intent: 'save',
        'scene-s1-label': 'My opening', 'scene-s2-label': 'Dawn', 'scene-s3-label': 'Moon', 'scene-s1-choice-0': 'Ring',
        'scene-s1-target-0': 's2', 'scene-s1-choice-1': 'Wait', 'scene-s1-target-1': 's3',
        'scene-s1-wait': '2', 'scene-s1-timing': 'after', 'scene-s1-seconds': '4' };
      if (browser) {
        const page = browser.contexts()[0].pages()[0];
        await page.goto(origin + next);
        await page.getByRole('link', { name: 'Open in playable film editor' }).click();
        assert.equal(await page.locator('[name="scene-s1-choice-0"]').inputValue(), 'Ring <once>');
        assert.equal(await page.locator('[name="scene-s1-wait"]').inputValue(), '2');
        assert.equal(await page.locator('[name="scene-s1-timing"]').inputValue(), 'after');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.locator('[name="scene-s1-label"]').fill('My opening');
        await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).click()]);
      } else await post(open, save);
      const draft = () => store.playableFilms.draft(project);
      assert.deepEqual(draft().direction, a);
      const saved = draft();
      const alternate = await (await send(editor + '?fromPlan=' + second)).text();
      assert.ok(alternate.includes('value="My opening"'));
      assert.deepEqual(draft(), saved);
      assert.equal((await send(open, save)).status, 409);
      await post(editor, { ...save, version: '1', title: 'My cut', direction: 'forged' });
      assert.deepEqual(draft().direction, a);
      await post(editor, { ...save, version: '2', detachPlan: 'yes' });
      assert.equal(draft().direction, undefined);
      const detached = await (await send(editor)).text();
      assert.ok(detached.includes('value="My opening"'));
      assert.ok(!detached.includes('Chosen plan ·'));
    }
  }
  assert.equal(store.catalog().length, 0);
  if (!model) {
    const latest = store.latestStandaloneBrief(project);
    // A full page of questions must not push the last brief out of the guide.
    for (let index = 0; index < 30; index++) {
      await post(path, { scopeId, requestId: randomUUID(), question: 'Question ' + index, 'role-editor': 'yes' });
    }
    assert.ok(store.conversation(project).recent.every(post => post.kind !== 'brief'));
    const feed = await (await send(canvas + '/feed')).json();
    assert.ok(feed.firstSteps.includes('/brief/' + latest.id + '?guide=' + (game ? 'game' : 'film')));
    assert.ok((await (await send(canvas)).text()).includes(feed.firstSteps));
  }
}
