import { execFile } from 'node:child_process';
import { mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inspectMedia } from '../../../src/inspect-media.mjs';

const target = process.argv[2];
if (!target) throw new Error('Usage: node fixtures/film/no-light-on-channel-five/render.mjs <output-directory>');
await mkdir(target, { recursive: true });
const output = join(await realpath(target), 'no-light-on-channel-five.mp4');
const captions = fileURLToPath(new URL('./captions.srt', import.meta.url));
const picture = [
  'drawbox=x=80:y=88:w=320:h=94:color=0x243c43:t=fill',
  'drawbox=x=122:y=115:w=38:h=30:color=0x72cbb8:t=fill:enable=between(t\\,0.5\\,1.3)',
  'drawbox=x=181:y=115:w=38:h=30:color=0x72cbb8:t=fill:enable=between(t\\,1.25\\,2.0)',
  'drawbox=x=240:y=115:w=38:h=30:color=0x72cbb8:t=fill:enable=between(t\\,1.95\\,2.7)',
  'fade=t=in:st=0:d=0.3',
  'fade=t=out:st=2.65:d=0.35'
].join(',');

await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', [
  '-n', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x10191e:size=480x270:rate=24:duration=3',
  '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=48000:duration=3', '-i', captions,
  '-vf', picture, '-af', 'volume=0.5,afade=t=in:d=0.3,afade=t=out:st=2.6:d=0.4',
  '-map', '0:v', '-map', '1:a', '-map', '2:s', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
  '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng', '-movflags', '+faststart', '-threads', '2', output
], { timeout: 30_000, maxBuffer: 1024 * 1024, windowsHide: true });

const report = await inspectMedia(output);
const [video, audio, subtitle] = report.streams;
if (report.durationSeconds !== 3 || video?.codec !== 'h264' || video.width !== 480 || video.height !== 270
  || video.frameRate !== '24/1' || audio?.codec !== 'aac' || subtitle?.codec !== 'mov_text' || subtitle.language !== 'eng') {
  throw new Error(`Unexpected delivery manifest: ${JSON.stringify(report)}`);
}
console.log(JSON.stringify(report, null, 2));
