import { setImmediate } from 'node:timers/promises';
import { flightCourse, fly, newFlight } from './environment/three/flight-course.mjs';
import { sampleEnvironment, sampleWind } from './environment-sampler.mjs';
import { flightRuleSha256, simulatorSha256 } from './flight-runtime.mjs';

export const flightPaces = { expert: 'Expert', normal: 'Standard', easy: 'Relaxed' };
const directions = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const pilots = [
  { name: 'Eight directions', ticks: 3, stride: 1 },
  { name: 'Single key', ticks: 10, stride: 2 }
];
const loaded = () => true;
const rounded = n => Math.round(n * 100) / 100;

// Both pilots send only keyboard inputs. A slower pilot holds each key for half a second,
// including after crossing a gate. Sample the same local wind as the playable course.
async function rehearse(course, profile, origin, pilot, take, trace) {
  const run = newFlight();
  const track = [];
  const splits = [];
  const every = Math.ceil(course.seconds * 20 / 500);
  let input, closest = Infinity, closestAtLimit, limitPoint;
  function record() {
    track.push([rounded(run.elapsed), rounded(run.east), rounded(run.north), run.reached]);
  }
  if (trace) record();
  // The clock is the only difference between paces. Continue past the selected limit to
  // measure how much a longer allowance could help, without counting extra gates as scored.
  const longest = flightCourse(course.bounds, { ...course, pace: 'easy' });
  for (let tick = 0; tick < longest.seconds * 20 && run.status !== 'finished'; tick++) {
    if (tick && tick % 2000 === 0) await setImmediate();
    const before = run.reached;
    const [e, n] = course.gates[before];
    if (tick % pilot.ticks === 0) {
      const angle = Math.atan2(n - run.north, e - run.east);
      const index = Math.round(angle * 4 / Math.PI / pilot.stride) * pilot.stride;
      const [east, north] = directions[(8 + index) % 8];
      input = { east, north };
    }
    const wind = sampleWind(profile, sampleEnvironment(profile, run.elapsed), origin.east + run.east, origin.north + run.north);
    fly(longest, run, input, wind, (tick + 1) / 20 - run.elapsed, loaded);
    closest = Math.min(closest, Math.hypot(e - run.east, n - run.north));
    if (run.reached !== before) {
      splits.push(run.elapsed);
      const next = course.gates[run.reached];
      if (next) closest = Math.hypot(next[0] - run.east, next[1] - run.north);
    }
    const atLimit = tick + 1 === course.seconds * 20;
    if (trace && limitPoint === undefined && ((tick + 1) % every === 0 || atLimit || run.reached !== before)) record();
    if (atLimit) {
      limitPoint = run.reached;
      closestAtLimit = closest;
    }
  }
  const finish = run.status === 'finished' ? run.elapsed : null;
  const reached = limitPoint ?? run.reached;
  const completed = reached === course.gates.length;
  return { finish, track, splits: splits.slice(0, reached).map(rounded), result: {
    take, steering: pilot.name, reached, finished: completed,
    ...(completed ? { time: rounded(finish), spare: rounded(course.seconds - finish) }
      : { missed: reached + 1, closestMetres: rounded(closestAtLimit),
        ...(finish !== null && { extraSeconds: rounded(finish - course.seconds) }) })
  } };
}

export async function rehearseFlight({ course, profile, second, origin }, { trace = false } = {}) {
  const runs = [];
  for (const [index, weather] of [profile, second].entries()) {
    if (!weather) continue;
    for (const pilot of pilots) runs.push(await rehearse(course, weather, origin, pilot, index ? 'Alternate' : 'Main', trace));
  }
  const options = Object.entries(flightPaces).map(([pace, label]) => {
    const { seconds } = flightCourse(course.bounds, { ...course, pace });
    const finished = runs.filter(r => r.finish !== null && r.finish <= seconds + 1e-8);
    const spare = finished.length === runs.length ? rounded(seconds - Math.max(...finished.map(r => r.finish))) : null;
    return { pace, label, seconds, finishes: finished.length, spare };
  });
  const recommended = options.find(option => option.spare !== null && option.spare >= option.seconds * .15);
  const current = options.find(option => option.pace === course.pace);
  const advice = recommended
    ? (current === recommended ? 'Keep ' : 'Try ') + recommended.label + ' (' + recommended.seconds + ' s) for at least 15% to spare on every simulated run.'
    : options.at(-1).spare !== null ? 'Relaxed fits every simulated run with less than 15% to spare on the slowest. Test the tightest turn with a player.'
    : 'Even Relaxed leaves an unfinished run. Check the approach to the missed beacon before raising the limit.';
  const results = runs.map(run => run.result);
  const margin = result => result.spare ?? -(result.extraSeconds ?? Infinity);
  const limiting = results.reduce((a, b) => {
    if (a.reached !== b.reached) return a.reached < b.reached ? a : b;
    return margin(a) < margin(b) ? a : b;
  });
  const focus = `${limiting.take} weather, ${limiting.steering.toLowerCase()} input. ` + (limiting.finished
    ? `The slowest run finished in ${limiting.time} s with ${limiting.spare} s left.`
    : `The ${course.seconds} s limit expired before beacon ${limiting.missed}.` +
      (limiting.extraSeconds !== undefined ? ` Finishing took ${limiting.extraSeconds} s more.` : ''));
  return { runs, summary: {
    flightRuleSha256, simulatorSha256,
    method: 'Studio flight rules at 20 Hz with all tiles loaded. Eight directions update every 150 ms, single-key steering every 500 ms.',
    pace: course.pace, seconds: course.seconds, beacons: course.gates.length,
    results, options, focus, advice, suggestedPace: recommended?.pace ?? 'easy'
  } };
}
