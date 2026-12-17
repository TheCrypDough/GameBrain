import { mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGodotAndroid, readAndroidEmulator } from './godot-android.mjs';
import { godotAppleTemplate, godotAppleTemplatePath } from './godot-apple-template.mjs';
import { buildGodotDesktopRelease, godotMacAppBundle } from './godot-release.mjs';
import { godotHeadlessArguments, runGodotSmoke } from './godot-smoke.mjs';
import { readGodotSettings } from './godot-tuning.mjs';
import { checkGodotExportPreset, readGodotExportPlan, runGodot } from './godot-web.mjs';
import { appleWorkerEnvironment, iosBundleId } from './ios-simulator.mjs';
import { describeWorkspace, freshTestProfile, omitBrowserBuildSource, sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

export const packageCheckLogLimit = 300;
const omit = omitBrowserBuildSource('godot');
const packagePresets = { windows: 'Windows Desktop', linux: 'Linux Desktop', macos: 'macOS', android: 'Android' };
const presetPlatforms = { windows: 'Windows Desktop', linux: 'Linux', macos: 'macOS', android: 'Android' };
const macIdentityPrefix = 'GameBrain macOS export identity: ';

async function readMacExport(executable, scratch, project, preset, nativeArchitecture, env, stagedTemplate) {
  const log = await checkGodotExportPreset(executable, scratch, project, preset, 'macOS', nativeArchitecture, env, stagedTemplate);
  const line = log.split(/\r?\n/u).find(value => value.startsWith(macIdentityPrefix));
  const { bundleId, title, architecture } = line ? JSON.parse(line.slice(macIdentityPrefix.length)) : {};
  if (!iosBundleId.test(bundleId ?? '') || bundleId.length > 255 || typeof title !== 'string' || !['arm64', 'x86_64', 'universal'].includes(architecture)) {
    throw new Error('Choose a valid macOS bundle identifier and Godot project name.');
  }
  // Match Godot's safe application filename for the inner executable.
  const trimmed = (title || 'Unnamed').trim();
  const executableName = trimmed === '.' ? 'dot' : trimmed === '..' ? 'twodots' : trimmed.replace(/[\/:*?"<>|\\]/gu, '-').replace(/\.+$/u, '');
  if (!executableName || executableName.length > 255 || /[\x00-\x1f\x7f]| $/u.test(executableName)) {
    throw new Error('Use a Godot project name that produces a usable macOS executable filename.');
  }
  return { bundleId, appBundle: godotMacAppBundle, launcher: `${godotMacAppBundle}/Contents/MacOS/${executableName}`,
    architecture: architecture === 'x86_64' ? 'x64' : architecture };
}

export function godotPackageLogLine(input, label) {
  const line = required(input, label, packageCheckLogLimit);
  if (/[\u0000-\u001f\u007f]/u.test(line)) throw new StudioError(`${label} must use one line.`);
  return line;
}

async function godotPackagePlan(workspace, platform, preset) {
  const plan = await readGodotExportPlan(workspace, preset?.trim() || packagePresets[platform]);
  const settings = await readGodotSettings(workspace);
  if (settings.hash !== plan.settingsHash) throw new StudioError('The Godot settings changed while preparing the check.', 409);
  const { headlessXrOff } = settings.value;
  if (headlessXrOff !== undefined && typeof headlessXrOff !== 'boolean') throw new StudioError('Set headlessXrOff to true or false.');
  return { ...plan, platform, startupMarker: godotPackageLogLine(settings.value.startupMarker, 'Godot packaged startup marker'),
    ...(platform !== 'android' && headlessXrOff && { headlessXrOff }) };
}

export async function draftGodotPackageCheck(workspace, platform, { preset, expectedLog }) {
  return { ...await godotPackagePlan(workspace, platform, preset), expectedLog: godotPackageLogLine(expectedLog, 'Expected packaged log line') };
}

export async function freezeGodotPackage({ workspace, platform, preset, expectedLog, executable, scratchRoot, studioState, android, architecture, macOSTemplate,
  playerApplicationId }) {
  const plan = await godotPackagePlan(workspace, platform, preset);
  const mobile = platform === 'android';
  const project = await regularFile(join(workspace, 'project.godot')).catch(() => null);
  if (!project) throw new StudioError('Choose a scoped Godot project with a project.godot file.', 409);
  await project.handle.close();
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-package-preset-'));
  try {
    let expectedVersion;
    let plannedEmulator;
    let macOS;
    try {
      const env = platform === 'macos' ? appleWorkerEnvironment() : undefined;
      expectedVersion = (await runGodot(executable, ['--version'], scratch, 30_000, env)).trim();
      if (!/^4\.\d+\./u.test(expectedVersion)) throw new Error('Use an installed Godot 4 editor.');
      if (platform === 'macos') {
        const identity = await readMacExport(executable, scratch, workspace, plan.preset, architecture, env);
        const path = godotAppleTemplatePath(expectedVersion, 'macos', macOSTemplate);
        macOS = { ...identity, nativeArchitecture: architecture, template: { path, ...await godotAppleTemplate(path, 'macOS') } };
      } else {
        await checkGodotExportPreset(executable, scratch, workspace, plan.preset, presetPlatforms[platform], architecture);
      }
      if (mobile) plannedEmulator = await readAndroidEmulator(android);
      if (mobile && playerApplicationId && !['arm64-v8a', 'x86_64'].includes(plannedEmulator.abi)) {
        throw new Error('Choose an arm64-v8a or x86_64 emulator for this player.');
      }
    } catch (error) {
      throw new StudioError(`Godot ${mobile ? 'Android' : 'desktop'} export is unavailable. ${error.message.slice(0, 450)}`, 409);
    }
    const { sha256: sourceSha256, count: sourceFiles } = await describeWorkspace(workspace, await realpath(studioState), omit);
    return { ...plan, expectedLog: mobile && !playerApplicationId ? godotPackageLogLine(expectedLog, 'Expected packaged log line') : plan.startupMarker,
      ...(mobile && playerApplicationId && { playerApplicationId }),
      expectedVersion, sourceSha256, sourceFiles, ...(plannedEmulator && { plannedEmulator }), ...(macOS && { macOS }) };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function withStagedGodotProject({ workspace, plan, candidate, executable, scratchRoot, studioState,
  sourceOmit = omit, sourceLimits, environment, freshProfile }, check) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-package-'));
  try {
    const project = join(scratch, 'project');
    const files = await stageWorkspace(workspace, project, await realpath(studioState), sourceOmit, sourceLimits);
    const digest = path => files.find(file => file.path === path)?.sha256;
    if (digest('gamebrain-godot.json') !== plan.settingsHash || digest('export_presets.cfg') !== plan.presetHash) {
      throw new Error('Godot build settings changed after review. Draft the packaged check again.');
    }
    const sourceSha256 = sourceFilesDigest(files);
    if (plan.sourceSha256 && sourceSha256 !== plan.sourceSha256) {
      throw new Error('The Godot source changed after review. Draft a new build or test.');
    }
    const env = freshProfile ? await freshTestProfile(scratch) : environment ?? (plan.macOS ? appleWorkerEnvironment() : undefined);
    const version = (await runGodot(executable, ['--version'], scratch, 30_000, env)).trim();
    if (plan.expectedVersion && version !== plan.expectedVersion) throw new Error('The installed Godot version differs from the reviewed plan.');
    if (!version || (candidate && version !== candidate.expectedVersion)) {
      throw new Error('The installed Godot version differs from the packaged repair baseline.');
    }
    const stagedChange = candidate && await stageSourceReplacement(project, files, candidate);
    const importLog = await runGodot(executable, [...godotHeadlessArguments(plan.headlessXrOff), '--path', project, '--import'], project, 5 * 60_000, env);
    return await check({ project, scratch, files, sourceSha256, version, stagedChange, importLog, env });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

// Record the inputs seen at the start of a regular smoke test. A replay can
// then use the same staging checks as an export without requiring a preset.
export async function smokeInputs(workspace, studioState, settingsHash, script) {
  const files = await stageWorkspace(workspace, null, await realpath(studioState), omit);
  const hash = path => files.find(file => file.path === path)?.sha256;
  if (hash('gamebrain-godot.json') !== settingsHash || !hash('project.godot')) {
    throw new StudioError('The project settings changed while recording the smoke test.', 409);
  }
  return { sourceSha256: sourceFilesDigest(files), sourceFiles: files.length, settingsHash, script,
    ...(hash('export_presets.cfg') && { presetHash: hash('export_presets.cfg') }) };
}

export function runGodotSourceCheck(options) {
  const { plan, executable } = options;
  return withStagedGodotProject(options, async ({ project, version, importLog, env }) => {
    // Only a replay of a standalone smoke test may force the simulation rate.
    // A reviewed export or editor operation retains the project's normal clock.
    if (options.freshProfile) {
      const { value, hash } = await readGodotSettings(project);
      if (hash !== plan.settingsHash || value.smokeFixedFps !== plan.fixedFps || (value.smokeScript ?? '').trim() !== plan.script) {
        throw new Error('The staged smoke settings differ from the reviewed test.');
      }
    }
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, headlessXrOff: plan.headlessXrOff,
      fixedFps: options.freshProfile ? plan.fixedFps : undefined, executable, env });
    if (smoke.version !== version) throw new Error('The Godot version changed during the source check.');
    return { ...smoke, importLog };
  });
}

class PackagedCheckFailed extends Error {}

export async function runGodotPackageCheck(options) {
  const { platform, plan, candidate, executable, outputDirectory, android } = options;
  if (plan.platform !== platform && !(plan.platform === 'android' && android)) throw new Error('This packaged check needs its configured platform.');
  return withStagedGodotProject(options, async ({ project, scratch, files, sourceSha256, version, stagedChange, env }) => {
    const output = join(scratch, 'export');
    let result;
    let manifest;
    try {
      if (plan.macOS) {
        const stagedTemplate = join(scratch, 'macos.zip');
        const template = await godotAppleTemplate(plan.macOS.template.path, 'macOS', stagedTemplate);
        if (template.sha256 !== plan.macOS.template.sha256 || template.size !== plan.macOS.template.size) {
          throw new Error('The macOS Godot template changed after review.');
        }
        const identity = await readMacExport(executable, scratch, project, plan.preset, plan.macOS.nativeArchitecture, env, stagedTemplate);
        if (Object.entries(identity).some(([key, value]) => plan.macOS[key] !== value)) throw new Error('The staged macOS identity changed.');
      }
      const check = { directory: project, entry: plan.script, outputDirectory: output,
        readyMarker: plan.startupMarker, preset: plan.preset, executable, headlessXrOff: plan.headlessXrOff, macOS: plan.macOS, env,
        inspectBoot({ text, ready, errors, device }) {
          const lines = text.split(/\r?\n/u);
          const observed = lines.includes(plan.expectedLog);
          const outcome = ready && !errors && observed ? 'passed' : 'failed';
          result = { outcome, version, platform: plan.platform, sourceSha256, candidateSha256: sourceFilesDigest(files),
            expectedLog: plan.expectedLog, ready, observed, errors, log: text.trim().slice(-3000),
            ...(device && { android: { ...device, serial: android.serial } }),
            ...(stagedChange && { stagedChange }) };
          if (outcome === 'failed') throw new PackagedCheckFailed();
        } };
      manifest = plan.platform === 'android' ? await buildGodotAndroid({ ...check, tools: android, expectedLog: plan.expectedLog,
        expectedDevice: candidate?.expectedDevice, plannedEmulator: plan.plannedEmulator,
        expectedApplicationId: plan.playerApplicationId, playerFiles: files }) : await buildGodotDesktopRelease(platform, check);
    } catch (error) {
      if (!(error instanceof PackagedCheckFailed)) throw error;
      return { result };
    }
    if (manifest.version !== version) throw new Error('The Godot version changed during the packaged check.');
    await rename(output, outputDirectory);
    return { result, manifest };
  });
}
