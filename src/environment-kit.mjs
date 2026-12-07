import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvironment } from './environment-sampler.mjs';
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
const runtimeFiles = ['project.godot', 'gamebrain-godot.json', 'environment.gd', 'environment.tscn', 'sampler.gd', 'water.gdshader', 'smoke.gd'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export function environmentInput(fields) {
  const title = required(fields.title, 'Environment title', 100);
  try { return { title, profile: parseEnvironment(fields.timeline) }; }
  catch (error) { throw new StudioError(error.message); }
}

export async function buildEnvironmentKit({ profile, scratchRoot, retain }) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'environment-'));
  try {
    const source = join(scratch, 'environment.json');
    const kit = join(scratch, 'environment-godot.zip');
    const sourceBytes = Buffer.from(JSON.stringify(profile, null, 2) + '\n');
    const files = Object.fromEntries(runtimeFiles.map(name => [name, fileURLToPath(new URL(name, runtime))]));
    files['environment-sampler.mjs'] = fileURLToPath(new URL('./environment-sampler.mjs', import.meta.url));
    const runtimeSha256 = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, path]) => [name, sha(await readFile(path))])));
    const receipt = { schema: 1, profileSha256: sha(sourceBytes), runtimeSha256, engine: 'Godot 4',
      axisOrder: ['east', 'up', 'south'], keyframes: profile.keyframes.length, durationSeconds: profile.keyframes.at(-1).at };
    await writeFile(source, sourceBytes, { mode: 0o600 });
    await packageLibraryKit(kit, { 'environment.json': source, ...files }, 'environment-kit.json', receipt);
    return await retain({ path: source, filename: 'environment.json' }, { path: kit, filename: 'environment-godot.zip' }, receipt);
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}
