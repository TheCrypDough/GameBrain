import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { renderBlenderFilm } from './blender-film.mjs';
import { blenderSceneWriter } from './blender-scene.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { StudioError } from './studio-fields.mjs';

const helper = fileURLToPath(new URL('./blender/render-shot.py', import.meta.url));
const execute = promisify(execFile);
const formats = { landscape: [1280, 720], portrait: [720, 1280], square: [960, 960] };
export const blenderSpecialist = { id: 'gamebrain-local-blender', name: 'Blender Camera and Shots Specialist', actions: ['render'] };
export const maxBlenderFrames = 96;

// A two-thread 720p Cycles shot of Last Train takes about 14 s per frame.
// Keep the old eight-minute allowance for short shots. Longer ranges get
// startup time plus a bounded per-frame allowance, up to 49 minutes.
export function shotTimeout(start, end) {
  const frames = end - start + 1;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || frames < 1 || frames > maxBlenderFrames) {
    throw new Error('Choose a valid Blender shot range.');
  }
  return Math.max(480_000, 60_000 + 30_000 * frames);
}

export function createBlenderRunner({ jobs, scratchRoot, libraryFiles, reviewMedia, executable,
  ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  if (executable !== 'blender' && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_BLENDER to blender on PATH or the absolute path to the native executable.');
  }
  const run = (binary, args, timeout, cwd) => execute(binary, args, { timeout, cwd, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
  const station = blenderSceneWriter(executable, fileURLToPath(new URL('./blender/station.py', import.meta.url)));
  let preparing = false;

  async function perform(job) {
    const { source, title, scene, camera, timelineCameras, format, startFrame, endFrame, storyboard } = job.input.blenderShot;
    const [width, height] = formats[format];
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'shot-'));
    try {
      await libraryFiles.stageBlender(source, join(scratch, 'source.blend'));
      const request = join(scratch, 'request.json');
      async function render(spec) {
        await writeFile(request, JSON.stringify(spec), { mode: 0o600 });
        await run(executable, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
          '--python', helper, '--', request], spec.film ? 3_600_000 : shotTimeout(spec.startFrame, spec.endFrame), scratch);
      }
      if (job.input.blenderShot.film) {
        return await renderBlenderFilm({ job, jobs, scratch, scratchRoot, run, render, ffmpeg, probe, libraryFiles, reviewMedia });
      }
      const { lensTrial } = job.input.blenderShot;
      if (lensTrial && (timelineCameras || lensTrial.platform !== process.platform ||
          lensTrial.percent !== ({ wider: 85, tighter: 115 })[job.input.researchTrial?.action])) {
        throw new Error('Reopen the reviewed single-camera shot on the original platform.');
      }
      await render({ scene, camera, timelineCameras, width, height, startFrame, endFrame, lensTrial });
      const receipt = JSON.parse(await readFile(join(scratch, 'shot.json'), 'utf8'));
      const frames = endFrame - startFrame + 1;
      if (lensTrial && (receipt.version !== lensTrial.version || receipt.fps !== lensTrial.fps ||
          receipt.lensTrial?.percent !== lensTrial.percent || receipt.lensTrial?.original?.length !== frames ||
          receipt.lenses?.length !== frames || !receipt.lenses.every((mm, i) =>
            mm > 0 && Math.abs(mm - lensTrial.original[i] * lensTrial.percent / 100) <= 0.0005 &&
            Math.abs(receipt.lensTrial.original[i] - lensTrial.original[i]) <= 0.0005))) {
        throw new Error('The rendered camera no longer matches the original lens animation and the requested adjustment.');
      }
      for (let frame = startFrame; frame <= endFrame; frame++) {
        const image = await stat(join(scratch, `frame-${String(frame).padStart(4, '0')}.png`));
        if (!image.isFile() || !image.size) throw new Error('Blender did not write every requested frame.');
      }

      const output = join(scratch, 'shot.mp4');
      await run(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file',
        '-framerate', receipt.fps.toFixed(6), '-start_number', String(startFrame), '-i', 'frame-%04d.png',
        '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v:0', '-map', '1:a:0',
        '-t', (frames / receipt.fps).toFixed(6), '-frames:v', String(frames), '-filter_threads', '1', '-c:v', 'libx264', '-preset', 'veryfast',
        '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', output], 120_000, scratch);

      const result = await inspectMedia(output, { executable: probe, formatWhitelist: 'mov' });
      const picture = result.streams.find(stream => stream.type === 'video');
      if (picture?.codec !== 'h264' || picture.width !== width || picture.height !== height
        || picture.frameCount !== frames || picture.durationSeconds === null || Math.abs(picture.durationSeconds - frames / receipt.fps) > 0.035
        || !result.streams.some(stream => stream.type === 'audio' && stream.codec === 'aac')) {
        throw new Error('The Blender preview failed its picture, sound track or duration check.');
      }
      const preview = await reviewMedia.retainRender(output);
      return { status: 'completed', answer: `Rendered ${frames} frames from ${receipt.scene} · ${receipt.camera} in Blender ${receipt.version}.`,
        data: { preview, title, format, width, height, durationSeconds: result.durationSeconds, ...(storyboard && { storyboard }),
          blender: { ...receipt, platform: process.platform, frames, startFrame, endFrame } } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform }),
    portraitScene: blenderSceneWriter(executable, fileURLToPath(new URL('./blender/portrait.py', import.meta.url))),
    rehearsalScene: blenderSceneWriter(executable, fileURLToPath(new URL('./blender/second-bell.py', import.meta.url))),
    async prepareCameraLesson(save) {
      if (preparing) throw new StudioError('A practice scene is already being prepared. Return to Blender shots shortly.', 409);
      preparing = true;
      let scratch;
      try {
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        scratch = await mkdtemp(join(scratchRoot, 'station-'));
        const path = join(scratch, 'station.blend');
        const version = await station(scratch, path, [path]);
        return await libraryFiles.retainFilePair({ path, filename: 'last-train.blend' }, null, snapshot => save(version, snapshot));
      } catch (error) {
        if (error instanceof StudioError) throw error;
        throw new StudioError('Could not build Last Train. Check the native Blender installation and Library storage.', 409);
      } finally {
        preparing = false;
        if (scratch) await rm(scratch, { recursive: true, force: true });
      }
    },
    async ready() {
      const [blender, encoders] = await Promise.all([
        run(executable, ['--version'], 9000),
        run(ffmpeg, ['-encoders'], 5000),
        run(probe, ['-version'], 5000)
      ]);
      return /^Blender \d+\.\d+/mu.test(blender.stdout) && /\blibx264\b/u.test(encoders.stdout) && /\baac\b/u.test(encoders.stdout);
    }
  };
}
