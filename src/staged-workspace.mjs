import { createHash } from 'node:crypto';
import { chmod, mkdir, opendir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { fingerprintFile, saveSnapshot } from './private-media.mjs';
import { applySourceChange } from './source-changes.mjs';
import { StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

export const maxStagedBytes = 512 * 1024 * 1024;
export const maxStagedEntries = 8192;
const defaultStageLimits = { bytes: maxStagedBytes, entries: maxStagedEntries };
export const nativeArtifactLimits = { bytes: 8 * 1024 ** 3, entries: 4096, preserveExecutable: true };
const sizeLabel = bytes => bytes === nativeArtifactLimits.bytes ? '8 GiB' : '512 MiB';
const sortPaths = (left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0;

// A new project directory alone still shares saves through Godot's user://,
// HOME and the platform data directories. Give each local replay its own
// profile. Configured native programs still run with the host user's rights.
export async function freshTestProfile(scratch) {
  const env = {};
  for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'LANG', 'LC_ALL', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  for (const [folder, keys] of [
    ['home', ['HOME', 'USERPROFILE']], ['data', ['APPDATA', 'XDG_DATA_HOME']], ['local', ['LOCALAPPDATA']],
    ['settings', ['XDG_CONFIG_HOME']], ['cache', ['XDG_CACHE_HOME']], ['temp', ['TMP', 'TEMP', 'TMPDIR']]
  ]) {
    const path = join(scratch, folder);
    await mkdir(path, { mode: 0o700 });
    for (const key of keys) env[key] = path;
  }
  return env;
}

export function omitBrowserBuildSource(tool) {
  const excludedFolders = new Set(tool === 'godot' ? ['.git', '.godot', '.gamebrain', 'node_modules'] : ['.git', 'node_modules']);
  const excludedRoot = new Set(tool === 'godot' ? ['dist'] : ['dist', '.gamebrain']);
  return (name, parents) => excludedFolders.has(name) || (!parents.length && excludedRoot.has(name));
}

export function sourceFilesDigest(files) {
  return createHash('sha256').update(JSON.stringify(files)).digest('hex');
}

export async function stageSourceReplacement(directory, files, candidate, limits = defaultStageLimits) {
  const { change, missionId, taskId, baselineSource, earlierHashes = [] } = candidate;
  if (baselineSource && sourceFilesDigest(files) !== baselineSource) {
    throw new Error('The workspace no longer matches the repair baseline. Check the current source before starting another repair.');
  }
  if (!change || earlierHashes.includes(change.resultHash)) throw new Error('The repair produced no new source replacement.');
  const edits = change.changes ?? [change];
  const replacements = edits.map(edit => {
    const file = files.find(entry => entry.path === edit.file.path);
    if (!file || file.sha256 !== edit.file.sha256 || file.bytes !== edit.file.bytes) {
      throw new Error('The source file changed after the proposal. Draft a new source review from the current version.');
    }
    return { original: edit.file, file };
  });
  const bytes = files.reduce((total, entry) => total + entry.bytes, 0) +
    edits.reduce((sum, edit) => sum - edit.file.bytes + edit.resultBytes, 0);
  if (bytes > limits.bytes) throw new Error(`Keep the staged project source within ${sizeLabel(limits.bytes)}.`);
  const { data } = await applySourceChange(directory, change);
  const saved = data.sourceApplied.files ?? [data.sourceApplied.file];
  replacements.forEach(({ file }, index) => Object.assign(file, saved[index]));
  return { missionId, taskId, ...(change.changes ? { files: replacements } : replacements[0]) };
}

export async function stageWorkspace(workspace, staged, studioState, omit, limits = defaultStageLimits) {
  if (workspace === studioState) throw new Error('Keep the Studio data directory separate from the root of this build workspace.');
  const files = [];
  let entries = 0;
  let bytes = 0;
  async function collect(relative) {
    const source = join(workspace, ...relative);
    const target = staged && join(staged, ...relative);
    if (relative.length > 24 || await realpath(source) !== source) throw new Error('Use regular workspace folders up to 24 levels deep.');
    if (target) await mkdir(target, { mode: 0o700 });
    for await (const entry of await opendir(source)) {
      const path = join(source, entry.name);
      if (path === studioState || omit(entry.name, relative)) continue;
      if (++entries > limits.entries) throw new Error(`Keep the build workspace within ${limits.entries} source entries.`);
      const parts = [...relative, entry.name];
      if (entry.isDirectory()) {
        await collect(parts);
        continue;
      }
      if (!entry.isFile()) throw new Error(`Use a regular project source file at ${parts.join('/')}.`);
      const { handle, info } = await regularFile(path);
      try {
        if (bytes + info.size > limits.bytes) throw new Error(`Keep the build source within ${sizeLabel(limits.bytes)}.`);
        const destination = target && join(target, entry.name);
        const saved = destination ? await saveSnapshot(handle, info, destination) : await fingerprintFile(handle, info);
        const mode = limits.preserveExecutable ? info.mode & 0o111 : 0;
        if (destination && mode) await chmod(destination, 0o600 | mode);
        files.push({ path: parts.join('/'), bytes: saved.size, sha256: saved.sha256,
          ...(limits.preserveExecutable && { executable: mode !== 0 }) });
        bytes += saved.size;
      } finally {
        await handle.close();
      }
    }
  }
  await collect([]);
  return files.sort(sortPaths);
}

export async function browserWorkspaceDigest(workspace, studioState, tool, assets = []) {
  const files = await stageWorkspace(workspace, null, studioState, omitBrowserBuildSource(tool));
  for (const asset of assets) files.push({ path: `public/${asset.path}`, bytes: asset.size, sha256: asset.sha256 });
  return sourceFilesDigest(files.sort(sortPaths));
}

export async function fingerprintWorkspace(workspace, studioState, omit) {
  return (await describeWorkspace(workspace, studioState, omit)).sha256;
}

export async function describeWorkspace(workspace, studioState, omit, limits, sharedSource = false) {
  try {
    const files = await stageWorkspace(workspace, null, studioState, omit, limits);
    const sha256 = sourceFilesDigest(files);
    return { sha256, count: files.length, ...(sharedSource && { contentSha256: limits?.preserveExecutable
      ? sourceFilesDigest(files.map(({ executable, ...file }) => file)) : sha256 }) };
  } catch (error) {
    const message = error.code ? 'The workspace changed or contains unreadable source files. Review it before building.' : error.message;
    throw new StudioError(message, 409);
  }
}
