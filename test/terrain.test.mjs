import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import yauzl from 'yauzl';
import { BufferGeometry, Float32BufferAttribute, Mesh, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { landscape } from '../src/environment/three/landscape.mjs';
import { flightMap } from '../src/terrain-flight-map.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { createEarthIntake } from '../src/google-earth.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake, terrainSettings } from '../src/terrain-intake.mjs';
import { fetchUsgsElevation, usgsElevationRequest } from '../src/usgs-elevation.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const python = process.env.GAMEBRAIN_TEST_TERRAIN_PYTHON;
const nativeDem = process.env.GAMEBRAIN_TEST_TERRAIN_DEM;
const liveUsgs = process.env.GAMEBRAIN_TEST_USGS_LIVE === '1';
const godot = process.env.GAMEBRAIN_TEST_GODOT_MODEL;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const render = process.env.GAMEBRAIN_TEST_ENVIRONMENT_RENDER === '1';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const latitude = 47.62;
const longitude = -122.345;
const radius = 6_371_010;
const template = { title: 'Harbor terrain', latitude: String(latitude), longitude: String(longitude), west: '-1000', south: '-500',
  span: '1000', samples: '65', verticalDatum: 'NAVD88', verticalOffset: '12', credit: 'Elevation project', rights: 'Public domain' };
const usgsFields = { mode: 'usgs', title: 'USGS Harbor terrain', latitude: String(latitude), longitude: String(longitude), west: '-500', south: '-500',
  span: '500', samples: '65', tileColumns: '2', tileRows: '2', verticalOffset: '0' };

test('flight maps preserve geographic aspect, north and fine features between overview vertices', () => {
  const bounds = { westMeters: -1200, eastMeters: -432, northMeters: 528, southMeters: 144 };
  const height = (east, north) => north + (east === -1188.5 ? 300 : 0);
  const { record, bytes } = flightMap(bounds, { height }, []);
  assert.deepEqual([record.width, record.height], [768, 384]);
  const pixels = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)));
  const red = (x, y) => pixels[y * (1 + record.width * 3) + x * 3 + 1];
  assert.ok(red(50, 0) > red(50, 383));
  assert.ok(red(11, 190) > red(50, 190), 'A narrow ridge survives between the distant mesh vertices.');
  assert.deepEqual(flightMap(bounds, { height }, []).bytes, bytes);
  assert.throws(() => flightMap(bounds, { height: () => NaN }, []), /outside the terrain/u);
});

test('flight destinations keep exact decimal boundaries when float32 terrain edges round inward', async t => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    -10.2, 7, -10.2, 10.2, 7, -10.2, -10.2, 7, 10.2, 10.2, 7, 10.2
  ], 3));
  geometry.setIndex([0, 2, 3, 0, 3, 1]);
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async () => ({ scene: new Mesh(geometry) }));
  const geography = { placement: { east: 0, north: 0, up: 0, span: 8 }, elevation: { max: 7 } };
  const grid = { westMeters: -10.2, eastMeters: 10.2, southMeters: -10.2, northMeters: 10.2 };
  const land = await landscape(new Scene(), geography, grid, null, 0);
  assert.equal(land.relief.length, 1);
  assert.equal(land.destination(10.201, 0), null);
  for (const [x, z] of [[10.2, 0], [-10.2, 10.2], [10.2, -10.2]]) {
    const tiles = land.destination(x, z);
    assert.ok(land.stream(new Vector3(), tiles).ready);
    assert.equal(land.height(x, z), -Infinity, 'Ordinary raycasts still use the original collision surface.');
    assert.equal(land.landingHeight(x, z, tiles), 7);
  }
});

test('shore shading follows the ground mesh in a district without repainting buildings or streets', async t => {
  const surface = height => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-12, height, -12, 12, height, -12, 0, height, 12], 3));
    g.setIndex([0, 2, 1]);
    return new Mesh(g);
  };
  const ground = surface(0), roof = surface(3), street = surface(.01);
  const district = new Scene();
  district.add(roof, ground);
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async path => ({ scene: path === './district.glb' ? district : street }));
  const grid = { westMeters: -12, southMeters: -12, eastMeters: 12, northMeters: 12 };
  const city = { streets: { models: [{ tile: 1, model: 'streets.glb' }] }, highestRoof: 3,
    terrainMesh: { vertices: 3, indices: 3, min: [-12, 0, -12], max: [12, 0, 12] } };
  const site = { placement: { east: 0, north: 0, up: 0, span: 24 }, elevation: { max: 0 }, city };
  const land = await landscape(new Scene(), site, grid, null, 0);
  const painted = [];
  land.shadeTerrain(mesh => painted.push(mesh));
  assert.equal(painted.length, 1);
  assert.equal(painted[0], ground);
  assert.equal(land.height(0, 0), 3);
});

function trackingBytes() {
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  const normal = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const position = altitude => Object.fromEntries(['x', 'y', 'z'].map((axis, i) => [axis, (radius + altitude) * normal[i]]));
  return Buffer.from(JSON.stringify({ width: 1280, height: 720, frameRate: 30, numFrames: 2,
    cameraFrames: [180, 190].map(altitude => ({
      position: position(altitude), coordinate: { latitude, longitude, altitude }, rotation: { x: 0, y: 0, z: 0 }, fovVertical: 42
    })), trackPoints: [{ name: 'Terrain origin', position: position(0) },
      { name: 'West quay', position: { x: position(0).x + 500 * Math.sin(lon), y: position(0).y - 500 * Math.cos(lon), z: position(0).z } }] }));
}

async function readKit(bytes) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      files.set(entry.fileName, await readFileFromStream(stream));
    }
    return files;
  } finally { archive.close(); }
}

async function readFileFromStream(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function heightmapValues(png, receipt) {
  const { rows, columns } = receipt.grid;
  const size = png.readUInt32BE(33);
  assert.equal(png.toString('ascii', 37, 41), 'IDAT');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]], [columns, rows, 16, 0]);
  const raw = inflateSync(png.subarray(41, 41 + size));
  const stride = 1 + columns * 2;
  const { minimumMeters, metersPerCode } = receipt.heightmap;
  return (row, column) => {
    assert.equal(raw[row * stride], 0);
    return minimumMeters + raw.readUInt16BE(row * stride + 1 + column * 2) * metersPerCode;
  };
}

function meshPositions(bytes, document, mesh) {
  const position = document.accessors[mesh.primitives[0].attributes.POSITION];
  const view = document.bufferViews[position.bufferView];
  const start = 28 + bytes.readUInt32LE(12) + (view.byteOffset ?? 0) + (position.byteOffset ?? 0);
  return Array.from({ length: position.count }, (_, index) => {
    const offset = start + index * (view.byteStride ?? 12);
    return [bytes.readFloatLE(offset), bytes.readFloatLE(offset + 4), bytes.readFloatLE(offset + 8)];
  });
}

test('terrain settings distinguish the camera anchor from a manual origin and keep valid local extents', () => {
  const parsed = terrainSettings(template);
  assert.deepEqual(parsed.anchor, { latitude, longitude, radius });
  assert.equal(parsed.samples, 65);
  assert.throws(() => terrainSettings({ ...template, cameraVersion: '123' }), /camera origin/u);
  assert.throws(() => terrainSettings({ ...template, west: '49001' }), /tile edges/u);
  assert.throws(() => terrainSettings({ ...template, sourceUrl: 'http://example.test' }), /HTTPS/u);
  assert.throws(() => terrainSettings({ ...template, heightMin: '100', heightMax: '50' }), /must exceed/u);
});

const generatedFields = { mode: 'procedural', title: 'Storm coast', latitude: String(latitude), longitude: String(longitude),
  west: '-1024.125', south: '-511.875', span: '1024', samples: '65', landform: 'coast', seed: '31416',
  scale: '570', elevationBase: '12', relief: '80', rights: 'Project-owned geometry' };

test('procedural terrain settings retain the seed and a shared height range', () => {
  const parsed = terrainSettings(generatedFields);
  assert.deepEqual(parsed.generator, { algorithm: 'gamebrain-terrain-v1', landform: 'coast', seed: 31416,
    scaleMeters: 570, baseElevationMeters: 12, reliefMeters: 80 });
  assert.deepEqual(parsed.heightEncoding, { min: -68, max: 92 });
  assert.deepEqual(terrainSettings({ ...generatedFields, latitude: '', longitude: '' }).anchor,
    { latitude: 0, longitude: 0, radius });
  assert.throws(() => terrainSettings({ ...generatedFields, seed: '1.5' }), /whole number/u);
  assert.throws(() => terrainSettings({ ...generatedFields, landform: 'unknown' }), /landform/u);
});

test('terrain regions validate the full footprint before any tool runs', () => {
  assert.deepEqual(terrainSettings({ ...generatedFields, tileColumns: '4', tileRows: '3' }).region, { columns: 4, rows: 3 });
  assert.deepEqual(terrainSettings({ ...template, tileColumns: '2', tileRows: '1' }).region, { columns: 2, rows: 1 });
  assert.throws(() => terrainSettings({ ...generatedFields, tileColumns: '5' }), /tile columns/u);
  assert.throws(() => terrainSettings({ ...generatedFields, tileRows: '2', south: '48500' }), /tile edges/u);
});

test('USGS terrain settings bind the source credit and datum to the built-in provider', () => {
  const fields = terrainSettings(usgsFields);
  assert.equal(fields.provider, 'usgs-3dep');
  assert.equal(fields.verticalDatum, 'NAVD88');
  assert.equal(fields.credit, 'USGS 3D Elevation Program (3DEP)');
  assert.equal(fields.rights, 'Public domain');
  assert.deepEqual(fields.region, { columns: 2, rows: 2 });
});

test('Copernicus terrain selects a public dataset and credits the derived surface', () => {
  const base = { ...usgsFields, mode: 'copernicus', longitude: '12', latitude: '47.25', dataset: 'glo90' };
  const parsed = terrainSettings(base);
  assert.equal(parsed.provider, 'copernicus-glo90');
  assert.equal(parsed.verticalDatum, 'EGM2008');
  assert.match(parsed.credit, /Copernicus WorldDEM™-90/u);
  assert.match(parsed.rights, /do not incur any liability/u);
  assert.match(terrainSettings({ ...base, dataset: 'glo30' }).credit, /Copernicus WorldDEM-30/u);
  assert.throws(() => terrainSettings({ ...base, dataset: 'private' }), /Copernicus dataset/u);
});

test('ETOPO terrain settings preserve the NOAA datum and relative heights below sea level', () => {
  const parsed = terrainSettings({ ...usgsFields, mode: 'etopo', latitude: '36.80', longitude: '-121.865',
    heightMin: '-1200', heightMax: '200' });
  assert.equal(parsed.provider, 'noaa-etopo-2022');
  assert.equal(parsed.verticalDatum, 'EGM2008');
  assert.equal(parsed.credit, 'NOAA NCEI ETOPO 2022 15 Arc-Second Global Relief Model');
  assert.deepEqual(parsed.heightEncoding, { min: -1200, max: 200 });
});

test('USGS requests use one bounded extent and retry a transient gateway error once', async () => {
  const fields = terrainSettings({ ...usgsFields, west: '-40000', south: '-40000', span: '20000', samples: '513', tileColumns: '4', tileRows: '4' });
  const url = usgsElevationRequest(fields);
  assert.equal(url.origin, 'https://elevation.nationalmap.gov');
  assert.equal(url.searchParams.get('size'), '2048,2048');
  assert.equal(url.searchParams.get('pixelType'), 'F32');
  assert.equal(url.searchParams.get('adjustAspectRatio'), 'false');
  const [west, south, east, north] = url.searchParams.get('bbox').split(',').map(Number);
  assert.ok(west < -122.87 && east > -121.82 && south < 47.26 && north > 47.98);
  let calls = 0;
  await assert.rejects(fetchUsgsElevation({ ...fields, anchor: { latitude: 51.5, longitude: -0.12, radius } }, () => { calls++; }),
    { status: 422 });
  assert.equal(calls, 0);
  const bytes = Buffer.alloc(16, 4);
  const saved = await fetchUsgsElevation(fields, (target, options) => {
    assert.equal(target.href, url.href);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    return ++calls === 1 ? new Response(null, { status: 503 }) : new Response(bytes, { headers: { 'Content-Type': 'image/tiff' } });
  });
  assert.equal(calls, 2);
  assert.deepEqual(saved.bytes, bytes);
  assert.deepEqual(saved.raster, { bounds: [west, south, east, north], size: [2048, 2048] });
  await assert.rejects(fetchUsgsElevation(fields, () => new Response(bytes, {
    headers: { 'Content-Type': 'image/tiff', 'Content-Length': String(21 * 1024 * 1024) }
  })), { status: 502 });
});

test('aligns elevated terrain in the Earth frame and retains one-metre differences in scaled integer data', {
  timeout: 40_000, skip: !python && 'Set the Rasterio Python test interpreter.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-elevated-terrain-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }));
  const rasterPath = join(root, 'scaled.tif');
  const configPath = join(root, 'settings.json');
  const generate = 'import numpy as n,rasterio as r,sys\n' +
    'g=r.transform.from_origin(0.36,0.03,0.002,0.002)\n' +
    'z=n.broadcast_to(1000003000+n.arange(100,dtype="int32"),(50,100))\n' +
    'with r.open(sys.argv[1],"w",driver="GTiff",width=100,height=50,count=1,dtype="int32",crs="EPSG:4326",transform=g) as d:\n' +
    ' d.write(z,1)\n d.offsets=(-1000000000,)\n';
  await run(python, ['-I', '-B', '-c', generate, rasterPath], { timeout: 15_000 });
  await writeFile(configPath, JSON.stringify({ ...terrainSettings({ ...template, latitude: '0', longitude: '0',
    west: '49000', verticalOffset: '0', samples: '33' }), camera: null, sourceName: 'scaled.tif' }));
  const script = fileURLToPath(new URL('../src/terrain-raster.py', import.meta.url));
  await run(python, ['-I', '-B', script, rasterPath, configPath, root], { timeout: 15_000 });
  const manifest = JSON.parse(await readFile(join(root, 'terrain.json'), 'utf8'));
  const height = heightmapValues(await readFile(join(root, 'heightmap.png')), manifest);
  const x = 49_500;
  let h = 3000;
  for (let i = 0; i < 6; i++) {
    const longitude = Math.asin(x / (radius + h)) * 180 / Math.PI;
    h = 3000 + (longitude - 0.36) / 0.002 - 0.5;
  }
  const exact = Math.sqrt((radius + h) ** 2 - x ** 2) - radius;
  assert.ok(Math.abs(height(16, 16) - exact) < 0.002);
  const originalHeight = column => Math.hypot(radius + height(16, column), 49_000 + column * 31.25) - radius;
  assert.ok(originalHeight(30) - originalHeight(2) > 3);

  const edge = 'import math,numpy as n,rasterio as r,sys\n' +
    'east=math.degrees(math.asin(49996/6371010))\n' +
    'g=r.transform.from_origin(east-99.5*0.0002,0.02,0.0002,0.0002)\n' +
    'with r.open(sys.argv[1],"w",driver="GTiff",width=100,height=200,count=1,dtype="float32",crs="EPSG:4326",transform=g) as d:\n' +
    ' d.write(n.full((200,100),1000,dtype="float32"),1)\n';
  await run(python, ['-I', '-B', '-c', edge, rasterPath], { timeout: 15_000 });
  await run(python, ['-I', '-B', script, rasterPath, configPath, root], { timeout: 15_000 });
  const edgeManifest = JSON.parse(await readFile(join(root, 'terrain.json'), 'utf8'));
  const edgeHeight = heightmapValues(await readFile(join(root, 'heightmap.png')), edgeManifest);
  assert.ok(Math.abs(Math.hypot(radius + edgeHeight(16, 32), 50_000) - radius - 1000) < 0.002);
});

test('Studio pins geographic and generated terrain, preserves the Earth Studio camera, and matches neighbouring tiles', {
  timeout: 180_000, skip: (!blender || !python) && 'Set the native Blender and Rasterio Python test interpreters.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-terrain-test-'));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const retainRegion = libraryFiles.retainTerrainRegion;
  let rejectRegionSave = false;
  libraryFiles.retainTerrainRegion = (tiles, save) => retainRegion(tiles, snapshots => {
    if (rejectRegionSave) {
      rejectRegionSave = false;
      snapshots[1].kit.kind = 'invalid';
    }
    return save(snapshots);
  });
  const earth = createEarthIntake({ executable: blender, scratchRoot });
  const usgsQueries = [];
  let usgsResponse;
  let wrongExtent = false;
  async function requestElevation(url, options) {
    usgsQueries.push(url.href);
    if (wrongExtent) return new Response(source, { headers: { 'Content-Type': 'image/tiff' } });
    if (liveUsgs) {
      const response = await fetch(url, options);
      if (response.ok) usgsResponse = Buffer.from(await response.clone().arrayBuffer());
      return response;
    }
    const terrainRaster = join(root, 'provider-fixture.tif');
    const prepare = `import numpy as n,rasterio as r,sys
width,height=map(int,sys.argv[3].split(','))
bounds=list(map(float,sys.argv[2].split(',')))
transform=r.transform.from_bounds(*bounds,width,height)
z=(n.arange(height)[:,None]/8+n.arange(width)[None,:]/5).astype('float32')
with r.open(sys.argv[1],'w',driver='GTiff',width=width,height=height,count=1,dtype='float32',crs='EPSG:4326',transform=transform) as d:
 d.write(z,1)
`;
    await run(python, ['-I', '-B', '-c', prepare, terrainRaster, url.searchParams.get('bbox'), url.searchParams.get('size')], { timeout: 15_000 });
    usgsResponse = await readFile(terrainRaster);
    return new Response(usgsResponse, { headers: { 'Content-Type': 'image/tiff' } });
  }
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera, requestElevation });
  const key = 'terrain-studio-verification-access';
  const webBuilds = createWebBuilds({ sourceDirectory: root, storageDirectory: join(root, 'browser-builds') });
  const server = createStudioServer({ store, accessKey: key, earth, terrain, libraryFiles, webBuilds, environmentScratchRoot: scratchRoot });
  let browser;
  let page;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  const fixtureFile = nativeDem ?? join(root, 'test-dem.tif');
  if (!nativeDem) {
    const generate = 'import numpy as n,rasterio as r,sys\n' +
      'g=r.transform.from_origin(-122.37,47.64,0.00010,0.00010)\n' +
      'z=(n.arange(400)[:,None]/8+n.arange(500)[None,:]/5).astype("float32")\n' +
      'with r.open(sys.argv[1],"w",driver="GTiff",width=500,height=400,count=1,dtype="float32",crs="EPSG:4326",transform=g) as d:d.write(z,1)\n';
    await run(python, ['-I', '-B', '-c', generate, fixtureFile], { timeout: 15_000 });
  }
  const source = await readFile(fixtureFile);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  function send(path, body, { anonymous = false, from = origin } = {}) {
    return fetch(origin + path, { method: body ? 'POST' : 'GET', body, redirect: 'manual',
      headers: { Origin: from, Cookie: anonymous ? '' : cookie } });
  }
  async function post(path, body) {
    const response = await send(path, body);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key }))).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Harbor', media: 'game', creator: 'Studio', description: 'Editable coastal terrain' };
  const project = store.createProject(fields);
  const other = store.createProject({ ...fields, title: 'Another Project' });
  const content = `/studio/projects/${project}/content`;
  const terrainPath = content + '/terrain';
  const cameraForm = new FormData();
  cameraForm.set('title', 'Harbor camera');
  cameraForm.set('tracking', new Blob([trackingBytes()]), 'harbor-tracking.json');
  cameraForm.set('credit', 'Studio camera operator');
  cameraForm.set('rights', 'Internal camera rehearsal');
  await post(content + '/earth-camera', cameraForm);
  const [camera] = store.library.pinnedEarthCameras(project);
  const buildFields = { ...template, latitude: '', longitude: '', cameraVersion: camera.id,
    heightMin: '-50', heightMax: '250', credit: nativeDem ? 'USGS 3DEP' : 'Synthetic elevations' };
  function demForm(overrides = {}, bytes = source) {
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...buildFields, ...overrides })) form.set(key, value);
    form.set('elevation', new Blob([bytes]), 'harbor.tif');
    return form;
  }
  assert.equal((await send(terrainPath, demForm(), { anonymous: true })).status, 401);
  assert.equal((await send(terrainPath, demForm(), { from: 'https://other.example' })).status, 403);
  assert.equal((await send(terrainPath.replace(project, other), demForm())).status, 409);
  store.library.pin(other, camera.asset_id, camera.id);
  assert.equal(store.library.pinnedEarthCameras(other).length, 0);
  store.library.pin(other, camera.source_asset, camera.source_version);
  assert.equal(store.library.pinnedEarthCamera(other, camera.id).source.id, camera.source_version);
  store.library.unpin(other, camera.source_version);
  assert.equal((await send(terrainPath, demForm({}, Buffer.alloc(64)))).status, 400);
  const empty = await send(terrainPath, demForm({ west: '49000' }));
  assert.equal(empty.status, 422, await empty.text());
  assert.equal(store.library.terrains(project).length, 0);

  let first;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content + '/earth-camera');
    await page.getByRole('link', { name: 'Build terrain for this camera' }).click();
    assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), camera.id);
    await page.getByLabel('Terrain title').fill(buildFields.title);
    await page.getByLabel('Elevation GeoTIFF').setInputFiles({ name: 'harbor.tif', mimeType: 'image/tiff', buffer: source });
    await page.getByText('Place terrain under the shot', { exact: true }).click();
    await page.getByLabel('Focus', { exact: true }).selectOption({ label: '2 · West quay' });
    await page.getByRole('button', { name: 'Center on landmark' }).click();
    assert.equal(await page.getByLabel('West edge (m)').inputValue(),buildFields.west);
    assert.equal(await page.getByLabel('South edge (m)').inputValue(),buildFields.south);
    await page.getByLabel('Grid size').selectOption(buildFields.samples);
    await page.getByLabel('Source vertical datum').fill(buildFields.verticalDatum);
    await page.getByLabel('Vertical offset (m)').fill(buildFields.verticalOffset);
    await page.getByLabel('Heightmap minimum (m)').fill(buildFields.heightMin);
    await page.getByLabel('Heightmap maximum (m)').fill(buildFields.heightMax);
    await page.getByLabel('Elevation credit').fill(buildFields.credit);
    await page.getByLabel('Elevation usage rights').fill(buildFields.rights);
    await page.getByRole('button', { name: 'Build terrain and pin' }).click();
    await page.getByRole('link', { name: 'Download terrain kit' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    first = new URL(page.url()).hash;
  } else first = new URL(await post(terrainPath, demForm()), origin).hash;
  const [tile] = store.library.terrains(project);
  assert.equal(first, '#terrain-' + tile.id);
  assert.deepEqual(tile.receipt.anchor, { latitude, longitude, radius });
  assert.equal(tile.receipt.camera.sceneVersion, camera.id);
  assert.equal(tile.receipt.camera.sourceSha256, hash(trackingBytes()));
  assert.equal(tile.receipt.camera.rights, 'Internal camera rehearsal');
  assert.match(store.library.version(tile.asset_id, tile.id).rights, /Elevation: Public domain \| Camera: Internal camera rehearsal/u);
  assert.equal(tile.receipt.source.sha256, hash(source));
  assert.equal(tile.receipt.source.verticalOffsetMeters, 12);
  if (nativeDem) assert.equal(tile.receipt.source.horizontalCrs, 'EPSG:26910');
  assert.equal((await post(terrainPath, demForm())).split('#')[1], 'terrain-' + tile.id);
  assert.equal((await readdir(library)).length, 4);

  async function download(asset, version, anonymous = false) {
    return send(`/studio/library/assets/${asset}/versions/${version}/download`, undefined, { anonymous });
  }
  assert.equal((await download(tile.kit_asset, tile.kit_version, true)).status, 401);
  const kit = await readKit(Buffer.from(await (await download(tile.kit_asset, tile.kit_version)).arrayBuffer()));
  assert.deepEqual([...kit.keys()].sort(), ['heightmap.png', 'source.tif', 'terrain.glb', 'terrain.json']);
  assert.deepEqual(kit.get('source.tif'), source);
  assert.deepEqual(JSON.parse(kit.get('terrain.json')), tile.receipt);
  const height = heightmapValues(kit.get('heightmap.png'), tile.receipt);
  await post(terrainPath, demForm({ west: '0', title: 'East terrain' }));
  const [east] = store.library.terrains(project);
  const eastKit = await readKit(Buffer.from(await (await download(east.kit_asset, east.kit_version)).arrayBuffer()));
  const eastHeight = heightmapValues(eastKit.get('heightmap.png'), east.receipt);
  for (let row = 0; row < 65; row++) assert.equal(height(row, 64), eastHeight(row, 0));

  await t.test('an imported region uses one encoding and rolls back an incomplete region', async () => {
    const regionForm = (overrides = {}) => demForm({ title: 'Harbor survey region', tileColumns: '2', tileRows: '1',
      heightMin: '', heightMax: '', ...overrides });
    const startFiles = new Set(await readdir(library));
    const startTiles = store.library.terrains(project).map(tile => tile.id);
    const uncovered = await send(terrainPath, regionForm({ west: '0', tileColumns: '4' }));
    assert.equal(uncovered.status, 422, await uncovered.text());
    assert.deepEqual(new Set(await readdir(library)), startFiles);
    assert.deepEqual(store.library.terrains(project).map(tile => tile.id), startTiles);

    rejectRegionSave = true;
    const rejected = await send(terrainPath, regionForm());
    assert.equal(rejected.status, 400, await rejected.text());
    assert.deepEqual(new Set(await readdir(library)), startFiles);
    assert.deepEqual(store.library.terrains(project).map(tile => tile.id), startTiles);

    const location = new URL(await post(terrainPath, regionForm()), origin);
    const ids = location.searchParams.getAll('region');
    assert.equal(location.hash, '#terrain-region');
    assert.equal(ids.length, 2);
    const [west, east] = ids.map(id => store.library.pinnedTerrain(project, id));
    assert.equal(west.receipt.heightmap.minimumMeters, east.receipt.heightmap.minimumMeters);
    assert.equal(west.receipt.heightmap.maximumMeters, east.receipt.heightmap.maximumMeters);
    const [westKit, eastKit] = await Promise.all([west, east].map(async tile =>
      readKit(Buffer.from(await (await download(tile.kit_asset, tile.kit_version)).arrayBuffer()))));
    assert.deepEqual(westKit.get('source.tif'), source);
    assert.deepEqual(eastKit.get('source.tif'), source);
    const start = heightmapValues(westKit.get('heightmap.png'), west.receipt);
    const end = heightmapValues(eastKit.get('heightmap.png'), east.receipt);
    for (let row = 0; row < 65; row++) assert.equal(start(row, 64), end(row, 0));
    const retainedFiles = new Set(await readdir(library));
    const repeated = new URL(await post(terrainPath, regionForm()), origin);
    assert.deepEqual(repeated.searchParams.getAll('region'), ids);
    assert.deepEqual(new Set(await readdir(library)), retainedFiles);
  });

  await t.test('an older GeoTIFF sampling edge meets a new region within one encoding step', { skip: !nativeDem }, async () => {
    const settings = { samples: '513', heightMin: '-100', heightMax: '400' };
    const existing = new URL(await post(terrainPath, demForm({ ...settings, title: 'Earlier west', west: '-950' })), origin);
    const [legacy] = store.library.terrains(project);
    assert.equal(existing.hash, '#terrain-' + legacy.id);
    const location = new URL(await post(terrainPath, demForm({ ...settings, title: 'Region east', west: '50', tileRows: '2' })), origin);
    const modern = store.library.pinnedTerrain(project, location.searchParams.get('region'));
    const [legacyKit, modernKit] = await Promise.all([legacy, modern].map(async tile =>
      readKit(Buffer.from(await (await download(tile.kit_asset, tile.kit_version)).arrayBuffer()))));
    const left = heightmapValues(legacyKit.get('heightmap.png'), legacy.receipt);
    const right = heightmapValues(modernKit.get('heightmap.png'), modern.receipt);
    const difference = Math.abs(left(203, 512) - right(203, 0));
    assert.ok(Math.abs(difference - 500 / 65535) < 1e-8, 'The Seattle fixture must straddle one encoded step at the seam.');
    const composed = await post(content + '/environment', new URLSearchParams({ title: 'Legacy and regional Seattle seams',
      terrainVersion: legacy.id, ['companion-' + modern.id]: 'yes', timeline: JSON.stringify(environmentDefaults),
      launchEast: '50', launchNorth: '0', waterSpan: '96', waterUp: '200' }));
    const selected = store.library.environment(project, new URL(composed, origin).searchParams.get('timeline'));
    assert.equal(selected.geography.landscape.neighbors[0].sceneVersion, modern.id);
  });

  const scene = join(root, 'verified.blend');
  await writeFile(scene, Buffer.from(await (await download(tile.asset_id, tile.id)).arrayBuffer()));
  const probe = 'import bpy,json\ns=bpy.context.scene\ns.frame_set(1)\nm=bpy.data.objects["Harbor terrain"].data\n' +
    'print("CHECK "+json.dumps([list(s.camera.location),len(m.vertices),len(m.polygons),list(m.vertices[2112].co)]))';
  const { stdout } = await run(blender, ['--background', scene, '--python-expr', probe], { timeout: 30_000 });
  const [location, vertices, faces, center] = JSON.parse(/^CHECK (.+)$/mu.exec(stdout)[1]);
  assert.ok(Math.hypot(location[0], location[1], location[2] - 180) < 0.001);
  assert.equal(vertices, 4225);
  assert.equal(faces, 4096);
  assert.deepEqual(center.slice(0, 2), [-500, 0]);
  assert.ok(Math.abs(center[2] - height(32, 32)) < 0.01);

  if (godot) {
    const engine = join(root, 'engine');
    await mkdir(engine);
    await writeFile(join(engine, 'terrain.glb'), kit.get('terrain.glb'));
    await writeFile(join(engine, 'project.godot'), 'config_version=5\n[application]\nconfig/name="Terrain verification"\n');
    const script = `extends SceneTree
func _initialize():
    call_deferred("verify")

func verify():
    var stage = load("res://terrain.glb").instantiate()
    root.add_child(stage)
    var terrain = stage if stage is MeshInstance3D else stage.find_children("*", "MeshInstance3D", true, false)[0]
    terrain.create_trimesh_collision()
    await physics_frame
    await physics_frame
    var query = PhysicsRayQueryParameters3D.create(Vector3(-500, 500, 0), Vector3(-500, -500, 0))
    var result = root.world_3d.direct_space_state.intersect_ray(query)
    if result.is_empty():
        push_error("The imported terrain had no ground collision.")
        quit(1)
        return
    print("TERRAIN_RAY ", result.position.y)
    quit()
`;
    await writeFile(join(engine, 'verify.gd'), script);
    await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], { timeout: 45_000 });
    const { stdout: result } = await run(godot, ['--headless', '--path', engine, '--script', 'res://verify.gd'], { timeout: 30_000 });
    const actual = Number(/^TERRAIN_RAY (-?\d+(?:\.\d+)?)$/mu.exec(result)?.[1]);
    assert.ok(Math.abs(actual - height(32, 32)) < 0.05, `Godot collision height mismatch: ${actual}`);
    t.diagnostic(`Godot raycast hit the imported terrain at ${actual.toFixed(3)} m.`);
  }

  await t.test('a seeded landscape keeps its recipes and shared edges in exported Godot weather', async t => {
    const fields = { ...generatedFields, cameraVersion: camera.id, latitude: '', longitude: '' };
    const route = terrainPath + '?source=procedural&camera=' + camera.id;
    function generatorForm(overrides = {}) {
      const form = new FormData();
      for (const [key, value] of Object.entries({ ...fields, ...overrides })) form.set(key, value);
      return form;
    }
    const mixed = generatorForm();
    mixed.set('elevation', new Blob([source]), 'mixed.tif');
    assert.equal((await send(route, mixed)).status, 400);
    if (page) {
      await page.goto(origin + terrainPath + '?camera=' + camera.id);
      await page.getByRole('link', { name: 'Generate terrain' }).click();
      assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), camera.id);
      await page.getByLabel('Terrain title').fill(fields.title);
      await page.getByLabel('West edge (m)').fill(fields.west);
      await page.getByLabel('South edge (m)').fill(fields.south);
      await page.getByLabel('Tile width (m)').fill(fields.span);
      await page.getByLabel('Grid size').selectOption(fields.samples);
      await page.getByLabel('Terrain seed').fill(fields.seed);
      await page.getByLabel('Generated terrain usage rights').fill(fields.rights);
      await page.getByRole('button', { name: 'Generate terrain and pin' }).click();
      await page.getByRole('heading', { name: fields.title, exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } else await post(route, generatorForm());
    const [coast] = store.library.terrains(project);
    const unrelatedProject = terrainPath.replace(project, other) + '?source=procedural&tile=' + coast.id;
    assert.equal((await send(unrelatedProject)).status, 409);
    assert.equal(coast.receipt.source.kind, 'procedural');
    assert.equal(coast.receipt.camera.sceneVersion, camera.id);
    assert.equal(coast.receipt.camera.sourceSha256, hash(trackingBytes()));
    assert.deepEqual(coast.receipt.anchor, { latitude, longitude, radius });
    assert.equal(new URL(await post(route, generatorForm()), origin).hash, '#terrain-' + coast.id);
    const coastKit = await readKit(Buffer.from(await (await download(coast.kit_asset, coast.kit_version)).arrayBuffer()));
    assert.deepEqual([...coastKit.keys()].sort(), ['heightmap.png', 'terrain-recipe.json', 'terrain.glb', 'terrain.json']);
    const recipe = coastKit.get('terrain-recipe.json');
    assert.equal(hash(recipe), coast.receipt.source.sha256);
    assert.deepEqual(JSON.parse(recipe).generator, coast.receipt.source.generator);
    const coastHeight = heightmapValues(coastKit.get('heightmap.png'), coast.receipt);
    assert.ok(coastHeight(0, 32) > 20 && coastHeight(64, 32) < -20, 'The coast must have high ground and submerged terrain.');
    cameraForm.set('title', 'Alternate harbor camera');
    await post(content + '/earth-camera', cameraForm);
    const [alternate] = store.library.pinnedEarthCameras(project);
    assert.notEqual(alternate.id, camera.id);
    const eastTile = { west: '-0.125', title: 'East of coast', cameraVersion: '',
      latitude: String(latitude), longitude: String(longitude) };
    const northTile = { south: '512.125', title: 'North of coast', cameraVersion: alternate.id };
    const neighbors = {};
    for (const [offset, edge] of [[eastTile, 'east'], [northTile, 'north']]) {
      const location = await post(route, generatorForm(offset));
      const reopened = new URL(location, origin);
      const [next] = store.library.terrains(project);
      neighbors[edge] = next;
      assert.equal(reopened.searchParams.get('tile'), next.id);
      assert.equal(next.receipt.camera?.sceneVersion ?? '', offset.cameraVersion);
      if (page) {
        await page.goto(reopened.href);
        assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), offset.cameraVersion);
        assert.equal(await page.getByLabel('Origin latitude').inputValue(), offset.latitude ?? '');
        assert.equal(await page.getByLabel('Origin longitude').inputValue(), offset.longitude ?? '');
        assert.equal(await page.getByLabel('Terrain seed').inputValue(), fields.seed);
        assert.equal(await page.getByLabel('West edge (m)').inputValue(), offset.west ?? fields.west);
      }
      const nextKit = await readKit(Buffer.from(await (await download(next.kit_asset, next.kit_version)).arrayBuffer()));
      const nextHeight = heightmapValues(nextKit.get('heightmap.png'), next.receipt);
      for (let index = 0; index < 65; index++) {
        if (edge === 'east') assert.equal(coastHeight(index, 64), nextHeight(index, 0));
        else assert.equal(coastHeight(0, index), nextHeight(64, index));
      }
    }
    store.library.unpin(project, alternate.source_version);
    if (page) {
      await page.reload();
      assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), alternate.id);
      await page.getByText('Saved camera unavailable').waitFor({ state: 'attached' });
    }
    assert.equal((await send(route, generatorForm(northTile))).status, 409);

    const environmentPath = content + '/environment';
    const landscapeTitle = 'Storm across the generated coast';
    const weatherFields = { title: landscapeTitle, timeline: JSON.stringify(environmentDefaults), terrainVersion: coast.id,
      waterUp: '0', waterSpan: '96', launchEast: '-0.125', launchNorth: '-300' };
    const weatherForm = (extra = {}) => new URLSearchParams({ ...weatherFields, ...extra });
    const gap = await send(environmentPath, weatherForm({ adjacentTerrain1: neighbors.east.id, adjacentTerrain2: neighbors.north.id }));
    assert.equal(gap.status, 409);
    assert.match(await gap.text(), /every cell in the rectangular terrain layout/u);
    assert.equal((await send(environmentPath, weatherForm())).status, 409, 'The water patch crosses the primary tile boundary.');
    await post(route, generatorForm({ ...eastTile, title: 'Mismatched east', seed: '31417' }));
    const [mismatch] = store.library.terrains(project);
    const seam = await send(environmentPath, weatherForm({ adjacentTerrain1: mismatch.id }));
    assert.equal(seam.status, 409);
    assert.match(await seam.text(), /elevations differ along a shared edge/u);
    const cornerRights = 'Internal landscape review only';
    await post(route, generatorForm({ ...eastTile, title: 'Northeast of coast', south: northTile.south, rights: cornerRights }));
    const [corner] = store.library.terrains(project);
    const selected = [neighbors.east, neighbors.north, corner].map(tile => tile.id);
    if (page) {
      await page.goto(origin + environmentPath + '?terrain=' + coast.id);
      await page.getByText('Extend the landscape').click();
      for (const version of selected) await page.locator(`[data-landscape-tile="${version}"]`).check();
      await page.getByLabel('Environment title').fill(landscapeTitle);
      await page.getByLabel('Launch east (m)').fill(weatherFields.launchEast);
      await page.getByLabel('Launch north (m)').fill(weatherFields.launchNorth);
      await page.getByRole('button', { name: 'Save environment and build kit' }).click();
      await page.getByRole('link', { name: 'Download Godot project' }).first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      for (const version of selected) assert.equal(await page.locator(`[data-landscape-tile="${version}"]`).isChecked(), true);
    } else await post(environmentPath, weatherForm({
      adjacentTerrain1: selected[0], adjacentTerrain2: selected[1], adjacentTerrain3: selected[2]
    }));
    const [weather] = store.library.environments(project);
    const savedKit = store.library.version(weather.kit_asset, weather.kit_version);
    assert.ok(savedKit.rights.includes(cornerRights));
    assert.ok(savedKit.rights.includes(fields.rights));
    const weatherKit = await readKit(Buffer.from(await (await download(weather.kit_asset, weather.kit_version)).arrayBuffer()));
    const geography = JSON.parse(weatherKit.get('geography.json'));
    const mapFile = weatherKit.get('flight-map.png');
    assert.equal(hash(mapFile), JSON.parse(weatherKit.get('environment-kit.json')).runtimeSha256[geography.flightMap.file]);
    assert.deepEqual([mapFile.readUInt32BE(16), mapFile.readUInt32BE(20)], [768, 768]);
    assert.deepEqual(geography.flightMap.bounds, geography.landscape.bounds);
    assert.equal(geography.terrain.sceneVersion, coast.id);
    assert.equal(geography.terrain.recipeSha256, hash(recipe));
    assert.deepEqual(weatherKit.get('terrain-recipe.json'), recipe);
    assert.deepEqual(weatherKit.get('terrain.glb'), coastKit.get('terrain.glb'));
    const adjacent = geography.landscape.neighbors;
    assert.equal(geography.landscape.bounds.eastMeters - geography.landscape.bounds.westMeters, 2048);
    assert.equal(geography.landscape.bounds.northMeters - geography.landscape.bounds.southMeters, 2048);
    for (const terrain of adjacent) {
      const savedTile = [neighbors.east, neighbors.north, corner].find(tile => tile.id === terrain.sceneVersion);
      const original = await readKit(Buffer.from(await (await download(savedTile.kit_asset, savedTile.kit_version)).arrayBuffer()));
      assert.deepEqual(weatherKit.get(terrain.model), original.get('terrain.glb'));
      assert.deepEqual(weatherKit.get(terrain.record), original.get('terrain.json'));
      assert.deepEqual(weatherKit.get(terrain.recipe), original.get('terrain-recipe.json'));
      assert.equal(terrain.attribution.credit, savedTile.receipt.source.credit);
    }
    const repeat = await post(environmentPath, weatherForm({
      adjacentTerrain3: selected[0], adjacentTerrain1: selected[1], adjacentTerrain2: selected[2]
    }));
    assert.equal(new URL(repeat, origin).searchParams.get('timeline'), weather.id);
    store.library.unpin(project, corner.kit_version);
    assert.equal((await send(environmentPath, weatherForm({
      adjacentTerrain1: selected[0], adjacentTerrain2: selected[1], adjacentTerrain3: selected[2]
    }))).status, 409);
    assert.equal((await download(weather.kit_asset, weather.kit_version)).status, 200);

    if (godot) {
      const engine = join(root, 'generated-weather');
      const pack = join(root, 'generated-weather.pck');
      const empty = join(root, 'pack-only');
      await Promise.all([mkdir(engine), mkdir(empty)]);
      await Promise.all([...weatherKit].map(([name, bytes]) => writeFile(join(engine, name), bytes)));
      const cross = join(root, 'landscape-probe.gd');
      await writeFile(cross, `extends SceneTree
func _initialize() -> void:
    verify.call_deferred()
func key(code: Key, down: bool) -> void:
    var event := InputEventKey.new()
    event.physical_keycode = code
    event.pressed = down
    Input.parse_input_event(event)
    Input.flush_buffered_events()
func stop(message: String) -> void:
    push_error(message)
    quit(1)
func verify() -> void:
    var stage = load("res://environment.tscn").instantiate()
    root.add_child(stage)
    stage.holding = true
    await physics_frame
    await physics_frame
    var terrain = stage.terrain
    if terrain.terrain_count != 2 or is_finite(terrain.ground_at(0, -900)):
        stop("Distant terrain should start unloaded.")
        return
    var missing := OS.get_cmdline_user_args().has("--missing-companion")
    var map = stage.flight_map
    if not map or map.relief.texture.get_size() != Vector2(768, 768):
        stop("Missing relief image.")
        return
    var initial: Transform3D = stage.view_camera.transform
    key(KEY_M, true)
    key(KEY_M, false)
    stage.holding = false
    await process_frame
    await process_frame
    await physics_frame
    if not map.shade.visible or not stage.float_body.freeze or stage.clock != 0.0:
        stop("The flight map must pause the scene.")
        return
    stage.holding = true
    var touch := InputEventScreenTouch.new()
    touch.pressed = true
    var rect: Rect2 = map.relief.image_rect()
    touch.position = rect.position + rect.size * Vector2(0.75, 0.25)
    map.relief._gui_input(touch)
    if absf(map.east.text.to_float() - 512) > 0.01 or absf(map.north.text.to_float() - 1324.125) > 0.01:
        stop("North-up touch placement failed.")
        return
    if not map.status.text.contains("1420 m") or not map.status.text.ends_with("021°"):
        stop("Flight range and bearing must use launch coordinates.")
        return
    map.north.text = "5000"
    map.travel.pressed.emit()
    if map.status.text.is_empty() or not stage.destination.is_empty():
        stop("Travel outside the bounds was accepted.")
        return
    map.east.text = "1"
    map.north.text = "900"
    map.travel.pressed.emit()
    key(KEY_ESCAPE, true)
    key(KEY_ESCAPE, false)
    await physics_frame
    if map.shade.visible or stage.float_body.freeze or stage.view_camera.transform != initial:
        stop("Cancelled map travel changed the scene.")
        return
    map.launch.pressed.emit()
    map.east.text = "1"
    map.north.text = "900"
    map.north.text_submitted.emit("900")
    for frame in range(90):
        await physics_frame
        await process_frame
        if not map.travel.disabled:
            break
    if missing:
        if not map.shade.visible or not map.status.text.contains("Retry") or stage.view_camera.transform != initial:
            stop("Failed travel lost the current view.")
            return
        map.close_button.pressed.emit()
    else:
        if not stage.flyover or map.shade.visible or not is_finite(terrain.ground_at(1, -900)) or absf(stage.view_camera.position.z + 900.0) > 0.01:
            stop("Flight did not land on the streamed destination.")
            return
        map.back.pressed.emit()
    for frame in range(30):
        await physics_frame
        if not is_finite(terrain.ground_at(1, -900)):
            break
    if stage.view_camera.transform != initial or stage.float_body.freeze or stage.flyover:
        stop("Return did not restore the buoy view.")
        return
    print("FLIGHT_MAP_OK")
    var west: float = terrain.ground_at(-0.02, 0)
    var east: float = terrain.ground_at(0.02, 0)
    if not is_finite(west) or not is_finite(east):
        stop("A tile around the water patch is missing collision.")
        return
    stage.float_body.position.x = -0.25
    stage.float_body.linear_velocity.x = 1.5
    for frame in range(60):
        await physics_frame
    var crossed: float = stage.float_body.position.x
    key(KEY_F, true)
    key(KEY_F, false)
    key(KEY_SHIFT, true)
    key(KEY_W, true)
    var expected := 3 if missing else 4
    var early := false
    for frame in range(195):
        await physics_frame
        if stage.view_camera.position.z < -350.0:
            stage.flight_height = 500.0
        if stage.view_camera.position.z > -600.0 and stage.view_camera.position.y > 250.0 and terrain.terrain_count > 2:
            early = true
        if stage.view_camera.position.z < -900.0 and terrain.terrain_count == expected:
            break
    key(KEY_W, false)
    key(KEY_SHIFT, false)
    await physics_frame
    if not stage.flyover or stage.view_camera.position.z >= -900.0 or not early:
        stop("Flyover failed to prefetch terrain in view at high altitude.")
        return
    if terrain.terrain_count != expected or not is_finite(terrain.ground_at(-1, -900)) or is_finite(terrain.ground_at(1, -900)) == missing:
        stop("Northern terrain collision did not match the available files.")
        return
    if terrain.unavailable_tiles != int(missing):
        stop("The flyover did not distinguish a missing companion from loaded terrain.")
        return
    stage.clock = 15.0
    await physics_frame
    await physics_frame
    if stage.rain_mesh.visible_instance_count == 0 or absf(stage.rain_node.position.z - stage.view_camera.position.z + 25.0) > 0.01:
        stop("Rain did not follow the camera during flight.")
        return
    if not is_finite(terrain.ground_at(-0.02, 0)):
        stop("Flyover unloaded collision needed by the buoy.")
        return
    key(KEY_F, true)
    key(KEY_F, false)
    for frame in range(30):
        await physics_frame
        if terrain.terrain_count == 2 and not is_finite(terrain.ground_at(0, -900)):
            break
    if stage.flyover or terrain.terrain_count != 2 or is_finite(terrain.ground_at(0, -900)):
        stop("Returning to the buoy did not unload the distant terrain.")
        return
    stage.sampler.profile.keyframes[0].visibility = 1400.0
    stage.clock = 0.0
    for frame in range(90):
        await physics_frame
        if terrain.terrain_count == expected:
            break
    if stage.flyover or terrain.terrain_count != expected:
        stop("Clearing fog in the buoy view did not bring the visible distant terrain back.")
        return
    var neighbor: Dictionary = stage.geography.landscape.neighbors[0]
    var imported := ResourceLoader.exists("res://" + str(neighbor.model), "PackedScene")
    print("LANDSCAPE_CHECK " + JSON.stringify([[west, east], crossed, imported, terrain.unavailable_tiles]))
    quit()
`);
      const raw = await run(godot, ['--headless', '--path', engine, '--script', cross], { timeout: 30_000, windowsHide: true });
      assert.match(raw.stdout, /FLIGHT_MAP_OK/u);
      assert.doesNotMatch(raw.stdout + '\n' + raw.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      assert.equal(JSON.parse(/^LANDSCAPE_CHECK (.+)$/mu.exec(raw.stdout)[1])[2], false);
      const missingTile = join(engine, adjacent.find(tile => tile.sceneVersion === corner.id).model);
      const parked = join(root, 'parked-terrain.glb');
      await rename(missingTile, parked);
      try {
        const degraded = await run(godot, ['--headless', '--path', engine, '--script', cross, '--', '--missing-companion'],
          { timeout: 30_000, windowsHide: true });
        assert.doesNotMatch(degraded.stdout + '\n' + degraded.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
        assert.match(degraded.stderr, /Terrain tile unavailable/u);
        assert.match(degraded.stdout, /FLIGHT_MAP_OK/u);
        assert.equal(JSON.parse(/^LANDSCAPE_CHECK (.+)$/mu.exec(degraded.stdout)[1])[3], 1);
      } finally {
        await rename(parked, missingTile);
      }
      await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], { timeout: 45_000 });
      const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
      const exported = await run(godot, ['--headless', '--path', engine, '--export-pack', preset, pack], { timeout: 35_000 });
      assert.doesNotMatch(exported.stdout + '\n' + exported.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      const played = await run(godot, ['--headless', '--main-pack', pack, '--script', join(engine, 'smoke.gd')],
        { cwd: empty, timeout: 30_000, windowsHide: true });
      assert.doesNotMatch(played.stdout + '\n' + played.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      const proof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(played.stdout)[1]);
      assert.equal(proof.geography.terrainColliders, 2, 'Only the two tiles around the water patch should start with collision.');
      assert.equal(proof.geography.recipeSha256, hash(recipe));
      assert.deepEqual(proof.geography.companionReceipts, adjacent.map(tile => tile.recordSha256));
      const crossed = await run(godot, ['--headless', '--main-pack', pack, '--script', cross],
        { cwd: empty, timeout: 30_000, windowsHide: true });
      assert.match(crossed.stdout, /FLIGHT_MAP_OK/u);
      assert.doesNotMatch(crossed.stdout + '\n' + crossed.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      const [ground, buoyEast, imported] = JSON.parse(/^LANDSCAPE_CHECK (.+)$/mu.exec(crossed.stdout)[1]);
      assert.equal(imported, true, 'The pack should stream imported scene resources.');
      assert.ok(Math.abs(ground[0] - ground[1]) < 0.03, 'Collision should agree beside the seam.');
      assert.ok(buoyEast > 0, 'The buoy crossed the seam.');
      t.diagnostic(`Flyover terrain collision 2 → 4 → 2 in source and PCK · submerged seam delta ${Math.abs(ground[0] - ground[1]).toFixed(4)} m · buoy crossed to ${buoyEast.toFixed(2)} m east.`);
    }

    await t.test('assembles and streams a sixteen-tile landscape from pinned sources', async t => {
      const side = Number(fields.span);
      const title = 'Four-kilometre coastal region';
      let regionUrl;
      if (page) {
        await page.goto(origin + route);
        await page.getByLabel('Terrain title').fill(title);
        await page.getByLabel('West edge (m)').fill(fields.west);
        await page.getByLabel('South edge (m)').fill(fields.south);
        await page.getByLabel('Tile width (m)').fill(fields.span);
        await page.getByLabel('Grid size').selectOption(fields.samples);
        await page.getByLabel('Terrain seed').fill(fields.seed);
        await page.getByLabel('Tile columns').selectOption('4');
        await page.getByLabel('Tile rows').selectOption('4');
        await page.getByRole('button', { name: 'Generate terrain and pin' }).click({ timeout: 90_000 });
        await page.getByRole('heading', { name: 'Terrain region pinned' }).waitFor({ timeout: 90_000 });
        regionUrl = new URL(page.url());
        await page.getByRole('link', { name: 'Use region in Weather and water' }).click();
        const primary = page.locator(`[data-landscape-tile="${regionUrl.searchParams.get('region')}"]`);
        // The environment module sets the companion controls before revealing the editor.
        await page.locator('[data-environment-json]:not([open])').waitFor({ state: 'attached' });
        assert.equal(await primary.isDisabled(), true);
        assert.equal(await page.locator('[data-landscape-tile]:checked').count(), 15);
        await page.getByLabel('Environment title').fill(title);
        await page.getByLabel('Launch east (m)').fill(weatherFields.launchEast);
        await page.getByLabel('Launch north (m)').fill(weatherFields.launchNorth);
        await page.getByLabel('Generate wind-reactive woodland').check();
        await page.getByRole('button', { name: 'Save environment and build kit' }).click();
        await page.getByText('16 terrain tiles', { exact: false }).first().waitFor();
        assert.equal(await page.getByLabel('Generate wind-reactive woodland').isChecked(), true);
        assert.equal(await page.locator('[data-landscape-tile]:checked').count(), 15);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      } else {
        regionUrl = new URL(await post(route, generatorForm({ title, tileColumns: '4', tileRows: '4' })), origin);
        const [terrainVersion, ...companions] = regionUrl.searchParams.getAll('region');
        const all = Object.fromEntries(companions.map(id => ['companion-' + id, 'yes']));
        await post(environmentPath, weatherForm({ ...all, terrainVersion, woodland: 'yes', title }));
      }
      const builtIds = regionUrl.searchParams.getAll('region');
      assert.equal(builtIds.length, 16);
      await send(terrainPath.replace(project, other) + regionUrl.search).then(response => assert.equal(response.status, 409));
      const [regional] = store.library.environments(project);
      assert.equal(regional.title, title);
      const region = regional.geography.landscape;
      assert.equal(region.neighbors.length, 15);
      assert.deepEqual([regional.geography.terrain.sceneVersion, ...region.neighbors.map(tile => tile.sceneVersion)].sort(),
        builtIds.toSorted());
      assert.equal(region.bounds.eastMeters - region.bounds.westMeters, side * 4);
      assert.equal(region.bounds.northMeters - region.bounds.southMeters, side * 4);

      const bundle = await readKit(Buffer.from(await (await download(regional.kit_asset, regional.kit_version)).arrayBuffer()));
      const receipt = JSON.parse(bundle.get('environment-kit.json'));
      const overview = bundle.get(region.overview.file);
      const overviewDocument = await readGlbDocument(overview, overview.length);
      assert.equal(receipt.runtimeSha256[region.overview.file], hash(overview));
      assert.equal(region.overview.tiles.length, 16);
      assert.equal(overviewDocument.meshes.length, 16);
      for (const entry of region.overview.tiles) {
        const { mesh } = overviewDocument.nodes.find(node => node.name === entry.node);
        const reduced = meshPositions(overview, overviewDocument, overviewDocument.meshes[mesh]);
        const original = bundle.get(entry.model);
        const detail = await readGlbDocument(original, original.length);
        const full = meshPositions(original, detail, detail.meshes[0]);
        const match = new Set(full.map(point => point.join(',')));
        assert.ok(reduced.length < full.length / 4);
        assert.ok(reduced.every(point => match.has(point.join(','))), 'Every reduced sample comes from the pinned surface.');
        const polygon = overviewDocument.accessors[overviewDocument.meshes[mesh].primitives[0].indices];
        const indexStart = 28 + overview.readUInt32LE(12) + overviewDocument.bufferViews[polygon.bufferView].byteOffset;
        const edges = new Map();
        for (let corner = 0; corner < polygon.count; corner += 3) {
          const [a, b, c] = [0, 1, 2].map(index => overview.readUInt16LE(indexStart + (corner + index) * 2));
          for (const [start, end] of [[a, b], [b, c], [c, a]]) {
            const edge = start < end ? `${start},${end}` : `${end},${start}`;
            edges.set(edge, (edges.get(edge) ?? 0) + 1);
          }
        }
        const counts = [...edges.values()];
        assert.ok(counts.every(count => count === 1 || count === 2));
        assert.equal(counts.filter(count => count === 1).length, 4 * (Number(fields.samples) - 1));
        const [west, , north] = detail.accessors[detail.meshes[0].primitives[0].attributes.POSITION].min;
        const [east, , south] = detail.accessors[detail.meshes[0].primitives[0].attributes.POSITION].max;
        for (const onEdge of [point => point[0] === west, point => point[0] === east, point => point[2] === north, point => point[2] === south]) {
          assert.deepEqual(new Set(reduced.filter(onEdge).map(point => point.join(','))), new Set(full.filter(onEdge).map(point => point.join(','))));
        }
      }
      const environmentBuild = `${environmentPath}/${regional.id}`;
      const unityZip = await send(`${environmentBuild}/unity`);
      assert.equal(unityZip.status, 200);
      const unityFiles = await readKit(Buffer.from(await unityZip.arrayBuffer()));
      assert.deepEqual(unityFiles.get(`Assets/GameBrain/EnvironmentData/${region.overview.file}`), overview);
      assert.deepEqual(JSON.parse(unityFiles.get('Assets/GameBrain/EnvironmentData/scene.json')).overview, region.overview);
      const forest = JSON.parse(bundle.get('foliage.json'));
      assert.equal(receipt.runtimeSha256['foliage.json'], hash(bundle.get('foliage.json')));
      assert.equal(regional.geography.foliage.sha256, receipt.runtimeSha256['foliage.json']);
      assert.equal(forest.groups.length, 16);
      assert.equal(regional.geography.foliage.count, forest.groups.reduce((total, group) => total + group.plants.length, 0));
      assert.ok(regional.geography.foliage.count > 3000, 'Expected a landscape-scale planting.');
      await t.test('Blender opens the same woodland as editable objects', async () => {
        const script = join(root, 'import-foliage.py');
        const source = join(root, 'foliage.json');
        const target = join(root, 'woodland.blend');
        assert.equal(receipt.runtimeSha256['import-foliage.py'], hash(bundle.get('import-foliage.py')));
        await Promise.all([writeFile(script, bundle.get('import-foliage.py')), writeFile(source, bundle.get('foliage.json'))]);
        await run(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', source, target],
          { cwd: root, timeout: 40_000, windowsHide: true });
        const inspect = 'import bpy, json; forest = bpy.data.collections["GameBrain Woodland"]; '
          + 'plants = list(forest.all_objects); first = next(tile.objects[0] for tile in forest.children if tile.objects); '
          + 'print("BLENDER_WOODLAND " + json.dumps([len(forest.children),len(plants),len({p.data for p in plants}),'
          + 'list(first.location),first.scale.x,first.rotation_euler.z]))';
        const { stdout } = await run(blender, ['--background', target, '--python-exit-code', '1', '--python-expr', inspect],
          { cwd: root, timeout: 20_000, windowsHide: true });
        const [tiles, plants, meshes, position, size, yaw] = JSON.parse(/^BLENDER_WOODLAND (.+)$/mu.exec(stdout)[1]);
        const [, x, y, z, height, spin] = forest.groups.find(group => group.plants.length).plants[0];
        assert.deepEqual([tiles, plants, meshes], [16, regional.geography.foliage.count, 3]);
        for (const [actual, expected] of [[position[0], x], [position[1], y], [position[2], z], [size, height], [yaw, spin]]) {
          assert.ok(Math.abs(actual - expected) < 0.0002, `Blender imported ${actual}, expected ${expected}`);
        }
      });
      for (const tile of region.neighbors) assert.equal(receipt.runtimeSha256[tile.model], hash(bundle.get(tile.model)));
      const far = region.neighbors.find(tile => tile.grid.westMeters === region.bounds.westMeters &&
        tile.grid.northMeters === region.bounds.northMeters);
      const farKit = await readKit(Buffer.from(await (await download(far.kitAsset, far.kitVersion)).arrayBuffer()));
      assert.deepEqual(bundle.get(far.model), farKit.get('terrain.glb'));
      if (page) {
        const revision = await post(`${environmentBuild}/browser`, new URLSearchParams({ label: 'Distant terrain review' }));
        const player = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        try {
          await player.context().addCookies(await page.context().cookies(origin));
          const playerErrors = [];
          player.on('pageerror', error => playerErrors.push(error.message));
          await player.goto(origin + revision);
          const report = await player.frameLocator('iframe').locator('body').evaluate(async (_element, modelPath) => {
            const { Scene, Vector3 } = await import('three');
            const { landscape } = await import(new URL('landscape.mjs', location.href).href);
            const geography = await fetch('./geography.json').then(response => response.json());
            const scene = new Scene();
            const land = await landscape(scene, geography, geography.landscape.primaryGrid, null, 0);
            const entry = geography.landscape.overview.tiles.find(tile => tile.model === modelPath);
            const detail = geography.landscape.neighbors.find(tile => tile.model === modelPath);
            const { east, north } = land.origin;
            const { westMeters, eastMeters, southMeters, northMeters } = detail.grid;
            const remote = new Vector3((westMeters + eastMeters) / 2 - east, 0, north - (southMeters + northMeters) / 2);
            const reduced = scene.getObjectByName(entry.node);
            const distantVisible = reduced.visible && !land.resident(remote.x, remote.z) && land.height(remote.x, remote.z) === -Infinity;
            for (let attempt = 0; attempt < 200 && !land.resident(remote.x, remote.z); attempt++) {
              land.stream(remote);
              await new Promise(resolve => setTimeout(resolve, 25));
            }
            const detailTakesOver = !reduced.visible && land.resident(remote.x, remote.z) && Number.isFinite(land.height(remote.x, remote.z));
            land.stream(new Vector3());
            return [distantVisible, detailTakesOver, reduced.visible && !land.resident(remote.x, remote.z)];
          }, far.model);
          assert.deepEqual(report, [true, true, true]);
          const view = player.frameLocator('iframe');
          const map = view.getByRole('dialog', { name: 'Flight map' });
          const position = view.getByLabel('Player position');
          await view.getByLabel('Weather time').fill('12');
          await view.getByRole('button', { name: 'Map', exact: true }).tap();
          await map.waitFor();
          const image = map.getByRole('img');
          const relief = await image.evaluate(canvas => {
            const { width, height } = canvas;
            const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
            const colors = new Set();
            for (let i = 0; i < pixels.length; i += 64) colors.add(pixels[i]);
            return [width, height, colors.size, canvas.closest('dialog').scrollWidth <= canvas.closest('dialog').clientWidth];
          });
          assert.deepEqual(relief.slice(0, 2), [768, 768]);
          assert.ok(relief[2] > 50 && relief[3], 'Shaded relief fits the phone dialog.');
          const rect = await image.boundingBox();
          await image.tap({ position: { x: rect.width / 8, y: rect.height / 8 } });
          const east = map.getByLabel('East (m)');
          const north = map.getByLabel('North (m)');
          assert.ok(Math.abs(Number(await east.inputValue()) + 512) < 32);
          assert.ok(Math.abs(Number(await north.inputValue()) - 3372.125) < 32);
          assert.ok(await map.evaluate(dialog => dialog.scrollHeight <= dialog.clientHeight), 'Map controls fit the phone player.');
          await east.fill('-512');
          await north.fill('3372.125');
          await map.getByText('3411 m from launch · 351°').waitFor();
          const fly = map.getByRole('button', { name: 'Fly here' });
          await player.route('**/' + far.model, route => route.abort(), { times: 1 });
          await Promise.all([
            player.waitForEvent('requestfailed', { predicate: request => request.url().endsWith('/' + far.model), timeout: 8000 }),
            fly.tap()
          ]);
          await map.getByText(/Could not load the destination/u).waitFor();
          await fly.tap();
          await map.waitFor({ state: 'hidden' });
          await position.filter({ hasText: /East -512\.0 m · North 3372\.1 m/u }).waitFor();
          await view.getByLabel('Weather conditions').filter({ hasText: /12\.0 s/u }).waitFor();
          await player.keyboard.press('m');
          await map.waitFor();
          await north.fill('5000');
          await fly.click();
          assert.equal(await north.evaluate(input => input.validity.rangeOverflow), true);
          await north.fill('500');
          await player.keyboard.press('Escape');
          await map.waitFor({ state: 'hidden' });
          await view.getByRole('button', { name: 'Return to buoy' }).click();
          await position.filter({ hasText: /East -?0\.\d m · North -?0\.\d m/u }).waitFor();
          assert.deepEqual(playerErrors, []);
          t.diagnostic('Phone map reached the northwest tile after an interrupted load and returned to the buoy.');
        } finally { await player.close(); }
      }
      if (!godot) return;

      const engine = join(root, 'regional-weather');
      const pack = join(root, 'regional-weather.pck');
      const isolated = join(root, 'regional-pack-only');
      await Promise.all([mkdir(engine), mkdir(isolated)]);
      await Promise.all([...bundle].map(([name, bytes]) => writeFile(join(engine, name), bytes)));
      await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], { timeout: 45_000 });
      const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
      const exported = await run(godot, ['--headless', '--path', engine, '--export-pack', preset, pack], { timeout: 35_000 });
      assert.doesNotMatch(exported.stdout + '\n' + exported.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      const script = join(root, 'regional-flight.gd');
      await writeFile(script, `extends SceneTree
func _initialize() -> void:
    verify.call_deferred()
func key(code: Key, down: bool) -> void:
    var event := InputEventKey.new()
    event.physical_keycode = code
    event.pressed = down
    Input.parse_input_event(event)
    Input.flush_buffered_events()
func resident_crowns(terrain: Node3D) -> int:
    var count := 0
    for canopy in terrain.find_children("Woodland", "Node3D", true, false):
        if canopy.get_parent().is_queued_for_deletion():
            continue
        for batch in canopy.get_children():
            if batch.name.ends_with("crowns"):
                count += batch.multimesh.instance_count
    return count
func verify() -> void:
    var stage = load("res://environment.tscn").instantiate()
    root.add_child(stage)
    stage.holding = true
    var terrain = stage.terrain
    await physics_frame
    await physics_frame
    var initial: int = terrain.terrain_count
    var horizon: Dictionary = {}
    for tile in terrain.tiles:
        if tile.bounds.has_point(Vector2(1.0, -3100.0)):
            horizon = tile
            break
    var distant: bool = not horizon.is_empty() and horizon.has("overview") and horizon.overview.visible \
        and not is_finite(terrain.ground_at(1.0, -3100.0))
    var initial_crowns := resident_crowns(terrain)
    var peak_crowns := initial_crowns
    var peak := initial
    var intermediate := false
    key(KEY_F, true)
    key(KEY_F, false)
    key(KEY_SHIFT, true)
    key(KEY_W, true)
    for frame in range(565):
        await physics_frame
        peak = maxi(peak, terrain.terrain_count)
        peak_crowns = maxi(peak_crowns, resident_crowns(terrain))
        if is_finite(terrain.ground_at(1.0, -900.0)):
            intermediate = true
        if stage.view_camera.position.z < -3100.0 and is_finite(terrain.ground_at(1.0, -3100.0)):
            break
    key(KEY_W, false)
    key(KEY_SHIFT, false)
    var reached: bool = stage.view_camera.position.z < -3100.0 and is_finite(terrain.ground_at(1.0, -3100.0))
    var detail_visible: bool = distant and horizon.has("node") and not horizon.overview.visible
    var retired: bool = not is_finite(terrain.ground_at(1.0, -900.0))
    var shore: bool = is_finite(terrain.ground_at(1.0, 0.0))
    key(KEY_F, true)
    key(KEY_F, false)
    for frame in range(30):
        await physics_frame
        if terrain.terrain_count == initial:
            break
    print("REGION_CHECK " + JSON.stringify([initial, peak, intermediate, reached, retired, shore, terrain.terrain_count,
        initial_crowns, peak_crowns, resident_crowns(terrain), [distant, detail_visible, distant and horizon.overview.visible]]))
    quit()
`);
      const result = await run(godot, ['--headless', '--main-pack', pack, '--script', script],
        { cwd: isolated, timeout: 45_000, windowsHide: true });
      assert.doesNotMatch(result.stdout + '\n' + result.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
      const [initial, peak, intermediate, reached, retired, shore, returned,
        initialCrowns, peakCrowns, finalCrowns, overviewStates] = JSON.parse(/^REGION_CHECK (.+)$/mu.exec(result.stdout)[1]);
      assert.deepEqual(overviewStates, [true, true, true], 'Distant terrain becomes detailed on approach and returns to its overview on departure.');
      assert.deepEqual({ initial, intermediate, reached, retired, shore, returned },
        { initial: 2, intermediate: true, reached: true, retired: true, shore: true, returned: 2 });
      assert.ok(peak > initial && peak < 16, `Expected selective residency, saw ${peak} live terrain colliders.`);
      assert.ok(initialCrowns > 0 && peakCrowns > initialCrowns && peakCrowns < regional.geography.foliage.count);
      assert.equal(finalCrowns, initialCrowns);
      t.diagnostic(`4 × 4 kit · ${regional.geography.foliage.count} plants · ${initialCrowns} → ${peakCrowns} → ${finalCrowns} live crowns.`);

      await t.test('the packed canopy shader bends crowns while leaving trunks rooted', {
        skip: !render && 'Run native Godot with a rendering display to qualify the canopy shader.'
      }, async () => {
        const probe = join(isolated, 'canopy-probe.gd');
        await writeFile(probe, `extends SceneTree

const Woodland = preload("res://foliage.gd")

func _initialize() -> void:
    verify.call_deferred()

func measure(image: Image, top: int, bottom: int) -> float:
    var points := 0
    var sum := 0.0
    for y in range(top, bottom):
        for x in range(image.get_width()):
            if image.get_pixel(x, y).v > 0.14:
                points += 1
                sum += x
    return sum / points if points else -1.0

func verify() -> void:
    var forest := Woodland.new()
    forest.build_species()
    forest.groups["probe"] = [[0, 0, 0, 0, 10, 0]]
    var view := SubViewport.new()
    view.world_3d = World3D.new()
    view.size = Vector2i(212, 212)
    view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
    root.add_child(view)
    var tile := Node3D.new()
    view.add_child(tile)
    forest.mount("probe", tile)
    var atmosphere := WorldEnvironment.new()
    atmosphere.environment = Environment.new()
    atmosphere.environment.background_mode = Environment.BG_COLOR
    atmosphere.environment.background_color = Color.BLACK
    atmosphere.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    atmosphere.environment.ambient_light_color = Color.WHITE
    atmosphere.environment.ambient_light_energy = 0.8
    tile.add_child(atmosphere)
    var camera := Camera3D.new()
    camera.projection = Camera3D.PROJECTION_ORTHOGONAL
    camera.size = 12.0
    tile.add_child(camera)
    camera.position = Vector3(0, 5, 16)
    camera.make_current()
    var weather := {"base_wind": Vector2.ZERO, "wind_drift": Vector2.ZERO, "gust_strength": 0.0}
    forest.update_wind(weather, 0, 0, 42)
    await RenderingServer.frame_post_draw
    var calm := view.get_texture().get_image()
    weather.base_wind = Vector2(36, 0)
    forest.update_wind(weather, 0, 0, 42)
    await RenderingServer.frame_post_draw
    var storm := view.get_texture().get_image()
    print("CANOPY_CHECK " + JSON.stringify([measure(calm, 60, 105), measure(storm, 60, 105),
        measure(calm, 172, 192), measure(storm, 172, 192)]))
    quit()
`);
        const output = await run(godot, ['--main-pack', pack, '--audio-driver', 'Dummy', '--resolution', '212x212',
          '--script', probe], { cwd: isolated, timeout: 30_000, windowsHide: true });
        assert.doesNotMatch(output.stdout + '\n' + output.stderr, /^(?:SCRIPT ERROR|SHADER ERROR|ERROR):/mu);
        const [calmCrown, stormCrown, calmRoot, stormRoot] = JSON.parse(/^CANOPY_CHECK (.+)$/mu.exec(output.stdout)[1]);
        assert.ok(calmCrown > 0 && calmRoot > 0 && stormCrown > 0 && stormRoot > 0);
        assert.ok(stormCrown - calmCrown > 11, `The crown moved ${stormCrown - calmCrown} pixels.`);
        assert.ok(Math.abs(stormRoot - calmRoot) < 1, `The root moved ${stormRoot - calmRoot} pixels.`);
        t.diagnostic(`Packed GPU render · crown moved ${(stormCrown - calmCrown).toFixed(1)} px · root moved ${(stormRoot - calmRoot).toFixed(2)} px.`);
      });
    });
  });
  await t.test('one Earth Studio camera download fills a four-tile USGS region and rejects a mismatched provider raster', async () => {
    const requestForm = overrides => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ ...usgsFields, latitude: '', longitude: '', cameraVersion: camera.id, ...overrides })) {
        form.set(key, value);
      }
      return form;
    };
    const selection = `?source=usgs&camera=${camera.id}`;
    assert.equal((await send(terrainPath + selection, requestForm(), { anonymous: true })).status, 401);
    assert.equal((await send(terrainPath + selection, requestForm(), { from: 'https://other.example' })).status, 403);
    assert.equal((await send(terrainPath.replace(project, other) + selection, requestForm())).status, 409);
    assert.equal((await send(terrainPath + selection, requestForm({ sourceUrl: 'https://elsewhere.example/' }))).status, 400);
    assert.equal((await send(terrainPath + selection, requestForm({ cameraVersion: '', latitude: '51.5', longitude: '-0.12' }))).status, 422);
    assert.equal(usgsQueries.length, 0);
    let completed;
    if (page) {
      await page.goto(origin + content + '/earth-camera');
      await page.locator(`[id="earth-${camera.id}"]`).getByRole('link', { name: 'Download USGS terrain for this camera' }).click();
      assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), camera.id);
      assert.equal(await page.getByLabel('Elevation GeoTIFF').count(), 0);
      await page.getByLabel('Terrain title').fill(usgsFields.title);
      await page.getByLabel('Tile width (m)').fill(usgsFields.span);
      await page.getByLabel('Grid size').selectOption(usgsFields.samples);
      await page.getByLabel('Tile columns').selectOption(usgsFields.tileColumns);
      await page.getByLabel('Tile rows').selectOption(usgsFields.tileRows);
      await page.getByRole('button', { name: 'Download USGS terrain and pin' }).click();
      await page.waitForURL(/#terrain-region/u, { timeout: 60_000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      completed = new URL(page.url());
    } else completed = new URL(await post(terrainPath + selection, requestForm()), origin);
    assert.equal(completed.searchParams.get('source'), 'usgs');
    assert.equal(completed.searchParams.getAll('region').length, 4);
    assert.ok(usgsQueries.length === 1 || (liveUsgs && usgsQueries.length === 2));
    assert.equal(new Set(usgsQueries).size, 1);
    const regional = completed.searchParams.getAll('region').map(id => store.library.pinnedTerrain(project, id));
    const heights = [];
    for (const tile of regional) {
      assert.equal(tile.receipt.camera.sceneVersion, camera.id);
      assert.equal(tile.receipt.source.provider, 'usgs-3dep');
      assert.equal(tile.receipt.source.sha256, hash(usgsResponse));
      assert.equal(tile.receipt.source.url, usgsQueries[0]);
      const kit = await readKit(Buffer.from(await (await download(tile.kit_asset, tile.kit_version)).arrayBuffer()));
      assert.deepEqual(kit.get('source.tif'), usgsResponse);
      heights.push(heightmapValues(kit.get('heightmap.png'), tile.receipt));
    }
    for (let row = 0; row < 65; row++) assert.equal(heights[0](row, 64), heights[1](row, 0));
    for (let col = 0; col < 65; col++) assert.equal(heights[0](0, col), heights[2](64, col));
    const [primary, ...neighbors] = regional;
    const environment = new URL(await post(content + '/environment', new URLSearchParams({ title: 'USGS harbor weather', terrainVersion: primary.id,
      timeline: JSON.stringify(environmentDefaults), launchEast: '-250', launchNorth: '-250', waterUp: '200', waterSpan: '64',
      ...Object.fromEntries(neighbors.map(tile => ['companion-' + tile.id, 'yes'])) })), origin);
    const weather = store.library.environment(project, environment.searchParams.get('timeline'));
    assert.equal(weather.geography.terrain.sceneVersion, primary.id);
    assert.deepEqual(weather.geography.landscape.neighbors.map(tile => tile.sceneVersion).sort(), neighbors.map(tile => tile.id).sort());
    if (liveUsgs) t.diagnostic(`Live USGS · ${usgsResponse.length} bytes · SHA-256 ${hash(usgsResponse)} · four exact terrain pins.`);
    const before = new Set(await readdir(library));
    wrongExtent = true;
    const rejected = await send(terrainPath + selection, requestForm({ title: 'Wrong response extent' }));
    assert.equal(rejected.status, 422);
    assert.match(await rejected.text(), /does not match the requested extent and raster size/u);
    assert.deepEqual(new Set(await readdir(library)), before);
    assert.equal(store.library.terrains(project).some(tile => tile.title.startsWith('Wrong response extent')), false);
  });
  store.library.unpin(project, camera.source_version);
  assert.equal((await send(terrainPath, demForm())).status, 409);
  assert.deepEqual(await readdir(scratchRoot), []);
});
