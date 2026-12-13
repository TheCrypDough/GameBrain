import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildingChunkGeometry, insideBuilding } from './environment-district.mjs';
import { loadCoastalWaves, loadRegionalWater, sampleRegionalDepth } from './environment-sampler.mjs';
import { defaultRescue } from './environment/three/launch-physics.mjs';
import { StudioError } from './studio-fields.mjs';

// One metre per cell in the rescue editor. Row zero is north. Clearance
// includes a two-metre turning radius around the centre of the launch.
const extent = 180, side = extent * 2 + 1;
const index = (x, z) => (z + extent) * side + x + extent;
const inside = (x, z) => Math.max(Math.abs(x), Math.abs(z)) <= extent;
const clearance = [];
for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
  if (x * x + z * z <= 5) clearance.push(z * side + x);
}

// Keep the chart usable offline without decoding the city's glTF meshes on
// each rehearsal. Rasterize their actual roof triangles, including courtyards.
export const obstructionFile = 'rescue-buildings.bin';
const maskLength = Math.ceil(side * side / 8);
export async function coastalBuildings(directory, { city, placement }, level) {
  const mask = Buffer.alloc(maskLength);
  const chunks = city.chunks ?? [{ model: 'district.glb', buildings: city.buildings }];
  for (const { model, buildings } of chunks) {
    const geometry = await buildingChunkGeometry(await readFile(join(directory, model)), buildings, city.terrainMesh);
    for (const box of geometry.buildings) {
      if (box.roof < placement.up + level - .3) continue;
      const west = Math.max(-extent, Math.ceil(box.west - placement.east - .5));
      const east = Math.min(extent, Math.floor(box.east - placement.east + .5));
      const top = Math.max(-extent, Math.ceil(placement.north - box.north - .5));
      const bottom = Math.min(extent, Math.floor(placement.north - box.south + .5));
      for (let z = top; z <= bottom; z++) for (let x = west; x <= east; x++) {
        if (!insideBuilding([box], x + placement.east, placement.north - z, .5)) continue;
        const i = index(x, z);
        mask[i >> 3] |= 1 << (i & 7);
      }
    }
  }
  return mask;
}

export function coastalWaters(geography, bytes, waveBytes, buildings) {
  if (!geography?.regionalWater) throw new StudioError('Enable water across connected terrain to start a coastal rescue.');
  const region = loadRegionalWater(bytes, geography.regionalWater);
  const coast = geography.coastalWaves && loadCoastalWaves(waveBytes, geography.coastalWaves);
  const { west, south, width, length } = region;
  if (geography.city && buildings?.length !== maskLength) throw new StudioError('Rebuild the rescue to restore its waterfront chart.', 409);
  function depth(x, z) {
    if (x < west + .7 || x >= west + width - .7 || -z <= south + .7 || -z > south + length - .7) return 0;
    if (buildings && inside(x, z)) {
      const i = index(Math.round(x), Math.round(z));
      if (buildings[i >> 3] & (1 << (i & 7))) return 0;
    }
    return sampleRegionalDepth(region, x, -z);
  }
  const afloat = (x, z) => depth(x, z) > .3;
  // Classify land, shoals, deep water and reachable moorings separately.
  const cells = Buffer.alloc(side * side);
  for (let z = -extent; z <= extent; z++) for (let x = -extent; x <= extent; x++) {
    const metres = depth(x, z);
    cells[index(x, z)] = metres > .35 ? 2 : metres > 0 ? 1 : 0;
  }
  const queue = new Int32Array(cells.length);
  let tail = 0;
  function visit(i) {
    const col = i % side;
    if (cells[i] !== 2 || col < 2 || col >= side - 2 || i < 2 * side || i >= cells.length - 2 * side) return;
    // Five centimetres beyond the hull collision limit at the edges and
    // at least 65 cm beneath the centre. Narrow channels need both checks.
    if (depth(col - extent, Math.floor(i / side) - extent) < .65 || clearance.some(offset => cells[i + offset] < 2)) return;
    cells[i] = 3;
    queue[tail++] = i;
  }
  visit(index(0, 0));
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    visit(i - 1); visit(i + 1); visit(i - side); visit(i + side);
  }
  if (!tail) throw new StudioError('Move the launch to deeper water with at least five metres of room to turn.', 409);
  const clear = (x, z) => inside(x, z) && cells[index(x, z)] === 3;
  return { coast, region, afloat, clear, chart: { side, cells: cells.toString('base64') } };
}

export function checkMoorings({ clear }, rules) {
  const invalid = rules.rafts.findIndex(({ x, z }) => !clear(x, z));
  if (invalid >= 0) throw new StudioError(`Place crew ${invalid + 1} in deep water connected to the launch, clear of the shore.`);
  return rules;
}

// Prefer a sequence of broad turns. Reject any leg whose direct approach
// leaves the clear channel. Smaller coves can host one or two crews.
export function coastalCourse({ clear }) {
  const start = { x: 0, z: 0 };
  const points = [start];
  let best = [], attempts = 0;
  function leg(distance, angle) {
    const from = points.at(-1);
    const x = Math.round(from.x + Math.sin(angle) * distance);
    const z = Math.round(from.z - Math.cos(angle) * distance);
    if (!clear(x, z) || points.some(p => Math.hypot(p.x - x, p.z - z) < 20)) return;
    for (let step = 1; step < distance * 2; step++) {
      const t = step / (distance * 2);
      if (!clear(Math.round(from.x + t * (x - from.x)), Math.round(from.z + t * (z - from.z)))) return;
    }
    return { x, z };
  }
  // Look past the first available mooring. A narrow inlet can leave a
  // perfectly clear first leg with no space for the second crew.
  function explore(bearing) {
    const turn = [0, -.65, 1.2][points.length - 1];
    for (let i = 0; i < 48 && attempts < 12000 && best.length < 3; i++) {
      const angle = bearing + turn + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 24;
      for (const distance of [36, 30, 25, 21, 20]) {
        attempts++;
        const next = leg(distance, angle);
        if (!next) continue;
        points.push(next);
        if (points.length - 1 > best.length) best = points.slice(1);
        if (best.length === 3) return;
        explore(angle);
        points.pop();
        if (best.length === 3) return;
      }
    }
  }
  explore(0);
  if (!best.length) throw new StudioError('No clear 20 m rescue approach. Try a larger channel or explore from the helm.', 409);
  return { ...defaultRescue(), rafts: best };
}
