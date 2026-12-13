import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { advanceLaunch, guideRescue, launchHull, rescueRun, transferSpeed } from './environment/three/launch-physics.mjs';
import { checkMoorings } from './coastal-rescue.mjs';
import { environmentWaves, sampleEnvironment, sampleWater } from './environment-sampler.mjs';
import { rescueRuleSha256 } from './flight-runtime.mjs';
import { checkedRescue } from './rescue-rules.mjs';
import { StudioError } from './studio-fields.mjs';

const simulatorSha256 = createHash('sha256').update(rescueRuleSha256)
  .update((await readFile(new URL(import.meta.url), 'utf8')).replaceAll('\r\n', '\n')).digest('hex');
const coastalSha256 = createHash('sha256').update(simulatorSha256)
  .update((await readFile(new URL('./coastal-rescue.mjs', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')).digest('hex');
const round = n => Math.round(n * 100) / 100;
const dt = 1 / 30;
const pilots = [{ steering: 'Combined keys', ticks: 3, single: false }, { steering: 'Single key', ticks: 12, single: true }];

// Take keyboard decisions from range, relative bearing and speed only.
// Neither pilot can change the weather, teleport or set the boat velocity.
function steer(hull, run, single) {
  const raft = run.rafts[run.aboard];
  const x = raft.x - hull.x, north = hull.z - raft.z;
  const turn = Math.atan2(x, north) - hull.heading;
  const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
  const distance = Math.hypot(x, north);
  const inside = distance <= run.pickupRadius - .9;
  let wheel = !inside && Math.abs(angle) > (single ? .25 : .14) ? Math.sign(angle) : 0;
  const target = inside ? 0 : Math.abs(angle) > .68 ? 1.2 :
    Math.min(11, Math.max(2.5, (distance - run.pickupRadius * .5) * .9));
  const speed = transferSpeed(run, hull);
  let throttle = speed < target - .45 ? 1 : speed > target + (single ? 1.2 : 1.45) ? -1 : 0;
  if (single && wheel && throttle) {
    if (throttle < 0) wheel = 0;
    else throttle = 0;
  }
  const length = Math.hypot(wheel, throttle) || 1;
  return [throttle / length, wheel / length];
}

async function drive(rules, profile, pilot, take, trace, waters) {
  const hull = launchHull(0, 0, profile.waterLevel);
  const run = rescueRun(0, 0, rules, Boolean(waters)), waves = environmentWaves(profile.seed);
  if (waters) hull.heading = Math.atan2(run.rafts[0].x, -run.rafts[0].z);
  let groundings = 0;
  const track = [], splits = [];
  let input, near = false, closest = Infinity, passes = 0, fastEntries = 0, lastPickup = 0;
  const record = () => track.push([round(hull.elapsed), round(hull.x), round(-hull.z), run.aboard,
    round(run.rafts[0].x - rules.rafts[0].x), round(rules.rafts[0].z - run.rafts[0].z), round(transferSpeed(run, hull))]);
  if (trace) record();
  // Stop after 90 s without a pickup. This is a compute limit, never a player deadline.
  for (let tick = 0; !run.finished && tick - lastPickup < 2700; tick++) {
    if (tick && tick % 450 === 0) await setImmediate();
    if (tick % pilot.ticks === 0) input = steer(hull, run, pilot.single);
    const state = sampleEnvironment(profile, tick * dt);
    const grounded = hull.grounded;
    advanceLaunch(hull, dt, ...input, state, (x, z) => sampleWater(profile, waves, state, x, -z, waters?.coast, waters?.region), waters?.afloat);
    if (!grounded && hull.grounded) groundings++;
    const before = run.aboard;
    const guide = guideRescue(run, hull, state, dt);
    closest = Math.min(closest, guide.distance);
    if (!near && guide.near && transferSpeed(run, hull) > rules.pickupSpeed) fastEntries++;
    if (near && !guide.near) passes++;
    near = guide.near;
    if (before !== run.aboard) {
      splits.push(round(hull.elapsed));
      lastPickup = tick + 1;
      closest = Infinity;
      near = false;
    }
    if (trace && ((tick + 1) % 9 === 0 || before !== run.aboard || tick + 1 - lastPickup === 2700)) record();
  }
  const result = { take, steering: pilot.steering, reached: run.aboard, finished: Boolean(run.finished),
    time: round(hull.elapsed), passes, fastEntries, splits, ...(waters && { groundings }),
    ...(!run.finished && { missed: run.aboard + 1, closest: round(closest) }) };
  return { result, track };
}

async function driveAll(profile, second, rules, trace, waters) {
  const runs = [];
  for (const [take, weather] of [['Main', profile], ['Alternate', second]]) {
    if (weather) for (const pilot of pilots) runs.push(await drive(rules, weather, pilot, take, trace, waters));
  }
  return runs;
}

export function moveCrew(rules, { crew, to }) {
  return checkedRescue({ ...rules, rafts: rules.rafts.map((p, i) => i + 1 === crew ? to : p) });
}

export const coordinates = point => `${Math.abs(point.x)} m ${point.x < 0 ? 'west' : 'east'}, ${Math.abs(point.z)} m ${point.z > 0 ? 'south' : 'north'}`;

// A hull that never reached the approach needs a route experiment. Try
// cardinal legs of similar length, changing just one starting position.
async function tryApproach(profile, second, rules, results, crew, waters) {
  const from = rules.rafts[crew - 1], previous = rules.rafts[crew - 2] ?? { x: 0, z: 0 };
  const length = Math.round(Math.hypot(from.x - previous.x, from.z - previous.z));
  const distance = p => Math.hypot(p.x - from.x, p.z - from.z);
  const candidates = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([x, z]) => ({ x: previous.x + x * length, z: previous.z + z * length }))
    .filter(p => distance(p) > 0 && Math.max(Math.abs(p.x), Math.abs(p.z)) <= 180)
    .sort((a, b) => distance(a) - distance(b));
  for (const to of candidates.slice(0, 2)) {
    let adjusted;
    try {
      adjusted = moveCrew(rules, { crew, to });
      if (waters) checkMoorings(waters, adjusted);
    }
    catch (error) { if (error instanceof StudioError) continue; throw error; }
    const rerun = (await driveAll(profile, second, adjusted, false, waters)).map(run => run.result);
    if (rerun.every((r, i) => r.reached >= results[i].reached) && rerun.some((r, i) => r.finished && !results[i].finished)) {
      return { crew, from, to, finishes: rerun.filter(r => r.finished).length, results: rerun };
    }
  }
}

export async function rehearseRescue({ profile, second, rules, waters }, { trace = false, suggest = true } = {}) {
  if (waters) checkMoorings(waters, rules);
  const runs = await driveAll(profile, second, rules, trace, waters);
  const results = runs.map(run => run.result);
  const finishes = results.filter(run => run.finished).length;
  const limiting = results.reduce((a, b) => a.reached < b.reached || a.reached === b.reached && a.time > b.time ? a : b);
  const focus = `${limiting.take} weather, ${limiting.steering.toLowerCase()}. ` + (limiting.finished
    ? `The slowest run took ${limiting.time} s with ${limiting.passes} missed passes.`
    : `Crew ${limiting.missed} ${waters ? 'remained at its mooring' : 'remained adrift'}. The closest approach was ${limiting.closest} m.`);
  const clear = finishes === results.length && !results.some(r => r.passes);
  const tighter = clear && rules.pickupRadius > 3;
  const radius = tighter || rules.pickupRadius === 9 ? rules.pickupRadius - 1 : rules.pickupRadius + 1;
  const distant = !limiting.finished && limiting.closest > rules.pickupRadius + 1;
  const move = suggest && distant && await tryApproach(profile, second, rules, results, limiting.missed, waters);
  const advice = move ? `Moving crew ${move.crew} to ${coordinates(move.to)} raised simulated finishes from ${finishes} to ${move.finishes} of ${results.length}. The other crews, weather and pickup rules stayed fixed.`
    : distant ? 'The pilot never reached the pickup circle. Try changing the approach to the missed raft and check the steering with a player.'
    : clear ? 'Both steering styles cleared every pickup on the first pass. Compare the same route with a different pickup radius.'
    : rules.pickupRadius === 9 ? 'The pickup circle is already at its widest. Try moving the missed raft closer to the approach line.'
    : 'Test a wider pickup circle while keeping speed and hold time fixed.';
  return { runs, ...(waters && { chart: waters.chart }), summary: { rescueRuleSha256, simulatorSha256: waters ? coastalSha256 : simulatorSha256,
    rules, results, finishes, focus, advice, radius,
    ...(move && { move }), ...(waters && { moored: true }),
    method: '30 frames per second, 90 physics steps per second. Combined keys update every 100 ms, single keys every 400 ms. The simulation stops after 90 seconds without a pickup. Players have no time limit.' } };
}
