import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibraryFiles, libraryImageLoader } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a scoped art inspection sends only the verified image to the bound local vision model', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-art-vision-'));
  const sourceDirectory = join(root, 'inbox');
  const storageDirectory = join(root, 'library');
  const files = createLibraryFiles({ sourceDirectory, storageDirectory });
  const store = openStudio(':memory:');
  const model = 'art-vision-fixture';
  const originalDigest = 'b'.repeat(64);
  let modelDigest = originalDigest;
  const received = [];
  const textRequests = [];
  const answer = 'The bright shape is isolated against its background. Compare silhouette legibility in the next mock-up.';
  const ollama = createServer(async (request, response) => {
    const result = request.url === '/api/tags' ? { models: [{ name: model, digest: modelDigest, size: 1 }] }
      : request.url === '/api/show' ? { capabilities: ['vision', 'completion'], details: { format: 'gguf' } }
        : { model, done: true, done_reason: 'stop', message: { role: 'assistant', content: answer } };
    if (request.url === '/api/chat') {
      const parts = [];
      for await (const part of request) parts.push(part);
      received.push(JSON.parse(Buffer.concat(parts)));
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
  }).listen(0, '127.0.0.1');
  await once(ollama, 'listening');
  const visionBackend = createOllamaBackend({ model, address: `http://127.0.0.1:${ollama.address().port}`, vision: true });
  const backend = { ...visionBackend, model: 'text-only', async complete(request) {
    textRequests.push(request);
    return { complete: true, message: { role: 'assistant', content: 'Draft a simpler silhouette and check it at thumbnail size.' } };
  } };
  let now = Date.now();
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend, visionBackend,
    loadArtImage: libraryImageLoader(store.artDirection, files), clock: () => now });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  const accessKey = 'fixture-art-vision-key';
  const server = createStudioServer({ store, runner, accessKey, libraryFiles: files }).listen(0, '127.0.0.1');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    await Promise.all([server, ollama].map(service => new Promise(resolve => service.close(resolve))));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  const send = (path, fields, signedIn = true) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: signedIn ? cookie ?? '' : '' } });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Station art test', creator: 'Fixture Studio', media: 'game', description: 'A signal game.' });
  const other = store.createProject({ title: 'Other project', creator: 'Fixture Studio', media: 'film', description: 'Independent cut.' });
  const brief = 'A readability test for the beacon silhouette on small screens.';
  store.postBrief(project, { id: randomUUID(), brief });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64');
  const digest = createHash('sha256').update(png).digest('hex');
  await mkdir(sourceDirectory);
  await writeFile(join(sourceDirectory, 'beacon.png'), png);
  await writeFile(join(sourceDirectory, 'fake.jpg'), png);
  async function pin(file, title) {
    const [asset, version] = (await post('/studio/library/assets', { file, title, label: 'Concept one' })).split('#version-');
    await post(`${asset}/versions/${version}/pin`, { projectId: project });
    return version;
  }
  const version = await pin('beacon.png', 'Station silhouette');
  const fake = await pin('fake.jpg', 'Mislabeled image');
  const art = `/studio/projects/${project}/art-direction/${version}`;
  const review = { roleId: 'concept-artist', question: 'What silhouette detail should we simplify for a small screen?' };
  assert.equal((await send(art + '/inspect', review, false)).status, 401);
  assert.equal((await send(art + '/inspect', review)).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  assert.equal((await send(art.replace(project, other) + '/inspect', review)).status, 404);
  assert.equal((await send(art.replace(version, fake) + '/inspect', review)).status, 400);

  let missionPath;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + art);
      await page.getByLabel('What should the specialist look for?').fill(review.question);
      await page.getByRole('button', { name: 'Draft image review' }).tap();
      await page.getByRole('heading', { name: 'Inspect art · Station silhouette' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      missionPath = new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  } else missionPath = await post(art + '/inspect', review);
  assert.equal(await post(art + '/inspect', review), missionPath);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const approve = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
  async function run() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    now += 4_000;
    assert.equal(await worker.tick(), true);
  }
  const detailPage = await (await send(missionPath)).text();
  assert.match(detailPage, /Local vision model art-vision-fixture/u);
  assert.ok(detailPage.includes(digest));
  assert.equal(await worker.tick(), false);
  assert.equal(received.length, 0);
  await approve(missionPath);
  await run();
  assert.equal(details(missionPath).tasks[0].answer, answer);
  assert.equal(received.length, 1);
  assert.equal(textRequests.length, 0);
  assert.equal(received[0].model, model);
  assert.deepEqual(received[0].messages[1].images, [png.toString('base64')]);
  const input = JSON.parse(received[0].messages[1].content);
  assert.equal(input.canvasBrief, brief);
  assert.equal(input.missionGoal, review.question);
  assert.deepEqual(input.image, { title: 'Station silhouette', version: 'Concept one' });
  assert.equal(input.ownerDecision, null);
  assert.equal(received[0].tools, undefined);
  assert.equal(JSON.stringify(received[0]).includes(root), false);
  assert.match(await (await send(art)).text(), /Recent image reviews[\s\S]*completed/u);
  assert.equal(store.artDirection.details(project, version, 1).asset.decision, null);

  const changedModel = await post(art + '/inspect', { ...review, question: 'Check a different authoring choice.' });
  const decisionId = (await post(art, { decision: 'changes', note: 'Simplify the outside edge.' })).split('#decision-')[1];
  const revision = { roleId: 'concept-artist', decisionId };
  assert.equal((await send(art + '/draft', { ...revision, inspectionId: changedModel.split('/').at(-1) })).status, 409);
  assert.match(await (await send(art)).text(), /Completed image review/u);
  const plan = await post(art + '/draft', { ...revision, inspectionId: missionPath.split('/').at(-1) });
  const evidence = JSON.parse(details(plan).tasks[0].input).specialistWork.artReview;
  assert.equal(evidence.answer, answer);
  assert.equal(evidence.missionId, missionPath.split('/').at(-1));
  assert.match(await (await send(plan)).text(), /Source image review/u);
  await approve(plan);
  await run();
  const planPacket = JSON.parse(textRequests[0].messages[1].content);
  assert.deepEqual(planPacket.imageReview, { specialist: 'Concept Artist', report: answer });
  assert.equal(planPacket.missionGoal, 'Simplify the outside edge.');
  assert.equal(textRequests[0].messages[1].images, undefined);

  await approve(changedModel);
  modelDigest = 'c'.repeat(64);
  await run();
  assert.match(details(changedModel).tasks[0].answer, /model or assignment changed/u);
  modelDigest = originalDigest;
  const changedImage = await post(art + '/inspect', { ...review, question: 'Check changed bytes.' });
  await approve(changedImage);
  await writeFile(join(storageDirectory, version), Buffer.alloc(png.length));
  await run();
  assert.match(details(changedImage).tasks[0].answer, /no longer matches/u);
  await writeFile(join(storageDirectory, version), png);
  const unpinnedImage = await post(art + '/inspect', { ...review, question: 'Check pin removal.' });
  await approve(unpinnedImage);
  store.library.unpin(project, version);
  await run();
  assert.match(details(unpinnedImage).tasks[0].answer, /Pin the image version/u);
  assert.equal(received.length, 1);
});
