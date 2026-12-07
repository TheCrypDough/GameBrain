import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stageThreeFiles } from './environment-three.mjs';
import { readGlbDocument } from './glb-model.mjs';
import { liveFittingData } from './nedo-live-data.mjs';
import { withNedoKit } from './nedo-runtime-pin.mjs';
import { StudioError } from './studio-fields.mjs';

const player = new URL('./environment/three/', import.meta.url);

export async function stageLiveFitting({ source, libraryFiles, webBuilds, scratchRoot }, save) {
  const byPath = new Map(source.files.map(file => ['recipe/' + file.path, file]));
  const files = new Map();
  let fitting, garment;
  try {
    await withNedoKit(libraryFiles, source.kit, async archive => {
      for await (const entry of archive.eachEntry()) {
        const path = entry.fileName.toLowerCase();
        const receipt = byPath.get(path);
        if (!receipt) continue;
        if (files.has(path) || entry.fileName !== path || entry.uncompressedSize !== receipt.size) throw new Error('Kit entry differs from receipt.');
        const chunks = [];
        for await (const chunk of await archive.openReadStreamPromise(entry)) chunks.push(chunk);
        const bytes = Buffer.concat(chunks);
        if (createHash('sha256').update(bytes).digest('hex') !== receipt.sha256) throw new Error('Kit entry checksum differs from receipt.');
        files.set(path, bytes);
      }
      if (files.size !== byPath.size) throw new Error('Kit entries are missing.');
    });
    garment = files.get('recipe/garment.glb');
    const model = await readGlbDocument(garment, garment.length);
    const extensions = [...(model.extensionsUsed ?? []), ...(model.extensionsRequired ?? [])];
    if (extensions.some(extension => /(?:compression|compress|basisu|instancing)/iu.test(extension))) {
      throw new Error('Export the garment with standard geometry and embedded PNG or JPEG textures.');
    }
    fitting = await liveFittingData(files.get('recipe/sequence/garment.npz'), files.get('recipe/sequence/body.npz'), source.generation.preparation);
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('The saved fitting needs a verified garment, attached cloth geometry and sampled body motion. ' + error.message, 409);
  }

  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(join(scratchRoot, 'live-fitting-'));
  try {
    const version = await stageThreeFiles(folder, ['fitting.html', 'fitting.css', 'fitting-player.mjs', 'garment-fitting.mjs', 'live-cloth.mjs']
      .map(file => [new URL(file, player), file === 'fitting.html' ? 'index.html' : file]));
    const provenance = { engine: 'three', version, source: 'live-garment', sceneVersion: source.run.id,
      kitVersion: source.kit.id, kitSha256: source.kit.sha256, preparedFiles: source.files };
    const credits = ['garment', 'collider'].map(role => {
      const { title, credit, rights } = source.generation.assets[role];
      return { role, title, credit, rights };
    });
    await Promise.all([
      writeFile(join(folder, 'garment.glb'), garment), writeFile(join(folder, 'body-motion.bin'), fitting.binary),
      writeFile(join(folder, 'fitting.json'), JSON.stringify(fitting.model) + '\n'),
      writeFile(join(folder, 'fitting-build.json'), JSON.stringify({ ...provenance, title: source.run.title, credits }) + '\n')
    ]);
    return await webBuilds.snapshot(folder, build => save({ ...build, provenance }));
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}
