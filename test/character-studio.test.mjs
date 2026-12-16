import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { blenderSpecialist, createBlenderRunner } from '../src/blender-runner.mjs';
import { defaultLook, looks, readLook } from '../src/cast/look.mjs';
import { acting } from '../src/cast/model.mjs';
import { buildPortrait, exportPortrait, voiceLevels } from '../src/cast/render.mjs';
import { createFilmRunner } from '../src/film-runner.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const native = process.env.GAMEBRAIN_TEST_BLENDER;
const godot = process.env.GAMEBRAIN_TEST_GODOT;
const run = promisify(execFile);
const character = { id: 'watch-keeper', name: 'Mina & Kai', greeting: 'Count again.', fallback: 'Listen for three pulses.',
  version: '0', canon: 'PRIVATE station code 7395', persona: 'Waits before answering.' };
const projectDetails = { title: 'Three boats', media: 'film', creator: 'Studio', description: 'At watch in the harbor.' };
const design = overrides => ({ ...defaultLook, requestId: randomUUID(), cardVersion: '1', pose: 'listen',
  design: 'Night watch', output: 'model', ...overrides });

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
  assert.equal((await backupStudio(host, snapshot)).schema, 108);
  assert.equal((await restoreStudioBackup(snapshot, other)).schema, 108);
  const copy = openStudio(join(other, 'studio.sqlite'));
  try {
    const design = copy.designs.get(project, character.id, saved.id);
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

async function fixture(t, { configureModel, useBlender, withVoice } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'gb-cast-'));
  const storageDirectory = join(root, 'library');
  const sourceDirectory = join(root, 'sources');
  const scratchRoot = join(root, 'worker');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory, sourceDirectory });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review-media') });
  const common = { scratchRoot, libraryFiles, reviewMedia };
  const localText = configureModel?.({ store, scratchRoot });
  const ffmpeg = withVoice && createFilmRunner({ ...common, jobs: store.ffmpegJobs });
  const blender = useBlender && createBlenderRunner({ ...common, jobs: store.blenderJobs, executable: native });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ffmpeg, blender, localText });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, accessKey, libraryFiles, reviewMedia });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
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
  return { store, root, storageDirectory, runner, send, post, project, origin, base, path, voice, open };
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
