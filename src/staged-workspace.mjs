import { createHash } from 'node:crypto';
import { mkdir, opendir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { saveSnapshot } from './private-media.mjs';
import { applySourceChange } from './source-changes.mjs';
import { regularFile } from './studio-files.mjs';

export const maxStagedBytes = 512 * 1024 * 1024;
export const maxStagedEntries = 8192;

export function sourceFilesDigest(files) {
  return createHash('sha256').update(JSON.stringify(files)).digest('hex');
}

export async function stageSourceReplacement(directory, files, candidate) {
  const { change, missionId, taskId, baselineSource, earlierHashes = [] } = candidate;
  if (baselineSource && sourceFilesDigest(files) !== baselineSource) {
    throw new Error('The workspace no longer matches the browser repair baseline. Build and test the current source before starting another repair.');
  }
  if (!change || earlierHashes.includes(change.resultHash)) throw new Error('The repair produced no new source replacement.');
  const file = files.find(entry => entry.path === change.file.path);
  if (!file || file.sha256 !== change.file.sha256 || file.bytes !== change.file.bytes) {
    throw new Error('The source file changed after the proposal. Draft a new source review from the current version.');
  }
  const bytes = files.reduce((total, entry) => total + entry.bytes, 0) - file.bytes + change.resultBytes;
  if (bytes > maxStagedBytes) throw new Error('Keep the browser build source within 512 MiB.');
  const { data } = await applySourceChange(directory, change);
  Object.assign(file, data.sourceApplied.file);
  return { missionId, taskId, original: change.file, file };
}

export async function stageWorkspace(workspace, staged, studioState, omit) {
  if (workspace === studioState) throw new Error('Keep the Studio data directory separate from the root of this build workspace.');
  const files = [];
  let entries = 0;
  let bytes = 0;
  async function copy(relative) {
    const source = join(workspace, ...relative);
    const target = join(staged, ...relative);
    if (relative.length > 24 || await realpath(source) !== source) throw new Error('Use regular workspace folders up to 24 levels deep.');
    await mkdir(target, { mode: 0o700 });
    for await (const entry of await opendir(source)) {
      const path = join(source, entry.name);
      if (path === studioState || omit(entry.name, relative)) continue;
      if (++entries > maxStagedEntries) throw new Error('Keep the build workspace within 8192 source entries.');
      const parts = [...relative, entry.name];
      if (entry.isDirectory()) {
        await copy(parts);
        continue;
      }
      if (!entry.isFile()) throw new Error(`Use a regular project source file at ${parts.join('/')}.`);
      const { handle, info } = await regularFile(path);
      try {
        if (bytes + info.size > maxStagedBytes) throw new Error('Keep the build source within 512 MiB.');
        const saved = await saveSnapshot(handle, info, join(target, entry.name));
        files.push({ path: parts.join('/'), bytes: saved.size, sha256: saved.sha256 });
        bytes += saved.size;
      } finally {
        await handle.close();
      }
    }
  }
  await copy([]);
  return files.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
}
