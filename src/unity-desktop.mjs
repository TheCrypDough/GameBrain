import { realpath, rm } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { inspectDesktopLauncher } from './godot-release.mjs';
import { readChunks, regularFile } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

export const unityBuildSpecialist = { id: 'gamebrain-unity-build', name: 'Unity desktop build worker', actions: ['build'] };
export const unityDesktopTargets = {
  linux: { flag: '-buildLinux64Player', target: 'linux64', launcher: 'Game.x86_64', library: 'UnityPlayer.so' },
  windows: { flag: '-buildWindows64Player', target: 'win64', launcher: 'Game.exe', library: 'UnityPlayer.dll' }
};
export const unityVersion = /\b[0-9]{4}\.[0-9]+\.[0-9]+[abfp][0-9]+[a-z0-9]*\b/u;
export const unityVersionFile = 'ProjectSettings/ProjectVersion.txt';
export const unitySourceFolders = ['Assets', 'Packages', 'ProjectSettings'];
const desktopRecipes = [
  { kind: 'scene', file: 'GameBrainSceneBuild.json', recipe: 'gamebrain-scene', method: 'GameBrain.Story.Editor.StoryProject.BuildDesktop' },
  { kind: 'environment', file: 'GameBrainEnvironmentBuild.json', recipe: 'gamebrain-environment', method: 'GameBrain.EnvironmentKit.Editor.EnvironmentProject.BuildDesktop' },
  { kind: 'fitting', file: 'GameBrainFittingBuild.json', recipe: 'gamebrain-garment-fitting', method: 'GameBrain.FittingKit.Editor.FittingProject.BuildDesktop' }
];

async function readUnityFile(workspace, name, limit, optional = false) {
  const path = join(workspace, name);
  const source = await realpath(path).catch(error => {
    if (optional && error.code === 'ENOENT') return null;
    throw new StudioError('Missing or unreadable ' + name + '.');
  });
  if (source === null) return null;
  if (source !== path) throw new StudioError('Use a regular file in the approved workspace for ' + name + '.');
  const { handle, info } = await regularFile(path);
  try {
    if (info.size > limit) throw new StudioError(name + ' exceeds its size limit.');
    const chunks = [];
    for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/u, '');
  } finally {
    await handle.close();
  }
}

export async function readUnityProjectVersion(workspace) {
  const text = await readUnityFile(workspace, unityVersionFile, 4096);
  const version = /^m_EditorVersion:[ \t]*(\S+)[ \t]*\r?$/mu.exec(text)?.[1];
  if (!version || unityVersion.exec(version)?.[0] !== version) {
    throw new StudioError('Choose a Unity project with a supported editor version in ProjectVersion.txt.');
  }
  return version;
}

async function checkPackagePaths(workspace, name, optional) {
  const text = await readUnityFile(workspace, name, 2 * 1024 * 1024, optional);
  if (text === null) return;
  let dependencies;
  try {
    dependencies = JSON.parse(text).dependencies;
    if (!dependencies || typeof dependencies !== 'object' || Array.isArray(dependencies)) throw new Error();
  } catch {
    throw new StudioError('Use a valid Unity package dependencies object in ' + name + '.');
  }
  for (const dependency of Object.values(dependencies)) {
    const version = typeof dependency === 'string' ? dependency : dependency?.version;
    if (typeof version !== 'string' || !version.startsWith('file:')) continue;
    const local = version.slice(5).replaceAll('\\', '/');
    const relative = posix.normalize('Packages/' + local);
    if (!local || /[:%]/u.test(local) || local.startsWith('/') || !unitySourceFolders.some(root => relative.startsWith(root + '/'))) {
      throw new StudioError('Place local Unity packages under Assets, Packages or ProjectSettings before drafting a build.');
    }
  }
}

export async function validateUnityPackages(workspace, required = true) {
  await checkPackagePaths(workspace, 'Packages/manifest.json', !required);
  await checkPackagePaths(workspace, 'Packages/packages-lock.json', true);
}

export async function unityDesktopPlan(workspace, platform) {
  const { flag, target, launcher } = unityDesktopTargets[platform];
  const version = await readUnityProjectVersion(workspace);
  await validateUnityPackages(workspace);
  const markers = await Promise.all(desktopRecipes.map(async entry => ({ ...entry,
    marker: await readUnityFile(workspace, 'ProjectSettings/' + entry.file, 4096, true) })));
  const selected = markers.filter(item => item.marker !== null);
  if (selected.length > 1) throw new StudioError('Use one GameBrain desktop build recipe per Unity workspace.');
  let build = [flag, '{output}/' + launcher];
  if (selected.length) {
    const { marker, recipe: expected, method, kind } = selected[0];
    let recipe;
    try { recipe = JSON.parse(marker); } catch { throw new StudioError(`Use a valid GameBrain ${kind} build marker.`); }
    if (recipe?.schema !== 1 || recipe.recipe !== expected || Object.keys(recipe).length !== 2) {
      throw new StudioError(`Use a supported GameBrain ${kind} build recipe.`);
    }
    build = ['-executeMethod', method, '-gamebrainOutput', '{output}/' + launcher];
  }
  return {
    unityDesktop: true, engine: 'Unity', version, inputs: unitySourceFolders,
    probe: { tool: 'unity', args: ['-version'], line: version },
    commands: { build: [{ tool: 'unity', args: ['-batchmode', '-nographics', '-quit',
      '-projectPath', '{project}', '-buildTarget', target, '-standaloneBuildSubtarget', 'Player',
      ...build, '-logFile', '{unityLog}'] }] }
  };
}

export async function removeUnityDebugBackups(output) {
  for (const directory of ['Game_BackUpThisFolder_ButDontShipItWithYourGame', 'Game_BurstDebugInformation_DoNotShip']) {
    await rm(join(output, directory), { recursive: true, force: true });
  }
}

export async function checkUnityDesktopPackage(output, platform, artifacts) {
  const { launcher, library } = unityDesktopTargets[platform];
  const player = artifacts.find(file => file.path === launcher && file.bytes > 0);
  if (!player || (platform === 'linux' && !player.executable)
    || !artifacts.some(file => file.path === library && file.bytes > 0)
    || !artifacts.some(file => file.path.startsWith('Game_Data/') && file.bytes > 0)) {
    throw new Error('Unity did not produce a desktop launcher, engine library and game data.');
  }
  for (const file of [launcher, library]) {
    if (await inspectDesktopLauncher(platform, join(output, file)).catch(() => null) !== 'x64') {
      throw new Error('Unity did not produce x86-64 binaries for the approved desktop target.');
    }
  }
}
