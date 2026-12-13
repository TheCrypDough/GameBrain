// Damped waves in a moving square of water. Keep the lattice stationary in
// the current's frame and slide the window by whole cells under the launch.
export const wakeSide = 97;
const dx = .38, dt = 1 / 30, half = (wakeSide - 1) / 2;
// Wave speed 4.8 m/s. The squared Courant number must stay below .5 in 2D.
const courant2 = (4.8 * dt / dx) ** 2;
const deep = 4.8 ** 2 / 9.81;

// Follow the fragment shader's shoreline when both maps exist. For a patch
// alone, extract the depth channel once into the regional sampler's layout.
export function wakeBed(coast, region) {
  if (region || !coast) return region;
  const { samples, span } = coast;
  const data = new DataView(new ArrayBuffer(samples * samples * 4));
  for (let i = 0; i < samples * samples; i++) data.setFloat32(i * 4, coast.data.getFloat32(i * 16, true), true);
  return { columns: samples, rows: samples, west: -span / 2, south: -span / 2, width: span, length: span, data };
}

// The pressure footprint is wider than the hull. Require an edge-connected
// wet path back to the keel so it cannot seed waves beyond a narrow bank.
function reachesHull(depth, col, row) {
  while (col !== half || row !== half) {
    if (Math.abs(col - half) >= Math.abs(row - half)) col += Math.sign(half - col);
    else row += Math.sign(half - row);
    if (!depth[row * wakeSide + col]) return false;
  }
  return true;
}

export function launchWake(depthAt) {
  const n = wakeSide;
  const field = () => new Float32Array(n * n);
  let height = field(), prior = field(), foam = field();
  let next = field(), old = field(), bubbles = field();
  let depth = depthAt && field(), bed = depthAt && field();
  const damping = field();
  const pixels = new Uint8Array(n * n * 4);
  for (let i = 0; i < height.length; i++) {
    const x = i % n, z = Math.floor(i / n);
    const edge = Math.min(x, z, n - x - 1, n - z - 1);
    damping[i] = 1 - .12 * Math.max(0, 1 - edge / 10) ** 2;
  }
  let east, south, pending = 0;
  const span = (n - 1) * dx;

  function step(hull, state, first) {
    const lastEast = east, lastSouth = south;
    east += state.currentEast * dt;
    south -= state.currentNorth * dt;
    const sx = Math.round((hull.x - east) / dx);
    const sz = Math.round((hull.z - south) / dx);
    east += sx * dx;
    south += sz * dx;
    // Terrain stays fixed in world space as the current carries the grid.
    // Keep the old bed for the wave stencil and reject transport onto dry land.
    const moved = depthAt && (first || east !== lastEast || south !== lastSouth);
    if (moved) {
      for (let row = 0; row < n; row++) {
        const north = (half - row) * dx - south;
        for (let col = 0; col < n; col++) {
          bed[row * n + col] = Math.max(0, Math.min(deep, depthAt(east + (col - half) * dx, north)));
        }
      }
    }
    const destination = moved ? bed : depth;
    const s = Math.sin(hull.heading), c = Math.cos(hull.heading);
    const power = Math.min(1, hull.speed ** 2 / 85 + hull.impact / 48);
    for (let row = 0; row < n; row++) {
      const z = south + (row - half) * dx - hull.z;
      for (let col = 0; col < n; col++) {
        const to = row * n + col, from = to + sx + sz * n;
        let h = 0, previous = 0, f = 0;
        const limit = destination ? Math.min(.4, .39 * destination[to]) : .4;
        const inside = col + sx > 0 && col + sx < n - 1 && row + sz > 0 && row + sz < n - 1;
        if (limit && !first && inside && (!depth || depth[from])) {
          previous = height[from];
          let laplace, bank = false;
          if (depth) {
            // Symmetric face speeds squared = min(4.8², g * shallower depth).
            // A dry neighbour has zero flux, so the wave reflects at the bank.
            const d = depth[from];
            const left = Math.min(d, depth[from - 1]), right = Math.min(d, depth[from + 1]);
            const up = Math.min(d, depth[from - n]), down = Math.min(d, depth[from + n]);
            laplace = (left * (height[from - 1] - previous) + right * (height[from + 1] - previous)
              + up * (height[from - n] - previous) + down * (height[from + n] - previous)) / deep;
            bank = !left || !right || !up || !down;
          } else laplace = height[from - 1] + height[from + 1] + height[from - n] + height[from + n] - 4 * previous;
          h = (previous + .962 * (previous - prior[from]) + courant2 * laplace) * damping[to];
          f = foam[from] * .968 * damping[to];
          if (bank) f = Math.max(f, Math.min(1, Math.abs(h - previous) * 36));
        }
        if (limit && power > .001 && Math.abs(z) < 3 && Math.abs(col - half) < 9 &&
            (!destination || reachesHull(destination, col, row))) {
          const x = east + (col - half) * dx - hull.x;
          const across = Math.abs(x * c + z * s), aft = z * c - x * s;
          // A travelling pressure trough between two bow ridges. Breaking
          // water and prop wash outlast the local pressure disturbance.
          const bow = Math.max(0, 1 - Math.abs(aft + .55) * .68);
          const ridge = Math.max(0, 1 - Math.abs(across - .97) * 1.65);
          const keel = Math.max(0, 1 - across / .85);
          h += .052 * bow * power * (ridge - 1.3 * keel);
          if (aft > -1.15 && aft < 2.45) f = Math.max(f, power * (ridge + (aft > 1.45 ? keel : 0)));
        }
        next[to] = Math.max(-limit, Math.min(limit, h));
        old[to] = Math.max(-limit, Math.min(limit, previous));
        bubbles[to] = f;
        pixels[to * 4] = Math.round(128 + 310 * next[to]);
        pixels[to * 4 + 1] = Math.round(255 * Math.min(f, 1));
      }
    }
    [height, next] = [next, height];
    [prior, old] = [old, prior];
    [foam, bubbles] = [bubbles, foam];
    if (moved) [depth, bed] = [bed, depth];
  }

  return {
    pixels, span,
    get east() { return east; },
    get south() { return south; },
    reset() { east = undefined; pending = 0; },
    update(hull, state, delta) {
      if (east === undefined) {
        east = hull.x;
        south = hull.z;
        step(hull, state, true);
        return true;
      }
      pending += delta;
      if (pending < dt) return false;
      while (pending >= dt) { step(hull, state, false); pending -= dt; }
      return true;
    }
  };
}
