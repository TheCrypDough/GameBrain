// Metres in the Three.js frame (+x east, +z south). Heading turns clockwise
// from north. The six stations span the wetted part of the 4.6 m launch.
const stations = [[-.48, -1.73], [.48, -1.73], [-.89, 0], [.89, 0], [-.77, 1.73], [.77, 1.73]];
const clamp = (x, limit) => Math.max(-limit, Math.min(limit, x));
const tick = 1 / 90;

export function launchHull(x, z, waterLevel) {
  return { x, z, y: waterLevel + .17, vx: 0, vz: 0, vy: 0,
    heading: 0, yaw: 0, pitch: 0, roll: 0, pitchSpeed: 0, rollSpeed: 0,
    elapsed: 0, speed: 0, grounded: false, remainder: 0, impact: 0 };
}

export function fitsChannel(x, z, heading, afloat) {
  const s = Math.sin(heading), c = Math.cos(heading);
  return afloat(x, z) && stations.every(([side, aft]) => afloat(x + c * side - s * aft, z + s * side + c * aft));
}

function integrate(h, throttle, wheel, state, surface, afloat) {
  const s = Math.sin(h.heading), c = Math.cos(h.heading);
  // Resolve drag along and across the keel, relative to the moving water.
  const u = h.vx - state.currentEast, v = h.vz + state.currentNorth;
  const ahead = u * s - v * c;
  const across = u * c + v * s;
  let lift = 0, pitchTorque = 0, rollTorque = 0;
  const pitch = Math.sin(h.pitch), roll = Math.sin(h.roll);
  for (const [side, aft] of stations) {
    const water = surface(h.x + c * side - s * aft, h.z + s * side + c * aft);
    const depth = water - (h.y + side * roll - aft * pitch - .40);
    if (depth <= 0) continue;
    // The hull displaces its weight at .23 m draft. Dampen each contact
    // independently, including its vertical speed from the other two axes.
    const speed = h.vy + side * h.rollSpeed - aft * h.pitchSpeed;
    const force = Math.max(0, 9.81 * Math.min(depth / .23, 3.4) - speed * 7.8 * Math.min(1, depth / .23)) / stations.length;
    lift += force;
    pitchTorque -= aft * force;
    rollTorque += side * force;
  }
  const traction = Math.min(1, lift / 8);
  const thrust = throttle * (throttle < 0 ? 6 : 11) * traction;
  const drive = thrust - traction * ahead * (.29 + .054 * Math.abs(ahead));
  const lateral = -traction * across * (3.1 + .27 * Math.abs(across));
  const airX = state.windEast - h.vx, airZ = -state.windNorth - h.vz;
  const wind = .0016 * Math.hypot(airX, airZ);
  h.vx += (s * drive + c * lateral + wind * airX) * tick;
  h.vz += (-c * drive + s * lateral + wind * airZ) * tick;
  const turn = wheel * (ahead < -1 ? -1 : 1) * (.65 + .55 * Math.min(1, Math.abs(ahead) / 5));
  h.yaw += (turn * traction - h.yaw) * 4.5 * tick;
  const heading = h.heading + h.yaw * tick;
  const x = h.x + h.vx * tick, z = h.z + h.vz * tick;
  h.grounded = Boolean(afloat && !fitsChannel(x, z, heading, afloat));
  if (h.grounded) {
    // No translation through a bank or unloaded seam. Allow turning to back out.
    if (fitsChannel(h.x, h.z, heading, afloat)) h.heading = heading;
    h.vx = h.vz = 0;
  } else {
    h.x = x; h.z = z; h.heading = heading;
  }
  h.speed = Math.hypot(h.vx - state.currentEast, h.vz + state.currentNorth);
  h.impact = Math.max(h.impact * .93, Math.max(0, lift - 13));
  h.vy += (lift - 9.81) * tick;
  h.y += h.vy * tick;
  h.pitchSpeed += (pitchTorque / 2.3 + .24 * thrust - 1.2 * h.pitchSpeed) * tick;
  h.rollSpeed += (rollTorque / .78 - .56 * h.yaw * ahead - 1.4 * h.rollSpeed) * tick;
  h.pitch = clamp(h.pitch + h.pitchSpeed * tick, .62);
  h.roll = clamp(h.roll + h.rollSpeed * tick, .76);
  h.elapsed += tick;
}

export function advanceLaunch(hull, seconds, throttle, wheel, state, surface, afloat) {
  hull.remainder += Math.min(.1, seconds);
  while (hull.remainder + 1e-10 >= tick) {
    integrate(hull, throttle, wheel, state, surface, afloat);
    hull.remainder -= tick;
  }
}

// The crew drift with the current even while the skipper is turning around.
// Match their velocity for a short interval before transferring anyone.
export function defaultRescue() {
  return { rafts: [{ x: 0, z: -44 }, { x: 45, z: -82 }, { x: -23, z: -115 }],
    pickupRadius: 6, pickupSpeed: 3, alongsideSeconds: .45 };
}

export function rescueRun(x, z, rules = defaultRescue(), moored = false) {
  return {
    ...rules, rafts: rules.rafts.map(raft => ({ x: x + raft.x, z: z + raft.z })),
    aboard: 0, alongside: 0, finished: 0, moored
  };
}

// A moored crew is stationary over the seabed. For drifting crews the
// water-relative speed is the closing speed.
export const transferSpeed = (run, hull) => run?.moored ? Math.hypot(hull.vx, hull.vz) : hull.speed;

export function guideRescue(run, hull, state, delta) {
  const target = run.rafts[run.aboard];
  if (!target) return null;
  if (!run.moored) for (const raft of run.rafts) {
    raft.x += state.currentEast * delta;
    raft.z -= state.currentNorth * delta;
  }
  const dx = target.x - hull.x, dz = target.z - hull.z;
  const bearing = Math.atan2(dx, -dz) - hull.heading;
  const distance = Math.hypot(dx, dz);
  const near = distance <= run.pickupRadius;
  run.alongside = near && transferSpeed(run, hull) <= run.pickupSpeed ? run.alongside + delta : 0;
  if (run.alongside >= run.alongsideSeconds) {
    run.aboard++;
    run.alongside = 0;
    if (run.aboard === run.rafts.length) run.finished = hull.elapsed;
  }
  return { distance, near, bearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)) };
}
