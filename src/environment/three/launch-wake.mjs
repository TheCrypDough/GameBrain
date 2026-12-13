// Damped waves in a moving square of water. Keep the lattice stationary in
// the current's frame and slide the window by whole cells under the launch.
export const wakeSide = 97;
const dx = .38, dt = 1 / 30, half = (wakeSide - 1) / 2;
// Wave speed 4.8 m/s. The squared Courant number must stay below .5 in 2D.
const courant2 = (4.8 * dt / dx) ** 2;

export function launchWake() {
  const n = wakeSide;
  const field = () => new Float32Array(n * n);
  let height = field(), prior = field(), foam = field();
  let next = field(), old = field(), bubbles = field();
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
    east += state.currentEast * dt;
    south -= state.currentNorth * dt;
    const sx = Math.round((hull.x - east) / dx);
    const sz = Math.round((hull.z - south) / dx);
    east += sx * dx;
    south += sz * dx;
    const s = Math.sin(hull.heading), c = Math.cos(hull.heading);
    const power = Math.min(1, hull.speed ** 2 / 85 + hull.impact / 48);
    for (let row = 0; row < n; row++) {
      const z = south + (row - half) * dx - hull.z;
      for (let col = 0; col < n; col++) {
        const to = row * n + col, from = to + sx + sz * n;
        let h = 0, previous = 0, f = 0;
        if (!first && col + sx > 0 && col + sx < n - 1 && row + sz > 0 && row + sz < n - 1) {
          previous = height[from];
          const laplace = height[from - 1] + height[from + 1] + height[from - n] + height[from + n] - 4 * previous;
          h = (previous + .962 * (previous - prior[from]) + courant2 * laplace) * damping[to];
          f = foam[from] * .968 * damping[to];
        }
        if (power > .001 && Math.abs(z) < 3 && Math.abs(col - half) < 9) {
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
        next[to] = Math.max(-.4, Math.min(.4, h));
        old[to] = previous;
        bubbles[to] = f;
        pixels[to * 4] = Math.round(128 + 310 * next[to]);
        pixels[to * 4 + 1] = Math.round(255 * Math.min(f, 1));
      }
    }
    [height, next] = [next, height];
    [prior, old] = [old, prior];
    [foam, bubbles] = [bubbles, foam];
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
