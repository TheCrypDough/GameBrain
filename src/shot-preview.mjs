import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { inspectMedia } from './inspect-media.mjs';
import { saveSnapshot } from './private-media.mjs';
import { timingWords } from './shot-timing.mjs';

export function rehearsalFilters(plan) {
  const { rate, frames, active, before, after, count, sourceOffset, duration } = plan;
  if (![rate, frames, active, before, after, count, sourceOffset, duration].every(Number.isSafeInteger) ||
      duration < 4 || duration > 30 || rate < 12 || rate > 60 || frames !== duration * rate ||
      before < 0 || after < 0 || active < count || count < 1 || sourceOffset < 0 || active + before + after !== frames) {
    throw new Error('Reopen the reviewed camera timing.');
  }
  // Cut by decoded frame index before any time conversion. One extra copy of
  // the last frame marks the end of its time interval during slow playback.
  return [`trim=start_frame=${sourceOffset}:end_frame=${sourceOffset + count}`, 'setpts=PTS-STARTPTS',
    'tpad=stop_mode=clone:stop=1', 'settb=AVTB', `setpts=N*${active}/(${count * rate}*TB)`,
    `fps=${rate}:round=near`, `trim=end_frame=${active}`,
    `tpad=start_mode=clone:start=${before}:stop_mode=clone:stop=${after}`, `setpts=N/(${rate}*TB)`].join(',');
}

export async function renderShotPreview({ plan, source, signature }, { ffmpeg, probe, scratchRoot, reviewMedia }) {
  const vf = rehearsalFilters(plan);
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const work = await mkdtemp(join(scratchRoot, 'blocking-'));
  try {
    const input = join(work, 'source.mp4');
    const file = join(work, 'rehearsal.mp4');
    const copy = await reviewMedia.withVerified(source, (handle, info) => saveSnapshot(handle, info, input));
    if (copy.sha256 !== source.sha256 || copy.size !== source.size) throw new Error('The reviewed preview changed.');
    await ffmpeg(['-protocol_whitelist', 'file', '-f', 'mov', '-i', input, '-map', '0:v:0', '-map_metadata', '-1',
      '-map_chapters', '-1', '-an', '-filter_threads', '1', '-vf', vf, '-threads', '2', '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'veryfast', '-movflags', '+faststart', file]);
    const media = await inspectMedia(file, { executable: probe, formatWhitelist: 'mov' });
    const [video] = media.streams;
    if (media.streams.length !== 1 || video.codec !== 'h264' || video.frameCount !== plan.frames ||
        video.frameRate !== plan.rate + '/1' || video.width !== plan.width || video.height !== plan.height ||
        video.durationSeconds !== plan.duration) throw new Error('The shot failed the picture, frame count or duration check.');
    const preview = await reviewMedia.retainRender(file);
    // Never expose a timing study as a normal finished cut.
    return { status: 'completed', answer: `Verified ${plan.frames} silent frames at ${plan.rate} fps. ${timingWords(plan)}`,
      data: { shotPreview: { preview, signature, frames: video.frameCount, rate: plan.rate } } };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
