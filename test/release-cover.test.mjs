import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fromBufferPromise } from 'yauzl';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

async function archiveEntries(bytes) {
  const zip = await fromBufferPromise(bytes, { lazyEntries: true });
  const files = new Map();
  for await (const entry of zip.eachEntry()) {
    const chunks = [];
    for await (const chunk of await zip.openReadStreamPromise(entry)) chunks.push(chunk);
    files.set(entry.fileName, Buffer.concat(chunks));
  }
  return files;
}

test('approved cover bytes follow the exact release into Discover, sharing and the press kit', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-release-cover-'));
  const sourceDirectory = join(root, 'inbox');
  const storageDirectory = join(root, 'library');
  const accessKey = 'fixture-cover-studio-key';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAEUlEQVR4nGP41GVNEDGMKgIAd9mkoQDle6sAAAAASUVORK5CYII=', 'base64');
  const nextPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAE0lEQVR4nGPQyHlAEmIY1UALDQAV2roB+uG7RwAAAABJRU5ErkJggg==', 'base64');
  const alt = 'An orange beacon on the relay deck';
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory });
  const server = createStudioServer({ store, accessKey, libraryFiles }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let studio;
  const send = (path, fields, { cookie = studio, method = fields ? 'POST' : 'GET', from = origin } = {}) => fetch(origin + path, {
    method, redirect: 'manual', body: fields && new URLSearchParams(fields), headers: { Origin: from, Cookie: cookie ?? '' }
  });
  async function post(path, fields, options) {
    const response = await send(path, fields, options);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  studio = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  await mkdir(sourceDirectory, { recursive: true });
  await writeFile(join(sourceDirectory, 'beacon.png'), png);
  await writeFile(join(sourceDirectory, 'night.png'), nextPng);
  const project = store.createProject({ title: 'Beacon Relay', creator: 'Fixture Studio', media: 'game', description: 'A relay game.' });
  const second = store.createProject({ title: 'Coverless Project', creator: 'Fixture Studio', media: 'film', description: 'An independent work.' });
  const base = `/studio/projects/${project}`;
  function makeRevision(projectId, label) {
    const id = store.addRevision(projectId, { label, destination: 'external', url: 'https://example.test/relay', notes: 'Private build notes.' });
    store.review(projectId, id, { decision: 'accepted', reviewer: 'QA', evidence: 'Reviewed release.' });
    return id;
  }
  const revision = makeRevision(project, 'Edition one');
  const target = `${base}/revisions/${revision}`;
  const prelaunchKit = `${base}/marketing/prelaunch/export?revision=${revision}`;
  const otherRevision = makeRevision(second, 'First cut');
  async function importImage(filename, label) {
    const [asset, id] = (await post('/studio/library/assets', {
      file: filename, title: 'Relay artwork', label, credit: 'Fixture Artist', rights: 'Press reuse with credit'
    })).split('#version-');
    await post(`${asset}/versions/${id}/pin`, { projectId: project });
    return { asset, id };
  }
  const first = await importImage('beacon.png', 'Orange');
  const cover = { versionId: first.id, alt };
  const setCover = target + '/release-cover';
  assert.equal((await send(setCover, cover, { cookie: '' })).status, 401);
  assert.equal((await send(setCover, cover, { from: 'https://elsewhere.test' })).status, 403);
  assert.equal((await send(setCover, cover)).status, 409);
  const art = `${base}/art-direction/${first.id}`;
  const approved = (await post(art, { decision: 'approved', note: 'PRIVATE artist feedback.' })).split('#decision-')[1];
  assert.equal((await send(`/studio/projects/${second}/revisions/${otherRevision}/release-cover`, cover)).status, 409);
  assert.equal((await send(setCover, { ...cover, alt: '' })).status, 400);

  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = studio.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      const preview = await page.goto(origin + target + '/listing-preview');
      assert.equal(preview.status(), 200);
      await page.getByRole('heading', { name: 'Cover art', exact: true }).waitFor({ timeout: 4000 });
      await page.getByLabel('Cover image', { exact: true }).selectOption(first.id);
      await page.getByLabel('Cover image description').fill(alt);
      await page.getByRole('button', { name: 'Save cover' }).tap();
      await page.getByRole('img', { name: alt }).waitFor();
      await page.waitForFunction(() => document.querySelector('.release-cover')?.naturalWidth === 12);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('link', { name: 'Prepare a prelaunch press kit' }).click();
      await page.getByRole('heading', { name: 'Prelaunch press kits' }).waitFor();
      assert.equal(await page.getByLabel('Prelaunch revision').inputValue(), revision);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      const [download] = await Promise.all([
        page.waitForEvent('download'), page.getByRole('button', { name: 'Download prelaunch press kit ZIP' }).click()
      ]);
      assert.equal(download.suggestedFilename(), `gamebrain-prelaunch-press-${revision}.zip`);
      const files = await archiveEntries(await readFile(await download.path()));
      assert.deepEqual(files.get('media/001-beacon.png'), png);
    } finally {
      await browser.close();
    }
  } else await post(setCover, cover);

  const prelaunch = await send(prelaunchKit);
  assert.equal(prelaunch.status, 200);
  const beforeRelease = await archiveEntries(Buffer.from(await prelaunch.arrayBuffer()));
  assert.deepEqual(beforeRelease.get('media/001-beacon.png'), png);
  const previewManifest = JSON.parse(beforeRelease.get('press-kit.json'));
  assert.equal(previewManifest.cover.alt, alt);
  assert.equal(previewManifest.cover.sha256, previewManifest.media[0].sha256);
  assert.equal(previewManifest.cover.url, undefined);
  assert.doesNotMatch(await (await send('/', undefined, { cookie: '' })).text(), new RegExp(alt, 'u'));
  assert.equal((await send(`${first.asset}/versions/${first.id}/preview`, undefined, { cookie: '' })).status, 401);
  const reviewFields = () => {
    const preview = store.listingPreview(project, revision, []);
    return { packageSelection: 'yes', expectedReleaseId: preview.expectedReleaseId,
      expectedRestoreId: preview.expectedRestoreId, listingReviewKey: preview.reviewKey };
  };
  const notCurrent = reviewFields();
  await post(setCover, { ...cover, alt: alt + ' at dusk' });
  assert.equal((await send(target + '/publish', notCurrent)).status, 409);
  await post(setCover, cover);
  await writeFile(join(storageDirectory, first.id), Buffer.alloc(png.length));
  assert.equal((await send(prelaunchKit)).status, 409);
  assert.equal((await send(target + '/publish', reviewFields())).status, 409);
  await writeFile(join(storageDirectory, first.id), png);
  const revoked = (await post(art, { previous: approved, decision: 'changes', note: 'Choose brighter artwork.' })).split('#decision-')[1];
  assert.equal((await send(prelaunchKit)).status, 409);
  assert.equal((await send(target + '/publish', reviewFields())).status, 409);
  await post(art, { previous: revoked, decision: 'approved', note: 'Accept this version.' });
  await post(setCover, cover);
  await post(target + '/publish', reviewFields());
  const firstRelease = store.catalog().find(item => item.project_id === project).id;
  const release = `/releases/${firstRelease}`;
  const exported = await (await send(release + '/export', undefined, { cookie: '' })).json();
  assert.deepEqual(exported.cover, { url: origin + release + '/cover', alt });
  const html = await (await send(release, undefined, { cookie: '' })).text();
  assert.ok(html.includes(`property="og:image" content="${origin}${release}/cover"`));
  assert.match(html, /alt="An orange beacon on the relay deck"/u);
  assert.doesNotMatch(html, /PRIVATE artist feedback|\/studio\/library\/assets\//u);
  assert.match(await (await send('/', undefined, { cookie: '' })).text(), /catalog-cover/u);
  const getCover = id => send(`/releases/${id}/cover`, undefined, { cookie: '' });
  assert.deepEqual(Buffer.from(await (await getCover(firstRelease)).arrayBuffer()), png);
  assert.equal((await send(release + '/cover', undefined, { method: 'HEAD', cookie: '' })).headers.get('content-type'), 'image/png');
  const kit = await send(`${base}/marketing/releases/${firstRelease}/export?format=zip`);
  assert.equal(kit.status, 200);
  const entries = await archiveEntries(Buffer.from(await kit.arrayBuffer()));
  assert.deepEqual(entries.get('media/001-beacon.png'), png);
  const manifest = JSON.parse(entries.get('press-kit.json'));
  assert.deepEqual(manifest.cover, exported.cover);
  assert.equal(manifest.media[0].credit, 'Fixture Artist');
  assert.equal((await send(setCover, { versionId: '' })).status, 409);
  await post(base + '/assets', { versionId: first.id });
  assert.deepEqual(Buffer.from(await (await getCover(firstRelease)).arrayBuffer()), png);

  const next = await importImage('night.png', 'Blue');
  await post(`${base}/art-direction/${next.id}`, { decision: 'approved', note: 'Ready for the later game.' });
  const nextRevision = makeRevision(project, 'Edition two');
  const nextTarget = `${base}/revisions/${nextRevision}`;
  await post(nextTarget + '/release-cover', { versionId: next.id, alt: 'A blue beacon at night' });
  await post(nextTarget + '/publish', { expectedReleaseId: firstRelease });
  const current = store.catalog().find(item => item.project_id === project).id;
  assert.notEqual(current, firstRelease);
  assert.deepEqual(Buffer.from(await (await getCover(current)).arrayBuffer()), nextPng);
  assert.deepEqual(Buffer.from(await (await getCover(firstRelease)).arrayBuffer()), png);
  const restore = (releaseId, expectedReleaseId) => post(base + '/release-history', {
    releaseId, expectedReleaseId, expectedRestoreId: store.releaseHistory(project, 1).lastRestoreId, reason: 'Restore the reviewed edition.'
  });
  await restore(firstRelease, current);
  assert.equal(store.catalog().find(item => item.project_id === project).coverAlt, alt);
  await restore(current, firstRelease);

  const player = (await send('/community/join', { handle: 'cover-reviewer', password: 'Long fixture password for the reviewer' }, { cookie: '' }))
    .headers.get('set-cookie').split(';')[0];
  await post(release + '/report', { category: 'content', details: 'Check distribution rights.' }, { cookie: player });
  const [report] = store.moderation.dashboard().pending.rows;
  await post('/studio/moderation/reports/' + report.id, { action: 'hold', note: 'Review rights.' });
  assert.equal((await getCover(firstRelease)).status, 404);
  assert.equal((await getCover(current)).status, 200);
  await post(base + '/withdraw', { releaseId: current });
  assert.equal((await getCover(current)).status, 404);
  assert.equal((await getCover(firstRelease)).status, 404);
});
