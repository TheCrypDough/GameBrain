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
import { loadScene, sources } from '../src/scout/scene.mjs';
import { measure, route } from '../src/scout/plan.mjs';
import { createCityIntake, citySettings } from '../src/city-intake.mjs';
import { cityDefaults, cityRecipe, districtPlan, districtStyles } from '../src/city-generator.mjs';
import { streetBoxes, streetClearance, streetModels } from '../src/city-streets.mjs';
import { routePoint, trafficClock } from '../src/environment/three/traffic.mjs';
import { Vector3 } from 'three';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { environmentPage } from '../src/studio-pages.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const python = process.env.GAMEBRAIN_TEST_CITY_PYTHON;
const nativeDem = process.env.GAMEBRAIN_TEST_TERRAIN_DEM;
const nativeBuildings = process.env.GAMEBRAIN_TEST_CITY_FOOTPRINTS;
const godot = process.env.GAMEBRAIN_TEST_GODOT_MODEL;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fields = { title: 'Harbor district', terrainVersion: 'ea1aaf90-0595-404c-80b8-2fdafde6ea02',
  floorHeight: '3', fallbackHeight: '9', credit: 'Studio test footprints', rights: 'Fixture only' };

function fixture() {
  const rectangle = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  const polygon = (id, properties, coordinates) => ({ type: 'Feature', id, properties, geometry: { type: 'Polygon', coordinates } });
  return Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: [
    polygon('courtyard', { height: 24 }, [rectangle(-122.3456, 47.6196, -122.3444, 47.6204),
      rectangle(-122.34515, 47.61985, -122.34485, 47.62015)]),
    polygon('floor-count', { num_floors: 4, min_height: 5 }, [rectangle(-122.347, 47.6205, -122.3467, 47.6208)]),
    { type: 'Feature', id: 'multiple-parts', properties: {}, geometry: { type: 'MultiPolygon',
      coordinates: [[rectangle(-122.343, 47.6205, -122.3428, 47.6207)], [rectangle(-122.343, 47.6209, -122.3428, 47.6211)]] } },
    polygon('far-away', { height: 8 }, [rectangle(-122.39, 47.6, -122.38, 47.61)]),
    polygon('under-city', { is_underground: true }, [rectangle(-122.3456, 47.6196, -122.3444, 47.6204)]),
    polygon('invalid-height', { height: 0 }, [rectangle(-122.347, 47.6205, -122.3467, 47.6208)])
  ] }));
}

async function zipContents(bytes) {
  const archive = await promisify(yauzl.fromBuffer)(bytes, { lazyEntries: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const parts = [];
      for await (const part of stream) parts.push(part);
      files.set(entry.fileName, Buffer.concat(parts));
    }
    return files;
  } finally { archive.close(); }
}

test('district settings enforce explicit terrain, source rights and height rules', () => {
  const parsed = citySettings({ ...fields, sourceRelease: '2026-11-18.0' });
  assert.deepEqual([parsed.floorHeight, parsed.fallbackHeight, parsed.sourceRelease], [3, 9, '2026-11-18.0']);
  assert.throws(() => citySettings({ ...fields, terrainVersion: '' }), /pinned terrain/u);
  assert.throws(() => citySettings({ ...fields, floorHeight: '-1' }), /floor height/u);
  assert.throws(() => citySettings({ ...fields, rights: '' }), /usage rights/u);
  assert.throws(() => citySettings({ ...fields, sourceUrl: 'https://a:b@example.test/' }), /without credentials/u);
});

test('seeded blocks, courtyards and skyline heights respect terrain cells, water, slopes and seams', () => {
  const input = Object.fromEntries(Object.entries(cityDefaults).map(([key,value]) => [key,String(value)]));
  const recipe = cityRecipe(input);
  for (const patch of [{ columns: '21' }, { seed: '4294967296' }, { rows: '0' }, { style: 'unknown' },
    { streets: 'invalid' }, { water: 'NaN' }, { grade: '0' }, { north: '101' }, { east: '-1' }]) {
    assert.throws(() => cityRecipe({ ...input, ...patch }));
  }
  const anchor = { latitude: 47.62, longitude: -122.345, radius: earthRadius };
  const bounds = { westMeters: -1000, southMeters: -1000, eastMeters: 1000, northMeters: 1000 };
  const tile = left => ({ grid: { ...bounds, westMeters: left, eastMeters: left + 1000, columns: 101, rows: 201, metersPerSample: 10 },
    heights: new Float32Array(101 * 201).fill(14) });
  const landscape = { bounds, samples: { height: () => 14 }, surfaces: [tile(-1000),tile(0)] };
  const plan = patch => districtPlan(anchor, landscape, { ...recipe, ...patch });
  const { streets, ...legacy } = input;
  assert.equal(streets, 'paved');
  assert.equal(recipe.version, 2);
  assert.equal(cityRecipe(legacy).version, 1);
  assert.deepEqual(cityRecipe({ ...input, streets: 'none' }), cityRecipe(legacy));
  assert.equal(districtPlan(anchor, landscape, cityRecipe(legacy)).streets, null);
  for (const style of Object.keys(districtStyles)) {
    const a = plan({ style });
    assert.deepEqual(a.bytes, plan({ style, streets: 'none' }).bytes);
    assert.equal(a.streets.nodes.length, 49);
    assert.equal(a.streets.links.length, 84);
    assert.equal(a.streets.width, style === 'village' ? 5 : 8);
    for (const box of streetBoxes(a.streets)) {
      for (const { rings: [[[x,y], , [right,top]]] } of a.lots) {
        assert.ok(right <= box.x || x >= box.right || top <= box.y || y >= box.top);
      }
    }
    assert.deepEqual(a.bytes, plan({ style }).bytes);
    assert.notDeepEqual(a.bytes, plan({ style, seed: 43 }).bytes);
    const { features } = JSON.parse(a.bytes);
    assert.equal(features.length, a.summary.buildings);
    assert.equal(new Set(features.map(f => f.id)).size, features.length);
    if (style === 'blocks') assert.ok(features.some(f => f.geometry.coordinates.length === 2));
    if (style === 'skyline') assert.equal(a.summary.tallestFloors, 60);
    for (const f of features) {
      const [ring] = f.geometry.coordinates;
      assert.deepEqual(ring[0], ring.at(-1));
      assert.ok(ring.every(([lon,lat]) => Math.abs(lon-anchor.longitude) < .01 && Math.abs(lat-anchor.latitude) < .01));
    }
  }
  assert.ok(plan({ columns: 20, rows: 20 }).lots.length <= 4000);
  assert.equal(plan({ east: 0, north: 0 }).area.west, -1000);
  assert.equal(plan({ east: 100, north: 100 }).area.south, 400);
  const single = { columns: 1, rows: 1 };
  assert.equal(plan(single).lots.length, 1);
  landscape.surfaces[1].heights[101 * 95] = 0;
  assert.equal(plan(single).streets.blocked.water, 1, 'Water at the seam removes the entire north link');
  assert.equal(plan(single).streets.links.length, 3);
  assert.equal(streetClearance(plan(single).streets)(0, 46, 0), false);
  landscape.surfaces[1].heights.fill(14);
  landscape.surfaces[1].heights[101 * 100 + 1] = 0;
  assert.equal(plan(single).summary.water, 1);
  landscape.surfaces[1].heights.fill(14);
  landscape.surfaces[0].heights[101 * 100 + 99] = 16;
  assert.equal(plan(single).summary.steep, 1);
  assert.equal(plan({ ...single, grade: 31 }).lots.length, 1);
  assert.equal(plan({ ...single, water: 14 }).lots.length, 0);
  assert.throws(() => districtPlan(anchor, { bounds: { ...bounds, eastMeters: -990 } }, recipe), /fewer blocks/u);
  // Both heights round to 14 m with 0.1 m encoding. The real 3.136% slope must still exclude a 1% site.
  const grid = { westMeters: -50, eastMeters: 50, southMeters: -50, northMeters: 50, rows: 33, columns: 33, metersPerSample: 3.125 };
  const heights = Float32Array.from({ length: 33 * 33 }, (_, i) => i % 33 < 16 ? 13.951 : 14.049);
  const slope = districtPlan(anchor, { ...landscape, bounds: grid, surfaces: [{ grid, heights }] }, { ...recipe, ...single, grade: 1 });
  assert.equal(slope.summary.steep, 1);
  assert.deepEqual(slope.streets.blocked, { water: 0, steep: 2 });
  assert.equal(slope.lots.length, 0);
});

test('pavement receipts require a matching, unique terrain tile per file and exact link counts', () => {
  const record = { model: 'streets-1.glb', tile: 1, sha256: 'a'.repeat(64), triangles: 100 };
  const receipt = { source: { generation: { streets: { links: [[0,1]] } } } };
  assert.throws(() => streetModels(receipt, 2));
  assert.deepEqual(streetModels({ source: {} }, 2), []);
  for (const models of [[record,record], [{ ...record, tile: 2 }], [{ ...record, tile: 3, model: 'streets-3.glb' }],
    [{ ...record, sha256: 'bad' }], [{ ...record, triangles: 0 }]]) {
    assert.throws(() => streetModels({ ...receipt, streets: { segments: 1, models } }, 2));
  }
  assert.throws(() => streetModels({ ...receipt, streets: { segments: 2, models: [record] } }, 2));
});

test('an oversized feature is rejected before geographic projection or triangulation', {
  skip: !python && 'Set a Python environment with Shapely.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-city-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'footprints.geojson');
  const options = join(root, 'settings.json');
  const ring = [[180, 0], [180, 1], [179, 0], [180, 0]];
  await writeFile(source, JSON.stringify({ type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: Array(50_001).fill([ring]) } }
  ] }));
  await writeFile(options, JSON.stringify({ anchor: { longitude: 0, latitude: 0, radius: earthRadius } }));
  const script = fileURLToPath(new URL('../src/city-footprints.py', import.meta.url));
  await assert.rejects(run(python, ['-I', '-B', script, source, options, join(root, 'mesh.json')], { timeout: 15_000 }),
    error => error.code === 2 && /at most 150,000 footprint vertices/u.test(error.stderr));
});

test('Studio builds a terrain-aligned district, preserves footprint topology and pins exact private assets', {
  timeout: 180_000, skip: (!blender || !python) && 'Set native Blender and a Python environment with Rasterio and Shapely.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-city-test-'));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const earth = createEarthIntake({ executable: blender, scratchRoot });
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera });
  const city = createCityIntake({ python, blender, scratchRoot, libraryFiles, loadTerrain: store.library.pinnedTerrain,
    loadTerrainKit: store.library.version });
  const key = 'city-studio-verification-access';
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const server = createStudioServer({ store, accessKey: key, earth, terrain, city, libraryFiles, environmentScratchRoot: scratchRoot, webBuilds });
  let browser;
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
  const projectFields = { title: 'Harbor', media: 'game', creator: 'Studio', description: 'Geographic building verification' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Another Project' });
  const content = `/studio/projects/${project}/content`;
  const path = content + '/city';
  const latitude = 47.62;
  const longitude = -122.345;
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  const normal = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const cameraForm = new FormData();
  const cameraFrames = [180, 190].map(altitude => ({
    position: Object.fromEntries(['x', 'y', 'z'].map((axis, i) => [axis, (earthRadius + altitude) * normal[i]])),
    coordinate: { latitude, longitude, altitude }, rotation: { x: 0, y: 0, z: 0 }, fovVertical: 42
  }));
  cameraForm.set('title', 'Harbor camera');
  cameraForm.set('rights', 'Private camera tracking');
  cameraForm.set('tracking', new Blob([JSON.stringify({ width: 1280, height: 720, frameRate: 30, numFrames: 2,
    cameraFrames })]), 'tracking.json');
  await post(content + '/earth-camera', cameraForm);
  const [camera] = store.library.pinnedEarthCameras(project);
  const terrainForm = new FormData();
  const terrainFields = { title: 'Harbor ground', cameraVersion: camera.id, west: '-500', south: '-500',
    span: '1000', samples: '65', verticalDatum: 'NAVD88', verticalOffset: '0', credit: nativeDem ? 'USGS 3DEP' : 'Synthetic elevations',
    rights: 'Public domain' };
  for (const [name, value] of Object.entries(terrainFields)) terrainForm.set(name, value);
  terrainForm.set('elevation', new Blob([await readFile(fixtureFile)]), 'harbor.tif');
  await post(content + '/terrain', terrainForm);
  const [tile] = store.library.pinnedTerrains(project);
  const source = fixture();
  function cityForm(overrides = {}, bytes = source) {
    const form = new FormData();
    for (const [name, value] of Object.entries({ ...fields, terrainVersion: tile.id, ...overrides })) form.set(name, value);
    form.set('footprints', new Blob([bytes]), 'harbor.geojson');
    return form;
  }
  assert.equal((await send(path, cityForm(), { anonymous: true })).status, 401);
  assert.equal((await send(path, cityForm(), { from: 'https://other.example' })).status, 403);
  assert.equal((await send(path.replace(project, other), cityForm())).status, 409);
  store.library.pin(other, tile.asset_id, tile.id);
  assert.equal(store.library.pinnedTerrains(other).length, 0);
  store.library.pin(other, tile.kit_asset, tile.kit_version);
  assert.equal(store.library.pinnedTerrain(other, tile.id).sha256, tile.sha256);
  store.library.unpin(other, tile.kit_version);
  assert.equal((await send(path, cityForm({}, Buffer.from('{ "type": "FeatureCollection", "features": [] }')))).status, 422);

  let anchor;
  let page;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content + '/terrain');
    await page.getByRole('link', { name: 'Build city on this terrain' }).click();
    assert.equal(await page.getByLabel('Terrain tile').inputValue(), tile.id);
    await page.getByLabel('District title').fill(fields.title);
    await page.getByLabel('Building footprints').setInputFiles({ name: 'harbor.geojson', mimeType: 'application/geo+json', buffer: source });
    await page.getByLabel('Footprint credit').fill(fields.credit);
    await page.getByLabel('Footprint usage rights').fill(fields.rights);
    await page.getByRole('button', { name: 'Build city and pin' }).click();
    await page.getByRole('link', { name: 'Download city kit' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    anchor = new URL(page.url()).hash;
  } else anchor = new URL(await post(path, cityForm()), origin).hash;
  const [district] = store.library.cities(project);
  assert.equal(anchor, '#city-' + district.id);
  async function checkScout(id, tileCount) {
    const input = sources(store.library, project, 'city-' + id);
    assert.equal(input.tiles.length, tileCount);
    const { field, scene } = await loadScene(input, libraryFiles);
    assert.deepEqual(scene.counts, { placed: 3, reported: 1, floors: 1, fallback: 1 });
    assert.equal(scene.city.length, 68 * 9);
    assert.equal(scene.terrain.length, 8192 * tileCount * 9);
    assert.equal(field.roof(0,0), -Infinity);
    assert.ok(Number.isFinite(field.ground(0,0)));
    assert.ok(field.roof(25,0) > field.ground(0,0) + 20);
    assert.equal(measure(route(scene.plan,field),field).blocked, 0);
    assert.throws(()=>sources(store.library, other, 'city-' + id), /Pin/);
    t.diagnostic('Checked scout triangles for ' + tileCount + ' tiles. Ground ' + field.ground(0,0) +
      ', courtyard roof ' + field.roof(25,0) + '.');
  }
  await checkScout(district.id,1);
  if(page) {
    const target=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await target.context().addCookies(await page.context().cookies());
    target.setDefaultTimeout(10000);
    // Observe the outbound parameters without sending any coordinates to a provider.
    await target.addInitScript(()=>{window.open=(...args)=>{window.requested=args;};});
    const outside=[];
    await target.route('**/*',r=>{
      if(new URL(r.request().url()).origin===origin)return r.continue();
      outside.push(r.request().url());return r.abort();
    });
    await target.goto(origin+path+'#city-'+district.id);
    await target.getByRole('link',{name:'Scout this district'}).click();
    await target.getByRole('button',{name:'Stop 2'}).click();
    const by=k=>target.locator('[data-scout] [data-'+k+']');
    await by('geo').locator('summary').click();
    assert.equal(await by('num=longitude').inputValue(),'-122.3450000');
    await by('num=latitude').fill('47.62');
    await by('num=longitude').fill('-122.34467');
    await by('locate').click();
    assert.ok(Math.abs(Number(await by('num=east').inputValue())-24.73)<.1);
    assert.match(await by('floor').textContent(),/Roof/);
    assert.equal(await target.evaluate(()=>window.requested),undefined);
    await by('street').click();
    const [url,tab,privacy]=await target.evaluate(()=>window.requested);
    assert.equal(new URL(url).searchParams.get('viewpoint'),'47.6200000,-122.3446700');
    assert.equal(tab,'_blank');
    assert.equal(privacy,'noopener,noreferrer');
    assert.deepEqual(outside,[]);
    await by('submit').click();
    await target.waitForURL(/\/scout\/[a-f\d-]{36}$/u);
    const result=await target.request.get(target.url()+'/path.json');
    assert.equal(result.status(),200, result.ok()?'':(await result.text()).match(/<main[^>]*>[\s\S]{0,570}/u)?.[0]);
    const data=await result.json();
    assert.equal(data.sources.length,2);
    assert.equal(data.positions.length,192);
    assert.ok(Math.abs(data.stops[1].longitude+122.34467)<1e-7);
    assert.ok(data.credit.some(row=>row.credit===fields.credit));
    if(process.env.GAMEBRAIN_TEST_VITE==='1') {
      const route=store.scouts.open(project,target.url().split('/').at(-1));
      const file=await target.request.post(target.url()+'/inside.html',{
        form:{confirm:'yes',digest:route.digest},headers:{origin}});
      assert.equal(file.status(),200);
      const parts=(await file.text()).match(/id="file:camera\.json">([a-z0-9+/=]+)</iu);
      const pkg=JSON.parse(Buffer.from(parts[1],'base64'));
      assert.deepEqual(pkg.credits,data.credit);
      assert.equal(pkg.movie.frames,192);
      assert.equal(pkg.movie.geometry.anchor,undefined);
      assert.equal(pkg.movie.stops[1].longitude,undefined);
      assert.ok(Math.abs(pkg.movie.stops[1].east-24.73)<.1);
    }
    assert.equal(await target.evaluate(()=>document.documentElement.scrollWidth),390);
    await target.close();
  }
  assert.equal(district.receipt.terrain.sceneSha256, tile.sha256);
  assert.equal(district.receipt.source.sha256, hash(source));
  assert.equal(district.receipt.terrain.camera.sceneVersion, camera.id);
  assert.deepEqual(district.receipt.summary, { placed: 3, reported: 1, floors: 1, fallback: 1, skipped: 3,
    triangles: 8192 + 32 + 12 + 24 });
  assert.deepEqual(district.receipt.buildings.map(({ heightMeters, heightSource }) => [heightMeters, heightSource]),
    [[24, 'reported'], [12, 'floors'], [9, 'fallback']]);
  assert.deepEqual(district.receipt.skipped.map(entry => entry.reason).sort(), ['invalid', 'outside', 'underground']);
  assert.equal((await post(path, cityForm())).split('#')[1], 'city-' + district.id);
  assert.equal((await readdir(library)).length, 6);
  assert.match(store.library.version(district.asset_id, district.id).rights, /Camera: Private camera tracking/u);
  assert.doesNotMatch(store.library.version(district.kit_asset, district.kit_version).rights, /Camera:/u);

  function download(asset, version, options) {
    return send(`/studio/library/assets/${asset}/versions/${version}/download`, undefined, options);
  }
  assert.equal((await download(district.kit_asset, district.kit_version, { anonymous: true })).status, 401);
  const kit = await zipContents(Buffer.from(await (await download(district.kit_asset, district.kit_version)).arrayBuffer()));
  assert.deepEqual([...kit.keys()].sort(), ['city.json', 'district.glb', 'footprints.geojson']);
  assert.deepEqual(kit.get('footprints.geojson'), source);
  assert.deepEqual(JSON.parse(kit.get('city.json')), district.receipt);

  const blend = join(root, 'verified.blend');
  await writeFile(blend, Buffer.from(await (await download(district.asset_id, district.id)).arrayBuffer()));
  const probe = 'import bpy,json\nassert bpy.context.scene.camera is not None\nc=bpy.data.collections["Editable Buildings"]\n' +
    'print("CHECK "+json.dumps(sorted((o["Footprint ID"],o["Building height (m)"],o["Height source"]) for o in c.objects)))';
  const { stdout } = await run(blender, ['--background', blend, '--python-expr', probe], { timeout: 30_000 });
  assert.deepEqual(JSON.parse(/^CHECK (.+)$/mu.exec(stdout)[1]), [['courtyard', 24, 'reported'], ['floor-count', 12, 'floors'],
    ['multiple-parts', 9, 'fallback']]);

  let actualKit;
  if (nativeBuildings) {
    const data = await readFile(nativeBuildings);
    await post(path, cityForm({ title: 'Seattle district', credit: '© OpenStreetMap contributors, Overture Maps Foundation',
      rights: 'ODbL 1.0', sourceRelease: '2026-11-18.0', sourceUrl: 'https://docs.overturemaps.org/guides/buildings/' }, data));
    const [real] = store.library.cities(project);
    assert.equal(real.receipt.summary.placed, 79);
    assert.deepEqual([real.receipt.summary.reported, real.receipt.summary.floors, real.receipt.summary.fallback], [69, 3, 7]);
    actualKit = await zipContents(Buffer.from(await (await download(real.kit_asset, real.kit_version)).arrayBuffer()));
    assert.deepEqual(actualKit.get('footprints.geojson'), data);
    t.diagnostic('Placed 79 Seattle buildings with 69 reported, 3 floor-derived and 7 fallback heights.');
  }
  if (godot) {
    const engine = join(root, 'engine');
    await mkdir(engine);
    await writeFile(join(engine, 'district.glb'), kit.get('district.glb'));
    if (actualKit) await writeFile(join(engine, 'seattle.glb'), actualKit.get('district.glb'));
    await writeFile(join(engine, 'project.godot'), 'config_version=5\n[application]\nconfig/name="City verification"\n');
    const script = `extends SceneTree
func _initialize():
    call_deferred("verify")

func ray(x: float):
    var query = PhysicsRayQueryParameters3D.create(Vector3(x, 600, 0), Vector3(x, -600, 0))
    return root.world_3d.direct_space_state.intersect_ray(query)

func verify():
    var district = load("res://district.glb").instantiate()
    root.add_child(district)
    var meshes = district.find_children("*", "MeshInstance3D", true, false)
    for mesh in meshes:
        mesh.create_trimesh_collision()
    await physics_frame
    await physics_frame
    var court = ray(0)
    var roof = ray(25)
    if court.is_empty() or roof.is_empty():
        quit(1)
        return
    if roof.position.y <= court.position.y + 20:
        quit(2)
        return
    print("CITY_COLLISION_OK ", meshes.size())
    ${actualKit ? 'var seattle = load("res://seattle.glb").instantiate()\n    print("SEATTLE_MESHES ", seattle.find_children("*", "MeshInstance3D", true, false).size())\n    seattle.free()' : ''}
    quit()
`;
    await writeFile(join(engine, 'verify.gd'), script);
    await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], { timeout: 45_000 });
    const { stdout: result } = await run(godot, ['--headless', '--path', engine, '--script', 'res://verify.gd'], { timeout: 30_000 });
    assert.match(result, /CITY_COLLISION_OK 4/u);
    if (actualKit) assert.match(result, /SEATTLE_MESHES 80/u);
  }
  await t.test('one regional import preserves a courtyard across the seam and exports the exact city to Weather and water', async t => {
    const regionForm = new FormData();
    for (const [name, value] of Object.entries({ ...terrainFields, title: 'Harbor region', west: '-500', span: '500',
      tileColumns: '2', tileRows: '2' })) regionForm.set(name, value);
    regionForm.set('elevation', new Blob([await readFile(fixtureFile)]), 'harbor.tif');
    const result = new URL(await post(content + '/terrain', regionForm), origin);
    const versions = result.searchParams.getAll('region');
    const [primary, ...companions] = versions;
    assert.equal(versions.length, 4);
    const regionalForm = (overrides, bytes) => cityForm({ title: 'Harbor regional city', terrainVersion: primary,
      ...Object.fromEntries(companions.map(id => ['companion-' + id, 'yes'])), ...overrides }, bytes);
    let saved;
    if (page) {
      await page.goto(result.href);
      await page.getByRole('link', { name: 'Build city across this region' }).click();
      await page.getByText('Source terrain · 4 tiles').waitFor();
      await page.getByLabel('District title').fill('Harbor regional city');
      await page.getByLabel('Building footprints').setInputFiles({ name: 'harbor.geojson', mimeType: 'application/geo+json', buffer: source });
      await page.getByLabel('Footprint credit').fill(fields.credit);
      await page.getByLabel('Footprint usage rights').fill(fields.rights);
      await page.getByRole('button', { name: 'Build city and pin' }).click();
      await page.waitForURL(/#city-/u);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      saved = new URL(page.url());
    } else {
      const tilesPage = await (await send(result.pathname + result.search)).text();
      assert.ok(tilesPage.includes('Build city across this region'));
      saved = new URL(await post(path, regionalForm()), origin);
    }
    const built = store.library.pinnedCity(project, saved.hash.slice(6));
    await checkScout(built.id,4);
    assert.deepEqual([built.receipt.terrain.sceneVersion, ...built.receipt.companions.map(entry => entry.sceneVersion)].sort(), versions.sort());
    assert.deepEqual(built.receipt.buildings.map(entry => entry.id), ['courtyard', 'floor-count', 'multiple-parts']);
    const bundle = await zipContents(Buffer.from(await (await download(built.kit_asset, built.kit_version)).arrayBuffer()));
    assert.deepEqual(bundle.get('footprints.geojson'), source);
    assert.deepEqual(JSON.parse(bundle.get('city.json')), built.receipt);
    assert.equal(built.receipt.chunks.reduce((sum, chunk) => sum + chunk.buildings, 0), 3);
    const editable = join(root, 'region-city.blend');
    await writeFile(editable, Buffer.from(await (await download(built.asset_id, built.id)).arrayBuffer()));
    const verifyRegion = `import bpy,json
scene=bpy.context.scene
assert scene.camera is not None
assert len(scene.collection.children['Editable Terrain'].objects)==4
buildings=scene.collection.children['Editable Buildings'].objects
assert len(buildings)==3
court=next(item for item in buildings if item['Footprint ID']=='courtyard')
assert min(vertex.co.x for vertex in court.data.vertices)<0<max(vertex.co.x for vertex in court.data.vertices)
print('REGIONAL_BLEND_OK')`;
    const { stdout: blendOutput } = await run(blender, ['--background', editable, '--python-expr', verifyRegion], { timeout: 30_000 });
    assert.match(blendOutput, /REGIONAL_BLEND_OK/u);
    const weatherForm = overrides => new URLSearchParams({ title: 'Weather on the city region', cityVersion: built.id, terrainVersion: primary,
      timeline: JSON.stringify(environmentDefaults), launchEast: '-350', launchNorth: '-350', waterUp: '200', waterSpan: '64', ...overrides });
    const environmentPath = content + '/environment';
    let weather;
    if (page) {
      await page.locator(`[id="city-${built.id}"]`).getByRole('link', { name: 'Use district in a weather scene' }).click();
      assert.equal(await page.getByLabel('City district').inputValue(), built.id);
      for (const id of companions) assert.equal(await page.locator(`[data-landscape-tile="${id}"]`).isChecked(), true);
      await page.getByLabel('Environment title').fill('Weather on the city region');
      await page.getByLabel('Launch east (m)').fill('-350');
      await page.getByLabel('Launch north (m)').fill('-350');
      await page.getByLabel('Still-water elevation (m Up)').fill('200');
      await page.getByLabel('Water patch width (m)').fill('64');
      await page.getByRole('button', { name: 'Save environment and build kit' }).click();
      await page.getByRole('link', { name: 'Download Godot project' }).first().waitFor();
      weather = new URL(page.url());
    } else weather = new URL(await post(environmentPath, weatherForm()), origin);
    const environment = store.library.environment(project, weather.searchParams.get('timeline'));
    assert.deepEqual(environment.geography.landscape.neighbors.map(entry => entry.sceneVersion).sort(), companions.sort());
    assert.equal(environment.geography.city.buildings, 3);
    const exportFiles = await zipContents(Buffer.from(await (await download(environment.kit_asset, environment.kit_version)).arrayBuffer()));
    for (const { model } of built.receipt.chunks) assert.deepEqual(exportFiles.get(model), bundle.get(model));
    assert.ok(exportFiles.has('terrain.glb'));
    assert.equal(exportFiles.has('district.glb'), false);
    const relief = exportFiles.get('flight-map.png');
    const record = JSON.parse(exportFiles.get('geography.json')).flightMap;
    const pixels = inflateSync(relief.subarray(41, 41 + relief.readUInt32BE(33)));
    const roofPixel = east => {
      const { westMeters, eastMeters, northMeters, southMeters } = record.bounds;
      const x = Math.floor(record.width * (east - westMeters) / (eastMeters - westMeters));
      const y = Math.floor(record.height * northMeters / (northMeters - southMeters));
      return pixels.readUIntBE(y * (record.width * 3 + 1) + x * 3 + 1, 3);
    };
    assert.equal(roofPixel(-25), 0xf8eee1);
    assert.equal(roofPixel(25), 0xf8eee1);
    assert.notEqual(roofPixel(0), 0xf8eee1, 'The relief image preserves the courtyard opening.');
    if (godot) {
      const engine = join(root, 'regional-engine');
      await mkdir(engine);
      for (const [name, data] of exportFiles) await writeFile(join(engine, name), data);
      const script = join(root, 'verify-region.gd');
      await writeFile(script, `extends SceneTree
var landscape

func _initialize():
    call_deferred("verify")

func move_to(focus: Vector2):
    for step in range(28):
        landscape.update_visible_tiles(focus, 96.0)
        await physics_frame
        await process_frame

func verify():
    var stage = load("res://environment.tscn").instantiate()
    root.add_child(stage)
    if (stage.float_body.collision_mask & 4) == 0:
        quit(5)
        return
    await physics_frame
    stage.open_map()
    stage.flight_map.east.text = "375"
    stage.flight_map.north.text = "350"
    stage.flight_map.travel.pressed.emit()
    for frame in range(90):
        await process_frame
        await physics_frame
        if not stage.flight_map.shade.visible:
            break
    var arrival := Vector2(375, -350)
    var roof: float = stage.terrain.roof_at(375, -350)
    var destination: Dictionary = stage.terrain.destination_at(arrival)
    if not stage.flyover or not is_finite(roof) or absf(stage.terrain.landing_height(destination) - roof) > 0.001 \
            or stage.view_camera.position.y <= roof or absf(stage.view_camera.position.x - 375) > 0.01:
        quit(6)
        return
    stage.free()
    landscape = Node3D.new()
    landscape.set_script(load("res://geographic-terrain.gd"))
    root.add_child(landscape)
    var geography = JSON.parse_string(FileAccess.get_file_as_string("res://geography.json"))
    if not landscape.load_terrain(geography) or landscape.building_count != 0 or landscape.terrain_count != 1:
        quit(1)
        return
    await move_to(Vector2(350, -350))
    var left: float = landscape.roof_at(325, -350)
    var right: float = landscape.roof_at(375, -350)
    if not is_finite(left) or absf(left - right) > 0.001 or is_finite(landscape.roof_at(350, -350)):
        quit(2)
        return
    if not is_finite(landscape.ground_at(325, -358)) or not is_finite(landscape.ground_at(375, -358)):
        quit(3)
        return
    await move_to(Vector2.ZERO)
    if landscape.building_count != 0 or is_finite(landscape.roof_at(375, -350)) or landscape.unavailable_tiles != 0:
        quit(4)
        return
    print("REGIONAL_CITY_STREAM_OK")
    quit()
`);
      const engineOptions = { timeout: 40_000 };
      await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], engineOptions);
      const { stdout: sourceResult } = await run(godot, ['--headless', '--path', engine, '--script', script], engineOptions);
      assert.match(sourceResult, /REGIONAL_CITY_STREAM_OK/u);
      const pack = join(root, 'district.pck');
      const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
      await run(godot, ['--headless', '--path', engine, '--export-pack', preset, pack], engineOptions);
      const { stdout: packedResult } = await run(godot, ['--headless', '--main-pack', pack, '--script', script], engineOptions);
      assert.match(packedResult, /REGIONAL_CITY_STREAM_OK/u);
    }
    await t.test('preview, generate and reuse a fictional skyline on four tiles with verified Blender and Godot assets', async () => {
      const form = (overrides = {}) => {
        const data = new FormData();
        for (const [key,value] of Object.entries({ ...cityDefaults, title: 'Beacon Hill', floorHeight: '3.5',
          terrainVersion: primary, operation: 'preview', columns: 4, rows: 4, grade: 100, water: nativeDem ? -100 : 67,
          ...Object.fromEntries(companions.map(id => ['companion-' + id, 'yes'])), ...overrides })) data.append(key, value);
        return data;
      };
      const before = store.library.cities(project).length;
      const render = await send(path, form());
      const html = await render.text();
      assert.equal(render.status, 200, html.slice(-550));
      const previewKey = html.match(/name="previewKey" value="([0-9a-f]{64})"/u)[1];
      assert.match(html, /District plan with \d+ buildings/u);
      assert.match(html, /\d+ paved segments · 8 m wide/u);
      assert.equal((await send(path, form({ operation: 'generate', streets: 'none', previewKey }))).status, 409);
      assert.equal((await send(path, form({ operation: 'generate', seed: 16, previewKey }))).status, 409);
      assert.equal((await send(path, form({ footprint: 'bad' }))).status, 400);
      assert.equal((await send(path, form({ columns: '19' }))).status, 422);
      assert.equal((await send(path.replace(project, other), form())).status, 409);
      assert.equal((await send(path, form(), { anonymous: true })).status, 401);
      const flooded = await send(path, form({ water: 12000 }));
      const emptyPlan = await flooded.text();
      assert.equal(flooded.status, 200, emptyPlan.slice(-530));
      assert.ok(emptyPlan.includes('No suitable sites') && !emptyPlan.includes('Build this plan and pin'));
      assert.equal(store.library.cities(project).length, before);
      let created;
      if (page) {
        page.setDefaultTimeout(10_000);
        await page.goto(result.href);
        await page.getByRole('link', { name: 'Build city across this region' }).click();
        await page.getByRole('link', { name: 'Generate a district' }).click();
        await page.getByLabel('District title').fill('Beacon Hill');
        for (const field of ['columns','rows','grade','water','floorHeight']) {
          await page.locator(`#district-settings [name="${field}"]`).fill(form().get(field));
        }
        await page.getByRole('button', { name: 'Preview district' }).click();
        await page.locator('#district-preview svg').waitFor();
        assert.equal(await page.locator('[name=previewKey]').inputValue(), previewKey);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        await page.getByRole('button', { name: 'Build this plan and pin' }).click();
        await page.waitForURL(/#city-/u);
        created = new URL(page.url());
        await page.locator(`[id="${created.hash.slice(1)}"]`).getByRole('link', { name: 'Use district in a weather scene' }).click();
        assert.equal(await page.getByLabel('Still-water elevation (m Up)').inputValue(), form().get('water'));
        const traffic = page.getByLabel('Street traffic');
        assert.equal(await traffic.isEnabled(), true);
        await traffic.selectOption('light');
        await page.getByLabel('City district', { exact: true }).selectOption('');
        assert.equal(await traffic.isEnabled(), false);
        assert.equal(await traffic.inputValue(), 'off');
        await page.goto(created.href);
        await page.getByRole('link', { name: 'Reuse district recipe' }).click();
        assert.equal(await page.getByLabel('Floor height (m)').inputValue(), '3.5');
        assert.equal(await page.getByRole('combobox', { name: 'Streets' }).inputValue(), 'paved');
        await page.getByRole('button', { name: 'Preview district' }).click();
        await page.locator('#district-preview svg').waitFor();
        assert.equal(await page.locator('[name=previewKey]').inputValue(), previewKey);
        await page.goto(saved.href);
      } else created = new URL(await post(path, form({ operation: 'generate', previewKey })), origin);
      const skyline = store.library.pinnedCity(project, created.hash.slice(6));
      const scout = await loadScene(sources(store.library,project,'city-'+skyline.id),libraryFiles);
      assert.ok(scout.scene.city.length>0 && scout.scene.street.length>0);
      assert.equal(scout.scene.generated,true);
      assert.equal(scout.scene.counts.placed,skyline.receipt.summary.placed);
      const { summary, source, chunks } = skyline.receipt;
      const pavement = skyline.receipt.streets;
      assert.equal(source.release, 'GameBrain district generator v2');
      assert.equal(pavement.segments, source.generation.streets.links.length);
      if (!nativeDem) {
        assert.equal(pavement.segments, 40);
        assert.equal(pavement.models.length, 4);
        // Five 8 m strips in each direction, minus the 25 common intersections.
        assert.equal(pavement.areaSquareMeters, 2 * 5 * 400 * 8 - 25 * 64);
      }
      assert.equal(summary.placed, source.generation.summary.buildings);
      assert.ok(summary.placed > 10 && summary.floors === summary.placed);
      assert.equal(chunks.length, 4);
      const kit = await zipContents(Buffer.from(await (await download(skyline.kit_asset, skyline.kit_version)).arrayBuffer()));
      assert.equal(hash(kit.get('footprints.geojson')), source.sha256);
      const { features } = JSON.parse(kit.get('footprints.geojson'));
      assert.equal(features.length, summary.placed);
      const blend = join(root, 'skyline.blend');
      await writeFile(blend, Buffer.from(await (await download(skyline.asset_id, skyline.id)).arrayBuffer()));
      const streetsProbe = probe + `
from mathutils.bvhtree import BVHTree
from mathutils import Vector
grounds = []
for obj in bpy.data.collections["Editable Terrain"].objects:
    obj.data.calc_loop_triangles()
    grounds.append(BVHTree.FromPolygons([v.co for v in obj.data.vertices],
        [tuple(tri.vertices) for tri in obj.data.loop_triangles], all_triangles=True))
roads = bpy.data.collections["Editable Streets"].objects
for road in roads:
    for face in road.data.polygons:
        start = face.center + Vector((0, 0, 1))
        gaps = [tree.ray_cast(start, Vector((0,0,-1)), 2)[3] for tree in grounds]
        assert any(d is not None and abs(d - 1.055) < .002 for d in gaps), (face.center, gaps)
print("STREETS", len(roads))
`;
      const { stdout } = await run(blender, ['--background', blend, '--python-expr', streetsProbe], { timeout: 30_000 });
      assert.ok(stdout.includes('STREETS ' + pavement.models.length), stdout);
      assert.deepEqual(JSON.parse(/^CHECK (.+)$/mu.exec(stdout)[1]), features.map(f =>
        [f.id, f.properties.num_floors * 3.5, 'floors']).sort());
      const savedWeather = new URL(await post(environmentPath, weatherForm({ cityVersion: skyline.id, title: 'Beacon Hill rain',
        ...(!nativeDem && { launchNorth: '350', waterUp: '67', traffic: 'light' }) })), origin);
      const env = store.library.environment(project, savedWeather.searchParams.get('timeline'));
      assert.equal(env.geography.city.buildings, summary.placed);
      const files = await zipContents(Buffer.from(await (await download(env.kit_asset, env.kit_version)).arrayBuffer()));
      assert.deepEqual(env.geography.city.streets.models, pavement.models);
      if (!nativeDem) {
        const relief = files.get('flight-map.png');
        const pixels = inflateSync(relief.subarray(41, 41 + relief.readUInt32BE(33)));
        assert.equal(pixels.readUIntBE(384 * (768 * 3 + 1) + 384 * 3 + 1, 3), 0x3a4956);
      }
      for (const { model } of [...chunks, ...pavement.models]) {
        const bytes = files.get(model);
        assert.deepEqual(bytes, kit.get(model));
        const glb = await readGlbDocument(bytes, bytes.length);
        assert.ok(glb.images.length && glb.images.every(image => image.bufferView !== undefined && !image.uri));
        assert.ok(glb.meshes.every(mesh => mesh.primitives[0].attributes.TEXCOORD_0 !== undefined));
      }
      if (godot) {
        const cityProject = join(root, 'skyline-engine');
        await mkdir(cityProject);
        for (const [name, data] of files) await writeFile(join(cityProject, name), data);
        const check = join(root, 'verify-skyline.gd');
        await writeFile(check, `extends SceneTree
func _initialize():
    call_deferred("verify")

func street_tiles(landscape):
    return landscape.find_children("StreetSurface", "Node3D", true, false).size()

func verify():
    var landscape = Node3D.new()
    landscape.set_script(load("res://geographic-terrain.gd"))
    root.add_child(landscape)
    var geography = JSON.parse_string(FileAccess.get_file_as_string("res://geography.json"))
    if not landscape.load_terrain(geography):
        quit(1)
        return
    var initial = street_tiles(landscape)
    var squall = [{"at": 0, "rain": 0}, {"at": 10, "rain": 92}, {"at": 20, "rain": 0}]
    if landscape.traffic and absf(landscape.traffic.traffic_clock(squall, 20.0) - 14.3) > 0.000001:
        quit(2)
        return
    var cycle = []
    var cars = []
    for radius in [1800.0, 0.0, 1800.0]:
        for step in range(24):
            landscape.update_visible_tiles(Vector2.ZERO, radius)
            await physics_frame
            await process_frame
        cycle.append(street_tiles(landscape))
        if landscape.traffic:
            landscape.traffic.move_cars([{"at": 0.0, "rain": 0.0}, {"at": 12.0, "rain": 0.0}], 4.0)
            var visible = 0
            for batch in landscape.traffic.fleet:
                visible += batch.visible_instance_count
            cars.append(visible)
    print("TRAFFIC ", cars)
    print("STREET_TILES ", initial, " ", cycle)
    print("CITY_COUNT ", landscape.building_count)
    quit()
`);
        const { stdout } = await run(godot, ['--headless', '--path', cityProject, '--script', check],
          { timeout: 30_000, windowsHide: true });
        assert.ok(stdout.split(/\r?\n/u).includes('CITY_COUNT ' + summary.placed), stdout);
        const count = pavement.models.length;
        assert.ok(stdout.split(/\r?\n/u).includes(`STREET_TILES 1 [${count}, 1, ${count}]`), stdout);
        if (!nativeDem) {
          const loaded = JSON.parse(/^TRAFFIC (.+)$/mu.exec(stdout)[1]);
          const cars = env.geography.traffic.count;
          assert.ok(loaded[1] < cars);
          assert.deepEqual(loaded, [cars, loaded[1], cars]);
        }
      }
      const screening = await post(environmentPath + '/' + env.id + '/browser', new URLSearchParams({ label: 'Beacon Hill opening' }));
      const { build } = store.revisionWebBuild(project, screening.split('/').at(-2));
      for (const { model } of [...chunks, ...pavement.models]) assert.equal(build.provenance.files[model], hash(kit.get(model)));
      if (page) {
        const loaded = page.waitForResponse(response => response.ok() && /\/streets-\d+\.glb$/u.test(response.url()));
        await page.goto(origin + screening);
        const game = page.frameLocator('iframe');
        await game.getByRole('button', { name: 'Fly over' }).click();
        await game.getByRole('button', { name: 'Return to buoy' }).waitFor();
        await loaded;
        await game.getByLabel('Weather time').fill('15');
        await game.getByLabel('Weather conditions').filter({ hasText: /15\.0 s · Rain 42/u }).waitFor();
      }
      t.diagnostic(`Reopened ${summary.placed} editable skyline buildings and verified ${chunks.length} exported chunks.`);
    });
    const mismatch = await send(environmentPath, weatherForm({ ['companion-' + tile.id]: 'yes' }));
    assert.equal(mismatch.status, 409);
    assert.match(await mismatch.text(), /exact terrain region/u);
    const missing = store.library.pinnedTerrain(project, companions[0]);
    store.library.unpin(project, missing.kit_version);
    assert.equal((await send(environmentPath + '?city=' + built.id)).status, 409);
    assert.equal((await send(environmentPath, weatherForm())).status, 409);
    assert.equal((await send(path, regionalForm())).status, 409);
    assert.deepEqual(await readdir(scratchRoot), []);
    store.library.pin(project, missing.kit_asset, missing.kit_version);
    assert.equal(await post(path, regionalForm()), saved.pathname + saved.hash);
    if (nativeBuildings) {
      const data = await readFile(nativeBuildings);
      const seattle = new URL(await post(path, regionalForm({ title: 'Seattle regional city', credit: '© OpenStreetMap contributors, Overture Maps Foundation',
        rights: 'ODbL 1.0', sourceRelease: '2026-11-18.0' }, data)), origin);
      const real = store.library.pinnedCity(project, seattle.hash.slice(6));
      assert.equal(real.receipt.summary.placed, 79);
      assert.ok(real.receipt.chunks.length > 1);
      assert.equal(real.receipt.source.sha256, hash(data));
      t.diagnostic(`Seattle placed ${real.receipt.summary.placed} Overture buildings across ${real.receipt.chunks.length} terrain chunks.`);
    }
  });
  function multipart(fields) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
  }
  await t.test('a high, distant landmark returns to the planned Blender coordinates within one centimeter', async () => {
    const tile = new URL(await post(content + '/terrain', multipart({ mode: 'procedural', title: 'High country',
      latitude: 61, longitude: -121, west: 49900, south: 49900, span: 100, samples: 33, landform: 'hills',
      seed: 9, scale: 40000, elevationBase: 4000, relief: 1, rights: 'Studio test' })), origin);
    const layout = { ...cityDefaults, columns: 1, rows: 1, floorHeight: 3, title: 'Lookout',
      terrainVersion: tile.searchParams.get('tile') };
    const preview = await send(path, multipart({ ...layout, operation: 'preview' }));
    const html = await preview.text();
    assert.equal(preview.status, 200, html.slice(-540));
    const previewKey = html.match(/name="previewKey" value="([0-9a-f]{64})"/u)[1];
    const saved = new URL(await post(path, multipart({ ...layout, operation: 'generate', previewKey })), origin);
    const tower = store.library.pinnedCity(project, saved.hash.slice(6));
    const grid = tower.receipt.terrain.grid;
    const flat = { bounds: grid, surfaces: [{ grid, heights: new Float32Array(33 * 33).fill(4000) }], samples: { height: () => 4000 } };
    const plan = districtPlan(tower.receipt.anchor, flat, { ...cityDefaults, rows: 1, columns: 1 });
    const blend = join(root, 'lookout.blend');
    await writeFile(blend, Buffer.from(await (await download(tower.asset_id, tower.id)).arrayBuffer()));
    const inspect = 'import bpy,json\nmesh=bpy.data.collections["Editable Buildings"].objects[0].data\n' +
      'print("CORNERS "+json.dumps([list(v.co.xy) for v in mesh.vertices]))';
    const { stdout } = await run(blender, ['--background', blend, '--python-expr', inspect], { timeout: 30_000 });
    const corners = JSON.parse(/^CORNERS (.+)$/mu.exec(stdout)[1]);
    for (const [x,y] of plan.lots[0].rings[0]) assert.ok(corners.some(([a,b]) => Math.hypot(a-x,b-y) < .01));
  });
  await t.test('a seeded coast and fictional buildings become a single offline flight game', async () => {
    const coast = new URL(await post(content + '/terrain', multipart({ mode: 'procedural', title: 'Glasswater coast',
      west: -500, south: -500, span: 1000, samples: 129, landform: 'coast', seed: 31416, scale: 320,
      elevationBase: 0, relief: 35, rights: 'Generated for the Glasswater flight demo' })), origin);
    const terrainVersion = coast.searchParams.get('tile');
    assert.ok(terrainVersion);
    const layout = { ...cityDefaults, columns: 8, rows: 7, north: 100, grade: 40, floorHeight: 3,
      title: 'Glasswater', terrainVersion };
    const preview = await send(path, multipart({ ...layout, operation: 'preview' }));
    const html = await preview.text();
    assert.equal(preview.status, 200, html.slice(-540));
    const previewKey = html.match(/name="previewKey" value="([0-9a-f]{64})"/u)[1];
    const plan = { ...layout, operation: 'generate', previewKey };
    const district = new URL(await post(path, multipart(plan)), origin);
    const cityVersion = district.hash.slice(6);
    const pinned = store.library.pinnedCity(project, cityVersion);
    const { summary } = pinned.receipt.source.generation;
    assert.ok(summary.water > 0 && summary.buildings > 40, JSON.stringify(summary));
    const streets = pinned.receipt.source.generation.streets;
    assert.ok(streets.blocked.water > 0 && streets.links.length > 0);
    assert.equal(streets.links.length + streets.blocked.water + streets.blocked.steep, 8 * 8 + 7 * 9);
    const [surface] = pinned.receipt.streets.models;
    assert.equal(surface.model, 'streets-1.glb');
    const conditions = { ...environmentDefaults, keyframes: environmentDefaults.keyframes.map((key, i) =>
      ({ ...key, visibility: [1600, 540, 1050, 1600][i] })) };
    const environmentPath = content + '/environment';
    const saved = new URL(await post(environmentPath, new URLSearchParams({ terrainVersion, cityVersion,
      title: 'Glasswater squall', waterUp: '0', launchEast: '0', launchNorth: '-350', waterSpan: '128',
      coastalWaves: 'yes', regionalWater: 'yes', woodland: 'yes', traffic: 'busy', timeline: JSON.stringify(conditions) })), origin);
    const env = store.library.environment(project, saved.searchParams.get('timeline'));
    assert.equal(env.geography.city.buildings, summary.buildings);
    assert.ok(env.geography.foliage.count > 0);
    const stage = await zipContents(Buffer.from(await (await download(env.kit_asset, env.kit_version)).arrayBuffer()));
    const traffic = env.geography.traffic;
    // The selected city and terrain can fall outside the recent pinned items.
    const restored = environmentPage({ id: project, ...projectFields }, true, [env], env, [], null, [], null);
    assert.match(restored, /data-city-tiles="" data-paved selected>Glasswater<\/option>/u);
    assert.match(restored, /<option value="busy" selected>Rush hour<\/option>/u);
    assert.equal(traffic.count, 48);
    assert.equal(hash(stage.get('traffic.glb')), traffic.fleetSha256);
    assert.equal(traffic.routes.length, 8);
    assert.equal(new Set(traffic.routes.flatMap(route => route.corners)).size, 32);
    const trafficSource = join(root, 'traffic-animation');
    await mkdir(trafficSource);
    for (const file of ['geography.json', 'environment.json', 'environment-kit.json', 'traffic.glb', 'import-traffic.py']) {
      await writeFile(join(trafficSource, file), stage.get(file));
    }
    const sourceCity = join(trafficSource, 'source.blend'), animated = join(trafficSource, 'baked.blend');
    await writeFile(sourceCity, Buffer.from(await (await download(pinned.asset_id, pinned.id)).arrayBuffer()));
    const bake = ['--background', '--disable-autoexec', sourceCity, '--python-exit-code', '1', '--python',
      join(trafficSource, 'import-traffic.py'), '--', join(trafficSource, 'geography.json'), animated, '13', '3'];
    await run(blender, bake, { timeout: 45_000, windowsHide: true });
    const inspect = `import bpy,json
scene = bpy.context.scene
scene.frame_set(1 + round(2 * scene.render.fps / scene.render.fps_base))
cars = bpy.data.collections["Editable Traffic"].objects
assert len(cars) == 48 and len({o.data.name for o in cars}) == 3
print("RIDE",json.dumps(list(cars["Taxi 001"].location)))`;
    const { stdout } = await run(blender, ['--background', '--disable-autoexec', animated, '--python-exit-code', '1',
      '--python-expr', inspect], { timeout: 30_000, windowsHide: true });
    const taxi = new Vector3(...JSON.parse(/^RIDE (.+)$/mu.exec(stdout)[1]));
    const { points, phase } = traffic.routes[0];
    const first = routePoint(points, trafficClock(conditions.keyframes, 15) + phase * points.at(-4), new Vector3());
    const originPoint = env.geography.placement;
    assert.ok(taxi.distanceTo(new Vector3(first.x + originPoint.east, originPoint.north - first.z, originPoint.up + first.y)) < .002);
    await assert.rejects(run(blender, bake, { timeout: 30_000, windowsHide: true }), /Command failed/u);
    const onStreet = streetClearance(streets);
    for (const { plants } of JSON.parse(stage.get('foliage.json')).groups) {
      for (const [kind, x, y, , size] of plants) assert.equal(onStreet(x, y, size * [.47, .67, .83][kind]), false);
    }
    const ferry = await post(environmentPath + '/' + env.id + '/browser', new URLSearchParams({
      label: 'Glasswater coastal rescue', atSea: 'rescue', portable: 'yes' }));
    const ferryBuild = store.revisionWebBuild(project, ferry.split('/').at(-2)).build;
    assert.ok(ferryBuild.provenance.files['rescue-buildings.bin']);
    for (const [format, data, suffix] of [
      ['unity', 'Assets/GameBrain/EnvironmentData/', '.bytes'],
      ['unreal', 'Content/GameBrainData/', '.bin']
    ]) {
      const response = await send(ferry + '/export?format=' + format);
      assert.equal(response.status, 200, format);
      const kit = await zipContents(Buffer.from(await response.arrayBuffer()));
      assert.deepEqual(JSON.parse(kit.get(data + 'scene.json')).rescue,
        { ...ferryBuild.provenance.rescue, moored: true, buildings: true, alternate: [] });
      for (const name of ['regional-water', 'rescue-buildings']) {
        assert.equal(hash(kit.get(data + name + suffix)), ferryBuild.provenance.files[name + '.bin']);
      }
    }
    const chart = await send(ferry.replace(/play$/u, 'rescue'));
    assert.equal(chart.status, 200);
    assert.match(await chart.text(), /Coastal rescue/u);
    t.diagnostic('Glasswater waterfront route · ' + JSON.stringify(ferryBuild.provenance.rescue.rafts));
    const screening = await post(environmentPath + '/' + env.id + '/browser', new URLSearchParams({
      label: 'Glasswater flight', flightGame: 'yes', portable: 'yes', courseTitle: 'Glasswater Run', coursePace: 'easy',
      courseGates: JSON.stringify([[-175,215],[-310,530],[-73,637],[171,595],[254,260],[0,0]]) }));
    const { build } = store.revisionWebBuild(project, screening.split('/').at(-2));
    assert.deepEqual(build.files.map(file => file.path), ['index.html']);
    const bytes = await readFile(join(root, 'web-builds', build.id, 'index.html'));
    assert.equal(hash(bytes), build.files[0].sha256);
    for (const [format, data, models] of [
      ['unity', 'Assets/GameBrain/EnvironmentData/', 'Assets/GameBrain/EnvironmentData/'],
      ['unreal', 'Content/GameBrainData/', 'Build/GameBrain/Input/']
    ]) {
      const response = await send(screening + '/export?format=' + format);
      assert.equal(response.status, 200, format);
      const projectFiles = await zipContents(Buffer.from(await response.arrayBuffer()));
      const { tiles, traffic: exportedTraffic } = JSON.parse(projectFiles.get(data + 'scene.json'));
      assert.deepEqual(exportedTraffic, traffic);
      assert.deepEqual(tiles.map(t => t.model), ['district.glb', surface.model]);
      assert.deepEqual(tiles[1], { ...tiles[0], model: surface.model, visualOnly: true });
      assert.equal(hash(projectFiles.get(models + surface.model)), surface.sha256);
      assert.equal(hash(projectFiles.get(models + 'traffic.glb')), traffic.fleetSha256);
    }
    if (page) {
      await page.goto(origin + screening);
      const game = page.frameLocator('iframe');
      await game.getByRole('heading', { name: 'Glasswater Run' }).waitFor();
      await game.getByRole('button', { name: 'Explore world' }).click();
      await game.getByRole('button', { name: 'Ride along' }).click();
      await game.getByRole('button', { name: 'Next car' }).click();
      await game.getByText('Van · Loop 1 · Car 2 of 48', { exact: true }).waitFor();
      await game.getByLabel('Weather time').fill('15');
      await game.getByLabel('Weather conditions').filter({ hasText: /15\.0 s · Rain 42/u }).waitFor();
      await game.getByRole('button', { name: 'Exit ride' }).click();
      await game.getByRole('button', { name: 'Flight time trial' }).click();
      await game.getByRole('button', { name: 'Start flight' }).click();
      await game.getByRole('button', { name: 'Pause' }).waitFor();
    }
    t.diagnostic(`Glasswater · ${summary.buildings} buildings · ${summary.water} wet sites excluded · ${streets.links.length} streets · ${streets.blocked.water} wet and ${streets.blocked.steep} steep links excluded · ${env.geography.foliage.count} plants · ${bytes.length} bytes`);
    const target = process.env.GAMEBRAIN_TEST_DISTRICT_HTML;
    if (target) await writeFile(target, bytes, { flag: 'wx' });
  });
  store.library.unpin(project, tile.kit_version);
  assert.equal((await send(path, cityForm())).status, 409);
  assert.deepEqual(await readdir(scratchRoot), []);
});
