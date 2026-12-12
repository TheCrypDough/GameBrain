import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { dirname, join } from 'node:path';
import { environmentProvenance, withPinnedEnvironment } from './environment-source.mjs';
import { parseEnvironment } from './environment-sampler.mjs';
import { flightBounds, flightCourse } from './environment/three/flight-course.mjs';
import { portableWorld } from './portable-world.mjs';
import { StudioError } from './studio-fields.mjs';

const template = new URL('./environment/three/', import.meta.url);
const three = new URL(import.meta.resolve('three'));
const bvh = new URL(import.meta.resolve('three-mesh-bvh'));

export async function stageThreeFiles(output, files, modules = []) {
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
    if (/\.m?js$/u.test(path)) modules.push(path);
    const destination = join(output, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }));
  return JSON.parse(await readFile(new URL('../package.json', three), 'utf8')).version;
}

async function alternateTake(selection, alternate, libraryFiles) {
  const original = selection.timeline.profile;
  const { profile, timeline } = alternate;
  if (selection.timeline.id === timeline.id || original.keyframes.at(-1).at !== timeline.profile.keyframes.at(-1).at) {
    throw new StudioError('Choose a different saved timeline with the same duration.');
  }
  const chunks = [];
  for await (const chunk of libraryFiles.archiveChunks(profile)) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  if (createHash('sha256').update(bytes).digest('hex') !== profile.sha256 ||
      !isDeepStrictEqual(JSON.parse(bytes), timeline.profile)) {
    throw new StudioError('The alternate weather timeline changed. Reopen the environment.', 409);
  }
  // Switch only the weather. Do not ship the alternate scene, wardrobe, project notes or asset paths.
  return parseEnvironment(JSON.stringify({ ...original, keyframes: timeline.profile.keyframes })).keyframes;
}

export async function stageThreeEnvironment({ selection, libraryFiles, webBuilds, scratchRoot, portable = false, alternate, course }, save) {
  let trial;
  if (course) {
    let gates;
    try { gates = JSON.parse(course.gates); } catch { throw new StudioError('Enter a valid flight route.'); }
    try { trial = flightCourse(flightBounds(selection.timeline.geography), { ...course, gates }); }
    catch (error) { throw new StudioError(error.message); }
  }
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ directory: output, files, scratch }) => {
    const modules = ['storm-clouds.mjs', 'water-surface.mjs'];
    const version = await stageThreeFiles(output, [...['index.html', 'player.css', 'scene.mjs', 'landscape.mjs', 'flight-map.mjs', 'flight-course.mjs',
      'flight-game.mjs', 'weather.mjs', 'live-cloth.mjs', 'garment-fitting.mjs']
      .map(name => [new URL(name, template), name]), [new URL('./environment-sampler.mjs', import.meta.url), 'environment-sampler.mjs']], modules);
    await Promise.all(['storm-clouds', 'water-surface'].map(async name => {
      const field = await readFile(new URL(`./environment/godot/${name}.gdshaderinc`, import.meta.url), 'utf8');
      await writeFile(join(output, name + '.mjs'), `export default ${JSON.stringify(field)};\n`);
    }));
    const provenance = environmentProvenance(selection, 'three', version, files);
    if (trial) {
      const content = JSON.stringify(trial) + '\n';
      files['flight-course.json'] = createHash('sha256').update(content).digest('hex');
      await writeFile(join(output, 'flight-course.json'), content);
    }
    if (alternate) {
      const content = JSON.stringify(await alternateTake(selection, alternate, libraryFiles)) + '\n';
      files['alternate-weather.json'] = createHash('sha256').update(content).digest('hex');
      await writeFile(join(output, 'alternate-weather.json'), content);
    }
    if (portable) provenance.offlineHtml = true;
    await writeFile(join(output, 'environment-build.json'), JSON.stringify(provenance) + '\n');
    if (alternate) provenance.alternateWeather = { versionId: alternate.timeline.id, profileSha256: alternate.profile.sha256 };
    const directory = portable ? await portableWorld({ directory: output, scratch, modules,
      files: ['environment-build.json', ...Object.keys(files)] }) : output;
    return await webBuilds.snapshot(directory, build => save({ ...build, provenance }));
  });
}
