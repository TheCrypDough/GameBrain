import { mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGodotAndroid, readAndroidEmulator } from './godot-android.mjs';
import { buildGodotDesktopRelease } from './godot-release.mjs';
import { godotHeadlessArguments, runGodotSmoke } from './godot-smoke.mjs';
import { readGodotSettings } from './godot-tuning.mjs';
import { checkGodotExportPreset, readGodotExportPlan, runGodot } from './godot-web.mjs';
import { describeWorkspace, omitBrowserBuildSource, sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

export const packageCheckLogLimit = 300;
const omit = omitBrowserBuildSource('godot');
const packagePresets = { windows: 'Windows Desktop', linux: 'Linux Desktop', android: 'Android' };
const presetPlatforms = { windows: 'Windows Desktop', linux: 'Linux', android: 'Android' };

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

export async function freezeGodotPackage({ workspace, platform, preset, expectedLog, executable, scratchRoot, studioState, android, architecture }) {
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
    try {
      expectedVersion = (await runGodot(executable, ['--version'], scratch, 30_000)).trim();
      if (!/^4\.\d+\./u.test(expectedVersion)) throw new Error('Use an installed Godot 4 editor.');
      await checkGodotExportPreset(executable, scratch, workspace, plan.preset, presetPlatforms[platform], architecture);
      if (mobile) plannedEmulator = await readAndroidEmulator(android);
    } catch (error) {
      throw new StudioError(`Godot ${mobile ? 'Android' : 'desktop'} export is unavailable. ${error.message.slice(0, 450)}`, 409);
    }
    const { sha256: sourceSha256, count: sourceFiles } = await describeWorkspace(workspace, await realpath(studioState), omit);
    return { ...plan, expectedLog: mobile ? godotPackageLogLine(expectedLog, 'Expected packaged log line') : plan.startupMarker,
      expectedVersion, sourceSha256, sourceFiles, ...(plannedEmulator && { plannedEmulator }) };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function withStagedGodotProject({ workspace, plan, candidate, executable, scratchRoot, studioState }, check) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-package-'));
  try {
    const project = join(scratch, 'project');
    const files = await stageWorkspace(workspace, project, await realpath(studioState), omit);
    const digest = path => files.find(file => file.path === path)?.sha256;
    if (digest('gamebrain-godot.json') !== plan.settingsHash || digest('export_presets.cfg') !== plan.presetHash) {
      throw new Error('Godot build settings changed after review. Draft the packaged check again.');
    }
    const sourceSha256 = sourceFilesDigest(files);
    if (plan.sourceSha256 && sourceSha256 !== plan.sourceSha256) {
      throw new Error('The Godot source changed after review. Draft a new build or test.');
    }
    const version = (await runGodot(executable, ['--version'], scratch, 30_000)).trim();
    if (plan.expectedVersion && version !== plan.expectedVersion) throw new Error('The installed Godot version differs from the reviewed plan.');
    if (!version || (candidate && version !== candidate.expectedVersion)) {
      throw new Error('The installed Godot version differs from the packaged repair baseline.');
    }
    const stagedChange = candidate && await stageSourceReplacement(project, files, candidate);
    const importLog = await runGodot(executable, [...godotHeadlessArguments(plan.headlessXrOff), '--path', project, '--import'], project, 5 * 60_000);
    return await check({ project, scratch, files, sourceSha256, version, stagedChange, importLog });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export function runGodotSourceCheck(options) {
  const { plan, executable } = options;
  return withStagedGodotProject(options, async ({ project, version, importLog }) => {
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, headlessXrOff: plan.headlessXrOff, executable });
    if (smoke.version !== version) throw new Error('The Godot version changed during the source check.');
    return { ...smoke, importLog };
  });
}

class PackagedCheckFailed extends Error {}

export async function runGodotPackageCheck(options) {
  const { platform, plan, candidate, executable, outputDirectory, android } = options;
  if (plan.platform !== platform && !(plan.platform === 'android' && android)) throw new Error('This packaged check needs its configured platform.');
  return withStagedGodotProject(options, async ({ project, scratch, files, sourceSha256, version, stagedChange }) => {
    const output = join(scratch, 'export');
    let result;
    let manifest;
    try {
      const check = { directory: project, entry: plan.script, outputDirectory: output,
        readyMarker: plan.startupMarker, preset: plan.preset, executable, headlessXrOff: plan.headlessXrOff,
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
        expectedDevice: candidate?.expectedDevice, plannedEmulator: plan.plannedEmulator }) : await buildGodotDesktopRelease(platform, check);
    } catch (error) {
      if (!(error instanceof PackagedCheckFailed)) throw error;
      return { result };
    }
    if (manifest.version !== version) throw new Error('The Godot version changed during the packaged check.');
    await rename(output, outputDirectory);
    return { result, manifest };
  });
}
