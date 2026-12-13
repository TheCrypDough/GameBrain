import { createHash } from 'node:crypto';
import { insideBuilding } from './environment-district.mjs';

export const foliageFile = 'foliage.json';
const species = ['evergreen', 'broadleaf', 'shrub'];

export function foliageGround(northwest, northeast, southwest, southeast, spacing, metersPerCode) {
  // Bound both possible mesh diagonals, including steep narrow terrain that a wider probe can miss.
  const east = Math.max(Math.abs(northeast - northwest), Math.abs(southeast - southwest));
  const north = Math.max(Math.abs(northwest - southwest), Math.abs(northeast - southeast));
  const twist = northwest + southeast - southwest - northeast;
  return { grade: Math.hypot(east, north) / spacing, uncertainty: Math.abs(twist) / 4 + metersPerCode / 2 + 0.005 };
}

function variation(x, y, seed) {
  let bits = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ seed;
  bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
  bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 2 ** 32;
}

function plantTile(tile, water, seed, buildings, onStreet) {
  const { westMeters: west, southMeters: south, eastMeters: east, northMeters: north } = tile.receipt.grid;
  const { height, ground } = tile.samples;
  const spacing = Math.max(12, Math.ceil((east - west) / 40));
  const nearby = buildings.filter(box => box.west < east + 8 && box.east > west - 8 &&
    box.south < north + 8 && box.north > south - 8);
  const plants = [];
  for (let row = Math.floor(south / spacing); row * spacing < north; row++) {
    for (let column = Math.floor(west / spacing); column * spacing < east; column++) {
      const x = spacing * (column + 0.15 + 0.7 * variation(column, row, seed));
      const y = spacing * (row + 0.15 + 0.7 * variation(column, row, seed ^ 0x215547));
      if (x < west || x >= east || y < south || y >= north) continue;
      const habitat = Math.sin(x / 143 + seed % 101) * Math.cos(y / 101 - seed % 97);
      if (variation(column, row, seed ^ 0x7c8f) > 0.64 + habitat * 0.31) continue;
      const up = height(x, y);
      const { grade, uncertainty } = ground(x, y);
      if (grade > 0.66 || uncertainty > 0.24 || up - uncertainty < water + 0.7) continue;
      const kind = variation(column, row, seed ^ 0x5b450b);
      const size = variation(column, row, seed ^ 0x61a8ef);
      const type = kind < 0.46 && grade < 0.46 ? 0 : kind < 0.79 && grade < 0.52 ? 1 : 2;
      const metres = type === 0 ? 5.5 + 7 * size : type === 1 ? 4.5 + 5 * size : 0.8 + 1.7 * size;
      const yaw = variation(column, row, seed ^ 0x291631) * Math.PI * 2;
      // Leave room for the full crown to sway beside a building.
      const crownClearance = metres * (type === 0 ? 0.47 : type === 1 ? 0.67 : 0.83);
      if (!insideBuilding(nearby, x, y, crownClearance) && !onStreet?.(x, y, crownClearance)) {
        plants.push([type, x, y, up - uncertainty - 0.04, metres, yaw].map(value => Number(value.toFixed(5))));
      }
    }
  }
  return plants;
}

export function buildFoliage(tiles, water, seed, buildings, onStreet) {
  const groups = tiles.map(({ tile, model }) => ({ model, plants: plantTile(tile, water, seed, buildings, onStreet) }));
  const count = groups.reduce((sum, group) => sum + group.plants.length, 0);
  const bytes = Buffer.from(JSON.stringify({ schema: 1, species, columns: ['speciesIndex', 'east', 'north', 'rootUp',
    'height', 'yawRadians'], groups }) + '\n');
  return { bytes, record: { schema: 1, file: foliageFile, count, sha256: createHash('sha256').update(bytes).digest('hex') } };
}
