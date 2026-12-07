import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { axisProbe, unrealEnvironmentPreview, unrealEnvironmentStable } from './environment-unreal.mjs';
import { StudioError } from './studio-fields.mjs';
import { unrealFittingBytes, unrealGarmentSource } from './unreal-garment-source.mjs';

export const unrealFittingProject = 'GameBrainFitting.uproject';
export const unrealFittingMarker = 'Config/GameBrainFittingBuild.json';
export const unrealFittingScript = 'Content/Python/AssemblePinnedGameBrainFitting.py';
export const unrealFittingMap = 'Content/GameBrain/LiveGarment.umap';
export const unrealFittingReceipt = 'Saved/GameBrain/FittingAssembly.json';
export const unrealFittingEditorTarget = 'GameBrainFittingEditor';

const source = new URL('./environment/unreal/fitting/', import.meta.url);
const modulePath = 'Source/GameBrainFitting/';
const input = 'Build/GameBrain/Input/';
const data = 'Content/GameBrainData/';
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export async function unrealFittingFiles({ version, fitting, tree, document, garment, binary, receipt }) {
  if (![unrealEnvironmentStable, unrealEnvironmentPreview].includes(version)) {
    throw new StudioError(`Choose Unreal Engine ${unrealEnvironmentStable} or the 5.9 Preview project.`, 400);
  }
  let render;
  try { render = unrealGarmentSource(document, garment, fitting.positions); }
  catch (error) { throw new StudioError(error.message, 409); }
  const model = unrealFittingBytes(fitting, tree);
  const template = { [unrealFittingScript]: 'AssembleFitting.py', 'README.md': 'README.md',
    ...Object.fromEntries(['FittingModel.h', 'GameBrainFittingStage.h', 'GameBrainFittingStage.cpp'].map(file => [modulePath + file, file])) };
  const files = Object.fromEntries(await Promise.all(Object.entries(template).map(async ([path, file]) =>
    [path, await readFile(new URL(file, source))])));
  const base = new URL('./environment/unreal/Source/', import.meta.url);
  const buildFiles = ['GameBrainEnvironment.Target.cs', 'GameBrainEnvironmentEditor.Target.cs', 'GameBrainEnvironment/GameBrainEnvironment.Build.cs'];
  for (const file of buildFiles) files['Source/' + file.replaceAll('GameBrainEnvironment', 'GameBrainFitting')] = Buffer.from(
    (await readFile(new URL(file, base), 'utf8')).replaceAll('GameBrainEnvironment', 'GameBrainFitting'));
  files[input + 'Garment.glb'] = garment;
  files[input + 'GarmentSurface.json'] = json(render.document);
  files[input + 'GarmentSurface.bin'] = render.appended;
  files[input + 'AxisProbe.glb'] = axisProbe();
  files[input + 'FittingReceipt.json'] = json(receipt);
  files[data + 'Fitting.bin'] = model;
  files[data + 'BodyMotion.bin'] = binary;
  files[unrealFittingProject] = json({ FileVersion: 3, EngineAssociation: version.slice(0, 3), Category: 'Game',
    Description: 'GameBrain live garment fitting', Modules: [{ Name: 'GameBrainFitting', Type: 'Runtime', LoadingPhase: 'Default' }],
    Plugins: ['PythonScriptPlugin', 'EditorScriptingUtilities', 'InterchangeEditor', 'ProceduralMeshComponent'].map(Name => ({ Name, Enabled: true })) });
  files['gamebrain-unreal.json'] = json({ project: unrealFittingProject, editorVersion: version, editorTarget: unrealFittingEditorTarget,
    testSuite: 'GameBrain.Fitting' });
  files[unrealFittingMarker] = json({ schema: 1, recipe: 'gamebrain-garment-fitting' });
  files['Config/DefaultEngine.ini'] = Buffer.from(`[/Script/EngineSettings.GameMapsSettings]
GameDefaultMap=/Game/GameBrain/LiveGarment
EditorStartupMap=/Engine/Maps/Entry
GlobalDefaultGameMode=/Script/GameBrainFitting.GameBrainFittingMode
`);
  files['Config/DefaultGame.ini'] = Buffer.from(`[/Script/UnrealEd.ProjectPackagingSettings]
+MapsToCook=(FilePath="/Game/GameBrain/LiveGarment")
+DirectoriesToAlwaysStageAsUFS=(Path="GameBrainData")
`);
  return { files, modelSha256: createHash('sha256').update(model).digest('hex') };
}
