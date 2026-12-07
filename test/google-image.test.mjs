import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { createGoogleImageRunner, googleImageModel, googleImageSpecialist } from '../src/google-image-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

function squarePng(size) {
  function chunk(type, data) {
    const content = Buffer.concat([Buffer.from(type), data]);
    const frame = Buffer.alloc(content.length + 8);
    frame.writeUInt32BE(data.length, 0);
    content.copy(frame, 4);
    frame.writeUInt32BE(crc32(content), frame.length - 4);
    return frame;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(size * (size * 3 + 1)))), chunk('IEND', Buffer.alloc(0))]);
}

test('an approved Google image reaches private review and publishes only after selection as a cover', { timeout: 45_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-google-image-'));
  const keyFile = join(root, 'google.key');
  await writeFile(keyFile, 'fixture_google_key\n', { mode: 0o600 });
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const png = squarePng(1024);
  const calls = [];
  let output = png;
  let at = Date.now();
  const googleImage = createGoogleImageRunner({ jobs: store.googleImageJobs, keyFile, libraryFiles, clock: () => at,
    async request(url, options) {
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers['x-goog-api-key'], 'fixture_google_key');
      assert.equal(options.headers['Api-Revision'], '2026-05-20');
      calls.push(JSON.parse(options.body));
      const image = { type: 'image', mime_type: 'image/png', data: output.toString('base64') };
      return Response.json({ id: `fixture_image_${calls.length}`, status: 'completed', model: googleImageModel,
        steps: [{ type: 'thought', content: [image] }, { type: 'model_output', content: [image] }] });
    } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, googleImage });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const accessKey = 'gamebrain-google-image-fixture';
  const server = createStudioServer({ store, runner, accessKey, libraryFiles }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  await once(server, 'listening');
  if (!await googleImage.ready()) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The Google image test requires FFmpeg.');
    return t.skip('FFmpeg is required for Google image validation.');
  }
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  function send(path, fields, auth = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
      headers: { Origin: origin, Cookie: auth ? cookie : '', Connection: 'close' } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey }, false)).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Signal Room', media: 'game', creator: 'Fixture Studio', description: 'Restore a signal.' });
  const other = store.createProject({ title: 'Other project', media: 'film', creator: 'Other', description: 'Separate work.' });
  const base = `/studio/projects/${project}`;
  const generation = base + '/art-direction/generate';
  const fields = { provider: 'google-image', title: 'Beacon artwork', prompt: 'A lighthouse on a forested island at dawn.', ratio: '1:1' };
  assert.equal((await send(generation, fields, false)).status, 401);
  assert.equal((await send(generation, fields)).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [googleImageSpecialist.id], actions: ['build'] });
  assert.equal(calls.length, 0);
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let missionPath;
  let page;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + generation);
    await page.getByLabel('Image title').fill(fields.title);
    await page.getByLabel('Image prompt').fill(fields.prompt);
    await page.getByRole('button', { name: 'Draft Google image' }).click();
    await page.waitForURL('**/missions/*');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    missionPath = new URL(page.url()).pathname;
  } else missionPath = await post(generation, fields);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const authorize = (path, providerCredits = 'google-image') =>
    post(path + '/authorize', { mode: 'yolo', reviewed: details(path).reviewKey, providerCredits });
  assert.equal(details(missionPath).state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.equal((await send(missionPath + '/authorize', { mode: 'yolo', reviewed: details(missionPath).reviewKey })).status, 409);
  assert.equal((await send(missionPath + '/tasks/' + details(missionPath).tasks[0].id + '/remove', {})).status, 409);
  assert.equal(calls.length, 0);
  await authorize(missionPath);
  async function runTask() {
    for (let step = 0; step < 2; step++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 12_000;
    }
  }
  await runTask();
  assert.deepEqual(calls, [{ model: googleImageModel, input: [{ type: 'text', text: fields.prompt }], stream: false, store: false,
    response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: '1:1', image_size: '1K' } }]);
  const [task] = details(missionPath).tasks;
  assert.equal(task.run_state, 'completed', task.answer);
  assert.equal(task.google_image_receipt, 'fixture_image_1');
  const source = `${generation}/${task.delivery_id}`;
  assert.equal((await send(source + '/preview', undefined, false)).status, 401);
  assert.equal((await send(source.replace(project, other) + '/library', {})).status, 404);
  if (page) {
    await page.goto(origin + generation);
    const preview = page.getByRole('img', { name: fields.title });
    assert.equal(await preview.evaluate(async image => { await image.decode(); return image.naturalWidth; }), 1024);
  }
  const pin = await post(source + '/library', {});
  assert.equal(await post(source + '/library', {}), pin);
  await post(pin, { decision: 'approved', note: 'Matches the original creative brief.' });
  const revision = store.addRevision(project, { label: 'First release', destination: 'external', url: origin + '/', notes: 'Private checks.' });
  store.review(project, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'The public destination was checked.' });
  const publication = `${base}/revisions/${revision}`;
  await post(publication + '/release-cover', { versionId: pin.split('/').at(-1), alt: 'Illustrated lighthouse' });
  await post(publication + '/publish', {});
  assert.deepEqual(Buffer.from(await (await send(`/releases/${store.catalog()[0].id}/cover`, undefined, false)).arrayBuffer()), png);

  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [googleImageSpecialist.id], actions: ['build'] });
  output = squarePng(32);
  const invalid = await post(generation, fields);
  const approval = { mode: 'mission', reviewed: details(invalid).reviewKey };
  assert.equal((await send(invalid + '/authorize', approval)).status, 409);
  await post(invalid + '/authorize', { ...approval, providerCredits: 'google-image' });
  await runTask();
  assert.equal(details(invalid).tasks[0].run_state, 'failed');
  assert.match(details(invalid).tasks[0].answer, /Check Gemini API usage/u);
  output = png.subarray(0, 33);
  const truncated = await post(generation, fields);
  await post(truncated + '/authorize', { mode: 'mission', reviewed: details(truncated).reviewKey, providerCredits: 'google-image' });
  await runTask();
  assert.equal(details(truncated).tasks[0].run_state, 'failed');
  assert.equal(await worker.tick(), false);
  assert.equal(calls.length, 3);
  assert.equal(store.content.generatedArt(project).length, 1);
});
