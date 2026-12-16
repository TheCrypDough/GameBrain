import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packageLibraryKit } from './library-kit.mjs';
import { environmentProvenance } from './environment-source.mjs';
import { environmentLayout } from './environment-layout.mjs';
import { withEngineSource } from './flight-source.mjs';
import { editorTarget } from './engine-releases.mjs';

export const unityEnvironmentVersion = editorTarget('unity').version;
export const unityGltfVersion = '6.21.0';
const source = new URL('./environment/unity/', import.meta.url);
const asset = 'Assets/GameBrain/';
const data = asset + 'EnvironmentData/';
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export function unityFittingData(fitting) {
  const { body, mount } = fitting;
  return { ...fitting, positions: fitting.positions.flat(), triangles: fitting.triangles.flat(),
    links: fitting.links.map(([a, b, length, compliance]) => ({ a, b, length, compliance })),
    body: { ...body, triangles: body.triangles.flat() }, ...(mount && { mount: { ...mount, deck: mount.deck.flat() } }) };
}

export async function stageUnityEnvironment(options, use) {
  const { selection } = options;
  const { version } = editorTarget('unity', options);
  return withEngineSource(options, async ({ scratch, directory, files, flight, rescue, browserFingerprint }) => {
    const project = Object.fromEntries(Object.keys(files).map(name => [
      data + name.replace(/\.bin$/u, '.bytes'), join(directory, name)
    ]));
    const layout = await environmentLayout(selection, directory);
    if (flight) layout.flight = flight;
    if (rescue) layout.rescue = rescue;
    if (selection.timeline.profile.garment) {
      const fitting = JSON.parse(await readFile(join(directory, 'fitting.json'), 'utf8'));
      project[data + 'fitting-unity.json'] = json(unityFittingData(fitting));
      layout.fittedOperator = true;
    }
    project[data + 'scene.json'] = json(layout);
    project['ProjectSettings/ProjectVersion.txt'] = Buffer.from(`m_EditorVersion: ${version}\n`);
    project['ProjectSettings/GameBrainEnvironmentBuild.json'] = json({ schema: 1, recipe: 'gamebrain-environment' });
    project['Packages/manifest.json'] = json({ dependencies: {
      'com.unity.cloud.gltfast': unityGltfVersion, 'com.unity.test-framework': '1.4.6', 'com.unity.modules.audio': '1.0.0',
      'com.unity.modules.imageconversion': '1.0.0', 'com.unity.modules.imgui': '1.0.0', 'com.unity.modules.jsonserialize': '1.0.0',
      'com.unity.modules.particlesystem': '1.0.0', 'com.unity.modules.physics': '1.0.0', 'com.unity.modules.unitywebrequesttexture': '1.0.0'
    } });
    project['gamebrain-unity.json'] = json({ testSuite: 'GameBrain.EnvironmentKit.Tests.EnvironmentChecks', testPlatform: 'EditMode' });
    project[asset + 'Runtime/GameBrain.EnvironmentKit.asmdef'] = json({ name: 'GameBrain.EnvironmentKit' });
    project[asset + 'Tests/GameBrain.EnvironmentKit.Tests.asmdef'] = json({
      name: 'GameBrain.EnvironmentKit.Tests', references: ['GameBrain.EnvironmentKit'],
      includePlatforms: ['Editor'], optionalUnityReferences: ['TestAssemblies']
    });
    const templates = {
      'Runtime/EnvironmentModel.cs': 'EnvironmentModel.cs', 'Runtime/GameBrainEnvironment.cs': 'GameBrainEnvironment.cs',
      'Runtime/FlightRules.cs': 'FlightRules.cs', 'Runtime/FlightPlayer.cs': 'FlightPlayer.cs',
      'Runtime/RescueRules.cs': 'RescueRules.cs', 'Runtime/RescuePlayer.cs': 'RescuePlayer.cs',
      'Runtime/Traffic.cs': 'Traffic.cs',
      'Runtime/EnvironmentStormCamera.cs': 'EnvironmentStormCamera.cs', 'Runtime/FittingModel.cs': 'fitting/FittingModel.cs',
      'Runtime/LiveGarment.cs': 'fitting/LiveGarment.cs', 'Editor/FittingArt.cs': 'fitting/FittingArt.cs',
      'Editor/EnvironmentProject.cs': 'EnvironmentProject.cs', 'Tests/EnvironmentChecks.cs': 'EnvironmentChecks.cs',
      'Shaders/Water.shader': 'Water.shader', 'Shaders/Foliage.shader': 'Foliage.shader', 'Shaders/Storm.shader': 'Storm.shader'
    };
    await Promise.all(Object.entries(templates).map(async ([path, file]) => { project[asset + path] = await readFile(new URL(file, source)); }));
    project['README.md'] = await readFile(new URL('README.md', source));
    const provenance = environmentProvenance(selection, 'unity', version, files);
    const convertedSha256 = createHash('sha256').update(project[data + 'scene.json']).digest('hex');
    const fitting = project[data + 'fitting-unity.json'];
    const target = join(scratch, 'environment-unity.zip');
    await packageLibraryKit(target, Object.fromEntries(Object.entries(project).sort(([left], [right]) => left.localeCompare(right, 'en'))),
      'environment-unity.json', { schema: 1, ...provenance, gltfVersion: unityGltfVersion, convertedSha256,
        ...((flight || rescue) && { browserFingerprint }),
        ...(fitting && { fittingSha256: createHash('sha256').update(fitting).digest('hex') }) });
    return await use(target);
  });
}
