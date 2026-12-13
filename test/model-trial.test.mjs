import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserQaSpecialist, browserQaStep } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, modelTrialSpecialist, readTrialModels } from '../src/model-trial.mjs';
import { createOmarchyModel } from '../src/omarchy-model.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

async function fixtureBackends(t, workspace) {
  const recipe = 'candidate-recipe';
  const key = 'fixture_model_trial_omarchy_key_only';
  const state = join(workspace, '.local', 'state', 'omarchy', 'agent-local');
  const config = join(workspace, '.config', 'omarchy', 'agent-local');
  await mkdir(join(state, 'models'), { recursive: true });
  await mkdir(config, { recursive: true });
  const requests = [];
  let ollamaDigest = 'a'.repeat(64);
  const model = createServer(async (request, response) => {
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: 'baseline:7b', digest: ollamaDigest, size: 1 }] }));
    if (request.url === '/api/show') {
      request.resume();
      return response.end(JSON.stringify({ capabilities: ['completion'], details: { format: 'gguf' } }));
    }
    const omarchy = request.url.startsWith('/v1/');
    if (omarchy && request.headers.authorization !== 'Bearer ' + key) {
      response.writeHead(401);
      return response.end();
    }
    if (request.url === '/v1/models') return response.end(JSON.stringify({ data: [{ id: recipe }] }));
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push({ path: request.url, input: JSON.parse(body) });
    const output = omarchy ? 'Signal online' : 'Relay warming';
    const html = '<!doctype html><html><head><title>Relay trial</title></head><body><button id="charge" disabled>Charge</button><output></output>' +
      '<script>const button=document.querySelector("button");button.onclick=()=>{document.querySelector("output").textContent="' + output +
      '"};button.disabled=false;</script></body></html>';
    const message = { role: 'assistant', content: JSON.stringify({ html }) };
    response.end(JSON.stringify(omarchy ? { model: recipe, choices: [{ finish_reason: 'stop', message }] }
      : { model: 'baseline:7b', done: true, done_reason: 'stop', message }));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => model.close(resolve)));
  await once(model, 'listening');
  const port = model.address().port;
  const image = 'ghcr.io/omacom/fixture@sha256:' + 'b'.repeat(64);
  await writeFile(join(config, 'key'), key, { mode: 0o600 });
  await writeFile(join(state, 'models', recipe + '.json'), JSON.stringify({ schema: 1, recipe_id: recipe, runtime_id: 'llamacpp',
    image, fileset: '1'.repeat(16), files: [{ dest: 'fixture.gguf', sha256: 'd'.repeat(64) }], runtime: {} }));
  await writeFile(join(state, 'status.json'), JSON.stringify({ models: { [recipe]: { recipe, endpoint: 'http://127.0.0.1:' + port + '/v1',
    kind: 'text', unit: 'active', runtime: 'llamacpp', image, port } } }));
  const modelConfig = { base: { provider: 'ollama', model: 'baseline:7b' }, compare: { provider: 'omarchy', model: recipe } };
  const backends = readTrialModels(JSON.stringify(modelConfig), 'http://127.0.0.1:' + port);
  backends.set('compare', createOmarchyModel({ model: recipe, home: workspace }));
  return { backends, requests, changeBaseline: () => { ollamaDigest = 'f'.repeat(64); } };
}

async function exercise(t, liveBackends) {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-model-trial-')));
  let store, studio, runner;
  t.after(async () => {
    await runner?.stop();
    if (studio?.listening) await new Promise(resolve => studio.close(resolve));
    store?.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const fixture = liveBackends ? null : await fixtureBackends(t, workspace);
  const backends = liveBackends ?? fixture.backends;
  store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: join(workspace, 'builds') });
  const workbenchFiles = createWorkbenchFiles(join(workspace, 'workbench'));
  const executable = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const browserQa = executable && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable,
    getRevision: (projectId, revisionId) => store.revisionWebBuild(projectId, revisionId) });
  let clock = Date.now();
  const trial = createModelTrial({ jobs: store.modelTrialJobs, webBuilds, backends, clock: () => clock });
  runner = createProductionRunner({ openBot: { listAgents: async () => [] }, modelTrial: trial, browserQa });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const accessKey = 'studio-test-model-trial-access';
  studio = createStudioServer({ store, runner, webBuilds, workbenchFiles, accessKey }).listen(0, '127.0.0.1');
  await once(studio, 'listening');
  const origin = 'http://127.0.0.1:' + studio.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { ...(fields && { method: 'POST', body: new URLSearchParams(fields) }),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  const post = async (path, fields) => {
    const reply = await send(path, fields);
    assert.equal(reply.status, 303, await reply.text());
    return reply.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Restore the relay', media: 'game', description: 'A puzzle.', creator: 'Studio' });
  const base = '/studio/projects/' + project;
  const prompt = liveBackends
    ? 'Build a compact mobile puzzle called Beacon Lock. Show the exact text Signal offline initially. A button labeled Charge adds one pulse. ' +
      'After exactly three presses, display the exact text Signal restored. A button labeled Restart clears the count and restores Signal offline. ' +
      'Keep the game on one screen. Use ordinary HTML buttons. After restarting, it takes three presses again.'
    : 'Make a one-button relay game. Press Charge to restore the signal and report the result.';
  const briefId = store.postBrief(project, { id: randomUUID(), brief: prompt });
  const draft = base + '/missions/model-trial';
  const fields = { briefId, baseline: 'base', candidate: 'compare' };
  assert.equal((await send(draft, fields)).status, 409);
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [modelTrialSpecialist.id], actions: ['build'] });
  assert.equal((await send(draft, { ...fields, candidate: 'base' })).status, 400);
  assert.match(await (await send(base)).text(), /Compare local models/u);
  const form = await (await send(draft + '?brief=' + briefId)).text();
  assert.ok(form.includes('Baseline model') && form.includes(liveBackends ? 'LM Studio' : 'Omarchy'));
  const mission = await post(draft, fields);
  const id = mission.split('/').at(-1);
  const planned = store.missions.details(project, id);
  assert.equal(planned.state, 'draft');
  const approvedInputs = planned.tasks.map(task => JSON.parse(task.input).modelTrial);
  assert.deepEqual(approvedInputs[0].messages, approvedInputs[1].messages);
  assert.match(await (await send(mission)).text(), /Model SHA-256/u);
  assert.equal((await send(mission + '/tasks/' + planned.tasks[0].id + '/remove', {})).status, 409);
  assert.equal(await worker.tick(), false);
  if (fixture) assert.deepEqual(fixture.requests, []);
  await post(mission + '/authorize', { mode: 'mission', reviewed: planned.reviewKey });
  async function stages(count) {
    for (let index = 0; index < count; index++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      clock += 4000;
    }
  }
  await stages(4);
  if (fixture) {
    const { requests } = fixture;
    assert.deepEqual(requests.map(item => item.path), ['/api/chat', '/v1/chat/completions']);
    assert.deepEqual(requests[0].input.messages, requests[1].input.messages);
    assert.equal(requests[0].input.messages[1].content, prompt);
    assert.equal(requests[0].input.options.num_predict, requests[1].input.max_tokens);
  }
  const done = store.missions.details(project, id);
  assert.deepEqual(done.tasks.map(task => task.run_state), ['completed', 'completed'], done.tasks.map(task => task.answer).join('\n'));
  assert.equal(done.complete, true);
  const [baseline, candidate] = done.tasks.map(task => JSON.parse(task.model_trial_result));
  assert.equal(baseline.model, backends.get('base').model);
  assert.equal(candidate.model, backends.get('compare').model);
  assert.notEqual(baseline.digest, candidate.digest);
  assert.equal(baseline.promptSha256, candidate.promptSha256);
  assert.equal(baseline.promptSha256, approvedInputs[0].promptSha256);
  assert.ok(baseline.elapsedMs > 0 && candidate.elapsedMs > 0);

  for (const [index, task] of done.tasks.entries()) {
    await post(base + '/revisions', { label: 'Variant ' + index, notes: 'Compare the charge response.',
      destination: 'browser', browserBuildId: task.delivery_id });
  }
  const [newer, older] = store.projectDetails(project).revisions;
  assert.deepEqual(older.modelTrial, baseline);
  assert.deepEqual(newer.modelTrial, candidate);
  const fingerprint = revision => webBuildFingerprint(store.revisionWebBuild(project, revision.id).build);
  assert.notEqual(fingerprint(older), fingerprint(newer));
  const criterion = liveBackends ? 'Does each version restore the signal after three presses and reset for another play?' : 'Each charge should report a visible result.';
  const comparison = await post(base + '/comparisons', { id: randomUUID(), baseline: older.id, candidate: newer.id,
    criterion });
  assert.equal((await send(base + '/revisions/' + newer.id + '/publish', {})).status, 409);
  let reports;
  if (browserQa) {
    const charge = 'tap role=button[name="Charge"]';
    const restored = 'expect visible text="Signal restored"';
    const hidden = 'expect hidden text="Signal restored"';
    const pulse = ['expect visible text="Signal offline"', charge, hidden, charge, hidden, charge, restored];
    const plan = (liveBackends ? [...pulse, 'tap role=button[name="Restart"]', ...pulse] : [charge, 'expect visible text="Signal online"']).join('\n');
    const playtestPath = comparison + '/playtest';
    assert.equal((await send(playtestPath, { profile: 'phone', plan, requestId: randomUUID() })).status, 409);
    const scopeId = store.missions.saveScope(project, { workspace, mode: 'mission',
      agentIds: [modelTrialSpecialist.id, browserQaSpecialist.id], actions: ['build', 'test'] });
    const valid = { scopeId, requestId: randomUUID(), profile: 'phone', plan };
    assert.equal((await send(playtestPath, { ...valid, scopeId: randomUUID() })).status, 409);
    const other = store.createProject({ title: 'Other game', media: 'game', creator: 'Studio', description: 'A separate project.' });
    const otherScopeId = store.missions.saveScope(other, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.equal((await send(playtestPath.replace(project, other), { ...valid, scopeId: otherScopeId })).status, 404);
    assert.equal((await send(playtestPath, { ...valid, plan: 'expect visible role=button[name="Charge"] >> iframe' })).status, 400);
    assert.equal((await fetch(origin + playtestPath, { method: 'POST', body: new URLSearchParams(valid),
      headers: { Origin: origin }, redirect: 'manual' })).status, 401);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true });
    let playtestMission;
    let submittedId;
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(8000);
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + comparison);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByText('Draft the same checks for both revisions', { exact: true }).click();
      const form = page.locator('#comparison-playtests form');
      await form.getByLabel('Browser profile').selectOption('phone');
      await form.getByLabel('Playtest steps').fill(plan);
      submittedId = await form.locator('input[name=requestId]').inputValue();
      const [submission] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === playtestPath && response.request().method() === 'POST'),
        form.getByRole('button', { name: 'Draft comparison playtest' }).click()
      ]);
      assert.equal(submission.status(), 303, submission.status() === 303 ? undefined : await submission.text());
      playtestMission = await submission.headerValue('location');
      assert.ok(playtestMission.startsWith(`${base}/missions/`));
      await page.waitForURL(url => url.pathname === playtestMission);
      await page.getByRole('link', { name: 'Source comparison' }).waitFor();
    } finally { await browser.close(); }
    assert.equal(await post(playtestPath, { ...valid, requestId: submittedId }), playtestMission);
    assert.equal((await send(playtestPath, { ...valid, requestId: submittedId, plan: 'expect visible text="Signal offline"' })).status, 409);
    const playtestId = playtestMission.split('/').at(-1);
    const draftPlaytest = store.missions.details(project, playtestId);
    const checks = draftPlaytest.tasks.map(task => JSON.parse(task.input).browserQa);
    assert.deepEqual(checks.map(check => check.revisionId), [older.id, newer.id]);
    assert.ok(checks.every(check => check.profile === 'phone' && check.steps.map(browserQaStep).join('\n') === plan));
    assert.equal((await send(`${playtestMission}/tasks/${draftPlaytest.tasks[0].id}/remove`, {})).status, 409);
    assert.equal(await worker.tick(), false);
    await post(playtestMission + '/authorize', { mode: 'mission', reviewed: draftPlaytest.reviewKey });
    await stages(4);
    const completed = store.missions.details(project, playtestId).tasks;
    assert.deepEqual(completed.map(task => task.run_state), ['completed', 'completed'], completed.map(task => task.answer).join('\n'));
    reports = completed.map(task => store.browserQaJobs.get(project, task.delivery_id));
    const pair = store.comparisons.get(project, comparison.split('/').at(-1));
    const guide = store.missions.comparisonGuide(project, pair);
    assert.equal(guide.evidence.sameSteps, true);
    assert.deepEqual(guide.frames.map(frame => frame.id), reports.map(report => report.id));
    assert.deepEqual(guide.evidence.tests.map(test => test.passed), reports.map(report => report.passed));
    assert.equal(guide.noteId, undefined);
    assert.deepEqual(reports.map(report => report.manifestSha256), [fingerprint(older), fingerprint(newer)]);
    const resultsPage = await (await send(comparison)).text();
    assert.match(resultsPage, /Baseline report/u);
    assert.match(resultsPage, /Candidate report/u);
    assert.ok(!store.comparisons.get(project, comparison.split('/').at(-1)).verdict);
    if (fixture) assert.deepEqual(reports.map(report => report.outcome), ['failed', 'passed']);
    for (const report of reports.filter(item => item.outcome === 'failed')) {
      const finding = await post(`${base}/workbench/browser-qa/${report.id}/finding`, {});
      assert.match(finding, /\/workbench\//u);
    }
    const stalePlaytest = await post(playtestPath, { ...valid, requestId: randomUUID() });
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [modelTrialSpecialist.id, browserQaSpecialist.id], actions: ['build', 'test', 'plan'] });
    const staleReview = store.missions.details(project, stalePlaytest.split('/').at(-1)).reviewKey;
    assert.equal((await send(stalePlaytest + '/authorize', { mode: 'mission', reviewed: staleReview })).status, 409);
  }
  if (liveBackends) {
    const [first, second] = reports;
    const describe = (name, report) => `${name} passed ${report.passed} of ${report.total} checks.`;
    const observations = [describe(baseline.model, first), describe(candidate.model, second)].join(' ');
    t.diagnostic(observations);
    const firstPass = first.outcome === 'passed';
    const secondPass = second.outcome === 'passed';
    assert.ok(firstPass || secondPass, 'Neither revision passed the exact three-press criterion.');
    const verdict = firstPass && secondPass ? 'equivalent' : firstPass ? 'baseline' : 'candidate';
    await post(comparison, { verdict, observations });
    const saved = store.comparisons.get(project, comparison.split('/').at(-1));
    assert.equal(saved.verdict, verdict);
    assert.equal(saved.observations, observations);
    const winner = secondPass ? newer : older;
    const reviewPath = `${base}/revisions/${winner.id}`;
    await post(reviewPath + '/review', { decision: 'accepted', reviewer: 'Trial reviewer', evidence: observations });
    await post(reviewPath + '/publish', {});
    const [release] = store.catalog();
    assert.equal(release.revision, winner.label);
    const delivery = await fetch(`${origin}/play-assets/${release.id}/`);
    assert.equal(delivery.status, 200);
    const publishedSha256 = createHash('sha256').update(Buffer.from(await delivery.arrayBuffer())).digest('hex');
    assert.equal(publishedSha256, store.revisionWebBuild(project, winner.id).build.files[0].sha256);
    t.diagnostic(`${baseline.model} took ${baseline.elapsedMs} ms and ${candidate.model} took ${candidate.elapsedMs} ms. The accepted build kept its reviewed bytes.`);
    return;
  }
  const stale = await post(draft, fields);
  const staleId = stale.split('/').at(-1);
  fixture.changeBaseline();
  await post(stale + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, staleId).reviewKey });
  await stages(2);
  assert.equal(store.missions.details(project, staleId).tasks[0].run_state, 'failed');
  assert.equal(fixture.requests.length, 2);
  assert.equal(store.browserBuildJobs.list(project).length, 2);
}

test('two local backends turn the same approved brief into independent playable browser revisions', t => exercise(t));

const liveBaseline = process.env.GAMEBRAIN_TEST_TRIAL_LM_STUDIO_BASELINE;
const liveCandidate = process.env.GAMEBRAIN_TEST_TRIAL_LM_STUDIO_CANDIDATE;
test('two real LM Studio models build playable revisions from the same brief', {
  skip: !(liveBaseline && liveCandidate && process.env.GAMEBRAIN_TEST_CHROMIUM) && 'Configure two loaded LM Studio instances and Chromium.',
  timeout: 330_000
}, async t => {
  const tokenFile = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const backends = readTrialModels(JSON.stringify({ base: { provider: 'lm-studio', model: liveBaseline },
    compare: { provider: 'lm-studio', model: liveCandidate } }), undefined, {
    address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN, key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined
  });
  await exercise(t, backends);
});
