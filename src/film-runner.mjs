import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { verifyCaptions } from './captions.mjs';

const execute = promisify(execFile);
const formats = { landscape: [1280, 720], portrait: [720, 1280] };
const sourceFormats = 'mov,matroska,webm';
const seconds = milliseconds => (milliseconds / 1000).toFixed(3);
const timeout = 120_000;
const maxOutputBytes = 512 * 1024 * 1024;
export const ffmpegSpecialist = { id: 'gamebrain-local-ffmpeg', name: 'Local FFmpeg worker', actions: ['render'] };

export function createFilmRunner({ jobs, scratchRoot, libraryFiles, reviewMedia,
  executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  const run = (binary, args, deadline) => execute(binary, args, {
    timeout: deadline, maxBuffer: 64 * 1024, windowsHide: true
  });
  const ffmpeg = args => run(executable, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], timeout);

  async function render(job) {
    const { title, format, clips, narration, captions } = job.input;
    const [width, height] = formats[format];
    const filter = `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30`;
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'cut-'));
    try {
      const sources = new Map();
      const outputs = [];
      let expectedDuration = 0;
      let encodedBytes = 0;
      for (const clip of clips) {
        if (!sources.has(clip.version_id)) {
          const path = join(scratch, `source-${sources.size}${extname(clip.filename).toLowerCase()}`);
          await libraryFiles.stageVideo(clip, path);
          sources.set(clip.version_id, { path, ...await inspectMedia(path, { executable: probe, formatWhitelist: sourceFormats }) });
        }
        const source = sources.get(clip.version_id);
        const picture = source.streams.find(track => track.type === 'video');
        if (!picture) throw new Error(`${clip.filename} needs a video track.`);
        const pictureDuration = picture.durationSeconds ?? source.durationSeconds;
        if (pictureDuration === null || clip.end_ms > Math.round(pictureDuration * 1000)) {
          throw new Error(`${clip.filename} ends before the selected ${seconds(clip.end_ms)} seconds.`);
        }
        const duration = clip.end_ms - clip.start_ms;
        expectedDuration += duration;
        const audio = source.streams.some(track => track.type === 'audio');
        const output = `clip-${outputs.length}.mp4`;
        const outputPath = join(scratch, output);
        await ffmpeg(['-protocol_whitelist', 'file', '-format_whitelist', sourceFormats,
          '-ss', seconds(clip.start_ms), '-threads', '2', '-i', source.path,
          ...(audio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
          '-map', '0:v:0', '-map', audio ? '0:a:0' : '1:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
          '-t', seconds(duration), '-filter_threads', '1', '-vf', filter, ...(audio ? ['-af', 'apad'] : []),
          '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-threads', '2', '-maxrate', '3M', '-bufsize', '6M',
          '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-fs', String(maxOutputBytes - encodedBytes), outputPath]);
        encodedBytes += (await stat(outputPath)).size;
        if (encodedBytes >= maxOutputBytes) throw new Error('The encoded cut exceeds 512 MiB.');
        const normalized = await inspectMedia(outputPath, { executable: probe, formatWhitelist: 'mov' });
        const normalizedPicture = normalized.streams.find(track => track.type === 'video');
        if (normalizedPicture?.durationSeconds == null || Math.abs(normalizedPicture.durationSeconds - duration / 1000) > 0.07) {
          throw new Error(`${clip.filename} could not supply picture for the full selected trim.`);
        }
        outputs.push(output);
      }
      const list = join(scratch, 'clips.txt');
      const final = join(scratch, 'preview.mp4');
      const joined = narration ? join(scratch, 'joined.mp4') : final;
      await writeFile(list, outputs.map(output => `file '${output}'\n`).join(''));
      await ffmpeg(['-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-i', list,
        '-c', 'copy', '-movflags', '+faststart', '-fs', String(maxOutputBytes), joined]);
      if (narration) {
        const extension = extname(narration.filename).toLowerCase();
        const voice = join(scratch, `narration${extension}`);
        const voiceFormat = extension === '.mp3' ? 'mp3' : 'wav';
        await libraryFiles.stageNarration(narration, voice);
        const recording = await inspectMedia(voice, { executable: probe, formatWhitelist: voiceFormat });
        if (recording.streams.length !== 1 || recording.streams[0].type !== 'audio' || !recording.durationSeconds) {
          throw new Error('The selected narration needs one valid audio track.');
        }
        await ffmpeg(['-protocol_whitelist', 'file', '-f', 'mov', '-i', joined,
          '-protocol_whitelist', 'file', '-f', voiceFormat, '-i', voice, '-filter_complex_threads', '1',
          '-filter_complex', "[0:a:0][1:a:0]amix=inputs=2:duration=first:normalize=0:weights='0.3 1',alimiter=limit=0.95:level=false:latency=true[mix]",
          '-map', '0:v:0', '-map', '[mix]', '-map_metadata', '-1', '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-ac', '2',
          '-movflags', '+faststart', '-fs', String(maxOutputBytes), final]);
      }
      const result = await inspectMedia(final, { executable: probe, formatWhitelist: 'mov' });
      const video = result.streams.find(track => track.type === 'video');
      const audio = result.streams.find(track => track.type === 'audio');
      if ((await stat(final)).size >= maxOutputBytes || video?.codec !== 'h264' || video.width !== width || video.height !== height || audio?.codec !== 'aac'
        || audio.sampleRate !== 48000 || audio.channels !== 2 || result.durationSeconds === null
        || Math.abs(result.durationSeconds - expectedDuration / 1000) > 0.08 + clips.length * 0.05) {
        throw new Error('The finished preview failed its picture, audio or duration check.');
      }
      if (captions) verifyCaptions(captions, Math.round(result.durationSeconds * 1000));
      const preview = await reviewMedia.retainRender(final);
      return { status: 'completed', answer: `Verified ${clips.length} clips in a ${width} × ${height} MP4 with ${narration ? 'the selected narration and ' : ''}stereo audio.`,
        data: { preview, title, format, width, height, durationSeconds: result.durationSeconds, clipCount: clips.length,
          ...(narration && { narration }), ...(captions && { captions }) } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform: render }),
    async ready() {
      const [encoders] = await Promise.all([
        run(executable, ['-encoders'], 5000), run(probe, ['-version'], 5000)
      ]);
      return /\blibx264\b/u.test(encoders.stdout) && /\baac\b/u.test(encoders.stdout);
    }
  };
}
