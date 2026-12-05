import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { runGodotSmoke } from './godot-smoke.mjs';
import { readGodotSettings } from './godot-tuning.mjs';
import { sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readChunks, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const presetFile = 'export_presets.cfg';
const settingsFile = 'gamebrain-godot.json';
const presetCheckMarker = 'GameBrain verified the Godot Web preset.';
const excluded = new Set(['.git', '.godot', '.gamebrain', 'node_modules']);
const outputFiles = ['index.html', 'index.js', 'index.wasm', 'index.pck'];

export async function readGodotExportPlan(workspace, preset) {
  const selected = required(preset, 'Godot export preset', 100);
  if (/[\x00-\x1f\x7f]/u.test(selected)) throw new StudioError('Enter the preset name on one line.');
  let handle;
  try {
    const settings = await readGodotSettings(workspace);
    const script = required(settings.value.smokeScript, 'Godot smoke script', 500);
    const file = await regularFile(join(workspace, presetFile));
    handle = file.handle;
    if (!file.info.size || file.info.size > 1024 * 1024) throw new Error('Invalid settings size.');
    const hash = createHash('sha256');
    for await (const chunk of readChunks(handle, 0, file.info.size - 1)) hash.update(chunk);
    const after = await handle.stat();
    if (after.size !== file.info.size || after.mtimeMs !== file.info.mtimeMs || after.ctimeMs !== file.info.ctimeMs) {
      throw new Error('The export presets changed during review.');
    }
    return { preset: selected, script, settingsHash: settings.hash, presetHash: hash.digest('hex') };
  } catch {
    throw new StudioError('Provide readable gamebrain-godot.json settings and export_presets.cfg in the scoped Godot project.', 409);
  } finally {
    await handle?.close();
  }
}

export function draftGodotWeb(workspace, { preset }) {
  return readGodotExportPlan(workspace, preset ?? 'Web');
}

export async function runGodot(executable, args, directory, timeout) {
  const { stdout, stderr } = await execute(executable, args, { cwd: directory, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
  const errors = /^(?:SCRIPT ERROR|ERROR):/mu;
  if (errors.test(stdout) || errors.test(stderr)) throw new Error([stderr.trim(), stdout.trim()].filter(Boolean).join('\n').slice(0, 3500));
  return stdout;
}

async function checkPreset(executable, scratch, project, preset) {
  const checks = join(scratch, 'checks');
  await mkdir(checks);
  await writeFile(join(checks, 'project.godot'), 'config_version=5\n');
  await copyFile(new URL('./godot-web-preset-check.gd', import.meta.url), join(checks, 'preset-check.gd'));
  const log = await runGodot(executable, ['--headless', '--path', checks, '--script', 'res://preset-check.gd',
    '--', join(project, presetFile), preset], checks, 30_000);
  if (!log.split(/\r?\n/u).includes(presetCheckMarker)) throw new Error('Godot did not verify the selected Web export preset.');
}

export async function buildGodotWeb({ workspace, plan, candidate, scratchRoot, studioState, executable, webBuilds }) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-web-'));
  try {
    const project = join(scratch, 'project');
    const output = join(scratch, 'export');
    const files = await stageWorkspace(workspace, project, await realpath(studioState),
      (name, parents) => excluded.has(name) || (!parents.length && name === 'dist'));
    const digest = path => files.find(file => file.path === path)?.sha256;
    if (digest(presetFile) !== plan.presetHash || digest(settingsFile) !== plan.settingsHash) {
      throw new Error('Godot build settings changed after review. Draft the Web build again.');
    }
    const stagedChange = candidate && await stageSourceReplacement(project, files, candidate);
    if (candidate?.expectedVersion && (await runGodot(executable, ['--version'], scratch, 30_000)).trim() !== candidate.expectedVersion) {
      throw new Error('The installed Godot version differs from the browser repair baseline.');
    }
    await checkPreset(executable, scratch, project, plan.preset);
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000);
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, executable });
    if (candidate?.expectedVersion && smoke.version !== candidate.expectedVersion) {
      throw new Error('The Godot version changed during the browser repair.');
    }
    await mkdir(output);
    await runGodot(executable, ['--headless', '--path', project, '--export-release', plan.preset, join(output, 'index.html')],
      project, 5 * 60_000);
    const provenance = { tool: 'godot', version: smoke.version, preset: plan.preset, sourceFiles: files.length,
      sourceSha256: sourceFilesDigest(files), presetSha256: plan.presetHash, smoke: smoke.resource,
      ...(stagedChange && { stagedChange }) };
    return await webBuilds.snapshot(output, build => {
      if (!outputFiles.every(path => build.files.some(file => file.path === path && file.bytes > 0))) {
        throw new Error('Godot did not export the required HTML, loader, WebAssembly and project pack.');
      }
      return { ...build, provenance };
    });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
