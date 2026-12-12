// East and north are in metres from launch. The course file has no renderer dependencies.
export function flightBounds(geography) {
  if (!geography) return { west: -27, east: 27, south: -16, north: 16 };
  const grid = geography.flightMap?.bounds ?? geography.landscape?.bounds ?? geography.terrain?.grid;
  if (!grid) return null;
  const { east, north } = geography.placement;
  return { west: grid.westMeters - east, east: grid.eastMeters - east,
    south: grid.southMeters - north, north: grid.northMeters - north };
}

export function starterGates(bounds) {
  const toward = (low, high) => Number(((Math.abs(low) > high ? low : high) * 0.65).toPrecision(6));
  const x = toward(bounds.west, bounds.east);
  const y = toward(bounds.south, bounds.north);
  return [[0, y], [x, y], [x, 0], [0, 0]];
}

export function flightCourse(bounds, { title, gates, pace }) {
  if (!bounds || !Object.values(bounds).every(Number.isFinite)) throw new Error('Rebuild the environment with a flight map first.');
  if (typeof title !== 'string' || !title.trim() || title.length > 60 || /[\x00-\x1f]/u.test(title)) {
    throw new Error('Name the course using 1 to 60 characters.');
  }
  if (!Array.isArray(gates) || gates.length < 2 || gates.length > 16) throw new Error('Mark 2 to 16 checkpoints.');
  const allowance = { easy: 2.6, normal: 1.75, expert: 1.3 };
  if (typeof pace !== 'string' || !Object.hasOwn(allowance, pace)) throw new Error('Choose a course difficulty.');
  const { west, east, south, north } = bounds;
  const radius = Math.min(east - west, north - south) / 34;
  if (radius <= 0 || west > 0 || east < 0 || south > 0 || north < 0) throw new Error('The course needs a valid launch point.');
  const speed = Math.max(radius * 2.5, Math.max(east - west, north - south) / 65);
  let distance = 0;
  let previous = [0, 0];
  for (const [index, gate] of gates.entries()) {
    if (!Array.isArray(gate) || gate.length !== 2 || !gate.every(Number.isFinite) ||
        gate[0] < west || gate[0] > east || gate[1] < south || gate[1] > north) {
      throw new Error(`Checkpoint ${index + 1} must lie inside the map.`);
    }
    const span = Math.hypot(gate[0] - previous[0], gate[1] - previous[1]);
    if (span < radius * 2) throw new Error(`Move checkpoint ${index + 1} at least ${Math.ceil(radius * 20) / 10} m from the previous point.`);
    distance += span;
    previous = gate;
  }
  const seconds = Math.ceil((distance / speed + gates.length * 0.65) * allowance[pace] + 2);
  return { schema: 1, title: title.trim(), pace, bounds, gates, radius, speed, distance, seconds };
}

export function newFlight() {
  return { east: 0, north: 0, ve: 0, vn: 0, elapsed: 0, reached: 0, status: 'ready' };
}

// Integrate short steps so wind and turning inertia remain consistent on slow displays.
export function fly(course, run, input, wind, duration, resident) {
  if (run.status === 'ready' && (input.east || input.north)) run.status = 'running';
  if (run.status !== 'running') return;
  const { bounds, speed, radius, seconds, gates } = course;
  const scale = speed / Math.max(1, Math.hypot(input.east, input.north));
  const drift = speed * 0.19 / Math.max(25, Math.hypot(wind.east, wind.north));
  for (let left = duration; left > 0 && run.status === 'running';) {
    const dt = Math.min(1 / 90, left, seconds - run.elapsed);
    const blend = 1 - Math.exp(-6 * dt);
    const ve = run.ve + (input.east * scale + wind.east * drift - run.ve) * blend;
    const vn = run.vn + (input.north * scale + wind.north * drift - run.vn) * blend;
    const x = Math.min(bounds.east, Math.max(bounds.west, run.east + dt * ve));
    const y = Math.min(bounds.north, Math.max(bounds.south, run.north + dt * vn));
    if (!resident(x, y)) return;
    run.ve = ve;
    run.vn = vn;
    run.east = x;
    run.north = y;
    run.elapsed += dt;
    left -= dt;
    const gate = gates[run.reached];
    if (Math.hypot(x - gate[0], y - gate[1]) <= radius) {
      run.reached++;
      if (run.reached === gates.length) run.status = 'finished';
    }
    if (run.elapsed >= seconds && run.status === 'running') run.status = 'expired';
  }
}
