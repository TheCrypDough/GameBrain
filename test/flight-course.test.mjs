import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flightBounds, flightCourse, fly, newFlight, starterGates } from '../src/environment/three/flight-course.mjs';

const bounds = flightBounds();
const route = { title: 'Bay', pace: 'normal', gates: [[4, 0], [9, 0]] };
const course = flightCourse(bounds, route);
const east = { east: 1, north: 0 };
const still = { east: 0, north: 0 };
const ready = () => true;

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
