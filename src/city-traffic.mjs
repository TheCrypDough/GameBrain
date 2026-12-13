import { readFile } from 'node:fs/promises';
import { streetTriangles } from './environment-district.mjs';
import { StudioError } from './studio-fields.mjs';

export const trafficModes = { off: 'No traffic', light: 'Light traffic', busy: 'Rush hour' };
const carCounts = { light: 2, busy: 6 };
const round = value => Math.round(value * 10000) / 10000;

// Clockwise circuits stay in the right lane. Never route across an absent link.
function circuits({ nodes, links, width }, seed) {
  const east = new Map(), north = new Map();
  for (const [a, b] of links) (nodes[a][0] === nodes[b][0] ? north : east).set(a, b);
  const candidates = [];
  for (const [sw, se] of east) {
    const nw = north.get(sw), ne = north.get(se);
    if (nw === undefined || ne === undefined || east.get(nw) !== ne) continue;
    const [x, y] = nodes[sw], [right, top] = nodes[ne];
    let value = (seed ^ Math.imul(sw + 1, 0x9e3779b1)) >>> 0;
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0;
    const phase = value / 4294967296;
    candidates.push({ corners: [sw, se, ne, nw], phase, samples: lane(x, y, right, top, width) });
  }
  return candidates.sort((a, b) => a.phase - b.phase);
}

function lane(x, y, right, top, width) {
  const offset = width * .14, radius = width * .37;
  const inset = offset + radius;
  const corners = [[right - inset, top - inset], [right - inset, y + inset],
    [x + inset, y + inset], [x + inset, top - inset]];
  const points = [];
  const slow = Math.sqrt(radius * 3);
  const add = (east, north, speed) => points.push({ east, north, speed, up: -Infinity });
  for (let side = 0; side < 4; side++) {
    const [cx, cy] = corners[side], [nx, ny] = corners[(side + 1) % 4];
    const angle = -side * Math.PI / 2;
    for (let step = 0; step < 8; step++) {
      const turn = angle + Math.PI / 2 * (1 - step / 8);
      add(cx + radius * Math.cos(turn), cy + radius * Math.sin(turn), slow);
    }
    const distance = Math.hypot(nx - cx, ny - cy);
    const steps = Math.ceil(distance / 1.5);
    for (let step = 0; step < steps; step++) {
      const ratio = step / steps;
      const run = Math.min(ratio, 1 - ratio) * distance;
      // Accelerate and brake at 2 m/s² on the straight, up to 36 km/h.
      add(cx + radius * Math.cos(angle) + (nx - cx) * ratio,
        cy + radius * Math.sin(angle) + (ny - cy) * ratio, Math.min(10, Math.sqrt(slow * slow + 4 * run)));
    }
  }
  points.push(points[0]);
  return points;
}

// Bucket the bounded set of probes, then visit each pinned road triangle once.
// A route touching a tile seam can pick up its height from either side.
function surfaceProbe(routes) {
  const cells = new Map();
  const bucket = n => Math.floor(n / 8);
  for (const route of routes) for (const p of route.samples) {
    const key = bucket(p.east) * 16384 + bucket(p.north);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  return ([x,y,z], [u,v,w], [a,b,c]) => {
    const area = (u-x)*(b-y) - (v-y)*(a-x);
    if (Math.abs(area) < 1e-10) return;
    const right = bucket(Math.max(x,u,a)), top = bucket(Math.max(y,v,b));
    for (let i = bucket(Math.min(x,u,a)); i <= right; i++) {
      for (let j = bucket(Math.min(y,v,b)); j <= top; j++) {
        const probes = cells.get(i * 16384 + j);
        if (!probes) continue;
        for (const p of probes) {
          const dx = p.east - x, dy = p.north - y;
          const s = (dx * (b-y) - dy * (a-x)) / area;
          const t = (dy * (u-x) - dx * (v-y)) / area;
          if (s >= -1e-6 && t >= -1e-6 && s + t <= 1.000001) p.up = Math.max(p.up, z + s*(w-z) + t*(c-z));
        }
      }
    }
  };
}

function track(samples, origin) {
  const points = [];
  let time = 0, last;
  for (const p of samples) {
    if (last) time += 2 * Math.hypot(p.east-last.east, p.north-last.north, p.up-last.up) / (p.speed + last.speed);
    points.push(round(time), round(p.east - origin.east), round(p.up - origin.up), round(origin.north - p.north));
    last = p;
  }
  return points;
}

export async function trafficPlan(district, origin, water, seed) {
  const streets = district?.city.streets;
  if (!streets) throw new StudioError('Choose a generated district with paved streets or turn traffic off.', 422);
  const candidates = circuits(streets, seed);
  const probe = surfaceProbe(candidates);
  for (const { model } of streets.models) await streetTriangles(await readFile(district.files[model]), probe);
  const routes = [], used = new Set();
  for (const { samples, corners, phase } of candidates) {
    if (corners.some(index => used.has(index)) || samples.some(p => p.up <= water + streets.surfaceOffsetMeters)) continue;
    for (const index of corners) used.add(index);
    routes.push({ phase: round(phase), corners, points: track(samples, origin) });
    if (routes.length === 24) break;
  }
  if (!routes.length) throw new StudioError('Traffic needs a complete dry block. Lower the water, choose another paved district or turn traffic off.', 422);
  // Open the camera on an interior loop when possible. An outer street can point off the map.
  const mean = axis => streets.nodes.reduce((sum, point) => sum + point[axis], 0) / streets.nodes.length;
  const east = mean(0), north = mean(1);
  const distance = ({ corners }) => {
    const [x, y] = streets.nodes[corners[0]], [u, v] = streets.nodes[corners[2]];
    return Math.hypot((x + u) / 2 - east, (y + v) / 2 - north);
  };
  routes.sort((a, b) => distance(a) - distance(b));
  const perRoute = carCounts[origin.traffic];
  return { schema: 1, perRoute, count: routes.length * perRoute, scale: streets.width === 5 ? .74 : 1,
    columns: ['seconds', 'east', 'up', 'south'], routes };
}
