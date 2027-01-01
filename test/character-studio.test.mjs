import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { compareImports, measureImport, repeatFinding, resultChoices } from '../src/cast/import-result.mjs';
import { blenderSpecialist, createBlenderRunner } from '../src/blender-runner.mjs';
import { castAdvice, castCrew, castPacket, castStep } from '../src/cast/crew.mjs';
import { defaultLook, looks, readLook } from '../src/cast/look.mjs';
import { acting } from '../src/cast/model.mjs';
import { reviewMarks, syncAdvice, syncCrew, syncTargets } from '../src/cast/sync.mjs';
import { mouthMarks, cueWindow } from '../src/cast/cues.mjs';
import { buildPortrait, dialogueWave, exportPortrait, speechMotion, voiceLevels } from '../src/cast/render.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { readVoiceWave } from '../src/voice-recording.mjs';
import { createVoiceRunner, voiceSpecialist } from '../src/voice-runner.mjs';
import { createFilmAssemblyRunner, filmAssemblySpecialist } from '../src/playable-film.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const native = process.env.GAMEBRAIN_TEST_BLENDER;
const godot = process.env.GAMEBRAIN_TEST_GODOT;
const run = promisify(execFile);
const character = { id: 'watch-keeper', name: 'Mina & Kai', greeting: 'Count again.', fallback: 'Listen for three pulses.',
  version: '0', canon: 'PRIVATE station code 7395', persona: 'Waits before answering.' };
const projectDetails = { title: 'Three boats', media: 'film', creator: 'Studio', description: 'At watch in the harbor.' };
const design = overrides => ({ ...defaultLook, requestId: randomUUID(), cardVersion: '1', pose: 'listen',
  design: 'Night watch', output: 'model', ...overrides });

test('lip shape preserves a closure and a rounded vowel even at the same volume in the GLB', async t => {
  const levels = Array(96).fill(98);
  assert.equal(speechMotion(levels), levels);
  for (const invalid of ['m', '.'.repeat(289), ['p']]) {
    assert.throws(() => speechMotion(levels, invalid), /original voice take/u);
  }
  const motion = speechMotion(levels, 'aaapuuuoaaaeeep');
  assert.equal(motion.opening[3], 0);
  assert.equal(motion.width[5], 66);
  assert.equal(motion.width[12], 111);
  assert.ok(motion.opening[5] < motion.opening[7] && motion.opening[7] < motion.opening[9]);
  assert.deepEqual(motion.opening.slice(-6), Array(6).fill(0));
  assert.deepEqual(motion.width.slice(-6), Array(6).fill(100));
  const { bytes } = await exportPortrait(defaultLook, 'listen', motion);
  const glb = await readGlbDocument(bytes, bytes.length);
  const clip = glb.animations[0];
  assert.equal(clip.channels.length, 8);
  const channel = clip.channels.find(({ target }) => glb.nodes[target.node].name === 'LipFrame');
  assert.equal(channel.target.path, 'scale');
  const keys = glb.accessors[clip.samplers[channel.sampler].output];
  assert.equal(keys.count, 97);
  assert.equal(keys.type, 'VEC3');
  assert.ok(!bytes.includes('aaapuuuoaaaeeep'));
  if (!godot && !native) return;
  const dir = await mkdtemp(join(tmpdir(), 'gb-lips-'));
  t.after(() => rm(dir, { recursive:true, force:true, maxRetries:3 }));
  const model = join(dir, 'actor.glb');
  await writeFile(model, bytes);
  if (godot) {
    const probe = new URL('../fixtures/film/north-sound/actor-test.gd', import.meta.url);
    const { stdout } = await run(godot, ['--headless', '--path', dir, '--log-file', join(dir,'actor.log'),
      '--script', fileURLToPath(probe), '--', model, 'shapes'], { timeout:30000, windowsHide:true });
    assert.match(stdout, /GameBrain actor Listen 4.*8 tracks/u);
  }
  if (native) {
    const output = join(dir, 'screen.blend');
    const build = createBlenderRunner({ executable:native }).portraitScene;
    await build(dir, output, [model, output]);
    const check = [
      'import bpy', 's = bpy.context.scene', 'lip = s.objects["LipFrame"]',
      's.frame_set(4)', 'assert s.objects["Mouth"].scale.z < .05',
      's.frame_set(6)', 'assert abs(lip.scale.x - .66) < .01 and lip.scale.y > 1.03',
      's.frame_set(13)', 'assert abs(lip.scale.x - 1.11) < .01'
    ].join('\n');
    await run(native, ['--background', '--factory-startup', '--disable-autoexec', output,
      '--python-exit-code','1', '--python-expr',check], { timeout:30000, windowsHide:true });
  }
});

test('all editable parts, silent gestures and speech tracks make an animated GLB with no dialog or external files', async () => {
  assert.throws(() => readLook({ ...defaultLook, skin: '__proto__' }), /character design/u);
  assert.throws(() => voiceLevels(Buffer.alloc(10240)), /audible/u);
  const samples = Buffer.alloc(192000);
  for (let i = 18000; i < 20000; i += 2) samples.writeInt16LE(15000, i);
  const levels = voiceLevels(samples);
  assert.equal(levels.length, 96);
  assert.equal(levels[9] > 90 && levels[27] === 0, true);
  for (let i = 0; i < 7; i++) {
    const look = Object.fromEntries(Object.entries(looks).map(([name, opts]) =>
      [name, Object.keys(opts)[i % Object.keys(opts).length]]));
    const pose = Object.keys(acting)[i % 3];
    const { bytes, counts } = await exportPortrait(look, pose, i % 2 ? levels : null);
    assert.ok(counts.triangles > 1000 && counts.triangles < 150000);
    const doc = await readGlbDocument(bytes, bytes.length);
    assert.equal(doc.animations.length, 1);
    assert.equal(doc.animations[0].channels.length, i % 2 ? 7 : 4);
    assert.equal(doc.animations[0].name, acting[pose][0]);
    assert.equal(doc.buffers.length, 1);
    assert.equal(doc.buffers[0].uri, undefined);
    assert.equal(doc.images, undefined);
    assert.ok(doc.animations[0].channels.every(({ target }) => doc.nodes[target.node]?.name));
  }
});

test('a 107 card survives upgrade, relocated recovery and rollback with its own managed files', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'gb-portrait-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const host = join(workspace, 'host');
  await mkdir(host);
  const path = join(host, 'studio.sqlite');
  const initial = openStudio(path);
  const project = initial.createProject(projectDetails);
  initial.npcCards.save(project, character);
  const before = initial.npcCards.list(project);
  initial.close();
  const old = new DatabaseSync(path);
  try { old.exec('DROP TABLE character_design; PRAGMA user_version = 107;'); }
  finally { old.close(); }
  const rollback = join(workspace, 'rollback');
  assert.equal((await backupStudio(host, rollback)).schema, 107);
  const upgraded = openStudio(path);
  let saved, glb;
  try {
    assert.deepEqual(upgraded.npcCards.list(project), before);
    const { id } = character;
    assert.deepEqual(upgraded.designs.history(project, id), []);
    const fields = design();
    const original = upgraded.designs.prepare(project, id, fields);
    const libraryFiles = createLibraryFiles({ storageDirectory: join(host, 'library') });
    saved = await buildPortrait(original, { libraryFiles, runner: {} }, result =>
      upgraded.designs.retain(project, id, fields, original, result));
    glb = await readFile(join(host, 'library', saved.versionId));
  } finally { upgraded.close(); }
  const snapshot = join(workspace, 'snapshot');
  const other = join(workspace, 'other');
  assert.equal((await backupStudio(host, snapshot)).schema, studioSchemaVersion);
  assert.equal((await restoreStudioBackup(snapshot, other)).schema, studioSchemaVersion);
  const copy = openStudio(join(other, 'studio.sqlite'));
  try {
    const design = copy.designs.get(project, character.id, saved.id);
    const motion=copy.actors.view(project,null,design.id,null);
    assert.equal(motion.portrait.id,design.id);
    assert.equal(motion.initial.name,character.name);
    assert.deepEqual(motion.initial.look,defaultLook);
    assert.ok(!JSON.stringify(motion).includes(character.greeting));
    assert.equal(design.model_id, saved.versionId);
    assert.equal(design.hasModel, 1);
    assert.deepEqual(await readFile(join(other, 'library', design.model_id)), glb);
    assert.equal(copy.catalog().length, 0);
  } finally { copy.close(); }
  const stopped = join(workspace, 'previous');
  await restoreStudioBackup(rollback, stopped);
  const previous = new DatabaseSync(join(stopped, 'studio.sqlite'), { readOnly: true });
  try {
    assert.equal(previous.prepare('PRAGMA user_version').get().user_version, 107);
    assert.equal(previous.prepare("SELECT name FROM sqlite_schema WHERE name = 'character_design'").get(), undefined);
    assert.equal(previous.prepare('SELECT COUNT(*) AS n FROM project_character').get().n, 1);
  } finally { previous.close(); }
});

async function fixture(t, { timingRequest, configureModel, useBlender, withVoice, withGame, speech, withEngine } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'gb-cast-'));
  const storageDirectory = join(root, 'library');
  const sourceDirectory = join(root, 'sources');
  const scratchRoot = join(root, 'worker');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory, sourceDirectory });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review-media') });
  const common = { scratchRoot, libraryFiles, reviewMedia };
  const localText = configureModel?.({ store, scratchRoot });
  const ffmpeg = withVoice ? createFilmRunner({ ...common, jobs: store.ffmpegJobs }) : undefined;
  const blender = useBlender && createBlenderRunner({ ...common, jobs: store.blenderJobs, executable: native });
  const workbenchFiles = withGame && createWorkbenchFiles(join(root, 'workbench'));
  const webBuilds = withGame && createWebBuilds({ storageDirectory: join(root, 'web') });
  const filmAssembly = withGame && createFilmAssemblyRunner({ jobs: store.filmAssemblyJobs, webBuilds, reviewMedia,
    dialogueWave: ffmpeg?.dialogueWave });
  const browserQa = withGame && chrome && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles,
    getRevision: store.revisionWebBuild, executable: chrome });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    godot: withEngine && createGodotRunner({ jobs:store.godotJobs, executable:godot, outputRoot:join(root,'builds'),
      playerGames:{ store, libraryFiles }, desktopChecks:{ studioState:root, scratchRoot:join(root,'checks') } }),
    ffmpeg, blender, localText, filmAssembly, browserQa,
    voice: speech && createVoiceRunner({ jobs: store.voiceJobs, scratchRoot, reviewMedia, ...speech }) });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, timingRequest, accessKey, libraryFiles, reviewMedia, webBuilds, workbenchFiles });
  let browser, stopped;
  async function stop() {
    if (stopped) return;
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    stopped = true;
  }
  t.after(async () => {
    await stop();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, auth = true) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, Cookie: auth ? cookie : '' }
  });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, (await response.text()).slice(-600));
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject(projectDetails);
  store.npcCards.save(project, character);
  const base = '/studio/projects/' + project;
  const path = base + '/characters/' + character.id + '/studio';
  let voice;
  if (withVoice) {
    await mkdir(sourceDirectory);
    const name = 'private-voice-name.wav';
    const samples = Buffer.alloc(192000);
    for (let i = 18000; i < 20000; i += 2) samples.writeInt16LE(Math.round(17000 * Math.sin(i * Math.PI / 48)), i);
    const header = Buffer.alloc(44);
    header.write('RIFF'); header.writeUInt32LE(samples.length + 36, 4); header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
    header.writeUInt32LE(24000, 24); header.writeUInt32LE(48000, 28); header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(samples.length, 40);
    await writeFile(join(sourceDirectory, name), Buffer.concat([header, samples]));
    voice = await libraryFiles.attach(name, snapshot => store.library.save(null, {
      title: 'Audition', label: 'First reading', tool: 'Fixture'
    }, snapshot));
    store.library.pin(project, voice.assetId, voice.versionId);
  }
  async function open() {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 1160, height: 860 } });
    page.setDefaultTimeout(15000);
    await page.goto(origin + '/studio/sign-in');
    await page.locator('input[name="key"]').fill(accessKey);
    await page.locator('form button').click();
    await page.waitForURL(origin + '/studio');
    return page;
  }
  return { store, root, storageDirectory, runner, send, post, project, origin, base, path, voice, open, stop };
}

test('save an exact card and look once, reject stale updates and reopen with intact creator choices', async t => {
  const { store, project, path, send, post, storageDirectory } = await fixture(t);
  assert.equal((await send(path, design(), false)).status, 401);
  assert.equal((await send(path + '/timing')).status, 405);
  assert.equal((await send(path.replace(character.id, 'missing'))).status, 404);
  const original = await (await send(path)).text();
  assert.ok(original.includes('Mina &amp; Kai'));
  assert.doesNotMatch(original, /PRIVATE station|Waits before/u);
  assert.equal((await send(path, design({ cut: 'invented' }))).status, 400);
  assert.equal((await send(path, design({ cardVersion: '2' }))).status, 409);
  assert.equal((await send(path, design({ pose: 'prototype' }))).status, 400);
  assert.equal((await send(path, design({ output: 'scene' }))).status, 409);
  assert.equal((await send(path, design({ voiceId: randomUUID() }))).status, 409);
  const fields = design({ design: 'Keep <two> & “one”' });
  const saved = await post(path, fields);
  assert.equal(saved, path + '?take=' + fields.requestId);
  assert.equal(await post(path, fields), saved);
  assert.equal(await post(path, { ...fields, requestId: randomUUID() }), saved);
  assert.equal((await send(path, { ...fields, hat: 'none' })).status, 409);
  const first = store.designs.get(project, character.id, fields.requestId);
  assert.equal(first.scene_id, null);
  assert.equal(first.voice_id, null);
  assert.equal(first.hasModel, 1);
  assert.deepEqual(first.settings.look, defaultLook);
  assert.deepEqual(await readdir(storageDirectory), [first.model_id]);
  const model = '/studio/library/assets/' + first.modelAsset + '/versions/' + first.model_id + '/download';
  const bytes = Buffer.from(await (await send(model)).arrayBuffer());
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.doesNotMatch(bytes.toString('latin1'), /Mina|PRIVATE|Count again|three pulses|Waits before/u);
  assert.notEqual((await send(model, undefined, false)).status, 200);
  store.library.unpin(project, first.model_id);
  assert.equal(store.designs.get(project, character.id, fields.requestId).hasModel, 0);
  assert.equal(await post(path, fields), saved);
  assert.equal(store.designs.get(project, character.id, fields.requestId).hasModel, 1);
  const other = store.createProject({ ...projectDetails, media: 'game' });
  store.npcCards.save(other, character);
  assert.equal((await send(saved.replace(project, other))).status, 404);
  assert.equal((await send(path.replace(project, other), fields)).status, 409);
  store.npcCards.save(project, { ...character, name: 'Kai', version: '1' }, character.id);
  assert.equal((await send(path, fields)).status, 409);
  const review = await (await send(saved)).text();
  assert.match(review, /belongs to v1/u);
  assert.ok(review.includes('Keep &lt;two&gt; &amp; “one”'));
  await post(path, design({ cardVersion: '2', design: 'Daylight', hat: 'none' }));
  const [next, old] = store.designs.history(project, character.id);
  assert.equal(next.settings.actor.name, 'Kai');
  assert.equal(next.settings.look.hat, 'none');
  assert.deepEqual(old, first);
  assert.equal(store.catalog().length, 0);
});

async function readRehearsal(response, privateValues = []) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.match(response.headers.get('content-disposition'), /attachment; filename="gamebrain-godot-performance.zip"/u);
  const archive = await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()), { strictFileNames: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const parts = [];
      for await (const part of stream) parts.push(part);
      const body = Buffer.concat(parts);
      assert.ok(!files.has(entry.fileName));
      for (const value of ['private-voice-name', 'Mina & Kai', 'PRIVATE station', character.greeting, ...privateValues]) {
        assert.ok(!body.includes(value), entry.fileName);
      }
      files.set(entry.fileName, body);
    }
  } finally { archive.close(); }
  const expected = ['README.md', 'actor.gd', 'actor.glb', 'main.tscn', 'main.gd', 'performance.json',
    'gamebrain-godot.json', 'project.godot', 'smoke.gd'];
  if (JSON.parse(files.get('performance.json')).sound) expected.push('take.wav');
  assert.deepEqual([...files.keys()].sort(), expected.sort());
  return files;
}

async function rehearse(root, files) {
  const directory = await mkdtemp(join(root, 'godot-performance-'));
  for (const [name, bytes] of files) await writeFile(join(directory, name), bytes);
  const { smokeScript, startupMarker } = JSON.parse(files.get('gamebrain-godot.json'));
  const { output } = await runGodotSmoke({ directory, executable: godot, entry: smokeScript });
  assert.ok(output.includes(startupMarker));
  assert.match(output, /96 frames checked at 24 fps/u);
  return output;
}

test('a silent gesture opens without an audio tool and an old or damaged model cannot enter a rehearsal', async t => {
  const { path, root, store, project, storageDirectory, send, post } = await fixture(t);
  const fields = design({ design: 'PRIVATE wardrobe choice' });
  const view = await post(path, fields);
  const saved = store.designs.get(project, character.id, fields.requestId);
  const page = await (await send(view)).text();
  assert.match(page, /Rehearse in Godot/u);
  assert.doesNotMatch(page, /name="recording"/u);
  const route = path + '/godot';
  const request = { take: fields.requestId, mark: '48' };
  assert.equal((await send(route)).status, 405);
  assert.equal((await send(route, request, false)).status, 401);
  assert.equal((await send(route, { ...request, take:randomUUID() })).status, 404);
  assert.equal((await send(route, { ...request, mark:'9' })).status, 400);
  assert.equal((await send(route, { ...request, recording:randomUUID() })).status, 409);
  const files = await readRehearsal(await send(route, request), [fields.design, project, root, request.take]);
  assert.deepEqual(JSON.parse(files.get('performance.json')), { schema:1, fps:24, frames:96, sound:false,
    marks:[{frame:48,label:'Gesture'}], start:0, opening:[], width:[] });
  const model = join(storageDirectory, saved.model_id);
  assert.deepEqual(files.get('actor.glb'), await readFile(model));
  if (godot) assert.match(await rehearse(root, files), /Two passes returned to frame 48/u);
  store.library.unpin(project, saved.model_id);
  assert.equal((await send(route, request)).status, 409);
  store.library.pin(project, saved.modelAsset, saved.model_id);
  const bad = Buffer.from(files.get('actor.glb'));
  bad[17] ^= 1;
  await writeFile(model, bad);
  assert.equal((await send(route, request)).status, 409);
  await writeFile(model, files.get('actor.glb'));
  store.npcCards.save(project, { ...character, version:'1', greeting:'Are you there?' }, character.id);
  assert.equal((await send(route, request)).status, 409);
});

test('the editable Godot rehearsal preserves all lip shapes and requires separate consent for the matching audio',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 90000 }, async t => {
    const { path, voice, root, store, project, runner, send, post, storageDirectory } = await fixture(t, { withVoice:true });
    t.mock.method(store.content, 'voiceArticulation', () => '....eeeepouuuoaa....');
    const source = design({ voiceId:voice.versionId });
    const saved = await post(path, source);
    const model = store.designs.get(project, character.id, source.requestId);
    const route = path + '/godot';
    const request = { take:source.requestId, mark:'9' };
    const include = { ...request, recording:voice.versionId };
    const secrets = [root, project, voice.versionId, source.requestId, model.model_id, model.settings.voice.articulation];
    const silent = await readRehearsal(await send(route, request), secrets);
    assert.ok(!silent.has('take.wav'));
    assert.equal((await send(route, { ...request, recording:randomUUID() })).status, 409);
    const files = await readRehearsal(await send(route, include), secrets);
    assert.deepEqual(files.get('actor.glb'), silent.get('actor.glb'));
    const data = JSON.parse(files.get('performance.json'));
    assert.deepEqual(data.marks[data.start], { label:'Closed', frame:9 });
    assert.deepEqual(data.opening, model.settings.levels.opening);
    assert.deepEqual(data.width, model.settings.levels.width);
    assert.equal(data.sound, true);
    assert.equal(files.get('take.wav').length, 192044);
    readVoiceWave(files.get('take.wav'));
    if (godot) assert.match(await rehearse(root, files), /30 fps: [1-9]\d*\. Two passes returned to frame 9/u);
    const original = runner.portraitWave;
    t.mock.method(runner, 'portraitWave', async recording => {
      const bytes = await original(recording);
      store.library.unpin(project, voice.versionId);
      return bytes;
    });
    assert.equal((await send(route, include)).status, 409);
    assert.equal((await send(route, include)).status, 409);
    assert.doesNotMatch(await (await send(saved)).text(), /name="recording"/u);
    assert.deepEqual(await readRehearsal(await send(route, request)), silent);
    store.library.pin(project, voice.assetId, voice.versionId);
    await writeFile(join(storageDirectory, voice.versionId), 'Corrupted');
    assert.equal((await send(route, include)).status, 409);
  });

test('timing requires a pinned recording and tracks the right frames through a real export',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG }, async t => {
    const { path, store, storageDirectory, project, voice, send, post } = await fixture(t, { withVoice: true });
    const voiceId = voice.versionId;
    const timing = await send(path + '/timing', { voiceId });
    assert.equal(timing.status, 200);
    const { levels } = await timing.json();
    assert.ok(levels[9] > 90 && levels[27] === 0);
    const fields = design({ voiceId });
    const result = await post(path, fields);
    const saved = store.designs.get(project, character.id, fields.requestId);
    assert.deepEqual(saved.settings.levels, levels);
    assert.equal(saved.settings.voice.id, voiceId);
    const file = join(storageDirectory, saved.model_id);
    const glb = await readFile(file);
    assert.doesNotMatch(glb.toString('latin1'), /private-voice-name|Mina|Audition|PRIVATE station/u);
    assert.equal((await readGlbDocument(glb, glb.length)).animations[0].channels.length, 7);
    if (godot) {
      const probe = new URL('../fixtures/film/north-sound/actor-test.gd', import.meta.url);
      await writeFile(file + '.glb', glb);
      const { stdout } = await run(godot, ['--headless', '--path', storageDirectory, '--log-file',
        join(storageDirectory, 'test.log'), '--script', fileURLToPath(probe), '--', file + '.glb'],
      { timeout: 30000, windowsHide: true });
      assert.match(stdout, /GameBrain actor Listen 4.*7 tracks/u);
    }
    store.library.unpin(project, voiceId);
    assert.match(await (await send(result)).text(), /saved voice is unavailable/u);
    assert.equal((await send(path + '/timing', { voiceId })).status, 409);
    assert.equal((await send(path, fields)).status, 409);
    store.library.pin(project, voice.assetId, voiceId);
    await writeFile(join(storageDirectory, voiceId), 'Corrupted');
    assert.equal((await send(path + '/timing', { voiceId })).status, 409);
    assert.equal((await send(path, { ...fields, design: 'Changed', requestId: randomUUID() })).status, 409);
    assert.equal(store.designs.history(project, character.id).length, 1);
  });

test('Blender builds a three-camera scene alongside the GLB with a separately approved shot',
  { skip: !native, timeout: 140000 }, async t => {
    const { root, store, storageDirectory, project, path, send, post } = await fixture(t, { useBlender: true });
    const scopeId = store.missions.saveScope(project, { mode: 'mission', workspace: root,
      agentIds: [blenderSpecialist.id], actions: ['render'] });
    const fields = design({ output: 'scene', scopeId, pose: 'search' });
    assert.equal((await send(path, { ...fields, scopeId: randomUUID() })).status, 409);
    const link = await post(path, fields);
    const saved = store.designs.get(project, character.id, fields.requestId);
    assert.equal(saved.hasScene, 1);
    assert.equal(saved.hasModel, 1);
    assert.match(await (await send(link)).text(), /Draft screen test/u);
    const file = join(storageDirectory, saved.scene_id);
    const blend = await readFile(file);
    assert.equal(blend.toString('ascii', 0, 7), 'BLENDER');
    for (const value of [root, 'PRIVATE station', 'Mina & Kai', 'C:\\Users\\', '/home/']) assert.ok(!blend.includes(value));
    await run(native, ['--background', '--factory-startup', '--disable-autoexec', file, '--python-exit-code', '1',
      '--python-expr', "import bpy; s=bpy.context.scene; assert s.name=='Night watch' and all(s.objects[x].type=='CAMERA' for x in ['Close','Portrait','Profile']); assert s.frame_start==1 and s.frame_end==96 and s.render.fps==24; assert not s.render.use_stamp_filename"],
    { timeout: 30000, windowsHide: true });
    const screen = path + '/screen';
    const request = { take: saved.id, scopeId, requestId: randomUUID(), camera: 'Portrait', format: 'landscape' };
    assert.equal((await send(screen, { ...request, camera: 'Bogus' })).status, 400);
    assert.equal((await send(screen, { ...request, scopeId: randomUUID() })).status, 409);
    const target = await post(screen, request);
    assert.equal(await post(screen, request), target);
    assert.equal((await send(screen, { ...request, format: 'square' })).status, 409);
    assert.equal(store.missions.details(project, target.split('/').at(-1)).state, 'draft');
    assert.equal(await post(path, fields), link);
    assert.equal((await readdir(storageDirectory)).length, 2);
    const autoScope = store.missions.saveScope(project, { mode: 'yolo', workspace: root,
      agentIds: [blenderSpecialist.id], actions: ['render'] });
    assert.equal((await send(screen, request)).status, 409);
    const auto = await post(screen, { ...request, scopeId: autoScope, requestId: randomUUID() });
    assert.notEqual(store.missions.details(project, auto.split('/').at(-1)).state, 'draft');
    store.library.unpin(project, saved.scene_id);
    assert.equal((await send(screen, { ...request, scopeId: autoScope, requestId: randomUUID() })).status, 409);
  });

test('speech marks distinguish sound cues from volume and keep one second inside the take', () => {
  const sounds = '....eeeepouuoona.';
  const levels = Array(96).fill(75);
  assert.deepEqual(mouthMarks(undefined), []);
  assert.deepEqual(mouthMarks(Array(96).fill(0)), []);
  const marks = mouthMarks(speechMotion(levels, sounds), sounds);
  const at = key => marks.find(x => x.key === key)?.frame;
  assert.equal(at('meet'), 9);
  assert.ok(at('wide') < 9 && at('round') > 9);
  const burst = levels.map((_,i) => i === 25 ? 90 : i === 24 ? 42 : 0);
  assert.deepEqual(mouthMarks(burst).map(x => x.key), ['start','peak','rest']);
  for (let frame = 1; frame <= 96; frame++) {
    const range = cueWindow(frame);
    assert.ok(range.start >= 1 && range.start <= frame && range.stop <= 4);
    assert.equal(range.stop * 24 - range.start + 1, 24);
    assert.ok(frame <= range.stop * 24);
  }
});

test('lip sync close-up, cue replay and speech marks follow the selected recording on a phone',
  { skip: !chrome || !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 60000 }, async t => {
    const { store, open, path, origin, voice } = await fixture(t, { withVoice:true });
    const mock = t.mock.method(store.content, 'voiceArticulation', () => '....eeeepouuuoaa....');
    const page = await open();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width:375, height:812 });
    await page.goto(origin + path);
    const frame = page.locator('[data-scrub]');
    const panel = page.locator('[data-lip-check]');
    const button = name => panel.getByRole('button', { name });
    const select = page.locator('[name=voiceId]');
    await page.waitForFunction(() => !document.querySelector('[data-gesture]').disabled);
    assert.ok(await panel.isHidden());
    await select.selectOption(voice.versionId);
    await panel.locator('summary').click();
    await button(/Closed · frame 9/u).click();
    assert.equal(await frame.inputValue(), '9');
    assert.match(await panel.innerText(), /M, B or P/u);
    const drawing = () => page.locator('#portrait').evaluate(canvas => canvas.toDataURL().length);
    const normal = await drawing();
    await panel.getByLabel('Close-up').check();
    assert.notEqual(await drawing(), normal);
    for (const width of [320, 375, 1160]) {
      await page.setViewportSize({ width, height:812 });
      assert.ok(await panel.evaluate(el => document.documentElement.scrollWidth <= innerWidth &&
        [...el.querySelectorAll('button')].every(x => x.offsetHeight >= 44 && x.offsetWidth >= 44)));
    }
    await button('Next frame').focus();
    await page.keyboard.press('Enter');
    assert.equal(await frame.inputValue(), '10');
    await button('Previous frame').focus();
    await page.keyboard.press('Space');
    await button('Replay 1 second').click();
    await page.waitForFunction(() => document.querySelector('[data-take]').currentTime > .05);
    await button('Replay 1 second').waitFor();
    assert.equal(await frame.inputValue(), '9');
    assert.ok(await page.locator('[data-take]').evaluate(el => el.paused && el.currentTime < 1.6));
    await frame.press('End');
    const replay = panel.locator('[data-loop-cue]');
    assert.equal(await replay.evaluate(button => {
      button.click();
      const label = button.textContent;
      button.click();
      return label;
    }), 'Stop replay');
    assert.equal(await frame.inputValue(), '96');
    // Release the stop key after the one-second preview has already ended.
    await replay.focus();
    await replay.evaluate(el => el.click());
    await page.keyboard.down('Space');
    await button('Replay 1 second').waitFor();
    await page.keyboard.up('Space');
    assert.equal(await frame.inputValue(), '96');
    assert.ok(await page.locator('[data-take]').evaluate(el => el.paused));
    await page.getByLabel('Design name').fill('The greeting');
    await page.locator('[data-save]').click();
    await page.waitForURL(url => url.pathname === path && url.searchParams.has('take'));
    await panel.locator('summary').click();
    await button(/Closed · frame 9/u).click();
    assert.equal(await frame.inputValue(), '9');
    await select.selectOption('');
    assert.ok(await panel.isHidden());
    mock.mock.restore();
    await select.selectOption(voice.versionId);
    await panel.locator('summary').click();
    assert.equal(await button(/Closed/u).count(), 0);
    await button(/Open · frame 10/u).click();
    assert.equal(await frame.inputValue(), '10');
    assert.deepEqual(errors, []);
  });

test('desktop and phone creators can turn, change, play, scrub, save and revisit a take',
  { skip: !chrome, timeout: 90000 }, async t => {
    const { project, store, path, base, origin, voice, open } = await fixture(t,
      { withVoice: Boolean(process.env.GAMEBRAIN_TEST_FFMPEG) });
    const page = await open();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (request.url().startsWith('http') && !request.url().startsWith(origin + '/')) errors.push('unexpected host');
    });
    await page.goto(origin + base + '/characters');
    await page.locator('details.panel summary').first().click();
    await page.getByRole('link', { name: 'Character studio', exact: true }).click();
    await page.waitForURL(origin + path);
    const frame = page.locator('[data-scrub]');
    const gesture = page.locator('[data-gesture]');
    const ready = async () => page.waitForFunction(() => document.querySelector('[data-gesture]')?.disabled === false);
    await ready();
    const select = (field, value) => page.locator('select[name=' + field + ']').selectOption(value);
    await select('dye', 'plum');
    await page.getByText('Face and hair', { exact: true }).click();
    await select('cut', 'bob');
    await select('pose', 'agree');
    assert.equal(await page.locator('[data-pose]').textContent(), 'Nod');
    for (const width of [1160, 375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.ok(await page.locator('#portrait').evaluate(el => {
        const client = el.getBoundingClientRect();
        return client.width > 220 && Math.abs(client.width - client.height) < 1;
      }));
    }
    await page.locator('[data-home]').click();
    assert.equal(await page.locator('[data-turn]').inputValue(), '0');
    await page.locator('[data-light]').selectOption('sun');
    if (voice) {
      await select('voiceId', voice.versionId);
      await page.getByText('Voice timing ready.', { exact: false }).waitFor();
    }
    await gesture.click();
    await page.waitForFunction(() => Number(document.querySelector('[data-scrub]').value) > 5);
    await frame.press('End');
    assert.equal(await frame.inputValue(), '96');
    assert.equal(await gesture.textContent(), 'Play take');
    assert.equal(await page.locator('[data-take]').evaluate(el => el.paused), true);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-png]').click()]);
    assert.equal(download.suggestedFilename(), 'portrait-96.png');
    const png = await readFile(await download.path());
    assert.equal(png.readUInt32BE(16), 1024);
    assert.equal(png[25], 6); // RGBA
    assert.ok(png.length > 10000);
    await page.getByLabel('Design name').fill('Winter clothing');
    await page.locator('[data-save]').click();
    await page.waitForURL(url => url.pathname === path && url.searchParams.has('take'));
    await ready();
    const saved = store.designs.get(project, character.id, new URL(page.url()).searchParams.get('take'));
    assert.equal(saved.settings.pose, 'agree');
    assert.equal(saved.settings.look.dye, 'plum');
    assert.equal(saved.settings.look.cut, 'bob');
    assert.equal(saved.settings.voice?.id, voice?.versionId);
    assert.equal(await page.locator('[name=dye]').inputValue(), 'plum');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
  });

const castingModel = process.env.GAMEBRAIN_TEST_CAST_LM_STUDIO;
const dock = 'A ferry mechanic hears a loose part before the last crossing. A passenger begs to sail tonight.';
const performanceNotes = [
  { name: 'Ari', habit: 'Counts under her breath.', motive: 'Needs to stop the sailing. Keeps counting the engine knocks.', fact: 'A missing bolt is in the bilge.' },
  { greeting: 'Hear that? Every seventh turn.', fallback: 'Wait for the engine to go quiet.' },
  { choiceA: 'Show me.', replyA: 'Look in the bilge. There’s the missing bolt.',
    choiceB: 'Cast off anyway.', replyB: 'Count the passengers first.' },
  { check: 'cause', keep: 'replyB' },
  { expression: 'frown', note: 'Hold for one beat after seventh.' },
  { wardrobe: 'flight', dye: 'plum', hat: 'visor', accent: 'lemon', detail: 'none', reason: 'The cuff keeps oil off the hand.' },
  { makeup: 'wind', continuity: 'angle' },
  { pose: 'listen', beat: 'turn' },
  { gestures: 'search-agree', expressionA: 'alert', expressionB: 'frown', why: 'Find the missing part or nod toward the passengers.' },
  { test: 'silence', reason: 'Look for the turn toward the engine.', title: 'The seventh knock' }
];

function castingFixture(t, { timingRequest, model, withVoice, invalid, withGame, speech, withEngine } = {}) {
  const packets = [];
  const configureModel = ({ store, scratchRoot }) => {
    const live = model && createOpenBotTextBackend({ scratchRoot, executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
      backend: createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN }) });
    return createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
      provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-casting',
      async installedDigest() { return live ? live.installedDigest() : 'b'.repeat(64); },
      async complete(request) {
        const packet = JSON.parse(request.messages[1].content);
        if (packet.engineStudy) {
          packets.push(packet);
          const content = packet.engineStudy.stage === 'review' ? '{"weakestSource":"docs","nextCheck":"isolate"}'
            : JSON.stringify({pick:request.format.properties.pick.enum[0]});
          return { complete:true, message:{ role:'assistant', content } };
        }
        if (packet.comparison.kind === 'lip-sync') {
          packets.push(packet);
          assert.match(request.messages[0].content, /cannot see the actor/u);
          const first = packet.comparison.shapes ? 'meet' : 'peak';
          const choices = packet.comparison.testing ? [first,'sampling','tool',request.format.properties.pick.enum[0],'quiet']
            : ['peak','sampling','tool','quiet'];
          const pick = choices[packet.comparison.choices.length];
          assert.ok(request.format.properties.pick.enum.includes(pick));
          return { complete:true, message:{ role:'assistant', content:JSON.stringify({ pick }) } };
        }
        if (speech && packet.comparison.kind === 'voice') {
          const stock = Boolean(speech.kokoroPython);
          const first = stock ? { pace:'measured' } : { pace:'steady', pitch:'low', spacing:'light' };
          const choice = request.format.required.includes('pace') ? first
            : request.format.required.includes('change') ? { change:stock ? 'steady' : 'linked' } : { pick:'B', check:'handoff' };
          return { complete: true, message: { role:'assistant', content:JSON.stringify(choice) } };
        }
        const index = Object.keys(packet.comparison.handoffs).length;
        packets.push(packet);
        assert.match(request.messages[0].content, /cannot see a character or hear a performance/u);
        if (live) return live.complete(request);
        const handoff = Object.fromEntries(request.format.required.map(key => [key, performanceNotes[index][key]]));
        assert.equal(Object.values(handoff).includes(undefined), false);
        if (index === invalid) handoff.gestures = 'search-search';
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(handoff) } };
      }
    } });
  };
  return fixture(t, { timingRequest, configureModel, withVoice, withGame, speech, withEngine }).then(context => {
    const { store: { missions }, root, project, runner, base, post } = context;
    const scope = mode => missions.saveScope(project, { mode, workspace: root, agentIds: [specialistConsultant.id], actions: ['plan'] });
    let clock = Date.now();
    const worker = createMissionWorker({ missions, runner, clock: () => clock });
    const tick = async () => {
      const progress = await worker.tick();
      await runner.stop();
      clock += 4000;
      return progress;
    };
    const complete = async path => {
      const id = path.split('/').at(-1);
      const info = () => missions.details(project, id);
      if (info().state === 'draft') {
        assert.equal(await tick(), false);
        await post(path + '/authorize', { mode: 'mission', reviewed: info().reviewKey });
      }
      for (let i = 0; i < info().tasks.length * 2; i++) {
        assert.ok(await tick(), JSON.stringify(info().tasks.map(row => [row.specialist, row.run_state, row.answer])));
      }
      const report = info();
      assert.ok(report.complete, JSON.stringify(report.tasks.map(row => [row.specialist, row.run_state, row.answer])));
      return report;
    };
    const finish = async path => {
      await complete(path);
      return missions.casting.read(project, path.split('/').at(-1));
    };
    return { ...context, missions, call: base + '/casting', scope, finish, complete, tick, packets };
  });
}

test('a timing handoff selects a measurable frame before an engine and lead propose a test', () => {
  const marks = reviewMarks({ levels:speechMotion(Array(96).fill(60), 'eppouaooe'), voice:{articulation:'eppouaooe'} });
  assert.ok(marks.length >= 2);
  assert.throws(() => syncCrew('voice-specialist'), /Choose an engine/u);
  assert.ok(syncTargets.some(target => target.name === 'Custom Engine Specialist'));
  for (const target of syncTargets) {
    const choices = [];
    const packet = { target:target.id, shapes:true, marks, choices };
    const crew = syncCrew(target.id);
    assert.equal(crew[2][0].id, target.id);
    assert.throws(() => syncAdvice(crew[2][0].id, packet));
    for (const [role] of crew) {
      const step = syncAdvice(role.id, packet);
      assert.throws(() => step.read('{"pick":"__proto__"}'));
      assert.throws(() => step.read('{"pick":"clock","invented":true}'));
      const pick = step.format.properties.pick.enum[0];
      choices.push(step.read(JSON.stringify({pick})).data.syncPick);
    }
  }
});

test('the timing team hands a saved mark to the target engine and returns to it without sharing the script',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 90000 }, async t => {
    const { path, voice, store, project, post, send, open, origin, complete, scope, tick, missions, packets } =
      await castingFixture(t, { withVoice:true });
    const source = design({ voiceId:voice.versionId });
    const view = await post(path, source);
    const route = path + '/sync';
    const fields = { requestId:randomUUID(), take:source.requestId, scopeId:scope('mission'), target:'godot-specialist',
      version:'4.8 on Linux', concern:'missing' };
    const link = await post(route, fields);
    assert.equal(await post(route, fields), link);
    assert.equal((await send(route, { ...fields, concern:'sound' })).status, 409);
    assert.equal((await send(route, { ...fields, target:'dreamer' })).status, 400);
    assert.equal((await send(route, { ...fields, take:randomUUID() })).status, 404);
    assert.equal((await send(route, fields, false)).status,401);
    assert.equal(packets.length,0);
    assert.doesNotMatch(await (await send(link)).text(), /Add specialist task/u);
    const done = await complete(link);
    assert.deepEqual(done.tasks.map(item=>item.specialist),['Lip-Sync Timing Specialist',
      'Lip-Sync Implementation Specialist','Godot Specialist','Cinematics & Editorial Lead']);
    assert.match(done.tasks[2].answer,/generate_scene/u);
    assert.equal(done.syncReview.mark.frame,10);
    assert.equal(packets.length,4);
    for (const [i, data] of packets.entries()) {
      assert.equal(data.comparison.choices.length,i);
      assert.equal(data.comparison.shapes,false);
      assert.equal(data.specialistReports?.length ?? 0,i);
      for (const secret of ['PRIVATE','Mina','Three boats','private-voice-name',voice.versionId,source.requestId,character.greeting]) {
        assert.ok(!JSON.stringify(data).includes(secret), secret);
      }
    }
    const html = await (await send(link)).text();
    assert.match(html,/mark=10#screen-test/u);
    if (chrome) {
      const tab = await open();
      await tab.setViewportSize({width:320,height:812});
      await tab.goto(origin + view);
      await tab.getByText('Check this take with the team').click();
      assert.equal(await tab.locator('[name=target] option').count(),syncTargets.length);
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await tab.goto(origin + link);
      await tab.getByRole('link',{name:/Check frame 10/u}).click();
      await tab.locator('[data-lip-check][open]').waitFor();
      assert.equal(await tab.locator('[data-scrub]').inputValue(),'10');
      assert.ok(await tab.locator('[data-take]').evaluate(el=>el.paused));
      await tab.getByText('Rehearse in Godot').click();
      const start = tab.getByRole('combobox', { name:'Start on' });
      assert.equal(await start.inputValue(), '10');
      await start.evaluate(node => node.scrollIntoView({ block:'start', behavior:'instant' }));
      assert.ok(await start.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === node;
      }));
      assert.equal(await tab.getByLabel(/Include the pinned recording/u).isChecked(), false);
      const received = tab.waitForEvent('download');
      await tab.getByRole('button',{name:'Download Godot project'}).click();
      const file = await received;
      assert.equal(file.suggestedFilename(),'gamebrain-godot-performance.zip');
      assert.equal(await file.failure(),null);
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await tab.locator('[data-take]').evaluate(el=>el.paused));
    }
    const other = await post(route, { ...fields, requestId:randomUUID(), scopeId:scope('yolo') });
    assert.ok(await tick());
    assert.ok(await tick());
    store.library.unpin(project,voice.versionId);
    assert.ok(await tick());
    const stopped = missions.details(project, other.split('/').at(-1));
    assert.ok(['blocked','failed'].includes(stopped.tasks[1].run_state));
    assert.equal(packets.length, 5);
    assert.equal(store.designs.history(project, character.id).length,1);
    assert.equal(store.catalog().length,0);
  });

test('the silent engine report rejects missing, repeated, altered and out-of-range measurements', () => {
  const data = { opening:Array(96).fill(40), width:Array(96).fill(110), start:0, marks:[{frame:7}] };
  data.opening[15] = 0;
  const samples = data.opening.map(o => [o,110,o,110]);
  const version = '4.8.stable.official.6b1d9928d';
  const line = (rows = samples, mark = 7) => 'GameBrain comparison ' + JSON.stringify([mark,rows]);
  const read = output => measureImport({version,output}, data).summary;
  const same = read(line());
  assert.equal(same.changed,0);
  assert.ok(resultChoices(same).same);
  samples[6][3] = 109;
  samples[15][2] = 13;
  const checked = read('PRIVATE debug\n' + line() + '\nOther console output.');
  assert.equal(checked.changed,2);
  assert.deepEqual(checked.peak,{frame:16,source:[0,110],resampled:[13,110]});
  assert.ok(resultChoices(checked).closure);
  assert.ok(resultChoices(checked).selected);
  assert.doesNotMatch(JSON.stringify(checked),/PRIVATE|console/u);
  for (const bad of ['',line(samples,8),line(samples.slice(1)),line() + '\n' + line(),
    line(samples.with(0,[43,110,42,110])),line(samples.with(33,[40,110,103,110])),
    line(samples.with(9,[40,110,40,'STEAL'])),line(samples.with(8,[40,110,40,110,'EXTRA']))]) {
    assert.throws(() => read(bad), /silent check/u);
  }
  assert.throws(() => measureImport({version:'/private/file',output:line()}, data), /silent check/u);
  assert.throws(() => measureImport({version,output:line()}, {...data,sound:true}), /silent check/u);
});

test('a Godot timing mission passes the isolated silent result to QA and the lead only after the approved test',
  {skip:!godot || !process.env.GAMEBRAIN_TEST_FFMPEG,timeout:90000}, async t => {
    const { root, store, project, scope, path, voice, runner, send, post, complete, tick, packets, missions, open, origin } =
      await castingFixture(t, { withVoice:true, withEngine:true });
    const route = path + '/sync';
    t.mock.method(store.content,'voiceArticulation', () => '....eeeepouuuoapaa....');
    const source = design({ voiceId:voice.versionId });
    const view = await post(path,source);
    const request = { requestId:randomUUID(), target:'godot-host', take:source.requestId,
      concern:'missing', version:'Target test device', scopeId:scope('mission') };
    assert.doesNotMatch(await (await send(view)).text(),/Godot \+ local test/u);
    assert.equal((await send(route,request)).status,409);
    const configure = mode => missions.saveScope(project,{mode,workspace:root,
      agentIds:[specialistConsultant.id,godotSpecialist.id],actions:['plan','test']});
    request.scopeId = configure('mission');
    assert.match(await (await send(view)).text(),/Godot \+ local test/u);
    const link = await post(route,request);
    assert.equal(await post(route,request),link);
    assert.equal((await send(route,{...request,target:'godot-specialist'})).status,409);
    assert.equal(packets.length,0);
    const audio = t.mock.method(runner, 'portraitWave', () => { throw new Error('Unexpected audio export'); });
    const done = await complete(link);
    assert.equal(done.tasks.length,6);
    assert.deepEqual(done.tasks.slice(-3).map(row=>row.specialist), [godotSpecialist.name,'Test Engineer','Cinematics & Editorial Lead']);
    assert.equal(done.tasks[3].action,'test');
    assert.match(done.tasks[3].answer,/matched all 96 frames/u);
    const { measurement, mark } = done.syncReview;
    assert.equal(measurement.selected.frame,mark.frame);
    assert.match(measurement.version,/^4\./u);
    assert.ok(measurement.changed > 0 && measurement.peak.frame > 0);
    assert.equal(packets.length,5);
    for (const [i,packet] of packets.entries()) {
      assert.equal(packet.comparison.choices.length,i);
      assert.deepEqual(packet.comparison.measurement,i < 3 ? undefined : measurement);
      for (const forbidden of [project,root,voice.versionId,source.requestId,'PRIVATE','Mina','actor.glb','private-voice-name']) {
        assert.ok(!JSON.stringify(packet).includes(forbidden),forbidden);
      }
    }
    assert.equal(audio.mock.callCount(),0);
    assert.deepEqual(await readdir(join(root,'checks')),[]);
    const report = await (await send(link)).text();
    assert.match(report,/Studio host · Godot 4/u);
    assert.match(report,/Team mark · frame/u);
    assert.match(report,/silent copy/u);
    const peak = String(measurement.peak.frame);
    const review = done.syncReview.id;
    const requestFile = { mark:peak, take:source.requestId, review };
    const page = await send(view + '&review=' + review + '&mark=' + peak);
    assert.equal(page.status,200);
    assert.ok((await page.text()).includes('value="' + peak + '" selected>'));
    assert.equal((await send(path + '/godot',{ ...requestFile, review:randomUUID() })).status,409);
    const files = await readRehearsal(await send(path + '/godot',requestFile), [root, review, source.requestId]);
    assert.ok(!files.has('take.wav'));
    const timing = JSON.parse(files.get('performance.json'));
    assert.equal(timing.marks[timing.start].frame,measurement.peak.frame);
    assert.ok((await rehearse(root,files)).includes('Two passes returned to frame ' + peak + '.'));
    if (chrome) {
      const tab = await open();
      await tab.setViewportSize({ width:375, height:812 });
      await tab.goto(origin + link);
      await tab.getByRole('table', { name:'Godot import comparison' }).waitFor();
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await tab.getByRole('link', { name:new RegExp('frame ' + peak + ' ·') }).click();
      const panel = tab.locator('[data-lip-check][open]');
      await panel.waitFor();
      assert.equal(await tab.locator('[data-scrub]').inputValue(),peak);
      assert.equal(await tab.locator('[name=mark]').inputValue(),peak);
      await tab.waitForFunction(() => document.querySelector('[data-cue-hint]').textContent.startsWith('Cinematics lead'));
      assert.ok((await panel.innerText()).includes(done.tasks.at(-1).answer));
      await panel.getByRole('button',{name:'Replay 1 second'}).click();
      await tab.waitForFunction(() => !document.querySelector('[data-take]').paused);
      await tab.waitForFunction(() => document.querySelector('[data-take]').paused);
      assert.equal(await tab.locator('[data-scrub]').inputValue(),peak);
    }
    if (measurement.peak.frame !== mark.frame) {
      assert.ok(report.includes('&amp;mark=' + measurement.peak.frame + '#screen-test'));
    }
    const invalidReview = await post(route,{ ...request, requestId:randomUUID(), scopeId:configure('yolo') });
    const invalidId = invalidReview.split('/').at(-1);
    for (let j=0;j<8;j++) assert.ok(await tick());
    const receipt = missions.details(project,invalidId).tasks[3];
    assert.equal(receipt.run_state,'completed');
    const database = new DatabaseSync(join(root,'studio.sqlite'));
    try {
      assert.equal(database.prepare(`UPDATE local_job SET result = json_set(result, '$.measured.summary.changed', 97)
        WHERE task_id = ? AND provider = 'godot'`).run(receipt.id).changes,1);
    } finally { database.close(); }
    assert.ok(await tick());
    assert.ok(['blocked','failed'].includes(missions.details(project,invalidId).tasks[4].run_state));
    assert.match(await (await send(invalidReview)).text(), /saved result could not be verified/u);
    assert.equal((await send(path + '/godot',{ ...requestFile, review:invalidId })).status,409);
    assert.equal(packets.length,8);
    const command = { ...request, requestId:randomUUID(), scopeId:configure('yolo') };
    const next = await post(route,command);
    for (let j=0;j<8;j++) assert.ok(await tick());
    const id = next.split('/').at(-1);
    assert.equal(missions.details(project,id).tasks[3].run_state,'completed');
    store.library.unpin(project,voice.versionId);
    assert.ok(await tick());
    assert.ok(['blocked','failed'].includes(missions.details(project,id).tasks[4].run_state));
    assert.equal((await send(path + '/godot',requestFile)).status,409);
    assert.equal(packets.length,11);
  });

test('a creator can bring an exact import measurement to the engine research team and review a checked source first',
  { skip:!godot || !process.env.GAMEBRAIN_TEST_FFMPEG, timeout:90000 }, async t => {
    const calls = [];
    const timingRequest = async (url, options) => {
      calls.push({ url, options });
      if (calls.length > 1) return new Response('Page changed');
      return new Response('<class name="GLTFDocument"><method name="generate_scene">' +
        '<param index="1" name="bake_fps" type="float" default="30"/>' +
        '[param bake_fps] parameter overrides the bake_fps in [param state]</method></class>');
    };
    const { root, store, project, base, path, voice, send, post, complete, tick, scope, packets, missions, open, origin } =
      await castingFixture(t, { timingRequest, withVoice:true, withEngine:true });
    t.mock.method(store.content,'voiceArticulation', () => '....eeeepouuuoapaa....');
    const take = design({ voiceId:voice.versionId });
    await post(path,take);
    const initialScope = missions.saveScope(project,{mode:'mission',workspace:root,
      agentIds:[specialistConsultant.id,godotSpecialist.id],actions:['plan','test']});
    const parent = await post(path + '/sync', { requestId:randomUUID(), target:'godot-host', take:take.requestId,
      concern:'missing', version:'Linux test device', scopeId:initialScope });
    const specialist = base + '/team/godot-specialist';
    const reviewId = parent.split('/').at(-1);
    const handoff = specialist + '?performance=' + reviewId;
    assert.equal((await send(handoff)).status,409);
    const { syncReview:{ measurement } } = await complete(parent);
    const scopeId = scope('mission'); // The research itself needs only planning access.
    const original = await (await send(parent)).text();
    assert.ok(original.includes(handoff + '#research'));
    const opened = await (await send(handoff)).text();
    assert.ok(opened.includes('At frame ' + measurement.peak.frame + ','));
    assert.ok(opened.includes('value="' + measurement.version + '"'));
    assert.ok(opened.includes('value="Linux test device"'));
    assert.equal((await send(handoff.replace('godot-specialist','unity-specialist'))).status,409);
    const other = store.createProject({ ...projectDetails, media:'game' });
    assert.equal((await send(handoff.replace(project,other))).status,409);
    assert.equal((await send(specialist + '/timing',{scopeId},false)).status,401);
    assert.equal((await send(specialist + '/timing',{scopeId:initialScope})).status,409);
    assert.equal((await send(specialist + '/timing',{scopeId,url:'https://example.com'})).status,400);
    assert.equal((await send(base + '/team/producer-coordinator/timing',{scopeId})).status,400);
    assert.equal(calls.length,0);
    let notes = 'My own notes';
    if (chrome) {
      const tab = await open();
      await tab.setViewportSize({ width:320, height:780 });
      await tab.goto(origin + parent);
      await tab.getByRole('link',{name:'Investigate with Godot Specialist'}).click();
      const form = tab.locator('#research[open] form');
      const docs = form.locator('[name=docs]');
      const read = form.locator('[data-read-timing]');
      const add = form.locator('[data-add-timing]');
      const notice = form.locator('[data-timing-reference] [role=status]');
      await docs.fill(notes);
      await form.locator('[name=target]').fill('Different platform');
      await read.click();
      await add.waitFor();
      assert.equal(calls.length,1);
      assert.equal(await docs.inputValue(),notes);
      assert.match(await notice.innerText(),/bake_fps/u);
      await docs.fill('x'.repeat(800));
      await add.click();
      assert.match(await notice.innerText(),/intact/u);
      assert.equal(await docs.inputValue(),'x'.repeat(800));
      await docs.fill(notes);
      await add.click();
      await add.click();
      assert.match(await notice.innerText(),/already/u);
      notes = await docs.inputValue();
      assert.ok(notes.startsWith('My own notes\nGodot 4.8'));
      assert.equal(notes.split('https://github.com/').length,2);
      await read.click();
      await tab.waitForFunction(() => document.querySelector('[data-timing-reference] [role=status]').textContent.includes('confirm'));
      assert.equal(await add.isVisible(),false);
      assert.equal(await docs.inputValue(),notes);
      assert.equal(await form.locator('[name=target]').inputValue(),'Different platform');
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const call of calls) assert.ok(!JSON.stringify(call).includes(project));
    }
    const fields = { reddit:'', forum:'', repository:'', requestId:randomUUID(), scopeId, version:'4.8',
      target:'Different platform', problem:'Why did the contact change?', docs:notes };
    const route = specialist + '/research?performance=' + reviewId;
    assert.ok(opened.includes('action="' + route + '"'));
    assert.equal((await send(route + '&performance=' + reviewId,fields)).status,400);
    assert.equal((await send(route,{...fields,measurement:'My result'})).status,400);
    assert.equal((await send(route,{...fields,docs:''})).status,400);
    assert.equal((await send(route.replace('godot-specialist','unity-specialist'),fields)).status,409);
    const link = await post(route,fields);
    assert.equal(await post(route,fields),link);
    assert.equal((await send(specialist + '/research',fields)).status,409);
    assert.equal(packets.length,5);
    const report = await complete(link);
    assert.equal(report.tasks.length,4);
    assert.equal(report.performanceReview,reviewId);
    assert.match(report.engineStudy.measurement,/96 frames at 24 fps/u);
    assert.ok((await (await send(link)).text()).includes('href="' + parent + '">Original timing review'));
    assert.deepEqual(packets.slice(5).map(p=>p.engineStudy.stage),['source','engine','experiment','review']);
    for (const packet of packets.slice(5)) {
      assert.equal(packet.engineStudy.measurement,report.engineStudy.measurement);
      assert.equal(packet.engineStudy.target,fields.target);
      for (const hidden of [project,root,take.requestId,voice.versionId,reviewId,projectDetails.title,'actor.glb']) {
        assert.ok(!JSON.stringify(packet).includes(hidden),hidden);
      }
    }
    const pending = await post(route,{ ...fields,requestId:randomUUID() });
    const key = missions.details(project,pending.split('/').at(-1)).reviewKey;
    const active = await post(route,{ ...fields,requestId:randomUUID() });
    const activeId = active.split('/').at(-1);
    await post(active + '/authorize',{mode:'mission',reviewed:missions.details(project,activeId).reviewKey});
    assert.ok(await tick());
    assert.ok(await tick());
    store.library.unpin(project,voice.versionId);
    assert.equal((await send(handoff)).status,409);
    assert.equal((await send(route,{...fields,requestId:randomUUID()})).status,409);
    assert.equal((await send(pending + '/authorize',{mode:'mission',reviewed:key})).status,409);
    assert.ok(await tick());
    assert.ok(['blocked','failed'].includes(missions.details(project,activeId).tasks[1].run_state));
    assert.equal(packets.length,10);
    assert.ok((await (await send(link)).text()).includes('96 frames at 24 fps'));
  });

test('an unmarked pose change is counted even when the team mark, peak, and number of changed frames agree', () => {
  const rows = Array.from({ length:96 }, () => [30,100,30,100]);
  rows[0][2] = 40;
  rows[75][2] = 31;
  const first = { version:'4.8', report:[7,rows], summary:{ peak:{ frame:1 } } };
  const next = structuredClone(first);
  next.report[1][75][2] = 32;
  const comparison = compareImports(first,next);
  assert.equal(comparison.first,76);
  assert.deepEqual(comparison.neighborhood.map(row=>row.frame),[75,76,77]);
  assert.deepEqual(compareImports(first,first).neighborhood.map(row=>row.frame),[1,2]);
  assert.equal(comparison.count,1);
  assert.match(repeatFinding(comparison),/frame 76/u);
  next.version = '4.8.1';
  next.report[1][88][2] = 34;
  assert.match(repeatFinding(compareImports(first,next)),/Different Godot builds.+2 frames/u);
  next.report[1].pop();
  assert.throws(()=>compareImports(first,next));
});

test('the investigation can repeat an isolated Godot import, compare unmarked frames and reopen the original take',
  {skip:!godot || !process.env.GAMEBRAIN_TEST_FFMPEG,timeout:90000}, async t => {
    const { root, store, project, base, path, voice, send, post, complete, tick, scope, packets, missions, open, origin } =
      await castingFixture(t, { withVoice:true, withEngine:true });
    t.mock.method(store.content,'voiceArticulation', () => '....eeeepouuuoapaa....');
    const take = design({ voiceId:voice.versionId });
    await post(path,take);
    const configure = mode => missions.saveScope(project,{ mode,workspace:root,
      agentIds:[specialistConsultant.id,godotSpecialist.id],actions:['plan','test'] });
    const scopeId = configure('mission');
    const parent = await post(path + '/sync', { requestId:randomUUID(), target:'godot-host', take:take.requestId,
      concern:'missing', version:'Godot 4.8 on desktop', scopeId });
    const original = await complete(parent);
    const { syncReview:{ measurement, id:sourceId } } = original;
    const research = base + '/team/godot-specialist/research?performance=' + sourceId;
    const fields = { reddit:'Small closure change', forum:'Changed after reimport', repository:'Retiming test',
      docs:'Read the runtime import settings',requestId:randomUUID(),scopeId,version:'4.8',
      target:'PC', problem:'How can I preserve that closure?' };
    const study = await post(research,fields);
    const studyId = study.split('/').at(-1);
    const again = study + '/repeat-import';
    const cmd = { requestId:randomUUID(), key:'stale', scopeId };
    assert.equal((await send(again,cmd)).status,409);
    assert.doesNotMatch(await (await send(study)).text(),/Draft a fresh Godot test/u);
    const finished = await complete(study);
    assert.equal(finished.tasks.length,7);
    assert.equal((await send(again,cmd)).status,409);
    const { repeat } = missions.researchOptions(project,studyId);
    assert.equal(repeat.focus.frame,measurement.peak.frame);
    assert.equal(repeat.history.length,0);
    assert.match(repeat.key,/^[0-9a-f]{64}$/u);
    cmd.key = repeat.key;
    const report = await (await send(study)).text();
    assert.ok(report.includes('value="' + repeat.key + '"'));
    assert.ok(report.includes('Draft a fresh Godot test'));
    assert.equal((await send(parent + '/repeat-import',cmd)).status,409);
    assert.equal((await send(again,{...cmd,frame:'1'})).status,400);
    assert.equal((await send(again,{...cmd,scopeId:randomUUID()})).status,409);
    const other = store.createProject({ ...projectDetails, media:'game' });
    assert.equal((await send(again.replace(project,other),cmd)).status,409);
    const duplicate = await post(again,cmd);
    assert.equal(await post(again,cmd),duplicate);
    assert.equal(missions.researchOptions(project,studyId).repeat.history.length,1);
    const result = await complete(duplicate);
    assert.deepEqual(result.tasks.map(row=>row.specialist),[godotSpecialist.name,'Test Engineer','Cinematics & Editorial Lead']);
    const { comparison, studyId:back } = result.syncReview;
    assert.equal(back,studyId);
    assert.equal(comparison.count,0);
    assert.equal(comparison.first,null);
    assert.equal(comparison.sameBuild,true);
    assert.equal(comparison.frame,measurement.peak.frame);
    assert.equal(comparison.neighborhood.find(row=>row.frame===comparison.frame).after[0],measurement.peak.resampled[0]);
    assert.match(result.tasks[1].answer,/all 96 frames/u);
    for (const packet of packets.slice(-2)) {
      assert.equal(packet.comparison.measurement.repeat.frame,comparison.frame);
      for (const hidden of [project,root,take.requestId,voice.versionId,sourceId,studyId,cmd.key,projectDetails.title,'actor.glb']) {
        assert.ok(!JSON.stringify(packet).includes(hidden),hidden);
      }
    }
    const html = await (await send(duplicate)).text();
    assert.ok(html.includes(study + '#repeat'));
    assert.match(html,/Mouth movement across two runs/u);
    assert.equal((await send(research.replace(sourceId,result.syncReview.id),{...fields,requestId:randomUUID()})).status,409);
    if (chrome) {
      const tab = await open();
      await tab.setViewportSize({ width:320, height:780 });
      await tab.goto(origin + duplicate);
      await tab.getByRole('table',{ name:'Mouth movement across two runs' }).waitFor();
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await tab.getByRole('link',{name:'Back to the investigation'}).click();
      await tab.getByRole('link',{name:/Latest repeat/u}).click();
      await tab.getByRole('link',{name:new RegExp('frame ' + comparison.frame + ' ·')}).click();
      await tab.locator('[data-lip-check][open]').waitFor();
      assert.equal(await tab.locator('[data-scrub]').inputValue(),String(comparison.frame));
      const original = tab.locator('[data-bake="24"]');
      const resampled = tab.locator('[data-bake="30"]');
      const hint = tab.locator('[data-cue-hint]');
      const canvas = tab.locator('#portrait');
      assert.equal(await tab.locator('[data-face]').isChecked(),true);
      assert.equal(await original.getAttribute('aria-pressed'),'true');
      const before = await canvas.screenshot();
      const lead = await hint.textContent();
      await resampled.click();
      assert.equal(await resampled.getAttribute('aria-pressed'),'true');
      assert.equal(await tab.locator('[data-scrub]').inputValue(),String(comparison.frame));
      assert.equal(await hint.textContent(),lead);
      assert.ok((await tab.locator('[data-shape]').textContent()).startsWith(measurement.peak.resampled[0] + '% open'));
      assert.ok(!before.equals(await canvas.screenshot()));
      await original.click();
      assert.ok(before.equals(await canvas.screenshot()));
      await resampled.click();
      await tab.locator('[data-loop-cue]').click();
      await tab.waitForFunction(()=>document.querySelector('[data-loop-cue]').textContent === 'Replay 1 second');
      assert.equal(await tab.locator('[data-scrub]').inputValue(),String(comparison.frame));
      assert.equal(await resampled.getAttribute('aria-pressed'),'true');
      await tab.locator('[data-lip-check] summary').click();
      await tab.waitForFunction(()=>document.querySelector('[data-bake="24"]').getAttribute('aria-pressed') === 'true');
      await tab.locator('select[name=voiceId]').selectOption('');
      assert.equal(await tab.locator('[data-import-poses]').isVisible(),false);
    }
    const pending = await post(again,{...cmd,requestId:randomUUID()});
    const pendingId = pending.split('/').at(-1);
    const reviewed = missions.details(project,pendingId).reviewKey;
    const database = new DatabaseSync(join(root,'studio.sqlite'));
    try {
      const alter = database.prepare('UPDATE mission_run SET answer = ? WHERE task_id = ?');
      const reader = finished.tasks[0];
      alter.run('Changed after proposal',reader.id);
      assert.equal((await send(again,{...cmd,requestId:randomUUID()})).status,409);
      assert.equal((await send(pending + '/authorize',{mode:'mission',reviewed})).status,409);
      alter.run(reader.answer,reader.id);
    } finally { database.close(); }
    assert.equal(missions.researchOptions(project,studyId).repeat.key,cmd.key);
    cmd.scopeId = scope('mission');
    assert.equal((await send(again,{...cmd,requestId:randomUUID()})).status,409);
    assert.doesNotMatch(await (await send(study)).text(),/Draft a fresh Godot test/u);
    cmd.scopeId = configure('yolo');
    const running = await post(again,{...cmd,requestId:randomUUID()});
    assert.ok(await tick());
    assert.ok(await tick());
    store.library.unpin(project,voice.versionId);
    assert.ok(await tick());
    assert.ok(['blocked','failed'].includes(missions.details(project,running.split('/').at(-1)).tasks[1].run_state));
    assert.equal(missions.researchOptions(project,studyId).repeat.key,undefined);
    assert.equal((await send(again,{...cmd,requestId:randomUUID()})).status,409);
    assert.deepEqual(await readdir(join(root,'checks')),[]);
  });

test('a portable performance review carries measured poses and only the explicitly selected audio',
  { skip:!godot || !process.env.GAMEBRAIN_TEST_FFMPEG,timeout:90000 }, async t => {
    const { root, store, project, path, voice, runner, send, post, complete, missions, open, origin } =
      await castingFixture(t, { withVoice:true, withEngine:true });
    const take = design({voiceId:voice.versionId});
    await post(path,take);
    const scopeId = missions.saveScope(project,{mode:'mission',workspace:root,
      agentIds:[specialistConsultant.id,godotSpecialist.id],actions:['plan','test']});
    const link = await post(path + '/sync', { requestId:randomUUID(), target:'godot-host', take:take.requestId,
      concern:'missing',version:'PRIVATE setup',scopeId });
    const fields = { take:take.requestId, review:link.split('/').at(-1) };
    const route = path + '/comparison';
    assert.equal((await send(route)).status,405);
    assert.equal((await send(route,fields,false)).status,401);
    assert.equal((await send(route,fields)).status,409);
    const { syncReview:{ measurement, question } } = await complete(link);
    const voiced = { ...fields,recording:voice.versionId };
    for (const invalid of [{ ...fields,recording:'' },{...fields,recording:randomUUID()},
      { ...fields,review:randomUUID() },{...voiced,additional:'anything'}]) {
      assert.equal((await send(route,invalid)).status,409);
    }
    const exportFile = async sound => {
      const response = await send(route,sound ? voiced : fields);
      assert.equal(response.status,200);
      assert.match(response.headers.get('content-disposition'),/^attachment; filename="gamebrain-performance-review.html"$/u);
      const html = await response.text();
      const files = [...html.matchAll(/id="file:([a-z.]+)">([^<]+)<\/script>/gu)];
      assert.deepEqual(files.map(match=>match[1]),sound ? ['readings.json','take.bin'] : ['readings.json']);
      const raw = Buffer.from(files[0][2],'base64').toString('utf8');
      const data = JSON.parse(raw);
      assert.equal(data.focus,measurement.peak?.frame ?? measurement.selected.frame);
      assert.equal(data.voiced,sound);
      assert.equal(data.mark,measurement.selected.frame);
      assert.equal((data.source.opening ?? data.source)[data.mark-1],measurement.selected.source[0]);
      assert.equal((data.other.opening ?? data.other)[data.mark-1],measurement.selected.resampled[0]);
      assert.deepEqual(Object.keys(data).sort(),['changed','focus','look','mark','other','pose','schema','source','version','voiced']);
      for (const secret of [fields.take,root,fields.review,project,voice.versionId,question,'PRIVATE','private-voice-name',projectDetails.title]) {
        assert.ok(!html.includes(secret) && !raw.includes(secret),secret);
      }
      if (sound) assert.equal(Buffer.from(files[1][2],'base64').subarray(0,4).toString(),'RIFF');
      const file = join(root,sound ? 'voiced.html' : 'silent.html');
      await writeFile(file,html);
      return pathToFileURL(file).href;
    };
    const original = runner.portraitWave;
    const recorded = t.mock.method(runner,'portraitWave',original);
    const silent = await exportFile(false);
    assert.equal(recorded.mock.callCount(),0);
    const sound = await exportFile(true);
    assert.equal(recorded.mock.callCount(),1);
    if (chrome) {
      const tab = await open();
      await tab.goto(origin+path+'?take='+fields.take+'&review='+fields.review);
      const panel = tab.locator('[data-portable-poses]');
      await panel.locator('summary').click();
      assert.equal(await panel.locator('[name=recording]').isChecked(),false);
      assert.equal(await panel.locator('form').getAttribute('action'),route);
      const context = await tab.context().browser().newContext({ offline:true, viewport:{width:320,height:690} });
      try {
        const local = await context.newPage();
        const external = [];
        const errors = [];
        local.setDefaultTimeout(12000);
        local.on('request', request=>{ if (/^https?:/u.test(request.url())) external.push(request.url()); });
        local.on('pageerror',error=>errors.push(error.message));
        const openFile = async url => {
          await local.goto(url);
          await local.waitForFunction(()=>document.querySelector('#counter').textContent.includes('96'));
          assert.equal(await local.locator('#frame').inputValue(),String(measurement.peak?.frame ?? measurement.selected.frame));
          assert.ok(await local.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        };
        await openFile(silent);
        assert.equal(await local.locator('#sound').isVisible(),false);
        assert.equal(await local.locator('audio').getAttribute('src'),null);
        await openFile(sound);
        assert.equal(await local.locator('#notice').textContent(),'');
        const before = await local.locator('canvas').screenshot();
        await local.locator('#view').click();
        assert.ok(!before.equals(await local.locator('canvas').screenshot()));
        await local.locator('#sound').click();
        assert.ok(await local.evaluate(()=>document.querySelector('audio').muted));
        await local.locator('#next').click();
        await local.locator('#peak').click();
        const focus = await local.locator('#frame').inputValue();
        await local.locator('#clip').click();
        await local.waitForFunction(()=>document.querySelector('#clip').textContent.includes('Replay'));
        assert.ok(await local.evaluate(()=>document.querySelector('audio').paused));
        assert.equal(await local.locator('#frame').inputValue(),focus);
        await local.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});
        await openFile(silent);
        assert.ok((await local.locator('#notice').textContent()).includes('3D preview unavailable'));
        await local.locator('#frame').press('End');
        assert.equal(await local.locator('#frame').inputValue(),'96');
        assert.deepEqual(errors,[]);
        assert.deepEqual(external,[]);
      } finally {
        await context.close();
      }
    }
    recorded.mock.mockImplementation(async asset => {
      const data = await original(asset);
      store.library.unpin(project,voice.versionId);
      return data;
    });
    assert.equal((await send(route,voiced)).status,409);
    assert.equal((await send(route,fields)).status,409);
  });

test('casting requires each earlier handoff and keeps the creator’s own words out of the model response schema', () => {
  assert.equal(new Set(castCrew.map(row => row.member.id)).size, 10);
  const name = 'a'.repeat(80);
  const greeting = 'b'.repeat(420);
  const request = { name, greeting, brief: dock };
  const packet = castPacket(request);
  assert.throws(() => castAdvice(castCrew.at(-1).member.id, packet));
  const author = castAdvice(castCrew[0].member.id, packet);
  assert.deepEqual(author.format.required, ['motive', 'habit', 'fact']);
  assert.throws(() => author.read(JSON.stringify(performanceNotes[0])));
  packet.handoffs.character = author.read(JSON.stringify({ motive: 'Listen.', habit: 'Hums.', fact: 'One bolt is loose.' })).data.castStep;
  const writer = castAdvice(castCrew[1].member.id, packet);
  assert.deepEqual(writer.format.required, ['fallback']);
  assert.equal(writer.read(JSON.stringify({ fallback: 'Enough.' })).data.castStep.greeting, greeting);
  assert.throws(() => castStep(castCrew[1], performanceNotes[1], request));
  assert.throws(() => castStep(castCrew[2], { ...performanceNotes[2], choiceB: 'SHOW ME.' }, {}));
  assert.throws(() => castStep(castCrew[8], { ...performanceNotes[8], gestures: '__proto__' }, {}));
  assert.throws(() => castStep(castCrew[6], { ...performanceNotes[6], continuity: 'First\nsecond' }, {}));
});

test('casting turns a new character idea into two editable reactions and one private, recoverable design', {
  timeout: 600000
}, async t => {
  const { call, base, root, project, scope, send, post, store, missions, finish, packets, stop } = await castingFixture(t, { model: castingModel });
  const fields = { brief: dock, requestId: randomUUID(), scopeId: scope('mission') };
  assert.equal((await send(call, fields, false)).status, 401);
  assert.equal((await send(call, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.match(await (await send(call)).text(), /Review casting mission/u);
  const path = await post(call, fields);
  const id = path.split('/').at(-1);
  assert.equal(await post(call, fields), path);
  assert.equal((await send(call, { ...fields, brief: 'Different direction.' })).status, 409);
  const draft = missions.details(project, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.tasks.map(row => row.specialist), castCrew.map(seat => seat.role));
  assert.throws(() => missions.removeTask(project, id, draft.tasks[0].id));
  assert.equal(missions.casting.read(project, id).suggestion, null);
  assert.doesNotMatch(await (await send(path)).text(), /Remove task|Add specialist task|Rehearse the conversation/u);
  const rehearsal = call + '/' + id;
  assert.equal((await send(rehearsal)).headers.get('location'), path);
  assert.equal((await send(rehearsal, {})).status, 409);
  const team = await finish(path);
  const suggestion = team.suggestion;
  if (castingModel) t.diagnostic(JSON.stringify(team.handoffs));
  assert.match(await (await send(path)).text(), /Rehearse the conversation/u);
  assert.equal(store.npcCards.list(project).length, 1);
  for (const packet of packets) {
    const { handoffs } = packet.comparison;
    const length = Object.keys(handoffs).length;
    assert.deepEqual(handoffs, Object.fromEntries(Object.entries(team.handoffs).slice(0, length)));
    assert.equal(packet.comparison.brief, dock);
    assert.doesNotMatch(JSON.stringify(packet), /PRIVATE|studio\.sqlite|Waits before|Three boats|Count again|At watch/u);
  }
  assert.equal(new Set(packets.map(p => Object.keys(p.comparison.handoffs).length)).size, 10);
  assert.equal(packets.at(-1).specialistReports.length, 9);
  const other = store.createProject({ ...projectDetails, title: 'Another film' });
  assert.equal((await send(rehearsal.replace(project, other))).status, 404);
  const html = await (await send(rehearsal)).text();
  assert.match(html, /Create card and pin design/u);
  assert.match(html, /What each specialist proposed \(10\)/u);
  const { look, scene, name, persona, canon, fallback, pose } = suggestion;
  assert.notEqual(scene.poseA, scene.poseB);
  const profile = design({ ...look, ...scene, name, persona, canon, fallback, pose,
    cardId: 'mechanic', design: suggestion.design, replyB: 'Will you take the wheel if I can’t?' });
  assert.equal((await send(rehearsal, { ...profile, cardId: character.id })).status, 409);
  assert.equal((await send(rehearsal, { ...profile, choiceB: profile.choiceA })).status, 400);
  assert.equal((await send(rehearsal, { ...profile, cardId: '../other' })).status, 400);
  assert.equal(store.npcCards.list(project).length, 1);
  const keep = await post(rehearsal, profile);
  assert.equal(await post(rehearsal, profile), keep);
  assert.equal((await send(rehearsal, { ...profile, persona: 'different' })).status, 409);
  assert.equal(keep, base + '/characters/mechanic/studio?take=' + profile.requestId);
  assert.equal(store.npcCards.list(project).length, 2);
  const [saved] = store.designs.history(project, profile.cardId);
  assert.equal(saved.settings.conversation.replyB, profile.replyB);
  assert.equal(saved.settings.conversation.origin.id, id);
  assert.equal(store.designs.history(project, profile.cardId).length, 1);
  assert.equal(store.catalog().length, 0);
  const original = await readFile(join(root, 'library', saved.model_id));
  assert.equal(original.includes(Buffer.from(profile.replyB)), false);
  assert.match(await (await send(keep)).text(), /Will you take the wheel/u);
  await stop();
  const archive = await mkdtemp(join(tmpdir(), 'gb-casting-restore-'));
  t.after(() => rm(archive, { recursive: true, force: true }));
  const target = join(archive, 'target');
  await backupStudio(root, join(archive, 'backup'));
  await restoreStudioBackup(join(archive, 'backup'), target);
  const reopened = openStudio(join(target, 'studio.sqlite'));
  try {
    const copy = reopened.designs.get(project, 'mechanic', saved.id);
    assert.deepEqual(copy.settings.conversation, saved.settings.conversation);
    assert.deepEqual(reopened.missions.casting.read(project, id).suggestion, suggestion);
    assert.deepEqual(await readFile(join(target, 'library', copy.model_id)), original);
    assert.equal(reopened.npcCards.list(project).find(row => row.id === 'mechanic').greeting, profile.greeting);
    assert.equal(reopened.catalog().length, 0);
  } finally { reopened.close(); }
});

test('casting with a saved card honors automatic scope, version checks, appearance continuity and edits', async t => {
  const { call, base, project, scope, send, post, store, missions, finish, packets, path } = await castingFixture(t);
  const request = { brief: dock, requestId: randomUUID(), scopeId: scope('mission'), cardId: character.id, cardVersion: '1' };
  const card = store.npcCards.list(project)[0];
  const version = await post(path, design({ hair: 'wheat', cut: 'bob', eyes: 'ice', skin: 'ochre' }));
  const referenceId = version.split('?take=')[1];
  assert.match(await (await send(version)).text(), /amp;take=/u);
  assert.ok((await (await send(call + '?card=' + character.id)).text()).includes(referenceId));
  assert.equal((await send(call, { ...request, referenceId: randomUUID() })).status, 409);
  assert.equal((await send(call, { ...request, cardVersion: '2' })).status, 409);
  const manual = await post(call, request);
  const digest = missions.details(project, manual.split('/').at(-1)).reviewKey;
  const scopeId = scope('yolo');
  assert.equal((await send(manual + '/authorize', { mode: 'mission', reviewed: digest })).status, 409);
  const automatic = await post(call, { ...request, requestId: randomUUID(), scopeId, referenceId });
  assert.notEqual(missions.details(project, automatic.split('/').at(-1)).state, 'draft');
  const saved = await finish(automatic);
  assert.equal(saved.request.referenceId, referenceId);
  const rehearsal = call + '/' + saved.id;
  const html = await (await send(rehearsal)).text();
  assert.match(html, /Face and hair from Night watch/u);
  assert.match(html, /option value="bob" selected/u);
  assert.match(html, /option value="ice" selected/u);
  assert.match(html, /option value="plum" selected/u);
  assert.equal(saved.suggestion.greeting, card.greeting);
  assert.equal(saved.suggestion.name, card.name);
  assert.doesNotMatch(JSON.stringify(packets), /PRIVATE|Waits before|Listen for three pulses|Night watch|wheat|ochre/u);
  assert.ok(!packets.some(packet => JSON.stringify(packet).includes(referenceId)));
  const fields = design({ ...saved.suggestion.scene, name: 'Another', cardId: 'bogus', expressionA: 'soft',
    choiceB: 'Show me a different way.', replyB: 'Watch the lamp.' });
  assert.equal((await send(rehearsal, { ...fields, greeting: 'Changed.' })).status, 409);
  assert.equal((await send(rehearsal, { ...fields, expressionA: 'invisible' })).status, 400);
  const kept = await post(rehearsal, fields);
  assert.equal(kept, path + '?take=' + fields.requestId);
  assert.deepEqual(store.npcCards.list(project), [card]);
  const revise = { ...fields, requestId: randomUUID(), conversationId: fields.requestId, replyB: 'Check the rope.' };
  const next = await post(path, revise);
  const latest = store.designs.get(project, character.id, revise.requestId);
  assert.equal(latest.settings.conversation.replyB, revise.replyB);
  assert.equal(latest.settings.conversation.expressionA, 'soft');
  assert.equal(store.designs.get(project, character.id, fields.requestId).settings.conversation.replyB, fields.replyB);
  assert.equal(store.designs.history(project, character.id).length, 3);
  store.npcCards.save(project, { ...character, version: '1', greeting: 'A new opening' }, character.id);
  assert.equal((await send(rehearsal)).status, 409);
  assert.equal((await send(rehearsal, fields)).status, 409);
  assert.equal((await send(path, { ...revise, cardVersion: '2', requestId: randomUUID() })).status, 409);
  assert.doesNotMatch(await (await send(next)).text(), /data-answer=|Check the rope/u);
  assert.match(await (await send(call + '?again=' + saved.id)).text(), /A new opening/u);
  assert.equal(store.catalog().length, 0);
  assert.equal((await send(base + '/team/casting-director')).status, 200);
});

test('a card changed during casting stops the handoff and never sends a newer card to the team', async t => {
  const { call, project, scope, store, missions, post, packets, tick } = await castingFixture(t);
  const location = await post(call, { scopeId: scope('yolo'), brief: dock, requestId: randomUUID(),
    cardId: character.id, cardVersion: '1' });
  const id = location.split('/').at(-1);
  await tick();
  await tick();
  assert.equal(missions.details(project, id).tasks[0].run_state, 'completed');
  store.npcCards.save(project, { ...character, version: '1', greeting: 'Hidden update.' }, character.id);
  await tick();
  assert.equal(packets.length, 1);
  assert.equal(missions.casting.read(project, id).suggestion, null);
  const second = missions.details(project, id).tasks[1];
  assert.equal(second.run_state, 'failed');
  assert.match(second.last_error, /Check the approved card/u);
  assert.equal(store.designs.history(project, character.id).length, 0);
});

test('casting rejects invalid reaction pairs after one retry without making a character or inventing a lead decision', async t => {
  const { call, project, scope, store, missions, post, packets, tick } = await castingFixture(t, { invalid: 8 });
  const location = await post(call, { scopeId: scope('yolo'), brief: dock, requestId: randomUUID() });
  const id = location.split('/').at(-1);
  for (let n = 0; n < 18; n++) assert.ok(await tick());
  const cast = missions.casting.read(project, id);
  assert.equal(packets.length, 10);
  assert.equal(Object.keys(cast.handoffs).length, 8);
  assert.equal(cast.suggestion, null);
  assert.equal(store.npcCards.list(project).length, 1);
  assert.equal(missions.details(project, id).complete, false);
});

test('casting on phone and desktop switches between the two reactions, edits safely and saves the creator’s take', {
  skip: !chrome, timeout: 150000
}, async t => {
  const { scope, call, base, project, send, store, finish, open, origin, path, post, voice } = await castingFixture(t,
    { withVoice: Boolean(process.env.GAMEBRAIN_TEST_FFMPEG) });
  const look = await post(path, design({ cut: 'bob', skin: 'sienna' }));
  scope('mission');
  const page = await open();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const screen = async width => {
    await page.setViewportSize({ width, height: 835 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const active = async () => page.locator('[data-gesture]:enabled').waitFor();
  await page.goto(origin + look);
  await active();
  await page.getByRole('link', { name: 'Direct a conversation' }).click();
  assert.equal(new URL(page.url()).pathname, call);
  assert.equal(await page.locator('select[name=referenceId]').inputValue(), look.split('?take=')[1]);
  assert.match(await (await send(base + '/team/npc-behavior-engineer')).text(), /Casting room/u);
  for (const width of [1280, 375, 320]) await screen(width);
  await page.locator('[name=brief]').fill(dock);
  await page.getByRole('button', { name: 'Review casting mission' }).click();
  await page.waitForURL('**/missions/*');
  const { id } = await finish(new URL(page.url()).pathname);
  await page.reload();
  await page.getByRole('link', { name: 'Rehearse the conversation' }).click();
  await active();
  const take = page.locator('[data-gesture]');
  const answer = key => page.locator('[data-answer=' + key + ']');
  const reply = page.locator('[data-line]');
  for (const width of [1280, 375, 320]) {
    await screen(width);
    await page.evaluate(() => scrollTo(0, 0));
    const { bottom, height } = await answer('B').evaluate(el => ({
      bottom: el.getBoundingClientRect().bottom, height: innerHeight
    }));
    assert.ok(bottom <= height, `${width}px wide, reply ends at ${bottom} in a ${height}px viewport`);
    assert.equal(await reply.textContent(), character.greeting);
    await answer('A').click();
    assert.equal(await reply.textContent(), performanceNotes[2].replyA);
    assert.equal(await page.locator('[data-pose]').textContent(), 'Look around');
    await answer('B').press('Enter');
    assert.equal(await reply.textContent(), performanceNotes[2].replyB);
    assert.equal(await page.locator('[data-pose]').textContent(), 'Nod');
    await page.getByRole('button', { name: 'Back to the greeting' }).click();
    assert.ok(await answer('A').evaluate(el => el === document.activeElement));
  }
  await page.getByRole('button', { name: 'Original costume' }).click();
  assert.equal(await page.locator('select[name=dye]').inputValue(), defaultLook.dye);
  await page.getByRole('button', { name: 'Team costume' }).click();
  assert.equal(await page.locator('select[name=dye]').inputValue(), 'plum');
  assert.equal(await page.locator('select[name=cut]').inputValue(), 'bob');
  await page.getByText('Edit the conversation', { exact: true }).click();
  const line = 'Ask <img onerror=alert(1)> for a second try.';
  await page.locator('[name=choiceA]').fill(line);
  await page.locator('[name=replyA]').fill('Only if you stay for the crossing.');
  await page.locator('[name=poseA]').selectOption('listen');
  await page.locator('[name=expressionA]').selectOption('soft');
  assert.ok(await page.locator('[name=greeting]').evaluate(el => el.readOnly));
  assert.equal(await answer('A').textContent(), line);
  assert.equal(await answer('A').locator('img').count(), 0);
  if (voice) {
    await page.locator('[name=voiceId]').selectOption(voice.versionId);
    await page.locator('[data-take-info]').filter({ hasText: 'Voice timing ready' }).waitFor();
    await take.click();
    await page.waitForFunction(() => document.querySelector('[data-take]').currentTime > 0);
  }
  await answer('A').click();
  assert.equal(await page.locator('[data-pose]').textContent(), 'Listen');
  assert.equal(await page.locator('[data-take]').evaluate(el => el.paused), true);
  await page.locator('[data-save]').click();
  await page.waitForURL(url => url.pathname === path && url.searchParams.has('take'));
  const saved = store.designs.get(project, character.id, new URL(page.url()).searchParams.get('take'));
  assert.equal(saved.settings.conversation.origin.id, id);
  assert.equal(saved.settings.conversation.choiceA, line);
  assert.equal(saved.settings.conversation.replyA, 'Only if you stay for the crossing.');
  assert.equal(saved.settings.look.skin, 'sienna');
  assert.equal(saved.settings.look.dye, 'plum');
  assert.equal(saved.settings.pose, 'listen');
  assert.equal(saved.settings.look.expression, 'frown');
  assert.equal(saved.settings.voice?.id, voice?.versionId);
  await active();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await answer('B').click();
  assert.equal(await take.textContent(), 'Play take');
  assert.equal(await reply.textContent(), performanceNotes[2].replyB);
  assert.equal(await answer('A').locator('img').count(), 0);
  assert.deepEqual(errors, []);
});

async function episodeFixture(t, film = false, speech) {
  const ctx = await castingFixture(t, { withGame: true, withVoice: film, speech });
  const { store, missions, base, call, project, scope, finish, post, path, root } = ctx;
  const team = await finish(await post(call, { brief: dock, requestId: randomUUID(), scopeId: scope('yolo'),
    cardId: character.id, cardVersion: '1' }));
  const fields = design({ ...team.suggestion.look, ...team.suggestion.scene, greeting: character.greeting,
    design: 'PRIVATE makeup test', choiceA: 'Signal three times.', replyA: 'You remember.',
    choiceB: 'Wait for a light.', replyB: 'We lost the light.' });
  const saved = await post(call + '/' + team.id, fields);
  const take = fields.requestId;
  const source = (cut, render) => missions.characterScenes.source(project, character.id, take, cut, render);
  const allow = mode => missions.saveScope(project, { mode, workspace: root,
    agentIds: [ffmpegSpecialist.id, filmAssemblySpecialist.id, browserQaSpecialist.id],
    actions: ['render', 'build', 'test'] });
  const build = path + '/play';
  const setup = build + '?take=' + take;
  const request = { requestId: randomUUID(), take, opening: '::' + source().fingerprint, actor: 'Mina',
    title: 'The last return', intro: 'He sent two pulses. Three came back.', setting: 'harbor',
    label: 'PRIVATE Watch A', profile: 'manual' };
  const download = revision => base + '/revisions/' + revision + '/play/export?format=html';
  const packed = html => JSON.parse(Buffer.from(html.match(/id="file:performance\.json"[^>]*>([^<]+)/u)[1], 'base64'));
  return { ...ctx, allow, build, setup, request, source, team, download, packed, saved, take };
}

test('a saved performance becomes one private playable revision without a film or a model service at play time', async t => {
  const { store, project, base, path, missions, send, post, allow, build, setup, request,
    source, saved, take, complete, team, download, packed } = await episodeFixture(t);
  const html = async url => (await send(url)).text();
  assert.match(await html(saved), /Make this conversation playable/u);
  assert.doesNotMatch(await html(setup), /id="cast-game"/u);
  assert.equal((await send(build, request)).status, 409);
  const draft = { ...request, scopeId: allow('mission') };
  assert.equal((await send(setup, null, false)).ok, false);
  assert.ok((await html(setup)).includes(request.opening));
  assert.equal((await send(build, { ...draft, opening: ':unknown:invalid' })).status, 409);
  assert.equal((await send(build, { ...draft, opening: 'another' })).status, 409);
  assert.equal((await send(build, { ...draft, setting: 'unknown' })).status, 400);
  assert.equal((await send(build, { ...draft, profile: 'unavailable' })).status, 400);
  assert.equal((await send(build, { ...draft, intro: 'Two\nlines' })).status, 400);
  const other = store.createProject({ ...projectDetails, title: 'Elsewhere' });
  store.npcCards.save(other, character);
  assert.equal((await send(setup.replace(project, other))).status, 404);
  const simple = await post(path, design({}));
  assert.doesNotMatch(await html(simple), /Make this conversation playable/u);
  assert.equal((await send(simple.replace(path, build))).status, 409);
  const original = source().saved;
  store.library.unpin(project, original.model_id);
  assert.equal((await send(build, draft)).status, 409);
  assert.doesNotMatch(await html(saved), /Make this conversation playable/u);
  store.library.pin(project, original.modelAsset, original.model_id);
  const url = await post(build, { ...draft, replyA: 'Do not export.', cardId: 'elsewhere' });
  assert.equal(await post(build, draft), url);
  assert.equal((await send(build, { ...draft, actor: 'Different' })).status, 409);
  const id = url.split('/').at(-1);
  const ready = missions.details(project, id);
  assert.equal(ready.characterScene.saved, false);
  assert.equal(ready.tasks.length, 1);
  assert.throws(() => missions.removeTask(project, id, ready.tasks[0].id));
  assert.doesNotMatch(await html(url), /Remove task|Add specialist task|Download offline scene/u);
  const { characterScene } = await complete(url);
  assert.equal(characterScene.saved, true);
  assert.equal(characterScene.take, take);
  assert.equal(characterScene.scene, null);
  assert.equal(await post(build, draft), url);
  assert.equal((await send(build, { ...draft, requestId: randomUUID() })).status, 409);
  const reviewCrew = store.missions.revisionCrew.resolve(project, characterScene.revisionId, 'web');
  assert.deepEqual(reviewCrew.roles, ['dialogue-specialist', 'character-development-specialist', 'playability-specialist']);
  assert.match(reviewCrew.goal, /other line/u);
  const exportUrl = download(characterScene.revisionId);
  assert.ok((await html(url)).includes(exportUrl));
  assert.ok((await html(setup)).includes('href="' + url + '"'));
  assert.equal((await send(exportUrl, null, false)).ok, false);
  const response = await send(exportUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /attachment; filename="gamebrain-scene-[\da-f-]+\.html"/u);
  const offline = await response.text();
  assert.ok(!offline.includes('id="file:opening.bin"'));
  const script = packed(offline);
  assert.deepEqual(script, { story: characterScene.story });
  assert.equal(script.story.routes[0].reply, 'You remember.');
  for (const key of [team.id, project, base, take, 'PRIVATE', 'Do not export.', dock, character.persona]) {
    assert.ok(!JSON.stringify(script).includes(key) && !offline.includes(key), key);
  }
  const again = { ...draft, label: 'Second watch', requestId: randomUUID() };
  const second = await post(build, again);
  const review = missions.details(project, second.split('/').at(-1));
  store.npcCards.save(project, { ...character, version: '1', greeting: 'New line.' }, character.id);
  assert.equal((await send(second + '/authorize', { mode: 'mission', reviewed: review.reviewKey })).status, 409);
  assert.equal((await send(setup)).status, 409);
  assert.equal(await html(exportUrl), offline);
  assert.equal(store.catalog().length, 0);
});

test('a playable conversation includes the exact film, reader alternative and reactions while protecting private data',
  { skip: process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: 100000 }, async t => {
    const { root, project, origin, base, send, post, allow, build, setup, request, source,
      complete, store, packed, download, open, voice } = await episodeFixture(t, true);
    allow('mission');
    const filename = 'private-opening.mp4';
    await run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
      ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=3',
        '-c:v', 'libx264', join(root, 'sources', filename)], { timeout: 20000, windowsHide: true });
    const [asset, version] = (await post('/studio/library/assets', {
      title: 'PRIVATE board', label: 'Cut', file: filename
    })).split('#version-');
    await post(asset + '/versions/' + version + '/pin', { projectId: project });
    const cut = await post(base + '/content/cuts', { title: 'PRIVATE harbor rehearsal', format: 'landscape' });
    const cutId = cut.split('/').at(-1);
    await post(cut + '/clips', { versionId: version, start: '0', end: '3' });
    await post(cut + '/captions', { label: 'PRIVATE timing', language: 'en',
      cues: '00:00.100 --> 00:01.400\nThree pulses.' });
    await complete(await post(cut + '/render', { frameRate: '24' }));
    const scopeId = allow('yolo');
    const [render] = store.content.renders(project, cutId);
    const renderId = render.id;
    const { fingerprint } = source(cutId, renderId);
    const select = setup + '&cut=' + cutId + '&render=' + renderId;
    const fromFilm = await (await send(cut + '/cinematic?render=' + renderId)).text();
    assert.ok(fromFilm.includes('href="' + select.replaceAll('&', '&amp;') + '"'));
    assert.ok(!fromFilm.includes(character.canon));
    assert.notEqual(fingerprint, request.opening.slice(2));
    const chooser = await (await send(select)).text();
    assert.ok(chooser.includes(fingerprint) && chooser.includes(renderId + '/preview'));
    const opening = [cutId, renderId, fingerprint].join(':');
    const fields = { ...request, setting: 'daylight', opening, scopeId, profile: chrome ? 'phone' : 'manual',
      'speech-greeting': voice.versionId };
    assert.equal((await send(build, { ...fields, opening: [cutId, renderId, request.opening.slice(2)].join(':') })).status, 409);
    const malicious = 'Mina </script><script>window.unauthorized=true</script>';
    const url = await post(build, { ...fields, actor: malicious });
    const result = await complete(url);
    const plan = result.characterScene;
    assert.equal(plan.saved, true);
    const summary = await (await send(url)).text();
    assert.ok(!summary.includes(malicious));
    assert.ok(summary.includes(render.preview.sha256));
    const body = await (await send(download(plan.revisionId))).text();
    assert.doesNotMatch(body, /<script>window\.unauthorized|PRIVATE|private-opening/u);
    const data = packed(body);
    assert.equal(data.story.actor, malicious);
    assert.deepEqual(data.captions.timings, [[100, 1400, 'Three pulses.']]);
    assert.deepEqual(Object.keys(data.speech), ['greeting']);
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE|private-opening/u);
    const movie = Buffer.from(body.match(/id="file:opening\.bin"[^>]*>([^<]+)/u)[1], 'base64');
    assert.deepEqual(movie, Buffer.from(await (await send(base + '/content/renders/' + renderId + '/preview')).arrayBuffer()));
    assert.equal(store.catalog().length, 0);
    if (!chrome) return;
    const report = store.browserQaJobs.get(project, result.tasks[1].delivery_id);
    assert.equal(report.outcome, 'passed', JSON.stringify([report.firstFailed, report.errors]));
    assert.equal(report.passed, 16);
    const editor = await open();
    const errors = [];
    editor.on('pageerror', err => errors.push(err.message));
    const viewport = { width: 375, height: 812 };
    await editor.setViewportSize(viewport);
    await editor.goto(origin + setup);
    await editor.locator('[name=intro]').fill('Keep my scene description.');
    await editor.getByRole('radio', { name: /PRIVATE harbor rehearsal/u }).check();
    assert.equal(await editor.locator('video').isVisible(), true);
    const submitted = await editor.locator('#cast-game').evaluate(form => Object.fromEntries(new FormData(form)));
    assert.equal(submitted.opening, opening);
    assert.equal(submitted.intro, 'Keep my scene description.');
    assert.equal(await editor.evaluate(() => document.documentElement.scrollWidth), 375);
    const page = await editor.context().browser().newPage({ viewport, offline: true, reducedMotion: 'reduce' });
    page.on('pageerror', err => errors.push(err.message));
    const file = join(root, 'play.html');
    await writeFile(file, body);
    page.on('request', request => { if (/^https?:/u.test(request.url())) errors.push([request.resourceType(),request.url(),page.url()]); });
    await page.goto(pathToFileURL(file).href);
    assert.equal(await page.locator('#speaker').innerText(), malicious);
    assert.equal(await page.evaluate(() => window.unauthorized), undefined);
    assert.equal(await page.locator('#motion').innerText(), 'Play motion');
    await page.locator('#begin').click();
    assert.equal(await page.locator('#reading').innerText(), 'Three pulses.');
    await page.locator('#continue').press('Enter');
    assert.equal(await page.locator('#voice').innerText(), 'Enable voice');
    assert.equal(await page.locator('#repeat').innerText(), 'Hear line');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#response-A').innerText(), 'You remember.');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#response-B').innerText(), 'We lost the light.');
    await page.locator('#reset').click();
    await page.locator('#watch').click();
    await page.locator('#gb-cinematic video').waitFor();
    await page.locator('#say-A').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#portrait').isVisible(), true);
    await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new Event('webglcontextlost')));
    assert.ok(await page.locator('#fallback').isVisible());
    await page.locator('#say-B').click();
    assert.equal(await page.locator('#response-B').innerText(), 'We lost the light.');
    assert.deepEqual(errors, []);
  });

test('handwritten replies from an existing card keep their greeting, without requiring an agent or a mission', async t => {
  const { path, store, project, send, post, origin, open } = await fixture(t, { withGame: true });
  const look = await post(path, design({ hair: 'wheat' }));
  const url = look.replace('?take=', '?write=1&take=');
  const blank = await (await send(url)).text();
  assert.ok(blank.includes('name="write"') && blank.includes('data-scene-choices open'));
  assert.ok(blank.includes('value="wheat" selected'));
  assert.doesNotMatch(blank, /name="conversationId"|Original casting team/u);
  const fields = design({ write: '1', greeting: character.greeting,
    choiceA: 'Send the signal.', choiceB: 'Turn back.', replyA: 'I see it.', replyB: 'Too late.',
    expressionA: 'soft', expressionB: 'alert', poseA: 'agree', poseB: 'search' });
  assert.equal((await send(path, { ...fields, choiceB: 'Send the signal.' })).status, 400);
  assert.equal((await send(path, { ...fields, greeting: 'A different greeting' })).status, 409);
  assert.equal((await send(path, { ...fields, replyB: '' })).status, 400);
  const version = await post(path, fields);
  const saved = store.designs.get(project, character.id, fields.requestId).settings;
  assert.equal(saved.conversation.origin.kind, 'creator');
  assert.equal(saved.conversation.replyB, fields.replyB);
  const reopened = await (await send(version)).text();
  assert.doesNotMatch(reopened, /Original casting team/u);
  assert.match(reopened, /Make this conversation playable/u);
  if (!chrome) return;
  const page = await open();
  await page.goto(origin + path);
  await page.getByRole('link', { name: 'Write my own replies' }).click();
  await page.waitForURL(origin + path + '?write=1');
  const button = page.locator('[data-answer=A]');
  assert.ok(await button.isDisabled());
  for (const key of ['choiceA', 'replyA', 'choiceB', 'replyB']) await page.locator('[name=' + key + ']').fill(fields[key]);
  await button.click();
  assert.equal(await page.locator('[data-line]').innerText(), fields.replyA);
  await page.locator('[name=design]').fill('Moonlight');
  await page.locator('[data-save]').click();
  await page.waitForURL(origin + path + '?take=*');
  assert.ok(await page.getByRole('link', { name: 'Make this conversation playable' }).isVisible());
});

test('a playable scene cannot become a revision after the creator unpins the model during the build', async t => {
  const { project, store, post, allow, build, request, source, tick, missions } = await episodeFixture(t);
  const location = await post(build, { ...request, scopeId: allow('yolo') });
  const read = () => missions.details(project, location.split('/').at(-1));
  assert.ok(await tick());
  assert.equal(read().characterScene.saved, false);
  store.library.unpin(project, source().saved.model_id);
  assert.ok(await tick());
  const report = read();
  assert.equal(report.complete, false);
  assert.equal(report.characterScene.saved, false);
  assert.ok(['blocked', 'failed'].includes(report.tasks[0].run_state), report.tasks[0].run_state);
  assert.equal(store.catalog().length, 0);
});

test('spoken lines keep the end of a 12 second reading and reject longer, silent and undecodable takes',
  { skip: process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: 40000 }, async () => {
    const make = expression => dialogueWave({ filename: 'take.wav' }, {
      async stageAudio(_, path) {
        if (!expression) return writeFile(path, 'Invalid');
        await promisify(execFile)('ffmpeg', ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', expression,
          '-ac', '1', '-ar', '24000', '-f', 'wav', path]);
      }
    }, 'ffmpeg');
    const { bytes, levels } = await make('sine=frequency=440:duration=12');
    assert.equal(readVoiceWave(bytes), 12);
    assert.equal(levels.length, 288);
    assert.ok(levels.at(-1) > 0);
    await assert.rejects(make('sine=frequency=440:duration=12.01'), /12 seconds/u);
    await assert.rejects(make('sine=frequency=440:duration=0.05'), /0.1/u);
    await assert.rejects(make('anullsrc=duration=0.5'), /audible/u);
    await assert.rejects(make(), /Could not read/u);
  });

test('creators can hear and approve one line at a time without exporting Library names or source tags',
  { skip: process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: 100000 }, async t => {
    const { root, project, origin, send, post, allow, build, setup, request, voice, store, tick, missions,
      complete, packed, download, open } = await episodeFixture(t, true);
    const source = join(root, 'sources', 'private-voice-name.wav');
    const filename = 'private-second.mp3';
    const destination = join(root, 'sources', filename);
    await promisify(execFile)('ffmpeg', ['-nostdin', '-loglevel', 'error', '-i', source, '-t', '1.1',
      '-metadata', 'title=PRIVATE DIRECTORY', destination]);
    const [asset, second] = (await post('/studio/library/assets', {
      title: 'Private radio', label: 'The second reply', file: filename
    })).split('#version-');
    const draft = { ...request, scopeId: allow('mission'), 'speech-A': voice.versionId, 'speech-B': second };
    assert.equal((await send(build, draft)).status, 409);
    await post(asset + '/versions/' + second + '/pin', { projectId: project });
    const path = await post(build, draft);
    assert.equal(await post(build, draft), path);
    assert.equal((await send(build, { ...draft, 'speech-B': '' })).status, 409);
    const page = await (await send(path)).text();
    assert.ok(page.includes(second + '/preview') && page.includes(voice.versionId + '/preview'));
    const result = await complete(path);
    const { recordings, saved, revisionId } = result.characterScene;
    assert.ok(saved);
    assert.deepEqual(Object.keys(recordings), ['A', 'B']);
    const html = await (await send(download(revisionId))).text();
    assert.doesNotMatch(html, /private-second|private-voice-name|Private radio|file:voice-greeting/u);
    const { speech } = packed(html);
    assert.deepEqual(Object.keys(speech), ['A', 'B']);
    assert.equal(speech.A.length, 96);
    assert.ok(speech.B.length >= 25 && speech.B.length <= 28);
    assert.ok(speech.A[9] > 50 && speech.A[30] === 0);
    for (const key of ['A','B']) {
      const encoded = html.split('id="file:voice-' + key.toLowerCase() + '.bin"')[1].split('>')[1].split('<')[0];
      const bytes = Buffer.from(encoded,'base64');
      assert.equal(bytes.readUInt32LE(24), 24000);
      assert.equal(Math.ceil(readVoiceWave(bytes)*24), speech[key].length);
      assert.ok(!bytes.includes('PRIVATE DIRECTORY'));
      for (const secret of Object.values(recordings[key]).filter(value => typeof value === 'string' && value.length > 24)) {
        assert.ok(!html.includes(secret) && !JSON.stringify(packed(html)).includes(secret));
      }
    }
    const other = await post(build, { ...draft, requestId: randomUUID(), scopeId: allow('yolo'),
      label: 'Greeting only', 'speech-A': '', 'speech-B': '', 'speech-greeting': second });
    assert.ok(await tick());
    store.library.unpin(project, second);
    assert.ok(await tick());
    const change = missions.details(project, other.split('/').at(-1));
    assert.equal(change.characterScene.saved, false);
    assert.ok(['failed','blocked'].includes(change.tasks[0].run_state));
    assert.equal((await (await send(download(revisionId))).text()), html);
    if (!chrome) return;
    const editor = await open();
    await editor.setViewportSize({ width: 320, height: 640 });
    await editor.goto(origin + setup);
    const select = editor.getByRole('combobox', { name: 'Reply A recording', exact: true });
    assert.equal(await select.inputValue(), '');
    await select.selectOption(voice.versionId);
    const player = editor.locator('audio[aria-label="Reply A preview"]');
    await player.waitFor({ state:'visible' });
    assert.ok((await player.getAttribute('src')).endsWith(voice.versionId + '/preview'));
    await player.evaluate(el => el.play());
    assert.deepEqual(await editor.locator('#cast-game').evaluate(form => {
      const fields = new FormData(form);
      return ['greeting','A','B'].map(key => fields.get('speech-' + key));
    }), ['',voice.versionId,'']);
    assert.ok(await editor.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await select.selectOption('');
    assert.equal(await player.isVisible(), false);
    assert.ok(await player.evaluate(el => el.paused && !el.getAttribute('src')));
    const file = join(root, 'voices.html');
    await writeFile(file, html);
    const offline = await editor.context().browser().newPage({ viewport:{ width:375, height:812 }, offline:true });
    offline.setDefaultTimeout(8000);
    const errors = [];
    offline.on('pageerror', error => errors.push(error.message));
    offline.on('request', req => { if (/^https?:/u.test(req.url())) errors.push(req.url()); });
    await offline.addInitScript(() => {
      const original = HTMLMediaElement.prototype.play;
      window.played = [];
      HTMLMediaElement.prototype.play = function() {
        if (this instanceof HTMLAudioElement) window.played.push(this);
        return original.call(this);
      };
    });
    await offline.goto(pathToFileURL(file).href);
    const press = id => offline.locator('#' + id).press('Enter');
    await press('begin');
    assert.equal(await offline.locator('#repeat').isVisible(),false);
    await press('say-A');
    await offline.waitForFunction(() => window.played[0]?.currentTime > .03);
    await press('again');
    await press('say-B');
    await offline.waitForFunction(() => window.played[1]?.currentTime > .03);
    assert.ok(await offline.evaluate(() => window.played[0].paused && window.played[0].src !== window.played[1].src));
    await press('voice');
    await press('again');
    await press('say-A');
    assert.ok(await offline.evaluate(() => window.played.length === 2 && window.played.every(el => el.paused)));
    await press('repeat');
    await offline.waitForFunction(() => window.played[2]?.currentTime > .03);
    assert.equal(await offline.locator('#voice').innerText(), 'Enable voice');
    await press('reset');
    assert.ok(await offline.evaluate(() => window.played.every(el => el.paused)));
    assert.deepEqual(errors, []);
  });

for (const [voice, speech] of [
  ['espeak:en-us', { espeak: process.env.GAMEBRAIN_TEST_ESPEAK }],
  ['kokoro:af_sarah', { kokoroPython: process.env.GAMEBRAIN_TEST_KOKORO_PYTHON, kokoroModelDir: process.env.GAMEBRAIN_TEST_KOKORO_MODEL_DIR }]
]) {
  test(voice + ' · a voice audition carries the approved direction through a conversation, checked pins and a playable scene',
  { skip: !Object.values(speech).some(Boolean) || process.env.GAMEBRAIN_TEST_FFMPEG !== '1', timeout: 180000 }, async t => {
    const { path, build, post, send, missions, store, project, saved, origin, root, complete, source,
      take, request, open, base, packed, download, tick } = await episodeFixture(t, true, speech);
    const scope = mode => missions.saveScope(project, { mode, workspace: root,
      agentIds: [specialistConsultant.id, voiceSpecialist.id, filmAssemblySpecialist.id], actions: ['plan','render','build'] });
    const scopeId = scope('mission');
    const route = path + '/voice';
    const script = route + '?take=' + take;
    const page = async url => (await send(url)).text();
    assert.ok((await page(saved)).includes('href="' + script + '"'));
    assert.match(await page(script), /Audition the greeting/u);
    assert.equal((await send(script, null, false)).ok, false);
    const originPath = await post(base + '/content/voice/auditions', { character: character.name,
      script: character.greeting, cardId: character.id, cardVersion: '1', cardLine: 'greeting',
      requestId: randomUUID(), intent: 'Ask for another signal.', voice, seconds: '3', scopeId });
    await complete(originPath);
    const id = originPath.split('/').at(-1);
    const audition = missions.auditions.read(project, id);
    const sample = [id,'B',audition.takes.B.id].join(':');
    const form = { scopeId, requestId: randomUUID(), take, fingerprint: source().saved.fingerprint, audition: sample };
    assert.ok((await page(script)).includes(sample));
    assert.equal((await send(route, { ...form, audition: [id,'B',audition.takes.A.id].join(':') })).status, 409);
    assert.equal((await send(route, { ...form, fingerprint: 'stale' })).status, 409);
    const stage = await post(route, { ...form, script:'Do not render this text.', provider:'elevenlabs' });
    assert.equal(await post(route, form), stage);
    assert.equal((await send(route, { ...form, greeting:'yes' })).status, 409);
    const review = stage.split('/').at(-1);
    const playback = script + '&review=' + review;
    assert.equal((await send(playback)).status, 409);
    const report = await complete(stage);
    assert.equal(report.tasks.length, 2);
    assert.ok((await page(stage)).includes(playback.replace('&','&amp;')));
    assert.match(await page(playback), /Hear the lines/u);
    const read = () => missions.auditions.readings.review(project, character.id, take, review);
    const { readings } = read();
    assert.deepEqual(readings.map(row=>row.script), ['You remember.', 'We lost the light.']);
    for (const item of readings) {
      const audio = store.content.voiceTake(project, item.id);
      assert.deepEqual(audio.delivery, audition.B);
      assert.equal(audio.voice.provider + ':' + audio.voice.id, voice);
      if (speech.kokoroPython) {
        assert.deepEqual(audio.delivery, { pace: 'steady' });
        assert.match(audio.articulation, /[aeiou]/u);
      }
    }
    const keep = { intent:'keep', take, review, 'keep-A':'yes', 'keep-B':'yes' };
    const before = store.content.filmScores(project);
    const file = join(root, 'review-media', readings[1].audio.id);
    const bytes = await readFile(file);
    await writeFile(file, 'Damaged');
    assert.equal((await send(route, keep)).status, 409);
    assert.deepEqual(store.content.filmScores(project), before);
    await writeFile(file, bytes);
    const next = await post(route, keep);
    assert.equal(await post(route, keep), next);
    assert.equal(store.content.filmScores(project).length, before.length+2);
    const one = await post(route, { ...keep, 'keep-A':'' });
    assert.match(one, /parts=B$/u);
    const picks = readings.map(row=>store.library.savedRender(row.id,row.audio).versionId);
    assert.ok((await page(next)).includes(picks[0]));
    assert.equal((await send(next.replace('parts=A%2CB','parts=greeting'))).status,409);
    if (chrome) {
      const tab = await open();
      await tab.setViewportSize({ width:320,height:640 });
      const fits = async () => assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await tab.goto(origin + script);
      await tab.getByRole('combobox', { name: 'Original audition' }).selectOption(sample);
      await tab.locator('audio[aria-label="Original audition sample"]').waitFor({ state:'visible' });
      await fits();
      await tab.getByRole('link', { name:/Hear the lines/u }).click();
      await tab.waitForURL(origin+playback);
      await fits();
      const keepA = tab.getByLabel('Keep reply A');
      assert.ok(await keepA.evaluate(input => {
        const box = input.getBoundingClientRect();
        const label = input.labels[0].getBoundingClientRect();
        return box.width <= 24 && label.height >= 44 && label.left === box.left;
      }));
      await keepA.uncheck();
      await tab.getByRole('button', { name:'Pin and open conversation' }).click();
      await tab.waitForURL(origin+one);
      await fits();
      assert.equal(await tab.locator('[name=speech-A]').inputValue(), '');
      assert.equal(await tab.locator('[name=speech-B]').inputValue(), picks[1]);
      assert.ok(await tab.locator('audio[aria-label="Reply B preview"]').isVisible());
    }
    const delivered = await complete(await post(build, { ...request, scopeId, 'speech-A':picks[0], 'speech-B':picks[1] }));
    const { speech: parts } = packed(await page(download(delivered.characterScene.revisionId)));
    assert.deepEqual(Object.keys(parts), ['A','B']);
    const { levels } = await (await send(path + '/timing', { voiceId: picks[0] })).json();
    for (const [i, key] of ['A','B'].entries()) {
      const pin = store.designs.voice(project, picks[i]);
      const source = store.content.voiceTake(project, readings[i].id);
      assert.equal(pin.articulation, source.articulation);
      assert.equal(store.content.voiceArticulation(project, { ...pin, sha256:'0'.repeat(64) }), undefined);
      if (speech.kokoroPython) {
        assert.ok(pin.articulation);
        assert.equal(parts[key].width.length, pin.articulation.length);
        assert.equal(parts[key].opening.length, pin.articulation.length);
        assert.ok(parts[key].width.some(n => n < 100));
        assert.ok(!JSON.stringify(parts).includes(pin.articulation));
        assert.ok([...pin.articulation].every((p, frame) => p !== 'p' || !parts[key].opening[frame]));
        if (i === 0) {
          assert.equal(levels.width.length, 96);
          assert.deepEqual(parts.A.width, levels.width.slice(0, parts.A.width.length));
        }
      } else {
        assert.ok(Array.isArray(levels) && Array.isArray(parts[key]));
      }
    }
    if (speech.kokoroPython) {
      const original = t.mock.method(store.content, 'voiceArticulation', () => undefined);
      const previous = design({ voiceId: picks[0] });
      const legacy = await post(path, previous);
      const draft = await post(build, { ...request, scopeId, 'speech-A':picks[0],
        requestId:randomUUID(), label:'Earlier version' });
      original.mock.restore();
      assert.equal(await post(path, previous), legacy);
      assert.notEqual(await post(path, { ...previous, requestId:randomUUID() }), legacy);
      const later = await complete(draft);
      assert.ok(Array.isArray(packed(await page(download(later.characterScene.revisionId))).speech.A));
    }
    store.library.unpin(project, picks[1]);
    assert.equal((await send(next)).status,409);
    const other = await post(route, { ...form, requestId:randomUUID(), scopeId:scope('yolo'), greeting:'yes' });
    const detail = () => missions.details(project, other.split('/').at(-1));
    assert.equal(detail().tasks.length,3);
    assert.ok(await tick());
    assert.ok(await tick());
    store.library.unpin(project, source().saved.model_id);
    assert.ok(await tick());
    assert.ok(['failed','blocked'].includes(detail().tasks[1].run_state),detail().tasks[1].run_state);
    assert.throws(read, /model/u);
    assert.equal(store.catalog().length, 0);
  });
}
