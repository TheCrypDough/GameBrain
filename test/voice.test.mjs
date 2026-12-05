import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles, libraryReferenceLoader } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createVoiceRunner, voiceSpecialist } from '../src/voice-runner.mjs';

const execute = promisify(execFile);
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const ffmpeg = (args, options) => execute(executable, ['-nostdin', '-v', 'error', ...args], { timeout: 15_000, ...options });
const espeak = process.env.GAMEBRAIN_TEST_ESPEAK;
const providerId = 'FixtureVoice1234567890';
const key = 'elevenlabs-contract-key-for-fixture';
const script = 'Attention & welcome. The signal station is open.';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

for (const provider of ['elevenlabs', 'espeak']) {
  test(`${provider} voice takes go from reviewed script to private audio, Library pin and verified cut`, async t => {
    if (provider === 'espeak' && !espeak) return t.skip('Set GAMEBRAIN_TEST_ESPEAK to verify a native speech render.');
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
    let returnedMp3;
    let providerFailure = false;
    const keyFile = join(root, 'voice.key');
    const voice = createVoiceRunner({ jobs: store.voiceJobs, scratchRoot, reviewMedia, ffmpeg: executable, probe,
      loadReference: libraryReferenceLoader(store.library, libraryFiles),
      ...(provider === 'espeak' ? { espeak } : { keyFile, allowedVoices: JSON.stringify([{ id: providerId, name: 'Narrator fixture' }]),
        async request(url, options) {
          requests.push({ url: url.href, options });
          return providerFailure ? new Response('Credential details must not be shown.', { status: 503 })
            : new Response(returnedMp3, { headers: { 'Content-Type': 'audio/mpeg' } });
        } })
    });
    const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, executable, probe });
    const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, voice, ffmpeg: film });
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
    await ffmpeg(['-f', 'lavfi', '-i', 'color=blue:s=160x120:r=30:d=1.2', '-c:v', 'libx264', '-threads', '1', '-an', join(source, 'film.mp4')]);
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
    const selection = provider === 'elevenlabs' ? `${provider}:${providerId}` : 'espeak:en-us';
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
    assert.deepEqual(await readdir(scratchRoot), []);
  });
}
