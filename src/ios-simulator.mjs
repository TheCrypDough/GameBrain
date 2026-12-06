import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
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
const simulatorReport = 'ios-simulator-tests.json';
const reportLimit = 4 * 1024 * 1024;

export function validIOSSimulatorTests(tests) {
  return Array.isArray(tests) && tests.length > 0 && tests.length <= 20 && new Set(tests).size === tests.length &&
    tests.every(test => typeof test === 'string' && test.length <= 220 &&
      /^[A-Za-z_][\w.-]*\/[A-Za-z_]\w*\/test\w+$/u.test(test));
}

export function appleWorkerEnvironment() {
  return Object.fromEntries(['HOME', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'DEVELOPER_DIR']
    .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
}

async function run(file, args, { cwd, timeout = 30_000 } = {}) {
  try {
    const result = await runFile(file, args, { cwd, timeout, env: appleWorkerEnvironment(), maxBuffer: reportLimit });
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
  const { app, bundleId, runtime, device, simulatorTests } = config;
  if (!container.split('/').every(part => /^[A-Za-z0-9_][A-Za-z0-9_. -]*$/u.test(part)) ||
      !/\.(?:xcodeproj|xcworkspace)$/u.test(container) || !/^[a-zA-Z0-9][a-zA-Z0-9_. -]*$/u.test(scheme) ||
      typeof app !== 'string' || !appName.test(app) || typeof bundleId !== 'string' || bundleId.length > 255 || !iosBundleId.test(bundleId)) {
    throw new StudioError('Choose a relative Xcode project or workspace, shared scheme, app name and bundle ID.', 409);
  }
  if (simulator && (typeof runtime !== 'string' || !runtimeType.test(runtime) || typeof device !== 'string' || !deviceType.test(device))) {
    throw new StudioError('Choose an installed iOS Simulator runtime and device type.', 409);
  }
  if (simulator && simulatorTests !== undefined && !validIOSSimulatorTests(simulatorTests)) {
    throw new StudioError('List up to 20 distinct XCTest methods as target/class/testMethod in simulatorTests.', 409);
  }
  const path = join(workspace, ...container.split('/'));
  if (await realpath(path).catch(() => null) !== path || !(await lstat(path)).isDirectory()) {
    throw new StudioError('The selected Xcode project or workspace must be inside the mapped checkout.', 409);
  }
  return { container, scheme, app, bundleId, ...(simulator && { runtime, device, ...(simulatorTests && { simulatorTests }) }) };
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
    ...(config.simulatorTests ? ['build-for-testing'] : simulator ? [`CONFIGURATION_BUILD_DIR=${products}`, 'build'] : ['-archivePath', products, 'archive'])];
}

function playtestArgs(config, testRun, simulator, result) {
  return ['xcodebuild', '-quiet', '-xctestrun', testRun, '-destination', 'platform=iOS Simulator,id=' + simulator,
    '-resultBundlePath', result, '-parallel-testing-enabled', 'NO',
    ...config.simulatorTests.map(test => '-only-testing:' + test), 'test-without-building'];
}

function playtestReportArgs(result) {
  return ['xcresulttool', 'get', 'test-results', 'tests', '--path', result];
}

async function checkedToolchain(config, simulator, target) {
  try {
    return await nativeToolchain(config, simulator);
  } catch (error) {
    throw new StudioError(`${target} is unavailable. ${error.message.slice(0, 350)}`, 409);
  }
}

export async function freezeIOSDeviceArchive(config) {
  return { ...config, ...await checkedToolchain(config, false, 'iOS device archive') };
}

export function iosArchiveCommand(config) {
  return { tool: 'xcrun', args: xcodeArgs(config, '{products}/' + archiveName(config), '{derivedData}', false) };
}

export async function draftIOSBuild(workspace, studioState, simulator) {
  const target = simulator ? 'iOS Simulator' : 'iOS device archive';
  if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
    throw new StudioError(`Run the ${target} pipeline on a Mac with Xcode.`, 409);
  }
  const config = await projectSettings(workspace, simulator);
  const reviewed = { ...config, ...await checkedToolchain(config, simulator, target) };
  const inputs = await describeWorkspace(workspace, studioState, omit, nativeArtifactLimits);
  const command = (...args) => ({ tool: 'xcrun', args });
  const simulatorSteps = simulator ? [command('simctl', 'create', '{temporarySimulator}', config.device, config.runtime),
    command('simctl', 'bootstatus', '{simulator}', '-b'),
    ...(config.simulatorTests ? [command(...playtestArgs(reviewed, '{xctestrun}', '{simulator}', '{xcresult}')),
      command(...playtestReportArgs('{xcresult}'))] : [command('simctl', 'install', '{simulator}', '{products}/' + config.app)]),
    command('simctl', 'launch', ...(config.simulatorTests ? ['--terminate-running-process'] : []), '{simulator}', config.bundleId)] : [];
  return { platform: 'ios', engine: 'Xcode', version: reviewed.version, inputs, inputPaths: ['.'],
    configSha256: createHash('sha256').update(JSON.stringify(reviewed)).digest('hex'),
    selectedTools: { xcrun: { path: xcrunPath } }, [simulator ? 'iosSimulator' : 'iosArchive']: reviewed, commands: { build: [
      command(...xcodeArgs(reviewed, simulator ? '{products}' : '{products}/' + archiveName(config), '{derivedData}', simulator)),
      ...simulatorSteps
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

export function checkIOSPlaytestReport(report, tests) {
  const observed = [];
  const nodes = [...(Array.isArray(report?.testNodes) ? report.testNodes : [])];
  while (nodes.length) {
    const node = nodes.pop();
    if (Array.isArray(node?.children)) for (const child of node.children) nodes.push(child);
    if (node?.nodeType !== 'Test Case') continue;
    const parts = typeof node.nodeIdentifierURL === 'string' ? node.nodeIdentifierURL.split('/') : [];
    const selector = parts.slice(-3).join('/').replace(/\(\)$/u, '');
    if (node.result !== 'Passed') throw new Error(`XCTest did not pass ${tests.includes(selector) ? selector : 'a selected test'}.`);
    observed.push(selector);
  }
  if (!isDeepStrictEqual(observed.sort(), [...tests].sort())) throw new Error('XCTest results did not contain exactly the approved test methods.');
}

async function simulatorTestRun(derivedData, app, tests) {
  const products = join(derivedData, 'Build', 'Products');
  const manifests = (await readdir(products)).filter(name => name.endsWith('.xctestrun'));
  if (manifests.length !== 1) throw new Error('Xcode must build one test run manifest for the shared scheme.');
  const path = join(products, manifests[0]);
  const manifest = await readPlist(path);
  const targets = Array.isArray(manifest.TestConfigurations)
    ? manifest.TestConfigurations.filter(config => config.IsEnabled !== false).flatMap(config => config.TestTargets ?? [])
    : Object.entries(manifest).filter(([, value]) => typeof value?.UITargetAppPath === 'string')
      .map(([name, value]) => ({ ...value, BlueprintName: value.BlueprintName ?? name }));
  for (const target of new Set(tests.map(test => test.split('/')[0]))) {
    const matches = targets.filter(item => item.BlueprintName === target && typeof item.UITargetAppPath === 'string');
    const targetApp = matches[0]?.UITargetAppPath;
    if (matches.length !== 1 || typeof targetApp !== 'string' ||
        await realpath(targetApp.replace(/^__TESTROOT__(?=\/)/u, products)).catch(() => null) !== app) {
      throw new Error(`XCTest target ${target} must test the reviewed app in one configuration.`);
    }
  }
  return path;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function checkPlaytestDevice(report, simulator, runtime) {
  const devices = report?.devices;
  if (!Array.isArray(devices) || devices.length !== 1 || devices[0]?.deviceId !== simulator ||
      devices[0].platform !== 'iOS Simulator' || devices[0].osVersion !== runtime.version || devices[0].osBuildNumber !== runtime.build) {
    throw new Error('The XCTest result differs from the reviewed iOS Simulator destination.');
  }
}

async function checkSimulator(app, identity, config, project, derivedData, scratch) {
  const tests = config.simulatorTests;
  const testRun = tests && await simulatorTestRun(derivedData, app, tests);
  const id = await run(xcrunPath, ['simctl', 'create', 'GameBrain iOS ' + randomUUID(), config.device.id, config.runtime.id]);
  if (!simulatorId.test(id)) throw new Error('CoreSimulator did not return a temporary device ID.');
  let playtest;
  try {
    await run(xcrunPath, ['simctl', 'bootstatus', id, '-b'], { timeout: 180_000 });
    if (testRun) {
      const result = join(scratch, 'Playtest.xcresult');
      const failed = await run(xcrunPath, playtestArgs(config, testRun, id, result), { cwd: project, timeout: 5 * 60_000 })
        .then(() => null, error => error);
      const report = await run(xcrunPath, playtestReportArgs(result)).catch(error => { throw failed ?? error; });
      const decoded = JSON.parse(report);
      checkIOSPlaytestReport(decoded, tests);
      if (failed) throw failed;
      checkPlaytestDevice(decoded, id, config.runtime);
      playtest = { report, deviceId: id };
    } else {
      await run(xcrunPath, ['simctl', 'install', id, app], { timeout: 120_000 });
    }
    const result = await run(xcrunPath, ['simctl', 'launch', ...(testRun ? ['--terminate-running-process'] : []), id, identity.bundleId], { timeout: 90_000 });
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
  return playtest;
}

export function checkIOSSimulatorReceipt(evidence, config) {
  const receipt = evidence.iosSimulator;
  const report = evidence.artifacts.find(file => file?.path === simulatorReport);
  const playtest = receipt?.playtest;
  const tests = config.simulatorTests;
  const validPlaytest = tests ? isDeepStrictEqual(playtest?.tests, tests) && report?.bytes > 0 && report.bytes <= reportLimit &&
    !report.executable && report.symbolicLink === undefined && simulatorId.test(playtest.deviceId ?? '') && /^[a-f0-9]{64}$/u.test(playtest.reportSha256 ?? '') &&
    report.sha256 === playtest.reportSha256 : report === undefined && playtest === undefined;
  if (!receipt || receipt.bundleId !== config.bundleId || receipt.app !== config.app || receipt.sdk !== config.sdk ||
      !isDeepStrictEqual(receipt.device, config.device) || !isDeepStrictEqual(receipt.runtime, config.runtime) ||
      !executableName.test(receipt.executable ?? '') || !(receipt.architecture === config.architecture || receipt.architecture === 'universal') ||
      !/^[\d.]{1,40}$/u.test(receipt.version ?? '') || !/^[\d.]{1,40}$/u.test(receipt.buildNumber ?? '') ||
      receipt.startup?.passed !== true || receipt.startup.settleMs !== settleMs || !validPlaytest ||
      !evidence.artifacts.some(file => file?.path === receipt.app + '/Info.plist' && file.bytes && file.symbolicLink === undefined) ||
      !evidence.artifacts.some(file => file?.path === receipt.app + '/' + receipt.executable && file.executable === true &&
        file.bytes && file.sha256 === receipt.executableSha256 && file.symbolicLink === undefined) ||
      evidence.artifacts.some(file => typeof file?.path !== 'string' || (file.path !== simulatorReport && !file.path.startsWith(receipt.app + '/')))) {
    throw new StudioError('The iOS Simulator package differs from the reviewed build and startup plan.', 409);
  }
}

export async function verifyIOSSimulatorPackage(directory, receipt) {
  const executable = join(directory, receipt.app, receipt.executable);
  if (await inspectIOSSimulatorLauncher(executable) !== receipt.architecture) {
    throw new StudioError('The transferred iOS Simulator executable architecture differs from the startup evidence.', 409);
  }
  if (receipt.playtest) {
    const { handle, info } = await regularFile(join(directory, simulatorReport));
    try {
      if (!info.size || info.size > reportLimit) throw new Error('The XCTest report size is outside the supported range.');
      const report = await handle.readFile();
      if (sha256(report) !== receipt.playtest.reportSha256) throw new Error('The transferred XCTest report differs from the reviewed result.');
      const decoded = JSON.parse(report);
      checkIOSPlaytestReport(decoded, receipt.playtest.tests);
      checkPlaytestDevice(decoded, receipt.playtest.deviceId, receipt.runtime);
    } finally {
      await handle.close();
    }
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

export async function archiveIOSProject(project, config, scratch) {
  const directory = join(scratch, archiveName(config));
  await run(xcrunPath, xcodeArgs(config, directory, join(scratch, 'DerivedData'), false), { cwd: project, timeout: 15 * 60_000 });
  return { directory, receipt: await inspectArchive(directory, config) };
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
    const derivedData = join(scratch, 'DerivedData');
    const products = config.simulatorTests ? join(derivedData, 'Build', 'Products', 'Debug-iphonesimulator') :
      simulator ? join(scratch, 'products') : join(scratch, name);
    const built = simulator ? join(products, name) : products;
    let receipt, playtest;
    if (simulator) {
      await run(xcrunPath, xcodeArgs(config, products, derivedData, true), { cwd: project, timeout: 15 * 60_000 });
      const identity = await inspectApp(built, config, true);
      playtest = await checkSimulator(built, identity, config, project, derivedData, scratch);
      if ((await exactExecutable(join(built, identity.executable))).sha256 !== identity.executableSha256) {
        throw new Error('The built Simulator executable changed during verification.');
      }
      receipt = { ...identity, sdk: config.sdk, runtime: config.runtime, device: config.device, startup: { passed: true, settleMs },
        ...(playtest && { playtest: { tests: config.simulatorTests, deviceId: playtest.deviceId, reportSha256: sha256(playtest.report) } }) };
    } else {
      ({ receipt } = await archiveIOSProject(project, config, scratch));
    }
    await mkdir(outputDirectory, { mode: 0o700 });
    await rename(built, join(outputDirectory, name));
    if (playtest) await writeFile(join(outputDirectory, simulatorReport), playtest.report, { mode: 0o600 });
    return receipt;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
