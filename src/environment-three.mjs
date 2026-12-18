import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { dirname, join } from 'node:path';
import { environmentProvenance, withPinnedEnvironment } from './environment-source.mjs';
import { parseEnvironment } from './environment-sampler.mjs';
import { flightBounds, flightCourse } from './environment/three/flight-course.mjs';
import { flightInputs } from './flight-source.mjs';
import { checkFlightRuntime, stagedFlightRules, stagedRescueRules } from './flight-runtime.mjs';
import { checkedRescue } from './rescue-rules.mjs';
import { checkMoorings, coastalBuildings, coastalCourse, coastalWaters, obstructionFile } from './coastal-rescue.mjs';
import { webBuildFingerprint } from './web-build.mjs';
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

export async function retimeFlight({ build, revisionId, pace, ...options }, save) {
  const { selection, webBuilds } = options;
  const source = build.provenance;
  if (selection.timeline.id !== source.environmentVersion || selection.kit.id !== source.kitVersion ||
      selection.kit.sha256 !== source.kitSha256 || selection.profile.sha256 !== source.profileSha256) {
    throw new StudioError('Restore the original timeline and environment kit before rebuilding this course.', 409);
  }
  await webBuilds.verify(build);
  await checkFlightRuntime(build, webBuilds);
  const { course, payload } = await flightInputs(build, webBuilds, { timeline: selection.timeline });
  if (pace === course.pace) throw new StudioError('Choose a different time allowance.');
  const parent = { revisionId, pace: course.pace, seconds: course.seconds, fingerprint: webBuildFingerprint(build) };
  return stageThreeEnvironment({ ...options, portable: Boolean(source.offlineHtml),
    course: { title: course.title, gates: JSON.stringify(course.gates), pace },
    frozenWeather: payload['alternate-weather.json'] }, candidate => {
    for (const [name, hash] of Object.entries(source.files)) {
      if (name !== 'flight-course.json' && candidate.provenance.files[name] !== hash) {
        throw new StudioError('The rebuilt world differs from the saved flight game.', 409);
      }
    }
    if (source.alternateWeather) candidate.provenance.alternateWeather = source.alternateWeather;
    return save({ ...candidate, flightParent: parent });
  });
}

// The report route has already verified the original player and weather.
// Rebuild only from the pinned assets, with the frozen alternate take.
export async function rebuildRescue({ build, revisionId, inputs, summary, rescue, ...options }, save) {
  const { selection } = options;
  const source = build.provenance;
  if (selection.timeline.id !== source.environmentVersion || selection.kit.id !== source.kitVersion ||
      selection.kit.sha256 !== source.kitSha256 || selection.profile.sha256 !== source.profileSha256 ||
      Boolean(selection.timeline.geography) !== Boolean(inputs.waters)) {
    throw new StudioError('Restore the original timeline and environment kit before rebuilding this rescue.', 409);
  }
  const parent = { revisionId, fingerprint: webBuildFingerprint(build), summary };
  return stageThreeEnvironment({ ...options, portable: Boolean(source.offlineHtml), atSea: true, rescue, coastalRescue: Boolean(inputs.waters),
    frozenWeather: inputs.payload['alternate-weather.json'] }, candidate => {
    if (!isDeepStrictEqual(source.files, candidate.provenance.files)) {
      throw new StudioError('The rebuilt world differs from the saved rescue.', 409);
    }
    if (source.alternateWeather) candidate.provenance.alternateWeather = source.alternateWeather;
    return save({ ...candidate, rescueParent: parent });
  });
}

export async function stageThreeEnvironment({ selection, libraryFiles, webBuilds, scratchRoot, portable = false, alternate, course, atSea, rescue, coastalRescue, frozenWeather }, save) {
  const geography = selection.timeline.geography;
  if (coastalRescue && (!atSea || !geography?.regionalWater)) throw new StudioError('Choose a launch with water across connected terrain.');
  if (atSea && course) throw new StudioError('Choose one starting activity. You can board the boat after leaving the flight trial.');
  let trial;
  if (course) {
    let gates;
    try { gates = JSON.parse(course.gates); } catch { throw new StudioError('Enter a valid flight route.'); }
    try { trial = flightCourse(flightBounds(selection.timeline.geography), { ...course, gates }); }
    catch (error) { throw new StudioError(error.message); }
  }
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ directory: output, files, scratch }) => {
    const shaders = ['storm-clouds', 'water-surface', 'shore'];
    const modules = shaders.map(name => name + '.mjs');
    const version = await stageThreeFiles(output, [...['index.html', 'player.css', 'scene.mjs', 'landscape.mjs', 'flight-map.mjs', 'flight-course.mjs',
      'flight-game.mjs', 'weather.mjs', 'sea-detail.mjs', 'live-cloth.mjs', 'garment-fitting.mjs', 'traffic.mjs', 'shot-camera.mjs',
      'camera-move.mjs', 'camera-gltf.mjs', 'shot-path.mjs', 'launch-art.mjs', 'launch-physics.mjs', 'launch-wake.mjs',
      'launch-sound.mjs', 'pilot.mjs']
      .map(name => [new URL(name, template), name]), [new URL('./environment-sampler.mjs', import.meta.url), 'environment-sampler.mjs']], modules);
    await Promise.all(shaders.map(async name => {
      const field = await readFile(new URL(`./environment/godot/${name}.gdshaderinc`, import.meta.url), 'utf8');
      await writeFile(join(output, name + '.mjs'), `export default ${JSON.stringify(field)};\n`);
    }));
    const provenance = environmentProvenance(selection, 'three', version, files);
    provenance.cameraSequence = 1;
    if (atSea) provenance.atSea = true;
    if (atSea && !geography) provenance.rescue = checkedRescue(rescue);
    if (coastalRescue) {
      const buildings = geography.city && await coastalBuildings(output, geography, selection.timeline.profile.waterLevel);
      if (buildings) {
        files[obstructionFile] = createHash('sha256').update(buildings).digest('hex');
        await writeFile(join(output, obstructionFile), buildings, { flag: 'wx' });
      }
      const waters = coastalWaters(geography, await readFile(join(output, 'regional-water.bin')),
        geography.coastalWaves && await readFile(join(output, 'coastal-waves.bin')), buildings);
      provenance.rescue = checkMoorings(waters, checkedRescue(rescue ?? coastalCourse(waters)));
    }
    const rescueRules = provenance.rescue && await stagedRescueRules(output);
    const rules = trial && await stagedFlightRules(output);
    if (trial) {
      const content = JSON.stringify(trial) + '\n';
      files['flight-course.json'] = createHash('sha256').update(content).digest('hex');
      await writeFile(join(output, 'flight-course.json'), content);
    }
    if (alternate || frozenWeather) {
      const content = frozenWeather ?? (JSON.stringify(await alternateTake(selection, alternate, libraryFiles)) + '\n');
      files['alternate-weather.json'] = createHash('sha256').update(content).digest('hex');
      await writeFile(join(output, 'alternate-weather.json'), content);
    }
    if (portable) provenance.offlineHtml = true;
    await writeFile(join(output, 'environment-build.json'), JSON.stringify(provenance) + '\n');
    if (alternate) provenance.alternateWeather = { versionId: alternate.timeline.id, profileSha256: alternate.profile.sha256 };
    const directory = portable ? await portableWorld({ directory: output, scratch, modules,
      files: ['environment-build.json', ...Object.keys(files)] }) : output;
    return await webBuilds.snapshot(directory, build => save({ ...build, provenance,
      ...(rescueRules && { rescueRuntime: { rules: rescueRules, manifest: webBuildFingerprint(build) } }),
      ...(rules && { flightRuntime: { rules, manifest: webBuildFingerprint(build) } }) }));
  });
}
