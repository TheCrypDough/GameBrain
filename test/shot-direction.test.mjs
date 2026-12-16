import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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
import { blenderSpecialist } from '../src/blender-runner.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createHiggsfieldRunner, higgsfieldSpecialist } from '../src/higgsfield-runner.mjs';
import { directionStep, shotAdvice, shotCrew, shotPrompt, watchFrame } from '../src/shot-direction.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const model = process.env.GAMEBRAIN_TEST_SHOT_LM_STUDIO;
const actions = [
  { opening: 'Three boats ride a rough sea.', ending: 'One mast stays dark between two lights.' },
  { check: 'reveal' },
  { action: 'The red boat clears the post.' },
  { version: 'team', rule: 'reveal' },
  { mark: 'ending', check: 'end' }
];

test('roles cannot impersonate the next handoff, request credits or set the timing', () => {
  for (const [index, result] of actions.entries()) {
    assert.deepEqual(directionStep(index, result), result);
    assert.throws(() => directionStep(index, { ...result, credits: true }));
    assert.throws(() => directionStep(index, { ...result, duration: '5' }));
    assert.throws(() => directionStep(index, actions[(index + 1) % actions.length]));
  }
  assert.throws(() => directionStep(0, { ...actions[0], opening: 'A'.repeat(221) }));
  assert.throws(() => directionStep(0, { ...actions[0], ending: 'line\0two' }));
  assert.throws(() => directionStep(1, { check: 'constructor' }));
  assert.throws(() => directionStep(2, { ...actions[2], continuity: 'Both lamps must stay visible throughout.' }));
  assert.throws(() => directionStep(3, { version: 'team', rule: 'Never hide a lamp.' }));
  assert.throws(() => shotAdvice('cinematics-editorial-lead', { director: actions[0] }));
  assert.throws(() => shotAdvice('video-prompt-specialist', { director: actions[0] }));
  assert.throws(() => shotAdvice('marketing-lead', {}));
  const plan = { active: 72, before: 24 };
  assert.deepEqual(['opening','middle','ending'].map(point => watchFrame(plan, point)), [24,59,95]);
  const request = { brief: 'A post briefly hides a lamp.', plan: { ...plan, duration: 4, ratio: '16:9', rate: 24, camera: {} } };
  const editor = [...actions.slice(0, 3), { version: 'brief', rule: 'reveal' }];
  const corrected = shotPrompt(request, editor);
  assert.ok(corrected.includes(request.brief) && corrected.includes('briefly hide'));
  assert.ok(!corrected.includes(actions[0].ending) && !corrected.includes(actions[2].action));
});

test('private Blender rehearsal, ordered specialist handoffs and a separate reviewed text-only generation',
  { timeout: model ? 640000 : 90000 }, async t => {
  const run = promisify(execFile);
  const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
  const encoders = await run(executable, ['-encoders']).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!encoders?.stdout.includes('libx264')) {
    assert.notEqual(process.env.GAMEBRAIN_TEST_FFMPEG, '1', 'Install FFmpeg with libx264.');
    return t.skip('Install FFmpeg with libx264.');
  }
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-shot-study-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const packets = [];
  const live = model && createOpenBotTextBackend({ scratchRoot: join(root, 'text'),
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
    backend: createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN }) });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-shot',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      packets.push(JSON.parse(request.messages[1].content));
      assert.match(request.messages[0].content, /cannot see or hear/u);
      if (live) return live.complete(request);
      const fields = request.format.required;
      const index = fields.includes('opening') ? 0 : fields.includes('action') ? 2 : fields.includes('version') ? 3 : fields.includes('mark') ? 4 : 1;
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(actions[index]) } };
    }
  } });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'media') });
  const scratchRoot = join(root, 'scratch');
  const movie = join(root, 'test.mp4');
  const keyFile = join(root, 'fixture.key');
  const requests = [];
  let clock = Date.now();
  const now = () => clock;
  const apiId = randomUUID();
  const remote = 'https://cdn.higgsfield.ai/film.mp4';
  const blender = { ready: async () => true, ...createLocalWorker({
    jobs: store.blenderJobs, async perform({ input: { blenderShot: shot } }) {
      const { startFrame, endFrame, title, format } = shot;
      const movement = Array.from({ length: 96 }, (_, i) => [i < 24 ? 0 : (i - 24) / 10, 0, 0, 0]);
      return { status: 'completed', answer: 'Rendered camera test.', data: {
        title, format, width: 320, height: 180, durationSeconds: 4, preview: await reviewMedia.retainRender(movie),
        blender: { startFrame, endFrame, frames: 96, movement, fps: 24, lenses: Array(96).fill(42),
          cuts: [{ frame: 10, camera: 'First' }, { frame: 34, camera: 'Private camera' }] }
      } };
    }
  }) };
  const ffmpeg = createFilmRunner({ jobs: store.ffmpegJobs, executable, scratchRoot, libraryFiles, reviewMedia });
  const higgsfield = createHiggsfieldRunner({ jobs: store.higgsfieldJobs, scratchRoot, reviewMedia, keyFile, clock: now,
    ffmpeg: executable, async request(url, options) {
      requests.push({ url, options });
      if (options.method === 'POST') return Response.json({ request_id: apiId, status: 'queued' });
      if (url === remote) return new Response(await readFile(movie));
      return Response.json({ request_id: apiId, status: 'completed', video: { url: remote } });
    }
  });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, blender, ffmpeg, higgsfield });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, accessKey, libraryFiles, reviewMedia });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: now });
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await writeFile(keyFile, 'fixture-higgsfield-id:fixture-secret', { mode: 0o600 });
  await run(executable, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=24:d=4',
    '-c:v', 'libx264', '-threads', '1', '-movflags', '+faststart', movie]);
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
  const project = store.createProject({ title: 'Private project', media: 'film', creator: 'Studio', description: 'A rescue at sea.' });
  const base = '/studio/projects/' + project;
  const scope = mode => store.missions.saveScope(project, { mode, workspace: root,
    agentIds: [specialistConsultant.id, blenderSpecialist.id, ffmpegSpecialist.id, higgsfieldSpecialist.id], actions: ['plan', 'render'] });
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
  const other = store.createProject({ title: 'Other', media: 'game', creator: 'Studio', description: 'Private game.' });
  const asset = store.library.save(null, { title: 'Private scene', label: 'First' }, {
    id: randomUUID(), filename: 'private-scene.blend', kind: 'model', preview: null, size: 1, sha256: 'a'.repeat(64)
  });
  store.library.pin(project, asset.assetId, asset.versionId);
  const { missions, content } = store;
  const scopeId = scope('mission');
  const shot = content.blenderShot(project, { versionId: asset.versionId, startFrame: '10', endFrame: '105',
    title: 'Private original', format: 'landscape' });
  await finish(base + '/missions/' + missions.draftBlenderShot(project, shot));
  const [source] = content.blenderRenders(project);
  const path = base + '/content/renders/' + source.id + '/direction';
  const ask = { brief: 'Three boats, only two lights. A post hides a red boat at the start.',
    blocking: 'End on the gap between the lamps.', extension: 'head', duration: '4',
    opening: 'Two lamps glow on either side of a black post.', ending: 'A dark mast now stands between the same lights.',
    scopeId, requestId: randomUUID(), sha256: source.preview.sha256, first: '34' };
  assert.ok((await (await send(base + '/content/shots')).text()).includes(path));
  assert.ok((await (await send(base + '/team/continuity-editor')).text()).includes('Direct a Blender shot'));
  assert.equal((await send(path, { ...ask, opening: 'X' })).status, 400);
  assert.match(await (await send(path)).text(), /Stage a single move/u);
  assert.equal((await fetch(origin + path, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(path.replace(project, other), ask)).status, 404);
  for (const changed of [{ first: '35' }, { scopeId: randomUUID() }, { sha256: 'a'.repeat(64) }]) {
    assert.equal((await send(path, { ...ask, ...changed })).status, 409);
  }
  const draft = await post(path, ask);
  assert.equal(await post(path, ask), draft);
  assert.equal((await send(path, { ...ask, brief: 'Something else' })).status, 409);
  assert.equal((await send(path, { ...ask, ending: 'All lights go out.' })).status, 409);
  const id = draft.split('/').at(-1);
  const review = path + '/' + id;
  const before = missions.details(project, id);
  assert.deepEqual(before.tasks.slice(1).map(t => t.specialist), shotCrew.map(row => row[0]));
  assert.equal((await send(draft + '/tasks/' + before.tasks[2].id + '/remove', {})).status, 409);
  assert.equal((await send(review + '/preview')).status, 404);
  assert.equal((await send(review + '/pin', {})).status, 409);
  assert.equal((await send(review + '/higgsfield', {})).status, 409);
  const finished = await finish(draft);
  if (model) t.diagnostic(finished.tasks.map(row => row.answer).join(' '));
  const study = missions.shotDirections.read(project, source.id, id);
  assert.ok(study.prompt.includes('Keep a 42 mm lens') && study.prompt.includes(ask.blocking));
  assert.equal(study.request.plan.before, 24);
  assert.equal(study.reports.length, 5);
  assert.equal(study.parts.length, 5);
  assert.deepEqual(study.parts[0], { opening: ask.opening, ending: ask.ending });
  assert.ok(study.prompt.includes(ask.opening) && study.prompt.includes(ask.ending));
  assert.equal(packets[0].comparison.director, undefined);
  assert.deepEqual(packets.at(-1).comparison.director, study.parts[0]);
  assert.deepEqual(packets.at(-1).comparison.writer, study.parts[2]);
  assert.ok(packets.at(-1).comparison.framingTest);
  assert.equal(packets.at(-1).comparison.editorialChoice, study.reports[3].answer);
  assert.doesNotMatch(JSON.stringify(packets), /Private|private-scene|fixture-secret|\.blend\b/u);
  assert.equal(requests.length, 0);
  const response = await send(review + '/preview');
  assert.equal(response.status, 200);
  assert.equal((await response.arrayBuffer()).byteLength, study.preview.size);
  assert.equal((await send(review.replace(project, other) + '/preview')).status, 404);
  assert.equal((await fetch(origin + review + '/preview', { redirect: 'manual' })).status, 401);
  assert.ok((await (await send(draft)).text()).includes(review));
  const html = await (await send(review)).text();
  assert.match(html, /Shot prompt[\s\S]*Draft request for approval/u);
  assert.equal(content.blenderRenders(project).length, 1);
  assert.equal((await send(review + '/pin', { fingerprint: 'a'.repeat(64) })).status, 409);
  assert.equal((await send(review.replace(project, other) + '/pin', { fingerprint: study.preview.sha256 })).status, 404);
  const pin = await post(review + '/pin', { fingerprint: study.preview.sha256 });
  assert.equal(await post(review + '/pin', { fingerprint: study.preview.sha256 }), pin);
  const versionId = pin.split('#version-')[1];
  const cut = await post(base + '/content/cuts', { title: 'Picture with new timing', format: 'landscape' });
  await post(cut + '/clips', { versionId, start: '0', end: '4' });
  assert.equal(content.details(project, cut.split('/').at(-1)).sourceFrameRate, 24);
  assert.equal(requests.length, 0);
  const paid = review + '/higgsfield';
  const submit = { prompt: 'My final direction only.', title: 'Private comparison', resolution: '720p', existingId: randomUUID(),
    audio: 'yes', duration: '9', ratio: '1:1', requestId: randomUUID(), scopeId, fingerprint: study.preview.sha256 };
  assert.equal((await send(paid, { ...submit, fingerprint: 'a'.repeat(64) })).status, 409);
  submit.scopeId = scope('yolo');
  assert.equal((await send(paid, { ...submit, scopeId })).status, 409);
  const generate = await post(paid, submit);
  assert.equal(await post(paid, submit), generate);
  assert.equal((await send(paid, { ...submit, prompt: 'A duplicate edit' })).status, 409);
  const details = () => missions.details(project, generate.split('/').at(-1));
  assert.equal(details().state, 'draft');
  assert.equal(await worker.tick(), false);
  const approve = { mode: 'yolo', reviewed: details().reviewKey };
  assert.equal((await send(generate + '/authorize', approve)).status, 409);
  assert.equal(requests.length, 0);
  await post(generate + '/authorize', { ...approve, providerCredits: 'higgsfield' });
  for (let i = 0; i < 5 && !details().complete; i++) {
    assert.ok(await worker.tick(), details().tasks[0].answer);
    await runner.stop();
    clock += 11000;
  }
  assert.equal(details().complete, true, details().tasks[0].answer);
  assert.equal(requests.length, 3);
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    prompt: submit.prompt, duration: 4, aspect_ratio: '16:9', resolution: '720p',
    generate_audio: false, output_format: 'mp4', draft: false
  });
  const [linked] = missions.shotDirections.returns(project, id);
  assert.ok(linked.jobId);
  const compare = review + '?take=' + linked.jobId;
  assert.match(await (await send(compare)).text(), /Returned shot/u);
  assert.equal((await send(review + '?take=' + source.id)).status, 404);
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    await page.goto(origin + path);
    await page.locator('select[name=first]').selectOption('34');
    assert.match(await page.locator('[data-direction]').innerText(), /right/u);
    await page.goto(origin + compare);
    const prompt = page.getByLabel('Editable direction');
    await prompt.fill('Team take with my edits.');
    await page.getByRole('button', { name: 'My brief + timing' }).click();
    assert.ok((await prompt.inputValue()).includes(ask.brief));
    assert.ok((await prompt.inputValue()).includes(ask.opening));
    await prompt.fill('My shorter wording.');
    await page.getByRole('button', { name: 'Team draft' }).click();
    assert.equal(await prompt.inputValue(), 'Team take with my edits.');
    await page.getByRole('button', { name: 'My brief + timing' }).click();
    assert.equal(await prompt.inputValue(), 'My shorter wording.');
    await page.getByRole('button', { name: 'End of the action' }).click();
    assert.equal(await page.locator('[data-clock]').innerText(), 'Frame 96');
    await page.getByRole('button', { name: 'Opening frame' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.shot-player video')]
      .every(video => video.muted && video.paused && !video.seeking && Math.abs(video.currentTime - 1) < .02));
    await page.getByRole('button', { name: 'Play both' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.shot-player video')]
      .every(video => !video.paused && video.currentTime > 1.1));
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const times = await page.locator('.shot-player video').evaluateAll(videos => videos.map(v => v.currentTime));
    assert.ok(Math.abs(times[0] - times[1]) <= 1 / 24);
    for (const width of [375, 320, 1366]) {
      await page.setViewportSize({ width, height: 812 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(errors, []);
  }
});
