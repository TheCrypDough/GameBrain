import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, mkdtemp, opendir, readlink, realpath, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { createEditorTestRunner, stageEditorProject, verifyEditorReport } from './editor-tests.mjs';
import { testMeasurements } from './test-measurements.mjs';
import { checkMappedAndroidReceipt } from './godot-android-receipt.mjs';
import { androidBuildEnv, androidReleaseSourceOptions, buildGodotAndroidRelease, draftMappedAndroidRelease } from './godot-android-release.mjs';
import { freezeGodotPackage, runGodotPackageCheck, runGodotSourceCheck } from './godot-package-check.mjs';
import { godotMacAppBundle, inspectDesktopLauncher } from './godot-release.mjs';
import { godotHeadlessArguments } from './godot-smoke.mjs';
import { buildGodotWeb, freezeGodotWeb } from './godot-web.mjs';
import { appleWorkerEnvironment, buildIOSBuild, checkIOSArchiveReceipt, checkIOSSimulatorReceipt, draftIOSBuild } from './ios-simulator.mjs';
import { buildGodotIOS, checkGodotIOSReceipt, draftGodotIOS } from './godot-ios.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { macOSAppBundlePath } from './macos-launcher.mjs';
import { verifyRevisionBuild } from './revision-build-evidence.mjs';
import { freshTestProfile, nativeArtifactLimits, sourceFilesDigest, stageSourceReplacement } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { assertPortablePaths, inside, managedJobOutput, readChunks, regularFile } from './studio-files.mjs';
import { checkUnityDesktopPackage, removeUnityDebugBackups, unityBuildSpecialist, unityDesktopPlan, unityDesktopTargets, unityVersion } from './unity-desktop.mjs';
import { checkUnrealDesktopAssembly, checkUnrealDesktopPackage, unrealBuildIdentity, unrealBuildSpecialist, unrealDesktopPlan, unrealInvocation } from './unreal-desktop.mjs';

const runFile = promisify(execFile);
function godotSourcePipeline(plan, actions) {
  return { ...plan, commands: Object.fromEntries(actions.map(action => [action,
    action === 'test' ? plan.commands.build.slice(0, 2) : plan.commands.build])) };
}
const configName = 'gamebrain-pipeline.json';
export const artifactLimit = nativeArtifactLimits.bytes;
export const fileLimit = nativeArtifactLimits.entries;
const digest = value => createHash('sha256').update(value).digest('hex');
const toolName = /^[a-z][a-z0-9-]{0,31}$/u;
const platformNames = { win32: 'windows', linux: 'linux', darwin: 'macos' };
export const portableBuildPlatforms = Object.values(platformNames);
export const portableSpecialist = { id: 'gamebrain-portable-engine', name: 'Portable engine worker', actions: ['test', 'build'] };
export const portablePlans = { 'test-build': ['test', 'build'], test: ['test'], build: ['build'] };
export const godotWorkerLaunchers = { linux: 'game', windows: 'game.exe' };

function godotDesktopReceipt(build, presetSha256) {
  return { preset: build.preset, presetSha256, smoke: build.smoke.resource, boot: build.boot, ...(build.macOS && { macOS: build.macOS }) };
}

export async function verifyMappedGodotDesktopPackage(directory, evidence) {
  const build = await verifyRevisionBuild(directory, undefined, { macArtifacts: evidence.platform === 'macos' ? evidence.artifacts : undefined });
  const { platform, executable, architecture } = build;
  const launcher = join(directory, ...fileParts(evidence.desktopLauncher.path));
  if (platform !== evidence.platform || build.version !== evidence.version || executable !== evidence.desktopLauncher.path ||
      architecture !== evidence.desktopLauncher.architecture || await inspectDesktopLauncher(platform, launcher) !== architecture ||
      !isDeepStrictEqual(godotDesktopReceipt(build, evidence.godotDesktop.presetSha256), evidence.godotDesktop)) {
    throw new StudioError('The received Godot package differs from the reviewed startup evidence.', 409);
  }
}

export function fileParts(value) {
  const path = required(value, 'Relative pipeline path', 1024);
  const parts = path.split('/');
  if (parts.length > 32 || parts.some(part => !part || part === '.' || part === '..' || part.length > 255
      || /[\x00-\x1f\x7f\\:<>"|?*]|[. ]$/u.test(part)
      || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu.test(part))) {
    throw new StudioError('Use ordinary paths inside the workspace and package, with forward slashes.');
  }
  return parts;
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export function readPortableTools(json) {
  let tools;
  try { tools = JSON.parse(json); } catch { /* Invalid configuration is reported below. */ }
  if (!object(tools) || !Object.keys(tools).length || Object.keys(tools).length > 24 ||
      Object.entries(tools).some(([name, path]) => !toolName.test(name) || typeof path !== 'string' || !isAbsolute(path))) {
    throw new Error('Set GAMEBRAIN_PORTABLE_TOOLS to a JSON map of tool IDs and absolute executable paths.');
  }
  return new Map(Object.entries(tools));
}

async function localFile(workspace, path) {
  const location = join(workspace, ...fileParts(path));
  if (!inside(workspace, location) || await realpath(location).catch(() => null) !== location) {
    throw new StudioError('A pipeline input or output is missing or is a linked path.', 409);
  }
  return location;
}

async function readPipeline(workspace) {
  const path = await localFile(workspace, configName).catch(() => {
    throw new StudioError('Add ' + configName + ' to this workspace before drafting a pipeline.', 409);
  });
  const { handle, info } = await regularFile(path);
  try {
    if (info.size > 32 * 1024) throw new StudioError('Keep the pipeline configuration within 32 KiB.');
    const chunks = [];
    for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    let value;
    try { value = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, '')); } catch { /* Report below. */ }
    if (!object(value)) throw new StudioError('Use a JSON object in ' + configName + '.');
    return { value, hash: digest(bytes) };
  } finally {
    await handle.close();
  }
}

function step(value, needsCheck = false) {
  if (!object(value) || !toolName.test(value.tool ?? '') || !Array.isArray(value.args) || value.args.length > 40
      || value.args.some(arg => typeof arg !== 'string' || arg.length > 2048 || /[\x00\r\n]/u.test(arg))) {
    throw new StudioError('Give each pipeline command a registered tool ID and a list of arguments.');
  }
  const line = needsCheck || value.line ? required(value.line, 'Expected output line', 240) : null;
  if (line && /[\x00-\x1f\x7f]/u.test(line)) throw new StudioError('Use a single plain-text line for the command check.');
  return { tool: value.tool, args: value.args, ...(line && { line }) };
}

export function portableRuntimeCommand(value) {
  const { tool, args } = step(value);
  const entry = fileParts(value.entry).join('/');
  if (typeof tool !== 'string' || args.filter(arg => arg === '{package}').length !== 1 ||
      args.some(arg => arg !== '{package}' && arg.includes('{package}'))) {
    throw new StudioError('Pass the packaged file as one {package} argument to the registered runtime.');
  }
  return { tool, entry, args };
}

function selectedPlan(settings, platform, actions) {
  const { engine, version, inputs, profiles } = settings;
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > fileLimit ||
    inputs.some(path => typeof path !== 'string' || path === configName) || new Set(inputs).size !== inputs.length) {
    throw new StudioError('List the distinct source files or folders used by the pipeline in inputs.');
  }
  for (const path of inputs) fileParts(path);
  const profile = profiles && Object.hasOwn(profiles, platform) ? profiles[platform] : null;
  if (!object(profile)) throw new StudioError('Add a pipeline profile for this Studio host (' + platform + ').', 409);
  const probe = step(profile.probe, true);
  const expectedVersion = required(version, 'Engine version', 80);
  if (!probe.line.includes(expectedVersion) || probe.args.some(arg => arg.includes('{output}'))) {
    throw new StudioError('The version probe must report the selected engine version and run without a build folder.');
  }
  const commands = Object.fromEntries(actions.map(action => {
    const steps = profile[action];
    if (!Array.isArray(steps) || !steps.length || steps.length > 8) throw new StudioError('Configure one to eight ' + action + ' commands.');
    return [action, steps.map((item, index) => step(item, action === 'test' && index === steps.length - 1))];
  }));
  if (profile.webExport !== undefined && typeof profile.webExport !== 'boolean') {
    throw new StudioError('Set webExport to true for a browser export profile.');
  }
  const webExport = Boolean(commands.build && profile.webExport);
  if (commands.build && [webExport, profile.desktopLauncher !== undefined, profile.runtimeStartup !== undefined].filter(Boolean).length > 1) {
    throw new StudioError('Choose a browser export, a desktop launcher, or a runtime startup command for this build profile.');
  }
  let desktopLauncher;
  if (commands.build && profile.desktopLauncher !== undefined) {
    desktopLauncher = fileParts(profile.desktopLauncher).join('/');
    if (platform === 'windows' && !desktopLauncher.toLowerCase().endsWith('.exe')) {
      throw new StudioError('Use the path to a Windows .exe for the desktop launcher.');
    }
  }
  let runtimeStartup;
  if (commands.build && profile.runtimeStartup !== undefined) {
    runtimeStartup = portableRuntimeCommand(profile.runtimeStartup);
  }
  return { engine: required(engine, 'Engine name', 100), version: expectedVersion, inputs, probe, commands,
    ...(desktopLauncher && { desktopLauncher }), ...(runtimeStartup && { runtimeStartup }), ...(webExport && { webExport }) };
}

async function fileRecord(path, name, available = artifactLimit) {
  const { handle, info } = await regularFile(path);
  try {
    if (info.size > available) throw new StudioError('A pipeline file set exceeds 8 GiB.', 413);
    const hash = createHash('sha256');
    for await (const chunk of readChunks(handle, 0, info.size - 1)) hash.update(chunk);
    const current = await handle.stat();
    if (current.size !== info.size || current.mtimeMs !== info.mtimeMs || current.ctimeMs !== info.ctimeMs) {
      throw new StudioError('A pipeline file changed while being checked.', 409);
    }
    return { path: name, bytes: info.size, sha256: hash.digest('hex'), executable: Boolean(info.mode & 0o111) };
  } finally {
    await handle.close();
  }
}

async function registeredToolPath(configured, name, extension = '.exe') {
  const path = configured && isAbsolute(configured) && await realpath(configured).catch(() => null);
  if (!path || (process.platform === 'win32' && !path.toLowerCase().endsWith(extension))) {
    throw new StudioError('Register an installed executable for tool ' + name + ' on this Studio host.', 409);
  }
  return path;
}

export async function resolvePortableRuntime(tools, { tool, sha256 }) {
  const path = await registeredToolPath(tools.get(tool), tool);
  if ((await fileRecord(path, tool)).sha256 !== sha256) {
    throw new StudioError('The registered runtime differs from the reviewed executable.', 409);
  }
  return path;
}

function packageLinkParts(target) {
  if (typeof target !== 'string' || !target.length || Buffer.byteLength(target) > 1024 ||
      target.split('/').some(part => !part.length || (part !== '.' && part !== '..' && fileParts(part).join('/') !== part))) {
    throw new StudioError('Use a relative symbolic link to a member of the macOS package.', 409);
  }
  return target.split('/');
}

export function verifyPortableLinks(artifacts, platform) {
  const links = artifacts.filter(file => file.symbolicLink !== undefined);
  if (!links.length) return links;
  if (!['macos', 'ios'].includes(platform)) throw new StudioError('Symbolic links are supported in macOS and iOS app packages.', 409);
  assertPortablePaths(artifacts);
  const directories = new Set(['']);
  const files = new Set();
  for (const file of artifacts) {
    const parts = fileParts(file.path);
    while (parts.length > 1) {
      parts.pop();
      directories.add(parts.join('/'));
    }
    files.add(file.path);
  }
  const targets = new Map();
  for (const link of links) {
    const parts = packageLinkParts(link.symbolicLink);
    const payload = Buffer.from(link.symbolicLink);
    if (link.executable !== false || payload.length !== link.bytes || digest(payload) !== link.sha256) {
      throw new StudioError('The symbolic link differs from its package receipt.', 409);
    }
    targets.set(link.path, parts.reverse());
  }
  for (const link of links) {
    const path = link.path.split('/').slice(0, -1);
    const pending = [...targets.get(link.path)];
    let followed = 1;
    while (pending.length) {
      if (!directories.has(path.join('/'))) throw new StudioError('A package symbolic link crosses a file.', 409);
      const part = pending.pop();
      if (part === '.') continue;
      if (part === '..') {
        if (!path.length) throw new StudioError('A symbolic link leaves the macOS package.', 409);
        path.pop();
        continue;
      }
      const next = [...path, part].join('/');
      const target = targets.get(next);
      if (!target) {
        if (!files.has(next) && !directories.has(next)) throw new StudioError('A symbolic link has a missing package target.', 409);
        path.push(part);
        continue;
      }
      if (++followed > 32) throw new StudioError('A package symbolic link loops or exceeds the macOS link limit.', 409);
      pending.push(...target);
    }
  }
  return links;
}

async function stagePortableLinkPayloads(root, artifacts, platform) {
  for (const file of verifyPortableLinks(artifacts, platform)) {
    const path = join(root, ...fileParts(file.path));
    if (await realpath(dirname(path)) !== dirname(path)) throw new StudioError('A package symbolic link folder changed.', 409);
    if ((await readlink(path)) !== file.symbolicLink) throw new StudioError('A package symbolic link changed while being checked.', 409);
    await unlink(path);
    await writeFile(path, file.symbolicLink, { flag: 'wx', mode: 0o600 });
  }
}

export async function restorePortableLinks(root, evidence) {
  for (const file of verifyPortableLinks(evidence.artifacts, evidence.platform)) {
    const path = await localFile(root, file.path);
    await unlink(path);
    await symlink(file.symbolicLink, path);
  }
}

async function collectFiles(root, paths, allowLinks = false) {
  const files = [];
  const seen = new Map();
  let remaining = artifactLimit;
  if (allowLinks && await realpath(root) !== root) throw new StudioError('The build output must stay inside its staging folder.', 409);
  async function inspect(path) {
    const key = path.normalize('NFC').toLowerCase();
    if (seen.get(key) === path) return;
    if (seen.has(key) || seen.size >= fileLimit) throw new StudioError('Use up to 4096 distinct files and directories in the pipeline file set.');
    seen.set(key, path);
    const location = allowLinks ? join(root, ...fileParts(path)) : await localFile(root, path);
    const entry = await lstat(location);
    if (allowLinks && await realpath(entry.isSymbolicLink() ? dirname(location) : location) !==
        (entry.isSymbolicLink() ? dirname(location) : location)) throw new StudioError('A package output folder changed.', 409);
    if (entry.isDirectory()) await inspectChildren(location, path + '/');
    else if (entry.isFile()) {
      const file = await fileRecord(location, path, remaining);
      files.push(file);
      remaining -= file.bytes;
    } else if (allowLinks && entry.isSymbolicLink()) {
      const payload = await readlink(location, { encoding: 'buffer' });
      const symbolicLink = payload.toString('utf8');
      if (!Buffer.from(symbolicLink).equals(payload)) throw new StudioError('Use UTF-8 paths for macOS package symbolic links.', 409);
      if (payload.length > remaining) throw new StudioError('A pipeline file set exceeds 8 GiB.', 413);
      files.push({ path, bytes: payload.length, sha256: digest(payload), executable: false, symbolicLink });
      remaining -= payload.length;
    } else throw new StudioError('A pipeline file set must contain regular files or directories.');
  }
  async function inspectChildren(directory, prefix) {
    for await (const entry of await opendir(directory)) await inspect(prefix + entry.name);
  }
  if (paths) {
    for (const path of paths) await inspect(path);
  } else {
    await inspectChildren(root, '');
  }
  return files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

function commandEnvironment(unreal) {
  const env = {};
  for (const name of ['PATH', 'Path', 'HOME', 'USERPROFILE', 'SystemRoot', 'WINDIR', 'TMP', 'TEMP', 'TMPDIR', 'LANG', 'LC_ALL',
    'APPDATA', 'LOCALAPPDATA', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME',
    'XDG_CACHE_HOME', ...(unreal ? ['ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData', 'SystemDrive',
      'VCToolsInstallDir', 'WindowsSdkDir', 'UE_SDKS_ROOT'] : [])]) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  return env;
}

export async function portableWebSourceDigest(workspace, { configSha256, platform }) {
  const settings = await readPipeline(workspace);
  const plan = selectedPlan(settings.value, platform, ['build']);
  if (settings.hash !== configSha256 || !plan.webExport) {
    throw new StudioError('The portable web pipeline changed after the preview. Review a new preview before applying.', 409);
  }
  return sourceFilesDigest(await collectFiles(workspace, plan.inputs));
}

async function stageDeclaredSources(workspace, staged, approved) {
  const files = await collectFiles(workspace, approved.inputPaths);
  for (const path of approved.inputPaths) {
    if ((await lstat(await localFile(workspace, path))).isDirectory()) {
      await mkdir(join(staged, ...fileParts(path)), { recursive: true, mode: 0o700 });
    }
  }
  for (const file of files) {
    const target = join(staged, ...fileParts(file.path));
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await copyFile(await localFile(workspace, file.path), target);
  }
  const captured = await collectFiles(staged, approved.inputPaths);
  if (digest(JSON.stringify(captured)) !== approved.inputs.sha256) {
    throw new StudioError('Project source files changed while being copied. Draft a new mission.', 409);
  }
  return captured;
}

async function logTail(path) {
  const { handle, info } = await regularFile(path);
  try {
    const chunks = [];
    for await (const chunk of readChunks(handle, Math.max(0, info.size - 1400), info.size - 1)) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8').trim();
  } finally {
    await handle.close();
  }
}

export function createPortableEngineRunner({ jobs, outputRoot, studioState, webBuilds, tools = new Map(), unityEditor, unrealEditor, godotEditor, godotIOSTemplate, godotMacOSTemplate,
  androidRelease,
  execute = runFile, clock = Date.now }) {
  const platform = platformNames[process.platform];
  if (!platform) throw new Error('Portable pipelines need a Linux, Windows, or macOS worker.');
  const canBuildUnity = Boolean(unityEditor && Object.hasOwn(unityDesktopTargets, platform));
  const canBuildUnreal = Boolean(unrealEditor && ['windows', 'linux'].includes(platform));
  async function registeredTools(plan) {
    const names = new Set([plan.probe, plan.runtimeStartup, ...Object.values(plan.commands).flat()].filter(Boolean).map(command => command.tool));
    if (plan.editorTest) names.add(plan.editorTest.engine === 'unity' ? 'unity' : 'unreal-editor');
    const registered = {};
    for (const name of names) {
      const unrealBatch = name === 'unreal' || (name === 'unreal-compile' && plan.unrealDesktop);
      const configured = name === 'unreal-editor' ? unrealEditor : name === 'unreal-compile' && plan.unrealDesktop ?
        join(dirname(plan.unrealDesktop.versionFile), 'BatchFiles', platform === 'windows' ? 'Build.bat' : 'Linux/Build.sh')
        : plan.unityDesktop ? unityEditor : plan.unrealDesktop ? plan.executable
        : plan.godotWeb || plan.godotDesktop || plan.godotIOS || plan.godotAndroid ? godotEditor : tools.get(name);
      const path = await registeredToolPath(configured, name, unrealBatch ? '.bat' : '.exe');
      const { handle, info } = await regularFile(path).catch(() => { throw new StudioError('The registered ' + name + ' executable is unavailable.', 409); });
      await handle.close();
      registered[name] = { path, versionKey: [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':') };
    }
    return registered;
  }
  async function capture(workspace, plan, configSha256, sharedSource = false) {
    if (plan.webExport && !webBuilds) throw new StudioError('Configure Studio browser build storage for this portable web export.', 409);
    const [files, selectedTools] = await Promise.all([
      plan.editorTest ? stageEditorProject(workspace, null, studioState, plan.editorTest) : collectFiles(workspace, plan.inputs),
      registeredTools(plan)
    ]);
    if (!files.length) throw new StudioError('Declare at least one existing source file for the pipeline.');
    if (plan.editorTest) {
      assertPortablePaths(files);
      const { engine, settingsSha256, descriptor, descriptorSha256 } = plan.editorTest;
      if (files.find(file => file.path === `gamebrain-${engine}.json`)?.sha256 !== settingsSha256 ||
          (descriptorSha256 && files.find(file => file.path === descriptor)?.sha256 !== descriptorSha256)) {
        throw new StudioError('The editor test settings or project descriptor changed while reviewing the source.', 409);
      }
    }
    const inputs = { count: files.length, sha256: digest(JSON.stringify(files)),
      ...(sharedSource && { contentSha256: digest(JSON.stringify(files.map(({ executable, ...file }) => file))) }) };
    const runtime = plan.runtimeStartup;
    const runtimeStartup = runtime && { ...runtime, sha256: (await fileRecord(selectedTools[runtime.tool].path, runtime.tool)).sha256 };
    return { platform, configSha256, inputs, inputPaths: plan.inputs, selectedTools, engine: plan.engine,
      version: plan.version, probe: plan.probe, commands: plan.commands, ...(plan.unityDesktop && { unityDesktop: true }),
      ...(plan.unrealDesktop && { unrealDesktop: plan.unrealDesktop }),
      ...(plan.editorTest && { editorTest: plan.editorTest }),
      ...(plan.desktopLauncher && { desktopLauncher: plan.desktopLauncher }), ...(runtimeStartup && { runtimeStartup }),
      ...(plan.webExport && { webExport: true }) };
  }
  async function draft(workspace, actions, { sharedSource } = {}) {
    const settings = await readPipeline(workspace);
    return capture(workspace, selectedPlan(settings.value, platform, actions), settings.hash, sharedSource);
  }
  function editorTests(engine, outputRoot) {
    const env = commandEnvironment(engine === 'unreal');
    return createEditorTestRunner({ engine, executable: engine === 'unity' ? unityEditor : unrealEditor,
      outputRoot, execute: (file, args, options) => execute(file, args, { ...options, env }) });
  }
  async function draftDesktop(workspace, plan, engine, actions, sharedSource) {
    if (actions.includes('test')) {
      const recipe = await editorTests(engine, outputRoot).draft(workspace);
      if (recipe.version !== plan.version || recipe.versionSha256 !== plan.unrealDesktop?.versionSha256 ||
          recipe.editorChannel !== plan.unrealDesktop?.editorChannel) {
        throw new StudioError('The configured editor changed while reviewing the test and build plan.', 409);
      }
      plan = { ...plan, editorTest: Object.fromEntries(Object.entries(recipe).filter(([, value]) => value !== undefined)),
        inputs: [...new Set([...plan.inputs, `gamebrain-${engine}.json`, ...recipe.additionalFolders])],
        commands: Object.fromEntries(actions.map(action => [action, action === 'test' ? [] : plan.commands.build])) };
    }
    return capture(workspace, plan, digest(JSON.stringify(plan)), sharedSource);
  }
  async function draftUnity(workspace, actions = ['build'], sharedSource = false) {
    if (!canBuildUnity) throw new StudioError('Configure the Unity editor on a Linux or Windows Studio host.', 409);
    return draftDesktop(workspace, await unityDesktopPlan(workspace, platform), 'unity', actions, sharedSource);
  }
  async function draftUnreal(workspace, actions = ['build'], sharedSource = false) {
    if (!canBuildUnreal) throw new StudioError('Configure the Unreal editor on a Linux or Windows Studio host.', 409);
    return draftDesktop(workspace, await unrealDesktopPlan(workspace, platform, unrealEditor), 'unreal', actions, sharedSource);
  }

  async function draftMappedGodotWeb(workspace, preset, actions = ['build'], sharedSource = false) {
    if (!godotEditor || !studioState || !webBuilds) throw new StudioError('Configure the Godot editor and Web export storage on this worker.', 409);
    const probe = { tool: 'godot', args: ['--version'] };
    const selectedTools = await registeredTools({ godotWeb: true, probe, commands: {} });
    const godotWeb = await freezeGodotWeb({ workspace, preset, studioState, executable: selectedTools.godot.path,
      scratchRoot: join(studioState, 'godot-web-work') });
    const command = (...args) => ({ tool: 'godot', args: ['--headless', '--path', '{project}', ...args] });
    const commands = { build: [command('--import'), command('--script', 'res://' + godotWeb.script.replaceAll('\\', '/')),
      command('--export-release', godotWeb.preset, '{output}/index.html')] };
    return godotSourcePipeline({ platform, engine: 'godot', version: godotWeb.expectedVersion,
      configSha256: digest(JSON.stringify([godotWeb.settingsHash, godotWeb.presetHash, godotWeb.preset])),
      inputs: { sha256: godotWeb.sourceSha256, count: godotWeb.sourceFiles, ...(sharedSource && { contentSha256: godotWeb.sourceSha256 }) },
      inputPaths: ['.'], selectedTools, probe: { ...probe, line: godotWeb.expectedVersion }, commands, godotWeb, webExport: true }, actions);
  }

  async function draftMappedGodotDesktop(workspace, preset, actions, sharedSource) {
    const architecture = { x64: 'x86_64', arm64: 'arm64' }[process.arch];
    if (!godotEditor || !studioState || !architecture) {
      throw new StudioError('Configure the Godot editor on a native x64 or ARM64 desktop build worker.', 409);
    }
    const probe = { tool: 'godot', args: ['--version'] };
    const selectedTools = await registeredTools({ godotDesktop: true, probe, commands: {} });
    const frozen = await freezeGodotPackage({ workspace, platform, preset, studioState, executable: selectedTools.godot.path,
      scratchRoot: join(studioState, 'godot-desktop-work'), architecture, macOSTemplate: godotMacOSTemplate });
    const desktopLauncher = frozen.macOS?.launcher ?? godotWorkerLaunchers[platform];
    fileParts(desktopLauncher);
    const godotDesktop = { ...frozen, architecture: frozen.macOS?.architecture ?? process.arch };
    const command = (...args) => ({ tool: 'godot', args: [...godotHeadlessArguments(frozen.headlessXrOff), '--path', '{project}', ...args] });
    const smoke = [command('--import'), command('--script', 'res://' + frozen.script.replaceAll('\\', '/'))];
    const commands = Object.fromEntries(actions.map(action => [action, action === 'test' ? smoke
      : [...smoke, command('--export-release', frozen.preset, '{output}/' + (frozen.macOS ? godotMacAppBundle : desktopLauncher))]]));
    return { platform, engine: 'godot', version: frozen.expectedVersion,
      configSha256: digest(JSON.stringify([frozen.settingsHash, frozen.presetHash, frozen.preset, ...(frozen.macOS ? [frozen.macOS] : [])])),
      inputs: { sha256: frozen.sourceSha256, count: frozen.sourceFiles, ...(sharedSource && { contentSha256: frozen.sourceSha256 }) },
      inputPaths: ['.'], selectedTools,
      probe: { ...probe, line: frozen.expectedVersion }, commands, desktopLauncher, godotDesktop };
  }

  async function runMappedGodotDesktop(job, approved) {
    if (!isDeepStrictEqual(await registeredTools(approved), approved.selectedTools)) {
      throw new StudioError('The registered Godot editor changed after review. Draft a new build.', 409);
    }
    const { engine, version, configSha256, inputs } = approved;
    const options = { workspace: job.workspace, platform, plan: approved.godotDesktop, executable: approved.selectedTools.godot.path,
      studioState, scratchRoot: join(studioState, 'godot-desktop-work') };
    if (job.action === 'test') {
      return mappedGodotSourceReceipt(approved, await runGodotSourceCheck(options));
    }
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(outputRoot);
    const staging = await mkdtemp(join(root, 'pending-'));
    try {
      const output = join(staging, 'build');
      const { result, manifest } = await runGodotPackageCheck({ ...options, outputDirectory: output });
      if (!manifest || result.outcome !== 'passed') throw new Error('The packaged Godot startup did not report its reviewed startup line.');
      if (manifest.architecture !== approved.godotDesktop.architecture || manifest.executable !== approved.desktopLauncher) {
        throw new Error('Godot exported a different launcher or architecture than the approved build.');
      }
      const final = join(root, job.id);
      const isMac = platform === 'macos';
      const artifacts = await collectFiles(output, undefined, isMac);
      const evidence = { kind: 'portable-engine', action: 'build', engine, version, platform, configSha256, inputs, checks: [], artifacts,
        desktopLauncher: { path: manifest.executable, architecture: manifest.architecture, ...(isMac && { appBundle: godotMacAppBundle }) },
        godotDesktop: godotDesktopReceipt(manifest, approved.godotDesktop.presetHash) };
      if (isMac) await stagePortableLinkPayloads(output, artifacts, platform);
      await rename(staging, final);
      return { status: 'completed', outputDirectory: join(final, 'build'), data: { portableEngine: evidence },
        answer: `Godot ${version} exported ${manifest.preset} and passed the native ${manifest.architecture} packaged startup check.` };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async function runMappedIOSBuild(job, approved) {
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(outputRoot);
    const staging = await mkdtemp(join(root, 'pending-ios-'));
    try {
      const output = join(staging, 'build');
      const receipt = approved.godotIOS ? await buildGodotIOS(job.workspace, studioState, approved, output,
        await draftMappedGodotIOS(job.workspace, approved.godotIOS.preset, Object.keys(approved.commands), Boolean(approved.inputs.contentSha256)))
        : await buildIOSBuild(job.workspace, studioState, approved, output);
      const artifacts = await collectFiles(output, undefined, true);
      const { engine, version, platform, configSha256, inputs } = approved;
      const simulator = Boolean(approved.iosSimulator);
      const evidence = { kind: 'portable-engine', action: 'build', engine, version, platform, configSha256, inputs, checks: [], artifacts,
        [simulator ? 'iosSimulator' : 'iosArchive']: receipt };
      if (simulator) checkIOSSimulatorReceipt(evidence, approved.iosSimulator);
      else {
        checkIOSArchiveReceipt(evidence, approved.iosArchive);
        checkGodotIOSReceipt(evidence, approved);
      }
      await stagePortableLinkPayloads(output, artifacts, platform);
      const final = join(root, job.id);
      await rename(staging, final);
      return { status: 'completed', outputDirectory: join(final, 'build'), data: { portableEngine: evidence },
        answer: simulator ? `Xcode ${version} built ${receipt.bundleId} and verified startup on ${receipt.device.name}, iOS ${receipt.runtime.version}.${receipt.playtest ?
          ` Passed ${receipt.playtest.tests.length} reviewed XCTest ${receipt.playtest.tests.length === 1 ? 'method' : 'methods'}.` : ''}` :
          receipt.godot ? `Godot ${version} passed ${receipt.godot.smoke} and Xcode ${receipt.godot.xcode} archived the same game pack for ${receipt.bundleId}.` :
            `Xcode ${version} prepared the unsigned arm64 device archive for ${receipt.bundleId} ${receipt.version} (${receipt.buildNumber}).` };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async function draftMappedGodotIOS(workspace, preset, actions = ['build'], sharedSource = false) {
    if (!godotEditor || process.platform !== 'darwin' || !studioState) {
      throw new StudioError('Configure Godot and Xcode on the Mac build worker for iOS.', 409);
    }
    const probe = { tool: 'godot', args: ['--version'] };
    const { godot } = await registeredTools({ godotIOS: true, probe, commands: {} });
    return godotSourcePipeline(await draftGodotIOS(workspace, studioState, preset, godot, godotIOSTemplate, sharedSource), actions);
  }

  async function draftMappedGodotAndroid(workspace, profile, actions = ['build'], sharedSource = false) {
    if (!godotEditor || !studioState || !androidRelease) {
      throw new StudioError('Configure Godot and Android release signing on the build worker.', 409);
    }
    const { godot } = await registeredTools({ godotAndroid: true, probe: { tool: 'godot' }, commands: {} });
    return godotSourcePipeline(await draftMappedAndroidRelease(workspace, studioState, profile, godot, androidRelease, sharedSource), actions);
  }

  function mappedGodotSourceReceipt(approved, { resource, importLog, output }) {
    const { engine, version, platform, configSha256, inputs } = approved;
    const record = value => ({ tool: 'godot', outputSha256: digest(value) });
    const evidence = { kind: 'portable-engine', action: 'test', engine, version, platform, configSha256, inputs,
      probe: { ...record(version), line: version }, checks: [record(importLog), record(output)], artifacts: [] };
    return { status: 'completed', data: { portableEngine: evidence }, answer: `Godot ${version} passed ${resource}.` };
  }

  async function checkMappedGodotSource(job, approved) {
    const profile = approved.godotWeb ?? approved.godotIOS ?? approved.godotAndroid;
    const { godot } = await registeredTools({ godotWeb: true, probe: approved.probe, commands: {} });
    if (!isDeepStrictEqual(godot, approved.selectedTools.godot)) {
      throw new StudioError('The registered Godot editor changed after review. Draft a new test.', 409);
    }
    const options = { workspace: job.workspace, studioState, scratchRoot: join(studioState, 'godot-source-work'),
      executable: godot.path, plan: { ...profile, settingsHash: profile.settingsHash ?? approved.configSha256,
        sourceSha256: approved.inputs.sha256, expectedVersion: approved.version } };
    if (approved.godotAndroid) Object.assign(options, androidReleaseSourceOptions(profile.format), { environment: androidBuildEnv() });
    if (approved.godotIOS) Object.assign(options, { sourceLimits: nativeArtifactLimits, environment: appleWorkerEnvironment() });
    return mappedGodotSourceReceipt(approved, await runGodotSourceCheck(options));
  }

  async function runMappedGodotAndroid(job, approved) {
    if (!isDeepStrictEqual(await registeredTools(approved), approved.selectedTools)) {
      throw new StudioError('The registered Godot editor changed after review. Draft a new build.', 409);
    }
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(outputRoot);
    const staging = await mkdtemp(join(root, 'pending-android-'));
    try {
      const output = join(staging, 'build');
      const godotAndroid = await buildGodotAndroidRelease({ directory: job.workspace, outputDirectory: output,
        ...approved.godotAndroid, executable: approved.selectedTools.godot.path, ...androidRelease, approved });
      const artifacts = await collectFiles(output, undefined, true);
      const { engine, version, platform, configSha256, inputs } = approved;
      const evidence = { kind: 'portable-engine', action: 'build', engine, version, platform, configSha256, inputs, checks: [], artifacts, godotAndroid };
      checkMappedAndroidReceipt(evidence, approved);
      const final = join(root, job.id);
      await rename(staging, final);
      return { status: 'completed', outputDirectory: join(final, 'build'), data: { portableEngine: evidence },
        answer: `Godot ${version} passed the project smoke test and signed ${godotAndroid.application.applicationId} for Android.` };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async function confirmTestedEditor(workspace, approved, tested) {
    const engine = approved.unityDesktop ? 'unity' : approved.unrealDesktop ? 'unreal' : null;
    const { report, recipe } = tested;
    const editor = engine === 'unity' ? approved.selectedTools.unity.path : engine === 'unreal' && await realpath(unrealEditor);
    if (!studioState || workspace !== tested.workspace || !engine || recipe.engine !== engine || report.engine !== engine ||
        report.outcome !== 'passed' || editor !== report.editor || approved.version !== report.version ||
        approved.unrealDesktop?.versionSha256 !== report.versionSha256) {
      throw new StudioError('Package the tested source with its original workspace and editor version.', 409);
    }
    await verifyEditorReport(tested.reportDirectory, report);
    for (const member of tested.batch ?? []) {
      if (member.report.outcome !== 'passed' || member.reference.candidateSha256 !== tested.reference.candidateSha256 ||
          member.reference.missionId !== tested.reference.missionId || member.reference.engine !== engine ||
          member.reference.version !== report.version) {
        throw new StudioError('Every editor retest must pass on the same reviewed source and editor version.', 409);
      }
      await verifyEditorReport(member.reportDirectory, member.report);
    }
  }

  async function draftTestedEditor(workspace, testedEditor) {
    const { engine } = testedEditor.recipe;
    const approved = await (engine === 'unity' ? draftUnity(workspace) : draftUnreal(workspace));
    await confirmTestedEditor(workspace, approved, testedEditor);
    return { ...approved, testedEditor };
  }

  async function checkProposal(agentId, workspace, action) {
    let plan;
    if (agentId === unityBuildSpecialist.id) plan = await unityDesktopPlan(workspace, platform);
    else if (agentId === unrealBuildSpecialist.id) plan = await unrealDesktopPlan(workspace, platform, unrealEditor);
    else plan = selectedPlan((await readPipeline(workspace)).value, platform, [action]);
    await registeredTools(plan);
  }

  async function perform(job) {
    if (!job.input.portable) throw new Error('Draft the pipeline from the approved workspace.');
    const { testedEditor, ...approved } = job.input.portable;
    const replay = Boolean(job.input.researchTrial);
    if (replay && (job.input.researchTrial.action !== 'repeat' || job.action !== 'test' || !approved.commands?.test?.length ||
        !approved.inputPaths?.length || testedEditor || approved.unityDesktop || approved.unrealDesktop || approved.godotDesktop ||
        approved.godotWeb || approved.godotAndroid || approved.godotIOS || approved.iosSimulator || approved.iosArchive ||
        job.input.browserCandidate || job.input.browserSource)) {
      throw new StudioError('Choose a local test pipeline with declared source inputs.', 409);
    }
    if (!portableSpecialist.actions.includes(job.action) || !Object.hasOwn(approved.commands, job.action)
        || await realpath(job.workspace) !== job.workspace) throw new Error('Draft the pipeline from the approved workspace.');
    if (approved.godotDesktop) return runMappedGodotDesktop(job, approved);
    if (job.action === 'test' && (approved.godotWeb || approved.godotIOS || approved.godotAndroid)) return checkMappedGodotSource(job, approved);
    if (approved.godotAndroid) return runMappedGodotAndroid(job, approved);
    if (approved.iosSimulator || approved.iosArchive) return runMappedIOSBuild(job, approved);
    if (approved.godotWeb) {
      if (!isDeepStrictEqual(await registeredTools(approved), approved.selectedTools)) {
        throw new StudioError('The registered Godot editor changed after review. Draft a new build.', 409);
      }
      const candidate = job.input.browserCandidate;
      const build = await buildGodotWeb({ workspace: job.workspace, plan: approved.godotWeb, candidate, webBuilds, studioState,
        executable: approved.selectedTools.godot.path, scratchRoot: join(studioState, 'godot-web-work') });
      const { version, preset, sourceSha256, sourceFiles, presetSha256, smoke, stagedChange } = build.provenance;
      return { status: 'completed', answer: `Godot ${version} passed ${smoke} and exported ${preset} on the mapped worker.`,
        data: { browserBuild: { ...build, provenance: { tool: 'portable', engine: 'godot', version,
          platform, sourceSha256, sourceFiles, configSha256: approved.configSha256, godotWeb: { preset, presetSha256, smoke },
          ...(stagedChange && { stagedChange, baselineSourceSha256: candidate.baselineSource }) } } } };
    }
    async function confirm() {
      let current;
      const actions = Object.keys(approved.commands);
      const sharedSource = Boolean(approved.inputs.contentSha256);
      if (approved.unityDesktop) current = await draftUnity(job.workspace, actions, sharedSource);
      else if (approved.unrealDesktop) current = await draftUnreal(job.workspace, actions, sharedSource);
      else current = await draft(job.workspace, actions, { sharedSource });
      if (!isDeepStrictEqual(current, approved)) throw new StudioError('The inputs, pipeline, or registered tools changed after review. Draft a new mission.', 409);
      if (testedEditor) await confirmTestedEditor(job.workspace, approved, testedEditor);
    }
    await confirm();
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(outputRoot);
    const staging = await mkdtemp(join(root, 'pending-'));
    const output = join(staging, 'build');
    const preview = job.input.browserCandidate;
    const applied = job.input.browserSource;
    if (applied && (!job.input.appliedRevision || !approved.webExport || job.action !== 'build' || preview ||
        applied.sourceSha256 !== approved.inputs.sha256)) {
      throw new StudioError('The rebuild must match the approved web preview.', 409);
    }
    const stagedWeb = preview || applied;
    const stageProject = approved.unityDesktop || approved.unrealDesktop || stagedWeb || replay;
    const project = stageProject ? join(staging, 'project') : job.workspace;
    const log = join(staging, 'unity.log');
    let env;
    let retained = false;
    const testOutputs = [];
    const run = async (command, timeout, test = false) => {
      const substitutions = { '{project}': project, '{output}': output, '{unityLog}': log };
      const args = command.args.map(arg => stageProject && !stagedWeb && !replay ? arg.replace(/\{(?:project|output|unityLog)\}/gu, key => substitutions[key])
        : arg.replaceAll('{output}', output));
      try {
        const executable = approved.selectedTools[command.tool].path;
        const invocation = approved.unrealDesktop && command.tool !== 'unreal-editor' ?
          unrealInvocation(platform, executable, args, env) : { file: executable, args };
        const { stdout, stderr } = await execute(invocation.file, invocation.args,
          { cwd: project, env, windowsHide: true, windowsVerbatimArguments: invocation.windowsVerbatimArguments,
            timeout, maxBuffer: (approved.unrealDesktop ? 16 * 1024 : 256) * 1024 });
        const outputMatches = approved.unityDesktop ? unityVersion.exec(stdout + '\n' + stderr)?.[0] === command.line
          : [stdout, stderr].some(text => text.split(/\r?\n/u).includes(command.line));
        if (command.line && !outputMatches) {
          throw new Error('Expected a line in the command output: ' + command.line);
        }
        if (test) testOutputs.push(stdout);
        return { tool: command.tool, ...(command.line && { line: command.line }), outputSha256: digest(stdout + '\x00' + stderr) };
      } catch (error) {
        const unityLog = approved.unityDesktop ? await logTail(log).catch(() => '') : '';
        const unrealLog = approved.unrealDesktop ? error.stdout?.trim().slice(-1400) : '';
        const reason = String(error.stderr?.trim() || unityLog || unrealLog || error.message).replaceAll(staging, '{output}').slice(0, 1400);
        throw new Error('Pipeline tool ' + command.tool + ' failed. ' + reason);
      }
    };
    try {
      env = replay ? await freshTestProfile(staging) : commandEnvironment(approved.unrealDesktop);
      await mkdir(output, { mode: 0o700 });
      let inputs = approved.inputs;
      let stagedChange;
      if (preview) {
        if (!approved.webExport || job.action !== 'build' || !job.input.sourcePreview || approved.unityDesktop || approved.unrealDesktop ||
            preview.baselineSource !== approved.inputs.sha256) {
          throw new StudioError('Choose a declared portable web export for the source preview.', 409);
        }
        const files = await stageDeclaredSources(job.workspace, project, approved);
        stagedChange = await stageSourceReplacement(project, files, preview, nativeArtifactLimits);
        inputs = { count: files.length, sha256: sourceFilesDigest(files) };
      } else if (testedEditor) {
        const files = await stageEditorProject(job.workspace, project, await realpath(studioState), testedEditor.recipe);
        if (sourceFilesDigest(files) !== testedEditor.report.sourceSha256) {
          throw new StudioError('The workspace no longer matches the tested editor source. Run an editor check on the current project.', 409);
        }
        if (testedEditor.candidate) await stageSourceReplacement(project, files, testedEditor.candidate, nativeArtifactLimits);
        const sha256 = sourceFilesDigest(files);
        if (sha256 !== testedEditor.reference.candidateSha256) {
          throw new StudioError('The staged source does not match the passing editor check.', 409);
        }
        inputs = { count: files.length, sha256 };
      } else if (approved.editorTest) {
        const recipe = approved.editorTest;
        const files = await stageEditorProject(job.workspace, project, studioState, recipe);
        if (sourceFilesDigest(files) !== inputs.sha256) throw new StudioError('The staged source changed after review.', 409);
        if (job.action === 'test') {
          const reportDirectory = join(staging, 'editor-report');
          const report = await editorTests(recipe.engine, reportDirectory).testStaged(project, reportDirectory, files, recipe, env);
          const { outcome, passed, failed, warnings, sha256: reportSha256, testsSha256 } = report;
          if (outcome !== 'passed') throw new Error(`${approved.engine} reported ${failed} failed test(s) in ${recipe.suite}.`);
          await confirm();
          const { engine, version, platform, configSha256 } = approved;
          const editorTest = { engine: recipe.engine, suite: recipe.suite, mode: recipe.mode, passed, warnings, reportSha256, testsSha256,
            ...(report.editorChannel && { editorChannel: report.editorChannel }) };
          return { status: 'completed', answer: `${engine} ${version} passed ${passed} test(s) in ${recipe.suite}.`,
            data: { portableEngine: { kind: 'portable-engine', action: 'test', engine, version, platform, configSha256,
              inputs, editorTest, artifacts: [] } } };
        }
      } else if (stageProject) await stageDeclaredSources(job.workspace, project, approved);
      const probe = approved.probe ? await run(approved.probe, 30_000) : null;
      const checks = [];
      for (const command of approved.commands[job.action]) {
        checks.push(await run(command, (stageProject && !stagedWeb && !replay ? 30 : 10) * 60_000, job.action === 'test'));
        if (approved.unrealDesktop && command.tool === 'unreal-editor') await checkUnrealDesktopAssembly(project, approved.unrealDesktop);
      }
      await confirm();
      if (job.action === 'build' && approved.webExport) {
        if (stagedWeb && sourceFilesDigest(await collectFiles(project, approved.inputPaths)) !== inputs.sha256) {
          throw new StudioError('The export changed a staged input. Keep the reviewed source unchanged throughout the build.', 409);
        }
        if (await realpath(output) !== output) throw new StudioError('The web export folder must stay inside the build staging directory.', 409);
        const provenance = { tool: 'portable', engine: approved.engine, version: approved.version, platform, sourceSha256: inputs.sha256,
          sourceFiles: inputs.count, configSha256: approved.configSha256, probe, checks,
          ...(applied && { from: applied }),
          ...(stagedChange && { stagedChange, baselineSourceSha256: preview.baselineSource }) };
        const browserBuild = await webBuilds.snapshot(output, build => ({ ...build, provenance }));
        return { status: 'completed',
          answer: `Verified ${approved.engine} ${approved.version} and retained ${browserBuild.files.length} browser files for private review.`,
          data: { browserBuild } };
      }
      if (approved.unityDesktop) await removeUnityDebugBackups(output);
      const artifacts = job.action === 'build' ? await collectFiles(output, undefined, platform === 'macos') : [];
      if (job.action === 'build' && !artifacts.some(file => file.bytes > 0 && file.symbolicLink === undefined)) {
        throw new Error('The build placed no package files in {output}.');
      }
      if (approved.unityDesktop) {
        await checkUnityDesktopPackage(output, platform, artifacts);
        await rm(log, { force: true });
      }
      let desktopLauncher;
      if (approved.unrealDesktop) desktopLauncher = await checkUnrealDesktopPackage(output, platform, artifacts, approved.unrealDesktop.project);
      if (stageProject) await rm(project, { recursive: true, force: true });
      if (job.action === 'build' && approved.desktopLauncher) {
        const path = approved.desktopLauncher;
        const file = artifacts.find(artifact => artifact.path === path);
        if (!file?.bytes || (platform !== 'windows' && !file.executable)) {
          throw new Error('The declared desktop launcher is missing or lacks execute permission.');
        }
        const architecture = await inspectDesktopLauncher(platform, join(output, ...fileParts(path))).catch(() => null);
        if (!architecture) throw new Error('The declared desktop launcher must be a valid native executable for the build platform.');
        desktopLauncher = { path, architecture };
        const bundle = platform === 'macos' && macOSAppBundlePath(path);
        if (bundle) {
          const plist = bundle + '/Contents/Info.plist';
          const entry = artifacts.find(file => file.path === plist && file.symbolicLink === undefined);
          if (entry) {
            const { stdout } = await runFile('/usr/bin/plutil', ['-extract', 'CFBundleExecutable', 'raw', '-expect', 'string', '-o', '-',
              join(output, ...fileParts(plist))], { env, timeout: 10_000, maxBuffer: 16 * 1024 }).catch(() => ({ stdout: '' }));
            if (stdout.replace(/\r?\n$/u, '') === basename(path)) desktopLauncher.appBundle = bundle;
          }
        }
      }
      const runtimeStartup = job.action === 'build' && approved.runtimeStartup;
      if (runtimeStartup && !artifacts.some(file => file.path === runtimeStartup.entry && file.bytes > 0 && file.symbolicLink === undefined)) {
        throw new StudioError('The declared runtime entry is missing or empty in the package.', 409);
      }
      const evidence = { kind: 'portable-engine', engine: approved.engine, version: approved.version, platform, action: job.action,
        inputs, configSha256: approved.configSha256, probe, checks, artifacts, ...(desktopLauncher && { desktopLauncher }),
        ...(runtimeStartup && { runtimeStartup }),
        ...(testedEditor && { testedEditor: testedEditor.reference }),
        ...(testedEditor?.batch && { testedEditorBatch: [testedEditor.reference, ...testedEditor.batch.map(member => member.reference)] }),
        ...(approved.unrealDesktop && { unrealDesktop: unrealBuildIdentity(approved.unrealDesktop) }),
        ...(approved.unityDesktop && { unityDesktop: { launcher: unityDesktopTargets[platform].launcher, architecture: 'x64' } }) };
      let outputDirectory;
      if (artifacts.length) {
        await stagePortableLinkPayloads(output, artifacts, platform);
        const final = join(root, job.id);
        await rename(staging, final);
        retained = true;
        outputDirectory = join(final, 'build');
      }
      const answer = [
        approved.engine + ' ' + approved.version + ' · ' + platform,
        probe ? 'Verified version output: ' + probe.line : 'Verified Unreal Engine Build.version: ' + approved.version,
        'Declared source files checked: ' + inputs.count,
        ...(testedEditor ? ['Matched the staged source to the passing editor check.'] : []),
        ...checks.map(check => check.line ? check.tool + ' reported ' + check.line : check.tool + ' exited successfully.'),
        ...(artifacts.length ? ['Checked package files: ' + artifacts.length] : []),
        ...(approved.unityDesktop ? ['Verified the x86-64 player, Unity engine library and game data in the staged build.'] : []),
        ...(desktopLauncher ? ['Verified ' + desktopLauncher.architecture + ' desktop launcher: ' + desktopLauncher.path] : [])
      ].join('\n');
      return { status: 'completed', answer, outputDirectory, data: { portableEngine: evidence,
        ...(testOutputs.length && { testMeasurements: testMeasurements(testOutputs) }) } };
    } finally {
      if (!retained) await rm(staging, { recursive: true, force: true });
    }
  }
  return { ...createLocalWorker({ jobs, perform, clock }), draft, draftUnity, draftUnreal, draftMappedGodotWeb, draftMappedGodotDesktop, draftMappedGodotIOS,
    draftMappedGodotAndroid, draftTestedEditor,
    draftMappedIOSBuild: (workspace, simulator) => draftIOSBuild(workspace, studioState, simulator),
    canBuildTestedEditor: Boolean(studioState), checkProposal, canBuildUnity, canBuildUnreal,
    canBuildWeb: Boolean(webBuilds && tools.size),
    hasPortableTools: tools.size > 0 };
}

export function createPortableResultStore(db, stateDirectory) {
  const completedJobs = `FROM local_job j
    JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
    JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
    WHERE m.project_id = ? AND j.provider IN ('portable-engine', 'network-build') AND j.status = 'completed'
      AND json_extract(j.result, '$.portableEngine.kind') = 'portable-engine'`;
  const complete = `SELECT j.id, j.output_directory, j.result, t.action, m.id AS mission_id, m.title AS mission_title
    ${completedJobs}`;
  const finishedMission = `NOT EXISTS (SELECT 1 FROM mission_task other LEFT JOIN mission_run state ON state.task_id = other.id
        WHERE other.mission_id = m.id AND (state.state IS NULL OR state.state <> 'completed'))`;
  const reviewable = `(${finishedMission} OR EXISTS (
        SELECT 1 FROM revision v WHERE v.project_id = m.project_id AND v.mission_id = m.id
          AND v.id = json_extract(t.input, '$.roundtableDesktopRevision') AND json_extract(v.build_evidence, '$.jobId') = j.id))`;
  const result = ({ result: raw, ...fields }) => ({
    ...managedJobOutput(fields, stateDirectory, 'portable-packages', 'build'), evidence: JSON.parse(raw).portableEngine
  });
  return {
    list(projectId) {
      return db.prepare(`${complete} AND ${finishedMission} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId).map(result);
    },
    get(projectId, id) {
      const item = db.prepare(`${complete} AND j.id = ? AND ${reviewable}`).get(projectId, id);
      if (!item) throw new StudioError('Choose a completed portable pipeline result from this project.', 404);
      return result(item);
    },
    networkSource(projectId, id) {
      const row = db.prepare(`SELECT json_extract(j.input, '$.networkBuild') AS worker, j.workspace
        ${completedJobs} AND j.id = ? AND ${reviewable} AND j.provider = 'network-build' AND j.action = 'build'`).get(projectId, id);
      return row?.worker ? { workspace: row.workspace, mapping: JSON.parse(row.worker) } : null;
    },
    roundtableBuild(projectId, missionId, taskId, revisionId) {
      const item = db.prepare(`${complete} AND m.id = ? AND t.id = ? AND t.action = 'build'
        AND json_extract(t.input, '$.roundtableDesktopRevision') = ?`).get(projectId, missionId, taskId, revisionId);
      return item ? result(item) : null;
    }
  };
}

export async function verifyPortableResult(run, evidence = run.evidence) {
  const { jobId, hostedPackage, ...record } = evidence;
  if ((jobId && jobId !== run.id) || !isDeepStrictEqual(record, run.evidence)) {
    throw new StudioError('The pipeline receipt no longer matches the selected revision.', 409);
  }
  if (!evidence.artifacts.length) return;
  verifyPortableLinks(evidence.artifacts, evidence.platform);
  const files = await collectFiles(run.output_directory).catch(() => null);
  // NTFS cannot preserve Unix permission bits. Keep the reviewed modes in the download metadata.
  const unixModes = evidence.platform !== 'windows' && evidence.networkBuild?.storagePlatform !== 'win32';
  const content = ({ path, bytes, sha256 }) => ({ path, bytes, sha256 });
  const compare = unixModes ? files : files?.map(content);
  const reviewed = unixModes ? evidence.artifacts.map(({ symbolicLink, ...file }) => file) : evidence.artifacts.map(content);
  if (!isDeepStrictEqual(compare, reviewed)) {
    throw new StudioError('Restore the reviewed package files or attach a new build.', 409);
  }
}
