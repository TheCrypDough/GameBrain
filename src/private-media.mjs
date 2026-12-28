import { createHash } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { readChunks, regularFile } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

const fileIdentity = info => [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':');

export async function fingerprintFile(handle, info) {
  const hash = createHash('sha256');
  for await (const chunk of readChunks(handle, 0, info.size - 1)) hash.update(chunk);
  if (fileIdentity(await handle.stat()) !== fileIdentity(info)) throw new StudioError('The source file changed during review.', 409);
  return { size: info.size, sha256: hash.digest('hex') };
}

export async function saveSnapshot(handle, info, path) {
  const sink = await open(path, 'wx', 0o600);
  const hash = createHash('sha256');
  async function* importChunks() {
    for await (const chunk of readChunks(handle, 0, info.size - 1)) {
      hash.update(chunk);
      yield chunk;
    }
  }
  try {
    try {
      await sink.writeFile(importChunks());
      await sink.sync();
    } finally {
      await sink.close();
    }
    if (fileIdentity(await handle.stat()) !== fileIdentity(info)) throw new StudioError('The source file changed during import.', 409);
    return { size: info.size, sha256: hash.digest('hex') };
  } catch (error) {
    await unlink(path);
    throw error;
  }
}

export function byteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/iu.exec(value ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [, first, last] = match;
  if (!first) return Number(last) > 0 ? { start: Math.max(0, size - Number(last)), end: size - 1 } : false;
  const start = Number(first);
  const end = last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : false;
}

export function createPrivateStreamer() {
  const verified = new Map();

  async function confirmDigest(path, handle, info, digest) {
    if (!digest) return;
    const identity = fileIdentity(info);
    const key = `${path}:${digest}`;
    if (verified.get(key) === identity) return;
    const hash = createHash('sha256');
    for await (const chunk of readChunks(handle, 0, info.size - 1)) hash.update(chunk);
    if (hash.digest('hex') !== digest || fileIdentity(await handle.stat()) !== identity) {
      throw new StudioError('The stored file no longer matches this version.', 409);
    }
    if (verified.size >= 512) verified.delete(verified.keys().next().value);
    verified.set(key, identity);
  }

  async function openVerified({ path, size, digest }) {
    const { handle, info } = await regularFile(path).catch(() => { throw new StudioError('The stored file is unavailable.', 404); });
    try {
      if (info.size !== size) throw new StudioError('The stored file no longer matches this version.', 409);
      await confirmDigest(path, handle, info, digest);
      return { handle, info };
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async function stream(request, response, { path, size, digest, type, disposition }, recheck) {
    const { handle } = await openVerified({ path, size, digest });
    try {
      // An approval can be withdrawn while the first request checks the file.
      recheck?.();
      const range = request.method === 'GET' && !request.headers['if-range'] ? byteRange(request.headers.range, size) : null;
      response.setHeader('Accept-Ranges', 'bytes');
      response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      if (range === false) {
        response.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return response.end();
      }
      const { start, end } = range ?? { start: 0, end: size - 1 };
      if (range) response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      if (disposition) response.setHeader('Content-Disposition', disposition);
      response.writeHead(range ? 206 : 200, { 'Content-Type': type, 'Content-Length': end - start + 1 });
      if (request.method === 'HEAD') return response.end();
      await pipeline(readChunks(handle, start, end), response);
    } finally {
      await handle.close();
    }
  }
  stream.withVerified = async (input, use) => {
    const { handle, info } = await openVerified(input);
    try { return await use(handle, info); }
    finally { await handle.close(); }
  };
  stream.verify = input => stream.withVerified(input, () => {});
  stream.verifiedChunks = async function* (input) {
    const { handle } = await openVerified(input);
    const hash = createHash('sha256');
    try {
      for await (const chunk of readChunks(handle, 0, input.size - 1)) {
        hash.update(chunk);
        yield chunk;
      }
      if (hash.digest('hex') !== input.digest) throw new StudioError('The stored file changed during export.', 409);
    } finally {
      await handle.close();
    }
  };
  return stream;
}
