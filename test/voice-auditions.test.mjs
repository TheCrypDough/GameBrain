import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

import { createLocalWorker } from '../src/local-worker.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createVoiceRunner, voiceSpecialist } from '../src/voice-runner.mjs';
import { auditionLine, checkDirections, checks, deliverySettings, scriptHash, voiceAdvice } from '../src/voice-direction.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const model = process.env.GAMEBRAIN_TEST_VOICE_LM_STUDIO;
const espeak = process.env.GAMEBRAIN_TEST_ESPEAK;
const sample = { pace: 'measured', pitch: 'middle', spacing: 'light' };
const script = 'Three boats out. I count two lights.';
const intent = 'Keep the rescue crew calm until you are sure a boat is missing.';
const local = { id: 'en-us', name: 'English (US)', model: 'espeak-ng', provider: 'espeak' };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

test('the second reading changes one bounded setting and the lead has only measured evidence', () => {
  const targetMs = 3000;
  const first = voiceAdvice('voice-specialist', { targetMs });
  assert.throws(() => first.read(JSON.stringify({ ...sample, script: 'change it' })));
  const A = first.read(JSON.stringify(sample)).data.delivery;
  const second = voiceAdvice('dialogue-performance-director', { A, targetMs });
  assert.throws(() => second.read('{"change":"measured"}'));
  assert.throws(() => second.read('{"change":"--voices"}'));
  assert.throws(() => deliverySettings({ ...sample, pitch: '__proto__' }));
  assert.throws(() => checkDirections({ A, B: A }));
  assert.throws(() => checkDirections({ A, B: { ...sample, pace: 'urgent', spacing: 'separated' } }));
  assert.throws(() => auditionLine('hello [[phonemes]]'));
  for (const change of second.format.properties.change.enum) {
    const B = second.read(JSON.stringify({ change })).data.delivery;
    checkDirections({ A, B });
    assert.notDeepEqual(deliverySettings(A), deliverySettings(B));
    assert.throws(() => voiceAdvice('audio-performance-lead', { targetMs, A, B }));
    const lead = voiceAdvice('audio-performance-lead', { targetMs, A, B, lengths: { A: 3100, B: 2550 } });
    assert.throws(() => lead.read('{"pick":"B","check":"clarity","heard":true}'));
    assert.match(lead.read('{"pick":"B","check":"clarity"}').answer, /0\.45 s left/u);
    assert.match(lead.read('{"pick":"A","check":"emphasis"}').answer, /0\.10 s over/u);
  }
  const voice = createVoiceRunner({ espeak: 'espeak-ng', keyFile: join(tmpdir(), 'unused-test.key'),
    allowedVoices: JSON.stringify([{ id: 'FixtureVoice12345', name: 'Preview' }]) });
  const take = { ...local, delivery: sample, script };
  voice.validate(take);
  assert.throws(() => voice.validate({ ...take, scriptSource: {} }));
  assert.throws(() => voice.validate({ ...take, provider: 'elevenlabs', model: 'eleven_multilingual_v2', name: 'Preview', id: 'FixtureVoice12345' }));
});

test('character readings from local specialist handoffs to playback, decision and the next line',
  { timeout: model ? 640000 : 90000 }, async t => {
  if (model) assert.ok(espeak, 'Set GAMEBRAIN_TEST_ESPEAK for live voice missions.');
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-audition-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const packets = [];
  const live = model && createOpenBotTextBackend({ scratchRoot: join(root, 'text'),
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
    backend: createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN }) });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-audition',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      packets.push(JSON.parse(request.messages[1].content));
      assert.match(request.messages[0].content, /cannot hear the audio/u);
      if (live) return live.complete(request);
      const choice = request.format.required.includes('pace') ? sample
        : request.format.required.includes('change') ? { change: 'urgent' } : { pick: 'B', check: 'emphasis' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(choice) } };
    }
  } });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'media') });
  const voice = createVoiceRunner({ jobs: store.voiceJobs, scratchRoot: join(root, 'voice'), reviewMedia, espeak: espeak ?? 'espeak-ng' });
  if (!espeak) Object.assign(voice, {
    async options() { return [local]; },
    async draft({ script }) { return { ...local, script }; },
    ...createLocalWorker({ jobs: store.voiceJobs, async perform({ input: { voiceTake: take } }) {
      const { title, script, delivery } = take;
      const length = delivery.pace === 'urgent' ? 2600 : 3200;
      return { status: 'completed', answer: title + ' fixture recording', data: {
        title, voice: local, delivery, playbackMs: length, scriptSha256: scriptHash(script),
        peaks: Array(192).fill(23), audio: { sha256: digest(JSON.stringify(take)) }
      } };
    } })
  });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, voice });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, accessKey, libraryFiles, reviewMedia });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: cookie }
  });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, (await response.text()).slice(-600));
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal', media: 'film', creator: 'Studio', description: 'A rescue at sea.' });
  const base = '/studio/projects/' + project;
  const scope = mode => store.missions.saveScope(project, { mode, workspace: root,
    agentIds: [specialistConsultant.id, voiceSpecialist.id], actions: ['plan', 'render'] });
  const finish = async (path, draft = true) => {
    const details = () => store.missions.details(project, path.split('/').at(-1));
    if (draft) {
      assert.equal(await worker.tick(), false);
      await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    }
    for (let i = 0; i < 2 * details().tasks.length; i++) {
      assert.ok(await worker.tick(), JSON.stringify(details().tasks.map(task => task.answer)));
      await runner.stop();
      clock += 4000;
    }
    for (const task of details().tasks) assert.equal(task.run_state, 'completed', task.answer);
    return details();
  };
  const path = base + '/content/voice/auditions';
  const card = { id: 'keeper', name: 'Mina', greeting: script, fallback: 'Keep your radio on.',
    version: '0', persona: 'Private voice notes', canon: 'One secret about a boat' };
  store.npcCards.save(project, card);
  const ask = { character: 'Mina', intent, script, seconds: '3', requestId: randomUUID(), voice: 'espeak:en-us',
    cardId: card.id, cardVersion: '1', cardLine: 'greeting' };
  const cardQuery = '?cardId=keeper&cardVersion=1&cardLine=';
  const other = store.createProject({ title: 'Other', media: 'game', creator: 'Studio', description: 'Private game.' });
  const wrong = path.replace(project, other);
  assert.equal((await fetch(origin + path, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  for (const page of ['/team/voice-specialist', '/team/dialogue-performance-director', '/team/audio-performance-lead', '/content', '/content/voice']) {
    assert.ok((await (await send(base + page)).text()).includes(path), page);
  }
  assert.equal((await send(path, ask)).status, 409);
  ask.scopeId = scope('mission');
  const characters = await (await send(base + '/characters')).text();
  assert.ok(characters.includes('Audition greeting') && characters.includes('Audition fallback'));
  const brief = await (await send(path + cardQuery + 'greeting')).text();
  assert.ok(brief.includes(script) && brief.includes('Mina'));
  assert.ok(!brief.includes(card.persona) && !brief.includes(card.canon) && !brief.includes(card.fallback));
  assert.equal((await send(wrong + cardQuery + 'greeting')).status, 409);
  assert.equal((await send(path + cardQuery + 'canon')).status, 400);
  assert.equal((await send(path, { ...ask, script: 'Different words' })).status, 409);
  assert.equal((await send(path, { ...ask, voice: 'elevenlabs:PaidVoice123' })).status, 400);
  assert.equal((await send(path, { ...ask, seconds: 'Infinity' })).status, 400);
  const draft = await post(path, ask);
  assert.equal(await post(path, ask), draft);
  assert.equal((await send(path, { ...ask, seconds: '2' })).status, 409);
  const mid = draft.split('/').at(-1);
  const review = path + '/' + mid;
  const detail = store.missions.details(project, mid);
  assert.equal(detail.tasks.length, 5);
  assert.equal((await send(draft + '/tasks/' + detail.tasks[2].id + '/remove', {})).status, 409);
  assert.equal((await send(wrong + '/' + mid)).status, 404);
  assert.equal((await send(review + '/reuse', { ...ask, pick: 'A', takeId: 'fake' })).status, 409);
  assert.equal((await send(review + '/download', {})).status, 409);
  const finished = await finish(draft);
  if (model || espeak) t.diagnostic(finished.tasks.map(row => row.answer).join(' '));
  const { A, B, advice, takes } = store.missions.auditions.read(project, mid);
  checkDirections({ A, B, advice });
  assert.ok(checks[advice.check]);
  assert.notEqual(takes.A.sha256, takes.B.sha256);
  assert.equal(packets[0].comparison.line, script);
  assert.equal(packets[0].comparison.A, undefined);
  assert.deepEqual(packets.find(packet => packet.comparison.A).comparison.A, A);
  const lead = packets.at(-1);
  for (const privateNote of [card.persona, card.canon, card.fallback]) assert.ok(!JSON.stringify(packets).includes(privateNote));
  assert.deepEqual(lead.comparison.lengths, { A: takes.A.playbackMs, B: takes.B.playbackMs });
  assert.deepEqual(lead.specialistReports.map(row => row.report), finished.tasks.slice(0, 4).map(row => row.answer));
  assert.ok(!JSON.stringify(lead).includes(takes.A.id));
  const html = await (await send(review)).text();
  assert.ok(html.includes(script) && html.includes('Use take A') && html.includes('Use take B'));
  assert.ok((await (await send(draft)).text()).includes(review));
  assert.equal(store.projectDecisions.context(project).length, 0);
  const pick = advice.pick === 'A' ? 'B' : 'A';
  const take = takes[pick];
  const selection = { pick, takeId: take.id, reason: 'Let the last syllable linger.', decisionId: randomUUID() };
  assert.equal((await send(review + '/direction', { ...selection, pick: advice.pick })).status, 409);
  const decision = await post(review + '/direction', selection);
  assert.equal(await post(review + '/direction', selection), decision);
  const [saved] = store.projectDecisions.context(project);
  assert.equal(saved.rationale, selection.reason);
  assert.ok(saved.direction.includes('Take ' + pick));
  assert.ok(!JSON.stringify(saved).includes(script));
  assert.deepEqual(store.projectDecisions.context(other), []);
  const pending = await post(path, { ...ask, requestId: randomUUID(), cardLine: 'fallback', script: card.fallback });
  const stale = store.missions.details(project, pending.split('/').at(-1));
  store.npcCards.save(project, { ...card, version: '1', greeting: 'The rescue boat is here.' }, card.id);
  assert.equal((await send(pending + '/authorize', { mode: 'mission', reviewed: stale.reviewKey })).status, 409);
  assert.equal((await send(path + cardQuery + 'greeting')).status, 409);
  assert.equal(store.missions.auditions.read(project, mid).request.line, script);
  if (espeak) {
    const audio = base + '/content/voice/' + take.id;
    const bytes = Buffer.from(await (await send(audio + '/preview')).arrayBuffer());
    assert.equal(digest(bytes), take.sha256);
    assert.equal((await send(audio.replace(project, other) + '/preview')).status, 404);
    assert.match(await post(audio + '/library', {}), /\/studio\/library\/assets\//u);
    const response = await send(review + '/download', {});
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition'), /attachment/u);
    const standalone = await response.text();
    assert.ok(standalone.includes(script));
    for (const value of [project, mid, intent, takes.A.id, takes.B.id, selection.reason, '/studio/', 'Mina']) {
      assert.ok(!standalone.includes(value), 'Unexpected private material in comparison');
    }
    const recordings = [...standalone.matchAll(/data:audio\/mpeg;base64,([^"]+)"/gu)];
    assert.deepEqual(recordings.map(([, data]) => digest(Buffer.from(data, 'base64'))), [takes.A.sha256, takes.B.sha256]);
    if (chrome) {
      const file = join(root, 'comparison.html');
      await writeFile(file, standalone);
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + review);
      await page.getByRole('button', { name: 'Play A' }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('audio').currentTime > 0);
      await page.getByRole('button', { name: 'Play B' }).click();
      await page.waitForFunction(() => document.querySelector('[data-take=B] audio').currentTime > 0);
      assert.ok(await page.locator('audio').first().evaluate(element => element.paused));
      await page.getByRole('button', { name: 'Pause B' }).click();
      await page.getByText('Use take B', { exact: true }).click();
      await page.getByLabel('Next line with B').fill('Hold the lantern.');
      await page.getByRole('button', { name: 'Restart A' }).click();
      assert.equal(await page.getByLabel('Next line with B').inputValue(), 'Hold the lantern.');
      await page.setViewportSize({ width: 320, height: 740 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const network = [];
      page.on('request', request => { if (/^https?:/u.test(request.url())) network.push(request.url()); });
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(file).href);
      await page.getByRole('button', { name: 'Play B' }).click();
      await page.waitForFunction(() => document.querySelector('[data-take=B] audio').currentTime > 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(network, []);
      assert.deepEqual(errors, []);
    }
  }
  const next = { ...selection, script: 'Leave the lamp on.', requestId: randomUUID(), scopeId: ask.scopeId, voice: 'elevenlabs:Ignored' };
  const prepared = await post(review + '/reuse', next);
  assert.equal(await post(review + '/reuse', next), prepared);
  assert.equal((await send(review + '/reuse', { ...next, script: 'Changed my mind.' })).status, 409);
  const auto = scope('yolo');
  const earlier = store.missions.details(project, prepared.split('/').at(-1));
  assert.equal((await send(prepared + '/authorize', { reviewed: earlier.reviewKey, mode: 'mission' })).status, 409);
  assert.equal((await send(review + '/reuse', next)).status, 409);
  const again = await post(review + '/reuse', { ...next, requestId: randomUUID(), scopeId: auto });
  const followup = await finish(again, false);
  const kept = store.content.voiceTake(project, followup.tasks[0].delivery_id);
  assert.deepEqual(kept.delivery, pick === 'A' ? A : B);
  assert.equal(kept.scriptSha256, scriptHash(next.script));
  assert.deepEqual(kept.voice, local);
  assert.equal(store.missions.auditions.recent(project).length, 2);
  if (!espeak) {
    const independent = { character: 'Lena', intent: 'Let a ship pass.', script: '<b>Wait</b>', seconds: '4',
      requestId: randomUUID(), scopeId: auto, voice: 'espeak:en-us' };
    const run = await post(path, independent);
    const ready = await finish(run, false);
    const response = await (await send(path + '/' + ready.id)).text();
    assert.ok(response.includes('&lt;b&gt;Wait&lt;/b&gt;') && !response.includes(independent.script));
  }
});
