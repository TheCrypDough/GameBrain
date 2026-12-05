import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createNpcPreview } from '../src/npc-preview.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const keeper = { id: 'relay-keeper', version: '0', name: 'Mara', persona: 'A patient keeper at a fictional weather station.',
  canon: 'The crate is labeled JADE HERON. Three pulses on channel 7 repair the signal.',
  greeting: 'Mara at the relay. Come in.', fallback: 'Tune to channel 7 and send three pulses.' };

async function studio(t, backend, build) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-npc-test-'));
  const saved = join(root, 'saved');
  const incoming = join(root, 'incoming');
  const folder = join(incoming, 'dist');
  await mkdir(folder, { recursive: true });
  if (build) await cp(build, folder, { recursive: true });
  else await writeFile(join(folder, 'index.html'), '<!doctype html><title>Weather station</title>');
  const store = openStudio(':memory:');
  const accessKey = 'studio-fixture-npc-preview-key';
  const server = createStudioServer({ store, accessKey, npcPreview: createNpcPreview(backend),
    webBuilds: createWebBuilds({ sourceDirectory: incoming, storageDirectory: saved }) });
  t.after(async () => {
    if (server.listening) {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  function send(path, { cookie, fields, requestOrigin = origin } = {}) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
      headers: { Origin: requestOrigin, ...(cookie ? { Cookie: cookie } : {}) }, redirect: 'manual' });
  }
  const login = await send('/studio/sign-in', { fields: { key: accessKey, device: 'Test device' } });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const post = (path, fields) => send(path, { cookie, fields });
  async function createProject(title) {
    const created = await post('/studio/projects', { title, media: 'game', creator: 'Studio', description: 'A game.' });
    assert.equal(created.status, 303);
    return created.headers.get('location');
  }
  const project = await createProject('Weather Signal');
  const projectId = project.split('/').at(-1);
  async function preview(path) {
    const screen = await send(path + '/play', { cookie });
    assert.equal(screen.status, 200);
    const page = await screen.text();
    assert.match(page, /Live characters in this revision/u);
    return page.match(/src="(\/screen-assets\/[A-Za-z0-9_-]+\/)"/u)[1] + '.gamebrain/characters';
  }
  return { origin, cookie, send, post, createProject, project, projectId, preview, store, saved };
}

const revisionFields = { label: '0.1', destination: 'browser', notes: 'Radio proof.', webBuildFolder: 'dist', 'npc-relay-keeper': '1' };

test('private character snapshots pin authored versions and isolate dialogue from public releases', { timeout: 15_000 }, async t => {
  const calls = [];
  let digest = 'a'.repeat(64);
  let pending;
  const backend = { provider: 'fixture', model: 'station/model', installedDigest: async () => digest, async complete(request) {
    calls.push(request);
    if (pending) await pending;
    return { complete: true, message: { role: 'assistant', content: 'Acknowledged at the station.' } };
  } };
  const { cookie, send, post, createProject, project, projectId, preview, store, saved } = await studio(t, backend);
  assert.equal((await send(project + '/characters')).headers.get('location'), '/studio/sign-in');
  assert.match(await (await send(project + '/team', { cookie })).text(), /\/characters">Live characters/u);
  assert.equal((await post(project + '/characters', keeper)).status, 303);
  assert.equal((await post(project + '/characters', keeper)).status, 409);
  const otherProject = await createProject('Another station');
  assert.equal((await post(otherProject + '/characters', { ...keeper, greeting: 'Another station here.' })).status, 303);
  assert.equal((await post(project + '/revisions', { ...revisionFields, webBuildFolder: '' })).status, 409);
  assert.equal((await post(project + '/revisions', revisionFields)).status, 303);
  const revision = store.projectDetails(projectId).revisions[0].id;
  const path = project + '/revisions/' + revision;
  assert.equal((await post(project + '/characters/' + keeper.id, { ...keeper, version: '1', greeting: 'Welcome to version two.' })).status, 303);
  assert.equal((await post(project + '/revisions', { ...revisionFields, label: 'stale' })).status, 409);
  assert.equal((await readdir(saved)).length, 1);

  const first = await preview(path);
  const second = await preview(path);
  const read = (target = first) => send(target, { requestOrigin: 'null' });
  const speak = (message, turn, target = first, id = keeper.id) =>
    send(target + '/' + id, { requestOrigin: 'null', fields: { message, turn } });
  assert.notEqual(first, second);
  const listing = await read();
  assert.equal(listing.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await listing.json(), { characters: [{ id: keeper.id, name: keeper.name, greeting: keeper.greeting, turn: 0 }] });
  assert.equal((await send(first, { requestOrigin: 'https://example.test' })).status, 403);
  assert.equal((await send(first + '/' + keeper.id, { requestOrigin: 'https://example.test', fields: { message: 'hi', turn: 0 } })).status, 403);
  assert.equal((await speak('hi', 0, first, 'another-character')).status, 404);
  assert.equal((await speak('a'.repeat(481), 0)).status, 400);
  assert.equal((await speak('a'.repeat(4500), 0)).status, 413);
  let release;
  let entered;
  pending = new Promise(resolve => { release = resolve; });
  const firstCall = new Promise(resolve => { entered = resolve; });
  const complete = backend.complete;
  backend.complete = request => { entered(); return complete(request); };
  const inFlight = speak('I go by Starling.', 0);
  await firstCall;
  try {
    assert.equal((await speak('Another conversation.', 0, second)).status, 429);
  } finally {
    release();
    pending = undefined;
  }
  const reply = await (await inFlight).json();
  assert.deepEqual(reply, { id: keeper.id, name: keeper.name, reply: 'Acknowledged at the station.', source: 'live', turn: 1 });
  assert.deepEqual(await (await speak('I go by Starling.', 0)).json(), reply);
  assert.equal((await speak('A different turn-zero message.', 0)).status, 409);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].dialogue, true);
  assert.equal(calls[0].digest, digest);
  assert.match(calls[0].messages[0].content, /JADE HERON/u);
  assert.equal((await speak('Who am I?', 1)).status, 200);
  assert.equal(calls[1].messages.find(entry => entry.role === 'user').content, 'I go by Starling.');
  assert.equal((await (await read(second)).json()).characters[0].turn, 0);
  assert.equal((await speak('Who am I?', 0, second)).status, 200);
  assert.equal(calls[2].messages.some(entry => entry.content.includes('Starling')), false);

  digest = 'b'.repeat(64);
  const fallback = await (await speak('Do you have any advice?', 2)).json();
  assert.equal(fallback.source, 'fallback');
  assert.equal(fallback.reply, keeper.fallback);
  assert.equal(calls.length, 3);
  assert.equal((await post(path + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Preview passed.' })).status, 303);
  assert.equal((await post(path + '/publish', {})).status, 303);
  const publicRelease = store.catalog()[0].id;
  assert.equal((await send('/play-assets/' + publicRelease + '/.gamebrain/characters', { requestOrigin: 'null' })).status, 404);
  assert.equal((await send('/play-assets/' + publicRelease + '/')).status, 200);
  await post('/studio/sign-out', {});
  assert.equal((await read()).status, 404);
  assert.equal((await speak('Hello again.', 3)).status, 404);
});

const realModel = process.env.GAMEBRAIN_TEST_NPC_MODEL;
const realScene = process.env.GAMEBRAIN_TEST_NPC_BUILD;
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a local NPC remembers the player in the playable Three.js scene', { skip: !(realModel && realScene && chromiumPath), timeout: 90_000 }, async t => {
  const backend = createOllamaBackend({ model: realModel });
  const { origin, cookie, post, project, projectId, store } = await studio(t, backend, realScene);
  assert.equal((await post(project + '/characters', keeper)).status, 303);
  assert.equal((await post(project + '/revisions', revisionFields)).status, 303);
  const revision = store.projectDetails(projectId).revisions[0].id;
  const path = project + '/revisions/' + revision;

  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 375, height: 810 }, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split('=');
  await context.addCookies([{ name, value, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(origin + path + '/play');
  const scene = page.frameLocator('iframe');
  await scene.getByText('Station radio', { exact: true }).click();
  const input = scene.getByLabel('Message to the keeper');
  const sendButton = scene.getByRole('button', { name: 'Send radio message' });
  const replies = scene.locator('#radio-dialogue li');
  async function speak(message, expected) {
    await input.fill(message);
    const responseReady = page.waitForResponse(response => response.url().endsWith('/.gamebrain/characters/relay-keeper'), { timeout: 30_000 });
    await sendButton.click();
    const response = await responseReady;
    const result = await response.json();
    assert.equal(result.source, 'live');
    assert.match(result.reply, expected);
    await replies.getByText(result.reply, { exact: false }).waitFor();
  }
  await speak('My call sign is Mica Quill. What label is on the crate?', /jade heron/iu);
  await speak('What call sign did I give you? Please repeat it.', /mica quill/iu);
  assert.equal(await scene.locator('#status').textContent(), 'Signal charge 0 / 3');
  await scene.getByLabel('Channel').selectOption('7');
  for (let pulse = 0; pulse < 3; pulse++) await scene.getByRole('button', { name: 'Send a pulse' }).click();
  await scene.getByText('Signal restored.', { exact: true }).waitFor();

  assert.equal((await post(path + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Restored signal.' })).status, 303);
  assert.equal((await post(path + '/publish', {})).status, 303);
  const release = store.catalog()[0].id;
  const audiencePage = await browser.newPage();
  audiencePage.setDefaultTimeout(8000);
  await audiencePage.goto(origin + '/releases/' + release + '/play');
  const publicScene = audiencePage.frameLocator('iframe');
  await publicScene.getByText('Station radio', { exact: true }).click();
  await publicScene.getByText(/Recorded message from the relay keeper/u).waitFor();
  assert.equal(await publicScene.getByLabel('Message to the keeper').isVisible(), false);
});
