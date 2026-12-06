import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSorceressRunner, sorceressSpecialist } from '../src/sorceress-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('one approved Sorceress image resumes its original job and reaches a reviewed release', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-sorceress-'));
  const database = join(root, 'studio.sqlite');
  const keyFile = join(root, 'sorceress.key');
  const key = 'fixture_sorceress_token';
  const accessKey = 'fixture-sorceress-studio-key';
  const files = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAEUlEQVR4nGP41GVNEDGMKgIAd9mkoQDle6sAAAAASUVORK5CYII=', 'base64');
  const cdn = 'https://image-fixture.test';
  const imageUrl = cdn + '/scene.png?signature=fixture';
  let price = 3, polls = 0, posts = 0, downloads = 0, clock = Date.now();
  let store, runner, worker, server, origin, cookie, submitted;
  const fields = { title: 'Amber relay', ratio: '16:9', prompt: 'An amber beacon over a blue harbor, painterly concept art.' };
  async function open() {
    store = openStudio(database);
    const sorceress = createSorceressRunner({ jobs: store.sorceressJobs, libraryFiles: files, keyFile, mediaOrigin: cdn, clock: () => clock,
      async request(url, options) {
        const path = URL.parse(url).pathname;
        if (url === imageUrl) {
          downloads++;
          assert.equal(options.credentials, 'omit');
          assert.equal(options.headers, undefined);
          assert.equal(options.redirect, 'error');
          return new Response(png);
        }
        assert.equal(URL.parse(url).origin, 'https://sorceress.games');
        if (path === '/api/v1/models') {
          assert.equal(options.headers.Authorization, undefined);
          return Response.json({ models: [{ modelKey: 'z-image', availability: 'api', toolId: 'image_generate', priceSource: 'sorceress',
            credits: price, modelOptions: { credits: price, pricing: [], aspectRatios: ['1:1', '16:9'] } }] });
        }
        assert.equal(options.headers.Authorization, 'Bearer ' + key);
        if (path === '/api/v1/tools/image_generate') {
          assert.equal(options.method, 'POST');
          posts++;
          submitted = JSON.parse(options.body);
          return Response.json({ jobId: 'job_' + posts }, { status: 202 });
        }
        assert.equal(options.method, 'GET');
        if (path === '/api/v1/jobs/job_2') return Response.json({
          id: 'job_2', status: 'succeeded', result: { images: [{ url: cdn + '.invalid/other.png' }] }
        });
        assert.equal(path, '/api/v1/jobs/job_1');
        if (polls++ === 0) return new Response('Temporary timeout.', { status: 503 });
        return Response.json({ id: 'job_1', status: 'succeeded', result: { images: [{ url: imageUrl }] } });
      } });
    runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, sorceress });
    worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
    server = createStudioServer({ store, runner, accessKey, libraryFiles: files }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    cookie = (await send('/studio/sign-in', { key: accessKey }, false)).headers.get('set-cookie').split(';')[0];
  }
  async function close() {
    await worker?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  t.after(async () => {
    await close();
    await rm(root, { recursive: true, force: true });
  });
  function send(path, values, signedIn = true) {
    return fetch(origin + path, { method: values ? 'POST' : 'GET', body: values && new URLSearchParams(values), redirect: 'manual',
      headers: { Cookie: signedIn ? cookie ?? '' : '', Origin: origin, Connection: 'close' } });
  }
  async function post(path, values) {
    const response = await send(path, values);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function tick() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 12_000;
  }
  await writeFile(keyFile, key + '\n', { mode: 0o600 });
  await open();
  const project = store.createProject({ title: 'Relay Harbor', creator: 'Fixture Studio', media: 'game', description: 'An original game.' });
  const other = store.createProject({ title: 'Private Film', creator: 'Fixture Studio', media: 'film', description: 'An unrelated project.' });
  const base = `/studio/projects/${project}`;
  const generation = base + '/art-direction/generate';
  assert.equal((await send(generation, fields, false)).status, 401);
  assert.equal((await send(generation, fields)).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [sorceressSpecialist.id], actions: ['build'] });
  assert.ok((await runner.listAgents()).some(agent => agent.id === sorceressSpecialist.id));
  const missionId = path => path.split('/').at(-1);
  const task = path => store.missions.details(project, missionId(path)).tasks[0];
  const approval = path => ({ mode: 'yolo', reviewed: store.missions.details(project, missionId(path)).reviewKey });
  const authorize = path => post(path + '/authorize', { ...approval(path), providerCredits: 'sorceress' });
  const unpriced = await send(generation, { ...fields, ratio: '4:3' });
  assert.equal(unpriced.status, 409);
  const changed = await post(generation, fields);
  await authorize(changed);
  price = 4;
  await tick();
  await tick();
  assert.match(task(changed).answer, /quote increased/u);
  assert.equal(posts, 0);
  price = 3;

  let mission;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + generation);
      await page.getByLabel('Image title').fill(fields.title);
      await page.getByLabel('Image prompt').fill(fields.prompt);
      await page.getByLabel('Aspect ratio').selectOption(fields.ratio);
      await page.getByRole('button', { name: 'Draft art generation' }).tap();
      await page.getByText('Z-Image · 16:9 · Quoted 3 credits').waitFor({ timeout: 5000 });
      mission = new URL(page.url()).pathname;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  } else mission = await post(generation, fields);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(mission + '/authorize', approval(mission))).status, 409);
  assert.equal(posts, 0);
  await authorize(mission);
  await tick();
  assert.equal(posts, 1);
  assert.deepEqual(submitted, { model: 'z-image', prompt: fields.prompt, aspectRatio: '16:9', params: {} });
  const deliveryId = task(mission).delivery_id;
  const claimed = store.sorceressJobs.claim(deliveryId, clock);
  assert.equal(JSON.parse(claimed.result).sorceressJob.id, 'job_1');
  await close();
  clock += 121_000;
  await open();
  for (let step = 0; step < 3; step++) await tick();
  assert.equal(task(mission).run_state, 'completed', task(mission).answer);
  assert.equal(task(mission).sorceress_job, 'job_1');
  assert.equal(posts, 1);
  assert.equal(polls, 2);
  assert.equal(downloads, 1);
  const image = `${generation}/${deliveryId}`;
  assert.deepEqual(Buffer.from(await (await send(image + '/preview')).arrayBuffer()), png);
  assert.equal((await send(image + '/preview', null, false)).status, 401);
  assert.equal((await send(image.replace(project, other) + '/library', {})).status, 404);
  const review = await post(image + '/library', {});
  assert.equal(await post(image + '/library', {}), review);
  const versionId = review.split('/').at(-1);
  assert.match(await (await send(review)).text(), /Amber relay[\s\S]*Awaiting review/u);
  await post(review, { decision: 'approved', note: 'The harbor matches the relay brief.' });
  const revision = store.addRevision(project, { label: 'Release one', destination: 'external',
    url: 'https://example.test/relay', notes: 'Private fixture.' });
  store.review(project, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Verified project.' });
  const releaseWork = `${base}/revisions/${revision}`;
  await post(releaseWork + '/release-cover', { versionId, alt: 'Amber harbor artwork' });
  await post(releaseWork + '/publish', {});
  assert.deepEqual(Buffer.from(await (await send(`/releases/${store.catalog()[0].id}/cover`, null, false)).arrayBuffer()), png);

  const foreign = await post(generation, { ...fields, title: 'Another image' });
  await authorize(foreign);
  for (let step = 0; step < 3; step++) await tick();
  assert.match(task(foreign).answer, /outside the configured media origins/u);
  assert.equal(posts, 2);
  assert.equal(downloads, 1);
});
