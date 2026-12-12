import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { environmentProvenance, withPinnedEnvironment } from './environment-source.mjs';

const template = new URL('./environment/three/', import.meta.url);
const three = new URL(import.meta.resolve('three'));
const bvh = new URL(import.meta.resolve('three-mesh-bvh'));

export async function stageThreeFiles(output, files) {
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
  await Promise.all([...vendor, ...files].map(async ([source, path]) => {
    const destination = join(output, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }));
  return JSON.parse(await readFile(new URL('../package.json', three), 'utf8')).version;
}

export async function stageThreeEnvironment({ selection, libraryFiles, webBuilds, scratchRoot }, save) {
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ directory: output, files }) => {
    const version = await stageThreeFiles(output, [...['index.html', 'player.css', 'scene.mjs', 'landscape.mjs', 'flight-map.mjs', 'weather.mjs', 'live-cloth.mjs', 'garment-fitting.mjs']
      .map(name => [new URL(name, template), name]), [new URL('./environment-sampler.mjs', import.meta.url), 'environment-sampler.mjs']]);
    await Promise.all(['storm-clouds', 'water-surface'].map(async name => {
      const field = await readFile(new URL(`./environment/godot/${name}.gdshaderinc`, import.meta.url), 'utf8');
      await writeFile(join(output, name + '.mjs'), `export default ${JSON.stringify(field)};\n`);
    }));
    const provenance = environmentProvenance(selection, 'three', version, files);
    await writeFile(join(output, 'environment-build.json'), JSON.stringify(provenance) + '\n');
    return await webBuilds.snapshot(output, build => save({ ...build, provenance }));
  });
}
