import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { terrainMeshEdges } from './environment-district.mjs';
import { StudioError } from './studio-fields.mjs';
import { overviewGrid } from './terrain-overview.mjs';

export const maxLandscapeTiles = 16;
export const companionFieldPrefix = 'companion-';
const tolerance = 1e-7;

export async function composeLandscape(tiles, { overview = false, elevations = false } = {}) {
  const { receipt: origin } = tiles[0];
  const reference = origin.grid;
  const step = reference.metersPerSample;
  const size = step * (reference.columns - 1);
  const west = Math.min(...tiles.map(tile => tile.receipt.grid.westMeters));
  const south = Math.min(...tiles.map(tile => tile.receipt.grid.southMeters));
  const cells = new Map();
  for (const tile of tiles) {
    const { receipt } = tile;
    const grid = receipt.grid;
    if (!isDeepStrictEqual(receipt.anchor, origin.anchor) || grid.columns !== reference.columns || grid.rows !== reference.rows ||
        Math.abs(grid.metersPerSample - step) > tolerance ||
        receipt.heightmap.minimumMeters !== origin.heightmap.minimumMeters ||
        receipt.heightmap.metersPerCode !== origin.heightmap.metersPerCode) {
      throw new StudioError('Use terrain tiles with the same origin, tile width, grid size, and heightmap range.', 409);
    }
    const x = Math.round((grid.westMeters - west) / size);
    const y = Math.round((grid.southMeters - south) / size);
    const key = `${x},${y}`;
    if (Math.abs(grid.westMeters - (west + x * size)) > tolerance ||
        Math.abs(grid.southMeters - (south + y * size)) > tolerance ||
        Math.abs(grid.eastMeters - (west + (x + 1) * size)) > tolerance ||
        Math.abs(grid.northMeters - (south + (y + 1) * size)) > tolerance || cells.has(key)) {
      throw new StudioError('Arrange the terrain tiles edge to edge without overlaps.', 409);
    }
    cells.set(key, { tile, x, y });
  }
  const columns = Math.max(...[...cells.values()].map(cell => cell.x)) + 1;
  const rows = Math.max(...[...cells.values()].map(cell => cell.y)) + 1;
  if (columns * rows !== cells.size) throw new StudioError('Fill every cell in the rectangular terrain layout.', 409);
  const preview = [], surfaces = [];
  try {
    for (const cell of cells.values()) {
      const mesh = await readFile(cell.tile.files['terrain.glb']);
      const grid = cell.tile.receipt.grid;
      const reduced = overview && overviewGrid(grid);
      // Reuse the mesh validation pass for decisions that need the original float heights.
      const heights = elevations && new Float32Array(grid.rows * grid.columns).fill(NaN);
      function visit(row, column, x, height, z) {
        if (reduced) reduced.visit(row, column, x, height, z);
        if (heights) {
          const index = row * grid.columns + column;
          if (Number.isFinite(heights[index]) && heights[index] !== height) throw new Error('Conflicting terrain heights.');
          heights[index] = height;
        }
      }
      cell.edges = await terrainMeshEdges(mesh, grid, heights || reduced ? visit : undefined);
      if (heights) {
        if (!heights.every(Number.isFinite)) throw new Error('Incomplete terrain heights.');
        surfaces.push({ grid, heights });
      }
      if (reduced) preview.push(reduced.mesh());
    }
  } catch {
    throw new StudioError('A saved terrain mesh does not match its elevation grid.', 409);
  }
  function matchSeam(current, next, horizontal) {
    if (!next) return;
    const [near, far] = horizontal ? [current.edges.east, next.edges.west] : [current.edges.north, next.edges.south];
    const a = current.tile.samples.code;
    const b = next.tile.samples.code;
    const last = reference.columns - 1;
    // A legacy tile can round to the adjoining code even when the actual mesh edge agrees.
    const heightsMatch = near.every((height, index) => Math.abs(height - far[index]) <= 0.005 &&
      Math.abs(horizontal ? a(index, last) - b(index, 0) : a(0, index) - b(last, index)) <= 1);
    if (!heightsMatch) throw new StudioError('Adjoining terrain elevations differ along a shared edge. Use tiles with matching edge elevations.', 409);
  }
  for (const cell of cells.values()) {
    matchSeam(cell, cells.get(`${cell.x + 1},${cell.y}`), true);
    matchSeam(cell, cells.get(`${cell.x},${cell.y + 1}`), false);
  }
  const bounds = { westMeters: west, southMeters: south, eastMeters: west + columns * size, northMeters: south + rows * size,
    metersPerSample: step };
  function overlaps(tile, east, north, width, length) {
    const { westMeters, eastMeters, southMeters, northMeters } = tile.receipt.grid;
    return east + width >= westMeters - tolerance && east - width <= eastMeters + tolerance &&
      north + length >= southMeters - tolerance && north - length <= northMeters + tolerance;
  }
  return { bounds, preview, ...(elevations && { surfaces }), samples: {
    height(east, north) {
      return tiles.find(tile => overlaps(tile, east, north, 0, 0))?.samples.height(east, north) ?? NaN;
    },
    highestUnderHull(east, north) {
      return Math.max(...tiles.filter(tile => overlaps(tile, east, north, 0.65, 0.9))
        .map(tile => tile.samples.highestUnderHull(east, north)));
    }
  } };
}
