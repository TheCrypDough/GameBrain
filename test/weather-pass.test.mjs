import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { stormDefaults } from '../src/environment-sampler.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { weatherContext, weatherHandoff, weatherProposal } from '../src/weather-pass.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const calm = { rain: 0, visibility: 240 };
const breeze = { windEast: 2, windNorth: 1, gust: 2 };
const swell = { waveHeight: 0.3, currentEast: 0.1, currentNorth: -0.1 };
const parts = [
  { opening: calm, changes: [{ at: 20, rain: 67, visibility: 18 }], ending: calm, note: 'Hide the skyline at <20>.' },
  { frames: [breeze, { windEast: -16, windNorth: 4, gust: 11 }, breeze], note: 'Drive the cape west.' },
  { frames: [swell, { ...swell, waveHeight: 2 }, { ...swell, waveHeight: 0.8 }], note: 'Leave a long swell.' }
];
const profile = { ...environmentDefaults, storm: stormDefaults, cloth: { material: 'wool', width: 0.91, length: 1.02 } };
const direction = 'Start glassy. Hide the skyline in a squall at 20 seconds with visibility of 18 m. End clear with a lingering swell.';

test('relative directions see the original peaks and timing without sending a dense timeline to the model', () => {
  const keyframes = Array.from({ length: 48 }, (_, at) => ({ ...profile.keyframes[0], at }));
  keyframes[11].rain = 140;
  keyframes[42].visibility = 15;
  keyframes[37].windNorth = -41;
  keyframes[12].waveHeight = 4;
  keyframes[14].currentEast = -6;
  const { scene } = weatherContext({ profile: { ...profile, keyframes } }, []);
  assert.equal(scene.sourceBeatCount, 48);
  assert.deepEqual(scene.sourceBeats.map(key => key.at), [0, 11, 12, 14, 37, 42, 47]);
});

test('only the assigned role can set each field, within simulation limits and in strict beat order', () => {
  const garment = { sceneVersion: randomUUID(), kitVersion: randomUUID(), kitSha256: 'a'.repeat(64) };
  const timeline = { title: 'Harbor', profile: { ...environmentDefaults, garment },
    geography: { placement: { coastalWaves: true }, city: { title: 'Harbor City' }, foliage: { count: 28 } } };
  const weather = weatherContext(timeline, []);
  assert.equal(weather.scene.location, 'Harbor City');
  assert.equal(weather.scene.woodland, true);
  const wind = weatherContext(timeline, parts.slice(0, 1));
  const water = weatherContext(timeline, parts.slice(0, 2));
  assert.deepEqual(water.beats[1], { ...parts[0].changes[0], ...parts[1].frames[1] });
  assert.deepEqual(weatherProposal(timeline, parts).profile.garment, garment);
  const echoes = { ...parts[0], changes: [{ ...calm, at: 0 }, ...parts[0].changes, { ...calm, at: 50 }] };
  assert.deepEqual(weatherHandoff(weather, JSON.stringify(echoes)).data.weatherPart, parts[0]);
  assert.throws(() => weatherProposal(timeline, parts.slice(0, 2)), /Incomplete/u);
  for (const [context, bad] of [[weather, null], [weather, { ...parts[0], note: '  ' }],
    [weather, { ...parts[0], opening: { ...calm, gust: 1 } }], [weather, { ...parts[0], changes: [{ ...calm, at: 0.01 }] }],
    [weather, { ...parts[0], changes: [{ ...calm, at: 3 }, { ...calm, at: 2 }] }],
    [weather, { ...parts[0], changes: [{ ...calm, rain: 1, at: 50 }] }], [wind, { ...parts[1], frames: [breeze] }],
    [weather, { ...parts[0], changes: [{ ...calm, at: 0, gust: 1 }] }],
    [weather, { ...parts[0], changes: [{ ...calm, at: 3 }, { ...calm, at: 3 }] }],
    [wind, { ...parts[1], frames: [breeze, { ...breeze, gust: '2' }, breeze] }],
    [water, { ...parts[2], frames: [swell, { ...swell, waveHeight: 6.01 }, swell] }],
    [water, { ...parts[2], frames: [swell, { ...swell, at: 8 }, swell] }]]) {
    assert.throws(() => weatherHandoff(context, JSON.stringify(bad)), /invalid weather pass/u);
  }
});

async function exercise(t, model) {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-weather-pass-')));
  const store = openStudio(join(workspace, 'studio.sqlite'));
  const { missions, library } = store;
  const seen = [];
  let badWind = false;
  const backend = model ? createOllamaBackend({ model }) : {
    provider: 'ollama', model: 'weather:fixture', async installedDigest() { return 'c'.repeat(64); },
    async complete({ messages, structured, format }) {
      const { weather, missionGoal, priorHandoff } = JSON.parse(messages[1].content);
      seen.push(weather);
      assert.equal(structured, true);
      assert.equal(missionGoal, direction);
      assert.equal(priorHandoff, undefined);
      assert.equal(format.additionalProperties, false);
      if (weather.stage) assert.equal(format.properties.frames.minItems, 3);
      const part = badWind && weather.stage === 1 ? { frames: [], note: 'short' } : parts[weather.stage];
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(part) } };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const key = 'weather-direction-test-key';
  const server = createStudioServer({ store, runner, accessKey: key,
    libraryFiles: createLibraryFiles({ storageDirectory: join(workspace, 'library') }),
    webBuilds: createWebBuilds({ storageDirectory: join(workspace, 'browser') }), environmentScratchRoot: join(workspace, 'scratch') });
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true, maxRetries: 4 });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signed = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, Cookie: signed ? cookie : '' }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, await result.text());
    return result.headers.get('location');
  }
  async function drain() {
    for (let i = 0; i < 12; i++) {
      if (!await worker.tick()) return;
      await runner.stop();
    }
    assert.fail('The weather queue did not settle.');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Harbor', media: 'game', creator: 'Studio', description: 'Pilot a buoy through a storm.' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Elsewhere' });
  const path = `/studio/projects/${project}/content/environment`;
  const source = await post(path, { title: 'West Harbor', timeline: JSON.stringify(profile) });
  const [saved] = library.environments(project);
  const direct = `${path}/${saved.id}/direct`;
  const form = { requestId: randomUUID(), direction };
  assert.equal((await send(direct, form, false)).status, 401);
  assert.equal((await send(direct, form)).status, 409);
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  missions.saveScope(project, scope);
  missions.saveScope(other, scope);
  form.scopeId = missions.scope(project).id;
  assert.equal((await send(direct.replace(project, other), { ...form, scopeId: missions.scope(other).id })).status, 404);
  assert.match(await (await send(source)).text(), /Draft weather mission/u);
  const mission = await post(direct, form);
  assert.equal(await post(direct, form), mission);
  assert.equal((await send(direct, { ...form, direction: 'Changed.' })).status, 409);
  const id = mission.split('/').at(-1);
  const preview = path + '?pass=' + id;
  const draft = missions.details(project, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.tasks.map(task => task.specialist), ['Weather Systems Specialist', 'Wind Systems Specialist', 'Water Simulation Specialist']);
  assert.equal((await send(`${mission}/tasks/${draft.tasks[0].id}/remove`, {})).status, 409);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(preview)).status, 409);
  assert.doesNotMatch(await (await send(mission)).text(), /Add specialist task|Compare weather pass/u);
  await post(mission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  await drain();
  const done = missions.details(project, id);
  for (const task of done.tasks) assert.equal(task.run_state, 'completed', task.last_error);
  assert.match(await (await send(mission)).text(), /Compare weather pass/u);
  assert.equal((await send(preview.replace(project, other))).status, 404);
  assert.equal((await send(preview + '&timeline=' + saved.id)).status, 400);
  const pageText = await (await send(preview)).text();
  assert.match(pageText, /Weather pass · Unsaved/u);
  assert.doesNotMatch(pageText, /Build Three.js revision|Download Unity project|Draft weather mission/u);
  const next = missions.weatherPreview(project, id).profile;
  assert.deepEqual(next.storm, profile.storm);
  assert.deepEqual(next.cloth, profile.cloth);
  assert.equal(next.keyframes.at(-1).at, 50);
  assert.deepEqual(library.environments(project), [saved]);
  let updated;
  if (model) {
    t.diagnostic(JSON.stringify(next.keyframes));
    assert.equal(next.keyframes.find(frame => frame.at === 20)?.visibility, 18,
      'The live model missed the requested 18 m visibility at 20 seconds.');
    updated = await post(path, { title: 'Live pass', timeline: JSON.stringify(next) });
  } else {
    assert.match(pageText, /Hide the skyline at &lt;20&gt;/u);
    assert.deepEqual(next, weatherProposal(saved, parts).profile);
    assert.deepEqual(seen.map(packet => packet.notes.length), [0, 1, 2]);
    for (const packet of seen) assert.deepEqual(packet.scene.sourceBeats, profile.keyframes);
    assert.equal(seen[2].beats[1].windEast, -16);
    if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM });
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(8000);
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + mission);
      await page.getByRole('link', { name: 'Compare weather pass' }).click();
      await page.getByRole('button', { name: '20 s', exact: true }).click();
      const conditions = page.locator('[data-conditions]');
      assert.match(await conditions.textContent(), /20.0 s · Rain 67.0.*Visibility 18 m.*Waves 2.00 m/u);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      const canvas = page.locator('[data-score] canvas');
      const graph = await canvas.evaluate(el => el.toDataURL());
      await page.getByLabel('Saved original').check();
      assert.match(await conditions.textContent(), /20.0 s · Rain 33.8/u);
      assert.notEqual(await canvas.evaluate(el => el.toDataURL()), graph);
      await page.getByLabel('Wave height (m)', { exact: true }).fill('1.75');
      await page.getByLabel('Wave height (m)', { exact: true }).blur();
      assert.equal(await page.getByLabel('Weather pass', { exact: true }).isChecked(), true);
      assert.match(await conditions.textContent(), /Waves 1.75 m/u);
      next.keyframes[1].waveHeight = 1.75;
      await page.getByRole('button', { name: 'Save environment and build kit' }).click();
      await page.getByRole('button', { name: 'Build Three.js revision' }).waitFor();
      updated = page.url();
    } else updated = await post(path, { title: 'New pass', timeline: JSON.stringify(next) });
  }
  const version = new URL(updated, origin).searchParams.get('timeline');
  assert.notEqual(version, saved.id);
  assert.deepEqual(library.environment(project, version).profile, next);
  assert.deepEqual(library.environment(project, saved.id), saved);
  assert.match(await post(`${path}/${version}/browser`, { label: 'Playable harbor' }), /\/play$/u);
  if (model) return;
  const stale = await post(direct, { ...form, requestId: randomUUID() });
  missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.equal((await send(stale + '/authorize', { mode: 'yolo', reviewed: missions.details(project, stale.split('/').at(-1)).reviewKey })).status, 409);
  assert.equal((await send(direct, form)).status, 409);
  badWind = true;
  const automatic = await post(direct, { ...form, scopeId: missions.scope(project).id, requestId: randomUUID() });
  await drain();
  const failedId = automatic.split('/').at(-1);
  assert.equal(missions.details(project, failedId).tasks[1].run_state, 'failed');
  assert.equal(seen.length, 5);
  assert.equal((await send(path + '?pass=' + failedId)).status, 409);
  library.unpin(project, saved.kit_version);
  assert.equal((await send(preview)).status, 409);
}

test('weather direction flows through authorized local handoffs into a separate playable timeline', t => exercise(t));
const live = process.env.GAMEBRAIN_TEST_WEATHER_MODEL;
test('installed Ollama specialists author a weather pass', { skip: !live, timeout: 500_000 }, t => exercise(t, live));
