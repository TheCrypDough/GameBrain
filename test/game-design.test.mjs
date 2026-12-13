import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, modelTrialSpecialist } from '../src/model-trial.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

test('a frozen game design and its specialist handoffs produce comparable private browser revisions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-game-design-'));
  const database = join(root, 'studio.sqlite');
  const accessKey = 'fixture-game-design-studio-key';
  const fields = {
    previous: '0', 'lens-rpg': 'yes', 'lens-stealth': 'yes', fantasy: 'Sneak through a depot to restore lost beacons.',
    loop: 'Approach a dark relay, press <Pulse>, and follow the lit path to the next relay.',
    controls: 'Tap Pulse and show a visible status message.',
    systems: 'Each restored relay unlocks one route.', world: 'A foggy coastal depot.',
    scope: 'Build one relay and a gate before the larger world.',
    playtest: 'Tap once on the correct channel and see the gate open. Using the wrong channel leaves it shut.'
  };
  const gameplay = 'Implement one interactable depot relay with the two channel outcomes and a gate indicator.';
  const playability = 'Try the wrong channel and verify the gate stays shut. Then select the correct channel and check the open indicator.';
  const modelCalls = [];
  const trialCalls = [];
  const executable = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'builds') });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  let clock = Date.now();
  let server, store, worker, runner, origin, cookie;
  const seed = openStudio(database);
  const project = seed.createProject({ title: 'Depot Relay', creator: 'Fixture Studio', media: 'game', description: 'A small stealth RPG.' });
  const other = seed.createProject({ title: 'Other game', creator: 'Fixture Studio', media: 'game', description: 'Independent design.' });
  const film = seed.createProject({ title: 'Depot Film', creator: 'Fixture Studio', media: 'film', description: 'Separate format.' });
  seed.postBrief(project, { id: randomUUID(), brief: 'Keep the first build in one room.' });
  seed.close();
  const old = new DatabaseSync(database);
  try { old.exec('DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen; ALTER TABLE launch_placement DROP COLUMN press_versions; DROP TABLE revision_play_test; DROP TABLE project_follow_origin; DROP TABLE announcement_visit_seen; DROP TABLE announcement_visit_daily; DROP TABLE announcement_campaign; DROP TABLE listing_draft; DROP TABLE project_decision; DROP TABLE brief_tool_search_plan; DROP TABLE automatic_tool_search_scope; DROP TABLE project_tool_search; DROP TABLE specialist_model; DROP TRIGGER automatic_council_after_revision; DROP TABLE automatic_council_intake; DROP TABLE automatic_council_scope; DROP TABLE storyboard_cut; DROP TABLE storyboard_version; DROP TABLE storyboard; DROP TABLE game_design_version; PRAGMA user_version = 53;'); }
  finally { old.close(); }

  function send(path, values, { signedIn = true, from = origin } = {}) {
    return fetch(origin + path, { method: values ? 'POST' : 'GET', body: values && new URLSearchParams(values), redirect: 'manual',
      headers: { Origin: from, Cookie: signedIn ? cookie ?? '' : '', Connection: 'close' } });
  }
  async function post(path, values) {
    const response = await send(path, values);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function open() {
    store = openStudio(database);
    const backend = { model: 'gdd-fixture', provider: 'ollama', installedDigest: async () => 'a'.repeat(64),
      async complete({ messages }) {
        modelCalls.push({ role: messages[0].content, packet: JSON.parse(messages[1].content) });
        return { complete: true, message: { role: 'assistant', content: messages[0].content.includes('Playability Specialist') ? playability : gameplay } };
      } };
    const backends = new Map([['baseline', false], ['candidate', true]].map(([id, opens]) => [id, {
      model: id, provider: 'ollama', installedDigest: async () => (opens ? 'b' : 'c').repeat(64),
      async complete({ messages }) {
        trialCalls.push({ id, messages });
        const html = `<!doctype html><html><head><title>Depot Relay</title></head><body>
          <button>Wrong channel</button><button>Correct channel</button><output>Gate shut</output>
          <script>document.querySelectorAll('button')[1].onclick=()=>document.querySelector('output').textContent='Gate ${opens ? 'open' : 'shut'}'</script>
          </body></html>`;
        return { complete: true, message: { role: 'assistant', content: JSON.stringify({ html }) } };
      }
    }]));
    const browserQa = executable && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable,
      getRevision: (projectId, revisionId) => store.revisionWebBuild(projectId, revisionId) });
    runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, clock: () => clock }), browserQa,
      modelTrial: createModelTrial({ jobs: store.modelTrialJobs, webBuilds, backends, clock: () => clock }) });
    worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
    server = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    cookie = (await send('/studio/sign-in', { key: accessKey }, { signedIn: false })).headers.get('set-cookie').split(';')[0];
  }
  async function close() {
    await worker?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  async function runTasks(count) {
    for (let tick = 0; tick < count * 2; tick++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      clock += 4000;
    }
  }
  t.after(async () => {
    await close();
    await rm(root, { recursive: true, force: true });
  });
  await open();
  const base = `/studio/projects/${project}`;
  const design = base + '/game-design';
  assert.equal((await send(design, fields, { signedIn: false })).status, 401);
  assert.equal((await send(design, fields, { from: 'https://unrelated.test' })).status, 403);
  assert.equal((await send(design.replace(project, film), fields)).status, 404);
  assert.equal((await send(design, { ...fields, playtest: '' })).status, 400);
  store.missions.saveScope(project, { workspace: root, actions: ['plan'], agentIds: [specialistConsultant.id], mode: 'mission' });
  let versionPath, planPath;
  if (executable) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Game Design Document' }).tap();
      await page.getByLabel('RPG', { exact: true }).check();
      await page.getByLabel('Stealth action', { exact: true }).check();
      for (const [name, value] of Object.entries(fields)) {
        if (name !== 'previous' && !name.startsWith('lens-')) await page.locator(`textarea[name="${name}"]`).fill(value);
      }
      await page.getByRole('button', { name: 'Save game design' }).tap();
      await page.getByText(fields.playtest).waitFor();
      versionPath = new URL(page.url()).pathname;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Draft first playable slice plan' }).tap();
      await page.getByRole('heading', { name: 'Plan the first playable slice' }).waitFor();
      planPath = new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  } else {
    versionPath = await post(design, fields);
    planPath = await post(versionPath + '/plan', {});
  }
  assert.equal(versionPath, design + '/1');
  assert.equal(await post(design, fields), versionPath);
  assert.equal(await post(versionPath + '/plan', {}), planPath);
  assert.equal((await send(versionPath + '/download', undefined, { signedIn: false })).status, 401);
  assert.equal((await send(versionPath.replace(project, other))).status, 404);
  const id = planPath.split('/').at(-1);
  const trialPath = base + '/missions/model-trial';
  const trialFields = { sliceMissionId: id, baseline: 'baseline', candidate: 'candidate' };
  assert.equal((await send(trialPath + '?slice=' + id)).status, 409);
  assert.equal((await send(trialPath, trialFields)).status, 409);
  const plan = () => store.missions.details(project, id);
  assert.deepEqual(plan().tasks.map(task => task.specialist), ['Gameplay Designer', 'Playability Specialist']);
  assert.match(await (await send(planPath)).text(), /Game design · Version 1/u);
  assert.equal((await send(`${planPath}/tasks/${plan().tasks[0].id}/remove`, {})).status, 409);

  await post(design, { ...fields, previous: '1', loop: 'Walk directly to a blue terminal and use a keycard.' });
  assert.equal((await send(design, { ...fields, previous: '1', loop: 'A stale editor should not overwrite the latest design.' })).status, 409);
  assert.equal((await send(versionPath + '/plan', {})).status, 409);
  assert.match(await (await send(versionPath)).text(), /&lt;Pulse&gt;/u);
  const markdown = await send(versionPath + '/download');
  assert.equal(markdown.headers.get('content-disposition'), 'attachment; filename="gdd-v1.md"');
  assert.match(await markdown.text(), /RPG, Stealth action[\s\S]*press <Pulse>[\s\S]*## Playtest acceptance/u);
  assert.equal(await worker.tick(), false);
  await post(planPath + '/authorize', { mode: 'mission', reviewed: plan().reviewKey });
  await runTasks(2);
  assert.deepEqual(plan().tasks.map(task => task.answer), [gameplay, playability]);
  assert.equal(modelCalls.length, 2);
  assert.ok(modelCalls.every(({ packet }) => packet.gameDesign.version === 1 && packet.gameDesign.design.loop === fields.loop));
  assert.equal(modelCalls[1].packet.priorHandoff, gameplay);
  assert.equal(modelCalls[1].packet.gameDesign.design.playtest, fields.playtest);
  assert.equal(modelCalls[0].packet.canvasBrief, 'Keep the first build in one room.');
  await close();
  await open();
  assert.equal(store.gameDesign.latest(project).version, 2);
  assert.match(await (await send(planPath)).text(), /Game design · Version 1/u);
  assert.equal((await send(trialPath, trialFields)).status, 409);
  assert.equal((await send(trialPath.replace(project, other) + '?slice=' + id)).status, 404);
  assert.equal((await send(trialPath, { ...trialFields, briefId: randomUUID() })).status, 400);
  assert.equal((await send(trialPath, trialFields, { signedIn: false })).status, 401);
  store.postBrief(project, { id: randomUUID(), brief: 'A new project direction unrelated to the original relay.' });
  const scopeId = store.missions.saveScope(project, { workspace: root, actions: ['plan', 'build', 'test'],
    agentIds: [specialistConsultant.id, modelTrialSpecialist.id, browserQaSpecialist.id], mode: 'mission' });
  let trialMission;
  if (executable) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + planPath);
      await page.getByRole('link', { name: 'Prototype this slice' }).tap();
      await page.getByText(playability, { exact: false }).waitFor();
      await page.getByLabel('Baseline model').selectOption('baseline');
      await page.getByLabel('Candidate model').selectOption('candidate');
      await page.getByRole('button', { name: 'Draft prototype trial' }).tap();
      await page.getByRole('link', { name: 'Source slice plan' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      trialMission = new URL(page.url()).pathname;
    } finally { await browser.close(); }
  } else {
    trialMission = await post(trialPath, trialFields);
  }
  assert.equal(await post(trialPath, trialFields), trialMission);
  const trialId = trialMission.split('/').at(-1);
  const draft = store.missions.details(project, trialId);
  assert.equal(draft.gameDesignVersion, 1);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(trialCalls, []);
  await post(trialMission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  await runTasks(2);
  assert.deepEqual(trialCalls.map(call => call.id), ['baseline', 'candidate']);
  assert.deepEqual(trialCalls[0].messages, trialCalls[1].messages);
  const { content } = trialCalls[0].messages[1];
  for (const phrase of [fields.loop, fields.playtest, 'Keep the first build in one room.', gameplay, playability]) assert.ok(content.includes(phrase));
  assert.doesNotMatch(content, /keycard|new project direction/u);

  const built = store.missions.details(project, trialId).tasks;
  assert.deepEqual(built.map(task => task.run_state), ['completed', 'completed']);
  for (const [index, task] of built.entries()) {
    await post(base + '/revisions', { label: index ? 'Candidate' : 'Baseline', notes: 'Compare the exact gate outcomes.',
      destination: 'browser', browserBuildId: task.delivery_id });
  }
  const [candidate, baseline] = store.projectDetails(project).revisions;
  for (const revision of [baseline, candidate]) assert.deepEqual(revision.modelTrial.slice, { missionId: id, designVersion: 1 });
  assert.equal(baseline.modelTrial.promptSha256, candidate.modelTrial.promptSha256);
  const fingerprint = revision => webBuildFingerprint(store.revisionWebBuild(project, revision.id).build);
  assert.notEqual(fingerprint(baseline), fingerprint(candidate));
  const comparison = await post(base + '/comparisons', { id: randomUUID(), baseline: baseline.id, candidate: candidate.id, criterion: fields.playtest });
  assert.match(await (await send(comparison)).text(), /Source slice plan/u);
  assert.equal((await send(base + '/revisions/' + candidate.id + '/publish', {})).status, 409);
  if (executable) {
    const checks = ['tap role=button[name="Wrong channel"]', 'expect visible text="Gate shut"',
      'tap role=button[name="Correct channel"]', 'expect visible text="Gate open"'].join('\n');
    const check = await post(comparison + '/playtest', { scopeId, requestId: randomUUID(), profile: 'phone', plan: checks });
    const checkId = check.split('/').at(-1);
    await post(check + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, checkId).reviewKey });
    await runTasks(2);
    const reports = store.missions.details(project, checkId).tasks.map(task => store.browserQaJobs.get(project, task.delivery_id));
    assert.deepEqual(reports.map(report => report.manifestSha256), [fingerprint(baseline), fingerprint(candidate)]);
    assert.deepEqual(reports.map(report => report.outcome), ['failed', 'passed']);
  }
});
