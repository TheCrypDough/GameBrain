// Shot coordinates are metres east, north and above still water at launch.
// Keep these values independent of frame rate and Three's negative Z axis.
const lerp = (a, b, t) => a + (b - a) * t;
const round = n => Math.round(n * 100) / 100;
const distance = (a, b) => Math.hypot(a.east - b.east, a.north - b.north);

export function defaultMove({ min, max }, roof, cue) {
  const size = Math.min(max.x - min.x, max.y - min.y);
  const clearance = Math.max(roof + 9, Math.min(185, size * .23));
  const mark = (x, y, h) => ({ east: round(lerp(min.x, max.x, x)),
    north: round(-lerp(min.y, max.y, y)), height: round(h) });
  return { version: 1, move: 'travel', ease: true, cue, angle: 39, sweep: 110,
    from: mark(.29, .77, clearance * 1.25), to: mark(.62, .4, clearance),
    aim: mark(.5, .5, Math.max(1, roof * .22)) };
}

export function shotPose(plan, fraction) {
  const { from, to, aim, move, angle, sweep } = plan;
  const p = Math.max(0, Math.min(1, fraction));
  const t = plan.ease ? p * p * (3 - 2 * p) : p;
  if (move === 'orbit') {
    const a = t * sweep * Math.PI / 180;
    const x = from.east - aim.east, y = from.north - aim.north;
    return { eye: { east: aim.east + x * Math.cos(a) + y * Math.sin(a),
      north: aim.north - x * Math.sin(a) + y * Math.cos(a), height: from.height }, target: aim };
  }
  const eye = { east: lerp(from.east, to.east, t), north: lerp(from.north, to.north, t),
    height: lerp(from.height, to.height, t) };
  if (move === 'track') return { eye, target: aim };
  const length = distance(from, to);
  return { eye, target: { east: eye.east + (to.east - from.east) / length,
    north: eye.north + (to.north - from.north) / length, height: eye.height - Math.tan(angle * Math.PI / 180) } };
}

export function routeMarks(move) {
  return move === 'travel' ? ['from', 'to'] : move === 'orbit' ? ['from', 'aim'] : ['from', 'to', 'aim'];
}

// Accept only the fields this version actually uses. Never merge arbitrary
// input into player, camera or scene objects.
export function checkedMove(value, { min, max }, end) {
  const between = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
  if (value?.version !== 1 || !['track','travel','orbit'].includes(value.move) ||
      ![5,10,15,25].includes(value.duration) || !['wide','tall','square'].includes(value.frame) ||
      typeof value.ease !== 'boolean') throw new Error('Choose a valid camera plan, frame and duration.');
  if (!between(value.cue, 0, end)) throw new Error(`Set the weather cue between 0 and ${end} seconds.`);
  if (!between(value.angle, 1, 85) || !between(Math.abs(value.sweep), 1, 360) || !Number.isFinite(value.sweep)) {
    throw new Error('Use 1–85° of tilt and a clockwise or counterclockwise arc of 1–360°.');
  }
  const { version, move, frame, ease, duration, angle, sweep, cue } = value;
  const plan = { version, move, frame, ease, duration, angle, sweep, cue };
  for (const name of ['from','to','aim']) {
    const { east, north, height } = value[name] ?? {};
    if (!between(east, min.x, max.x) || !between(north, -max.y, -min.y)) throw new Error('Keep all marks inside this landscape.');
    const low = name === 'aim' ? 0 : 1;
    if (!between(height, low, 5000)) throw new Error(`Use heights of ${low}–5000 metres above still water.`);
    plan[name] = { east, north, height };
  }
  const { from, to, aim } = plan;
  const span = distance(from, to);
  if (move === 'travel' && span < 1) throw new Error('Separate the start and end by at least one metre.');
  if (move === 'track' && Math.hypot(span, from.height - to.height) < 1) throw new Error('Move the end or change its height.');
  if (move !== 'travel') {
    const projection = ((aim.east - from.east) * (to.east - from.east) +
      (aim.north - from.north) * (to.north - from.north)) / (span * span || 1);
    const t = move === 'orbit' ? 0 : Math.max(0, Math.min(1, projection));
    if (distance(aim, { east: lerp(from.east, to.east, t), north: lerp(from.north, to.north, t) }) < 1) {
      throw new Error('Move the subject at least one metre off the camera path to avoid a flip.');
    }
  }
  return plan;
}

// Only checked numeric plans and weather switches cross into the sandbox.
export function checkedSequence(value, bounds, end, hasAlternate) {
  const invalid = () => { throw new Error('Use three shots in one frame format, up to 25 seconds total, with available weather.'); };
  if (value?.version !== 1 || !Array.isArray(value.shots) || value.shots.length !== 3) invalid();
  const shots = value.shots.map(shot => {
    if (typeof shot?.alternate !== 'boolean' || (shot.alternate && !hasAlternate)) invalid();
    return { alternate: shot.alternate, plan: checkedMove(shot.plan, bounds, end) };
  });
  const duration = shots.reduce((sum, shot) => sum + shot.plan.duration, 0);
  if (duration > 25 || shots.some(shot => shot.plan.frame !== shots[0].plan.frame)) invalid();
  return { version: 1, shots, duration };
}

export function sequencePosition(sequence, fraction) {
  let remaining = Math.min(1, Math.max(0, fraction)) * sequence.duration;
  for (const [index, shot] of sequence.shots.entries()) {
    if (remaining < shot.plan.duration || index === sequence.shots.length - 1) {
      return { ...shot, index, progress: remaining / shot.plan.duration };
    }
    remaining -= shot.plan.duration;
  }
}
