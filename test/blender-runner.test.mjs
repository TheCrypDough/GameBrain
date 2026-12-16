import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { blenderSpecialist, createBlenderRunner, shotTimeout } from '../src/blender-runner.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const executable = process.env.GAMEBRAIN_TEST_BLENDER;

test('Blender shot time covers the measured station render and stays bounded', () => {
  assert.equal(shotTimeout(2, 5), 480_000);
  assert.equal(shotTimeout(1, 72), 2_220_000);
  assert.equal(shotTimeout(220, 315), 2_940_000);
  for (const range of [[0, 1], [4, 3], [1, 1.5], [1, 97]]) assert.throws(() => shotTimeout(...range));
});

test('Blender shot drafts require a Blender version pinned in the selected project and a Render scope', () => {
  const store = openStudio(':memory:');
  try {
    const fields = { title: 'Two-camera scene', creator: 'GameBrain', media: 'film', description: 'Validate shot selection.' };
    const project = store.createProject(fields);
    const other = store.createProject(fields);
    const asset = store.library.save(null, { title: 'Camera rig', label: 'First' }, {
      id: 'e6878ea5-fec6-4ef7-a584-184b1dfd42ea', filename: 'rig.blend', kind: 'model', preview: null, size: 1, sha256: 'a'.repeat(64)
    });
    store.library.pin(project, asset.assetId, asset.versionId);
    const input = { versionId: asset.versionId, startFrame: '12', endFrame: '25', title: 'Opening',
      format: 'portrait', scene: 'Café', camera: 'Desk Camera' };
    assert.throws(() => store.content.blenderShot(other, input), /Pin the .blend file/u);
    assert.throws(() => store.content.blenderShot(project, { ...input, startFrame: '1.5' }), /frame numbers/u);
    const shot = store.content.blenderShot(project, input);
    const { missions } = store;
    assert.throws(() => missions.draftBlenderShot(project, shot), /Allow Render/u);
    missions.saveScope(project, { workspace: tmpdir(), mode: 'yolo', agentIds: [blenderSpecialist.id], actions: ['render'] });
    const mission = missions.details(project, missions.draftBlenderShot(project, shot));
    assert.equal(mission.state, 'draft');
    assert.deepEqual(JSON.parse(mission.tasks[0].input).blenderShot, { ...shot, source: { ...shot.source } });
  } finally {
    store.close();
  }
});

test('rolls back the Library pin when a storyboard render attachment is stale', () => {
  const store = openStudio(':memory:');
  try {
    const project = store.createProject({ title: 'Tide Gate', creator: 'GameBrain', media: 'film', description: 'Rollback test.' });
    const id = store.storyboards.create(project, { requestId: randomUUID(), title: 'Opening', intent: 'Choose a gate angle.', format: 'landscape' });
    const shotId = randomUUID();
    store.storyboards.update(project, id, 'add', shotId, { expected: '1', title: 'Gate', picture: 'Wide angle.' });
    const source = { id, version: 2, shotId };
    const snapshot = { id: randomUUID(), filename: 'gate.mp4', kind: 'video', preview: 'video/mp4', size: 10, sha256: 'a'.repeat(64) };
    const renderId = 'b'.repeat(64);
    const workspace = tmpdir();
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [blenderSpecialist.id], actions: ['render'] });
    const mission = store.missions.draftBlenderShot(project, { title: 'Gate', storyboard: source });
    const [task] = store.missions.details(project, mission).tasks;
    store.blenderJobs.enqueue({ id: renderId, taskId: task.id, workspace, action: 'render' }, Date.now());
    const pin = expected => store.library.saveRender(project, renderId, snapshot, { title: 'Gate render', label: 'Checked clip' }, snapshot,
      asset => ({ ...asset, version: store.storyboards.attachRender(project, source, expected, asset.versionId, 1) }));
    assert.throws(() => pin('1'), /storyboard changed/u);
    assert.equal(store.library.savedRender(renderId, snapshot), null);
    assert.deepEqual(store.library.projectAssets(project), []);
    assert.equal(store.storyboards.get(project, id).version, 2);
    assert.equal(pin('2').version, 3);
    assert.equal(pin('2').version, 3);
    assert.equal(store.library.projectAssets(project).length, 1);
  } finally {
    store.close();
  }
});

test('renders the selected Blender camera and attaches the checked MP4 to the storyboard and revision',
  { skip: executable ? false : 'Set GAMEBRAIN_TEST_BLENDER to run native Blender verification.' }, async t => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-blender-')));
    const fixture = join(root, 'fixture.py');
    const inbox = join(root, 'inbox');
    const scratchRoot = join(root, 'render');
    const storageDirectory = join(root, 'review');
    await mkdir(inbox);
    const store = openStudio(':memory:');
    const key = 'blender-render-fixture-key';
    const libraryFiles = createLibraryFiles({ sourceDirectory: inbox, storageDirectory: join(root, 'library') });
    const reviewMedia = createReviewMedia({ storageDirectory });
    const blender = createBlenderRunner({ jobs: store.blenderJobs, scratchRoot, libraryFiles, reviewMedia, executable });
    const ffmpeg = createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia });
    const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, blender, ffmpeg });
    const server = createStudioServer({ store, accessKey: key, runner, libraryFiles, reviewMedia });
    t.after(async () => {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      await runner.stop();
      store.close();
      await rm(root, { recursive: true, force: true });
    });
    await writeFile(join(inbox, 'external.png'), Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/n1sAAAAASUVORK5CYII=', 'base64'));
    await writeFile(fixture, `
import bpy
from pathlib import Path
import sys

inbox = Path(sys.argv[sys.argv.index("--") + 1])
scene = bpy.context.scene
scene.name = "Fixture Set"
scene.render.fps = 24
scene.camera.name = "Default Camera"
camera = scene.camera.copy()
camera.data = scene.camera.data.copy()
camera.name = "Story Camera"
camera.data.lens = 42
scene.collection.objects.link(camera)
from mathutils import Vector
camera.keyframe_insert(data_path="location", frame=2)
camera.location += camera.rotation_euler.to_quaternion() @ Vector((1.5, 0, -0.5))
camera.keyframe_insert(data_path="location", frame=5)
bpy.ops.wm.save_as_mainfile(filepath=str(inbox / "shot.blend"))
texture = bpy.data.images.load(str(inbox / "external.png"))
texture.use_fake_user = True
bpy.ops.wm.save_as_mainfile(filepath=str(inbox / "unpacked.blend"))
`);
    await execute(executable, ['--background', '--factory-startup', '--disable-autoexec',
      '--python-exit-code', '1', '--python', fixture, '--', inbox], { timeout: 30_000, windowsHide: true });
    assert.equal(await blender.ready(), true);

    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    let cookie = '';
    const send = (path, { fields, auth = true } = {}) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
      body: fields && new URLSearchParams(fields), headers: { Cookie: auth ? cookie : '', Origin: origin }, redirect: 'manual' });
    async function post(path, fields) {
      const response = await send(path, { fields });
      assert.equal(response.status, 303, await response.text());
      return response.headers.get('location');
    }
    cookie = (await send('/studio/sign-in', { fields: { key } })).headers.get('set-cookie').split(';')[0];
    const description = { title: 'Tide Gate', creator: 'GameBrain', media: 'film', description: 'Fixture shot in Blender.' };
    const project = store.createProject(description);
    const other = store.createProject(description);
    const base = `/studio/projects/${project}`;
    const shots = `${base}/content/shots`;
    const { missions } = store;
    missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [blenderSpecialist.id, ffmpegSpecialist.id], actions: ['render'] });
    assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-local-blender/u);
    async function importBlend(file, title) {
      const imported = await post('/studio/library/assets', { file, title, label: 'Camera original' });
      const [asset, versionId] = imported.split('#version-');
      return { versionId, pin: `${asset}/versions/${versionId}/pin` };
    }
    const original = await importBlend('shot.blend', 'Original scene');
    const raw = await importBlend('unpacked.blend', 'Unpacked scene');
    const fields = { versionId: original.versionId, title: 'Opening shot', startFrame: '2', endFrame: '5',
      format: 'landscape', scene: 'Fixture Set', camera: 'Story Camera' };
    assert.equal((await send(shots, { fields })).status, 409);
    await post(original.pin, { projectId: project });
    await post(raw.pin, { projectId: project });
    assert.equal((await send(shots, { fields: { ...fields, endFrame: '98' } })).status, 400);
    assert.match(await (await send(shots)).text(), /Pinned Blender version/u);
    const storyboardFields = { title: 'Tide gate opens', intent: 'Reveal the gate from the dock.', format: 'landscape' };
    const storyboard = await post(`${base}/content/storyboards`, { ...storyboardFields, requestId: randomUUID() });
    const boardId = storyboard.split('/').at(-1);
    const shotFields = { title: 'Opening shot', picture: 'Frame the gate from the dock as the light comes on.', notes: '' };
    await post(`${storyboard}/shots`, { ...shotFields, expected: '1' });
    const [boardShot] = store.storyboards.get(project, boardId).shots;
    const originFields = { boardId, boardVersion: '2', shotId: boardShot.id };
    assert.equal((await send(`${shots.replace(project, other)}?${new URLSearchParams(originFields)}`)).status, 404);
    const source = await readFile(join(inbox, 'shot.blend'));
    let at = Date.now();
    const worker = createMissionWorker({ missions, runner, clock: () => at });
    async function executeRender(path) {
      const id = path.split('/').at(-1);
      const draft = missions.details(project, id);
      assert.equal(draft.state, 'draft');
      assert.equal(await worker.tick(), false);
      await post(`${path}/authorize`, { mode: 'mission', reviewed: draft.reviewKey });
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 4000;
      assert.equal(await worker.tick(), true);
      return missions.details(project, id);
    }
    let draftPath;
    const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
    if (chromiumPath) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
      try {
        const editor = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await editor.context().addCookies([{ name, value, url: origin }]);
        await editor.goto(origin + storyboard);
        await editor.getByRole('link', { name: 'Render in Blender' }).tap();
        await editor.getByText(shotFields.picture).waitFor();
        await editor.getByLabel('Pinned Blender version').selectOption(fields.versionId);
        await editor.getByLabel('Scene name (optional)').fill(fields.scene);
        await editor.getByLabel('Camera name (optional)').fill(fields.camera);
        await editor.getByLabel('First frame').fill(fields.startFrame);
        await editor.getByLabel('Last frame').fill(fields.endFrame);
        await editor.getByRole('button', { name: 'Draft render mission' }).tap();
        await editor.getByRole('link', { name: 'Source storyboard · Version 2' }).waitFor();
        assert.equal(await editor.evaluate(() => document.documentElement.scrollWidth), 390);
        draftPath = new URL(editor.url()).pathname;
      } finally { await browser.close(); }
    } else {
      draftPath = await post(shots, { ...fields, ...originFields, title: 'Different form title', format: 'portrait' });
    }
    const frozen = missions.details(project, draftPath.split('/').at(-1));
    assert.equal(JSON.parse(frozen.tasks[0].input).blenderShot.title, shotFields.title);
    assert.equal(JSON.parse(frozen.tasks[0].input).blenderShot.format, 'landscape');
    assert.equal((await send(`${draftPath}/tasks/${frozen.tasks[0].id}/remove`, { fields: {} })).status, 409);
    await post(`${storyboard}/sequence`, { ...storyboardFields, intent: 'Keep the wide setup as a separate shot.', expected: '2' });
    const completed = await executeRender(draftPath);
    assert.equal(completed.complete, true, completed.tasks[0].answer);
    const [render] = store.content.blenderRenders(project);
    assert.deepEqual(render.storyboard, { id: boardId, version: 2, shotId: boardShot.id });
    assert.deepEqual([render.blender.scene, render.blender.camera, render.blender.frames], ['Fixture Set', 'Story Camera', 4]);
    assert.deepEqual(render.blender.cuts, [{ frame: 2, camera: 'Story Camera' }]);
    assert.equal(render.blender.movement.length, 4);
    assert.ok(render.blender.movement[0].every(n => Math.abs(n) < .001));
    const [right, up, forward, turn] = render.blender.movement[3];
    assert.ok(Math.abs(right - 1.5) < .001 && Math.abs(up) < .001 && Math.abs(forward - .5) < .001 && turn < .1);
    assert.deepEqual(render.blender.lenses, [42, 42, 42, 42]);
    assert.match(render.blender.version, /^\d+\.\d+/u);
    assert.ok(Math.abs(render.durationSeconds - 4 / 24) < 0.04);
    assert.deepEqual(await readFile(join(inbox, 'shot.blend')), source);
    assert.match(await (await send(shots)).text(), /Story Camera · Frames 2–5/u);
    const preview = `${base}/content/renders/${render.id}/preview`;
    assert.equal((await send(preview, { auth: false })).status, 401);
    assert.equal((await send(`/studio/projects/${other}/content/renders/${render.id}/preview`)).status, 404);
    assert.equal((await send(preview)).headers.get('content-type'), 'video/mp4');
    const bind = `${base}/content/renders/${render.id}/storyboard`;
    assert.match(await (await send(draftPath)).text(), /Review for storyboard/u);
    assert.match(await (await send(bind)).text(), /Use render as shot footage/u);
    assert.equal((await send(bind.replace(project, other), { fields: { expected: '3' } })).status, 404);
    assert.equal((await send(bind, { fields: { expected: '2' } })).status, 409);
    await post(`${storyboard}/shots/${boardShot.id}/save`, { ...shotFields, picture: 'Show a new camera angle from above.', expected: '3' });
    assert.match(await (await send(bind)).text(), /The shot or frame format has changed/u);
    assert.equal((await send(bind, { fields: { expected: '4' } })).status, 409);
    assert.equal(store.library.savedRender(render.id, render.preview), null);
    assert.deepEqual((await readdir(join(root, 'library'))).length, 2);
    await post(`${storyboard}/shots/${boardShot.id}/save`, { ...shotFields, expected: '4' });
    const [bound, retried] = await Promise.all([post(bind, { expected: '5' }), post(bind, { expected: '5' })]);
    assert.equal(bound, `${storyboard}/6#shot-${boardShot.id}`);
    assert.equal(retried, bound);
    assert.equal(store.storyboards.get(project, boardId).version, 6);
    assert.equal(store.storyboards.get(project, boardId, 2).shots[0].video, null);
    const libraryRoute = `${base}/content/renders/${render.id}/library`;
    assert.equal((await send(`/studio/projects/${other}/content/renders/${render.id}/library`, { fields: {} })).status, 404);
    const [saved, repeated] = await Promise.all([post(libraryRoute, {}), post(libraryRoute, {})]);
    assert.equal(saved, repeated);
    const [assetPath, versionId] = saved.split('#version-');
    const version = store.library.version(assetPath.split('/').at(-1), versionId);
    assert.equal(version.sha256, render.preview.sha256);
    const [attached] = store.storyboards.get(project, boardId).shots;
    assert.equal(attached.video.id, version.id);
    assert.equal(attached.video.end, Math.floor(render.durationSeconds * 1000));
    const cut = await post(`${storyboard}/6/rough-cut`, {});
    assert.match(await (await send(cut)).text(), /Opening shot/u);
    assert.equal((await readdir(join(root, 'library'))).length, 3);
    const cutId = cut.split('/').at(-1);
    assert.deepEqual(store.content.details(project, cutId).clips.map(clip => clip.sha256), [render.preview.sha256]);
    assert.match(await (await send(cut)).text(), /value="24" selected/u);
    const rough = await executeRender(await post(`${cut}/render`, {}));
    assert.equal(rough.complete, true, rough.tasks[0].answer);
    const [renderedCut] = store.content.renders(project, cutId);
    assert.equal(renderedCut.clipCount, 1);
    assert.deepEqual([renderedCut.frameRate, renderedCut.frameCount], [24, 4]);
    assert.deepEqual(rough.storyboard, { id: boardId, version: 6 });
    await post(`${base}/revisions`, { label: 'Rough shot', destination: 'watch', notes: 'Camera review.', filmRenderId: render.id });
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(revision.mission_id, completed.id);
    assert.deepEqual((await readdir(storageDirectory)).sort(), [render.preview.id, renderedCut.preview.id].sort());
    assert.equal((await send(`${base}/revisions/${revision.id}/publish`, { fields: {} })).status, 409);
    const rejected = await executeRender(await post(shots, { ...fields, versionId: raw.versionId }));
    assert.equal(rejected.tasks[0].run_state, 'failed');
    assert.match(rejected.tasks[0].answer, /Pack the external assets/u);
    assert.equal(store.content.blenderRenders(project).length, 1);
    assert.deepEqual(await readdir(scratchRoot), []);
  });
