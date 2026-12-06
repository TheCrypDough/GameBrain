import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a versioned game design feeds the gameplay and playability specialists without drifting with edits', async t => {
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
  let clock = Date.now();
  let server, store, worker, runner, origin, cookie;
  const seed = openStudio(database);
  const project = seed.createProject({ title: 'Depot Relay', creator: 'Fixture Studio', media: 'game', description: 'A small stealth RPG.' });
  const other = seed.createProject({ title: 'Other game', creator: 'Fixture Studio', media: 'game', description: 'Independent design.' });
  const film = seed.createProject({ title: 'Depot Film', creator: 'Fixture Studio', media: 'film', description: 'Separate format.' });
  seed.postBrief(project, { id: randomUUID(), brief: 'Keep the first build in one room.' });
  seed.close();
  const old = new DatabaseSync(database);
  try { old.exec('DROP TABLE game_design_version; PRAGMA user_version = 53;'); }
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
    runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, clock: () => clock }) });
    worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
    server = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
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
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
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
  for (let tick = 0; tick < 4; tick++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 4000;
  }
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
});
