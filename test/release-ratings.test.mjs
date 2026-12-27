import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('rates a released revision once per account across publication links, moderation and restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-release-ratings-'));
  const database = join(directory, 'studio.sqlite');
  const accessKey = 'fixture-ratings-studio-key';
  const webBuilds = createWebBuilds({ storageDirectory: join(directory, 'web') });
  let server, store, origin, port;
  async function open() {
    store = openStudio(database);
    server = createStudioServer({ store, accessKey, webBuilds }).listen(port ?? 0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    origin = `http://127.0.0.1:${port}`;
  }
  async function close() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  t.after(async () => {
    await close();
    await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  await open();
  const send = (path, fields, cookie = '', from = origin) => fetch(origin + path, { redirect: 'manual',
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
    headers: { Origin: from, Cookie: cookie, Connection: 'close' } });
  const cookieOf = response => response.headers.get('set-cookie').split(';')[0];
  const review = { decision: 'accepted', reviewer: 'Creator', evidence: 'Reviewed fixture build.' };
  const project = store.createProject({ title: 'Relay at Dawn', creator: 'Fixture Studio', media: 'game', description: 'A browser puzzle.' });
  const revision = await webBuilds.assemble([{ path: 'index.html',
    content: Buffer.from('<title>Relay at Dawn</title><button onclick="this.textContent=\'Signal found\'">Pulse</button>') }],
  build => store.addRevision(project, { label: '1.0', destination: 'browser', notes: 'Original browser release.' }, null, null, build));
  const addExternal = (label, destination = 'external', url = 'https://example.test/relays') => {
    const id = store.addRevision(project, { label, destination, url, notes: 'External edition.' });
    store.review(project, id, review);
    return id;
  };
  store.review(project, revision, review);
  const original = store.publish(project, revision);
  const release = '/releases/' + original;
  const account = { handle: 'fixture-arcade-reviewer', password: 'A sufficiently strong fixture password.' };
  const first = cookieOf(await send('/community/join', account));
  const second = cookieOf(await send('/community/join', { ...account, handle: 'fixture-second-player' }));
  assert.equal((await send(release + '/vote', { intent: 'add' }, first)).status, 303);

  await close();
  const v49 = new DatabaseSync(database);
  try { v49.exec('DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen; ALTER TABLE launch_placement DROP COLUMN press_versions; DROP TABLE revision_play_test; DROP TABLE project_follow_origin; DROP TABLE announcement_visit_seen; DROP TABLE announcement_visit_daily; DROP TABLE announcement_campaign; DROP TABLE listing_draft; DROP TABLE project_decision; DROP TABLE brief_tool_search_plan; DROP TABLE automatic_tool_search_scope; DROP TABLE project_tool_search; DROP TABLE specialist_model; DROP TRIGGER automatic_council_after_revision; DROP TABLE automatic_council_intake; DROP TABLE automatic_council_scope; DROP TABLE storyboard_cut; DROP TABLE storyboard_version; DROP TABLE storyboard; DROP TABLE game_design_version; DROP TABLE revision_cover; DROP TABLE art_replacement; DROP TABLE art_decision; DROP TABLE release_rating; PRAGMA user_version = 49;'); }
  finally { v49.close(); }
  await open();
  const studio = cookieOf(await send('/studio/sign-in', { key: accessKey }));
  const ratingSection = async (path, cookie) => {
    const response = await send(path, undefined, cookie);
    assert.equal(response.status, 200);
    return /<section[^>]+id="ratings"[\s\S]*?<\/section>/u.exec(await response.text())[0];
  };
  const score = (value, rest) => ({ intent: 'save', score: value, ...rest });
  assert.match(await ratingSection(release), /No player ratings yet/u);
  assert.match(await (await send(release)).text(), /1 upvote/u);
  assert.equal((await send(release + '/rating', score(3))).status, 401);
  assert.equal((await send(release + '/rating', score(3), studio)).status, 401);
  assert.equal((await send(release + '/rating', score(3), first, 'https://example.test')).status, 403);
  for (const bad of ['0', '6', '2.5', '05', '']) {
    assert.equal((await send(release + '/rating', score(bad), first)).status, 400);
  }
  assert.match(await ratingSection(release), /No player ratings yet/u);
  const campaign = store.audience.createCampaign(project, { releaseId: original, label: 'Fixture launch' });
  const returned = `${release}?campaign=${campaign}`;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = first.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + release);
      await page.getByRole('link', { name: 'Play in browser' }).tap();
      await page.waitForURL(origin + release + '/play');
      // On a phone the lower part of the game starts below the fold.
      // Bring the player into view before sending a single touch.
      const player = page.locator('iframe.web-player');
      await player.scrollIntoViewIfNeeded();
      const bounds = await player.boundingBox();
      assert.ok(bounds && bounds.y >= 0 && Math.round(bounds.y + bounds.height) <= page.viewportSize().height);
      const frame = page.frameLocator('iframe');
      await frame.getByRole('button', { name: 'Pulse' }).tap();
      await frame.getByRole('button', { name: 'Signal found' }).waitFor();
      await page.goto(origin + returned);
      await page.getByLabel('Your rating').selectOption('5');
      await page.getByRole('button', { name: 'Save rating' }).tap();
      await page.getByText('5.0 out of 5 · 1 rating').waitFor();
      assert.equal(new URL(page.url()).search + new URL(page.url()).hash, `?campaign=${campaign}#ratings`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  } else {
    const saved = await send(release + '/rating', score(5, { campaign }), first);
    assert.equal(saved.status, 303);
    assert.equal(saved.headers.get('location'), returned + '#ratings');
  }

  const steam = addExternal('Steam edition', 'store', 'https://store.steampowered.com/app/123456/relay/');
  const alias = store.publish(project, revision, { targetRevisionIds: [steam] });
  const aliasPath = '/releases/' + alias;
  const alternateEdition = '/releases/' + store.releaseTargets(alias)[0].id;
  assert.notEqual(alias, original);
  assert.match(await ratingSection(aliasPath, first), /value="5" selected/u);
  assert.match(await ratingSection(alternateEdition), /No player ratings yet/u);
  assert.equal((await send(aliasPath + '/rating', score(3), second)).status, 303);
  assert.match(await ratingSection(release), /4\.0 out of 5 · 2 ratings/u);
  assert.equal((await send(aliasPath + '/rating', score(2), first)).status, 303);
  assert.equal((await send(release + '/rating', score(2), first)).status, 303);
  const average = await ratingSection(release);
  assert.match(average, /2\.5 out of 5 · 2 ratings/u);
  assert.doesNotMatch(average, /fixture-arcade-reviewer|fixture-second-player|Remove rating/u);
  assert.match(await (await send('/studio/projects/' + project, undefined, studio)).text(), /Player rating · 2\.5 out of 5 · 2 ratings/u);
  assert.equal((await send(aliasPath + '/rating', { intent: 'remove' }, first)).status, 303);
  assert.match(await ratingSection(release), /3\.0 out of 5 · 1 rating/u);
  assert.doesNotMatch(await ratingSection(release, first), /Remove rating/u);

  const updated = addExternal('2.0');
  const newRelease = store.publish(project, updated);
  const latest = '/releases/' + newRelease;
  assert.match(await ratingSection(latest, second), /No player ratings yet/u);
  assert.equal((await send(release + '/report', { category: 'rights', details: 'Review the fixture credits.' }, first)).status, 303);
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Review credits before reopening.' });
  assert.equal((await send(aliasPath)).status, 404);
  assert.equal((await send(release + '/rating', score(1), second)).status, 404);
  const [hold] = store.moderation.dashboard().holds.rows;
  store.moderation.restore(revision, { heldBy: hold.id, note: 'Credits verified.' });
  await close();
  await open();
  assert.match(await ratingSection(aliasPath, second), /3\.0 out of 5 · 1 rating/u);
  assert.match(await ratingSection(latest), /No player ratings yet/u);
  store.withdraw(project, newRelease);
  assert.equal((await send(aliasPath + '/rating', { intent: 'remove' }, second)).status, 404);
  assert.equal((await send(release)).status, 404);
});
