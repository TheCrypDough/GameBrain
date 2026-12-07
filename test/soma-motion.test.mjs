import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createSomaIntake, somaMotion } from '../src/soma-motion.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
const fixture = `HIERARCHY
ROOT Root
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation
  JOINT Hips
  {
    OFFSET 0 100 0
    CHANNELS 3 Zrotation Yrotation Xrotation
    End Site
    {
      OFFSET 0 20 0
    }
  }
}
MOTION
Frames: 3
Frame Time: 0.0333666666667
0 0 0 0 0 0 0 0 0
0 0 25 0 0 0 0 30 0
0 0 60 0 0 0 0 45 0
`;

test('validates SOMA hierarchy, sample count, timing and channel values before invoking Blender', () => {
  const read = text => somaMotion(Buffer.from(text));
  assert.deepEqual(read(fixture), { frames: 3, joints: 2, seconds: 0.0333666666667 });
  assert.deepEqual(read(fixture.replaceAll('\n', '\r\n')), { frames: 3, joints: 2, seconds: 0.0333666666667 });
  for (const [old, replacement] of [
    ['Frames: 3', 'Frames: 4'], ['Frame Time: 0.0333666666667', 'Frame Time: 0'],
    ['JOINT Hips', 'JOINT Unknown'], ['Zposition Zrotation', 'Zposition Xposition'],
    ['0 0 25 0', '0 0 NaN 0'], ['0 0 60 0 0 0 0 45 0', '0 0 60 0 0 0 0 45'],
    ['0 0 60 0 0 0 0 45 0\n', ''], ['ROOT Root', 'ROOT Root.blend/../../evil']
  ]) assert.throws(() => read(fixture.replace(old, replacement)), /complete SOMA BVH/u);
  assert.throws(() => read(fixture.replace('Frames: 3', 'Frames: 200000')), /channel samples/u);
});

test('imports a private SOMA armature and restores its exact source and Blender action', {
  skip: !blender && 'Set GAMEBRAIN_TEST_BLENDER for the native BVH import.', timeout: 90_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-motion-test-'));
  const state = join(root, 'studio');
  await mkdir(state);
  const libraryDirectory = join(state, 'library');
  const scratchRoot = join(root, 'scratch');
  const database = join(state, 'studio.sqlite');
  const store = openStudio(database);
  const libraryFiles = createLibraryFiles({ storageDirectory: libraryDirectory });
  const motion = createSomaIntake({ scratchRoot, executable: blender });
  const accessKey = 'soma-motion-studio-test-key';
  const server = createStudioServer({ store, accessKey, motion, libraryFiles });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, form, { anonymous = false, from = origin } = {}) => fetch(origin + path, {
    method: form ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: from, Cookie: anonymous ? '' : cookie }, body: form
  });
  const signIn = await send('/studio/sign-in', new URLSearchParams({ key: accessKey }));
  cookie = signIn.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Station animation', media: 'game', creator: 'Studio', description: 'Original game movement.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const path = `/studio/projects/${project}/content/motion`;
  const original = Buffer.from(fixture);
  function upload(tool, data = original) {
    const form = new FormData();
    form.set('tool', tool);
    form.set('title', 'Station walk');
    form.set('credit', 'Studio animator');
    form.set('rights', 'Original project motion');
    form.set('clip', new Blob([data]), 'Station walk.bvh');
    return form;
  }
  assert.equal((await send(path, upload('kimodo'), { anonymous: true })).status, 401);
  assert.equal((await send(path, upload('kimodo'), { from: 'https://external.example' })).status, 403);
  assert.equal((await send(path, upload('unknown'))).status, 400);
  assert.equal((await send(path, upload('kimodo', Buffer.from(fixture.replace('Frames: 3', 'Frames: 4'))))).status, 400);
  assert.deepEqual(store.library.somaMotions(project), []);

  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + `/studio/projects/${project}/content`);
      await page.getByRole('link', { name: 'Motion capture' }).click();
      await page.getByLabel('Motion title').fill('Station walk');
      await page.getByLabel('Motion source', { exact: true }).selectOption('kimodo');
      await page.getByLabel('SOMA BVH clip').setInputFiles({ name: 'Station walk.bvh', mimeType: 'text/plain', buffer: original });
      await page.getByLabel('Credit (optional)').fill('Studio animator');
      await page.getByLabel('Usage rights (optional)').fill('Original project motion');
      const [saved] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' && response.url() === origin + path),
        page.getByRole('button', { name: 'Create Blender motion and pin' }).click()
      ]);
      assert.equal(saved.status(), 303, saved.status() === 303 ? '' : await saved.text());
      await page.getByText('Kimodo · 3 frames at 29.97 fps · 2 joints').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('link', { name: 'Station walk', exact: true }).click();
      await page.getByRole('link', { name: 'View original BVH' }).waitFor();
      await page.getByText('Original project motion', { exact: true }).waitFor();
    } finally { await browser.close(); }
  } else {
    const saved = await send(path, upload('kimodo'));
    assert.equal(saved.status, 303, await saved.text());
  }
  const [saved] = store.library.somaMotions(project);
  assert.deepEqual([saved.motion_tool, saved.frames, saved.joints, saved.frame_time], ['Kimodo', 3, 2, 0.0333666666667]);
  store.library.unpin(project, saved.source_version);
  const repeated = await send(path, upload('kimodo'));
  assert.equal(repeated.headers.get('location'), path + '#motion-' + saved.id);
  assert.equal(store.library.projectAssets(project).length, 2);
  assert.equal((await readdir(libraryDirectory)).length, 2);
  const second = await send(path, upload('motionbricks'));
  assert.equal(second.status, 303, await second.text());
  assert.deepEqual(store.library.somaMotions(project).map(clip => clip.motion_tool), ['MotionBricks', 'Kimodo']);
  assert.doesNotMatch(await (await send(path.replace(project, other))).text(), /Station walk/u);
  assert.deepEqual(await readdir(scratchRoot), []);

  const download = (asset, version) => `/studio/library/assets/${asset}/versions/${version}/download`;
  const scenePath = download(saved.asset_id, saved.id);
  assert.equal((await send(scenePath, null, { anonymous: true })).status, 401);
  const source = await send(download(saved.source_asset, saved.source_version));
  assert.deepEqual(Buffer.from(await source.arrayBuffer()), original);
  const response = await send(scenePath);
  assert.equal(response.status, 200);
  const scene = join(root, 'pinned.blend');
  await writeFile(scene, Buffer.from(await response.arrayBuffer()));
  const probe = `import bpy
from mathutils import Vector

scene = bpy.context.scene
rig = bpy.data.objects['SOMA Armature']
joint = rig.pose.bones['Hips']
assert scene.unit_settings.system == 'METRIC'
assert (scene.frame_start, scene.frame_end) == (1, 3)
assert abs(scene.render.fps_base / scene.render.fps - 0.0333666666667) < 1e-7
assert rig.animation_data.action.use_fake_user
scene.frame_set(1)
point = rig.matrix_world @ joint.matrix.translation
first = joint.matrix.to_quaternion().copy()
assert (point - Vector((0, 0, 1))).length < 1e-4
scene.frame_set(3)
assert ((rig.matrix_world @ joint.matrix.translation) - Vector((0, 0.6, 1))).length < 1e-4
assert 0.7 < first.rotation_difference(joint.matrix.to_quaternion()).angle < 0.9
`;
  await run(blender, ['--background', '--factory-startup', '--disable-autoexec', scene, '--python-exit-code', '1', '--python-expr', probe],
    { timeout: 20_000 });

  const archive = join(root, 'backup');
  const restored = join(root, 'restored');
  await backupStudio(state, archive);
  await restoreStudioBackup(archive, restored);
  const reopened = openStudio(join(restored, 'studio.sqlite'));
  try {
    assert.equal(reopened.library.somaMotions(project)[1].source_version, saved.source_version);
    assert.deepEqual(await readFile(join(restored, 'library', saved.source_version)), original);
    assert.deepEqual(await readFile(join(restored, 'library', saved.id)), await readFile(scene));
  } finally { reopened.close(); }
});
