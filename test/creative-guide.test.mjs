import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { creativeGuides, delegationReport } from '../src/creative-guide.mjs';
import { playableComparison, studioLead } from '../src/lead-review.mjs';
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
for (const guideId of Object.keys(creativeGuides)) {
  test(`the ${guideId} department lead delegates to the selected crew before the Main Studio Agent compares replies`,
    { timeout: 960_000 }, t => exercise(t, true, guideId));
}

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

async function exercise(t, delegate, guideId = 'film') {
  const guide = creativeGuides[guideId];
  const game = guideId === 'game';
  const store = openStudio(':memory:');
  const model = delegate ? process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT : process.env.GAMEBRAIN_TEST_GUIDE_OLLAMA;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const packets = [];
  const fixture = {
    provider: 'ollama', model: 'guided-team-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      let content = ['Hold a wide shot of the doors.', 'Cut to the bell as the motor stops.', 'Leave one beat of silence.'][packets.length - 1 - Number(delegate)];
      if (packet.crew) content = JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Plan one cue for ' + id])));
      if (packet.assignments && guideId === 'interactive') {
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
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'guided-specialists-fixture';
  const mediaRoot = await mkdtemp(join(tmpdir(), 'gamebrain-guide-film-'));
  const server = createStudioServer({ store, runner, accessKey: key,
    webBuilds: createWebBuilds({ storageDirectory: join(mediaRoot, 'web') }),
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
  const brief = {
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
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const screen = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    screen.setDefaultTimeout(7000);
    const [name, value] = cookie.split('=');
    await screen.context().addCookies([{ name, value, url: origin }]);
    await screen.goto(origin + canvas);
    const [team] = await Promise.all([screen.context().waitForEvent('page', { timeout: 8000 }),
      screen.getByRole('link', { name: 'Plan with the team' }).tap()]);
    team.setDefaultTimeout(7000);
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
    if (delegate) await team.getByLabel(/assign the work/u).check();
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
