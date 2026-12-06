import { execFile } from 'node:child_process';
import { lstat, mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inspectMacOSLauncher } from './macos-launcher.mjs';
import { godotHeadlessArguments, runGodotSmoke } from './godot-smoke.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from './release-artifacts.mjs';
import { regularFile } from './studio-files.mjs';

const runFile = promisify(execFile);
const maxLogBytes = 4 * 1024 * 1024;
const godotError = /^(?:SCRIPT ERROR|ERROR):/mu;
const frames = 30;
export const godotMacAppBundle = 'Game.app';
const windowsArchitectures = new Map([[0x014c, 'x86'], [0x8664, 'x64'], [0xaa64, 'arm64']]);
const linuxArchitectures = new Map([
  [0x03, [1, 'x86']], [0x3e, [2, 'x64']], [0x28, [1, 'arm32']], [0xb7, [2, 'arm64']],
  [0x15, [2, 'ppc64']], [0xf3, [2, 'rv64']], [0x102, [2, 'loongarch64']]
]);
const targets = new Map([
  ['windows', { host: 'win32', label: 'Windows', launcher: 'game.exe', preset: 'Windows Desktop', architecture: windowsArchitecture }],
  ['linux', { host: 'linux', label: 'Linux', launcher: 'game', preset: 'Linux Desktop', architecture: linuxArchitecture }],
  ['macos', { host: 'darwin', label: 'macOS', preset: 'macOS', architecture: inspectMacOSLauncher }]
]);

async function windowsArchitecture(executable) {
  const binary = await open(executable, 'r');
  try {
    const header = Buffer.alloc(64);
    const dos = await binary.read(header, 0, header.length, 0);
    if (dos.bytesRead !== header.length || header.toString('latin1', 0, 2) !== 'MZ') {
      throw new Error('Godot did not export a Windows PE executable.');
    }
    const pointer = header.readUInt32LE(0x3c);
    const pe = await binary.read(header, 0, 6, pointer);
    if (pointer < 64 || pe.bytesRead !== 6 || header.toString('latin1', 0, 4) !== 'PE\0\0') {
      throw new Error('The Windows executable has an invalid PE header.');
    }
    const architecture = windowsArchitectures.get(header.readUInt16LE(4));
    if (!architecture) throw new Error('The Windows executable has an unsupported architecture.');
    return architecture;
  } finally {
    await binary.close();
  }
}

async function linuxArchitecture(executable) {
  const binary = await open(executable, 'r');
  try {
    // The ELF identification bytes specify the byte order and header class.
    const header = Buffer.alloc(20);
    const { bytesRead } = await binary.read(header);
    const elfClass = header[4];
    const byteOrder = header[5];
    if (bytesRead !== header.length || header.readUInt32BE(0) !== 0x7f454c46 || ![1, 2].includes(byteOrder)) {
      throw new Error('Godot did not export a Linux ELF executable.');
    }
    const machine = byteOrder === 1 ? header.readUInt16LE(18) : header.readUInt16BE(18);
    const identified = linuxArchitectures.get(machine);
    if (!identified || elfClass !== identified[0]) throw new Error('The Linux executable has an unsupported ELF architecture.');
    return identified[1];
  } finally {
    await binary.close();
  }
}

export function inspectDesktopLauncher(platform, executable) {
  if (platform === 'macos') return inspectMacOSLauncher(executable);
  return targets.get(platform).architecture(executable);
}

export const godotDesktopBootArguments = (log, xrOff) => [...godotHeadlessArguments(xrOff), '--quit-after', String(frames), '--log-file', log];
export const godotDesktopHasError = text => godotError.test(text);

async function checkPackagedBoot(binary, output, marker, headlessXrOff, env) {
  const scratch = await mkdtemp(join(tmpdir(), 'gamebrain-godot-boot-'));
  try {
    const log = join(scratch, 'boot.log');
    const started = await runFile(binary, godotDesktopBootArguments(log, headlessXrOff), {
      cwd: output, windowsHide: true, timeout: 30_000, maxBuffer: maxLogBytes, env
    }).catch(error => {
      if (!Number.isInteger(error.code) || error.killed) throw error;
      return error;
    });
    const exitedWithError = Number.isInteger(started.code);
    const info = await lstat(log).catch(error => {
      if (exitedWithError && error.code === 'ENOENT') return null;
      throw error;
    });
    if (info && (!info.isFile() || info.size > maxLogBytes)) throw new Error('Godot did not produce a usable packaged startup log.');
    const text = info ? await readFile(log, 'utf8') : [started.stderr, started.stdout].filter(Boolean).join('\n');
    return { text, ready: text.split(/\r?\n/u).includes(marker),
      errors: exitedWithError || [started.stderr, started.stdout, text].some(godotDesktopHasError) };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function prepareGodotExport({ directory, entry, outputDirectory, readyMarker, preset }) {
  if (!directory || !entry || !outputDirectory || !readyMarker?.trim() || /[\r\n]/u.test(readyMarker) || !preset.trim()) {
    throw new Error('Provide a Godot project, smoke script, new output directory and single-line startup marker.');
  }
  const project = await realpath(directory);
  const outputPath = resolve(outputDirectory);
  const output = join(await realpath(dirname(outputPath)), basename(outputPath));
  const fromProject = relative(project, output);
  if (fromProject === '' || (!isAbsolute(fromProject) && fromProject !== '..' && !fromProject.startsWith(`..${sep}`))) {
    throw new Error('Choose a new output directory outside the Godot project.');
  }
  await mkdir(output);
  return { project, output };
}

export async function buildGodotDesktopRelease(platform, { directory, entry, outputDirectory, readyMarker,
  preset, inspectBoot, headlessXrOff, macOS, env, executable = process.env.GAMEBRAIN_GODOT ?? 'godot' }) {
  const target = targets.get(platform);
  if (!target) throw new Error('Choose a Windows, Linux or macOS desktop export.');
  if (process.platform !== target.host) throw new Error(`Run this export and packaged boot check on ${target.label}.`);
  if (platform === 'macos' && !macOS) throw new Error('Review the Godot macOS build on the mapped worker first.');
  preset ??= target.preset;
  const { project, output } = await prepareGodotExport({ directory, entry, outputDirectory, readyMarker, preset });
  const smoke = await runGodotSmoke({ directory: project, entry, headlessXrOff, executable, env });
  const launcher = macOS?.launcher ?? target.launcher;
  const binary = join(output, launcher);
  const product = macOS ? join(output, macOS.appBundle) : binary;
  const exported = await runFile(executable, [...godotHeadlessArguments(headlessXrOff), '--path', project, '--export-release', preset, product], {
    windowsHide: true, timeout: 5 * 60_000, maxBuffer: maxLogBytes, env
  });
  if (godotError.test(exported.stderr) || godotError.test(exported.stdout)) {
    throw new Error(exported.stderr.trim() || 'Godot reported an export error.');
  }
  if (!(await lstat(binary)).isFile()) throw new Error(`Godot did not export a regular ${target.label} executable.`);
  const architecture = await target.architecture(binary);
  if (macOS) {
    await verifyMacExport(product, macOS, architecture, env);
  }
  const boot = await checkPackagedBoot(binary, output, readyMarker, headlessXrOff, env);
  inspectBoot?.(boot);
  if (!boot.ready || boot.errors) throw new Error('The packaged build reported a startup error or did not log the expected scene marker.');
  const manifest = {
    engine: smoke.engine, version: smoke.version, platform, architecture, preset,
    smoke: { resource: smoke.resource, passed: true },
    boot: { headless: true, frameLimit: frames, marker: readyMarker, passed: true, ...(headlessXrOff && { xrMode: 'off' }) },
    executable: launcher, artifacts: await exportedFiles(output, { allowLinks: Boolean(macOS) }),
    ...(macOS && { macOS: { appBundle: macOS.appBundle, bundleId: macOS.bundleId, templateSha256: macOS.template.sha256, signing: 'ad-hoc' } })
  };
  await writeFile(join(output, releaseManifestName), releaseManifestText(manifest), { flag: 'wx' });
  return manifest;
}

async function verifyMacExport(app, config, architecture, env) {
  const plist = join(app, 'Contents', 'Info.plist');
  const { handle, info } = await regularFile(plist);
  await handle.close();
  if (!info.size || info.size > 1024 * 1024) throw new Error('The Godot macOS app has an invalid Info.plist.');
  const { stdout } = await runFile('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plist], { timeout: 30_000, env });
  const { CFBundleIdentifier, CFBundleExecutable } = JSON.parse(stdout);
  if (CFBundleIdentifier !== config.bundleId || CFBundleExecutable !== basename(config.launcher) || architecture !== config.architecture) {
    throw new Error('The exported macOS app differs from the reviewed bundle, launcher or architecture.');
  }
  await runFile('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], { timeout: 30_000, env });
  const { stderr } = await runFile('/usr/bin/codesign', ['--display', '--verbose=2', app], { timeout: 30_000, env });
  if (!/^Signature=adhoc$/mu.test(stderr)) throw new Error('The Godot macOS app must use the reviewed ad hoc signature.');
}

export async function runGodotReleaseCli(platform, args) {
  const [directory, entry, outputDirectory, readyMarker, preset] = args;
  try {
    if (!directory || !entry || !outputDirectory || !readyMarker) {
      throw new Error(`Usage: npm run build:godot-${platform} -- <project> <smoke.gd> <new-output-directory> <startup-marker> [preset]`);
    }
    const manifest = await buildGodotDesktopRelease(platform, { directory, entry, outputDirectory, readyMarker, preset });
    console.log(JSON.stringify(manifest, null, 2));
  } catch (error) {
    console.error(String(error.stderr?.trim() || error.message));
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [platform, ...args] = process.argv.slice(2);
  await runGodotReleaseCli(platform, args);
}
