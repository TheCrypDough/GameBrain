import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stageThreeFiles } from './environment-three.mjs';
import { unityFittingData, unityGltfVersion } from './environment-unity.mjs';
import { editorTarget } from './engine-releases.mjs';
import { readGlbDocument } from './glb-model.mjs';
import { packageLibraryKit } from './library-kit.mjs';
import { unrealFittingFiles } from './unreal-fitting-project.mjs';
import { liveFittingData } from './nedo-live-data.mjs';
import { withNedoKit } from './nedo-runtime-pin.mjs';
import { StudioError } from './studio-fields.mjs';

const player = new URL('./environment/three/', import.meta.url);
const godot = new URL('./environment/godot/', import.meta.url);
const unity = new URL('./environment/unity/fitting/', import.meta.url);
const json = value => Buffer.from(JSON.stringify(value) + '\n');

async function readLiveFitting(source, libraryFiles) {
  const byPath = new Map(source.files.map(file => ['recipe/' + file.path, file]));
  const files = new Map();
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
    const garment = files.get('recipe/garment.glb');
    const model = await readGlbDocument(garment, garment.length);
    const extensions = [...(model.extensionsUsed ?? []), ...(model.extensionsRequired ?? [])];
    if (extensions.some(extension => /(?:compression|compress|basisu|instancing)/iu.test(extension))) {
      throw new Error('Export the garment with standard geometry and embedded PNG or JPEG textures.');
    }
    const { binary, model: fitting } = await liveFittingData(files.get('recipe/sequence/garment.npz'), files.get('recipe/sequence/body.npz'),
      source.generation.preparation);
    return { garment, binary, fitting, document: model };
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('The saved fitting needs a verified garment, attached cloth geometry and sampled body motion. ' + error.message, 409);
  }
}

function fittingReceipt(source, engine, version) {
  const credits = ['garment', 'collider'].map(role => {
    const { title, credit, rights } = source.generation.assets[role];
    return { role, title, credit, rights };
  });
  return { engine, version, source: 'live-garment', sceneVersion: source.run.id, kitVersion: source.kit.id, kitSha256: source.kit.sha256,
    preparedFiles: source.files, title: source.run.title, credits };
}

export async function stageLiveFitting({ source, libraryFiles, webBuilds, scratchRoot }, save) {
  const { garment, binary, fitting } = await readLiveFitting(source, libraryFiles);
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(join(scratchRoot, 'live-fitting-'));
  try {
    const version = await stageThreeFiles(folder, ['fitting.html', 'fitting.css', 'fitting-player.mjs', 'garment-fitting.mjs', 'live-cloth.mjs']
      .map(file => [new URL(file, player), file === 'fitting.html' ? 'index.html' : file]));
    const receipt = fittingReceipt(source, 'three', version);
    const { title, credits, ...provenance } = receipt;
    await Promise.all([
      writeFile(join(folder, 'garment.glb'), garment), writeFile(join(folder, 'body-motion.bin'), binary),
      writeFile(join(folder, 'fitting.json'), JSON.stringify(fitting) + '\n'),
      writeFile(join(folder, 'fitting-build.json'), JSON.stringify({ ...provenance, title, credits }) + '\n')
    ]);
    return await webBuilds.snapshot(folder, build => save({ ...build, provenance }));
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}

function contactTree(faces, motion) {
  const centres = faces.map(face => [0, 1, 2].map(axis => face.reduce((sum, point) => sum + motion.readFloatLE((point * 3 + axis) * 4), 0) / 3));
  const nodes = [];
  function split(faces) {
    const index = nodes.length;
    nodes.push(null);
    if (faces.length <= 8) nodes[index] = { faces };
    else {
      const spread = [0, 1, 2].map(axis => {
        const values = faces.map(face => centres[face][axis]);
        return Math.max(...values) - Math.min(...values);
      });
      const axis = spread.indexOf(Math.max(...spread));
      faces.sort((left, right) => centres[left][axis] - centres[right][axis]);
      const middle = faces.length >>> 1;
      nodes[index] = { left: split(faces.slice(0, middle)), right: split(faces.slice(middle)) };
    }
    return index;
  }
  split(faces.map((_, index) => index));
  return nodes;
}

export async function environmentGarmentFiles(source, libraryFiles) {
  const { garment, binary, fitting } = await readLiveFitting(source, libraryFiles);
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let position = 0; position < binary.length; position += 12) {
    for (let axis = 0; axis < 3; axis++) {
      const value = binary.readFloatLE(position + axis * 4);
      low[axis] = Math.min(low[axis], value);
      high[axis] = Math.max(high[axis], value);
    }
  }
  const span = high.map((value, axis) => value - low[axis]);
  const scale = Math.min(1, 1.16 / span[0], 2.1 / span[1], 1.60 / span[2]);
  if (scale < .15) throw new StudioError('The sampled body motion is too large for the buoy deck.', 409);
  const deckTop = .355;
  const origin = [-(low[0] + high[0]) * scale / 2, deckTop - low[1] * scale, -(low[2] + high[2]) * scale / 2];
  const deck = [[-.65, -.24, -.9], [.65, deckTop, .9]].map(corner => corner.map((value, axis) => (value - origin[axis]) / scale));
  const mount = { scale, origin, deck, centreHeight: deckTop + span[1] * scale / 2 };
  return { 'garment.glb': garment, 'body-motion.bin': binary,
    'fitting.json': json({ ...fitting, tree: contactTree(fitting.body.triangles, binary), mount }),
    'fitting-build.json': json(fittingReceipt(source, 'environment', 1)) };
}

async function packFitting(scratchRoot, engine, files, receiptPath, receipt, use) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(join(scratchRoot, engine + '-fitting-'));
  try {
    const archive = join(folder, engine + '-garment-fitting.zip');
    await packageLibraryKit(archive, files, receiptPath, receipt);
    return await use(archive);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}

export async function stageGodotFitting({ source, libraryFiles, scratchRoot, ...target }, use) {
  const { version } = editorTarget('godot', target);
  const { garment, binary, fitting } = await readLiveFitting(source, libraryFiles);
  const templates = ['project.godot', 'export_presets.cfg', 'gamebrain-godot.json', 'fitting.tscn', 'fitting-view.gd',
    'fitting-garment.gd', 'fitting-body.gd', 'fitting-surface.gd', 'smoke.gd', 'README.md'];
  const entries = await Promise.all(templates.map(async file => [file, await readFile(new URL('fitting/' + file, godot))]));
  for (const file of ['live-cloth.gd', 'live-cloth.gdshader']) entries.push([file, await readFile(new URL(file, godot))]);
  return packFitting(scratchRoot, 'godot', { ...Object.fromEntries(entries), 'garment.glb': garment, 'body-motion.bin': binary,
    'fitting.json': json({ ...fitting, tree: contactTree(fitting.body.triangles, binary) }) }, 'fitting-build.json',
  fittingReceipt(source, 'godot', version), use);
}

export async function stageUnityFitting({ source, libraryFiles, scratchRoot, ...target }, use) {
  const { version } = editorTarget('unity', target);
  const { garment, binary, fitting } = await readLiveFitting(source, libraryFiles);
  const root = 'Assets/GameBrain/';
  const data = root + 'FittingData/';
  const assembly = 'GameBrain.FittingKit';
  const templates = { [root + 'Runtime/FittingModel.cs']: 'FittingModel.cs', [root + 'Runtime/LiveGarment.cs']: 'LiveGarment.cs',
    [root + 'Editor/FittingProject.cs']: 'FittingProject.cs', [root + 'Editor/FittingArt.cs']: 'FittingArt.cs',
    [root + 'Tests/FittingChecks.cs']: 'FittingChecks.cs', 'README.md': 'README.md' };
  const files = Object.fromEntries(await Promise.all(Object.entries(templates).map(async ([path, file]) =>
    [path, await readFile(new URL(file, unity))])));
  const model = unityFittingData({ ...fitting, tree: contactTree(fitting.body.triangles, binary) });
  files[data + 'garment.glb'] = garment;
  files[data + 'body-motion.bytes'] = binary;
  files[data + 'fitting.json'] = json(model);
  files['ProjectSettings/ProjectVersion.txt'] = Buffer.from(`m_EditorVersion: ${version}\n`);
  files['ProjectSettings/GameBrainFittingBuild.json'] = json({ schema: 1, recipe: 'gamebrain-garment-fitting' });
  files['Packages/manifest.json'] = json({ dependencies: {
    'com.unity.cloud.gltfast': unityGltfVersion, 'com.unity.test-framework': '1.4.6', 'com.unity.modules.imageconversion': '1.0.0',
    'com.unity.modules.imgui': '1.0.0', 'com.unity.modules.jsonserialize': '1.0.0', 'com.unity.modules.unitywebrequesttexture': '1.0.0'
  } });
  files['gamebrain-unity.json'] = json({ testSuite: assembly + '.Tests.FittingChecks', testPlatform: 'EditMode' });
  files[root + 'Runtime/' + assembly + '.asmdef'] = json({ name: assembly });
  files[root + 'Tests/' + assembly + '.Tests.asmdef'] = json({ name: assembly + '.Tests', references: [assembly],
    includePlatforms: ['Editor'], optionalUnityReferences: ['TestAssemblies'] });
  return packFitting(scratchRoot, 'unity', files, data + 'fitting-build.json', {
    ...fittingReceipt(source, 'unity', version), gltfVersion: unityGltfVersion,
    convertedSha256: createHash('sha256').update(files[data + 'fitting.json']).digest('hex')
  }, use);
}

export async function stageUnrealFitting({ source, libraryFiles, scratchRoot, ...target }, use) {
  const { version, channel } = editorTarget('unreal', target);
  const { garment, binary, fitting, document } = await readLiveFitting(source, libraryFiles);
  const receipt = { ...fittingReceipt(source, 'unreal', version), channel, preview: channel === 'preview' };
  const { files, modelSha256 } = await unrealFittingFiles({ fitting, tree: contactTree(fitting.body.triangles, binary),
    document, garment, binary, receipt });
  return packFitting(scratchRoot, 'unreal', files, 'fitting-build.json', { ...receipt, modelSha256 }, use);
}
