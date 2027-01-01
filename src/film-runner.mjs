import { dialogueWave, measureVoice, portraitWave } from './cast/render.mjs';
import {cutFrameCount,editClock} from './joins/timing.mjs';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { verifyCaptions } from './captions.mjs';
import { saveSnapshot } from './private-media.mjs';
import { comparisonFont, renderComparisonVideo } from './comparison-video.mjs';
import { stagePlayableTeaser } from './playable-film-teaser.mjs';
import { stageSceneTeaser } from './scene-teaser.mjs';
import { measureFrames, sampleFilter, shotList } from './director-cuts.mjs';
import { measureSound, saveEditFrames } from './edit-inspection.mjs';
import { localSpeechModel, transcribeRender } from './speech-captions.mjs';
import { timeNarration } from './narration-edit.mjs';
import { framePromo, renderPromo } from './promo-renderer.mjs';
import { promoSizes } from './promo.mjs';
import { renderStage, retimeStage } from './animatic-render.mjs';
import { renderShotPreview } from './shot-preview.mjs';

const execute = promisify(execFile);
const formats = { landscape: [1280, 720], portrait: [720, 1280] };
const sourceFormats = 'mov,matroska,webm';
const seconds = milliseconds => (milliseconds / 1000).toFixed(3);
const timeout = 120_000;
const maxOutputBytes = 512 * 1024 * 1024;
export const ffmpegSpecialist = { id: 'gamebrain-local-ffmpeg', name: 'Local FFmpeg worker', actions: ['render'] };
export const canRenderCut = scope => Boolean(scope?.agents.includes(ffmpegSpecialist.id) && scope.actions.includes('render'));
export const cutFrameRates = { 24: '24 fps · Blender and Director', 30: '30 fps · Standard preview' };

export {cutFrameCount,editClock};

export function createFilmRunner({ jobs, scratchRoot, libraryFiles, reviewMedia, workbenchFiles, webBuilds, getWebRevision, getRevisionPreview, speech = localSpeechModel(),
  browser = process.env.GAMEBRAIN_BROWSER_EXECUTABLE,
  executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  const run = (binary, args, deadline, options) => execute(binary, args, {
    timeout: deadline, maxBuffer: 64 * 1024, windowsHide: true, ...options
  });
  const ffmpeg = (args, options) => run(executable, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], timeout, options);

  async function mixAudio(joined, final, scratch, narration, cues, timelineMs) {
    const inputs = ['-protocol_whitelist', 'file', '-f', 'mov', '-i', joined];
    const audioSources = new Map();
    async function stageAudio(asset) {
      const sourceId = asset.version_id ?? asset.audio.id;
      if (audioSources.has(sourceId)) return audioSources.get(sourceId);
      const index = audioSources.size + 1;
      const filename = asset.filename ?? 'Narration.mp3';
      const extension = extname(filename).toLowerCase();
      const input = join(scratch, `audio-${index}${extension}`);
      const format = extension === '.mp3' ? 'mp3' : 'wav';
      if (asset.audio) {
        const snapshot = await reviewMedia.withVerified(asset.audio, (handle, info) => saveSnapshot(handle, info, input));
        if (snapshot.sha256 !== asset.audio.sha256 || snapshot.size !== asset.audio.size) {
          throw new Error('The generated narration changed before rendering.');
        }
      } else await libraryFiles.stageAudio(asset, input);
      const recording = await inspectMedia(input, { executable: probe, formatWhitelist: format });
      if (recording.streams.length !== 1 || recording.streams[0].type !== 'audio' || !recording.durationSeconds) {
        throw new Error(`${filename} needs one valid audio track.`);
      }
      const source = { index, durationMs: Math.round(recording.durationSeconds * 1000) };
      audioSources.set(sourceId, source);
      inputs.push('-protocol_whitelist', 'file', '-f', format, '-i', input);
      return source;
    }

    // FFmpeg 6.1 can finish an amix as soon as a shorter WAV ends when
    // the first input uses larger ALAC frames. Give all tracks the same
    // sample clock, frame size and length, with silence after shorter takes.
    const align = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,' +
      `apad=whole_len=${timelineMs * 48},atrim=end_sample=${timelineMs * 48},asetpts=N/SR/TB,asetnsamples=n=1024:p=0`;
    const filters = [`[0:a:0]aresample=48000:async=1:first_pts=0,${align}[bed]`];
    const mix = ['[bed]'];
    if (narration) {
      filters.push(`[${(await stageAudio(narration)).index}:a:0]${align}[voice]`);
      mix.push('[voice]');
    }
    for (const cue of cues) {
      const source = await stageAudio(cue);
      if (cue.end_ms > source.durationMs) {
        throw new Error(`${cue.filename} ends before the selected ${seconds(cue.end_ms)} seconds of its audio cue.`);
      }
      const duration = cue.end_ms - cue.start_ms;
      const effects = [`atrim=start=${seconds(cue.start_ms)}:end=${seconds(cue.end_ms)}`, 'asetpts=N/SR/TB',
        'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo', `volume=${cue.level / 100}`];
      if (cue.fade_in_ms) effects.push(`afade=t=in:d=${seconds(cue.fade_in_ms)}`);
      if (cue.fade_out_ms) effects.push(`afade=t=out:st=${seconds(duration - cue.fade_out_ms)}:d=${seconds(cue.fade_out_ms)}`);
      if (cue.at_ms) effects.push(`adelay=${cue.at_ms}:all=1`);
      const output = `[cue${mix.length}]`;
      filters.push(`[${source.index}:a:0]${effects.join(',')},${align}${output}`);
      mix.push(output);
    }
    const weights = narration ? ['0.3', '1'] : ['1'];
    for (const cue of cues) weights.push('1');
    filters.push(`${mix.join('')}amix=inputs=${mix.length}:duration=longest:normalize=0:weights='${weights.join(' ')}',` +
      `atrim=end_sample=${timelineMs * 48},alimiter=limit=0.95:level=false:latency=true[mix]`);
    await ffmpeg([...inputs, '-filter_complex_threads', '1', '-filter_complex', filters.join(';'),
      '-map', '0:v:0', '-map', '[mix]', '-map_metadata', '-1', '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart', '-fs', String(maxOutputBytes), final]);
  }

  async function render(job) {
    if (job.input.shotPreview) return renderShotPreview(job.input.shotPreview, { ffmpeg, probe, scratchRoot, reviewMedia });
    if (job.input.promo) return renderPromo(job.input.promo, job.input.format, { ffmpeg, probe, scratchRoot, reviewMedia });
    if (job.input.editTiming) return timeNarration(job.input.editTiming, { speech, ffmpeg, probe, scratchRoot, libraryFiles });
    if (job.input.transcription) return transcribeRender(job.input.transcription, { scratchRoot, reviewMedia, speech, ffmpeg });
    if (job.input.comparisonVideo) {
      return renderComparisonVideo(job.input.comparisonVideo, { ffmpeg, probe, scratchRoot, libraryFiles, reviewMedia });
    }
    const { title, format, playableTeaser, narration, generatedNarration, audioCues = [], captions, frameRate } = job.input;
    if (frameRate !== undefined && (!Number.isInteger(frameRate) || !Object.hasOwn(cutFrameRates, frameRate) || !job.input.cutId)) {
      throw new Error('Select a supported frame rate for this cut.');
    }
    const clips = playableTeaser ? [{ filename: playableTeaser.source.moment ? 'Selected scene.mp4' : 'Opening scene.mp4', version_id: playableTeaser.source.file.sha256,
      start_ms: playableTeaser.startMs, end_ms: playableTeaser.endMs }] : job.input.clips;
    const voice = generatedNarration ?? narration;
    const [width, height] = (playableTeaser ? promoSizes : formats)[format];
    const scale = `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
    const filter = playableTeaser?.framing ? 'fps=30,' + framePromo(playableTeaser, width, height) : scale + ',fps=30';
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'cut-'));
    try {
      const { animatic, stageShots, stagePicture } = job.input;
      if (animatic || stageShots) {
        if (!browser) throw new Error('Choose a local Chromium executable to render stand-ins.');
        const shots = animatic?.shots ?? stageShots;
        const path = stagePicture ? await retimeStage(stagePicture, shots, scratch, { ffmpeg, probe, reviewMedia })
          : await renderStage(shots, format, scratch, { executablePath: browser, executable, probe });
        const preview = await reviewMedia.retainRender(path);
        const durationSeconds = shots.reduce((duration, shot) => duration + shot.seconds, 0);
        return { status: 'completed', answer: `Verified ${shots.length} animated ${shots.length === 1 ? 'stand-in' : 'stand-ins'} in a private ${durationSeconds} s MP4 with sound track.`,
          data: { preview, title, format, width, height, durationSeconds, ...(animatic ? { animatic } : { stageShots }) } };
      }
      const sources = new Map();
      const outputs = [];
      // Encoding AAC for every shot adds priming samples at each transition.
      // Keep the intermediate audio lossless and encode one continuous track.
      const continuousAudio = Boolean(captions) || clips.length > 1 || Boolean(frameRate && (voice || audioCues.length));
      const measurements = [];
      const clock=frameRate&&editClock(clips,frameRate);
      let expectedDuration = 0;
      let expectedFrames = 0;
      let encodedBytes = 0;
      for (const clip of clips) {
        if (!sources.has(clip.version_id)) {
          const path = join(scratch, `source-${sources.size}${extname(clip.filename).toLowerCase()}`);
          if (playableTeaser?.source.moment) {
            await stageSceneTeaser(playableTeaser, path, { getWebRevision, getRevisionPreview, webBuilds, reviewMedia });
          } else if (playableTeaser) {
            const { projectId, revisionId } = playableTeaser;
            const { build } = getWebRevision(projectId, revisionId);
            await stagePlayableTeaser(playableTeaser, build, webBuilds, path);
          } else await libraryFiles.stageVideo(clip, path);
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
        if (job.input.editScan) {
          const { stdout } = await ffmpeg(['-protocol_whitelist', 'file', '-format_whitelist', sourceFormats,
            '-ss', seconds(clip.start_ms), '-threads', '2', '-i', source.path, '-t', seconds(duration),
            '-map', '0:v:0', '-an', '-filter_threads', '1', '-vf', sampleFilter, '-threads', '1', '-f', 'rawvideo', 'pipe:1'],
          { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
          const group = measureFrames(stdout, clip, { timed: Boolean(job.input.editScan.sync) });
          if (job.input.editScan.sound && source.streams.some(track => track.type === 'audio')) {
            const audio = await ffmpeg(['-protocol_whitelist', 'file', '-format_whitelist', sourceFormats,
              '-ss', seconds(clip.start_ms), '-threads', '2', '-i', source.path, '-t', seconds(duration),
              '-map', '0:a:0', '-vn', '-af', 'aresample=8000:first_pts=0', '-ac', '1', '-f', 's16le', 'pipe:1'],
            { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024 });
            measureSound(group, audio.stdout, clip.start_ms);
          }
          measurements.push(group);
          continue;
        }
        expectedDuration += duration;
        const audio = source.streams.some(track => track.type === 'audio');
        const output = `clip-${outputs.length}.mp4`;
        const outputPath = join(scratch, output);
        // Give concat a video time base of one frame so millisecond audio
        // boundaries cannot turn a constant-rate movie into variable rate.
        // Trim before padding to avoid showing a frame beyond the chosen shot.
        const boundary = frameRate ? clock.shots[outputs.length].until : 0;
        const frames = boundary - expectedFrames;
        expectedFrames = boundary;
        // Keep video seeks on the source frame, including e.g. 667 ms
        // for frame 16. A rounded-up seek can skip the chosen first image.
        const onset=clock?.exact?Math.floor(Math.round(clip.start_ms*frameRate/1000)*1e6/frameRate)/1e6:clip.start_ms/1000;
        const samples = clock?.exact ? frames * (48000 / frameRate) : duration * 48;
        const timing = frameRate ? [
          '-vf', `trim=duration=${seconds(duration)},fps=${frameRate}:start_time=0:eof_action=pass,` +
            `tpad=stop_mode=clone:stop=2,trim=end_frame=${frames},${scale}`,
          '-video_track_timescale', String(frameRate),
          '-af', `aresample=48000:first_pts=0,apad=whole_len=${samples},atrim=end_sample=${samples}`
        ] : ['-t', seconds(duration), '-vf', filter, ...(audio ? ['-af', 'apad'] : [])];
        await ffmpeg(['-protocol_whitelist', 'file', '-format_whitelist', sourceFormats,
          '-ss', onset.toFixed(6), '-threads', '2', '-i', source.path,
          ...(audio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
          '-map', '0:v:0', '-map', audio ? '0:a:0' : '1:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
          '-filter_threads', '1', ...timing,
          '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-threads', '2', '-maxrate', '3M', '-bufsize', '6M',
          '-c:a', continuousAudio ? 'alac' : 'aac', '-ar', '48000', '-ac', '2', '-fs', String(maxOutputBytes - encodedBytes), outputPath]);
        encodedBytes += (await stat(outputPath)).size;
        if (encodedBytes >= maxOutputBytes) throw new Error('The encoded cut exceeds 512 MiB.');
        const normalized = await inspectMedia(outputPath, { executable: probe, formatWhitelist: 'mov' });
        const normalizedPicture = normalized.streams.find(track => track.type === 'video');
        if (normalizedPicture?.durationSeconds == null || Math.abs(normalizedPicture.durationSeconds - duration / 1000) > 0.07 ||
            (frameRate && normalizedPicture.frameCount !== frames)) {
          throw new Error(`${clip.filename} could not supply picture for the full selected trim.`);
        }
        outputs.push(output);
      }
      if (job.input.editScan) {
        const editShots = shotList(measurements);
        if (job.input.editScan.sync && editShots.length < 2) {
          throw new Error('Add another shot or shorten the locks. Two timed cuts need at least two unlocked shots.');
        }
        if (job.input.editScan.vision) {
          await saveEditFrames(editShots, workbenchFiles, async (shot, at) => {
            const source = sources.get(clips[shot.clip - 1].version_id);
            const { stdout } = await ffmpeg(['-protocol_whitelist', 'file', '-format_whitelist', sourceFormats,
              '-ss', seconds(at), '-threads', '2', '-i', source.path, '-t', seconds(shot.end_ms - at),
              '-map', '0:v:0', '-an', '-frames:v', '1', '-filter_threads', '1',
              '-vf', 'scale=448:448:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1',
              '-c:v', 'mjpeg', '-q:v', '3', '-threads', '1', '-f', 'image2pipe', 'pipe:1'],
            { encoding: 'buffer', maxBuffer: 512 * 1024 });
            return stdout;
          });
        }
        return { status: 'completed', answer: `Measured light and frame changes for ${editShots.length} shot options across ${clips.length} clips.`,
          data: { editShots } };
      }
      const list = join(scratch, 'clips.txt');
      const final = join(scratch, 'preview.mp4');
      const needsMix = voice || audioCues.length || continuousAudio;
      const joined = needsMix ? join(scratch, 'joined.mp4') : final;
      // Passing a single AAC clip through concat shifts its first frame by
      // the encoder delay. Only join when there are actual transitions.
      const single = outputs.length === 1;
      if (!single) await writeFile(list, outputs.map((output, i) => `file '${output}'\n` +
        `duration ${clock?.exact?((clock.shots[i].until-clock.shots[i].first)/frameRate).toFixed(6):seconds(clips[i].end_ms - clips[i].start_ms)}\n`).join(''));
      await ffmpeg(['-protocol_whitelist', 'file', ...(single
        ? ['-f', 'mov', '-i', join(scratch, outputs[0])] : ['-f', 'concat', '-safe', '1', '-i', list]),
        '-c', 'copy', '-movflags', '+faststart', '-fs', String(maxOutputBytes), joined]);
      if (needsMix) await mixAudio(joined, final, scratch, voice, audioCues, expectedDuration);
      const result = await inspectMedia(final, { executable: probe, formatWhitelist: 'mov' });
      const video = result.streams.find(track => track.type === 'video');
      const audio = result.streams.find(track => track.type === 'audio');
      if ((await stat(final)).size >= maxOutputBytes || video?.codec !== 'h264' || video.width !== width || video.height !== height || audio?.codec !== 'aac'
        || audio.sampleRate !== 48000 || audio.channels !== 2 || result.durationSeconds === null
        || (needsMix && (audio.durationSeconds == null || Math.abs(audio.durationSeconds - expectedDuration / 1000) > 0.025))
        || (captions && (video.durationSeconds == null || Math.abs(video.durationSeconds - expectedDuration / 1000) > 0.045))
        || Math.abs(result.durationSeconds - expectedDuration / 1000) > (captions ? 0.045 : 0.08 + clips.length * 0.05)) {
        throw new Error('The finished preview failed its picture, audio or duration check.');
      }
      if (captions) verifyCaptions(captions, Math.round(result.durationSeconds * 1000));
      if (frameRate && (video.frameRate !== frameRate + '/1' || video.frameCount !== expectedFrames ||
          video.startSeconds !== 0 || audio.startSeconds !== 0)) {
        throw new Error('The finished preview did not match the approved frame count, rate or start time.');
      }
      // Compare the H.264 stream including its parameter sets, independently
      // of the MP4 container, AAC mix and file metadata.
      let pictureSha256;
      const { cueTrial } = job.input;
      if (frameRate && audioCues.length) {
        const { stdout } = await ffmpeg(['-protocol_whitelist', 'file', '-f', 'mov', '-i', final, '-map', '0:v:0',
          '-c:v', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'hash', '-hash', 'sha256', 'pipe:1']);
        pictureSha256 = /^SHA256=([a-f0-9]{64})$/u.exec(stdout.trim())?.[1];
        if (!pictureSha256) throw new Error('Could not verify the picture track for this mix.');
      }
      if (cueTrial && (!pictureSha256 || cueTrial.picture !== pictureSha256)) {
        throw new Error('The picture changed. Render a fresh baseline before trying another cue time.');
      }
      const preview = await reviewMedia.retainRender(final);
      const tracks = [voice && 'the selected narration', audioCues.length && `${audioCues.length} timed audio cues`, 'stereo audio'].filter(Boolean);
      const timing = frameRate ? ` ${video.frameCount} frames at ${frameRate} fps.` : '';
      return { status: 'completed', answer: `Verified ${clips.length} clip${clips.length === 1 ? '' : 's'} in a ${width} × ${height} MP4.${timing} Mixed ${tracks.join(', ')}.`,
        data: { preview, title, format, width, height, durationSeconds: result.durationSeconds, clipCount: clips.length,
          ...(frameRate && { frameRate, frameCount: video.frameCount }),
          ...(pictureSha256 && { pictureSha256 }), ...(cueTrial && { cueTrial }),
          ...(narration && { narration }), ...(generatedNarration && { generatedNarration }),
          ...(audioCues.length && { audioCues }), ...(captions && { captions }), ...(playableTeaser && { playableTeaser }) } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  async function ready() {
    const [encoders] = await Promise.all([
      run(executable, ['-encoders'], 5000), run(probe, ['-version'], 5000)
    ]);
    return /\blibx264\b/u.test(encoders.stdout) && /\baac\b/u.test(encoders.stdout);
  }

  return {
    ...createLocalWorker({ jobs, perform: render }),
    canStage: Boolean(browser && reviewMedia),
    measureVoice: take => measureVoice(take, libraryFiles, executable),
    portraitWave: take => portraitWave(take, libraryFiles, executable),
    dialogueWave: take => dialogueWave(take, libraryFiles, executable),
    canRehearseShot: Boolean(reviewMedia),
    canRenderPlayableTeaser: Boolean(webBuilds && getWebRevision),
    canRenderFilmTeaser: Boolean(reviewMedia && getRevisionPreview),
    canSampleFrames: Boolean(workbenchFiles),
    speechModel: speech && reviewMedia ? () => speech.inspect() : undefined,
    ready,
    async promoReady() {
      const [available, { stdout }] = await Promise.all([ready(), run(executable, ['-filters'], 5000), comparisonFont()]);
      return Boolean(reviewMedia && available && ['drawtext', 'drawbox', 'boxblur', 'tpad', 'overlay'].every(filter => stdout.includes(' ' + filter + ' ')));
    },
    async comparisonReady() {
      const [available, { stdout }] = await Promise.all([ready(), run(executable, ['-filters'], 5000), comparisonFont()]);
      return available && ['drawtext', 'hstack', 'vstack'].every(filter => stdout.includes(' ' + filter + ' '));
    }
  };
}
