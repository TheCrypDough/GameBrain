import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceLaunch, fitsChannel, guideRescue, launchHull, rescueRun } from '../src/environment/three/launch-physics.mjs';
import { launchWake, wakeSide } from '../src/environment/three/launch-wake.mjs';
import { environmentWaves, sampleEnvironment, sampleWater } from '../src/environment-sampler.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';

const calm = { windEast: 0, windNorth: 0, currentEast: 0, currentNorth: 0 };
const flat = () => 0;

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
