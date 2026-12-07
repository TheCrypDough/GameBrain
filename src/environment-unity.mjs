import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packageLibraryKit } from './library-kit.mjs';
import { environmentProvenance, withPinnedEnvironment } from './environment-source.mjs';

export const unityEnvironmentVersion = '6000.6.12f1';
const gltfVersion = '6.21.0';
const source = new URL('./environment/unity/', import.meta.url);
const asset = 'Assets/GameBrain/';
const data = asset + 'EnvironmentData/';
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

async function stageDescription(selection, directory) {
  const { geography, profile, title } = selection.timeline;
  const layout = geography?.landscape;
  const origin = geography?.placement ?? { up: 0, east: 0, north: 0, span: 56 };
  const grid = geography && JSON.parse(await readFile(join(directory, 'terrain.json'), 'utf8')).grid;
  const tiles = [];
  function include(model, bounds) {
    const west = bounds.westMeters - origin.east;
    const south = bounds.southMeters - origin.north;
    const east = bounds.eastMeters - origin.east;
    const north = bounds.northMeters - origin.north;
    const water = origin.span / 2 + 2;
    tiles.push({ model, west, south, east, north, keep: east >= -water && west <= water && north >= -water && south <= water });
  }
  if (geography) {
    include(geography.city && !geography.city.chunks ? 'district.glb' : 'terrain.glb', grid);
    for (const tile of layout?.neighbors ?? []) include(tile.model, tile.grid);
    for (const chunk of geography.city?.chunks ?? []) include(chunk.model, chunk.bounds);
  }
  const plants = [];
  if (geography?.foliage) {
    const foliage = JSON.parse(await readFile(join(directory, 'foliage.json'), 'utf8'));
    const tileIndices = new Map(tiles.map((tile, index) => [tile.model, index]));
    for (const { model, plants: points } of foliage.groups) {
      const tile = tileIndices.get(model);
      if (tile === undefined) throw new Error('Woodland tile does not match the environment’s models.');
      for (const [kind, east, north, up, height, yaw] of points) {
        plants.push({ kind, tile, east: east - origin.east, north: north - origin.north, up: up - origin.up, height, yaw });
      }
    }
  }
  for (const [index, [east, up, south]] of (geography?.reeds ?? []).entries()) {
    plants.push({ kind: 3, tile: -1, east, north: -south, up,
      height: .52 + ((profile.seed + index * 293) % 997) / 997 * .92, yaw: 0 });
  }
  const bounds = layout?.bounds ?? grid;
  return {
    title, credit: selection.kit.credit ?? '', rights: selection.kit.rights ?? '',
    east: origin.east, north: origin.north, up: origin.up, mapped: Boolean(geography),
    waterWidth: origin.span, waterLength: geography ? origin.span : 34,
    west: bounds ? bounds.westMeters - origin.east : -32, south: bounds ? bounds.southMeters - origin.north : -21,
    right: bounds ? bounds.eastMeters - origin.east : 32, top: bounds ? bounds.northMeters - origin.north : 21,
    highest: Math.max(geography?.elevation.max ?? 0, geography?.city ? geography.city.highestRoof - origin.up : 0),
    coastalSamples: geography?.coastalWaves?.samples ?? 0, coastalSpan: geography?.coastalWaves?.span ?? 0,
    storm: Boolean(profile.storm), tiles, plants
  };
}

export async function stageUnityEnvironment({ selection, libraryFiles, scratchRoot }, use) {
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ scratch, directory, files }) => {
    const project = Object.fromEntries(Object.keys(files).map(name => [
      data + (name === 'coastal-waves.bin' ? 'coastal-waves.bytes' : name), join(directory, name)
    ]));
    project[data + 'scene.json'] = json(await stageDescription(selection, directory));
    project['ProjectSettings/ProjectVersion.txt'] = Buffer.from(`m_EditorVersion: ${unityEnvironmentVersion}\n`);
    project['ProjectSettings/GameBrainEnvironmentBuild.json'] = json({ schema: 1, recipe: 'gamebrain-environment' });
    project['Packages/manifest.json'] = json({ dependencies: {
      'com.unity.cloud.gltfast': gltfVersion, 'com.unity.test-framework': '1.4.6', 'com.unity.modules.audio': '1.0.0',
      'com.unity.modules.imgui': '1.0.0', 'com.unity.modules.jsonserialize': '1.0.0',
      'com.unity.modules.particlesystem': '1.0.0', 'com.unity.modules.physics': '1.0.0'
    } });
    project['gamebrain-unity.json'] = json({ testSuite: 'GameBrain.EnvironmentKit.Tests.EnvironmentChecks', testPlatform: 'EditMode' });
    project[asset + 'Runtime/GameBrain.EnvironmentKit.asmdef'] = json({ name: 'GameBrain.EnvironmentKit' });
    project[asset + 'Tests/GameBrain.EnvironmentKit.Tests.asmdef'] = json({
      name: 'GameBrain.EnvironmentKit.Tests', references: ['GameBrain.EnvironmentKit'],
      includePlatforms: ['Editor'], optionalUnityReferences: ['TestAssemblies']
    });
    const templates = {
      'Runtime/EnvironmentModel.cs': 'EnvironmentModel.cs', 'Runtime/GameBrainEnvironment.cs': 'GameBrainEnvironment.cs',
      'Runtime/EnvironmentStormCamera.cs': 'EnvironmentStormCamera.cs',
      'Editor/EnvironmentProject.cs': 'EnvironmentProject.cs', 'Tests/EnvironmentChecks.cs': 'EnvironmentChecks.cs',
      'Shaders/Water.shader': 'Water.shader', 'Shaders/Foliage.shader': 'Foliage.shader', 'Shaders/Storm.shader': 'Storm.shader'
    };
    await Promise.all(Object.entries(templates).map(async ([path, file]) => { project[asset + path] = await readFile(new URL(file, source)); }));
    project['README.md'] = await readFile(new URL('README.md', source));
    const provenance = environmentProvenance(selection, 'unity', unityEnvironmentVersion, files);
    const convertedSha256 = createHash('sha256').update(project[data + 'scene.json']).digest('hex');
    const target = join(scratch, 'environment-unity.zip');
    await packageLibraryKit(target, Object.fromEntries(Object.entries(project).sort(([left], [right]) => left.localeCompare(right, 'en'))),
      'environment-unity.json', { schema: 1, ...provenance, gltfVersion, convertedSha256 });
    return await use(target);
  });
}
