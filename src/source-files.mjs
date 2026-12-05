import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { StudioError } from './studio-fields.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';

export const sourceReviewLimits = { files: 6, pathList: 1500, question: 700, bytes: 12 * 1024 };
export const sourceDigest = bytes => createHash('sha256').update(bytes).digest('hex');
const textFormats = new Set(['.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.java', '.kt', '.kts', '.swift', '.m', '.mm', '.gd', '.gml',
  '.go', '.html', '.css', '.js', '.jsx', '.mjs', '.ts', '.tsx', '.rb', '.rs', '.lua', '.py', '.txt', '.md', '.ini', '.cfg', '.toml',
  '.json', '.xml', '.yaml', '.yml', '.uproject', '.uplugin', '.gdshader', '.shader', '.hlsl', '.glsl', '.frag', '.vert', '.tscn',
  '.tres', '.godot', '.unity', '.prefab', '.asset', '.usda', '.ink', '.yarn']);

export async function readSelected(workspace, paths, editable = false) {
  if (!paths.length || paths.length > sourceReviewLimits.files || new Set(paths).size !== paths.length) {
    throw new StudioError(`Choose one to ${sourceReviewLimits.files} different project files.`);
  }
  const results = [];
  let remaining = sourceReviewLimits.bytes;
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for (const path of paths) {
    const parts = path.split('/');
    if (!textFormats.has(extname(path).toLowerCase()) || parts.some(part => !part || part.startsWith('.') ||
      /[\\:\u0000-\u001f\u007f]/u.test(part))) throw new StudioError('Use relative paths to supported project text files.');
    let handle;
    try {
      const candidate = join(workspace, ...parts);
      const actual = await realpath(candidate);
      if (!inside(workspace, actual) || (editable && actual !== candidate)) throw new Error();
      const file = await regularFile(actual);
      handle = file.handle;
      if (!file.info.size || file.info.size > remaining) throw new Error();
      const chunks = [];
      for await (const chunk of readChunks(handle, 0, file.info.size - 1)) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const source = utf8.decode(bytes);
      const current = await handle.stat();
      if (source.includes('\0') || current.size !== file.info.size || current.ctimeMs !== file.info.ctimeMs ||
        current.mtimeMs !== file.info.mtimeMs || await realpath(candidate) !== actual) throw new Error();
      remaining -= bytes.length;
      results.push({ file: { path, bytes: bytes.length, sha256: sourceDigest(bytes) }, source, actual, mode: file.info.mode & 0o777 });
    } catch {
      throw new StudioError('Select readable UTF-8 text files within this project, up to 12 KiB combined.', 409);
    } finally {
      await handle?.close();
    }
  }
  return results;
}
