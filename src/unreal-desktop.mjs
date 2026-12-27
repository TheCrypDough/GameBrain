import { createHash } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readUnrealProject, unrealSourceFolders } from './editor-tests.mjs';
export { unrealInvocation } from './unreal-command.mjs';
import { unrealAssemblyReceipt, unrealAssemblyScript, unrealEnvironmentMap, unrealEnvironmentMarker,
  unrealEnvironmentPreview, unrealEnvironmentProject, unrealEnvironmentStable } from './environment-unreal.mjs';
import { previousEditors } from './engine-releases.mjs';
import { storyRecipe } from './story-lab/engine/unreal-recipe.mjs';
import { unrealFittingEditorTarget, unrealFittingMap, unrealFittingMarker, unrealFittingProject, unrealFittingReceipt,
  unrealFittingScript } from './unreal-fitting-project.mjs';
import { inspectDesktopLauncher } from './godot-release.mjs';
import { regularFile } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

export const unrealBuildSpecialist = { id: 'gamebrain-unreal-build', name: 'Unreal desktop build worker', actions: ['build'] };
const assemblyRecipes = [
  { kind: 'environment', flag: 'environmentKit', project: unrealEnvironmentProject, marker: unrealEnvironmentMarker,
    script: unrealAssemblyScript, editor: 'GameBrainEnvironmentEditor', receipt: unrealAssemblyReceipt,
    mapFile: unrealEnvironmentMap, map: '/Game/GameBrain/PinnedEnvironment' },
  { kind: 'garment fitting', flag: 'garmentFitting', project: unrealFittingProject, marker: unrealFittingMarker,
    script: unrealFittingScript, editor: unrealFittingEditorTarget, receipt: unrealFittingReceipt,
    mapFile: unrealFittingMap, map: '/Game/GameBrain/LiveGarment' },
  storyRecipe
];

async function smallUnrealRecord(path) {
  const { handle, info } = await regularFile(path);
  try {
    if (info.size > 4096) throw new Error('Unexpected Unreal recipe record size.');
    return JSON.parse(await handle.readFile('utf8'));
  } finally {
    await handle.close();
  }
}

async function readRecipe(workspace, recipe) {
  const marker = await smallUnrealRecord(join(workspace, recipe.marker)).catch(() => null);
  const base = { schema: 1, recipe: 'gamebrain-' + recipe.kind.replaceAll(' ', '-') };
  const fitting = recipe.kind === 'environment' && marker?.fittingSha256;
  if (fitting) {
    const { fittingSha256, motionSha256 } = marker;
    if (![fittingSha256, motionSha256].every(hash => typeof hash === 'string' && /^[a-f0-9]{64}$/u.test(hash))) return null;
    Object.assign(base, { fittingSha256, motionSha256 });
  }
  return isDeepStrictEqual(marker, base) ? marker : null;
}

export function unrealBuildIdentity({ project, versionSha256, editorChannel }) {
  if (editorChannel !== undefined && !['stable', 'preview'].includes(editorChannel)) {
    throw new StudioError('Choose a supported Unreal channel.', 409);
  }
  return { project, versionSha256, ...(editorChannel && { editorChannel }) };
}

async function stagedAssembly(workspace, version, windows) {
  const present = await Promise.all(assemblyRecipes.map(recipe => lstat(join(workspace, recipe.marker)).then(() => recipe, error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  })));
  const selected = present.filter(Boolean);
  if (!selected.length) return { commands: [], flags: {} };
  if (selected.length > 1) throw new StudioError('Use one GameBrain desktop build recipe per Unreal workspace.', 409);
  const recipe = selected[0];
  const marker = await readRecipe(workspace, recipe);
  const compatible = recipe === storyRecipe
    ? version.version === unrealEnvironmentStable && version.editorChannel === 'stable'
    : [previousEditors.unreal, unrealEnvironmentStable, unrealEnvironmentPreview].includes(version.version);
  if (!marker || version.descriptor !== recipe.project || !compatible) {
    throw new StudioError(`Use the supported GameBrain Unreal ${recipe.kind} build recipe.`, 409);
  }
  for (const path of [recipe.script, `Source/${recipe.editor}.Target.cs`]) {
    const file = await regularFile(join(workspace, path)).catch(() => {
      throw new StudioError(`The GameBrain Unreal ${recipe.kind} sources are incomplete.`, 409);
    });
    await file.handle.close();
  }
  // Resolve the reviewed project path inside Unreal so spaces and ambient Python directories cannot change the selection.
  const loader = "__import__('runpy').run_path(str(__import__('pathlib').Path(__import__('unreal').Paths.project_dir())/"
    + `'${recipe.script}'),run_name='__main__')`;
  return { flags: { [recipe.flag]: true }, commands: [
    { tool: 'unreal-compile', args: [recipe.editor, windows ? 'Win64' : 'Linux', 'Development',
      '-Project={project}/' + version.descriptor, '-NoHotReloadFromIDE'] },
    { tool: 'unreal-editor', args: ['{project}/' + version.descriptor, '-unattended', '-nop4', '-NullRHI',
      '-nosound', '-NoSplash', '-stdout', '-FullStdOutLogOutput', '-run=pythonscript', '-script=' + loader] }
  ] };
}

async function checkUnrealAssembly(project, recipe) {
  const marker = await readRecipe(project, recipe);
  if (!marker) throw new Error(`The staged Unreal ${recipe.kind} build recipe is missing or invalid.`);
  const receipt = await smallUnrealRecord(join(project, recipe.receipt)).catch(() => null);
  const { fittingSha256, motionSha256 } = marker;
  const expected = { schema: 1, map: recipe.map, ...(fittingSha256 && { fittingSha256, motionSha256 }) };
  if (!isDeepStrictEqual(receipt, expected)) {
    throw new Error(`Unreal did not confirm that the pinned ${recipe.kind} map was saved or reopened.`);
  }
  const { handle, info } = await regularFile(join(project, recipe.mapFile)).catch(() => {
    throw new Error(`Unreal did not produce the pinned ${recipe.kind} map.`);
  });
  await handle.close();
  if (info.size === 0) throw new Error(`Unreal produced an empty pinned ${recipe.kind} map.`);
  if (!fittingSha256) return;
  const pinned = [['Fitting.bin', fittingSha256, 4, 'fitting model'], ['BodyMotion.bin', motionSha256, 6, 'body motion']];
  for (const [name, hash, mib, label] of pinned) {
    const { handle, info } = await regularFile(join(project, 'Content/GameBrainData', name));
    try {
      if (info.size <= 0 || info.size > mib * 1024 * 1024 || createHash('sha256').update(await handle.readFile()).digest('hex') !== hash) {
        throw new Error(`The assembled Unreal environment does not retain the pinned ${label}.`);
      }
    } finally { await handle.close(); }
  }
}

export async function checkUnrealDesktopAssembly(project, approved) {
  for (const recipe of assemblyRecipes) {
    if (approved[recipe.flag]) await checkUnrealAssembly(project, recipe);
  }
}

export function checkUnrealEnvironmentAssembly(project) {
  return checkUnrealAssembly(project, assemblyRecipes[0]);
}

export async function unrealDesktopPlan(workspace, platform, configuredEditor) {
  if (!isAbsolute(configuredEditor)) throw new StudioError('Set the Unreal editor to an absolute file path.', 409);
  const editor = await realpath(configuredEditor).catch(() => null);
  if (!editor || !(await lstat(editor)).isFile()) throw new StudioError('The configured Unreal editor is unavailable.', 409);
  const version = await readUnrealProject(workspace, editor).catch(error => {
    throw new StudioError(error.message, 409);
  });
  const inputs = ['gamebrain-unreal.json', version.descriptor];
  for (const name of unrealSourceFolders) {
    const folder = await lstat(join(workspace, name)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!folder) continue;
    if (!folder.isDirectory()) throw new StudioError('Use a regular project folder for Unreal ' + name + '.');
    inputs.push(name);
  }
  const windows = platform === 'windows';
  const executable = join(dirname(version.versionFile), 'BatchFiles', windows ? 'RunUAT.bat' : 'RunUAT.sh');
  const assemble = await stagedAssembly(workspace, version, windows);
  return {
    engine: 'Unreal', version: version.version, inputs, probe: null,
    unrealDesktop: { project: version.descriptor, versionFile: version.versionFile, versionSha256: version.versionSha256,
      ...(version.editorChannel && { editorChannel: version.editorChannel }),
      ...assemble.flags },
    executable,
    commands: { build: [...assemble.commands, { tool: 'unreal', args: ['BuildCookRun', '-project={project}/' + version.descriptor,
      '-platform=' + (windows ? 'Win64' : 'Linux'), '-clientconfig=Shipping', '-unattended', '-nop4', '-utf8output',
      '-build', '-cook', '-stage', '-pak', '-package', '-archive', '-archivedirectory={output}'] }] }
  };
}

async function linuxLaunchScript(output, path) {
  const { handle, info } = await regularFile(join(output, ...path.split('/')));
  try {
    if (info.size > 64 * 1024) throw new Error('The Unreal Linux launch script exceeds 64 KiB.');
    const line = await handle.readFile('utf8');
    if (!/^#![^\n]*(?:sh|bash)\s/u.test(line)) throw new Error('Unreal did not produce a Linux launch script.');
    return line;
  } finally {
    await handle.close();
  }
}

export async function checkUnrealDesktopPackage(output, platform, artifacts, descriptor) {
  const windows = platform === 'windows';
  const project = descriptor.slice(0, -'.uproject'.length);
  const launcherName = project + (windows ? '.exe' : '.sh');
  const possibleRoots = windows ? ['', 'Windows/', 'Win64/', 'WindowsNoEditor/'] : ['', 'Linux/', 'LinuxNoEditor/'];
  const root = possibleRoots.find(prefix => artifacts.some(file => file.path === prefix + launcherName &&
    file.bytes > 0 && (windows || file.executable)));
  if (root === undefined) throw new Error('Unreal did not produce the project’s packaged desktop launcher.');
  const launcher = root + launcherName;
  const cooked = artifacts.filter(file => file.path.startsWith(root + project + '/Content/Paks/') && file.bytes > 0);
  if (!cooked.some(file => file.path.endsWith('.pak') ||
    (file.path.endsWith('.utoc') && cooked.some(payload => payload.path === file.path.slice(0, -5) + '.ucas')))) {
    throw new Error('Unreal did not produce the project’s cooked content.');
  }
  let binary = launcher;
  if (!windows) {
    const script = await linuxLaunchScript(output, launcher);
    const names = new Set([project, project + '-Linux-Shipping', 'UnrealGame', 'UnrealGame-Linux-Shipping']);
    const candidates = artifacts.filter(file => file.executable && file.bytes > 0 &&
      [root + project + '/Binaries/Linux/', root + 'Engine/Binaries/Linux/'].some(prefix => file.path.startsWith(prefix)) &&
      names.has(file.path.split('/').at(-1)));
    binary = candidates.find(file => script.includes(file.path.slice(root.length)))?.path;
    if (!binary) throw new Error('The Unreal launcher does not reference a packaged Linux player.');
  }
  const architecture = await inspectDesktopLauncher(platform, join(output, ...binary.split('/'))).catch(() => null);
  if (architecture !== 'x64') throw new Error('Unreal did not produce an x86-64 player for the selected desktop platform.');
  if (windows) {
    const names = [project + '-Win64-Shipping.exe', project + '.exe', 'UnrealGame-Win64-Shipping.exe', 'UnrealGame.exe'];
    const paths = [root + project + '/Binaries/Win64/', root + 'Engine/Binaries/Win64/']
      .flatMap(folder => names.map(name => folder + name));
    binary = paths.find(path => artifacts.some(file => file.path === path && file.bytes > 0));
    if (binary && await inspectDesktopLauncher(platform, join(output, ...binary.split('/'))).catch(() => null) !== architecture) {
      throw new Error('The packaged Unreal player architecture differs from the Windows launcher.');
    }
  }
  return { path: launcher, architecture, ...(binary && { binary }) };
}
