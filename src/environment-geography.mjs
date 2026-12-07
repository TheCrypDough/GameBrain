import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual, promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import yauzl from 'yauzl';
import { StudioError } from './studio-fields.mjs';

const assetBytes = { 'terrain.glb': 40 * 1024 * 1024, 'heightmap.png': 2 * 1024 * 1024, 'terrain.json': 32 * 1024 };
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
  if (!fields.terrainVersion) return null;
  if (!terrainVersions.test(fields.terrainVersion)) throw new StudioError('Choose a pinned geographic terrain tile.');
  const automatic = !fields.launchEast?.trim() && !fields.launchNorth?.trim();
  return { terrainVersion: fields.terrainVersion,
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
  const value = (row, column) => minimumMeters + metersPerCode * raw.readUInt16BE(row * stride + 1 + column * 2);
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
  return { height, highestUnderHull };
}

async function readTerrainKit(path) {
  const archive = await yauzl.openPromise(path, { strictFileNames: true });
  const files = {};
  try {
    if (archive.entryCount !== 4) throw new Error('Unexpected terrain kit entries.');
    const seen = new Set();
    for await (const entry of archive.eachEntry()) {
      const name = entry.fileName;
      if (seen.has(name) || (name !== 'source.tif' && !Object.hasOwn(assetBytes, name))) throw new Error('Unexpected terrain kit file.');
      seen.add(name);
      if (name === 'source.tif') continue;
      if (entry.uncompressedSize < 1 || entry.uncompressedSize > assetBytes[name]) throw new Error('Unexpected terrain kit file size.');
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      files[name] = Buffer.concat(chunks);
    }
    return files;
  } finally { archive.close(); }
}

function vegetation(placement, water, height, step, seed) {
  const { east, north, span, up } = placement;
  const half = span / 2;
  const spacing = Math.max(span / 54, 0.6);
  const wetDistance = Math.max(spacing * 2, Math.min(step, half));
  const candidates = [];
  for (let x = -half + spacing; x <= half - spacing; x += spacing) {
    for (let y = -half + spacing; y <= half - spacing; y += spacing) {
      const elevation = height(east + x, north + y);
      if (elevation < water + 0.08 || elevation > water + 3.5) continue;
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

function chooseLaunch(grid, terrainSamples, span, water, minimumDepth) {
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
      if (clearance < minimumDepth || water - highestUnderHull(east, north) < minimumDepth) continue;
      const reach = span * 0.38;
      const nearLand = [[-reach, 0], [reach, 0], [0, -reach], [0, reach]]
        .some(([dx, dy]) => height(east + dx, north + dy) > water + 0.08);
      const score = Math.abs(clearance - 2.0) + (nearLand ? 0 : 4)
        + 0.1 * (Math.abs(0.5 - x / steps) + Math.abs(0.5 - y / steps));
      if (score < bestScore) {
        bestScore = score;
        best = { east, north };
      }
    }
  }
  if (!best) throw new StudioError('No launch point has enough water for the buoy. Try a different water elevation or a smaller patch.', 409);
  return best;
}

export async function geographicEnvironment({ placement, profile, terrain, kit, libraryFiles, scratch }) {
  const archivePath = join(scratch, 'source-terrain.zip');
  if (kit.filename !== 'terrain-kit.zip' || kit.size > 112 * 1024 * 1024) {
    throw new StudioError('Select a GameBrain geographic terrain kit up to 112 MiB.', 409);
  }
  let files;
  let receipt;
  let terrainSamples;
  try {
    await pipeline(Readable.from(libraryFiles.archiveChunks(kit)), createWriteStream(archivePath, { flags: 'wx', mode: 0o600 }));
    files = await readTerrainKit(archivePath);
    receipt = JSON.parse(files['terrain.json'].toString('utf8'));
    if (!isDeepStrictEqual(receipt, terrain.receipt) || !isDeepStrictEqual(receipt.axisOrderGlb, ['east', 'up', 'south'])) {
      throw new Error('The packaged geography does not match the pinned terrain.');
    }
    terrainSamples = terrainHeightmap(files['heightmap.png'], receipt);
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('The pinned terrain kit could not be verified. Restore the exact saved kit to build an environment.', 409);
  }
  const { up, span } = placement;
  const { height, highestUnderHull } = terrainSamples;
  const { westMeters, eastMeters, southMeters, northMeters, metersPerSample } = receipt.grid;
  const half = span / 2;
  if (span > Math.min(eastMeters - westMeters, northMeters - southMeters)) {
    throw new StudioError('The water patch must fit within the selected terrain tile.', 409);
  }
  const water = up + profile.waterLevel;
  const minimumDepth = 0.7 + receipt.heightmap.metersPerCode / 2;
  const { east, north } = placement.east === null ? chooseLaunch(receipt.grid, terrainSamples, span, water, minimumDepth) : placement;
  if (east - half < westMeters - 1e-7 || east + half > eastMeters + 1e-7 ||
      north - half < southMeters - 1e-7 || north + half > northMeters + 1e-7) {
    throw new StudioError('Keep all four edges of the water patch inside the selected terrain tile.', 409);
  }
  const depth = launchDepth(height, water, east, north);
  const guaranteedDepth = water - highestUnderHull(east, north) - receipt.heightmap.metersPerCode / 2;
  if (guaranteedDepth < 0.7) {
    throw new StudioError('The launch point needs at least 0.7 m of water below the whole buoy. Move the launch point or raise still water.', 409);
  }
  const chosen = { ...placement, east, north };
  const reeds = vegetation(chosen, water, height, metersPerSample, profile.seed);
  const geography = { schema: 1, placement: chosen, terrain: {
    title: terrain.title, sceneAsset: terrain.asset_id, sceneVersion: terrain.id,
    kitAsset: kit.asset_id, kitVersion: kit.id, kitSha256: kit.sha256
  }, elevation: { min: receipt.heightmap.elevationMinimumMeters - up, max: receipt.heightmap.elevationMaximumMeters - up },
  launchDepthMeters: depth, minimumLaunchDepthMeters: guaranteedDepth, reeds };
  return { geography, files: { 'terrain.glb': files['terrain.glb'], 'terrain.json': files['terrain.json'],
    'geography.json': Buffer.from(JSON.stringify(geography, null, 2) + '\n') }, source: receipt.source };
}
