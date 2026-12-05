import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { required, StudioError } from './studio-fields.mjs';

const maxBytes = 512 * 1024 * 1024;
const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
const types = new Map([['.mp4', 'video/mp4'], ['.webm', 'video/webm']]);
const mediaId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

function inside(directory, file) {
  const path = relative(directory, file);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function regularFile(path) {
  const before = await lstat(path);
  if (!before.isFile()) throw new Error('Expected a regular media file');
  const handle = await open(path, readFlags);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.dev !== before.dev || info.ino !== before.ino) throw new Error('Media file changed');
    return { handle, info };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

function byteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/iu.exec(value ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [, first, last] = match;
  if (!first) return Number(last) > 0 ? { start: Math.max(0, size - Number(last)), end: size - 1 } : false;
  const start = Number(first);
  const end = last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : false;
}

async function* readChunks(handle, start, end) {
  for (let offset = start; offset <= end;) {
    const buffer = Buffer.allocUnsafe(Math.min(64 * 1024, end - offset + 1));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
    if (!bytesRead) throw new StudioError('The preview file changed while reading.', 409);
    yield buffer.subarray(0, bytesRead);
    offset += bytesRead;
  }
}

export function createReviewMedia({ sourceDirectory, storageDirectory }) {
  if (sourceDirectory !== undefined && !isAbsolute(sourceDirectory)) {
    throw new Error('Set GAMEBRAIN_REVIEW_SOURCE_DIR to an absolute path.');
  }

  async function openSource(input) {
    if (!sourceDirectory) throw new StudioError('Local preview import is unavailable on this host.');
    const file = required(input, 'Preview file', 2048);
    const parts = file.split('/');
    const type = types.get(extname(file).toLowerCase());
    if (!type || /[\\:\0]/u.test(file) || parts.some(part => !part || part === '.' || part === '..')) {
      throw new StudioError('Choose an MP4 or WebM file within the host preview source folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path)) throw new Error('Preview file is outside the source folder');
      return { ...await regularFile(path), type };
    } catch {
      throw new StudioError('Choose a readable file inside the host preview source folder.');
    }
  }

  return {
    canImport: sourceDirectory !== undefined,
    async attach(input, save) {
      const { handle, info, type } = await openSource(input);
      let target;
      let retained = false;
      try {
        if (info.size < 12 || info.size > maxBytes) throw new StudioError('Preview videos must be at most 512 MiB.');
        const signature = Buffer.alloc(12);
        await handle.read(signature, 0, signature.length, 0);
        const matchesType = type === 'video/mp4' ? signature.toString('ascii', 4, 8) === 'ftyp'
          : signature.readUInt32BE(0) === 0x1a45dfa3;
        if (!matchesType) throw new StudioError('Use a video file matching its MP4 or WebM extension.');

        await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
        const id = randomUUID();
        const path = join(storageDirectory, id);
        const sink = await open(path, 'wx', 0o600);
        target = path;
        const hash = createHash('sha256');
        const size = info.size;
        async function* importChunks() {
          for await (const chunk of readChunks(handle, 0, size - 1)) {
            hash.update(chunk);
            yield chunk;
          }
        }
        try {
          await sink.writeFile(importChunks());
          await sink.sync();
        } finally {
          await sink.close();
        }
        const after = await handle.stat();
        if (after.size !== size || after.mtimeMs !== info.mtimeMs || after.ctimeMs !== info.ctimeMs) {
          throw new StudioError('The preview file changed during import.', 409);
        }
        const result = save({ id, type, size, sha256: hash.digest('hex') });
        retained = true;
        return result;
      } finally {
        await handle.close();
        if (target && !retained) await unlink(target);
      }
    },
    async serve(request, response, media) {
      if (!media || !mediaId.test(media.id) || !['video/mp4', 'video/webm'].includes(media.type)) {
        throw new StudioError('This revision has no private preview.', 404);
      }
      let opened;
      try { opened = await regularFile(join(storageDirectory, media.id)); } catch {
        throw new StudioError('The stored preview is unavailable.', 404);
      }
      const { handle, info } = opened;
      try {
        if (info.size !== media.size) throw new StudioError('The stored preview no longer matches this revision.', 409);
        const size = info.size;
        const range = request.method === 'GET' && !request.headers['if-range'] ? byteRange(request.headers.range, size) : null;
        response.setHeader('Accept-Ranges', 'bytes');
        response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        if (range === false) {
          response.writeHead(416, { 'Content-Range': `bytes */${size}` });
          return response.end();
        }
        const { start, end } = range ?? { start: 0, end: size - 1 };
        if (range) response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
        response.writeHead(range ? 206 : 200, { 'Content-Type': media.type, 'Content-Length': end - start + 1 });
        if (request.method === 'HEAD') return response.end();
        await pipeline(readChunks(handle, start, end), response);
      } finally {
        await handle.close();
      }
    }
  };
}
