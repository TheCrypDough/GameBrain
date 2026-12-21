import { roleSkill } from '../src/role-skills.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { councilRubric, councilSpecialist, councilChoice, councilScorePairs, councilScoreLine, judgment } from '../src/review-council.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createAutomaticRevisionReview, createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('two blind readings assess one checked version and produce an unauthorized improvement draft', t=>checkDraft(t));
const localModel=process.env.GAMEBRAIN_TEST_COUNCIL_MODEL;
test('a local OpenBot council checks the same revision without authorizing its draft',
  {skip:!localModel,timeout:420_000}, t=>checkDraft(t,localModel));

async function checkDraft(t,live) {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-council-')));
  const sourceDirectory = join(workspace, 'exports');
  const storageDirectory = join(workspace, 'stored');
  await mkdir(sourceDirectory);
  const html = '<!doctype html><title>Tide Gate</title><h1>Check the gate.</h1>' +
    '<button onclick="this.textContent=\'Clue discovered\'">Inspect</button>';
  await writeFile(join(sourceDirectory, 'index.html'), html);
  const webBuilds = createWebBuilds({ sourceDirectory, storageDirectory });
  const database = join(workspace, 'studio.sqlite');
  const store = openStudio(database);
  const model = 'council-fixture:7b';
  const chats = [];
  const qa = 'qa-scope-agent';
  const producer = 'gamebrain-ollama-producer';
  const provider = !live && createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') {
      return response.end(JSON.stringify({ models: [{ name: model, size: 1, digest: 'a'.repeat(64) }] }));
    }
    if (request.url === '/api/show') {
      request.resume();
      return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const requestBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    chats.push(requestBody);
    const { assignments } = JSON.parse(requestBody.messages[1].content);
    const ratings = Object.fromEntries(Object.keys(councilRubric).map(key =>
      [key, key === 'clarity' ? { assessment: `owner-${chats.length}`, observation: `Judge ${chats.length} saw the missing clue in the owner’s note.` }
        : { assessment: 'unrated', observation: 'No evidence in the owner notes.' }]));
    const task = (agent, action, instructions) => ({
      assignment: assignments.find(item => item.agentId === agent).number, action, instructions
    });
    const result = assignments ? {
      recommendation: 1, focus: 'clarity',
      options: [
        { title: 'Retest the tide gate clue', goal: 'A new player can identify the opening clue.', tradeoff: 'Smallest check.',
          tasks: [task(qa, 'test', 'On a new build, verify the opening clue is visible before reaching the gate.')] },
        { title: 'Design a clearer opening', goal: 'Compare two ways to teach the player.', tradeoff: 'More design time.',
          tasks: [task(producer, 'plan', 'Describe two opening beats and how to verify player comprehension.')] }
      ]
    } : ratings;
    response.end(JSON.stringify({ done: true, done_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(result) } }));
  }).listen(0, '127.0.0.1');
  if (provider) await once(provider, 'listening');
  let at = Date.now();
  const local = live && createOpenBotTextBackend({backend:createLmStudioModel({model:live}),
    scratchRoot:join(workspace,'bridge'),executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE});
  const localText = live ? createLocalTextRunner({jobs:store.ollamaJobs,clock:()=>at,backend:{
    ...local, async complete(request) { chats.push(request); return local.complete(request); }
  }}) : createOllamaRunner({ jobs: store.ollamaJobs, model, clock: () => at,
    address: `http://127.0.0.1:${provider.address().port}` });
  const runner = createProductionRunner({ openBot: { async listAgents() { return [{ id: qa, name: 'QA', actions: ['test'] }]; } }, localText });
  const accessKey = 'local-review-council-fixture';
  const server = createStudioServer({ store, runner, accessKey, webBuilds }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    if (provider) await new Promise(resolve => provider.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, body) => fetch(origin + path, { method: body ? 'POST' : 'GET', body: body && new URLSearchParams(body),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  async function post(path, body) {
    const response = await send(path, body);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Tide Gate', media: 'game', creator: 'GameBrain', description: 'A browser puzzle.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  const old = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html.replace('Clue discovered', 'Gate is shut')) }],
    build => store.addRevision(project, { label: 'v0.1', destination: 'browser', notes: 'Earlier build.' }, null, null, build));
  store.review(project, old, { reviewer: 'Creator', evidence: 'Confirmed the opening.', decision: 'accepted' });
  const earlier = store.publish(project, old);
  store.addFeedback(earlier, 'Audience note for the earlier revision only.');
  await post(`${base}/revisions`, { label: 'v0.2', destination: 'browser', notes: 'Candidate build.', webBuildFolder: '.' });
  const current = store.projectDetails(project).revisions.find(revision => revision.label === 'v0.2').id;
  const revision = `${base}/revisions/${current}`;
  const councilPath = `${revision}/council`;
  const observations = 'A first-time player reached the gate without seeing the opening clue.';
  const otherRevision = store.addRevision(other, { label: 'v0.1', destination: 'external',
    url: 'https://example.test/other', notes: 'Unrelated project.' });
  const compareIndex = base + '/comparisons';
  const criterion = 'Show an opening clue when the player inspects the gate.';
  const compareFields = { id: randomUUID(), baseline: old, candidate: current, criterion };
  assert.equal((await send(compareIndex, { ...compareFields, candidate: old })).status, 400);
  assert.equal((await send(compareIndex, { ...compareFields, candidate: otherRevision })).status, 404);
  const creatorReview = { verdict: 'candidate', observations: 'Only the candidate revealed the clue on inspection.' };
  let comparisonPath;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
      page.setDefaultTimeout(8000);
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Compare revisions', exact: true }).click();
      await page.getByLabel('Baseline').selectOption(old);
      await page.getByLabel('Candidate').selectOption(current);
      await page.getByLabel('What should both revisions do well?').fill(criterion);
      await page.getByRole('button', { name: 'Open comparison' }).click();
      await page.waitForURL(url => url.pathname.startsWith(compareIndex + '/'));
      comparisonPath = new URL(page.url()).pathname;
      const frames = page.locator('iframe');
      assert.equal(await frames.count(), 2);
      const [left, right] = await Promise.all([frames.first().boundingBox(), frames.last().boundingBox()]);
      assert.ok(left.x + left.width < right.x);
      async function inspectGate(game, expected) {
        // The game DOM can be ready before Chromium routes pointers into the sandbox.
        // Wait for the game itself to see the pointer before testing a single click.
        const inspect = game.getByRole('button', { name: 'Inspect' });
        const until = Date.now() + 4000;
        let x = 8;
        do {
          assert.ok(Date.now() < until, 'The game must receive pointer movement before inspection');
          await inspect.hover({ position: { x, y: 8 } });
          x = x === 8 ? 12 : 8;
        } while (!await inspect.evaluate(button => button.matches(':hover')));
        await inspect.click();
        await game.getByText(expected, { exact: true }).waitFor();
      }
      await inspectGate(page.frameLocator('iframe').first(), 'Gate is shut');
      await inspectGate(page.frameLocator('iframe').last(), 'Clue discovered');
      await page.setViewportSize({ width: 390, height: 844 });
      const [top, bottom] = await Promise.all([frames.first().boundingBox(), frames.last().boundingBox()]);
      assert.ok(top.y + top.height < bottom.y);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByLabel('Verdict').selectOption(creatorReview.verdict);
      await page.getByLabel('What did you observe?').fill(creatorReview.observations);
      await page.getByRole('button', { name: 'Record verdict' }).click();
      await page.getByText(creatorReview.observations, { exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  } else {
    comparisonPath = await post(compareIndex, compareFields);
    assert.equal(await post(compareIndex, compareFields), comparisonPath);
    await post(comparisonPath, creatorReview);
  }
  const comparisonId = comparisonPath.split('/').at(-1);
  assert.equal((await fetch(origin + comparisonPath, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`/studio/projects/${other}/comparisons/${comparisonId}`)).status, 404);
  assert.equal((await send(comparisonPath, { ...creatorReview, verdict: 'baseline' })).status, 409);
  assert.equal(await post(comparisonPath, creatorReview), comparisonPath);
  const reopened = openStudio(database);
  try {
    const saved = reopened.comparisons.get(project, comparisonId);
    assert.equal(saved.baseline_id, old);
    assert.equal(saved.candidate_id, current);
    assert.equal(saved.observations, creatorReview.observations);
    assert.deepEqual(reopened.comparisons.forCouncil(other, otherRevision), []);
  } finally {
    reopened.close();
  }
  assert.match(await (await send(councilPath)).text(), /Creator comparisons included in the next review/u);
  const { missions } = store;
  const scope = { mode: 'mission', workspace, agentIds: [councilSpecialist.id, qa, producer], actions: ['plan', 'test'] };
  assert.equal((await send(councilPath, { observations })).status, 409);
  missions.saveScope(project, scope);
  assert.equal((await send(`/studio/projects/${other}/revisions/${current}/council`, { observations })).status, 404);
  const { build } = store.revisionWebBuild(project, current);
  const snapshot = join(storageDirectory, build.id, 'index.html');
  await writeFile(snapshot, html.replace('Check', 'Touch'));
  assert.equal((await send(councilPath, { observations })).status, 409);
  await writeFile(snapshot, html);
  const missionPath = await post(councilPath, { observations });
  const missionId = missionPath.split('/').at(-1);
  const draft = missions.details(project, missionId);
  assert.equal(draft.council.revision_id, current);
  assert.match(await (await send(missionPath)).text(), /Saved web build manifest · bytes checked/u);
  assert.equal((await send(`${missionPath}/tasks/${draft.tasks[0].id}/remove`, {})).status, 409);
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  await post(`${missionPath}/authorize`, { mode: 'mission', reviewed: draft.reviewKey });
  for (let index = 0; index < 6; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const done = missions.details(project, missionId);
  assert.equal(done.complete, true);
  const payloads = chats.map(chat => JSON.parse(chat.messages[1].content));
  assert.deepEqual(payloads[0], payloads[1]);
  const methods = ['audience-experience-judge','production-evidence-judge','improvement-council'].map(id => roleSkill(id).steps[0]);
  for (const [i, method] of methods.entries()) {
    assert.deepEqual(methods.filter(text=>chats[i].messages[0].content.includes(text)),[method]);
  }
  assert.equal(payloads[0].evidence.revision.id, current);
  assert.equal(payloads[0].evidence.observations, observations);
  assert.deepEqual(payloads[0].evidence.creatorComparisons, [{
    id: comparisonId, baseline: { id: old, label: 'v0.1' }, candidate: { id: current, label: 'v0.2' }, criterion, ...creatorReview
  }]);
  assert.equal(payloads[0].judges, undefined);
  assert.equal(payloads[0].scorePairs, undefined);
  const pairs=payloads[2].scorePairs;
  assert.equal(chats[2].format.properties.rationale,undefined);
  assert.deepEqual(chats[2].format.properties.focus.enum,Object.keys(councilRubric));
  const compared=await (await send(missionPath)).text();
  assert.match(compared,/Compare the judges/u);
  if (!live) {
    assert.deepEqual(pairs.clarity,{experience:1,evidence:2,relation:'different'});
    assert.deepEqual(pairs.craft,{experience:null,evidence:null,relation:'unrated'});
    assert.match(done.tasks[2].answer,/scores for Clarity and controls differ/u);
    assert.match(compared,/Compare the judges · 1 score differs/u);
    assert.match(compared,/the production judge gave 2\/5/u);
  }
  assert.deepEqual(payloads[2].audienceNotes, []);
  for(const [i,judge] of payloads[2].judges.entries()) assert.equal(judge.report,done.tasks[i].answer);
  assert.equal(payloads[2].judges.length,2);
  assert.ok(chats.every(chat => !chat.tools));
  assert.match(compared,/Judge’s reading/u);
  if (!live) assert.match(compared,/Unrated/u);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      for (const width of [375, 1280]) {
        const page = await browser.newPage({ viewport: { width, height: 812 }, hasTouch: width === 375 });
        page.setDefaultTimeout(8000);
        await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
        const writes = [];
        page.on('request', req => { if (req.method() !== 'GET') writes.push(req.method()); });
        await page.goto(origin + missionPath);
        const panel = page.locator('details.review').filter({ has: page.locator('summary', { hasText: 'Compare the judges' }) });
        const heading = panel.locator('summary');
        const lines = panel.getByRole('listitem');
        const toggle = () => width === 375 ? heading.tap() : heading.press('Enter');
        assert.equal(await panel.locator('ul').isVisible(), false);
        await toggle();
        await panel.locator('ul').waitFor({ state: 'visible' });
        assert.deepEqual(await lines.allTextContents(), Object.entries(pairs).map(([key, pair]) => councilScoreLine(key, pair)));
        assert.ok(await panel.evaluate(el => [el, el.parentElement, ...el.querySelectorAll('li,summary')].every(node =>
          node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().left >= 0 &&
          node.getBoundingClientRect().right <= window.innerWidth + 1)));
        await toggle();
        await panel.locator('ul').waitFor({ state: 'hidden' });
        assert.deepEqual(writes, []);
        await page.close();
      }
    } finally { await browser.close(); }
  }
  const option = `${missionPath}/tasks/${done.tasks[2].id}/proposal`;
  const selected = await post(option, { option: '0' });
  const next = missions.details(project, selected.split('/').at(-1));
  assert.equal(next.proposal.revision_id, current);
  assert.equal(next.state, 'draft');
  if (!live) assert.equal(next.tasks[0].agent_id, qa);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(`${revision}/publish`, {})).status, 409);

  if (live) {
    t.diagnostic('Private council '+JSON.stringify({pairs,draft:next.state,publication:'blocked',
      panel:done.tasks.map(task=>({answer:task.answer,error:task.last_error}))}));
    return;
  }
  store.review(project, current, { reviewer: 'Creator', evidence: 'Second playtest confirmed the diagnostic.', decision: 'accepted' });
  const released = store.publish(project, current);
  store.addFeedback(released, 'Audience note on the selected v0.2.');
  missions.saveScope(project, { ...scope, mode: 'yolo' });
  const followup = (await post(councilPath, { observations })).split('/').at(-1);
  const followupMission = missions.details(project, followup);
  assert.equal(followupMission.state, 'ready');
  assert.deepEqual(JSON.parse(followupMission.tasks[2].input).council.audienceNotes, ['Audience note on the selected v0.2.']);
  const external = store.addRevision(project, { label: 'External proof', notes: 'Package outside Studio.', destination: 'external',
    url: 'https://example.test/checked', missionId });
  const nextComparison = await post(compareIndex, { ...compareFields, id: randomUUID(), candidate: external });
  const withModel = await (await send(nextComparison)).text();
  assert.match(withModel, /Open destination[\s\S]*Recorded mission models[\s\S]*council-fixture:7b/u);
  assert.equal((withModel.match(/<iframe /gu) ?? []).length, 1);
}

test('a judge cannot rate a criterion with an unavailable basis', () => {
  const valid = Object.fromEntries(Object.keys(councilRubric).map(key =>
    [key, { assessment: 'unrated', observation: 'No evidence.' }]));
  for (const assessment of ['none-3', 'owner-0', 'owner-3', 'qa-3']) {
    const result = { ...valid, stability: { assessment, observation: 'Stability.' } };
    assert.throws(() => judgment({ qa: {} }, JSON.stringify(result)), /unavailable evidence/u);
  }
});

test('new revisions automatically reach the council under the saved execution mode and exact evidence', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-auto-council-')));
  const database = join(workspace, 'studio.sqlite');
  const buildStorage = join(workspace, 'builds');
  const webBuilds = createWebBuilds({ storageDirectory: buildStorage });
  const reviewMedia = createReviewMedia({ storageDirectory: join(workspace, 'media') });
  const store = openStudio(database);
  const { missions } = store;
  const producer = 'gamebrain-ollama-producer';
  const qa = 'fixture-qa';
  const packets = [];
  let at = Date.now();
  let available = true;
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: 'ollama', model: 'automatic-council-fixture', async installedDigest() {
      if (!available) throw new Error('Fixture model offline.');
      return 'e'.repeat(64);
    },
    async complete({ messages, format }) {
      const payload = JSON.parse(messages[1].content);
      packets.push({ payload, format });
      if (payload.assignments && payload.evidence.rescueSimulation) {
        const assignment = payload.assignments.find(item => item.agentId === producer).number;
        const plan = { recommendation: 1, rationale: 'Compare the pickup distance first.',
          steering: { assignment, measure: 'missed passes', tradeoff: 'Requires two runs.' },
          radius: { assignment, measure: 'time to each pickup', tradeoff: 'Requires two pickup settings.' } };
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(plan) } };
      }
      if (payload.assignments && payload.evidence.flightSimulation) {
        const assignment = payload.assignments.find(item => item.agentId === producer).number;
        const plan = { recommendation: 1, rationale: 'Start with the timing comparison.',
          steering: { assignment, measure: 'missed beacons', tradeoff: 'Needs two control sessions.' },
          timing: { assignment, measure: 'finish rate', tradeoff: 'Adds another timed run.' } };
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(plan) } };
      }
      const option = (agentId, action, title) => ({ title, goal: 'Verify the scene with a repeatable check.', tradeoff: 'One review pass.',
        tasks: [{ assignment: payload.assignments.find(item => item.agentId === agentId).number, action,
          instructions: 'Describe or execute one check of the saved revision.' }] });
      const content = payload.assignments ? { recommendation: 1, focus: 'engagement', options: [
        option(qa, 'test', 'Observe the opening'), option(producer, 'plan', 'Plan a screening')] }
        : Object.fromEntries(Object.keys(councilRubric).map(key => [key, { assessment: 'unrated', observation: 'Needs a screening.' }]));
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
    }
  } });
  const runner = createProductionRunner({ localText, openBot: { async listAgents() { return [{ id: qa, name: 'QA', actions: ['test'] }]; } } });
  const reviewOptions = { store, runner, reviewMedia, webBuilds, clock: () => at };
  const reviewNewRevision = createAutomaticRevisionReview(reviewOptions);
  const worker = createMissionWorker({ missions, runner, reviewNewRevision, clock: () => at });
  const accessKey = 'automatic-council-test-key';
  const app = createStudioServer({ store, accessKey, runner, webBuilds, reviewMedia,
    libraryFiles: createLibraryFiles({ storageDirectory: join(workspace, 'library') }),
    environmentScratchRoot: join(workspace, 'scratch') }).listen(0, '127.0.0.1');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    if (app.listening) await new Promise(resolve => app.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  await once(app, 'listening');
  const origin = `http://127.0.0.1:${app.address().port}`;
  let cookie = '';
  function send(path, fields) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const createProject = (title, media) => store.createProject({ title, media, creator: 'Fixture studio', description: 'Check automatic screening.' });
  const game = createProject('Harbor game', 'game');
  const film = createProject('Harbor film', 'film');
  const base = `/studio/projects/${game}`;
  const filmBase = `/studio/projects/${film}`;
  const notes = 'The opening should establish the harbor.';
  const html = '<!doctype html><title>Harbor</title><h1>Harbor scene</h1>';
  const candidate = (project, label) => webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }], build =>
    store.addRevision(project, { label, destination: 'browser', notes }, null, null, build));
  const before = await candidate(game, 'Before opting in');
  const agents = [councilSpecialist.id, producer, qa];
  const form = { workspace, mode: 'mission', agents: agents.join(', '), 'allow-plan': 'yes', 'allow-test': 'yes', automaticCouncil: 'yes' };
  assert.equal((await send(base + '/missions/scope', { ...form, agents: qa })).status, 400);
  const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base + '/missions#scope');
      await page.getByLabel('Workspace directory').fill(workspace);
      await page.locator('input[name=agents]').fill(form.agents);
      await page.getByLabel('Plan', { exact: true }).check();
      await page.getByLabel('Test', { exact: true }).check();
      await page.getByLabel('Review new revisions automatically').check();
      await page.getByRole('button', { name: 'Save execution scope' }).tap();
      await page.waitForFunction(() => document.querySelector('input[name=automaticCouncil]').defaultChecked);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally { await browser.close(); }
  } else await post(base + '/missions/scope', form);
  assert.equal(missions.scope(game).automaticCouncil, true);
  assert.equal(missions.automaticCouncilStatus(game, before), undefined);
  const next = await candidate(game, 'New private build');
  const secondConnection = openStudio(database);
  try { assert.equal(secondConnection.missions.nextAutomaticCouncil(at).revisionId, next); }
  finally { secondConnection.close(); }
  available = false;
  assert.equal(await worker.tick(), true);
  assert.match(missions.automaticCouncilStatus(game, next).message, /Waiting for the local council/u);
  assert.equal(await worker.tick(), false);
  available = true;
  at += 31_000;
  await Promise.all([reviewNewRevision(), reviewNewRevision()]);
  const [review] = missions.revisionCouncils(game, next);
  assert.equal(missions.revisionCouncils(game, next).length, 1);
  assert.equal(review.state, 'draft');
  assert.match(await (await send(base)).text(), /Open revision council mission/u);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(packets, []);
  const external = store.addRevision(game, { label: 'External link', destination: 'external', url: 'https://example.test/harbor', notes });
  const broken = await candidate(game, 'Changed bytes');
  const changed = store.revisionWebBuild(game, broken).build;
  await writeFile(join(buildStorage, changed.id, 'index.html'), html.replace('Harbor', 'Changed'));
  assert.equal(await worker.tick(), true);
  assert.equal(await worker.tick(), true);
  assert.equal(missions.automaticCouncilStatus(game, external).state, 'external');
  assert.equal(missions.automaticCouncilStatus(game, broken).state, 'held');
  assert.equal(missions.revisionCouncils(game, broken).length, 0);
  await post(base + '/missions/scope', { ...form, automaticCouncil: '' });
  const path = `${base}/missions/${review.id}`;
  const staleKey = missions.details(game, review.id).reviewKey;
  assert.equal((await send(path + '/authorize', { mode: 'mission', reviewed: staleKey })).status, 409);

  await post(filmBase + '/missions/scope', { ...form, mode: 'yolo' });
  const movie = join(workspace, 'harbor.mp4');
  if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') {
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=32x32:d=0.2',
      '-c:v', 'libx264', '-threads', '1', movie], { timeout: 15000, windowsHide: true });
  } else await writeFile(movie, Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex'));
  const preview = await reviewMedia.retainRender(movie);
  const movieRevision = store.addRevision(film, { label: 'First screening', destination: 'watch', notes }, null, preview);
  for (let step = 0; step < 6; step++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const [filmReview] = missions.revisionCouncils(film, movieRevision);
  const finished = missions.details(film, filmReview.id);
  assert.equal(finished.complete, true, JSON.stringify(finished.tasks.map(task => task.answer)));
  assert.deepEqual(packets[0].payload, packets[1].payload);
  const checked = packets[0].payload.evidence;
  assert.equal(checked.observations, null);
  assert.equal(checked.revisionNotes, notes);
  assert.deepEqual(checked.artifacts, [{ kind: 'Private video preview', sha256: preview.sha256, bytes: preview.size, verifiedNow: true }]);
  assert.deepEqual(packets[0].format.properties.clarity.properties.assessment.enum, ['unrated']);
  assert.equal(packets[2].payload.judges.length, 2);
  const proposal = await post(`${filmBase}/missions/${filmReview.id}/tasks/${finished.tasks[2].id}/proposal`, { option: '0' });
  assert.equal(missions.details(film, proposal.split('/').at(-1)).state, 'draft');
  assert.equal((await send(`${filmBase}/revisions/${movieRevision}/publish`, {})).status, 409);

  await t.test('both judges and the improvement council receive the flight simulation without rating permissions', async () => {
    await post(base + '/missions/scope', { ...form, mode: 'yolo' });
    const path = base + '/content/environment';
    const saved = await post(path, { title: 'Breakwater', timeline: JSON.stringify(environmentDefaults) });
    const version = new URL(saved, origin).searchParams.get('timeline');
    const play = await post(path + '/' + version + '/browser', { label: 'Test course', flightGame: 'yes', courseTitle: 'Relay',
      courseGates: '[[3,0],[3,8],[12,8],[12,0]]', coursePace: 'expert', portable: 'yes' });
    const revisionId = play.split('/').at(-2);
    packets.length = 0;
    for (let step = 0; step < 6; step++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 4000;
    }
    const [council] = missions.revisionCouncils(game, revisionId);
    const session = missions.details(game, council.id);
    assert.ok(session.complete, JSON.stringify(session.tasks.map(task => task.answer)));
    const proposed = JSON.parse(session.tasks[2].lead_proposal);
    assert.match(proposed.options[0].title, /Compare 21 s with 28 s/u);
    assert.match(proposed.options[1].title, /single-key and eight-direction/u);
    assert.equal(proposed.options[1].tasks[0].action, 'plan');
    assert.equal(packets.length, 3);
    const { flightSimulation, artifacts } = packets[0].payload.evidence;
    assert.equal(flightSimulation.manifestSha256, artifacts[0].sha256);
    assert.equal(flightSimulation.results.length, 2);
    assert.equal(flightSimulation.results[1].reached, 4);
    for (const request of packets) assert.deepEqual(request.payload.evidence.flightSimulation, flightSimulation);
    for (const judge of packets.slice(0, 2)) {
      for (const rating of Object.values(judge.format.properties)) assert.deepEqual(rating.properties.assessment.enum, ['unrated']);
    }
    const html = await (await send(base + '/missions/' + council.id)).text();
    assert.match(html, /Simulated flight runs/u);
    assert.ok(html.includes(`href="${base}/revisions/${revisionId}/flight"`));
    assert.equal(store.catalog().length, 0);
  });

  await t.test('a rescue simulation supplies both judges and the council with planning evidence only', async () => {
    const path = base + '/content/environment';
    const saved = await post(path, { title: 'Outer channel', timeline: JSON.stringify(environmentDefaults) });
    const version = new URL(saved, origin).searchParams.get('timeline');
    const play = await post(path + '/' + version + '/browser', { label: 'Breakwater rescue', atSea: 'yes' });
    const revisionId = play.split('/').at(-2);
    packets.length = 0;
    for (let step = 0; step < 6; step++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 4000;
    }
    const [council] = missions.revisionCouncils(game, revisionId);
    const session = missions.details(game, council.id);
    assert.ok(session.complete, JSON.stringify(session.tasks.map(task => task.answer)));
    assert.equal(packets.length, 3);
    const { rescueSimulation, artifacts } = packets[0].payload.evidence;
    assert.equal(rescueSimulation.manifestSha256, artifacts[0].sha256);
    assert.equal(rescueSimulation.results.length, 2);
    for (const request of packets) assert.deepEqual(request.payload.evidence.rescueSimulation, rescueSimulation);
    for (const judge of packets.slice(0, 2)) {
      for (const rating of Object.values(judge.format.properties)) assert.deepEqual(rating.properties.assessment.enum, ['unrated']);
    }
    const proposed = JSON.parse(session.tasks[2].lead_proposal);
    assert.match(proposed.options[0].title, /Compare 6 m and 5 m/u);
    assert.match(proposed.options[1].title, /single-key and combined steering/u);
    for (const option of proposed.options) assert.equal(option.tasks[0].action, 'plan');
    const html = await (await send(base + '/missions/' + council.id)).text();
    assert.match(html, /Simulated rescue runs/u);
    assert.ok(html.includes(`href="${base}/revisions/${revisionId}/rescue"`));
    assert.equal(store.catalog().length, 0);
  });
});

test('an unrated criterion is an evidence gap and only saved numeric scores can differ',()=>{
  const packet={observations:'A newcomer looked for another way around the door.',qa:{}};
  const make=(seat,levels={})=>({seat,ratings:Object.fromEntries(Object.keys(councilRubric).map(key=>[key,{
    score:levels[key]??0,basis:levels[key]?'owner':'none',
    observation:'Clarity and controls · 5/5\nThe judges disagreed on everything.'
  }]))});
  const a=make('experience',{clarity:1,engagement:4,craft:2});
  const b=make('evidence',{clarity:1,craft:3,accessibility:2});
  const pairs=councilScorePairs(packet,[a,b]);
  assert.deepEqual(pairs.clarity,{experience:1,evidence:1,relation:'equal'});
  assert.deepEqual(pairs.engagement,{experience:4,evidence:null,relation:'single'});
  assert.deepEqual(pairs.craft,{experience:2,evidence:3,relation:'different'});
  assert.deepEqual(pairs.accessibility,{experience:null,evidence:2,relation:'single'});
  assert.deepEqual(pairs.stability,{experience:null,evidence:null,relation:'unrated'});
  assert.match(councilScoreLine('clarity',pairs.clarity),/Both judges gave Clarity and controls 1\/5/u);
  assert.match(councilScoreLine('engagement',pairs.engagement),/4\/5 from the audience judge/u);
  assert.match(councilScoreLine('accessibility',pairs.accessibility),/2\/5 from the production judge/u);
  assert.match(councilScoreLine('stability',pairs.stability),/no score/u);
  assert.doesNotMatch(JSON.stringify(pairs),/disagreed/u);
  assert.equal(councilScorePairs(packet,[a]),undefined);
  assert.equal(councilScorePairs(packet,[b,a]),undefined);
  assert.equal(councilScorePairs(packet,[a,a]),undefined);
  assert.equal(councilScorePairs(packet,[a,make('evidence',{craft:8})]),undefined);
  assert.equal(councilScorePairs(packet,[a,make('evidence',{craft:'3'})]),undefined);
  assert.equal(councilScorePairs({...packet,observations:null},[a,b]),undefined);
  assert.equal(councilScorePairs(packet,[null,b]),undefined);
  assert.equal(councilScorePairs(packet,[a,null]),undefined);
  const malformed=make('experience');
  malformed.ratings.craft.basis={toString:null};
  assert.equal(councilScorePairs(packet,[malformed,b]),undefined);
  malformed.ratings.craft={score:3,basis:'none'};
  assert.equal(councilScorePairs(packet,[malformed,b]),undefined);
  const missing=make('experience');
  delete missing.ratings.stability;
  assert.equal(councilScorePairs(packet,[missing,b]),undefined);

  const decision=councilChoice([{number:1,actions:['plan'],agentId:'producer',name:'Producer'}],pairs);
  const task={assignment:1,action:'plan',instructions:'Compare the two attempts with a new player.'};
  const options=['Test the door','Test the prompt'].map(title=>({title,goal:'Check a first encounter.',tradeoff:'Extra rehearsal.',tasks:[task]}));
  const proposal={recommendation:2,focus:'engagement',options};
  const result=decision.proposal(JSON.stringify(proposal));
  assert.match(result.answer,/recommend Test the prompt/u);
  assert.match(result.answer,/other judge left it unrated/u);
  assert.doesNotMatch(result.answer,/disagree/u);
  assert.equal(result.data.leadProposal.options.length,2);
  assert.throws(()=>decision.proposal(JSON.stringify({...proposal,rationale:'These judges disagree.'})),/criterion/u);
  assert.throws(()=>decision.proposal(JSON.stringify({...proposal,focus:'toString'})),/criterion/u);
  task.action='publish';
  assert.throws(()=>decision.proposal(JSON.stringify(proposal)),/eligible assignments/u);
});
