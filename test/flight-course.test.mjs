import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { flightBounds, flightCourse, fly, newFlight, starterGates } from '../src/environment/three/flight-course.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { flightInputs } from '../src/flight-source.mjs';
import { rehearseFlight } from '../src/flight-rehearsal.mjs';
import { flightMap } from '../src/terrain-flight-map.mjs';

const bounds = flightBounds();
const route = { title: 'Bay', pace: 'normal', gates: [[4, 0], [9, 0]] };
const course = flightCourse(bounds, route);
const east = { east: 1, north: 0 };
const still = { east: 0, north: 0 };
const ready = () => true;

test('replay a mapped game at the saved wind origin, including a split base64 map and its credits', async () => {
  const map = flightMap({ westMeters: -700, southMeters: -700, eastMeters: 2100, northMeters: 700 },
    { height: (x, y) => x + y }, []);
  const placement = { east: -145, north: -621.4375 };
  const geography = { placement, flightMap: map.record };
  const gates = [[0, 340], [420, 340], [420, 110], [1000, 110], [1000, 600], [0, 600], [0, 0]];
  const trial = flightCourse(flightBounds(geography), { ...route, gates });
  const data = {
    'flight-map.png': map.bytes, 'geography.json': Buffer.from(JSON.stringify(geography)),
    'terrain-credits.txt': Buffer.from('Elevation by the terrain team'),
    'flight-course.json': Buffer.from(JSON.stringify(trial)), 'environment.json': Buffer.from(JSON.stringify(environmentDefaults))
  };
  const files = Object.fromEntries(Object.entries(data).map(([key, bytes]) => [key, createHash('sha256').update(bytes).digest('hex')]));
  const build = { files: [{ path: 'index.html' }], provenance: { source: 'environment', engine: 'three', offlineHtml: true, files } };
  const web = { async *archiveChunks() {
    for (const [name, bytes] of Object.entries(data)) {
      const encoded = Buffer.from(`<script type="application/octet-stream" id="file:${name}">${bytes.toString('base64')}</script>`);
      for (let i = 0; i < encoded.length; i += 41) yield encoded.subarray(i, i + 41);
    }
  } };
  const loaded = await flightInputs(build, web, { map: true });
  assert.deepEqual(loaded.origin, placement);
  assert.deepEqual(Buffer.from(loaded.chart.png, 'base64'), map.bytes);
  assert.match(loaded.chart.credits, /terrain team/u);
  const replay = await rehearseFlight(loaded, { trace: true });
  const council = await rehearseFlight(await flightInputs(build, web));
  assert.deepEqual(council.summary, replay.summary);
  assert.ok(council.runs.every(run => run.track.length === 0));
  assert.ok(replay.runs.every(run => run.track.at(-1)[0] === run.result.time && run.splits.length === gates.length));
  const misplaced = await rehearseFlight({ ...loaded, origin: still }, { trace: true });
  assert.notDeepEqual(misplaced.runs[0].track, replay.runs[0].track);
  data['flight-map.png'] = Buffer.from('changed');
  await assert.rejects(flightInputs(build, web, { map: true }), /differs from the browser revision/u);
});

test('place courses relative to the launch point and size a starter circuit to a regional map', () => {
  const area = flightBounds({ placement: { east: 500, north: -610 },
    flightMap: { bounds: { westMeters: -1400, eastMeters: 1400, southMeters: -700, northMeters: 700 } } });
  assert.deepEqual(area, { west: -1900, east: 900, south: -90, north: 1310 });
  const gates = starterGates(area);
  assert.deepEqual(gates, [[0, 851.5], [-1235, 851.5], [-1235, 0], [0, 0]]);
  const times = ['easy', 'normal', 'expert'].map(pace => flightCourse(area, { ...route, gates, pace }).seconds);
  assert.ok(times[0] > times[1] && times[1] > times[2]);
  for (const invalid of [{ gates: [] }, { gates: [[1, 1], [3, 3]] }, { gates: [[4, 0], [5, 0]] },
    { gates: [[4, 0], [28, 0]] }, { gates: [[4, 0], [null, '5']] }, { gates: Array(17).fill([1, 2]) },
    { title: ' ' }, { title: 'a'.repeat(61) }, { pace: '__proto__' }]) {
    assert.throws(() => flightCourse(bounds, { ...route, ...invalid }));
  }
});

test('the clock waits for steering and resident terrain, with no velocity gain while blocked', () => {
  const run = newFlight();
  fly(course, run, still, east, 5, ready);
  assert.deepEqual(run, newFlight());
  fly(course, run, east, still, 2, () => false);
  assert.deepEqual(run, { ...newFlight(), status: 'running' });
  fly(course, run, east, still, course.seconds, ready);
  assert.equal(run.status, 'finished');
  assert.equal(run.reached, 2);
  assert.ok(run.elapsed < course.seconds);
  const done = { ...run };
  fly(course, run, east, still, 10, ready);
  assert.deepEqual(run, done);
});

test('a skipped beacon cannot score, steering resists extreme crosswind and time runs out', () => {
  const run = newFlight();
  const reverse = flightCourse(bounds, { ...route, gates: [[0, 5], [4, 0]] });
  fly(reverse, run, east, still, 2, ready);
  assert.ok(run.east > 4);
  assert.equal(run.reached, 0);
  fly(reverse, run, east, { east: 0, north: -1000 }, 100, ready);
  assert.equal(run.status, 'expired');
  assert.equal(run.elapsed, reverse.seconds);
  assert.equal(run.reached, 0);
  assert.ok(run.north < 0 && Math.abs(run.vn) <= reverse.speed * 0.19);
  assert.ok(run.east <= bounds.east && run.north >= bounds.south);
});
