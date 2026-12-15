import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { checkEdit, editingMoment, editRegions, lockDuration, measureFrames, shotList } from '../src/director-cuts.mjs';
import { coachingAnswer, coachingExercises, comparePlacement, comparisonPlanSource } from '../src/comparison-coaching.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { describedShots, inspectShots, measureSound, saveEditFrames } from '../src/edit-inspection.mjs';

const shot = (number, part = 'whole') => ({ number, part });
const director = { title: 'Sunrise', reason: 'Hold the opening.', shots: [shot(1), shot(2, 'ending')] };
const editor = { title: '<After dark>', reason: 'Shorter lead.', shots: [shot(2, 'opening'), shot(1)], preferred: 'B' };

test('keeps protected footage outside the choices, even for whole locked clips', () => {
  const clips = [1, 2, 3].map(n => ({ start_ms: 100, end_ms: n * 500 }));
  assert.deepEqual(editRegions(clips, { openingMs: 400, endingMs: 1400 }),
    { opening: [clips[0]], editable: [clips[1]], ending: [clips[2]] });
  assert.throws(() => editRegions(clips, { openingMs: 450, endingMs: 0 }), /locks/u);
  for (const invalid of ['-1', '0.01', '1e-1', '3601', '0.0001']) assert.throws(() => lockDuration(invalid));
});

test('selects bounded measurements, rejects invented shots, repeated trims and model-supplied files', () => {
  assert.equal(measureFrames(Buffer.alloc(48 * 27), { start_ms: 0, end_ms: 100 })[0].end_ms, 100);
  const group = measureFrames(Buffer.alloc(48 * 27 * 80), { start_ms: 250, end_ms: 10250 });
  assert.equal(group.length, 3);
  const shots = shotList(Array(20).fill(group));
  assert.equal(shots.length, 32);
  assert.equal(new Set(shots.map(s => s.clip)).size, 20);
  assert.equal(shots[0].start_ms, 250);
  assert.equal(shots[1].end_ms, 10250);
  for (const wrong of [{ shots: [] }, { shots: [shot(33)] }, { shots: [shot(1), shot(1)] },
    { shots: [shot(1, 'later')] }, { shots: [{ ...shot(1), filename: 'other.mov' }] }, { path: '../' },
    { shots: director.shots }, { preferred: 'C' }]) {
    assert.throws(() => checkEdit({ shots, director }, { ...editor, ...wrong }), /distinct|repeated/u);
  }
});

test('a mark stays on the right placement when protected footage shifts or leaves the measured list', () => {
  const clips = Array.from({ length: 3 }, () => ({ start_ms: 200, end_ms: 1200 }));
  const moment = (clip, sourceMs, openingMs = 1000) => editingMoment(clips, {
    review: { moment: { clip, sourceMs } }, openingMs, endingMs: 500
  });
  assert.equal(moment(1, 200).locked, 'opening');
  assert.equal(moment(1, 200).clip, undefined);
  assert.equal(moment(2, 200).clip, 1);
  assert.equal(moment(2, 200).originalClip, 2);
  assert.equal(moment(2, 200, 500).clip, 2);
  assert.equal(moment(3, 699).clip, 2);
  assert.equal(moment(3, 700).locked, 'ending');
});

test('a review follows one placement through a new edit and never guesses at a missing or repeated mark', () => {
  const a = { id: 'first', version_id: 'same', sha256: 'video', start_ms: 100, end_ms: 1100 };
  const b = { ...a, id: 'return' };
  const compare = (selected, sourceMs = 300, duration = 3) => comparePlacement({ original: [a, b], selected, duration,
    variant: 'A', review: { moment: { clip: 2, sourceMs }, positionMs: sourceMs + 900 } });
  assert.equal(compare([a, b]).shiftMs, 0);
  assert.equal(compare([b, a]).shiftMs, -1000);
  assert.equal(compare([b, a], 100).candidateMs, 0);
  const split = [{ ...b, end_ms: 300 }, a, { ...b, start_ms: 300 }];
  assert.equal(compare(split).candidateMs, 1200);
  assert.equal(compare(split, 299).candidateMs, 199);
  assert.equal(compare([a, { ...b, end_ms: 300 }]).match, 'removed');
  assert.equal(compare([{ ...b, sha256: 'other' }]).match, 'removed');
  assert.equal(compare([b, b]).match, 'repeated');
  assert.equal(compare([b, b]).candidateMs, undefined);
  assert.equal(compare([a, b], 300, 1.2).match, 'unknown');
  const pair = { id: 'pair', baseline_id: 'before', candidate_id: 'after', verdict: 'equivalent', criterion: 'Where is the bell?' };
  const plan = (evidence, id) => comparisonPlanSource(pair, { evidence }, id).canvasReference.view;
  assert.equal(plan(compare([b, a], 100), 'after').ms, 0);
  for (const evidence of [compare([a]), compare([b, b]), compare([a, b], 300, 1.2)]) {
    assert.equal(plan(evidence, 'after').ms, null);
    assert.equal(plan(evidence, 'before').ms, 1200);
  }
});

test('film reviewers can select only playback checks and questions grounded in the saved edit', () => {
  for (const role of ['editor', 'sound-effects-designer', 'cinematics-editorial-lead']) {
    for (const match of ['unique', 'removed', 'repeated', 'unknown']) {
      const review = coachingExercises(role, { kind: 'film', match, shiftMs: -400 });
      for (const exercise of [1, 2]) for (const question of [1, 2]) {
        const { answer } = review.read(JSON.stringify({ exercise, question }));
        assert.match(answer, /^Studio exercise · .+\?$/u);
        if (match !== 'unique') assert.doesNotMatch(answer, /earlier|later|mark/u);
      }
      for (const value of [{ exercise: 1 }, { question: 2 }, { exercise: 1, question: 0 },
        { exercise: 1, question: 2, text: 'The character looks up.' }, { exercise: '2', question: 1 }]) {
        assert.throws(() => review.read(JSON.stringify(value)));
      }
    }
  }
  for (const [shiftMs, word] of [[-400, 'earlier'], [0, 'understand'], [400, 'later']]) {
    const review = coachingExercises('editor', { kind: 'film', match: 'unique', shiftMs });
    assert.ok(review.read('{"exercise":1,"question":1}').answer.includes(word));
  }
  for (const role of ['gameplay-designer', 'playability-specialist', 'game-systems-lead']) {
    const game = coachingExercises(role, { kind: 'game' });
    for (const exercise of [1, 2]) assert.match(game.read(JSON.stringify({ exercise })).answer, /^Studio exercise · /u);
    assert.throws(() => game.read('{"exercise":1,"question":2}'));
    assert.throws(() => coachingExercises(role, { kind: 'film' }));
  }
});

test('specialists can discuss the second shot without inventing a timestamp for it', () => {
  const advice = tryThis => coachingAnswer(JSON.stringify({ tryThis, why: 'Check the rhythm.' }));
  assert.equal(advice('Watch the second shot.').answer, 'Watch the second shot. Check the rhythm.');
  assert.throws(() => coachingAnswer(JSON.stringify({ tryThis: 'Tap each button once.',
    why: "Notice how the player interacts with the '" })), /qualitative check/);
  for (const sentence of ['At 1000 ms.', 'Try 0:04.', 'Wait two seconds.', 'Jump ahead one second.', '**Watch**',
    'Tap the #action button.', 'Watch both side by side.']) {
    assert.throws(() => advice(sentence), /qualitative check/);
  }
});

test('splitting a shot on a second copy of the footage does not produce a different edit', () => {
  const shots = [{ number: 1, clip: 1, start_ms: 0, end_ms: 2000 }, { number: 2, clip: 2, start_ms: 0, end_ms: 1000 },
    { number: 3, clip: 3, start_ms: 1000, end_ms: 2000 }];
  const context = { shots, sources: shots.map(() => ({ source: 1 })), director: { ...director, shots: [shot(1)] } };
  assert.throws(() => checkEdit(context, { ...editor, shots: [shot(2), shot(3)] }), /repeated/u);
  assert.equal(checkEdit(context, { ...editor, shots: [shot(3), shot(2)] }).length, 2);
});

const ffmpeg = (args, options) => promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
  ['-nostdin', '-v', 'error', ...args], { timeout: 20000, ...options });
const model = process.env.GAMEBRAIN_TEST_EDIT_OLLAMA;
const visionModel = process.env.GAMEBRAIN_TEST_EDIT_VISION;
const direction = 'Use both shots. Start A dark, then bright. Start B bright and finish dark, with a shorter first shot.';

test('directs two private cuts from measured footage and opens either as a separate editable sequence', t => direct(t, false));
test('Storyboard Artist inspects only approved frames and passes verified notes to both editors', t => direct(t, true));
test('directs and reopens two cuts against saved captions without speech recognition', t => direct(t, false, 'captions'));
test('pairs a measured voice take with inspected shots and keeps both cuts in sync', t => direct(t, true, 'speech'));

async function direct(t, inspect, timing) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-edit-')));
  const sourceDirectory = join(root, 'in');
  const storageDirectory = join(root, 'renders');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory: join(root, 'library') });
  const reviewMedia = createReviewMedia({ sourceDirectory, storageDirectory });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  let recognitions = 0;
  const speech = timing === 'speech' ? {
    async inspect() { return { version: 'fixture', digest: 'c'.repeat(64) }; },
    async recognize(pcm, digest) {
      assert.equal(digest, 'c'.repeat(64));
      assert.equal((await stat(pcm)).size, 64000);
      recognitions++;
      return { language: 'en', words: [[250, 800, 'Night.'], [1000, 1670, 'Day.']] };
    }
  } : null;
  const film = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia, workbenchFiles, speech });
  const seen = [];
  const frames = [];
  const liveVision = inspect && visionModel && createOllamaBackend({ model: visionModel, vision: true,
    address: process.env.GAMEBRAIN_TEST_EDIT_VISION_ORIGIN });
  const visionBackend = inspect ? {
    provider: 'ollama', model: visionModel || 'storyboard:fixture',
    async installedDigest() { return liveVision ? liveVision.installedDigest() : 'b'.repeat(64); },
    async complete(request) {
      const [bytes] = request.messages[1].images;
      if (request.retryFrame) assert.deepEqual(Buffer.from(bytes, 'base64'), frames.at(-1));
      else frames.push(Buffer.from(bytes, 'base64'));
      assert.equal(request.messages[1].images.length, 1);
      assert.ok(!JSON.stringify(request.messages.map(m => m.content)).includes('Dawn'));
      if (liveVision) return liveVision.complete(request);
      return { complete: true, message: { role: 'assistant',
        content: JSON.stringify({ subject: frames.length === 1 ? 'Dark <frame>' : 'White frame' }) } };
    }
  } : undefined;
  const live = model && createOllamaBackend({ model });
  const backend = {
    provider: 'ollama', model: model || 'editing:fixture',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      seen.push(packet);
      if (live) return live.complete(request);
      if (timing) {
        const isB = Boolean(packet.directing.director);
        const proposal = { title: 'Time', reason: 'Follow the words.',
          matches: isB ? { line1: 2, line2: 1 } : { line1: 1, line2: 2 }, ...(isB && { preferred: 'A' }) };
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(proposal) } };
      }
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(packet.directing.director ? editor : director) } };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg: film,
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, visionBackend, loadQaFrame: workbenchFiles.readImage }) });
  const accessKey = 'editing-room-fixture';
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles, webBuilds, workbenchFiles });
  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  if (!await film.ready().catch(() => false)) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1' || live) assert.fail('FFmpeg unavailable.');
    return t.skip('Needs FFmpeg with H.264 and AAC.');
  }
  await mkdir(sourceDirectory);
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=330:r=48000:d=3', join(sourceDirectory, 'music.wav')]);
  await ffmpeg(['-f', 'lavfi', '-i', 'color=black:s=320x180:r=24:d=1.25', '-f', 'lavfi', '-i', 'color=white:s=320x180:r=24:d=1.25',
    '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=2.5', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0',
    '-c:a', 'aac', '-c:v', 'libx264', '-threads', '1', join(sourceDirectory, 'day.mp4')]);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signed = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, Cookie: signed ? cookie : '' }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, (await result.text()).slice(-900));
    return result.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Dawn', media: 'film', creator: 'Fixture', description: 'Two shots.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  const cut = await post(base + '/content/cuts', { title: 'Original', format: 'landscape' });
  const cutId = cut.split('/').at(-1);
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Night & Day', file: 'day.mp4', label: 'Raw' })).split('#version-');
  await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
  await post(cut + '/clips', { versionId, start: '0.25', end: '2.25' });
  const [music, musicVersion] = (await post('/studio/library/assets', { title: 'Bell', file: 'music.wav', label: 'Mix' })).split('#version-');
  await post(`${music}/versions/${musicVersion}/pin`, { projectId: project });
  await post(cut + '/audio-cues', { versionId: musicVersion, kind: 'music', start: '0.1', end: '2.1', level: '90',
    at: '0', fadeIn: '0.1', fadeOut: '0' });
  const clip = store.content.details(project, cutId).clips[0];
  const direct = cut + '/direct';
  const form = { requestId: randomUUID(), direction };
  assert.equal((await send(direct, form, false)).status, 401);
  assert.equal((await send(direct, form)).status, 409);
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id, ffmpegSpecialist.id], actions: ['plan', 'render'] };
  store.missions.saveScope(project, scope);
  let html = await (await send(cut)).text();
  let voice, voiceId;
  if (timing) {
    const before = html.match(/name="sourceHash" value="([a-f0-9]+)"/u)[1];
    assert.doesNotMatch(html, /name="timing"/u);
    form.timing = timing;
    if (speech) {
      await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=990:r=48000:d=2', join(sourceDirectory, 'voice.wav')]);
      [voice, voiceId] = (await post('/studio/library/assets', { title: 'Voice', file: 'voice.wav', label: 'Dry' })).split('#version-');
      await post(`${voice}/versions/${voiceId}/pin`, { projectId: project });
      await post(cut + '/narration', { versionId: voiceId });
    } else {
      await post(cut + '/captions', { label: 'Saved', language: 'en',
        cues: '00:00.250 --> 00:00.940\n<Night>.\n\n00:01.000 --> 00:01.940\nDay.' });
    }
    html = await (await send(cut)).text();
    assert.match(html, /Time both edits to/u);
    assert.equal(html.includes('value="speech"'), Boolean(speech));
    assert.equal((await send(direct, { ...form, scopeId: store.missions.scope(project).id, sourceHash: before })).status, 409);
  }
  assert.match(html, /Draft editing mission/u);
  form.sourceHash = html.match(/name="sourceHash" value="([a-f0-9]+)"/u)[1];
  form.scopeId = store.missions.scope(project).id;
  assert.equal(html.includes('Have the Storyboard Artist inspect'), inspect);
  if (inspect) form.inspect = 'frames';
  else assert.equal((await send(direct, { ...form, inspect: 'frames' })).status, 409);
  assert.equal((await send(direct, { ...form, musicId: randomUUID() })).status, 409);
  form.musicId = store.content.details(project, cutId).audioCues[0].id;
  assert.equal((await send(direct, { ...form, opening: '1', ending: '1' })).status, timing === 'captions' ? 409 : 400);
  form.opening = '0.25';
  form.ending = '0.25';
  const path = await post(direct, form);
  const id = path.split('/').at(-1);
  const comparison = base + '/content/edits/' + id;
  assert.equal(await post(direct, form), path);
  assert.equal((await send(direct, { ...form, ending: '0' })).status, 409);
  assert.equal((await send(direct, { ...form, direction: 'different' })).status, 409);
  const draft = store.missions.details(project, id);
  if (timing) {
    assert.equal((await send(direct, { ...form, timing: '' })).status, 409);
    assert.match(await (await send(path)).text(), /Timing for both cuts/u);
    if (speech) {
      store.library.unpin(project, voiceId);
      assert.equal((await send(path + '/authorize', { mode: 'mission', reviewed: draft.reviewKey })).status, 409);
      await post(`${voice}/versions/${voiceId}/pin`, { projectId: project });
    }
  }
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.tasks.slice(1, -2).map(task => task.specialist),
    [...(timing ? ['Dialogue Specialist'] : []), ...(inspect ? ['Storyboard Artist'] : []), 'Film Director', 'Editor']);
  if (inspect) {
    assert.match(await (await send(path)).text(), /Storyboard Artist · up to 32 private frames/u);
    assert.equal((await send(direct, { ...form, inspect: '' })).status, 409);
    assert.equal((await send(comparison + '/frames/1')).status, 409);
  }
  assert.equal((await send(`${path}/tasks/${draft.tasks[0].id}/remove`, {})).status, 409);
  assert.equal((await send(comparison)).status, 409);
  assert.equal(await worker.tick(), false);
  assert.equal(frames.length, 0);
  await post(`${cut}/clips/${clip.id}/trim`, { start: '0', end: '0.85' });
  await post(`${cut}/audio-cues/${form.musicId}/remove`, {});
  assert.equal((await send(direct, { ...form, requestId: randomUUID() })).status, 409);
  await post(path + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  for (let i = 0; i < 18 && await worker.tick(); i++) {
    await runner.stop();
    at += 4000;
    if (inspect && i === 1) {
      assert.match(await (await send(comparison + '/shots')).text(), /artist’s notes are unavailable/u);
      assert.equal((await send(comparison)).status, 409);
    }
  }
  const done = store.missions.details(project, id);
  assert.equal(done.complete, true, JSON.stringify(done.tasks.map(task => [task.run_state, task.answer, task.last_error])));
  assert.equal(seen.length, 2);
  assert.equal(seen[0].missionGoal, direction);
  assert.equal(seen[0].directing.director, undefined);
  assert.ok(seen[1].directing.director);
  assert.equal(JSON.stringify(seen).includes(versionId), false);
  assert.ok(seen[0].directing.shots[0].sound.rmsDb < -10);
  assert.equal(seen[0].directing.shots[0].frame, undefined);
  assert.equal(frames.length, inspect ? 2 : 0);
  assert.match(await (await send(path)).text(), /Compare both cuts/u);
  assert.equal((await send(comparison.replace(project, other))).status, 404);
  assert.match((await send(comparison, undefined, false)).headers.get('location'), /^\/studio\/sign-in/u);
  const page = await (await send(comparison)).text();
  assert.match(page, /Open B as editable cut/u);
  const framePath = comparison + '/frames/1';
  if (inspect) {
    const notes = seen[0].directing.shots.map(shot => shot.subject);
    assert.deepEqual(notes, seen[1].directing.shots.map(shot => shot.subject));
    assert.ok(notes.every(note => note.length));
    assert.match(page, /Storyboard Artist’s shot list/u);
    if (!liveVision) assert.match(page, /Dark &lt;frame&gt;/u);
    assert.equal((await send(framePath.replace(project, other))).status, 404);
    assert.equal((await send(framePath, undefined, false)).status, 303);
    assert.equal((await send(comparison + '/frames/3')).status, 404);
    const saved = await send(framePath);
    assert.equal(saved.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await saved.arrayBuffer()), frames[0]);
    assert.ok(!frames[0].equals(frames[1]));
    const collect = comparison + '/shots';
    const pick = number => ({ ['shot-' + number]: store.missions.editFrame(project, id, number).sha256 });
    assert.equal((await send(collect, {})).status, 409);
    assert.equal((await send(collect, { 'shot-1': pick(2)['shot-2'] })).status, 409);
    assert.equal((await send(collect, { ...pick(1), start_ms: '0' })).status, 409);
    assert.equal((await send(collect, pick(1), false)).status, 401);
    assert.equal((await send(collect.replace(project, other), pick(1))).status, 404);
    const custom = await post(collect, { ...pick(2), ...pick(1) });
    const details = () => store.content.details(project, custom.split('/').at(-1));
    assert.deepEqual(details().clips.map(c => [c.start_ms, c.end_ms]), [[500, 1250], [1250, 2000]]);
    assert.equal(details().audioCues.length, 0);
    await post(`${custom}/clips/${details().clips[0].id}/remove`, {});
    assert.equal(await post(collect, { ...pick(1), ...pick(2) }), custom);
    assert.equal(details().clips.length, 1);
  } else {
    assert.equal((await send(framePath)).status, 404);
    assert.equal(seen[0].directing.shots[0].subject, undefined);
  }
  assert.doesNotMatch(page, /<After dark>/u);
  const { choices } = store.missions.editChoices(project, id);
  assert.equal(store.content.renders(project, cutId).length, 0);
  assert.equal(store.content.renders(project).length, 2);
  assert.deepEqual(await readdir(scratchRoot), []);
  const first = { renderId: choices[0].renderId, sha256: choices[0].preview.sha256 };
  if (timing) {
    assert.equal(recognitions, Number(Boolean(speech)));
    assert.deepEqual(seen[0].directing.lines.map(l => l.text), [speech ? 'Night.' : '<Night>.', 'Day.']);
    assert.deepEqual(seen[0].directing.lines, seen[1].directing.lines);
    assert.equal(seen[0].directing.shots[0].label, 'Night & Day');
    assert.match(page, /Switch to B at this moment/u);
    assert.doesNotMatch(page, /<Night>/u);
    assert.deepEqual(choices[0].captions, choices[1].captions);
    if (speech) {
      assert.ok(!JSON.stringify(seen).includes(voiceId));
      store.library.unpin(project, voiceId);
      assert.equal((await send(comparison + '/A', first)).status, 409);
      await post(`${voice}/versions/${voiceId}/pin`, { projectId: project });
    }
  }
  assert.equal((await send(comparison + '/A', { ...first, sha256: '0'.repeat(64) })).status, 409);
  store.library.unpin(project, musicVersion);
  assert.equal((await send(comparison + '/A', first)).status, 409);
  await post(`${music}/versions/${musicVersion}/pin`, { projectId: project });
  store.library.unpin(project, versionId);
  assert.equal((await send(comparison + '/A', first)).status, 409);
  await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
  for (const [i, option] of choices.entries()) {
    const open = comparison + '/' + option.variant;
    const data = { renderId: option.renderId, sha256: option.preview.sha256 };
    assert.deepEqual(store.content.renders(project, option.editId), []);
    assert.equal((await send(open, { ...data, renderId: choices[1 - i].renderId })).status, 409);
    assert.equal((await send(open, data, false)).status, 401);
    const created = await post(open, data);
    assert.equal(created, base + '/content/cuts/' + option.editId);
    assert.equal(store.content.renders(project, option.editId)[0].id, option.renderId);
    assert.deepEqual(store.content.cutRender(project, option.editId, option.renderId).preview, option.preview);
    const timeline = () => store.content.details(project, option.editId).clips;
    const times = timeline().map(c => [c.start_ms, c.end_ms]);
    assert.deepEqual(times[0], [250, 500]);
    assert.deepEqual(times.at(-1), [2000, 2250]);
    const [cue] = store.content.details(project, option.editId).audioCues;
    assert.equal(cue.version_id, musicVersion);
    assert.equal(cue.end_ms, 100 + times.reduce((sum, [start, end]) => sum + end - start, 0));
    if (timing) {
      const reopened = store.content.details(project, option.editId);
      assert.deepEqual(reopened.captions, option.captions);
      assert.equal(reopened.narration?.version_id, voiceId);
      const duration = speech ? 2000 : 1940;
      assert.equal(times.reduce((total, [a, b]) => total + b - a, 0), duration);
      assert.ok(Math.abs(option.duration * 1000 - duration) < 45, String(option.duration));
      const media = await inspectMedia(join(storageDirectory, option.preview.id));
      const audio = media.streams.find(s => s.type === 'audio');
      assert.ok(Math.abs(audio.durationSeconds * 1000 - duration) < 25, String(audio.durationSeconds));
      const vtt = await send(`${base}/content/renders/${option.renderId}/captions`);
      assert.equal(vtt.status, 200);
      assert.match(await vtt.text(), /Day\./u);
    }
    if (!live) {
      assert.equal(cue.fade_out_ms, 350);
      if (!timing) assert.deepEqual(times.slice(1, -1), i ? [[1250, 1700], [500, 1250]] : [[500, 1250], [1550, 2000]]);
      const { stdout } = await ffmpeg(['-ss', '0.45', '-i', join(storageDirectory, option.preview.id), '-vf', 'scale=1:1,format=gray',
        '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
      assert.ok(i ? stdout[0] > 240 : stdout[0] < 15);
    }
    await post(`${created}/clips/${timeline()[0].id}/trim`, { start: '0.1', end: '0.8' });
    assert.equal(await post(open, data), created);
    assert.equal(timeline()[0].start_ms, 100);
  }
  assert.equal(store.content.details(project, cutId).clips[0].end_ms, 850);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      phone.setDefaultTimeout(10000);
      await phone.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await phone.goto(origin + path);
      await phone.getByText('Compare both cuts').tap();
      await phone.waitForURL(origin + comparison);
      await phone.waitForFunction(() => [...document.querySelectorAll('video')].every(video => video.readyState >= 1));
      assert.equal(await phone.locator('video').count(), 2);
      if (inspect) {
        await phone.locator('.shot-sheet').scrollIntoViewIfNeeded();
        await phone.waitForFunction(() => [...document.querySelectorAll('.shot-sheet img')].filter(img => img.naturalWidth).length === 2);
        await phone.getByLabel('Select shot 2').check();
        await phone.getByText('Open selected shots as B-roll').tap();
        await phone.getByRole('heading', { name: /B-roll/u }).waitFor();
        await phone.goto(origin + comparison);
      }
      assert.equal(await phone.evaluate(() => document.body.scrollWidth), 390);
      if (timing) {
        await phone.locator('.line-matches').first().getByText(/Day\./u).tap();
        await phone.waitForFunction(() => document.querySelector('video').currentTime >= 1);
        const time = await phone.locator('video').first().evaluate(video => { video.pause(); return video.currentTime; });
        await phone.getByText('Switch to B at this moment').tap();
        await phone.waitForFunction(at => Math.abs(document.querySelectorAll('video')[1].currentTime - at) < 0.04, time);
        await phone.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.textTracks[0]?.cues?.length === 2));
      }
      await phone.locator('.shot-strip').first().getByRole('button', { name: 'Ending', exact: true }).tap();
      await phone.waitForFunction(() => document.querySelector('video').currentTime > 1);
      const download = phone.waitForEvent('download');
      await phone.getByText('Download MP4').last().tap();
      assert.equal((await download).suggestedFilename(), 'GameBrain-B.mp4');
      await phone.getByText('Open B as editable cut').tap();
      await phone.waitForURL(origin + base + '/content/cuts/' + choices[1].editId);
      assert.equal(await phone.locator('form[action$="/direct"]').count(), 1);
    } finally { await browser.close(); }
  }
  store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const changed = await (await send(cut)).text();
  const again = await post(direct, { ...form, musicId: '', requestId: randomUUID(), scopeId: store.missions.scope(project).id,
    sourceHash: changed.match(/name="sourceHash" value="([a-f0-9]+)"/u)[1] });
  assert.equal(store.missions.details(project, again.split('/').at(-1)).state, 'ready');
  if (!live && !inspect && !timing) {
    for (let i = 0; i < 8 && await worker.tick(); i++) {
      await runner.stop();
      at += 4000;
    }
    const failed = store.missions.details(project, again.split('/').at(-1));
    assert.equal(failed.tasks[1].run_state, 'failed');
    assert.match(failed.tasks[1].answer, /distinct shot numbers/u);
    assert.equal(store.content.renders(project).length, 2);
  }
}

test('audio measurements respect trim offsets and cannot assign a level to missing audio', () => {
  const samples = Buffer.alloc(8 * 2 * 100);
  for (let i = 0; i < 400; i++) samples.writeInt16LE(-16384, i * 2);
  const shots = [400, 450, 500].map(start_ms => ({ start_ms, end_ms: start_ms + 50 }));
  measureSound(shots, samples, 400);
  assert.deepEqual(shots.map(shot => shot.sound), [{ rmsDb: -6, peakDb: -6 }, { rmsDb: -96, peakDb: -96 }, undefined]);
});

test('rejects switched descriptions, invalid output and a changed model before sending another frame', async () => {
  const frames = ['one', 'two'].map((sha256, i) => ({ number: i + 1, image: { sha256 } }));
  const shots = frames.map(({ number, image }) => ({ number, frame: { image } }));
  const notes = frames.map(({ number, image }) => ({ number, sha256: image.sha256, subject: 'a boat' }));
  assert.throws(() => describedShots(shots, notes.slice(1)));
  assert.throws(() => describedShots(shots, [{ ...notes[0], sha256: 'two' }, notes[1]]));
  let calls = 0;
  const input = { editInspection: { frames }, digest: 'first' };
  const backend = {
    installedDigest: async () => calls ? 'second' : 'first',
    async complete() {
      calls++;
      return { complete: true, message: { role: 'assistant', content: '{"subject":"a boat"}' } };
    }
  };
  const read = async () => Buffer.from('fixture');
  await assert.rejects(inspectShots(input, backend, read), /changed/u);
  assert.equal(calls, 1);
  backend.installedDigest = async () => 'first';
  backend.complete = async () => ({ complete: true, message: { role: 'assistant', content: '{"subject":"tree","path":"other"}' } });
  await assert.rejects(inspectShots(input, backend, read), /Invalid/u);
  calls = 0;
  backend.complete = async request => {
    calls++;
    if (!request.retryFrame) return { truncated: true };
    return { complete: true, message: { role: 'assistant', content: '{"subject":"tree"}' } };
  };
  assert.equal((await inspectShots(input, backend, read)).data.observations.length, 2);
  assert.equal(calls, 4);
});

test('a failed extraction rolls back earlier saved frames', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-frame-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const shots = [0, 1].map(start_ms => ({ start_ms, end_ms: start_ms + 100 }));
  await assert.rejects(saveEditFrames(shots, createWorkbenchFiles(root), shot => {
    if (shot.start_ms) throw new Error('frame unavailable');
    return Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(20)]);
  }), /frame unavailable/u);
  assert.deepEqual(await readdir(root), []);
});
