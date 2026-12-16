import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles, libraryReferenceLoader } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createVoiceRunner, voiceSpecialist } from '../src/voice-runner.mjs';

const execute = promisify(execFile);
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const ffmpeg = (args, options) => execute(executable, ['-nostdin', '-v', 'error', ...args], { timeout: 15_000, ...options });
const espeak = process.env.GAMEBRAIN_TEST_ESPEAK;
const kokoroPython = process.env.GAMEBRAIN_TEST_KOKORO_PYTHON;
const kokoroModelDir = process.env.GAMEBRAIN_TEST_KOKORO_MODEL_DIR;
const providerId = 'FixtureVoice1234567890';
const key = 'elevenlabs-contract-key-for-fixture';
const script = 'Attention & welcome. The signal station is open.';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

for (const provider of ['elevenlabs', 'espeak', 'kokoro']) {
  test(`${provider} voice takes go from reviewed script to private audio, Library pin and verified cut`, async t => {
    if (provider === 'espeak' && !espeak) return t.skip('Set GAMEBRAIN_TEST_ESPEAK to verify a native speech render.');
    if (provider === 'kokoro' && !kokoroPython && !kokoroModelDir) return t.skip('Set the test Kokoro interpreter and model directory.');
    const tools = await Promise.all([execute(executable, ['-encoders']), execute(probe, ['-version'])])
      .catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
    if (!tools || !/\blibmp3lame\b/u.test(tools[0].stdout) || !/\blibx264\b/u.test(tools[0].stdout)) {
      if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The voice test needs FFmpeg, FFprobe, libmp3lame and libx264.');
      return t.skip('Voice test needs FFmpeg, FFprobe, libmp3lame and libx264.');
    }
    const root = await mkdtemp(join(tmpdir(), 'gamebrain-voice-'));
    const source = join(root, 'inbox');
    const storageDirectory = join(root, 'review-media');
    const libraryDirectory = join(root, 'library');
    const scratchRoot = join(root, 'scratch');
    const accessKey = 'gamebrain-audio-login-fixture';
    const store = openStudio(join(root, 'studio.sqlite'));
    const libraryFiles = createLibraryFiles({ sourceDirectory: source, storageDirectory: libraryDirectory });
    const reviewMedia = createReviewMedia({ storageDirectory });
    const requests = [];
    const writingCalls = [];
    const spokenLines = 'The relay is listening.';
    let invalidScript = false;
    let returnedMp3;
    let providerFailure = false;
    const keyFile = join(root, 'voice.key');
    const voice = createVoiceRunner({ jobs: store.voiceJobs, scratchRoot, reviewMedia, ffmpeg: executable, probe,
      loadReference: libraryReferenceLoader(store.library, libraryFiles),
      ...(provider === 'espeak' ? { espeak } : provider === 'kokoro' ? { kokoroPython, kokoroModelDir }
        : { keyFile, allowedVoices: JSON.stringify([{ id: providerId, name: 'Narrator fixture' }]),
        async request(url, options) {
          requests.push({ url: url.href, options });
          return providerFailure ? new Response('Credential details must not be shown.', { status: 503 })
            : new Response(returnedMp3, { headers: { 'Content-Type': 'audio/mpeg' } });
        } })
    });
    const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, executable, probe });
    const writer = createLocalTextRunner({ jobs: store.ollamaJobs, backend: { provider: 'ollama', model: 'screenwriter-fixture',
      async installedDigest() { return '3'.repeat(64); },
      async complete(request) {
        writingCalls.push(request);
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(
          invalidScript ? { script: spokenLines, instructions: 'Use a different script.' } : { script: spokenLines }) } };
      } } });
    const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, voice, ffmpeg: film, localText: writer });
    const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles });
    let now = Date.now();
    const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    t.after(async () => {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      await runner.stop();
      store.close();
      await rm(root, { recursive: true, force: true });
    });

    await mkdir(source);
    await ffmpeg(['-f', 'lavfi', '-i', 'color=blue:s=160x120:r=30:d=4.2', '-c:v', 'libx264', '-threads', '1', '-an', join(source, 'film.mp4')]);
    if (provider === 'elevenlabs') {
      await writeFile(keyFile, `${key}\n`, { mode: 0o600 });
      const mp3 = join(root, 'fixture.mp3');
      await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=660:r=44100:d=0.8', '-c:a', 'libmp3lame', '-b:a', '128k', mp3]);
      returnedMp3 = await readFile(mp3);
    }
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    let cookie = '';
    function send(path, { fields, method = fields ? 'POST' : 'GET', anonymous = false, range } = {}) {
      return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
        headers: { Origin: origin, Cookie: anonymous ? '' : cookie, ...(range ? { Range: range } : {}) } });
    }
    async function post(path, fields) {
      const response = await send(path, { fields });
      assert.equal(response.status, 303, await response.text());
      return response.headers.get('location');
    }

    const login = await send('/studio/sign-in', { fields: { key: accessKey } });
    cookie = login.headers.get('set-cookie').split(';')[0];
    const projectFields = { title: 'Signal station', creator: 'Fixture', media: 'film', description: 'Original film fixture.' };
    const project = store.createProject(projectFields);
    const other = store.createProject(projectFields);
    const base = `/studio/projects/${project}`;
    const page = `${base}/content/voice`;
    const mode = provider === 'elevenlabs' ? 'yolo' : 'mission';
    store.missions.saveScope(project, { workspace: root, mode, agentIds: [voiceSpecialist.id, ffmpegSpecialist.id], actions: ['render'] });
    const selection = provider === 'elevenlabs' ? `${provider}:${providerId}`
      : provider === 'kokoro' ? 'kokoro:af_sarah' : 'espeak:en-us';
    const fields = { title: 'Welcome to the station', voice: selection, script };
    assert.match(await (await send(page)).text(), new RegExp(selection, 'u'));
    assert.match(await (await send(`${base}/team/voice-specialist`)).text(), /content\/voice">Voice takes/u);
    assert.equal((await send(page, { fields: { ...fields, voice: 'elevenlabs:not-allowed' } })).status, 409);

    async function dispatch(path, extra = {}) {
      const missionId = path.split('/').at(-1);
      await post(`${path}/authorize`, { mode, reviewed: store.missions.details(project, missionId).reviewKey, ...extra });
      assert.equal(await worker.tick(), true);
      await runner.stop();
      now += 4000;
      assert.equal(await worker.tick(), true);
      return store.missions.details(project, missionId).tasks[0];
    }

    const file = 'station-voice.txt';
    const reviewedScript = `${script}\n`;
    await writeFile(join(source, file), reviewedScript);
    const libraryScript = await post('/studio/library/assets', { title: 'Station narration', file, label: 'Approved opening' });
    const [scriptAsset, scriptId] = libraryScript.split('#version-');
    const fromLibrary = { title: fields.title, voice: selection, referenceId: scriptId };
    assert.equal((await send(page, { fields: fromLibrary })).status, 404);
    await post(`${scriptAsset}/versions/${scriptId}/pin`, { projectId: project });
    assert.equal((await send(`/studio/projects/${other}/content/voice`, { fields: fromLibrary })).status, 404);
    assert.equal((await send(page, { fields: { ...fromLibrary, script } })).status, 400);
    assert.match(await (await send(page)).text(), /Station narration · Approved opening/u);
    const mission = await post(page, fromLibrary);
    await writeFile(join(source, file), 'This later wording must stay out of the approved take.');
    const laterScript = await post(`${scriptAsset}/versions`, { file, label: 'Later opening' });
    const laterId = laterScript.split('#version-')[1];
    await post(`${scriptAsset}/versions/${laterId}/pin`, { projectId: project });
    const missionHtml = await (await send(mission)).text();
    assert.match(missionHtml, /Attention &amp; welcome/u);
    assert.match(missionHtml, /Station narration · Approved opening/u);
    assert.match(missionHtml, new RegExp(sha256(reviewedScript), 'u'));
    assert.doesNotMatch(missionHtml, /This later wording/u);
    assert.doesNotMatch(missionHtml, new RegExp(key, 'u'));
    assert.equal(await worker.tick(), false);
    const paid = provider === 'elevenlabs' ? { providerCredits: 'elevenlabs' } : {};
    if (provider === 'elevenlabs') {
      assert.match(missionHtml, /Send the reviewed script to ElevenLabs and use credits/u);
      const reviewed = store.missions.details(project, mission.split('/').at(-1)).reviewKey;
      const denied = await send(`${mission}/authorize`, { fields: { mode, reviewed } });
      assert.equal(denied.status, 409);
      assert.equal(await worker.tick(), false);
      assert.equal(requests.length, 0);
    }
    const completed = await dispatch(mission, paid);
    assert.equal(completed.run_state, 'completed', completed.answer);
    if (provider === 'elevenlabs') {
      assert.match(await (await send(mission)).text(), /ElevenLabs generation authorized for this take/u);
      assert.equal(requests.length, 1);
      const { url, options } = requests[0];
      assert.equal(url, `https://api.elevenlabs.io/v1/text-to-speech/${providerId}?output_format=mp3_44100_128`);
      assert.equal(options.headers['xi-api-key'], key);
      assert.equal(options.redirect, 'error');
      assert.deepEqual(JSON.parse(options.body), { text: reviewedScript, model_id: 'eleven_multilingual_v2' });
    }

    const [take] = store.content.voiceTakes(project);
    assert.equal(take.voice.provider, provider);
    if (provider === 'kokoro') {
      assert.equal(take.voice.id, 'af_sarah');
      assert.match(take.articulation, /^[.pfuoaesn]{1,288}$/u);
      assert.ok(take.playbackMs > 500);
      assert.equal(take.cues, undefined);
    }
    assert.equal(take.scriptSource.id, scriptId);
    assert.equal(take.scriptSource.sha256, sha256(reviewedScript));
    const preview = `${page}/${take.id}/preview`;
    assert.equal((await send(preview, { anonymous: true, method: 'HEAD' })).status, 401);
    assert.equal((await send(`/studio/projects/${other}/content/voice/${take.id}/preview`)).status, 404);
    assert.equal((await send(preview, { range: 'bytes=0-2' })).status, 206);
    const response = await send(preview);
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    const recording = Buffer.from(await response.arrayBuffer());
    assert.equal(sha256(recording), take.audio.sha256);
    if (returnedMp3) assert.deepEqual(recording, returnedMp3);
    assert.deepEqual(store.content.renders(project), []);

    const asset = await post(`${page}/${take.id}/library`, {});
    assert.equal(await post(`${page}/${take.id}/library`, {}), asset);
    const [assetPath, versionId] = asset.split('#version-');
    assert.match(await (await send(assetPath)).text(), /Source voice mission/u);
    assert.deepEqual(await readFile(join(libraryDirectory, versionId)), recording);
    const cut = await post(`${base}/content/cuts`, { title: 'Private cut', format: 'landscape' });
    const unrelated = await post(`/studio/projects/${other}/content/cuts`, { title: 'Unrelated cut', format: 'landscape' });
    assert.equal((await send(`${unrelated}/narration`, { fields: { versionId } })).status, 409);
    const clip = await post('/studio/library/assets', { title: 'Picture', file: 'film.mp4', label: 'Original' });
    const [clipAsset, clipId] = clip.split('#version-');
    await post(`${clipAsset}/versions/${clipId}/pin`, { projectId: project });
    await post(`${cut}/clips`, { versionId: clipId, start: '0', end: '1' });
    await post(`${cut}/narration`, { versionId });
    const renderMission = await post(`${cut}/render`, {});
    assert.match(await (await send(renderMission)).text(), /Narration · .*Welcome to the station/u);
    await post(`${cut}/narration`, { versionId: '' });
    const cutTask = await dispatch(renderMission);
    assert.equal(cutTask.run_state, 'completed', cutTask.answer);
    const [render] = store.content.renders(project);
    assert.equal(render.narration.version_id, versionId);
    assert.equal(render.narration.sha256, take.audio.sha256);
    assert.ok(Math.abs(render.durationSeconds - 1) < 0.15);
    const mp4 = join(storageDirectory, render.preview.id);
    const { stdout: decoded } = await ffmpeg(['-i', mp4, '-map', '0:a:0', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 1024 * 1024 });
    let peak = 0;
    for (let offset = 0; offset + 1 < decoded.length; offset += 2) peak = Math.max(peak, Math.abs(decoded.readInt16LE(offset)));
    assert.ok(peak > 1000, 'The silent source clip should now carry the approved narration.');
    await post(`${base}/revisions`, { label: 'Voice proof', destination: 'watch', filmRenderId: render.id, notes: 'Review the narrated cut.' });
    const [revision] = store.projectDetails(project).revisions;
    assert.deepEqual(Buffer.from(await (await send(`${base}/revisions/${revision.id}/preview/media`)).arrayBuffer()), await readFile(mp4));
    assert.equal((await send(`${base}/revisions/${revision.id}/publish`, { fields: {} })).status, 409);
    assert.equal((await send(`${assetPath}/versions/${versionId}/preview`)).status, 200);

    const removed = await post(page, fromLibrary);
    store.library.unpin(project, scriptId);
    assert.equal((await send(`${removed}/authorize`, { fields: { mode, ...paid,
      reviewed: store.missions.details(project, removed.split('/').at(-1)).reviewKey } })).status, 404);
    assert.equal(await worker.tick(), false);
    store.library.pin(project, scriptAsset.split('/').at(-1), scriptId);
    const tampered = await post(page, fromLibrary);
    await writeFile(join(libraryDirectory, scriptId), Buffer.alloc(Buffer.byteLength(reviewedScript), 'x'));
    const rejected = await dispatch(tampered, paid);
    assert.equal(rejected.run_state, 'failed');
    assert.match(rejected.answer, /stored file no longer matches/u);
    assert.equal(requests.length, provider === 'elevenlabs' ? 1 : 0);

    if (provider === 'elevenlabs') {
      providerFailure = true;
      const failed = await dispatch(await post(page, fields), paid);
      assert.equal(failed.run_state, 'failed');
      assert.match(failed.answer, /Check provider usage/u);
      assert.doesNotMatch(failed.answer, /Credential details/u);
      assert.equal(await worker.tick(), false);
      assert.equal(requests.length, 2);
      assert.equal(store.content.voiceTakes(project).length, 1);
    }
    providerFailure = false;
    await writeFile(join(libraryDirectory, scriptId), reviewedScript);
    const narrated = await post(`${base}/content/cuts`, { title: 'Station opening', format: 'landscape' });
    await post(`${narrated}/clips`, { versionId: clipId, start: '0', end: '4' });
    await post(`${narrated}/narration`, { versionId });
    await post(`${narrated}/captions`, { label: 'English', language: 'en', cues: '00:00.000 --> 00:03.000\nWelcome to the station.' });
    const narratedRoute = narrated + '/narrated-render';
    const narratedFields = { voice: selection, referenceId: scriptId, requestId: randomUUID(),
      scopeId: store.missions.scope(project).id };
    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    async function draftNarrationOnPhone(cutPath, fields, { section, sourceLabel, sourceId, voiceLabel, button }) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      try {
        const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await phone.context().addCookies([{ name, value, url: origin }]);
        await phone.goto(origin + cutPath);
        await phone.getByText(section).tap();
        const form = phone.locator('form[action$="/narrated-render"]');
        const visibleForm = form.filter({ has: phone.getByRole('button', { name: button, exact: true }) });
        fields.requestId = await visibleForm.locator('[name="requestId"]').inputValue();
        await visibleForm.getByLabel(sourceLabel).selectOption(sourceId);
        await visibleForm.getByLabel(voiceLabel).selectOption(selection);
        await visibleForm.getByRole('button', { name: button, exact: true }).tap();
        await phone.waitForURL('**/missions/*');
        assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
        return new URL(phone.url()).pathname;
      } finally { await browser.close(); }
    }
    const narratedMission = chrome && provider === 'elevenlabs'
      ? await draftNarrationOnPhone(narrated, narratedFields, { section: 'Record a script and render this cut',
        sourceLabel: 'Library script', sourceId: scriptId, voiceLabel: 'Voice', button: 'Draft narrated cut' })
      : await post(narratedRoute, narratedFields);
    assert.equal(await post(narratedRoute, narratedFields), narratedMission);
    assert.equal((await send(narratedRoute, { fields: { ...narratedFields, referenceId: laterId } })).status, 409);
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const [recordTask, renderTask] = details(narratedMission).tasks;
    assert.deepEqual([recordTask.agent_id, renderTask.agent_id], [voiceSpecialist.id, ffmpegSpecialist.id]);
    assert.equal((await send(`${narratedMission}/tasks/${recordTask.id}/remove`, { fields: {} })).status, 409);
    const oldClip = store.content.details(project, narrated.split('/').at(-1)).clips[0];
    await post(`${narrated}/captions`, { clear: 'yes' });
    await post(`${narrated}/clips/${oldClip.id}/trim`, { start: '0', end: '0.2' });
    assert.equal(await post(narratedRoute, narratedFields), narratedMission);
    const sent = requests.length;
    if (provider === 'elevenlabs') {
      const denied = await send(`${narratedMission}/authorize`, { fields: { mode, reviewed: details(narratedMission).reviewKey } });
      assert.equal(denied.status, 409);
      assert.equal(await worker.tick(), false);
      assert.equal(requests.length, sent);
    }
    const voiceTask = await dispatch(narratedMission, paid);
    assert.equal(voiceTask.run_state, 'completed', voiceTask.answer);
    assert.equal(details(narratedMission).tasks[1].run_state, null);
    async function finishTask(path, position = 1) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      now += 4000;
      await worker.tick();
      return details(path).tasks[position];
    }
    const rendered = await finishTask(narratedMission);
    assert.equal(rendered.run_state, 'completed', rendered.answer ?? rendered.last_error);
    const generated = store.content.voiceTake(project, voiceTask.delivery_id);
    const [withNarration] = store.content.renders(project, narrated.split('/').at(-1));
    assert.deepEqual(withNarration.generatedNarration, { taskId: voiceTask.id, audio: generated.audio, durationSeconds: generated.durationSeconds });
    assert.equal(generated.scriptSource.id, scriptId);
    assert.ok(Math.abs(withNarration.durationSeconds - 4) < 0.15);
    assert.equal(withNarration.captions.cues[0].text, 'Welcome to the station.');
    assert.equal(store.content.details(project, narrated.split('/').at(-1)).narration.version_id, versionId);
    assert.equal(requests.length, sent + (provider === 'elevenlabs' ? 1 : 0));
    assert.ok(rendered.film_roundtable_revision);
    const generatedRevision = `${base}/revisions/${rendered.film_roundtable_revision}`;
    assert.equal((await send(`${generatedRevision}/publish`, { fields: {} })).status, 409);
    assert.equal((await send(`${generatedRevision}/preview/media`, { anonymous: true, method: 'HEAD' })).status, 401);
    assert.deepEqual(Buffer.from(await (await send(`${generatedRevision}/preview/media`)).arrayBuffer()),
      await readFile(join(storageDirectory, withNarration.preview.id)));
    await post(`${generatedRevision}/review`, { reviewer: 'Screening', decision: 'accepted', evidence: 'Reviewed narration, picture and captions.' });
    await post(`${generatedRevision}/publish`, {});
    const [narratedRelease] = store.catalog();
    const released = await send(`/releases/${narratedRelease.id}/watch/media`, { anonymous: true });
    assert.equal(released.status, 200);
    assert.equal(sha256(Buffer.from(await released.arrayBuffer())), withNarration.preview.sha256);

    const short = await post(narratedRoute, { ...narratedFields, requestId: randomUUID() });
    const preserved = await dispatch(short, paid);
    assert.equal(preserved.run_state, 'completed', preserved.answer);
    const blocked = await finishTask(short);
    assert.equal(blocked.run_state, 'failed');
    assert.match(blocked.last_error, /narration is longer than the reviewed cut/u);
    assert.equal(blocked.film_roundtable_revision, null);
    assert.equal((await send(`${page}/${preserved.delivery_id}/preview`)).status, 200);

    const savedBrief = 'Introduce the station relay in one short line without explaining its history.';
    const briefId = store.postBrief(project, { id: randomUUID(), brief: savedBrief });
    // Return to the same cut to try another voice direction. The first
    // revision is already released and must keep its exact narrated media.
    const briefCut = narrated;
    await post(`${briefCut}/clips/${oldClip.id}/trim`, { start: '0', end: '4' });
    const briefRoute = briefCut + '/narrated-render';
    const briefFields = () => ({ voice: selection, briefId, requestId: randomUUID(), scopeId: store.missions.scope(project).id });
    assert.doesNotMatch(await (await send(briefCut)).text(), /Write and narrate from a Canvas brief/u);
    assert.equal((await send(briefRoute, { fields: briefFields() })).status, 409);
    store.missions.saveScope(project, { workspace: root, mode,
      agentIds: [voiceSpecialist.id, ffmpegSpecialist.id, specialistConsultant.id], actions: ['render', 'plan'] });
    assert.equal((await send(briefRoute, { fields: { ...briefFields(), referenceId: scriptId } })).status, 400);
    if (provider === 'elevenlabs') {
      const before = requests.length;
      assert.equal((await send(briefRoute, { fields: briefFields() })).status, 409);
      assert.equal(requests.length, before);
      assert.equal(writingCalls.length, 0);
    } else {
      const requested = briefFields();
      assert.match(await (await send(briefCut)).text(), /Write and narrate from a Canvas brief/u);
      const briefMission = chrome ? await draftNarrationOnPhone(briefCut, requested, { section: 'Write and narrate from a Canvas brief',
        sourceLabel: 'Canvas brief', sourceId: briefId, voiceLabel: 'Local voice', button: 'Draft brief-to-cut mission' })
        : await post(briefRoute, requested);
      assert.equal(await post(briefRoute, requested), briefMission);
      const laterBriefId = store.postBrief(project, { id: randomUUID(), brief: 'Later instruction: write about a lighthouse.' });
      assert.equal((await send(briefRoute, { fields: { ...requested, briefId: laterBriefId } })).status, 409);
      const draftTasks = details(briefMission).tasks;
      assert.deepEqual(draftTasks.map(task => task.agent_id), [specialistConsultant.id, voiceSpecialist.id, ffmpegSpecialist.id]);
      assert.equal(draftTasks[0].specialist, 'Screenwriter');
      assert.match(await (await send(briefMission)).text(), /Spoken lines from the Screenwriter task/u);
      assert.equal(await worker.tick(), false);
      const writing = await dispatch(briefMission);
      assert.equal(writing.run_state, 'completed', writing.answer);
      assert.equal(writing.answer, spokenLines);
      assert.equal(JSON.parse(writingCalls[0].messages[1].content).canvasBrief, savedBrief);
      assert.equal(JSON.parse(writingCalls[0].messages[1].content).cut.durationSeconds, 4);
      assert.equal(details(briefMission).tasks[1].run_state, null);
      const recordingTask = await finishTask(briefMission);
      assert.equal(recordingTask.run_state, 'completed', recordingTask.answer);
      const exactTake = store.content.voiceTake(project, recordingTask.delivery_id);
      assert.deepEqual(exactTake.scriptHandoff, { taskId: writing.id, sha256: sha256(spokenLines) });
      const clipTask = await finishTask(briefMission, 2);
      assert.equal(clipTask.run_state, 'completed', clipTask.answer);
      const [briefRender] = store.content.renders(project, briefCut.split('/').at(-1));
      assert.deepEqual(briefRender.generatedNarration.audio, exactTake.audio);
      assert.ok(clipTask.film_roundtable_revision);
      const { revisions } = store.projectDetails(project);
      const previous = revisions.find(row => row.id === rendered.film_roundtable_revision);
      const latest = revisions.find(row => row.id === clipTask.film_roundtable_revision);
      assert.equal(previous.label, 'Narrated cut · Station opening');
      assert.equal(latest.label, previous.label + ' · 2');
      const firstMovie = await send(`/releases/${narratedRelease.id}/watch/media`, { anonymous: true });
      assert.equal(sha256(Buffer.from(await firstMovie.arrayBuffer())), withNarration.preview.sha256);
      assert.equal(await post(briefRoute, requested), briefMission);
      assert.match(await (await send(base)).text(), /The relay is listening/u);
      assert.equal((await send(`${base}/revisions/${clipTask.film_roundtable_revision}/publish`, { fields: {} })).status, 409);

      invalidScript = true;
      const invalid = await post(briefRoute, briefFields());
      const rejectedScript = await dispatch(invalid);
      assert.equal(rejectedScript.run_state, 'failed');
      assert.match(rejectedScript.answer, /valid spoken script/u);
      assert.equal(await worker.tick(), false);
      assert.ok(details(invalid).tasks.slice(1).every(task => task.run_state === null));
    }
    assert.deepEqual(await readdir(scratchRoot), []);
  });
}
