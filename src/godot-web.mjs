import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { promisify } from 'node:util';
import { runGodotSmoke } from './godot-smoke.mjs';
import { readGodotSettings } from './godot-tuning.mjs';
import { describeWorkspace, omitBrowserBuildSource, sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readChunks, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const presetFile = 'export_presets.cfg';
const settingsFile = 'gamebrain-godot.json';
const presetCheckMarker = 'GameBrain verified the Godot export preset.';
const outputFiles = ['index.html', 'index.js', 'index.wasm', 'index.pck'];
const omit = omitBrowserBuildSource('godot');

export function godotRepairFile(path, smoke) {
  if (typeof path !== 'string' || !/\.(?:gd|tscn|tres|gdshader|json)$/iu.test(path)) {
    throw new StudioError('Choose one Godot script, scene, resource, shader or JSON data file.');
  }
  if ([settingsFile, posix.normalize(smoke.replaceAll('\\', '/')).toLowerCase()].includes(path.toLowerCase())) {
    throw new StudioError('Choose a gameplay source file outside the Godot smoke test and build settings.');
  }
  return path;
}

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

export async function runGodot(executable, args, directory, timeout, env) {
  const { stdout, stderr } = await execute(executable, args, { cwd: directory, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env });
  const errors = /^(?:SCRIPT ERROR|ERROR):/mu;
  if (errors.test(stdout) || errors.test(stderr)) throw new Error([stderr.trim(), stdout.trim()].filter(Boolean).join('\n').slice(0, 3500));
  return stdout;
}

export async function freezeGodotWeb({ workspace, preset, scratchRoot, studioState, executable }) {
  const plan = await draftGodotWeb(workspace, { preset });
  const project = await regularFile(join(workspace, 'project.godot')).catch(() => null);
  if (!project) throw new StudioError('Choose a scoped Godot project with a project.godot file.', 409);
  await project.handle.close();
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-preset-'));
  try {
    let expectedVersion;
    try {
      expectedVersion = (await runGodot(executable, ['--version'], scratch, 30_000)).trim();
      if (!/^4\.\d+\./u.test(expectedVersion)) throw new Error('Use an installed Godot 4 editor.');
      await checkGodotExportPreset(executable, scratch, workspace, plan.preset, 'Web');
    } catch (error) {
      throw new StudioError(`Godot Web is unavailable. ${error.message.slice(0, 450)}`, 409);
    }
    const { sha256: sourceSha256, count: sourceFiles } = await describeWorkspace(workspace, await realpath(studioState), omit);
    return { ...plan, expectedVersion, sourceSha256, sourceFiles };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function checkGodotExportPreset(executable, scratch, project, preset, platform, profile, env, stagedTemplate) {
  const checks = join(scratch, 'checks');
  await mkdir(checks);
  await writeFile(join(checks, 'project.godot'), 'config_version=5\n');
  await copyFile(new URL('./godot-export-preset-check.gd', import.meta.url), join(checks, 'preset-check.gd'));
  const log = await runGodot(executable, ['--headless', '--path', checks, '--script', 'res://preset-check.gd',
    '--', join(project, presetFile), preset, platform, ...(profile ? [profile] : []), ...(stagedTemplate ? [stagedTemplate] : [])], checks, 30_000, env).catch(error => {
    const diagnostic = [error.stderr?.trim(), error.stdout?.trim()].filter(Boolean).join('\n');
    throw new Error(diagnostic || error.message, { cause: error });
  });
  if (!log.split(/\r?\n/u).includes(presetCheckMarker)) throw new Error('Godot did not verify the selected export preset.');
  return log;
}

export async function buildGodotWeb({ workspace, plan, candidate, browserSource, scratchRoot, studioState, executable, webBuilds }) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(await realpath(scratchRoot), 'godot-web-'));
  try {
    const project = join(scratch, 'project');
    const output = join(scratch, 'export');
    const files = await stageWorkspace(workspace, project, await realpath(studioState), omit);
    if (plan.sourceSha256 && sourceFilesDigest(files) !== plan.sourceSha256) {
      throw new Error('The Godot source changed after the production roundtable was started. Start a new roundtable.');
    }
    const digest = path => files.find(file => file.path === path)?.sha256;
    if (digest(presetFile) !== plan.presetHash || digest(settingsFile) !== plan.settingsHash) {
      throw new Error('Godot build settings changed after review. Draft the Web build again.');
    }
    const stagedChange = candidate && await stageSourceReplacement(project, files, candidate);
    const sourceSha256 = sourceFilesDigest(files);
    if (browserSource?.sourceSha256 && sourceSha256 !== browserSource.sourceSha256) {
      throw new Error('The working source no longer matches the passing browser repair. Review the workspace before rebuilding.');
    }
    const expectedVersion = plan.expectedVersion ?? candidate?.expectedVersion;
    const versionError = browserSource?.candidateRevisionId ? 'The installed Godot version differs from the passing repair.'
      : plan.expectedVersion ? 'The installed Godot version differs from the production roundtable.'
      : 'The installed Godot version differs from the browser repair baseline.';
    if (expectedVersion && (await runGodot(executable, ['--version'], scratch, 30_000)).trim() !== expectedVersion) {
      throw new Error(versionError);
    }
    await checkGodotExportPreset(executable, scratch, project, plan.preset, 'Web');
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000);
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, executable });
    if (expectedVersion && smoke.version !== expectedVersion) throw new Error(versionError);
    await mkdir(output);
    await runGodot(executable, ['--headless', '--path', project, '--export-release', plan.preset, join(output, 'index.html')],
      project, 5 * 60_000);
    const provenance = { tool: 'godot', version: smoke.version, preset: plan.preset, sourceFiles: files.length,
      sourceSha256, presetSha256: plan.presetHash, smoke: smoke.resource,
      ...(stagedChange && { stagedChange }), ...(browserSource && { from: browserSource }) };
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
