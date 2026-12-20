import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { comparisonFont } from '../comparison-video.mjs';
import { inspectMedia } from '../inspect-media.mjs';
import { score } from '../motion/board.mjs';
import { promoCards, promoSizes } from '../promo.mjs';
import { framePromo, pictureGraph } from '../promo-renderer.mjs';
import { StudioError } from '../studio-fields.mjs';

const run = promisify(execFile);
const rate = 30, perFrame = 48000 / rate;
const start = promoCards.open * rate / 1000, end = promoCards.close * rate / 1000;
const cap = 64 * 1024 * 1024, maxPixels = 4096 * 2160;

async function picture(dir, plan, width, height) {
  const { frames, first, insert } = plan;
  const filters = [];
  const normalize = 'setpts=PTS-STARTPTS,fps=30:start_time=0';
  // Replace a span of picture only. Concat makes an incomplete insert
  // shorten the file, which fails the final frame-count check.
  const game = '[0:v:0]' + normalize + ',trim=start_frame=' + first + ':end_frame=' + (first + frames) +
    ',setpts=PTS-STARTPTS,' + framePromo(plan, width, height) + ',format=yuv420p';
  if (insert) {
    filters.push(game + ',split=2[a][b]',
      '[a]trim=end_frame=' + insert.at + ',setpts=PTS-STARTPTS[before]',
      '[b]trim=start_frame=' + (insert.at + insert.length) + ',setpts=PTS-STARTPTS[after]',
      '[1:v:0]' + normalize + ',trim=end_frame=' + insert.length + ',setpts=PTS-STARTPTS,' +
        framePromo({ framing: 'fill', focus: 50 }, width, height) + ',format=yuv420p[insert]',
      '[before][insert][after]concat=n=3:v=1:a=0,settb=1/30,setpts=N,fps=30[picture]');
  } else filters.push(game + '[picture]');
  filters.push(await pictureGraph(dir, plan, plan.format, frames, true));
  return filters.join(';');
}

async function mix(dir, plan, args, next) {
  const { frames, first, voice, sound } = plan;
  const total = (start + frames + end) * perFrame, size = frames * perFrame;
  const stereo = 'aresample=48000:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo';
  const chain = [], tracks = [];
  const add = effect => {
    const label = '[sound' + tracks.length + ']';
    chain.push(effect + ',apad=whole_len=' + total + ',atrim=end_sample=' + total + label);
    tracks.push(label);
  };
  const gain = voice ? 0.34 : 0.91;
  if (sound === 'score') {
    const demo = Math.round(frames * 24 / rate);
    const music = score({ opening: 38, demo, closing: 54, rise: Math.round(demo * 0.12), settle: Math.round(demo * 0.78) }, 'mix');
    await writeFile(join(dir, 'score.pcm'), Buffer.from(music.buffer), { mode: 0o600 });
    args.push('-protocol_whitelist', 'file', '-f', 's16le', '-ar', '48000', '-ac', '1', '-i', 'score.pcm');
    add('[' + next + ':a]' + stereo + ',volume=' + gain);
  } else if (sound === 'original') {
    add('[0:a:0]' + stereo + ',atrim=start_sample=' + first * perFrame + ':end_sample=' + (first * perFrame + size) +
      ',asetpts=N/SR/TB,afade=t=in:ns=720,afade=t=out:ss=' + (size - 960) + ':ns=960,volume=' + gain +
      ',adelay=' + promoCards.open + ':all=1');
  }
  if (voice) add('[' + (next - 1) + ':a:0]' + stereo + ',atrim=end_sample=' + size + ',asetpts=N/SR/TB,adelay=' + promoCards.open + ':all=1');
  if (!tracks.length) add('anullsrc=r=48000:cl=stereo');
  chain.push(tracks.join('') + 'amix=inputs=' + tracks.length + ':duration=longest:normalize=0,' +
    'alimiter=limit=0.95:level=false:latency=true,atrim=end_sample=' + total + ',asetpts=N/SR/TB[mix]');
  return chain.join(';');
}

async function inputs(dir, files, plan, args, probe) {
  let next = 0;
  async function use(item, voice, delay = 0) {
    const input = join(dir, 'media-' + next++);
    if (item.size > 512 * 1024 * 1024) throw new StudioError('Choose a pinned source under 512 MiB.');
    if (voice) await files.stageAudio(item, input);
    else await files.stageVideo(item, input);
    const formatWhitelist = voice ? 'wav,mp3' : 'mov,matroska,webm';
    const info = await inspectMedia(input, { executable: probe, formatWhitelist });
    const video = info.streams.filter(s => s.type === 'video');
    const audio = info.streams.filter(s => s.type === 'audio');
    if (!voice && (video.length !== 1 || !video[0].width || !video[0].height || video[0].width * video[0].height > maxPixels)) {
      throw new StudioError('Choose one picture track up to 4096 × 2160.');
    }
    args.push('-protocol_whitelist', 'file', '-format_whitelist', formatWhitelist, '-max_alloc', String(128 * 1024 * 1024),
      ...(voice ? [] : ['-max_pixels', String(maxPixels)]), '-threads', '2',
      ...(delay ? ['-ss', String(delay / rate)] : []), '-t', '32', '-i', input);
    return { video: video[0], audio, duration: info.durationSeconds };
  }
  const game = await use(plan.source, false);
  if (plan.sound === 'original' && !game.audio.length) throw new StudioError('This recording has no game sound. Choose a score or no backing track.');
  if (plan.insert) {
    const clip = await use(plan.insert, false, plan.insert.from);
    const length = clip.video.durationSeconds ?? clip.duration;
    if (length && length * rate + 0.5 < plan.insert.from + plan.insert.length) throw new StudioError('The cutaway ends too soon. Try an earlier in point.');
  }
  if (plan.voice) {
    const clip = await use(plan.voice, true);
    const duration = clip.audio[0]?.durationSeconds ?? clip.duration;
    if (clip.audio.length !== 1 || !duration || duration > plan.frames / rate) {
      throw new StudioError('Use a voice take that fits the selected gameplay.');
    }
  }
  return next;
}

async function encode(dir, files, plan, executable, probe) {
  const output = join(dir, 'trailer.mp4'), [width, height] = promoSizes[plan.format];
  const args = ['-hide_banner', '-v', 'error', '-nostdin', '-xerror', '-abort_on', 'empty_output'];
  const next = await inputs(dir, files, plan, args, probe);
  await copyFile(await comparisonFont(), join(dir, 'title-font'));
  const graph = await picture(dir, plan, width, height) + ';' + await mix(dir, plan, args, next);
  await writeFile(join(dir, 'edit.txt'), graph, { mode: 0o600 });
  await run(executable, [...args, '-filter_complex_threads', '1', '-filter_complex_script', 'edit.txt', '-map', '[out]', '-map', '[mix]',
    '-map_metadata', '-1', '-map_chapters', '-1', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2',
    '-pix_fmt', 'yuv420p', '-maxrate', '6M', '-bufsize', '12M', '-c:a', 'aac', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', '-fs', String(cap), output],
  { cwd: dir, timeout: 120000, maxBuffer: 65536, killSignal: 'SIGKILL', windowsHide: true });
  const frames = start + plan.frames + end;
  const { streams } = await inspectMedia(output, { executable: probe, formatWhitelist: 'mov' });
  const [v, a] = streams;
  if ((await stat(output)).size >= cap || streams.length !== 2 || v.type !== 'video' || v.codec !== 'h264' ||
      v.width !== width || v.height !== height || v.rotation || v.frameCount !== frames || v.frameRate !== '30/1' ||
      a.type !== 'audio' || a.codec !== 'aac' || a.channels !== 2 || a.sampleRate !== 48000 ||
      !streams.every(s => s.startSeconds === 0 && Math.abs(s.durationSeconds - frames / rate) < 0.025)) {
    throw new StudioError('Picture and sound did not meet the reviewed duration. Check the recording and cutaway ranges.', 409);
  }
  return output;
}

export function createTrailerPrinter({ libraryFiles, scratchRoot, executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg',
  probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  let busy = false;
  return async (desk, p, id, digest, check) => {
    if (busy) throw new StudioError('Another playtest trailer is in progress.', 409);
    const { plan, result } = desk.review(p, id, digest);
    if (result) {
      await libraryFiles.verify({ ...result, id: result.version_id });
      check();
      return { assetId: result.asset_id, versionId: result.version_id };
    }
    busy = true;
    let dir;
    try {
      await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
      dir = await mkdtemp(join(scratchRoot, 'playtest-'));
      const path = await encode(dir, libraryFiles, plan, executable, probe).catch(error => {
        if (error instanceof StudioError) throw error;
        throw new StudioError('Check the local FFmpeg, ffprobe, font and pinned media files before rendering.', 409);
      });
      return await libraryFiles.retainFilePair({ path, filename: 'playtest-trailer.mp4' }, null, file => {
        check();
        return desk.finish(p, id, digest, file);
      });
    } finally {
      try { if (dir) await rm(dir, { recursive: true, force: true }); }
      finally { busy = false; }
    }
  };
}
