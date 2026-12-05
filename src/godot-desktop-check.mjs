import { mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGodotDesktopRelease } from './godot-release.mjs';
import { readGodotSettings } from './godot-tuning.mjs';
import { readGodotExportPlan, runGodot } from './godot-web.mjs';
import { sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const desktopCheckLogLimit = 300;
const excluded = new Set(['.git', '.godot', '.gamebrain', 'node_modules']);
const desktopPresets = { windows: 'Windows Desktop', linux: 'Linux Desktop' };

function logLine(input, label) {
  const line = required(input, label, desktopCheckLogLimit);
  if (/[\u0000-\u001f\u007f]/u.test(line)) throw new StudioError(`${label} must use one line.`);
  return line;
}

export async function draftGodotDesktopCheck(workspace, platform, { preset, expectedLog }) {
  const plan = await readGodotExportPlan(workspace, preset?.trim() || desktopPresets[platform]);
  const settings = await readGodotSettings(workspace);
  if (settings.hash !== plan.settingsHash) throw new StudioError('The Godot settings changed while preparing the check.', 409);
  return { ...plan, platform, expectedLog: logLine(expectedLog, 'Expected packaged log line'),
    startupMarker: logLine(settings.value.startupMarker, 'Godot packaged startup marker') };
}

class PackagedCheckFailed extends Error {}

export async function runGodotDesktopCheck({ workspace, platform, plan, candidate, executable, scratchRoot, studioState, outputDirectory }) {
  if (plan.platform !== platform) throw new Error('This desktop check needs the original operating system.');
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-desktop-'));
  try {
    const project = join(scratch, 'project');
    const output = join(scratch, 'export');
    const files = await stageWorkspace(workspace, project, await realpath(studioState),
      (name, parent) => excluded.has(name) || (!parent.length && name === 'dist'));
    const digest = path => files.find(file => file.path === path)?.sha256;
    if (digest('gamebrain-godot.json') !== plan.settingsHash || digest('export_presets.cfg') !== plan.presetHash) {
      throw new Error('Godot build settings changed after review. Draft the desktop check again.');
    }
    const sourceSha256 = sourceFilesDigest(files);
    const version = (await runGodot(executable, ['--version'], scratch, 30_000)).trim();
    if (!version || (candidate && version !== candidate.expectedVersion)) {
      throw new Error('The installed Godot version differs from the desktop repair baseline.');
    }
    const stagedChange = candidate && await stageSourceReplacement(project, files, candidate);
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000);
    let result;
    let manifest;
    try {
      manifest = await buildGodotDesktopRelease(platform, { directory: project, entry: plan.script, outputDirectory: output,
        readyMarker: plan.startupMarker, preset: plan.preset, executable,
        inspectBoot({ text, ready, errors }) {
          const lines = text.split(/\r?\n/u);
          const observed = lines.includes(plan.expectedLog);
          const outcome = ready && !errors && observed ? 'passed' : 'failed';
          result = { outcome, version, platform, sourceSha256, candidateSha256: sourceFilesDigest(files),
            expectedLog: plan.expectedLog, ready, observed, errors, log: text.trim().slice(-3000),
            ...(stagedChange && { stagedChange }) };
          if (outcome === 'failed') throw new PackagedCheckFailed();
        } });
    } catch (error) {
      if (!(error instanceof PackagedCheckFailed)) throw error;
      return { result };
    }
    if (manifest.version !== version) throw new Error('The Godot version changed during the desktop check.');
    await rename(output, outputDirectory);
    return { result, manifest };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
