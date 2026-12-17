import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';

const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('schema 81 preserves existing linked releases without assuming a player confirmed them', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-feedback-result-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'studio.sqlite');
  const initial = openStudio(file);
  const origin = 'http://127.0.0.1';
  let account, original, release, id, project;
  try {
    const session = await initial.community.register({ handle: 'test-user', password: 'A synthetic rehearsal password.' }, origin);
    account = initial.community.viewer(origin, session.split(';')[0]).id;
    project = initial.createProject({ title: 'Station', media: 'game', creator: 'Fixture', description: 'Radio puzzle' });
    [original, release] = ['First', 'Second'].map(label => {
      const revision = initial.addRevision(project, { label, destination: 'external', url: 'https://example.test/', notes: 'Fixture.' });
      initial.review(project, revision, { decision: 'accepted', reviewer: 'Tester', evidence: 'Checked.' });
      return initial.publish(project, revision);
    });
    id = initial.addFeedback(original, { note: 'Can you check the radio?', updates: 'yes' }, account);
    initial.feedbackFollowups.send(project, id, { note: 'Try the second build.', releaseId: release, id: randomUUID() });
  } finally { initial.close(); }
  const old = new DatabaseSync(file);
  try {
    old.exec('DROP TABLE feedback_result; DROP INDEX feedback_update_release; PRAGMA user_version = 80;');
  } finally { old.close(); }
  const upgraded = openStudio(file);
  try {
    const saved = upgraded.feedbackFollowups.viewerThread(account, id);
    assert.equal(saved.thread.release_id, original);
    assert.equal(saved.updates[0].release_id, release);
    assert.equal(saved.updates[0].answered_at, null);
    upgraded.feedbackFollowups.respond(account, id, release, { result: 'fixed' });
    upgraded.feedbackFollowups.respond(account, id, release, { result: 'fixed' });
    assert.equal(upgraded.projectDetails(project).feedback.length, 1);
    assert.ok(upgraded.feedbackFollowups.ownerThread(project, id).updates[0].answered_at);
  } finally { upgraded.close(); }
  const check = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.equal(check.prepare('SELECT count(*) AS total FROM feedback_result').get().total, 1);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { check.close(); }
});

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

  let trackedThread;
  await t.test('connects an opted-in report to a later release privately', async () => {
    const inbox = '/community/feedback';
    const note = 'The keypad stops after the second pulse.';
    const reply = 'The new cut restores the keypad input.';
    assert.equal((await send(inbox)).headers.get('location'), '/community?returnTo=%2Fcommunity%2Ffeedback');
    assert.equal((await send(release + '/feedback', { note, updates: 'yes' })).status, 401);
    assert.equal((await send(release + '/feedback', { note, updates: 'yes' }, { cookie: studio })).status, 401);
    const untracked = await send(release + '/feedback', { note: 'Only a one-time note.', accountId: 'ignored' }, { cookie: first });
    assert.equal(untracked.headers.get('location'), release + '?feedback=sent');
    const anonymous = store.projectDetails(project).feedback.find(item => item.note === 'Only a one-time note.');
    const studioProject = '/studio/projects/' + project;
    assert.equal((await send(studioProject + '/feedback/' + anonymous.id + '/updates', undefined, { cookie: studio })).status, 404);
    const chrome = testChromium && (await import('playwright-core')).chromium;
    const browser = await chrome?.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const page = await browser?.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      if (page) {
        const [name, value] = first.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + release);
        await page.getByLabel('What did you notice?').fill(note);
        await page.getByRole('checkbox', { name: /Save to My feedback/u }).check();
        await page.getByRole('button', { name: 'Send feedback' }).click();
        await page.waitForURL('**/community/feedback/*');
        trackedThread = new URL(page.url()).pathname;
      } else {
        trackedThread = (await send(release + '/feedback', { note, updates: 'yes', kind: 'friction' }, { cookie: first })).headers.get('location');
      }
      assert.match(trackedThread, /^\/community\/feedback\/[0-9a-f-]{36}$/u);
      const id = trackedThread.split('/').at(-1);
      const updates = studioProject + '/feedback/' + id + '/updates';
      const player = await send(inbox, undefined, { cookie: first });
      assert.equal(player.headers.get('cache-control'), 'no-store');
      assert.match(await player.text(), new RegExp(trackedThread, 'u'));
      assert.doesNotMatch(await (await send(inbox, undefined, { cookie: second })).text(), /Lighthouse Relay/u);
      assert.equal((await send(trackedThread, undefined, { cookie: second })).status, 404);
      assert.equal((await send(trackedThread, undefined, { cookie: studio })).status, 303);
      assert.equal((await send(updates, undefined, { cookie: first })).status, 303);
      assert.equal((await send(updates.replace(project, other), undefined, { cookie: studio })).status, 404);

      const finding = await send(studioProject + '/feedback/' + id + '/finding',
        { title: 'Keypad stuck', observed: note, expected: 'The keypad keeps taking input.' }, { cookie: studio });
      assert.equal(finding.status, 303);
      assert.match(await (await send(updates, undefined, { cookie: studio })).text(), /Open Workbench finding/u);
      const payload = { id: randomUUID(), note: reply };
      const findingPath = finding.headers.get('location');
      const revisionId = store.release(updated).revision_id;
      const recorded = { revisionId, result: 'passed', notes: 'Private manual observations about the keypad.' };
      const record = result => send(findingPath + '/retest', { ...recorded, result }, { cookie: studio });
      assert.equal((await record('passed')).status, 303);
      const [manual] = store.feedbackFollowups.ownerThread(project, id).options;
      assert.equal(manual.kind, 'manual');
      const shortcut = updates + '?check=' + manual.checkId + '&release=' + updated;
      const reviewed = await send(shortcut, undefined, { cookie: studio });
      assert.equal(reviewed.status, 200);
      assert.match(await reviewed.text(), /Creator recorded a pass/u);
      assert.equal((await send(shortcut, undefined, { cookie: first })).status, 303);
      assert.equal((await record('failed')).status, 303);
      assert.deepEqual(store.feedbackFollowups.ownerThread(project, id).options, []);
      assert.equal((await send(shortcut, undefined, { cookie: studio })).status, 409);
      const stale = { ...payload, releaseId: updated, checkId: manual.checkId };
      assert.equal((await send(updates, stale, { cookie: studio })).status, 409);
      assert.equal((await record('passed')).status, 303);
      const [current] = store.feedbackFollowups.ownerThread(project, id).options;
      assert.notEqual(current.checkId, manual.checkId);
      assert.equal((await send(updates, stale, { cookie: studio })).status, 409);
      assert.doesNotMatch(await (await send(trackedThread, undefined, { cookie: first })).text(), /Private manual|Creator recorded a pass/u);
      for (const releaseId of [alternate, original, randomUUID()]) {
        assert.equal((await send(updates, { ...payload, releaseId }, { cookie: studio })).status, 409);
      }
      const failed = { ...payload, releaseId: updated };
      assert.equal((await send(updates, failed, { cookie: first })).status, 401);
      assert.equal((await send(updates, failed, { cookie: studio, from: 'https://example.test' })).status, 403);

      if (browser) {
        const owner = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = studio.split('=');
        await owner.context().addCookies([{ name, value, url: origin }]);
        await owner.goto(origin + studioProject + '#feedback-' + id);
        await owner.getByRole('link', { name: 'Open private feedback thread' }).click();
        await owner.getByLabel('Private update', { exact: true }).fill(reply);
        await owner.getByLabel('Link a later published revision').selectOption(updated);
        await owner.getByRole('button', { name: 'Post private update' }).click();
        await owner.getByText(reply, { exact: true }).waitFor();
        await page.reload();
        await page.getByText(reply, { exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.getByRole('link', { name: 'Open 2.0', exact: true }).click();
        await page.waitForURL(origin + newPage);
        await page.getByRole('heading', { name: 'Lighthouse Relay', exact: true }).waitFor();
      } else {
        assert.equal((await send(updates, failed, { cookie: studio })).status, 303);
      }

      const secondReply = { id: randomUUID(), note: 'Thanks for catching this. <script>alert(1)</script>' };
      const posted = await send(updates, secondReply, { cookie: studio });
      assert.equal(posted.status, 303);
      assert.equal((await send(updates, secondReply, { cookie: studio })).headers.get('location'), posted.headers.get('location'));
      assert.equal((await send(updates, { ...secondReply, note: 'Changed' }, { cookie: studio })).status, 409);
      const visible = await (await send(trackedThread, undefined, { cookie: first })).text();
      assert.match(visible, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/u);
      assert.equal(visible.match(/Thanks for catching this/gu).length, 1);
      assert.doesNotMatch(await (await send(newPage)).text(), /restores the keypad|second pulse/u);
      assert.doesNotMatch(await (await send(newPage + '/export')).text(), /restores the keypad|second pulse/u);

      const viewer = store.community.viewer(origin, second);
      store.moderation.fileReport(updated, viewer.id, { category: 'other', details: 'Verify private links while this release is held.' });
      const { pending } = store.moderation.dashboard();
      store.moderation.decide(pending.rows[0].id, { action: 'hold', note: 'Fixture hold.' });
      assert.deepEqual(store.feedbackFollowups.ownerThread(project, id).options, []);
      assert.equal((await send(updates, { ...stale, id: randomUUID(), checkId: current.checkId }, { cookie: studio })).status, 409);
      assert.equal((await send(newPage)).status, 404);
      const held = await (await send(trackedThread, undefined, { cookie: first })).text();
      assert.match(held, /The linked release is unavailable/u);
      const resultPath = trackedThread + '/releases/' + updated;
      const repeat = { result: 'persists', note: 'Still stuck after six pulses. <test>' };
      assert.doesNotMatch(held, /Send repeat report|Fixed for me/u);
      assert.equal((await send(resultPath, repeat, { cookie: first })).status, 409);
      assert.doesNotMatch(held, new RegExp('href="' + newPage + '"', 'u'));
      assert.equal((await send(updates, { ...payload, id: randomUUID(), releaseId: updated }, { cookie: studio })).status, 409);
      const { holds } = store.moderation.dashboard();
      store.moderation.restore(holds.rows[0].revision_id, { heldBy: holds.rows[0].id, note: 'Fixture restore.' });
      assert.deepEqual(store.feedbackFollowups.ownerThread(project, id).options, [current]);
      assert.match(await (await send(trackedThread, undefined, { cookie: first })).text(), new RegExp('href="' + newPage + '"', 'u'));
      assert.equal((await send(resultPath, repeat)).status, 401);
      assert.equal((await send(resultPath, repeat, { cookie: studio })).status, 401);
      assert.equal((await send(resultPath, repeat, { cookie: second })).status, 404);
      assert.equal((await send(resultPath, repeat, { cookie: first, from: 'https://example.test' })).status, 403);
      for (const invalid of [original, alternate, randomUUID()]) {
        assert.equal((await send(trackedThread + '/releases/' + invalid, repeat, { cookie: first })).status, 404);
      }
      for (const invalid of [{ result: 'passed' }, { result: 'fixed', note: 'discarded?' }, { result: 'persists' },
        { result: 'persists', note: ' ' }, { result: 'persists', note: 'x'.repeat(1201) }]) {
        assert.equal((await send(resultPath, invalid, { cookie: first })).status, 400);
      }
      assert.equal((await send(resultPath, { ...repeat, positionMs: '1' }, { cookie: first })).status, 409);
      assert.equal(store.projectDetails(project).feedback.filter(row => row.note === repeat.note).length, 0);
      const lookup = inbox + '?release=' + updated;
      assert.equal((await send(lookup, undefined, { cookie: first })).headers.get('location'), trackedThread + '?release=' + updated + '#result-' + updated);
      assert.doesNotMatch(await (await send(lookup, undefined, { cookie: second })).text(), /keypad|Lighthouse Relay/u);
      assert.equal((await send(updates, { ...failed, id: randomUUID() }, { cookie: studio })).status, 303);
      assert.equal((await (await send(trackedThread, undefined, { cookie: first })).text()).match(/Send repeat report/gu).length, 1);
      const confirmations = await Promise.all([1, 2].map(() => send(resultPath, repeat, { cookie: first })));
      for (const confirmation of confirmations) {
        assert.equal(confirmation.status, 303);
        assert.equal(confirmation.headers.get('location'), trackedThread + '#result-' + updated);
      }
      assert.equal((await send(resultPath, { result: 'fixed' }, { cookie: first })).status, 409);
      assert.equal((await send(resultPath, { ...repeat, note: 'Different.' }, { cookie: first })).status, 409);
      const nextNotes = store.projectDetails(project).feedback.filter(row => row.note === repeat.note);
      assert.equal(nextNotes.length, 1);
      const [next] = nextNotes;
      assert.equal(next.previous_report, id);
      assert.equal(next.label, '2.0');
      assert.equal(next.followed, 1);
      const nextThread = inbox + '/' + next.id;
      assert.equal((await send(nextThread, undefined, { cookie: second })).status, 404);
      assert.match(await (await send(nextThread, undefined, { cookie: first })).text(), /Earlier report/u);
      const receipt = await (await send(trackedThread, undefined, { cookie: first })).text();
      assert.match(receipt, /Still stuck after six pulses. &lt;test&gt;/u);
      assert.ok(receipt.includes(nextThread) && !receipt.includes('Send repeat report'));
      assert.deepEqual(store.feedbackFollowups.ownerThread(project, id).options, []);
      assert.equal((await send(updates, { ...stale, id: randomUUID(), checkId: current.checkId }, { cookie: studio })).status, 409);
      const again = await send(studioProject + '/feedback/' + next.id + '/finding',
        { title: 'Check the keypad again', observed: repeat.note, expected: 'All pulses register.' }, { cookie: studio });
      assert.equal(again.status, 303);
      const secondFinding = again.headers.get('location');
      const repeatPage = await (await send(secondFinding, undefined, { cookie: studio })).text();
      assert.match(repeatPage, /What did the check miss\?/u);
      assert.match(repeatPage, /Creator recorded a pass\./u);
      assert.equal(store.workbench.finding(project, secondFinding.split('/').at(-1)).revision_id, revisionId);
      assert.ok((await (await send(findingPath, undefined, { cookie: studio })).text()).includes(secondFinding));
      assert.equal(store.workbench.details(project, findingPath.split('/').at(-1)).retests[0].result, 'passed');
      assert.doesNotMatch(JSON.stringify(store.councilSource(project, revisionId)), /Still stuck after six pulses/u);
      for (const path of [newPage, newPage + '/export']) {
        const text = await (await send(path, undefined, { cookie: first })).text();
        assert.ok(!text.includes(next.id) && !text.includes(id) && !text.includes('Still stuck after six pulses'));
      }
      const another = (await send(release + '/feedback', { note: 'A separate issue', updates: 'yes' }, { cookie: first })).headers.get('location');
      const otherUpdates = studioProject + '/feedback/' + another.split('/').at(-1) + '/updates';
      assert.equal((await send(otherUpdates, { ...failed, id: randomUUID() }, { cookie: studio })).status, 303);
      const choose = await send(lookup, undefined, { cookie: first });
      assert.equal(choose.status, 200);
      const choices = await choose.text();
      assert.ok(choices.includes(another) && choices.includes(trackedThread) && choices.includes('A separate issue'));
      assert.equal((await send(another + '/releases/' + updated, { result: 'fixed' }, { cookie: first })).status, 303);
      assert.match(await (await send(another, undefined, { cookie: first })).text(), /Fixed for me/u);
      assert.match(await (await send(inbox, undefined, { cookie: first })).text(), /Fixed for me/u);
    } finally {
      await browser?.close();
    }
  });
  await stop();
  await start();
  if (trackedThread) {
    assert.match(await (await send(trackedThread, undefined, { cookie: first })).text(), /restores the keypad input/u);
    assert.match(await (await send(trackedThread, undefined, { cookie: first })).text(), /Still stuck after six pulses/u);
    assert.equal((await send(trackedThread, undefined, { cookie: second })).status, 404);
  }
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
