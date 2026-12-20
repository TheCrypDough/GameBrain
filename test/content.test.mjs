import assert from 'node:assert/strict';
import { discussFilmObservation, filmCheckReply, filmObservationReply, replayTiming, reviewTiming, runFilmCheck, timingReply } from '../fixtures/film/repeat-review.mjs';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { createFilmRunner, cutFrameCount, ffmpegSpecialist } from '../src/film-runner.mjs';
import { roundtableTeam, studioLead } from '../src/lead-review.mjs';
import { revisionReply } from '../fixtures/revision-discussion.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { marketingChannels } from '../src/marketing-store.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const execute = promisify(execFile);
const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const ffmpeg = (args, options) => execute(executable, ['-nostdin', '-v', 'error', ...args], { timeout: 15000, ...options });
const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('the picture clock follows shared cut boundaries and covers the last timed cue', () => {
  for (const fps of [24, 30]) {
    for (let frame = 1; frame <= 3600; frame++) {
      const milliseconds = Math.round(1000 * frame / fps);
      assert.equal(cutFrameCount(milliseconds, fps), frame);
      assert.equal(cutFrameCount(milliseconds, fps, false), frame);
    }
  }
  assert.equal(cutFrameCount(417, 24), 10);
  assert.equal(cutFrameCount(418, 24, false), 10);
  assert.equal(cutFrameCount(418, 24), 11);
  assert.equal(cutFrameCount(2573, 24), 62);
});

test('renders the approved timeline and publishes a verified captioned cut after acceptance', async t => {
  const encoders = await Promise.all([execute(executable, ['-encoders']), execute(probe, ['-version'])])
    .catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (!encoders || !/\blibx264\b/u.test(encoders[0].stdout) || !/\blibvpx-vp9\b/u.test(encoders[0].stdout)) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('The FFmpeg integration test requires ffprobe, libx264 and libvpx-vp9.');
    return t.skip('FFmpeg integration needs ffprobe, libx264 and libvpx-vp9.');
  }

  const root = await mkdtemp(join(tmpdir(), 'gamebrain-content-'));
  const sourceDirectory = join(root, 'library-in');
  const scratchRoot = join(root, 'render-work');
  const storageDirectory = join(root, 'review-media');
  const accessKey = 'local-film-editor-fixture';
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ sourceDirectory, storageDirectory });
  const workerRunner = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, executable, probe });
  const modelProposals = [];
  const launchPackets = [];
  const storyboardPackets = [];
  const feedbackPackets = [];
  const feedbackModel = process.env.GAMEBRAIN_TEST_FILM_FEEDBACK_OPENBOT;
  const checkModel = testChromium && process.env.GAMEBRAIN_TEST_FILM_RECHECK_OPENBOT;
  const discussion = checkModel && createOpenBotTextBackend({ scratchRoot: join(root, 'recheck'),
    backend: createOllamaBackend({ model: checkModel }) });
  const editorial = feedbackModel && createOpenBotTextBackend({ scratchRoot: join(root, 'editorial'),
    backend: createOllamaBackend({ model: feedbackModel }) });
  const liveModel = process.env.GAMEBRAIN_TEST_FILM_ROUNDTABLE_LM_STUDIO;
  const tokenFile = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const live = liveModel && createLmStudioModel({ model: liveModel, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: live?.provider ?? editorial?.provider ?? 'ollama', model: live?.model ?? editorial?.model ?? 'fixture-film-leads',
    async installedDigest() { return live ? live.installedDigest() : editorial ? editorial.installedDigest() : 'a'.repeat(64); },
    ...discussion,
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      if (packet.missionGoal?.startsWith('Review one timing change')) return timingReply(packet, request, editorial);
      if (packet.releaseObservation || packet.releaseBriefing) return filmObservationReply(packet);
      if (packet.canvasReference?.source?.endsWith('· Revision comparison')) return revisionReply(packet, request, discussion);
      if (packet.canvasReference?.source === 'First report') {
        assert.doesNotMatch(JSON.stringify(packet), /private viewer observation/iu);
        if (editorial) return editorial.complete(request);
        const content = packet.crew ? { editor: 'timing', 'sound-effects-designer': 'clarity' }
          : packet.assignments ? { repeat: 'timing', vary: 'clarity', change: 'Use a lower volume.', recommendation: 2,
            rationale: request.format.properties.rationale.enum[2] }
          : { focus: 'timing', ...(packet.delegatedTask.previous && { change: 'Use a lower volume.' }) };
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
      }
      if (['Repeat report', 'Creator observation'].includes(packet.canvasReference?.source)) return filmCheckReply(packet);
      if (packet.sourcePost?.author === 'Creator') {
        feedbackPackets.push(packet);
        assert.match(request.messages[0].content, /listen with sound on/u);
        assert.doesNotMatch(request.messages[0].content, /with sound off/u);
        if (editorial) return editorial.complete(request);
        const content = JSON.stringify(packet.crew ? Object.fromEntries(packet.crew.map(member =>
          [member.id, feedbackPackets.length === 1 ? 'Review 0.950 s post-cut as ' + member.role : 'Review chime placement as ' + member.role])) : request.format.required.includes('viewer')
          ? { viewer: feedbackPackets.length === 3 ? 'Invent a third time at 0.825 s.' : 'The later chime answers the cut.', risk: 'The early chime could feel like a warning.' }
          : request.format.required.includes('edit') ? { edit: 'Move the chime later.', keep: 'Keep the same picture.' }
            : { listen: 'anticipation', replay: 'reverse' });
        return { complete: true, message: { role: 'assistant', content } };
      }
      if (packet.storyboard) {
        const artist = request.messages[0].content.includes('Storyboard Artist');
        storyboardPackets.push({ artist, packet });
        return { complete: true, message: { role: 'assistant', content: artist ? 'Hold on the monitor before the lamp comes on.'
          : 'Check that the cut shows the monitor before the lamp and that the change is readable.' } };
      }
      if (packet.assignments) modelProposals.push({ packet, format: request.format });
      if (packet.releaseEvidence) launchPackets.push(packet);
      if (live) return live.complete(request);
      let content = 'Check the pacing and caption timing against the owner brief.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        const task = instructions => ({ assignment: 1, action: 'render', instructions });
        content = JSON.stringify({ recommendation: 1, rationale: 'Check accessibility before submitting.',
          options: [
            { title: 'Screen for accessibility', goal: 'Open a captioned preview.', tradeoff: 'Inspect caption timing first.',
              tasks: [task('Render the saved cut and use the captions for review.')] },
            { title: 'Screen for pacing', goal: 'Verify the shot transition.', tradeoff: 'Pay attention to the cut points first.',
              tasks: [task('Render the saved cut for a pacing review.')] }
          ] });
      }
      if (packet.channel) content = JSON.stringify({ title: packet.channel + ' for the screening',
        copy: 'Watch the brief captioned screening and share your impressions.' });
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg: workerRunner, localText });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles, webBuilds });
  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(sourceDirectory);
  await Promise.all([
    ffmpeg(['-f', 'lavfi', '-i', 'color=red:s=320x240:r=24:d=1.5', '-f', 'lavfi', '-i', 'sine=f=440:r=44100:d=1.5',
      '-c:v', 'libx264', '-threads', '1', '-c:a', 'aac', join(sourceDirectory, 'red.mp4')]),
    ffmpeg(['-f', 'lavfi', '-i', 'color=blue:s=240x320:r=25:d=1.5', '-an',
      '-c:v', 'libvpx-vp9', '-threads', '1', join(sourceDirectory, 'blue.webm')]),
    ffmpeg(['-f', 'lavfi', '-i', 'sine=f=310:r=48000:d=0.3', '-f', 'lavfi', '-i', 'sine=f=660:r=48000:d=1.2',
      '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1', join(sourceDirectory, 'score.wav')]),
    ffmpeg(['-f', 'lavfi', '-i', 'sine=f=880:r=44100:d=0.8', join(sourceDirectory, 'effect.wav')]),
    ffmpeg(['-f', 'lavfi', '-i', 'sine=f=520:r=48000:d=1.5', join(sourceDirectory, 'narration.wav')])
  ]);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  function send(path, { fields, authenticated = true, method = fields ? 'POST' : 'GET', range } = {}) {
    return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: authenticated ? cookie : '', ...(range ? { Range: range } : {}) } });
  }
  async function post(path, fields) {
    const response = await send(path, { fields });
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }

  const login = await send('/studio/sign-in', { fields: { key: accessKey } });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Launch trailer', media: 'film', creator: 'Fixture', description: 'Two clips with different formats.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-local-ffmpeg/u);

  const cut = await post(`${base}/content/cuts`, { title: 'Festival preview', format: 'portrait' });
  const cutId = cut.split('/').at(-1);
  async function importAsset(title, file) {
    const location = await post('/studio/library/assets', { title, file, label: 'Camera original' });
    const [asset, versionId] = location.split('#version-');
    return { versionId, path: `${asset}/versions/${versionId}` };
  }
  const red = await importAsset('Red scene', 'red.mp4');
  const blue = await importAsset('Blue scene', 'blue.webm');
  assert.equal((await send(`${cut}/clips`, { fields: { versionId: red.versionId, start: '0.2', end: '1' } })).status, 409);
  await post(`${red.path}/pin`, { projectId: project });
  await post(`${blue.path}/pin`, { projectId: project });
  await post(`${cut}/clips`, { versionId: blue.versionId, start: '0.2', end: '1' });
  await post(`${cut}/clips`, { versionId: red.versionId, start: '0.2', end: '1.1' });
  const [first, second] = store.content.details(project, cutId).clips;
  await post(`${cut}/clips/${second.id}/up`, {});
  assert.equal((await send(`${cut}/render`, { fields: {} })).status, 409);
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  const cues = 'WEBVTT\n\n00:00.100 --> 00:00.720\nRed & <hot>\n\n00:01.000 --> 00:01.600\nBlue room';
  const track = { label: 'English captions', language: 'en', cues };
  assert.equal((await send(cut.replace(project, other) + '/captions', { fields: track })).status, 404);
  assert.equal((await send(`${cut}/captions`, { fields: { ...track, cues: '00:01.000 --> 00:00.500\nBackwards' } })).status, 400);
  await post(`${cut}/captions`, { ...track, cues: '00:00.000 --> 00:02.000\nAfter the cut.' });
  assert.equal((await send(`${cut}/render`, { fields: {} })).status, 409);
  await post(`${cut}/captions`, track);
  const score = await importAsset('Relay score', 'score.wav');
  const effect = await importAsset('Relay chime', 'effect.wav');
  const narration = await importAsset('Relay voice', 'narration.wav');
  const mixPath = cut + '/audio-cues';
  const music = { versionId: score.versionId, kind: 'music', at: '0.45', start: '0.3', end: '1.25', level: '65',
    fadeIn: '0.2', fadeOut: '0.15' };
  assert.equal((await send(mixPath, { fields: music })).status, 409);
  for (const asset of [score, effect, narration]) await post(asset.path + '/pin', { projectId: project });
  assert.equal((await send(mixPath, { fields: { ...music, fadeOut: '1' } })).status, 400);
  assert.equal((await send(mixPath, { fields: { ...music, level: '101' } })).status, 400);
  await post(mixPath, { ...music, at: '1.3' });
  const [musicCue] = store.content.details(project, cutId).audioCues;
  const editMusic = mixPath + '/' + musicCue.id + '/save';
  assert.equal((await send(editMusic.replace(project, other), { fields: music })).status, 404);
  assert.equal((await send(`${cut}/render`, { fields: {} })).status, 409);
  await post(editMusic, music);
  await post(mixPath, { versionId: effect.versionId, kind: 'effect', at: '0.7', start: '0.1', end: '0.45', level: '45', fadeIn: '0', fadeOut: '0' });
  await post(cut + '/narration', { versionId: narration.versionId });
  const approvedMix = store.content.details(project, cutId).audioCues.map(cue => ({ ...cue }));
  assert.deepEqual(approvedMix.map(cue => [cue.kind, cue.at_ms]), [['music', 450], ['effect', 700]]);
  assert.equal((await send(`${cut}/render`, { fields: { frameRate: '25' } })).status, 400);
  const missionPath = await post(`${cut}/render`, { frameRate: '24' });
  const missionId = missionPath.split('/').at(-1);
  const details = store.missions.details(project, missionId);
  assert.match(await (await send(missionPath)).text(), /Render recipe[\s\S]*Red scene[\s\S]*Blue scene/u);
  assert.match(await (await send(missionPath)).text(), /41 frames at 24 fps/u);
  assert.match(await (await send(missionPath)).text(), /Review caption track · English captions[\s\S]*Red &amp; &lt;hot&gt;/u);
  assert.match(await (await send(missionPath)).text(), /Music and sound effects[\s\S]*Relay score[\s\S]*Level 65%[\s\S]*SHA-256[\s\S]*Relay chime/u);
  await post(editMusic, { ...music, level: '10' });
  await post(mixPath + '/' + approvedMix[1].id + '/remove', {});
  assert.deepEqual(store.content.details(project, cutId).audioCues.map(cue => cue.level), [10]);
  await post(`${cut}/captions`, { label: 'Replacement', language: 'fr', cues: '00:00.100 --> 00:00.720\nPas encore.' });
  await post(`${cut}/clips/${first.id}/up`, {});
  await post(`${cut}/clips/${second.id}/trim`, { start: '0.4', end: '1.4' });
  assert.equal(await worker.tick(), false);
  await post(`${missionPath}/authorize`, { mode: 'mission', reviewed: details.reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  at += 4000;
  assert.equal(await worker.tick(), true);
  assert.equal(store.missions.details(project, missionId).complete, true,
    JSON.stringify(store.missions.details(project, missionId).tasks.map(task => [task.run_state, task.answer])));
  const [render] = store.content.renders(project, cutId);
  assert.equal(render.captions.language, 'en');
  assert.deepEqual(render.audioCues, approvedMix);
  assert.equal(render.narration.version_id, narration.versionId);
  assert.deepEqual([render.width, render.height, render.clipCount], [720, 1280, 2]);
  assert.ok(Math.abs(render.durationSeconds - 1.7) < 0.15);
  assert.deepEqual(await readdir(scratchRoot), []);
  const renderedFile = join(storageDirectory, render.preview.id);
  assert.deepEqual([render.frameRate, render.frameCount], [24, 41]);
  const tracks = (await inspectMedia(renderedFile)).streams;
  assert.deepEqual(tracks.map(track => track.startSeconds), [0, 0]);
  assert.deepEqual([tracks[0].frameRate, tracks[0].frameCount], ['24/1', 41]);
  assert.ok(Math.abs(tracks[1].durationSeconds - 1.7) < 0.002);
  const { stdout: stamps } = await execute(probe, ['-v', 'error', '-select_streams', 'v',
    '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'json', renderedFile]);
  const times = JSON.parse(stamps).frames.map(frame => Number(frame.best_effort_timestamp_time));
  assert.equal(times.length, 41);
  assert.ok(times.every((time, i) => Math.abs(time - i / 24) < 0.00001));
  for (const [time, channel] of [['0.3', 0], ['1.2', 2]]) {
    const { stdout: pixel } = await ffmpeg(['-ss', time, '-i', renderedFile, '-vf', 'crop=2:2,format=rgb24',
      '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
    assert.ok(pixel[channel] > 200, `Expected approved clip color at ${time} seconds.`);
  }
  async function levels(at, duration, file = renderedFile) {
    const rate = 16000;
    const { stdout } = await ffmpeg(['-ss', at, '-i', file, '-t', duration, '-vn', '-ac', '1', '-ar', String(rate),
      '-f', 's16le', '-'], { encoding: 'buffer' });
    const count = stdout.length / 2;
    return Object.fromEntries([310, 440, 520, 660, 880].map(frequency => {
      let sin = 0;
      let cos = 0;
      for (let sample = 0; sample < count; sample++) {
        const angle = 2 * Math.PI * frequency * sample / rate;
        const amplitude = stdout.readInt16LE(sample * 2) / 32768;
        sin += amplitude * Math.sin(angle);
        cos += amplitude * Math.cos(angle);
      }
      return [frequency, 2 * Math.hypot(sin, cos) / count];
    }));
  }
  const intro = await levels('0.12', '0.1');
  const fade = await levels('0.49', '0.1');
  const overlap = await levels('0.78', '0.1');
  const fadeOut = await levels('1.30', '0.08');
  const ending = await levels('1.51', '0.1');
  assert.ok(intro[440] > 0.02 && intro[520] > 0.07 && intro[660] < 0.005 && intro[880] < 0.005);
  assert.ok(overlap[520] > 0.07 && overlap[660] > 0.049 && overlap[880] > 0.032, JSON.stringify(overlap));
  assert.ok(fade[660] > 0.01 && fade[660] < overlap[660] * 0.7 && fade[310] < 0.005);
  assert.ok(fadeOut[660] > 0.01 && fadeOut[660] < overlap[660] * 0.7 && fadeOut[880] < 0.005);
  assert.ok(ending[660] < 0.005 && ending[880] < 0.005);
  const previewPath = `${base}/content/renders/${render.id}/preview`;
  const cutCaptions = `${base}/content/renders/${render.id}/captions`;
  assert.equal((await send(cutCaptions, { authenticated: false })).status, 401);
  const captionResponse = await send(cutCaptions);
  assert.match(captionResponse.headers.get('content-type'), /^text\/vtt/u);
  const expectedVtt = 'WEBVTT\n\n00:00:00.100 --> 00:00:00.720\nRed &amp; &lt;hot&gt;\n\n00:00:01.000 --> 00:00:01.600\nBlue room\n';
  assert.equal(await captionResponse.text(), expectedVtt);
  assert.match(await (await send(cut)).text(), /Latest verified render/u);
  assert.match(await (await send(cut)).text(), /Music and sound effects · 2 cues/u);
  assert.equal((await send(previewPath, { authenticated: false })).status, 401);
  assert.equal((await send(previewPath, { method: 'HEAD' })).headers.get('content-length'), String(render.preview.size));
  const range = await send(previewPath, { range: 'bytes=0-11' });
  assert.equal(range.status, 206);
  assert.equal(Buffer.from(await range.arrayBuffer()).toString('ascii', 4, 8), 'ftyp');

  const revision = { label: 'First review', destination: 'watch', notes: 'Review the festival cut.', filmRenderId: render.id, hostVideo: 'yes' };
  assert.equal((await send(`${base}/revisions`, { fields: { ...revision, url: 'https://example.test/video' } })).status, 400);
  assert.equal((await send(`/studio/projects/${other}/revisions`, { fields: revision })).status, 404);
  const bytes = await readFile(renderedFile);
  await writeFile(renderedFile, Buffer.alloc(bytes.length));
  assert.equal((await send(`${base}/revisions`, { fields: revision })).status, 409);
  const trailerInput = { renderId: render.id, sha256: render.preview.sha256 };
  assert.equal((await send(cut + '/trailer', { fields: trailerInput })).status, 409);
  await writeFile(renderedFile, bytes);
  await t.test('a scored trailer keeps its approved sound and captions through private review, publication and withdrawal', async () => {
    const handoff = cut + '/trailer';
    const announcement = base + '/marketing/announcement';
    const publicPath = '/projects/' + project;
    const publicGet = path => send(path, { authenticated: false });
    const snapshot = () => store.announcements.details(project);
    const version = () => String(snapshot().version);
    const original = { pitch: 'A film about light.', window: 'Spring' };
    await post(announcement + '/save', { ...original, version: version() });
    const before = snapshot();
    assert.equal((await send(handoff, { fields: trailerInput, authenticated: false })).status, 401);
    assert.equal((await send(handoff.replace(project, other), { fields: trailerInput })).status, 404);
    assert.equal((await send(handoff.replace(cutId, randomUUID()), { fields: trailerInput })).status, 404);
    assert.equal((await send(handoff, { fields: { ...trailerInput, sha256: '0'.repeat(64) } })).status, 409);
    const draft = await post(handoff, trailerInput);
    assert.equal(await post(handoff, trailerInput), draft);
    const trailerId = new URL(draft, origin).searchParams.get('trailer');
    const asset = store.library.videoSource(project, trailerId);
    assert.equal(asset.sha256, render.preview.sha256);
    assert.equal(asset.filename, 'cut-trailer.mp4');
    const pinnedFile = join(root, 'library', trailerId);
    assert.deepEqual(await readFile(pinnedFile), bytes);
    assert.deepEqual(snapshot(), before);
    const incoming = await (await send(draft)).text();
    assert.match(incoming, /Incoming trailer/u);
    assert.ok(incoming.includes(`<strong>${asset.title}</strong><br>${asset.label}`));
    assert.ok(incoming.includes(cutCaptions));
    assert.doesNotMatch(incoming, /Publish announcement<\/button>/u);
    const trailer = publicPath + '/trailer/' + trailerId;
    const track = trailer + '/captions';
    assert.equal((await publicGet(trailer)).status, 404);
    assert.equal((await publicGet(track)).status, 404);
    await post(announcement + '/save', { ...original, version: version(), trailerId });
    assert.equal(snapshot().draft.trailerTrack.sha256, render.captions.sha256);
    assert.equal(snapshot().draft.trailerTrack.language, 'en');
    const reviewedTrailer = await (await send(announcement)).text();
    assert.ok(reviewedTrailer.includes(`<strong>${asset.title}</strong><br>${asset.label}`));
    assert.ok(reviewedTrailer.includes('Captions · English captions (en)'));
    assert.equal((await publicGet(track)).status, 404);
    await writeFile(pinnedFile, Buffer.alloc(bytes.length));
    assert.equal((await send(handoff, { fields: trailerInput })).status, 409);
    assert.equal((await send(announcement + '/publish', { fields: { version: version() } })).status, 409);
    await writeFile(pinnedFile, bytes);
    await post(announcement + '/publish', { version: version() });
    assert.deepEqual(Buffer.from(await (await publicGet(trailer)).arrayBuffer()), bytes);
    assert.equal(await (await publicGet(track)).text(), expectedVtt);
    assert.equal((await send(track, { method: 'HEAD', authenticated: false })).headers.get('content-length'), String(Buffer.byteLength(expectedVtt)));
    assert.ok((await (await publicGet(publicPath)).text()).includes(track));
    assert.equal((await publicGet(track.replace(project, other))).status, 404);
    assert.equal((await publicGet(track.replace(trailerId, randomUUID()))).status, 404);
    if (testChromium) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        page.setDefaultTimeout(7500);
        await page.goto(origin + publicPath);
        await page.waitForFunction(() => document.querySelector('video').textTracks[0]?.cues?.length === 2);
        const video = page.locator('video[aria-label="Project trailer"]');
        assert.equal(await video.evaluate(player => player.textTracks[0].cues[1].text), 'Blue room');
        await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
        await page.goto(origin + cut);
        await page.getByText('Pin and use as announcement trailer').tap();
        await page.waitForURL(origin + draft);
        await page.waitForFunction(() => document.querySelector('video[aria-label="Draft trailer"]').textTracks[0]?.cues?.length === 2);
        assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
      } finally { await browser.close(); }
    }
    await post(announcement + '/save', { ...original, version: version(), trailerId: '' });
    assert.equal(await (await publicGet(track)).text(), expectedVtt);
    store.library.unpin(project, trailerId);
    assert.equal((await publicGet(track)).status, 404);
    assert.equal((await send(handoff, { fields: trailerInput })).status, 409);
    assert.equal((await publicGet(trailer)).status, 404);
    assert.equal((await publicGet(track)).status, 404);
    await post(announcement + '/withdraw', { version: version() });
    assert.equal(await post(handoff, trailerInput), draft);
    assert.equal((await publicGet(track)).status, 404);
    assert.equal((await publicGet(trailer)).status, 404);
    await post(announcement + '/save', { ...original, version: version(), trailerId });
    await post(announcement + '/publish', { version: version() });
    assert.equal(await (await publicGet(track)).text(), expectedVtt);
    await post(announcement + '/withdraw', { version: version() });
    assert.equal((await publicGet(track)).status, 404);
    assert.equal((await publicGet(trailer)).status, 404);
    store.library.unpin(project, trailerId);
  });
  await post(`${base}/revisions`, revision);
  const [saved] = store.projectDetails(project).revisions;
  assert.equal(saved.mission_id, missionId);
  assert.equal(saved.hasHostedVideo, 1);
  const privatePreview = `${base}/revisions/${saved.id}/preview`;
  assert.match(await (await send(privatePreview)).text(), /kind="captions"[\s\S]*English captions/u);
  assert.equal(await (await send(`${privatePreview}/captions`)).text(), expectedVtt);
  assert.equal((await send(`${privatePreview}/captions`, { authenticated: false })).status, 401);
  assert.deepEqual(Buffer.from(await (await send(`${base}/revisions/${saved.id}/preview/media`)).arrayBuffer()), bytes);
  assert.deepEqual(await readdir(storageDirectory), [render.preview.id]);
  assert.equal((await send(`${base}/revisions`, { fields: { ...revision, label: 'Duplicate preview' } })).status, 409);
  assert.equal((await send(`${base}/revisions/${saved.id}/publish`, { fields: {} })).status, 409);
  assert.equal((await send(`/releases/${saved.id}/watch/media`, { authenticated: false })).status, 404);
  await post(`${base}/revisions/${saved.id}/review`, { decision: 'accepted', reviewer: 'Screening', evidence: 'Picture, audio and captions reviewed.' });
  const listingPreview = await (await send(`${base}/revisions/${saved.id}/listing-preview`)).text();
  assert.match(listingPreview, new RegExp(`href="${privatePreview}"[^>]*>Watch`, 'u'));
  assert.doesNotMatch(listingPreview, /\/watch\/media|Send feedback/u);
  const rehearsalPath = `${base}/revisions/${saved.id}/rehearsal`;
  const rehearsal = await send(rehearsalPath);
  assert.equal(rehearsal.status, 200);
  const rehearsalPage = await rehearsal.text();
  assert.ok(rehearsalPage.includes(`src="${privatePreview}/media"`));
  assert.ok(rehearsalPage.includes(`kind="captions" src="${privatePreview}/captions"`));
  assert.doesNotMatch(rehearsalPage, /\/watch\/media|\/publish"|Picture, audio and captions reviewed/);
  const listingReviewKey = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(listingPreview)[1];
  const publication = { listingReviewKey, packageSelection: 'yes' };
  await writeFile(renderedFile, Buffer.alloc(bytes.length));
  assert.equal((await send(rehearsalPath)).status, 409);
  assert.equal((await send(`${base}/revisions/${saved.id}/publish`, { fields: publication })).status, 409);
  await writeFile(renderedFile, bytes);
  await post(`${base}/revisions/${saved.id}/publish`, publication);
  const { release_id: releaseId } = store.projectDetails(project).listing;
  const release = `/releases/${releaseId}`;
  const watch = `${release}/watch`;
  assert.match(await (await send('/', { authenticated: false })).text(), /Launch trailer/u);
  assert.match(await (await send(release, { authenticated: false })).text(), new RegExp(watch, 'u'));
  assert.match(await (await send(watch, { authenticated: false })).text(), /kind="captions"/u);
  assert.equal((await send(`${watch}/media`, { authenticated: false, method: 'HEAD' })).headers.get('content-length'), String(bytes.length));
  const publicRange = await send(`${watch}/media`, { authenticated: false, range: 'bytes=0-11' });
  assert.equal(publicRange.status, 206);
  assert.deepEqual(Buffer.from(await publicRange.arrayBuffer()), bytes.subarray(0, 12));
  assert.equal(await (await send(`${watch}/captions`, { authenticated: false })).text(), expectedVtt);
  const exported = await (await send(`${release}/export`, { authenticated: false })).json();
  assert.equal(exported.destination.url, origin + watch);
  assert.equal(exported.video.url, origin + watch + '/media');
  assert.equal(exported.captions.url, origin + watch + '/captions');
  assert.equal(exported.captions.language, 'en');
  await post(base + '/revisions', { label: 'Camera original', destination: 'watch', notes: 'Original opening shot.', previewFile: 'red.mp4' });
  const [cameraOriginal] = store.projectDetails(project).revisions;
  const comparePath = await post(base + '/comparisons', { id: randomUUID(), baseline: cameraOriginal.id,
    candidate: saved.id, criterion: 'The edit should show the blue room and include readable captions.' });
  const comparison = await send(comparePath);
  assert.match(comparison.headers.get('content-security-policy'), /media-src 'self'/u);
  const comparisonHtml = await comparison.text();
  assert.equal((comparisonHtml.match(/<video /gu) ?? []).length, 2);
  assert.ok(comparisonHtml.includes(`${privatePreview}/captions`));
  await post(comparePath, { verdict: 'candidate', observations: 'The blue room makes the transition easier to read.' });
  const chosen = await (await send(comparePath)).text();
  assert.ok(chosen.includes(`href="${privatePreview}">Watch this cut`));
  assert.ok(chosen.includes(`/marketing?revision=${saved.id}#draft-copy`));
  assert.ok(chosen.includes(`/revisions/${saved.id}/listing-preview`));
  assert.doesNotMatch(chosen, />Film screening<|>Browser QA</u);
  assert.equal((await send(comparePath, { authenticated: false })).headers.get('location'), '/studio/sign-in');
  const comparisonReady = await runner.comparisonVideoReady().catch(() => false);
  await t.test('exports labeled comparison footage and retains its bytes in a press kit', {
    skip: comparisonReady ? false : 'Comparison export needs FFmpeg text and stacking filters and a local font.'
  }, async () => {
    const compareId = comparePath.split('/').at(-1);
    const renderPath = comparePath + '/render';
    const comparisonFields = { title: 'Festival comparison', format: 'landscape', baselineSource: 'preview', candidateSource: 'preview',
      baselineStart: '0', candidateStart: '1', duration: '0.6', audio: 'baseline' };
    assert.equal((await send(renderPath, { fields: { ...comparisonFields, duration: '31' } })).status, 400);
    assert.equal((await send(renderPath, { fields: { ...comparisonFields, candidateSource: randomUUID() } })).status, 409);
    const wideMissionPath = await post(renderPath, comparisonFields);
    const wideMissionId = wideMissionPath.split('/').at(-1);
    const widePlan = store.missions.details(project, wideMissionId);
    assert.equal(widePlan.state, 'draft');
    assert.match(await (await send(wideMissionPath)).text(), /Approved video sources[\s\S]*Baseline audio[\s\S]*Start 1 s/u);
    assert.equal(await worker.tick(), false);
    assert.deepEqual(store.content.comparisonRenders(project, compareId), []);
    async function runComparison(path) {
      const id = path.split('/').at(-1);
      await post(path + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, id).reviewKey });
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 4000;
      assert.equal(await worker.tick(), true);
      at += 4000;
      return store.missions.details(project, id);
    }
    const wideDone = await runComparison(wideMissionPath);
    assert.equal(wideDone.complete, true, wideDone.tasks[0].answer);
    const [wide] = store.content.comparisonRenders(project, compareId);
    assert.deepEqual([wide.width, wide.height, wide.comparisonVideo.audio], [1280, 720, 'baseline']);
    assert.deepEqual(wide.comparisonVideo.sources.map(source => source.revisionId), [cameraOriginal.id, saved.id]);
    const wideFile = join(storageDirectory, wide.preview.id);
    const wideSound = await levels('0.15', '0.2', wideFile);
    assert.ok(wideSound[440] > 0.05 && wideSound[520] < 0.01, JSON.stringify(wideSound));

    const verticalFields = { ...comparisonFields, title: 'Vertical comparison', format: 'portrait', audio: 'mute', candidateStart: '0.2',
      baselineSource: red.versionId, candidateSource: blue.versionId };
    assert.equal((await send(renderPath, { fields: { ...verticalFields, baselineSource: narration.versionId } })).status, 409);
    const verticalPath = await post(renderPath, verticalFields);
    const verticalDone = await runComparison(verticalPath);
    assert.equal(verticalDone.complete, true, verticalDone.tasks[0].answer);
    const vertical = store.content.comparisonRenders(project, compareId).find(item => item.mission_id === verticalDone.id);
    assert.deepEqual([vertical.width, vertical.height, vertical.comparisonVideo.audio], [720, 1280, 'mute']);
    assert.deepEqual(vertical.comparisonVideo.sources.map(source => source.asset.version_id), [red.versionId, blue.versionId]);
    const verticalFile = join(storageDirectory, vertical.preview.id);
    assert.deepEqual((await inspectMedia(verticalFile)).streams.map(track => track.type), ['video']);
    for (const [file, left, right] of [[wideFile, '320:374', '960:374'], [verticalFile, '360:290', '360:930']]) {
      for (const [position, channel] of [[left, 0], [right, 2]]) {
        const { stdout: pixel } = await ffmpeg(['-ss', '0.2', '-i', file, '-vf', 'crop=2:2:' + position + ',format=rgb24',
          '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
        assert.ok(pixel[channel] > 200, `Expected the approved picture at ${position}.`);
      }
    }
    for (const [file, x, y] of [[wideFile, 24, 0], [wideFile, 664, 0], [verticalFile, 24, 0], [verticalFile, 24, 640]]) {
      const { stdout: band } = await ffmpeg(['-ss', '0.2', '-i', file, '-vf', `crop=280:80:${x}:${y},format=gray`,
        '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
      assert.ok(band.filter(value => value > 200).length > 100, 'Expected a visible revision label in the header band.');
    }
    const outputClip = `${base}/content/renders/${vertical.id}/preview`;
    assert.equal((await send(outputClip, { authenticated: false })).status, 401);
    const libraryRoute = `${comparePath}/renders/${vertical.id}/library`;
    const pinnedExport = await post(libraryRoute, {});
    assert.equal(await post(libraryRoute, {}), pinnedExport);
    const [assetPath, versionId] = pinnedExport.split('#version-');
    const downloaded = await send(`${assetPath}/versions/${versionId}/download`);
    const exportedBytes = await readFile(verticalFile);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), exportedBytes);
    const pressPath = await post(base + '/marketing/media', { revisionId: saved.id, versionId });
    await post(base + '/marketing/media/' + pressPath.split('#media-').at(-1) + '/approve', {});
    const kit = await send(`${base}/marketing/releases/${releaseId}/export?format=zip`);
    assert.equal(kit.status, 200);
    const archive = await yauzl.fromBufferPromise(Buffer.from(await kit.arrayBuffer()));
    const kitFiles = new Map();
    for await (const entry of archive.eachEntry()) kitFiles.set(entry.fileName, await buffer(await archive.openReadStreamPromise(entry)));
    assert.deepEqual(kitFiles.get('media/001-comparison.mp4'), exportedBytes);
    const unrelatedComparison = await post(base + '/comparisons', { id: randomUUID(), baseline: saved.id,
      candidate: cameraOriginal.id, criterion: 'Confirm picture order.' });
    assert.equal((await send(`${unrelatedComparison}/renders/${vertical.id}/library`, { fields: {} })).status, 404);
    const stalePath = await post(renderPath, { ...comparisonFields, title: 'Tampered comparison' });
    await writeFile(renderedFile, Buffer.alloc(bytes.length));
    try {
      const stale = await runComparison(stalePath);
      assert.equal(stale.tasks[0].run_state, 'failed');
      assert.match(stale.tasks[0].answer, /no longer matches this version/u);
    } finally { await writeFile(renderedFile, bytes); }
    assert.equal(store.content.comparisonRenders(project, compareId).length, 2);
    assert.deepEqual(await readdir(scratchRoot), []);
  });
  if (testChromium) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(origin + watch);
      const video = page.locator('video');
      const cues = await video.evaluate(async player => {
        await player.play();
        const track = player.textTracks[0];
        track.mode = 'showing';
        const cueElement = player.querySelector('track');
        if (cueElement.readyState !== 2) {
          await new Promise((resolve, reject) => {
            cueElement.addEventListener('load', resolve, { once: true });
            cueElement.addEventListener('error', reject, { once: true });
          });
        }
        return Array.from(track.cues, cue => [cue.startTime, cue.endTime, cue.getCueAsHTML().textContent]);
      }, undefined, { timeout: 10000 });
      assert.deepEqual(cues, [[0.1, 0.72, 'Red & <hot>'], [1, 1.6, 'Blue room']]);
      await video.evaluate(player => { player.pause(); player.currentTime = 1.2; });
      await page.waitForFunction(() => document.querySelector('video').textTracks[0].activeCues?.[0]?.text === 'Blue room',
        undefined, { timeout: 10000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + comparePath);
      await page.waitForFunction(() => [...document.querySelectorAll('.comparison-version video')].every(player => player.readyState >= 1),
        undefined, { timeout: 10000 });
      assert.deepEqual(await page.locator('.comparison-version video').evaluateAll(players => players.map(player => player.textTracks.length)), [0, 1]);
      if (comparisonReady) {
        const player = page.locator('video[aria-label="Vertical comparison"]');
        assert.equal(await player.count(), 1);
        await player.evaluate(video => video.play());
        assert.deepEqual(await player.evaluate(video => [video.videoWidth, video.videoHeight]), [720, 1280]);
      }
      await page.goto(origin + cut);
      const audioEditor = page.locator('#audio-cues');
      await audioEditor.getByText('Edit cue', { exact: true }).click();
      await audioEditor.getByLabel('Level (%)').filter({ visible: true }).fill('45');
      await audioEditor.getByRole('button', { name: 'Save cue' }).click();
      await audioEditor.getByText(/Level 45%/u).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    } finally { await browser.close(); }
  }
  const community = await send('/community/join', { authenticated: false,
    fields: { handle: 'film-reviewer', password: 'Private fixture account.' } });
  assert.equal(community.status, 303);
  const report = await fetch(`${origin}${release}/report`, { method: 'POST', redirect: 'manual',
    headers: { Origin: origin, Cookie: community.headers.get('set-cookie').split(';')[0] },
    body: new URLSearchParams({ category: 'rights', details: 'Review the caption credits for this cut.' }) });
  assert.equal(report.status, 303);
  const [pending] = store.moderation.dashboard().pending.rows;
  await post(`/studio/moderation/reports/${pending.id}`, { action: 'hold', note: 'Check the caption attribution.' });
  for (const path of [watch, `${watch}/media`, `${watch}/captions`]) {
    assert.equal((await send(path, { authenticated: false })).status, 404);
    assert.equal((await send(path, { authenticated: false, method: 'HEAD' })).status, path === watch ? 405 : 404);
  }
  assert.equal(await (await send(`${privatePreview}/captions`)).text(), expectedVtt);
  const [hold] = store.moderation.dashboard().holds.rows;
  await post(`/studio/moderation/revisions/${saved.id}`, { heldBy: hold.id, note: 'Caption attribution verified.' });
  assert.equal(await (await send(`${watch}/captions`, { authenticated: false })).text(), expectedVtt);
  assert.equal((await send(`${watch}/media`, { authenticated: false, method: 'HEAD' })).headers.get('content-length'), String(bytes.length));
  const earlierCampaign = store.audience.createCampaign(project, { releaseId, label: 'Earlier screening' });
  await t.test('a viewer marks the cut, the film team advises, and a revised mix plays against the original', async t => {
    const privateNote = 'Private viewer observation <b>ring</b>.';
    const viewerCookie = community.headers.get('set-cookie').split(';')[0];
    const feedback = release + '/feedback';
    for (const positionMs of ['-1', '1.3', '2000', '86400000', '']) {
      assert.equal((await send(feedback, { authenticated: false, fields: { note: privateNote, positionMs } })).status, 400);
    }
    const viewer = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, Cookie: viewerCookie }, body: fields && new URLSearchParams(fields) });
    let page;
    if (testChromium) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
      t.after(() => browser.close());
      page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
      page.setDefaultTimeout(8000);
      const [name, value] = viewerCookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + watch);
      await page.locator('video').evaluate(el => { el.currentTime = 0.750; });
      const mark = page.getByRole('button', { name: 'Leave a note at this moment' });
      // Bring the control into view before tapping. During a seek, an
      // implicit touch scroll can land on the native video scrubber.
      await mark.scrollIntoViewIfNeeded();
      await mark.tap();
      const form = page.locator('[data-film-feedback] form');
      await form.getByLabel('What did you notice here?').fill(privateNote);
      await page.locator('video').evaluate(el => { el.currentTime = 1.1; });
      assert.equal(await form.locator('[name=positionMs]').inputValue(), '750');
      await form.getByLabel('Receive private creator updates').check();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await form.getByRole('button', { name: 'Send private note' }).tap();
      await page.getByText(/Private note sent at 0\.750 s/u).waitFor();
      assert.equal(page.url(), origin + watch);
      assert.equal(await page.locator('video').evaluate(el => el.currentTime), 1.1);
      await page.getByRole('link', { name: 'Open private updates' }).tap();
      await page.getByText('Reported moment · 0.750 s').waitFor();
      await page.context().clearCookies();
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    } else {
      assert.equal((await viewer(feedback, { positionMs: '750', note: privateNote, updates: 'yes' })).status, 303);
    }
    const [report] = store.projectDetails(project).feedback;
    assert.equal(report.position_ms, 750);
    assert.equal(report.followed, 1);
    const url = base + '/feedback/' + report.id + '/finding';
    const reportFields = { title: 'Film review at 0.750 s', observed: report.note, expected: 'Hear a response to the cut.' };
    if (page) {
      await page.goto(origin + base + '#feedback-' + report.id);
      const row = page.locator('#feedback-' + report.id);
      await row.locator('summary').tap();
      await row.getByLabel('Expected result').fill(reportFields.expected);
      await row.getByRole('button', { name: 'Save finding' }).tap();
      await page.locator('#film-review').waitFor();
    }
    const finding = await post(url, reportFields);
    const findingId = finding.split('/').at(-1);
    assert.equal(store.workbench.finding(project, findingId).frame_ms, 750);
    const route = finding + '/film-review';
    const edit = { intent: 'edit' };
    assert.equal((await send(route, { authenticated: false, fields: edit })).status, 401);
    assert.equal((await send(route.replace(project, other), { fields: edit })).status, 404);
    for (const path of [release, watch, release + '/export']) {
      assert.doesNotMatch(await (await send(path, { authenticated: false })).text(), /Private viewer observation/u);
    }
    assert.doesNotMatch(JSON.stringify(store.councilSource(project, saved.id)), /Private viewer observation/u);
    const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'yolo',
      agentIds: [specialistConsultant.id, ffmpegSpecialist.id], actions: ['plan', 'render'] });
    t.after(() => store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] }));
    const ask = { intent: 'ask', requestId: randomUUID(), scopeId, cue: approvedMix[1].id, start: '0.950',
      direction: 'We cut from red to blue. Should a single chime warn us about the change or answer it?' };
    for (const [cue, start, status] of [[randomUUID(), '0.25', 409], [ask.cue, '0.70', 400], [ask.cue, '1.50', 400]]) {
      assert.equal((await send(route, { fields: { ...ask, cue, start } })).status, status);
    }
    if (page) {
      await page.goto(origin + finding);
      const review = page.locator('#film-review');
      await review.locator('[data-jump]').tap();
      assert.equal(await review.locator('video').evaluate(video => video.currentTime), .75);
      await review.getByLabel('Your direction for the team').fill(ask.direction);
      await review.getByText('Try a different cue time').tap();
      await review.getByLabel('Sound in the released cut').selectOption(ask.cue);
      await review.getByLabel('New start in seconds').fill(ask.start);
      ask.requestId = await review.locator('[name=requestId]').first().inputValue();
      await review.getByRole('button', { name: 'Draft film team review' }).tap();
      await page.waitForURL(url => url.pathname.startsWith(base + '/missions/'));
    }
    const discussion = await post(route, ask);
    if (page) assert.equal(new URL(page.url()).pathname, discussion);
    assert.equal((await send(route, { fields: { ...ask, direction: 'A different request.' } })).status, 409);
    assert.equal((await send(route, { fields: { ...ask, start: '0.25' } })).status, 409);
    const apply = { ...edit, missionId: discussion.split('/').at(-1) };
    assert.equal((await send(route, { fields: apply })).status, 409);
    assert.equal((await send(route, { fields: { ...ask, scopeId: randomUUID() } })).status, 409);
    async function run(path, count) {
      const mission = () => store.missions.details(project, path.split('/').at(-1));
      assert.equal(mission().state, 'draft');
      assert.equal(mission().tasks.length, count);
      assert.equal(mission().workbenchFinding.finding_id, findingId);
      assert.equal(await worker.tick(), false);
      await post(path + '/authorize', { mode: 'yolo', reviewed: mission().reviewKey });
      for (let i = 0; i < count * 2; i++) {
        assert.ok(await worker.tick(), JSON.stringify(mission().tasks.map(row => row.answer)));
        await runner.stop();
        at += 4000;
      }
      assert.ok(mission().complete, JSON.stringify(mission().tasks.map(row => row.answer)));
      return mission();
    }
    const advice = await run(discussion, 4);
    assert.deepEqual(advice.tasks.map(r => r.specialist), ['Cinematics & Editorial Lead', 'Film Director', 'Editor', 'Sound Effects Designer']);
    if (editorial) for (const task of advice.tasks) t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 210));
    assert.ok(feedbackPackets.length >= 4);
    if (!editorial) assert.equal(feedbackPackets.length, 6);
    assert.match(advice.tasks[1].answer, /^Audience — .*\nRisk — /u);
    assert.match(advice.tasks[2].answer, /^Edit — .*\nHold steady — /u);
    assert.match(advice.tasks[3].answer, /^Listen for — .*\nReplay check — /u);
    assert.match(advice.tasks[3].answer, /same volume/u);
    assert.ok(advice.tasks.every(task => !/\p{Nd}/u.test(task.answer)));
    assert.ok(feedbackPackets.every(p => p.canvasReference.revisionId === saved.id && p.canvasReference.view.ms === 750));
    for (const packet of feedbackPackets) {
      assert.equal(packet.sourcePost.text, packet.missionGoal);
      assert.match(packet.missionGoal, /original sound starts before.*proposed sound starts after/u);
      assert.doesNotMatch(packet.missionGoal, /0\.950/u);
    }
    assert.ok(feedbackPackets.at(-1).delegatedTask.previous);
    assert.doesNotMatch(JSON.stringify(feedbackPackets), /Private viewer observation/u);
    const html = await (await send(finding)).text();
    assert.match(html, /Nearest picture cut at 0\.900 s\. Original cue at 0\.700 s \(200 ms before the cut\)\. Proposed cue at 0\.950 s \(50 ms after the cut\)/u);
    assert.ok(html.includes(discussion) && html.includes('Latest handoff') && !html.includes('<b>ring</b>'));
    assert.equal((await send(route, { fields: { ...apply, missionId: randomUUID() } })).status, 409);
    if (page) {
      await page.goto(origin + finding);
      await page.getByRole('button', { name: 'Copy and move this cue' }).tap();
      await page.waitForURL(url => url.pathname.startsWith(base + '/content/cuts/'));
    }
    const copy = await post(route, apply);
    if (page) assert.equal(new URL(page.url()).pathname, copy);
    const copyId = copy.split('/').at(-1);
    const revised = () => store.content.details(project, copyId);
    assert.equal(revised().sourceFrameRate, 24);
    assert.match(await (await send(copy)).text(), /value="24" selected/u);
    assert.equal(revised().captions.language, 'en');
    assert.equal(revised().narration.version_id, narration.versionId);
    assert.deepEqual(revised().audioCues.map(({ kind, at_ms, level }) => [kind, at_ms, level]),
      [['music', 450, 65], ['effect', 950, 45]]);
    assert.equal(revised().clips[0].version_id, red.versionId);
    assert.equal((await send(route, { fields: { ...apply, missionId: randomUUID() } })).status, 409);
    assert.equal(await post(route, edit), copy);
    assert.equal(revised().audioCues[1].at_ms, 950);
    assert.equal(store.content.details(project, cutId).audioCues.length, 1);
    const rework = await run(await post(copy + '/render', {}), 1);
    const [result] = store.content.renders(project, copyId);
    assert.equal(result.frameRate, 24);
    assert.ok(result.revision_id && result.mission_id === rework.id);
    const firstStep = store.releaseGuide(project, result.revision_id);
    assert.equal(firstStep.lead, 'Cinematics & Editorial Lead');
    assert.equal(firstStep.href, base + '#revision-' + result.revision_id);
    const observationScope = store.missions.saveScope(project, { workspace: root, mode: 'yolo',
      agentIds: [specialistConsultant.id, ffmpegSpecialist.id, studioLead.id], actions: ['plan', 'render'] });
    const experimentEdit = await discussFilmObservation({ store, project, revisionId: result.revision_id, otherCut: saved.id, page, origin, post,
      send: (url, fields) => send(url, { fields }), interactive: false, scopeId: observationScope,
      diagnostic: checkModel && (text => t.diagnostic(text)),
      async step() { assert.ok(await worker.tick()); await runner.stop(); at += 4000; } });
    if (experimentEdit) {
      const { copy: timeline, copyId: timelineId, noteId, next, copyPath } = experimentEdit;
      const before = store.content.details(project, timelineId);
      assert.equal(before.captions.language, 'en');
      assert.equal(before.narration.version_id, narration.versionId);
      assert.deepEqual(before.audioCues.map(cue => [cue.kind, cue.at_ms, cue.level]),
        [['music', 450, 65], ['effect', 700, 45]]);
      assert.equal(before.clips[0].version_id, red.versionId);
      assert.equal((await send(copyPath.replace(project, other), { fields: { intent: 'copy' } })).status, 409);
      const applied = await reviewTiming({ store, project, copy: timeline, cue: before.audioCues[1], start: '0.850',
        page, origin, post, send: (url, fields) => send(url, { fields }), scopeId: observationScope,
        async step() { assert.ok(await worker.tick()); await runner.stop(); at += 4000; } });
      assert.equal(store.canvasNote(project, noteId).position_ms, 750);
      if (editorial) for (const task of store.missions.details(project, applied.missionId).tasks) t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 230));
      assert.equal((await send(copy + '/cue-review', { fields: applied })).status, 409);
      assert.equal(await post(copyPath, { intent: 'copy' }), timeline);
      assert.equal(store.content.details(project, timelineId).audioCues[1].at_ms, 850);
      assert.equal(store.content.details(project, cutId).audioCues.length, 1);
      assert.equal(revised().audioCues[1].at_ms, 950);
      const draft = await post(timeline + '/render', {});
      const task = store.missions.details(project, draft.split('/').at(-1));
      assert.equal(task.state, 'draft');
      await post(draft + '/authorize', { mode: 'yolo', reviewed: task.reviewKey });
      for (let i = 0; i < 2; i++) { assert.ok(await worker.tick()); await runner.stop(); at += 4000; }
      const [render] = store.content.renders(project, timelineId);
      assert.ok(render?.revision_id);
      await page.goto(origin + timeline);
      await page.getByRole('link', { name: 'Compare the new cut' }).click();
      assert.equal(await page.locator('[name=criterion]').inputValue(), next.question);
      assert.equal(await page.locator('[name=experimentTime]').inputValue(), '');
      await page.locator('[name=experimentTime]').fill('0.850');
      await page.getByRole('button', { name: 'Compare with original' }).click();
      await page.waitForURL(origin + base + '/comparisons/*', { timeout: 5000 });
      const compared = store.comparisons.get(project, page.url().split('/').at(-1));
      assert.deepEqual([compared.baseline_id, compared.candidate_id, compared.verdict], [saved.id, render.revision_id, null]);
      const [entry] = store.reviewDirections(project, next.missionId);
      assert.equal(entry.noteId, noteId);
      assert.equal(entry.result.id, render.revision_id);
      assert.equal(entry.latest.id, compared.id);
      assert.equal(entry.contributor, 'Editor');
      assert.equal(store.comparisons.experimentLink(project, compared.id).brief_id, noteId);
      assert.equal(await page.locator('[data-film-moment="850"]').count(), 1);
      assert.equal(await page.locator('[data-film-moment="750"]').count(), 1);
      const changes = page.locator('[data-saved-changes]');
      assert.match(await changes.innerText({ timeout: 3000 }), /Sound effect starts 150 ms later · 0\.700 s → 0\.850 s/u);
      assert.match(await changes.textContent(), /Same picture sources, order and trims/u);
      assert.deepEqual(await page.locator('[data-cue-start]').evaluateAll(nodes => nodes.map(n => n.dataset.cueStart)), ['700', '850']);
      const videos = page.locator('#comparison-versions video');
      await videos.evaluateAll(nodes => nodes.forEach(video => {
        video.addEventListener('play', () => { video.dataset.playedFrom = String(video.currentTime); }, { once: true });
      }));
      for (const start of [700, 850]) {
        await page.locator('[data-cue-start="' + start + '"]').click({ timeout: 3000 });
      }
      await page.waitForFunction(() => [...document.querySelectorAll('#comparison-versions video')].every(video => video.dataset.playedFrom));
      const played = await videos.evaluateAll(nodes => nodes.map(v => [Number(v.dataset.playedFrom), v.paused]));
      assert.ok(played[0][1] && Math.abs(played[0][0] - .7) < .04 && Math.abs(played[1][0] - .85) < .04, JSON.stringify(played));
      await page.locator('[data-film-moment="750"] [data-jump]').click();
      assert.equal(await videos.first().evaluate(v => v.currentTime), .75);
      assert.ok(await videos.last().evaluate(v => v.paused));
      await replayTiming(page, applied.missionId, '#comparison-versions video');
      const laterScope = store.missions.saveScope(project, { workspace: root, mode: 'mission',
        agentIds: [specialistConsultant.id, ffmpegSpecialist.id, studioLead.id], actions: ['plan', 'render'] });
      const later = await post(timeline + '/cue-review', { intent: 'ask', requestId: randomUUID(), scopeId: laterScope,
        snapshot: store.content.details(project, timelineId).cueReview.snapshot, cue: before.audioCues[1].id,
        start: '0.780', direction: 'What would the next change do?' });
      assert.equal(store.missions.details(project, later.split('/').at(-1)).state, 'draft');
      assert.equal((await send(timeline + '/cue-review', { fields: applied })).status, 409);
      await page.reload();
      assert.ok((await page.locator('[data-listening-review] a').getAttribute('href')).endsWith(applied.missionId));
    }
    const corrected = join(storageDirectory, result.preview.id);
    assert.ok((await levels('0.78', '0.1', corrected))[880] < 0.005);
    assert.ok((await levels('1.12', '0.1', corrected))[880] > 0.032);
    assert.deepEqual(await readFile(renderedFile), bytes);
    assert.equal(store.projectDetails(project).listing.release_id, releaseId);
    const compare = { intent: 'compare', requestId: randomUUID(), candidate: result.revision_id, candidateTime: '0.950',
      criterion: 'Does the chime feel like an answer to the cut?' };
    for (const [candidate, candidateTime, status] of [[saved.id, '0', 400], [cameraOriginal.id, '3', 400],
      [result.revision_id, '59', 400], [result.revision_id, '-1', 400]]) {
      assert.equal((await send(route, { fields: { ...compare, candidate, candidateTime } })).status, status);
    }
    const paired = await post(route, compare);
    assert.equal(await post(route, compare), paired);
    assert.equal((await send(route, { fields: { ...compare, candidateTime: '0.2' } })).status, 409);
    const pairId = paired.split('/').at(-1);
    assert.deepEqual(store.comparisons.feedbackPair(project, pairId), { findingId, candidateMs: 950 });
    assert.ok((await (await send(finding)).text()).includes(paired));
    if (page) {
      await page.goto(origin + paired);
      const videos = page.locator('[data-film-moment] video');
      await page.locator('[data-film-moment="750"] [data-jump]').tap();
      assert.equal(await videos.first().evaluate(v => v.currentTime), .75);
      await page.locator('[data-film-moment="950"] [data-jump]').tap();
      assert.equal(await videos.last().evaluate(v => v.currentTime), .95);
      await page.locator('[data-film-moment="750"] [data-replay]').tap();
      await page.locator('[data-film-moment="950"] [data-replay]').tap();
      assert.ok(await videos.first().evaluate(v => v.paused));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await post(paired, { verdict: 'candidate', observations: 'The later chime lands after the color change.' });
    assert.match(await (await send(paired)).text(), /Continue with Review cut/u);
    assert.equal(store.projectDetails(project).listing.release_id, releaseId);
    const review = base + '/revisions/' + result.revision_id;
    const updates = base + '/feedback/' + report.id + '/updates';
    const thread = '/community/feedback/' + report.id;
    const reply = 'Thanks for catching the early bell. Try this mix with the chime after the cut.';
    const update = { id: randomUUID(), note: reply, releaseId: result.revision_id };
    assert.equal((await send(review + '/publish', { fields: {} })).status, 409);
    assert.equal(await post(review + '/review', { comparisonId: pairId, decision: 'accepted',
      reviewer: 'Editor', evidence: 'Screened the later cue with the original picture and captions.' }), paired + '#next-revision');
    assert.equal((await send(updates, { fields: update })).status, 409);
    assert.equal(store.projectDetails(project).listing.release_id, releaseId);
    const listing = await (await send(review + '/listing-preview')).text();
    const key = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(listing)[1];
    const expectedReleaseId = /name="expectedReleaseId" value="([^"]+)"/u.exec(listing)[1];
    assert.equal(expectedReleaseId, releaseId);
    await post(review + '/publish', { listingReviewKey: key, packageSelection: 'yes', expectedReleaseId });
    const replacement = store.projectDetails(project).listing.release_id;
    assert.notEqual(replacement, releaseId);
    const newer = '/releases/' + replacement;
    const [choice] = store.feedbackFollowups.ownerThread(project, report.id).options;
    assert.deepEqual([choice.kind, choice.checkId, choice.id], ['editorial', pairId, replacement]);
    assert.match(await (await send(finding)).text(), /Creator preferred this cut/u);
    assert.deepEqual(Buffer.from(await (await viewer(newer + '/watch/media')).arrayBuffer()), await readFile(corrected));
    assert.deepEqual(Buffer.from(await (await viewer(watch + '/media')).arrayBuffer()), bytes);
    assert.equal(await (await viewer(newer + '/watch/captions')).text(), expectedVtt);
    if (page) {
      await page.goto(origin + finding);
      await page.getByRole('link', { name: 'Reply privately to the viewer' }).tap();
      await page.getByLabel('Private update', { exact: true }).fill(reply);
      await page.getByLabel('Link a later published revision').selectOption(replacement);
      await page.getByRole('button', { name: 'Post private update' }).tap();
      await page.getByText(reply, { exact: true }).waitFor();
      await page.context().clearCookies();
      const [name, value] = viewerCookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + thread);
      await page.getByText('Reported moment · 0.750 s').waitFor();
      await page.getByRole('link', { name: /Open Review cut/u }).tap();
      await page.waitForURL(origin + newer);
    } else await post(updates, { ...update, releaseId: replacement });
    const returned = await (await viewer(thread)).text();
    assert.ok(returned.includes('href="' + newer + '/watch"'));
    assert.doesNotMatch(returned, /Creator preferred this cut|Does the chime feel/u);
    for (const expected of [reply, 'Reported moment · 0.750 s', 'href="' + release + '"', 'href="' + newer + '"']) {
      assert.ok(returned.includes(expected), expected);
    }
    const resultPath = thread + '/releases/' + replacement;
    const repeat = { result: 'persists', positionMs: '1125', note: 'The second chime cuts off on headphones.' };
    assert.equal((await viewer(resultPath, { ...repeat, positionMs: '999999' })).status, 400);
    assert.equal(store.projectDetails(project).feedback.filter(item => item.previous_report === report.id).length, 0);
    if (page) {
      await page.getByRole('link', { name: 'Return to my feedback' }).tap();
      await page.getByRole('link', { name: /Watch Review cut/u }).tap();
      await page.waitForURL(origin + newer + '/watch');
      await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
      await page.locator('[data-return-moment]').waitFor();
      assert.ok(await page.evaluate(() => document.querySelector('[data-return-moment]').getBoundingClientRect().bottom <= innerHeight));
      await page.locator('video').evaluate(el => { el.currentTime = 1.125; });
      await page.getByRole('button', { name: 'Report this moment again' }).tap();
      await page.getByLabel('Include the new moment at 1.125 s').waitFor();
      await page.getByLabel('What still happens?').fill(repeat.note);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.getByRole('button', { name: 'Send repeat report' }).tap();
      await page.getByText('New moment · 1.125 s').waitFor();
      await page.getByRole('link', { name: 'Open my new report' }).tap();
      await page.getByText('Reported moment · 1.125 s').waitFor();
      await page.getByRole('link', { name: 'Earlier report' }).tap();
      await page.getByText('Reported moment · 0.750 s').waitFor();
    } else assert.equal((await viewer(resultPath, repeat)).status, 303);
    assert.equal((await viewer(resultPath, { ...repeat, positionMs: '001125' })).status, 303);
    assert.equal((await viewer(resultPath, { ...repeat, positionMs: '1126' })).status, 409);
    assert.doesNotMatch(await (await viewer(newer + '/watch')).text(), /Report this moment again/u);
    const [again] = store.projectDetails(project).feedback.filter(item => item.previous_report === report.id);
    assert.equal(again.position_ms, 1125);
    const followup = await post(base + '/feedback/' + again.id + '/finding', {
      title: 'Check the second chime', observed: again.note, expected: 'Hear the full chime.'
    });
    const revisedFinding = store.workbench.finding(project, followup.split('/').at(-1));
    assert.equal(revisedFinding.revision_id, result.revision_id);
    assert.equal(revisedFinding.frame_ms, 1125);
    assert.equal(store.workbench.finding(project, findingId).frame_ms, 750);
    const revisedPage = await (await send(followup)).text();
    assert.match(revisedPage, /id="film-review"/u);
    assert.match(revisedPage, /Creator preferred this cut\. Reported moment at 1\.125 seconds\./u);
    assert.match(revisedPage, /Cinematics &amp; Editorial Lead → Editor → Sound Effects Designer/u);
    if (page) {
      await page.context().clearCookies();
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
    }
    await runFilmCheck({ store, root, project, followup, post, page, origin, interactive: false,
      async step() { assert.ok(await worker.tick()); await runner.stop(); at += 4000; } });
    const { trial, observation } = await runFilmCheck({ store, root, project, followup: finding, post, page, origin, interactive: false, first: true,
      diagnostic: editorial && (message => t.diagnostic(message)),
      async step() { assert.ok(await worker.tick()); await runner.stop(); at += 4000; } });
    const recut = { requestId: randomUUID(), intent: 'change', brief: 'Hold the picture and shift the cue to follow the cut.' };
    const alternate = await post(trial, recut);
    assert.equal(alternate, base + '/content?note=' + recut.requestId);
    assert.equal(store.canvasNote(project, recut.requestId).position_ms, 750);
    assert.ok((await (await send(alternate)).text()).includes(recut.brief));
    const retest = trial + '&candidate=' + result.revision_id + '&observation=' + observation;
    for (const suffix of ['', '&moment=59', '&moment=-1', '&moment=1.0005']) {
      assert.equal((await send(retest + suffix)).status, 400);
    }
    const verdict = { requestId: randomUUID(), intent: 'retest', result: 'passed', notes: 'The bell followed the picture at the later mark.' };
    if (page) {
      await page.goto(origin + trial);
      await page.getByText('Repeat this check on a later version').tap();
      await page.getByLabel('Version to retest').selectOption(result.revision_id);
      const mark = page.getByLabel('Same beat in the new cut');
      assert.equal(await mark.inputValue(), '0.750');
      await mark.fill('0.950');
      await page.getByRole('button', { name: 'Open retest' }).tap();
      await page.getByRole('button', { name: 'Replay around 0.950 s' }).waitFor();
      assert.equal(await page.locator('video').getAttribute('data-seek'), '950');
      await page.waitForFunction(() => Math.abs(document.querySelector('video').currentTime - 0.95) < 0.01);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    const receipt = await post(retest + '&moment=0.950', verdict);
    assert.equal((await send(retest + '&moment=0.750', { fields: verdict })).status, 409);
    const recorded = await (await send(receipt)).text();
    assert.ok(recorded.includes('New mark · 0.950 s') && recorded.includes('Original mark · 0.750 s'));
    assert.ok(recorded.includes(verdict.notes));
    const reviewPath = finding + '/release?revision=' + result.revision_id + '&retest=' + verdict.requestId;
    const guidance = store.releaseGuide(project, result.revision_id);
    assert.equal(guidance.lead, 'Marketing & Audience Lead');
    assert.equal(guidance.kind, 'film');
    const reviewPage = await (await send(reviewPath)).text();
    assert.match(reviewPage, /Watch the full cut with sound/u);
    assert.ok(!reviewPage.includes(verdict.notes));
    const newsletterId = store.marketing.addCopy(project, { channel: 'newsletter', title: 'Listen for the bell',
      copy: 'Where does the sound take you?', revisionId: result.revision_id });
    const copyPath = base + '/marketing/assets/' + newsletterId + '/review';
    assert.equal(store.releaseGuide(project, result.revision_id).href, copyPath);
    const screening = await (await send(copyPath)).text();
    assert.match(screening, /Cinematics &amp; Editorial Lead/u);
    assert.ok(screening.includes('/revisions/' + result.revision_id + '/preview/media'));
    assert.doesNotMatch(screening, /Private viewer observation|second chime|followed the picture at the later mark/u);
    if (page) {
      await page.goto(origin + receipt);
      await page.getByRole('link', { name: 'Review for release', exact: true }).tap();
      await page.waitForURL(origin + reviewPath);
      assert.equal(await page.getByRole('link', { name: 'Watch this cut' }).getAttribute('href'),
        base + '/revisions/' + result.revision_id + '/preview');
      assert.equal(await page.getByRole('link', { name: 'Reopen the passing check' }).getAttribute('href'), receipt);
      await page.goto(origin + copyPath);
      await page.locator('video').evaluate(video => { video.muted = true; return video.play(); });
      await page.waitForFunction(() => document.querySelector('video').currentTime > 0);
      assert.equal(await page.getByLabel('Audience copy').inputValue(), 'Where does the sound take you?');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.goto(origin + base + '/canvas?revision=' + result.revision_id);
      const guide = page.locator('[data-release-step]');
      await guide.locator('summary').tap();
      assert.equal(await guide.getByRole('link', { name: /Review newsletter/iu }).getAttribute('href'), copyPath);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(store.workbench.details(project, findingId).retests.filter(row => row.check_id).length, 1);
    assert.equal(store.projectDetails(project).listing.release_id, replacement);
    const reportPage = await (await send(finding)).text();
    assert.match(reportPage, /id="first-review"/u);
    assert.match(reportPage, /Review my observations with the team/u);
    assert.equal(store.workbench.firstReview(project, revisedFinding.id), undefined);
    assert.deepEqual(store.content.momentReview(project, revisedFinding.id).advice, []);
    assert.ok((await (await send(finding)).text()).includes(followup));
    assert.doesNotMatch(JSON.stringify(store.councilSource(project, result.revision_id)), /second chime/u);
    for (const path of [newer, newer + '/export', newer + '/watch']) {
      assert.doesNotMatch(await (await viewer(path)).text(), /Private viewer observation|Thanks for catching|Does the chime feel|second chime/u);
    }
    const pendingReport = store.addFeedback(releaseId, { note: 'Separate feedback.', updates: 'yes' }, store.community.viewer(origin, viewerCookie).id);
    store.feedbackFollowups.send(project, pendingReport, { id: randomUUID(), note: reply, releaseId: replacement });
    await post(base + '/withdraw', { releaseId: replacement });
    assert.equal((await viewer('/community/feedback/' + pendingReport + '/releases/' + replacement, repeat)).status, 409);
    assert.deepEqual(store.feedbackFollowups.ownerThread(project, report.id).options, []);
    const withdrawn = await (await viewer(thread)).text();
    assert.ok(withdrawn.includes(reply) && !withdrawn.includes(newer) && !withdrawn.includes(release));
  });
  for (const path of [watch, `${watch}/media`, `${watch}/captions`]) {
    assert.equal((await send(path, { authenticated: false })).status, 404);
  }

  await post(editMusic, { ...music, at: '0', end: '1.7' });
  const invalidAudioPath = await post(`${cut}/render`, {});
  const invalidAudioId = invalidAudioPath.split('/').at(-1);
  await post(`${invalidAudioPath}/authorize`, { mode: 'mission', reviewed: store.missions.details(project, invalidAudioId).reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  at += 4000;
  assert.equal(await worker.tick(), true);
  const [failedAudio] = store.missions.details(project, invalidAudioId).tasks;
  assert.equal(failedAudio.run_state, 'failed');
  assert.match(failedAudio.answer, /score.wav ends before the selected 1.700 seconds of its audio cue/u);
  await post(editMusic, music);

  await post(`${cut}/clips/${first.id}/trim`, { start: '0.2', end: '2' });
  const invalidPath = await post(`${cut}/render`, {});
  const invalidId = invalidPath.split('/').at(-1);
  await post(`${invalidPath}/authorize`, { mode: 'mission', reviewed: store.missions.details(project, invalidId).reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  at += 4000;
  assert.equal(await worker.tick(), true);
  const [failed] = store.missions.details(project, invalidId).tasks;
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /ends before the selected/u);
  assert.equal(store.content.renders(project, cutId).length, 1);
  assert.deepEqual(await readdir(scratchRoot), []);

  await t.test('carries the saved cut from the roundtable to an attributed release', async () => {
    const selected = await post(`${base}/content/cuts`, { title: 'Roundtable screening', format: 'landscape' });
    const selectedId = selected.split('/').at(-1);
    const empty = await post(`${base}/content/cuts`, { title: 'Empty fixture cut', format: 'landscape' });
    const foreign = await post(`/studio/projects/${other}/content/cuts`, { title: 'Foreign fixture cut', format: 'landscape' });
    await post(`${selected}/clips`, { versionId: red.versionId, start: '0.2', end: '1.1' });
    const frozenTrack = { label: 'Screening captions', language: 'en', cues: '00:00.100 --> 00:00.720\nHold on the beacon.' };
    await post(`${selected}/captions`, frozenTrack);
    const frozen = store.content.recipe(project, selectedId);
    const briefId = randomUUID();
    await post(`${base}/conversation`, { id: briefId, brief: 'Prepare the captioned screening cut for private review.' });
    const roundtableScope = { workspace: root, mode: 'yolo', agentIds: [...new Set(roundtableTeam.map(role => role.id))], actions: ['plan'] };
    const noRender = store.missions.saveScope(project, roundtableScope);
    const route = `${base}/missions/lead-review`;
    const submission = { briefId, group: 'production-roundtable', expectedScopeId: noRender, requestId: randomUUID(), filmCutId: selectedId };
    assert.equal((await send(route, { fields: submission, authenticated: false })).status, 401);
    assert.equal((await send(route, { fields: submission })).status, 409);
    submission.expectedScopeId = store.missions.saveScope(project, {
      ...roundtableScope, agentIds: [...roundtableScope.agentIds, ffmpegSpecialist.id], actions: ['plan', 'render']
    });
    assert.equal((await send(route, { fields: { ...submission, startupLog: 'START' } })).status, 400);
    assert.equal((await send(route, { fields: { ...submission, filmCutId: empty.split('/').at(-1) } })).status, 409);
    assert.equal((await send(route, { fields: { ...submission, filmCutId: foreign.split('/').at(-1) } })).status, 404);
    // The worker's simulated clock can put many completed replies ahead of
    // this brief. Open its actual history page, as a creator would.
    let history = store.conversation(project);
    while (!history.recent.some(row => row.id === briefId) && history.hasOlder) {
      history = store.conversation(project, history.page + 1);
    }
    const conversation = base + '?chat=' + history.page;
    const canvas = await (await send(conversation)).text();
    assert.match(canvas, /Render a saved cut[\s\S]*Roundtable screening/u);
    assert.doesNotMatch(canvas, /<option[^>]*>Empty fixture cut|Foreign fixture cut/u);

    let roundtablePath;
    if (testChromium) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
        await page.goto(origin + conversation);
        const form = page.locator(`#brief-${briefId} form`).filter({ has: page.getByRole('button', { name: 'Convene and run the recommendation' }) });
        const original = page.locator('#brief-' + briefId);
        await original.getByText('Production roundtable', { exact: true }).click();
        await original.getByText('Render a saved cut', { exact: true }).click();
        submission.requestId = await form.locator('[name="requestId"]').inputValue();
        await form.getByLabel('Content Studio cut').selectOption(selectedId);
        await form.getByRole('button', { name: 'Convene and run the recommendation' }).click();
        await page.waitForURL(url => url.pathname.startsWith(base + '/missions/'));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        roundtablePath = new URL(page.url()).pathname;
      } finally { await browser.close(); }
    } else {
      roundtablePath = await post(route, submission);
    }
    await post(`${selected}/captions`, { ...frozenTrack, cues: '00:00.100 --> 00:00.720\nReplacement footage.' });
    const shot = frozen.clips[0];
    await post(`${selected}/clips/${shot.id}/trim`, { start: '0.4', end: '1.1' });
    assert.equal(await post(route, submission), roundtablePath);
    assert.equal((await send(route, { fields: { ...submission, filmCutId: cutId } })).status, 409);

    async function advance(steps, path = roundtablePath) {
      for (let index = 0; index < steps; index++) {
        if (!await worker.tick()) {
          const stopped = store.missions.details(project, path.split('/').at(-1)).tasks.find(task => task.run_state !== 'completed');
          assert.fail(`Expected a runnable task at tick ${index + 1}. ${stopped?.specialist ?? ''} ${stopped?.run_state ?? ''} ${stopped?.answer ?? ''}`);
        }
        await runner.stop();
        at += 4000;
      }
    }
    await advance(roundtableTeam.length * 2);
    const roundtable = store.missions.details(project, roundtablePath.split('/').at(-1));
    assert.equal(roundtable.complete, true);
    if (live) assert.ok(roundtable.tasks.every(task => task.local_model === liveModel && task.model_provider === 'LM Studio'));
    const lead = roundtable.tasks.at(-1);
    const recommendation = JSON.parse(lead.lead_proposal).recommendation - 1;
    const recommended = JSON.parse(lead.proposal_missions)[recommendation];
    assert.ok(recommended, lead.answer);
    const { packet, format } = modelProposals.at(-1);
    assert.deepEqual(packet.assignments.map(({ agentId, actions }) => [agentId, actions]), [[ffmpegSpecialist.id, ['render']]]);
    assert.equal(format.properties.options.items.properties.tasks.maxItems, 1);
    assert.deepEqual(packet.savedCut, { title: frozen.title, format: frozen.format, clips: 1 });
    assert.doesNotMatch(JSON.stringify(packet), /red\.mp4|Hold on the beacon|Replacement footage/u);
    const alternate = await post(`${roundtablePath}/tasks/${lead.id}/proposal`, { option: String(1 - recommendation) });
    const candidate = store.missions.details(project, recommended);
    const alternative = store.missions.details(project, alternate.split('/').at(-1));
    assert.equal(candidate.state, 'ready');
    assert.equal(alternative.state, 'draft');
    assert.equal(candidate.tasks.length, 1);
    for (const mission of [candidate, alternative]) {
      const { roundtableFilmRevision, workspace, ...recipe } = JSON.parse(mission.tasks[0].input);
      assert.ok(roundtableFilmRevision);
      assert.equal(workspace, root);
      assert.deepEqual(recipe, JSON.parse(JSON.stringify(frozen)));
    }
    assert.equal(store.content.renders(project, selectedId).length, 0);
    await advance(2);
    const [rendered] = store.content.renders(project, selectedId);
    assert.deepEqual(rendered.captions, frozen.captions);
    assert.ok(Math.abs(rendered.durationSeconds - 0.9) < 0.1);
    const revisionId = rendered.revision_id;
    const review = `${base}/revisions/${revisionId}`;
    assert.ok(revisionId);
    assert.equal(store.projectDetails(project).revisions.find(row => row.id === revisionId).mission_id, recommended);
    assert.match(await (await send(`${base}/missions/${recommended}`)).text(), /Open rendered revision/u);
    assert.match(await (await send(selected)).text(), new RegExp(`revision-${revisionId}">Open revision`, 'u'));
    const media = `/releases/${revisionId}/watch/media`;
    assert.equal((await send(`${review}/preview/media`, { authenticated: false })).status, 401);
    assert.equal((await send(media, { authenticated: false })).status, 404);
    assert.equal((await send(`${review}/publish`, { fields: {} })).status, 409);
    await post(`${review}/review`, { decision: 'accepted', reviewer: 'Screening', evidence: 'Reviewed the picture, sound and captions.' });
    assert.equal((await send(media, { authenticated: false })).status, 404);
    await post(`${review}/publish`, {});
    const publicWatch = `/releases/${store.projectDetails(project).listing.release_id}/watch`;
    const video = await (await send(`${publicWatch}/media`, { authenticated: false })).arrayBuffer();
    assert.deepEqual(Buffer.from(video), await readFile(join(storageDirectory, rendered.preview.id)));
    const captions = await (await send(`${publicWatch}/captions`, { authenticated: false })).text();
    assert.match(captions, /Hold on the beacon\./u);
    assert.doesNotMatch(captions, /Replacement footage/u);
    assert.deepEqual(await readdir(scratchRoot), []);

    const marketing = `${base}/marketing`;
    const releaseId = store.projectDetails(project).listing.release_id;
    const kitPath = `${marketing}/releases/${releaseId}/export?format=json`;
    await post(`${marketing}/brief`, { version: '0', audience: 'Viewers who prefer captions', positioning: 'A short captioned screening',
      goal: 'Invite feedback on the pacing of the opening.' });
    const launchPath = await post(`${marketing}/mission`, { intent: 'launch-team', revisionId, version: '1',
      scopeId: store.missions.scope(project).id, requestId: randomUUID() });
    await advance(10, launchPath);
    const launch = store.missions.details(project, launchPath.split('/').at(-1));
    assert.equal(launch.complete, true);
    if (live) assert.ok(launch.tasks.every(task => task.local_model === liveModel && task.model_provider === 'LM Studio'));
    const drafts = store.marketing.details(project).assets.filter(asset => asset.mission_id === launch.id);
    assert.deepEqual(drafts.map(asset => asset.channel).sort(), Object.keys(marketingChannels).sort());
    assert.ok(drafts.every(asset => asset.revision_id === revisionId && !asset.approved_at));
    assert.ok(launchPackets.every(packet => packet.releaseEvidence.id === revisionId && packet.releaseEvidence.review === 'accepted' &&
      packet.releaseEvidence.captionLanguage === 'en' && packet.releaseEvidence.publiclyAvailable));
    assert.equal(launchPackets.length, 5);
    assert.equal((await send(kitPath)).status, 404);
    const social = drafts.find(asset => asset.channel === 'social');
    await post(`${marketing}/assets/${social.id}/approve`, { version: '1' });
    const kit = await (await send(kitPath)).json();
    assert.deepEqual(kit.copy, [{ channel: 'social', title: social.title, copy: social.copy }]);
    assert.equal(kit.destination.url, origin + publicWatch);
    assert.equal(kit.captions.url, origin + publicWatch + '/captions');

    const campaign = (await post(`${marketing}/audience`, { releaseId, label: 'Screening newsletter' })).split('#campaign-').at(-1);
    const campaignUrl = `${kit.releaseUrl}?campaign=${campaign}`;
    const trackedKit = await (await send(kitPath + '&campaign=' + campaign)).json();
    assert.deepEqual(trackedKit, { ...kit, releaseUrl: campaignUrl });
    assert.equal((await send(kitPath + '&campaign=' + earlierCampaign)).status, 404);
    assert.equal((await send(kitPath + '&campaign=unknown')).status, 404);
    assert.equal((await send(kitPath + '&campaign=' + campaign, { authenticated: false })).headers.get('location'), '/studio/sign-in');
    const plain = await (await send(kitPath.replace('format=json', 'format=txt') + '&campaign=' + campaign)).text();
    assert.ok(plain.includes(campaignUrl));
    const trackedZip = await send(kitPath.replace('format=json', 'format=zip') + '&campaign=' + campaign);
    assert.equal(trackedZip.status, 200);
    const archive = await yauzl.fromBufferPromise(Buffer.from(await trackedZip.arrayBuffer()));
    let manifest;
    for await (const entry of archive.eachEntry()) {
      if (entry.fileName !== 'press-kit.json') continue;
      manifest = JSON.parse(await buffer(await archive.openReadStreamPromise(entry)));
    }
    assert.deepEqual(manifest, { ...trackedKit, media: [] });

    const events = `/releases/${releaseId}/activity`;
    const experience = `/releases/${releaseId}/experience`;
    const audience = () => store.audience.projectReport(project).links.find(link => link.id === campaign);
    if (testChromium) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
      try {
        const editor = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await editor.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
        await editor.goto(origin + marketing + '#share-kits');
        const share = editor.locator('#share-' + releaseId);
        await share.getByText('Export with a campaign link').click();
        await share.getByLabel('Campaign').selectOption(campaign);
        const [download] = await Promise.all([editor.waitForEvent('download'), share.getByRole('button', { name: 'Export campaign copy as JSON' }).click()]);
        const downloadedKit = JSON.parse(await buffer(await download.createReadStream()));
        assert.deepEqual(downloadedKit, trackedKit);
        const viewer = await browser.newPage();
        const visit = viewer.waitForResponse(response => new URL(response.url()).pathname === events && response.status() === 204);
        await Promise.all([visit, viewer.goto(downloadedKit.releaseUrl)]);
        await viewer.locator('[data-destination-key="primary"]').click();
        await viewer.waitForURL(`${origin}${publicWatch}?campaign=${campaign}`);
        // A keepalive request can finish after the release page has navigated away.
        const deadline = Date.now() + 5000;
        while (audience().opens !== 1 && Date.now() < deadline) await wait(100);
        const report = phase => viewer.waitForResponse(response => new URL(response.url()).pathname === experience &&
          response.status() === 204 && new URLSearchParams(response.request().postData()).get('phase') === phase);
        const video = viewer.locator('video');
        await Promise.all([report('start'), video.evaluate(async media => {
          if (media.readyState < 1) await new Promise(resolve => media.addEventListener('loadedmetadata', resolve, { once: true }));
          media.currentTime = Math.max(0, media.duration - 0.15);
          const ended = new Promise(resolve => media.addEventListener('ended', resolve, { once: true }));
          await media.play();
          await ended;
        })]);
        assert.deepEqual([audience().starts, audience().completions], [1, 0]);
        await viewer.reload();
        await Promise.all([report('complete'), video.evaluate(media => media.play())]);
      } finally { await browser.close(); }
    } else {
      const visitFields = { kind: 'visit', campaign, browser: randomUUID() };
      assert.equal((await send(events, { fields: visitFields, authenticated: false })).status, 204);
      assert.equal((await send(events, { fields: { ...visitFields, kind: 'open', destination: 'primary' }, authenticated: false })).status, 204);
      for (const phase of ['start', 'complete']) {
        assert.equal((await send(experience, { fields: { phase, browser: visitFields.browser, campaign }, authenticated: false })).status, 204);
      }
    }
    const trackedAudience = audience();
    assert.deepEqual([trackedAudience.visits, trackedAudience.opens], [1, 1]);
    assert.equal(trackedAudience.destinations.find(destination => destination.key === 'primary')?.clicks, 1);
    assert.deepEqual([trackedAudience.starts, trackedAudience.completions], [1, 1]);
    assert.match(store.audience.analysisDraft(project, { releaseId, campaignId: campaign }).goal, /Hosted player reports: 1 start and 1 completion/u);
  });

  await t.test('keeps the original video brief through storyboard edits, team review, rough cut and release', async () => {
    const sourceBriefId = randomUUID();
    const treatment = 'A missed call in an empty control room. ' + 'Hold on the last light. '.repeat(60) + 'End in silence.';
    const canvas = await post('/studio/idea/video', { ...fields, title: 'The Signal Room', requestId: sourceBriefId, brief: treatment });
    const film = canvas.split('/')[3];
    const filmBase = `/studio/projects/${film}`;
    const index = `${filmBase}/content/storyboards`;
    await ffmpeg(['-i', join(sourceDirectory, 'red.mp4'), '-frames:v', '1', '-threads', '1', join(sourceDirectory, 'red.png')]);
    const still = await importAsset('Signal light still', 'red.png');
    for (const asset of [red, blue, still]) await post(`${asset.path}/pin`, { projectId: film });
    const sequence = { title: 'The signal returns', intent: 'Show the monitor before the light switches on.', format: 'landscape', sourceBriefId };
    const prefill = index + '?brief=' + sourceBriefId;
    assert.match(await (await send(canvas)).text(), /Storyboard this brief/u);
    assert.equal((await send(prefill.replace(film, other))).status, 404);
    assert.equal((await send(index.replace(film, other), { fields: { ...sequence, requestId: randomUUID() } })).status, 404);
    const form = await (await send(prefill)).text();
    assert.ok(form.includes(treatment));
    assert.match(form, /name="intent"[^>]*><\/textarea>/u);
    let requestId = randomUUID();
    let board;
    if (testChromium) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: testChromium, chromiumSandbox: true });
      try {
        const editor = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await editor.context().addCookies([{ name, value, url: origin }]);
        await editor.goto(origin + prefill);
        assert.equal(await editor.locator('[name="sourceBriefId"]').inputValue(), sourceBriefId);
        await editor.getByLabel('Sequence title').fill(sequence.title);
        await editor.getByLabel('What should this sequence communicate?').fill(sequence.intent);
        requestId = await editor.locator('input[name="requestId"]').inputValue();
        await editor.getByRole('button', { name: 'Create storyboard' }).tap();
        await editor.getByRole('heading', { name: sequence.title }).waitFor();
        board = new URL(editor.url()).pathname;
        await editor.getByLabel('Shot name').fill('The light');
        await editor.getByLabel('Framing and action').fill('A warm lamp fills the frame.');
        await editor.getByLabel('Still reference').selectOption(still.versionId);
        await editor.getByLabel('Footage version').selectOption(red.versionId);
        await editor.getByRole('button', { name: 'Add shot' }).tap();
        const image = editor.getByRole('img', { name: 'A warm lamp fills the frame.' });
        await image.scrollIntoViewIfNeeded();
        await editor.waitForFunction(() => document.querySelector('.art-reference').naturalWidth > 0);
        assert.equal(await editor.evaluate(() => document.documentElement.scrollWidth), 390);
      } finally { await browser.close(); }
    } else {
      board = await post(index, { ...sequence, requestId });
      await post(board + '/shots', { expected: '1', title: 'The light', picture: 'A warm lamp fills the frame.', stillId: still.versionId,
        videoId: red.versionId, start: '0', end: '1' });
    }
    const boardId = board.split('/').at(-1);
    assert.equal(await post(index, { ...sequence, requestId }), board);
    const laterId = randomUUID();
    store.postBrief(film, { id: laterId, brief: 'Unrelated ideas for a different sequence.' });
    assert.equal((await send(index, { fields: { ...sequence, requestId, sourceBriefId: laterId } })).status, 409);
    assert.equal((await send(board + '/2', { authenticated: false })).headers.get('location'), '/studio/sign-in');
    assert.equal((await send(board.replace(film, other) + '/2')).status, 404);
    const monitor = { title: 'The monitor', picture: 'A blue monitor flickers.', notes: 'Cut on the flicker.', start: '0.2', end: '0.9' };
    await post(board + '/shots', { expected: '2', ...monitor });
    assert.equal((await send(board + '/3/rough-cut', { fields: {} })).status, 409);
    const [, secondShot] = store.storyboards.get(film, boardId).shots;
    const save = `${board}/shots/${secondShot.id}/save`;
    assert.equal((await send(save, { fields: { ...monitor, expected: '2', videoId: blue.versionId } })).status, 409);
    assert.equal((await send(save, { fields: { ...monitor, expected: '3', videoId: still.versionId } })).status, 409);
    await post(save, { ...monitor, expected: '3', videoId: blue.versionId });
    await post(`${board}/shots/${secondShot.id}/up`, { expected: '4' });
    const version = board + '/5';
    const expectedShots = [['The monitor', blue.versionId, 200, 900], ['The light', red.versionId, 0, 1000]];
    assert.deepEqual(store.storyboards.get(film, boardId, 5).shots.map(({ title, video }) => [title, video.id, video.start, video.end]), expectedShots);
    assert.equal((await send(version + '/review', { fields: {} })).status, 409);
    store.missions.saveScope(film, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id, ffmpegSpecialist.id], actions: ['plan', 'render'] });
    const review = await post(version + '/review', {});
    assert.equal(await post(version + '/review', {}), review);
    const reviewId = review.split('/').at(-1);
    const draft = store.missions.details(film, reviewId);
    assert.deepEqual(draft.tasks.map(task => task.specialist), ['Storyboard Artist', 'Editor']);
    assert.equal((await send(`${review}/tasks/${draft.tasks[0].id}/remove`, { fields: {} })).status, 409);
    await post(save, { ...monitor, expected: '5', picture: 'A newer version changes the framing.', videoId: blue.versionId });
    assert.match(await (await send(version)).text(), /A blue monitor flickers/u);
    assert.equal(store.storyboards.get(film, boardId).sourceBriefId, sourceBriefId);
    assert.ok((await (await send(version)).text()).includes(treatment));
    assert.doesNotMatch(await (await send(version)).text(), /Save shot/u);
    store.library.unpin(film, blue.versionId);
    assert.equal((await send(version + '/rough-cut', { fields: {} })).status, 409);
    assert.equal(store.content.list(film).length, 0);
    await post(`${blue.path}/pin`, { projectId: film });
    const rough = await post(version + '/rough-cut', {});
    assert.equal(await post(version + '/rough-cut', {}), rough);
    const roughId = rough.split('/').at(-1);
    assert.deepEqual(store.content.details(film, roughId).clips.map(clip => [clip.version_id, clip.start_ms, clip.end_ms]),
      expectedShots.map(([, ...shot]) => shot));
    assert.match(await (await send(rough)).text(), /Source storyboard · Version 5/u);

    const renderMission = await post(rough + '/render', {});
    assert.match(await (await send(renderMission)).text(), /Source storyboard · Version 5/u);
    assert.equal(await worker.tick(), false);
    const run = async (path, count) => {
      const id = path.split('/').at(-1);
      await post(path + '/authorize', { mode: 'mission', reviewed: store.missions.details(film, id).reviewKey });
      for (let step = 0; step < count * 2; step++) {
        assert.equal(await worker.tick(), true);
        await runner.stop();
        at += 4000;
      }
      const finished = store.missions.details(film, id);
      assert.equal(finished.complete, true, JSON.stringify(finished.tasks.map(task => task.answer)));
    };
    await run(review, 2);
    assert.deepEqual(storyboardPackets.map(item => item.artist), [true, false]);
    assert.ok(storyboardPackets.every(({ packet }) => packet.canvasBrief === treatment));
    assert.deepEqual(storyboardPackets[0].packet.storyboard, storyboardPackets[1].packet.storyboard);
    assert.equal(storyboardPackets[1].packet.storyboard.shots[0].picture, monitor.picture);
    assert.equal(storyboardPackets[1].packet.priorHandoff, 'Hold on the monitor before the lamp comes on.');
    await run(renderMission, 1);
    const [finished] = store.content.renders(film, roughId);
    for (const [time, channel] of [['0.35', 2], ['1.15', 0]]) {
      const { stdout: pixel } = await ffmpeg(['-ss', time, '-i', join(storageDirectory, finished.preview.id), '-vf', 'crop=2:2,format=rgb24',
        '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
      assert.ok(pixel[channel] > 200);
    }
    await post(filmBase + '/revisions', { label: 'Storyboard screening', notes: 'Review the sequence before release.', destination: 'watch', filmRenderId: finished.id, hostVideo: 'yes' });
    const [revision] = store.projectDetails(film).revisions;
    assert.equal((await send(`${filmBase}/revisions/${revision.id}/publish`, { fields: {} })).status, 409);
    await post(`${filmBase}/revisions/${revision.id}/review`, { decision: 'accepted', reviewer: 'Screening', evidence: 'Verified both shots.' });
    await post(`${filmBase}/revisions/${revision.id}/publish`, {});
    const listing = '/releases/' + store.projectDetails(film).listing.release_id;
    const stream = await send(listing + '/watch/media', { authenticated: false });
    assert.deepEqual(Buffer.from(await stream.arrayBuffer()), await readFile(join(storageDirectory, finished.preview.id)));
    for (const path of [listing, listing + '/watch', listing + '/export']) {
      const publicPage = await send(path, { authenticated: false });
      assert.equal(publicPage.status, 200);
      assert.doesNotMatch(await publicPage.text(), /missed call|Unrelated ideas/u);
    }
    const playablePath = `${filmBase}/content/playable-film`;
    const addRender = `${playablePath}?render=${finished.id}`;
    assert.ok((await (await send(rough)).text()).includes(`href="${addRender}">Use in playable film`));
    assert.equal((await send(addRender.replace(film, other))).status, 404);
    const opening = await (await send(addRender)).text();
    assert.match(opening, /prefilled opening scene/u);
    assert.match(opening, new RegExp(`name="scene-s1-render"[\\s\\S]*?value="${finished.id}" selected`, 'u'));
    assert.equal(store.playableFilms.draft(film), null);
    await post(playablePath, { version: '0', title: 'The Signal Room', opening: 's1', 'scene-s1-label': 'Existing opening', intent: 'save' });
    const appended = await (await send(addRender)).text();
    assert.match(appended, /Review the added scene/u);
    assert.match(appended, /name="scene-s1-label" value="Existing opening"/u);
    assert.match(appended, new RegExp(`name="scene-s2-render"[\\s\\S]*?value="${finished.id}" selected`, 'u'));
    assert.equal(store.playableFilms.draft(film).scenes.length, 1);
  });
});
