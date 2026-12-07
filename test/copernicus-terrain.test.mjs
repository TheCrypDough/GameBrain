import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import yauzl from 'yauzl';
import { createCityIntake } from '../src/city-intake.mjs';
import { planCopernicus } from '../src/copernicus-elevation.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake, terrainSettings } from '../src/terrain-intake.mjs';
import { terrainCreditsFile } from '../src/terrain-attribution.mjs';

const run = promisify(execFile);
const python = process.env.GAMEBRAIN_TEST_TERRAIN_PYTHON;
const cityPython = process.env.GAMEBRAIN_TEST_CITY_PYTHON;
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const godot = process.env.GAMEBRAIN_TEST_GODOT_MODEL;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const live = process.env.GAMEBRAIN_TEST_COPERNICUS_LIVE === '1';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fields = { mode: 'copernicus', dataset: 'glo90', title: 'Tyrol', latitude: '47.48', longitude: '12',
  west: '-500', south: '-500', span: '500', samples: '65', tileColumns: '2', tileRows: '2' };
const dateLine = { ...fields, title: 'Antimeridian', latitude: '-16.5', longitude: '180', dataset: 'glo30' };
const detailed = { ...fields, dataset: 'glo30', title: 'Tyrol in GLO-30', longitude: '11.96', tileColumns: '1', tileRows: '1' };

async function readKit(bytes) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
  const contents = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const parts = [];
      for await (const part of stream) parts.push(part);
      contents.set(entry.fileName, Buffer.concat(parts));
    }
    return contents;
  } finally { archive.close(); }
}

function codeAt(bytes) {
  const data = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)));
  const stride = 1 + bytes.readUInt32BE(16) * 2;
  return (row, column) => data.readUInt16BE(row * stride + 1 + column * 2);
}

test('Copernicus plans degree tiles at the dateline and applies the published latitude bands', () => {
  const { bounds, cells } = planCopernicus(terrainSettings(dateLine));
  assert.ok(bounds[0] < 180 && bounds[2] > 180);
  assert.deepEqual(cells.map(({ west, mosaicWest, south, rows, columns }) => [west, mosaicWest, south, rows, columns]),
    [[179, 179, -17, 3600, 3600], [-180, 180, -17, 3600, 3600]]);
  assert.ok(cells[1].url.endsWith('Copernicus_DSM_COG_10_S17_00_W180_00_DEM.tif'));
  const southern = planCopernicus(terrainSettings({ ...fields, latitude: '-55.25', longitude: '-70.25' })).cells[0];
  assert.deepEqual([southern.south, southern.west, southern.rows, southern.columns], [-56, -71, 1200, 800]);
  assert.throws(() => planCopernicus(terrainSettings({ ...fields, latitude: '89.8', longitude: '0', west: '-40000', span: '20000', tileColumns: '4' })),
    /pole|source tiles/u);
});

test('the Copernicus mosaic interpolates across a degree seam when source spacing changes at 50° north', {
  skip: !python && 'Set a Rasterio Python environment.'
}, async t => {
  const scratch = await mkdtemp(join(tmpdir(), 'gamebrain-copernicus-seam-'));
  t.after(() => rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }));
  const plan = planCopernicus(terrainSettings({ ...fields, latitude: '50' }));
  const manifest = join(scratch, 'source.json');
  const output = join(scratch, 'mosaic.tif');
  await writeFile(manifest, JSON.stringify({ ...plan, credit: 'Test fixture', rights: 'Test fixture',
    sources: plan.cells.map(cell => ({ ...cell, path: join(scratch, cell.id + '.tif') })) }));
  const prepare = `import json,numpy as n,rasterio as r,sys
plan=json.load(open(sys.argv[1]))
for tile in plan['sources']:
 width,height=tile['columns'],tile['rows']
 west,south=tile['west'],tile['south']
 dx,dy=1/width,1/height
 extent=r.transform.from_origin(west-dx/2,south+1+dy/2,dx,dy)
 heights=(west+n.arange(width)/width-12)*10000
 with r.open(tile['path'],'w',driver='GTiff',width=width,height=height,count=1,dtype='float32',
  crs='EPSG:4326',transform=extent,compress='deflate',predictor=3) as d:
  d.update_tags(AREA_OR_POINT='Point')
  d.write(n.broadcast_to(heights.astype('float32'),(height,width)),1)
`;
  await run(python, ['-I', '-B', '-c', prepare, manifest], { timeout: 15_000 });
  const compiler = fileURLToPath(new URL('../src/copernicus-mosaic.py', import.meta.url));
  await run(python, ['-I', '-B', compiler, manifest, output], { timeout: 15_000 });
  const measure = `import json,rasterio as r,sys
with r.open(sys.argv[1]) as d:
 values=d.read(1)
 west=12-1/1200
 print(json.dumps([float(values[d.index(west,lat)]) for lat in (50-1/1200,50+1/1200)]))
`;
  const { stdout } = await run(python, ['-I', '-B', '-c', measure, output], { timeout: 10_000 });
  const [south, north] = JSON.parse(stdout);
  assert.ok(Math.abs(south + 10000 / 1200) < 0.01, `South band's slope at the shared longitude was ${south}`);
  assert.ok(Math.abs(north + 10000 / 1200) < 0.01, `North band's slope at the shared longitude was ${north}`);
});

test('Studio mosaics Copernicus terrain, rejects missing data and exports its credit notice', {
  skip: (!python || !blender) && 'Set native Blender and Rasterio Python.', timeout: 240_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-copernicus-test-'));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const stagedCells = [fields, dateLine, detailed].flatMap(input => planCopernicus(terrainSettings(input)).cells);
  const sourceDigests = new Map();
  const requests = [];
  let hideEast = false;
  const requestElevation = async (url, opts) => {
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.credentials, 'omit');
    const tile = stagedCells.find(cell => cell.url === url);
    assert.ok(tile, url);
    requests.push(tile.id);
    if (hideEast && tile.west === 12) return new Response(null, { status: 404 });
    if (live && tile.south === 47) return fetch(url, opts);
    const file = join(root, tile.id + '.tif');
    if (!sourceDigests.has(tile.id)) {
      const generate = `import numpy as n,rasterio as r,sys
width,height,west,south=map(int,sys.argv[2:])
dx,dy=1/width,1/height
transform=r.transform.from_origin(west-dx/2,south+1+dy/2,dx,dy)
z=n.broadcast_to(n.linspace(80 if west in (12,-180) else 65,92 if west in (12,-180) else 80,width,dtype='float32'),(height,width))
with r.open(sys.argv[1],'w',driver='GTiff',crs='EPSG:4326',transform=transform,width=width,height=height,count=1,
 dtype='float32',compress='deflate',predictor=3,profile='GDALGeoTIFF') as d:
 d.update_tags(AREA_OR_POINT='Point')
 d.write(z,1)
`;
      await run(python, ['-I', '-B', '-c', generate, file, tile.columns, tile.rows, tile.west, tile.south].map(String), { timeout: 25_000 });
    }
    const bytes = await readFile(file);
    sourceDigests.set(tile.id, hash(bytes));
    return new Response(bytes, { headers: { 'Content-Type': 'image/tiff' } });
  };
  const earth = createEarthIntake({ executable: blender, scratchRoot });
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera, requestElevation });
  const city = cityPython && createCityIntake({ python: cityPython, blender, scratchRoot, libraryFiles,
    loadTerrain: store.library.pinnedTerrain, loadTerrainKit: store.library.version });
  const key = 'copernicus-studio-verification';
  const server = createStudioServer({ store, accessKey: key, earth, terrain, city, libraryFiles, environmentScratchRoot: scratchRoot });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, body) => fetch(origin + path, { method: body ? 'POST' : 'GET', body, redirect: 'manual', headers: { Origin: origin, Cookie: cookie } });
  async function post(path, body) {
    const response = await send(path, body);
    assert.equal(response.status, 303, await response.text());
    return new URL(response.headers.get('location'), origin);
  }
  async function kit(tile) {
    const response = await send(`/studio/library/assets/${tile.kit_asset}/versions/${tile.kit_version}/download`);
    assert.equal(response.status, 200);
    return readKit(Buffer.from(await response.arrayBuffer()));
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key }))).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Tyrol', media: 'film', creator: 'Studio', description: 'Copernicus qualification' });
  const content = `/studio/projects/${project}/content`;
  const latitude = Number(fields.latitude), longitude = Number(fields.longitude);
  const lat = latitude * Math.PI / 180, lon = longitude * Math.PI / 180;
  const normal = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const cameraFrames = [1150, 1160].map(altitude => ({
    position: Object.fromEntries(['x', 'y', 'z'].map((axis, i) => [axis, (earthRadius + altitude) * normal[i]])),
    coordinate: { latitude, longitude, altitude }, rotation: { x: 0, y: 0, z: 0 }, fovVertical: 42
  }));
  const tracking = new FormData();
  tracking.set('title', 'Tyrol camera');
  tracking.set('tracking', new Blob([JSON.stringify({ width: 1280, height: 720, frameRate: 30, numFrames: 2, cameraFrames })]), 'tracking.json');
  await post(content + '/earth-camera', tracking);
  const [camera] = store.library.pinnedEarthCameras(project);
  function form(fields) {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return body;
  }
  const cameraRegion = { ...fields, cameraVersion: camera.id, latitude: '', longitude: '' };
  let result;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content + '/earth-camera');
    await page.getByRole('link', { name: 'Download Copernicus terrain for this camera' }).click();
    assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), camera.id);
    await page.getByLabel('Terrain title').fill(fields.title);
    await page.getByLabel('Copernicus dataset').selectOption(fields.dataset);
    await page.getByLabel('Tile width (m)').fill(fields.span);
    await page.getByLabel('Grid size').selectOption(fields.samples);
    await page.getByLabel('Tile columns').selectOption(fields.tileColumns);
    await page.getByLabel('Tile rows').selectOption(fields.tileRows);
    await page.getByRole('button', { name: 'Download Copernicus terrain and pin' }).click();
    await page.waitForURL(/#terrain-region/u, { timeout: 125_000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    result = new URL(page.url());
  } else result = await post(content + '/terrain', form(cameraRegion));
  assert.equal(result.searchParams.get('source'), 'copernicus');
  const versions = result.searchParams.getAll('region');
  assert.equal(versions.length, 4);
  const sourceCells = planCopernicus(terrainSettings(fields)).cells;
  assert.deepEqual([...new Set(requests)], sourceCells.map(cell => cell.id));
  const [primary, east, ...north] = versions.map(id => store.library.pinnedTerrain(project, id));
  assert.equal(primary.receipt.camera.sceneVersion, camera.id);
  assert.equal(primary.receipt.source.verticalDatum, 'EGM2008');
  const inputs = primary.receipt.source.geocells.inputs;
  assert.deepEqual(inputs.map(record => record.url), sourceCells.map(cell => cell.url));
  for (const input of inputs) {
    assert.match(input.sha256, /^[a-f0-9]{64}$/u);
    if (!live) assert.equal(input.sha256, sourceDigests.get(input.id));
  }
  const bundle = await kit(primary);
  const mosaic = bundle.get('source.tif');
  assert.equal(hash(mosaic), primary.receipt.source.sha256);
  assert.ok(mosaic.length < Math.min(...inputs.map(input => input.bytes)));
  const notices = bundle.get(terrainCreditsFile);
  assert.match(notices.toString(), /WorldDEM™-90.*all rights reserved/u);
  assert.match(notices.toString(), /do not incur any liability/u);
  const height = codeAt(bundle.get('heightmap.png'));
  const adjacent = codeAt((await kit(east)).get('heightmap.png'));
  for (let row = 0; row < 65; row++) assert.equal(height(row, 64), adjacent(row, 0));
  if (live) t.diagnostic(`Live Alps GLO-90 · ${inputs.map(input => input.id + ' ' + input.sha256).join(', ')} · mosaic ${hash(mosaic)}`);

  let cityVersion;
  if (city) {
    const cityForm = form({ title: 'Tyrol place', terrainVersion: primary.id, credit: 'Test footprint', rights: 'Test fixture',
      floorHeight: '3', fallbackHeight: '9', ...Object.fromEntries([east, ...north].map(tile => ['companion-' + tile.id, 'yes'])) });
    cityForm.set('footprints', new Blob([JSON.stringify({ type: 'FeatureCollection', features: [{
      type: 'Feature', id: 'seam-inn', properties: { height: 11 }, geometry: { type: 'Polygon',
        coordinates: [[[11.9999, 47.4803], [12.0001, 47.4803], [12.0001, 47.4805], [11.9999, 47.4805], [11.9999, 47.4803]]] }
    }] })]), 'tyrol.geojson');
    const saved = await post(content + '/city', cityForm);
    cityVersion = saved.hash.slice(6);
    assert.deepEqual((await kit(store.library.pinnedCity(project, cityVersion))).get(terrainCreditsFile), notices);
  }
  const environment = await post(content + '/environment', new URLSearchParams({ title: 'Tyrol weather', terrainVersion: primary.id,
    timeline: JSON.stringify(environmentDefaults), launchEast: '-250', launchNorth: '-250', waterUp: '900', waterSpan: '64',
    ...(cityVersion && { cityVersion }), ...Object.fromEntries([east, ...north].map(tile => ['companion-' + tile.id, 'yes'])) }));
  const weather = await kit(store.library.environment(project, environment.searchParams.get('timeline')));
  assert.deepEqual(weather.get(terrainCreditsFile), notices);
  if (godot) {
    const engine = join(root, 'godot');
    await mkdir(engine);
    for (const [filename, bytes] of weather) await writeFile(join(engine, filename), bytes);
    const script = join(root, 'check-credits.gd');
    await writeFile(script, `extends SceneTree
func _initialize():
    call_deferred("verify")

func verify():
    var stage = load("res://environment.tscn").instantiate()
    root.add_child(stage)
    await physics_frame
    await physics_frame
    var button = stage.find_child("TerrainCredits", true, false)
    var notice = stage.find_child("TerrainCreditNotice", true, false)
    if button == null or notice == null or not stage.shore_aligned:
        quit(1)
        return
    button.pressed.emit()
    if not notice.visible or not notice.dialog_text.contains("do not incur any liability"):
        quit(2)
        return
    print("COPERNICUS_CREDITS_OK")
    quit()
`);
    await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], { timeout: 35_000 });
    const pack = join(root, 'tyrol.pck');
    const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
    await run(godot, ['--headless', '--path', engine, '--export-pack', preset, pack], { timeout: 35_000 });
    const { stdout, stderr } = await run(godot, ['--headless', '--main-pack', pack, '--script', script], { timeout: 40_000 });
    assert.match(stdout, /COPERNICUS_CREDITS_OK/u);
    assert.doesNotMatch(stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  }

  hideEast = true;
  const before = new Set(await readdir(library));
  const rejected = await send(content + '/terrain', form({ ...cameraRegion, title: 'Source coverage gap' }));
  assert.equal(rejected.status, 422);
  assert.match(await rejected.text(), /missing elevation samples/u);
  assert.deepEqual(new Set(await readdir(library)), before);
  hideEast = false;
  const wrapped = await post(content + '/terrain', form(dateLine));
  const wrapTiles = wrapped.searchParams.getAll('region').map(id => store.library.pinnedTerrain(project, id));
  assert.equal(wrapTiles.length, 4);
  const [left, right] = wrapTiles;
  assert.ok(left.receipt.source.bounds[0] < 180 && left.receipt.source.bounds[2] > 180);
  const leftCodes = codeAt((await kit(left)).get('heightmap.png')), rightCodes = codeAt((await kit(right)).get('heightmap.png'));
  for (let row = 0; row < 65; row++) assert.equal(leftCodes(row, 64), rightCodes(row, 0));

  if (live) {
    const realGlo30 = await post(content + '/terrain', form(detailed));
    const saved = store.library.pinnedTerrain(project, realGlo30.hash.slice('#terrain-'.length));
    const [source] = saved.receipt.source.geocells.inputs;
    assert.match(source.id, /COG_10_N47_00_E011/u);
    assert.ok(source.bytes > 1024 * 1024);
    t.diagnostic(`Live Alps GLO-30 · ${source.bytes} bytes · SHA-256 ${source.sha256}`);
  }
  assert.deepEqual(await readdir(scratchRoot), []);
});
