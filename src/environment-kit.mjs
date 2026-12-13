import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnvironment } from './environment-sampler.mjs';
import { environmentPlacement, geographicEnvironment } from './environment-geography.mjs';
import { environmentCloth } from './environment-cloth.mjs';
import { environmentGarmentFiles } from './nedo-live-build.mjs';
import { packageLibraryKit } from './library-kit.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const environmentDefaults = {
  schema: 1, seed: 318, waterLevel: 0,
  keyframes: [
    { at: 0, windEast: 2, windNorth: -1, gust: 1, rain: 0, visibility: 240, waveHeight: 0.18, currentEast: 0.15, currentNorth: 0 },
    { at: 15, windEast: 13, windNorth: 3, gust: 10, rain: 42, visibility: 24, waveHeight: 1.45, currentEast: 1, currentNorth: 0.3 },
    { at: 35, windEast: 6, windNorth: 3, gust: 4, rain: 9, visibility: 100, waveHeight: 0.65, currentEast: 0.5, currentNorth: 0.18 },
    { at: 50, windEast: 2, windNorth: -1, gust: 1, rain: 0, visibility: 240, waveHeight: 0.18, currentEast: 0.15, currentNorth: 0 }
  ]
};

const runtime = new URL('./environment/godot/', import.meta.url);
const runtimeFiles = ['project.godot', 'gamebrain-godot.json', 'export_presets.cfg', 'environment.gd', 'environment.tscn', 'geographic-terrain.gd',
  'sampler.gd', 'flight-map.gd', 'water.gdshader', 'water-surface.gdshaderinc', 'foliage.gd', 'canopy.gdshader', 'storm.gd', 'traffic.gd',
  'shore.gdshader', 'shore.gdshaderinc',
  'storm-volume.gdshader', 'storm-clouds.gdshaderinc', 'live-cloth.gd', 'live-cloth.gdshader', 'smoke.gd',
  'fitting/fitting-garment.gd', 'fitting/fitting-body.gd', 'fitting/fitting-surface.gd'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export async function godotEnvironmentRuntime(fitted) {
  const files = Object.fromEntries(await Promise.all(runtimeFiles.map(async name => [name.replace(/^fitting\//u, ''), await readFile(new URL(name, runtime))])));
  if (fitted) {
    files['project.godot'] = Buffer.concat([files['project.godot'], Buffer.from('\n[importer_defaults]\nscene={"meshes/force_disable_compression": true}\n')]);
  }
  return files;
}

export function environmentInput(fields) {
  const title = required(fields.title, 'Environment title', 100);
  try {
    const profile = parseEnvironment(fields.timeline);
    return { title, profile, placement: environmentPlacement(fields), garmentVersion: fields.garmentVersion ?? profile.garment?.sceneVersion };
  }
  catch (error) { throw new StudioError(error.message); }
}

export async function buildEnvironmentKit({ profile, scratchRoot, terrainSource, garmentSource, libraryFiles, retain }) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'environment-'));
  try {
    const source = join(scratch, 'environment.json');
    const kit = join(scratch, 'environment-godot.zip');
    const sourceBytes = Buffer.from(JSON.stringify(profile, null, 2) + '\n');
    const files = await godotEnvironmentRuntime(Boolean(garmentSource));
    files['environment-sampler.mjs'] = await readFile(new URL('./environment-sampler.mjs', import.meta.url));
    if (profile.cloth) files['live-cloth.json'] = Buffer.from(JSON.stringify(environmentCloth(profile.cloth)) + '\n');
    if (garmentSource) {
      Object.assign(files, await environmentGarmentFiles(garmentSource, libraryFiles));
    }
    const mapped = terrainSource && await geographicEnvironment({ ...terrainSource, profile, scratch });
    if (mapped) Object.assign(files, mapped.files);
    if (mapped?.geography.traffic) files['import-traffic.py'] = await readFile(new URL('./blender/import-traffic.py', import.meta.url));
    if (mapped?.geography.foliage) {
      files['import-foliage.py'] = await readFile(new URL('./blender/import-foliage.py', import.meta.url));
    }
    const runtimeSha256 = {};
    for (const [name, file] of Object.entries(files)) {
      if (Buffer.isBuffer(file)) {
        runtimeSha256[name] = sha(file);
      } else {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(file)) hash.update(chunk);
        runtimeSha256[name] = hash.digest('hex');
      }
    }
    const receipt = { schema: 1, profileSha256: sha(sourceBytes), runtimeSha256, engine: 'Godot 4',
      axisOrder: ['east', 'up', 'south'], keyframes: profile.keyframes.length, durationSeconds: profile.keyframes.at(-1).at,
      ...(mapped && { geography: mapped.geography, elevationCredit: mapped.source.credit, elevationRights: mapped.source.rights }),
      ...(mapped?.footprintSource && { footprintCredit: mapped.footprintSource.credit, footprintRights: mapped.footprintSource.rights }) };
    await writeFile(source, sourceBytes, { mode: 0o600 });
    await packageLibraryKit(kit, { 'environment.json': sourceBytes, ...files }, 'environment-kit.json', receipt);
    return await retain({ path: source, filename: 'environment.json' }, { path: kit, filename: 'environment-godot.zip' }, receipt);
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}
