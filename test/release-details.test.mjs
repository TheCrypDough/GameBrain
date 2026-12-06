import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('release details stay with the published revision and filter current public work', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'gamebrain-release-details-'));
  const incoming = join(folder, 'incoming');
  const key = 'fixture-release-details-studio-key';
  const store = openStudio(join(folder, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ sourceDirectory: incoming, storageDirectory: join(folder, 'builds') });
  const server = createStudioServer({ store, accessKey: key, webBuilds }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(folder, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const send = (path, { fields, cookie = '', from = origin } = {}) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
    headers: { Cookie: cookie, Origin: from }
  });
  const studio = (await send('/studio/sign-in', { fields: { key } })).headers.get('set-cookie').split(';')[0];
  const text = async path => (await send(path)).text();
  const addProject = (title, media = 'game') => store.createProject({
    title, media, creator: 'Rill Studio', description: 'Original release fixture.'
  });
  const approval = { decision: 'accepted', reviewer: 'Fixture', evidence: 'Confirmed the reviewed revision.' };
  const game = addProject('Rill Relay');
  const film = addProject('Rill Documentary', 'film');
  const privateProject = addProject('Unreleased Prototype');
  const legacy = addProject('Rill Classic');
  const addExternal = (project, label) => store.addRevision(project, {
    label, destination: 'external', url: 'https://example.test/release', notes: 'A saved revision.'
  });
  await mkdir(join(incoming, 'relay'), { recursive: true });
  await writeFile(join(incoming, 'relay', 'index.html'),
    '<title>Rill Relay Quick Start</title><button onclick="this.textContent = \'Signal found\'">Pulse</button>');
  const initial = await webBuilds.attach('relay', build => store.addRevision(game, {
    label: '0.1', destination: 'browser', notes: 'Original browser export.'
  }, null, null, build));
  const draft = addExternal(privateProject, 'Private');
  const filmRevision = addExternal(film, 'Festival cut');
  const legacyRevision = addExternal(legacy, 'Classic');
  store.review(legacy, legacyRevision, approval);
  const legacyId = store.publish(legacy, legacyRevision);
  const detailsPath = (project, revision) => `/studio/projects/${project}/revisions/${revision}/release-details`;
  const path = detailsPath(game, initial);
  const fields = { genre: 'puzzle', 'platform-web': 'yes', 'platform-linux': 'yes',
    instructions: 'Press <Pulse> to find the signal.', accessibility: 'Uses text status and keyboard focus.',
    aiUse: 'AI suggested the initial tuning rule.', credits: 'Original sound and artwork from Rill Studio.' };
  assert.equal((await send(path, { fields })).status, 401);
  assert.equal((await send(path, { fields, cookie: studio, from: 'https://other.example.test' })).status, 403);
  assert.equal((await send(detailsPath(film, initial), { fields, cookie: studio })).status, 404);
  assert.equal((await send(path, { fields: { ...fields, genre: 'constructor' }, cookie: studio })).status, 400);
  assert.equal((await send(path, { fields: { ...fields, instructions: 'x'.repeat(1501) }, cookie: studio })).status, 400);
  assert.equal((await send(path, { fields, cookie: studio })).status, 303);
  assert.equal((await send(detailsPath(privateProject, draft), { fields, cookie: studio })).status, 303);
  assert.doesNotMatch(await text('/?genre=puzzle&platform=web'), /Rill Relay|Unreleased Prototype/u);
  assert.throws(() => store.publish(game, initial), { status: 409 });
  const preview = await send(path.replace('/release-details', '/listing-preview'), { cookie: studio });
  assert.equal(preview.status, 200);
  const privateListing = await preview.text();
  assert.match(privateListing, /Press &lt;Pulse&gt; to find the signal\./u);
  assert.match(privateListing, /Record acceptance of this revision before publishing\./u);
  assert.doesNotMatch(privateListing, /name="listingReviewKey"|Send feedback|release-activity\.js/u);
  store.review(game, initial, approval);
  const releaseId = store.publish(game, initial);
  const releasePath = `/releases/${releaseId}`;
  const expected = { genre: 'puzzle', platforms: ['web', 'linux'], instructions: fields.instructions,
    accessibility: fields.accessibility, aiUse: fields.aiUse, credits: fields.credits };
  const download = async path => (await send(path + '/export')).json();
  assert.deepEqual((await download(releasePath)).releaseDetails, expected);
  assert.equal((await download('/releases/' + legacyId)).releaseDetails, undefined);
  const published = await text(releasePath);
  assert.match(published, /Press &lt;Pulse&gt; to find the signal\./u);
  assert.match(published, /Uses text status and keyboard focus\./u);
  assert.match(published, /AI suggested the initial tuning rule\./u);
  assert.match(published, /Original sound and artwork from Rill Studio\./u);
  assert.match(await text('/?genre=puzzle&platform=linux'), /Rill Relay/u);
  assert.doesNotMatch(await text('/?genre=puzzle&platform=linux'), /Unreleased Prototype|Rill Classic/u);
  assert.doesNotMatch(await text('/?type=film&genre=puzzle&platform=linux'), /Rill Relay/u);
  assert.match(await text('/?genre=puzzle&platform=ios'), /No matching releases/u);
  const profile = '/creators/' + store.creators.byName('Rill Studio').id;
  assert.match(await text(profile + '?genre=puzzle&platform=web'), /Rill Relay/u);
  assert.doesNotMatch(await text(profile + '?genre=puzzle&platform=web'), /Rill Classic/u);

  await t.test('edits a film and finds and plays a filtered game at phone width',
    { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async () => {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await page.goto(origin + '/studio/sign-in');
        await page.getByLabel('Studio access key').fill(key);
        await page.getByRole('button', { name: 'Open Studio' }).click();
        await page.getByRole('link', { name: 'Rill Documentary', exact: true }).click();
        const card = page.locator('#revision-' + filmRevision);
        await card.getByText('Release details', { exact: true }).click();
        await card.getByLabel('Genre').selectOption('documentary');
        await card.getByLabel('Web', { exact: true }).check();
        await card.getByLabel('Controls or viewing instructions').fill('Watch with the English caption track.');
        await card.getByRole('button', { name: 'Save release details' }).click();
        await page.waitForURL(`${origin}/studio/projects/${film}#revision-${filmRevision}`);
        assert.equal(store.projectDetails(film).revisions[0].releaseDetails.genre, 'documentary');
        await page.goto(origin);
        await page.getByLabel('Genre', { exact: true }).selectOption('puzzle');
        await page.getByLabel('Platform', { exact: true }).selectOption('linux');
        await page.getByRole('button', { name: 'Search' }).click();
        await page.getByRole('link', { name: 'Most upvoted' }).click();
        assert.match(page.url(), /genre=puzzle&platform=linux&sort=votes/u);
        assert.equal(await page.getByRole('link', { name: 'Rill Classic' }).count(), 0);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        await page.getByRole('link', { name: 'Rill Relay', exact: true }).click();
        await page.getByText(fields.instructions, { exact: true }).waitFor();
        await page.getByRole('link', { name: 'Play in browser' }).click();
        await page.getByText('Release details', { exact: true }).click();
        await page.getByText(fields.instructions, { exact: true }).waitFor();
        const frame = page.frameLocator('iframe');
        await frame.getByRole('button', { name: 'Pulse' }).tap();
        await frame.getByRole('button', { name: 'Signal found' }).waitFor();
      } finally {
        await browser.close();
      }
    });

  assert.equal((await send(path, { fields: {}, cookie: studio })).status, 409);
  const candidate = addExternal(game, '0.2');
  const candidatePath = detailsPath(game, candidate);
  assert.equal((await send(candidatePath, { fields, cookie: studio })).status, 303);
  assert.equal((await send(candidatePath, { fields: {}, cookie: studio })).status, 303);
  assert.equal(store.projectDetails(game).revisions[0].releaseDetails, null);
  assert.equal((await send(candidatePath, { fields: { genre: 'action', 'platform-windows': 'yes',
    instructions: 'Use the keyboard shortcuts on the title screen.' }, cookie: studio })).status, 303);
  store.review(game, candidate, approval);
  const replacement = store.publish(game, candidate);
  assert.doesNotMatch(await text('/?genre=puzzle&platform=linux'), /Rill Relay/u);
  assert.match(await text('/?genre=action&platform=windows'), /Rill Relay/u);
  assert.deepEqual((await download(releasePath)).releaseDetails, expected);
  assert.match(await text(releasePath), /This is an earlier release/u);
  store.withdraw(game, replacement);
  assert.doesNotMatch(await text('/?genre=action&platform=windows'), /Rill Relay/u);
  assert.equal((await send(releasePath + '/export')).status, 404);
  assert.equal((await send(candidatePath, { fields, cookie: studio })).status, 409);
});
