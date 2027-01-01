import assert from 'node:assert/strict';
import { discussFilmObservation, filmCheckReply, filmObservationReply, replayTiming, reviewTiming, runFilmCheck, startPhoneFilm, timingReply } from '../fixtures/film/repeat-review.mjs';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { creativeGuides } from '../src/creative-guide.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { filmOutcomes, holdRequest, outcomeQuestion, recordedOutcome } from '../src/film-outcomes.mjs';
import { filmOutcomePage } from '../src/studio-pages.mjs';
import { cueComparison, studioLead } from '../src/lead-review.mjs';
import { revisionReply } from '../fixtures/revision-discussion.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createFilmAssemblyRunner, filmAssemblySpecialist } from '../src/playable-film.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { zipWebFiles } from '../src/web-upload.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const runFile = promisify(execFile);
const ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const ffprobe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const title = 'The Last Relay';
const story = [
  { id: 's1', label: 'The signal splits', color: '0x124e4a', pitch: '220', caption: 'Two lights. One chance.' },
  { id: 's2', label: 'Keep the beacon lit', color: '0x285f23', pitch: '330', caption: 'Someone answers the relay.' },
  { id: 's3', label: 'The echo carries', color: '0x4c3270', pitch: '490', caption: 'The echo reaches the ridge.' }
];

// Change only the direct choice and prove the negative control is armed
// for both the standalone build and the frozen screening.
function misroutedChoice(content) {
  const script=content.toString();
  const target=/^([ \t]*)playScene\(id\);[ \t]*\r?$/gmu;
  assert.equal([...script.matchAll(target)].length,1,'Find exactly one manual scene transition');
  const broken=script.replace(target,"$1playScene(id === 's3' ? 's2' : id);");
  assert.notEqual(broken,script);
  return Buffer.from(broken);
}

const checkModel = process.env.GAMEBRAIN_TEST_CHROMIUM && process.env.GAMEBRAIN_TEST_FILM_RECHECK_OPENBOT;
// The interactive run includes branch retests, the comparison, a frozen screening
// and teaser export. Leave room for encoding when other browser tests run beside it.
test('renders, reviews, exports and publishes one captioned film with two playable paths',
  { timeout: checkModel ? 480_000 : process.env.GAMEBRAIN_TEST_CHROMIUM ? 210_000 : 150_000 }, t => filmStudio(t));
test('film team proposes two playable versions with no changes until save', { timeout: 360_000 }, t => filmStudio(t, { planning: true }));
test('timed choices preserve both outcomes through the film team, rehearsal and browser screening',
  { timeout: 180_000 }, t => filmStudio(t, { timing: true }));
test('a film outcome note goes from a saved choice through the team to a private comparison',
  { timeout: 900_000 }, t => filmStudio(t, { outcomes: true }));

test('Between Floors plays both arrivals and respects untimed choices offline',
  { timeout: 150_000, skip: !process.env.GAMEBRAIN_TEST_CHROMIUM || process.env.GAMEBRAIN_TEST_FFMPEG !== '1' }, async t => {
    const temp = await mkdtemp(join(tmpdir(), 'gamebrain-arrivals-'));
    t.after(() => rm(temp, { recursive: true, force: true, maxRetries: 3 }));
    const folder = join(temp, 'Between Floors');
    await runFile(process.execPath, ['fixtures/film/between-floors/render.mjs', folder], { timeout: 90000 });
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, offline: true });
    page.setDefaultTimeout(12000);
    await page.goto(pathToFileURL(join(folder, 'index.html')).href);
    const tap = name => page.getByRole('button', { name }).tap();
    const ending = async title => {
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('heading', { name: 'The end' }).waitFor();
    };
    await tap('Start film');
    await tap('Ring the bell');
    await ending('Sunrise');
    await tap('Start over');
    await ending('The midnight train');
    await page.getByRole('checkbox').check();
    await tap('Start over');
    await page.getByRole('button', { name: 'Stay silent' }).waitFor();
    assert.ok(await page.locator('video').evaluate(v => v.ended));
    await tap('Stay silent');
    await ending('The midnight train');
  });

test('a creator can open a path before any viewer or team has responded', () => {
  const reference = { key: 's1-s2', fromId: 's1', toId: 's2', from: 'Lobby', to: 'Roof',
    manifest: 'a'.repeat(64), action: 'Go up', trigger: 'button' };
  const selected = { reference, from: { clip: 'before.mp4' }, to: { clip: 'after.mp4' } };
  const original = { label: 'First cut', revisionId: randomUUID(), paths: new Map([[reference.key, selected]]) };
  const page = filmOutcomePage({ id: randomUUID(), title: 'The lift' },
    { original, selected, src: '/preview/', note: false, viewer: false, recent: [], discussions: false });
  assert.match(page, /Choose a path ·/);
  assert.match(page, /Save outcome note/);
  assert.doesNotMatch(page, /Try a hold|Team response/);
});

test('hold comparisons belong to a timed choice and one duration per note', () => {
  const ref = { key: 's1-s2', manifest: 'a'.repeat(64), mode: 'after', seconds: 2 };
  const note = { brief_id: randomUUID(), revision_id: randomUUID(), filmOutcome: ref };
  const input = { noteId: note.brief_id, route: ref.key, manifest: ref.manifest, seconds: '3' };
  const trial = holdRequest(note, input);
  assert.deepEqual(holdRequest(note, input), trial);
  assert.notEqual(holdRequest(note, { ...input, seconds: '30' }).id, trial.id);
  assert.throws(() => holdRequest(note, { ...input, seconds: '2' }), /different hold/);
  assert.throws(() => holdRequest({ ...note, filmOutcome: { ...ref, mode: undefined } }, input), /timed choice/);
  assert.throws(() => holdRequest(note, { ...input, route: 's1-s2-wait' }), /timed choice/);
});

test('film sound proposals preserve a custom delay and an active choice even with conflicting model fields', () => {
  const ref = { trigger: 'button', action: 'Ring', to: 'Sunrise' };
  const { cueDelay } = outcomeQuestion('sound', ref, '0.35');
  assert.equal(cueDelay, '0.350');
  for (const delay of ['0', '0.0001', '3600.1', '4e3', '']) assert.throws(() => outcomeQuestion('sound', ref, delay));
  const comparison = cueComparison(['editor', 'sound-effects-designer', 'gameplay-designer'].map((roleId, i) =>
    ({ number: i + 1, roleId, name: roleId, actions: ['plan'] })), cueDelay, ref);
  const answer = { recommendation: 2, rationale: 'Let the image lead.',
    onCut: { assignment: 1, tradeoff: 'A sharper cut.', title: 'Mute the shot' },
    later: { assignment: 2, tradeoff: 'A softer start.', instructions: 'Wait instead.' } };
  const { options } = comparison.proposal(JSON.stringify(answer)).data.leadProposal;
  assert.match(options[0].title, /0\.000 s/u);
  assert.match(options[1].tasks[0].instructions, /0\.350 s from the cut. Choose “Ring”/u);
  answer.later.assignment = 3;
  assert.throws(() => comparison.proposal(JSON.stringify(answer)), /eligible assignments/u);
});

async function filmStudio(t, { planning = false, timing = false, outcomes = false } = {}) {
  const tools = await Promise.all([runFile(ffmpeg, ['-encoders']), runFile(ffprobe, ['-version'])])
    .catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (!tools || !/\blibx264\b/u.test(tools[0].stdout)) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The playable film test requires FFmpeg with libx264 and ffprobe.');
    return t.skip('FFmpeg with libx264 and ffprobe are required.');
  }

  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-playable-film-')));
  const incoming = join(root, 'incoming');
  const mediaStore = join(root, 'review-media');
  const webStore = join(root, 'web-builds');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory: incoming, storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ storageDirectory: mediaStore });
  const webBuilds = createWebBuilds({ storageDirectory: webStore });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const renderer = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot: join(root, 'render-work'),
    libraryFiles, reviewMedia, webBuilds, getWebRevision: store.revisionWebBuild, executable: ffmpeg, probe: ffprobe });
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const legacyFilmReports = new Set();
  const browserJobs = { ...store.browserQaJobs, get(projectId, id) {
    const report = store.browserQaJobs.get(projectId, id);
    if (legacyFilmReports.has(id)) delete report.film.checkKey;
    return report;
  } };
  const browserQa = chrome && createBrowserQaRunner({ executable: chrome, webBuilds, workbenchFiles,
    jobs: browserJobs, getRevision: store.revisionWebBuild });
  let misrouteScreening = false;
  let earlyTransition;
  const filmAssembly = createFilmAssemblyRunner({ jobs: store.filmAssemblyJobs, reviewMedia,
    webBuilds: { ...webBuilds, assemble(files, save) {
      if (earlyTransition) {
        const player = files.find(file => file.path === 'player.js');
        const original = player.content.toString();
        const broken = earlyTransition === 'after'
          ? original.replace('performance.now() + seconds * 1000', 'performance.now() + 900')
          : original.replace('selected = id;', 'return playScene(id);');
        assert.notEqual(broken, original);
        player.content = Buffer.from(broken);
      }
      const selected = misrouteScreening ? files.map(file => file.path !== 'player.js' ? file : {
        ...file, content: misroutedChoice(file.content)
      }) : files;
      return webBuilds.assemble(selected, save);
    } } });
  const launchPackets = [];
  const model = planning && process.env.GAMEBRAIN_TEST_FILM_OLLAMA;
  const filmPackets = [];
  const guidePackets = [];
  const outcomeModel = outcomes && process.env.GAMEBRAIN_TEST_OUTCOME_OPENBOT;
  const discussion = checkModel && !outcomes && !timing && !planning && createOpenBotTextBackend({ scratchRoot: join(root, 'recheck'),
    backend: createOllamaBackend({ model: checkModel }) });
  const live = outcomeModel && createOpenBotTextBackend({ scratchRoot: join(root, 'outcome-team'),
    backend: createOllamaBackend({ model: outcomeModel }) });
  const feedbackModel = outcomes && !live && process.env.GAMEBRAIN_TEST_FILM_FEEDBACK_OPENBOT;
  const editorial = feedbackModel && createOpenBotTextBackend({ scratchRoot: join(root, 'sound-team'),
    backend: createOllamaBackend({ model: feedbackModel }) });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: model ? createOllamaBackend({ model }) : {
    provider: 'ollama', model: 'fixture-teaser-launch', async installedDigest() { return 'f'.repeat(64); },
    ...(live && { ...live }),
    ...editorial,
    ...discussion,
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      if (packet.missionGoal?.startsWith('Review one timing change')) return timingReply(packet, request, editorial);
      if (packet.releaseObservation || packet.releaseBriefing) return filmObservationReply(packet);
      if (packet.canvasReference?.source?.endsWith('· Revision comparison')) return revisionReply(packet, request, discussion);
      if (['Repeat report', 'Creator observation'].includes(packet.canvasReference?.source)) return filmCheckReply(packet);
      if ((timing || outcomes) && !packet.filmPaths) {
        guidePackets.push(packet);
        if (live) return live.complete(request);
        let content = 'Try the beacon and then leave the controls alone.';
        if (packet.crew) content = JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Check the relay as ' + id])));
        if (outcomes && packet.assignments) {
          content = JSON.stringify({ recommendation: 1, rationale: 'Let the cue carry across the cut.',
            onCut: { assignment: packet.assignments.find(a => a.roleId === 'sound-effects-designer').number, tradeoff: 'The cue may mask the cut.' },
            later: { assignment: packet.assignments.find(a => a.roleId === 'editor').number, tradeoff: 'The cue may trail the action.' } });
        } else if (packet.assignments) {
          const task = { tradeoff: 'A pause breaks the rhythm.',
            assignment: packet.assignments.find(a => a.roleId === 'gameplay-designer').number,
            watchFor: 'Check for hesitation near the cut.' };
          content = JSON.stringify({ opening: story[0].label, paths: [
            { action: 'Restore the beacon', input: 'press', outcome: story[1].label },
            { action: 'Wait for the echo', input: 'wait', outcome: story[2].label }
          ], hold: task, moving: task, recommendation: 1, rationale: 'Give the viewer time to choose.' });
        }
        return { complete: true, message: { role: 'assistant', content } };
      }
      if (packet.filmPaths) {
        filmPackets.push(packet);
        if (packet.filmPaths.B) {
          return { complete: true, message: { role: 'assistant', content: JSON.stringify({
            recommend: 'B', reason: '“Can you hear me?” makes the ridge a personal decision.' }) } };
        }
        const director = packet.filmPaths.version === 'B';
        if (packet.filmPaths.routes) {
          const actions = director ? { s1_to_s2: 'I’ll keep the lamp lit', s1_to_s3: 'Can you hear me?' } :
            { s1_to_s2: 'Break radio silence', s1_to_s3: 'Answer the echo' };
          assert.ok(request.structured && request.format.properties.actions);
          if (director && !packet.correction) actions.s1_to_s2 = 'Can  you hear me?';
          return { complete: true, message: { role: 'assistant', content: JSON.stringify({
            name: 'Locked paths', note: 'Keep the chosen endings.', actions }) } };
        }
        assert.ok(request.structured && request.format.properties.links.properties.s1);
        const content = JSON.stringify({
          name: director ? 'Risk the silence' : 'The warning', note: 'Whose reply matters most?',
          links: { s1: director ? [{ label: 'Can you hear me?', next: 's3' }, { label: 'I’ll keep the lamp lit', next: 's2' }] :
            [{ label: 'Break radio silence', next: 's2' }, { label: 'Answer the echo', next: 's3' }], s2: [], s3: [] }
        });
        return { complete: true, message: { role: 'assistant', content } };
      }
      launchPackets.push(packet);
      const content = packet.channel ? JSON.stringify({ title: 'Watch the opening teaser',
        copy: 'Two lights, one chance. Watch the opening teaser, then play The Last Relay.' })
        : 'Use the opening excerpt to invite viewers to make the first choice.';
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, ffmpeg: renderer, filmAssembly, browserQa, localText });
  const key = 'local-playable-film-fixture';
  const server = createStudioServer({ store, runner, accessKey: key, reviewMedia, webBuilds, libraryFiles, workbenchFiles });
  let browser;
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  t.after(async () => {
    await browser?.close();
    await worker.stop();
    await runner.stop();
    if (server.listening) await new Promise(resolve => {
      server.close(resolve);
      // A browser registered by a later cleanup can still hold a speculative connection.
      server.closeAllConnections();
    });
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(incoming);
  for (const scene of story) {
    await runFile(ffmpeg, ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'color=' + scene.color + ':s=320x180:r=24:d=1.2',
      '-f', 'lavfi', '-i', 'sine=f=' + scene.pitch + ':r=44100:d=1.2', '-c:v', 'libx264', '-threads', '1',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(incoming, scene.id + '.mp4')], { timeout: 15000 });
  }
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields, { auth = true, method, range } = {}) => fetch(origin + path, { redirect: 'manual',
    method: method ?? (fields ? 'POST' : 'GET'), body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, ...(auth && cookie && { Cookie: cookie }), ...(range && { Range: range }) } });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const projectInput = { title, media: 'film', creator: 'Fixture', description: 'Two routes through a lost relay.' };
  const project = store.createProject(projectInput);
  const other = store.createProject({ ...projectInput, title: 'Unrelated project' });
  const base = '/studio/projects/' + project;
  const author = base + '/content/playable-film';
  const rehearse = author + '/rehearse?version=1';
  assert.match(await (await send(base + '/content')).text(), /Playable film/u);
  assert.match(await (await send(author)).text(), /Render a cut/u);
  const noDraft = await send(author + '/rehearse?version=0');
  assert.equal(noDraft.status, 409);
  assert.match(await noDraft.text(), /Save a playable film draft/u);
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] });

  const renders = [];
  let sound;
  for (const scene of story) {
    const library = await post('/studio/library/assets', { title: scene.label, label: 'Camera original', file: scene.id + '.mp4' });
    const [asset, versionId] = library.split('#version-');
    await post(asset + '/versions/' + versionId + '/pin', { projectId: project });
    const cut = await post(base + '/content/cuts', { title: scene.label, format: 'landscape' });
    await post(cut + '/clips', { versionId, start: '0', end: '1' });
    if (outcomes && scene.id === 's3') {
      await runFile(ffmpeg, ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'sine=f=1600:r=44100:d=0.3', join(incoming, 'cue.wav')]);
      const audio = await post('/studio/library/assets', { title: 'Relay chime', label: 'Cue', file: 'cue.wav' });
      const [asset, version] = audio.split('#version-');
      await post(asset + '/versions/' + version + '/pin', { projectId: project });
      const cue = { versionId: version, kind: 'effect', at: '0.2', start: '0', end: '0.15', level: '80', fadeIn: '0', fadeOut: '0' };
      await post(cut + '/audio-cues', cue);
      sound = { cut, cue };
    }
    await post(cut + '/captions', { label: 'English captions', language: 'en', cues: '00:00.050 --> 00:00.850\n' + scene.caption });
    const mission = await post(cut + '/render', {});
    const id = mission.split('/').at(-1);
    await post(mission + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, id).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 4000;
    assert.equal(await worker.tick(), true);
    const task = store.missions.details(project, id).tasks[0];
    assert.equal(task.run_state, 'completed', task.answer);
    renders.push(store.content.renders(project, cut.split('/').at(-1))[0]);
  }

  if (planning || timing || outcomes) {
    const exercise = planning ? testFilmTeam : outcomes ? testOutcomeNote : testTimedFilm;
    return exercise(t, { store, project, other, root, webStore, author, renders, origin, cookie, send, post, model, filmPackets, guidePackets,
      live, sound, advanceEarly: mode => { earlyTransition = mode; },
      chrome, async step() { assert.equal(await worker.tick(), true); await runner.stop(); clock += 4000; } });
  }

  const form = { version: '0', title, opening: 's1', revision: 'First branching cut', notes: 'Check both story choices.', intent: 'review',
    'scene-s1-choice-0': 'Restore the beacon', 'scene-s1-target-0': 's2',
    'scene-s1-choice-1': 'Follow the echo', 'scene-s1-target-1': 's3' };
  for (const [index, scene] of story.entries()) {
    form['scene-' + scene.id + '-label'] = scene.label;
    form['scene-' + scene.id + '-render'] = renders[index].id;
  }
  assert.equal((await send(author, form, { auth: false })).status, 401);
  assert.equal((await send(author, { ...form, 'scene-s1-target-1': 's2' })).status, 400);
  const inaccessible = { ...form, 'scene-s1-choice-1': '', 'scene-s1-target-1': '', 'scene-s1-choice-2': 'Repeat', 'scene-s1-target-2': 's1' };
  assert.match(await (await send(author, inaccessible)).text(), /Connect every scene/u);
  const noEnding = { ...form, 'scene-s2-choice-0': 'Return', 'scene-s2-target-0': 's1', 'scene-s3-choice-0': 'Return', 'scene-s3-target-0': 's1' };
  assert.match(await (await send(author, noEnding)).text(), /path to an ending/u);
  assert.equal((await send(author.replace(project, other), form)).status, 404);
  const incomplete = await post(author.replace(project, other), { version: '0', title, opening: 's1', 'scene-s1-label': 'Opening', intent: 'save' });
  const incompleteRehearsal = await send(incomplete + '/rehearse?version=1');
  assert.equal(incompleteRehearsal.status, 400);
  assert.match(await incompleteRehearsal.text(), /Give every scene a title and a finished render/u);

  const renderPath = index => `${base}/content/renders/${renders[index].id}`;
  const renderRevisionCount = store.projectDetails(project).revisions.length;
  async function assertPrivateRehearsal() {
    assert.equal((await send(rehearse, undefined, { auth: false })).headers.get('location'), '/studio/sign-in');
    assert.equal((await send(rehearse, { intent: 'save' })).status, 405);
    assert.equal((await send(rehearse.replace('version=1', 'version=0'))).status, 409);
    const rehearsal = await send(rehearse);
    assert.equal(rehearsal.status, 200);
    const html = await rehearsal.text();
    assert.ok(html.includes(renderPath(0) + '/preview'));
    assert.ok(html.includes(renderPath(2) + '/captions'));
    assert.equal((await send(renderPath(0) + '/preview', undefined, { auth: false })).status, 401);
    assert.equal((await send(renderPath(0).replace(project, other) + '/captions')).status, 404);
    assert.equal(store.playableFilms.draft(project).version, 1);
    assert.equal(store.projectDetails(project).revisions.length, renderRevisionCount);
    assert.equal(store.catalog().length, 0);
    await assert.rejects(readdir(webStore), { code: 'ENOENT' });
  }

  let page;
  let privatePlay;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => t.diagnostic(error.message));
    await page.goto(origin + '/studio/sign-in');
    await page.getByLabel('Studio access key').fill(key);
    await Promise.all([page.waitForURL('**/studio'), page.getByRole('button', { name: 'Open Studio' }).click()]);
    await page.goto(origin + base + '/content');
    await page.locator('[data-cs-group] summary').filter({hasText:'Make it playable'}).click();
    await page.getByRole('link', { name: 'Playable film' }).click();
    await page.getByRole('button', { name: 'Add scene' }).click();
    await page.locator('[data-film-scene="s4"]').waitFor();
    assert.equal(await page.locator('[data-film-scene]').count(), 4);
    await page.locator('[data-film-scene="s4"]').getByRole('button', { name: 'Remove scene' }).click();
    assert.equal(await page.locator('[data-film-scene]').count(), 3);
    for (const [index, scene] of story.entries()) {
      const row = page.locator('[data-film-scene="' + scene.id + '"]');
      await row.getByLabel('Scene title').fill(scene.label);
      await row.getByLabel('Finished render').selectOption(renders[index].id);
    }
    const opening = page.locator('[data-film-scene="s1"]');
    await opening.getByText('Choices after this scene').click();
    await opening.getByLabel('Choice 1', { exact: true }).fill(form['scene-s1-choice-0']);
    await opening.getByLabel('Goes to').nth(0).selectOption('s2');
    await opening.getByLabel('Choice 2', { exact: true }).fill(form['scene-s1-choice-1']);
    await opening.getByLabel('Goes to').nth(1).selectOption('s3');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).click()]);
    assert.equal(await opening.getByLabel('Choice 2', { exact: true }).inputValue(), form['scene-s1-choice-1']);
    const filmTitle = page.getByLabel('Film title');
    await filmTitle.fill('Unsaved alternate title');
    const [rehearsal] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Rehearse saved draft in a new tab' }).click()]);
    assert.equal(rehearsal.url(), origin + rehearse);
    await rehearsal.getByRole('heading', { name: title, exact: true }).waitFor();
    assert.equal(await rehearsal.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await rehearsal.getByRole('button', { name: 'Start film' }).click();
    for (const [index, choice] of [form['scene-s1-choice-0'], form['scene-s1-choice-1']].entries()) {
      const button = rehearsal.getByRole('button', { name: choice });
      await button.waitFor();
      assert.equal(await rehearsal.locator('track').evaluate(track => track.track.cues?.[0]?.text), story[0].caption);
      await button.click();
      await rehearsal.getByRole('heading', { name: story[index + 1].label, exact: true }).waitFor();
      await rehearsal.getByRole('heading', { name: 'The end' }).waitFor();
      assert.equal(await rehearsal.locator('track').evaluate(track => track.track.cues?.[0]?.text), story[index + 1].caption);
      if (!index) await rehearsal.getByRole('button', { name: 'Start over' }).click();
    }
    await assertPrivateRehearsal();
    await rehearsal.close();
    assert.equal(await filmTitle.inputValue(), 'Unsaved alternate title');
    await filmTitle.fill(title);
    await page.getByLabel('Revision label').fill(form.revision);
    await Promise.all([page.waitForURL('**/revisions/*/play'), page.getByRole('button', { name: 'Create private revision' }).click()]);
    privatePlay = new URL(page.url()).pathname;
  } else {
    assert.equal(await post(author, { ...form, intent: 'save' }), author);
    await assertPrivateRehearsal();
    privatePlay = await post(author, { ...form, version: '1' });
  }
  assert.equal(store.playableFilms.draft(project).version, 1);
  assert.equal((await send(author, { ...form, intent: 'save' })).status, 409);
  const [revision] = store.projectDetails(project).revisions;
  const revisionPath = base + '/revisions/' + revision.id;
  assert.equal(privatePlay, revisionPath + '/play');
  assert.equal((await send(privatePlay, undefined, { auth: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(revisionPath + '/publish', {})).status, 409);
  assert.equal(store.catalog().length, 0);
  const { build } = store.revisionWebBuild(project, revision.id);
  assert.deepEqual(build.playableFilm.sourceRenders, renders.map(render => render.id));
  for (const render of renders) {
    const file = build.files.find(item => item.path === 'media/' + render.preview.id + '.mp4');
    assert.equal(file.sha256, render.preview.sha256);
  }
  assert.equal((await send(privatePlay + '/export', undefined, { auth: false })).status, 401);
  const bundle = await send(privatePlay + '/export');
  assert.equal(bundle.status, 200);
  const zip = Buffer.from(await bundle.arrayBuffer());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.ok(zip.includes(Buffer.from('player.js')));
  if (chrome && process.platform === 'win32') {
    const archive = join(root, 'playable-film.zip');
    const extracted = join(root, 'extracted');
    await mkdir(extracted);
    await writeFile(archive, zip);
    await runFile('tar.exe', ['-xf', archive, '-C', extracted]);
    for (const file of build.files) {
      const actual = await readFile(join(extracted, file.path));
      assert.equal(createHash('sha256').update(actual).digest('hex'), file.sha256);
    }
  }
  if (page) {
    assert.equal(await page.getByRole('link', { name: 'Download playable film ZIP' }).getAttribute('href'), privatePlay + '/export');
    const single = await page.getByRole('link', { name: 'Download offline movie' }).getAttribute('href');
    assert.equal(single, privatePlay + '/export?format=html');
    const copy = await send(single);
    assert.equal(copy.status, 200);
    const file = join(root, 'offline-film.html');
    await writeFile(file, Buffer.from(await copy.arrayBuffer()));
    const phone = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, offline: true });
    phone.setDefaultTimeout(8000);
    const errors = [];
    phone.on('pageerror', error => errors.push(error.message));
    phone.on('request', r => { if (!/^(?:blob:|file:)/u.test(r.url())) errors.push(r.url()); });
    await phone.goto(pathToFileURL(file).href);
    await startPhoneFilm(phone, story[0].label);
    const next = phone.getByRole('button', { name: 'Restore the beacon' });
    await next.waitFor();
    assert.equal(await phone.locator('track').evaluate(t => t.track.cues?.[0]?.text), story[0].caption);
    assert.ok(await phone.locator('track').evaluate(t => t.src.startsWith('blob:') && t.track.mode === 'showing'));
    await next.tap();
    await phone.getByRole('heading', { name: 'The end' }).waitFor();
    assert.equal(await phone.locator('track').evaluate(t => t.track.cues?.[0]?.text), story[1].caption);
    assert.deepEqual(errors, []);
    await phone.close();
    const screening = page.frameLocator('iframe');
    await startPhoneFilm(screening, story[0].label);
    await screening.getByRole('button', { name: 'Restore the beacon' }).click();
    await screening.getByRole('heading', { name: story[1].label, exact: true }).waitFor();
    await screening.getByRole('heading', { name: 'The end' }).waitFor();
  }

  await post(revisionPath + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Reviewed both branching scenes.' });
  await post(revisionPath + '/publish', {});
  const [published] = store.catalog({ filter: 'film' });
  const release = '/releases/' + published.id;
  assert.match(await (await send(release, undefined, { auth: false })).text(), /Play in browser/u);
  const publicShare = await (await send(release + '/export', undefined, { auth: false })).json();
  assert.equal(publicShare.destination.url, origin + release + '/play');
  assert.doesNotMatch(await (await send(release + '/play', undefined, { auth: false })).text(),
    /Review outcomes|\/outcomes|Download offline movie/u);
  const copy = await post(base + '/marketing/assets', { revisionId: revision.id, channel: 'social',
    title: 'Play The Last Relay', copy: 'Pick the beacon or the echo and watch how the story ends.' });
  const copyId = copy.split('#asset-')[1];
  await post(base + '/marketing/assets/' + copyId + '/approve', { version: '1' });
  const kit = await send(base + '/marketing/releases/' + published.id + '/export?format=json');
  assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
  const marketingKit = await kit.json();
  assert.equal(marketingKit.destination.url, publicShare.destination.url);
  const media = '/play-assets/' + published.id + '/media/' + renders[0].preview.id + '.mp4';
  const savedPlayer = await (await send('/play-assets/' + published.id + '/', undefined, { auth: false })).text();
  assert.match(savedPlayer, /id="start-film"[^>]*\bdisabled>/u);
  assert.equal((await send(media, undefined, { auth: false, method: 'HEAD' })).headers.get('content-length'), String(renders[0].preview.size));
  const partial = await send(media, undefined, { auth: false, range: 'bytes=0-11' });
  assert.equal(partial.status, 206);
  assert.equal(Buffer.from(await partial.arrayBuffer()).toString('ascii', 4, 8), 'ftyp');
  assert.equal((await send(media, undefined, { auth: false, range: 'bytes=999999999-' })).status, 416);
  const webVtt = await (await send('/play-assets/' + published.id + '/media/' + renders[0].captions.sha256 + '.vtt',
    undefined, { auth: false })).text();
  assert.match(webVtt, /Two lights\. One chance\./u);

  if (browser) {
    const campaign = store.audience.createCampaign(project, { releaseId: published.id, label: 'First screening' });
    const activity = () => store.audience.projectReport(project).links.find(link => link.id === campaign);
    const visitor = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    visitor.setDefaultTimeout(8000);
    visitor.on('pageerror', error => t.diagnostic(error.message));
    await visitor.goto(`${origin}${release}?campaign=${campaign}`);
    await visitor.locator('[data-destination-key="primary"]').click();
    await visitor.waitForURL(`${origin}${release}/play?campaign=${campaign}`);
    const report = phase => visitor.waitForResponse(response => new URL(response.url()).pathname === `${release}/experience` &&
      response.status() === 204 && new URLSearchParams(response.request().postData()).get('phase') === phase);
    const film = visitor.frameLocator('iframe');
    const video = film.locator('video');
    await video.evaluate(media => {
      media.addEventListener('playing', () => { media.currentTime = media.duration - 0.1; }, { once: true });
    });
    await Promise.all([report('start'), startPhoneFilm(film, story[0].label)]);
    await film.getByRole('button', { name: 'Restore the beacon' }).waitFor();
    assert.deepEqual([activity().starts, activity().completions], [1, 0]);
    assert.equal(await video.evaluate(media => Array.from({ length: media.played.length }, (_, index) =>
      media.played.end(index) - media.played.start(index)).reduce((sum, seconds) => sum + seconds, 0) < media.duration / 2), true);
    await video.evaluate(async media => {
      const ended = new Promise(resolve => media.addEventListener('ended', resolve, { once: true }));
      media.currentTime = 0;
      await media.play();
      await ended;
    });
    assert.equal(await film.locator('track').evaluate(track => track.track.cues?.[0]?.text), story[0].caption);
    await Promise.all([report('complete'), film.getByRole('button', { name: 'Restore the beacon' }).click()]);
    await film.getByRole('heading', { name: story[1].label, exact: true }).waitFor();
    await film.getByRole('heading', { name: 'The end' }).waitFor();
    assert.equal(await film.locator('track').evaluate(track => track.track.cues?.[0]?.text), story[1].caption);
    await film.getByRole('button', { name: 'Start over' }).click();
    await film.getByRole('button', { name: 'Follow the echo' }).click();
    await film.getByRole('heading', { name: story[2].label, exact: true }).waitFor();
    await film.getByRole('heading', { name: 'The end' }).waitFor();
    assert.equal(await film.locator('track').evaluate(track => track.track.cues?.[0]?.text), story[2].caption);
    assert.deepEqual([activity().starts, activity().completions], [1, 1]);
    await visitor.close();
  }

  const sourceClip = join(mediaStore, renders[0].preview.id);
  await writeFile(sourceClip, Buffer.alloc(renders[0].preview.size));
  assert.equal((await send(renderPath(0) + '/preview')).status, 409);
  assert.equal((await send(author, { ...form, version: '1', revision: 'Corrupt draft' })).status, 409);
  assert.equal((await readdir(webStore)).length, 1);
  const after = Buffer.from(await (await send(media, undefined, { auth: false })).arrayBuffer());
  assert.equal(createHash('sha256').update(after).digest('hex'), renders[0].preview.sha256);
  await post(base + '/withdraw', { releaseId: published.id });
  assert.equal((await send(media, undefined, { auth: false })).status, 404);
  await writeFile(sourceClip, after);

  await t.test('checks the saved film branches, records a wrong ending and retests a later revision', { skip: !chrome }, async check => {
    // The next screening needs the original draft even if this retest fails.
    check.after(async () => {
      await post(author, { ...form, intent: 'save', version: store.playableFilms.draft(project).version });
    });
    const route = `${base}/workbench/browser-qa`;
    const request = { intent: 'film', revisionId: revision.id, profile: 'phone' };
    assert.equal((await send(route, request, { auth: false })).status, 401);
    assert.equal((await send(route, request)).status, 409);
    store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.equal((await send(route, { ...request, profile: 'unconfigured' })).status, 400);
    assert.equal((await send(route.replace(project, other), request)).status, 404);

    async function runCheck(path) {
      const missionId = path.split('/').at(-1);
      const draft = store.missions.details(project, missionId);
      assert.equal(draft.state, 'draft');
      assert.equal(await worker.tick(), false);
      await post(path + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
      assert.equal(await worker.tick(), true);
      await runner.stop();
      clock += 4000;
      assert.equal(await worker.tick(), true);
      const [task] = store.missions.details(project, missionId).tasks;
      assert.equal(task.run_state, 'completed', task.answer);
      return store.browserQaJobs.get(project, task.delivery_id);
    }

    await page.goto(origin + route + '?revision=' + revision.id);
    await page.getByRole('button', { name: 'Review playable film checks' }).click();
    await page.waitForURL('**/missions/*');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const first = await runCheck(new URL(page.url()).pathname);
    assert.equal(first.outcome, 'passed', first.film.failure);
    assert.deepEqual([first.passed, first.total], [7, 7]);
    assert.deepEqual(first.film.coverage.filter(check => check.choice).map(check => [check.choice, check.target]), [
      ['Restore the beacon', story[1].label], ['Follow the echo', story[2].label],
      ['Start over', story[0].label], ['Start over', story[0].label]
    ]);
    assert.equal(first.profile, 'phone');
    await page.goto(origin + route + '?revision=' + revision.id);
    await page.getByText('Playable film QA passed · 7 of 7 scene and choice checks').waitFor();
    await page.getByText('Checked scenes and choices').click();
    await page.getByText('The signal splits · Follow the echo → The echo carries').waitFor();
    const screenshot = route + '/' + first.id + '/screenshot';
    assert.equal((await send(screenshot, undefined, { auth: false })).status, 401);
    assert.equal((await send(screenshot)).headers.get('content-type'), 'image/png');

    const files = await Promise.all(build.files.map(async ({ path }) => {
      const content = await readFile(join(webStore, build.id, path));
      if (path !== 'player.js') return { path, content };
      return { path, content: misroutedChoice(content) };
    }));
    const brokenRevision = await webBuilds.assemble(files, saved =>
      store.addRevision(project, { label: 'Wrong destination', destination: 'browser', notes: 'One choice plays the wrong ending.' },
        null, null, { ...saved, playableFilm: build.playableFilm }));
    const failed = await runCheck(await post(route, { ...request, revisionId: brokenRevision }));
    assert.equal(failed.outcome, 'failed');
    assert.match(failed.film.failure, /Play The echo carries after choosing Follow the echo/u);
    assert.deepEqual(JSON.parse(failed.film.checkKey), ['s1', 'Follow the echo', 's3']);
    const finding = await post(route + '/' + failed.id + '/finding', {});
    assert.match(await (await send(finding)).text(), /Playable film QA · Wrong destination/u);

    // A separate report on the exact public release needs its own original
    // failure, even if the test team already spotted the same problem.
    store.review(project, brokenRevision, { reviewer: 'Fixture', decision: 'accepted', evidence: 'Rehearse an escaped regression on loopback.' });
    const reportedRelease = store.publish(project, brokenRevision);
    const account = await send('/community/join', { handle: 'Echo_Screening', password: 'A local fixture passphrase.' }, { auth: false });
    const viewerCookie = account.headers.get('set-cookie').split(';')[0];
    const viewer = (path, data) => fetch(origin + path, { redirect: 'manual', method: data ? 'POST' : 'GET',
      body: data && new URLSearchParams(data), headers: { Origin: origin, Cookie: viewerCookie } });
    const note = 'I chose Follow the echo and got the beacon ending.';
    const reported = await viewer('/releases/' + reportedRelease + '/feedback', { note, updates: 'yes' });
    const privateThread = reported.headers.get('location');
    const feedback = base + '/feedback/' + privateThread.split('/').at(-1);
    const audienceFinding = await post(feedback + '/finding', { title: 'Wrong ending from a viewer',
      observed: note, expected: 'The echo choice opens the echo ending.' });
    await page.goto(origin + audienceFinding);
    await page.getByRole('link', { name: 'Test the reported build' }).click();
    await page.getByRole('button', { name: 'Review playable film checks' }).click();
    await page.waitForURL('**/missions/*');
    const fromViewer = await runCheck(new URL(page.url()).pathname);
    assert.equal(fromViewer.film.failure, failed.film.failure);
    assert.notEqual(fromViewer.id, failed.id);
    assert.equal(await post(route + '/' + fromViewer.id + '/finding', {}), audienceFinding);

    const plain = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from('<!doctype html><title>Flat project</title>') }], saved =>
      store.addRevision(project, { label: 'Generic browser build', destination: 'browser', notes: 'No authored film graph.' }, null, null, saved));
    assert.equal((await send(route, { ...request, revisionId: plain })).status, 409);
    assert.equal((await send(finding + '/browser-retest', { revisionId: plain })).status, 409);
    assert.equal((await send(finding + '/browser-retest', { revisionId: revision.id })).status, 409);
    const findingId = finding.split('/').at(-1);
    assert.equal((await send(`${author.replace(project, other)}?finding=${findingId}`)).status, 404);
    await page.goto(origin + finding);

    async function reviseChoice(firstTarget, secondTarget, label) {
      await page.getByRole('link', { name: 'Edit film draft for this finding' }).click();
      await page.getByText(failed.film.failure, { exact: true }).waitFor();
      const choices = page.locator('[data-film-scene="s1"]').getByLabel('Goes to');
      await choices.nth(0).selectOption(firstTarget);
      await choices.nth(1).selectOption(secondTarget);
      await page.getByLabel('Revision label').fill(label);
      await page.getByRole('button', { name: 'Create private revision' }).click();
      await page.waitForURL(url => url.pathname === finding && url.searchParams.has('revision'));
      const id = new URL(page.url()).searchParams.get('revision');
      await page.getByRole('link', { name: `Play ${label}`, exact: true }).waitFor();
      assert.equal(await page.getByLabel('Browser revision', { exact: true }).inputValue(), id);
      return id;
    }

    const redirected = await reviseChoice('s3', 's2', 'Redirected choice');
    const standalone = await runCheck(await post(route, { ...request, revisionId: redirected }));
    assert.equal(standalone.outcome, 'passed', standalone.film.failure);
    const redirectedRetest = await runCheck(await post(finding + '/browser-retest', { revisionId: redirected }));
    assert.equal(redirectedRetest.outcome, 'failed');
    assert.equal(redirectedRetest.film.failure, 'Restore the original check before retesting. ' + failed.film.failure);

    legacyFilmReports.add(failed.id);
    await page.goto(`${origin}${route}?finding=${findingId}&revision=${redirected}`);
    await page.getByRole('button', { name: 'Draft playable film retest' }).click();
    await page.waitForURL('**/missions/*');
    const legacyRetest = await runCheck(new URL(page.url()).pathname);
    assert.equal(legacyRetest.outcome, 'failed');
    assert.equal(legacyRetest.film.failure, redirectedRetest.film.failure);
    legacyFilmReports.delete(failed.id);

    await page.goto(origin + finding);
    const repairedRevision = await reviseChoice('s2', 's3', 'Corrected choice');
    await page.getByRole('button', { name: 'Draft playable film retest' }).click();
    await page.waitForURL('**/missions/*');
    await page.getByText(failed.film.failure, { exact: true }).waitFor();
    const retested = await runCheck(new URL(page.url()).pathname);
    assert.equal(retested.outcome, 'passed', retested.film.failure);
    assert.equal(retested.revisionId, repairedRevision);
    assert.equal(retested.finding_id, findingId);
    assert.equal(retested.film.originalCheck, failed.film.failure);
    assert.match(await (await send(finding)).text(), /7 of 7 scene and choice checks passed/u);
    const recheck = await runCheck(await post(audienceFinding + '/browser-retest', { revisionId: repairedRevision }));
    assert.equal(recheck.film.originalCheck, fromViewer.film.failure);
    assert.equal(recheck.outcome, 'passed');
    const gate = await (await send(audienceFinding + '/release?revision=' + repairedRevision + '&retest=' + recheck.id)).text();
    assert.match(gate, /Browser replay passed/u);
    assert.ok(gate.includes('#report-' + recheck.id));
    assert.equal((await send(base + '/revisions/' + repairedRevision + '/publish', {})).status, 409);
    await post(base + '/revisions/' + repairedRevision + '/review', { reviewer: 'Screening',
      decision: 'accepted', evidence: 'Checked both routes and the original failed choice.' });
    await post(base + '/revisions/' + repairedRevision + '/publish', {});
    const replacement = store.projectDetails(project).listing.release_id;
    check.after(async () => {
      store.withdraw(project, replacement);
      assert.ok(!(await (await viewer(privateThread)).text()).includes('/releases/' + replacement + '/play'));
      assert.equal(store.catalog().length, 0);
    });
    assert.equal((await send(feedback + '/updates', { id: randomUUID(), note: 'Wrong report.', releaseId: replacement,
      checkId: retested.id })).status, 409);
    await post(feedback + '/updates', { id: randomUUID(), note: 'Please choose Follow the echo again.',
      releaseId: replacement, checkId: recheck.id });
    const reply = await (await viewer(privateThread)).text();
    assert.ok(reply.includes('/releases/' + replacement + '/play'));
    assert.ok(!reply.includes(fromViewer.id) && !reply.includes(recheck.id));
    const another = await viewer(privateThread + '/releases/' + replacement, {
      result: 'persists', note: 'A private note about taking the echo path twice.'
    });
    assert.equal(another.status, 303);
    const [returned] = store.projectDetails(project).feedback.filter(row => row.previous_report === privateThread.split('/').at(-1));
    const followup = await post(base + '/feedback/' + returned.id + '/finding', {
      title: 'Replay the choice after a restart', observed: 'Try the same choice twice.', expected: 'Hear the echo on both attempts.'
    });
    await page.goto(origin + followup);
    const coaching = page.locator('#repeat-review');
    assert.ok((await coaching.locator('a').first().getAttribute('href')).includes(recheck.id));
    await coaching.locator('summary').click();
    assert.match(await coaching.innerText(), /Cinematics & Editorial Lead → Editor → Playability Specialist/u);
    await page.getByRole('link', { name: 'Test the reported build' }).click();
    await page.getByRole('heading', { name: 'Compare with the earlier test' }).waitFor();
    assert.ok((await page.getByRole('link', { name: 'replay on this build' }).getAttribute('href')).includes(recheck.id));
    assert.equal(await page.getByLabel('Film screening profile').inputValue(), recheck.profile);
    await page.getByRole('button', { name: 'Review playable film checks' }).click();
    await page.waitForURL('**/missions/*');
    const fresh = await runCheck(new URL(page.url()).pathname);
    assert.equal(fresh.reported_finding_id, followup.split('/').at(-1));
    assert.equal(fresh.revisionId, repairedRevision);
    assert.equal(fresh.outcome, 'passed');
    assert.equal(store.workbench.repeatReview(project, fresh.reported_finding_id).checkId, fresh.id);
    const { trial, observation } = await runFilmCheck({ store, root, project, followup, post, page, origin, interactive: true,
      async step() { assert.ok(await worker.tick()); await runner.stop(); clock += 4000; } });
    await page.getByText('Plan a change on', { exact: false }).click();
    await page.getByLabel('What should change and what should stay the same?').fill('Distinguish the beacon choice. Keep the echo path.');
    await page.getByRole('button', { name: 'Open playable film draft' }).click();
    await page.waitForURL(url => url.pathname === author && url.searchParams.has('checkNote'));
    const edit = new URL(page.url());
    assert.equal((await send(author + edit.search + '&finding=' + findingId)).status, 409);
    assert.equal((await send(author.replace(project, other) + edit.search)).status, 409);
    await page.getByText('Distinguish the beacon choice. Keep the echo path.', { exact: true }).waitFor();
    assert.doesNotMatch(await page.locator('.outcome-review').innerText(), /private note about taking the echo/u);
    await page.locator('[data-film-scene="s1"]').getByLabel('Choice 1', { exact: true }).fill('Light the beacon');
    await page.getByLabel('Revision label').fill('Separate signals');
    await page.getByRole('button', { name: 'Create private revision' }).click();
    await page.waitForURL(url => url.pathname === base + '/canvas' && url.searchParams.has('candidate'));
    const candidate = new URL(page.url()).searchParams.get('candidate');
    assert.equal(page.url(), origin + trial + '&candidate=' + candidate + '&observation=' + observation);
    const screen = page.frameLocator('iframe[title="Play Separate signals"]');
    await startPhoneFilm(screen, story[0].label);
    await screen.getByRole('button', { name: 'Light the beacon', exact: true }).waitFor();
    for (let i = 0; i < 2; i++) {
      if (i) await screen.getByRole('button', { name: 'Start over' }).click();
      await screen.getByRole('button', { name: 'Follow the echo' }).click();
      await screen.getByRole('heading', { name: story[2].label, exact: true }).waitFor();
      await screen.getByRole('heading', { name: 'The end' }).waitFor();
    }
    const repeat = page.getByRole('region', { name: 'Creator retest' });
    await repeat.locator('[name=notes]').fill('The echo led to the same ending after restarting.');
    await repeat.getByLabel('Result').selectOption('passed');
    await repeat.getByRole('button', { name: 'Save creator retest' }).click();
    await page.getByText('Creator retest · Passed').waitFor();
    const [manual] = store.workbench.details(project, fresh.reported_finding_id).retests;
    assert.deepEqual([manual.kind, manual.revision_id], ['manual', candidate]);
    await repeat.getByRole('link', { name: 'Review for release' }).click();
    await page.getByText(/Replay each choice/u).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Play this version' }).getAttribute('href'),
      base + '/revisions/' + candidate + '/play');
    assert.equal(await page.getByRole('link', { name: 'Reopen the passing check' }).getAttribute('href'), trial + '&saved=' + manual.id);
    await page.getByRole('link', { name: 'Film screening' }).waitFor();
    const guidance = store.releaseGuide(project, candidate);
    assert.equal(guidance.kind, 'branching');
    assert.equal(guidance.lead, 'Playable Film Assembly Specialist');
    const observationScope = store.missions.saveScope(project, { workspace: root, mode: 'yolo',
      agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan'] });
    await discussFilmObservation({ store, project, revisionId: candidate, otherCut: revision.id, page, origin, post, send, interactive: true, scopeId: observationScope,
      diagnostic: checkModel && (text => t.diagnostic(text)),
      async step() { assert.ok(await worker.tick()); await runner.stop(); clock += 4000; } });
    const choiceCopy = store.marketing.addCopy(project, { revisionId: candidate, title: 'Light or sound?',
      copy: 'Which path would you take?', channel: 'press' });
    await page.goto(origin + base + '/marketing/assets/' + choiceCopy + '/review');
    await page.getByText(/Playable Film Assembly Specialist flags wording/u).waitFor();
    const playback = page.frameLocator('iframe[title="Play release Separate signals"]');
    await startPhoneFilm(playback, story[0].label);
    const echo = playback.getByRole('button', { name: 'Follow the echo' });
    await echo.waitFor();
    assert.ok(await echo.evaluate(button => {
      const video = document.querySelector('video').getBoundingClientRect();
      return video.top >= 0 && video.height >= 128 && button.getBoundingClientRect().bottom <= innerHeight;
    }), 'Show the whole video and both choices together at phone width');
    await echo.tap();
    await playback.getByRole('heading', { name: story[2].label, exact: true }).waitFor();
    assert.equal(await page.getByLabel('Audience copy').inputValue(), 'Which path would you take?');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(origin + base + '/canvas?revision=' + candidate);
    const guide = page.locator('[data-release-step]');
    await guide.locator('summary').click();
    assert.equal(await guide.getByRole('link', { name: guidance.label }).getAttribute('href'), guidance.href);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(store.projectDetails(project).listing.release_id, replacement);
    const changed = store.revisionWebBuild(project, candidate).build;
    assert.notDeepEqual(changed.files, build.files);
    assert.deepEqual(store.revisionWebBuild(project, repairedRevision).build.files, build.files);
    assert.equal(store.workbench.baseline(project, followup.split('/').at(-1)), null);
    assert.equal(store.workbench.baseline(project, audienceFinding.split('/').at(-1)).id, fromViewer.id);
  });

  await t.test('screens the frozen film under one approval before publishing it', { skip: !chrome }, async () => {
    const route = author + '/screen';
    const scope = { workspace: root, mode: 'mission', agentIds: [filmAssemblySpecialist.id, browserQaSpecialist.id], actions: ['build', 'test'] };
    const saved = store.playableFilms.draft(project);
    const scopeId = store.missions.saveScope(project, scope);
    const fields = { requestId: randomUUID(), version: String(saved.version), scopeId, profile: 'phone', revisionLabel: 'Phone screening' };
    assert.equal((await send(route)).status, 405);
    assert.equal((await send(route, fields, { auth: false })).status, 401);
    assert.equal((await send(route, { ...fields, scopeId: randomUUID() })).status, 409);
    assert.equal((await send(route, { ...fields, version: '1' })).status, 409);
    assert.equal((await send(route.replace(project, other), fields)).status, 409);
    await page.goto(origin + base);
    await page.getByRole('link', { name: 'Screen saved film' }).click();
    assert.equal(new URL(page.url()).hash, '#screen-saved-film');
    const formPanel = page.getByRole('heading', { name: 'Screen saved film' }).locator('..');
    const pageRequest = await formPanel.locator('[name=requestId]').inputValue();
    await page.getByLabel('Film title').fill('A title change awaiting save');
    await formPanel.getByLabel('Screening revision label').fill(fields.revisionLabel);
    await formPanel.getByRole('button', { name: 'Draft screening mission' }).click();
    await page.waitForURL('**/missions/*');
    const path = new URL(page.url()).pathname;
    assert.equal(await post(route, { ...fields, requestId: pageRequest }), path);
    assert.equal((await send(route, { ...fields, requestId: pageRequest, profile: 'desktop' })).status, 409);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByText('Saved playable film · Draft ' + saved.version, { exact: true }).click();
    await page.getByText('Follow the echo → The echo carries', { exact: true }).waitFor();
    const id = path.split('/').at(-1);
    const details = () => store.missions.details(project, id);
    assert.equal(details().state, 'draft');
    assert.deepEqual(details().tasks.map(task => task.action), ['build', 'test']);
    const recipe = JSON.parse(details().tasks[0].input).filmScreening;
    assert.equal(recipe.graph.title, title);
    assert.equal(await worker.tick(), false);
    assert.equal((await send(path + '/tasks/' + details().tasks[0].id + '/remove', {})).status, 409);
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await post(author, { ...form, title: 'Later film draft', version: saved.version, intent: 'save',
      'scene-s1-target-0': 's3', 'scene-s1-target-1': 's2' });

    async function step() {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      clock += 4000;
    }
    await step();
    await step();
    const screening = base + '/revisions/' + recipe.revisionId;
    const built = store.revisionWebBuild(project, recipe.revisionId).build;
    assert.equal(built.playableFilm.title, title);
    assert.equal(built.playableFilm.screening.draftVersion, saved.version);
    assert.deepEqual(built.files, build.files);
    assert.equal(details().tasks[1].delivery_id, null);
    await post(screening + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Approved the private cut.' });
    const tooEarly = await send(screening + '/publish', {});
    assert.equal(tooEarly.status, 409);
    assert.match(await tooEarly.text(), /passing film screening/u);
    const required = store.releaseGuide(project, recipe.revisionId);
    assert.equal(required.stage, 'screening');
    assert.equal(required.href, base + '/workbench/browser-qa?revision=' + recipe.revisionId);
    const preview = await (await send(screening + '/listing-preview')).text();
    assert.match(preview, /passing film screening/u);
    assert.ok(!preview.includes(screening + '/publish'));
    assert.equal(store.catalog().length, 0);

    await step();
    await step();
    assert.equal(details().complete, true);
    const report = store.browserQaJobs.get(project, details().tasks[1].delivery_id);
    assert.equal(report.outcome, 'passed', report.film.failure);
    assert.equal(report.revisionId, recipe.revisionId);
    assert.equal(store.releaseGuide(project, recipe.revisionId).stage, 'listing');
    assert.deepEqual([report.passed, report.total], [7, 7]);
    assert.ok((await (await send(screening + '/listing-preview')).text()).includes(screening + '/publish'));
    assert.ok(report.film.coverage.some(check => check.choice === 'Follow the echo' && check.target === story[2].label));
    await post(screening + '/publish', {});
    const [released] = store.catalog({ filter: 'film' });
    assert.equal(released.revision_id, recipe.revisionId);
    const releasedMedia = await send('/play-assets/' + released.id + '/media/' + renders[0].preview.id + '.mp4', undefined, { auth: false });
    assert.equal(createHash('sha256').update(Buffer.from(await releasedMedia.arrayBuffer())).digest('hex'), renders[0].preview.sha256);

    const yoloScope = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
    async function yoloDraft(revisionLabel) {
      const draft = await post(route, { ...fields, scopeId: yoloScope, requestId: randomUUID(),
        version: store.playableFilms.draft(project).version, revisionLabel });
      return () => store.missions.details(project, draft.split('/').at(-1));
    }
    const brokenPlayer = await yoloDraft('Screening with a misrouted choice');
    assert.equal(brokenPlayer().state, 'ready');
    misrouteScreening = true;
    await step();
    await step();
    misrouteScreening = false;
    await step();
    await step();
    const [, failedCheck] = brokenPlayer().tasks;
    const failed = store.browserQaJobs.get(project, failedCheck.delivery_id);
    assert.equal(failed.outcome, 'failed');
    assert.match(failed.film.failure, /Play The echo carries after choosing Restore the beacon/u);
    assert.ok(failed.finding_id);
    assert.equal((await send(base + '/workbench/' + failed.finding_id)).status, 200);
    const failedRevision = base + '/revisions/' + failed.revisionId;
    await post(failedRevision + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Checked the private clip.' });
    assert.equal((await send(failedRevision + '/publish', {})).status, 409);

    const yoloDetails = await yoloDraft('Screening with changed media');
    assert.equal(yoloDetails().state, 'ready');
    const brokenRecipe = JSON.parse(yoloDetails().tasks[0].input).filmScreening;
    await writeFile(sourceClip, Buffer.alloc(renders[0].preview.size));
    await step();
    await step();
    assert.equal(yoloDetails().tasks[0].run_state, 'failed');
    assert.equal(yoloDetails().tasks[1].delivery_id, null);
    assert.ok(!store.projectDetails(project).revisions.some(entry => entry.id === brokenRecipe.revisionId));
    await writeFile(sourceClip, after);

    const findingPath = base + '/workbench/' + failed.finding_id;
    const retestRoute = route + '?finding=' + failed.finding_id;
    const retestFields = revisionLabel => ({ scopeId: yoloScope, requestId: randomUUID(),
      version: store.playableFilms.draft(project).version, revisionLabel });
    async function saveChoices(firstTarget, secondTarget) {
      return post(author + '?finding=' + failed.finding_id, { ...form, intent: 'save',
        version: store.playableFilms.draft(project).version, 'scene-s1-target-0': firstTarget, 'scene-s1-target-1': secondTarget });
    }
    await saveChoices('s2', 's3');
    const rerouted = retestFields('Different ending');
    assert.equal((await send(retestRoute.replace(project, other), rerouted)).status, 404);
    assert.equal((await send(retestRoute, { ...rerouted, profile: 'desktop' })).status, 409);
    const wrongRetestPath = await post(retestRoute, rerouted);
    assert.equal(await post(retestRoute, rerouted), wrongRetestPath);
    assert.equal((await send(route, { ...rerouted, profile: 'phone' })).status, 409);
    const wrongRetest = () => store.missions.details(project, wrongRetestPath.split('/').at(-1));
    assert.equal(wrongRetest().state, 'ready');
    for (let taskUpdate = 0; taskUpdate < 4; taskUpdate++) await step();
    const wrongReport = store.browserQaJobs.get(project, wrongRetest().tasks[1].delivery_id);
    assert.equal(wrongReport.outcome, 'failed');
    assert.equal(wrongReport.film.failure, 'Restore the original check before retesting. ' + failed.film.failure);
    assert.equal(wrongReport.finding_id, failed.finding_id);
    assert.equal(wrongReport.profile, 'phone');

    // A standalone screening can pass a coherent alternate story. The linked
    // candidate still needs a pass against the original finding.
    const qaPath = await post(base + '/workbench/browser-qa', { intent: 'film', revisionId: wrongReport.revisionId, profile: 'phone' });
    const qaId = qaPath.split('/').at(-1);
    await post(qaPath + '/authorize', { mode: 'yolo', reviewed: store.missions.details(project, qaId).reviewKey });
    await step();
    await step();
    assert.equal(store.browserQaJobs.get(project, store.missions.details(project, qaId).tasks[0].delivery_id).outcome, 'passed');
    const wrongRevision = base + '/revisions/' + wrongReport.revisionId;
    await post(wrongRevision + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'The alternate cut plays.' });
    const linkedGate = await send(wrongRevision + '/publish', {});
    assert.equal(linkedGate.status, 409);
    assert.match(await linkedGate.text(), /original film retest/u);
    const waiting = await (await send(wrongRevision + '/listing-preview')).text();
    assert.match(waiting, /original film retest/u);
    assert.ok(!waiting.includes(wrongRevision + '/publish'));
    const qaLink = waiting.match(/href="([^"]+)">Review film checks/u)[1].replaceAll('&amp;', '&');
    assert.ok(qaLink.includes('finding=' + failed.finding_id));
    assert.equal((await send(qaLink)).status, 200);

    store.missions.saveScope(project, scope);
    await page.goto(origin + findingPath);
    await page.getByRole('link', { name: 'Edit film draft for this finding' }).click();
    await page.getByText(failed.film.failure, { exact: true }).waitFor();
    const branches = page.locator('[data-film-scene="s1"]').getByLabel('Goes to');
    await branches.nth(0).selectOption('s3');
    await branches.nth(1).selectOption('s2');
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft', exact: true }).click()]);
    const retestPanel = page.getByRole('heading', { name: 'Retest saved film' }).locator('..');
    assert.match(await retestPanel.textContent(), /Phone emulation/u);
    await retestPanel.getByLabel('Screening revision label').fill('Restored ending');
    await retestPanel.getByRole('button', { name: 'Draft screening retest' }).click();
    await page.waitForURL('**/missions/*');
    const retestPath = new URL(page.url()).pathname;
    const retestId = retestPath.split('/').at(-1);
    const retestMission = () => store.missions.details(project, retestId);
    assert.equal(retestMission().state, 'draft');
    assert.equal(await worker.tick(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByText(failed.film.failure, { exact: true }).waitFor();
    await post(retestPath + '/authorize', { mode: 'mission', reviewed: retestMission().reviewKey });
    for (let taskUpdate = 0; taskUpdate < 4; taskUpdate++) await step();
    const correction = store.browserQaJobs.get(project, retestMission().tasks[1].delivery_id);
    assert.equal(correction.outcome, 'passed', correction.film.failure);
    assert.deepEqual([correction.passed, correction.total], [7, 7]);
    assert.equal(correction.finding_id, failed.finding_id);
    assert.equal(correction.film.originalCheck, failed.film.failure);
    const correctedBuild = store.revisionWebBuild(project, correction.revisionId).build;
    assert.equal(correctedBuild.playableFilm.screening.baselineReport, failed.id);
    const history = store.workbench.details(project, failed.finding_id);
    assert.equal(history.baseline.id, failed.id);
    assert.deepEqual(history.retests.map(retest => [retest.revision_id, retest.result]),
      [[correction.revisionId, 'passed'], [wrongReport.revisionId, 'failed']]);
    const correctedRevision = base + '/revisions/' + correction.revisionId;
    assert.equal((await send(correctedRevision + '/publish', {})).status, 409);
    await post(correctedRevision + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'The original ending and all branches now pass.' });
    await post(correctedRevision + '/publish', {});
    const [correctedRelease] = store.catalog({ filter: 'film' });
    assert.equal(correctedRelease.revision_id, correction.revisionId);
    const publicJson = await (await send('/releases/' + correctedRelease.id + '/export', undefined, { auth: false })).text();
    assert.ok(!publicJson.includes(failed.finding_id) && !publicJson.includes(failed.id));
    const visitor = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    await visitor.goto(origin + '/releases/' + correctedRelease.id + '/play');
    const film = visitor.frameLocator('iframe');
    try {
      await startPhoneFilm(film, story[0].label);
      await film.getByRole('button', { name: 'Restore the beacon' }).tap({ timeout: 8000 });
    } catch (error) {
      const state = await film.locator('video').evaluate(media => ({ time: media.currentTime, duration: media.duration,
        paused: media.paused, ended: media.ended, readyState: media.readyState, error: media.error?.code,
        screenHidden: media.closest('section').hidden, status: document.querySelector('#playback-status').textContent }));
      throw new Error(`Could not advance the public film: ${JSON.stringify(state)}`, { cause: error });
    }
    await film.getByRole('heading', { name: 'The echo carries' }).waitFor();
    await visitor.close();
  });

  await t.test('renders the exact published opening and carries the approved teaser into launch and press', { skip: !chrome }, async () => {
    const [release] = store.catalog({ filter: 'film' });
    const correctedId = release.revision_id;
    const { build: correctedBuild } = store.revisionWebBuild(project, correctedId);
    const teaserPath = base + '/revisions/' + correctedId + '/teaser';
    const marketing = base + '/marketing';
    const kitPath = marketing + '/releases/' + release.id + '/export?format=zip';
    const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
      agentIds: [ffmpegSpecialist.id, specialistConsultant.id], actions: ['render', 'plan'] });
    await post(marketing + '/brief', { version: '0', audience: 'Interactive film viewers',
      positioning: 'A choice at a relay station', goal: 'Invite people to play the film' });
    assert.equal((await send(teaserPath, undefined, { auth: false })).headers.get('location'), '/studio/sign-in');
    assert.equal((await send(kitPath)).status, 404);

    await page.goto(origin + base);
    await page.locator('#revision-' + correctedId).getByRole('link', { name: 'Opening-scene teaser' }).click();
    const source = await page.locator('[name=source]').inputValue();
    const fields = { scopeId, source, requestId: randomUUID(), title: 'Changed opening', format: 'portrait', start: '0.15', end: '0.85' };
    assert.equal((await send(teaserPath, { ...fields, end: '45' })).status, 400);
    assert.equal((await send(teaserPath, { ...fields, source: 'changed' })).status, 409);
    assert.equal((await send(teaserPath.replace(project, other), fields)).status, 404);
    assert.equal((await send(teaserPath,{...fields,format:'unavailable'})).status,400);
    const failedPath = await post(teaserPath, fields);
    const failedId = failedPath.split('/').at(-1);
    await post(failedPath + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, failedId).reviewKey });
    const opening = correctedBuild.files.find(file => file.path === 'media/' + renders[0].preview.id + '.mp4');
    const clipPath = join(webStore, correctedBuild.id, opening.path);
    const openingBytes = await readFile(clipPath);
    await writeFile(clipPath, Buffer.alloc(opening.bytes));
    async function advance(steps) {
      for (let step = 0; step < steps; step++) {
        assert.equal(await worker.tick(), true);
        await runner.stop();
        clock += 4000;
      }
    }
    await advance(2);
    assert.equal(store.missions.details(project, failedId).tasks[0].run_state, 'failed');
    assert.deepEqual(store.content.playableTeasers(project, correctedId), []);
    await writeFile(clipPath, openingBytes);

    await page.getByLabel('Teaser title').fill('The signal splits · opening teaser');
    await page.getByLabel('Start in seconds').fill(fields.start);
    await page.getByLabel('End in seconds').fill(fields.end);
    const requestId = await page.locator('[name=requestId]').inputValue();
    await page.getByRole('button', { name: 'Draft teaser mission' }).click();
    await page.waitForURL('**/missions/*');
    const path = new URL(page.url()).pathname;
    assert.equal(await post(teaserPath, { ...fields, requestId, title: 'The signal splits · opening teaser' }), path);
    const mission = store.missions.details(project, path.split('/').at(-1));
    assert.match(await page.locator('main').innerText(), /Opening-scene excerpt/u);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await post(path + '/authorize', { mode: 'mission', reviewed: mission.reviewKey });
    await advance(2);
    const [render] = store.content.playableTeasers(project, correctedId);
    assert.deepEqual([render.width, render.height], [720, 1280]);
    assert.equal(render.playableTeaser.source.file.sha256, opening.sha256);
    assert.ok(Math.abs(render.durationSeconds - 0.7) < 0.08);
    await page.reload();
    await page.getByRole('link', { name: 'Review rendered teaser' }).click();
    const feedPath = await post(teaserPath,{...fields,format:'feed',requestId:randomUUID()});
    const feedMission = store.missions.details(project,feedPath.split('/').at(-1));
    await post(feedPath+'/authorize',{mode:'mission',reviewed:feedMission.reviewKey});
    await advance(2);
    const feed = store.content.playableTeasers(project,correctedId).find(v=>v.format==='feed');
    assert.deepEqual([feed?.width,feed?.height,feed?.playableTeaser.source.file.sha256],[1080,1350,opening.sha256]);
    const previewPath = base + '/content/renders/' + render.id + '/preview';
    const preview = await send(previewPath);
    const teaserBytes = Buffer.from(await preview.arrayBuffer());
    assert.equal(preview.status, 200);
    assert.equal(createHash('sha256').update(teaserBytes).digest('hex'), render.preview.sha256);
    assert.equal((await send(previewPath, undefined, { auth: false })).status, 401);
    const mediaPath = join(mediaStore, render.preview.id);
    const probe = await runFile(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', mediaPath]);
    assert.match(probe.stdout, /h264\s+aac/u);
    async function centerColor(input) {
      const { stdout } = await runFile(ffmpeg, ['-v', 'error', '-i', input, '-frames:v', '1', '-vf', 'crop=80:80,scale=1:1,format=rgb24',
        '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer' });
      return [...stdout];
    }
    const [color, sourceColor] = await Promise.all([centerColor(mediaPath), centerColor(clipPath)]);
    assert.equal(color.length, 3);
    assert.ok(color.every((channel, index) => Math.abs(channel - sourceColor[index]) <= 5));

    assert.equal((await send(base + '/revisions/' + revision.id + '/teaser/' + render.id + '/press', {})).status, 404);
    await page.locator('[data-opening-check]').click();
    const check = page.locator('dialog.opening-check');
    await check.getByText('What do you expect next?').waitFor({timeout:10000});
    assert.match(await check.getByRole('status').innerText(), /Muted · 0\.[67]/);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Draft press asset from teaser' }).click();
    await page.waitForURL('**/marketing?revision=*#media-*');
    const mediaId = new URL(page.url()).hash.slice('#media-'.length);
    assert.equal((await send(kitPath)).status, 404);
    assert.equal(store.marketing.launchSnapshot(project, correctedId, '1').revision.openingTeasers, undefined);
    assert.ok((await post(teaserPath + '/' + render.id + '/press', {})).endsWith('#media-' + mediaId));
    await page.locator('#media-' + mediaId).getByRole('button', { name: 'Approve press asset' }).click();
    await page.waitForURL('**/marketing?revision=*#media-*');
    assert.equal(store.marketing.launchSnapshot(project, revision.id, '1').revision.openingTeasers, undefined);

    const launch = await post(marketing + '/mission', { intent: 'launch-team', scopeId, requestId: randomUUID(),
      revisionId: correctedId, version: '1' });
    const launchId = launch.split('/').at(-1);
    await post(launch + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, launchId).reviewKey });
    await advance(10);
    assert.equal(launchPackets.length, 5);
    assert.ok(launchPackets.every(packet => packet.releaseEvidence.id === correctedId &&
      packet.releaseEvidence.openingTeasers[0].format === 'portrait' && packet.releaseEvidence.publiclyAvailable));
    assert.doesNotMatch(JSON.stringify(launchPackets), /The echo carries|Keep the beacon lit/u);
    const social = store.marketing.details(project).assets.find(asset => asset.mission_id === launchId && asset.channel === 'social');
    await post(marketing + '/assets/' + social.id + '/approve', { version: '1' });
    const versionId = store.marketing.details(project).media.find(asset => asset.id === mediaId).version_id;
    const placement = await post(marketing + '/launch', { requestId: randomUUID(), assetId: social.id,
      destination: 'Featured clip', day: '2027-01-20' });
    const placementId = placement.split('#placement-')[1];
    const placementPath = `${marketing}/launch/${placementId}`;
    await post(placementPath + '/prepare', { releaseId: release.id, [`press-${versionId}`]: 'yes' });
    const { campaign_id: campaignId } = store.launchPlan.handoff(project, placementId);
    const kit = await send(placementPath + '/press');
    assert.equal(kit.status, 200);
    const zipPath = join(root, 'teaser-press-kit.zip');
    await writeFile(zipPath, Buffer.from(await kit.arrayBuffer()));
    const archive = new Map();
    for await (const file of zipWebFiles(zipPath, 8, parts => parts.length <= 2)) {
      const chunks = [];
      for await (const chunk of file.chunks()) chunks.push(chunk);
      archive.set(file.path, Buffer.concat(chunks));
    }
    const manifest = JSON.parse(archive.get('press-kit.json'));
    assert.equal(manifest.releaseUrl, `${origin}/releases/${release.id}?campaign=${campaignId}`);
    assert.equal(manifest.destination.url, origin + '/releases/' + release.id + '/play');
    assert.deepEqual(manifest.copy.map(asset => asset.channel), ['social']);
    assert.equal(manifest.media[0].sha256, render.preview.sha256);
    assert.deepEqual(archive.get(manifest.media[0].path), teaserBytes);
  });
}

async function testOutcomeNote(t, { store, project, other, root, webStore, author, renders, origin, cookie, send, post, guidePackets, chrome, step, live, sound }) {
  const base = '/studio/projects/' + project;
  const { missions, playableFilms } = store;
  const form = { version: '0', title, opening: 's1', intent: 'review', revision: 'First signal',
    'scene-s1-choice-0': 'Call', 'scene-s1-target-0': 's2', 'scene-s1-choice-1': 'Listen', 'scene-s1-target-1': 's3',
    'scene-s1-wait': '2', 'scene-s1-seconds': '3', 'scene-s1-timing': 'after' };
  for (const [i, scene] of story.entries()) {
    form['scene-' + scene.id + '-label'] = scene.label;
    form['scene-' + scene.id + '-render'] = renders[i].id;
  }
  const play = await post(author, form);
  const original = play.split('/').at(-2);
  const review = base + '/revisions/' + original + '/outcomes';
  const originalBuild = store.revisionWebBuild(project, original).build;
  const manifest = webBuildFingerprint(originalBuild);
  const observation = 'The echo arrives too late <private>. Let it start as the shot changes.';
  const note = { requestId: randomUUID(), intent: 'note', route: 's1-s3-wait', manifest, observation };
  missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'], automaticToolSearch: true });
  const priorCount = missions.list(project).length;
  assert.ok((await (await send(play)).text()).includes(review));
  assert.equal((await send(review, note, { auth: false })).status, 401);
  assert.equal((await send(review.replace(project, other), note)).status, 404);
  for (const change of [{ route: 's1-s2-wait' }, { route: 's3-s1' }, { manifest: 'd'.repeat(64) }]) {
    assert.equal((await send(review, { ...note, ...change })).status, 409);
  }
  let page;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome });
    t.after(() => browser.close());
    page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(8000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + play);
    await page.getByRole('link', { name: 'Review outcomes' }).tap();
    await page.getByText(/Choose a path ·/u).tap();
    await Promise.all([page.waitForNavigation(), page.getByRole('link', { name: /No input · Listen/u }).tap()]);
    await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.readyState >= 1));
    const outcome = page.getByLabel('Selected outcome');
    assert.ok((await outcome.getAttribute('src')).endsWith('/' + renders[2].preview.id + '.mp4'));
    assert.equal(await outcome.locator('track').count(), 1);
    await page.getByLabel(/What did you notice/u).fill(observation);
    note.requestId = await page.locator('[name=requestId]').inputValue();
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save outcome note' }).tap()]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const link = await post(review, note);
  assert.equal(missions.list(project).length, priorCount);
  assert.equal(link, review + '?note=' + note.requestId);
  const before = store.canvasNote(project, note.requestId);
  assert.equal(before.filmOutcome.sha256, renders[2].preview.sha256);
  assert.equal(before.filmOutcome.trigger, 'wait');
  assert.equal(before.filmOutcome.to, story[2].label);
  assert.equal(store.filmOutcomeNotes(project, original).length, 1);
  assert.equal((await send(review, { ...note, route: 's1-s3' })).status, 409);
  assert.equal((await send(link.replace(project, other))).status, 404);
  assert.equal((await send(link + '&candidate=' + original)).status, 400);
  const html = await (await send(link)).text();
  assert.ok(html.includes(sound.cut + '#audio-cues'));
  assert.ok(html.includes('&lt;private&gt;') && !html.includes('<private>'));
  assert.ok((await (await send(base + '/canvas')).text()).includes(link));
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id, studioLead.id, ffmpegSpecialist.id], actions: ['plan', 'render'] };
  const scopeId = missions.saveScope(project, scope);
  const ask = { intent: 'ask', team: 'sound', requestId: randomUUID(), scopeId, teamPlan: 'yes' };
  assert.equal((await send(link, { ...ask, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(link, { ...ask, team: 'constructor' })).status, 400);
  assert.equal((await send(link, { ...ask, delay: '-1' })).status, 400);
  if (page) {
    await page.goto(origin + link);
    await page.getByLabel(/Sound and dialogue/u).check();
    assert.equal(await page.getByLabel('Later cue in seconds').inputValue(), '0.200');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    ask.requestId = await page.locator('form:has([value=ask]) [name=requestId]').inputValue();
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Draft review mission' }).tap()]);
  }
  const mission = await post(link, ask);
  if (page) assert.equal(new URL(page.url()).pathname, mission);
  assert.equal(await post(link, ask), mission);
  assert.equal((await send(link, { ...ask, team: 'edit' })).status, 409);
  assert.equal((await send(link, { ...ask, delay: '0.5' })).status, 409);
  const details = () => missions.details(project, mission.split('/').at(-1));
  assert.equal(details().state, 'draft');
  assert.match(details().goal, /0\.000 seconds and 0\.200 seconds/u);
  assert.deepEqual(details().tasks.map(task => task.specialist),
    ['Cinematics & Editorial Lead', 'Sound Effects Designer', 'Editor', 'Main Studio Agent']);
  assert.ok((await (await send(mission)).text()).includes(link));
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  for (const task of details().tasks) { await step(); await step(); }
  assert.ok(details().complete, JSON.stringify(details().tasks.map(task => task.last_error)));
  if (live) for (const task of details().tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 450));
    if (task.lead_proposal) t.diagnostic(JSON.stringify(JSON.parse(task.lead_proposal).options));
  }
  for (const packet of guidePackets) {
    assert.equal(packet.canvasReference.revisionId, original);
    assert.equal(packet.canvasReference.filmOutcome.trigger, 'wait');
    assert.equal(packet.canvasReference.filmOutcome.action, 'Listen');
    assert.equal(packet.canvasReference.filmOutcome.noteId, note.requestId);
  }
  assert.equal(guidePackets.at(-1).canvasReply.text, before.body);
  const options = JSON.parse(details().tasks.at(-1).lead_proposal).options;
  assert.deepEqual(options.map(item => item.title), ['Cue on the cut · 0.000 s', 'Cue after the cut · 0.200 s']);
  assert.ok(options.every((item, i) => item.tasks.length === 1 && item.tasks[0].action === 'plan' &&
    item.tasks[0].instructions.includes(i ? '0.200 s' : '0.000 s') && item.tasks[0].instructions.includes('controls untouched') &&
    item.goal.includes('same audible cue')));
  assert.ok((await (await send(link)).text()).includes(mission));
  const draft = author + '?outcome=' + note.requestId;
  assert.ok((await (await send(draft)).text()).includes('echo arrives too late'));
  assert.equal((await send(draft + '&version=1')).status, 400);
  const cutId = sound.cut.split('/').at(-1);
  const [cue] = store.content.details(project, cutId).audioCues;
  assert.equal(cue.at_ms, 200);
  await post(sound.cut + '/audio-cues/' + cue.id + '/save', { ...sound.cue, at: '0' });
  const render = await post(sound.cut + '/render', {});
  const job = missions.details(project, render.split('/').at(-1));
  await post(render + '/authorize', { mode: 'mission', reviewed: job.reviewKey });
  await step();
  await step();
  const [early] = store.content.renders(project, cutId);
  assert.equal(early.audioCues[0].at_ms, 0);
  assert.notEqual(early.preview.sha256, renders[2].preview.sha256);
  const edit = { ...form, version: '1', revision: 'Earlier signal', 'scene-s3-render': early.id };
  let revised;
  if (page) {
    await page.goto(origin + link);
    await page.getByRole('link', { name: 'Open current draft with note' }).tap();
    await page.locator('[name=scene-s3-render]').selectOption(early.id);
    await page.getByLabel('Revision label').fill(edit.revision);
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Create private revision' }).tap()]);
    revised = new URL(page.url()).pathname;
    await page.getByRole('link', { name: 'Compare with original outcome' }).tap();
  } else revised = (await post(draft, edit)).split('?')[0];
  const candidate = revised.split('/').at(-2);
  const target = link + '&candidate=' + candidate;
  const second = store.revisionWebBuild(project, candidate).build;
  const pair = { intent: 'compare', requestId: randomUUID(), route: 's1-s3-wait', manifest: webBuildFingerprint(second),
    criterion: 'Does the echo carry across the cut?' };
  assert.equal((await send(target, { ...pair, manifest })).status, 409);
  assert.equal((await send(link.replace(original, candidate))).status, 404);
  if (page) {
    await page.getByLabel(/Path in Earlier signal/u).selectOption(pair.route);
    await page.getByLabel('What should improve?').fill(pair.criterion);
    pair.requestId = await page.locator('form:has([value="compare"]) [name=requestId]').inputValue();
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Compare outcomes' }).tap()]);
    await page.waitForFunction(() => [...document.querySelectorAll('.outcome-review video')].filter(v => v.readyState >= 1).length === 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.ok((await page.getByLabel('Baseline outcome').getAttribute('src')).endsWith(renders[2].preview.id + '.mp4'));
    assert.ok((await page.getByLabel('Candidate outcome').getAttribute('src')).endsWith(early.preview.id + '.mp4'));
    for (const variant of ['candidate', 'baseline']) {
      const replay = page.getByRole('button', { name: 'Replay ' + variant });
      await replay.tap();
      assert.equal(await replay.getAttribute('aria-pressed'), 'true');
      await page.waitForFunction(() => {
        const playing = document.querySelector('[data-outcome-clip]:not([hidden]) video');
        return playing.currentTime > 0 && document.querySelector('[data-outcome-clip][hidden] video').paused;
      });
    }
  }
  const comparison = await post(target, pair);
  assert.equal((await send(target, { ...pair, route: 's1-s3' })).status, 409);
  assert.ok((await (await send(comparison)).text()).includes('The outcome video files differ.'));
  const result = await post(comparison, { verdict: 'candidate', observations: 'The cue lands at the cut.' });
  assert.equal(result, comparison);
  assert.equal(store.comparisons.forFilmNote(project, note.requestId)[0].verdict, 'candidate');
  const preferred = await (await send(comparison)).text();
  assert.ok(preferred.includes('Continue with Earlier signal') && preferred.includes('Film screening'));
  assert.ok(preferred.includes(base + '/revisions/' + candidate + '/listing-preview'));
  assert.ok(preferred.includes(base + '/marketing?revision=' + candidate + '#draft-copy'));
  assert.equal(store.comparisons.filmPair(project, pair.requestId).candidate.mode, 'after');
  assert.deepEqual(store.canvasNote(project, note.requestId), before);
  assert.equal(playableFilms.draft(project).version, 2);
  assert.equal((await send(revised.replace('/play', '/publish'), {})).status, 409);
  for (const build of [originalBuild, second]) {
    const html = await readFile(join(webStore, build.id, 'index.html'), 'utf8');
    for (const privateData of [note.requestId, 'echo arrives too late', pair.criterion, 'filmOutcome']) assert.ok(!html.includes(privateData));
  }
  assert.equal(store.catalog().length, 0);
  const experiments = [];
  if (!live) {
    const yolo = missions.saveScope(project, { ...scope, mode: 'yolo' });
    const askTiming = { intent: 'ask', team: 'timing', requestId: randomUUID(), scopeId: yolo };
    const timingPath = await post(link, askTiming);
    const timing = () => missions.details(project, timingPath.split('/').at(-1));
    assert.equal(timing().state, 'ready');
    assert.deepEqual(timing().tasks.map(task => task.specialist),
      ['Cinematics & Editorial Lead', 'Gameplay Designer', 'Playability Specialist']);
    for (const task of timing().tasks) { await step(); await step(); }
    assert.ok(timing().complete);
    assert.equal(guidePackets.at(-1).canvasReference.revisionId, original);
    assert.equal(await post(link, askTiming), timingPath);
    const check = await post(base + '/conversation/release-check', { scopeId: yolo, revisionId: original,
      key: store.releaseGuide(project, original).key });
    for (let i = 0; i < 4; i++) await step();
    const checkInTask = missions.details(project, check.split('/').at(-1)).tasks[1].id;
    for (const trigger of ['button', 'wait']) {
      const route = trigger === 'button' ? 's1-s3' : 's1-s3-wait';
      const id = randomUUID();
      await post(base + '/canvas', { id, scopeId: yolo, revisionId: original, source: 'web', checkInTask,
        route, manifest, brief: 'I reached the echo.' });
      for (let i = 0; i < 4; i++) await step();
      const plan = store.releaseExperiment(project, id);
      assert.ok(plan.path.includes(trigger === 'button' ? 'Choose “Listen”' : 'No input · Listen'));
      const edit = await (await send(author + '?outcome=' + id)).text();
      assert.ok(edit.includes(plan.question) && edit.includes(plan.change));
      const compare = review + '?note=' + id + '&candidate=' + candidate;
      const data = { ...pair, route, requestId: randomUUID(), experimentNoteId: id, criterion: plan.question };
      assert.equal((await send(compare, { ...data, experimentNoteId: note.requestId })).status, 409);
      const saved = await post(compare, data);
      const verdict = trigger === 'button' ? 'equivalent' : 'candidate';
      await post(saved, { verdict, observations: 'I checked the ' + trigger + ' transition.' });
      const discussion = missions.comparisonDiscussion(project, store.comparisons.get(project, data.requestId));
      const revisionId = trigger === 'wait' ? original : candidate;
      const location = await post(saved + '/plan', { requestId: randomUUID(), revisionId, scopeId: yolo,
        signature: discussion.signature, message: 'How can I clarify the transition?' });
      const fromMission = location.split('/').at(-1);
      for (let i = 0; i < 8; i++) await step();
      const finished = missions.details(project, fromMission);
      assert.ok(finished.complete, JSON.stringify(finished.tasks.map(task => [task.run_state, task.last_error])));
      assert.ok(finished.canvasReference.evidence.includes(trigger === 'button' ? 'Choose “Listen”' : 'No input · Listen'));
      const change = 'Sound effect starts ' + (trigger === 'button' ? 'earlier' : 'later') + ' in the selected version.';
      assert.equal(finished.canvasReference.recordedChanges[0], change);
      assert.deepEqual(discussion.evidence.recordedChanges[trigger === 'button' ? 1 : 0], finished.canvasReference.recordedChanges);
      const options = JSON.parse(finished.tasks.at(-1).lead_proposal).options;
      assert.ok(options.every(option => option.goal.includes(trigger === 'button' ? 'Choose “Listen” again.' : 'Wait without choosing')));
      const recheck = base + '/canvas?recheck=' + fromMission;
      const check = missions.experimentRecheck(project, fromMission);
      assert.equal(check.outcome.trigger, trigger);
      assert.equal(check.reference.revisionId, revisionId);
      const replay = await send(recheck);
      assert.equal(replay.status, 200, await replay.clone().text());
      const panel = (await replay.text()).split('aria-label="Check the unchanged version"')[1].split('</section>')[0];
      assert.ok(panel.includes(trigger === 'button' ? 'Choose “Listen” again.' : 'Wait without choosing'));
      assert.ok(!panel.includes(trigger === 'button' ? 'No input' : 'Choose “Listen” again.'));
      assert.equal((await send(recheck + '&route=s1-s2')).status, 400);
      let direction = randomUUID();
      if (page) {
        const room = base + '/canvas?comparison=' + data.requestId + '&revision=' + revisionId + '&discussion=' + fromMission;
        await page.goto(origin + room);
        const team = page.locator('.lc-discussion');
        assert.match(await team.innerText(), trigger === 'wait' ? /No input · Listen/u : /Choose “Listen”/u);
        assert.ok(!(await team.innerText()).includes('I checked the ' + trigger + ' transition.'));
        assert.equal(await page.locator('.lc').getAttribute('data-revision'), revisionId);
        const form = team.locator(trigger === 'wait' ? '[data-replay-craft]' : '[data-replay-edit]');
        const editor = form.locator('..').locator('summary');
        await editor.scrollIntoViewIfNeeded();
        await editor.tap({ timeout: 3000 });
        direction = await form.locator('[name=requestId]').inputValue();
        await form.locator('[name=brief]').fill('Keep the action. Check the echo.');
        await form.getByRole('button', { name: 'Save direction' }).tap();
        await form.getByText(/Continue with this edit/u).waitFor({ timeout: 5000 });
        const entry = team.locator('[data-saved-note="' + direction + '"]');
        await entry.waitFor({ timeout: 6000 });
        assert.match(await entry.innerText(), trigger === 'wait' ? /Editor\s+Keep the action/u : /Main Studio Agent\s+Keep the action/u);
        assert.match(await entry.innerText(), trigger === 'wait' ? /No input · Listen/u : /Choose “Listen”/u);
        assert.equal(page.url(), origin + room);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      const postDirection = { requestId: direction, fromMission, fromTask: finished.tasks.at(-1).id, option: '1',
        ...(trigger === 'wait' && { contributorTask: finished.tasks[1].id }),
        brief: 'Keep the action. Check the echo.', route: 's1-s2', revisionId: candidate };
      const target = await post(saved + '/direction', postDirection);
      assert.equal(await post(saved + '/direction', postDirection), target);
      assert.equal(target, base + '/revisions/' + revisionId + '/outcomes?note=' + direction);
      assert.equal(store.canvasNote(project, direction).filmOutcome.trigger, trigger);
      const source = store.releaseExperiment(project, direction);
      assert.equal(source.direction, postDirection.brief);
      assert.equal(source.contributor, trigger === 'wait' ? 'Editor' : undefined);
      if (trigger === 'wait') assert.equal(source.change, JSON.parse(finished.tasks.at(-1).lead_proposal).contribution.change);
      assert.equal(source.comparisonId, data.requestId);
      assert.ok(source.repeat.includes(check.instructions));
      const copy = await post(base + '/content?note=' + direction, { intent: 'copy' });
      const copyId = copy.split('/').at(-1);
      const scene = store.content.details(project, copyId);
      assert.equal(scene.audioCues[0].at_ms, trigger === 'button' ? 0 : 200);
      assert.equal(scene.captions.language, 'en');
      experiments.push({ id, comparisonId: data.requestId, trigger, verdict, direction, revisionId, fromMission, copyId,
        suggestion: source.change });
      if (trigger === 'wait') {
        const current = playableFilms.draft(project);
        const applied = await reviewTiming({ store, project, copy, cue: scene.audioCues[0], start: '0.100',
          page, origin, post, send, scopeId: yolo, step });
        const buttonCopy = base + '/content/cuts/' + experiments.at(-2).copyId;
        if (process.env.GAMEBRAIN_TEST_FILM_FEEDBACK_OPENBOT) {
          for (const task of missions.details(project, applied.missionId).tasks) t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 230));
        }
        assert.equal((await send(buttonCopy + '/cue-review', applied)).status, 409);
        const path = await post(copy + '/render', {});
        const draft = missions.details(project, path.split('/').at(-1));
        const [active] = store.reviewDirections(project, fromMission);
        assert.equal(active.work.id, draft.id);
        assert.equal(active.work.state, 'draft');
        assert.equal(active.work.next.specialist, draft.tasks[0].specialist);
        await post(path + '/authorize', { mode: 'yolo', reviewed: draft.reviewKey });
        await step();
        await step();
        const [replacement] = store.content.renders(project, copyId);
        assert.equal(replacement.audioCues[0].at_ms, 100);
        const discussion = base + '/canvas?comparison=' + data.requestId + '&revision=' + revisionId + '&discussion=' + fromMission;
        const scenePreview = base + '/content/renders/' + replacement.id + '/preview';
        const beforeAssembly = await (await send(discussion)).text();
        assert.ok(beforeAssembly.includes('href="' + scenePreview + '"') && !beforeAssembly.includes('Compare playable versions'));
        assert.equal((await send(scenePreview)).status, 200);
        const use = { intent: 'replace', renderId: replacement.id };
        assert.equal((await send(target, { ...use, renderId: early.id })).status, 404);
        assert.equal((await send(target, { ...use, route: 's1-s2' })).status, 409);
        assert.equal((await send(target, use, { auth: false })).status, 401);
        if (page) {
          await page.goto(origin + copy);
          await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Try the latest render in a private movie' }).tap()]);
        }
        const next = await post(target, use);
        if (page) assert.equal(page.url(), origin + next);
        const updated = store.outcomeRevision(project, replacement.id);
        assert.equal(next, target + '&candidate=' + updated);
        assert.ok((await (await send(copy)).text()).includes('Compare playable versions'));
        const result = await (await send(discussion)).text();
        assert.ok(result.includes('href="' + copy + '"') && result.includes('href="' + target + '&amp;candidate=' + updated + '"'));
        assert.ok(!result.includes(buttonCopy));
        const built = store.revisionWebBuild(project, updated).build;
        const paths = await filmOutcomes(built, createWebBuilds({ storageDirectory: webStore }));
        for (const key of ['s1-s3', 's1-s3-wait']) {
          const entry = paths.get(key);
          assert.equal(entry.to.sha256, replacement.preview.sha256);
          assert.equal(entry.to.captions.language, 'en');
          assert.equal(entry.reference.trigger, key.endsWith('wait') ? 'wait' : 'button');
        }
        assert.equal(paths.get('s1-s2').to.sha256, renders[1].preview.sha256);
        assert.deepEqual(playableFilms.draft(project), current);
        assert.equal(store.content.details(project, cutId).audioCues[0].at_ms, 0);
        const html = await readFile(join(webStore, built.id, 'index.html'), 'utf8');
        for (const secret of [postDirection.brief, direction, source.question, data.requestId]) assert.ok(!html.includes(secret));
        const compareId = page ? await page.locator('form:has([name=criterion]) [name=requestId]').inputValue() : randomUUID();
        if (page) {
          const choice = page.getByLabel(/Path in /u);
          assert.equal(await choice.inputValue(), '');
          assert.equal(await page.locator('[name=criterion]').inputValue(), source.question);
          await choice.selectOption(route);
          await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Compare outcomes' }).tap()]);
          assert.equal(page.url(), origin + base + '/comparisons/' + compareId);
          assert.ok((await page.locator('[data-experiment]').innerText()).includes('Wait without choosing'));
          assert.match(await page.locator('[data-saved-changes]').innerText({ timeout: 3000 }), /Sound effect starts 100 ms earlier · 0\.200 s → 0\.100 s/u);
          await page.locator('[data-cue-start="200"]').tap({ timeout: 3000 });
          await page.getByRole('button', { name: 'Replay candidate' }).tap();
          await page.locator('[data-cue-start="100"]').tap({ timeout: 3000 });
          assert.ok(await page.locator('[data-outcome-clip] video').first().evaluate(v => v.paused));
          assert.ok(await page.locator('[data-outcome-clip]').last().isVisible());
          await replayTiming(page, applied.missionId, '[data-outcome-clip] video');
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
        await post(next, { intent: 'compare', requestId: compareId, experimentNoteId: direction,
          criterion: source.question, manifest: webBuildFingerprint(built), route });
        assert.equal(store.comparisons.filmPair(project, compareId).candidate.trigger, 'wait');
        assert.equal(store.comparisons.get(project, compareId).verdict, null);
        assert.equal(store.catalog().length, 0);
        Object.assign(experiments.at(-1), { updated, renderId: replacement.id, compareId });
      }
    }
  }
  const backup = await mkdtemp(join(tmpdir(), 'gamebrain-outcome-restore-'));
  t.after(() => rm(backup, { recursive: true, force: true }));
  const state = join(backup, 'relocated');
  await backupStudio(root, join(backup, 'archive'));
  await restoreStudioBackup(join(backup, 'archive'), state);
  const recovered = openStudio(join(state, 'studio.sqlite'));
  try {
    const files = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
    for (const { id, comparisonId, trigger, verdict, direction, revisionId, fromMission, copyId, renderId, updated, compareId, suggestion } of experiments) {
      assert.equal(recovered.content.screeningCopy(project, direction), copyId);
      const [entry] = recovered.reviewDirections(project, fromMission);
      assert.equal(entry.noteId, direction);
      assert.equal(entry.outcome.trigger, trigger);
      assert.equal(entry.copyId, copyId);
      assert.equal(entry.result?.movieId, updated);
      const restored = recovered.releaseExperiment(project, direction);
      assert.equal(restored.change, suggestion);
      assert.equal(restored.contributor, trigger === 'wait' ? 'Editor' : undefined);
      assert.equal(restored.direction, 'Keep the action. Check the echo.');
      assert.equal(recovered.releaseExperiment(project, direction).latest?.id, compareId);
      if (updated) {
        const review = recovered.content.details(project, copyId).cueReview;
        assert.ok(review.complete && review.matches);
        assert.ok(recovered.content.matchesTimeline(renderId, review.snapshot));
        assert.equal(recovered.outcomeRevision(project, renderId), updated);
        await files.verify(recovered.revisionWebBuild(project, updated).build);
        const pair = recovered.comparisons.get(project, compareId);
        const selected = recovered.comparisons.filmPair(project, compareId);
        const plan = recovered.releaseExperiment(project, direction);
        const outcome = { before: { reference: recovered.canvasNote(project, direction).filmOutcome },
          after: { reference: selected.candidate } };
        assert.deepEqual(recovered.missions.comparisonChanges(project, pair, plan, outcome).moves,
          [{ name: 'Sound effect', starts: [200, 100] }]);
        assert.equal(recovered.missions.comparisonChanges(other, pair, plan, outcome), undefined);
        assert.equal(recovered.missions.comparisonChanges(project, pair, plan,
          { ...outcome, after: outcome.before }), undefined);
      }
      const plan = recovered.releaseExperiment(project, id);
      assert.equal(plan.latest.id, comparisonId);
      assert.equal(plan.latest.verdict, verdict);
      assert.equal(recovered.canvasNote(project, id).filmOutcome.trigger, trigger);
      assert.equal(recovered.comparisons.filmPair(project, comparisonId).candidate.trigger, trigger);
      assert.equal(recovered.canvasNote(project, direction).revision_id, revisionId);
      assert.equal(recovered.canvasNote(project, direction).filmOutcome.trigger, trigger);
      const check = recovered.missions.experimentRecheck(project, fromMission);
      assert.equal(check.outcome.trigger, trigger);
      assert.equal(check.reference.revisionId, revisionId);
    }
    assert.deepEqual(recovered.canvasNote(project, note.requestId), before);
    assert.equal(recovered.comparisons.get(project, pair.requestId).verdict, 'candidate');
    const saved = recovered.comparisons.filmPair(project, pair.requestId);
    for (const [id, ref] of [[original, before.filmOutcome], [candidate, saved.candidate]]) {
      const { build } = recovered.revisionWebBuild(project, id);
      await files.verify(build);
      const { to } = recordedOutcome(await filmOutcomes(build, files), ref);
      // Listen for the added 1600 Hz tone in the actual exported clips. The
      // underlying 490 Hz scene audio stays present in both windows.
      const { stdout } = await runFile(ffmpeg, ['-v', 'error', '-i', join(state, 'web-builds', build.id, to.clip),
        '-vn', '-t', '0.4', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'], { encoding: 'buffer' });
      function tone(offsetMs) {
        let x = 0, y = 0;
        for (let i = 0; i < 1280; i++) {
          const sample = stdout.readInt16LE((offsetMs * 16 + i) * 2);
          x += sample * Math.cos(i * Math.PI / 5);
          y += sample * Math.sin(i * Math.PI / 5);
        }
        return Math.hypot(x, y) / 1280;
      }
      const atCut = tone(40), delayed = tone(240);
      assert.ok(id === original ? delayed > 4 * atCut : atCut > 4 * delayed, JSON.stringify({ atCut, delayed }));
    }
  } finally { recovered.close(); }
}

async function testTimedFilm(t, { store, project, root, webStore, author, renders, origin, cookie, send, post, filmPackets, guidePackets, chrome, step, advanceEarly }) {
  const form = { version: '0', title, opening: 's1', intent: 'save', 'scene-s1-choice-0': 'Restore the beacon',
    'scene-s1-target-0': 's2', 'scene-s1-choice-1': 'Wait for the echo', 'scene-s1-target-1': 's3',
    'scene-s1-wait': '2', 'scene-s1-seconds': '2', 'scene-s1-timing': 'after' };
  for (const [i, { id, label }] of story.entries()) {
    form['scene-' + id + '-label'] = label;
    form['scene-' + id + '-render'] = renders[i].id;
  }
  for (const change of [{ wait: '3' }, { wait: '0' }, { timing: 'unknown' }, { seconds: '1' }, { seconds: '2.5' }, { seconds: '31' }]) {
    const [[key, value]] = Object.entries(change);
    assert.equal((await send(author, { ...form, ['scene-s1-' + key]: value })).status, 400);
  }
  const cycle = await send(author, { ...form, intent: 'review', revision: 'Loop', 'scene-s3-choice-0': 'Loop',
    'scene-s3-target-0': 's1', 'scene-s3-wait': '1', 'scene-s3-timing': 'during', 'scene-s3-seconds': '3' });
  assert.equal(cycle.status, 400);
  assert.match(await cycle.text(), /automatic loop/u);
  const { missions, playableFilms } = store;
  const scopeId = missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id, studioLead.id,
    ...(chrome ? [filmAssemblySpecialist.id, browserQaSpecialist.id] : [])], actions: chrome ? ['plan', 'build', 'test'] : ['plan'] });
  const base = '/studio/projects/' + project;
  const postId = randomUUID();
  const brief = 'Private note for the relay crew. Restore the beacon or wait for the echo.';
  store.postBrief(project, { id: postId, brief });
  const guide = creativeGuides.interactive;
  const team = await approved(await post(base + '/conversation/question/brief/' + postId, {
    requestId: randomUUID(), scopeId, delegate: 'interactive', teamPlan: 'yes', question: guide.question, focus: guide.focus,
    ...Object.fromEntries(guide.team.map(([id]) => ['role-' + id, 'yes']))
  }));
  const chosen = await post(base + '/missions/' + team.id + '/tasks/' + team.tasks.at(-1).id + '/proposal', { option: '0' });
  const selected = chosen.split('/').at(-1);
  const editor = author + '?fromPlan=' + selected;
  const followUp = await approved(chosen);
  assert.deepEqual(guidePackets.at(-1).canvasReply.filmOpening, followUp.canvasReplyPlan.filmOpening);
  assert.equal(guidePackets.at(-1).canvasReply.filmOpening.waitChoice, 2);
  let page;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome });
    t.after(() => browser.close());
    page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(7000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + chosen);
    await page.getByRole('link', { name: 'Open in playable film editor' }).tap();
    await page.waitForURL(origin + editor);
    const jump = page.getByRole('link', { name: /Edit scenes/u });
    assert.ok((await jump.boundingBox()).y < 812);
    await jump.tap();
    await page.waitForURL(origin + editor + '#film-scenes');
    assert.ok((await page.locator('#film-scenes').boundingBox()).y < 812);
    for (const [i, scene] of story.entries()) {
      const row = page.locator('[data-film-scene="' + scene.id + '"]');
      assert.equal(await row.getByLabel('Scene title').inputValue(), scene.label);
      const clip = row.getByLabel('Finished render');
      assert.equal(await clip.inputValue(), '');
      if (i !== 1) await clip.selectOption(renders[i].id);
    }
    const seconds = page.getByLabel('Decision time in seconds').first();
    assert.equal(await seconds.inputValue(), '5');
    await seconds.fill('2');
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).tap()]);
    assert.equal(await page.locator('#screen-saved-film').count(), 0);
    assert.equal(await page.getByRole('link', { name: /Rehearse saved/u }).count(), 0);
    await page.goto(origin + author + '?render=' + renders[1].id);
    assert.equal(await page.locator('[data-film-scene]').count(), 3);
    const destination = page.locator('[data-film-scene="s2"]');
    await destination.getByRole('button', { name: /Use .* here/u }).tap();
    assert.equal(await destination.getByLabel('Finished render').inputValue(), renders[1].id);
    assert.equal(playableFilms.draft(project).scenes[1].renderId, '');
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).tap()]);
    assert.equal(await page.locator('#screen-saved-film').count(), 1);
  } else await post(editor, form);
  assert.equal(playableFilms.draft(project).direction.missionId, selected);
  const version = chrome ? 2 : 1;
  assert.equal(playableFilms.rehearse(project, String(version)).direction, undefined);
  const fields = { version: String(version), scopeId, requestId: randomUUID(), direction: 'Keep the echo when the viewer waits.' };
  const expected = { next: 's3', seconds: 2, mode: 'after' };
  assert.deepEqual(playableFilms.rehearse(project, fields.version).scenes[0].timing, expected);
  assert.equal((await send(author + '/paths', fields)).status, 400);
  async function approved(path) {
    const details = () => missions.details(project, path.split('/').at(-1));
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    for (const task of details().tasks) { await step(); await step(); }
    assert.ok(details().complete, JSON.stringify(details().tasks.map(task => task.last_error)));
    return details();
  }
  const plan = await approved(await post(author + '/paths', { ...fields, lock: 'yes' }));
  const comparison = missions.filmPaths(project, plan.id);
  assert.ok(filmPackets.length >= 3 && filmPackets.every(p => p.filmPaths.scenes[0].timing.next === 's3'));
  for (const option of [comparison.A, comparison.B]) {
    assert.equal(option.graph.direction.missionId, selected);
    const rehearsal = playableFilms.rehearse(project, fields.version, option.links);
    assert.deepEqual(rehearsal.scenes[0].timing, expected);
  }
  if (!chrome) return t.diagnostic('Set GAMEBRAIN_TEST_CHROMIUM to rehearse and screen both timed versions.');
  let failedHold;
  const savedPlans = new Map();
  for (const [i, mode] of ['after', 'during'].entries()) {
    await page.goto(origin + author);
    const opening = page.locator('[data-film-scene="s1"]');
    assert.equal(await opening.getByLabel('If the viewer does nothing').inputValue(), '2');
    assert.equal(await opening.getByLabel('Decision time in seconds').inputValue(), '2');
    await opening.getByLabel('When to show choices').selectOption(mode);
    if (mode === 'during') {
      await opening.getByLabel('Choice 3', { exact: true }).fill('Listen again');
      await opening.getByLabel('Goes to').nth(2).selectOption('s1');
    }
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).click()]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(playableFilms.draft(project).version, i + version);
    await page.goto(origin + author + '/rehearse?version=' + (i + version));
    const video = page.locator('video');
    const timer = page.locator('#choice-timer');
    const moreTime = page.getByLabel('Give me unlimited time to choose');
    await page.getByRole('button', { name: 'Start film' }).tap();
    await timer.waitFor();
    assert.match(await timer.textContent(), /Wait for the echo/u);
    if (mode === 'after') {
      await moreTime.check();
      await page.waitForTimeout(2250);
      assert.equal(await page.locator('#scene-title').textContent(), story[0].label);
      assert.ok(await timer.isHidden());
      await moreTime.uncheck();
    } else {
      await video.evaluate(v => v.pause());
      await page.getByRole('button', { name: 'Restore the beacon' }).tap();
      assert.match(await timer.textContent(), /Your choice · Restore/u);
      await video.evaluate(v => v.play());
    }
    await page.getByRole('heading', { name: story[i ? 1 : 2].label }).waitFor();
    await page.getByRole('heading', { name: 'The end' }).waitFor();
    async function screen(revisionLabel, finding) {
      const path = await post(author + '/screen' + (finding ? '?finding=' + finding : ''),
        { scopeId, version: String(i + version), requestId: randomUUID(), ...(finding ? {} : { profile: 'phone' }), revisionLabel });
      const mission = await approved(path);
      const evidence = await (await send(path)).text();
      assert.ok(evidence.includes(brief));
      assert.ok(evidence.includes(i ? 'differ from the plan' : 'match the plan'));
      return store.browserQaJobs.get(project, mission.tasks[1].delivery_id);
    }
    const report = await screen('Test ' + mode);
    const { build } = store.revisionWebBuild(project, report.revisionId);
    const source = playableFilms.origin(project, report.revisionId);
    assert.equal(source.id, selected);
    assert.equal(source.version, version + i);
    assert.equal(source.fromIdea, 0);
    savedPlans.set(report.revisionId, source);
    const html = await readFile(join(webStore, build.id, 'index.html'), 'utf8');
    assert.ok(html.includes('Restore the beacon'));
    for (const privateValue of [brief, 'Private note', selected, team.id, postId, 'filmOpening']) {
      assert.ok(!html.includes(privateValue), 'The player must exclude private planning evidence.');
    }
    assert.equal(report.outcome, 'passed', report.film.failure);
    assert.deepEqual([report.passed, report.total], [8 + i, 8 + i]);
    if (mode === 'during') assert.ok(report.film.coverage.some(check =>
      check.choice === 'Listen again' && check.target === story[0].label));
    assert.deepEqual(report.film.coverage.filter(check => check.withoutInput),
      [{ scene: story[0].label, target: story[2].label, withoutInput: true, seconds: 2, mode }]);
    assert.ok(report.film.coverage.some(check => check.choice === 'Restore the beacon' && check.target === story[1].label));
    advanceEarly(mode);
    const early = await screen('Early cut ' + mode);
    advanceEarly(null);
    assert.equal(early.outcome, 'failed');
    assert.ok(early.finding_id);
    if (mode === 'after') {
      failedHold = early;
      assert.deepEqual(JSON.parse(early.film.checkKey), ['no-input', 's1', 's3', 'after', 2]);
      assert.match(early.film.failure, /without input/u);
    } else {
      assert.match(early.film.failure, /choosing Restore the beacon/u);
      const changed = await screen('Cannot replace the missing hold', failedHold.finding_id);
      assert.equal(changed.outcome, 'failed');
      assert.equal(changed.film.failure, 'Restore the original check before retesting. ' + failedHold.film.failure);
    }
  }
  // Only the old screenings have a frozen recipe. A direct revision from
  // before the upgrade must not be attributed by matching the scene labels.
  const direct = await post(author, { ...form, version: String(version + 1), intent: 'review', revision: 'Older direct cut' });
  const key = direct.split('/').at(-2);
  assert.equal(playableFilms.origin(project, key).id, selected);
  const backup = await mkdtemp(join(tmpdir(), 'gamebrain-timed-origin-'));
  t.after(() => rm(backup, { recursive: true, force: true }));
  await backupStudio(root, join(backup, 'archive'));
  await restoreStudioBackup(join(backup, 'archive'), join(backup, 'restored'));
  const file = join(backup, 'restored', 'studio.sqlite');
  const old = new DatabaseSync(file);
  try { old.exec('DROP TABLE playable_origin; PRAGMA user_version = 87;'); }
  finally { old.close(); }
  const upgraded = openStudio(file);
  try {
    for (const [revision, prior] of savedPlans) assert.deepEqual(upgraded.playableFilms.origin(project, revision), prior);
    assert.equal(upgraded.playableFilms.origin(project, key), undefined);
    assert.equal(upgraded.playableFilms.draft(project).direction.missionId, selected);
  } finally { upgraded.close(); }
}

async function testFilmTeam(t, { store, project, other, root, author, renders, origin, cookie, send, post, model, filmPackets, chrome, step }) {
  const save = { version: '0', title, opening: 's1', intent: 'save' };
  for (const [index, scene] of story.entries()) {
    save['scene-' + scene.id + '-label'] = scene.label;
    save['scene-' + scene.id + '-render'] = renders[index].id;
  }
  await post(author, save);
  const saved = store.playableFilms.draft(project);
  assert.equal((await send(author + '/rehearse?version=1')).status, 400);
  const scope = { workspace: root, agentIds: [specialistConsultant.id], actions: ['plan'], mode: 'mission' };
  const route = author + '/paths';
  const fields = { version: '1', requestId: randomUUID(), scopeId: store.missions.scope(project).id,
    direction: 'Make the choice hinge on whether to risk a radio call or trust the echo. Write concise, distinct actions.' };
  assert.equal((await send(route, fields)).status, 409);
  fields.scopeId = store.missions.saveScope(project, scope);
  assert.equal((await send(route, fields, { auth: false })).status, 401);
  assert.equal((await send(route, { ...fields, version: '0' })).status, 409);
  assert.equal((await send(route.replace(project, other), fields)).status, 409);
  const mission = await post(route, fields);
  assert.equal(await post(route, fields), mission);
  assert.equal((await send(route, { ...fields, direction: 'Changed' })).status, 409);
  const id = mission.split('/').at(-1);
  const details = () => store.missions.details(project, id);
  const compare = route + '?mission=' + id;
  assert.equal(details().state, 'draft');
  assert.deepEqual(details().tasks.map(s => s.specialist), ['Screenwriter', 'Film Director', 'Creative Director']);
  assert.match(await (await send(mission)).text(), /Two lights\. One chance\./u);
  assert.equal((await send(compare)).status, 409);
  assert.equal((await send(mission + '/tasks/' + details().tasks[0].id + '/remove', {})).status, 409);
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  for (const i of [0, 1, 2]) {
    await step();
    await step();
    const task = details().tasks[i];
    assert.equal(task.run_state, 'completed', task.answer || task.last_error);
    if (model) t.diagnostic(model + ' · ' + task.specialist + ' · ' + task.answer);
  }
  assert.equal(details().complete, true);
  if (!model) {
    assert.equal(filmPackets.length, 3);
    assert.equal(filmPackets[0].filmPaths.scenes[0].excerpt, story[0].caption);
    assert.doesNotMatch(JSON.stringify(filmPackets[1]), /The warning|Break radio silence/u);
    assert.equal(filmPackets[2].filmPaths.A.name, 'The warning');
    assert.equal(filmPackets[2].filmPaths.A.links.s1[0].next, 's2');
    assert.equal(filmPackets[2].filmPaths.B.name, 'Risk the silence');
    assert.ok(!JSON.stringify(filmPackets).includes(renders[0].id));
  }
  const comparison = store.missions.filmPaths(project, id);
  assert.match(await (await send(mission)).text(), /Compare film choices/u);
  assert.equal((await send(compare)).status, 200);
  assert.equal((await send(compare, undefined, { auth: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(compare.replace(project, other))).status, 404);
  assert.equal((await send(author + '?mission=' + id + '&option=bad')).status, 400);
  for (const key of ['A', 'B']) {
    const query = '?mission=' + id + '&option=' + key;
    const player = await send(author + '/rehearse' + query);
    assert.equal(player.status, 200);
    const html = await player.text();
    for (const render of renders) assert.ok(html.includes(render.id + '/preview') && html.includes(render.id + '/captions'));
    assert.equal((await send(author + query)).status, 200);
    assert.equal((await send(author + '/rehearse' + query.replace(id, randomUUID()))).status, 404);
  }
  assert.deepEqual(store.playableFilms.draft(project), saved);
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(8000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + author);
    await page.getByLabel('Film title').fill('Unsaved');
    assert.ok(await page.getByRole('button', { name: 'Draft film team mission' }).isDisabled());
    await page.getByRole('link', { name: fields.direction }).click();
    await page.getByRole('link', { name: 'Compare film choices' }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    for (const key of ['A', 'B']) {
      const [preview] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Rehearse ' + key }).click()]);
      await preview.getByRole('button', { name: 'Start film' }).click();
      for (const [i, choice] of comparison[key].links.s1.entries()) {
        if (i) await preview.getByRole('button', { name: 'Start over' }).click();
        await preview.getByRole('button', { name: choice.label }).click();
        await preview.getByRole('heading', { name: 'The end' }).waitFor();
        assert.equal(await preview.locator('track').evaluate(track => track.track.cues?.[0]?.text), story.find(s => s.id === choice.next).caption);
      }
      await preview.close();
    }
    await page.getByRole('link', { name: 'Edit B', exact: true }).click();
    assert.equal(await page.getByRole('link', { name: /Rehearse saved/ }).count(), 0);
    assert.equal(await page.locator('[name="scene-s1-choice-0"]').inputValue(), comparison.B.links.s1[0].label);
    assert.deepEqual(store.playableFilms.draft(project), saved);
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).click()]);
  } else {
    const selected = { ...save, version: '1' };
    for (const [index, { label, next }] of comparison.B.links.s1.entries()) {
      selected['scene-s1-choice-' + index] = label;
      selected['scene-s1-target-' + index] = next;
    }
    await post(author, selected);
  }
  const latest = store.playableFilms.draft(project);
  assert.equal(latest.version, 2);
  assert.deepEqual(latest.scenes[0].choices, comparison.B.links.s1);
  assert.equal((await send(compare)).status, 409);
  assert.equal((await send(author + '/rehearse?mission=' + id + '&option=B')).status, 409);
  assert.equal((await send(author + '/rehearse?version=2')).status, 200);
  if (!model) {
    const lockedFields = { ...fields, requestId: randomUUID(), version: '2', lock: 'yes' };
    const locked = await post(route, lockedFields);
    const lockedId = locked.split('/').at(-1);
    assert.equal((await send(route, { ...fields, version: '2', requestId: lockedFields.requestId })).status, 409);
    const lockedMission = store.missions.details(project, lockedId);
    await post(locked + '/authorize', { mode: 'mission', reviewed: lockedMission.reviewKey });
    for (let i = 0; i < 6; i++) await step();
    const versions = store.missions.filmPaths(project, lockedId);
    assert.equal(versions.locked, true);
    assert.equal(versions.recommend, 'B');
    for (const option of [versions.A, versions.B]) {
      assert.deepEqual(option.links.s1.map(c => c.next), latest.scenes[0].choices.map(c => c.next));
    }
    const corrected = filmPackets.filter(packet => packet.correction);
    assert.equal(corrected.length, 1);
    assert.match(corrected[0].correction, /distinct choice labels/u);
    assert.equal(corrected[0].filmPaths.A, undefined);
    assert.deepEqual(store.playableFilms.draft(project), latest);
  }
  const another = await post(route, { ...fields, requestId: randomUUID(), version: '2' });
  const reviewed = store.missions.details(project, another.split('/').at(-1)).reviewKey;
  const scopeId = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.equal((await send(another + '/authorize', { mode: 'mission', reviewed })).status, 409);
  const yolo = await post(route, { ...fields, requestId: randomUUID(), version: '2', scopeId });
  const missionId = yolo.split('/').at(-1);
  assert.equal(store.missions.details(project, missionId).state, 'ready');
  await post(author, { ...save, version: '2', title: 'New edit' });
  await step();
  assert.equal(store.missions.details(project, missionId).tasks[0].run_state, 'failed');
  assert.match(store.missions.details(project, missionId).tasks[0].last_error, /same saved scenes/u);
  assert.equal((await send(author + '/paths?mission=' + missionId)).status, 409);
  assert.equal(store.catalog().length, 0);
}
