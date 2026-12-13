import { crc32, deflateSync } from 'node:zlib';
import { streetBoxes } from './city-streets.mjs';

export const flightMapFile = 'flight-map.png';

function chunk(name, bytes) {
  const data = Buffer.alloc(12 + bytes.length);
  data.writeUInt32BE(bytes.length);
  data.write(name, 4, 'ascii');
  bytes.copy(data, 8);
  data.writeUInt32BE(crc32(data.subarray(4, -4)), data.length - 4);
  return data;
}

function encodePng(width, height, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2; // RGB, one unfiltered scanline per row.
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

// Clip each row against the three projected roof edges. The triangles already
// preserve openings, so a courtyard stays visible even inside a large building.
function roofMask(buildings, width, height, west, north, dx, dy) {
  const mask = new Uint8Array(width * height);
  for (const building of buildings) for (const triangle of building.footprint) {
    const first = Math.max(0, Math.ceil((north - triangle.north) / dy - 0.5));
    const last = Math.min(height - 1, Math.floor((north - triangle.south) / dy - 0.5));
    for (let row = first; row <= last; row++) {
      const y = north - (row + 0.5) * dy;
      let left = triangle.west;
      let right = triangle.east;
      for (const axis of triangle.axes) {
        const shift = y * axis.y;
        if (axis.x === 0) {
          if (shift < axis.low || shift > axis.high) { right = -Infinity; break; }
        } else {
          const a = (axis.low - shift) / axis.x;
          const b = (axis.high - shift) / axis.x;
          left = Math.max(left, Math.min(a, b));
          right = Math.min(right, Math.max(a, b));
        }
      }
      const start = Math.max(0, Math.ceil((left - west) / dx - 0.5));
      const end = Math.min(width - 1, Math.floor((right - west) / dx - 0.5));
      if (end >= start) mask.fill(1, row * width + start, row * width + end + 1);
    }
  }
  return mask;
}

const ramp = [[22, 76, 97], [98, 169, 138], [225, 201, 145], [255, 247, 228]];
const breaks = [0, .57, .9, 1];

export function flightMap(bounds, samples, buildings, depthAt, streets) {
  const { westMeters: west, northMeters: north } = bounds;
  const spanX = bounds.eastMeters - west, spanY = north - bounds.southMeters;
  const scale = 768 / Math.max(spanX, spanY);
  const width = Math.round(spanX * scale), height = Math.round(spanY * scale);
  const dx = spanX / width, dy = spanY / height;
  const elevations = new Float32Array(width * height);
  let low = Infinity, high = -Infinity;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = samples.height(west + (x + .5) * dx, north - (y + .5) * dy);
    if (!Number.isFinite(value)) throw new Error('A flight map sample is outside the terrain.');
    elevations[y * width + x] = value;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  const roofs = roofMask(buildings, width, height, west, north, dx, dy);
  const roads = streets && new Uint8Array(width * height);
  if (streets) for (const box of streetBoxes(streets)) {
    const start = Math.max(0, Math.ceil((box.x - west) / dx - .5));
    const end = Math.min(width - 1, Math.floor((box.right - west) / dx - .5));
    const first = Math.max(0, Math.ceil((north - box.top) / dy - .5));
    const last = Math.min(height - 1, Math.floor((north - box.y) / dy - .5));
    if (end >= start) for (let row = first; row <= last; row++) roads.fill(1, row * width + start, row * width + end + 1);
  }
  const range = Math.max(.01, high - low);
  const pixels = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const at = i * 3 + y + 1;
    const l = x ? i - 1 : i, r = x + 1 < width ? i + 1 : i;
    const t = y ? i - width : i, b = y + 1 < height ? i + width : i;
    if (roofs[i]) {
      const interior = roofs[l] && roofs[r] && roofs[t] && roofs[b];
      pixels.writeUIntBE(interior ? 0xf8eee1 : 0x203739, at, 3);
      continue;
    }
    const depth = depthAt?.(west + (x + .5) * dx, north - (y + .5) * dy);
    if (depth > 0) {
      pixels.writeUIntBE(depth < 1 ? 0x52d6d1 : depth < 4 ? 0x188cba : 0x105385, at, 3);
      continue;
    }
    if (roads?.[i]) {
      pixels.writeUIntBE(0x3a4956, at, 3);
      continue;
    }
    const z = Math.max(0, Math.min(1, (elevations[i] - low) / range));
    const band = z < breaks[1] ? 0 : z < breaks[2] ? 1 : 2;
    const mix = (z - breaks[band]) / (breaks[band + 1] - breaks[band]);
    const xRise = (elevations[r] - elevations[l]) / (2 * range);
    const yRise = (elevations[b] - elevations[t]) / (2 * range);
    const slope = Math.abs(xRise) + Math.abs(yRise);
    const edge = Math.abs(z * 16 - Math.round(z * 16));
    const contour = slope < 1e-5 ? 1 : .68 + .32 * Math.min(1, edge / (slope * 24));
    const shade = contour * (1 + Math.max(-.38, Math.min(.25, (xRise + yRise) * 55)));
    for (let c = 0; c < 3; c++) {
      const color = ramp[band][c] * (1 - mix) + ramp[band + 1][c] * mix;
      pixels[at + c] = Math.min(255, Math.round(color * shade));
    }
  }
  return { record: { file: flightMapFile, width, height, bounds }, bytes: encodePng(width, height, pixels) };
}
