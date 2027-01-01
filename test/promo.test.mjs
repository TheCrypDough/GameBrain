import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { parseCaptions } from '../src/captions.mjs';
import { promoCopy, promoPlan } from '../src/promo.mjs';

const fields = { title: 'The spare key', brand: 'Studio 100%: [B]', format: 'pair', palette: 'coral', framing: 'fit',
  start: '0.25', end: '1.75', focus: '50', copy: 'manual', hook: "Who's <driving>?", action: 'Watch the film' };

test('a trailer uses a bounded excerpt from one specific render and keeps only its own dialogue', () => {
  const render = { id: 'source', preview: { sha256: 'sha' }, durationSeconds: 200,
    captions: parseCaptions({ language: 'en', label: 'Lines',
      cues: '00:00.000 --> 00:00.250\nGone\n\n00:00.300 --> 00:01.900\nHere\n\n00:02.000 --> 00:03.000\nGone' }) };
  const plan = overrides => promoPlan('cut', render, { ...fields, sha256: 'sha', burn: 'yes', ...overrides });
  assert.deepEqual(plan().captions.cues, [{ start: 1650, end: 3100, text: 'Here' }]);
  for (const invalid of [{ sha256: 'old' }, { start: '-1' }, { end: '0.749' }, { end: '181' }, { start: '199', end: '201' },
    { start: '3', end: '4' }, { start: '1e-1' }, { end: '1.1111' }, { format: 'constructor' }, { palette: 'black' },
    { framing: 'zoom' }, { focus: '101' }, { title: 'hi\nbye' }, { action: 'X'.repeat(33) }, { copy: 'producer' }]) {
    assert.throws(() => plan(invalid), JSON.stringify(invalid));
  }
  assert.throws(() => promoCopy({ hook: 'a', action: 'b', file: 'hi' }));
  assert.equal(plan({ start: '3', end: '4', burn: '' }).captions, undefined);
});

import {savedCards} from './fixtures/trailer-cards.mjs';

async function studio(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-promo-')));
  const source = join(root, 'inbox');
  const library = join(root, 'library');
  const storageDirectory = join(root, 'renders');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory: source, storageDirectory: library });
  const reviewMedia = createReviewMedia({ storageDirectory });
  const ffmpeg = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot: join(root, 'scratch'), libraryFiles, reviewMedia });
  const seen = [];
  const model = process.env.GAMEBRAIN_TEST_PROMO_OLLAMA;
  const live = model && createOllamaBackend({ model });
  const backend = {
    provider: 'ollama', model: model || 'cards:fixture',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      seen.push(JSON.parse(request.messages[1].content));
      if (live) return live.complete(request);
      return { complete: true, message: { role: 'assistant', content: JSON.stringify({ hook: fields.hook, action: fields.action }) } };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg,
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const accessKey = 'trailer-login-fixture';
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(source);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, body, headers) => fetch(origin + path, { redirect: 'manual', method: body ? 'POST' : 'GET', body,
    headers: { Origin: origin, Cookie: cookie, Accept: 'application/json', ...headers } });
  async function post(path, fields) {
    const response = await send(path, new URLSearchParams(fields), { Accept: 'text/html' });
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key: accessKey }))).headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Glasswater', creator: 'Fixture', media: 'film', description: 'A scene.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const content = '/studio/projects/' + project + '/content';
  const cut = await post(content + '/cuts', { title: 'The last cab', format: 'landscape' });
  const id = cut.split('/').at(-1);
  return { root, source, seen, storageDirectory, store, runner, ffmpeg, origin, cookie, send, post, project, other, content, cut, id };
}

test('a Producer writes once for both exports, Marketing pins one privately and YOLO can make a square without a model', async t => {
  const { root, source, seen, storageDirectory, store, runner, ffmpeg, origin, cookie, post, send, project, other, content, cut, id } = await studio(t);
  if (!await ffmpeg.promoReady().catch(() => false)) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('FFmpeg unavailable.');
    return t.skip('Needs FFmpeg.');
  }
  const run = (args, options) => promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
    ['-v', 'error', '-nostdin', ...args], { timeout: 20000, ...options });
  await run(['-f', 'lavfi', '-i', 'color=blue:s=320x180:r=30:d=2',
    '-f', 'lavfi', '-i', 'sine=f=330:r=48000:d=2', '-c:a', 'aac',
    '-c:v', 'libx264', '-threads', '1', join(source, 'street.mp4')]);
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Street', label: 'Take', file: 'street.mp4' })).split('#version-');
  await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
  await post(cut + '/clips', { versionId, start: '0', end: '2' });
  await post(cut + '/captions', { language: 'en', label: 'Words', cues: '00:00.010 --> 00:01.950\nWho was <driving>?' });
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id, ffmpegSpecialist.id], actions: ['plan', 'render'] };
  store.missions.saveScope(project, scope);
  let now = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  const state = path => store.missions.details(project, path.split('/').at(-1));
  async function finish(path, approve = true) {
    if (approve) await post(path + '/authorize', { mode: 'mission', reviewed: state(path).reviewKey });
    for (let i = 0; i < 10 && await worker.tick(); i++) { await runner.stop(); now += 4000; }
    assert.ok(state(path).complete, JSON.stringify(state(path).tasks.map(task => task.answer)));
  }
  await finish(await post(cut + '/render', {}));
  const render = store.content.renders(project, id)[0];
  const path = cut + '/trailers/' + render.id;
  const promos = () => store.content.promotions(project, id, render.id);
  const request = { ...fields, sha256: render.preview.sha256, scopeId: store.missions.scope(project).id, requestId: randomUUID(),
    burn: 'yes', copy: 'producer', direction: 'Tease the driver of the last taxi. Invite viewers to watch the film.' };
  const reject = async (url, body) => (await send(url, new URLSearchParams(body))).status;
  assert.equal((await send(path, null, { Cookie: '' })).status, 303);
  assert.equal((await send(path, new URLSearchParams(request), { Cookie: '' })).status, 401);
  assert.equal((await send(path.replace(project, other))).status, 404);
  const page = await send(path);
  const html = await page.text();
  assert.equal(page.status, 200, html.slice(-320));
  assert.match(html, /Trailer and Shorts Producer/u);
  assert.equal(await reject(path, { ...request, sha256: 'wrong' }), 409);
  const draft = await post(path, request);
  assert.equal(await post(path, request), draft);
  assert.equal(await reject(path, { ...request, focus: '12' }), 409);
  assert.equal(state(draft).tasks.length, 3);
  assert.equal(await worker.tick(), false);
  assert.equal(seen.length, 0);
  assert.match(await (await send(draft)).text(), /Trailer and Shorts Producer/u);
  await post(cut + '/captions', { language: 'en', label: 'New', cues: '00:00.010 --> 00:01.950\nOther line' });
  await finish(draft);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].promoBrief.dialogue, 'Who was <driving>?');
  assert.ok(!JSON.stringify(seen).includes(render.preview.sha256));
  const pair = promos();
  assert.deepEqual(pair.map(p => [p.width, p.height]).sort(), [[1280, 720], [720, 1280]]);
  assert.deepEqual(pair[0].promo.cards, pair[1].promo.cards);
  for (const item of pair) {
    assert.ok(Math.abs(item.durationSeconds - 5.3) < 0.045);
    assert.equal(item.promo.sourceSha256, render.preview.sha256);
    const track = await send(content + '/renders/' + item.id + '/captions');
    assert.match(await track.text(), /00:00:01.600 --> 00:00:03.100\nWho was &lt;driving&gt;\?/u);
    const { stdout } = await run(['-i', join(storageDirectory, item.preview.id), '-map', '0:a',
      '-ar', '48000', '-ac', '1', '-f', 's16le', '-'], { encoding: 'buffer' });
    const power = start => {
      let total = 0;
      for (let i = start; i < start + 4800; i++) total += stdout.readInt16LE(2 * i) ** 2;
      return total / 4800;
    };
    assert.ok(power(48000) < 10 && power(96000) > 10000 && power(192000) < 10);
  }
  const pin = { renderId: pair[0].id, sha256: pair[0].preview.sha256 };
  assert.equal(await reject(cut + '/trailer', { ...pin, sha256: 'wrong' }), 409);
  const preview = await post(cut + '/trailer', pin);
  assert.match(preview, /marketing\/announcement\?trailer=/u);
  assert.equal(await post(cut + '/trailer', pin), preview);
  const marketing = await (await send(preview)).text();
  assert.match(marketing, /<track kind="captions"/u);
  assert.doesNotMatch(marketing, /<track [^>]* default>/u);
  assert.equal(store.content.trailerTrack(project, preview.split('=').at(-1)).burned, true);
  assert.ok(!store.announcements.details(project).published);
  const edit = preview.split('?')[0], trailerId = preview.split('=').at(-1);
  await post(edit + '/save', { version: '0', pitch: 'Test screening', trailerId });
  const publicPath = '/projects/' + project;
  const visitor = path => send(path, null, { Cookie: '' });
  assert.equal((await visitor(publicPath)).status, 404);
  await post(edit + '/publish', { version: '1' });
  const announcement = await (await visitor(publicPath)).text();
  assert.match(announcement, /<track kind="captions"/u);
  assert.doesNotMatch(announcement, /<track [^>]* default>/u);
  const track = await visitor(publicPath + '/trailer/' + trailerId + '/captions');
  assert.match(await track.text(), /00:00:01.600 --> 00:00:03.100/u);
  store.missions.saveScope(project, { ...scope, mode: 'yolo', agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  const square = { ...fields, sha256: render.preview.sha256, scopeId: store.missions.scope(project).id, requestId: randomUUID(),
    format: 'square', framing: 'fill', focus: '25' };
  assert.equal(await reject(path, { ...square, copy: 'producer', direction: 'Trailer.' }), 409);
  await finish(await post(path, square), false);
  assert.equal(seen.length, 1);
  assert.equal(promos().length, 3);
  assert.equal(promos()[0].width, 1080);
  assert.equal(promos()[0].height, 1080);
  assert.equal(promos()[0].promo.cards.hook, fields.hook);
  assert.equal(store.announcements.details(project).published.trailerId, trailerId);
  assert.equal(store.content.renders(project, id).length, 1);
  assert.deepEqual(await readdir(join(root, 'scratch')), []);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const cards=savedCards(store,project,1);
    const outside=savedCards(store,other);
    assert.equal((await send(path+'?cards='+outside.first)).status,404);
    const created=await checkEditor(origin, path, cookie, cards);
    await finish(created,false);
    const last=promos()[0];
    assert.equal(last.format,'portrait');
    assert.equal(last.width,720);
    assert.equal(last.height,1280);
    assert.equal(last.promo.cards.hook,cards.fields.other);
    assert.equal(last.promo.cards.action,cards.fields.action);
    assert.equal(seen.length,1);
    assert.doesNotMatch(JSON.stringify(last),/Private viewer note|Private evidence note/);
    assert.equal(store.announcements.details(project).published.trailerId,trailerId);
  }
  await finish(await post(path,{...square,requestId:randomUUID(),framing:'fit',format:'feed'}),false);
  const [feed]=promos();
  assert.deepEqual([feed.format,feed.width,feed.height,feed.promo.cards.hook],['feed',1080,1350,fields.hook]);
  assert.equal(store.announcements.details(project).published.trailerId,trailerId);
});

async function checkEditor(origin, path, cookie, cards) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + path);
    const monitor = page.locator('.promo-monitor');
    const input = name => page.locator('[name="' + name + '"]');
    const button = name => page.getByRole('button', { name, exact: true });
    assert.equal(await monitor.getAttribute('data-shape'), 'portrait');
    await button('See widescreen').click();
    assert.equal(await monitor.getAttribute('data-shape'), 'landscape');
    await input('hook').fill(fields.hook);
    await button('Opening').click();
    assert.equal(await monitor.locator('strong').textContent(), fields.hook);
    await input('palette').selectOption('coral');
    assert.equal(await monitor.getAttribute('data-color'), 'coral');
    await input('format').selectOption('feed');
    assert.equal(await monitor.getAttribute('data-shape'),'feed');
    assert.ok(await monitor.evaluate(node=>Math.abs(node.clientWidth/node.clientHeight-0.8)<0.01));
    await input('format').selectOption('square');
    await input('framing').selectOption('fill');
    await input('focus').fill('25');
    await button('Picture').click();
    const video = monitor.locator('video');
    assert.equal(await video.evaluate(el => el.style.objectPosition), '25% 25%');
    await video.evaluate(el => { el.currentTime = 0.25; });
    await button('Set start here').click();
    assert.equal(await input('start').inputValue(), '0.250');
    await input('end').fill('0.4');
    assert.ok(await button('Play excerpt').isDisabled());
    await input('end').fill('1.3');
    await button('Play excerpt').click();
    await page.waitForFunction(() => {
      const el = document.querySelector('.promo-monitor video');
      return el.paused && el.currentTime >= 1.3 && el.currentTime < 2;
    });
    assert.equal(await page.getByText('Download MP4', { exact: true }).count(), 3);
    const revise = page.getByRole('button', { name: 'Revise these cards and settings' });
    await revise.last().click();
    assert.equal(await input('copy').inputValue(), 'manual');
    assert.equal(await input('format').inputValue(), 'pair');
    assert.equal(await input('end').inputValue(), '1.75');
    assert.ok(await input('burn').isChecked());
    await revise.first().click();
    assert.equal(await input('format').inputValue(), 'square');
    assert.equal(await input('hook').inputValue(), fields.hook);
    assert.ok(!await input('burn').isChecked());
    for (const width of [320, 390, 1200]) {
      await page.setViewportSize({ width, height: 830 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), String(width));
    }
    await page.goto(origin+cards.path);
    await page.locator('a[href$="/trailers/'+path.split('/').at(-1)+'?cards='+cards.first+'#saved-cards"]').click();
    await page.locator('[data-try-cards]').waitFor();
    assert.doesNotMatch(await page.content(),/Private viewer note|Private evidence note/);
    await page.locator('[data-card-package]').selectOption({index:1});
    assert.equal(await page.locator('[data-take=other]').isVisible(),false);
    await page.locator('[data-card-package]').selectOption(cards.first);
    await input('brand').fill('My Studio');
    await input('start').fill('0.25');
    await page.setViewportSize({width:320,height:812});
    await page.locator('[data-take=hook]').click();
    assert.equal(await input('format').inputValue(),'portrait');
    assert.equal(await monitor.locator('strong').textContent(),cards.fields.hook);
    await page.locator('[data-take=other]').click();
    assert.equal(await monitor.locator('strong').textContent(),cards.fields.other);
    await page.locator('[data-untry]').click();
    assert.equal(await input('hook').inputValue(),cards.fields.hook);
    await revise.first().click();
    assert.equal(await page.locator('[data-untry]').isVisible(),false);
    await input('brand').fill('My Studio');
    await input('start').fill('0.25');
    await page.locator('[data-take=other]').click();
    assert.equal(await input('brand').inputValue(),'My Studio');
    assert.equal(await input('start').inputValue(),'0.25');
    assert.equal(await input('copy').inputValue(),'manual');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await page.locator('#promo-form button.action').click();
    await page.waitForURL('**/missions/*');
    assert.deepEqual(errors, []);
    return new URL(page.url()).pathname;
  } finally { await browser.close(); }
}
