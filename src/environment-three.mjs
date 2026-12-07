import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import yauzl from 'yauzl';
import { StudioError } from './studio-fields.mjs';

const template = new URL('./environment/three/', import.meta.url);
const three = new URL(import.meta.resolve('three'));
const bvh = new URL(import.meta.resolve('three-mesh-bvh'));
const mib = 1024 * 1024;
const limit = 480 * mib;

function sourceFiles(geography) {
  const files = new Map([['environment.json', 24 * 1024], ['environment-kit.json', mib]]);
  if (!geography) return files;
  files.set('geography.json', mib);
  files.set('terrain.json', 32 * 1024);
  files.set(geography.city && !geography.city.chunks ? 'district.glb' : 'terrain.glb', 64 * mib);
  for (const tile of geography.landscape?.neighbors ?? []) files.set(tile.model, 40 * mib);
  for (const chunk of geography.city?.chunks ?? []) files.set(chunk.model, 64 * mib);
  if (geography.coastalWaves) files.set('coastal-waves.bin', mib);
  if (geography.foliage) files.set('foliage.json', 3 * mib);
  return files;
}

async function importEnvironment(archivePath, target, selection) {
  const expected = sourceFiles(selection.timeline.geography);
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
  }
  for (const [name, hash] of received) {
    if (name === 'environment.json' || name === 'environment-kit.json') continue;
    if (receipt.runtimeSha256[name] !== hash) throw new Error('Environment member differs');
  }
  await rm(join(target, 'environment-kit.json'));
  received.delete('environment-kit.json');
  return Object.fromEntries(received);
}

export async function stageThreeEnvironment({ selection, libraryFiles, webBuilds, scratchRoot }, save) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'three-environment-'));
  try {
    const archive = join(scratch, 'source.zip');
    const output = join(scratch, 'browser');
    await mkdir(output);
    let files;
    try {
      if (selection.kit.size > 512 * mib || selection.kit.filename !== 'environment-godot.zip') throw new Error('Invalid environment kit');
      await pipeline(Readable.from(libraryFiles.archiveChunks(selection.kit)), createWriteStream(archive, { flags: 'wx', mode: 0o600 }));
      files = await importEnvironment(archive, output, selection);
    } catch {
      throw new StudioError('The pinned timeline and environment kit could not be verified for the browser export.', 409);
    }
    const vendor = [
      [three, 'vendor/three.module.js'],
      [new URL('./three.core.js', three), 'vendor/three.core.js'],
      [new URL('../examples/jsm/loaders/GLTFLoader.js', three), 'vendor/addons/loaders/GLTFLoader.js'],
      [new URL('../examples/jsm/utils/BufferGeometryUtils.js', three), 'vendor/addons/utils/BufferGeometryUtils.js'],
      [new URL('../examples/jsm/utils/SkeletonUtils.js', three), 'vendor/addons/utils/SkeletonUtils.js'],
      [new URL('../LICENSE', three), 'THREE-LICENSE.txt'],
      [new URL('../build/index.module.js', bvh), 'vendor/three-mesh-bvh.js'],
      [new URL('../LICENSE', bvh), 'THREE-MESH-BVH-LICENSE.txt']
    ];
    await Promise.all([...vendor, ...['index.html', 'player.css', 'scene.mjs', 'landscape.mjs', 'weather.mjs'].map(name =>
      [new URL(name, template), name]), [new URL('./environment-sampler.mjs', import.meta.url), 'environment-sampler.mjs']]
      .map(async ([source, path]) => {
        const destination = join(output, path);
        await mkdir(dirname(destination), { recursive: true });
        await copyFile(source, destination);
      }));
    await Promise.all(['storm-clouds', 'water-surface'].map(async name => {
      const field = await readFile(new URL(`./environment/godot/${name}.gdshaderinc`, import.meta.url), 'utf8');
      await writeFile(join(output, name + '.mjs'), `export default ${JSON.stringify(field)};\n`);
    }));
    const { version } = JSON.parse(await readFile(new URL('../package.json', three), 'utf8'));
    const provenance = { engine: 'three', version, source: 'environment', environmentVersion: selection.timeline.id,
      kitVersion: selection.kit.id, kitSha256: selection.kit.sha256,
      profileSha256: selection.profile.sha256, title: selection.timeline.title,
      credit: selection.kit.credit, rights: selection.kit.rights, files };
    await writeFile(join(output, 'environment-build.json'), JSON.stringify(provenance) + '\n');
    return await webBuilds.snapshot(output, build => save({ ...build, provenance }));
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}
