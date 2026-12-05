import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { saveSnapshot } from './private-media.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const comparisonLayouts = { landscape: 'Side by side · 16:9', portrait: 'Stacked · 9:16' };
export const comparisonAudio = { mute: 'Muted', baseline: 'Baseline audio', candidate: 'Candidate audio' };
const maxBytes = 512 * 1024 * 1024;
const maxPixels = 16 * 1024 * 1024;
const formats = 'mov,matroska,webm';
const seconds = ms => (ms / 1000).toFixed(3);
const execute = promisify(execFile);

export async function comparisonFont(configured = process.env.GAMEBRAIN_COMPARISON_FONT) {
  let font = configured;
  if (!font && process.platform === 'win32' && process.env.SystemRoot) {
    font = join(process.env.SystemRoot, 'Fonts', 'segoeui.ttf');
  }
  if (!font && process.platform === 'darwin') font = '/System/Library/Fonts/Supplemental/Arial.ttf';
  if (!font && process.platform === 'linux') {
    const match = await execute('fc-match', ['--format', '%{file}', 'sans-serif'], { timeout: 5000, maxBuffer: 4096 }).catch(() => null);
    font = match?.stdout.trim();
  }
  if (!font || !isAbsolute(font) || !(await stat(font).catch(() => null))?.isFile()) {
    throw new Error('Configure a readable local font file with GAMEBRAIN_COMPARISON_FONT.');
  }
  return font;
}

function timeMs(value) {
  if (typeof value !== 'string' || !/^\d{1,4}(?:\.\d{1,3})?$/u.test(value) || Number(value) > 3600) {
    throw new StudioError('Enter clip times in seconds, up to 3600.');
  }
  return Math.round(Number(value) * 1000);
}

export function comparisonVideoPlan(comparison, variants, fields, footage) {
  const format = choice(fields.format, comparisonLayouts, 'comparison layout');
  const audio = choice(fields.audio, comparisonAudio, 'comparison audio');
  const durationMs = timeMs(fields.duration);
  if (durationMs < 500 || durationMs > 30_000) throw new StudioError('Choose a comparison duration between 0.5 and 30 seconds.');
  const sources = variants.map((variant, index) => {
    const side = index === 0 ? 'baseline' : 'candidate';
    const selection = fields[side + 'Source'];
    const source = selection === 'preview' ? { preview: variant.media } : { asset: footage(selection) };
    if (!source.preview && !source.asset) throw new StudioError('Choose the revision preview or a pinned video for each side.', 409);
    const trial = variant.build?.modelTrial;
    return { revisionId: variant.id, label: variant.label, side, startMs: timeMs(fields[side + 'Start']), ...source,
      ...(trial && { model: trial.model, elapsedMs: trial.elapsedMs }) };
  });
  if (sources.reduce((sum, source) => sum + (source.preview ?? source.asset).size, 0) > maxBytes) {
    throw new StudioError('The two comparison sources can total up to 512 MiB.');
  }
  return { id: comparison.id, title: required(fields.title, 'Export title', 100), format, audio, durationMs, sources };
}

async function stage(source, target, reviewMedia, libraryFiles) {
  if (source.asset) return libraryFiles.stageVideo(source.asset, target);
  return reviewMedia.withVerified(source.preview, async (handle, info) => {
    const snapshot = await saveSnapshot(handle, info, target);
    if (snapshot.sha256 !== source.preview.sha256) throw new StudioError('The comparison source changed while staging.', 409);
  });
}

function labelText(source) {
  const side = source.side === 'baseline' ? 'Baseline' : 'Candidate';
  const limit = value => {
    const characters = Array.from(value.replace(/\s+/gu, ' '));
    return characters.length > 28 ? characters.slice(0, 27).join('') + '…' : characters.join('');
  };
  const label = side + ' · ' + limit(source.label);
  return source.model ? label + '\n' + limit(source.model) + ' · ' + (source.elapsedMs / 1000).toFixed(2) + ' s' : label;
}

export async function renderComparisonVideo(plan, { ffmpeg, probe, scratchRoot, libraryFiles, reviewMedia }) {
  const [width, height] = plan.format === 'landscape' ? [1280, 720] : [720, 1280];
  const stacked = plan.format === 'portrait';
  const [panelWidth, panelHeight] = stacked ? [width, height / 2] : [width / 2, height];
  const stack = stacked ? 'vstack' : 'hstack';
  const duration = seconds(plan.durationMs);
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'compare-'));
  try {
    // A fixed relative file name avoids platform-specific filter escaping.
    await copyFile(await comparisonFont(), join(scratch, 'panel-font'));
    const args = [];
    const filters = [];
    let audioIndex = null;
    for (const [index, source] of plan.sources.entries()) {
      const file = join(scratch, 'source-' + index);
      await stage(source, file, reviewMedia, libraryFiles);
      const media = await inspectMedia(file, { executable: probe, formatWhitelist: formats });
      const picture = media.streams.find(track => track.type === 'video');
      if (!picture?.width || !picture?.height || picture.width * picture.height > maxPixels) {
        throw new Error('The ' + source.side + ' source needs a video track within the frame size limit.');
      }
      const available = picture.durationSeconds ?? media.durationSeconds;
      if (available === null || source.startMs + plan.durationMs > Math.round(available * 1000)) {
        throw new Error('The ' + source.side + ' video ends before its selected trim.');
      }
      if (plan.audio === source.side) {
        if (!media.streams.some(track => track.type === 'audio')) throw new Error('The selected comparison audio source has no audio track.');
        audioIndex = index;
      }
      const label = 'label-' + index + '.txt';
      await writeFile(join(scratch, label), labelText(source), { mode: 0o600 });
      args.push('-protocol_whitelist', 'file', '-format_whitelist', formats, '-ss', seconds(source.startMs),
        '-max_pixels', String(maxPixels), '-threads', '2', '-i', file);
      const pictureHeight = panelHeight - 84;
      filters.push(`[${index}:v:0]setpts=PTS-STARTPTS,fps=30,trim=duration=${duration},` +
        `scale=${panelWidth}:${pictureHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,` +
        `pad=${panelWidth}:${panelHeight}:(ow-iw)/2:84+(${pictureHeight}-ih)/2:color=0x10151f,` +
        `drawbox=x=0:y=0:w=iw:h=84:color=0x172234:t=fill,` +
        `drawtext=fontfile=panel-font:textfile=${label}:expansion=none:fontsize=19:fontcolor=white:line_spacing=4:x=24:y=14[p${index}]`);
    }
    filters.push(`[p0][p1]${stack}=inputs=2:shortest=1[v]`);
    const target = join(scratch, 'comparison.mp4');
    await ffmpeg([...args, '-filter_complex_threads', '1', '-filter_complex', filters.join(';'), '-map', '[v]',
      ...(audioIndex === null ? ['-an'] : ['-map', audioIndex + ':a:0', '-af', 'apad', '-c:a', 'aac', '-ar', '48000', '-ac', '2']),
      '-t', duration, '-map_metadata', '-1', '-map_chapters', '-1', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2',
      '-pix_fmt', 'yuv420p', '-maxrate', '5M', '-bufsize', '10M', '-movflags', '+faststart', '-fs', String(maxBytes), target],
    { cwd: scratch });
    const checked = await inspectMedia(target, { executable: probe, formatWhitelist: 'mov' });
    const picture = checked.streams.find(track => track.type === 'video');
    const sound = checked.streams.find(track => track.type === 'audio');
    if ((await stat(target)).size >= maxBytes || picture?.codec !== 'h264' || picture.width !== width || picture.height !== height ||
        picture.durationSeconds === null || Math.abs(picture.durationSeconds - plan.durationMs / 1000) > 0.07 ||
        (audioIndex === null ? sound : sound?.codec !== 'aac' || sound.channels !== 2)) {
      throw new Error('The finished comparison failed its picture, duration or audio check.');
    }
    const preview = await reviewMedia.retainRender(target);
    return { status: 'completed', answer: `Verified the ${width} × ${height} MP4 for this revision comparison.`,
      data: { preview, title: plan.title, format: plan.format, width, height, durationSeconds: picture.durationSeconds,
        clipCount: 2, comparisonVideo: plan } };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
