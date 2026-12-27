import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { multipart, readUpload } from './media-upload.mjs';
import { required, StudioError } from './studio-fields.mjs';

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
