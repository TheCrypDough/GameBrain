import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { extname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';
import Busboy from 'busboy';
import yauzl from 'yauzl';
import { required, StudioError } from './studio-fields.mjs';

const fields = new Set(['label', 'notes']);
const invalidUpload = () => new StudioError('Choose one HTML or ZIP browser export and provide its revision label and notes.');
const tooLarge = () => new StudioError('Web builds can contain up to 512 MiB of files.', 413);

export async function receiveWebUpload(request, directory, limit) {
  if (!/^multipart\/form-data(?:;|$)/iu.test(request.headers['content-type'] ?? '')) {
    throw new StudioError('Choose a browser export to upload.', 415);
  }
  const bodyLimit = limit + 32 * 1024;
  if (Number(request.headers['content-length']) > bodyLimit) throw tooLarge();
  let parser;
  try {
    parser = Busboy({ headers: request.headers, defParamCharset: 'utf8',
      limits: { files: 1, fields: 2, parts: 4, fieldSize: 10 * 1024, fileSize: limit + 1 } });
  } catch {
    throw invalidUpload();
  }
  let bytes = 0;
  const bounded = new Transform({
    transform(chunk, _encoding, done) {
      bytes += chunk.length;
      if (bytes > bodyLimit) return done(tooLarge());
      done(null, chunk);
    }
  });
  const data = Object.create(null);
  let upload;
  let writer;
  let problem;
  function stop(error) {
    if (problem) return;
    problem = error;
    queueMicrotask(() => bounded.destroy(error));
  }
  parser.on('field', (name, value, { nameTruncated, valueTruncated }) => {
    if (!fields.has(name) || Object.hasOwn(data, name) || nameTruncated || valueTruncated) stop(invalidUpload());
    else data[name] = value;
  });
  for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit']) parser.on(event, () => stop(invalidUpload()));
  parser.on('file', (name, stream, { filename }) => {
    stream.on('error', stop);
    const extension = extname(filename ?? '').toLowerCase();
    if (name !== 'build' || !['.html', '.zip'].includes(extension)) {
      stream.resume();
      return stop(invalidUpload());
    }
    const path = join(directory, 'upload');
    upload = { path, extension };
    stream.on('limit', () => stop(tooLarge()));
    writer = pipeline(stream, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
    void writer.catch(stop);
  });
  request.on('error', stop);
  try {
    const received = pipeline(bounded, parser);
    if (request.destroyed) stop(invalidUpload());
    else request.pipe(bounded);
    await received;
    await writer;
    if (problem) throw problem;
  } catch (error) {
    if (problem instanceof StudioError) throw problem;
    if (error instanceof StudioError) throw error;
    throw new StudioError('The browser export upload could not be read. Select the file and try again.');
  } finally {
    request.unpipe(bounded);
    request.off('error', stop);
    if (!request.complete) request.resume();
    await writer?.catch(() => {});
  }
  if (!upload) throw invalidUpload();
  return { ...upload, fields: { label: required(data.label, 'Revision label', 80),
    notes: required(data.notes, 'Revision notes', 2400), destination: 'browser' } };
}

function zipPaths(entries, maxEntries, validPath) {
  const paths = new Map();
  for (const entry of entries) {
    const directory = entry.fileName.endsWith('/');
    const type = (entry.externalFileAttributes >>> 16) & 0o170000;
    if ((entry.generalPurposeBitFlag & 1) || (type && type !== (directory ? 0o040000 : 0o100000))) {
      throw new StudioError('Use a ZIP of regular files and folders without encryption.');
    }
    const parts = (directory ? entry.fileName.slice(0, -1) : entry.fileName).split('/');
    if (!validPath(parts)) throw new StudioError('Use ordinary file and folder names in the ZIP.');
    for (const [index] of parts.entries()) {
      const path = parts.slice(0, index + 1).join('/');
      const key = path.toLowerCase();
      const previous = paths.get(key);
      const file = !directory && index === parts.length - 1;
      if (previous && (previous.path !== path || previous.file || file)) {
        throw new StudioError('Use distinct file and folder names in the ZIP.');
      }
      paths.set(key, { path, file });
      if (paths.size > maxEntries) throw new StudioError('Web builds can contain up to 2048 files and folders.', 413);
    }
  }
}

export async function* zipWebFiles(path, maxEntries, validPath) {
  let archive;
  try {
    archive = await yauzl.openPromise(path, { autoClose: false, strictFileNames: true });
    if (archive.entryCount > maxEntries) throw new StudioError('Web builds can contain up to 2048 entries.', 413);
    const entries = [];
    for await (const entry of archive.eachEntry()) entries.push(entry);
    zipPaths(entries, maxEntries, validPath);
    const files = entries.filter(entry => !entry.fileName.endsWith('/'));
    const folder = files[0]?.fileName.split('/')[0];
    const prefix = files.every(entry => entry.fileName.startsWith(folder + '/')) ? folder + '/' : '';
    for (const entry of files) {
      yield { path: entry.fileName.slice(prefix.length), size: entry.uncompressedSize,
        async *chunks() {
          let checksum = 0;
          try {
            for await (const chunk of await archive.openReadStreamPromise(entry)) {
              checksum = crc32(chunk, checksum);
              yield chunk;
            }
          } catch {
            throw new StudioError('A file in the ZIP could not be read.');
          }
          if (checksum !== entry.crc32) throw new StudioError('A file in the ZIP failed its integrity check.');
        } };
    }
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('Choose a readable ZIP browser export.');
  } finally {
    if (archive) {
      const closed = once(archive, 'close');
      archive.close();
      await closed;
    }
  }
}
