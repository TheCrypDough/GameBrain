import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function environmentLayout(selection, directory) {
  const { geography, profile, title } = selection.timeline;
  const layout = geography?.landscape;
  const origin = geography?.placement ?? { up: 0, east: 0, north: 0, span: 56 };
  const grid = geography && JSON.parse(await readFile(join(directory, 'terrain.json'), 'utf8')).grid;
  const tiles = [];
  function include(model, bounds, visualOnly = false) {
    const west = bounds.westMeters - origin.east;
    const south = bounds.southMeters - origin.north;
    const east = bounds.eastMeters - origin.east;
    const north = bounds.northMeters - origin.north;
    const water = origin.span / 2 + 2;
    tiles.push({ model, west, south, east, north, keep: east >= -water && west <= water && north >= -water && south <= water,
      ...(visualOnly && { visualOnly }) });
  }
  if (geography) {
    include(geography.city && !geography.city.chunks ? 'district.glb' : 'terrain.glb', grid);
    for (const tile of layout?.neighbors ?? []) include(tile.model, tile.grid);
    for (const road of geography.city?.streets?.models ?? []) {
      include(road.model, road.tile === 1 ? grid : layout.neighbors[road.tile - 2].grid, true);
    }
    for (const chunk of geography.city?.chunks ?? []) include(chunk.model, chunk.bounds);
  }
  const plants = [];
  if (geography?.foliage) {
    const foliage = JSON.parse(await readFile(join(directory, 'foliage.json'), 'utf8'));
    const tileIndices = new Map(tiles.map((tile, index) => [tile.model, index]));
    for (const { model, plants: points } of foliage.groups) {
      const tile = tileIndices.get(model);
      if (tile === undefined) throw new Error('Woodland tile does not match the environment’s models.');
      for (const [kind, east, north, up, height, yaw] of points) {
        plants.push({ kind, tile, east: east - origin.east, north: north - origin.north, up: up - origin.up, height, yaw });
      }
    }
  }
  for (const [index, [east, up, south]] of (geography?.reeds ?? []).entries()) {
    plants.push({ kind: 3, tile: -1, east, north: -south, up,
      height: .52 + ((profile.seed + index * 293) % 997) / 997 * .92, yaw: 0 });
  }
  const bounds = layout?.bounds ?? grid;
  const region = geography?.regionalWater;
  if (region && (region.schema !== 1 || region.file !== 'regional-water.bin' ||
      ![region.columns, region.rows].every(n => Number.isInteger(n) && n >= 2 && n <= 2048) ||
      region.west !== bounds.westMeters - origin.east || region.south !== bounds.southMeters - origin.north ||
      region.width !== bounds.eastMeters - bounds.westMeters || region.length !== bounds.northMeters - bounds.southMeters)) {
    throw new Error('The regional water field does not match the selected terrain.');
  }
  return {
    title, credit: selection.kit.credit ?? '', rights: selection.kit.rights ?? '',
    ...(geography?.traffic && { traffic: geography.traffic }),
    east: origin.east, north: origin.north, up: origin.up, mapped: Boolean(geography),
    waterWidth: origin.span, waterLength: geography ? origin.span : 34,
    west: bounds ? bounds.westMeters - origin.east : -32, south: bounds ? bounds.southMeters - origin.north : -21,
    right: bounds ? bounds.eastMeters - origin.east : 32, top: bounds ? bounds.northMeters - origin.north : 21,
    highest: Math.max(geography?.elevation.max ?? 0, geography?.city ? geography.city.highestRoof - origin.up : 0),
    coastalSamples: geography?.coastalWaves?.samples ?? 0, coastalSpan: geography?.coastalWaves?.span ?? 0,
    ...(region && { regionalColumns: region.columns, regionalRows: region.rows, regionalSha256: region.sha256 }),
    storm: Boolean(profile.storm), tiles, plants, ...(layout?.overview && { overview: layout.overview })
  };
}
