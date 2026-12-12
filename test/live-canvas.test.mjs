import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { leadReviewTeam } from '../src/lead-review.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const ffmpeg = process.env.GAMEBRAIN_TEST_FFMPEG === '1'
  ? process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg' : process.env.GAMEBRAIN_TEST_FFMPEG;
const who = { title: 'Night watch', creator: 'Test studio', media: 'game', description: 'Watch for a signal.' };
const version = { label: 'First light', notes: 'Time the first pulse.', destination: 'browser' };
const game = `<!doctype html><button>Signal</button><output>0</output>
  <script>document.querySelector('button').onclick = () => document.querySelector('output').value++</script>`;

async function fixture(t, createRunner, screeningClock) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-live-canvas-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const originFiles = { sourceDirectory: root };
  const webBuilds = createWebBuilds({ ...originFiles, storageDirectory: join(root, 'builds') });
  const reviewMedia = createReviewMedia({ ...originFiles, storageDirectory: join(root, 'previews') });
  const libraryFiles = createLibraryFiles({ ...originFiles, storageDirectory: join(root, 'library') });
  const runner = createRunner?.(store) ?? { listAgents: async () => leadReviewTeam, validateTask() {} };
  const key = 'private-live-canvas-fixture';
  const server = createStudioServer({ store, runner, webBuilds, reviewMedia, libraryFiles, accessKey: key, screeningClock,
    workbenchFiles: createWorkbenchFiles(join(root, 'workbench')) }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const request = (path, body, headers) => fetch(origin + path, { method: body ? 'POST' : 'GET',
    redirect: 'manual', body: body && new URLSearchParams(body),
    headers: { Origin: origin, Cookie: cookie ?? '', Accept: 'application/json', ...headers } });
  cookie = (await request('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject(who);
  const other = store.createProject({ ...who, title: 'Other title' });
  const base = '/studio/projects/' + project;
  const path = base + '/canvas';
  await mkdir(join(root, 'game'));
  await writeFile(join(root, 'game', 'index.html'), game);
  let index = 0;
  const build = () => webBuilds.attach('game', data => store.addRevision(project,
    { ...version, label: index++ ? 'Next light ' + index : version.label }, null, null, data));
  const page = async width => {
    const { chromium } = await import('playwright-core');
    browser ??= await chromium.launch({ executablePath: chrome });
    const tab = await browser.newPage({ viewport: { width, height: 845 }, hasTouch: width < 600 });
    tab.setDefaultTimeout(7500);
    const [name, value] = cookie.split('=');
    await tab.context().addCookies([{ name, value, url: origin }]);
    return tab;
  };
  return { store, project, other, origin, root, base, path, request, build, page, reviewMedia, libraryFiles, runner };
}

const liveModel = process.env.GAMEBRAIN_TEST_CANVAS_MODEL;
test('installed leads read a versioned Canvas note and return two options to the same thread',
  { skip: !liveModel, timeout: 450000 }, async t => {
  let now = Date.now();
  const clock = () => now;
  const { store, project, root, request, path, base, build, runner } = await fixture(t, studio =>
    createProductionRunner({ localText: createOllamaRunner({ jobs: studio.ollamaJobs, model: liveModel, clock }),
      openBot: { async listAgents() { return []; } } }));
  const worker = createMissionWorker({ missions: store.missions, runner, clock });
  try {
    const revisionId = await build();
    const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
      agentIds: leadReviewTeam.map(r => r.id), actions: ['plan'] });
    const briefId = randomUUID();
    const saved = await request(path, { id: briefId, revisionId, source: 'web',
      brief: 'After I press Signal the counter changes but the lamp stays dark. Compare a double flash with a slow glow. Plan a silent player test for each.' });
    assert.equal(saved.status, 201);
    const draft = await request(base + '/missions/lead-review', { briefId, expectedScopeId: scopeId });
    assert.equal(draft.status, 201);
    const { id } = await draft.json();
    const mission = store.missions.details(project, id);
    assert.equal(await worker.tick(), false);
    assert.ok(mission.brief.body.includes(revisionId));
    assert.equal((await request(`${base}/missions/${id}/authorize`, { mode: 'mission', reviewed: mission.reviewKey })).status, 303);
    for (let i = 0; i < 8; i++) {
      if (!await worker.tick()) break;
      await runner.stop();
      now += 4000;
    }
    const settled = store.missions.details(project, id);
    const feed = await (await request(path + '/feed')).json();
    for (const task of settled.tasks) t.diagnostic(task.specialist + ' · ' + (task.answer || task.last_error || task.run_state).slice(0, 320));
    assert.ok(settled.complete);
    assert.equal(settled.tasks.length, 3);
    assert.equal(JSON.parse(settled.tasks.at(-1).lead_proposal).options.length, 2);
    for (const role of leadReviewTeam) assert.ok(feed.posts.includes(role.name));
    assert.match(feed.posts, /Compare proposals/u);
    assert.match(feed.queue, /3 of 3 tasks complete/u);
    assert.deepEqual(store.catalog(), []);
  } finally { await worker.stop(); await runner.stop(); }
});

test('upgrades an existing conversation and keeps historical notes with their original revisions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-note-migration-'));
  const file = join(dir, 'studio.sqlite');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = openStudio(file);
  const project = first.createProject(who);
  first.postBrief(project, { id: randomUUID(), brief: 'Old post.' });
  const revisionId = first.addRevision(project, { ...version, url: 'https://example.test/' });
  first.close();
  const prior = new DatabaseSync(file);
  prior.exec('DROP TABLE gameplay_finding; DROP TABLE canvas_note; PRAGMA user_version = 75;');
  prior.close();
  const second = openStudio(file);
  const id = randomUUID();
  second.postBrief(project, { id, brief: 'Review its timing.' }, { revisionId, source: 'revision' });
  second.close();
  const restored = openStudio(file);
  try {
    assert.equal(restored.canvasNote(project, id).revision_id, revisionId);
    assert.equal(restored.conversation(project).recent.find(x => x.body === 'Old post.').note_revision, null);
  } finally { restored.close(); }
});

test('Canvas uses private screenings, validates note identity, scope and source, and polls without issuing new players', async t => {
  const { store, project, other, base, path, request, build, root } = await fixture(t);
  assert.match(await (await request(path)).text(), /Start with a brief/u);
  const revisionId = await build();
  const id = randomUUID();
  const fields = { id, revisionId, source: 'web', brief: 'Try a much shorter <script>pulse</script>.' };
  const otherPath = '/studio/projects/' + other + '/canvas';
  const wrong = store.addRevision(other, { ...version, url: 'https://example.test/' });
  assert.equal((await request(path, null, { Cookie: '' })).status, 303);
  assert.equal((await request(path + '/feed', null, { Cookie: '' })).status, 303);
  assert.equal((await request(path, fields, { Cookie: '' })).status, 401);
  assert.equal((await request(path, fields, { Origin: 'https://example.test' })).status, 403);
  assert.equal((await request(path + '?revision=' + wrong)).status, 404);
  assert.equal((await request(otherPath, fields)).status, 404);
  assert.equal((await request(path, { ...fields, source: 'preview' })).status, 409);
  assert.equal((await request(path, { ...fields, positionMs: '1500' })).status, 400);
  assert.equal((await request(path + '?view=preview')).status, 404);
  assert.equal((await request(path + '/feed', fields)).status, 405);
  const first = await request(path + '/feed');
  assert.equal((await request(path + '/feed', null, { 'If-None-Match': first.headers.get('etag') })).status, 304);
  assert.equal((await request(path, fields)).status, 201);
  assert.equal((await request(path, fields)).status, 201);
  assert.equal((await request(path, { ...fields, source: 'revision' })).status, 409);
  const body = store.projectBrief(project, id).body;
  assert.ok(body.includes(revisionId) && body.endsWith(fields.brief));
  assert.equal((await request(base + '/conversation', { id, brief: body })).status, 409);
  assert.equal(store.conversation(project).recent.length, 1);
  const later = await build();
  assert.equal((await request(path, { ...fields, revisionId: later })).status, 409);
  const updated = await request(path + '/feed', null, { 'If-None-Match': first.headers.get('etag') });
  assert.equal(updated.status, 200);
  const feed = await updated.json();
  assert.equal(feed.latest.id, later);
  assert.match(feed.posts, /&lt;script&gt;pulse/u);
  assert.doesNotMatch(feed.posts, /screen-assets|<script>/u);
  assert.equal((await request(otherPath + '?note=' + id)).status, 404);
  const html = await (await request(path + '?note=' + id)).text();
  assert.ok(html.includes('data-revision="' + revisionId + '"'));
  assert.match(html, /sandbox="allow-scripts allow-pointer-lock"/u);
  assert.match(await (await request(base)).text(), /Reopen First light/u);
  const scope = { workspace: root, mode: 'mission', agentIds: leadReviewTeam.map(role => role.id), actions: ['plan'] };
  store.missions.saveScope(project, scope);
  const expectedScopeId = store.missions.scope(project).id;
  store.missions.saveScope(project, { ...scope, actions: ['plan', 'test'] });
  assert.equal((await request(base + '/missions/lead-review', { briefId: id, expectedScopeId })).status, 409);
  assert.equal(store.missions.list(project).length, 0);
  const yolo = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.match((await (await request(path + '/feed')).json()).posts, /Run studio leads · Scoped YOLO/u);
  const ready = await (await request(base + '/missions/lead-review', { briefId: id, expectedScopeId: yolo })).json();
  assert.equal(ready.mode, 'yolo');
  assert.equal(store.missions.details(project, ready.id).state, 'ready');
});

test('only a matching signed-in Canvas can extend the private screening and restart after a long absence', async t => {
  let now = Date.now();
  const { path, project, other, request, build } = await fixture(t, undefined, () => now);
  const revisionId = await build();
  const html = await (await request(path)).text();
  const [, url, token] = html.match(/src="(\/screen-assets\/([^/]+)\/)"/u);
  const headers = { 'X-Canvas-Screening': token, 'X-Canvas-Revision': revisionId };
  const initial = await request(path + '/feed', null, headers);
  now += 14 * 60000;
  const ping = await request(path + '/feed', null, { ...headers, 'If-None-Match': initial.headers.get('etag') });
  assert.equal(ping.status, 304);
  assert.equal(ping.headers.has('x-canvas-expired'), false);
  now += 14 * 60000;
  assert.equal(await (await request(url)).text(), game);
  const different = await request('/studio/sign-in', { key: 'private-live-canvas-fixture' }, { Cookie: '' });
  for (const [endpoint, options] of [[path, { ...headers, Cookie: different.headers.get('set-cookie').split(';')[0] }],
    [path.replace(project, other), headers], [path, { ...headers, 'X-Canvas-Revision': randomUUID() }]]) {
    const ignored = await request(endpoint + '/feed', null, options);
    assert.equal(ignored.status, 200);
    assert.equal(ignored.headers.get('x-canvas-expired'), 'yes');
  }
  now += 2 * 60000;
  assert.equal((await request(url)).status, 404);
  assert.equal((await request(path + '/feed', null, headers)).headers.get('x-canvas-expired'), 'yes');
  assert.equal((await request(path.replace(project, other) + '/restart', { revisionId })).status, 404);
  const next = await (await request(path + '/restart', { revisionId })).json();
  assert.notEqual(next.src, url);
  assert.equal(await (await request(next.src)).text(), game);
});

test('chat, findings, specialist drafts and new revisions leave an active game and a second device draft intact',
  { skip: !chrome }, async t => {
  const { store, project, root, base, origin, path, page, build } = await fixture(t);
  const revisionId = await build();
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: leadReviewTeam.map(role => role.id), actions: ['plan'] });
  const desktop = await page(1350);
  const phone = await page(390);
  await desktop.goto(origin + base);
  await desktop.getByRole('link', { name: 'Open live Canvas' }).click();
  await phone.goto(origin + path);
  assert.ok((await phone.locator('iframe').boundingBox()).height > 500);
  const player = desktop.frameLocator('iframe');
  await player.getByText('Signal').click();
  await phone.locator('#lc-text').fill('Draft on my phone');
  await phone.getByText('Preview ↑').tap();
  await phone.getByText('Chat ↓').tap();
  await desktop.locator('#lc-text').fill('Bring back the light after one second.');
  await desktop.getByText('Post to chat').click();
  await desktop.getByText('Ask studio leads').click();
  await desktop.getByText('Review mission ↗').waitFor();
  const [mission] = store.missions.list(project);
  assert.equal(mission.state, 'draft');
  assert.ok(store.missions.details(project, mission.id).brief.body.includes(revisionId));
  await phone.getByText('Bring back the light after one second.').waitFor();
  assert.equal(await phone.locator('#lc-text').inputValue(), 'Draft on my phone');
  await phone.getByText('Post to chat').tap();
  await phone.getByText('Posted to the project conversation.').waitFor();
  await desktop.locator('.lc-finding summary').click();
  await desktop.getByLabel('Finding title').fill('A missing cue');
  await desktop.getByLabel('What happened and how to reproduce it').fill('Signal once and wait.');
  await desktop.getByLabel('Expected result').fill('A new light.');
  await desktop.getByText('Save to Workbench').click();
  await desktop.getByText('Open finding ↗').waitFor();
  assert.equal(store.workbench.list(project, revisionId, 1).rows.length, 1);
  const nextVersion = await build();
  await desktop.locator('[data-latest]').waitFor();
  const versions = desktop.getByLabel('Project revision');
  assert.equal(await versions.inputValue(), revisionId);
  assert.equal(await versions.locator('option').first().getAttribute('value'), nextVersion);
  assert.equal(await versions.locator('option').filter({ hasText: 'Latest · ' }).count(), 1);
  assert.equal(await desktop.locator('[data-latest]').getAttribute('href'), path + '?revision=' + nextVersion);
  assert.equal(await player.locator('output').textContent(), '1');
  assert.equal(await desktop.locator('.lc').getAttribute('data-revision'), revisionId);
  await desktop.getByText('Restart', { exact: true }).click();
  await player.getByText('0', { exact: true }).waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.equal(await desktop.evaluate(() => document.documentElement.scrollWidth), 1350);
});

test('time notes reopen the exact preview frame or captured gameplay clip, including at zero',
  { skip: !chrome || !ffmpeg }, async t => {
  const { project, store, request, path, page, origin, root, reviewMedia, libraryFiles } = await fixture(t);
  await promisify(execFile)(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'testsrc2=size=320x180:rate=24:duration=3', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'cut.mp4')]);
  const take = await reviewMedia.attach('cut.mp4', m => store.addRevision(project, { ...version, destination: 'watch' }, null, m));
  const native = store.addRevision(project, { ...version, label: 'Console capture', destination: 'download', url: 'https://example.test/private' });
  const { versionId } = await libraryFiles.attach('cut.mp4', data => store.library.saveGameplayFootage(project, native, data,
    { inputSha256: data.sha256, durationSeconds: 3 }));
  const wrong = { id: randomUUID(), brief: 'Do not save', revisionId: take, source: 'clip', clipId: versionId };
  assert.equal((await request(path, wrong)).status, 409);
  const badFinding = { id: randomUUID(), clipId: versionId, title: 'Cue', expected: 'One', observed: 'Two' };
  assert.throws(() => store.workbench.add(project, take, badFinding, null), /Choose a saved source/u);
  assert.throws(() => store.workbench.add(project, native, { ...badFinding, frameMs: '3001' }, {}), /Choose a time/u);
  assert.equal((await request(path, { ...wrong, revisionId: native, positionMs: '3001' })).status, 400);
  const phone = await page(390);
  for (const [id, ms] of [[take, 1250], [native, 0]]) {
    await phone.goto(origin + path + '?revision=' + id);
    await phone.waitForFunction(() => document.querySelector('video')?.readyState > 0);
    await phone.locator('video').evaluate((video, time) => { video.currentTime = time; }, ms / 1000);
    await phone.waitForFunction(() => !document.querySelector('video').seeking);
    await phone.getByText('Mark time').tap();
    await phone.locator('#lc-text').fill('Tighten the pause before the signal ' + ms);
    await phone.getByText('Post to chat').tap();
    await phone.getByText('Posted to the project conversation.').waitFor();
    const note = store.conversation(project).recent.find(row => row.note_revision === id);
    assert.equal(note.note_ms, ms);
    assert.equal(store.canvasNote(project, note.id).clip_id, id === native ? versionId : null);
    await phone.locator('a.lc-reference[href$="' + note.id + '"]').tap();
    await phone.waitForFunction(time => {
      const video = document.querySelector('video');
      return video && video.readyState > 0 && !video.seeking && Math.abs(time - video.currentTime) < .01;
    }, ms / 1000);
    assert.equal(await phone.locator('.lc').getAttribute('data-revision'), id);
    {
      await phone.locator('.lc-finding summary').tap();
      await phone.getByText('Capture current video frame').tap();
      await phone.getByText('Screenshot attached to the draft finding.').waitFor();
      await phone.getByLabel('Finding title').fill('Slow cut');
      await phone.getByLabel('What happened and how to reproduce it').fill('Look at this frame.');
      await phone.getByLabel('Expected result').fill('Faster transition.');
      await phone.getByText('Save to Workbench').tap();
      await phone.getByText('Open finding ↗').waitFor();
      const finding = store.workbench.finding(project, store.workbench.list(project, id, 1).rows[0].id);
      assert.equal(finding.frame_ms, ms);
      assert.equal(finding.clip_id, id === native ? versionId : null);
      assert.ok(finding.image);
      await phone.goto(origin + path.replace(/canvas$/u, 'workbench/') + finding.id);
      await phone.getByText('Reopen footage on Canvas').tap();
      await phone.waitForFunction(time => {
        const v = document.querySelector('video');
        return v?.readyState && !v.seeking && Math.abs(time - v.currentTime) < .01;
      }, ms / 1000);
      if (id === native) assert.ok((await phone.locator('video').getAttribute('src')).includes(versionId));
    }
  }
});
