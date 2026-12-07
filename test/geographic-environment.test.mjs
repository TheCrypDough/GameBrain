import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { environmentPlacement } from '../src/environment-geography.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { environmentWaves, sampleEnvironment, sampleWater } from '../src/environment-sampler.mjs';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const python = process.env.GAMEBRAIN_TEST_TERRAIN_PYTHON;
const realRaster = process.env.GAMEBRAIN_TEST_TERRAIN_DEM;
const godot = process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const latitude = 47.62;
const longitude = -122.353;
const trialPlacement = { terrainVersion: 'b7468d61-ad87-4dea-9a54-49b09fbd2807', waterUp: '2', waterSpan: '96' };

async function readKit(bytes) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      assert.match(entry.fileName, /^[\w.-]+$/u);
      assert.equal(files.has(entry.fileName), false);
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      files.set(entry.fileName, Buffer.concat(chunks));
    }
  } finally { archive.close(); }
  return files;
}

function tracking() {
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  const axes = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const cameraFrames = [160, 170].map(altitude => ({
    position: Object.fromEntries(['x', 'y', 'z'].map((key, i) => [key, (earthRadius + altitude) * axes[i]])),
    coordinate: { latitude, longitude, altitude }, rotation: { x: 0, y: 0, z: 0 }, fovVertical: 43
  }));
  return Buffer.from(JSON.stringify({ width: 1280, height: 720, frameRate: 30, numFrames: 2, cameraFrames }));
}

test('coastal placement validates a selected tile and distinguishes explicit and automatic launch coordinates', () => {
  assert.equal(environmentPlacement({}), null);
  assert.deepEqual(environmentPlacement(trialPlacement), { terrainVersion: trialPlacement.terrainVersion, east: null, north: null, up: 2, span: 96 });
  assert.throws(() => environmentPlacement({ ...trialPlacement, launchEast: '33' }), /Launch north/u);
  assert.throws(() => environmentPlacement({ ...trialPlacement, waterSpan: '600' }), /Water patch width/u);
  assert.equal(environmentPlacement({ ...trialPlacement, launchEast: '-40.67', launchNorth: '53' }).east, -40.67);
});

test('Studio locates a coastal launch on the exact pinned Earth-aligned tile and plays it in native Godot', {
  timeout: 120_000, skip: (!blender || !python || !godot) && 'Set native Godot and Blender, and Python with Rasterio.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-geographic-environment-'));
  const scratch = join(root, 'scratch');
  const storage = join(root, 'library');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: storage });
  const key = 'geographic-environment-trial';
  const earth = createEarthIntake({ executable: blender, scratchRoot: scratch });
  const terrain = createTerrainIntake({ python, blender, scratchRoot: scratch, libraryFiles, loadCamera: store.library.pinnedEarthCamera });
  const server = createStudioServer({ store, accessKey: key, earth, terrain, libraryFiles, environmentScratchRoot: scratch });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  const dem = realRaster ?? join(root, 'shore.tif');
  if (!realRaster) {
    const generate = `
import numpy as n,rasterio as r,sys
cols = n.arange(500)[None,:]
rows = n.arange(400)[:,None]
values = ((cols-220)*0.195 + n.sin(rows/12)*0.55).astype("float32")
with r.open(sys.argv[1],"w",driver="GTiff",width=500,height=400,count=1,dtype="float32",crs="EPSG:4326",transform=r.transform.from_origin(-122.375,47.64,0.0001,0.0001)) as d:
    d.write(values,1)
`;
    await run(python, ['-I', '-B', '-c', generate, dem], { timeout: 15_000 });
  }
  const raster = await readFile(dem);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  function send(path, body) {
    return fetch(origin + path, { method: body ? 'POST' : 'GET', body, redirect: 'manual', headers: { Origin: origin, Cookie: cookie } });
  }
  async function post(path, form) {
    const response = await send(path, form);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key }))).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Coastal trial', creator: 'Studio', media: 'game', description: 'Pinned terrain and weather' });
  const other = store.createProject({ title: 'Other coast', creator: 'Studio', media: 'film', description: 'Independent project' });
  const content = `/studio/projects/${project}/content`;
  const cameraForm = new FormData();
  cameraForm.set('title', 'Coastal tracking');
  cameraForm.set('rights', 'Test camera tracking');
  cameraForm.set('tracking', new Blob([tracking()]), 'coastal-track.json');
  await post(content + '/earth-camera', cameraForm);
  const [camera] = store.library.pinnedEarthCameras(project);
  const demForm = new FormData();
  const fields = { title: 'Coastal survey', cameraVersion: camera.id, west: '-500', south: '-500', span: '1000', samples: '65',
    verticalDatum: 'NAVD88', verticalOffset: '0', credit: realRaster ? 'USGS 3DEP' : 'Authored coastal fixture', rights: 'Public domain' };
  for (const [field, value] of Object.entries(fields)) demForm.set(field, value);
  demForm.set('elevation', new Blob([raster]), realRaster ? 'seattle-3dep.tif' : 'shore.tif');
  await post(content + '/terrain', demForm);
  const [tile] = store.library.pinnedTerrains(project);
  const path = content + '/environment';
  const title = 'Rehearse a coastal storm';
  const profile = structuredClone(environmentDefaults);
  const form = overrides => new URLSearchParams({ ...trialPlacement, ...overrides, title, terrainVersion: tile.id, timeline: JSON.stringify(profile) });
  assert.equal((await send(path.replace(project, other), form())).status, 409);
  store.library.pin(other, tile.asset_id, tile.id);
  assert.equal((await send(path.replace(project, other), form())).status, 409);
  assert.equal((await send(path, form({ launchEast: '479', launchNorth: '0' }))).status, 409);
  const onLand = await send(path, form({ launchEast: '250', launchNorth: '250' }));
  const onLandText = await onLand.text();
  assert.equal(onLand.status, 409, onLandText);
  assert.match(onLandText, /launch point needs at least 0\.7 m/u);
  const kitPath = join(storage, tile.kit_version);
  const originalKit = await readFile(kitPath);
  const modified = Buffer.from(originalKit);
  modified[100] ^= 1;
  await writeFile(kitPath, modified);
  try { assert.equal((await send(path, form())).status, 409); }
  finally { await writeFile(kitPath, originalKit); }
  assert.deepEqual(store.library.environments(project), []);

  let location;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(12_000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content + '/terrain');
    await page.getByRole('link', { name: 'Use terrain in a weather scene' }).click();
    assert.equal(await page.getByLabel('Source terrain tile').inputValue(), tile.id);
    await page.getByLabel('Environment title').fill(title);
    await page.getByLabel('Still-water elevation (m Up)').fill('2');
    assert.match(await page.locator('[data-terrain-extent]').textContent(), /East -500 to 500 m/u);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.getByRole('button', { name: 'Save environment and build kit' }).click();
    await page.getByRole('link', { name: 'Download Godot project' }).waitFor();
    location = new URL(page.url()).searchParams.get('timeline');
    assert.notEqual(await page.getByLabel('Launch east (m)').inputValue(), '');
  } else {
    location = new URL(await post(path, form()), origin).searchParams.get('timeline');
  }
  const [saved] = store.library.environments(project);
  assert.equal(saved.id, location);
  assert.ok(saved.geography.launchDepthMeters >= 0.7);
  assert.ok(saved.geography.minimumLaunchDepthMeters >= 0.7);
  assert.ok(saved.geography.reeds.length > 0);
  assert.equal(saved.geography.terrain.kitSha256, hash(originalKit));
  assert.equal(saved.geography.terrain.sceneVersion, tile.id);
  assert.equal(store.library.version(saved.kit_asset, saved.kit_version).credit, fields.credit);
  assert.equal((await post(path, form())).split('=')[1], saved.id);
  assert.equal((await post(path, form({ launchEast: String(saved.geography.placement.east),
    launchNorth: String(saved.geography.placement.north) }))).split('=')[1], saved.id);

  const download = await send(`/studio/library/assets/${saved.kit_asset}/versions/${saved.kit_version}/download`);
  assert.equal(download.status, 200);
  const kit = await readKit(Buffer.from(await download.arrayBuffer()));
  const source = await readKit(originalKit);
  assert.deepEqual(kit.get('terrain.glb'), source.get('terrain.glb'));
  assert.deepEqual(kit.get('terrain.json'), source.get('terrain.json'));
  const terrainRecord = JSON.parse(kit.get('terrain.json'));
  assert.equal(terrainRecord.camera.sceneVersion, camera.id);
  assert.equal(terrainRecord.source.sha256, hash(raster));
  const manifest = JSON.parse(kit.get('environment-kit.json'));
  assert.equal(manifest.runtimeSha256['terrain.glb'], hash(source.get('terrain.glb')));
  assert.equal(manifest.runtimeSha256['geography.json'], hash(kit.get('geography.json')));
  assert.deepEqual(JSON.parse(kit.get('geography.json')), saved.geography);

  const kitRoot = join(root, 'godot');
  await mkdir(kitRoot);
  for (const [name, bytes] of kit) await writeFile(join(kitRoot, name), bytes);
  const result = await runGodotSmoke({ directory: kitRoot, entry: 'smoke.gd', executable: godot });
  const proof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(result.output)[1]);
  assert.ok(proof.geography.launchGroundUp < 0);
  assert.ok(Math.abs(proof.geography.launchGroundUp + saved.geography.launchDepthMeters) < 0.4);
  assert.equal(proof.geography.reeds, saved.geography.reeds.length);
  assert.ok(Math.abs(proof.buoyHeight - proof.waterHeight) < 0.22);
  const { east, north } = saved.geography.placement;
  const waves = environmentWaves(profile.seed, east, north);
  for (const sample of proof.samples) {
    const predicted = sampleWater(profile, waves, sampleEnvironment(profile, sample[0]), -1.5, 2);
    assert.ok(Math.abs(sample[8] - predicted) < 1e-4, `wave at ${sample[0]} s`);
  }
  const pack = join(root, 'coastal-stage.pck');
  const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
  const { stdout: exportLog, stderr: exportErrors } = await run(godot, ['--headless', '--path', kitRoot,
    '--export-pack', preset, pack], { timeout: 35_000, windowsHide: true });
  assert.doesNotMatch(exportLog + '\n' + exportErrors, /^(?:SCRIPT ERROR|ERROR):/mu);
  const isolated = join(root, 'pack-playback');
  await mkdir(isolated);
  const { stdout: packLog, stderr: packErrors } = await run(godot,
    ['--headless', '--main-pack', pack, '--script', join(kitRoot, 'smoke.gd')],
    { cwd: isolated, timeout: 30_000, windowsHide: true });
  assert.doesNotMatch(packLog + '\n' + packErrors, /^(?:SCRIPT ERROR|ERROR):/mu);
  const packaged = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(packLog)[1]);
  assert.deepEqual(packaged.samples, proof.samples);
  assert.equal(packaged.geography.launchGroundUp, proof.geography.launchGroundUp);
  if (process.env.GAMEBRAIN_TEST_ENVIRONMENT_RENDER === '1') {
    const { stdout, stderr } = await run(godot, ['--main-pack', pack, '--audio-driver', 'Dummy',
      '--resolution', '640x384', '--quit-after', '12'], { cwd: isolated, timeout: 30_000, windowsHide: true });
    assert.match(stdout, /OpenGL API/iu);
    assert.match(stdout, /GameBrain environment stage ready\./u);
    assert.doesNotMatch(stdout + '\n' + stderr, /shader compilation failed|shader error|script error|^ERROR:/imu);
  }
  t.diagnostic(`${realRaster ? 'USGS Seattle' : 'Authored terrain'} · Godot ${result.version} · ${saved.geography.reeds.length} shore reeds · terrain collision ${proof.geography.launchGroundUp.toFixed(3)} m below the local Up origin`);
});
