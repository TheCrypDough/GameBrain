import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);

test('publishes a reviewed project announcement and carries its followers into the exact current release', { timeout: 50_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-announcement-'));
  const sources = join(root, 'sources');
  const storage = join(root, 'assets');
  await mkdir(sources);
  const libraryFiles = createLibraryFiles({ sourceDirectory: sources, storageDirectory: storage });
  const key = 'gamebrain-announcement-fixture';
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const nativeVideo = process.env.GAMEBRAIN_TEST_FFMPEG === '1';
  let browser, store, server, port, origin;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = undefined;
  }
  t.after(async () => {
    await browser?.close();
    await stop();
    await rm(root, { recursive: true, force: true });
  });
  function send(path, { fields, cookie = '', from = origin, method, headers } = {}) {
    return fetch(origin + path, { method: method ?? (fields ? 'POST' : 'GET'), redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: from, Cookie: cookie, Connection: 'close', ...headers } });
  }
  async function start() {
    store = openStudio(join(root, 'studio.sqlite'));
    server = createStudioServer({ store, libraryFiles, accessKey: key }).listen(port ?? 0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    origin = `http://127.0.0.1:${port}`;
  }
  const signIn = async () => (await send('/studio/sign-in', { fields: { key } })).headers.get('set-cookie').split(';')[0];
  await start();
  let studio = await signIn();
  const player = { handle: 'beacon-follower', password: 'A unique announcement fixture password' };
  const otherPlayer = { handle: 'other-viewer', password: 'Another announcement fixture password' };
  async function joinCommunity(input, returnTo) {
    const result = await send('/community/join', { fields: { ...input, returnTo } });
    assert.equal(result.status, 303, await result.text());
    assert.equal(result.headers.get('location'), returnTo);
    return result.headers.get('set-cookie').split(';')[0];
  }
  const project = store.createProject({ title: 'The Blue Beacon', media: 'film', creator: 'Relay House', description: 'Private treatment and notes.' });
  const unrelated = store.createProject({ title: 'Unannounced', media: 'game', creator: 'Another creator', description: 'Private project.' });
  const publicPath = `/projects/${project}`;
  const edit = `/studio/projects/${project}/marketing/announcement`;
  const audience = `/studio/projects/${project}/marketing/audience`;
  const campaignEndpoint = audience + '/announcement';
  const creator = `/creators/${store.creators.byName('Relay House').id}`;
  const viewer = await joinCommunity(player, publicPath);
  const other = await joinCommunity(otherPlayer, '/following');
  const follow = (intent, cookie, options = {}) => send(publicPath + '/follow', { fields: { intent, ...options }, cookie });
  async function studioPost(action, fields) {
    const result = await send(edit + '/' + action, { fields, cookie: studio });
    assert.equal(result.status, 303, await result.text());
    assert.equal(result.headers.get('location'), edit);
  }
  const state = () => store.announcements.details(project);
  const version = () => String(state().version);
  const pageText = async (target, cookie) => (await send(target, { cookie })).text();

  assert.equal((await send(edit)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(campaignEndpoint, { fields: { label: 'Festival outreach' } })).status, 401);
  assert.equal((await send(campaignEndpoint, { fields: { label: 'Festival outreach' }, cookie: studio })).status, 409);
  assert.equal((await send(publicPath)).status, 404);
  assert.equal((await send(creator)).status, 404);
  assert.equal((await follow('add', viewer)).status, 404);
  assert.equal((await send(`/projects/${unrelated}/follow`, { fields: { intent: 'add', from: 'following' }, cookie: viewer })).status, 404);
  assert.equal((await send(edit + '/save', { fields: { version: '0', pitch: 'Spoofed' }, cookie: studio, from: 'https://elsewhere.test' })).status, 403);
  assert.equal((await send(edit + '/save', { fields: { version: '0', pitch: 'Unauthorized' }, cookie: viewer })).status, 401);

  const clip = join(sources, 'beacon.webm');
  if (nativeVideo) {
    await execute('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=160x90:r=12:d=1',
      '-an', '-c:v', 'libvpx', '-threads', '1', '-y', clip], { timeout: 10_000, windowsHide: true });
  } else {
    await writeFile(clip, 'A stored trailer fixture for the HTTP byte checks.');
  }
  const trailerBytes = await readFile(clip);
  const releasedMedia = await libraryFiles.attach('beacon.webm', snapshot => store.library.save(null, {
    title: 'Beacon teaser', label: 'Reviewed trailer', credit: 'Relay House', rights: 'Original fixture'
  }, snapshot));
  store.library.pin(unrelated, releasedMedia.assetId, releasedMedia.versionId);
  const draft = { pitch: 'A signal appears after the harbor goes dark. <Join the screening>', window: 'Spring 2027', trailerId: releasedMedia.versionId };
  const mediaPath = `${publicPath}/trailer/${releasedMedia.versionId}`;
  assert.equal((await send(edit + '/save', { fields: { ...draft, version: version() }, cookie: studio })).status, 409);
  store.library.pin(project, releasedMedia.assetId, releasedMedia.versionId);
  await studioPost('save', { ...draft, version: version() });
  assert.equal((await send(publicPath)).status, 404);
  assert.equal((await send(mediaPath)).status, 404);
  assert.equal((await send('/')).status, 200);
  assert.doesNotMatch(await pageText('/'), /The Blue Beacon|Private treatment/u);
  assert.match(await pageText(edit, studio), /Draft trailer/u);

  const storedTrailer = join(storage, releasedMedia.versionId);
  const altered = Buffer.from(trailerBytes);
  altered[0] ^= 1;
  await writeFile(storedTrailer, altered);
  assert.equal((await send(edit + '/publish', { fields: { version: version() }, cookie: studio })).status, 409);
  await writeFile(storedTrailer, trailerBytes);
  let campaignPath;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const owner = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    owner.setDefaultTimeout(8000);
    const [name, value] = studio.split('=');
    await owner.context().addCookies([{ name, value, url: origin }]);
    await owner.goto(origin + edit);
    await owner.getByRole('button', { name: 'Publish announcement', exact: true }).tap();
    assert.equal(await owner.getByLabel('Published announcement link').inputValue(), origin + publicPath);
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), 390);
    await owner.getByRole('link', { name: 'Announcement campaigns' }).click();
    await owner.getByLabel('Announcement campaign name').fill('Festival outreach');
    await owner.getByRole('button', { name: 'Create announcement link' }).click();
    const shared = await owner.getByLabel('Announcement campaign URL').inputValue();
    campaignPath = shared.slice(origin.length);
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), 390);
    await owner.close();
  } else {
    await studioPost('publish', { version: version() });
    const create = await send(campaignEndpoint, { fields: { label: 'Festival outreach' }, cookie: studio });
    assert.equal(create.status, 303);
    campaignPath = publicPath + '?campaign=' + create.headers.get('location').split('#announcement-campaign-')[1];
  }
  const campaignId = new URL(campaignPath, origin).searchParams.get('campaign');
  const duplicate = await send(campaignEndpoint, { fields: { label: 'Festival outreach' }, cookie: studio });
  assert.equal(duplicate.headers.get('location'), `${audience}#announcement-campaign-${campaignId}`);
  const newsletter = await send(campaignEndpoint, { fields: { label: 'Newsletter' }, cookie: studio });
  assert.equal(newsletter.status, 303);
  const newsletterId = newsletter.headers.get('location').split('#announcement-campaign-')[1];
  const counts = () => store.announcements.campaignReport(project).links.map(({ label, visits, follows }) => [label, visits, follows]);
  const recordVisit = (source, visitor, options = {}) =>
    send(publicPath + '/activity', { fields: { kind: 'visit', campaign: source, browser: visitor }, ...options });
  assert.equal((await recordVisit(campaignId, 'invalid')).status, 400);
  assert.equal((await recordVisit(campaignId, randomUUID(), { from: 'https://elsewhere.test' })).status, 403);
  assert.equal((await send(`/projects/${unrelated}/activity`, { fields: { browser: randomUUID(), campaign: campaignId } })).status, 404);
  assert.equal((await send(audience)).headers.get('location'), '/studio/sign-in');
  assert.doesNotMatch(await pageText(campaignPath), /Festival outreach|Newsletter/u);
  assert.doesNotMatch(await pageText(publicPath + '?campaign=' + randomUUID()), /data-announcement-activity/u);
  assert.match(await pageText(creator), /The Blue Beacon/u);
  assert.match(await pageText('/?type=film&q=harbor'), /Coming soon[\s\S]*The Blue Beacon/u);
  assert.doesNotMatch(await pageText('/?type=game'), /The Blue Beacon/u);
  assert.doesNotMatch(await pageText('/?sort=trending'), /The Blue Beacon/u);
  assert.doesNotMatch(await pageText(publicPath), /Private treatment|<Join the screening>/u);
  assert.match(await pageText(publicPath), /&lt;Join the screening&gt;[\s\S]*Spring 2027/u);
  assert.deepEqual(Buffer.from(await (await send(mediaPath)).arrayBuffer()), trailerBytes);
  const range = await send(mediaPath, { headers: { Range: 'bytes=0-7' } });
  assert.equal(range.status, 206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), trailerBytes.subarray(0, 8));
  assert.equal((await send(mediaPath, { method: 'HEAD' })).headers.get('Content-Type'), 'video/webm');
  await writeFile(storedTrailer, altered);
  assert.equal((await send(mediaPath)).status, 409);
  await writeFile(storedTrailer, trailerBytes);

  const stagedVersion = version();
  await studioPost('save', { ...draft, pitch: 'The updated screening pitch.', version: stagedVersion });
  assert.equal((await send(edit + '/publish', { fields: { version: stagedVersion }, cookie: studio })).status, 409);
  assert.doesNotMatch(await pageText(publicPath), /updated screening pitch/u);
  assert.equal((await follow('add', '')).status, 401);
  assert.equal((await send(publicPath + '/follow', { fields: { intent: 'add' }, cookie: viewer, from: 'https://elsewhere.test' })).status, 403);
  let page, visitor;
  if (browser) {
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(8000);
    await page.goto(origin + '/');
    await page.getByRole('link', { name: 'The Blue Beacon', exact: true }).tap();
    await page.getByRole('heading', { name: 'The Blue Beacon', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    if (nativeVideo) {
      const video = page.locator('video[aria-label="Project trailer"]');
      await video.evaluate(node => node.play());
      await page.waitForFunction(() => document.querySelector('video').currentTime > 0.1 && document.querySelector('video').videoWidth === 160);
    }
    const activity = () => page.waitForResponse(response =>
      new URL(response.url()).pathname === publicPath + '/activity' && response.request().method() === 'POST');
    const [recorded] = await Promise.all([activity(), page.goto(origin + campaignPath)]);
    assert.equal(recorded.status(), 204);
    visitor = new URLSearchParams(recorded.request().postData()).get('browser');
    assert.ok(visitor);
    const [reloaded] = await Promise.all([activity(), page.reload()]);
    assert.equal(reloaded.status(), 204);
    await page.getByRole('link', { name: 'Sign in to follow project' }).tap();
    const form = page.locator('form[action="/community/sign-in"]');
    await form.getByLabel('Community handle').fill(player.handle);
    await form.getByLabel('Password').fill(player.password);
    await form.getByRole('button', { name: 'Sign in to Community' }).tap();
    await page.waitForURL(origin + campaignPath);
    await page.getByRole('button', { name: 'Follow project', exact: true }).tap();
    await page.getByRole('button', { name: 'Unfollow project', exact: true }).waitFor();
    assert.equal(page.url(), origin + campaignPath);
  } else {
    visitor = randomUUID();
    assert.equal((await recordVisit(campaignId, visitor)).status, 204);
    const response = await follow('add', viewer, { campaign: campaignId });
    assert.equal(response.headers.get('location'), campaignPath);
  }
  assert.equal((await recordVisit(newsletterId, visitor)).status, 204);
  assert.equal((await recordVisit(newsletterId, randomUUID())).status, 204);
  assert.equal((await follow('remove', viewer, { campaign: campaignId })).status, 303);
  assert.equal((await follow('add', viewer, { campaign: newsletterId })).status, 303);
  assert.deepEqual(counts(), [['Festival outreach', 1, 1], ['Newsletter', 1, 0]]);
  assert.match(await pageText(audience, studio), /Festival outreach[\s\S]*1 visit\s*· 1 first-time follow/u);
  assert.equal((await follow('add', viewer)).status, 303);
  assert.equal((await follow('add', viewer)).status, 303);
  assert.equal(state().followers, 1);
  assert.match(await pageText('/following', viewer), /Coming soon[\s\S]*The Blue Beacon/u);
  assert.doesNotMatch(await pageText('/following', other), /The Blue Beacon/u);
  const privateLibrary = `/studio/library/assets/${releasedMedia.assetId}/versions/${releasedMedia.versionId}/preview`;
  assert.equal((await send(privateLibrary)).status, 401);

  const revision = store.addRevision(project, { label: 'First screening', destination: 'external',
    url: 'https://example.test/screening', notes: 'Private screenings.' });
  store.review(project, revision, { decision: 'accepted', reviewer: 'Fixture', evidence: 'Approved film.' });
  const releaseId = store.publish(project, revision);
  const exactRelease = `/releases/${releaseId}`;
  assert.equal((await recordVisit(campaignId, randomUUID())).status, 404);
  assert.equal((await send(campaignEndpoint, { fields: { label: 'After launch' }, cookie: studio })).status, 409);
  const olderCampaign = await pageText(campaignPath);
  assert.ok(olderCampaign.includes(exactRelease));
  assert.doesNotMatch(olderCampaign, /data-announcement-activity/u);
  assert.doesNotMatch(await pageText('/'), /View announcement for The Blue Beacon/u);
  assert.match(await pageText(publicPath), new RegExp(exactRelease, 'u'));
  assert.match(await pageText('/following', viewer), /The Blue Beacon[\s\S]*First screening/u);
  assert.doesNotMatch(await pageText('/following', other), /First screening/u);
  if (page) {
    await page.goto(origin + '/following');
    await page.getByRole('link', { name: 'The Blue Beacon', exact: true }).tap();
    await page.waitForURL(origin + exactRelease);
    await page.getByRole('button', { name: 'Unfollow project', exact: true }).waitFor();
    await browser.close();
    browser = undefined;
  }

  await stop();
  await start();
  studio = await signIn();
  assert.equal(state().followers, 1);
  assert.deepEqual(counts(), [['Festival outreach', 1, 1], ['Newsletter', 1, 0]]);
  assert.match(await pageText('/following', viewer), /First screening/u);
  assert.match(await pageText(publicPath), /&lt;Join the screening&gt;/u);
  const account = store.community.viewer(origin, viewer);
  store.moderation.fileReport(releaseId, account.id, { category: 'rights', details: 'A temporary fixture review.' });
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Hold the release for review.' });
  assert.doesNotMatch(await pageText(publicPath), /View current release/u);
  assert.doesNotMatch(await pageText('/'), /View announcement for The Blue Beacon/u);
  assert.doesNotMatch(await pageText('/following', viewer), /First screening/u);
  store.moderation.restore(revision, { heldBy: store.moderation.dashboard().holds.rows[0].id, note: 'Fixture review is complete.' });
  store.library.unpin(project, releasedMedia.versionId);
  assert.equal((await send(mediaPath)).status, 404);
  assert.doesNotMatch(await pageText(publicPath), /Project trailer/u);
  await studioPost('save', { pitch: 'The updated screening pitch.', version: version() });
  await studioPost('publish', { version: version() });
  assert.match(await pageText(publicPath), /updated screening pitch/u);
  assert.equal((await send(mediaPath)).status, 404);
  await studioPost('withdraw', { version: version() });
  assert.equal((await send(publicPath)).status, 404);
  assert.equal((await send(exactRelease)).status, 200);
  assert.equal((await follow('remove', viewer, { from: 'following' })).headers.get('location'), '/following');
  assert.doesNotMatch(await pageText('/following', viewer), /First screening/u);
});

test('an existing project follow stays organic after the campaign migration', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-announcement-upgrade-'));
  const database = join(root, 'studio.sqlite');
  let store = openStudio(database);
  t.after(async () => {
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  const project = store.createProject({ title: 'Upgrade fixture', creator: 'Relay House', media: 'game', description: 'Private notes.' });
  store.announcements.save(project, { version: '0', pitch: 'A public announcement.' });
  store.announcements.publish(project, '1');
  const origin = 'http://127.0.0.1';
  const session = await store.community.register({ handle: 'existing-viewer', password: 'A private fixture password' }, origin);
  const account = store.community.viewer(origin, session.split(';')[0]).id;
  store.announcements.follow(project, account, 'add');
  store.close();
  store = null;
  const old = new DatabaseSync(database);
  try {
    old.exec(`DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen; ALTER TABLE launch_placement DROP COLUMN press_versions; DROP TABLE revision_play_test; DROP TABLE project_follow_origin; DROP TABLE announcement_visit_seen;
      DROP TABLE announcement_visit_daily; DROP TABLE announcement_campaign; PRAGMA user_version = 61;`);
  } finally {
    old.close();
  }
  store = openStudio(database);
  assert.equal(store.announcements.isFollowing(project, account), true);
  const campaign = store.announcements.createCampaign(project, { label: 'New channel' });
  store.announcements.follow(project, account, 'remove');
  store.announcements.follow(project, account, 'add', campaign);
  assert.equal(store.announcements.isFollowing(project, account), true);
  assert.equal(store.announcements.campaignReport(project).links[0].follows, 0);
});
