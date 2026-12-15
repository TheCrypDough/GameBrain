import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { stageSettings } from './animatic.mjs';
import { inspectMedia } from './inspect-media.mjs';
import { frameCue, rate, stageSound } from './stage-sound.mjs';
import { saveSnapshot } from './private-media.mjs';

const fps = 24;
export async function renderStage(shots, format, work, { executablePath, filename = 'stage',
  executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  if (!['portrait', 'landscape'].includes(format) || !shots.length || shots.length > 12) throw new Error('Invalid animatic.');
  const sequence = shots.map(shot => {
    if (!Number.isInteger(shot.seconds)) throw new Error('Invalid shot duration.');
    return stageSettings({ ...shot, seconds: String(shot.seconds) });
  });
  const tall = format === 'portrait';
  const pcm = join(work, filename + '.pcm'), clip = join(work, filename + '.mp4');
  await writeFile(pcm, Buffer.concat(sequence.map(shot => Buffer.from(stageSound(shot).buffer))));
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ path: fileURLToPath(new URL('./stage-scene.js', import.meta.url)) });
    async function* picture() {
      for (const shot of sequence) {
        for (let i = 0; i < fps * shot.seconds; i++) {
          const jpeg = await page.evaluate(args => window.stagePicture(...args).toDataURL('image/jpeg', .95).split(',')[1],
            [shot, i / fps, tall]);
          yield Buffer.from(jpeg, 'base64');
        }
      }
    }
    const ffmpeg = spawn(executable, [
      '-v', 'error', '-nostdin', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', pcm, '-c:v', 'libx264', '-threads', '2',
      '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', clip
    ], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 120000 + 30000 * sequence.length });
    const done = once(ffmpeg, 'close');
    try {
      const [[code]] = await Promise.all([done, pipeline(picture(), ffmpeg.stdin)]);
      if (code !== 0) throw new Error('Encoding the animated storyboard failed.');
    } finally {
      if (ffmpeg.exitCode === null) ffmpeg.kill();
      await done;
    }
  } finally {
    await browser.close();
  }
  return checkStage(clip, tall, sequence, probe);
}

// The creator chose a change to the sound only. Keep the original encoded
// picture, even when the host's browser or fonts have changed since then.
export async function retimeStage(picture, shots, scratch, { ffmpeg, probe, reviewMedia }) {
  if (shots.length !== 1) throw new Error('Choose one rehearsal scene.');
  const [shot] = shots;
  const precise = frameCue(shot.cue, shot.seconds);
  const settings = stageSettings({ ...shot, seconds: String(shot.seconds), cue: precise ? 'start' : shot.cue });
  if (precise) settings.cue = shot.cue;
  const source = join(scratch, 'picture.mp4'), pcm = join(scratch, 'timing.pcm'), clip = join(scratch, 'take.mp4');
  const saved = await reviewMedia.withVerified(picture, (handle, info) => saveSnapshot(handle, info, source));
  if (saved.sha256 !== picture.sha256 || saved.size !== picture.size) throw new Error('The recorded scene changed.');
  await writeFile(pcm, Buffer.from(stageSound(settings).buffer));
  await ffmpeg(['-protocol_whitelist', 'file', '-f', 'mov', '-i', source,
    '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', pcm,
    '-map', '0:v:0', '-map', '1:a:0', '-map_metadata', '-1', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', clip]);
  return checkStage(clip, false, [settings], probe);
}

async function checkStage(clip, tall, sequence, probe) {
  const report = await inspectMedia(clip, { executable: probe, formatWhitelist: 'mov' });
  const [video, audio] = report.streams;
  const duration = sequence.reduce((n, shot) => n + shot.seconds, 0);
  if (video?.codec !== 'h264' || video.width !== (tall ? 720 : 1280) || video.height !== (tall ? 1280 : 720) ||
      video.frameRate !== '24/1' || audio?.codec !== 'aac' || report.durationSeconds !== duration ||
      video.durationSeconds !== duration || Math.abs(audio.durationSeconds - duration) > .025) {
    throw new Error('The animatic failed its picture, sound or timing check.');
  }
  return clip;
}
