import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasComparison, studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createPortableEngineRunner, portableSpecialist } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('Canvas advice becomes a separately approved mission and playable release', t => verifyReplyPlan(t));
test('A shared Canvas team plan compares independent replies and carries both into the approved browser build',
  t => verifyReplyPlan(t, null, true));
test('A forced comparison cannot assign build work to a planner even if a backend ignores the schema', () => {
  const comparison = canvasComparison([{ number: 1, actions: ['plan'] }, { number: 2, actions: ['build'] }], 'build');
  const option = { title: 'Plan it', goal: 'Map the cue', tradeoff: 'Fast', instructions: 'Check the timing.', assignment: 1 };
  assert.throws(() => comparison.proposal(JSON.stringify({ recommendation: 2, rationale: 'Time', actNow: { ...option, title: 'Build' },
    planFirst: option })), /eligible assignments/u);
});

const liveModel = process.env.GAMEBRAIN_TEST_CANVAS_REPLY_MODEL;
test('Live Ollama Canvas advice becomes a separately approved mission and playable release',
  { skip: !liveModel, timeout: 420_000 }, t => verifyReplyPlan(t, createOllamaBackend({
    model: liveModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN
  })));

const teamModel = process.env.GAMEBRAIN_TEST_CANVAS_TEAM_MODEL;
test('Installed Ollama specialists and Main Studio Agent plan a playable release from a shared question',
  { skip: !teamModel, timeout: 420_000 }, t => verifyReplyPlan(t, createOllamaBackend({
    model: teamModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN
  }), true));

async function verifyReplyPlan(t, live, team = false) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-canvas-reply-plan-')));
  const workspace = join(root, 'project');
  const state = join(root, 'studio');
  await Promise.all([mkdir(workspace), mkdir(state)]);
  const store = openStudio(join(state, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
  const { missions } = store;
  const source = '<!doctype html><title>Lantern Relay</title><button id="pulse">Send pulse</button><p id="status">Signal waiting.</p>' +
    '<script>document.querySelector("#pulse").onclick = () => { document.querySelector("#status").textContent = "Lantern lit."; };</script>';
  await writeFile(join(workspace, 'scene.html'), source);
  await writeFile(join(workspace, 'export.mjs'), `import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
await copyFile('scene.html', join(process.argv[2], 'index.html'));
`);
  const host = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
  const build = [{ tool: 'node', args: ['export.mjs', '{output}'] }];
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Lantern Browser Toolkit', version: process.versions.node,
    inputs: ['scene.html', 'export.mjs'], profiles: { [host]: {
      webExport: true, probe: { tool: 'node', args: ['--version'], line: process.version }, build
    } } }));
  const advice = 'Reveal the lantern cue immediately after the player sends a pulse.';
  const focus = live
    ? 'Use the exact words of the visible response recommended in the QA reply. Give one option with a single Build task for the registered portable browser export. Give a distinct second option to prepare a playtest with the QA & Playtest Lead. Keep the cue readable with audio muted.'
    : 'Keep the cue readable with audio muted.';
  const planned = [];
  const backend = {
    provider: 'ollama', model: live?.model ?? 'reply-plan:fixture',
    installedDigest: live?.installedDigest ?? (async () => 'a'.repeat(64)),
    async complete(request) {
      const { messages, format } = request;
      const packet = JSON.parse(messages[1].content);
      if (packet.assignments) {
        planned.push(packet);
        assert.ok(format);
        assert.match(messages[0].content, team ? /team replies as advisory evidence/u : /Canvas reply as advisory evidence/u);
      }
      if (live) return live.complete(request);
      let content = messages[0].content.includes('Gameplay Designer') ? 'Keep the color change visible until the next pulse.' : advice;
      if (packet.assignments) {
        const portable = packet.assignments.find(item => item.agentId === portableSpecialist.id);
        const qa = packet.assignments.find(item => item.roleId === 'qa-playtest-lead');
        const actNow = { title: 'Build the lantern cue', goal: 'Export a playable browser build with a visible lantern response.',
          tradeoff: 'Testing the player now gives fast feedback.', assignment: portable.number,
          instructions: 'Build the approved browser export with the lantern cue.' };
        const planFirst = { title: 'Review the cue first', goal: 'Describe a reproducible playtest from the reply.',
          tradeoff: 'Plan the proof before using build capacity.', assignment: qa.number, instructions: 'Write one check with audio muted.' };
        if (team) {
          assert.deepEqual(format.properties.actNow.properties.assignment.enum, [portable.number]);
          assert.ok(!format.properties.planFirst.properties.assignment.enum.includes(portable.number));
        }
        content = JSON.stringify({ recommendation: 1, rationale: 'Use a silent visual cue in the existing playable export.',
          ...(team ? { actNow, planFirst } : { options: [actNow, planFirst].map(({ assignment, instructions, ...item }, index) =>
            ({ ...item, tasks: [{ assignment, action: index ? 'plan' : 'build', instructions }] })) }) });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }),
    portableEngine: createPortableEngineRunner({ jobs: store.portableEngines, webBuilds,
      outputRoot: join(state, 'portable-packages'), tools: new Map([['node', process.execPath]]) }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const accessKey = 'canvas-reply-plan-studio-fixture';
  const server = createStudioServer({ store, runner, accessKey, webBuilds }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signedIn = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, Cookie: signedIn ? cookie : '' },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers;
  }
  async function finishTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
  }
  cookie = (await post('/studio/sign-in', { key: accessKey })).get('set-cookie').split(';')[0];
  const description = { title: 'Lantern Relay', media: 'game', creator: 'Studio', description: 'A quiet puzzle with a visual cue.' };
  const project = store.createProject(description);
  const other = store.createProject({ ...description, title: 'Different project' });
  const base = '/studio/projects/' + project;
  const scope = { workspace, mode: 'yolo', agentIds: [studioLead.id, specialistConsultant.id, portableSpecialist.id], actions: ['plan', 'build'] };
  const scopeId = missions.saveScope(project, scope);
  const brief = 'The player learns the beacon route by sending a pulse.';
  const briefId = store.postBrief(project, { id: randomUUID(), brief });
  const precedingQuestion = team ? 'The existing game displays "Lantern lit." after Send pulse. How can a player recognize that cue with no sound? Include the exact message in one short recommendation from your role.' : live
    ? 'Recommend the exact visible acknowledgement "Lantern lit." after Send pulse, then describe one way to test it with audio muted. Keep the answer to two short sentences.'
    : 'What makes the visual signal clear to a first-time player?';
  async function withPhone(check, signedIn = true) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      if (signedIn) await page.context().addCookies([{ name, value, url: origin }]);
      await check(page);
    } finally { await browser.close(); }
  }
  const questionPath = base + '/conversation/question/brief/' + briefId;
  const questionFields = { scopeId, requestId: randomUUID(), question: precedingQuestion,
    ...(team && { 'role-gameplay-designer': 'yes', teamPlan: 'yes', focus, compareAction: 'build' }), 'role-qa-playtest-lead': 'yes' };
  let questionLocation;
  if (team && process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + questionPath);
      questionFields.requestId = await page.locator('input[name=requestId]').inputValue();
      await page.getByLabel('Your question').fill(precedingQuestion);
      for (const [department, specialist] of [['Game Systems', 'Gameplay Designer'], ['QA & Playtest', 'QA & Playtest Lead']]) {
        await page.getByText(department, { exact: true }).click();
        await page.getByLabel(specialist, { exact: true }).check();
      }
      await page.getByLabel('Ask the Main Studio Agent to compare replies').check();
      await page.getByLabel('Planning focus for the Main Studio Agent').fill(focus);
      await page.getByLabel('Mission comparison').selectOption('build');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Send Canvas question' }).click();
      await page.getByRole('heading', { name: 'Canvas team plan', level: 1 }).waitFor();
      questionLocation = new URL(page.url()).pathname;
    });
  } else questionLocation = (await post(questionPath, questionFields)).get('location');
  const replyMissionId = questionLocation.split('/').at(-1);
  assert.equal((await post(questionPath, questionFields)).get('location'), questionLocation);
  if (team) {
    assert.equal((await send(questionPath, { ...questionFields, teamPlan: 'no' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, focus: 'Different goal' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, compareAction: '' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, requestId: randomUUID(), compareAction: 'render' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, requestId: randomUUID(), 'role-gameplay-designer': 'no' })).status, 400);
    await finishTask();
    assert.equal(planned.length, 0);
    const [first] = missions.details(project, replyMissionId).tasks;
    assert.equal((await send(base + '/conversation/plan/' + first.id, { teamPlan: 'yes', scopeId, requestId: randomUUID() })).status, 409);
  }
  await finishTask();
  const replies = missions.details(project, replyMissionId).tasks.filter(task => task.agent_id === specialistConsultant.id);
  const reply = replies.find(task => task.specialist === 'QA & Playtest Lead');
  assert.equal(reply.run_state, 'completed', reply.last_error ?? reply.answer);
  if (live && !team) assert.match(reply.answer, /lantern lit\./iu);
  else if (live) assert.equal(replies.length, 2);
  else assert.equal(reply.answer, advice);
  const planRoute = base + '/conversation/plan/' + reply.id;
  assert.equal((await send(planRoute.replace(project, other))).status, 404);
  assert.equal((await send(planRoute, {}, false)).status, 401);
  assert.equal((await send(planRoute, { scopeId: randomUUID(), requestId: randomUUID(), focus })).status, 409);

  const fields = { scopeId, requestId: randomUUID(), focus };
  let planPath;
  if (team) {
    planPath = questionLocation;
    assert.equal(replies.length, 2);
    assert.match(await (await send(planRoute)).text(), /Compare all 2 replies/u);
  } else if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Plan from this reply' }).click();
      await page.getByText(reply.answer, { exact: true }).waitFor();
      await page.getByLabel('Planning focus').fill(focus);
      fields.requestId = await page.locator('input[name=requestId]').inputValue();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Request mission options' }).click();
      await page.getByRole('heading', { name: 'Plan from Canvas reply', level: 1 }).waitFor();
      planPath = new URL(page.url()).pathname;
    });
  } else planPath = (await post(planRoute, fields)).get('location');
  const planId = planPath.split('/').at(-1);
  if (!team) {
    assert.equal((await post(planRoute, fields)).get('location'), planPath);
    assert.equal((await send(planRoute, { ...fields, focus: 'Changed focus' })).status, 409);
  }
  assert.equal(missions.details(project, planId).state, 'ready');
  assert.deepEqual(store.browserBuildJobs.list(project), []);
  await finishTask();
  if (team) {
    assert.deepEqual(planned[0]?.canvasReply, { author: 'You', text: brief, focus,
      question: precedingQuestion, sourceExcerpt: false, replies: replies.map(task => ({ author: task.specialist, text: task.answer, excerpt: false })) });
    assert.deepEqual(planned[0].reports, []);
  } else assert.deepEqual(planned[0]?.canvasReply, { author: 'QA & Playtest Lead', text: reply.answer, focus, precedingQuestion });
  assert.equal(planned[0].brief, brief);
  const planningTask = missions.details(project, planId).tasks.at(-1);
  assert.equal(planningTask.run_state, 'completed', planningTask.last_error ?? planningTask.answer);
  const proposal = JSON.parse(planningTask.lead_proposal);
  const buildIndex = proposal.options.findIndex(candidate => candidate.tasks.length === 1
    && candidate.tasks[0].agentId === portableSpecialist.id && candidate.tasks[0].action === 'build');
  assert.ok(buildIndex >= 0, JSON.stringify(proposal.options));
  if (team) assert.deepEqual(proposal.options.map(option => option.tasks.map(task => task.action)), [['build'], ['plan']]);
  if (live) {
    for (const task of [...replies, planningTask]) {
      assert.equal(task.local_model, live.model);
      assert.match(task.model_digest, /^[a-f0-9]{64}$/u);
    }
    assert.equal(reply.model_digest, planningTask.model_digest);
    assert.match(JSON.stringify(proposal.options[buildIndex]), /lantern lit\./iu);
    t.diagnostic(`Ollama ${live.model} at ${reply.model_digest} produced ${replies.length} specialist handoff(s) and the options ${proposal.options.map(o => o.title).join(' / ')}. ${proposal.rationale}`);
  }
  const option = planPath + '/tasks/' + planningTask.id + '/proposal';
  const selection = { option: String(buildIndex) };
  assert.match(await (await send(base)).text(), /Compare mission options/u);
  assert.match(await (await send(base + '/canvas')).text(), /This worker builds the existing source/u);
  missions.saveScope(project, { ...scope, actions: ['plan'] });
  assert.equal((await send(option, selection)).status, 409);
  missions.saveScope(project, scope);
  let workPath;
  if (team && process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + base + '/canvas');
      await page.locator('[data-state]', { hasText: /^Live$/u }).waitFor();
      const row = page.locator(`[data-post="handoff-${planningTask.id}"]`);
      const buildOption = row.locator('[data-option="0"]');
      await page.locator('#lc-text').fill('Keep this unsent thought.');
      await row.locator('[data-option="1"] summary').tap();
      await buildOption.locator('summary').tap();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await buildOption.getByRole('button', { name: 'Draft this mission' }).tap();
      await page.getByText('Mission drafted for review.', { exact: false }).waitFor();
      const linked = buildOption.getByRole('link', { name: 'Open mission' });
      await linked.waitFor();
      workPath = await linked.getAttribute('href');
      assert.equal(new URL(page.url()).pathname, base + '/canvas');
      assert.equal(await page.locator('#lc-text').inputValue(), 'Keep this unsent thought.');
      assert.equal(await row.locator('details[open]').count(), 2);
      await page.goto(origin + planRoute);
      assert.equal(await page.getByLabel('Mission comparison').isVisible(), false);
      await page.getByLabel('Compare all 2 replies').check();
      await page.getByLabel('Mission comparison').selectOption('build');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    });
  } else workPath = (await post(option, selection)).get('location');
  const workId = workPath.split('/').at(-1);
  assert.equal((await post(option, selection)).get('location'), workPath);
  const repeat = await fetch(origin + option, { method: 'POST', headers: { Origin: origin, Cookie: cookie, Accept: 'application/json' },
    body: new URLSearchParams(selection), redirect: 'error' });
  assert.deepEqual(await repeat.json(), { id: workId, existing: true });
  const work = missions.details(project, workId);
  assert.equal(work.state, 'draft');
  assert.equal(work.proposal.mission_id, planId);
  if (team) {
    assert.equal(work.canvasReplyPlan.source.postId, briefId);
    assert.deepEqual(work.canvasReplyPlan.team.replies.map(r => r.postId), replies.map(r => r.id));
  } else assert.equal(work.canvasReplyPlan.source.postId, reply.id);
  assert.deepEqual(JSON.parse(work.tasks[0].input).portable.commands.build, build);
  const workPage = await (await send(workPath)).text();
  assert.match(workPage, team ? /Team replies · 2/u : /Source Canvas reply/u);
  assert.match(workPage, /This worker builds the existing source/u);
  assert.equal(await worker.tick(), false);
  await post(workPath + '/authorize', { mode: 'yolo', reviewed: work.reviewKey });
  await finishTask();
  const [completed] = missions.details(project, workId).tasks;
  assert.equal(completed.run_state, 'completed', completed.answer);
  const [saved] = store.browserBuildJobs.list(project);
  await post(base + '/revisions', { browserBuildId: saved.id, destination: 'browser', label: 'Lantern cue', notes: 'Reviewed browser export.' });
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.mission_id, workId);
  const revisionRoute = base + '/revisions/' + revision.id;
  const player = await (await send(revisionRoute + '/play')).text();
  const [, entry] = /src="(\/screen-assets\/[A-Za-z0-9_-]+\/)"/u.exec(player) ?? [];
  assert.ok(entry);
  const privateEntry = await send(entry + 'index.html');
  assert.equal(privateEntry.status, 200);
  assert.equal(await privateEntry.text(), source);
  assert.equal((await send(revisionRoute + '/publish', {})).status, 409);
  await post(revisionRoute + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'The visual cue is readable with audio muted.' });
  await post(revisionRoute + '/publish', {});
  const release = store.catalog()[0].id;
  assert.equal(await (await send('/play-assets/' + release + '/index.html', undefined, false)).text(), source);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + '/releases/' + release + '/play');
      const game = page.frameLocator('iframe');
      await game.getByRole('button', { name: 'Send pulse' }).tap();
      await game.getByText('Lantern lit.', { exact: true }).waitFor();
    }, false);
  }
}
