import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('attributes daily release visits and clicks, keeps reports private and ranks current releases', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-audience-'));
  const filename = join(directory, 'studio.sqlite');
  const accessKey = 'audience-activity-fixture-key';
  let store, server, origin, cookie, port;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = undefined;
  }
  t.after(async () => {
    await stop();
    await rm(directory, { recursive: true, force: true });
  });
  const send = (path, fields, { signedIn = false, from = origin } = {}) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
    headers: { Origin: from, Cookie: signedIn ? cookie : '', Connection: 'close' }
  });
  async function start() {
    store = openStudio(filename);
    server = createStudioServer({ store, accessKey }).listen(port ?? 0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    origin = `http://127.0.0.1:${port}`;
    cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  }
  await start();
  const project = store.createProject({ title: 'Quiet Beacon', media: 'game', creator: 'Fixture', description: 'Signal tuning.' });
  const other = store.createProject({ title: 'Newest Screening', media: 'film', creator: 'Fixture', description: 'A short film.' });
  function publish(projectId, label) {
    const revision = store.addRevision(projectId, { label, destination: 'external', url: origin + '/?q=after-click', notes: 'Private notes.' });
    store.review(projectId, revision, { decision: 'accepted', reviewer: 'Owner', evidence: 'Destination checked.' });
    return store.publish(projectId, revision);
  }
  const release = publish(project, 'Launch 1');
  const next = publish(other, 'Screening');
  const path = `/releases/${release}`;
  const reportPath = `/studio/projects/${project}/marketing/audience`;
  const signedIn = { signedIn: true };
  const offer = { releaseId: release, label: 'Newsletter' };
  assert.equal((await send(reportPath)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(reportPath, { ...offer, releaseId: next }, signedIn)).status, 404);
  const link = (await send(reportPath, offer, signedIn)).headers.get('location');
  const campaign = link.split('#campaign-')[1];
  assert.equal((await send(reportPath, offer, signedIn)).headers.get('location'), link);
  const report = () => store.audience.projectReport(project);
  assert.match(await (await send(reportPath, undefined, signedIn)).text(), new RegExp(`/releases/${release}\\?campaign=${campaign}`, 'u'));
  assert.doesNotMatch(await (await send(`${path}?campaign=${campaign}`)).text(), /Newsletter/u);
  assert.equal(report().releases[0].visits ?? 0, 0);
  const browser = randomUUID();
  const visit = { kind: 'visit', browser, campaign };
  const open = { ...visit, kind: 'open' };
  const eventPath = `${path}/activity`;
  assert.equal((await send(eventPath, visit, { from: 'https://example.test' })).status, 403);
  assert.equal((await send(eventPath, { ...visit, browser: 'invalid' })).status, 400);
  assert.equal((await send(eventPath, visit)).status, 204);
  assert.equal((await send(eventPath, { ...visit, campaign: '' })).status, 204);
  const old = new Date(Date.now() - 8 * 86400 * 1000);
  store.audience.record(next, { ...open, browser: randomUUID() }, old);
  assert.equal(store.catalog({ sort: 'opened' })[0].id, next);
  assert.equal((await send(eventPath, open)).status, 204);
  assert.equal((await send(`/releases/${next}/activity`, { ...visit, browser: randomUUID() })).status, 204);
  assert.equal((await send(`${path}/feedback`, { note: 'A useful note.', campaign })).headers.get('location'), `${path}?feedback=sent&campaign=${campaign}`);
  assert.deepEqual([report().links[0].visits, report().links[0].opens, report().releases[0].notes], [1, 1, 1]);
  assert.equal(store.catalog()[0].id, next);
  assert.equal(store.catalog({ sort: 'opened' })[0].id, release);
  assert.equal(store.catalog({ sort: 'opened', filter: 'film' })[0].id, next);
  assert.match(await (await send('/?sort=opened')).text(), /Quiet Beacon[\s\S]*Newest Screening/u);
  assert.doesNotMatch(await (await send(`${path}/export`)).text(), /Newsletter|A useful note|visits/u);

  await stop();
  await start();
  assert.equal((await send(eventPath, visit)).status, 204);
  assert.equal(report().links[0].visits, 1);
  const database = new DatabaseSync(filename);
  try {
    const tokens = database.prepare('SELECT visitor, day FROM release_activity_seen').all();
    assert.ok(tokens.every(row => row.visitor !== browser && /^[a-f0-9]{64}$/u.test(row.visitor) && row.day > old.toISOString().slice(0, 10)));
    assert.equal(database.prepare("SELECT campaign_id FROM release_activity_daily WHERE release_id = ? AND kind = 'visit'").get(next).campaign_id, '');
  } finally { database.close(); }

  if (testChromium) {
    const { chromium } = await import('playwright-core');
    const app = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const context = await app.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      const tracked = () => page.waitForResponse(response => response.url() === origin + eventPath && response.status() === 204);
      await Promise.all([tracked(), page.goto(origin + path + '?campaign=' + campaign)]);
      await Promise.all([tracked(), page.reload()]);
      assert.equal(report().links[0].visits, 2);
      const [destination] = await Promise.all([context.waitForEvent('page'), tracked(), page.locator('[data-release-activity]').click()]);
      await destination.waitForURL(origin + '/?q=after-click');
      assert.equal(report().links[0].opens, 2);
      await page.goto(origin + reportPath);
      await page.getByLabel('Studio access key').fill(accessKey);
      await page.getByRole('button', { name: 'Open Studio' }).click();
      await page.goto(origin + reportPath);
      assert.match(await page.locator('#campaign-' + campaign).innerText(), /2 visits · 2 destination clicks/u);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    } finally { await app.close(); }
  }

  const later = publish(project, 'Launch 2');
  assert.equal((await send(eventPath, { ...open, browser: randomUUID() })).status, 204);
  assert.equal(report().releases[0].opens ?? 0, 0);
  store.withdraw(project, later);
  assert.equal((await send(eventPath, open)).status, 404);
  assert.equal((await send(reportPath, offer, signedIn)).status, 404);
  assert.match(await (await send(reportPath, undefined, signedIn)).text(), /Withdrawn/u);
});
