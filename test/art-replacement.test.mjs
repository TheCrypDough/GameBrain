import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a browser replacement keeps the original image and starts its own private art review', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-art-replacement-'));
  const sourceDirectory = join(root, 'inbox');
  const storageDirectory = join(root, 'library');
  const database = join(root, 'studio.sqlite');
  const accessKey = 'fixture-art-replacement-key';
  const original = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAEUlEQVR4nGP41GVNEDGMKgIAd9mkoQDle6sAAAAASUVORK5CYII=', 'base64');
  const candidate = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAE0lEQVR4nGPQyHlAEmIY1UALDQAV2roB+uG7RwAAAABJRU5ErkJggg==', 'base64');
  const change = 'Give the beacon a wider blue profile.';
  const approval = 'The wider blue beacon reads clearly.';
  let origin, cookie, store, server;
  function send(path, fields, { signedIn = true, from = origin } = {}) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      body: fields instanceof FormData ? fields : fields && new URLSearchParams(fields),
      headers: { Origin: from, Connection: 'close', Cookie: signedIn ? cookie ?? '' : '' } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function close() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  async function open() {
    store = openStudio(database);
    server = createStudioServer({ store, accessKey,
      libraryFiles: createLibraryFiles({ sourceDirectory, storageDirectory }) }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    cookie = (await send('/studio/sign-in', { key: accessKey }, { signedIn: false })).headers.get('set-cookie').split(';')[0];
  }
  t.after(async () => {
    await close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(sourceDirectory);
  await writeFile(join(sourceDirectory, 'original.png'), original);
  await open();
  const project = store.createProject({ title: 'Beacon design', media: 'game', creator: 'Test artist', description: 'The relay game.' });
  const other = store.createProject({ title: 'Unrelated film', media: 'film', creator: 'Test artist', description: 'Independent film.' });
  const base = `/studio/projects/${project}`;
  const board = base + '/art-direction';
  const [asset, originalId] = (await post('/studio/library/assets', {
    file: 'original.png', title: 'Station beacon', label: 'Orange concept', rights: 'First original artwork'
  })).split('#version-');
  await post(`${asset}/versions/${originalId}/pin`, { projectId: project });
  await post(`${asset}/versions/${originalId}/pin`, { projectId: other });
  const source = board + '/' + originalId;
  const decisionId = (await post(source, { decision: 'changes', note: change })).split('#decision-')[1];
  const upload = source + '/replace';
  await close();
  const old = new DatabaseSync(database);
  try { old.exec('DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen; ALTER TABLE launch_placement DROP COLUMN press_versions; DROP TABLE revision_play_test; DROP TABLE project_follow_origin; DROP TABLE announcement_visit_seen; DROP TABLE announcement_visit_daily; DROP TABLE announcement_campaign; DROP TABLE listing_draft; DROP TABLE project_decision; DROP TABLE brief_tool_search_plan; DROP TABLE automatic_tool_search_scope; DROP TABLE project_tool_search; DROP TABLE specialist_model; DROP TRIGGER automatic_council_after_revision; DROP TABLE automatic_council_intake; DROP TABLE automatic_council_scope; DROP TABLE storyboard_cut; DROP TABLE storyboard_version; DROP TABLE storyboard; DROP TABLE game_design_version; DROP TABLE revision_cover; DROP TABLE art_replacement; PRAGMA user_version = 51;'); }
  finally { old.close(); }
  await open();
  const form = ({ id = decisionId, label = 'Blue replacement', bytes = candidate, filename = 'new.png' } = {}) => {
    const data = new FormData();
    data.set('decisionId', id);
    data.set('label', label);
    data.set('image', new File([bytes], filename, { type: 'image/png' }));
    return data;
  };
  assert.equal((await send(upload, form(), { signedIn: false })).status, 401);
  assert.equal((await send(upload, form(), { from: 'https://elsewhere.test' })).status, 403);
  assert.equal((await send(upload.replace(project, other), form())).status, 409);
  assert.equal((await send(upload, form({ filename: 'mismatch.webp' }))).status, 400);
  assert.equal((await send(upload, form({ bytes: Buffer.alloc(4 * 1024 * 1024 + 1) }))).status, 413);
  const multiple = form();
  multiple.append('image', multiple.get('image'));
  assert.equal((await send(upload, multiple)).status, 400);
  assert.equal((await readdir(storageDirectory)).length, 1);

  let replacement;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + source);
      await page.getByLabel('Version label').fill('Blue replacement');
      await page.getByLabel('Replacement image', { exact: true }).setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: candidate });
      await page.getByRole('button', { name: 'Upload replacement for review' }).tap();
      await page.getByRole('heading', { name: 'Compare original and replacement' }).waitFor();
      const images = page.locator('.comparison-grid img');
      assert.equal(await images.count(), 2);
      await images.nth(1).scrollIntoViewIfNeeded();
      await page.waitForFunction(() => Array.from(document.querySelectorAll('.comparison-grid img'), image => image.naturalWidth).join('/') === '12/16');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      replacement = new URL(page.url()).pathname;
      assert.equal(store.artDirection.details(project, replacement.split('/').at(-1), 1).asset.decision, null);
      await page.getByLabel('What works or needs to change?').fill(approval);
      await page.getByRole('button', { name: 'Approve this image' }).tap();
      await page.getByText(approval, { exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  } else {
    replacement = await post(upload, form());
    assert.equal(store.artDirection.details(project, replacement.split('/').at(-1), 1).asset.decision, null);
    await post(replacement, { decision: 'approved', note: approval });
  }
  const replacementId = replacement.split('/').at(-1);
  const [retry, simultaneous] = await Promise.all([post(upload, form()), post(upload, form())]);
  assert.equal(retry, replacement);
  assert.equal(simultaneous, replacement);
  assert.equal((await send(upload, form({ bytes: original }))).status, 409);
  assert.equal((await readdir(storageDirectory)).length, 2);
  const download = await send(`${asset}/versions/${replacementId}/download`);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), candidate);
  assert.match(await (await send(asset)).text(), /Open Art Direction comparison/u);
  assert.equal((await send(`${asset}/versions/${replacementId}/preview`, undefined, { signedIn: false })).status, 401);
  assert.equal((await send(replacement.replace(project, other))).status, 404);
  assert.ok(store.library.projectAssets(project).some(item => item.version_id === replacementId));
  assert.equal(store.artDirection.details(project, originalId, 1).asset.decision, 'changes');
  assert.match(await (await send(source)).text(), /Recent replacements[\s\S]*Blue replacement/u);

  const second = await post(upload, form({ label: 'Another option' }));
  await post(base + '/assets', { versionId: second.split('/').at(-1) });
  await post(source, { decision: 'approved', previous: decisionId, note: 'Archive the original.' });
  assert.equal((await send(upload, form({ label: 'Stale option' }))).status, 409);
  await close();
  await open();
  assert.match(await (await send(second)).text(), /Awaiting review · Unpinned[\s\S]*Compare original and replacement/u);
  assert.match(await (await send(replacement)).text(), /Blue replacement · Approved[\s\S]*Give the beacon a wider blue profile/u);
  assert.deepEqual(Buffer.from(await (await send(`${asset}/versions/${originalId}/preview`)).arrayBuffer()), original);
});
