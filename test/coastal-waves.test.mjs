import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { buildCoastalWaveField, coastalWaveFile } from '../src/coastal-wave-field.mjs';
import { buildRegionalWater } from '../src/regional-water.mjs';
import { checkMoorings, coastalCourse, coastalWaters } from '../src/coastal-rescue.mjs';
import { guideRescue, launchHull, rescueRun } from '../src/environment/three/launch-physics.mjs';
import { rehearseRescue } from '../src/rescue-rehearsal.mjs';
import { seaInputs } from '../src/flight-source.mjs';
import { loadRegionalWater, sampleRegionalDepth } from '../src/environment-sampler.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { environmentWaves, loadCoastalWaves, sampleCoastalWaves, sampleEnvironment, sampleWater } from '../src/environment-sampler.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createTerrainIntake } from '../src/terrain-intake.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';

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

test('coastal rescues turn around shoals, reject stranded crews and use speed over ground at the mooring', async () => {
  const bounds = { westMeters: -90, eastMeters: 90, southMeters: -45, northMeters: 100, metersPerSample: 1 };
  function basin(height) {
    const field = buildRegionalWater(bounds, placement, 0, height);
    return coastalWaters({ regionalWater: field.record }, field.bytes);
  }
  const waters = basin((x, n) => x >= 36 && x <= 44 ? -.23 : n > 29 && x > -12 ? 3 : -4);
  const rules = coastalCourse(waters);
  assert.deepEqual(coastalCourse(waters), rules);
  assert.equal(rules.rafts.length, 3);
  assert.equal(checkMoorings(waters, rules), rules);
  for (const raft of [{ x: 1, z: -37 }, { x: 47, z: 0 }, { x: -89, z: 0 }]) {
    assert.throws(() => checkMoorings(waters, { rafts: [raft] }), /crew 1/u);
  }
  assert.throws(() => coastalCourse(basin((x, n) => x * x + n * n < 225 ? -2 : 3)), /20 m rescue/u);
  assert.throws(() => basin(x => Math.abs(x) < 2 ? -2 : 3), /deeper water/u);
  const current = { currentEast: 4, currentNorth: 1 };
  const boat = launchHull(0, 0, 0);
  const run = rescueRun(0, 0, { ...rules, rafts: [{ x: 1, z: 0 }] }, true);
  boat.vx = 4;
  guideRescue(run, boat, current, .6);
  assert.equal(run.aboard, 0);
  boat.vx = 0; boat.speed = 4;
  guideRescue(run, boat, current, .6);
  assert.equal(run.aboard, 1);
  assert.deepEqual(run.rafts, [{ x: 1, z: 0 }]);
  const { runs, summary } = await rehearseRescue({ profile, waters, rules, second: environmentDefaults }, { trace: true });
  assert.equal(summary.moored, true);
  assert.equal(runs.length, 4);
  for (const { track } of runs) assert.ok(track.every(p => p[4] === 0 && p[5] === 0 && waters.afloat(p[1], -p[2])));
});

test('regional water follows the launch basin, blocks dry ridges and never wraps rows or cuts corners', () => {
  const bounds = { westMeters: -64, eastMeters: 96, southMeters: -36, northMeters: 44, metersPerSample: 2 };
  const origin = { east: -14, north: 16 };
  const ground = (east, north) => east === 0 || (east === -2 && north !== 8) || (east === 2 && north === 8)
    ? 12 : 6 + north / 32;
  const { bytes, record, depthAt } = buildRegionalWater(bounds, origin, 10, ground);
  assert.equal(record.columns, 81);
  assert.equal(record.rows, 41);
  assert.deepEqual(buildRegionalWater(bounds, origin, 10, ground).bytes, bytes);
  assert.equal(depthAt(-14, 15), 4 - 15 / 32);
  assert.equal(depthAt(-64, -36), 4 + 36 / 32);
  assert.equal(depthAt(-10, 44), 4 - 44 / 32);
  assert.equal(depthAt(-65, -36), 0);
  assert.equal(depthAt(96, 44), 0);
  assert.equal(depthAt(0, 8), -2);
  assert.equal(depthAt(4, 8), 0);
  const diagonal = buildRegionalWater(bounds, origin, 10, (x, y) => (x <= -14 && y <= 16) || (x > -14 && y > 16) ? 5 : 12);
  assert.equal(diagonal.depthAt(-12, 18), 0);
  const channel = buildRegionalWater(bounds, origin, 10, (x, y) => y === 8 ? 5 : ground(x, y));
  assert.ok(channel.depthAt(96, 44) > 0);
  assert.throws(() => buildRegionalWater(bounds, origin, 10, () => 11), /cannot resolve/u);
  assert.throws(() => buildRegionalWater(bounds, origin, 10, () => NaN), /beyond/u);
  assert.throws(() => loadRegionalWater(bytes.subarray(4), record), /Invalid/u);
  assert.throws(() => loadRegionalWater(bytes, { ...record, columns: 2049 }), /Invalid/u);
});

test('waves cross the coastal boundary continuously and obey regional depth outside the launch patch', () => {
  const bounds = { westMeters: -120, eastMeters: 120, southMeters: -60, northMeters: 60, metersPerSample: 2 };
  const ground = east => east < 60 ? -1 : east < 100 ? -0.25 : 5;
  const field = buildRegionalWater(bounds, placement, 0, ground);
  const region = loadRegionalWater(field.bytes, field.record);
  const patch = buildCoastalWaveField(profile, placement, ground);
  const coast = loadCoastalWaves(patch.bytes, patch.record);
  const waves = environmentWaves(profile.seed);
  assert.equal(sampleRegionalDepth(region, 80, 0), 0.25);
  let motion = 0;
  for (let t = 0; t < 10; t += 0.125) {
    const state = sampleEnvironment(profile, t);
    const level = east => sampleWater(profile, waves, state, east, 0, coast, region);
    for (const edge of [25.6, 32]) assert.ok(Math.abs(level(edge - 1e-5) - level(edge + 1e-5)) < 1e-4);
    assert.equal(level(110), 0);
    assert.equal(level(80), sampleWater(profile, waves, state, 80, 0, null, region));
    assert.ok(Math.abs(level(80)) <= 0.39 * 0.25);
    motion = Math.max(motion, Math.abs(level(80)));
  }
  assert.ok(motion > 0.03);
});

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
  skip: (!python || !blender) && 'Set native Blender and Rasterio Python.', timeout: 200_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-nearshore-test-'));
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const terrain = createTerrainIntake({ python, blender, scratchRoot, libraryFiles, loadCamera: store.library.pinnedEarthCamera });
  const key = 'nearshore-studio-verification';
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const server = createStudioServer({ store, accessKey: key, terrain, libraryFiles, webBuilds, environmentScratchRoot: scratchRoot });
  let browser, page;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  const raster = join(root, 'sloping-shore.tif');
  const generate = `import math,numpy as n,rasterio as r,sys
step=180/(math.pi*6371010)
ground=((n.arange(300)[None,:]-150)*.14+(100-n.arange(200)[:,None])*.018-2).astype('float32')
transform=r.transform.from_origin(-150.5*step,100.5*step,step,step)
with r.open(sys.argv[1],'w',width=300,height=200,count=1,dtype='float32',crs='EPSG:4326',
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
  const elevationFields = { title: 'Sloping seabed', latitude: '0', longitude: '0', west: '-132', south: '-48', span: '96', samples: '129',
    tileColumns: '2', tileRows: '1',
    verticalDatum: 'Fixture still water', verticalOffset: '0', credit: 'Studio', rights: 'Test data' };
  for (const [name, value] of Object.entries(elevationFields)) elevation.set(name, value);
  elevation.set('elevation', new Blob([await readFile(raster)]), 'sloping-shore.tif');
  const layout = await post(content + '/terrain', elevation);
  const [west, east] = layout.searchParams.getAll('region');
  const tile = store.library.pinnedTerrain(project, east);
  const path = content + '/environment';
  const fields = { title: 'Depth-aware surf build', terrainVersion: tile.id, timeline: JSON.stringify(profile), launchEast: '0', launchNorth: '0',
    waterUp: '0', waterSpan: '64', coastalWaves: 'yes', regionalWater: 'yes', adjacentTerrain1: west };
  let result;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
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
    await page.getByLabel('Extend water across connected terrain').check();
    await page.getByText('Extend the landscape').click();
    await page.locator(`[data-landscape-tile="${west}"]`).check();
    await page.getByRole('button', { name: 'Save environment and build kit' }).click();
    await page.getByRole('link', { name: 'Download Godot project' }).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(await page.getByLabel('Depth-aware coastal waves').isChecked(), true);
    assert.equal(await page.getByLabel('Extend water across connected terrain').isChecked(), true);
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
  const region = loadRegionalWater(kit.get('regional-water.bin'), build.geography.regionalWater);
  const coast = loadCoastalWaves(bytes, record);
  assert.ok(sampleCoastalWaves(coast, 12, 0)[0] > 0.2);
  assert.ok(sampleCoastalWaves(coast, 20, 0)[0] < 0);
  assert.equal(region.width, 192);
  if (page) {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
    const revision = await post(path + '/' + build.id + '/browser', new URLSearchParams({ label: 'Cross the seam' }));
    await page.goto(revision.href);
    const game = page.frameLocator('iframe');
    const position = game.getByLabel('Player position');
    await game.getByLabel('Weather time').fill('0');
    await game.locator('canvas[tabindex]').focus();
    await page.keyboard.down('ArrowLeft');
    await position.filter({ hasText: /East -4\d\./u }).waitFor({ timeout: 45_000 });
    await page.keyboard.up('ArrowLeft');
    t.diagnostic('Crossed the streamed seam at -36 m and reached ' + await position.textContent());
    await game.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.keyboard.down('ArrowRight');
    await position.filter({ hasText: /East 12\./u }).waitFor({ timeout: 20_000 });
    // Hold long enough to pass the dry shoreline if the depth and terrain checks fail.
    await position.evaluate(async () => {
      for (let i = 0; i < 65; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    });
    await page.keyboard.up('ArrowRight');
    assert.match(await position.textContent(), /East 1[23]\./u);
    await game.getByRole('button', { name: 'Pilot boat' }).tap();
    await game.getByText('Heading', { exact: true }).waitFor();
    await game.locator('canvas[tabindex]').focus();
    await page.keyboard.down('ArrowRight');
    // The heading can sweep through ten degrees between locator retries.
    // Read it on animation frames and release the wheel before the boat coasts east.
    const helm = await game.locator('#aboard').elementHandle();
    const player = await helm.ownerFrame();
    await player.waitForFunction(dial => /^08\d°/u.test(dial.textContent), helm, { timeout: 18_000 });
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowUp');
    await game.getByText(/Shallow water/u).waitFor({ timeout: 22_000 });
    await page.keyboard.up('ArrowUp');
    const stopped = await position.textContent();
    t.diagnostic('Boat stopped at the sloping shore · ' + stopped);
    assert.match(stopped, /East (?:[89]|1[012])\./u);
    await page.keyboard.down('ArrowDown');
    await position.filter({ hasText: /East [1-6]\./u }).waitFor({ state: 'attached', timeout: 15_000 });
    await page.keyboard.up('ArrowDown');
    await game.getByRole('button', { name: 'Boat tools' }).tap();
    await game.getByRole('button', { name: 'Leave boat' }).tap();
    await game.getByRole('button', { name: 'Fly over' }).waitFor();
    assert.deepEqual(errors, []);
    await page.goto('about:blank');
  }
  const launch = await post(path + '/' + build.id + '/browser', new URLSearchParams({ label: 'Launch at the seam', atSea: 'yes' }));
  assert.equal((await send(launch.pathname.replace(/play$/u, 'rescue'))).status, 404);
  const native = await send(launch.pathname + '/export?format=godot');
  assert.equal(native.status, 200);
  const boat = await readKit(Buffer.from(await native.arrayBuffer()));
  assert.equal(boat.has('raft.glb'), false);
  assert.deepEqual(JSON.parse(boat.get('launch.json')).rafts, []);
  assert.deepEqual(boat.get('terrain-credits.txt'), kit.get('terrain-credits.txt'));
  assert.equal(JSON.parse(boat.get('launch-build.json')).credit, store.library.pinnedEnvironment(project, build.id).kit.credit);
  for (const name of ['geography.json', 'regional-water.bin', coastalWaveFile, 'terrain.glb', 'shore.gdshader', 'shore.gdshaderinc']) {
    assert.ok(boat.has(name), name);
    assert.deepEqual(boat.get(name), kit.get(name));
  }
  const rescue = await post(path + '/' + build.id + '/browser', new URLSearchParams({
    label: 'Crews along the bank', atSea: 'rescue', portable: 'yes' }));
  const chart = rescue.pathname.replace(/play$/u, 'rescue');
  const original = store.revisionWebBuild(project, rescue.pathname.split('/').at(-2)).build;
  const inputs = await seaInputs(original, webBuilds);
  assert.equal(inputs.rules.rafts.length, 3);
  assert.deepEqual(inputs.waters.region.data.byteLength, region.data.byteLength);
  assert.ok(inputs.waters.coast);
  const fingerprint = webBuildFingerprint(original);
  const edit = { crews: '1', east0: '24', north0: '0', radius: '6', speed: '3', hold: '.45',
    operation: 'save', label: 'Across the tile seam', fingerprint };
  const dry = await send(chart, new URLSearchParams(edit));
  assert.equal(dry.status, 400);
  assert.match(await dry.text(), /deep water connected/u);
  edit.east0 = '-45';
  const updated = await post(chart, new URLSearchParams(edit));
  const saved = store.revisionWebBuild(project, updated.pathname.split('/').at(-2)).build;
  assert.equal(saved.rescueParent.fingerprint, fingerprint);
  assert.deepEqual(saved.provenance.rescue.rafts, [{ x: -45, z: 0 }]);
  assert.deepEqual(saved.provenance.files, original.provenance.files);
  const rerun = await rehearseRescue(await seaInputs(saved, webBuilds));
  assert.equal(rerun.summary.finishes, 2);
  const savedPlayer = updated.pathname.replace(/rescue$/u, 'play');
  if (page) {
    await page.goto(updated.href);
    await page.locator('input[name=east0]').fill('24');
    assert.match(await page.locator('input[name=east0]').evaluate(input => input.validationMessage), /blue water/u);
    await page.locator('input[name=east0]').fill('-45');
    assert.equal(await page.locator('input[name=east0]').evaluate(input => input.validationMessage), '');
    await page.getByRole('button', { name: 'Place on chart' }).tap();
    const map = page.locator('[data-rescue] canvas');
    await map.scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await map.tap({ position: { x: 5, y: 145 } });
    await page.getByText(/Too shallow or disconnected/u).waitFor();
    await page.goto(origin + savedPlayer);
    const game = page.frameLocator('iframe');
    await game.locator('#aboard').filter({ hasText: '0 / 1' }).waitFor();
    await game.locator('canvas[tabindex]').focus();
    await page.keyboard.down('ArrowUp');
    await game.locator('#knots').filter({ hasText: /[3-9]\./u }).waitFor();
    await page.keyboard.up('ArrowUp');
    await page.close();
  }
  const packed = await send(savedPlayer + '/export?format=godot');
  assert.equal(packed.status, 200);
  const rescueKit = await readKit(Buffer.from(await packed.arrayBuffer()));
  assert.ok(rescueKit.has('raft.glb'));
  assert.match(rescueKit.get('helm.gd').toString(), /"GROUND SPEED" if hull\.rules\.get\("moored", false\) else "WATER SPEED"/u);
  assert.deepEqual(JSON.parse(rescueKit.get('launch.json')), { ...saved.provenance.rescue, moored: true });
  for (const [format, data, suffix] of [
    ['unity', 'Assets/GameBrain/EnvironmentData/', '.bytes'],
    ['unreal-preview', 'Content/GameBrainData/', '.bin']
  ]) {
    const zip = await send(savedPlayer + '/export?format=' + format);
    assert.equal(zip.status, 200);
    const kit = await readKit(Buffer.from(await zip.arrayBuffer()));
    const { rescue } = JSON.parse(kit.get(data + 'scene.json'));
    assert.deepEqual(rescue.rafts, saved.provenance.rescue.rafts);
    assert.ok(rescue.moored && !rescue.buildings);
    for (const name of ['regional-water', 'coastal-waves'])
      assert.deepEqual(kit.get(data + name + suffix), rescueKit.get(name + '.bin'));
  }
  const pinned = store.library.pinnedEnvironment(project, build.id);
  store.library.unpin(project, build.id);
  const replay = await send(chart + '?format=html');
  assert.equal(replay.status, 200);
  assert.match(await replay.text(), /Coastal rescue/u);
  assert.equal((await send(savedPlayer + '/export?format=godot')).status, 409);
  store.library.pin(project, pinned.timeline.asset_id, build.id);
  if (!godot) return;
  const basin = join(root, 'basin');
  await mkdir(basin);
  for (const [name, data] of boat) {
    assert.match(name, /^[\w.-]+$/u);
    await writeFile(join(basin, name), data);
  }
  const checkLaunch = fileURLToPath(new URL('./fixtures/godot-launch.gd', import.meta.url));
  const mission = join(root, 'mission');
  await mkdir(mission);
  for (const [name, data] of rescueKit) {
    assert.match(name, /^[\w.-]+$/u);
    await writeFile(join(mission, name), data);
  }
  const played = await run(godot, ['--headless', '--path', mission, '--script', checkLaunch], { timeout: 30000, windowsHide: true });
  assert.doesNotMatch(played.stdout + played.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const pickup = JSON.parse(/^LAUNCH_RESULT (.+)$/mu.exec(played.stdout)[1]);
  assert.deepEqual(pickup.crews, [0, 1]);
  assert.ok(pickup.moored && pickup.restore && pickup.finish > 0);
  t.diagnostic('Godot rescued the moored crew across the tile seam in ' + pickup.finish.toFixed(2) + ' s');
  const pilot = await run(godot, ['--headless', '--path', basin, '--script', checkLaunch], { timeout: 30000, windowsHide: true });
  assert.doesNotMatch(pilot.stdout + pilot.stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const crossing = JSON.parse(/^LAUNCH_RESULT (.+)$/mu.exec(pilot.stdout)[1]);
  assert.equal(crossing.rafts, 0);
  assert.ok(crossing.dry > 1000 && crossing.wet > 100 && crossing.leaks === 0 && crossing.breakers > 0, JSON.stringify(crossing));
  t.diagnostic(`Godot wake · ${crossing.wet} active cells, ${crossing.breakers} with foam in <8 cm, ${crossing.leaks} leaks across ${crossing.dry} dry cells`);
  assert.ok(crossing.stopped && crossing.bank > 8 && crossing.bank < 13 && crossing.west < -40, JSON.stringify(crossing));
  t.diagnostic(`Native launch stopped at ${crossing.bank.toFixed(2)} m east and reversed across the seam to ${crossing.west.toFixed(2)} m east`);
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
    if stage.sampler == null or stage.sampler.coastal_phase == null or stage.sampler.regional_bed == null:
        quit(1)
        return
    var samples := []
    for time in [0.0, 8.5, 15.0, 36.0]:
        var state = stage.sampler.sample(time)
        for point in [Vector2(-41.5, -2.0), Vector2(-29.0, 0.0), Vector2(-25.0, -4.25), Vector2.ZERO, Vector2(12.37, 3.1), Vector2(20.0, -2.0)]:
            samples.append([time, point.x, point.y, stage.sampler.water(state, point)])
    stage.holding = true
    for frame in range(300):
        await process_frame
        if stage.terrain.terrain_count == 2:
            break
    stage.float_body.position = Vector3(-40.0, 0.1, 0.0)
    for frame in range(100):
        await physics_frame
    var pos: Vector3 = stage.float_body.position
    var focus: Vector2 = stage.water_material.get_shader_parameter("water_focus")
    if pos.x > -35.0 or absf(pos.y) > 1.5 or absf(focus.x - pos.x) > 0.1 or absf(stage.view_camera.position.x - stage.buoy_view.origin.x - pos.x) > 0.1:
        printerr("The buoy lost support or the camera outside the launch patch.")
        quit(1)
        return
    print("COAST_SAMPLES " + JSON.stringify(samples))
    quit()
`);
  const { stdout, stderr } = await run(godot, ['--headless', '--main-pack', pack, '--script', script], opts);
  assert.doesNotMatch(stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const output = JSON.parse(/^COAST_SAMPLES (.+)$/mu.exec(stdout)[1]);
  const waves = environmentWaves(profile.seed);
  for (const [time, east, north, height] of output) {
    const expected = sampleWater(profile, waves, sampleEnvironment(profile, time), east, north, coast, region);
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
    float height = mapped_surface(probe, amplitudes).x;
    float code = floor(clamp((height + 8.0) / 16.0, 0.0, 1.0) * 65535.0 + 0.5);
    COLOR = vec4(floor(code / 256.0) / 255.0, mod(code, 256.0) / 255.0, 0.0, 1.0);
}
"""
    var material := ShaderMaterial.new()
    material.shader = shader
    for item in ["wave_height", "wind_chop", "shares", "wave_a", "wave_b", "wave_c", "phase_offsets",
            "regional_enabled", "regional_bed", "water_rect", "coastal_enabled",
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
    material.set_shader_parameter("water_focus", Vector2.ZERO)
    for point in [Vector2(-108.0, 4.0), Vector2(-61.0, 0.0), Vector2(-41.5, -2.0), Vector2(-29.0, 0.0), Vector2(-25.0, -4.25), Vector2.ZERO, Vector2(12.37, 3.1), Vector2(20.0, -2.0)]:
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
      const ratio = Math.max(0, Math.min(1, (Math.hypot(east, north) - 32) / 58));
      const expected = sampleWater(profile, waves, sampleEnvironment(profile, 8.5), east, north, coast, region)
        * (1 - ratio * ratio * (3 - 2 * ratio));
      const error = Math.abs(height - expected);
      maximumError = Math.max(maximumError, error);
      assert.ok(error < 0.0015, `Shader ${height}, portable ${expected} at (${east}, ${north}) m.`);
    }
    t.diagnostic(`Rendered shader · ${pixels.length} positioned comparisons · maximum error ${maximumError.toFixed(6)} m`);
  }
});
