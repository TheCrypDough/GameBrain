import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { advanceLaunch, fitsChannel, guideRescue, launchHull, rescueRun } from '../src/environment/three/launch-physics.mjs';
import { launchWake, wakeBed, wakeSide } from '../src/environment/three/launch-wake.mjs';
import { seaDetail } from '../src/environment/three/sea-detail.mjs';
import { environmentWaves, loadCoastalWaves, loadRegionalWater, sampleEnvironment, sampleRegionalDepth, sampleWater } from '../src/environment-sampler.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { buildCoastalWaveField } from '../src/coastal-wave-field.mjs';
import { buildRegionalWater } from '../src/regional-water.mjs';

const calm = { windEast: 0, windNorth: 0, currentEast: 0, currentNorth: 0 };
const flat = () => 0;

test('sea detail waits through short stalls, restores full camera quality, and never lowers a manual full view', () => {
  const changes = [];
  const renderer = { getPixelRatio: () => 1.25, setPixelRatio: n => changes.push(n) };
  const menu = { value: 'auto', options: [{ text: 'Auto' }] };
  const control = { hidden: true, querySelector: () => menu };
  let resizes = 0;
  const detail = seaDetail(renderer, () => resizes++, control);
  assert.equal(detail(true, false, 0), 280);
  assert.equal(control.hidden, false);
  assert.equal(detail(true, false, 2600), 280);
  for (let i = 1; i < 8; i++) assert.equal(detail(true, false, 2600 + i * 90), 280);
  assert.deepEqual(changes, []);
  assert.equal(detail(true, false, 3320), 128);
  assert.match(menu.options[0].text, /faster/u);
  assert.equal(detail(true, false, 3336), 128);
  assert.equal(detail(true, true, 3352), 280);
  assert.equal(detail(true, true, 3880), 280);
  assert.equal(detail(true, false, 4000), 128);
  assert.equal(detail(false, false, 4016), 280);
  assert.equal(control.hidden, true);
  assert.equal(menu.options[0].text, 'Auto');
  assert.equal(detail(true, false, 4032), 280);
  menu.value = 'full';
  for (let i = 1; i <= 20; i++) assert.equal(detail(true, false, 4032 + i * 120), 280);
  menu.value = 'fast';
  assert.equal(detail(true, false, 7100), 128);
  menu.value = 'auto';
  assert.equal(detail(true, false, 7200), 280);
  const fast = 1.25 * .65;
  assert.deepEqual(changes, [fast, 1.25, fast, 1.25, fast, 1.25]);
  assert.equal(resizes, changes.length);
});

test('six contacts give level trim, pitch in a swell and a bank into turns at different frame rates', () => {
  const run = hz => {
    const h = launchHull(0, 0, 0);
    h.y += .6;
    const drive = (t, wheel, surface, throttle = 0) => {
      for (let i = 0; i < hz * t; i++) advanceLaunch(h, 1 / hz, throttle, wheel, calm, surface);
    };
    drive(3, 0, flat);
    assert.ok(Math.abs(h.y - .17) < .001 && Math.abs(h.vy) < .001);
    drive(1, 0, (x, z) => x * .16 - z * .2);
    assert.ok(h.roll > .11 && h.pitch > .14);
    drive(2, 0, flat, 1);
    drive(1, 1, flat, 1);
    assert.ok(h.speed > 9 && h.roll < -.12 && h.x > 2 && h.z < -20);
    return h;
  };
  const fast = run(120), slow = run(20);
  for (const field of ['x', 'y', 'z', 'heading', 'roll', 'pitch', 'speed']) assert.equal(fast[field], slow[field]);
});

test('a grounded bow cannot cross a bank, and reversing clears it', () => {
  const h = launchHull(0, 0, 0);
  const afloat = (_, z) => z > -20;
  for (let i = 0; i < 200; i++) advanceLaunch(h, .04, 1, 0, calm, flat, afloat);
  assert.ok(h.grounded && h.z > -18.27 && h.z < -18);
  assert.ok(fitsChannel(h.x, h.z, h.heading, afloat));
  assert.equal(h.speed, 0);
  for (let i = 0; i < 60; i++) advanceLaunch(h, .04, -1, 0, calm, flat, afloat);
  assert.ok(!h.grounded && h.z > -10);
});

test('current and wind push a free hull and the largest supported sea stays bounded', () => {
  const drift = launchHull(0, 0, 0);
  for (let i = 0; i < 300; i++) advanceLaunch(drift, .02, 0, 0, { ...calm, currentEast: 2, windNorth: 19 }, flat);
  assert.ok(drift.x > 10 && drift.z < -1);
  const h = launchHull(0, 0, 4);
  const profile = { ...environmentDefaults, waterLevel: 4, keyframes: environmentDefaults.keyframes.map(frame =>
    ({ ...frame, gust: 35, windEast: 50, windNorth: 50, currentNorth: -8, currentEast: 8, waveHeight: 6 })) };
  const waves = environmentWaves(profile.seed);
  for (let i = 0; i < 1200; i++) {
    const state = sampleEnvironment(profile, i / 20);
    advanceLaunch(h, .05, 1, Math.sin(i * .1), state, (x, z) => sampleWater(profile, waves, state, x, -z));
    assert.ok(Math.abs(h.y - 4) < 7 && h.speed < 35 && Math.abs(h.roll) <= .76 && Math.abs(h.pitch) <= .62);
  }
});

test('the moving wave field remembers turns, drifts with current, then settles without residual foam', () => {
  const w = launchWake(), hull = { ...launchHull(0, 0, 0), speed: 9 };
  const sample = (x, z, channel) => {
    const col = Math.round((.5 + (x - w.east) / w.span) * (wakeSide - 1));
    const row = Math.round((.5 + (z - w.south) / w.span) * (wakeSide - 1));
    return w.pixels[4 * (row * wakeSide + col) + channel];
  };
  for (let i = 0; i < 30; i++) { hull.z -= .3; w.update(hull, calm, 1 / 30); }
  hull.heading = Math.PI / 2;
  for (let i = 0; i < 18; i++) { hull.x += .3; w.update(hull, calm, 1 / 30); }
  assert.ok(sample(0, -4, 1) > 50 && sample(2, -9, 1) > 80);
  assert.ok(w.pixels.some((n, i) => i % 4 === 0 && Math.abs(n - 128) > 10));
  hull.speed = 0;
  for (let i = 0; i < 30; i++) w.update(hull, { ...calm, currentEast: 3 }, 1 / 30);
  assert.ok(sample(3, -4, 1) > 15 && sample(0, -4, 1) === 0);
  for (let i = 0; i < 300; i++) w.update(hull, calm, 1 / 30);
  assert.ok(w.pixels.every((n, i) => i % 4 === 0 ? Math.abs(n - 128) <= 2 : n === 0));
  w.reset();
  w.update(hull, calm, .05);
  assert.ok(w.pixels.every((n, i) => n === (i % 4 ? 0 : 128)));
});

test('a pulse slows over shoals, reflects from a dry spit and leaves foam only on the near side', () => {
  const deep = launchWake(() => 8), sea = launchWake(), shallow = launchWake(() => .42);
  const bank = launchWake(east => east >= 3.9 && east <= 5 ? -1 : 8);
  const hull = launchHull(0, 0, 0);
  function peak(w, column, channel = 0) {
    let value = 0;
    for (let row = 0; row < wakeSide; row++) {
      const at = row * wakeSide + (wakeSide - 1) / 2 + column;
      value = Math.max(value, Math.abs(w.pixels[4 * at + channel] - (channel ? 0 : 128)));
    }
    return value;
  }
  for (let frame = 0; frame < 65; frame++) {
    hull.speed = frame < 4 ? 9 : 0;
    for (const w of [sea, deep, shallow, bank]) w.update(hull, calm, 1 / 30);
    assert.deepEqual(deep.pixels, sea.pixels);
    for (let col = 11; col <= 48; col++) {
      assert.equal(peak(bank, col) + peak(bank, col, 1), 0);
    }
    if (frame === 19) {
      assert.ok(peak(deep, 10) > 10 && peak(shallow, 10) === 0);
      assert.ok(peak(bank, 10, 1) > 80 && peak(deep, 10, 1) === 0);
    }
    if (frame === 39) assert.ok(peak(deep, 14) > 10 && peak(shallow, 10) > 5);
    // The returning crest reaches the original bow after the offshore pulse has passed.
    if (frame === 49) assert.ok(peak(bank, 3) >= 8 && peak(deep, 3) <= 2);
  }
});

test('drift and scroll never carry a wake through a dry ridge or leave stale pressure after reset', () => {
  const w = launchWake((east, north) => north >= 3 && north < 4 ? -1 : 6);
  const hull = launchHull(0, 0, 0);
  for (let frame = 0; frame < 52; frame++) {
    hull.x = frame * .31;
    hull.speed = frame < 30 ? 11 : 0;
    w.update(hull, { ...calm, currentEast: -2, currentNorth: 8 }, 1 / 30);
    for (let row = 0; row < wakeSide && (48 - row) * .38 - w.south >= 3; row++) {
      for (let col = 0; col < wakeSide; col++) {
        const at = (row * wakeSide + col) * 4;
        assert.equal(w.pixels[at], 128);
        assert.equal(w.pixels[at + 1], 0);
      }
    }
  }
  w.reset();
  w.update(hull, calm, 1 / 30);
  assert.ok(w.pixels.every((n, i) => n === (i % 4 ? 0 : 128)));
});

test('bow pressure cannot seed waves on the far side of a one-cell bank beside the hull', () => {
  const w = launchWake(east => east > 1 && east < 1.4 ? 0 : 6);
  const hull = { ...launchHull(0, 0, 0), speed: 10 };
  for (let i = 0; i < 25; i++) w.update(hull, calm, 1 / 30);
  for (let row = 0; row < wakeSide; row++) {
    for (let col = 51; col < wakeSide; col++) {
      const at = (row * wakeSide + col) * 4;
      assert.equal(w.pixels[at], 128);
      assert.equal(w.pixels[at + 1], 0);
    }
  }
});

const godot = process.env.GAMEBRAIN_TEST_ENVIRONMENT_GODOT;
test('Godot and Three.js agree on displaced water and foam over a patch and a larger connected basin', {
  skip: !godot && 'Set GAMEBRAIN_TEST_ENVIRONMENT_GODOT.', timeout: 30000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-wake-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  for (const name of ['sampler.gd', 'launch-physics.gd', 'launch-wake.gd']) {
    await copyFile(new URL('../src/environment/godot/' + name, import.meta.url), join(root, name));
  }
  await copyFile(new URL('./fixtures/godot-wake.gd', import.meta.url), join(root, 'probe.gd'));
  await writeFile(join(root, 'project.godot'), 'config_version=5\n');
  const origin = { east: 0, north: 0, up: 0, span: 48 };
  const patch = buildCoastalWaveField(environmentDefaults, origin, (e, n) => .135 * n + .043 * e - .613);
  const basin = buildRegionalWater({ westMeters: -19, southMeters: -22, eastMeters: 39, northMeters: 26, metersPerSample: .75 },
    origin, 0, (e, n) => .21 * e + .05 * n - 1.127);
  for (const map of [patch, basin]) await writeFile(join(root, map.record.file), map.bytes);
  const frames = Array.from({ length: 90 }, (_, i) => ({
    x: Math.min(2, i * .05), z: -Math.min(2, i * .07), heading: i / 30, speed: i < 24 ? 7 : 0, impact: 0,
    currentEast: .36, currentNorth: .55
  }));
  await writeFile(join(root, 'input.json'), JSON.stringify({ patch: patch.record, basin: basin.record, frames }));
  const { stdout, stderr } = await promisify(execFile)(godot, ['--headless', '--path', root, '--script', 'probe.gd'],
    { timeout: 22000, windowsHide: true });
  assert.doesNotMatch(stdout + stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const coast = loadCoastalWaves(patch.bytes, patch.record);
  for (const region of [null, loadRegionalWater(basin.bytes, basin.record)]) {
    const name = region ? 'regional' : 'coastal';
    const bed = wakeBed(coast, region);
    const w = launchWake((east, north) => sampleRegionalDepth(bed, east, north));
    const bytes = await readFile(join(root, name + '.bin'));
    let offset = 0, largest = 0;
    for (const [i, frame] of frames.entries()) {
      w.update(frame, frame, 1 / 30);
      if ((i + 1) % 15) continue;
      for (let j = 0; j < w.pixels.length; j += 4) {
        largest = Math.max(largest, Math.abs(bytes[offset++] - w.pixels[j]), Math.abs(bytes[offset++] - w.pixels[j + 1]));
      }
    }
    assert.equal(offset, bytes.length);
    assert.ok(largest <= 1, name + ' channel difference ' + largest);
    t.diagnostic(name + ' · compared ' + offset + ' channel values · max difference ' + largest);
  }
});

test('the skipper must stay alongside each drifting crew at low relative speed in order', () => {
  const run = rescueRun(0, 0), h = launchHull(0, 0, 0);
  const state = { ...calm, currentEast: 2, currentNorth: 1 };
  function follow(index, speed, frames) {
    for (let i = 0; i < frames; i++) {
      const { x, z } = run.rafts[index];
      Object.assign(h, { x, z, elapsed: h.elapsed + .05, speed });
      guideRescue(run, h, state, .05);
    }
  }
  follow(1, 1, 10);
  follow(0, 4, 10);
  follow(0, 1, 5);
  follow(0, 5, 1);
  follow(0, 1, 6);
  assert.equal(run.aboard, 0);
  assert.ok(run.rafts[0].x > 3 && run.rafts[0].z < -45);
  for (let i = 0; i < 3; i++) follow(i, 1, 10);
  assert.equal(run.aboard, 3);
  assert.ok(run.finished > 0);
  assert.equal(guideRescue(run, h, state, .05), null);
});
