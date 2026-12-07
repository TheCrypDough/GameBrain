import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import yauzl from 'yauzl';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { planEtopo } from '../src/etopo-elevation.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { terrainCreditsFile } from '../src/terrain-attribution.mjs';
import { createTerrainIntake, terrainSettings } from '../src/terrain-intake.mjs';

const run = promisify(execFile);
const python = process.env.GAMEBRAIN_TEST_TERRAIN_PYTHON;
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const godot = process.env.GAMEBRAIN_TEST_GODOT_MODEL;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const live = process.env.GAMEBRAIN_TEST_ETOPO_LIVE === '1';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fields = { mode: 'etopo', title: 'Monterey Bay', latitude: '36.8', longitude: '-121.865',
  west: '-8000', south: '-4000', span: '8000', samples: '65', tileColumns: '2', tileRows: '1' };
const meridian = { ...fields, title: 'Greenwich offshore relief', latitude: '50.2', longitude: '0',
  west: '-1800', south: '-900', span: '1800', samples: '33' };

test('ETOPO plans exact cell indices in NOAA longitude space and joins the two sides of Greenwich', () => {
  const plan = planEtopo(terrainSettings(fields));
  assert.equal(plan.subsets.length, 1);
  assert.ok(plan.xStart < 0);
  assert.ok(plan.subsets[0].firstColumn > 57_000 && plan.subsets[0].firstColumn < 57_300);
  assert.equal(plan.subsets[0].columns, plan.columns);
  const url = new URL(plan.subsets[0].url);
  assert.equal(url.origin, 'https://oceanwatch.pifsc.noaa.gov');
  assert.match(decodeURIComponent(url.search), /^\?z\[\d+:1:\d+\]\[\d+:1:\d+\]$/u);
  const across = planEtopo(terrainSettings(meridian));
  assert.equal(across.subsets.length, 2);
  assert.equal(across.subsets[0].firstColumn + across.subsets[0].columns, 86400);
  assert.equal(across.subsets[1].firstColumn, 0);
  assert.equal(across.subsets[0].columns + across.subsets[1].columns, across.columns);
  assert.equal(planEtopo(terrainSettings({ ...meridian, longitude: '180' })).subsets.length, 1);
});

async function readKit(bytes) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
  const contents = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      contents.set(entry.fileName, Buffer.concat(chunks));
    }
    return contents;
  } finally { archive.close(); }
}

test('NOAA coastal relief builds a continuous coast, preserves source depths and runs in the Godot pack', {
  skip: (!blender || !python) && 'Set native Blender and Rasterio Python.', timeout: 160_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-etopo-test-'));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const requests = [];
  const responses = new Map();
  let corruptGrid = false;
  async function requestElevation(target, options) {
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    const url = new URL(target);
    requests.push(url.href);
    const [, yStart, yStop, xStart, xStop] = /^\?z\[(\d+):1:(\d+)\]\[(\d+):1:(\d+)\]$/u.exec(decodeURIComponent(url.search)).map(Number);
    if (live && yStart < 32000 && !corruptGrid) {
      const result = await fetch(url, options);
      if (result.ok) responses.set(url.href, hash(Buffer.from(await result.clone().arrayBuffer())));
      return result;
    }
    const lines = ['latitude,longitude,z', 'degrees_north,degrees_east,'];
    for (let y = yStart; y <= yStop; y++) {
      for (let x = xStart; x <= xStop; x++) {
        const latitude = (y + 0.5) / 240 - 90;
        const longitude = (x + 0.5) / 240;
        const signed = longitude > 180 ? longitude - 360 : longitude;
        const height = yStart < 32000 ? -350 + (signed + 121.865) * 6800 : -75 + signed * 600;
        const reportedLongitude = corruptGrid && x === xStart && y === yStart ? longitude + 0.1 : longitude;
        lines.push([latitude, reportedLongitude, height.toFixed(4)].join(','));
      }
    }
    const body = lines.join('\n') + '\n';
    responses.set(url.href, hash(body));
    return new Response(body, { headers: { 'Content-Type': 'text/csv' } });
  }
  const earth = createEarthIntake({ executable: blender, scratchRoot });
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera, requestElevation });
  const key = 'etopo-studio-local-verification';
  const server = createStudioServer({ store, accessKey: key, earth, terrain, libraryFiles, environmentScratchRoot: scratchRoot });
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
  async function kit(build) {
    const response = await send(`/studio/library/assets/${build.kit_asset}/versions/${build.kit_version}/download`);
    assert.equal(response.status, 200);
    return readKit(Buffer.from(await response.arrayBuffer()));
  }
  function form(record) {
    const input = new FormData();
    for (const [name, value] of Object.entries(record)) input.set(name, value);
    return input;
  }

  cookie = (await send('/studio/sign-in', new URLSearchParams({ key }))).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Monterey Bay', media: 'game', creator: 'Studio', description: 'Real coastal terrain' });
  const content = `/studio/projects/${project}/content`;
  const latitude = Number(fields.latitude), longitude = Number(fields.longitude);
  const lat = latitude * Math.PI / 180, lon = longitude * Math.PI / 180;
  const normal = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const cameraFrames = [400, 405].map(altitude => ({
    position: Object.fromEntries(['x', 'y', 'z'].map((axis, i) => [axis, (earthRadius + altitude) * normal[i]])),
    coordinate: { latitude, longitude, altitude }, rotation: { x: 0, y: 0, z: 0 }, fovVertical: 42
  }));
  const tracking = form({ title: 'Monterey camera' });
  tracking.set('tracking', new Blob([JSON.stringify({ width: 1280, height: 720, frameRate: 30, numFrames: 2, cameraFrames })]), 'tracking.json');
  await post(content + '/earth-camera', tracking);
  const [camera] = store.library.pinnedEarthCameras(project);
  const cameraRegion = { ...fields, cameraVersion: camera.id, latitude: '', longitude: '' };
  let result;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content + '/earth-camera');
    await page.getByRole('link', { name: 'Download NOAA coastal relief for this camera' }).click();
    assert.equal(await page.getByLabel('Earth Studio camera').inputValue(), camera.id);
    await page.getByLabel('Terrain title').fill(fields.title);
    await page.getByLabel('West edge (m)').fill(fields.west);
    await page.getByLabel('South edge (m)').fill(fields.south);
    await page.getByLabel('Tile width (m)').fill(fields.span);
    await page.getByLabel('Grid size').selectOption(fields.samples);
    await page.getByLabel('Tile columns').selectOption(fields.tileColumns);
    await page.getByRole('button', { name: 'Download NOAA relief and pin' }).click();
    await page.waitForURL(/#terrain-region/u, { timeout: 75_000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    result = new URL(page.url());
  } else result = await post(content + '/terrain', form(cameraRegion));
  const versionIds = result.searchParams.getAll('region');
  assert.equal(versionIds.length, 2);
  const [west, east] = versionIds.map(id => store.library.pinnedTerrain(project, id));
  assert.equal(west.receipt.camera.sceneVersion, camera.id);
  assert.equal(west.receipt.source.provider, 'noaa-etopo-2022');
  assert.ok(west.receipt.heightmap.elevationMinimumMeters < -180);
  assert.ok(east.receipt.heightmap.elevationMaximumMeters > 0);
  assert.equal(west.receipt.heightmap.minimumMeters, east.receipt.heightmap.minimumMeters);
  assert.equal(west.receipt.heightmap.metersPerCode, east.receipt.heightmap.metersPerCode);
  const [source] = west.receipt.source.subsets.inputs;
  assert.equal(new Set(requests).size, 1);
  assert.equal(source.sha256, responses.get(source.url));
  const westKit = await kit(west);
  const eastKit = await kit(east);
  assert.equal(hash(westKit.get('source.tif')), west.receipt.source.sha256);
  assert.deepEqual(westKit.get('source.tif'), eastKit.get('source.tif'));
  assert.match(westKit.get(terrainCreditsFile).toString(), /NOAA NCEI ETOPO 2022/u);
  if (live) t.diagnostic(`Live Monterey Bay ETOPO CSV ${source.sha256} · mosaic ${west.receipt.source.sha256}`);

  const location = await post(content + '/environment', new URLSearchParams({ title: 'Monterey water', terrainVersion: west.id,
    timeline: JSON.stringify(environmentDefaults), launchEast: '-2000', launchNorth: '0', waterUp: '0', waterSpan: '160',
    ['companion-' + east.id]: 'yes' }));
  const environment = store.library.environment(project, location.searchParams.get('timeline'));
  assert.equal(environment.geography.landscape.neighbors[0].sceneVersion, east.id);
  assert.ok(environment.geography.launchDepthMeters > 100);
  const weather = await kit(environment);
  assert.deepEqual(weather.get('terrain.glb'), westKit.get('terrain.glb'));
  assert.deepEqual(weather.get('terrain-2.glb'), eastKit.get('terrain.glb'));
  assert.deepEqual(weather.get(terrainCreditsFile), westKit.get(terrainCreditsFile));
  if (godot) {
    const engine = join(root, 'engine');
    await mkdir(engine);
    for (const [name, bytes] of weather) await writeFile(join(engine, name), bytes);
    const opts = { timeout: 35_000 };
    await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], opts);
    const pack = join(root, 'monterey.pck');
    const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
    await run(godot, ['--headless', '--path', engine, '--export-pack', preset, pack], opts);
    const { stdout, stderr } = await run(godot, ['--headless', '--main-pack', pack, '--script', join(engine, 'smoke.gd')], opts);
    assert.doesNotMatch(stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
    const proof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(stdout)[1]);
    const { grid, heightmap } = west.receipt;
    const { east, north } = environment.geography.placement;
    const row = (grid.northMeters - north) / grid.metersPerSample;
    const column = (east - grid.westMeters) / grid.metersPerSample;
    assert.ok(Number.isInteger(row) && Number.isInteger(column), 'The launch must sit on a pinned grid vertex.');
    const png = westKit.get('heightmap.png');
    const codes = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    const ground = heightmap.minimumMeters + codes.readUInt16BE(row * (1 + grid.columns * 2) + 1 + column * 2) * heightmap.metersPerCode;
    const glb = westKit.get('terrain.glb');
    const model = await readGlbDocument(glb, glb.length);
    const position = model.accessors[model.meshes[0].primitives[0].attributes.POSITION];
    const view = model.bufferViews[position.bufferView];
    const offset = 28 + glb.readUInt32LE(12) + (view.byteOffset ?? 0) + (position.byteOffset ?? 0);
    let vertex;
    for (let i = 0; i < position.count; i++) {
      const at = offset + i * (view.byteStride ?? 12);
      if (Math.abs(glb.readFloatLE(at) - east) < 0.001 && Math.abs(glb.readFloatLE(at + 8) + north) < 0.001) {
        vertex = glb.readFloatLE(at + 4);
        break;
      }
    }
    assert.ok(Math.abs(vertex - ground) <= heightmap.metersPerCode / 2 + 0.001, `Vertex ${vertex} m, heightmap ${ground} m.`);
    assert.ok(Math.abs(proof.geography.launchGroundUp - vertex) < 0.05, `Collider ${proof.geography.launchGroundUp} m, vertex ${vertex} m.`);
    assert.ok(-proof.geography.launchGroundUp >= environment.geography.launchDepthMeters - 0.05);
    assert.ok(Math.abs(proof.buoyHeight - proof.waterHeight) < 0.22);
    t.diagnostic(`Godot pack · seabed collider ${proof.geography.launchGroundUp.toFixed(3)} m Up · buoy ${(proof.buoyHeight - proof.waterHeight).toFixed(3)} m above the local wave`);
  }

  const before = new Set(await readdir(library));
  corruptGrid = true;
  const rejected = await send(content + '/terrain', form({ ...cameraRegion, title: 'Mismatched NOAA grid' }));
  assert.equal(rejected.status, 422);
  assert.match(await rejected.text(), /does not match the requested extent/u);
  assert.deepEqual(new Set(await readdir(library)), before);
  corruptGrid = false;
  const wrapped = await post(content + '/terrain', form(meridian));
  const [left, right] = wrapped.searchParams.getAll('region').map(id => store.library.pinnedTerrain(project, id));
  assert.equal(left.receipt.source.subsets.inputs.length, 2);
  assert.ok(left.receipt.source.bounds[0] < 0 && left.receipt.source.bounds[2] > 0);
  assert.equal(right.receipt.source.sha256, left.receipt.source.sha256);
  assert.ok(left.receipt.heightmap.elevationMaximumMeters < right.receipt.heightmap.elevationMaximumMeters);
  assert.deepEqual(await readdir(scratchRoot), []);
});
