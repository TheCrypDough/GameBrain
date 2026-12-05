import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { StudioError } from './studio-fields.mjs';

const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

export function inside(directory, file) {
  const path = relative(directory, file);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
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
