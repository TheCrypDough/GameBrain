import { createWriteStream } from 'node:fs';
import { extname, join } from 'node:path';
import { finished, pipeline } from 'node:stream/promises';
import Busboy from 'busboy';
import { StudioError } from './studio-fields.mjs';

const maxMedia = 128 * 1024 * 1024;
const maxMetadata = 256 * 1024;

// One bounded stream into a fresh private workspace. The field name is
// fixed here and only the approved extension can reach the disk path.
export function multipart(request, profile) {
  if (!/^multipart\/form-data(?:;|$)/iu.test(request.headers['content-type'] ?? '')) {
    throw new StudioError(`Choose a file to upload from the ${profile.name} form.`, 415);
  }
  if (Number(request.headers['content-length']) > maxMedia + (profile.metadata ? maxMetadata : 0) + 16 * 1024) {
    throw new StudioError(profile.size, 413);
  }
  try {
    return Busboy({ headers: request.headers, preservePath: true, defParamCharset: 'utf8',
      limits: { fileSize: maxMedia + 1, files: profile.metadata ? 2 : 1, fields: profile.fields.size,
        parts: 6, fieldNameSize: 32, fieldSize: 2048 } });
  } catch {
    throw new StudioError(`The ${profile.name} upload form was malformed.`);
  }
}

export async function readUpload(request, parser, directory, profile) {
  if (request.destroyed && !request.complete) throw new StudioError(`The ${profile.name} upload was interrupted. Select the files and retry.`);
  const input = Object.create(null);
  const parts = Object.create(null);
  const writers = [];
  let problem;
  function reject(error) {
    if (problem) return;
    problem = error;
    queueMicrotask(() => parser.destroy(error));
  }
  const invalid = () => new StudioError(profile.selection);
  const tooLarge = () => new StudioError(profile.size, 413);
  parser.on('field', (name, value, { nameTruncated, valueTruncated }) => {
    if (!profile.fields.has(name) || Object.hasOwn(input, name) || nameTruncated || valueTruncated) reject(invalid());
    else input[name] = value;
  });
  parser.on('filesLimit', () => reject(invalid()));
  parser.on('fieldsLimit', () => reject(invalid()));
  parser.on('partsLimit', () => reject(invalid()));
  parser.on('file', (name, stream, { filename }) => {
    stream.on('error', reject);
    if (profile.metadata && name === 'metadata' && !filename && !parts.metadata) return stream.resume();
    const ext = typeof filename === 'string' ? extname(filename).toLowerCase() : '';
    const matches = name === 'media' ? Object.hasOwn(profile.formats, ext) : profile.metadata && name === 'metadata' && ext === '.json';
    if (!matches || parts[name] || !filename || filename.length > 180 || filename.startsWith('.') ||
        /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(filename)) {
      stream.resume();
      return reject(invalid());
    }
    const path = join(directory, name + ext);
    parts[name] = { path, filename, ext };
    const limit = name === 'media' ? maxMedia : maxMetadata;
    stream.on('limit', () => reject(tooLarge()));
    const writer = pipeline(stream, async function* (chunks) {
      let size = 0;
      for await (const chunk of chunks) {
        size += chunk.length;
        if (size > limit) {
          const error = tooLarge();
          reject(error);
          throw error;
        }
        yield chunk;
      }
    }, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
    writers.push(writer);
    void writer.catch(reject);
  });
  const done = finished(parser, { cleanup: true });
  const onError = error => reject(error);
  request.on('error', onError);
  try {
    request.pipe(parser);
    await done;
    await Promise.all(writers);
    if (problem) throw problem;
  } catch (failure) {
    const error = problem ?? failure;
    if (error instanceof StudioError) throw error;
    throw new StudioError(`The ${profile.name} upload could not be read. Select the files and retry.`);
  } finally {
    request.unpipe(parser);
    request.off('error', onError);
    if (!request.complete) request.resume();
    await Promise.allSettled(writers);
  }
  if (!parts.media) throw invalid();
  return { input, ...parts };
}
