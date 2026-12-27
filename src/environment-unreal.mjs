import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { environmentLayout } from './environment-layout.mjs';
import { withEngineSource } from './flight-source.mjs';
import { environmentProvenance } from './environment-source.mjs';
import { packageLibraryKit } from './library-kit.mjs';
import { readGlbDocument } from './glb-model.mjs';
import { unrealFittingBytes, unrealGarmentFiles } from './unreal-garment-source.mjs';
import { editorTarget } from './engine-releases.mjs';

export const unrealEnvironmentStable = editorTarget('unreal').version;
export { legacyUnrealPreview as unrealEnvironmentPreview } from './engine-releases.mjs';
export const unrealEnvironmentProject = 'GameBrainEnvironment.uproject';
export const unrealEnvironmentMarker = 'Config/GameBrainEnvironmentBuild.json';
export const unrealAssemblyScript = 'Content/Python/AssemblePinnedGameBrainEnvironment.py';
export const unrealEnvironmentMap = 'Content/GameBrain/PinnedEnvironment.umap';
export const unrealAssemblyReceipt = 'Saved/GameBrain/EnvironmentAssembly.json';

const source = new URL('./environment/unreal/', import.meta.url);
const data = 'Content/GameBrainData/';
const inputs = 'Build/GameBrain/Input/';
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export function axisProbe() {
  // An off-origin tetrahedron with distinct axis extents detects recentering, scale, swaps and reflection.
  const min = [10, 21, -40];
  const max = [12, 25, -34];
  const positions = [min, [max[0], min[1], min[2]], [min[0], max[1], min[2]], [min[0], min[1], max[2]]];
  const triangles = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];
  const uv = [0, 0, 1, 0, 0, 1, 1, 1];
  const binary = Buffer.alloc(104);
  positions.flat().forEach((value, index) => binary.writeFloatLE(value, index * 4));
  triangles.forEach((value, index) => binary.writeUInt16LE(value, 48 + index * 2));
  uv.forEach((value, index) => binary.writeFloatLE(value, 72 + index * 4));
  const gltf = json({
    asset: { version: '2.0', generator: 'GameBrain' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }], meshes: [{ name: 'AxisProbe', primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 2 }, indices: 1 }] }],
    buffers: [{ byteLength: binary.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48, target: 34962 },
      { buffer: 0, byteOffset: 48, byteLength: 24, target: 34963 },
      { buffer: 0, byteOffset: 72, byteLength: 32, target: 34962 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR', min: [0], max: [3] },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' }]
  });
  const padded = Buffer.alloc(Math.ceil(gltf.length / 4) * 4, 0x20);
  gltf.copy(padded);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + padded.length + 8 + binary.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.write('JSON', 16);
  const chunk = Buffer.alloc(8);
  chunk.writeUInt32LE(binary.length);
  chunk.write('BIN\0', 4);
  return Buffer.concat([header, padded, chunk, binary]);
}

function thunderClip(seed) {
  const rate = 24_000;
  const bytes = Math.round(rate * 2.65) * 2;
  const wave = Buffer.alloc(44 + bytes);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(rate, 24);
  wave.writeUInt32LE(rate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(bytes, 40);
  let state = seed ^ 0xa52c9437, rumble = 0, crack = 0;
  for (let offset = 44; offset < wave.length; offset += 2) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const noise = state / 2 ** 31 - 1;
    const t = (offset - 44) / 2 / rate;
    rumble += (noise - rumble) * .055;
    crack += (noise - crack) * .28;
    const roll = Math.sin(Math.PI * t / 2.65) * Math.exp(-1.1 * t);
    const snap = (Math.exp(-14 * t) + Math.exp(-11 * Math.abs(t - .25)) * .43) * Math.min(1, t * 85);
    wave.writeInt16LE(Math.round(Math.max(-.95, Math.min(.95, rumble * roll * 3.3 + crack * snap * .6)) * 32767), offset);
  }
  return wave;
}

const moduleSource = 'Source/GameBrainEnvironment/';
const templates = {
  [unrealAssemblyScript]: 'AssembleEnvironment.py',
  'Content/Python/GameBrainAxes.py': 'GameBrainAxes.py',
  'Content/Python/PrepareGameBrainFitting.py': 'fitting/PrepareFitting.py',
  ...Object.fromEntries(['FittingModel.h', 'GameBrainFittingStage.h', 'GameBrainFittingStage.cpp']
    .map(name => [moduleSource + name, 'fitting/' + name])),
  ...Object.fromEntries([
    'Config/DefaultEngine.ini', 'Config/DefaultGame.ini', 'README.md',
    'Source/GameBrainEnvironment.Target.cs', 'Source/GameBrainEnvironmentEditor.Target.cs',
    ...['GameBrainEnvironment.Build.cs', 'GameBrainStage.cpp', 'GameBrainStage.h', 'EnvironmentModel.h', 'EnvironmentAutomation.cpp',
      'FlightRules.h', 'FlightStage.cpp', 'StageControls.h', 'RescueRules.h', 'RescueStage.cpp', 'Traffic.h']
      .map(name => moduleSource + name)
  ].map(path => [path, path]))
};

export async function stageUnrealEnvironment(options, use) {
  const { selection } = options;
  const { version, channel } = editorTarget('unreal', options);
  return withEngineSource(options, async ({ scratch, directory, files, flight, rescue, browserFingerprint }) => {
    const { seed, storm } = selection.timeline.profile;
    const filenames = { 'garment.glb': inputs + 'Garment.glb', 'body-motion.bin': data + 'BodyMotion.bin' };
    const project = Object.fromEntries(Object.keys(files).map(name => [
      filenames[name] ?? (name.endsWith('.glb') ? inputs : data) + name, join(directory, name)
    ]));
    const layout = await environmentLayout(selection, directory);
    if (flight) layout.flight = flight;
    if (rescue) layout.rescue = rescue;
    let fittingReceipt = {};
    if (selection.timeline.profile.garment) {
      const garment = await readFile(join(directory, 'garment.glb'));
      const document = await readGlbDocument(garment, garment.length);
      const fitting = JSON.parse(await readFile(join(directory, 'fitting.json'), 'utf8'));
      const render = unrealGarmentFiles(document, garment, fitting.positions);
      for (const [name, contents] of Object.entries(render)) project[inputs + name] = contents;
      project[inputs + 'FittingReceipt.json'] = join(directory, 'fitting-build.json');
      const model = unrealFittingBytes(fitting, fitting.tree);
      project[data + 'Fitting.bin'] = model;
      fittingReceipt = { fittingSha256: createHash('sha256').update(model).digest('hex'), motionSha256: files['body-motion.bin'] };
      layout.fittedOperator = true;
    }
    project[data + 'scene.json'] = json(layout);
    project[inputs + 'AxisProbe.glb'] = axisProbe();
    if (storm?.thunder) project[inputs + 'Thunder.wav'] = thunderClip(seed);
    project[unrealEnvironmentProject] = json({
      FileVersion: 3, EngineAssociation: version.slice(0, 3), Category: 'Game',
      Description: 'GameBrain pinned environment', Modules: [{ Name: 'GameBrainEnvironment', Type: 'Runtime', LoadingPhase: 'Default' }],
      Plugins: ['PythonScriptPlugin', 'EditorScriptingUtilities', 'InterchangeEditor', 'ProceduralMeshComponent'].map(Name => ({ Name, Enabled: true }))
    });
    project['gamebrain-unreal.json'] = json({
      project: unrealEnvironmentProject, editorVersion: version, editorChannel: channel,
      editorTarget: 'GameBrainEnvironmentEditor', testSuite: 'GameBrain.Environment'
    });
    project[unrealEnvironmentMarker] = json({ schema: 1, recipe: 'gamebrain-environment', ...fittingReceipt });
    await Promise.all(Object.entries(templates).map(async ([path, file]) => { project[path] = await readFile(new URL(file, source)); }));
    const provenance = environmentProvenance(selection, 'unreal', version, files);
    const convertedSha256 = createHash('sha256').update(project[data + 'scene.json']).digest('hex');
    const target = join(scratch, 'environment-unreal.zip');
    await packageLibraryKit(target, Object.fromEntries(Object.entries(project).sort(([left], [right]) => left.localeCompare(right, 'en'))),
      'environment-unreal.json', { schema: 1, ...provenance, convertedSha256, ...fittingReceipt, channel, preview: channel === 'preview',
        ...((flight || rescue) && { browserFingerprint }) });
    return await use(target);
  });
}
