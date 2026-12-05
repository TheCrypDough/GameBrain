import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, rename, rm } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { StudioError } from './studio-fields.mjs';

const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

export function inside(directory, file) {
  const path = relative(directory, file);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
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

export async function replaceProjectFile(path, bytes, mode, confirm, verify) {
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
    await confirm();
    await rename(temporary, path);
    return evidence;
  } finally {
    await rm(temporary, { force: true });
  }
}
