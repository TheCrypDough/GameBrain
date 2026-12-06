import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('creator profiles preserve credit, follows and public availability across release changes', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'gamebrain-creator-test-'));
  const filename = join(folder, 'studio.sqlite');
  const key = 'fixture-creator-profile-studio-key';
  const creator = 'Harbor <Collective>';
  const player = { handle: 'fixture-viewer', password: 'A unique fixture password' };
  let store, server, port, origin;
  async function start() {
    store = openStudio(filename);
    server = createStudioServer({ store, accessKey: key }).listen(port ?? 0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    origin = `http://127.0.0.1:${port}`;
  }
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = undefined;
  }
  t.after(async () => {
    await stop();
    await rm(folder, { recursive: true, force: true });
  });
  await start();
  const send = (path, { fields, cookie = '', from = origin } = {}) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
    headers: { Cookie: cookie, Origin: from, Connection: 'close' }
  });
  const cookieFrom = response => response.headers.get('set-cookie').split(';')[0];
  const studio = cookieFrom(await send('/studio/sign-in', { fields: { key } }));
  const addProject = (title, media, credit = creator) => store.createProject({ title, media, creator: credit, description: 'A test project.' });
  const game = addProject('Harbor Relay', 'game');
  const film = addProject('Light on the Water', 'film');
  const privateProject = addProject('Private script', 'film');
  const unrelated = addProject('Other Game', 'game', 'Another creator');
  const id = store.creators.byName(creator).id;
  const profile = `/creators/${id}`;
  const editor = '/studio' + profile;
  const follow = profile + '/follow';
  const legacyProfile = '/creators?name=' + encodeURIComponent(creator);
  const fields = { bio: 'We make <small> stories.', website: 'https://harbor.example.test',
    social: 'https://social.example.test/harbor' };
  assert.equal(store.projectDetails(film).creatorProfileId, id);
  assert.equal((await send(profile)).status, 404);
  assert.equal((await send(editor)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(editor, { fields })).status, 401);
  assert.equal((await send(editor, { fields, cookie: studio, from: 'https://elsewhere.example.test' })).status, 403);
  const returnTo = await send(editor, { fields, cookie: studio });
  assert.equal(returnTo.headers.get('location'), editor + '?saved=yes');
  assert.equal((await send(profile)).status, 404);
  assert.equal((await send(legacyProfile)).status, 404);
  for (const social of ['javascript:alert(1)', 'https://user:secret@example.test/']) {
    assert.equal((await send(editor, { fields: { ...fields, bio: 'Replacement', social }, cookie: studio })).status, 400);
  }
  assert.equal(store.creators.get(id).bio, fields.bio);
  assert.ok((await (await send(`/studio/projects/${privateProject}`, { cookie: studio })).text()).includes(editor));

  function publish(project, label) {
    const revision = store.addRevision(project, { label, destination: 'external', url: 'https://example.test/play', notes: 'Test revision.' });
    store.review(project, revision, { decision: 'accepted', reviewer: 'Fixture', evidence: 'Reviewed privately.' });
    return { revision, release: store.publish(project, revision) };
  }
  const first = publish(game, '0.1');
  const screening = publish(film, 'First cut');
  const otherGame = publish(unrelated, 'Unrelated version');
  const otherCreator = store.creators.byName('Another creator').id;
  const leaderboard = async () => (await send('/leaderboard')).text();
  assert.match(await leaderboard(), /Creators appear here when their public projects receive upvotes/u);
  const publicPage = await (await send(profile)).text();
  assert.match(publicPage, /Harbor &lt;Collective&gt;[\s\S]*We make &lt;small&gt; stories/u);
  assert.match(publicPage, /href="https:\/\/harbor\.example\.test\/"/u);
  assert.match(publicPage, /href="https:\/\/social\.example\.test\/harbor"/u);
  assert.doesNotMatch(publicPage, /Private script|Other Game/u);
  assert.ok((await (await send(legacyProfile)).text()).includes(origin + profile));
  const filmsOnly = await (await send(profile + '?type=film')).text();
  assert.match(filmsOnly, /Light on the Water/u);
  assert.doesNotMatch(filmsOnly, /Harbor Relay/u);
  const releasePage = `/releases/${first.release}`;
  assert.ok((await (await send(releasePage)).text()).includes(`href="${profile}"`));
  assert.equal((await send('/following')).headers.get('location'), '/community?returnTo=%2Ffollowing');
  assert.equal((await send(follow, { fields: { intent: 'add' }, cookie: studio })).status, 401);
  const login = await send('/community/join', { fields: { ...player, returnTo: profile } });
  assert.equal(login.headers.get('location'), profile);
  const firstPlayer = cookieFrom(login);
  const secondPlayer = cookieFrom(await send('/community/join', {
    fields: { handle: 'second-viewer', password: 'A separate fixture password' }
  }));
  for (const [releaseId, cookie] of [[first.release, firstPlayer], [first.release, firstPlayer], [first.release, secondPlayer],
    [screening.release, firstPlayer], [otherGame.release, secondPlayer]]) {
    assert.equal((await send(`/releases/${releaseId}/vote`, { fields: { intent: 'add' }, cookie })).status, 303);
  }
  const ranks = () => store.creatorLeaderboard().map(item => [item.id, item.upvotes, item.rank]);
  assert.deepEqual(ranks(), [[id, 3, 1], [otherCreator, 1, 2]]);
  assert.doesNotMatch(await leaderboard(), /fixture-viewer|second-viewer|Private script/u);
  assert.equal((await send(editor, { fields, cookie: firstPlayer })).status, 401);
  assert.equal((await send(follow, { fields: { intent: 'add' }, cookie: firstPlayer, from: 'https://elsewhere.example.test' })).status, 403);

  await t.test('follows a creator and opens their feed in a phone-width browser', { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async () => {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(origin + '/');
      await page.getByRole('link', { name: 'Creator leaderboard', exact: true }).click();
      const ranked = page.getByRole('list', { name: 'Ranked creators' });
      assert.equal(await ranked.getByRole('listitem').first().innerText().then(text => text.replace(/\s+/gu, ' ')), `1. ${creator} 3 upvotes`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('link', { name: creator, exact: true }).click();
      await page.getByText('Share creator profile', { exact: true }).click();
      assert.equal(await page.getByLabel('Profile link').inputValue(), origin + profile);
      await page.getByRole('link', { name: 'Sign in to follow' }).click();
      const form = page.locator('form[action="/community/sign-in"]');
      await form.getByLabel('Community handle').fill(player.handle);
      await form.getByLabel('Password').fill(player.password);
      await form.getByRole('button', { name: 'Sign in to Community' }).click();
      await page.waitForURL(origin + profile);
      await page.getByRole('button', { name: 'Follow', exact: true }).click();
      await page.getByText('1 follower', { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Discover' }).first().click();
      await page.getByRole('link', { name: 'Following', exact: true }).click();
      await page.getByRole('heading', { name: 'Following', exact: true }).waitFor();
      assert.equal(await page.getByRole('link', { name: 'Harbor Relay', exact: true }).count(), 1);
      assert.equal(await page.getByRole('link', { name: 'Light on the Water', exact: true }).count(), 1);
      assert.equal(await page.getByRole('link', { name: 'Other Game', exact: true }).count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  });

  for (let repeat = 0; repeat < 2; repeat += 1) {
    assert.equal((await send(follow, { fields: { intent: 'add' }, cookie: firstPlayer })).status, 303);
  }
  assert.equal(store.creators.followers(id).total, 1);
  assert.match(await (await send(profile, { cookie: secondPlayer })).text(), />Follow<\/button>/u);
  assert.doesNotMatch(await (await send('/following', { cookie: secondPlayer })).text(), /Harbor Relay/u);
  const updated = publish(game, '0.2');
  assert.equal((await send(`/releases/${updated.release}/activity`, { fields: { kind: 'open', browser: randomUUID() } })).status, 204);
  assert.deepEqual(store.catalog({ sort: 'trending' }).map(item => item.id), [updated.release]);
  await stop();
  await start();
  assert.deepEqual(ranks(), [[id, 3, 1], [otherCreator, 1, 2]]);
  const feed = async () => (await send('/following', { cookie: firstPlayer })).text();
  assert.match(await feed(), /Harbor Relay[\s\S]*0\.2/u);
  assert.doesNotMatch(await feed(), /0\.1|Other Game|Private script/u);
  assert.doesNotMatch(await (await send(profile)).text(), /fixture-viewer|second-viewer/u);
  assert.equal(store.release(updated.release).creator_id, id);

  const reporter = store.community.viewer(origin, firstPlayer);
  store.moderation.fileReport(updated.release, reporter.id, { category: 'rights', details: 'A fixture report.' });
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Hold the game while checking.' });
  assert.deepEqual(ranks(), [[otherCreator, 1, 1], [id, 1, 1]]);
  assert.deepEqual(store.catalog({ sort: 'trending' }), []);
  assert.doesNotMatch(await feed(), /Harbor Relay/u);
  assert.match(await feed(), /Light on the Water/u);
  store.withdraw(film, screening.release);
  assert.deepEqual(ranks(), [[otherCreator, 1, 1]]);
  assert.doesNotMatch(await leaderboard(), /Harbor/u);
  assert.equal((await send(`/releases/${otherGame.release}/vote`, { fields: { intent: 'remove' }, cookie: secondPlayer })).status, 303);
  assert.match(await leaderboard(), /Creators appear here when their public projects receive upvotes/u);
  assert.equal((await send(profile)).status, 404);
  assert.doesNotMatch(await feed(), /Harbor Relay|Light on the Water/u);
  assert.match(await feed(), /aria-label="Unfollow Harbor &lt;Collective&gt;"/u);
  assert.equal((await send(follow, { fields: { intent: 'add' }, cookie: secondPlayer })).status, 404);
  assert.equal((await send(follow, { fields: { intent: 'remove', from: 'following' }, cookie: firstPlayer })).headers.get('location'), '/following');
  assert.equal(store.creators.followers(id).total, 0);
  assert.doesNotMatch(await feed(), /Harbor &lt;Collective&gt;|Unfollow/u);
});
