import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
export const gameplayLimits = { bytes: 32 * 1024 * 1024, seconds: 30, recordingSeconds: 25 };
const demuxers = { 'video/mp4': 'mov', 'video/webm': 'matroska,webm' };
const maxPixels = 16 * 1024 * 1024;

const invalid = () => new StudioError('Choose a readable MP4 or WebM clip up to 30 seconds.');
const oversized = () => new StudioError('Gameplay footage can be up to 32 MiB.', 413);

async function recordUpload(request, path) {
  let size = 0;
  const hash = createHash('sha256');
  const sink = await open(path, 'wx', 0o600);
  try {
    await sink.writeFile((async function* () {
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > gameplayLimits.bytes) throw oversized();
        hash.update(chunk);
        yield chunk;
      }
    })());
    if (!request.complete || !size) throw invalid();
    return hash.digest('hex');
  } finally {
    await sink.close();
    if (!request.complete) request.resume();
  }
}

export function createGameplayIntake({ scratchRoot, libraryFiles, executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
  probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  let receiving = false;
  return async function receive(request, save) {
    const type = (request.headers['content-type'] ?? '').split(';', 1)[0];
    if (!Object.hasOwn(demuxers, type)) throw new StudioError('Upload an MP4 or WebM clip.', 415);
    if (Number(request.headers['content-length']) > gameplayLimits.bytes) throw oversized();
    if (receiving) throw new StudioError('Another gameplay clip is processing. Try again after it finishes.', 409);
    receiving = true;
    let scratch;
    try {
      await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
      scratch = await mkdtemp(join(scratchRoot, 'footage-'));
      const input = join(scratch, 'upload');
      const output = join(scratch, 'gameplay.mp4');
      const inputSha256 = await recordUpload(request, input);
      let media;
      try {
        media = await inspectMedia(input, { executable: probe, formatWhitelist: demuxers[type] });
      } catch (error) {
        if (error.code === 'ENOENT') throw new StudioError('Install FFmpeg and ffprobe on the Studio host to save footage.', 409);
        throw new StudioError('The uploaded file could not be read as an MP4 or WebM clip.');
      }
      const pictures = media.streams.filter(stream => stream.type === 'video');
      const [picture] = pictures;
      if (pictures.length !== 1 || !picture.width || !picture.height || picture.width * picture.height > maxPixels ||
          media.durationSeconds > gameplayLimits.seconds + 0.05) throw invalid();
      try {
        await execute(executable, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-abort_on', 'empty_output',
          '-protocol_whitelist', 'file', '-format_whitelist', demuxers[type], '-max_alloc', String(128 * 1024 * 1024),
          '-max_pixels', String(maxPixels), '-threads', '2', '-i', input, '-map', '0:v:0', '-map', '0:a:0?',
          '-map_metadata', '-1', '-map_chapters', '-1', '-t', String(gameplayLimits.seconds + 0.25), '-filter_threads', '1',
          '-vf', "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30",
          '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-pix_fmt', 'yuv420p', '-maxrate', '4M', '-bufsize', '8M',
          '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', '-fs', String(gameplayLimits.bytes), output],
        { timeout: 60_000, maxBuffer: 64 * 1024, windowsHide: true });
      } catch (error) {
        if (error.code === 'ENOENT') throw new StudioError('Install FFmpeg and ffprobe on the Studio host to save footage.', 409);
        throw new StudioError('The uploaded video could not be decoded.');
      }
      const normalized = await inspectMedia(output, { executable: probe, formatWhitelist: 'mov' }).catch(() => null);
      const video = normalized?.streams.find(stream => stream.type === 'video');
      if (video?.codec !== 'h264' || !video.durationSeconds || video.durationSeconds > gameplayLimits.seconds + 0.05) {
        throw new StudioError('The saved clip could not be verified within the 30-second limit.');
      }
      const { handle, info } = await regularFile(output);
      try {
        if (info.size >= gameplayLimits.bytes) throw oversized();
        return await libraryFiles.retainRender(handle, info, { id: randomUUID(), type: 'video/mp4' },
          snapshot => save(snapshot, { inputSha256, durationSeconds: video.durationSeconds }), 'gameplay.mp4');
      } finally { await handle.close(); }
    } finally {
      try { if (scratch) await rm(scratch, { recursive: true, force: true }); }
      finally { receiving = false; }
    }
  };
}
