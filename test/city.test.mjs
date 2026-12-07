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
import yauzl from 'yauzl';
import { createCityIntake, citySettings } from '../src/city-intake.mjs';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';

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
  timeout: 120_000, skip: (!blender || !python) && 'Set native Blender and a Python environment with Rasterio and Shapely.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-city-test-'));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const earth = createEarthIntake({ executable: blender, scratchRoot });
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera });
  const city = createCityIntake({ python, blender, scratchRoot, libraryFiles, loadTerrain: store.library.pinnedTerrain });
  const key = 'city-studio-verification-access';
  const server = createStudioServer({ store, accessKey: key, earth, terrain, city, libraryFiles });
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
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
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
  store.library.unpin(project, tile.kit_version);
  assert.equal((await send(path, cityForm())).status, 409);
  assert.deepEqual(await readdir(scratchRoot), []);
});
