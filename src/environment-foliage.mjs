import { createHash } from 'node:crypto';
import { plantTile } from './environment-plants.mjs';
import { insideBuilding } from './environment-district.mjs';

export const foliageFile = 'foliage.json';
const species = ['evergreen', 'broadleaf', 'shrub'];

export { foliageGround } from './environment-plants.mjs';

export function buildFoliage(tiles, water, seed, buildings, onStreet) {
  const groups = tiles.map(({ tile, model }) => ({ model, plants: plantTile(tile, water, seed, buildings, onStreet, insideBuilding) }));
  const count = groups.reduce((sum, group) => sum + group.plants.length, 0);
  const bytes = Buffer.from(JSON.stringify({ schema: 1, species, columns: ['speciesIndex', 'east', 'north', 'rootUp',
    'height', 'yawRadians'], groups }) + '\n');
  return { bytes, record: { schema: 1, file: foliageFile, count, sha256: createHash('sha256').update(bytes).digest('hex') } };
}
