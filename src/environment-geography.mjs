import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual, promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import yauzl from 'yauzl';
import { buildCoastalWaveField } from './coastal-wave-field.mjs';
import { buildRegionalWater } from './regional-water.mjs';
import { flightMap } from './terrain-flight-map.mjs';
import { streetClearance, streetModels } from './city-streets.mjs';
import { trafficModes, trafficPlan } from './city-traffic.mjs';
import { trafficFleet } from './traffic-fleet.mjs';
import { terrainCreditsFile, terrainNotices } from './terrain-attribution.mjs';
import { buildingChunkGeometry, cityModelLimit, districtGeometry, insideBuilding } from './environment-district.mjs';
import { companionFieldPrefix, composeLandscape, maxLandscapeTiles } from './environment-landscape.mjs';
import { landscapeOverview } from './terrain-overview.mjs';
import { buildFoliage, foliageGround } from './environment-foliage.mjs';
import { StudioError } from './studio-fields.mjs';
import { generatedTerrainSource } from './terrain-intake.mjs';

const terrainBytes = { 'terrain.glb': 40 * 1024 * 1024, 'heightmap.png': 2 * 1024 * 1024, 'terrain.json': 32 * 1024 };
const cityBytes = { 'city.json': 2 * 1024 * 1024, 'footprints.geojson': 24 * 1024 * 1024 };
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const terrainVersions = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

function metres(value, label, min, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^-?\d{1,6}(?:\.\d{1,9})?$/u.test(text) || Number(text) < min || Number(text) > max) {
    throw new StudioError(`${label} must be between ${min} and ${max} metres.`);
  }
  return Number(text) || 0;
}

export function environmentPlacement(fields) {
  const traffic = fields.traffic ?? 'off';
  if (typeof traffic !== 'string' || !Object.hasOwn(trafficModes, traffic) || (traffic !== 'off' && !fields.cityVersion)) {
    throw new StudioError('Choose a paved city district and a traffic level.');
  }
  const legacy = [fields.adjacentTerrain1, fields.adjacentTerrain2, fields.adjacentTerrain3].filter(Boolean);
  const selected = Object.entries(fields).filter(([name, value]) => name.startsWith(companionFieldPrefix) && value === 'yes')
    .map(([name]) => name.slice(companionFieldPrefix.length));
  const adjacentTerrain = [...legacy, ...selected].sort();
  if (fields.coastalWaves !== undefined && fields.coastalWaves !== 'yes') throw new StudioError('Coastal waves must be enabled with the terrain controls.');
  if (fields.woodland !== undefined && fields.woodland !== 'yes') throw new StudioError('Woodland must be enabled with the terrain controls.');
  if (fields.regionalWater !== undefined && fields.regionalWater !== 'yes') throw new StudioError('Regional water must be enabled with the terrain controls.');
  if (!fields.terrainVersion && !fields.cityVersion && !adjacentTerrain.length && !fields.coastalWaves && !fields.woodland && !fields.regionalWater) return null;
  if (!terrainVersions.test(fields.terrainVersion)) throw new StudioError('Choose a pinned geographic terrain tile.');
  if (fields.cityVersion && !terrainVersions.test(fields.cityVersion)) throw new StudioError('Choose a pinned city district.');
  if (adjacentTerrain.length >= maxLandscapeTiles) throw new StudioError(`A landscape can include up to ${maxLandscapeTiles} terrain tiles.`);
  if (adjacentTerrain.some(version => !terrainVersions.test(version))) throw new StudioError('Choose pinned companion terrain tiles.');
  if (new Set([fields.terrainVersion, ...adjacentTerrain]).size !== adjacentTerrain.length + 1) {
    throw new StudioError('Select distinct terrain tiles for the landscape.');
  }
  const automatic = !fields.launchEast?.trim() && !fields.launchNorth?.trim();
  return { terrainVersion: fields.terrainVersion, ...(fields.cityVersion && { cityVersion: fields.cityVersion }),
    ...(traffic !== 'off' && { traffic }),
    ...(adjacentTerrain.length && { adjacentTerrain }),
    ...(fields.coastalWaves && { coastalWaves: true }),
    ...(fields.regionalWater && { regionalWater: true }),
    ...(fields.woodland && { woodland: true }),
    east: automatic ? null : metres(fields.launchEast, 'Launch east', -50_000, 50_000),
    north: automatic ? null : metres(fields.launchNorth, 'Launch north', -50_000, 50_000),
    up: metres(fields.waterUp, 'Still-water elevation', -15_000, 12_000),
    span: metres(fields.waterSpan, 'Water patch width', 24, 512) };
}

function terrainHeightmap(bytes, receipt) {
  const { rows, columns, northMeters, westMeters, metersPerSample } = receipt.grid;
  const { minimumMeters, metersPerCode } = receipt.heightmap;
  const length = bytes.length >= 45 ? bytes.readUInt32BE(33) : 0;
  if (!pngHeader.equals(bytes.subarray(0, 8)) || length < 1 || bytes.length !== 57 + length ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      bytes.toString('ascii', 37, 41) !== 'IDAT' || bytes.toString('ascii', 49 + length, 53 + length) !== 'IEND' ||
      bytes.readUInt32BE(16) !== columns || bytes.readUInt32BE(20) !== rows || !bytes.subarray(24, 29).equals(Buffer.from([16, 0, 0, 0, 0])) ||
      rows !== columns || ![33, 65, 129, 257, 513].includes(rows) ||
      ![northMeters, westMeters, metersPerSample, minimumMeters, metersPerCode].every(Number.isFinite) ||
      metersPerCode < 0 || metersPerSample <= 0) throw new Error('Invalid terrain heightmap.');
  const stride = columns * 2 + 1;
  const raw = inflateSync(bytes.subarray(41, 41 + length), { maxOutputLength: rows * stride });
  if (raw.length !== rows * stride) throw new Error('Incomplete terrain heights.');
  for (let row = 0; row < rows; row++) if (raw[row * stride] !== 0) throw new Error('Unexpected terrain heightmap filter.');
  const code = (row, column) => raw.readUInt16BE(row * stride + 1 + column * 2);
  const value = (row, column) => minimumMeters + metersPerCode * code(row, column);
  const columnAt = east => Math.max(0, Math.min(columns - 1, (east - westMeters) / metersPerSample));
  const rowAt = north => Math.max(0, Math.min(rows - 1, (northMeters - north) / metersPerSample));
  function height(east, north) {
    const column = columnAt(east);
    const row = rowAt(north);
    const left = Math.floor(column);
    const top = Math.floor(row);
    const right = Math.min(left + 1, columns - 1);
    const bottom = Math.min(top + 1, rows - 1);
    const x = column - left;
    const y = row - top;
    return (1 - y) * ((1 - x) * value(top, left) + x * value(top, right))
      + y * ((1 - x) * value(bottom, left) + x * value(bottom, right));
  }
  function highestUnderHull(east, north) {
    // Include every mesh vertex that could support a triangle below the launch footprint.
    const left = Math.floor(columnAt(east - 0.65));
    const right = Math.ceil(columnAt(east + 0.65));
    const top = Math.floor(rowAt(north + 0.9));
    const bottom = Math.ceil(rowAt(north - 0.9));
    let highest = -Infinity;
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) highest = Math.max(highest, value(row, column));
    }
    return highest;
  }
  function ground(east, north) {
    const left = Math.min(columns - 2, Math.floor(columnAt(east)));
    const top = Math.min(rows - 2, Math.floor(rowAt(north)));
    return foliageGround(value(top, left), value(top, left + 1), value(top + 1, left), value(top + 1, left + 1),
      metersPerSample, metersPerCode);
  }
  return { height, highestUnderHull, code, ground };
}

async function readGeographicFiles(path, limits, { excluded = [], staged = {} } = {}) {
  const archive = await yauzl.openPromise(path, { strictFileNames: true });
  const files = {};
  try {
    if (archive.entryCount !== Object.keys(limits).length + excluded.length) throw new Error('Unexpected geographic kit entries.');
    const seen = new Set();
    for await (const entry of archive.eachEntry()) {
      const name = entry.fileName;
      if (seen.has(name) || (!excluded.includes(name) && !Object.hasOwn(limits, name))) throw new Error('Unexpected geographic kit file.');
      seen.add(name);
      if (excluded.includes(name)) continue;
      if (entry.uncompressedSize < 1 || entry.uncompressedSize > limits[name]) throw new Error('Unexpected geographic kit file size.');
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      if (Object.hasOwn(staged, name)) {
        files[name] = staged[name];
        await pipeline(stream, createWriteStream(files[name], { flags: 'wx', mode: 0o600 }));
        continue;
      }
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      files[name] = Buffer.concat(chunks);
    }
    return files;
  } finally { archive.close(); }
}

async function stageArchive(libraryFiles, kit, path) {
  await pipeline(Readable.from(libraryFiles.archiveChunks(kit)), createWriteStream(path, { flags: 'wx', mode: 0o600 }));
}

export async function geographicCity({ tiles, citySource, libraryFiles, scratch }) {
  const { city, kit } = citySource;
  const archivePath = join(scratch, 'source-city.zip');
  if (kit.filename !== 'city-kit.zip' || kit.size > 112 * 1024 * 1024) {
    throw new StudioError('Select a GameBrain city kit up to 112 MiB.', 409);
  }
  try {
    const primary = tiles[0];
    const regional = city.receipt.schema === 2;
    const chunks = regional ? city.receipt.chunks : [];
    const modelNames = regional ? chunks.map(chunk => chunk.model) : ['district.glb'];
    const roads = streetModels(city.receipt, tiles.length);
    for (const street of roads) modelNames.push(street.model);
    const pathMap = Object.fromEntries(modelNames.map(name => [name, join(scratch, name)]));
    const creditedTiles = [city.receipt.terrain, ...(city.receipt.companions ?? [])];
    const notices = terrainNotices(creditedTiles.map(tile => tile.source));
    await stageArchive(libraryFiles, kit, archivePath);
    const files = await readGeographicFiles(archivePath, { ...cityBytes,
      ...(notices && { [terrainCreditsFile]: 4096 }),
      ...Object.fromEntries(modelNames.map(name => [name, cityModelLimit])) }, { staged: pathMap });
    const receipt = JSON.parse(files['city.json'].toString('utf8'));
    if (notices && !files[terrainCreditsFile].equals(notices)) throw new Error('The city terrain credit changed.');
    const references = [receipt.terrain, ...(receipt.companions ?? [])];
    if (!isDeepStrictEqual(receipt, city.receipt) || (regional && references.length !== tiles.length) ||
        !isDeepStrictEqual(receipt.anchor, primary.receipt.anchor) || !isDeepStrictEqual(receipt.axisOrderGlb, ['east', 'up', 'south']) ||
        references.some((reference, index) => {
          const source = tiles[index];
          return reference.sceneVersion !== source?.terrain.id || reference.sceneSha256 !== source.terrain.sha256 ||
            reference.kitVersion !== source.kit.id || !isDeepStrictEqual(reference.grid, source.receipt.grid);
        })) throw new Error('The city terrain reference changed.');
    for (const { model, sha256 } of roads) {
      if (createHash('sha256').update(await readFile(files[model])).digest('hex') !== sha256) {
        throw new Error('A saved street surface has changed.');
      }
    }
    let buildings, layer;
    if (regional) {
      buildings = [];
      const mappedChunks = [];
      for (const chunk of chunks) {
        const geometry = await buildingChunkGeometry(await readFile(files[chunk.model]), chunk.buildings);
        buildings.push(...geometry.buildings);
        mappedChunks.push({ ...chunk, bounds: geometry.bounds });
      }
      if (buildings.length !== receipt.summary.placed) throw new Error('The city region is incomplete.');
      layer = { chunks: mappedChunks };
    } else {
      const geometry = await districtGeometry(await readFile(primary.files['terrain.glb']), await readFile(files['district.glb']), receipt.summary.placed);
      buildings = geometry.buildings;
      layer = { terrainMesh: geometry.terrainMesh };
    }
    return { files, buildings, source: receipt.source, city: { title: city.title, sceneVersion: city.id, sceneAsset: city.asset_id,
      kitVersion: kit.id, kitAsset: kit.asset_id, kitSha256: kit.sha256, buildings: buildings.length,
      highestRoof: Math.max(...buildings.map(building => building.roof)), ...layer,
      ...(roads.length && { streets: { ...receipt.source.generation.streets, ...receipt.streets } }) } };
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('The city kit could not be matched to its exact saved terrain and mesh. Restore the source kits to continue.', 409);
  } finally {
    await rm(archivePath, { force: true });
  }
}

function distanceToBuildings(buildings, east, north) {
  let distance = Infinity;
  for (const box of buildings) {
    const x = Math.max(box.west - east, 0, east - box.east);
    const y = Math.max(box.south - north, 0, north - box.north);
    distance = Math.min(distance, x * x + y * y);
  }
  return Math.sqrt(distance);
}

function vegetation(placement, water, height, step, seed, buildings, onStreet) {
  const { east, north, span, up } = placement;
  const half = span / 2;
  const spacing = Math.max(span / 54, 0.6);
  const wetDistance = Math.max(spacing * 2, Math.min(step, half));
  const candidates = [];
  for (let x = -half + spacing; x <= half - spacing; x += spacing) {
    for (let y = -half + spacing; y <= half - spacing; y += spacing) {
      const elevation = height(east + x, north + y);
      if (elevation < water + 0.08 || elevation > water + 3.5 || insideBuilding(buildings, east + x, north + y, 0.1) ||
          onStreet(east + x, north + y, .15)) continue;
      const touchesWater = [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => {
        const reachX = Math.max(-half, Math.min(half, x + dx * wetDistance));
        const reachY = Math.max(-half, Math.min(half, y + dy * wetDistance));
        return height(east + reachX, north + reachY) < water - 0.08;
      });
      if (touchesWater) candidates.push([x, elevation - up, -y]);
    }
  }
  for (let i = 0; i < Math.min(72, candidates.length); i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const next = i + seed % (candidates.length - i);
    [candidates[i], candidates[next]] = [candidates[next], candidates[i]];
  }
  return candidates.slice(0, 72);
}

function launchDepth(height, water, east, north) {
  return water - Math.max(...[[0, 0], [-0.65, -0.9], [-0.65, 0.9], [0.65, -0.9], [0.65, 0.9]]
    .map(([dx, dy]) => height(east + dx, north + dy)));
}

function chooseLaunch(grid, terrainSamples, span, water, minimumDepth, buildings, obstacles) {
  const { height, highestUnderHull } = terrainSamples;
  const half = span / 2;
  const west = grid.westMeters + half;
  const south = grid.southMeters + half;
  const width = grid.eastMeters - half - west;
  const depth = grid.northMeters - half - south;
  const steps = Math.min(128, Math.max(1, Math.ceil(Math.max(width, depth) / Math.max(0.5, Math.min(span / 8, grid.metersPerSample)))));
  let best = null;
  let bestScore = Infinity;
  for (let x = 0; x <= steps; x++) {
    for (let y = 0; y <= steps; y++) {
      const east = Number((west + width * x / steps).toFixed(9));
      const north = Number((south + depth * y / steps).toFixed(9));
      const clearance = launchDepth(height, water, east, north);
      if (clearance < minimumDepth || water - highestUnderHull(east, north) < minimumDepth ||
          insideBuilding(obstacles, east, north, 0.75, 1)) continue;
      const reach = span * 0.38;
      const nearLand = [[-reach, 0], [reach, 0], [0, -reach], [0, reach]]
        .some(([dx, dy]) => height(east + dx, north + dy) > water + 0.08);
      const districtDistance = buildings.length ? Math.min(distanceToBuildings(buildings, east, north) / (span / 2), 12) : 0;
      const score = Math.abs(clearance - 2.0) + (nearLand ? 0 : 4) + districtDistance
        + 0.1 * (Math.abs(0.5 - x / steps) + Math.abs(0.5 - y / steps));
      if (score < bestScore) {
        bestScore = score;
        best = { east, north };
      }
    }
  }
  if (!best) throw new StudioError('No unobstructed launch point has enough water for the buoy. Try a different water elevation or a smaller patch.', 409);
  return best;
}

export async function loadGeographicTerrain({ terrain, kit }, libraryFiles, scratch, index) {
  const archivePath = join(scratch, `source-terrain-${index}.zip`);
  if (kit.filename !== 'terrain-kit.zip' || kit.size > 112 * 1024 * 1024) {
    throw new StudioError('Select a GameBrain geographic terrain kit up to 112 MiB.', 409);
  }
  try {
    await stageArchive(libraryFiles, kit, archivePath);
    const generated = terrain.receipt.source.kind === 'procedural';
    const notices = terrainNotices([terrain.receipt.source]);
    const limits = { ...terrainBytes, ...(generated && { [generatedTerrainSource]: 8 * 1024 }),
      ...(notices && { [terrainCreditsFile]: 4096 }) };
    const { 'heightmap.png': heightmap, ...files } = await readGeographicFiles(archivePath, limits, {
      excluded: generated ? [] : ['source.tif'], staged: { 'terrain.glb': join(scratch, `terrain-${index}.glb`) }
    });
    const receipt = JSON.parse(files['terrain.json'].toString('utf8'));
    if (notices && !files[terrainCreditsFile].equals(notices)) throw new Error('The terrain credit changed.');
    if (!isDeepStrictEqual(receipt, terrain.receipt) || !isDeepStrictEqual(receipt.axisOrderGlb, ['east', 'up', 'south']) ||
        (generated && createHash('sha256').update(files[generatedTerrainSource]).digest('hex') !== receipt.source.sha256)) {
      throw new Error('The packaged geography does not match the pinned terrain.');
    }
    return { terrain, kit, files, receipt, samples: terrainHeightmap(heightmap, receipt) };
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('The pinned terrain kit could not be verified. Restore the exact saved kit to build an environment.', 409);
  } finally {
    await rm(archivePath, { force: true });
  }
}

function referenceFor({ terrain, kit, receipt }) {
  return { title: terrain.title, sceneAsset: terrain.asset_id, sceneVersion: terrain.id,
    kitAsset: kit.asset_id, kitVersion: kit.id, kitSha256: kit.sha256,
    ...(receipt.source.generator && { recipeSha256: receipt.source.sha256, generator: receipt.source.generator }) };
}

function attribution({ credit, rights, url }) {
  return { credit, rights, url };
}

export async function geographicEnvironment({ placement, profile, terrain, kit, companions = [], citySource, libraryFiles, scratch }) {
  const primary = await loadGeographicTerrain({ terrain, kit }, libraryFiles, scratch, 1);
  const tiles = [primary];
  for (const source of companions) tiles.push(await loadGeographicTerrain(source, libraryFiles, scratch, tiles.length + 1));
  const { receipt, files } = primary;
  const landscape = companions.length ? await composeLandscape(tiles, { overview: true }) : { bounds: receipt.grid, samples: primary.samples };
  const { bounds, samples: terrainSamples } = landscape;
  const { up, span } = placement;
  const { height, highestUnderHull } = terrainSamples;
  const { westMeters, eastMeters, southMeters, northMeters, metersPerSample } = bounds;
  const half = span / 2;
  if (span > Math.min(eastMeters - westMeters, northMeters - southMeters)) {
    throw new StudioError('The water patch must fit within the selected terrain.', 409);
  }
  const water = up + profile.waterLevel;
  const district = citySource && await geographicCity({ tiles, citySource, libraryFiles, scratch });
  const buildings = district?.buildings ?? [];
  const surge = Math.max(...profile.keyframes.map(frame => frame.waveHeight)) * 1.17 / 2;
  const obstacles = buildings.filter(box => box.roof >= water - surge - 0.45 && box.base <= water + Math.max(1.4, surge + 0.7));
  const minimumDepth = 0.7 + receipt.heightmap.metersPerCode / 2;
  const { east, north } = placement.east === null ? chooseLaunch(bounds, terrainSamples, span, water, minimumDepth, buildings, obstacles) : placement;
  if (east - half < westMeters - 1e-7 || east + half > eastMeters + 1e-7 ||
      north - half < southMeters - 1e-7 || north + half > northMeters + 1e-7) {
    throw new StudioError('Keep all four edges of the water patch inside the selected terrain.', 409);
  }
  const depth = launchDepth(height, water, east, north);
  const guaranteedDepth = water - highestUnderHull(east, north) - receipt.heightmap.metersPerCode / 2;
  if (guaranteedDepth < 0.7) {
    throw new StudioError('The launch point needs at least 0.7 m of water below the whole buoy. Move the launch point or raise still water.', 409);
  }
  if (insideBuilding(obstacles, east, north, 0.75, 1)) {
    throw new StudioError('A city structure overlaps this launch point. Choose an open launch point or leave both coordinates empty.', 409);
  }
  const chosen = { ...placement, east, north };
  const coastal = placement.coastalWaves && buildCoastalWaveField(profile, chosen, height);
  const regional = placement.regionalWater && buildRegionalWater(bounds, chosen, water, height);
  const streets = district?.city.streets;
  const traffic = placement.traffic && await trafficPlan(district, chosen, water, profile.seed);
  const fleet = traffic && trafficFleet();
  if (traffic) traffic.fleetSha256 = createHash('sha256').update(fleet).digest('hex');
  const onStreet = streetClearance(streets);
  const reeds = vegetation(chosen, water, height, metersPerSample, profile.seed, buildings, onStreet);
  const extras = {};
  const neighbors = tiles.slice(1).map((tile, index) => {
    const name = `terrain-${index + 2}`;
    const model = name + '.glb';
    const record = name + '.json';
    extras[model] = tile.files['terrain.glb'];
    extras[record] = tile.files['terrain.json'];
    const recipe = tile.receipt.source.generator && name + '-recipe.json';
    if (recipe) extras[recipe] = tile.files[generatedTerrainSource];
    return { ...referenceFor(tile), model, grid: tile.receipt.grid, record, recordSha256: createHash('sha256').update(extras[record]).digest('hex'),
      ...(recipe && { recipe }), attribution: attribution(tile.receipt.source) };
  });
  const primaryModel = district && !district.city.chunks ? 'district.glb' : 'terrain.glb';
  const overview = neighbors.length && landscapeOverview(landscape.preview.map((mesh, index) => ({
    ...mesh, model: index === 0 ? primaryModel : neighbors[index - 1].model
  })));
  const canopy = placement.woodland && buildFoliage(tiles.map((tile, index) => ({
    tile, model: index === 0 ? primaryModel : neighbors[index - 1].model
  })), water, profile.seed, buildings, onStreet);
  const map = flightMap(bounds, terrainSamples, buildings, regional?.depthAt, streets);
  const geography = { schema: 1, placement: chosen, terrain: referenceFor(primary), flightMap: map.record,
    ...(traffic && { traffic }),
    ...(district && { city: district.city }),
    ...(coastal && { coastalWaves: coastal.record }),
    ...(regional && { regionalWater: regional.record }),
    ...(canopy && { foliage: { ...canopy.record, primaryGrid: receipt.grid } }),
    ...(neighbors.length && { landscape: { bounds, primaryGrid: receipt.grid, neighbors, overview: overview.record } }),
    elevation: { min: Math.min(...tiles.map(tile => tile.receipt.heightmap.elevationMinimumMeters)) - up,
      max: Math.max(...tiles.map(tile => tile.receipt.heightmap.elevationMaximumMeters)) - up },
    launchDepthMeters: depth, minimumLaunchDepthMeters: guaranteedDepth, reeds,
    ...((district || neighbors.length) && { attribution: { elevation: attribution(receipt.source),
      ...(district && { footprints: attribution(district.source) }) } }) };
  const models = { ...(!district || district.city.chunks ? { 'terrain.glb': files['terrain.glb'] } : {}), ...district?.files };
  const notices = terrainNotices(tiles.map(tile => tile.receipt.source));
  return { geography, files: { ...models, ...extras, 'terrain.json': files['terrain.json'],
    [map.record.file]: map.bytes,
    ...(fleet && { 'traffic.glb': fleet }),
    ...(files[generatedTerrainSource] && { [generatedTerrainSource]: files[generatedTerrainSource] }),
    ...(coastal && { [coastal.record.file]: coastal.bytes }),
    ...(regional && { [regional.record.file]: regional.bytes }),
    ...(canopy && { [canopy.record.file]: canopy.bytes }),
    ...(overview && { [overview.record.file]: overview.bytes }),
    ...(notices && { [terrainCreditsFile]: notices }),
    'geography.json': Buffer.from(JSON.stringify(geography, null, 2) + '\n') },
  source: receipt.source, footprintSource: district?.source };
}
