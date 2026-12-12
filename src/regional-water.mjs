import { createHash } from 'node:crypto';
import { loadRegionalWater, sampleRegionalDepth } from './environment-sampler.mjs';
import { StudioError } from './studio-fields.mjs';

// South-to-north rows in the same launch frame as the waves. A signed depth
// preserves a sub-cell shoreline. Only edge-connected wet samples can flood.
export function buildRegionalWater(bounds, origin, level, height) {
  const west = bounds.westMeters - origin.east, south = bounds.southMeters - origin.north;
  const width = bounds.eastMeters - bounds.westMeters, length = bounds.northMeters - bounds.southMeters;
  const count = span => Math.min(2048, Math.max(33, Math.ceil(span / Math.min(2, bounds.metersPerSample)) + 1));
  const columns = count(width), rows = count(length);
  const dx = width / (columns - 1), dy = length / (rows - 1);
  const depths = new Float32Array(columns * rows);
  for (let y = 0; y < rows; y++) {
    const north = y === rows - 1 ? bounds.northMeters : bounds.southMeters + y * dy;
    for (let x = 0; x < columns; x++) {
      const east = x === columns - 1 ? bounds.eastMeters : bounds.westMeters + x * dx;
      const depth = level - height(east, north);
      if (!Number.isFinite(depth)) throw new StudioError('The regional water grid extends beyond the terrain.', 409);
      depths[y * columns + x] = depth;
    }
  }

  const visited = new Uint8Array(depths.length);
  const queue = new Uint32Array(depths.length);
  let tail = 0;
  function visit(i) {
    if (depths[i] > 0 && !visited[i]) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }
  visit(Math.round(-south / dy) * columns + Math.round(-west / dx));
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    if (i % columns !== 0) visit(i - 1);
    if (i % columns !== columns - 1) visit(i + 1);
    if (i >= columns) visit(i - columns);
    if (i + columns < depths.length) visit(i + columns);
  }
  const bytes = Buffer.allocUnsafe(depths.length * 4);
  for (let i = 0; i < depths.length; i++) bytes.writeFloatLE(visited[i] ? depths[i] : Math.min(0, depths[i]), i * 4);
  const record = { file: 'regional-water.bin', schema: 1, columns, rows, west, south, width, length,
    sha256: createHash('sha256').update(bytes).digest('hex') };
  const field = loadRegionalWater(bytes, record);
  const depthAt = (east, north) => sampleRegionalDepth(field, east - origin.east, north - origin.north);
  if (depthAt(origin.east, origin.north) < 0.7) {
    throw new StudioError('The regional grid cannot resolve this launch. Move into deeper open water or use a smaller landscape.', 409);
  }
  return { bytes, record, depthAt };
}
