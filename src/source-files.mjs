import { createHash } from 'node:crypto';
import { lstat, opendir, realpath } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { StudioError } from './studio-fields.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';

export const sourceReviewLimits = { files: 6, pathList: 1500, question: 700, bytes: 12 * 1024 };
export const sourceDigest = bytes => createHash('sha256').update(bytes).digest('hex');
const textFormats = new Set(['.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.java', '.kt', '.kts', '.swift', '.m', '.mm', '.gd', '.gml',
  '.go', '.html', '.css', '.js', '.jsx', '.mjs', '.ts', '.tsx', '.rb', '.rs', '.lua', '.py', '.txt', '.md', '.ini', '.cfg', '.toml',
  '.json', '.xml', '.yaml', '.yml', '.uproject', '.uplugin', '.gdshader', '.shader', '.hlsl', '.glsl', '.frag', '.vert', '.tscn',
  '.tres', '.godot', '.unity', '.prefab', '.asset', '.usda', '.ink', '.yarn']);

const pickerExcluded = new Set(['node_modules', 'dist', 'build', 'coverage', 'intermediate', 'deriveddatacache', '__pycache__']);
const visibleName = name => name && name.trim() === name && !name.startsWith('.') &&
  !/[\\:\p{Cc}\p{Cf}]/u.test(name) && !pickerExcluded.has(name.toLowerCase());

// Only inspect metadata in the one directory the signed-in creator opened.
export async function listSourceFolder(workspace, folder = '') {
  const parts = folder ? folder.split('/') : [];
  if (folder.length > sourceReviewLimits.pathList || !parts.every(visibleName)) {
    throw new StudioError('Choose a visible project folder.');
  }
  const directory = join(workspace, ...parts);
  const entries = [];
  let scanned = 0;
  try {
    if ((folder && !inside(workspace, directory)) || await realpath(directory) !== directory) throw new Error();
    const before = await lstat(directory);
    if (!before.isDirectory()) throw new Error();
    for await (const item of await opendir(directory)) {
      if (++scanned > 256) break;
      const { name } = item;
      const path = folder ? folder + '/' + name : name;
      if (!visibleName(name) || path.length > sourceReviewLimits.pathList || item.isSymbolicLink()) continue;
      if (item.isDirectory()) entries.push({ name, folder: true });
      else if (item.isFile() && textFormats.has(extname(name).toLowerCase())) {
        const info = await lstat(join(directory, name)).catch(() => null);
        if (info?.isFile() && info.size && info.size <= sourceReviewLimits.bytes) entries.push({ name, bytes: info.size });
      }
    }
    const after = await lstat(directory);
    if (before.ino !== after.ino || before.dev !== after.dev || await realpath(directory) !== directory) throw new Error();
  } catch {
    throw new StudioError('This folder is unavailable. Open a folder inside the project workspace.', 409);
  }
  entries.sort((a, b) => Number(!!b.folder) - Number(!!a.folder) || a.name.localeCompare(b.name, 'en'));
  return { folder, entries, truncated: scanned > 256 };
}

// Only collect metadata. The owner sees and can change the list before submission.
export async function suggestSourceFiles(workspace) {
  const folders = [''];
  const candidates = [];
  const ignore = /^(?:vendor|packages|plugins|addons|tools|generated|library|logs|temp|obj|bin|target|tests?|specs?|scripts?[-_]build)$/iu;
  for (let i = 0; i < folders.length && i < 12; i++) {
    const folder = folders[i];
    const listing = await listSourceFolder(workspace, folder);
    for (const { name, bytes } of listing.entries) {
      const path = folder ? folder + '/' + name : name;
      if (!bytes) {
        if (folders.length < 12 && folder.split('/').length <= 2 && !ignore.test(name)) folders.push(path);
        continue;
      }
      if (!/\.(?:[cm]?js|jsx|ts|tsx|css|html|gd|gdshader|tscn|tres|cs|cpp|h|hpp|lua|gml|rs|swift|kt|java|py|ink|yarn|json)$/iu.test(name) ||
          /(?:^|[.\-_])(?:gamebrain|config|export|setup|server|main_process|smoke|build|test|spec|lock|package|min)(?:[.\-_]|$)/iu.test(name) ||
          /secret|token|password|credential|private|auth|api[-_]?key/iu.test(path)) continue;
      if (/\.json$/iu.test(name) && !/tuning|level|story|dialogue|gameplay|balance|settings-game/iu.test(name)) continue;
      const rank = /game|play|rule|hud|menu|scene|level|tuning|dialogue|input|control|score/iu.test(name) ? 0 : 1;
      candidates.push({ path, bytes, rank });
    }
  }
  const files = [];
  let total = 0;
  let length = 0;
  for (const { path, bytes } of candidates.sort((a, b) => a.rank - b.rank || a.bytes - b.bytes || a.path.localeCompare(b.path, 'en'))) {
    if (total + bytes > sourceReviewLimits.bytes || length + path.length + 2 > sourceReviewLimits.pathList) continue;
    files.push({ path, bytes });
    total += bytes;
    length += path.length + 2;
    if (files.length === sourceReviewLimits.files) break;
  }
  return { files, total };
}

export async function readSelected(workspace, paths, editable = false, team = false) {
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
      if (!file.info.size || file.info.size > remaining || (team && file.info.nlink !== 1)) throw new Error();
      const chunks = [];
      for await (const chunk of readChunks(handle, 0, file.info.size - 1)) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const source = utf8.decode(bytes);
      const current = await handle.stat();
      if (source.includes('\0') || current.size !== file.info.size || current.ctimeMs !== file.info.ctimeMs ||
        current.mtimeMs !== file.info.mtimeMs || await realpath(candidate) !== actual) throw new Error();
      if (!team) remaining -= bytes.length;
      results.push({ file: { path, bytes: bytes.length, sha256: sourceDigest(bytes) }, source, actual, mode: file.info.mode & 0o777 });
    } catch {
      throw new StudioError(team ? 'Assign regular UTF-8 project files without links, up to 12 KiB each.'
        : 'Select readable UTF-8 text files within this project, up to 12 KiB combined.', 409);
    } finally {
      await handle?.close();
    }
  }
  return results;
}
