import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import { trafficPlan } from '../src/city-traffic.mjs';
import { streetClearance, streetPlan } from '../src/city-streets.mjs';
import { trafficFleet } from '../src/traffic-fleet.mjs';
import { encodeGlbDocument } from '../src/glb-model.mjs';
import { environmentPlacement } from '../src/environment-geography.mjs';
import { cityTraffic, routePoint, trafficClock } from '../src/environment/three/traffic.mjs';

const keys = [{ at: 0, rain: 0 }, { at: 10, rain: 46 }, { at: 20, rain: 92 }];
const origin = { east: 60, north: 88, up: 4, traffic: 'busy' };

test('traffic is opt-in, requires a city and follows the integrated rain curve through seeks', () => {
  assert.equal(environmentPlacement({ traffic: 'off' }), null);
  for (const traffic of ['light', 'busy', 'unknown', ['off']]) assert.throws(() => environmentPlacement({ traffic }));
  const cityVersion = '11111111-1111-1111-1111-111111111111';
  const input = { cityVersion, terrainVersion: cityVersion, waterSpan: '40', waterUp: '0' };
  assert.equal(environmentPlacement({ ...input, traffic: 'light' }).traffic, 'light');
  assert.equal(environmentPlacement(input).traffic, undefined);
  for (const [seconds, elapsed] of [[10, 8.1], [30, 20.5], [0, 0], [5, 4.525], [10, 8.1]]) {
    assert.ok(Math.abs(trafficClock(keys, seconds) - elapsed) < 1e-7);
  }
  const storm = [{ at: 0, rain: 0 }, { at: 10, rain: 92 }, { at: 20, rain: 0 }];
  for (const [seconds, elapsed] of [[20, 14.3], [5, 4.05], [15, 10.25], [10, 7.15], [23, 17.3]]) {
    assert.ok(Math.abs(trafficClock(storm, seconds) - elapsed) < 1e-7);
  }
});

// Two inclined triangles, in the same east/up/south frame as a street GLB.
async function ramp(t) {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-circuit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'streets-1.glb');
  const vertices = Buffer.from(new Float32Array([0,10,0, 2000,110,0, 0,10,-2000, 2000,110,-2000]).buffer);
  const indices = Buffer.from(new Uint16Array([0,1,2,2,1,3]).buffer);
  const bytes = Buffer.concat([vertices, indices]);
  const mesh = encodeGlbDocument({ asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bytes.length }], bufferViews: [{ buffer: 0, byteLength: vertices.length },
      { buffer: 0, byteOffset: vertices.length, byteLength: indices.length }],
    accessors: [{ bufferView: 0, count: 4, componentType: 5126, type: 'VEC3', min: [0,10,-2000], max: [2000,110,0] },
      { bufferView: 1, count: 6, componentType: 5123, type: 'SCALAR' }] }, bytes);
  await writeFile(file, mesh);
  return (size, style = 'skyline') => {
    const street = streetPlan({ west: 0, south: 0, pitch: style === 'village' ? 64 : 100 },
      { rows: size, columns: size, style }, () => null);
    return { files: { 'streets-1.glb': file }, city: { streets: { ...street,
      surfaceOffsetMeters: .055, models: [{ model: 'streets-1.glb' }] } } };
  };
}

test('dry traffic loops stay on the sloped lanes, avoid shared junctions and fit the saved geography budget', async t => {
  const district = await ramp(t);
  await assert.rejects(trafficPlan(null, origin, 0, 43), /generated district/u);
  const incomplete = district(1);
  incomplete.city.streets.links.pop();
  await assert.rejects(trafficPlan(incomplete, origin, 0, 43), /dry block/u);
  await assert.rejects(trafficPlan(district(1), origin, 12, 43), /dry block/u);
  const world = district(20);
  const traffic = await trafficPlan(world, origin, 0, 43);
  assert.equal(traffic.routes.length, 24);
  assert.equal(traffic.count, 144);
  assert.ok(JSON.stringify({ traffic, city: world.city }, null, 2).length < 800000);
  const onStreet = streetClearance(world.city.streets);
  const used = new Set();
  for (const { points, corners } of traffic.routes) {
    for (const corner of corners) {
      assert.ok(!used.has(corner));
      used.add(corner);
    }
    assert.deepEqual(points.slice(1,4), points.slice(-3));
    let slow = Infinity, fast = 0;
    for (let i = 4; i < points.length; i += 4) {
      const [dt, dx, dy, dz] = points.slice(i, i+4).map((v,j) => v - points[i-4+j]);
      const east = points[i+1] + origin.east;
      assert.ok(dt > 0 && onStreet(east, origin.north - points[i+3], 0));
      assert.ok(Math.abs(points[i+2] + origin.up - 10 - east / 20) < .0002);
      const speed = Math.hypot(dx,dy,dz) / dt;
      slow = Math.min(slow, speed);
      fast = Math.max(fast, speed);
    }
    assert.ok(slow > 2.9 && slow < 3.2 && fast > 9.9 && fast < 10.02);
  }
});

test('vehicle batches stay in phase across unload, reload, pause and rewind', async t => {
  const district = await ramp(t);
  const plan = await trafficPlan(district(1, 'village'), { ...origin, traffic: 'light' }, 0, 99);
  assert.equal(plan.count, 2);
  assert.equal(plan.scale, .74);
  const bytes = trafficFleet();
  const fleet = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  const scene = new Scene();
  let visible = true;
  const controls = { selected: -1, angle: 'chase', caption() {} };
  const traffic = cityTraffic(scene, fleet.scene, plan, () => visible, controls);
  function sample(seconds) {
    traffic.update(keys, seconds);
    const matrix = new Matrix4();
    scene.children[0].getMatrixAt(0, matrix);
    return matrix;
  }
  const first = sample(5);
  assert.deepEqual(scene.children.map(group => group.count), [1,1,0]);
  const route = plan.routes[0];
  const point = routePoint(route.points, trafficClock(keys, 5) + route.phase * route.points.at(-4), new Vector3());
  assert.ok(new Vector3().setFromMatrixPosition(first).distanceTo(point) < .0001);
  assert.deepEqual(first, sample(5));
  assert.notDeepEqual(first, sample(12));
  visible = false;
  sample(22);
  assert.deepEqual(scene.children.map(group => group.count), [0,0,0]);
  visible = true;
  assert.deepEqual(first, sample(5));
  const camera = new PerspectiveCamera(59, 16/9, .12, 6500);
  controls.selected = 0;
  const eyes = [];
  for (const angle of ['chase', 'lead', 'sky']) {
    controls.angle = angle;
    assert.deepEqual(sample(5), first);
    traffic.frame(camera);
    const center = point.clone().project(camera);
    assert.ok(Math.abs(center.x) < .3 && Math.abs(center.y) < .4 && Math.abs(center.z) < 1);
    eyes.push(camera.position.clone());
  }
  assert.ok(eyes[0].distanceTo(eyes[1]) > 10);
  assert.equal(eyes[2].y, point.y + 27);
});
