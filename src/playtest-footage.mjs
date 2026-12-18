import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { gameplayLimits } from './gameplay-footage.mjs';
import { inspectMedia } from './inspect-media.mjs';

const execute = promisify(execFile);
const fps = 25;
const maxFrames = gameplayLimits.recordingSeconds * fps;
const maxCaptureBytes = 48 * 1024 * 1024;

// Only the isolated QA tab is recorded. A static page may send a single frame for many seconds.
async function capture(page) {
  const session = await page.context().newCDPSession(page);
  const frames = new Map();
  let start, lastPaint;
  let error, bytes = 0;
  function remember(jpeg) {
    lastPaint = performance.now();
    const index = Math.floor((lastPaint - start) * fps / 1000);
    if (index >= maxFrames || bytes + jpeg.length > maxCaptureBytes) {
      error = 'The playtest exceeded the recording limit. Use a shorter plan.';
      return;
    }
    if (!frames.has(index) && !error) {
      frames.set(index, jpeg);
      bytes += jpeg.length;
    }
  }
  session.on('Page.screencastFrame', ({ data, sessionId }) => {
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (start !== undefined && !error) remember(Buffer.from(data, 'base64'));
  });
  try {
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 });
    // Chromium can deliver the empty shell as its initial screencast frame. Begin at a painted game frame.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const opening = await page.screenshot({ type: 'jpeg', quality: 88, timeout: 3000 });
    start = performance.now();
    remember(opening);
  } catch (failure) {
    await session.detach().catch(() => {});
    throw failure;
  }
  // A quiet screencast can miss the one repaint after a tap. Sample the actual
  // game during the existing pause so the change survives in the edit. Never
  // queue a late screenshot beyond the next move or the opening clip boundary.
  async function hold(duration) {
    const settle = Math.min(200, duration / 3);
    await wait(settle);
    const remaining = duration - settle;
    const paused = wait(remaining);
    if (!error && performance.now() - lastPaint >= 120) {
      const still = await page.screenshot({ type: 'jpeg', quality: 88, timeout: Math.min(1000, remaining) }).catch(() => null);
      if (still) remember(still);
    }
    await paused;
  }

  async function stop() {
    try {
      await session.send('Page.stopScreencast');
      remember(await page.screenshot({ type: 'jpeg', quality: 88, timeout: 3000 }));
      if (error) return { error };
      return { frames, viewport: page.viewportSize() };
    } finally { await session.detach().catch(() => {}); }
  }
  return { hold, stop };
}

export function createPlaytestFootage({ scratchRoot, reviewMedia, executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
  probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  async function encode({ frames, viewport }) {
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'qa-'));
    try {
      const sequence = [...frames.keys()];
      const seconds = (sequence.at(-1) + 1 - sequence[0]) / fps;
      const script = ['ffconcat version 1.0'];
      // All filenames are locally generated. No game or project text reaches the command or concat script.
      for (const [i, index] of sequence.entries()) {
        const name = `frame-${i}.jpg`;
        await writeFile(join(scratch, name), frames.get(index), { flag: 'wx', mode: 0o600 });
        script.push('file ' + name);
        if (i + 1 < sequence.length) script.push('duration ' + (sequence[i + 1] - index) / fps);
      }
      await writeFile(join(scratch, 'frames.txt'), script.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
      await execute(executable, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-abort_on', 'empty_output',
        '-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-threads', '2', '-i', 'frames.txt', '-map_metadata', '-1',
        '-map', '0:v:0', '-an', '-frames:v', String(sequence.at(-1) - sequence[0] + 1),
        '-filter_threads', '1', '-vf', `fps=${fps},setsar=1`, '-pix_fmt', 'yuv420p',
        '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-maxrate', '4M', '-bufsize', '8M',
        '-movflags', '+faststart', '-fs', String(gameplayLimits.bytes), 'playtest.mp4'],
      { cwd: scratch, timeout: 60_000, maxBuffer: 64 * 1024, windowsHide: true });
      const output = join(scratch, 'playtest.mp4');
      const media = await inspectMedia(output, { executable: probe, formatWhitelist: 'mov' });
      const [video] = media.streams;
      if (media.streams.length !== 1 || video.codec !== 'h264' || video.width !== viewport.width || video.height !== viewport.height ||
          !video.durationSeconds || Math.abs(video.durationSeconds - seconds) > 0.12 || video.durationSeconds > gameplayLimits.recordingSeconds ||
          (await stat(output)).size >= gameplayLimits.bytes) {
        throw new Error(`Unexpected playtest video ${video.codec} ${video.width}×${video.height}, ${video.durationSeconds}s. Expected ${viewport.width}×${viewport.height}, ${seconds}s.`);
      }
      const retained = await reviewMedia.retainRender(output);
      // A raw pin and a normalized upload of the same MP4 have different outputs.
      // Identify this operation by its exact-copy recipe, leaving upload hashes untouched.
      const inputSha256 = createHash('sha256').update('playtest-copy-v1\0' + retained.sha256).digest('hex');
      return { media: retained, inputSha256, durationSeconds: video.durationSeconds, ...viewport };
    } finally { await rm(scratch, { recursive: true, force: true }); }
  }
  return { capture, encode };
}
