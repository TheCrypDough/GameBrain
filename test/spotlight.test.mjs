import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('Spotlight holds a timed vote on exact releases and features only certified, eligible winners', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-spotlight-'));
  const filename = join(root, 'studio.sqlite');
  const minute = 60_000;
  const baseTime = Math.floor(Date.now() / minute) * minute;
  let at = baseTime;
  const date = delta => new Date(baseTime + delta * minute).toISOString().slice(0, 16);
  const spotlightClock = () => at;
  const key = 'spotlight-studio-fixture-key';
  const store = openStudio(filename, { spotlightClock });
  const server = createStudioServer({ store, accessKey: key });
  let browser;
  t.after(async () => {
    try { await browser?.close(); }
    finally {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    }
  });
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
  async function post(path, fields, cookie) {
    const response = await send(path, fields, cookie);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const studio = await session('/studio/sign-in', { key });
  const account = { handle: 'festival-player', password: 'A long fixture password.' };
  const player = await session('/community/join', account);
  const second = await session('/community/join', { ...account, handle: 'second-festival-player' });
  function createProject(title, media = 'game') {
    return store.createProject({ title, media, creator: 'Festival creator', description: 'Showcase fixture.' });
  }
  function publish(project, label) {
    const revision = store.addRevision(project, { label, destination: 'external', url: 'https://example.test', notes: 'Released edition.' });
    store.review(project, revision, { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed edition.' });
    return store.publish(project, revision);
  }
  const game = createProject('Harbor Relay');
  const film = createProject('Signal Cut', 'film');
  const old = createProject('Old Archive');
  const eligibleGame = publish(game, 'Festival build');
  const eligibleFilm = publish(film, 'Festival cut');
  const originalOld = publish(old, 'Archived version');
  const oldRevision = store.release(originalOld).revision_id;
  const raw = new DatabaseSync(filename);
  try {
    raw.prepare('UPDATE release SET created_at = ? WHERE id = ?').run(`${date(-8)}:00.000Z`, originalOld);
  } finally { raw.close(); }
  publish(old, 'Private event edition');
  const oldAlias = store.publish(old, oldRevision);
  assert.notEqual(oldAlias, originalOld);
  const manage = '/studio/spotlight';
  const fields = { title: 'Harbor Festival', eligibleFrom: date(-4), opensAt: date(2), closesAt: date(4) };
  assert.equal((await send(manage, fields, player)).status, 401);
  assert.equal((await send(manage, { ...fields, opensAt: date(0) }, studio)).status, 400);
  assert.equal((await send(manage, { ...fields, eligibleFrom: '2026-02-30T00:00' }, studio)).status, 400);
  const round = await post(manage, fields, studio);
  const roundId = round.split('/').at(-1);
  const view = `/spotlight/${roundId}`;
  const cancelled = await post(manage, { ...fields, title: 'Cancelled screening' }, studio);
  await post(`${cancelled}/cancel`, {}, studio);
  assert.equal((await send(cancelled.replace('/studio', ''))).status, 404);
  assert.doesNotMatch(await (await send('/spotlight')).text(), /Cancelled screening/u);
  const withoutAward = await post(manage, { ...fields, title: 'Quiet Festival' }, studio);
  const enter = releaseId => post(`${round}/enter`, { releaseId, consent: 'yes' }, studio);
  assert.equal((await send(`${round}/enter`, { releaseId: eligibleGame }, studio)).status, 400);
  assert.equal((await send(`${round}/enter`, { releaseId: oldAlias, consent: 'yes' }, studio)).status, 409);
  const browserPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const narrow = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  let operator;
  if (browserPath) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
    operator = await browser.newPage(narrow);
    await operator.goto(origin + '/studio');
    await operator.getByLabel('Studio access key').fill(key);
    await operator.getByRole('button', { name: 'Open Studio' }).click();
    await operator.getByRole('link', { name: 'Spotlight', exact: true }).click();
    await operator.getByRole('link', { name: fields.title, exact: true }).click();
    await operator.getByLabel('Current release').selectOption(eligibleGame);
    await operator.getByRole('checkbox', { name: 'The creator approves this revision for public featuring.' }).check();
    await operator.getByRole('button', { name: 'Enter Spotlight' }).click();
    await operator.getByRole('link', { name: 'Harbor Relay · Festival build', exact: true }).waitFor();
    assert.equal(await operator.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  } else {
    await enter(eligibleGame);
  }
  await enter(eligibleGame);
  await enter(eligibleFilm);
  const { entries } = store.spotlight.operatorRound(roundId);
  assert.equal(entries.length, 2);
  const [gameEntry, filmEntry] = entries;
  assert.equal(gameEntry.release_id, eligibleGame);
  const vote = entry => `${view}/vote/${entry.id}`;
  assert.equal((await send(vote(gameEntry), { intent: 'add' }, player)).status, 409);
  assert.equal((await send(`${round}/certify`, { entryId: gameEntry.id, note: 'Too early.' }, studio)).status, 409);

  at = baseTime + 2 * minute;
  const newer = publish(game, 'Updated build');
  assert.equal((await send(`${round}/enter`, { releaseId: newer, consent: 'yes' }, studio)).status, 409);
  assert.equal((await send(`${round}/cancel`, {}, studio)).status, 409);
  assert.equal((await send(vote(gameEntry), { intent: 'add' }, studio)).status, 401);
  assert.equal((await send(vote(gameEntry), { intent: 'add' }, player, 'https://foreign.test')).status, 403);
  assert.equal((await send(vote(gameEntry), { intent: 'replace' }, player)).status, 400);
  const noCrossRound = vote(gameEntry).replace(view, withoutAward.replace('/studio', ''));
  assert.equal((await send(noCrossRound, { intent: 'add' }, player)).status, 404);
  await post(`/releases/${eligibleFilm}/vote`, { intent: 'add' }, second);
  assert.equal(store.community.votes(film).total, 1);
  assert.equal(store.spotlight.operatorRound(roundId).entries.find(entry => entry.id === filmEntry.id).votes, 0);

  if (browser) {
    const audience = await browser.newPage(narrow);
    await audience.goto(origin + '/');
    await audience.getByRole('link', { name: 'Community Spotlight', exact: true }).click();
    await audience.getByRole('link', { name: fields.title, exact: true }).click();
    await audience.getByRole('link', { name: 'Sign in to vote in Spotlight' }).click();
    const signIn = audience.locator('form[action="/community/sign-in"]');
    await signIn.getByLabel('Community handle').fill(account.handle);
    await signIn.getByLabel('Password').fill(account.password);
    await signIn.getByRole('button', { name: 'Sign in to Community' }).click();
    await audience.waitForURL(origin + view);
    const row = audience.locator(`#entry-${gameEntry.id}`);
    assert.equal(await row.getByRole('link', { name: 'Harbor Relay' }).getAttribute('href'), `/releases/${eligibleGame}`);
    await row.getByRole('button', { name: 'Vote in Spotlight' }).click();
    await row.getByRole('button', { name: 'Remove Spotlight vote' }).waitFor();
    await row.getByRole('button', { name: 'Remove Spotlight vote' }).click();
    await row.getByRole('button', { name: 'Vote in Spotlight' }).waitFor();
    await row.getByRole('button', { name: 'Vote in Spotlight' }).click();
    await row.getByRole('button', { name: 'Remove Spotlight vote' }).waitFor();
    assert.equal(await audience.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await audience.close();
  } else {
    await post(vote(gameEntry), { intent: 'add' }, player);
    await post(vote(gameEntry), { intent: 'remove' }, player);
    await post(vote(gameEntry), { intent: 'add' }, player);
  }
  await post(vote(gameEntry), { intent: 'add' }, player);
  await post(vote(gameEntry), { intent: 'add' }, second);
  await post(vote(filmEntry), { intent: 'add' }, player);
  assert.match(await (await send(view)).text(), /Festival build/u);
  assert.doesNotMatch(await (await send(view)).text(), /Updated build|\b[1-9] votes?\b/u);
  assert.doesNotMatch(await (await send(round, undefined, studio)).text(), /\b[1-9] votes?\b/u);

  at = baseTime + 4 * minute;
  assert.equal((await send(vote(gameEntry), { intent: 'remove' }, player)).status, 409);
  assert.match(await (await send(view)).text(), /Awaiting certification/u);
  assert.doesNotMatch(await (await send(view)).text(), /\b[1-9] votes?\b/u);
  const { entries: review } = store.spotlight.operatorRound(roundId);
  assert.deepEqual(review.map(entry => entry.votes), [2, 1]);
  assert.equal((await send(`${round}/certify`, { entryId: filmEntry.id, note: 'Wrong count.' }, studio)).status, 409);
  const result = { entryId: gameEntry.id, note: 'Checked the private tally and release eligibility.' };
  if (operator) {
    await operator.reload();
    await operator.getByLabel('Round outcome').selectOption(gameEntry.id);
    await operator.getByLabel('Certification note').fill(result.note);
    await operator.getByRole('button', { name: 'Certify result' }).click();
    await operator.getByText('Harbor Relay · 2 certified votes', { exact: true }).waitFor();
    assert.equal(await operator.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  } else {
    await post(`${round}/certify`, result, studio);
  }
  await post(`${round}/certify`, result, studio);
  assert.equal((await send(`${round}/certify`, { ...result, note: 'Change recorded result.' }, studio)).status, 409);
  assert.match(await (await send(round, undefined, studio)).text(), /Signal Cut[\s\S]*Eligible[\s\S]*1 vote/u);
  assert.doesNotMatch(await (await send(view)).text(), /\b1 vote\b/u);
  await post(`${withoutAward}/certify`, { entryId: 'none', note: 'There were no entrants.' }, studio);
  assert.match(await (await send(withoutAward.replace('/studio', ''))).text(), /closed without a winner/u);
  assert.match(await (await send('/')).text(), /Spotlight winner[\s\S]*Harbor Relay[\s\S]*2 certified votes/u);
  const archive = await (await send('/spotlight')).text();
  assert.match(archive, new RegExp(`Past winners[\\s\\S]*${eligibleGame}`, 'u'));
  assert.doesNotMatch(archive, /Checked the private tally|festival-player|Quiet Festival/u);

  await post(`/releases/${eligibleGame}/report`, { category: 'rights', details: 'Check the award.' }, second);
  const [report] = store.moderation.dashboard().pending.rows;
  await post(`/studio/moderation/reports/${report.id}`, { action: 'hold', note: 'Review the award eligibility.' }, studio);
  assert.doesNotMatch(await (await send('/')).text(), /Spotlight winner/u);
  assert.doesNotMatch(await (await send('/spotlight')).text(), /Harbor Relay/u);
  assert.match(await (await send(view)).text(), /certified release is currently unavailable/u);
  const [hold] = store.moderation.dashboard().holds.rows;
  await post(`/studio/moderation/revisions/${hold.revision_id}`, { heldBy: hold.id, note: 'Cleared for featuring.' }, studio);
  assert.match(await (await send('/')).text(), /Spotlight winner/u);
  await post(`${round}/withdraw`, { entryId: gameEntry.id }, studio);
  assert.doesNotMatch(await (await send('/')).text(), /Spotlight winner/u);
  assert.equal((await send(`/releases/${eligibleGame}`)).status, 200);
  const reopened = openStudio(filename, { spotlightClock });
  try {
    const saved = reopened.spotlight.operatorRound(roundId);
    assert.equal(saved.result.votes, 2);
    assert.equal(saved.result.note, result.note);
    assert.ok(saved.entries.find(entry => entry.id === gameEntry.id).withdrawn_at);
    assert.equal(reopened.spotlight.featured(), undefined);
  } finally { reopened.close(); }
});
