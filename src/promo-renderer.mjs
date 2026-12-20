import { copyFile, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { verifyCaptions } from './captions.mjs';
import { comparisonFont } from './comparison-video.mjs';
import { inspectMedia } from './inspect-media.mjs';
import { saveSnapshot } from './private-media.mjs';
import { promoCards, promoColors, promoCopy, promoSizes } from './promo.mjs';

const maxBytes = 512 * 1024 * 1024;
const seconds = ms => (ms / 1000).toFixed(3);
const frameRate = 30;

// Keep whole words when possible, including for a single long title or a
// script without spaces. Leave room for wide glyphs and font differences.
function wrap(text, width, preferred, rows) {
  const glyphs = Array.from(text.replace(/\s+/gu, ' '));
  const units = glyph => /[ilI!.,'’ :|]/u.test(glyph) ? 0.36 : /[a-z0-9]/u.test(glyph) ? 0.64 :
    /[A-Z]/u.test(glyph) && !/[MW]/u.test(glyph) ? 0.8 : 1.05;
  const measure = line => Array.from(line).reduce((sum, glyph) => sum + units(glyph), 0);
  for (let size = preferred; size >= 10; size--) {
    const lines = [];
    let at = 0;
    while (at < glyphs.length) {
      let end = at, space = -1, length = 0;
      while (end < glyphs.length && length + units(glyphs[end]) * size <= width) {
        if (glyphs[end] === ' ') space = end;
        length += units(glyphs[end++]) * size;
      }
      if (end < glyphs.length && glyphs[end] !== ' ' && space > at) end = space;
      lines.push(glyphs.slice(at, end).join('').trim());
      at = end;
      if (glyphs[at] === ' ') at++;
    }
    if (lines.length > rows) continue;
    // Avoid a lone word on the last line without altering a hard-wrapped word.
    if (lines.join(' ') === glyphs.join('')) {
      for (let i = lines.length - 1; i > 0; i--) {
        while (lines[i - 1].includes(' ')) {
          const split = lines[i - 1].lastIndexOf(' ');
          const tail = lines[i - 1].slice(split + 1) + ' ' + lines[i];
          if (measure(tail) >= measure(lines[i - 1])) break;
          lines[i - 1] = lines[i - 1].slice(0, split);
          lines[i] = tail;
        }
      }
    }
    return { lines, size };
  }
  throw new Error('Shorten the text on the title cards or choose separate captions.');
}

export function framePromo(plan, w, h) {
  if (plan.framing === 'fit') {
    return (`split=2[back][front];[back]scale=${w / 4}:${h / 4}:force_original_aspect_ratio=increase,` +
      `crop=${w / 4}:${h / 4},boxblur=10:2,eq=brightness=-0.14:saturation=0.75,scale=${w}:${h},setsar=1[wash];` +
      `[front]scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1[shot];` +
      '[wash][shot]overlay=x=(W-w)/2:y=(H-h)/2:shortest=1');
  } else {
    const position = plan.focus / 100;
    return (`scale=${w}:${h}:force_original_aspect_ratio=increase:force_divisible_by=2,` +
      `crop=${w}:${h}:(iw-ow)*${position}:(ih-oh)*${position},setsar=1`);
  }
}

export async function pictureGraph(dir, plan, format, frames, prepared = false) {
  const [w, h] = promoSizes[format];
  const { open, close } = promoCards;
  const length = Math.round(frames * 1000 / frameRate);
  const accent = '0x' + promoColors[plan.palette];
  const rise = seconds(open), fall = seconds(open + length);
  const front = `lt(t,${rise})`, back = `gte(t,${fall})`;
  const cards = prepared ? ['[picture]setpts=PTS-STARTPTS'] : [`[0:v]setpts=PTS-STARTPTS,fps=${frameRate},tpad=stop_mode=clone:stop=3,trim=end_frame=${frames},setpts=PTS-STARTPTS`];
  if (!prepared) cards.push(framePromo(plan, w, h));
  cards.push(`tpad=start_mode=clone:stop_mode=clone:start=${open * frameRate / 1000}:stop=${close * frameRate / 1000},setpts=N/(30*TB)`);
  const both = `${front}+${back}`;
  const x = Math.round(w * 0.085), width = w - 2 * x;
  function box(left, top, width, height, color, when) {
    cards.push(`drawbox=x=${left}:y=${Math.round(top)}:w=${width}:h=${height}:color=${color}:t=fill:enable='${when}'`);
  }
  let count = 0;
  async function label(text, size, left, top, color, when, options = '') {
    // Text never enters FFmpeg's expression language, even for model output.
    const path = `label-${count++}.txt`;
    await writeFile(join(dir, path), text, { mode: 0o600 });
    cards.push(`drawtext=fontfile=title-font:textfile=${path}:expansion=none:fontsize=${size}:fontcolor=${color}:` +
      `x=${left}:y=${top}:enable='${when}'${options}`);
  }
  box(0, 0, w, h, '0x091011@0.78', both);
  for (let i = 0; i < 3; i++) box(x + i * 14, h * 0.14, 8, 28, accent, both);
  const brand = wrap(plan.brand, width - 65, 26, 1);
  await label(brand.lines[0], brand.size, x + 58, Math.round(h * 0.14) + 3, 'white', both);
  const { hook, action } = promoCopy(plan.cards);
  for (const [text, subtitle, when, at] of [[hook, plan.title, front, 0], [plan.title, action, back, fall]]) {
    const headline = wrap(text, width, format === 'portrait' ? 78 : 94, 3);
    const secondary = wrap(subtitle, width, 38, 2);
    const y = Math.round(h * 0.54 - headline.size * headline.lines.length * 0.58);
    for (const [i, row] of headline.lines.entries()) {
      const top = Math.round(y + i * headline.size * 1.16);
      await label(row, headline.size, x, `'${top}+20*max(0,1-5*(t-${at}))'`, 'white', when,
        `:alpha='min(1,max(0,8*(t-${at})))'`);
    }
    box(x, h * 0.776, 68, 5, accent, when);
    for (const [i, row] of secondary.lines.entries()) {
      await label(row, secondary.size, x, Math.round(h * 0.81 + i * secondary.size * 1.2), accent, when);
    }
  }
  if (plan.burn) {
    for (const cue of plan.captions.cues) {
      const when = `gte(t,${seconds(cue.start)})*lt(t,${seconds(cue.end)})`;
      const { lines, size } = wrap(cue.text, width - 36, format === 'portrait' ? 40 : 36, 3);
      for (const [i, row] of lines.entries()) {
        await label(row, size, '(w-text_w)/2', Math.round(h * 0.80 - (lines.length - i) * (size + 16)), 'white', when,
          ':box=1:boxborderw=9:boxcolor=black@0.84');
      }
    }
  }
  return cards.join(',') + ',format=yuv420p[out]';
}

export async function renderPromo(plan, format, { ffmpeg, probe, scratchRoot, reviewMedia }) {
  const [width, height] = promoSizes[format];
  const frames = Math.ceil((plan.endMs - plan.startMs) * frameRate / 1000);
  const total = (promoCards.open + promoCards.close) / 1000 + frames / frameRate;
  if (plan.captions) verifyCaptions(plan.captions, Math.ceil(total * 1000));
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(join(scratchRoot, 'trailer-'));
  try {
    const input = join(dir, 'cut.mp4'), output = join(dir, 'promo.mp4');
    const source = await reviewMedia.withVerified(plan.preview, (handle, info) => saveSnapshot(handle, info, input));
    if (source.sha256 !== plan.preview.sha256 || source.size !== plan.preview.size) throw new Error('The approved cut changed.');
    const original = await inspectMedia(input, { executable: probe, formatWhitelist: 'mov' });
    if (!original.durationSeconds || Math.abs(original.durationSeconds * 1000 - plan.durationMs) > 1 ||
        !original.streams.some(track => track.type === 'audio') || !original.streams.some(track => track.type === 'video')) {
      throw new Error('Use a verified Studio cut with picture and sound.');
    }
    await copyFile(await comparisonFont(), join(dir, 'title-font'));
    // A file keeps a long caption track below the Windows argument length limit.
    await writeFile(join(dir, 'picture.txt'), await pictureGraph(dir, plan, format, frames), { mode: 0o600 });
    const samples = Math.round(total * 48000);
    const span = seconds(plan.endMs - plan.startMs);
    await ffmpeg(['-protocol_whitelist', 'file', '-f', 'mov', '-ss', seconds(plan.startMs), '-t', span, '-threads', '2', '-i', input,
      '-filter_complex_threads', '1', '-filter_complex_script', 'picture.txt', '-map', '[out]', '-map', '0:a:0',
      '-af', `aresample=48000:first_pts=0,atrim=duration=${span},asetpts=N/SR/TB,adelay=${promoCards.open}:all=1,` +
        `apad=whole_len=${samples},atrim=end_sample=${samples}`,
      '-map_metadata', '-1', '-map_chapters', '-1', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2',
      '-pix_fmt', 'yuv420p', '-maxrate', '5M', '-bufsize', '10M', '-c:a', 'aac', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart', '-fs', String(maxBytes), output], { cwd: dir, timeout: 300000 });
    const media = await inspectMedia(output, { executable: probe, formatWhitelist: 'mov' });
    const picture = media.streams.find(track => track.type === 'video');
    const audio = media.streams.find(track => track.type === 'audio');
    if ((await stat(output)).size >= maxBytes || picture?.codec !== 'h264' || picture.width !== width || picture.height !== height ||
        audio?.codec !== 'aac' || audio.channels !== 2 || audio.sampleRate !== 48000 ||
        Math.abs(picture.durationSeconds - total) > 0.04 || Math.abs(audio.durationSeconds - total) > 0.025 ||
        Math.abs(media.durationSeconds - total) > 0.045) throw new Error('The promotional cut failed its picture, sound or timing checks.');
    const preview = await reviewMedia.retainRender(output);
    const { preview: originalPreview, captions, ...promo } = plan;
    return { status: 'completed', answer: `Verified a private ${width} × ${height} trailer with two title cards and the approved audio.`,
      data: { title: `${plan.title} · ${format}`, format, width, height, durationSeconds: media.durationSeconds, clipCount: 1, preview,
        promo: { ...promo, sourceSha256: originalPreview.sha256 },
        ...(captions && { captions: plan.burn ? { ...captions, burned: true } : captions }) } };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
