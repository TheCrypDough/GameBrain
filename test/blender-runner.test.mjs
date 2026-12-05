import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { blenderSpecialist, createBlenderRunner } from '../src/blender-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const executable = process.env.GAMEBRAIN_TEST_BLENDER;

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

test('renders the reviewed pinned Blender camera and binds the checked MP4 to private revision review',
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
    const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, blender });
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
    missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [blenderSpecialist.id], actions: ['render'] });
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
    const source = await readFile(join(inbox, 'shot.blend'));
    let at = Date.now();
    const worker = createMissionWorker({ missions, runner, clock: () => at });
    async function runShot(recipe) {
      const path = await post(shots, recipe);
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
    const completed = await runShot(fields);
    assert.equal(completed.complete, true, completed.tasks[0].answer);
    const [render] = store.content.blenderRenders(project);
    assert.deepEqual([render.blender.scene, render.blender.camera, render.blender.frames], ['Fixture Set', 'Story Camera', 4]);
    assert.match(render.blender.version, /^\d+\.\d+/u);
    assert.ok(Math.abs(render.durationSeconds - 4 / 24) < 0.04);
    assert.deepEqual(await readFile(join(inbox, 'shot.blend')), source);
    assert.match(await (await send(shots)).text(), /Story Camera · Frames 2–5/u);
    const preview = `${base}/content/renders/${render.id}/preview`;
    assert.equal((await send(preview, { auth: false })).status, 401);
    assert.equal((await send(`/studio/projects/${other}/content/renders/${render.id}/preview`)).status, 404);
    assert.equal((await send(preview)).headers.get('content-type'), 'video/mp4');
    const libraryRoute = `${base}/content/renders/${render.id}/library`;
    assert.equal((await send(`/studio/projects/${other}/content/renders/${render.id}/library`, { fields: {} })).status, 404);
    const [saved, repeated] = await Promise.all([post(libraryRoute, {}), post(libraryRoute, {})]);
    assert.equal(saved, repeated);
    const [assetPath, versionId] = saved.split('#version-');
    const version = store.library.version(assetPath.split('/').at(-1), versionId);
    assert.equal(version.sha256, render.preview.sha256);
    const cut = await post(`${base}/content/cuts`, { title: 'Rough cut', format: 'landscape' });
    await post(`${cut}/clips`, { versionId, start: '0', end: '0.1' });
    assert.match(await (await send(cut)).text(), /Opening shot/u);
    assert.equal((await readdir(join(root, 'library'))).length, 3);
    await post(`${base}/revisions`, { label: 'Rough shot', destination: 'watch', notes: 'Camera review.', filmRenderId: render.id });
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(revision.mission_id, completed.id);
    assert.deepEqual(await readdir(storageDirectory), [render.preview.id]);
    assert.equal((await send(`${base}/revisions/${revision.id}/publish`, { fields: {} })).status, 409);
    const rejected = await runShot({ ...fields, versionId: raw.versionId });
    assert.equal(rejected.tasks[0].run_state, 'failed');
    assert.match(rejected.tasks[0].answer, /Pack the external assets/u);
    assert.equal(store.content.blenderRenders(project).length, 1);
    assert.deepEqual(await readdir(scratchRoot), []);
  });
