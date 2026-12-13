import { createHash } from 'node:crypto';
import { foliageGround } from './environment-foliage.mjs';
import { streetPlan } from './city-streets.mjs';
import { choice, StudioError } from './studio-fields.mjs';

export const districtStyles = { village: 'Hillside village', blocks: 'Courtyard blocks', skyline: 'Downtown skyline' };
export const streetModes = { paved: 'Paved streets and crossings', none: 'Leave corridors open' };
export const cityDefaults = { style: 'skyline', seed: 42, columns: 6, rows: 6, east: 50, north: 50, grade: 20, water: 0, streets: 'paved' };

export function cityRecipe(fields) {
  function integer(key, label, min, max) {
    const text = fields[key]?.trim() ?? '';
    if (!/^-?\d{1,10}$/u.test(text) || +text < min || +text > max) {
      throw new StudioError(`${label} must be a whole number between ${min} and ${max}.`);
    }
    return +text;
  }
  const paved = choice(fields.streets ?? 'none', streetModes, 'street setting') === 'paved';
  return { ...(paved ? { version: 2, streets: 'paved' } : { version: 1 }),
    style: choice(fields.style, districtStyles, 'district style'), seed: integer('seed', 'Seed', 0, 0xffffffff),
    columns: integer('columns', 'Block columns', 1, 20), rows: integer('rows', 'Block rows', 1, 20),
    east: integer('east', 'East position', 0, 100), north: integer('north', 'North position', 0, 100),
    grade: integer('grade', 'Maximum grade', 1, 100), water: integer('water', 'Water level', -15000, 12000) };
}

// Invert the terrain compiler's local east/north/up projection, including the height of the land.
function geographicPoint(anchor, east, north, height) {
  const radians = Math.PI / 180;
  const lat = anchor.latitude * radians;
  const z = anchor.radius + height;
  const horizontal = z * Math.cos(lat) - north * Math.sin(lat);
  const vertical = z * Math.sin(lat) + north * Math.cos(lat);
  const longitude = anchor.longitude + Math.atan2(east, horizontal) / radians;
  const latitude = Math.atan2(vertical, Math.hypot(east, horizontal)) / radians;
  return [Number((((longitude + 540) % 360) - 180).toFixed(10)), Number(latitude.toFixed(10))];
}

// A quantized heightmap can hide a steep edge. Inspect every mesh cell touched by the plot.
function plotRisk(surfaces, box, recipe) {
  let steep = false;
  for (const { grid, heights } of surfaces) {
    const { westMeters: w, eastMeters: e, southMeters: s, northMeters: n, metersPerSample: step } = grid;
    if (box.x >= e || box.y >= n || box.right <= w || box.top <= s) continue;
    const left = Math.max(0, Math.floor((box.x - w) / step));
    const right = Math.min(grid.columns - 1, Math.ceil((box.right - w) / step));
    const first = Math.max(0, Math.floor((n - box.top) / step));
    const last = Math.min(grid.rows - 1, Math.ceil((n - box.y) / step));
    for (let row = first; row <= last; row++) {
      for (let col = left; col <= right; col++) {
        const index = row * grid.columns + col;
        if (heights[index] <= recipe.water) return 'water';
        if (!steep && row < last && col < right) {
          const below = index + grid.columns;
          const cell = foliageGround(heights[index], heights[index+1], heights[below], heights[below+1], step, 0);
          steep = cell.grade * 100 > recipe.grade;
        }
      }
    }
  }
  return steep ? 'steep' : null;
}

function boxRing({ x, y, right, top }, inset = 0) {
  const w = x + inset, s = y + inset, e = right - inset, n = top - inset;
  return [[w,s], [e,s], [e,n], [w,n], [w,s]];
}

export function districtPlan(anchor, landscape, recipe) {
  const { westMeters, southMeters, eastMeters, northMeters } = landscape.bounds;
  const { style, columns, rows, east, north } = recipe;
  const pitch = { village: 64, blocks: 84, skyline: 100 }[style];
  const width = pitch * columns, depth = pitch * rows;
  const spanX = eastMeters - westMeters, spanY = northMeters - southMeters;
  if (width > spanX + 1e-6 || depth > spanY + 1e-6) {
    throw new StudioError(`This plan needs ${width} × ${depth} m. The selected terrain fits ${Math.floor((spanX + 1e-6) / pitch)} columns and ${Math.floor((spanY + 1e-6) / pitch)} rows of ${pitch} m blocks. Choose fewer blocks or a larger region.`, 422);
  }
  const west = westMeters + (spanX - width) * east / 100;
  const south = southMeters + (spanY - depth) * north / 100;
  let state = recipe.seed;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const features = [], lots = [];
  const summary = { water: 0, steep: 0, parks: 0, buildings: 0, tallestFloors: 0 };
  const place = (id, box, floors, courtyard) => {
    const reason = plotRisk(landscape.surfaces, box, recipe);
    if (reason) { summary[reason]++; return; }
    const rings = [boxRing(box)];
    if (courtyard) rings.push(boxRing(box, 12).reverse());
    const coordinates = rings.map(ring => ring.map(([x,y]) => geographicPoint(anchor, x, y, landscape.samples.height(x,y))));
    const longitudes = coordinates[0].map(([lon]) => lon);
    if (Math.max(...longitudes) - Math.min(...longitudes) > 180) {
      throw new StudioError('Move the district clear of the antimeridian or pole before generating footprints.', 422);
    }
    features.push({ type: 'Feature', id, properties: { names: { primary: id }, num_floors: floors },
      geometry: { type: 'Polygon', coordinates } });
    lots.push({ rings, floors });
    summary.buildings++;
    summary.tallestFloors = Math.max(summary.tallestFloors, floors);
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = west + i * pitch, y = south + j * pitch;
      const center = i === Math.floor(columns / 2) && j === Math.floor(rows / 2);
      const name = `${style}-${i + 1}-${j + 1}`;
      if (!center && random() < .1) { summary.parks++; continue; }
      const radius = Math.hypot((i + .5) / columns - .5, (j + .5) / rows - .5);
      if (style === 'blocks' && (center || random() < .68)) {
        const margin = 8 + random() * 7;
        place(name, { x: x + margin, y: y + margin, right: x + pitch - margin, top: y + pitch - margin },
          3 + Math.floor(random() * 6), true);
        continue;
      }
      const village = style === 'village';
      const wide = style === 'skyline' && (center || random() < .15);
      const divisions = wide ? 1 : village || style === 'blocks' ? 2 : 3;
      const street = village ? 10 : 16, lot = (pitch - street) / divisions;
      for (let k = 0; k < divisions * divisions; k++) {
        const u = x + street / 2 + (k % divisions) * lot, v = y + street / 2 + Math.floor(k / divisions) * lot;
        const size = lot * (village ? .38 + random() * .28 : .6 + random() * .27);
        const length = lot * (village ? .47 + random() * .31 : .6 + random() * .27);
        const a = u + (lot - size) * (.22 + random() * .56), b = v + (lot - length) * (.22 + random() * .56);
        const floors = village ? 1 + Math.floor(random() * 3) : style === 'blocks' ? 2 + Math.floor(random() * 5) :
          center ? 60 : 3 + Math.floor((1 - radius) ** 2 * (8 + random() * 39));
        place(`${name}-${k + 1}`, { x: a, y: b, right: a + size, top: b + length }, floors, false);
      }
    }
  }
  const area = { west, south, width, depth, pitch };
  const bytes = Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }));
  const streets = recipe.streets === 'paved' ? streetPlan(area, recipe, box => plotRisk(landscape.surfaces, box, recipe)) : null;
  return { bytes, area, summary, lots, streets };
}

export function cityPreviewKey(input, bytes, streets) {
  const key = createHash('sha256').update(JSON.stringify(input)).update(bytes);
  if (streets) key.update(JSON.stringify(streets));
  return key.digest('hex');
}

export function reliefGrid({ samples }, { width, depth, west, south }, water) {
  const step = Math.max(width, depth) / 80;
  const rows = Math.ceil(depth / step), columns = Math.ceil(width / step);
  const heights = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, col) =>
    samples.height(west + (col + .5) * width / columns, south + depth - (row + .5) * depth / rows)));
  const min = Math.min(...heights.flat()), max = Math.max(...heights.flat());
  return heights.map(row => row.map(z => z <= water ? 0 : 1 + Math.round(5 * (z - min) / Math.max(1, max - min))));
}
