import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readlink } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

export const releaseManifestName = 'gamebrain-release.json';
export const releaseManifestText = manifest => `${JSON.stringify(manifest, null, 2)}\n`;

export async function exportedFiles(output, { skipManifest = false, allowLinks = false } = {}) {
  const entries = await readdir(output, { recursive: true, withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = relative(output, file).split(sep).join('/');
    if (skipManifest && path === releaseManifestName) continue;
    if (allowLinks && entry.isSymbolicLink()) {
      const symbolicLink = await readlink(file);
      files.push({ path, bytes: Buffer.byteLength(symbolicLink), sha256: createHash('sha256').update(symbolicLink).digest('hex'), symbolicLink });
      continue;
    }
    if (!entry.isFile()) throw new Error('The export contains an entry that is not a regular file.');
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const chunk of createReadStream(file)) {
      hash.update(chunk);
      bytes += chunk.length;
    }
    files.push({ path, bytes, sha256: hash.digest('hex') });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}
