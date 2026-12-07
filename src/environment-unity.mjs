import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packageLibraryKit } from './library-kit.mjs';
import { environmentProvenance, withPinnedEnvironment } from './environment-source.mjs';
import { environmentLayout } from './environment-layout.mjs';

export const unityEnvironmentVersion = '6000.6.12f1';
export const unityGltfVersion = '6.21.0';
const source = new URL('./environment/unity/', import.meta.url);
const asset = 'Assets/GameBrain/';
const data = asset + 'EnvironmentData/';
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export async function stageUnityEnvironment({ selection, libraryFiles, scratchRoot }, use) {
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ scratch, directory, files }) => {
    const project = Object.fromEntries(Object.keys(files).map(name => [
      data + (name === 'coastal-waves.bin' ? 'coastal-waves.bytes' : name), join(directory, name)
    ]));
    project[data + 'scene.json'] = json(await environmentLayout(selection, directory));
    project['ProjectSettings/ProjectVersion.txt'] = Buffer.from(`m_EditorVersion: ${unityEnvironmentVersion}\n`);
    project['ProjectSettings/GameBrainEnvironmentBuild.json'] = json({ schema: 1, recipe: 'gamebrain-environment' });
    project['Packages/manifest.json'] = json({ dependencies: {
      'com.unity.cloud.gltfast': unityGltfVersion, 'com.unity.test-framework': '1.4.6', 'com.unity.modules.audio': '1.0.0',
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
      'environment-unity.json', { schema: 1, ...provenance, gltfVersion: unityGltfVersion, convertedSha256 });
    return await use(target);
  });
}
