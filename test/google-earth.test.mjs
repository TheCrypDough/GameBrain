import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createEarthIntake, earthTracking } from '../src/google-earth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';

const run = promisify(execFile);
const executable = process.env.GAMEBRAIN_TEST_BLENDER;
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
const sample = {
  width: 1920, height: 1080, frameRate: 30, numFrames: 2,
  cameraFrames: [101.875, 123.125, 145.375].map((altitude, index) => ({
    position: { x: 6_371_010 + altitude, y: 0, z: 0 },
    coordinate: { latitude: 0, longitude: 0, altitude },
    rotation: { x: 0, y: -90, z: index * 15 }, fovVertical: 20 + index * 22.5
  })),
  trackPoints: [{ name: 'Equator marker', position: { x: 6_371_010, y: 10.25, z: 0 } }]
};
const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

test('validates Global coordinates and preserves the endpoint sample when exported', () => {
  const parsed = earthTracking(bytes(sample));
  assert.equal(parsed.numFrames, 2);
  assert.equal(parsed.frames.length, 3);
  assert.deepEqual(parsed.origin, [6_371_010, 0, 0]);
  assert.equal(earthTracking(bytes({ ...sample, cameraFrames: sample.cameraFrames.slice(0, 2) })).frames.length, 2);
  assert.throws(() => earthTracking(bytes({ ...sample, numFrames: 67 })), /3D Tracking Data/);
  assert.throws(() => earthTracking(bytes({ ...sample, width: 3 })), /3D Tracking Data/);
  assert.throws(() => earthTracking(bytes({ ...sample, cameraFrames: sample.cameraFrames.slice(0, 1) })), /3D Tracking Data/);
  const local = structuredClone(sample);
  local.cameraFrames[0].position.x = 100;
  assert.throws(() => earthTracking(bytes(local)), /Global coordinates/);
  const impossibleLens = structuredClone(sample);
  impossibleLens.cameraFrames[0].fovVertical = 179;
  assert.throws(() => earthTracking(bytes(impossibleLens)), /camera lens range/);
  assert.throws(() => earthTracking(Buffer.from([0xff])), /3D Tracking Data/);
});

test('imports an Earth Studio camera through Content Studio and opens the pinned scene in Blender', {
  skip: !executable && 'Set GAMEBRAIN_TEST_BLENDER for the native Earth Studio import.', timeout: 90_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-earth-camera-'));
  const state = join(root, 'studio');
  await mkdir(state);
  const database = join(state, 'studio.sqlite');
  const storageDirectory = join(state, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(database);
  const libraryFiles = createLibraryFiles({ storageDirectory });
  const accessKey = 'earth-camera-studio-test-access';
  const earth = createEarthIntake({ executable, scratchRoot });
  const server = createStudioServer({ store, accessKey, earth, libraryFiles });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, form, { signedIn = true, from = origin } = {}) => fetch(origin + path, {
    method: form ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: from, Cookie: signedIn ? cookie : '' }, body: form
  });
  const signIn = await send('/studio/sign-in', new URLSearchParams({ key: accessKey }));
  cookie = signIn.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Around the islands', media: 'film', creator: 'Studio', description: 'An original short film.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const path = `/studio/projects/${project}/content/earth-camera`;
  const fixture = bytes(sample);
  function upload(data = fixture, filename = 'Island tracking.json') {
    const form = new FormData();
    form.set('title', 'Island approach');
    form.set('tracking', new Blob([data]), filename);
    form.set('credit', 'Example producer');
    form.set('rights', 'Private editorial reference');
    return form;
  }
  assert.equal((await send(path, upload(), { signedIn: false })).status, 401);
  assert.equal((await send(path, upload(), { from: 'https://other.example' })).status, 403);
  assert.equal((await send(path, upload(Buffer.from('alert(1)'), 'camera.jsx'))).status, 400);
  assert.equal((await send(path, upload(bytes({ ...sample, trackPoints: [{}] })))).status, 400);
  assert.equal(store.library.earthCameras(project).length, 0);

  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + path.replace('/earth-camera', ''));
      await page.getByRole('link', { name: 'Google Earth cameras' }).click();
      await page.getByLabel('Scene title').fill('Island approach');
      await page.getByLabel('3D tracking JSON').setInputFiles({ name: 'Island tracking.json', mimeType: 'application/json', buffer: fixture });
      await page.getByLabel('Credit (optional)').fill('Example producer');
      await page.getByLabel('Usage rights (optional)').fill('Private editorial reference');
      const [posted] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' && response.url() === origin + path),
        page.getByRole('button', { name: 'Create Blender scene and pin' }).click()
      ]);
      assert.equal(posted.status(), 303, posted.status() === 303 ? '' : await posted.text());
      await page.getByRole('link', { name: 'Download Blender scene' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('link', { name: 'Island approach' }).click();
      await page.getByRole('link', { name: 'View original tracking JSON' }).waitFor();
      await page.getByText('Private editorial reference', { exact: true }).waitFor();
    } finally { await browser.close(); }
  } else {
    const response = await send(path, upload());
    assert.equal(response.status, 303, await response.text());
  }
  const [camera] = store.library.earthCameras(project);
  assert.deepEqual([camera.frames, camera.rate, camera.track_points], [2, 30, 1]);
  store.library.unpin(project, camera.source_version);
  const duplicate = await send(path, upload());
  assert.equal(duplicate.status, 303, await duplicate.text());
  assert.equal(duplicate.headers.get('location'), path + '#earth-' + camera.id);
  assert.equal(store.library.projectAssets(project).length, 2);
  assert.equal(store.content.blenderSource(project, camera.id).sha256, camera.sha256);
  assert.equal((await readdir(storageDirectory)).length, 2);
  assert.deepEqual(await readdir(scratchRoot), []);
  assert.doesNotMatch(await (await send(path.replace(project, other))).text(), /Island approach/u);
  const download = (asset, version) => `/studio/library/assets/${asset}/versions/${version}/download`;
  const scenePath = download(camera.asset_id, camera.id);
  assert.equal((await send(scenePath, null, { signedIn: false })).status, 401);
  const sourceResponse = await send(download(camera.source_asset, camera.source_version));
  assert.deepEqual(Buffer.from(await sourceResponse.arrayBuffer()), fixture);
  const sceneFile = join(root, 'received.blend');
  const downloadResponse = await send(scenePath);
  assert.equal(downloadResponse.status, 200);
  await writeFile(sceneFile, Buffer.from(await downloadResponse.arrayBuffer()));

  const probe = join(root, 'verify.py');
  await writeFile(probe, `import math
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

scene = bpy.context.scene
camera = scene.camera
assert (scene.frame_start, scene.frame_end, scene.render.fps) == (1, 2, 30)
assert (scene.render.resolution_x, scene.render.resolution_y) == (1920, 1080)
assert scene.unit_settings.system == 'METRIC'
assert tuple(scene['Earth Studio ECEF origin (m)']) == (6371010, 0, 0)
assert tuple(bpy.data.objects['Equator marker'].location) == (10.25, 0, 0)
for frame, altitude, fov in [(1, 101.875, 20), (2, 123.125, 42.5), (3, 145.375, 65)]:
    scene.frame_set(frame)
    assert (camera.location - Vector((0, 0, altitude))).length < 0.001
    projection = world_to_camera_view(scene, camera, Vector((0, 0, 0)))
    assert abs(projection.x - 0.5) < 0.001 and abs(projection.y - 0.5) < 0.001 and projection.z > 0
    angle = math.degrees(2 * math.atan(camera.data.sensor_height / (2 * camera.data.lens)))
    assert abs(angle - fov) < 0.001
scene.frame_set(1)
edge = world_to_camera_view(scene, camera, Vector((101.875 * math.tan(math.radians(10)), 0, 0)))
assert abs(edge.x - 0.5) < 0.001 and abs(edge.y) < 0.001
bpy.context.scene.frame_set(2)
assert (camera.matrix_world.to_quaternion() @ Vector((1, 0, 0))).x > 0.2
assert not bpy.data.images and not bpy.data.movieclips
`);
  await run(executable, ['--background', '--factory-startup', '--disable-autoexec', sceneFile,
    '--python-exit-code', '1', '--python', probe], { timeout: 20_000 });
  const archive = join(root, 'backup');
  const recovered = join(root, 'restored');
  await backupStudio(state, archive);
  await restoreStudioBackup(archive, recovered);
  const reopened = openStudio(join(recovered, 'studio.sqlite'));
  try {
    assert.equal(reopened.library.earthCameras(project)[0].source_version, camera.source_version);
    assert.deepEqual(await readFile(join(recovered, 'library', camera.source_version)), fixture);
    assert.deepEqual(await readFile(join(recovered, 'library', camera.id)), await readFile(sceneFile));
  }
  finally { reopened.close(); }
});

test('the Earth camera page links to independent elevation and city sources with or without Blender',async()=>{
  const {earthCamerasPage}=await import('../src/studio-pages.mjs');
  for (const ready of [true,false]) {
    const html=earthCamerasPage({id:'film',title:'Coast'},ready,[]);
    assert.match(html,/Don’t reconstruct models/u);
    assert.match(html,/https:\/\/about\.google\/brand-resource-center\/products-and-services\/geo-guidelines\//u);
    for(const page of ['terrain','city']) assert.ok(html.includes('href="/studio/projects/film/content/'+page+'"'));
    assert.equal(html.includes('name="tracking"'),ready);
  }
});
