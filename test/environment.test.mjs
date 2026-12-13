import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { Vector3 } from 'three';
import yauzl from 'yauzl';
import { environmentDefaults, environmentInput } from '../src/environment-kit.mjs';
import { environmentWaves, sampleEnvironment, sampleWater, sampleWind, stormCoverage, stormDefaults,
  stormFlash, stormStrike } from '../src/environment-sampler.mjs';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { clothSimulation } from '../src/environment/three/live-cloth.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const godot = process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const render = process.env.GAMEBRAIN_TEST_ENVIRONMENT_RENDER === '1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const title = 'Lantern harbor';

async function extract(buffer, target) {
  const archive = await promisify(yauzl.fromBuffer)(buffer, { lazyEntries: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      assert.match(entry.fileName, /^[\w.-]+$/u);
      assert.equal(files.has(entry.fileName), false);
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const parts = [];
      for await (const part of stream) parts.push(part);
      const contents = Buffer.concat(parts);
      await writeFile(join(target, entry.fileName), contents);
      files.set(entry.fileName, contents);
    }
  } finally { archive.close(); }
  return files;
}

test('weather sampling interpolates vector components and advects waves continuously after the final key', () => {
  const profile = structuredClone(environmentDefaults);
  const weights = environmentWaves(profile.seed);
  const before = sampleEnvironment(profile, 50 - 1e-5);
  const at = sampleEnvironment(profile, 50);
  const after = sampleEnvironment(profile, 50 + 1e-5);
  assert.equal(at.driftEast, 28.5);
  assert.ok(before.driftEast < at.driftEast && at.driftEast < after.driftEast);
  assert.ok(Math.abs((after.driftEast - at.driftEast) / 1e-5 - 0.15) < 1e-8);
  assert.notEqual(sampleWater(profile, weights, at, 2, 1), sampleWater(profile, weights, after, 2, 1));
  const mid = sampleEnvironment(profile, 7.5);
  assert.equal(mid.rain, 21);
  assert.equal(mid.visibility, 132);
  assert.ok(mid.windNorth > 0, 'signed wind changes direction smoothly');
  assert.ok(mid.waveHeight > 0.8);
  assert.ok(mid.windChop > 0);
  profile.keyframes[1].at = 0;
  assert.throws(() => environmentInput({ title, timeline: JSON.stringify(profile) }), /successive keyframes/u);
  profile.keyframes[1].at = 15;
  profile.keyframes[1].rain = -1;
  assert.throws(() => environmentInput({ title, timeline: JSON.stringify(profile) }), /rain must be between/u);
  const reversal = { ...environmentDefaults, keyframes: [
    { ...environmentDefaults.keyframes[0], windEast: 0, windNorth: 1, gust: 10 },
    { ...environmentDefaults.keyframes[0], at: 2, windEast: 0, windNorth: -1, gust: 10 }
  ] };
  const turning = [0.999, 1, 1.001].map(time => sampleEnvironment(reversal, time));
  assert.deepEqual(turning.map(state => state.windEast), [0, 0, 0]);
  assert.equal(turning[1].windNorth, 0);
  assert.ok(turning[0].windNorth > 0 && turning[0].windNorth < 0.02);
  assert.ok(turning[2].windNorth < 0 && turning[2].windNorth > -0.02);
});

test('local gusts travel with the wind, have lateral turbulence, and fade through calm', () => {
  const constant = { ...environmentDefaults.keyframes[0], windEast: 8, windNorth: -3, gust: 15 };
  const profile = { ...environmentDefaults, keyframes: [constant, { ...constant, at: 10 }] };
  const east = 986.5;
  const north = -1732.4;
  const start = sampleWind(profile, sampleEnvironment(profile, 0), east, north);
  assert.ok(Math.abs(start.north * constant.windEast - start.east * constant.windNorth) > 0.01);
  assert.notDeepEqual(start, sampleWind(profile, sampleEnvironment(profile, 0), east + 12, north));
  // The authored wind still transports gusts after the last keyframe.
  assert.deepEqual(start, sampleWind(profile, sampleEnvironment(profile, 17), east + 8 * 17, north - 3 * 17));
  profile.keyframes[1] = { ...constant, at: 10, windEast: -8, windNorth: 3 };
  const stop = sampleEnvironment(profile, 5);
  assert.ok(Math.hypot(...Object.values(sampleWind(profile, stop, east, north))) === 0);
  assert.equal(stop.windDriftEast, 20);
  assert.equal(stop.windDriftNorth, -7.5);
  for (const time of [4.999, 5.001]) {
    assert.ok(Math.hypot(...Object.values(sampleWind(profile, sampleEnvironment(profile, time), east, north))) < 0.025);
  }
});

test('storm settings preserve old profiles and trigger seeded flashes only during rain', () => {
  const original = structuredClone(environmentDefaults);
  const profile = { ...original, storm: { ...stormDefaults } };
  const input = weather => environmentInput({ title, timeline: JSON.stringify(weather) }).profile;
  assert.deepEqual(input(original), original);
  assert.deepEqual(input(profile), profile);
  assert.throws(() => input({ ...profile, storm: { ...stormDefaults, base: 10 } }), /Storm base/u);
  assert.throws(() => input({ ...profile, storm: { ...stormDefaults, thunder: 'true' } }), /true or false/u);
  assert.ok(stormCoverage(profile.storm, sampleEnvironment(profile, 15)) > 0.8);
  const strike = stormStrike(profile, 1);
  assert.deepEqual(stormStrike(profile, 1), strike);
  assert.notDeepEqual(stormStrike({ ...profile, seed: 7 }, 1), strike);
  assert.equal(stormFlash(strike, strike.time - 0.001), 0);
  assert.ok(stormFlash(strike, strike.time + 0.16) > stormFlash(strike, strike.time + 0.09));
  assert.equal(stormFlash(strike, strike.time + 0.5), 0);
  assert.equal(stormStrike(profile, 12), null);
  assert.equal(stormStrike({ ...profile, storm: { ...stormDefaults, thunder: false } }, 1), null);
});

test('Studio previews, pins and reopens the exact portable environment and playable Godot kit', { timeout: 100_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-environment-test-'));
  const scratch = join(root, 'scratch');
  const library = join(root, 'library');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const sessionKey = 'weather-private-verification-key';
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const server = createStudioServer({ store, accessKey: sessionKey, libraryFiles, environmentScratchRoot: scratch, webBuilds });
  let browser;
  let page;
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
  function send(path, body, { anonymous = false, from = origin } = {}) {
    return fetch(origin + path, { method: body ? 'POST' : 'GET', body, redirect: 'manual',
      headers: { Origin: from, Cookie: anonymous ? '' : cookie } });
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key: sessionKey }))).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Harbor', media: 'film', creator: 'Studio', description: 'Environment trial' });
  const other = store.createProject({ title: 'Another harbor', media: 'game', creator: 'Studio', description: 'Separate environment' });
  const content = `/studio/projects/${project}/content`;
  const path = content + '/environment';
  const profile = structuredClone(environmentDefaults);
  profile.keyframes[1].waveHeight = 1.63;
  profile.storm = { ...stormDefaults, base: 360, clearCoverage: 0.3 };
  profile.cloth = { material: 'wool', width: .97, length: 1.04 };
  const body = (timeline = JSON.stringify(profile)) => new URLSearchParams({ title, timeline });
  assert.equal((await send(path, body(), { anonymous: true })).status, 401);
  assert.equal((await send(path, body(), { from: 'https://foreign.example' })).status, 403);
  assert.equal((await send(path, body('{"schema":1}'))).status, 400);
  assert.deepEqual(store.library.environments(project), []);

  let selection;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(10_000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content);
    await page.getByRole('link', { name: 'Weather and water' }).click();
    await page.getByLabel('Environment title').fill(title);
    await page.getByLabel('Keyframe', { exact: true }).selectOption('1');
    await page.getByLabel('Wave height (m)', { exact: true }).fill('1.63');
    const scrubber = page.getByRole('slider', { name: 'Timeline position in seconds' });
    await scrubber.focus();
    await page.getByRole('button', { name: 'Add keyframe', exact: true }).click();
    assert.equal(await page.getByLabel('Time (s)', { exact: true }).inputValue(), '25');
    await page.getByRole('button', { name: 'Remove keyframe', exact: true }).click();
    await page.getByLabel('Volumetric clouds').check();
    await page.getByLabel('Cloud base above still water (m)').fill('360');
    await page.getByLabel('Clear-weather cloud cover (%)').fill('30');
    await page.getByLabel('Wear a rain cape').check();
    await page.getByLabel('Cape fabric').selectOption(profile.cloth.material);
    await page.getByLabel('Cape width (m)').fill(String(profile.cloth.width));
    await page.getByLabel('Cape length (m)').fill(String(profile.cloth.length));
    await scrubber.fill('0');
    assert.match(await page.locator('[data-conditions]').textContent(), /Rain 0\.0.*Cloud cover 30%/u);
    const first = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
    await scrubber.fill('15');
    assert.match(await page.locator('[data-conditions]').textContent(), /15\.0 s · Rain 42\.0 mm\/h.*Visibility 24 m/u);
    assert.notEqual(await page.locator('canvas').evaluate(canvas => canvas.toDataURL()), first);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.getByRole('button', { name: 'Save environment and build kit' }).click();
    await page.getByRole('link', { name: 'Download Godot project' }).waitFor();
    selection = new URL(page.url()).searchParams.get('timeline');
    assert.equal(await page.getByLabel('Volumetric clouds').isChecked(), true);
    assert.equal(await page.getByLabel('Wear a rain cape').isChecked(), true);
    assert.equal(await page.getByLabel('Cape fabric').inputValue(), 'wool');
    assert.equal(await page.getByLabel('Cloud base above still water (m)').inputValue(), '360');
    await page.getByText('Timeline JSON', { exact: true }).filter({ visible: true }).click();
    assert.deepEqual(JSON.parse(await page.getByLabel('Timeline JSON').inputValue()), profile);
  } else {
    const response = await send(path, body());
    assert.equal(response.status, 303, await response.text());
    selection = new URL(response.headers.get('location'), origin).searchParams.get('timeline');
  }
  const [saved] = store.library.environments(project);
  assert.equal(selection, saved.id);
  assert.equal(saved.title, title);
  assert.deepEqual(saved.profile, profile);
  assert.deepEqual(store.library.environments(other), []);
  const crossProject = await send(path.replace(project, other) + '?timeline=' + saved.id);
  assert.equal(crossProject.status, 404);
  assert.doesNotMatch(await crossProject.text(), /Lantern harbor/u);
  const identical = await Promise.all([send(path, body()), send(path, body())]);
  for (const response of identical) assert.equal(response.headers.get('location'), path + '?timeline=' + saved.id);
  assert.equal((await readdir(library)).length, 2);
  assert.deepEqual(await readdir(scratch), []);

  function download(asset, version, options) {
    return send(`/studio/library/assets/${asset}/versions/${version}/download`, undefined, options);
  }
  assert.equal((await download(saved.kit_asset, saved.kit_version, { anonymous: true })).status, 401);
  const source = Buffer.from(await (await download(saved.asset_id, saved.id)).arrayBuffer());
  assert.deepEqual(JSON.parse(source), profile);
  const kitBytes = Buffer.from(await (await download(saved.kit_asset, saved.kit_version)).arrayBuffer());
  const packageRoot = join(root, 'godot');
  await mkdir(packageRoot);
  const files = await extract(kitBytes, packageRoot);
  assert.deepEqual(files.get('environment.json'), source);
  const receipt = JSON.parse(files.get('environment-kit.json'));
  assert.equal(receipt.profileSha256, digest(source));
  assert.equal(receipt.durationSeconds, 50);
  for (const [name, hash] of Object.entries(receipt.runtimeSha256)) assert.equal(digest(files.get(name)), hash);
  assert.equal(receipt.engine, 'Godot 4');
  const clothModel = JSON.parse(files.get('live-cloth.json'));
  assert.equal(clothModel.positions.length, 117);

  await t.test('the saved environment becomes an exact private Three.js revision before release', async () => {
    const action = path + '/' + saved.id + '/browser';
    const label = 'Harbor browser rehearsal';
    const request = new URLSearchParams({ label });
    assert.equal((await send(action, request, { anonymous: true })).status, 401);
    assert.equal((await send(action.replace(project, other), request)).status, 404);
    let screening;
    if (page) {
      await page.goto(origin + path + '?timeline=' + saved.id);
      await page.getByLabel('Browser revision label').fill(label);
      await page.getByRole('button', { name: 'Build Three.js revision' }).click();
      await page.waitForURL(/\/revisions\/[0-9a-f-]+\/play$/u);
      screening = new URL(page.url()).pathname;
    } else {
      const response = await send(action, request);
      assert.equal(response.status, 303, await response.text());
      screening = response.headers.get('location');
    }
    const revisionPath = screening.slice(0, -'/play'.length);
    const revision = revisionPath.split('/').at(-1);
    const { build } = store.revisionWebBuild(project, revision);
    assert.equal(build.provenance.environmentVersion, saved.id);
    assert.equal(build.provenance.kitVersion, saved.kit_version);
    assert.equal(build.provenance.files['environment.json'], digest(source));
    assert.equal(build.provenance.files['live-cloth.json'], digest(files.get('live-cloth.json')));
    assert.deepEqual(await readdir(scratch), []);
    assert.equal((await send(revisionPath + '/publish', new URLSearchParams())).status, 409);
    assert.equal((await send(screening + '/export', undefined, { anonymous: true })).status, 401);
    const errors = [];
    if (page) {
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.reload();
      const game = page.frameLocator('iframe');
      await game.getByRole('heading', { name: title }).waitFor();
      const canvas = game.getByLabel('Three.js environment view');
      await canvas.waitFor();
      assert.equal(await game.locator('#map-open').isHidden(), true, 'An environment without terrain has no map.');
      await game.getByRole('button', { name: 'Inspect cape' }).click();
      await game.getByRole('button', { name: 'Return to wide view' }).waitFor();
      await game.getByLabel('Weather time').fill('15');
      await game.getByLabel('Weather conditions').filter({ hasText: /15\.0 s · Rain 42/u }).waitFor();
      await game.getByLabel('Cape conditions').filter({ hasText: /Cape wetness 68%/u }).waitFor();
      await game.getByRole('button', { name: 'Return to wide view' }).click();
      await canvas.click({ position: { x: 135, y: 220 } });
      await canvas.focus();
      await page.keyboard.down('ArrowLeft');
      await game.getByLabel('Player position').filter({ hasText: /East -(?:[89]|\d{2,})\./u }).waitFor();
      await page.keyboard.up('ArrowLeft');
      await game.getByRole('button', { name: 'Fly over' }).click();
      await game.getByRole('button', { name: 'Return to buoy' }).waitFor();
      await page.keyboard.down('ArrowRight');
      await game.getByLabel('Player position').filter({ hasText: /East [1-9]/u }).waitFor();
      await page.keyboard.up('ArrowRight');
      const frame = page.frames().find(item => item.url().includes('/screen-assets/'));
      const depth = await frame.evaluate(async () => {
        const THREE = await import('./vendor/three.module.js');
        const { weather } = await import('./weather.mjs');
        const { parseEnvironment, sampleEnvironment } = await import('./environment-sampler.mjs');
        const profile = parseEnvironment(await (await fetch('./environment.json')).text());
        profile.storm.thunder = false;
        profile.storm.clearCoverage = 0;
        const state = sampleEnvironment(profile, 0);
        const renderer = new THREE.WebGLRenderer();
        renderer.setSize(360, 240);
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 6500);
        camera.position.y = profile.storm.base + profile.storm.depth * 0.53;
        camera.updateMatrixWorld();
        const land = { origin: { east: 0, north: 0 }, wind() {},
          water: new THREE.Box2(new THREE.Vector2(-48, -48), new THREE.Vector2(48, 48)) };
        const storm = weather(renderer, scene, profile, land);
        const columns = scene.getObjectByName('Water surface').geometry.parameters.widthSegments;
        storm.resize();
        const red = new THREE.MeshBasicMaterial({ color: 0xff0000, fog: false });
        function reference(east, distance, size) {
          const panel = new THREE.Mesh(new THREE.PlaneGeometry(size, size), red);
          panel.position.set(east, camera.position.y, -distance);
          scene.add(panel);
          return panel.position.clone().project(camera);
        }
        const near = reference(-1.4, 7, 1.1);
        const far = reference(240, 1100, 160);
        const gl = renderer.getContext();
        function contrast(point) {
          const pixel = new Uint8Array(4);
          gl.readPixels(Math.floor((point.x + 1) * 180), Math.floor((point.y + 1) * 120), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          return (pixel[0] - Math.max(pixel[1], pixel[2])) / 255;
        }
        storm.update(state, camera, false);
        storm.draw(camera);
        const clear = [contrast(near), contrast(far)];
        profile.storm.clearCoverage = 1;
        storm.update(state, camera, false);
        storm.draw(camera);
        const cloud = [contrast(near), contrast(far)];
        renderer.dispose();
        return { columns, pixels: [...clear, ...cloud] };
      });
      assert.equal(depth.columns, 169);
      const [clearNear, clearFar, cloudNear, cloudFar] = depth.pixels;
      assert.ok(clearNear > 0.95 && clearFar > 0.95 && cloudNear > 0.79 && cloudFar < 0.61, JSON.stringify(depth));
      t.diagnostic(`Three.js cloud depth · near contrast ${cloudNear.toFixed(3)} · far contrast ${cloudFar.toFixed(3)}.`);
      assert.deepEqual(errors, []);
    }
    assert.equal((await send(revisionPath + '/review', new URLSearchParams({ decision: 'accepted', reviewer: 'QA',
      evidence: 'Verified the pinned Three.js browser revision.' }))).status, 303);
    assert.equal((await send(revisionPath + '/publish', new URLSearchParams())).status, 303);
    const [release] = store.catalog();
    const publicSource = Buffer.from(await (await send(`/play-assets/${release.id}/environment.json`, undefined, { anonymous: true })).arrayBuffer());
    assert.deepEqual(publicSource, source);
    const publicCloth = await send('/play-assets/' + release.id + '/live-cloth.json', undefined, { anonymous: true });
    assert.deepEqual(Buffer.from(await publicCloth.arrayBuffer()), files.get('live-cloth.json'));
    if (page) {
      const viewer = await browser.newPage({ viewport: { width: 390, height: 700 } });
      const campaign = store.audience.createCampaign(project, { releaseId: release.id, label: 'Storm demo' });
      await viewer.goto(origin + `/releases/${release.id}/play?campaign=${campaign}`);
      const game = viewer.frameLocator('iframe');
      await game.getByLabel('Weather conditions').filter({ hasText: /Wind/u }).waitFor();
      const frame = await viewer.locator('.web-player').boundingBox();
      assert.ok(frame.y >= 0 && frame.y + frame.height <= 700, 'The Discover player fits at phone width.');
      await Promise.all([
        viewer.waitForResponse(result => new URL(result.url()).pathname === `/releases/${release.id}/experience`
          && result.status() === 204 && new URLSearchParams(result.request().postData()).get('phase') === 'start'),
        game.getByRole('button', { name: 'Move forward' }).click()
      ]);
      assert.equal(store.audience.campaignTotals(project).find(row => row.id === campaign).starts, 1);
      await viewer.close();
    }
    store.library.unpin(project, saved.id);
    assert.equal((await send(action, request)).status, 409);
    store.library.pin(project, saved.asset_id, saved.id);
    const kitPath = join(library, saved.kit_version);
    const modified = Buffer.from(kitBytes);
    modified[100] ^= 1;
    await writeFile(kitPath, modified);
    try {
      assert.equal((await send(action, new URLSearchParams({ label: 'Changed source' }))).status, 409);
      assert.equal((await send(`/play-assets/${release.id}/environment.json`, undefined, { anonymous: true })).status, 200);
      assert.deepEqual(await readdir(scratch), []);
    } finally {
      await writeFile(kitPath, kitBytes);
    }
  });

  for (let i = 0; i < 48; i += 4) {
    const newer = await Promise.all(Array.from({ length: 4 }, (_, j) => send(path,
      new URLSearchParams({ title: `Newer environment ${i + j + 1}`, timeline: JSON.stringify(profile) }))));
    for (const response of newer) assert.equal(response.status, 303);
  }
  assert.equal(store.library.environments(project).some(draft => draft.id === saved.id), false);
  const earlier = await (await send(path + '?timeline=' + saved.id)).text();
  assert.match(earlier, /value="Lantern harbor"/u);
  assert.ok(earlier.includes(path + '/' + saved.id + '/unity'));

  await t.test('native Godot runs the exact downloaded scene and matches the portable sampler', {
    skip: !godot && 'Set an absolute Godot executable path.'
  }, async () => {
    const result = await runGodotSmoke({ directory: packageRoot, entry: 'smoke.gd', executable: godot });
    const proof = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(result.output)[1]);
    assert.ok(Math.abs(proof.buoyHeight - proof.waterHeight) < 0.16);
    assert.ok(proof.buoyTravelEast > 0.15);
    assert.ok(proof.reedDisplacement > 0.1);
    assert.ok(proof.reedUpperDisplacement > proof.reedDisplacement);
    assert.ok(proof.reedResidualBend < 0.003);
    assert.equal(proof.peakRainInstances, 219);
    assert.ok(Math.abs(proof.peakFogEnd - 38.4) < 1e-4);
    const waves = environmentWaves(profile.seed);
    for (const [time, ...measured] of proof.samples) {
      const state = sampleEnvironment(profile, time);
      const expected = [state.windEast, state.windNorth, state.rain, state.visibility, state.waveHeight,
        state.driftEast, state.driftNorth, sampleWater(profile, waves, state, -1.5, 2), state.windChop];
      for (let i = 0; i < expected.length; i++) assert.ok(Math.abs(measured[i] - expected[i]) < 2e-5, `sample ${time}, channel ${i}`);
    }
    assert.equal(proof.localWindSamples.length, 12);
    const sim = clothSimulation(clothModel);
    const gravity = new Vector3(0, -9.81, 0);
    const cases = [[6, 0, -7, 30, 20], [20, 0, -26, 210, 60], [-20, 8, 26, 80, 60], [0, 0, 0, 0, 120]];
    assert.equal(proof.cloth.length, cases.length);
    for (const [index, [x, y, z, rain, steps]] of cases.entries()) {
      let hits = 0;
      const wind = new Vector3(x, y, z);
      for (let i = 0; i < steps; i++) {
        sim.advance(1 / 60, wind, gravity, rain);
        hits += sim.contacts;
      }
      const [wet, east, up, south, collisions] = proof.cloth[index];
      const difference = sim.points.at(-1).distanceTo(new Vector3(east, up, south));
      assert.ok(Math.abs(wet - sim.wetness) < 1e-6);
      assert.ok(difference < .008, 'Cloth phase ' + index + ', hem position differs by ' + difference.toFixed(4) + ' m');
      if (hits > 100) assert.ok(Math.abs(collisions - hits) < hits * .20);
    }
    t.diagnostic('Native and browser cape simulations matched through rain, contact and two wind changes.');
    for (const [time, east, north, windEast, windNorth] of proof.localWindSamples) {
      const wind = sampleWind(profile, sampleEnvironment(profile, time), east, north);
      assert.ok(Math.hypot(wind.east - windEast, wind.north - windNorth) < 4e-5, `wind at ${east}, ${north} at ${time}s`);
    }
    t.diagnostic(`Godot ${result.version} matched ${proof.localWindSamples.length} portable wind samples and a released reed settled to ${proof.reedResidualBend.toFixed(5)} rad.`);
  });
  await t.test('native Godot compiles and renders the exported water shader', {
    skip: (!godot || !render) && 'Set the native executable and run with an active rendering display.'
  }, async () => {
    const captureTest = `extends SceneTree

func _initialize() -> void:
	run.call_deferred()

func run() -> void:
	var stage = load("res://environment.tscn").instantiate()
	root.add_child(stage)
	stage.holding = true
	await RenderingServer.frame_post_draw
	var calm := root.get_texture().get_image()
	stage.clock = 15.0
	stage.update_environment(0.2)
	await RenderingServer.frame_post_draw
	var storm := root.get_texture().get_image()
	var colors := {}
	var changed := 0
	var count := 0
	for x in range(8, calm.get_width() - 8, 16):
		for y in range(calm.get_height() / 2, calm.get_height() - 8, 16):
			var sample := calm.get_pixel(x, y)
			colors[sample.to_html(false)] = true
			if absf(sample.get_luminance() - storm.get_pixel(x, y).get_luminance()) > 0.025:
				changed += 1
			count += 1
	print("RENDER_CHECK %d %d %d" % [count, changed, colors.size()])
	stage.inspect_cape = true
	stage.clock = 0.0
	stage.update_environment(0.02)
	await RenderingServer.frame_post_draw
	var cape_frame := root.get_texture().get_image()
	stage.cloth.get_child(0).hide()
	await RenderingServer.frame_post_draw
	var without_cape := root.get_texture().get_image()
	var cloth_pixels := 0
	for x in range(cape_frame.get_width() / 3, cape_frame.get_width() * 2 / 3, 2):
		for y in range(cape_frame.get_height() / 3, cape_frame.get_height() * 2 / 3, 2):
			var pixel := cape_frame.get_pixel(x, y)
			if pixel.r - pixel.b > 0.07 and absf(pixel.get_luminance() - without_cape.get_pixel(x, y).get_luminance()) > 0.03:
				cloth_pixels += 1
	print("CLOTH_RENDER %d" % cloth_pixels)
	quit()
`;
    await writeFile(join(packageRoot, 'render-probe.gd'), captureTest);
    const profile = join(root, 'godot-render-profile');
    await mkdir(profile);
    // Independent render probes must not initialize the same Godot shader cache concurrently.
    const { stdout, stderr } = await promisify(execFile)(godot,
      ['--path', packageRoot, '--audio-driver', 'Dummy', '--resolution', '640x384', '--script', 'res://render-probe.gd'],
      { env: { ...process.env, APPDATA: profile, XDG_DATA_HOME: profile }, timeout: 30_000, windowsHide: true });
    assert.match(stdout, /GameBrain environment stage ready/u);
    assert.doesNotMatch(stdout + stderr, /shader compilation failed|shader error|script error|^ERROR:/imu);
    const result = /^RENDER_CHECK (\d+) (\d+) (\d+)$/mu.exec(stdout);
    assert.ok(result, stdout);
    const [, samples, changed, colors] = result.map(Number);
    assert.ok(samples > 300 && changed > samples / 2 && colors > 15, stdout);
    const cape = /^CLOTH_RENDER (\d+)$/mu.exec(stdout);
    assert.ok(cape && Number(cape[1]) > 50, stdout);
    t.diagnostic(`The storm changed ${changed} of ${samples} sampled lower-frame pixels.`);
  });

  await t.test('the exported pack keeps timed thunder and renders cloud depth over distant geometry', {
    skip: !godot && 'Set an absolute Godot executable path.'
  }, async t => {
    const pack = join(root, 'storm.pck');
    const isolated = join(root, 'packed-storm');
    await mkdir(isolated);
    const godotRun = (args, cwd = packageRoot) => promisify(execFile)(godot, args, { cwd, timeout: 30_000, windowsHide: true });
    await godotRun(['--headless', '--path', packageRoot, '--editor', '--import', '--quit']);
    await godotRun(['--headless', '--path', packageRoot, '--export-pack',
      process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop', pack]);
    const probe = join(isolated, 'storm-probe.gd');
    await writeFile(probe, `extends SceneTree

func _initialize() -> void:
	verify.call_deferred()

func target(view: Viewport, eye: Vector3, east: float, distance: float, size: float) -> Vector3:
	var surface := QuadMesh.new()
	surface.size = Vector2(size, size)
	var red := StandardMaterial3D.new()
	red.albedo_color = Color.RED
	red.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var panel := MeshInstance3D.new()
	panel.mesh = surface
	panel.material_override = red
	panel.position = eye + Vector3(east, 0.0, -distance)
	view.add_child(panel)
	return panel.position

func redness(frame: Image, sample: Vector2) -> float:
	var color := frame.get_pixelv(Vector2i(sample))
	return color.r - maxf(color.g, color.b)

func verify() -> void:
	var view: Viewport = root
	if DisplayServer.get_name() != "headless":
		var offscreen := SubViewport.new()
		offscreen.world_3d = World3D.new()
		offscreen.size = Vector2i(360, 240)
		offscreen.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		root.add_child(offscreen)
		view = offscreen
	var stage = load("res://environment.tscn").instantiate()
	view.add_child(stage)
	stage.set_physics_process(false)
	assert(stage.cloth != null and stage.cloth.points.size() == 117)
	var storm = stage.storm
	var event: Dictionary = storm.strike_at(1)
	var point: Vector3 = event.point
	var listener := point + Vector3(686.0, 0.0, 0.0)
	var arrival: float = storm.arrival_time(event, listener)
	var time: float = event.time
	var half_flash: float = storm.update_weather(stage.sampler.sample(time + 0.16), listener, Color.GRAY, true)
	var visible: bool = storm.bolt.visible
	var early: bool = storm.thunder_voices.get_child_count() != 0
	storm.update_weather(stage.sampler.sample(arrival + 0.02), listener, Color.GRAY, true)
	var heard: bool = storm.thunder_voices.get_child_count() == 1 and storm.thunder_voices.get_child(0).playing
	storm.update_weather(stage.sampler.sample(arrival + 0.05), listener, Color.GRAY, true)
	var repeated: bool = storm.thunder_voices.get_child_count() > 1
	storm.reset()
	var reset: bool = storm.thunder_voices.get_child_count() == 0 and storm.played.is_empty()
	var distant_listener := point + Vector3(0.0, -6174.0, 0.0)
	var later: float = storm.arrival_time(event, distant_listener)
	storm.update_weather(stage.sampler.sample(later - 0.05), distant_listener, Color.GRAY, true)
	var distant_early: bool = storm.played.has(1)
	storm.update_weather(stage.sampler.sample(later + 0.02), distant_listener, Color.GRAY, true)
	var distant_heard: bool = storm.played.has(1)
	storm.reset()
	print("STORM_PACK " + JSON.stringify([time, point.x, -point.z, point.y, half_flash, visible, arrival - time,
		early, heard, repeated, storm.thunder_stream.get_length(), reset, later - time, distant_early, distant_heard]))
	if view == root:
		quit()
		return
	stage.atmosphere.fog_enabled = false
	stage.hud.hide()
	var camera: Camera3D = stage.view_camera
	var eye := Vector3(0.0, storm.layer_base + float(storm.settings.depth) * 0.53, 0.0)
	camera.position = eye
	camera.look_at(eye + Vector3.FORWARD)
	var near := target(view, eye, -1.4, 7.0, 1.1)
	var far := target(view, eye, 240.0, 1100.0, 160.0)
	var near_pixel := camera.unproject_position(near)
	var far_pixel := camera.unproject_position(far)
	storm.cloud_material.set_shader_parameter("coverage", 0.0)
	await RenderingServer.frame_post_draw
	var clear := view.get_texture().get_image()
	storm.cloud_material.set_shader_parameter("coverage", 1.0)
	await RenderingServer.frame_post_draw
	var cloud := view.get_texture().get_image()
	print("VOLUME_CHECK " + JSON.stringify([redness(clear, near_pixel), redness(clear, far_pixel),
		redness(cloud, near_pixel), redness(cloud, far_pixel)]))
	quit()
`);
    const run = args => godotRun([...args, '--main-pack', pack, '--audio-driver', 'Dummy', '--script', probe], isolated);
    const result = await run(['--headless']);
    const errors = /shader compilation failed|shader error|script error|^ERROR:/imu;
    assert.doesNotMatch(result.stdout + result.stderr, errors);
    const [time, east, north, up, pulse, visible, delay, early, heard, repeated, duration, reset, distantDelay, distantEarly, distantHeard] =
      JSON.parse(/^STORM_PACK (.+)$/mu.exec(result.stdout)[1]);
    const strike = stormStrike(profile, 1);
    for (const [actual, expected] of [[time, strike.time], [east, strike.east], [north, strike.north],
      [up, strike.up], [pulse, stormFlash(strike, strike.time + 0.16)], [delay, 2], [distantDelay, 18]]) {
      assert.ok(Math.abs(actual - expected) < 0.00015);
    }
    assert.deepEqual([visible, early, heard, repeated, reset, distantEarly, distantHeard], [true, false, true, false, true, false, true]);
    assert.ok(duration > 2.64 && duration < 2.66);
    await t.test('the renderer attenuates a distant object through the cloud volume', { skip: !render }, async () => {
      const visual = await run(['--resolution', '400x256']);
      assert.doesNotMatch(visual.stdout + visual.stderr, errors);
      const [clearNear, clearFar, cloudNear, cloudFar] = JSON.parse(/^VOLUME_CHECK (.+)$/mu.exec(visual.stdout)[1]);
      assert.ok(clearNear > 0.93 && clearFar > 0.93, visual.stdout);
      assert.ok(cloudNear > 0.79 && cloudFar < 0.61, visual.stdout);
      t.diagnostic(`Packed storm · near target retained ${cloudNear.toFixed(3)} red contrast · far target retained ${cloudFar.toFixed(3)}.`);
    });
  });
});
