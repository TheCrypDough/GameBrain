import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
import { pathToFileURL } from 'node:url';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createFilmAssemblyRunner, filmAssemblySpecialist } from '../src/playable-film.mjs';
import { radioAdvice, radioCrew, radioPacket, radioProposal, radioStep } from '../src/radio-film/crew.mjs';
import { hash, radioPlaytest, radioScene, radioStory } from '../src/radio-film/scene.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const model = process.env.GAMEBRAIN_TEST_RADIO_LM_STUDIO;
const run = promisify(execFile);
const ffmpeg = args => run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
  ['-nostdin', '-v', 'error', ...args], { timeout: 20000, windowsHide: true });

const brief = { answer: 'Red · middle', route: 1, question: 'Which trawler has lost its mast light?',
  clue: 'The teal boat to the left and the gold boat to the right have lights. The red boat is between them.' };
const responses = [
  { question: 'A different question?', alternateA: 'Teal · left', alternateB: 'Gold · right' },
  { hintA: 'compare', hintB: 'different', call: 'urgent', ending: 'The anchor chain is secure. We’re home.' },
  { check: 'color', suggestion: 'Make the positions clear.' },
  { first: 'question', reason: 'The text must explain the missing light.' }
];

test('a radio crew keeps the creator’s words and the correct channel through all four handoffs', () => {
  for (const route of [0, 1, 2]) {
    const request = { ...brief, route };
    const parts = responses.map((response, i) => radioStep(i, response, request));
    const { story, test } = radioProposal(request, parts);
    assert.equal(story.question, brief.question);
    assert.equal(story.routes[route].label, brief.answer);
    assert.match(story.routes[route].reply, /three pulses/u);
    assert.equal(new Set(story.routes.map(option => option.reply)).size, 3);
    assert.match(test, /Read the clue/u);
    const plan = radioPlaytest(story, 'phone');
    assert.equal(plan.steps.length, 16);
    assert.match(JSON.stringify(radioPlaytest(story, 'desktop', .25).steps), /#read/u);
    assert.ok(!JSON.stringify(plan).includes(brief.answer));
    const packet = radioPacket(request, parts);
    assert.equal(packet.options[route].correct, true);
    assert.equal(packet.replies['reply' + route], story.routes[route].reply);
  }
  const packet = radioPacket(brief, []);
  assert.throws(() => radioAdvice('dialogue-specialist', packet), /earlier/u);
  assert.throws(() => radioAdvice('game-systems-lead', packet), /earlier/u);
  const design = radioAdvice('gameplay-designer', packet);
  assert.throws(() => design.read(JSON.stringify({ ...responses[0], route: 2 })));
  assert.throws(() => design.read(JSON.stringify({ ...responses[0], alternateA: 'rＥＤ  · middle' })), /different labels/u);
  assert.throws(() => radioStep(1, { ...responses[1], call: 'launch' }, brief));
  assert.throws(() => radioStep(2, { ...responses[2], suggestion: 'left\nright' }, brief));
  assert.throws(() => radioStep(3, { ...responses[3], reason: 'x'.repeat(181) }, brief));
  assert.throws(() => radioScene({ preview: { type: 'video/mp4', size: 64 * 1024 * 1024 + 1, sha256: '0'.repeat(64) },
    durationSeconds: 3 }), /64 MiB/u);
  assert.throws(() => radioStory({ question: 'Go?', clue: 'See', route: '__proto__' }), /channel/u);
  const open = { answer: 'Bo', route: 2, clue: 'Bo taps twice.' };
  assert.equal(radioStep(0, responses[0], open).question, responses[0].question);
});

test('a private cut becomes a crew draft, an editable game and a replayable single file with the right playtest',
  { skip: process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: model ? 600000 : 110000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-radio-test-'));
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
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-radio',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      packets.push(JSON.parse(request.messages[1].content));
      assert.match(request.messages[0].content, /cannot watch or hear/u);
      if (live) return live.complete(request);
      const choice = responses.find(value => request.format.required.every(key => Object.hasOwn(value, key)));
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(choice) } };
    }
  } });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const filmAssembly = createFilmAssemblyRunner({ jobs: store.filmAssemblyJobs, webBuilds, reviewMedia });
  const browserQa = chrome && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles,
    getRevision: store.revisionWebBuild, executable: chrome });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    ffmpeg: film, localText, filmAssembly, browserQa });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles, webBuilds, workbenchFiles });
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
  const project = store.createProject({ title: 'Secret studio title', media: 'film', creator: 'Studio', description: 'A station at closing time.' });
  const base = '/studio/projects/' + project;
  const scope = mode => store.missions.saveScope(project, { mode, workspace: root,
    agentIds: [specialistConsultant.id, ffmpegSpecialist.id, filmAssemblySpecialist.id, browserQaSpecialist.id],
    actions: ['plan', 'render', 'build', 'test'] });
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
  await post(cut + '/clips', { versionId: await pin('Platform', 'private-platform.mp4'), start: '0', end: '3' });
  const track = { label: 'Secret staff label', language: 'en', cues: '00:00.100 --> 00:01.400\nFind the light.' };
  await post(cut + '/captions', track);
  await finish(await post(cut + '/render', { frameRate: '24' }));
  const [render] = store.content.renders(project, cutId);
  const scene = radioScene(store.content.cutRender(project, cutId, render.id));
  const radio = cut + '/radio';
  const editor = radio + '?render=' + render.id;
  const html = async path => {
    const response = await send(path);
    assert.equal(response.status, 200, path);
    return response.text();
  };
  assert.match(await html(cut + '/cinematic?render=' + render.id), /Make a playable clue/u);
  assert.match(await html(editor), /Draft team mission/u);
  const source = { renderId: render.id, scopeId, fingerprint: hash(scene) };
  assert.equal((await send(radio, { ...source, intent: 'post' })).status, 400);
  const request = { ...source, intent: 'team', requestId: randomUUID(), clue: brief.clue,
    answer: brief.answer, prompt: brief.question, route: '1' };
  assert.equal((await send(radio, { ...request, fingerprint: 'x' })).status, 409);
  const team = await post(radio, request);
  assert.equal(await post(radio, request), team);
  assert.equal((await send(radio, { ...request, answer: 'Another choice' })).status, 409);
  const teamId = team.split('/').at(-1);
  const { missions } = store;
  const initial = missions.details(project, teamId);
  assert.deepEqual(initial.tasks.map(task => task.specialist), radioCrew.map(([name]) => name));
  assert.throws(() => missions.removeTask(project, teamId, initial.tasks[0].id));
  assert.equal(missions.radioFilms.read(project, cutId, render.id, teamId).proposal, null);
  await finish(team);
  assert.match(await html(team), /Review and edit team draft/u);
  const proposal = missions.radioFilms.read(project, cutId, render.id, teamId).proposal;
  assert.equal(proposal.story.question, brief.question);
  assert.equal(proposal.story.routes[1].label, brief.answer);
  for (const packet of packets) {
    assert.doesNotMatch(JSON.stringify(packet), /Secret|Private rehearsal|private-platform|Find the light|studio\.sqlite/u);
    assert.equal(packet.comparison.clue, brief.clue);
    assert.ok(!JSON.stringify(packet).includes(render.preview.sha256));
  }
  assert.equal(packets.at(-1).specialistReports.length, 3);
  assert.equal(packets.at(-1).comparison.replies.ending, proposal.story.ending);
  const reviewed = editor + '&team=' + teamId;
  const edited = await html(reviewed);
  assert.ok(edited.includes(hash(proposal)));
  assert.ok(edited.includes(brief.answer));
  const fields = { ...source, teamId, teamHash: hash(proposal), requestId: randomUUID(), label: 'Secret test label',
    profile: chrome ? 'phone' : 'manual', question: 'Which boat called?', clue: brief.clue, route: '1',
    ending: 'Home </script><script>window.unauthorized=true</script>' };
  for (const [i, option] of proposal.story.routes.entries()) {
    fields['label' + i] = option.label;
    fields['reply' + i] = option.reply;
  }
  assert.equal((await send(radio, { ...fields, teamHash: 'no' })).status, 409);
  assert.equal((await send(radio, { ...fields, label0: fields.label1 })).status, 400);
  assert.equal((await send(radio, { ...fields, profile: 'headset' })).status, 400);
  const building = await post(radio, fields);
  assert.equal(await post(radio, fields), building);
  assert.equal((await send(radio, { ...fields, label: 'Second' })).status, 409);
  const jobId = building.split('/').at(-1);
  const draft = missions.details(project, jobId);
  assert.equal(draft.radioFilm.saved, false);
  assert.throws(() => missions.removeTask(project, jobId, draft.tasks[0].id));
  assert.doesNotMatch(await html(building), /Add specialist task|Remove task|Download offline game/u);
  const complete = await finish(building);
  assert.equal(complete.radioFilm.saved, true);
  const id = complete.radioFilm.revisionId;
  const path = base + '/revisions/' + id + '/play';
  const summary = await html(building);
  assert.ok(summary.includes('href="' + path + '"'));
  assert.match(summary, /Original team draft/u);
  const download = summary.match(/href="([^"]+)">Download offline game/u)[1];
  assert.match(await html(editor + '&from=' + jobId), /Which boat called\?/u);
  assert.equal(missions.radioFilms.read(project, cutId, render.id, teamId).proposal.story.question, brief.question);
  assert.throws(() => missions.radioFilms.saved(project, cutId, 'another', jobId));
  assert.equal((await fetch(origin + download, { redirect: 'manual' })).ok, false);
  const response = await send(download);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /attachment; filename="gamebrain-radio-[\da-f-]+\.html"/u);
  const data = Buffer.from(await response.arrayBuffer());
  assert.ok(data.length > render.preview.size);
  const offline = data.toString('utf8');
  assert.doesNotMatch(offline, /<script>window\.unauthorized|Secret test label|Secret studio title|private-platform/u);
  const packed = JSON.parse(Buffer.from(offline.match(/id="file:message\.json"[^>]*>([^<]+)/u)[1], 'base64'));
  assert.equal(packed.story.ending, fields.ending);
  assert.equal(packed.captions.label, 'Captions');
  assert.equal(packed.captions.timings[0][2], 'Find the light.');
  assert.ok(!JSON.stringify(packed).includes('Secret'));
  if (chrome) {
    const report = store.browserQaJobs.get(project, complete.tasks[1].delivery_id);
    assert.equal(report.outcome, 'passed', JSON.stringify(report.errors));
    assert.equal(report.passed, 16);
    const file = join(root, 'game.html');
    await writeFile(file, data);
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ url: origin, name, value }]);
    await page.goto(origin + reviewed);
    assert.equal(await page.inputValue('[name=label1]'), brief.answer);
    assert.equal(await page.inputValue('[name=question]'), brief.question);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 375);
    await page.goto(origin + path);
    const frame = page.frameLocator('iframe');
    await frame.locator('#read').tap();
    assert.equal(await frame.locator('#dialogue').innerText(), 'Find the light.');
    const requests = [];
    page.on('request', request => { if (/^https?:/u.test(request.url())) requests.push(request.url()); });
    await page.context().setOffline(true);
    await page.addInitScript(() => { Uint8Array.fromBase64 = undefined; });
    await page.goto(pathToFileURL(file).href);
    await page.tap('#watch');
    await page.waitForFunction(() => document.querySelector('video')?.textTracks[0]?.activeCues.length);
    await page.locator('#question').waitFor();
    await page.tap('#route-0');
    assert.match(await page.innerText('#result'), /Try again/u);
    await page.tap('#route-1');
    await page.tap('#pulse');
    await page.tap('#watch');
    await page.tap('#gb-skip');
    assert.match(await page.innerText('#result'), /1 \/ 3/u);
    await page.tap('#pulse');
    await page.tap('#pulse');
    assert.equal(await page.innerText('#reply'), fields.ending);
    assert.ok(!await page.evaluate(() => window.unauthorized));
    await page.tap('#reset');
    await page.tap('#read');
    assert.equal(await page.innerText('#clue'), fields.clue);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  }
  const pending = await post(radio, { ...fields, requestId: randomUUID(), label: 'Awaiting approval' });
  const pendingKey = missions.details(project, pending.split('/').at(-1)).reviewKey;
  const planOnly = missions.saveScope(project, { mode: 'mission', workspace: root,
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  assert.equal((await send(pending + '/authorize', { mode: 'mission', reviewed: pendingKey })).status, 409);
  assert.equal((await send(radio, { ...fields, requestId: randomUUID(), scopeId: planOnly })).status, 409);
  assert.match(await html(reviewed), /Set up the game builder/u);
  const auto = scope('yolo');
  assert.equal((await send(radio, { ...fields, requestId: randomUUID() })).status, 409);
  const { teamId: unusedId, teamHash: unusedHash, ...manual } = fields;
  const self = await post(radio, { ...manual, requestId: randomUUID(), scopeId: auto,
    label: 'Edited independently', profile: 'manual', route: '2' });
  const second = await finish(self, false);
  assert.equal(second.tasks.length, 1);
  assert.equal(second.radioFilm.story.route, 2);
  assert.notEqual(second.radioFilm.revisionId, id);
  assert.equal(missions.radioFilms.history(project, cutId, render.id).filter(row => row.revisionId).length, 2);
  assert.equal(missions.radioFilms.saved(project, cutId, render.id, jobId).story.route, 1);
});
