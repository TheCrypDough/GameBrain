import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import yauzl from 'yauzl';
import { StudioError } from './studio-fields.mjs';
import { overviewFilename } from './terrain-overview.mjs';
import { flightMapFile } from './terrain-flight-map.mjs';

const mib = 1024 * 1024;
const limit = 480 * mib;

function sourceFiles(geography, profile) {
  const files = new Map([['environment.json', 24 * 1024], ['environment-kit.json', mib]]);
  if (profile.cloth) files.set('live-cloth.json', 256 * 1024);
  if (profile.garment) {
    files.set('garment.glb', 64 * mib);
    files.set('body-motion.bin', 6 * mib);
    files.set('fitting.json', 4 * mib);
    files.set('fitting-build.json', 16 * 1024);
  }
  if (!geography) return files;
  files.set('geography.json', mib);
  files.set('terrain.json', 32 * 1024);
  if (geography.flightMap) files.set(flightMapFile, 2 * mib);
  if (geography.traffic) files.set('traffic.glb', mib);
  files.set(geography.city && !geography.city.chunks ? 'district.glb' : 'terrain.glb', 64 * mib);
  for (const tile of geography.landscape?.neighbors ?? []) files.set(tile.model, 40 * mib);
  if (geography.landscape?.overview) files.set(overviewFilename, 4 * mib);
  for (const chunk of geography.city?.chunks ?? []) files.set(chunk.model, 64 * mib);
  for (const street of geography.city?.streets?.models ?? []) files.set(street.model, 64 * mib);
  if (geography.coastalWaves) files.set('coastal-waves.bin', mib);
  if (geography.regionalWater) files.set('regional-water.bin', 16 * mib);
  if (geography.foliage) files.set('foliage.json', 3 * mib);
  return files;
}

async function importEnvironment(archivePath, target, selection) {
  const expected = sourceFiles(selection.timeline.geography, selection.timeline.profile);
  const received = new Map();
  const archive = await yauzl.openPromise(archivePath, { strictFileNames: true });
  let total = 0;
  try {
    if (archive.entryCount > 240) throw new Error('Unexpected environment file count');
    for await (const entry of archive.eachEntry()) {
      const name = entry.fileName;
      const maxBytes = expected.get(name) ?? (name === 'terrain-credits.txt' ? 8192 : 0);
      if (!maxBytes) continue;
      if (!/^[a-z0-9-]+\.[a-z0-9]+$/u.test(name) || received.has(name) || entry.uncompressedSize > maxBytes ||
          entry.uncompressedSize === 0 || (total += entry.uncompressedSize) > limit) throw new Error('Unexpected environment entry');
      const hash = createHash('sha256');
      async function* digest(chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          yield chunk;
        }
      }
      const file = join(target, name);
      await pipeline(await archive.openReadStreamPromise(entry), digest, createWriteStream(file, { flags: 'wx', mode: 0o600 }));
      received.set(name, hash.digest('hex'));
    }
  } finally {
    archive.close();
  }
  if ([...expected.keys()].some(name => !received.has(name))) throw new Error('Incomplete environment');
  const receipt = JSON.parse(await readFile(join(target, 'environment-kit.json'), 'utf8'));
  const profile = JSON.parse(await readFile(join(target, 'environment.json'), 'utf8'));
  if (receipt.schema !== 1 || receipt.profileSha256 !== received.get('environment.json') ||
      receipt.profileSha256 !== selection.profile.sha256 || !isDeepStrictEqual(profile, selection.timeline.profile) ||
      !isDeepStrictEqual(receipt.geography ?? null, selection.timeline.geography)) throw new Error('Environment lineage differs');
  if (selection.timeline.geography) {
    const geography = JSON.parse(await readFile(join(target, 'geography.json'), 'utf8'));
    if (!isDeepStrictEqual(geography, selection.timeline.geography)) throw new Error('Geography differs');
    if (geography.traffic && received.get('traffic.glb') !== geography.traffic.fleetSha256) throw new Error('Traffic fleet differs');
    for (const street of geography.city?.streets?.models ?? []) {
      if (received.get(street.model) !== street.sha256) throw new Error('Street surface differs');
    }
    if (geography.regionalWater && received.get('regional-water.bin') !== geography.regionalWater.sha256) {
      throw new Error('Regional water field differs');
    }
  }
  for (const [name, hash] of received) {
    if (name === 'environment.json' || name === 'environment-kit.json') continue;
    if (receipt.runtimeSha256[name] !== hash) throw new Error('Environment member differs');
  }
  await rm(join(target, 'environment-kit.json'));
  received.delete('environment-kit.json');
  return Object.fromEntries(received);
}

export async function withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, use) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'environment-export-'));
  try {
    const archive = join(scratch, 'source.zip');
    const directory = join(scratch, 'environment');
    await mkdir(directory);
    let files;
    try {
      if (selection.kit.size > 512 * mib || selection.kit.filename !== 'environment-godot.zip') throw new Error('Invalid environment kit');
      await pipeline(Readable.from(libraryFiles.archiveChunks(selection.kit)), createWriteStream(archive, { flags: 'wx', mode: 0o600 }));
      files = await importEnvironment(archive, directory, selection);
    } catch {
      throw new StudioError('The pinned timeline and environment kit could not be verified for export.', 409);
    }
    return await use({ scratch, directory, files });
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}

export function environmentProvenance(selection, engine, version, files) {
  return { engine, version, source: 'environment', environmentVersion: selection.timeline.id,
    kitVersion: selection.kit.id, kitSha256: selection.kit.sha256,
    profileSha256: selection.profile.sha256, title: selection.timeline.title,
    credit: selection.kit.credit, rights: selection.kit.rights, files };
}
