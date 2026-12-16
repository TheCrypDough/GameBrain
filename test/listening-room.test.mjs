import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { listeningAdvice, listeningCrew } from '../src/sound-review.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const model = process.env.GAMEBRAIN_TEST_LISTENING_LM_STUDIO;
const run = promisify(execFile);
const ffmpeg = (args, options) => run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
  ['-nostdin', '-v', 'error', ...args], { timeout: 20000, windowsHide: true, ...options });

test('text-only reviewers suggest a test and the lead must follow one real handoff', () => {
  const sound = listeningAdvice('sound-effects-designer');
  const editor = listeningAdvice('editor');
  for (const invalid of ['null', '{}', '{"firstTake":"A","listeningTest":0}',
    '{"firstTake":"C","listeningTest":1}', '{"firstTake":"A","listeningTest":1,"claim":"I heard it"}']) {
    assert.throws(() => sound.read(invalid));
  }
  const reports = [sound, editor].map((advice, i) => ({ specialist: listeningCrew[i][0],
    report: advice.read('{"firstTake":"B","listeningTest":1}').answer }));
  assert.match(reports[0].report, /Close your eyes/u);
  assert.match(reports[1].report, /mute/u);
  const lead = () => listeningAdvice('cinematics-editorial-lead', reports);
  assert.throws(() => lead().read('{"listeningTest":3}'));
  assert.throws(() => lead().read('{"listeningTest":1,"firstTake":"B"}'));
  assert.equal(lead().read('{"listeningTest":2}').data.listeningTest.follow, 1);
  assert.ok(lead().read('{"listeningTest":1}').answer.endsWith(reports[0].report));
  reports.reverse();
  assert.throws(lead);
  reports.pop();
  assert.throws(lead);
});

test('compare one cue, consult Sound and Editing, adopt or restore a timing without losing later edits',
  { skip: process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: model ? 600000 : 110000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-listening-'));
  const sourceDirectory = join(root, 'sources');
  const scratchRoot = join(root, 'worker');
  const storageDirectory = join(root, 'media');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library'), sourceDirectory });
  const reviewMedia = createReviewMedia({ storageDirectory });
  const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia });
  const packets = [];
  const live = model && createOpenBotTextBackend({ scratchRoot: join(root, 'text'),
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
    backend: createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN }) });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-listening',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      packets.push(JSON.parse(request.messages[1].content));
      assert.match(request.messages[0].content, /No picture or audio/u);
      if (live) return live.complete(request);
      const choice = request.format.required.includes('firstTake') ? { listeningTest: 1, firstTake: 'B' } : { listeningTest: 2 };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(choice) } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg: film, localText });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles });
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
  await mkdir(sourceDirectory);
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=3',
    '-c:v', 'libx264', join(sourceDirectory, 'private-platform.mp4')]);
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=640:sample_rate=48000:duration=1', join(sourceDirectory, 'private-bell.wav')]);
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
  const project = store.createProject({ title: 'Last Train', media: 'film', creator: 'Studio', description: 'A station at closing time.' });
  const base = '/studio/projects/' + project;
  const scope = mode => store.missions.saveScope(project, { mode, workspace: root,
    agentIds: [specialistConsultant.id, ffmpegSpecialist.id], actions: ['plan', 'render'] });
  const scopeId = scope('mission');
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
  const pin = async (title, file) => {
    const [asset, version] = (await post('/studio/library/assets', { title, label: 'Source', file })).split('#version-');
    await post(asset + '/versions/' + version + '/pin', { projectId: project });
    return version;
  };
  const cut = await post(base + '/content/cuts', { title: 'Private rehearsal', format: 'landscape' });
  const cutId = cut.split('/').at(-1);
  const listen = cut + '/listen';
  await post(cut + '/clips', { versionId: await pin('Platform', 'private-platform.mp4'), start: '0', end: '3' });
  const bell = await pin('Departure bell', 'private-bell.wav');
  await post(cut + '/audio-cues', { kind: 'effect', versionId: bell, at: '0.25', start: '0', end: '0.5',
    fadeIn: '0', fadeOut: '0.04', level: '72' });
  const track = { label: 'Station captions', language: 'en', cues: '00:00.100 --> 00:01.400\nPrivate direction' };
  await post(cut + '/captions', track);
  await finish(await post(cut + '/render', { frameRate: '24' }));
  const [a] = store.content.renders(project, cutId);
  const [cue] = a.audioCues;
  assert.match(a.pictureSha256, /^[\da-f]{64}$/u);
  assert.match(await (await send(cut)).text(), /Try a different cue time/u);
  const trial = { intent: 'render', scopeId, requestId: randomUUID(), renderId: a.id, sha256: a.preview.sha256,
    cue: cue.id, start: '1' };
  for (const [values, status] of [[{ start: '0.25' }, 400], [{ start: '2.975' }, 400], [{ cue: randomUUID() }, 409],
    [{ scopeId: randomUUID() }, 409], [{ sha256: '0'.repeat(64) }, 409]]) {
    assert.equal((await send(listen, { ...trial, ...values })).status, status);
  }
  const draft = await post(listen, trial);
  assert.equal(await post(listen, trial), draft);
  assert.equal((await send(listen, { ...trial, start: '1.4' })).status, 409);
  await finish(draft);
  const [b] = store.content.cueTrials(project, cutId);
  assert.equal(a.pictureSha256, b.pictureSha256);
  assert.equal(a.frameCount, 72);
  assert.equal(b.frameCount, 72);
  assert.deepEqual(b.audioCues, [{ ...cue, at_ms: 1000 }]);
  assert.notEqual(b.preview.sha256, a.preview.sha256);
  // Confirm the actual decoded tone and all frames, independent of the recipe.
  const inspect = async ({ preview }) => {
    const input = ['-i', join(storageDirectory, preview.id)];
    const frames = await ffmpeg([...input, '-an', '-f', 'hash', '-hash', 'sha256', '-']);
    const pcm = await ffmpeg([...input, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { encoding: 'buffer' });
    const samples = new Int16Array(pcm.stdout.buffer, pcm.stdout.byteOffset, pcm.stdout.length / 2);
    return { picture: frames.stdout, onset: samples.findIndex(value => Math.abs(value) > 300) };
  };
  const first = await inspect(a);
  const second = await inspect(b);
  assert.equal(first.picture, second.picture);
  assert.ok(Math.abs(first.onset - 12000) < 15);
  assert.ok(Math.abs(second.onset - 48000) < 15);
  const room = listen + '?render=' + b.id;
  const trialPage = await send(draft);
  const trialHtml = await trialPage.text();
  assert.equal(trialPage.status, 200, trialHtml.slice(-550));
  assert.ok(trialHtml.includes(room), JSON.stringify([room, trialHtml.match(/.{0,60}listen.{0,120}/giu)]));
  assert.equal((await send(draft + '/screening', { renderId: b.id, sha256: b.preview.sha256, label: 'Early' })).status, 409);
  assert.ok((await (await send(cut)).text()).includes(room));
  assert.deepEqual(store.content.renders(project), [a]);
  assert.equal(store.content.recentGameCuts(project)[0].id, a.id);
  assert.throws(() => store.content.render(project, b.id));
  assert.throws(() => store.content.cutRender(project, cutId, b.id));
  assert.equal((await send(room.replace(project, randomUUID()))).status, 404);
  const now = () => store.content.listeningPair(project, cutId, b.id).active;
  assert.equal(now(), 'A');

  const pair = { candidateId: b.id, sha256: b.preview.sha256 };
  const ask = { ...pair, intent: 'review', scopeId, requestId: randomUUID(), take: 'B', favorite: 'A',
    position: '625', observation: 'I looked up too soon. <My mark> felt more like a warning.' };
  assert.equal((await send(listen, { ...ask, position: '3000' })).status, 409);
  assert.equal((await send(listen, { ...ask, sha256: a.preview.sha256 })).status, 409);
  const review = await post(listen, ask);
  assert.equal(await post(listen, ask), review);
  assert.equal((await send(listen, { ...ask, take: 'A' })).status, 409);
  const mission = await finish(review);
  assert.equal(packets.length, 3);
  for (const packet of packets) {
    assert.deepEqual(packet.comparison.startsAtMs, { A: 250, B: 1000 });
    assert.equal(packet.comparison.markMs, 625);
    assert.equal(packet.comparison.observation, ask.observation);
    assert.doesNotMatch(JSON.stringify(packet), /Private direction|private-bell|private-platform|studio\.sqlite|data:video/u);
  }
  const [sound, editor, lead] = mission.tasks;
  assert.equal(packets[1].priorHandoff, sound.answer);
  assert.deepEqual(packets[2].specialistReports, [sound, editor].map(t => ({ specialist: t.specialist, report: t.answer })));
  const discussion = store.missions.listeningDiscussion(project, cutId, b.id);
  assert.equal(discussion.id, mission.id);
  assert.ok(lead.answer.endsWith(discussion.selected.text));
  if (model) t.diagnostic([sound.answer, editor.answer, lead.answer].join(' '));
  const html = await (await send(room)).text();
  assert.match(html, /&lt;My mark&gt;/u);
  assert.match(html, /Try the lead’s check/u);
  assert.equal((html.match(/<track /gu) ?? []).length, 2);
  assert.equal(now(), 'A');
  const download = await send(room + '&offline=1');
  assert.match(download.headers.get('content-disposition'), /attachment/u);
  const offline = await download.text();
  assert.equal((offline.match(/data:video\/mp4;base64,/gu) ?? []).length, 2);
  assert.doesNotMatch(offline, /Private direction|Private rehearsal|My mark|Departure bell|private-bell|Start with B|\/studio\/projects\//u);
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin + room);
    await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.readyState >= 1));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
    await page.waitForFunction(() => document.querySelector('[name=position]').value === '625');
    assert.equal(await page.locator('video:visible').getAttribute('aria-label'), 'Take B');
    assert.equal(await page.locator('video:visible').evaluate(v => v.paused), true);
    await page.locator('[data-check]').click();
    assert.equal(await page.locator('video:visible').getAttribute('aria-label'), 'Take ' + discussion.selected.check.take);
    if (!model) assert.equal(await page.locator('video:visible').evaluate(v => v.muted), true);
    await page.locator('video:visible').evaluate(v => { v.pause(); v.currentTime = 0.875; });
    await page.locator('[data-switch]').click();
    await page.waitForFunction(() => document.querySelector('[name=position]').value === '875');
    assert.equal(await page.locator('.listen-note [name=take]').inputValue(), discussion.selected.check.take === 'B' ? 'A' : 'B');
    await page.locator('[data-resume]').click();
    await page.waitForFunction(() => document.querySelector('[name=position]').value === '625');
    await page.setViewportSize({ width: 320, height: 812 });
    await page.evaluate(() => {
      document.documentElement.dir = 'rtl';
      document.documentElement.style.fontSize = '200%';
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    assert.deepEqual(errors, []);
  }
  const apply = { ...pair, intent: 'apply', active: 'A', take: 'B' };
  assert.equal((await send(listen, { ...apply, active: 'B' })).status, 409);
  assert.equal(await post(listen, apply), room);
  assert.equal(now(), 'B');
  assert.equal(await post(listen, apply), room);
  assert.equal(await post(listen, { ...apply, active: 'B', take: 'A' }), room);
  assert.equal(now(), 'A');
  const auto = scope('yolo');
  assert.equal((await send(listen, { ...ask, requestId: randomUUID() })).status, 409);
  assert.equal((await send(listen, { ...trial, requestId: randomUUID() })).status, 409);
  const testAgain = await post(listen, { ...trial, requestId: randomUUID(), scopeId: auto, start: '1.25' });
  await finish(testAgain, false);
  const [again] = store.content.cueTrials(project, cutId);
  assert.equal(again.cueTrial.to, 1250);
  assert.equal(now(), 'A');
  const newReview = await post(listen, { ...ask, requestId: randomUUID(), scopeId: auto,
    candidateId: again.id, sha256: again.preview.sha256, favorite: 'undecided' });
  await finish(newReview, false);
  assert.equal((await send(room + '&discussion=' + newReview.split('/').at(-1))).status, 409);
  assert.equal(now(), 'A');
  const originalB = await readFile(join(storageDirectory, b.preview.id));
  await writeFile(join(storageDirectory, b.preview.id), Buffer.alloc(originalB.length));
  assert.equal((await send(room + '&offline=1')).status, 409);
  assert.equal((await send(listen, apply)).status, 409);
  assert.equal(now(), 'A');
  await writeFile(join(storageDirectory, b.preview.id), originalB);
  const freshScope = scope('mission');
  await post(listen, apply);
  assert.match(await (await send(cut)).text(), /This movie predates your timing change/u);
  await finish(await post(cut + '/render', { frameRate: '24' }));
  const [finished] = store.content.renders(project, cutId);
  assert.deepEqual(finished.audioCues, b.audioCues);
  assert.equal(finished.pictureSha256, b.pictureSha256);
  assert.equal(finished.cueTrial, undefined);
  assert.doesNotMatch(await (await send(cut)).text(), /This movie predates your timing change/u);
  await post(listen, { ...apply, active: 'B', take: 'A' });
  assert.match(await (await send(cut)).text(), /This movie predates your timing change/u);
  await post(cut + '/captions', { ...track, cues: '00:00.200 --> 00:01.600\nKeep this new edit.' });
  assert.equal(now(), null);
  assert.equal((await send(listen, apply)).status, 409);
  assert.equal((await send(listen, { ...trial, scopeId: freshScope, requestId: randomUUID() })).status, 409);
  assert.match(await (await send(room)).text(), /timeline has other edits/u);
});
