import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { finished, pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import Busboy from 'busboy';
import { required, StudioError } from './studio-fields.mjs';

const maxMedia = 128 * 1024 * 1024;
const maxMetadata = 256 * 1024;
const decode = promisify(execFile);
const video = ['-map', '0:v:0', '-map', '0:a:0?'];
const mp4 = { demuxer: 'mov', map: video };
const flowFormats = {
  '.mp4': mp4,
  '.jpg': { demuxer: 'jpeg_pipe', map: ['-map', '0:v:0'], suffix: ['-frames:v', '1'] },
  '.jpeg': { demuxer: 'jpeg_pipe', map: ['-map', '0:v:0'], suffix: ['-frames:v', '1'] },
  '.wav': { demuxer: 'wav', map: ['-map', '0:a:0'] }
};
const intakeFields = ['title', 'credit', 'rights'];
const playthroughVideo = ['-map', '0:V:0', '-map', '0:a:0?'];
const flowProfile = { name: 'Google Flow', scratchPrefix: 'flow-', formats: flowFormats, fields: new Set(intakeFields),
  metadata: true, selection: 'Choose one Flow media file and its optional matching metadata file.',
  size: 'Flow imports support media up to 128 MiB and metadata up to 256 KiB.' };
const genieProfile = { name: 'Project Genie', scratchPrefix: 'genie-',
  formats: { '.mp4': { demuxer: 'mov', map: playthroughVideo }, '.webm': { demuxer: 'matroska', map: playthroughVideo } },
  fields: new Set([...intakeFields, 'source']), metadata: false, selection: 'Choose one Project Genie MP4 or WebM playthrough.',
  size: 'Project Genie imports support playthroughs up to 128 MiB.' };

function multipart(request, profile) {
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

async function readUpload(request, parser, directory, profile) {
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

async function checkMetadata(media, metadata) {
  if (!metadata) return;
  if (metadata.filename !== media.filename.slice(0, -media.ext.length) + '_metadata.json') {
    throw new StudioError('Select the metadata JSON with the same Flow media ID as the selected file.');
  }
  try {
    const raw = await readFile(metadata.path);
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
  } catch {
    throw new StudioError('Select a valid Google Flow metadata JSON file.');
  }
}

export function createFlowIntake(options) {
  return createMediaIntake(options, flowProfile);
}

export function createGenieIntake(options) {
  return createMediaIntake(options, genieProfile);
}

function createMediaIntake({ scratchRoot, ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg' }, profile) {
  let importing = false;
  return {
    async ready() {
      return decode(ffmpeg, ['-version'], { timeout: 5000, windowsHide: true }).then(() => true, () => false);
    },
    async receive(request, retain) {
      if (importing) {
        request.resume();
        throw new StudioError(`Another ${profile.name} import is in progress. Retry after it finishes.`, 409);
      }
      importing = true;
      let directory;
      try {
        const parser = multipart(request, profile);
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        directory = await mkdtemp(join(scratchRoot, profile.scratchPrefix));
        const { media, metadata, input } = await readUpload(request, parser, directory, profile);
        input.title = required(input.title, 'Asset title', 120);
        await checkMetadata(media, metadata);
        const format = profile.formats[media.ext];
        try {
          await decode(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-abort_on', 'empty_output',
            '-protocol_whitelist', 'file', '-max_alloc', '134217728', '-max_pixels', '16777216', '-threads', '2',
            '-f', format.demuxer, '-i', media.path, ...format.map, ...(format.suffix ?? []), '-f', 'null', '-'],
          { timeout: 70_000, maxBuffer: 256 * 1024, windowsHide: true });
        } catch (error) {
          if (error.code === 'ENOENT') throw new StudioError(`Install FFmpeg on the Studio host to import ${profile.name} media.`, 409);
          throw new StudioError('The uploaded media did not decode as the selected video, image, or sound format.');
        }
        return await retain(input, media, metadata);
      } finally {
        try { if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
        finally { importing = false; if (!request.complete) request.resume(); }
      }
    }
  };
}
