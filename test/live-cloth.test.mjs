import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { environmentCloth } from '../src/environment-cloth.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { clothDefaults, clothMaterials, parseEnvironment } from '../src/environment-sampler.mjs';
import { clothSimulation } from '../src/environment/three/live-cloth.mjs';

const gravity = new Vector3(0, -9.81, 0);
const cape = { material: 'wool', width: .97, length: 1.04 };

test('portable cloth settings preserve the original timeline and freeze mesh dimensions and material', () => {
  const read = fields => parseEnvironment(JSON.stringify({ ...environmentDefaults, ...fields }));
  assert.deepEqual(read({}), environmentDefaults);
  assert.deepEqual(read({ cloth: cape }).cloth, cape);
  assert.throws(() => read({ cloth: { ...cape, width: 0 } }), /Cape width/u);
  assert.throws(() => read({ cloth: { ...cape, material: 'studio texture' } }), /cape material/u);
  const defaults = environmentCloth(clothDefaults);
  const authored = environmentCloth(cape);
  assert.equal(defaults.positions.length, 117);
  assert.equal(defaults.triangles.length / 3, 192);
  assert.ok(defaults.links.length > authored.positions.length * 3);
  assert.ok(defaults.area.every(area => Number.isFinite(area) && area > 0));
  assert.ok(authored.positions.at(-1)[0] > defaults.positions.at(-1)[0]);
  assert.ok(authored.positions.at(-1)[1] < defaults.positions.at(-1)[1]);
  assert.notEqual(authored.fabric.density, defaults.fabric.density);
});

test('rain and wind drive live cloth while the shoulders, body and deck constrain the mesh', () => {
  const model = environmentCloth(cape);
  const sim = clothSimulation(model);
  const wind = new Vector3(20, 0, -26);
  const hem = sim.points.at(-1).clone();
  let contacts = 0;
  for (let i = 0; i < 60; i++) {
    sim.advance(1 / 60, wind, gravity, 210);
    contacts += sim.contacts;
  }
  assert.ok(contacts > 60, 'the wearer or deck repeatedly intercepts the cloth');
  assert.ok(sim.points.at(-1).distanceTo(hem) > .25);
  assert.ok(sim.wetness > .45 && sim.wetness < .52);
  assert.deepEqual(sim.points.slice(0, model.columns).map(point => point.toArray()), model.positions.slice(0, model.columns));
  const { x, z, low, high, radius, deck, bottom, halfWidth, halfLength } = model.collider;
  for (const point of sim.points) {
    assert.ok(point.y >= deck - 1e-7 || point.y <= bottom + 1e-7 ||
      Math.abs(point.x) >= halfWidth - 1e-7 || Math.abs(point.z) >= halfLength - 1e-7);
    const nearest = new Vector3(x, Math.max(low, Math.min(high, point.y)), z);
    assert.ok(nearest.distanceTo(point) >= radius - 1e-7);
  }
  const stretch = Math.max(...model.links.map(([a, b, length]) => sim.points[a].distanceTo(sim.points[b]) / length));
  assert.ok(stretch < 1.28, 'short structural, shear and bending links stay bounded through contact');
  const soaked = sim.wetness;
  for (let i = 0; i < 240; i++) sim.advance(1 / 60, new Vector3(), gravity, 0);
  assert.ok(sim.wetness < soaked * .67);
  sim.reset();
  assert.equal(sim.wetness, 0);
  assert.ok(sim.points.at(-1).equals(hem));
});

test('a long cape can hang below the deck beyond its visible edge', () => {
  const model = environmentCloth({ material: 'wool', width: 1.30, length: 1.15 });
  const sim = clothSimulation(model);
  const wind = new Vector3(5, 0, -3);
  for (let i = 0; i < 180; i++) sim.advance(1 / 60, wind, gravity, 0);
  const { deck, halfWidth, halfLength } = model.collider;
  assert.ok(sim.points.some(point => point.y < deck - .035 &&
    (Math.abs(point.x) > halfWidth + .007 || Math.abs(point.z) > halfLength + .007)));
});

test('equivalent mounted garments keep the same physical response at different source scales', () => {
  const { fabric } = environmentCloth(cape);
  const model = { schema: 1, fabric, positions: [[0, 1, 0], [1, 1, 0], [0, 2, 0]],
    triangles: [[0, 1, 2]], area: [.16, .16, .16], links: [[0, 1, 1, .00002], [0, 2, 1, .00002]] };
  const fitting = { pins: new Set([0]), pose() {}, contact() { return false; } };
  const original = clothSimulation(model, fitting);
  const renderedScale = .5;
  const scaled = clothSimulation({ ...model, mount: { scale: renderedScale },
    positions: model.positions.map(point => point.map(value => value / renderedScale)),
    area: model.area.map(area => area / renderedScale ** 2),
    links: model.links.map(([a, b, length, compliance]) => [a, b, length / renderedScale, compliance]) }, fitting);
  for (const wind of [new Vector3(0, 0, 3), new Vector3(24, 8, -40)]) {
    for (let frame = 0; frame < 30; frame++) {
      original.advance(1 / 60, wind, gravity, 30);
      scaled.advance(1 / 60, wind, gravity, 30);
    }
    assert.ok(original.points[2].distanceTo(new Vector3(0, 2, 0)) > .08);
    for (const [i, point] of original.points.entries()) {
      assert.ok(point.distanceTo(scaled.points[i].clone().multiplyScalar(renderedScale)) < 1e-9);
    }
  }
});

test('each fabric gives the same cloth state across frame schedules and stays bounded in a strong gust', () => {
  const wind = new Vector3(64, -8, 31);
  const soak = {};
  for (const material of Object.keys(clothMaterials)) {
    const model = environmentCloth({ ...clothDefaults, material });
    const frequent = clothSimulation(model);
    const batched = clothSimulation(model);
    for (let i = 0; i < 60; i++) frequent.advance(1 / 60, wind, gravity, 92);
    for (let i = 0; i < 30; i++) batched.advance(1 / 30, wind, gravity, 92);
    assert.equal(batched.wetness, frequent.wetness);
    assert.deepEqual(batched.points, frequent.points);
    assert.ok(frequent.points.every(point => point.length() < 2.5));
    soak[material] = frequent.wetness;
  }
  assert.ok(soak.wool > soak.canvas && soak.canvas > soak.shell);
});
