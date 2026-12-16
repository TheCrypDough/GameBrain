import { readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { inspectMedia } from './inspect-media.mjs';
import { regularFile } from './studio-files.mjs';
import { saveSnapshot } from './private-media.mjs';

export const filmQualities = {
  study: { label: 'Motion study', long: 640, short: 360, square: 480, samples: 2, batch: 72 },
  hd: { label: 'HD', long: 1280, short: 720, square: 960, samples: 8, batch: 48 },
  full: { label: 'Full HD', long: 1920, short: 1080, square: 1440, samples: 32, batch: 24 }
};

export function filmDimensions(quality, format) {
  const { long, short, square } = filmQualities[quality];
  return format === 'landscape' ? [long, short] : format === 'portrait' ? [short, long] : [square, square];
}

// Only a Studio-authored camera sequence is eligible for a full render.
export function filmBatches({ film, startFrame, endFrame, timelineCameras, camera, scene, storyboard, format }) {
  if (startFrame !== 1 || !timelineCameras || camera || scene || storyboard ||
      !['landscape', 'portrait', 'square'].includes(format) || !Object.hasOwn(filmQualities, film.quality) ||
      !/^[0-9a-f]{64}$/u.test(film.fingerprint) || !Array.isArray(film.starts) ||
      film.starts.length !== 3 || film.starts[0] !== 1 || ![360,480,600].includes(endFrame)) {
    throw new Error('The saved film plan is incomplete.');
  }
  const parts = [];
  const { batch } = filmQualities[film.quality];
  for (const [index, first] of film.starts.entries()) {
    const end = (film.starts[index + 1] ?? endFrame + 1) - 1;
    if (!Number.isInteger(first) || ![120,240,360].includes(end - first + 1)) throw new Error('Invalid camera timing.');
    for (let i = first; i <= end; i += batch) {
      parts.push({ startFrame: i, endFrame: Math.min(end, i + batch - 1), shot: index + 1 });
    }
  }
  return parts;
}

async function musicInputs(score, scratch, libraryFiles, probe, duration) {
  if (!score) return ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
  const extension = extname(score.filename).toLowerCase();
  const file = join(scratch, 'score' + extension);
  await libraryFiles.stageAudio(score, file);
  const format = extension === '.mp3' ? 'mp3' : 'wav';
  const info = await inspectMedia(file, { executable: probe, formatWhitelist: format });
  const offset = score.offsetMs / 1000;
  if (info.streams.length !== 1 || info.streams[0].type !== 'audio' ||
      !info.durationSeconds || info.durationSeconds + .001 < duration + offset) {
    throw new Error(`Choose an audio file covering ${duration} seconds after the selected music start.`);
  }
  return ['-protocol_whitelist', 'file', '-f', format, '-i', file, '-af',
    `atrim=start=${offset}:duration=${duration},asetpts=PTS-STARTPTS,aresample=48000,apad,volume=${score.level / 100},` +
    `afade=t=in:d=0.15,afade=t=out:st=${duration - .6}:d=0.6`];
}

async function snapshot(from, to) {
  const { handle, info } = await regularFile(from);
  try { return await saveSnapshot(handle, info, to); }
  finally { await handle.close(); }
}

const imageName = frame => 'frame-' + String(frame).padStart(4, '0') + '.png';

// Checkpoints refer to private compressed picture segments under render-work.
// Always copy and hash into the new claim before using a recovered segment.
export async function renderBlenderFilm({ job, jobs, scratch, scratchRoot, run, render, ffmpeg, probe, libraryFiles, reviewMedia }) {
  const shot = job.input.blenderShot;
  const { film, format, title, endFrame, source } = shot;
  const batches = filmBatches(shot);
  const { samples } = filmQualities[film.quality];
  const [width, height] = filmDimensions(film.quality, format);
  const duration = endFrame / 24;
  const prior = job.result && JSON.parse(job.result).filmWork;
  const savedParts = prior?.segments?.slice(0, batches.length) ?? [];
  const segments = [];
  const cuts = [];
  const cache = (token, index) => {
    if (!/^[a-f0-9]{64}$/u.test(job.id) || !/^[a-f0-9-]{36}$/u.test(token)) throw new Error('Invalid render lease.');
    return join(scratchRoot, `film-${job.id}-${token}-${index}.mp4`);
  };
  const checkpoint = () => {
    // Carry forward untouched parts too. A second interruption during verification
    // must not discard the rest of an earlier worker's verified output.
    const filmWork = { completed: segments.at(-1)?.endFrame ?? 0, total: endFrame, segments: savedParts };
    if (!jobs.checkpoint(job.id, job.token, { filmWork }, Date.now())) throw new Error('The render lease expired.');
  };
  const encode = args => run(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', ...args], 180_000, scratch);
  const segmentName = i => `part-${i}.mp4`;
  let version;
  try {
    const audio = await musicInputs(film.score, scratch, libraryFiles, probe, duration);
    for (const [i, batch] of batches.entries()) {
      const { startFrame, endFrame: last, shot: number } = batch;
      const file = join(scratch, segmentName(i));
      let segment = savedParts[i];
      if (segment && segment.startFrame === startFrame && segment.endFrame === last) {
        try {
          const saved = await snapshot(cache(segment.token, i), file);
          if (saved.sha256 !== segment.sha256 || saved.size !== segment.size) throw new Error('Changed checkpoint');
        } catch {
          await unlink(file).catch(() => {});
          segment = null;
        }
      } else segment = null;
      if (!segment) {
        checkpoint();
        await render({ width, height, scene: '', camera: '', timelineCameras: true, startFrame, endFrame: last,
          film: { samples, fingerprint: film.fingerprint, starts: film.starts, frames: endFrame } });
        const receipt = JSON.parse(await readFile(join(scratch, 'shot.json'), 'utf8'));
        if (receipt.fps !== 24 || receipt.cuts?.length !== 1 || receipt.cuts[0].frame !== startFrame) {
          throw new Error('The rendered frames do not match this camera plan.');
        }
        const count = last - startFrame + 1;
        await encode(['-protocol_whitelist', 'file', '-framerate', '24', '-start_number', String(startFrame),
          '-i', 'frame-%04d.png', '-frames:v', String(count), '-an', '-filter_threads', '1', '-c:v', 'libx264',
          '-crf', '16', '-pix_fmt', 'yuv420p', '-threads', '2', '-preset', 'veryfast', file]);
        const picture = await inspectMedia(file, { executable: probe, formatWhitelist: 'mov' });
        if (picture.streams[0]?.frameCount !== count) throw new Error('Blender missed a frame in the sequence.');
        for (let frame = startFrame; frame <= last; frame++) await unlink(join(scratch, imageName(frame)));
        checkpoint();
        const saved = await snapshot(file, cache(job.token, i));
        segment = { startFrame, endFrame: last, token: job.token, ...saved, version: receipt.version, camera: receipt.cuts[0].camera };
      }
      segments.push(segment);
      version ??= segment.version;
      if (startFrame === film.starts[number - 1]) cuts.push({ frame: startFrame, camera: segment.camera });
      if (version !== segment.version || cuts.at(-1).camera !== segment.camera) {
        throw new Error('The Blender version or active camera changed during the shot.');
      }
      savedParts[i] = segment;
      checkpoint();
    }
    const output = join(scratch, 'film.mp4');
    await writeFile(join(scratch, 'parts.txt'), segments.map((_, i) => `file '${segmentName(i)}'`).join('\n') + '\n', { flag: 'wx' });
    await encode(['-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-i', 'parts.txt', ...audio,
      '-map', '0:v:0', '-map', '1:a:0', '-t', String(duration), '-c:v', 'copy', '-ar', '48000', '-ac', '2',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output]);
    const result = await inspectMedia(output, { executable: probe, formatWhitelist: 'mov' });
    const [video, sound] = result.streams;
    if (video?.codec !== 'h264' || video.frameCount !== endFrame || video.width !== width || video.height !== height ||
        video.frameRate !== '24/1' || sound?.codec !== 'aac' || sound.channels !== 2 || sound.sampleRate !== 48000 ||
        [video.durationSeconds, sound.durationSeconds, result.durationSeconds].some(n => !n || Math.abs(n - duration) > .025)) {
      throw new Error('The completed film failed its picture, audio or duration check.');
    }
    checkpoint();
    const preview = await reviewMedia.retainRender(output);
    return { status: 'completed', answer: `Rendered ${endFrame} frames across three cameras in Blender ${version}.`,
      data: { preview, title, width, height, format, durationSeconds: duration,
        blender: { scene: 'GameBrain sequence', camera: 'Timeline cameras', cuts, version, platform: process.platform, fps: 24, startFrame: 1,
          endFrame, frames: endFrame, film: { ...film, sourceId: source.version_id, credit: source.credit, rights: source.rights } } } };
  } finally {
    // A different worker may now be restoring the previous checkpoint.
    const owned = jobs.checkpoint(job.id, job.token, { filmWork: {
      completed: segments.at(-1)?.endFrame ?? 0, total: endFrame, segments: [] } }, Date.now());
    if (owned) {
      const files = new Set();
      for (const list of [prior?.segments ?? [], segments]) {
        for (const [index, part] of list.entries()) files.add(cache(part.token, index));
      }
      for (const path of files) await unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }
}
