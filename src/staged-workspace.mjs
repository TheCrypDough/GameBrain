import { mkdir, opendir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { saveSnapshot } from './private-media.mjs';
import { regularFile } from './studio-files.mjs';

export const maxStagedBytes = 512 * 1024 * 1024;
export const maxStagedEntries = 8192;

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
