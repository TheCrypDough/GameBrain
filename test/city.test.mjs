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
import { createCityIntake, citySettings } from '../src/city-intake.mjs';
import { createEarthIntake, earthRadius } from '../src/google-earth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';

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
  const server = createStudioServer({ store, accessKey: key, earth, terrain, city, libraryFiles, environmentScratchRoot: scratchRoot });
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
  await t.test('one regional import preserves a courtyard across the seam and exports the exact city to Weather and water', async () => {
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
  store.library.unpin(project, tile.kit_version);
  assert.equal((await send(path, cityForm())).status, 409);
  assert.deepEqual(await readdir(scratchRoot), []);
});
