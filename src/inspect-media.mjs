import { execFile } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const duration = value => value != null && Number.isFinite(Number(value)) ? Number(value) : null;

function displayRotation(stream) {
  const degrees = Number(stream.side_data_list?.find(track => track.rotation != null)?.rotation ?? stream.tags?.rotate);
  return Number.isFinite(degrees) && degrees % 360 ? { rotation: degrees % 360 } : {};
}

export async function inspectMedia(file, { executable = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe', formatWhitelist, colorTags = false, signal } = {}) {
  const input = await realpath(file);
  if (!(await stat(input)).isFile()) throw new Error('Select a local media file.');
  const args = ['-v', 'error', '-protocol_whitelist', 'file',
    ...(formatWhitelist ? ['-format_whitelist', formatWhitelist] : []), '-show_format', '-show_streams', '-of', 'json', '-i', input];
  const { stdout } = await execute(executable, args, { signal, timeout: 30_000, maxBuffer: 1024 * 1024, windowsHide: true });
  const { streams, format } = JSON.parse(stdout);
  return {
    container: format.format_name,
    durationSeconds: duration(format.duration),
    streams: streams.filter(stream => ['video', 'audio', 'subtitle'].includes(stream.codec_type)).map(stream => ({
      track: stream.index,
      type: stream.codec_type,
      codec: stream.codec_name,
      ...(stream.codec_type === 'video' && { width: stream.width, height: stream.height, frameRate: stream.avg_frame_rate,
        ...displayRotation(stream),
        ...colorTags && { colorTags: {
          matrix: stream.color_space, transfer: stream.color_transfer, primaries: stream.color_primaries
        } },
        frameCount: Number(stream.nb_frames) || null, startSeconds: duration(stream.start_time), durationSeconds: duration(stream.duration) }),
      ...(stream.codec_type === 'audio' && { channels: stream.channels, sampleRate: Number(stream.sample_rate) || null,
        startSeconds: duration(stream.start_time), durationSeconds: duration(stream.duration) }),
      language: stream.tags?.language ?? null
    }))
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error('Usage: npm run inspect-media -- <file>');
    console.log(JSON.stringify(await inspectMedia(file), null, 2));
  } catch (error) {
    console.error(error.stderr?.trim() || error.message);
    process.exitCode = 1;
  }
}
