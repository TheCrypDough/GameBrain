import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('public release pages recommend current related work and other releases from the creator', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-release-recommendations-'));
  const store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: directory });
  const server = createStudioServer({ store, accessKey: 'fixture-discovery-studio-key', webBuilds }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const review = { decision: 'accepted', reviewer: 'Fixture', evidence: 'Reviewed the selected revision.' };
  const project = (title, creator, media = 'game') => store.createProject({
    title, creator, media, description: 'Original work in the recommendation fixture.'
  });
  function external(projectId, label, { genre, platform, steam = false } = {}) {
    const revision = store.addRevision(projectId, { label, notes: 'Reviewed exact destination.',
      destination: steam ? 'store' : 'external', url: steam ? 'https://store.steampowered.com/app/123456/demo/' : 'https://example.test/play' });
    store.saveReleaseDetails(projectId, revision, { genre, ...(platform && { ['platform-' + platform]: 'yes' }) });
    store.review(projectId, revision, review);
    return revision;
  }
  async function browser(projectId, label, genre) {
    const id = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(
      '<title>Discovery fixture</title><button onclick="this.textContent=\'Signal found\'">Pulse</button>') }],
      build => store.addRevision(projectId, { label, notes: 'Reviewed browser export.', destination: 'browser' }, null, null, build));
    store.saveReleaseDetails(projectId, id, { genre });
    store.review(projectId, id, review);
    return id;
  }
  function published(title, creator, details, media) {
    const id = project(title, creator, media);
    const revision = external(id, '1.0', details);
    return { id, revision, release: store.publish(id, revision) };
  }
  const seed = project('Radio Garden', 'Rill Studio');
  const seedRevision = await browser(seed, 'Original puzzle', 'puzzle');
  const seedSteam = external(seed, 'Radio Garden on Steam', { steam: true });
  const seedRelease = store.publish(seed, seedRevision, { targetRevisionIds: [seedSteam] });
  const seedPath = '/releases/' + seedRelease;
  const initial = await fetch(origin + seedPath);
  assert.equal(initial.status, 200);
  assert.doesNotMatch(await initial.text(), /id="creator-releases"|id="related-releases"/u);
  const web = project('Browser Signals', 'Moss Studio');
  const webRelease = store.publish(web, await browser(web, 'Browser edition', 'puzzle'));
  const steam = project('Steam Switches', 'Lode Studio');
  const steamRevision = external(steam, 'Game page', { genre: 'puzzle' });
  const steamPackage = external(steam, 'Steam edition', { steam: true });
  const steamRelease = store.publish(steam, steamRevision, { targetRevisionIds: [steamPackage] });
  const steamChild = store.releaseTargets(steamRelease)[0].id;
  const desktop = published('Desktop Dials', 'Orbit Studio', { genre: 'puzzle', platform: 'windows' });
  const action = published('Relay Action', 'Spark Studio', { genre: 'action', platform: 'web' });
  const film = published('Puzzle documentary', 'Archive Studio', { genre: 'puzzle', platform: 'web' }, 'film');
  published('An older Rill release', 'Rill Studio', { genre: 'puzzle' });
  const creatorGame = published('Rill Side Game', 'Rill Studio', { genre: 'adventure' });
  const creatorFilm = published('Rill Documentary', 'Rill Studio', { genre: 'documentary' }, 'film');
  const creatorContent = published('Rill Sketches', 'Rill Studio', {}, 'content');
  const unfinished = project('Private Puzzle', 'Draft Studio');
  external(unfinished, 'Approved private draft', { genre: 'puzzle', platform: 'web' });
  const withdrawn = published('Withdrawn Puzzle', 'Quiet Studio', { genre: 'puzzle', platform: 'web' });
  store.withdraw(withdrawn.id, withdrawn.release);
  const held = published('Held Puzzle', 'Hold Studio', { genre: 'puzzle', platform: 'web' });
  const joinResponse = await fetch(origin + '/community/join', { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ handle: 'fixture-browsing-player', password: 'Fixture password for browser release tests.' }),
    headers: { Origin: origin } });
  assert.equal(joinResponse.status, 303);
  const player = joinResponse.headers.get('set-cookie').split(';')[0];
  async function hold(releaseId) {
    const response = await fetch(origin + '/releases/' + releaseId + '/report', { method: 'POST', redirect: 'manual',
      headers: { Origin: origin, Cookie: player }, body: new URLSearchParams({ category: 'rights', details: 'Review these credits.' }) });
    assert.equal(response.status, 303);
    const report = store.moderation.dashboard().pending.rows.find(item => item.details === 'Review these credits.');
    store.moderation.decide(report.id, { action: 'hold', note: 'Private fixture hold reason.' });
  }
  await hold(held.release);
  const request = path => fetch(origin + path);
  const sections = (html, id) => html.match(new RegExp(`<section[^>]+aria-labelledby="${id}">([\\s\\S]*?)</section>`, 'u'))?.[1] ?? '';
  const links = html => [...html.matchAll(/<h3><a href="\/releases\/([a-f0-9-]+)">/gu)].map(match => match[1]);
  const source = await (await request(seedPath)).text();
  assert.deepEqual(links(sections(source, 'creator-releases')), [creatorContent.release, creatorFilm.release, creatorGame.release]);
  assert.deepEqual(links(sections(source, 'related-releases')), [steamRelease, webRelease, desktop.release, action.release]);
  assert.doesNotMatch(source, /Private Puzzle|Held Puzzle|Withdrawn Puzzle|Private fixture hold reason|Puzzle documentary|An older Rill release/u);
  assert.equal((await request('/releases/' + film.release)).status, 200);

  await hold(steamChild);
  assert.equal((await request('/releases/' + steamChild)).status, 404);
  assert.deepEqual(links(sections(await (await request(seedPath)).text(), 'related-releases')),
    [webRelease, desktop.release, steamRelease, action.release]);
  const childHold = store.moderation.dashboard().holds.rows.find(item => item.revision_id === steamPackage);
  store.moderation.restore(steamPackage, { heldBy: childHold.id, note: 'Verified the fixture credits.' });

  const candidate = external(seed, 'New action release', { genre: 'action', platform: 'windows' });
  const newRelease = store.publish(seed, candidate);
  assert.deepEqual(links(sections(await (await request(seedPath)).text(), 'related-releases')),
    [steamRelease, webRelease, desktop.release, action.release]);
  assert.deepEqual(links(sections(await (await request('/releases/' + newRelease)).text(), 'related-releases')),
    [action.release, desktop.release, steamRelease, webRelease]);

  await t.test('opens a related release on a phone-width Discover page', { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async () => {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(origin + seedPath);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      const related = page.getByRole('region', { name: 'Related releases' });
      await related.getByRole('link', { name: 'Browser Signals', exact: true }).tap();
      await page.getByRole('heading', { level: 1, name: 'Browser Signals' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/releases/' + webRelease);
      await page.getByRole('link', { name: 'Play in browser' }).tap();
      const playerFrame = page.frameLocator('iframe');
      await page.waitForURL(origin + '/releases/' + webRelease + '/play');
      // The game extends below the phone viewport. Bring it into view
      // before delivering one real touch to the sandboxed player.
      const player = page.locator('iframe.web-player');
      await player.scrollIntoViewIfNeeded();
      const bounds = await player.boundingBox();
      assert.ok(bounds && bounds.y >= 0 && Math.round(bounds.y + bounds.height) <= page.viewportSize().height);
      await playerFrame.getByRole('button', { name: 'Pulse' }).tap();
      await playerFrame.getByRole('button', { name: 'Signal found' }).waitFor();
    } finally {
      await browser.close();
    }
  });
});
