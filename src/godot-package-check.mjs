import { mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGodotAndroid } from './godot-android.mjs';
import { buildGodotDesktopRelease } from './godot-release.mjs';
import { readGodotSettings } from './godot-tuning.mjs';
import { readGodotExportPlan, runGodot } from './godot-web.mjs';
import { sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const packageCheckLogLimit = 300;
const excluded = new Set(['.git', '.godot', '.gamebrain', 'node_modules']);
const packagePresets = { windows: 'Windows Desktop', linux: 'Linux Desktop', android: 'Android' };

function logLine(input, label) {
  const line = required(input, label, packageCheckLogLimit);
  if (/[\u0000-\u001f\u007f]/u.test(line)) throw new StudioError(`${label} must use one line.`);
  return line;
}

export async function draftGodotPackageCheck(workspace, platform, { preset, expectedLog }) {
  const plan = await readGodotExportPlan(workspace, preset?.trim() || packagePresets[platform]);
  const settings = await readGodotSettings(workspace);
  if (settings.hash !== plan.settingsHash) throw new StudioError('The Godot settings changed while preparing the check.', 409);
  return { ...plan, platform, expectedLog: logLine(expectedLog, 'Expected packaged log line'),
    startupMarker: logLine(settings.value.startupMarker, 'Godot packaged startup marker') };
}

class PackagedCheckFailed extends Error {}

export async function runGodotPackageCheck({ workspace, platform, plan, candidate, executable, scratchRoot, studioState, outputDirectory, android }) {
  if (plan.platform !== platform && !(plan.platform === 'android' && android)) throw new Error('This packaged check needs its configured platform.');
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-package-'));
  try {
    const project = join(scratch, 'project');
    const output = join(scratch, 'export');
    const files = await stageWorkspace(workspace, project, await realpath(studioState),
      (name, parent) => excluded.has(name) || (!parent.length && name === 'dist'));
    const digest = path => files.find(file => file.path === path)?.sha256;
    if (digest('gamebrain-godot.json') !== plan.settingsHash || digest('export_presets.cfg') !== plan.presetHash) {
      throw new Error('Godot build settings changed after review. Draft the packaged check again.');
    }
    const sourceSha256 = sourceFilesDigest(files);
    const version = (await runGodot(executable, ['--version'], scratch, 30_000)).trim();
    if (!version || (candidate && version !== candidate.expectedVersion)) {
      throw new Error('The installed Godot version differs from the packaged repair baseline.');
    }
    const stagedChange = candidate && await stageSourceReplacement(project, files, candidate);
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000);
    let result;
    let manifest;
    try {
      const check = { directory: project, entry: plan.script, outputDirectory: output,
        readyMarker: plan.startupMarker, preset: plan.preset, executable,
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
        expectedDevice: candidate?.expectedDevice }) : await buildGodotDesktopRelease(platform, check);
    } catch (error) {
      if (!(error instanceof PackagedCheckFailed)) throw error;
      return { result };
    }
    if (manifest.version !== version) throw new Error('The Godot version changed during the packaged check.');
    await rename(output, outputDirectory);
    return { result, manifest };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
