import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { localSpeechModel } from '../src/speech-captions.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { waveBlob } from '../src/voice-wave.js';

const voice = '/studio/voice-draft';
const recognized = { language: 'en', words: [[0, 300, ' Build'], [310, 630, ' a'], [650, 900, ' lighthouse.']] };

async function studio(t, dictate) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-voice-draft-')));
  const store = openStudio(join(root, 'studio.sqlite'));
  const accessKey = 'voice-draft-fixture-owner';
  const server = createStudioServer({ store, runner: {}, accessKey, dictationModel: { dictate } });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, body, headers) => fetch(origin + path, { redirect: 'manual', method: body ? 'POST' : 'GET', body,
    headers: { Origin: origin, Cookie: cookie, Accept: 'application/json', ...headers } });
  const signIn = async () => {
    const response = await send('/studio/sign-in', new URLSearchParams({ key: accessKey }));
    cookie = response.headers.get('set-cookie').split(';')[0];
  };
  await signIn();
  const project = store.createProject({ title: 'Night crossing', creator: 'Fixture', media: 'film', description: 'A film.' });
  const path = '/studio/projects/' + project;
  return { root, store, origin, cookie, project, path, send, signIn };
}

test('private speech is optional and cannot be submitted by an unrelated site, a guest or a stale session', async t => {
  const sample = waveBlob(new Int16Array(16000), 16000);
  const offline = await studio(t);
  assert.equal((await offline.send(voice, sample)).status, 409);
  const setup = await offline.send('/studio/idea');
  assert.match(await setup.text(), /Set up voice drafts/u);
  assert.doesNotMatch(setup.headers.get('permissions-policy') ?? '', /microphone=\(self\)/u);
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  let calls = 0;
  const { root, store, project, path, send, signIn } = await studio(t, async pcm => {
    assert.equal(pcm.length, 32000);
    calls++;
    if (calls === 1) { started.resolve(); await release.promise; }
    if (calls === 2) return { words: [] };
    if (calls === 3) throw new Error('private backend failure');
    return recognized;
  });
  assert.equal((await send(voice, sample, { Cookie: '' })).status, 401);
  assert.equal((await send(voice, sample, { Origin: 'https://invalid.example' })).status, 403);
  assert.equal((await send(voice, 'text')).status, 415);
  assert.equal((await send(voice, new Blob(['RIFF'], { type: 'audio/wav' }))).status, 400);
  for (const [length, rate, status] of [[8000, 8000, 400], [4000, 16000, 400], [1440001, 16000, 413]]) {
    assert.equal((await send(voice, waveBlob(new Int16Array(length), rate))).status, status);
  }
  assert.equal(calls, 0);
  const pending = send(voice, sample);
  await started.promise;
  assert.equal((await send(voice, sample)).status, 429);
  await signIn();
  release.resolve();
  assert.equal((await pending).status, 401);
  assert.equal((await send(voice, sample)).status, 422);
  const failed = await send(voice, sample);
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /private backend/u);
  const files = await readdir(root);
  const ok = await send(voice, sample);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ok.json(), { text: 'Build a lighthouse.', language: 'en' });
  assert.deepEqual(await readdir(root), files);
  assert.equal(store.conversation(project).recent.length, 0);
  assert.equal(store.missions.list(project).length, 0);
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  for (const page of ['/studio/idea', path, path + '/canvas', path + '/team/npc-writer']) {
    const response = await send(page);
    assert.equal(response.status, 200, page);
    assert.match(response.headers.get('permissions-policy'), /microphone=\(self\), camera=\(\)/u);
    assert.match(await response.text(), /Speak a draft/u);
  }
  assert.doesNotMatch(await (await send('/')).text(), /voice-draft/u);
});

test('a configured local model transcribes a spoken brief through the private Studio endpoint', async t => {
  const source = process.env.GAMEBRAIN_TEST_WHISPER_AUDIO;
  if (!source) return t.skip('Set GAMEBRAIN_TEST_WHISPER_AUDIO and local model paths for live recognition.');
  const speech = localSpeechModel({ python: process.env.GAMEBRAIN_TEST_WHISPER_PYTHON, model: process.env.GAMEBRAIN_TEST_WHISPER_MODEL });
  assert.ok(speech);
  const { send } = await studio(t, speech.dictate);
  const { stdout } = await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG || 'ffmpeg', ['-v', 'error', '-nostdin',
    '-i', source, '-vn', '-t', '90', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 3_000_000 });
  const result = await send(voice, waveBlob(stdout, 16000));
  assert.equal(result.status, 200);
  const { text, language } = await result.json();
  assert.ok(language && text.trim());
  if (process.env.GAMEBRAIN_TEST_WHISPER_PHRASE) assert.ok(text.toLowerCase().includes(process.env.GAMEBRAIN_TEST_WHISPER_PHRASE.toLowerCase()));
});

test('phone speech remains editable until inserted and the creator still chooses whether to save or post', async t => {
  if (!process.env.GAMEBRAIN_TEST_CHROMIUM) return t.skip('Set GAMEBRAIN_TEST_CHROMIUM for a synthetic microphone.');
  let calls = 0;
  const { store, origin, cookie } = await studio(t, async pcm => {
    calls++;
    assert.ok(pcm.length >= 16000 && pcm.length <= 90 * 32000);
    assert.ok(pcm.some(sample => sample !== 0));
    if (calls === 1) throw new Error('retry');
    return recognized;
  });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true,
    // Linux headless shell also needs a simulated permission prompt for its synthetic microphone.
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [], posts = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (req.method() === 'POST') posts.push(req.url().slice(origin.length)); });
    page.on('console', msg => { if (/Content Security Policy/u.test(msg.text())) errors.push(msg.text()); });
    page.setDefaultTimeout(8000);
    await page.context().grantPermissions(['microphone'], { origin });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + '/studio/idea');
    const button = name => page.getByRole('button', { name, exact: true });
    const field = page.locator('[name=brief]');
    const transcript = page.getByLabel('Check the transcript');
    const record = async () => {
      await button('Speak a draft').click();
      await button('Record').click();
      await page.locator('.voice-draft[data-step=live]').waitFor();
      await page.waitForFunction(() => document.querySelector('[data-elapsed]').textContent === '0:01');
      await button('Stop').click();
      await button('Transcribe').waitFor();
    };
    await field.fill('Find the island.');
    await record();
    await button('Discard').click();
    assert.equal(await field.inputValue(), 'Find the island.');
    await record();
    assert.deepEqual(posts, []);
    await button('Transcribe').click();
    await page.getByText(/Could not transcribe/u).waitFor();
    await button('Transcribe').click();
    await transcript.waitFor();
    assert.equal(await transcript.inputValue(), 'Build a lighthouse.');
    assert.deepEqual(posts, [voice, voice]);
    assert.equal(await field.inputValue(), 'Find the island.');
    await transcript.fill('x'.repeat(1800));
    assert.ok(await button('Append to text').isDisabled());
    assert.ok(await button('Replace existing text').isEnabled());
    await transcript.fill('Light the beacon.');
    await button('Append to text').click();
    assert.equal(await field.inputValue(), 'Find the island. Light the beacon.');
    assert.deepEqual(posts, [voice, voice]);
    await button('Save idea only').click();
    await page.waitForURL('**/canvas');
    const project = page.url().split('/').at(-2);
    assert.equal(store.conversation(project).recent[0].body, 'Find the island. Light the beacon.');
    await field.fill('Old direction');
    await record();
    await button('Transcribe').click();
    await transcript.waitFor();
    await page.setViewportSize({ width: 320, height: 650 });
    assert.ok(await page.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
    await button('Replace existing text').click();
    assert.equal(await field.inputValue(), 'Build a lighthouse.');
    assert.equal(store.conversation(project).recent.length, 1);
    await button('Post to chat').click();
    await page.getByText('Posted to the project conversation.').waitFor();
    assert.equal(store.conversation(project).recent.length, 2);
    assert.equal(store.missions.list(project).length, 0);
    await page.goto(origin + '/studio');
    const count = store.projects().length;
    await record();
    await button('Transcribe').click();
    await transcript.waitFor();
    await button('Use text').click();
    assert.equal(await page.locator('#idea-brief').inputValue(), 'Build a lighthouse.');
    assert.equal(store.projects().length, count);
    await button('Explore this idea').click();
    await page.waitForURL('**/projects/*/idea');
    const idea = page.url().split('/').at(-2);
    assert.equal(store.studioIdea(idea).body, 'Build a lighthouse.');
    assert.equal(store.missions.scope(idea), undefined);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
