import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { readUnrealProject } from './editor-tests.mjs';
import { inspectDesktopLauncher } from './godot-release.mjs';
import { regularFile } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

export const unrealBuildSpecialist = { id: 'gamebrain-unreal-build', name: 'Unreal desktop build worker', actions: ['build'] };
const projectFolders = ['Build', 'Config', 'Content', 'Platforms', 'Plugins', 'Shaders', 'Source'];

export async function unrealDesktopPlan(workspace, platform, configuredEditor) {
  if (!isAbsolute(configuredEditor)) throw new StudioError('Set the Unreal editor to an absolute file path.', 409);
  const editor = await realpath(configuredEditor).catch(() => null);
  if (!editor || !(await lstat(editor)).isFile()) throw new StudioError('The configured Unreal editor is unavailable.', 409);
  const version = await readUnrealProject(workspace, editor).catch(error => {
    throw new StudioError(error.message, 409);
  });
  const inputs = ['gamebrain-unreal.json', version.descriptor];
  for (const name of projectFolders) {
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

export function unrealInvocation(platform, executable, args, env) {
  if (platform === 'linux') return { file: executable, args };
  const systemRoot = env.SystemRoot ?? env.WINDIR;
  if (!systemRoot || !isAbsolute(systemRoot)) throw new StudioError('Windows could not locate its command interpreter.', 409);
  if ([executable, ...args].some(value => /[%!^&|<>"\x00-\x1f]/u.test(value))) {
    throw new StudioError('Use Unreal installation, Studio state, and project names without Windows command characters.', 409);
  }
  // cmd removes the outer quote pair. The inner quotes protect each argument passed through RunUAT.bat.
  const command = '"' + [executable, ...args].map(value => '"' + value + '"').join(' ') + '"';
  return { file: join(systemRoot, 'System32', 'cmd.exe'), args: ['/d', '/v:off', '/s', '/c', command],
    windowsVerbatimArguments: true };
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
  return { path: launcher, architecture, ...(!windows && { binary }) };
}
