import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('allows one signed-in upvote per account and project across release updates', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-community-'));
  const database = join(root, 'studio.sqlite');
  const key = 'fixture-community-studio-key';
  const accounts = [
    { handle: 'Rhea_Arcade', password: 'A fixture password with spaces.' },
    { handle: 'other-player', password: 'A fixture password with spaces.' }
  ];
  let server, store, origin, port;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = undefined;
  }
  t.after(async () => {
    await stop();
    await rm(root, { recursive: true, force: true });
  });
  async function start() {
    store = openStudio(database);
    server = createStudioServer({ store, accessKey: key }).listen(port ?? 0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    origin = `http://127.0.0.1:${port}`;
  }
  await start();
  const send = (route, fields, { cookie = '', from = origin, address = origin } = {}) => fetch(address + route, {
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
    headers: { Cookie: cookie, Origin: from, Connection: 'close' }
  });
  const cookieOf = response => response.headers.get('set-cookie').split(';')[0];
  function publish(projectId, label) {
    const revision = store.addRevision(projectId, { label, destination: 'external', url: origin + '/', notes: 'Reviewed demo.' });
    store.review(projectId, revision, { decision: 'accepted', reviewer: 'Creator', evidence: 'Playable fixture.' });
    return store.publish(projectId, revision);
  }
  const project = store.createProject({ title: 'Lighthouse Relay', media: 'game', creator: 'Fixture', description: 'A puzzle.' });
  const other = store.createProject({ title: 'Night Screening', media: 'film', creator: 'Fixture', description: 'A film.' });
  const original = publish(project, '1.0');
  const alternate = publish(other, 'Cut 1');
  const release = `/releases/${original}`;
  const campaign = store.audience.createCampaign(project, { releaseId: original, label: 'Community test' });
  const returnTo = `${release}?campaign=${campaign}`;
  const add = { intent: 'add', campaign };
  const operation = release + '/vote';
  assert.equal((await send(operation, add)).status, 401);
  const studio = cookieOf(await send('/studio/sign-in', { key }));
  assert.equal((await send(operation, add, { cookie: studio })).status, 401);
  assert.equal((await send('/community/join', accounts[0], { from: 'https://example.test' })).status, 403);
  assert.match(await (await send(returnTo)).text(), /Sign in to upvote/u);

  const registered = await send('/community/join', { ...accounts[0], returnTo });
  assert.equal(registered.status, 303);
  assert.equal(registered.headers.get('location'), returnTo);
  assert.match(registered.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/u);
  assert.equal((await send('/community/join', { ...accounts[0], handle: 'RHEA_Arcade' })).status, 409);
  const first = cookieOf(registered);
  assert.equal((await send('/studio', undefined, { cookie: first })).headers.get('location'), '/studio/sign-in');
  const crossOrigin = `http://localhost:${port}`;
  assert.equal((await send(operation, add, { cookie: first, from: crossOrigin, address: crossOrigin })).status, 401);
  for (const handle of [accounts[0].handle, 'missing-player']) {
    const response = await send('/community/sign-in', { handle, password: 'An incorrect fixture password.' });
    assert.equal(response.status, 401);
    assert.match(await response.text(), /community handle or password did not match/u);
  }
  const registeredSecond = await send('/community/join', { ...accounts[1], returnTo: '//untrusted.test' });
  assert.equal(registeredSecond.headers.get('location'), '/community');
  const second = cookieOf(registeredSecond);

  assert.equal((await send(operation, add, { cookie: first, from: 'https://example.test' })).status, 403);
  assert.equal((await send(operation, { intent: 'replace' }, { cookie: first })).status, 400);
  assert.equal((await send(operation, add, { cookie: first })).headers.get('location'), returnTo);
  assert.equal((await send(operation, add, { cookie: first })).status, 303);
  assert.equal(store.community.votes(project).total, 1);
  assert.equal(store.catalog()[0].id, alternate);
  assert.equal(store.catalog({ sort: 'votes' })[0].id, original);
  assert.match(await (await send('/?sort=votes')).text(), /Lighthouse Relay[\s\S]*Night Screening/u);
  assert.doesNotMatch(await (await send(release)).text(), /rhea_arcade|other-player/u);

  const updated = publish(project, '2.0');
  const newPage = `/releases/${updated}`;
  assert.match(await (await send(newPage, undefined, { cookie: first })).text(), /Remove upvote/u);
  assert.equal((await send(`${newPage}/vote`, add, { cookie: second })).status, 303);
  assert.equal(store.community.votes(project).total, 2);
  assert.equal(store.community.votes(other).total, 0);
  await stop();
  await start();
  assert.match(await (await send(newPage, undefined, { cookie: second })).text(), /2 upvotes/u);
  const secureOrigin = 'https://studio.example.test';
  const secureSession = await store.community.signIn(accounts[0], secureOrigin);
  assert.match(secureSession, /^__Host-gb_community=.*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/u);
  const secureToken = secureSession.split(';')[0];
  assert.equal(store.community.viewer(secureOrigin, secureToken).handle, 'rhea_arcade');
  assert.equal(store.community.viewer('https://other.example.test', secureToken), undefined);
  assert.equal((await send(operation, { intent: 'remove' }, { cookie: second })).status, 303);
  assert.equal((await send(operation, { intent: 'remove' }, { cookie: second })).status, 303);
  assert.equal(store.community.votes(project).total, 1);
  assert.equal((await send('/community/sign-out', {}, { cookie: second })).status, 303);
  assert.equal((await send(operation, add, { cookie: second })).status, 401);

  const raw = new DatabaseSync(database);
  try {
    const saved = raw.prepare('SELECT salt, password_hash FROM community_account').all();
    assert.notEqual(saved[0].salt, saved[1].salt);
    assert.notEqual(saved[0].password_hash, saved[1].password_hash);
    assert.ok(saved.every(row => /^[a-f0-9]{64}$/u.test(row.password_hash)));
    assert.doesNotMatch(JSON.stringify(raw.prepare('SELECT token_hash FROM community_session').all()), new RegExp(first.split('=')[1], 'u'));
  } finally { raw.close(); }

  if (testChromium) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(origin + newPage);
      await page.getByRole('link', { name: 'Sign in to upvote' }).click();
      const signIn = page.locator('form[action="/community/sign-in"]');
      await signIn.getByLabel('Community handle').fill(accounts[1].handle);
      await signIn.getByLabel('Password').fill(accounts[1].password);
      await signIn.getByRole('button', { name: 'Sign in to Community' }).click();
      await page.waitForURL(origin + newPage);
      await page.getByRole('button', { name: 'Upvote project' }).click();
      await page.getByRole('button', { name: 'Remove upvote' }).waitFor();
      assert.equal(store.community.votes(project).total, 2);
      await page.getByRole('button', { name: 'Remove upvote' }).click();
      await page.getByRole('button', { name: 'Upvote project' }).waitFor();
      assert.equal(store.community.votes(project).total, 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    } finally { await browser.close(); }
  }

  store.withdraw(project, updated);
  assert.equal((await send(operation, add, { cookie: first })).status, 404);
  assert.equal(store.catalog({ sort: 'votes' }).some(entry => entry.project_id === project), false);
  const republished = publish(project, '3.0');
  assert.match(await (await send(`/releases/${republished}`, undefined, { cookie: first })).text(), /Remove upvote/u);
});
