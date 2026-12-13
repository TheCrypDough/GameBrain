import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('reviews pinned art by project and version, and sends a requested revision to an approved specialist', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-art-direction-'));
  const sourceDirectory = join(root, 'source');
  const storageDirectory = join(root, 'library');
  const database = join(root, 'studio.sqlite');
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64');
  const accessKey = 'art-review-testing-key';
  const note = 'Increase the contrast of the orange beacon against the blue fog.';
  const received = [];
  const handoff = 'Prepare two high-contrast beacon silhouettes and compare them at the target camera distance.';
  let store, server, worker, runner, origin, cookie;
  let now = Date.now();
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
  function send(path, fields, { signedIn = true, from = origin } = {}) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Connection: 'close', Cookie: signedIn ? cookie ?? '' : '', Origin: from } });
  }
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, await result.text());
    return result.headers.get('location');
  }
  async function start() {
    store = openStudio(database);
    const backend = { model: 'art-test-model', provider: 'ollama', installedDigest: async () => 'a'.repeat(64),
      async complete(request) {
        received.push(request);
        return { complete: true, message: { role: 'assistant', content: handoff } };
      } };
    runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
      localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, clock: () => now }) });
    worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    server = createStudioServer({ store, runner, accessKey, libraryFiles }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    const login = await send('/studio/sign-in', { key: accessKey }, { signedIn: false });
    cookie = login.headers.get('set-cookie').split(';')[0];
  }

  await mkdir(sourceDirectory);
  await writeFile(join(sourceDirectory, 'beacon.png'), png);
  await writeFile(join(sourceDirectory, 'notes.txt'), 'Reference text.');
  await start();
  const project = store.createProject({ title: 'Beacon Room', media: 'game', creator: 'Fixture Studio', description: 'An original relay game.' });
  const other = store.createProject({ title: 'Other film', media: 'film', creator: 'Fixture Studio', description: 'A separate project.' });
  const third = store.createProject({ title: 'No pins', media: 'game', creator: 'Fixture Studio', description: 'Has no rights to project art history.' });
  const projectPath = `/studio/projects/${project}`;
  const board = projectPath + '/art-direction';
  const [asset, versionId] = (await post('/studio/library/assets', { file: 'beacon.png', title: 'Beacon concept', label: 'First painting',
    rights: 'Original studio art' })).split('#version-');
  await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
  const [reference, referenceId] = (await post('/studio/library/assets', { file: 'notes.txt', title: 'Notes', label: 'Draft' })).split('#version-');
  await post(`${reference}/versions/${referenceId}/pin`, { projectId: project });
  await close();
  const old = new DatabaseSync(database);
  try { old.exec('DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen; ALTER TABLE launch_placement DROP COLUMN press_versions; DROP TABLE revision_play_test; DROP TABLE project_follow_origin; DROP TABLE announcement_visit_seen; DROP TABLE announcement_visit_daily; DROP TABLE announcement_campaign; DROP TABLE listing_draft; DROP TABLE project_decision; DROP TABLE brief_tool_search_plan; DROP TABLE automatic_tool_search_scope; DROP TABLE project_tool_search; DROP TABLE specialist_model; DROP TRIGGER automatic_council_after_revision; DROP TABLE automatic_council_intake; DROP TABLE automatic_council_scope; DROP TABLE storyboard_cut; DROP TABLE storyboard_version; DROP TABLE storyboard; DROP TABLE game_design_version; DROP TABLE revision_cover; DROP TABLE art_replacement; DROP TABLE art_decision; PRAGMA user_version = 50;'); }
  finally { old.close(); }
  await start();

  const detail = board + '/' + versionId;
  const preview = `${asset}/versions/${versionId}/preview`;
  assert.equal((await send(board, undefined, { signedIn: false })).status, 303);
  assert.equal((await send(preview, undefined, { signedIn: false })).status, 401);
  assert.equal((await send(detail, { decision: 'changes', note }, { signedIn: false })).status, 401);
  assert.equal((await send(detail, { decision: 'changes', note }, { from: 'https://unrelated.test' })).status, 403);
  assert.equal((await send(board + '/' + referenceId)).status, 404);
  assert.equal((await send(`/studio/projects/${third}/art-direction/${versionId}`, { decision: 'changes', note })).status, 404);
  assert.deepEqual(Buffer.from(await (await send(preview)).arrayBuffer()), png);

  let decisionPath;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + projectPath);
      await page.getByRole('link', { name: 'Art Direction', exact: true }).tap();
      await page.getByRole('link', { name: 'Beacon concept · First painting' }).tap();
      const image = page.getByRole('img', { name: 'Beacon concept · First painting' });
      await image.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector('.library-preview')?.naturalWidth === 1);
      await page.getByLabel('What works or needs to change?').fill(note);
      await page.getByRole('button', { name: 'Request changes' }).tap();
      await page.getByText(note, { exact: true }).waitFor();
      decisionPath = new URL(page.url()).pathname + new URL(page.url()).hash;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  } else {
    decisionPath = await post(detail, { decision: 'changes', note });
  }
  const decisionId = decisionPath.split('#decision-')[1];
  assert.ok(decisionId);
  assert.equal(await post(detail, { decision: 'changes', note }), decisionPath);
  assert.equal((await send(detail, { decision: 'approved', note: 'Stale decision.' })).status, 409);
  assert.equal((await send(detail + '/draft', { decisionId, roleId: 'concept-artist' })).status, 409);
  assert.equal(store.artDirection.details(project, versionId, 1).history.rows.length, 1);

  store.missions.saveScope(project, { workspace: root, mode: 'yolo', actions: ['plan'], agentIds: [specialistConsultant.id] });
  assert.equal((await send(detail + '/draft', { decisionId, roleId: 'dialogue-specialist' })).status, 409);
  const request = { decisionId, roleId: 'concept-artist' };
  const [missionPath, retry] = await Promise.all([post(detail + '/draft', request), post(detail + '/draft', request)]);
  assert.equal(retry, missionPath);
  const missionId = missionPath.split('/').at(-1);
  const mission = () => store.missions.details(project, missionId);
  assert.equal(mission().state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.match(await (await send(missionPath)).text(), /Original art decision/u);
  assert.equal((await send(`${missionPath}/tasks/${mission().tasks[0].id}/remove`, {})).status, 409);
  await post(missionPath + '/authorize', { mode: 'yolo', reviewed: mission().reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  now += 4000;
  assert.equal(await worker.tick(), true);
  assert.equal(mission().tasks[0].answer, handoff);
  assert.equal(received.length, 1);
  assert.match(received[0].messages[0].content, /Concept Artist/u);
  const packet = JSON.parse(received[0].messages[1].content);
  assert.equal(packet.missionGoal, note);
  assert.ok(packet.instructions.includes(versionId));
  assert.ok(packet.instructions.includes(createHash('sha256').update(png).digest('hex')));
  assert.equal(received[0].messages[1].images, undefined);

  const otherBoard = `/studio/projects/${other}/art-direction`;
  await post(`${asset}/versions/${versionId}/pin`, { projectId: other });
  assert.doesNotMatch(await (await send(otherBoard)).text(), /Changes requested/u);
  await post(otherBoard + '/' + versionId, { decision: 'approved', note: 'Good for our separate film.' });
  assert.match(await (await send(board)).text(), /Changes requested/u);
  const replacement = (await post(asset + '/versions', { file: 'beacon.png', label: 'Replacement' })).split('#version-')[1];
  await post(`${asset}/versions/${replacement}/pin`, { projectId: project });
  assert.equal(store.artDirection.details(project, replacement, 1).asset.decision, null);
  const replacementPath = board + '/' + replacement;
  await writeFile(join(storageDirectory, replacement), Buffer.alloc(png.length));
  assert.equal((await send(replacementPath, { decision: 'approved', note: 'Should reject modified bytes.' })).status, 409);
  await writeFile(join(storageDirectory, replacement), png);
  const interim = (await post(replacementPath, { decision: 'changes', note: 'Try one more silhouette.' })).split('#decision-')[1];
  const obsolete = await post(replacementPath + '/draft', { decisionId: interim, roleId: 'concept-artist' });
  const obsoleteId = obsolete.split('/').at(-1);
  await post(replacementPath, { decision: 'approved', note: 'Readable at the target camera distance.', previous: interim });
  assert.equal((await send(obsolete + '/authorize', {
    mode: 'yolo', reviewed: store.missions.details(project, obsoleteId).reviewKey
  })).status, 409);
  await post(detail, { decision: 'approved', note: 'Keep the original for the archive.', previous: decisionId });
  assert.equal((await send(detail + '/draft', request)).status, 409);
  await post(projectPath + '/assets', { versionId });
  assert.equal((await send(detail, { decision: 'changes', note })).status, 409);

  await close();
  await start();
  const history = await (await send(detail)).text();
  assert.match(history, /Approved · Unpinned/u);
  assert.match(history, /Increase the contrast/u);
  assert.match(history, /Open art revision mission/u);
  assert.match(await (await send(replacementPath)).text(), /Readable at the target camera distance/u);
});
