import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { readUnrealProject, unrealSourceFolders } from './editor-tests.mjs';
export { unrealInvocation } from './unreal-command.mjs';
import { inspectDesktopLauncher } from './godot-release.mjs';
import { regularFile } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

export const unrealBuildSpecialist = { id: 'gamebrain-unreal-build', name: 'Unreal desktop build worker', actions: ['build'] };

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
  return {
    engine: 'Unreal', version: version.version, inputs, probe: null,
    unrealDesktop: { project: version.descriptor, versionFile: version.versionFile, versionSha256: version.versionSha256 },
    executable,
    commands: { build: [{ tool: 'unreal', args: ['BuildCookRun', '-project={project}/' + version.descriptor,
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
