import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, rename, rm } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { StudioError } from './studio-fields.mjs';

const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

export function packageZipMode(file, executable = file.executable) {
  if (file.symbolicLink !== undefined) return 0o120777;
  return executable ? 0o100755 : 0o100644;
}

export function inside(directory, file) {
  const path = relative(directory, file);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function assertPortablePaths(files) {
  const seen = new Map();
  for (const { path } of files) {
    const parts = path.split('/');
    for (let length = 1; length <= parts.length; length++) {
      const part = parts[length - 1];
      if (!part || /[\x00-\x1f\x7f\\:<>"|?*]|[. ]$/u.test(part)
          || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu.test(part)) {
        throw new StudioError('The build contains a filename that cannot be extracted on Windows.', 409);
      }
      const name = parts.slice(0, length).join('/');
      const key = name.normalize('NFC').toLowerCase();
      const entry = { name, file: length === parts.length };
      if (seen.has(key) && !isDeepStrictEqual(seen.get(key), entry)) {
        throw new StudioError('The build contains conflicting portable paths.', 409);
      }
      seen.set(key, entry);
    }
  }
}

export function managedJobOutput(job, stateDirectory, folder, ...subdirectories) {
  if (!stateDirectory || !job.output_directory || !/^[a-f0-9]{64}$/u.test(job.id)) return job;
  const parts = [folder, job.id, ...subdirectories];
  const saved = job.output_directory.replaceAll('\\', '/');
  if (!saved.endsWith('/' + parts.join('/'))) return job;
  return { ...job, output_directory: join(stateDirectory, ...parts) };
}

export async function regularFile(path) {
  const before = await lstat(path);
  if (!before.isFile()) throw new Error('Expected a regular file');
  const handle = await open(path, readFlags);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.dev !== before.dev || info.ino !== before.ino) throw new Error('File changed');
    return { handle, info };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

export async function* readChunks(handle, start, end) {
  for (let offset = start; offset <= end;) {
    const buffer = Buffer.allocUnsafe(Math.min(64 * 1024, end - offset + 1));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
    if (!bytesRead) throw new StudioError('The file changed while reading.', 409);
    yield buffer.subarray(0, bytesRead);
    offset += bytesRead;
  }
}

export async function readProviderKey(path, provider, pattern = /^[a-zA-Z0-9_-]{10,255}$/u) {
  let handle;
  try {
    const file = await regularFile(path);
    handle = file.handle;
    if (file.info.size < 10 || file.info.size > 256 || (process.getuid && process.getuid() !== file.info.uid) ||
      (process.platform !== 'win32' && (file.info.mode & 0o077))) throw new Error();
    const bytes = [];
    for await (const chunk of readChunks(handle, 0, file.info.size - 1)) bytes.push(chunk);
    const key = Buffer.concat(bytes).toString('utf8').trim();
    if (!pattern.test(key)) throw new Error();
    return key;
  } catch {
    throw new Error(`Use a readable, owner-only ${provider} key file.`);
  } finally {
    await handle?.close();
  }
}

export async function prepareProjectFile(path, bytes, mode, verify) {
  const temporary = join(dirname(path), `.gamebrain-${randomUUID()}${verify ? extname(path) : '.tmp'}`);
  const handle = await open(temporary, 'wx', mode);
  try {
    try {
      await handle.writeFile(bytes);
      if (process.platform !== 'win32') await handle.chmod(mode);
      await handle.sync();
    } finally {
      await handle.close();
    }
    const evidence = await verify?.(temporary);
    return { evidence, commit: () => rename(temporary, path), discard: () => rm(temporary, { force: true }) };
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function replaceProjectFile(path, bytes, mode, confirm, verify) {
  const pending = await prepareProjectFile(path, bytes, mode, verify);
  try {
    await confirm();
    await pending.commit();
    return pending.evidence;
  } finally {
    await pending.discard();
  }
}
