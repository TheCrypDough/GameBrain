import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual, promisify } from 'node:util';
import { inspectIOSSimulatorLauncher } from './macos-launcher.mjs';
import { fingerprintFile } from './private-media.mjs';
import { describeWorkspace, nativeArtifactLimits, sourceFilesDigest, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

export const xcrunPath = '/usr/bin/xcrun';
export const iosSimulatorBundleId = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u;
const deviceType = /^com\.apple\.CoreSimulator\.SimDeviceType\.[A-Za-z0-9-]+$/u;
const runtimeType = /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-\d+(?:-\d+){0,2}$/u;
const simulatorId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const appName = /^[a-zA-Z0-9][a-zA-Z0-9_. -]{0,100}\.app$/u;
const executableName = /^[a-zA-Z0-9][a-zA-Z0-9_. -]{0,120}$/u;
const ignored = new Set(['.git', '.gamebrain', '.DS_Store', 'DerivedData', 'xcuserdata']);
const omit = name => ignored.has(name);
const runFile = promisify(execFile);
const settleMs = 2000;

async function run(file, args, { cwd, timeout = 30_000 } = {}) {
  const env = Object.fromEntries(['HOME', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'DEVELOPER_DIR']
    .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
  try {
    const result = await runFile(file, args, { cwd, timeout, env, maxBuffer: 4 * 1024 * 1024 });
    return result.stdout.trim();
  } catch (error) {
    const detail = String(error.stderr || error.stdout || error.message).trim().slice(-1800);
    const operation = args[0] === 'simctl' ? 'simctl ' + args[1] : args[0] ?? 'Command';
    throw new Error(`${operation} failed. ${detail}`, { cause: error });
  }
}

async function projectSettings(workspace) {
  const file = await regularFile(join(workspace, 'gamebrain-ios.json')).catch(() => null);
  if (!file) throw new StudioError('Add gamebrain-ios.json to the mapped Xcode checkout.', 409);
  let config;
  try {
    const buffer = Buffer.alloc(8193);
    const { bytesRead } = await file.handle.read(buffer, 0, buffer.length, 0);
    if (file.info.size > 8192 || bytesRead > 8192) throw new Error('Settings exceed 8 KiB.');
    config = JSON.parse(buffer.toString('utf8', 0, bytesRead).replace(/^\uFEFF/u, ''));
  } catch {
    throw new StudioError('Use a valid gamebrain-ios.json file of up to 8 KiB.', 409);
  } finally {
    await file.handle.close();
  }
  const container = required(config?.container, 'Xcode project or workspace', 300);
  const scheme = required(config?.scheme, 'Shared Xcode scheme', 120);
  const { app, bundleId, runtime, device } = config;
  if (!container.split('/').every(part => /^[A-Za-z0-9_][A-Za-z0-9_. -]*$/u.test(part)) ||
      !/\.(?:xcodeproj|xcworkspace)$/u.test(container) || !/^[a-zA-Z0-9][a-zA-Z0-9_. -]*$/u.test(scheme) ||
      typeof app !== 'string' || !appName.test(app) || typeof bundleId !== 'string' || bundleId.length > 255 || !iosSimulatorBundleId.test(bundleId) ||
      typeof runtime !== 'string' || !runtimeType.test(runtime) || typeof device !== 'string' || !deviceType.test(device)) {
    throw new StudioError('Choose a relative Xcode project or workspace, shared scheme, app bundle ID, installed iOS runtime and simulator device type.', 409);
  }
  const path = join(workspace, ...container.split('/'));
  if (await realpath(path).catch(() => null) !== path || !(await lstat(path)).isDirectory()) {
    throw new StudioError('The selected Xcode project or workspace must be inside the mapped checkout.', 409);
  }
  return { container, scheme, app, bundleId, runtime, device };
}

async function nativeToolchain(config) {
  const [details, sdk, executable, inventory] = await Promise.all([
    run(xcrunPath, ['xcodebuild', '-version']), run(xcrunPath, ['--sdk', 'iphonesimulator', '--show-sdk-version']),
    run(xcrunPath, ['--find', 'xcodebuild']), run(xcrunPath, ['simctl', 'list', '-j'])
  ]);
  const version = details.replace(/^Xcode (\S+)\r?\nBuild version (\w+)$/u, '$1 ($2)');
  const { devicetypes, runtimes } = JSON.parse(inventory);
  const runtime = runtimes?.find(item => item.identifier === config.runtime && item.isAvailable);
  const device = devicetypes?.find(item => item.identifier === config.device);
  if (!runtime?.version || !runtime.buildversion || !device?.name || !/^[\d.]+$/u.test(sdk) ||
      !isAbsolute(executable) || !/^\d+(?:\.\d+){1,2} \([A-Za-z0-9]+\)$/u.test(version)) {
    throw new Error('Select a complete Xcode installation and an available iOS Simulator runtime and device type.');
  }
  return { version, sdk, executable, architecture: process.arch,
    runtime: { id: runtime.identifier, version: runtime.version, build: runtime.buildversion },
    device: { id: device.identifier, name: device.name } };
}

function xcodeArgs(config, products, derivedData) {
  return ['xcodebuild', '-quiet', config.container.endsWith('.xcworkspace') ? '-workspace' : '-project', config.container,
    '-scheme', config.scheme, '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', derivedData, '-onlyUsePackageVersionsFromResolvedFile', 'CODE_SIGNING_ALLOWED=NO',
    `ARCHS=${config.architecture === 'x64' ? 'x86_64' : 'arm64'}`, `CONFIGURATION_BUILD_DIR=${products}`, 'build'];
}

export async function draftIOSSimulator(workspace, studioState) {
  if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
    throw new StudioError('Run the iOS Simulator pipeline on a Mac with Xcode.', 409);
  }
  const config = await projectSettings(workspace);
  let toolchain;
  try {
    toolchain = await nativeToolchain(config);
  } catch (error) {
    throw new StudioError(`iOS Simulator is unavailable. ${error.message.slice(0, 350)}`, 409);
  }
  const iosSimulator = { ...config, ...toolchain };
  const inputs = await describeWorkspace(workspace, studioState, omit, nativeArtifactLimits);
  const command = (...args) => ({ tool: 'xcrun', args });
  return { platform: 'ios', engine: 'Xcode', version: toolchain.version, inputs, inputPaths: ['.'],
    configSha256: createHash('sha256').update(JSON.stringify(iosSimulator)).digest('hex'),
    selectedTools: { xcrun: { path: xcrunPath } }, iosSimulator, commands: { build: [
      command(...xcodeArgs(iosSimulator, '{products}', '{derivedData}')),
      command('simctl', 'create', '{temporarySimulator}', config.device, config.runtime),
      command('simctl', 'bootstatus', '{simulator}', '-b'),
      command('simctl', 'install', '{simulator}', '{products}/' + config.app),
      command('simctl', 'launch', '{simulator}', config.bundleId)
    ] } };
}

async function exactExecutable(path) {
  const { handle, info } = await regularFile(path);
  try {
    return await fingerprintFile(handle, info);
  } finally {
    await handle.close();
  }
}

async function inspectApp(directory, config) {
  if (await realpath(directory).catch(() => null) !== directory || !(await lstat(directory)).isDirectory()) {
    throw new Error('Xcode did not build the reviewed simulator app bundle.');
  }
  const plist = join(directory, 'Info.plist');
  const { handle, info } = await regularFile(plist);
  await handle.close();
  if (info.size > 1024 * 1024) throw new Error('The app Info.plist is too large.');
  const manifest = JSON.parse(await run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plist]));
  const { CFBundleIdentifier: bundleId, CFBundleShortVersionString: version, CFBundleVersion: buildNumber,
    CFBundleSupportedPlatforms: platforms, CFBundleExecutable: executable } = manifest;
  if (bundleId !== config.bundleId || !executableName.test(executable ?? '') ||
      !['string', 'number'].includes(typeof version) || !/^[\d.]{1,40}$/u.test(version) ||
      !['string', 'number'].includes(typeof buildNumber) || !/^[\d.]{1,40}$/u.test(buildNumber) ||
      !isDeepStrictEqual(platforms, ['iPhoneSimulator'])) {
    throw new Error('The built app does not match the reviewed iOS Simulator bundle identity.');
  }
  const path = join(directory, executable);
  const file = await exactExecutable(path);
  const architecture = await inspectIOSSimulatorLauncher(path);
  if (architecture !== config.architecture && architecture !== 'universal') {
    throw new Error('The built iOS Simulator app does not include the worker architecture.');
  }
  return { bundleId, app: config.app, version: String(version), buildNumber: String(buildNumber),
    architecture, executable, executableSha256: file.sha256 };
}

async function checkSimulator(app, identity, config) {
  const id = await run(xcrunPath, ['simctl', 'create', 'GameBrain iOS ' + randomUUID(), config.device.id, config.runtime.id]);
  if (!simulatorId.test(id)) throw new Error('CoreSimulator did not return a temporary device ID.');
  try {
    await run(xcrunPath, ['simctl', 'bootstatus', id, '-b'], { timeout: 180_000 });
    await run(xcrunPath, ['simctl', 'install', id, app], { timeout: 120_000 });
    const directory = await realpath(await run(xcrunPath, ['simctl', 'get_app_container', id, identity.bundleId, 'app']));
    const executable = join(directory, identity.executable);
    if ((await exactExecutable(executable)).sha256 !== identity.executableSha256) {
      throw new Error('The installed Simulator executable differs from the reviewed build.');
    }
    const result = await run(xcrunPath, ['simctl', 'launch', id, identity.bundleId], { timeout: 90_000 });
    const [bundle, pid] = result.split(': ');
    if (bundle !== identity.bundleId || !/^[1-9]\d{0,9}$/u.test(pid ?? '')) {
      throw new Error('CoreSimulator did not confirm launch of the reviewed app.');
    }
    await delay(settleMs);
    const command = await run('/bin/ps', ['-ww', '-p', pid, '-o', 'comm=']).catch(() => '');
    if (await realpath(command).catch(() => null) !== executable) {
      throw new Error('The reviewed iOS app process did not stay alive in the Simulator.');
    }
  } finally {
    await run(xcrunPath, ['simctl', 'shutdown', id]).catch(() => {});
    await run(xcrunPath, ['simctl', 'delete', id]);
  }
  return { passed: true, settleMs };
}

export function checkIOSSimulatorReceipt(evidence, config) {
  const receipt = evidence.iosSimulator;
  if (!receipt || receipt.bundleId !== config.bundleId || receipt.app !== config.app || receipt.sdk !== config.sdk ||
      !isDeepStrictEqual(receipt.device, config.device) || !isDeepStrictEqual(receipt.runtime, config.runtime) ||
      !executableName.test(receipt.executable ?? '') || !(receipt.architecture === config.architecture || receipt.architecture === 'universal') ||
      !/^[\d.]{1,40}$/u.test(receipt.version ?? '') || !/^[\d.]{1,40}$/u.test(receipt.buildNumber ?? '') ||
      receipt.startup?.passed !== true || receipt.startup.settleMs !== settleMs ||
      !evidence.artifacts.some(file => file?.path === receipt.app + '/Info.plist' && file.bytes && file.symbolicLink === undefined) ||
      !evidence.artifacts.some(file => file?.path === receipt.app + '/' + receipt.executable && file.executable === true &&
        file.bytes && file.sha256 === receipt.executableSha256 && file.symbolicLink === undefined) ||
      evidence.artifacts.some(file => typeof file?.path !== 'string' || !file.path.startsWith(receipt.app + '/'))) {
    throw new StudioError('The iOS Simulator package differs from the reviewed build and startup plan.', 409);
  }
}

export async function verifyIOSSimulatorPackage(directory, receipt) {
  const executable = join(directory, receipt.app, receipt.executable);
  if (await inspectIOSSimulatorLauncher(executable) !== receipt.architecture) {
    throw new StudioError('The transferred iOS Simulator executable architecture differs from the startup evidence.', 409);
  }
}

export async function buildIOSSimulator(workspace, studioState, plan, outputDirectory) {
  const current = await draftIOSSimulator(workspace, studioState);
  if (!isDeepStrictEqual(current, plan)) throw new Error('The Xcode source, SDK, simulator or project settings changed after review.');
  const scratchRoot = join(studioState, 'ios-simulator-work');
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'xcode-'));
  try {
    const project = join(scratch, 'source');
    const files = await stageWorkspace(workspace, project, studioState, omit, nativeArtifactLimits);
    if (sourceFilesDigest(files) !== plan.inputs.sha256) throw new Error('The staged Xcode source changed after review.');
    const products = join(scratch, 'products');
    const config = plan.iosSimulator;
    await run(xcrunPath, xcodeArgs(config, products, join(scratch, 'DerivedData')), { cwd: project, timeout: 15 * 60_000 });
    const app = join(products, config.app);
    const identity = await inspectApp(app, config);
    const startup = await checkSimulator(app, identity, config);
    await mkdir(outputDirectory, { mode: 0o700 });
    await rename(app, join(outputDirectory, config.app));
    return { ...identity, sdk: config.sdk, runtime: config.runtime, device: config.device, startup };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
