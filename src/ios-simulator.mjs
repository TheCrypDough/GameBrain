import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readdir, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual, promisify } from 'node:util';
import { inspectIOSDeviceLauncher, inspectIOSSimulatorLauncher } from './macos-launcher.mjs';
import { fingerprintFile } from './private-media.mjs';
import { describeWorkspace, nativeArtifactLimits, sourceFilesDigest, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

export const xcrunPath = '/usr/bin/xcrun';
export const iosBundleId = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u;
const deviceType = /^com\.apple\.CoreSimulator\.SimDeviceType\.[A-Za-z0-9-]+$/u;
const runtimeType = /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-\d+(?:-\d+){0,2}$/u;
const simulatorId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const appName = /^[a-zA-Z0-9][a-zA-Z0-9_. -]{0,100}\.app$/u;
const executableName = /^[a-zA-Z0-9][a-zA-Z0-9_. -]{0,120}$/u;
const ignored = new Set(['.git', '.gamebrain', '.DS_Store', 'DerivedData', 'xcuserdata']);
const omit = name => ignored.has(name);
const runFile = promisify(execFile);
const settleMs = 2000;
const iosVersion = /^\d+(?:\.\d+){0,2}$/u;
const archiveConfiguration = 'Release';
const archiveName = config => config.app.slice(0, -4) + '.xcarchive';
const archivedApp = config => `Products/Applications/${config.app}`;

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

async function projectSettings(workspace, simulator) {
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
      typeof app !== 'string' || !appName.test(app) || typeof bundleId !== 'string' || bundleId.length > 255 || !iosBundleId.test(bundleId)) {
    throw new StudioError('Choose a relative Xcode project or workspace, shared scheme, app name and bundle ID.', 409);
  }
  if (simulator && (typeof runtime !== 'string' || !runtimeType.test(runtime) || typeof device !== 'string' || !deviceType.test(device))) {
    throw new StudioError('Choose an installed iOS Simulator runtime and device type.', 409);
  }
  const path = join(workspace, ...container.split('/'));
  if (await realpath(path).catch(() => null) !== path || !(await lstat(path)).isDirectory()) {
    throw new StudioError('The selected Xcode project or workspace must be inside the mapped checkout.', 409);
  }
  return { container, scheme, app, bundleId, ...(simulator && { runtime, device }) };
}

async function nativeToolchain(config, simulator) {
  const [details, sdk, executable] = await Promise.all([
    run(xcrunPath, ['xcodebuild', '-version']), run(xcrunPath, ['--sdk', simulator ? 'iphonesimulator' : 'iphoneos', '--show-sdk-version']),
    run(xcrunPath, ['--find', 'xcodebuild'])
  ]);
  const version = details.replace(/^Xcode (\S+)\r?\nBuild version (\w+)$/u, '$1 ($2)');
  if (!iosVersion.test(sdk) || !isAbsolute(executable) || !/^\d+(?:\.\d+){1,2} \([A-Za-z0-9]+\)$/u.test(version)) {
    throw new Error('Select a complete Xcode installation with the requested iOS SDK.');
  }
  if (!simulator) return { version, sdk, executable, architecture: 'arm64', configuration: archiveConfiguration };
  const { devicetypes, runtimes } = JSON.parse(await run(xcrunPath, ['simctl', 'list', '-j']));
  const runtime = runtimes?.find(item => item.identifier === config.runtime && item.isAvailable);
  const device = devicetypes?.find(item => item.identifier === config.device);
  if (!runtime?.version || !runtime.buildversion || !device?.name) {
    throw new Error('Select a complete Xcode installation and an available iOS Simulator runtime and device type.');
  }
  return { version, sdk, executable, architecture: process.arch,
    runtime: { id: runtime.identifier, version: runtime.version, build: runtime.buildversion },
    device: { id: device.identifier, name: device.name } };
}

function xcodeArgs(config, products, derivedData, simulator) {
  const arch = config.architecture === 'x64' ? 'x86_64' : 'arm64';
  return ['xcodebuild', '-quiet', config.container.endsWith('.xcworkspace') ? '-workspace' : '-project', config.container,
    '-scheme', config.scheme, '-configuration', simulator ? 'Debug' : archiveConfiguration,
    '-sdk', simulator ? 'iphonesimulator' : 'iphoneos', '-destination', simulator ? 'generic/platform=iOS Simulator' : 'generic/platform=iOS',
    '-derivedDataPath', derivedData, '-onlyUsePackageVersionsFromResolvedFile', 'CODE_SIGNING_ALLOWED=NO', `ARCHS=${arch}`,
    ...(simulator ? [`CONFIGURATION_BUILD_DIR=${products}`, 'build'] : ['-archivePath', products, 'archive'])];
}

export async function draftIOSBuild(workspace, studioState, simulator) {
  const target = simulator ? 'iOS Simulator' : 'iOS device archive';
  if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
    throw new StudioError(`Run the ${target} pipeline on a Mac with Xcode.`, 409);
  }
  const config = await projectSettings(workspace, simulator);
  let toolchain;
  try {
    toolchain = await nativeToolchain(config, simulator);
  } catch (error) {
    throw new StudioError(`${target} is unavailable. ${error.message.slice(0, 350)}`, 409);
  }
  const reviewed = { ...config, ...toolchain };
  const inputs = await describeWorkspace(workspace, studioState, omit, nativeArtifactLimits);
  const command = (...args) => ({ tool: 'xcrun', args });
  return { platform: 'ios', engine: 'Xcode', version: toolchain.version, inputs, inputPaths: ['.'],
    configSha256: createHash('sha256').update(JSON.stringify(reviewed)).digest('hex'),
    selectedTools: { xcrun: { path: xcrunPath } }, [simulator ? 'iosSimulator' : 'iosArchive']: reviewed, commands: { build: [
      command(...xcodeArgs(reviewed, simulator ? '{products}' : '{products}/' + archiveName(config), '{derivedData}', simulator)),
      ...(simulator ? [command('simctl', 'create', '{temporarySimulator}', config.device, config.runtime),
      command('simctl', 'bootstatus', '{simulator}', '-b'),
      command('simctl', 'install', '{simulator}', '{products}/' + config.app),
      command('simctl', 'launch', '{simulator}', config.bundleId)] : [])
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

async function readPlist(plist, key) {
  const { handle, info } = await regularFile(plist);
  await handle.close();
  if (info.size > 1024 * 1024) throw new Error('The Xcode Info.plist is too large.');
  return JSON.parse(await run('/usr/bin/plutil', [...(key ? ['-extract', key, 'json'] : ['-convert', 'json']), '-o', '-', plist]));
}

async function inspectApp(directory, config, simulator) {
  if (await realpath(directory).catch(() => null) !== directory || !(await lstat(directory)).isDirectory()) {
    throw new Error('Xcode did not build the reviewed app bundle.');
  }
  const manifest = await readPlist(join(directory, 'Info.plist'));
  const { CFBundleIdentifier: bundleId, CFBundleShortVersionString: version, CFBundleVersion: buildNumber,
    CFBundleSupportedPlatforms: platforms, CFBundleExecutable: executable } = manifest;
  if (bundleId !== config.bundleId || !executableName.test(executable ?? '') ||
      !['string', 'number'].includes(typeof version) || !/^[\d.]{1,40}$/u.test(version) ||
      !['string', 'number'].includes(typeof buildNumber) || !/^[\d.]{1,40}$/u.test(buildNumber) ||
      !isDeepStrictEqual(platforms, [simulator ? 'iPhoneSimulator' : 'iPhoneOS'])) {
    throw new Error(`The built app does not match the reviewed ${simulator ? 'iOS Simulator' : 'iOS device'} bundle identity.`);
  }
  const path = join(directory, executable);
  const file = await exactExecutable(path);
  const architecture = await (simulator ? inspectIOSSimulatorLauncher(path) : inspectIOSDeviceLauncher(path));
  if (architecture !== config.architecture && !(simulator && architecture === 'universal')) {
    throw new Error('The built iOS app does not include the reviewed architecture.');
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
    const result = await run(xcrunPath, ['simctl', 'launch', id, identity.bundleId], { timeout: 90_000 });
    const [bundle, pid] = result.split(': ');
    if (bundle !== identity.bundleId || !/^[1-9]\d{0,9}$/u.test(pid ?? '')) {
      throw new Error('CoreSimulator did not confirm launch of the reviewed app.');
    }
    await delay(settleMs);
    const command = await run('/bin/ps', ['-ww', '-p', pid, '-o', 'comm=']).catch(() => '');
    const executable = isAbsolute(command) && await realpath(command).catch(() => null);
    if (!executable || basename(executable) !== identity.executable || basename(dirname(executable)) !== identity.app) {
      throw new Error('The reviewed iOS app process did not stay alive in the Simulator.');
    }
    if ((await exactExecutable(executable)).sha256 !== identity.executableSha256) {
      throw new Error('The launched Simulator executable differs from the reviewed build.');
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

export function isIOSArchivePlan(config) {
  return config.architecture === 'arm64' && config.configuration === archiveConfiguration &&
    appName.test(config.app ?? '') && iosVersion.test(config.sdk ?? '');
}

export function checkIOSArchiveReceipt(evidence, config) {
  const receipt = evidence.iosArchive;
  const archive = archiveName(config);
  const app = `${archive}/${archivedApp(config)}`;
  const hasFile = path => evidence.artifacts.some(file => file?.path === path && file.bytes > 0 && file.symbolicLink === undefined);
  if (!receipt || receipt.archive !== archive || receipt.signing !== 'disabled' ||
      ['bundleId', 'app', 'sdk', 'configuration', 'architecture'].some(key => receipt[key] !== config[key]) ||
      !executableName.test(receipt.executable ?? '') || !iosVersion.test(receipt.version ?? '') || !iosVersion.test(receipt.buildNumber ?? '') ||
      !hasFile(`${archive}/Info.plist`) || !hasFile(`${app}/Info.plist`) ||
      !evidence.artifacts.some(file => file?.path === `${app}/${receipt.executable}` && file.bytes > 0 &&
        file.executable === true && file.symbolicLink === undefined && file.sha256 === receipt.executableSha256) ||
      evidence.artifacts.some(file => !file.path.startsWith(archive + '/') || file.path === `${app}/embedded.mobileprovision` ||
        file.path.startsWith(`${app}/_CodeSignature/`))) {
    throw new StudioError('The iOS device archive differs from the reviewed Xcode build.', 409);
  }
}

export async function verifyIOSArchivePackage(directory, receipt) {
  const executable = join(directory, receipt.archive, archivedApp(receipt), receipt.executable);
  if (await inspectIOSDeviceLauncher(executable) !== receipt.architecture) {
    throw new StudioError('The transferred iOS device executable differs from the archive evidence.', 409);
  }
}

async function inspectArchive(directory, config) {
  const appPath = archivedApp(config);
  const app = join(directory, appPath);
  const identity = await inspectApp(app, config, false);
  const properties = await readPlist(join(directory, 'Info.plist'), 'ApplicationProperties');
  const applications = await readdir(dirname(app));
  if (!isDeepStrictEqual(applications.filter(name => name.endsWith('.app')), [config.app]) ||
      properties.ApplicationPath !== `Applications/${config.app}` || properties.CFBundleIdentifier !== identity.bundleId ||
      String(properties.CFBundleShortVersionString) !== identity.version || String(properties.CFBundleVersion) !== identity.buildNumber ||
      (await readdir(app)).some(name => name === '_CodeSignature' || name === 'embedded.mobileprovision')) {
    throw new Error('Xcode must produce a single app archive with the reviewed identity and distribution signing disabled.');
  }
  return { ...identity, archive: archiveName(config), configuration: config.configuration, sdk: config.sdk, signing: 'disabled' };
}

export async function buildIOSBuild(workspace, studioState, plan, outputDirectory) {
  const simulator = Boolean(plan.iosSimulator);
  const current = await draftIOSBuild(workspace, studioState, simulator);
  if (!isDeepStrictEqual(current, plan)) throw new Error('The reviewed Xcode build inputs changed after review.');
  const scratchRoot = join(studioState, simulator ? 'ios-simulator-work' : 'ios-archive-work');
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'xcode-'));
  try {
    const project = join(scratch, 'source');
    const files = await stageWorkspace(workspace, project, studioState, omit, nativeArtifactLimits);
    if (sourceFilesDigest(files) !== plan.inputs.sha256) throw new Error('The staged Xcode source changed after review.');
    const config = plan.iosSimulator ?? plan.iosArchive;
    const name = simulator ? config.app : archiveName(config);
    const products = simulator ? join(scratch, 'products') : join(scratch, name);
    await run(xcrunPath, xcodeArgs(config, products, join(scratch, 'DerivedData'), simulator), { cwd: project, timeout: 15 * 60_000 });
    const built = simulator ? join(products, name) : products;
    let receipt;
    if (simulator) {
      const identity = await inspectApp(built, config, true);
      const startup = await checkSimulator(built, identity, config);
      receipt = { ...identity, sdk: config.sdk, runtime: config.runtime, device: config.device, startup };
    } else {
      receipt = await inspectArchive(built, config);
    }
    await mkdir(outputDirectory, { mode: 0o700 });
    await rename(built, join(outputDirectory, name));
    return receipt;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
