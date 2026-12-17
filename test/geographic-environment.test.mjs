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
import { createCityIntake } from '../src/city-intake.mjs';
import { buildFoliage, foliageGround } from '../src/environment-foliage.mjs';
import { environmentPlacement } from '../src/environment-geography.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { environmentWaves, loadCoastalWaves, sampleCoastalWaves, sampleEnvironment, sampleWater, sampleWind,
  stormCoverage, stormDefaults } from '../src/environment-sampler.mjs';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { flightBounds, starterGates } from '../src/environment/three/flight-course.mjs';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const python = process.env.GAMEBRAIN_TEST_TERRAIN_PYTHON;
const realRaster = process.env.GAMEBRAIN_TEST_TERRAIN_DEM;
const cityPython = process.env.GAMEBRAIN_TEST_CITY_PYTHON;
const nativeBuildings = process.env.GAMEBRAIN_TEST_CITY_FOOTPRINTS;
const godot = process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const latitude = 47.62;
const longitude = -122.353;
const trialPlacement = { terrainVersion: 'b7468d61-ad87-4dea-9a54-49b09fbd2807', waterUp: '2', waterSpan: '96' };

async function readKit(bytes, nested = false) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      assert.match(entry.fileName, nested ? /^[\w.-]+(?:\/[\w.-]+)*$/u : /^[\w.-]+$/u);
      assert.ok(!entry.fileName.split('/').includes('..'));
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

function courtyardFootprint() {
  const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  return Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: [
    { type: 'Feature', id: 'coastal-courtyard', properties: { height: 24 }, geometry: { type: 'Polygon', coordinates: [
      ring(longitude - 0.0005, latitude - 0.00035, longitude + 0.0005, latitude + 0.00035),
      ring(longitude - 0.00013, latitude - 0.00011, longitude + 0.00013, latitude + 0.00011)
    ] } },
    { type: 'Feature', id: 'raised-block', properties: { num_floors: 4, min_height: 5 }, geometry: { type: 'Polygon', coordinates: [
      ring(longitude + 0.0007, latitude - 0.0002, longitude + 0.00086, latitude + 0.00012)
    ] } }
  ] }));
}

async function playPack(root, kitRoot, label, script = join(kitRoot, 'smoke.gd')) {
  const pack = join(root, label + '.pck');
  const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
  const { stdout: exportLog, stderr: exportErrors } = await run(godot, ['--headless', '--path', kitRoot,
    '--export-pack', preset, pack], { timeout: 35_000, windowsHide: true });
  assert.doesNotMatch(exportLog + '\n' + exportErrors, /^(?:SCRIPT ERROR|ERROR):/mu);
  const isolated = join(root, label + '-playback');
  await mkdir(isolated);
  const { stdout: packLog, stderr: packErrors } = await run(godot,
    ['--headless', '--main-pack', pack, '--script', script],
    { cwd: isolated, timeout: 30_000, windowsHide: true });
  assert.doesNotMatch(packLog + '\n' + packErrors, /^(?:SCRIPT ERROR|ERROR):/mu);
  if (process.env.GAMEBRAIN_TEST_ENVIRONMENT_RENDER === '1') {
    const profile = join(isolated, 'godot-render-profile');
    await mkdir(profile);
    const { stdout, stderr } = await run(godot, ['--main-pack', pack, '--audio-driver', 'Dummy',
      '--resolution', '640x384', '--quit-after', '12'], {
      cwd: isolated, env: { ...process.env, APPDATA: profile, XDG_DATA_HOME: profile }, timeout: 30_000, windowsHide: true
    });
    assert.match(stdout, /OpenGL API/iu);
    assert.match(stdout, /GameBrain environment stage ready\./u);
    assert.doesNotMatch(stdout + '\n' + stderr, /shader compilation failed|shader error|script error|^ERROR:/imu);
  }
  return { pack, isolated, packLog };
}

test('coastal placement validates a selected tile and distinguishes explicit and automatic launch coordinates', () => {
  assert.equal(environmentPlacement({}), null);
  assert.deepEqual(environmentPlacement(trialPlacement), { terrainVersion: trialPlacement.terrainVersion, east: null, north: null, up: 2, span: 96 });
  assert.throws(() => environmentPlacement({ ...trialPlacement, launchEast: '33' }), /Launch north/u);
  assert.throws(() => environmentPlacement({ ...trialPlacement, waterSpan: '600' }), /Water patch width/u);
  assert.throws(() => environmentPlacement({ cityVersion: trialPlacement.terrainVersion }), /pinned geographic terrain/u);
  assert.throws(() => environmentPlacement({ ...trialPlacement, cityVersion: 'other' }), /pinned city district/u);
  assert.equal(environmentPlacement({ ...trialPlacement, launchEast: '-40.67', launchNorth: '53' }).east, -40.67);
});

test('depth-aware waves are an explicit setting tied to pinned terrain', () => {
  assert.equal(environmentPlacement({ ...trialPlacement, coastalWaves: 'yes' }).coastalWaves, true);
  assert.throws(() => environmentPlacement({ regionalWater: 'yes' }), /pinned geographic terrain/u);
  assert.throws(() => environmentPlacement({ ...trialPlacement, regionalWater: 'false' }), /Regional water/u);
  assert.throws(() => environmentPlacement({ coastalWaves: 'yes' }), /pinned geographic terrain/u);
  assert.throws(() => environmentPlacement({ ...trialPlacement, coastalWaves: 'unknown' }), /Coastal waves/u);
});

test('woodland placement is repeatable across tile boundaries and clears water and buildings', () => {
  assert.equal(environmentPlacement({ ...trialPlacement, woodland: 'yes' }).woodland, true);
  assert.throws(() => environmentPlacement({ ...trialPlacement, woodland: 'true' }), /terrain controls/u);
  assert.throws(() => environmentPlacement({ woodland: 'yes' }), /Choose a pinned geographic terrain/u);
  const tile = (west, model) => ({
    tile: { receipt: { grid: { westMeters: west, eastMeters: west + 480, southMeters: -241, northMeters: 239 } },
      samples: { height: (east, north) => north < -50 ? -8 : 15 + east / 20,
        ground: east => east >= 290 && east < 460 ? foliageGround(1, 0, 1, 0, 0.75, 0.01)
          : foliageGround(1, 1, 1, 1, 0.75, 0.01) } }, model
  });
  const west = tile(-311, 'terrain.glb');
  const east = tile(169, 'terrain-2.glb');
  const box = { west: -20, east: 40, south: 0, north: 170 };
  const building = { ...box, footprint: [{ ...box, axes: [] }] };
  const populated = buildFoliage([west, east], 0, 73, [building]);
  const repeated = buildFoliage([west, east], 0, 73, [building]);
  assert.deepEqual(repeated, populated);
  const { groups } = JSON.parse(populated.bytes);
  assert.ok(populated.record.count > 600);
  assert.deepEqual(JSON.parse(buildFoliage([east], 0, 73, [building]).bytes).groups[0], groups[1]);
  assert.notEqual(buildFoliage([west, east], 0, 74, [building]).record.sha256, populated.record.sha256);
  assert.equal(foliageGround(1, 0, 1, 0, 0.75, 0.01).grade, 4 / 3);
  assert.ok(foliageGround(1, 0, 0, 0, 0.75, 0.01).uncertainty > 0.24);
  assert.deepEqual(new Set(groups.flatMap(group => group.plants.map(plant => plant[0]))), new Set([0, 1, 2]));
  const coordinates = new Set();
  for (const [index, group] of groups.entries()) {
    for (const [, x, y, up] of group.plants) {
      assert.ok(index === 0 ? x >= -311 && x < 169 : x >= 169 && x < 649);
      assert.ok(y >= -50 && up > 0);
      assert.ok(x < 290 || x >= 460);
      assert.ok(x < box.west || x > box.east || y < box.south || y > box.north);
      coordinates.add([x, y].join(','));
    }
  }
  assert.equal(coordinates.size, populated.record.count);
});

test('a landscape keeps one primary terrain and a canonical set of distinct companion tiles', () => {
  const east = '92d9eb98-d3c1-4578-ab6a-39c96a72c8dc';
  const north = '2c6d4c7e-725e-41ba-a78d-b8326b8d385b';
  assert.deepEqual(environmentPlacement({ ...trialPlacement, adjacentTerrain1: east, adjacentTerrain3: north }).adjacentTerrain,
    [north, east]);
  assert.throws(() => environmentPlacement({ ...trialPlacement, adjacentTerrain2: trialPlacement.terrainVersion }), /distinct/u);
  assert.throws(() => environmentPlacement({ adjacentTerrain1: east }), /pinned geographic terrain/u);
});

test('a landscape accepts a sixteen-tile selection and rejects overflow and malformed choices', () => {
  const choices = Array.from({ length: 16 }, (_, index) =>
    `92d9eb98-d3c1-4578-ab6a-${String(index + 1).padStart(12, '0')}`);
  const selected = Object.fromEntries(choices.slice(0, 15).reverse().map(id => ['companion-' + id, 'yes']));
  assert.deepEqual(environmentPlacement({ ...trialPlacement, ...selected }).adjacentTerrain, choices.slice(0, 15));
  assert.throws(() => environmentPlacement({ ...trialPlacement, ...selected, ['companion-' + choices[15]]: 'yes' }), /16 terrain tiles/u);
  assert.throws(() => environmentPlacement({ ...trialPlacement, 'companion-unknown': 'yes' }), /pinned companion/u);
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
  const city = cityPython && createCityIntake({ python: cityPython, blender, scratchRoot: scratch, libraryFiles,
    loadTerrain: store.library.pinnedTerrain });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const server = createStudioServer({ store, accessKey: key, earth, terrain, city, libraryFiles, environmentScratchRoot: scratch, webBuilds });
  let browser;
  let page;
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
cols = n.arange(540)[None,:]
rows = n.arange(400)[:,None]
values = ((cols-220)*0.195 + n.sin(rows/12)*0.55).astype("float32")
with r.open(sys.argv[1],"w",driver="GTiff",width=540,height=400,count=1,dtype="float32",crs="EPSG:4326",transform=r.transform.from_origin(-122.375,47.64,0.0001,0.0001)) as d:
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
  const fields = { title: 'Coastal survey', cameraVersion: camera.id, west: '-500', south: '-500', span: '1000', samples: '65',
    verticalDatum: 'NAVD88', verticalOffset: '0', credit: realRaster ? 'USGS 3DEP' : 'Authored coastal fixture', rights: 'Public domain' };
  function demForm(overrides = {}) {
    const body = new FormData();
    for (const [field, value] of Object.entries({ ...fields, ...overrides })) body.set(field, value);
    body.set('elevation', new Blob([raster]), realRaster ? 'seattle-3dep.tif' : 'shore.tif');
    return body;
  }
  await post(content + '/terrain', demForm());
  const [tile] = store.library.pinnedTerrains(project);
  const path = content + '/environment';
  const title = 'Rehearse a coastal storm';
  const profile = structuredClone(environmentDefaults);
  profile.storm = { ...stormDefaults };
  profile.cloth = { material: 'shell', width: 1.2, length: 1.08 };
  async function setCape(page) {
    await page.getByLabel('Wear a rain cape').check();
    await page.getByLabel('Cape fabric').selectOption(profile.cloth.material);
    await page.getByLabel('Cape width (m)').fill(String(profile.cloth.width));
    await page.getByLabel('Cape length (m)').fill(String(profile.cloth.length));
  }
  const form = overrides => new URLSearchParams({ ...trialPlacement, title, terrainVersion: tile.id, timeline: JSON.stringify(profile), ...overrides });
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
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(12_000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content + '/terrain');
    await page.getByRole('link', { name: 'Use terrain in a weather scene' }).click();
    assert.equal(await page.getByLabel('Source terrain tile').inputValue(), tile.id);
    await page.getByLabel('Environment title').fill(title);
    await page.getByLabel('Still-water elevation (m Up)').fill('2');
    await page.getByLabel('Volumetric clouds').check();
    await setCape(page);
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
  const peak = sampleEnvironment(profile, 15);
  const clouds = [profile.storm.base + profile.waterLevel, profile.storm.depth, stormCoverage(profile.storm, peak),
    east - peak.windDriftEast, peak.windDriftNorth - north];
  assert.equal(proof.clouds.length, clouds.length);
  assert.ok(proof.clouds.every((value, index) => Math.abs(value - clouds[index]) < 0.0001));
  const waves = environmentWaves(profile.seed, east, north);
  for (const sample of proof.samples) {
    const predicted = sampleWater(profile, waves, sampleEnvironment(profile, sample[0]), -1.5, 2);
    assert.ok(Math.abs(sample[8] - predicted) < 1e-4, `wave at ${sample[0]} s`);
  }
  assert.equal(proof.localWindSamples.length, 12);
  for (const [time, x, y, windEast, windNorth] of proof.localWindSamples) {
    const wind = sampleWind(profile, sampleEnvironment(profile, time), east + x, north + y);
    assert.ok(Math.hypot(wind.east - windEast, wind.north - windNorth) < 1e-4);
  }
  const { packLog } = await playPack(root, kitRoot, 'coastal-stage');
  const packaged = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(packLog)[1]);
  assert.deepEqual(packaged.samples, proof.samples);
  assert.deepEqual(packaged.localWindSamples, proof.localWindSamples);
  assert.deepEqual(packaged.clouds, proof.clouds);
  assert.equal(proof.cloth.length, 4);
  assert.deepEqual(packaged.cloth, proof.cloth);
  assert.equal(packaged.geography.launchGroundUp, proof.geography.launchGroundUp);
  t.diagnostic(`${realRaster ? 'USGS Seattle' : 'Authored terrain'} · Godot ${result.version} · ${saved.geography.reeds.length} shore reeds · terrain collision ${proof.geography.launchGroundUp.toFixed(3)} m below the local Up origin`);

  await t.test('depth-aware waves follow the verified Seattle shoreline', { skip: !realRaster }, async () => {
    const location = new URL(await post(path, form({ title: 'Depth-aware Seattle storm', coastalWaves: 'yes',
      launchEast: String(east), launchNorth: String(north) })), origin);
    const build = store.library.environment(project, location.searchParams.get('timeline'));
    const downloaded = await send(`/studio/library/assets/${build.kit_asset}/versions/${build.kit_version}/download`);
    assert.equal(downloaded.status, 200);
    const bundle = await readKit(Buffer.from(await downloaded.arrayBuffer()));
    const coast = loadCoastalWaves(bundle.get(build.geography.coastalWaves.file), build.geography.coastalWaves);
    const depths = [];
    for (let row = -48; row <= 48; row += 3) {
      for (let column = -48; column <= 48; column += 3) depths.push(sampleCoastalWaves(coast, column, row)[0]);
    }
    assert.ok(Math.min(...depths) < 0 && Math.max(...depths) > 0.7);
    assert.deepEqual(bundle.get('terrain.glb'), source.get('terrain.glb'));
    const unrealResponse = await send(path + '/' + build.id + '/unreal');
    assert.equal(unrealResponse.status, 200);
    const unreal = await readKit(Buffer.from(await unrealResponse.arrayBuffer()), true);
    const unrealReceipt = JSON.parse(unreal.get('environment-unreal.json'));
    assert.equal(unrealReceipt.files['coastal-waves.bin'], hash(bundle.get('coastal-waves.bin')));
    assert.deepEqual(unreal.get('Content/GameBrainData/coastal-waves.bin'), bundle.get('coastal-waves.bin'));
    const directory = join(root, 'seattle-nearshore');
    await mkdir(directory);
    for (const [name, bytes] of bundle) await writeFile(join(directory, name), bytes);
    const executed = await runGodotSmoke({ directory, entry: 'smoke.gd', executable: godot });
    const output = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(executed.output)[1]);
    for (const sample of output.samples) {
      const expected = sampleWater(profile, waves, sampleEnvironment(profile, sample[0]), -1.5, 2, coast);
      assert.ok(Math.abs(sample[8] - expected) < 0.0005);
    }
    const browserRevision = await send(path + '/' + build.id + '/browser', new URLSearchParams({ label: 'Seattle shore browser rehearsal' }));
    assert.equal(browserRevision.status, 303, await browserRevision.text());
    const screening = browserRevision.headers.get('location');
    const revision = screening.split('/').at(-2);
    const { build: web } = store.revisionWebBuild(project, revision);
    assert.equal(web.provenance.files['coastal-waves.bin'], hash(bundle.get('coastal-waves.bin')));
    if (page) {
      await page.goto(origin + screening);
      const player = page.frameLocator('iframe');
      await player.getByLabel('Weather conditions').filter({ hasText: /Wind/u }).waitFor();
      await player.getByLabel('Weather time').fill('15');
      await player.getByLabel('Weather conditions').filter({ hasText: /15\.0 s · Rain 42/u }).waitFor();
    }
    const unityResponse = await send(path + '/' + build.id + '/unity');
    assert.equal(unityResponse.status, 200);
    const unity = await readKit(Buffer.from(await unityResponse.arrayBuffer()), true);
    const unityData = 'Assets/GameBrain/EnvironmentData/';
    const nativeScene = JSON.parse(unity.get(unityData + 'scene.json'));
    assert.deepEqual(unity.get(unityData + 'coastal-waves.bytes'), bundle.get('coastal-waves.bin'));
    assert.equal(nativeScene.coastalSamples, build.geography.coastalWaves.samples);
    assert.equal(nativeScene.coastalSpan, build.geography.coastalWaves.span);
    assert.equal(nativeScene.regionalColumns, undefined);
    t.diagnostic(`Seattle water patch · depths ${Math.min(...depths).toFixed(2)} to ${Math.max(...depths).toFixed(2)} m at the authored water level`);
  });

  await t.test('the pinned district rides the same weather timeline with isolated terrain and building collision', { skip: !city }, async districtTest => {
    const districtGrid = { west: '-700', south: '-700', span: '1400', heightMin: '-500', heightMax: '1000' };
    await post(content + '/terrain', demForm({ title: 'District survey', ...districtGrid }));
    const [cityTile] = store.library.pinnedTerrains(project);
    await post(content + '/terrain', demForm({ title: 'East of district', ...districtGrid, west: '700' }));
    const [cityNeighbor] = store.library.pinnedTerrains(project);
    const useRealCity = Boolean(realRaster && nativeBuildings);
    const footprints = useRealCity ? await readFile(nativeBuildings) : courtyardFootprint();
    const cityForm = new FormData();
    const buildingCredit = useRealCity ? '© OpenStreetMap contributors, Overture Maps Foundation' : 'Authored district fixture';
    const buildingRights = useRealCity ? 'ODbL 1.0' : 'Public domain';
    const districtTitle = useRealCity ? 'Seattle district' : 'Coastal courtyard';
    for (const [name, value] of Object.entries({ title: districtTitle, terrainVersion: cityTile.id, credit: buildingCredit,
      rights: buildingRights, floorHeight: '3', fallbackHeight: '9', sourceRelease: useRealCity ? '2026-11-18.0' : '' })) cityForm.set(name, value);
    cityForm.set('footprints', new Blob([footprints]), 'coastal-district.geojson');
    await post(content + '/city', cityForm);
    const [district] = store.library.cities(project);
    const count = useRealCity ? 79 : 2;
    assert.equal(district.receipt.summary.placed, count);
    const districtFields = { cityVersion: district.id, terrainVersion: cityTile.id, title: 'Storm over the district', woodland: 'yes', regionalWater: 'yes',
      adjacentTerrain1: cityNeighbor.id };
    const mismatched = await send(path, form({ ...districtFields, terrainVersion: tile.id }));
    assert.equal(mismatched.status, 409);
    assert.match(await mismatched.text(), /original terrain/u);
    store.library.unpin(project, district.kit_version);
    assert.equal((await send(path, form(districtFields))).status, 409);
    store.library.pin(project, district.kit_asset, district.kit_version);
    if (!useRealCity && !realRaster) {
      const blocked = await send(path, form({ ...districtFields, launchEast: '-22', launchNorth: '0' }));
      assert.equal(blocked.status, 409);
      assert.match(await blocked.text(), /structure overlaps/u);
      const courtyard = await post(path, form({ ...districtFields, title: 'Courtyard launch', launchEast: '0', launchNorth: '0' }));
      const courtyardVersion = new URL(courtyard, origin).searchParams.get('timeline');
      assert.equal(store.library.environment(project, courtyardVersion).geography.placement.east, 0);
    }
    let cityLocation;
    if (page) {
      await page.goto(origin + content + '/city');
      await page.getByRole('link', { name: 'Use district in a weather scene' }).click();
      assert.equal(await page.getByLabel('City district', { exact: true }).inputValue(), district.id);
      assert.equal(await page.getByLabel('Source terrain tile').inputValue(), cityTile.id);
      await page.getByLabel('Environment title').fill(districtFields.title);
      await page.getByLabel('Still-water elevation (m Up)').fill('2');
      await page.getByLabel('Volumetric clouds').check();
      await setCape(page);
      await page.getByLabel('Extend water across connected terrain').check();
      await page.getByLabel('Generate wind-reactive woodland').check();
      await page.getByText('Extend the landscape').click();
      await page.locator(`[data-landscape-tile="${cityNeighbor.id}"]`).check();
      await page.getByRole('button', { name: 'Save environment and build kit' }).click();
      await page.getByRole('link', { name: 'Download Godot project' }).first().waitFor();
      cityLocation = new URL(page.url()).searchParams.get('timeline');
    } else {
      cityLocation = new URL(await post(path, form(districtFields)), origin).searchParams.get('timeline');
    }
    const [environment] = store.library.environments(project);
    assert.equal(environment.id, cityLocation);
    assert.equal(environment.geography.city.sceneVersion, district.id);
    assert.equal(environment.geography.city.buildings, count);
    assert.equal(environment.geography.terrain.sceneVersion, cityTile.id);
    assert.equal(environment.geography.landscape.neighbors[0].sceneVersion, cityNeighbor.id);
    assert.equal(environment.geography.attribution.footprints.credit, buildingCredit);
    assert.match(store.library.version(environment.kit_asset, environment.kit_version).rights, new RegExp(buildingRights.replace('.', '\\.')));
    assert.equal((await post(path, form(districtFields))).split('=')[1], environment.id);

    async function bundle(assetId, versionId) {
      const response = await send(`/studio/library/assets/${assetId}/versions/${versionId}/download`);
      assert.equal(response.status, 200);
      return readKit(Buffer.from(await response.arrayBuffer()));
    }
    const combined = await bundle(environment.kit_asset, environment.kit_version);
    const mapUrl = path + '/' + environment.id + '/course-map';
    assert.equal((await fetch(origin + mapUrl, { redirect: 'manual' })).status, 401);
    assert.equal((await send(mapUrl.replace(project, other))).status, 404);
    const routeMap = await send(mapUrl);
    assert.equal(routeMap.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await routeMap.arrayBuffer()), combined.get('flight-map.png'));
    assert.equal(environment.geography.regionalWater.width, 2800);
    assert.equal(environment.geography.regionalWater.length, 1400);
    assert.equal(hash(combined.get('regional-water.bin')), environment.geography.regionalWater.sha256);
    function checkRegionalLayout(stage) {
      const field = environment.geography.regionalWater;
      assert.deepEqual([stage.regionalColumns, stage.regionalRows, stage.regionalSha256],
        [field.columns, field.rows, field.sha256]);
      assert.deepEqual([stage.west, stage.south, stage.right - stage.west, stage.top - stage.south],
        [field.west, field.south, field.width, field.length]);
      assert.equal(stage.waterWidth, environment.geography.placement.span);
    }
    const cityKit = await bundle(district.kit_asset, district.kit_version);
    assert.equal(combined.has('terrain.glb'), false);
    assert.deepEqual(combined.get('district.glb'), cityKit.get('district.glb'));
    assert.deepEqual(combined.get('footprints.geojson'), footprints);
    assert.deepEqual(combined.get('city.json'), cityKit.get('city.json'));
    const manifest = JSON.parse(combined.get('environment-kit.json'));
    assert.equal(manifest.footprintRights, buildingRights);
    assert.equal(manifest.runtimeSha256['district.glb'], hash(cityKit.get('district.glb')));
    const stage = join(root, 'district-godot');
    await mkdir(stage);
    for (const [name, bytes] of combined) await writeFile(join(stage, name), bytes);
    const cityResult = await runGodotSmoke({ directory: stage, entry: 'smoke.gd', executable: godot });
    const cityProof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(cityResult.output)[1]);
    assert.equal(cityProof.geography.terrainColliders, 1);
    assert.deepEqual(cityProof.geography.companionReceipts,
      [environment.geography.landscape.neighbors[0].recordSha256]);
    assert.equal(cityProof.geography.buildingColliders, count);
    assert.equal(cityProof.geography.buoyCollisionMask & 4, 4);
    const districtPack = await playPack(root, stage, 'district-stage');
    const packedProof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(districtPack.packLog)[1]);
    assert.deepEqual(packedProof.geography, cityProof.geography);
    assert.deepEqual(packedProof.clouds, cityProof.clouds);
    assert.equal(cityProof.cloth.length, 4);
    assert.deepEqual(packedProof.cloth, cityProof.cloth);
    assert.equal(packedProof.clouds.length, 5);
    await districtTest.test('the Three.js revision imports the exact district and woodland', async t => {
      const action = path + '/' + environment.id + '/browser';
      const response = await send(action, new URLSearchParams({ label: 'District browser rehearsal',
        flightGame: 'yes', courseTitle: 'District', coursePace: 'easy',
        courseGates: JSON.stringify(starterGates(flightBounds(environment.geography))) }));
      assert.equal(response.status, 303, await response.text());
      const screening = response.headers.get('location');
      const revision = screening.split('/').at(-2);
      const { build } = store.revisionWebBuild(project, revision);
      const models = environment.geography.city.chunks
        ? ['terrain.glb', ...environment.geography.city.chunks.map(chunk => chunk.model)]
        : ['district.glb'];
      const sourceFiles = [...models, ...environment.geography.landscape.neighbors.map(tile => tile.model),
        'terrain.json', 'geography.json', 'foliage.json', 'flight-map.png', 'regional-water.bin'];
      assert.ok(sourceFiles.every(name => combined.has(name)));
      if (useRealCity) assert.ok(environment.geography.foliage.count > 0);
      for (const name of sourceFiles) assert.equal(build.provenance.files[name], hash(combined.get(name)), name);
      if (page) {
        const errors = [];
        const collect = message => { if (message.type() === 'error') errors.push(message.text()); };
        page.on('console', collect);
        await page.goto(origin + screening);
        const game = page.frameLocator('iframe');
        await game.locator('#trial-exit').click();
        await game.getByLabel('Weather conditions').filter({ hasText: /Wind/u }).waitFor();
        await game.getByLabel('Weather time').fill('15');
        await game.getByLabel('Weather conditions').filter({ hasText: /15\.0 s · Rain 42/u }).waitFor();
        await game.getByRole('button', { name: 'Fly over' }).click();
        await game.getByRole('button', { name: 'Return to buoy' }).waitFor();
        await game.getByRole('button', { name: 'Map', exact: true }).click();
        const map = game.getByRole('dialog', { name: 'Flight map' });
        await map.getByText('2800 × 1400 m').waitFor();
        const relief = await map.getByRole('img').boundingBox();
        assert.ok(Math.abs(relief.width - 2 * relief.height) < 1, 'An eastward extension keeps its 2:1 aspect ratio.');
        const { east, north } = environment.geography.placement;
        await map.getByLabel('East (m)').fill(String(1400 - east));
        await map.getByLabel('North (m)').fill(String(-north));
        await map.getByLabel('North (m)').press('Enter');
        await map.waitFor({ state: 'hidden' });
        await game.getByLabel('Player position').filter({ hasText: 'East ' + (1400 - east).toFixed(1) + ' m' }).waitFor();
        await game.locator('#trial-enter').click();
        await game.locator('#trial-go').click();
        await page.keyboard.down('ArrowUp');
        await game.locator('#trial-speed').filter({ hasText: /^[1-9]/u }).waitFor();
        await page.keyboard.up('ArrowUp');
        assert.deepEqual(errors, []);
        page.off('console', collect);
      }
      t.diagnostic(`Three.js revision retained ${sourceFiles.length} exact terrain, district and woodland files.`);
    });
    await districtTest.test('the Unity project preserves the district and converts woodland to the launch frame', async t => {
      const response = await send(path + '/' + environment.id + '/unity');
      assert.equal(response.status, 200);
      const unity = await readKit(Buffer.from(await response.arrayBuffer()), true);
      const folder = 'Assets/GameBrain/EnvironmentData/';
      const receipt = JSON.parse(unity.get('environment-unity.json'));
      assert.equal(receipt.version, '6000.7.1f1');
      assert.match(unity.get('ProjectSettings/ProjectVersion.txt').toString(), /m_EditorVersion: 6000\.7\.1f1/u);
      const prior = await send(path + '/' + environment.id + '/unity?version=6000.7.0f1');
      const first = await readKit(Buffer.from(await prior.arrayBuffer()), true);
      assert.equal(JSON.parse(first.get('environment-unity.json')).version, '6000.7.0f1');
      assert.equal(first.get('ProjectSettings/ProjectVersion.txt').toString().trim(), 'm_EditorVersion: 6000.7.0f1');
      const earlier = await send(path + '/' + environment.id + '/unity?version=6000.6.12f1');
      const previous = await readKit(Buffer.from(await earlier.arrayBuffer()), true);
      const oldReceipt = JSON.parse(previous.get('environment-unity.json'));
      assert.equal(oldReceipt.version, '6000.6.12f1');
      assert.equal(oldReceipt.convertedSha256, receipt.convertedSha256);
      assert.deepEqual(oldReceipt.files, receipt.files);
      assert.match(previous.get('ProjectSettings/ProjectVersion.txt').toString(), /m_EditorVersion: 6000\.6\.12f1/u);
      assert.equal(receipt.kitVersion, environment.kit_version);
      const stageBytes = unity.get(folder + 'scene.json');
      const stage = JSON.parse(stageBytes);
      const sourcePlants = JSON.parse(combined.get('foliage.json'));
      assert.equal(hash(stageBytes), receipt.convertedSha256);
      assert.deepEqual(unity.get(folder + 'environment.json'), combined.get('environment.json'));
      assert.deepEqual(unity.get(folder + 'geography.json'), combined.get('geography.json'));
      assert.deepEqual(unity.get(folder + 'regional-water.bytes'), combined.get('regional-water.bin'));
      checkRegionalLayout(stage);
      assert.equal(stage.storm, true);
      for (const tile of stage.tiles) {
        assert.ok(combined.has(tile.model));
        assert.equal(hash(unity.get(folder + tile.model)), receipt.files[tile.model]);
        assert.deepEqual(unity.get(folder + tile.model), combined.get(tile.model));
      }
      const trees = stage.plants.filter(plant => plant.kind !== 3);
      assert.equal(trees.length, environment.geography.foliage.count);
      const group = sourcePlants.groups.find(group => group.plants.length);
      if (group) {
        const [kind, east, north, up, height, yaw] = group.plants[0];
        assert.deepEqual(trees[0], { kind, tile: stage.tiles.findIndex(tile => tile.model === group.model),
          east: east - stage.east, north: north - stage.north, up: up - stage.up, height, yaw });
      }
      t.diagnostic(`Unity source retained ${stage.tiles.length} exact models and positioned ${trees.length} plants in the launch frame.`);
    });
    await districtTest.test('Unreal retains the exact city and woodland in the same launch frame', async t => {
      const response = await send(path + '/' + environment.id + '/unreal?version=5.9.0&channel=stable');
      assert.equal(response.status, 200);
      const unreal = await readKit(Buffer.from(await response.arrayBuffer()), true);
      const receipt = JSON.parse(unreal.get('environment-unreal.json'));
      assert.equal(receipt.preview, false);
      assert.equal(receipt.channel, 'stable');
      assert.equal(receipt.kitVersion, environment.kit_version);
      const folder = 'Content/GameBrainData/';
      const stageBytes = unreal.get(folder + 'scene.json');
      const stage = JSON.parse(stageBytes);
      assert.equal(hash(stageBytes), receipt.convertedSha256);
      for (const name of ['environment.json', 'geography.json', 'foliage.json', 'regional-water.bin']) {
        assert.deepEqual(unreal.get(folder + name), combined.get(name));
      }
      checkRegionalLayout(stage);
      for (const tile of stage.tiles) {
        const model = unreal.get('Build/GameBrain/Input/' + tile.model);
        assert.equal(hash(model), receipt.files[tile.model]);
        assert.deepEqual(model, combined.get(tile.model));
      }
      assert.deepEqual([stage.north, stage.east, stage.up], ['north', 'east', 'up'].map(key => environment.geography.placement[key]));
      const trees = stage.plants.filter(plant => plant.kind !== 3);
      const plants = JSON.parse(combined.get('foliage.json')).groups.flatMap(group => group.plants.map(point => [group.model, ...point]));
      assert.equal(trees.length, environment.geography.foliage.count);
      for (const [i, [model, kind, east, north, up, height, yaw]] of plants.entries()) {
        assert.deepEqual(trees[i], { kind, tile: stage.tiles.findIndex(tile => tile.model === model),
          east: east - stage.east, north: north - stage.north, up: up - stage.up, height, yaw });
      }
      t.diagnostic(`Unreal source retained ${stage.tiles.length} exact models and positioned ${trees.length} plants in the launch frame.`);
    });
    if (!useRealCity) {
      const probe = join(root, 'verify-courtyard.gd');
      await writeFile(probe, `extends SceneTree
const Stage = preload("res://environment.tscn")

func _initialize() -> void:
	check.call_deferred()

func check() -> void:
	var scene = Stage.instantiate()
	root.add_child(scene)
	scene.holding = true
	await physics_frame
	await physics_frame
	var east: float = scene.geography.placement.east
	var north: float = scene.geography.placement.north
	var terrain_y: float = scene.terrain.ground_at(-22.0 - east, north)
	var roof_y: float = scene.terrain.roof_at(-22.0 - east, north)
	var court_y: float = scene.terrain.roof_at(-east, north)
	if not is_finite(terrain_y) or roof_y < terrain_y + 20.0 or is_finite(court_y):
		printerr("District roof, terrain and courtyard collision did not stay separate.")
		quit(1)
		return
	scene.float_body.contact_monitor = true
	scene.float_body.max_contacts_reported = 8
	scene.float_body.global_position = Vector3(-41.0 - east, scene.water_level + 0.12, north)
	scene.float_body.linear_velocity = Vector3(9.0, 0.0, 0.0)
	var hit_wall := false
	for frame in range(60):
		await physics_frame
		for collider in scene.float_body.get_colliding_bodies():
			if collider.collision_layer & 4:
				hit_wall = true
		if hit_wall:
			break
	if not hit_wall:
		printerr("The buoy passed through the building wall.")
		quit(1)
		return
	print("DISTRICT_COURTYARD_AND_CONTACT_OK")
	quit()
`);
      const probeResult = await run(godot, ['--headless', '--main-pack', districtPack.pack, '--script', probe],
        { cwd: districtPack.isolated, timeout: 30_000, windowsHide: true });
      assert.match(probeResult.stdout, /DISTRICT_COURTYARD_AND_CONTACT_OK/u);
    }
    t.diagnostic(`${useRealCity ? 'Overture Seattle' : 'Authored courtyard'} · ${count} building colliders and the shoreline collider active at launch`);
  });
});
