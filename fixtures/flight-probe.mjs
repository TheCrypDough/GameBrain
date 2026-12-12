import assert from 'node:assert/strict';
import { flightBounds, flightCourse, fly, newFlight } from '../src/environment/three/flight-course.mjs';
import { sampleEnvironment, sampleWind } from '../src/environment-sampler.mjs';

// Replay identical controls in the portable engine runtimes. Each computes its own local wind.
export function flightProbe(profile) {
  const course = flightCourse(flightBounds(), { title: 'Relay', pace: 'expert', gates: [[3, 0], [3, 8], [12, 8], [12, 0]] });
  const inputs = [], expected = [];
  for (const finish of [true, false]) {
    const run = newFlight();
    function step(east, north, dt, reset = 0) {
      const wind = sampleWind(profile, sampleEnvironment(profile, run.elapsed), run.east, run.north);
      fly(course, run, { east, north }, wind, dt, () => true);
      inputs.push([east, north, dt, reset]);
      expected.push([run.east, run.north, run.ve, run.vn, run.elapsed, run.reached,
        ['ready', 'running', 'finished', 'expired'].indexOf(run.status)]);
    }
    step(0, 0, 1, 1);
    for (let i = 0; i < 1000 && (run.status === 'ready' || run.status === 'running'); i++) {
      const [x, y] = course.gates[run.reached];
      const length = Math.hypot(x - run.east, y - run.north);
      if (finish) step((x - run.east) / length, (y - run.north) / length, .05);
      else step(-1, -1, .13);
    }
    assert.equal(run.status, finish ? 'finished' : 'expired');
    if (!finish) assert.equal(run.north, course.bounds.south);
    step(1, 1, 2);
  }
  return { inputs, expected, course };
}
