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
import { buildCoastalWaveField, coastalWaveFile } from '../src/coastal-wave-field.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { environmentWaves, loadCoastalWaves, sampleCoastalWaves, sampleEnvironment, sampleWater } from '../src/environment-sampler.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';

const run = promisify(execFile);
const python = process.env.GAMEBRAIN_TEST_TERRAIN_PYTHON;
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const godot = process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const render = process.env.GAMEBRAIN_TEST_ENVIRONMENT_RENDER === '1';
const profile = { ...environmentDefaults, seed: 0, keyframes: environmentDefaults.keyframes.map((frame, index) => ({
  ...frame, waveHeight: index === 0 ? 1.4 : frame.waveHeight
})) };
const placement = { east: 0, north: 0, up: 0, span: 64 };

test('coastal waves follow finite-depth dispersion, conserve the offshore result, and cap shallow crests', () => {
  const waves = environmentWaves(profile.seed);
  const state = sampleEnvironment(profile, 8.5);
  const deepGrid = buildCoastalWaveField(profile, placement, () => -40);
  const deep = loadCoastalWaves(deepGrid.bytes, deepGrid.record);
  assert.deepEqual(sampleCoastalWaves(deep, 1.25, -2), [40, 0, 0, 0, 1, 1, 1]);
  assert.equal(sampleWater(profile, waves, state, 1.25, -2, deep), sampleWater(profile, waves, state, 1.25, -2));
  assert.throws(() => loadCoastalWaves(deepGrid.bytes.subarray(4), deepGrid.record), /Invalid coastal wave/u);

  const depth = 0.55;
  const shoal = buildCoastalWaveField(profile, placement, () => -depth);
  const field = loadCoastalWaves(shoal.bytes, shoal.record);
  const [wave] = waves;
  const ahead = sampleCoastalWaves(field, wave.east * 4, wave.north * 4);
  const behind = sampleCoastalWaves(field, wave.east * -4, wave.north * -4);
  const waveNumber = wave.waveNumber + (ahead[1] - behind[1]) / 8;
  assert.ok(waveNumber > wave.waveNumber * 1.5);
  assert.ok(Math.abs(waveNumber * Math.tanh(waveNumber * depth) - wave.waveNumber) < 0.001);

  const beach = buildCoastalWaveField(profile, placement, east => east * 0.14 - 2);
  const nearshore = loadCoastalWaves(beach.bytes, beach.record);
  const shallowEast = 13;
  const [shallowDepth, , , , gain] = sampleCoastalWaves(nearshore, shallowEast, 0);
  assert.ok(shallowDepth < 0.2 && shallowDepth > 0.17);
  assert.ok(gain > 1.14);
  for (let frame = 0; frame < 80; frame++) {
    const sample = sampleEnvironment(profile, frame * 0.12);
    assert.ok(Math.abs(sampleWater(profile, waves, sample, shallowEast, 0, nearshore)) <= 0.39 * shallowDepth + 1e-9);
    assert.equal(sampleWater(profile, waves, sample, 25, 0, nearshore), 0);
  }
});

async function readKit(bytes) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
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

test('Studio exports depth-aware surf and Godot matches the portable sampler from the packed scene', {
  skip: (!python || !blender) && 'Set native Blender and Rasterio Python.', timeout: 140_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-nearshore-test-'));
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera });
  const key = 'nearshore-studio-verification';
  const server = createStudioServer({ store, accessKey: key, terrain, libraryFiles, environmentScratchRoot: scratchRoot });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  const raster = join(root, 'sloping-shore.tif');
  const generate = `import math,numpy as n,rasterio as r,sys
step=180/(math.pi*6371010)
ground=((n.arange(200)[None,:]-100)*.14+(100-n.arange(200)[:,None])*.018-2).astype('float32')
transform=r.transform.from_origin(-100.5*step,100.5*step,step,step)
with r.open(sys.argv[1],'w',width=200,height=200,count=1,dtype='float32',crs='EPSG:4326',
 driver='GTiff',transform=transform) as d:
 d.write(ground,1)
`;
  await run(python, ['-I', '-B', '-c', generate, raster], { timeout: 15000 });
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
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key }))).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Nearshore surf', media: 'game', creator: 'Studio', description: 'Sloping shore verification' });
  const content = `/studio/projects/${project}/content`;
  const elevation = new FormData();
  const elevationFields = { title: 'Sloping seabed', latitude: '0', longitude: '0', west: '-48', south: '-48', span: '96', samples: '129',
    verticalDatum: 'Fixture still water', verticalOffset: '0', credit: 'Studio', rights: 'Test data' };
  for (const [name, value] of Object.entries(elevationFields)) elevation.set(name, value);
  elevation.set('elevation', new Blob([await readFile(raster)]), 'sloping-shore.tif');
  await post(content + '/terrain', elevation);
  const [tile] = store.library.pinnedTerrains(project);
  const path = content + '/environment';
  const fields = { title: 'Depth-aware surf build', terrainVersion: tile.id, timeline: JSON.stringify(profile), launchEast: '0', launchNorth: '0',
    waterUp: '0', waterSpan: '64', coastalWaves: 'yes' };
  let result;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + path + '?terrain=' + tile.id);
    await page.getByLabel('Environment title').fill(fields.title);
    await page.locator('summary').filter({ hasText: /^Timeline JSON$/u }).click();
    await page.getByLabel('Timeline JSON', { exact: true }).fill(fields.timeline);
    await page.getByLabel('Launch east (m)').fill('0');
    await page.getByLabel('Launch north (m)').fill('0');
    await page.getByLabel('Water patch width (m)').fill('64');
    await page.getByLabel('Depth-aware coastal waves').check();
    await page.getByRole('button', { name: 'Save environment and build kit' }).click();
    await page.getByRole('link', { name: 'Download Godot project' }).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(await page.getByLabel('Depth-aware coastal waves').isChecked(), true);
    result = new URL(page.url());
  } else result = await post(path, new URLSearchParams(fields));
  const build = store.library.environment(project, result.searchParams.get('timeline'));
  assert.equal(build.geography.terrain.sceneVersion, tile.id);
  assert.equal(build.geography.placement.coastalWaves, true);
  const response = await send(`/studio/library/assets/${build.kit_asset}/versions/${build.kit_version}/download`);
  assert.equal(response.status, 200);
  const kit = await readKit(Buffer.from(await response.arrayBuffer()));
  const bytes = kit.get(coastalWaveFile);
  const record = build.geography.coastalWaves;
  assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256);
  assert.equal(JSON.parse(kit.get('environment-kit.json')).runtimeSha256[coastalWaveFile], record.sha256);
  const coast = loadCoastalWaves(bytes, record);
  assert.ok(sampleCoastalWaves(coast, 12, 0)[0] > 0.2);
  assert.ok(sampleCoastalWaves(coast, 20, 0)[0] < 0);
  if (!godot) return;
  const engine = join(root, 'engine');
  await mkdir(engine);
  for (const [name, data] of kit) await writeFile(join(engine, name), data);
  const opts = { timeout: 40000, windowsHide: true };
  await run(godot, ['--headless', '--path', engine, '--editor', '--import', '--quit'], opts);
  const pack = join(root, 'surf.pck');
  const preset = process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop';
  await run(godot, ['--headless', '--path', engine, '--export-pack', preset, pack], opts);
  const script = join(root, 'wave-check.gd');
  await writeFile(script, `extends SceneTree

func _initialize():
    call_deferred("verify")

func verify():
    var stage = load("res://environment.tscn").instantiate()
    root.add_child(stage)
    if stage.sampler == null or stage.sampler.coastal_phase == null:
        quit(1)
        return
    var samples := []
    for time in [0.0, 8.5, 15.0, 36.0]:
        var state = stage.sampler.sample(time)
        for point in [Vector2(-25.0, -4.25), Vector2.ZERO, Vector2(12.37, 3.1), Vector2(20.0, -2.0)]:
            samples.append([time, point.x, point.y, stage.sampler.water(state, point)])
    print("COAST_SAMPLES " + JSON.stringify(samples))
    quit()
`);
  const { stdout, stderr } = await run(godot, ['--headless', '--main-pack', pack, '--script', script], opts);
  assert.doesNotMatch(stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const output = JSON.parse(/^COAST_SAMPLES (.+)$/mu.exec(stdout)[1]);
  const waves = environmentWaves(profile.seed);
  for (const [time, east, north, height] of output) {
    const expected = sampleWater(profile, waves, sampleEnvironment(profile, time), east, north, coast);
    assert.ok(Math.abs(height - expected) < 0.0003, `Godot ${height}, portable ${expected} at (${east}, ${north}) m and ${time} s.`);
  }
  const smoke = await run(godot, ['--headless', '--main-pack', pack, '--script', join(engine, 'smoke.gd')], opts);
  assert.doesNotMatch(smoke.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const proof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(smoke.stdout)[1]);
  assert.ok(Math.abs(proof.buoyHeight - proof.waterHeight) < 0.28);
  t.diagnostic(`Packed Godot coast · ${output.length} sampler comparisons · buoy ${(proof.buoyHeight - proof.waterHeight).toFixed(3)} m above the local wave`);

  if (render) {
    const gpu = join(root, 'wave-gpu.gd');
    await writeFile(gpu, `extends SceneTree

func _initialize():
    call_deferred("verify")

func verify():
    var stage = load("res://environment.tscn").instantiate()
    root.add_child(stage)
    stage.process_mode = Node.PROCESS_MODE_DISABLED
    stage.clock = 8.5
    stage.update_environment(0.0)
    var raw := FileAccess.get_file_as_string("res://water.gdshader")
    var shader := Shader.new()
    shader.code = raw.split("\\nvoid vertex()", true, 1)[0] \\
        .replace("shader_type spatial;", "shader_type canvas_item;") \\
        .replace("render_mode cull_disabled, diffuse_burley, specular_schlick_ggx, world_vertex_coords;", "render_mode unshaded;") + """
uniform vec2 probe;
void fragment() {
    vec3 amplitudes = (wave_height * shares + vec3(0.0, 0.0, wind_chop)) * 0.5;
    float height = coastal_surface(probe, amplitudes).x;
    float code = floor(clamp((height + 8.0) / 16.0, 0.0, 1.0) * 65535.0 + 0.5);
    COLOR = vec4(floor(code / 256.0) / 255.0, mod(code, 256.0) / 255.0, 0.0, 1.0);
}
"""
    var material := ShaderMaterial.new()
    material.shader = shader
    for item in ["wave_height", "wind_chop", "shares", "wave_a", "wave_b", "wave_c", "phase_offsets",
            "time_seconds", "water_drift", "coastal_span", "coastal_width", "coastal_phase", "coastal_gain"]:
        material.set_shader_parameter(item, stage.water_material.get_shader_parameter(item))
    var layer := CanvasLayer.new()
    layer.layer = 5
    root.add_child(layer)
    var rect := ColorRect.new()
    rect.material = material
    layer.add_child(rect)
    rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    var values := []
    for point in [Vector2(-25.0, -4.25), Vector2.ZERO, Vector2(12.37, 3.1), Vector2(20.0, -2.0)]:
        material.set_shader_parameter("probe", point)
        await process_frame
        await RenderingServer.frame_post_draw
        var pixel := root.get_texture().get_image().get_pixel(20, 20)
        var code := roundi(pixel.r * 255.0) * 256 + roundi(pixel.g * 255.0)
        values.append([point.x, point.y, float(code) * 16.0 / 65535.0 - 8.0])
    print("COAST_SHADER " + JSON.stringify(values))
    quit()
`);
    const { stdout: gpuOut, stderr: gpuErr } = await run(godot, ['--path', engine, '--rendering-method', 'gl_compatibility',
      '--audio-driver', 'Dummy', '--resolution', '160x120', '--position', '-2000,-2000', '--script', gpu], opts);
    assert.doesNotMatch(gpuErr, /^(?:SCRIPT ERROR|SHADER ERROR|ERROR):/mu);
    const pixels = JSON.parse(/^COAST_SHADER (.+)$/mu.exec(gpuOut)[1]);
    let maximumError = 0;
    for (const [east, north, height] of pixels) {
      const expected = sampleWater(profile, waves, sampleEnvironment(profile, 8.5), east, north, coast);
      const error = Math.abs(height - expected);
      maximumError = Math.max(maximumError, error);
      assert.ok(error < 0.0015, `Shader ${height}, portable ${expected} at (${east}, ${north}) m.`);
    }
    t.diagnostic(`Rendered shader · ${pixels.length} positioned comparisons · maximum error ${maximumError.toFixed(6)} m`);
  }
});
