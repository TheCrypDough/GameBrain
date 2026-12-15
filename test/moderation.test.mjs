import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('private reports can hold and restore an exact release revision across publication IDs', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-moderation-'));
  const database = join(root, 'studio.sqlite');
  const store = openStudio(database);
  const sourceDirectory = join(root, 'incoming');
  const dist = join(sourceDirectory, 'dist');
  const webBuilds = createWebBuilds({ sourceDirectory, storageDirectory: join(root, 'stored') });
  const key = 'moderation-test-studio-key';
  const server = createStudioServer({ store, accessKey: key, webBuilds });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const game = '<!doctype html><title>Beam Relay</title><button>Restore beam</button>';
  await mkdir(dist, { recursive: true });
  await writeFile(join(dist, 'index.html'), game);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const send = (path, fields, cookie = '', from = origin) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
    headers: { Cookie: cookie, Origin: from, Connection: 'close' }
  });
  async function session(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('set-cookie').split(';')[0];
  }
  const studio = await session('/studio/sign-in', { key });
  const account = { handle: 'fixture-reporter', password: 'A strong fixture password.' };
  const player = await session('/community/join', account);
  const otherPlayer = await session('/community/join', { ...account, handle: 'second-fixture-player' });
  const review = { decision: 'accepted', reviewer: 'QA', evidence: 'Reviewed the exact build.' };
  const project = store.createProject({ title: 'Beam Relay', media: 'game', creator: 'Fixture', description: 'A playable game.' });
  const another = store.createProject({ title: 'Blue Cut', media: 'film', creator: 'Fixture', description: 'Film with an external watch destination.' });
  const base = `/studio/projects/${project}`;
  function publishExternal(projectId, label) {
    const revision = store.addRevision(projectId, { label, destination: 'external', url: 'https://example.test', notes: 'Revision notes.' });
    store.review(projectId, revision, review);
    return store.publish(projectId, revision);
  }
  const independent = publishExternal(another, 'Festival cut');
  assert.equal((await send(`${base}/revisions`, { label: 'Browser build 1.0', destination: 'browser', notes: 'Launch build.', webBuildFolder: 'dist' }, studio)).status, 303);
  const revision = store.projectDetails(project).revisions[0].id;
  const revisionPath = `${base}/revisions/${revision}`;
  assert.equal((await send(`${revisionPath}/review`, review, studio)).status, 303);
  assert.equal((await send(`${revisionPath}/publish`, {}, studio)).status, 303);
  const original = store.projectDetails(project).listing.release_id;
  const earlier = publishExternal(project, 'External edition');
  const alias = store.publish(project, revision);
  assert.notEqual(alias, original);
  const release = `/releases/${alias}`;
  const report = `${release}/report`;
  const campaign = store.audience.createCampaign(project, { releaseId: alias, label: 'Review campaign' });
  const campaignLink = `${release}?campaign=${campaign}`;
  const copy = store.marketing.addCopy(project, { revisionId: revision, title: 'Launch', copy: 'Try Beam Relay.', channel: 'social' });
  store.marketing.approveCopy(project, copy, '1');
  const kit = `${base}/marketing/releases/${alias}/export?format=json`;
  assert.equal((await send(kit, undefined, studio)).status, 200);
  assert.equal(await (await send(`/play-assets/${alias}/index.html`)).text(), game);
  const moderation = '/studio/moderation';
  const payload = { category: 'rights', details: '<PRIVATE> Please check this release.', campaign };
  assert.equal((await send(report, payload)).status, 401);
  assert.equal((await send(report, payload, studio)).status, 401);
  assert.equal((await send(report, payload, player, 'https://somewhere.example')).status, 403);
  assert.equal((await send(report, { ...payload, category: 'unknown' }, player)).status, 400);
  assert.equal((await send(report, { ...payload, details: ' ' }, player)).status, 400);
  assert.equal((await send(moderation, undefined, player)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${moderation}?pending=0`, undefined, studio)).status, 400);

  const browserPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let browser, operator;
  if (browserPath) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
    t.after(() => browser.close());
    const narrow = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
    const screen = await browser.newPage(narrow);
    await screen.goto(origin + campaignLink);
    await screen.getByText('Report this release', { exact: true }).click();
    await screen.getByRole('link', { name: 'Sign in to report' }).click();
    const signIn = screen.locator('form[action="/community/sign-in"]');
    await signIn.getByLabel('Community handle').fill(account.handle);
    await signIn.getByLabel('Password').fill(account.password);
    await signIn.getByRole('button', { name: 'Sign in to Community' }).click();
    await screen.waitForURL(origin + campaignLink);
    await screen.getByText('Report this release', { exact: true }).click();
    await screen.getByLabel('Report reason').selectOption(payload.category);
    await screen.getByLabel('Report details').fill(payload.details);
    await screen.getByRole('button', { name: 'Send private report' }).click();
    assert.equal(await screen.getByRole('status').textContent(), 'You reported this revision for private review.');
    assert.equal(screen.url(), origin + campaignLink + '#report');
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await screen.close();
    operator = await browser.newPage(narrow);
    await operator.goto(origin + '/studio');
    await operator.getByLabel('Studio access key').fill(key);
    await operator.getByRole('button', { name: 'Open Studio' }).click();
    await operator.getByRole('link', { name: 'Moderation', exact: true }).click();
  } else {
    assert.equal((await send(report, payload, player)).headers.get('location'), campaignLink + '#report');
  }
  assert.equal((await send(`/releases/${original}/report`, { category: 'other', details: 'Duplicate message.' }, player)).status, 303);
  assert.equal((await send(report, { category: 'content', details: 'A separate observation.' }, otherPlayer)).status, 303);
  const pending = store.moderation.dashboard().pending.rows;
  assert.equal(pending.length, 2);
  const first = pending.find(item => item.handle === account.handle);
  const second = pending.find(item => item.id !== first.id);
  assert.equal(first.details, payload.details);
  assert.equal(first.revision_id, revision);
  assert.doesNotMatch(await (await send(release)).text(), /PRIVATE|fixture-reporter/u);
  assert.doesNotMatch(await (await send(`${release}/export`)).text(), /PRIVATE|fixture-reporter/u);
  const dashboard = await (await send(moderation, undefined, studio)).text();
  assert.match(dashboard, /&lt;PRIVATE&gt; Please check this release/u);
  const decision = `${moderation}/reports/${first.id}`;
  const hold = { action: 'hold', note: 'Reviewing the rights evidence.' };
  assert.equal((await send(decision, hold, player)).status, 401);
  assert.equal((await send(decision, hold, studio, 'https://somewhere.example')).status, 403);
  if (operator) {
    const row = operator.locator(`#report-${first.id}`);
    await row.getByLabel('Moderation action').selectOption('hold');
    await row.getByLabel('Review note').fill(hold.note);
    await row.getByRole('button', { name: 'Save decision' }).click();
    await operator.getByRole('button', { name: 'Restore revision' }).waitFor();
    assert.equal(await operator.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  } else {
    assert.equal((await send(decision, hold, studio)).status, 303);
  }
  assert.equal((await send(decision, hold, studio)).status, 303);
  assert.equal((await send(decision, { ...hold, action: 'dismiss' }, studio)).status, 409);
  assert.equal((await send(`${moderation}/reports/${second.id}`, hold, studio)).status, 409);
  const [active] = store.moderation.dashboard().holds.rows;
  assert.equal(active.revision_id, revision);
  const held = store.releaseGuide(project, revision);
  assert.equal(held.stage, 'hold');
  assert.equal(held.href, '/studio/moderation');
  assert.ok(!held.copyHref && !held.source);
  for (const id of [alias, original]) {
    const path = `/releases/${id}`;
    for (const hidden of [path, `${path}/play`, `${path}/export`, `/play-assets/${id}/index.html`]) {
      assert.equal((await send(hidden)).status, 404, hidden);
    }
    assert.equal((await send(`${path}/feedback`, { note: 'Late note.' })).status, 404);
    assert.equal((await send(`${path}/activity`, { kind: 'visit', browser: randomUUID() })).status, 404);
    assert.equal((await send(`${path}/vote`, { intent: 'add' }, player)).status, 404);
  }
  assert.equal((await send(campaignLink)).status, 404);
  assert.equal((await send(kit, undefined, studio)).status, 404);
  assert.equal((await send(`${base}/marketing/audience`, { releaseId: alias, label: 'Blocked' }, studio)).status, 404);
  assert.doesNotMatch(await (await send(`${base}/marketing/audience`, undefined, studio)).text(), new RegExp(campaignLink, 'u'));
  assert.match(await (await send(base, undefined, studio)).text(), /Current release on moderation hold/u);
  assert.equal((await send(`${revisionPath}/play`, undefined, studio)).status, 200);
  assert.equal((await send(`${revisionPath}/publish`, {}, studio)).status, 409);
  assert.equal((await send(`/releases/${earlier}`)).status, 200);
  assert.equal((await send(`/releases/${independent}`)).status, 200);
  assert.doesNotMatch(await (await send('/')).text(), /Beam Relay/u);
  assert.match(await (await send('/')).text(), /Blue Cut/u);

  const replacement = publishExternal(project, 'New revision');
  const restore = `${moderation}/revisions/${revision}`;
  const restoreInput = { heldBy: active.id, note: 'Rights were confirmed.' };
  if (operator) {
    await operator.getByLabel('Restore note').fill(restoreInput.note);
    await operator.getByRole('button', { name: 'Restore revision' }).click();
    await operator.getByText('No holds on this page.').waitFor();
  } else {
    assert.equal((await send(restore, restoreInput, studio)).status, 303);
  }
  assert.equal((await send(release)).status, 200);
  assert.match(await (await send(release)).text(), /This is an earlier release/u);
  assert.equal(await (await send(`/play-assets/${original}/index.html`)).text(), game);
  assert.equal(store.projectDetails(project).listing.release_id, replacement);
  assert.equal((await send(`${moderation}/reports/${second.id}`, hold, studio)).status, 303);
  assert.equal((await send(restore, restoreInput, studio)).status, 409);
  const [newHold] = store.moderation.dashboard().holds.rows;
  assert.notEqual(newHold.id, active.id);
  assert.equal((await send(`${base}/withdraw`, { releaseId: replacement }, studio)).status, 303);
  assert.equal((await send(restore, { ...restoreInput, heldBy: newHold.id }, studio)).status, 303);
  assert.equal((await send(release)).status, 404);
  assert.equal((await send(`/releases/${replacement}`)).status, 404);

  assert.equal((await send(`/releases/${independent}/report`, { category: 'other', details: 'Check the credits.' }, player)).status, 303);
  const [independentReport] = store.moderation.dashboard().pending.rows;
  assert.equal((await send(`${moderation}/reports/${independentReport.id}`, { action: 'dismiss', note: 'Credits checked.' }, studio)).status, 303);
  assert.equal((await send(`/releases/${independent}`)).status, 200);
  const reopened = openStudio(database);
  try {
    assert.deepEqual(reopened.moderation.dashboard().history.rows.map(item => item.action), ['dismiss', 'restore', 'hold', 'restore', 'hold']);
    assert.deepEqual(reopened.moderation.dashboard().pending.rows, []);
    assert.deepEqual(reopened.moderation.dashboard().holds.rows, []);
  } finally { reopened.close(); }
});
