import { extname, join } from 'node:path';
import { mkdtemp, mkdir, rm, stat } from 'node:fs/promises';
import { verifyCaptions } from './captions.mjs';
import { inspectMedia } from './inspect-media.mjs';
import { speechTrack } from './speech-captions.mjs';
import { StudioError } from './studio-fields.mjs';

const maxMs = 20 * 60 * 1000;
const length = shot => shot.end_ms - shot.start_ms;

export function timingRequest(mode, { narration, captions }, model) {
  if (!mode) return;
  if (mode === 'captions' && captions) {
    verifyCaptions(captions);
    return { mode, narration, captions };
  }
  if (mode === 'speech' && narration && model?.version && /^[a-f0-9]{64}$/u.test(model.digest)) {
    return { mode, narration, model };
  }
  throw new StudioError('Save timed captions or choose a pinned voice take and configure local Whisper.', 409);
}

// The recording is decoded separately from the picture. A score, clip dialogue
// and changes to the source cut cannot influence the transcription or its clock.
export async function timeNarration(sync, { speech, ffmpeg, probe, scratchRoot, libraryFiles }) {
  const { narration, model } = sync;
  let captions = sync.captions, audioMs = 0;
  if (narration) {
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'timing-'));
    try {
      const format = extname(narration.filename).toLowerCase() === '.mp3' ? 'mp3' : 'wav';
      const recording = join(scratch, 'voice.' + format), pcm = join(scratch, 'voice.pcm');
      await libraryFiles.stageAudio(narration, recording);
      const { streams } = await inspectMedia(recording, { executable: probe, formatWhitelist: format });
      if (streams.length !== 1 || streams[0].type !== 'audio') throw new Error('Choose a single voice recording.');
      await ffmpeg(['-protocol_whitelist', 'file', '-f', format, '-i', recording, '-t', '1201',
        '-map', '0:a:0', '-ar', '16000', '-ac', '1', '-f', 's16le', pcm]);
      audioMs = Math.ceil((await stat(pcm)).size / 32);
      if (!audioMs || audioMs > maxMs) throw new Error('Choose a voice take up to 20 minutes long.');
      if (model) {
        if (!speech) throw new Error('Restore the local Whisper configuration.');
        captions = speechTrack(await speech.recognize(pcm, model.digest), audioMs);
      }
    } finally { await rm(scratch, { recursive: true, force: true }); }
  }
  const timing = { captions, audioMs, audioHash: narration?.sha256, modelDigest: model?.digest };
  const durationMs = timingDuration(sync, timing);
  return { status: 'completed', answer: `Timed ${captions.cues.length} captions across ${durationMs / 1000} s.${model ? ' Check machine-generated words before release.' : ''}`,
    data: { timing } };
}

export function timingDuration(sync, timing) {
  if (!timing?.captions?.cues?.length || timing.audioHash !== sync.narration?.sha256 || timing.modelDigest !== sync.model?.digest ||
      !Number.isSafeInteger(timing.audioMs) || (sync.narration ? timing.audioMs <= 0 : timing.audioMs !== 0) ||
      (sync.captions && timing.captions.sha256 !== sync.captions.sha256)) {
    throw new StudioError('The timing report does not match the approved voice and captions.', 409);
  }
  const duration = Math.max(timing.audioMs, ...timing.captions.cues.map(c => c.end));
  verifyCaptions(timing.captions, sync.model ? timing.audioMs : maxMs);
  if (duration > maxMs) throw new StudioError('Keep a narrated edit to 20 minutes or less.', 409);
  return duration;
}

// Split pauses between adjacent lines. Overlapping captions and very close
// lines share one shot. Keep every word on the final subtitle track.
export function dialogueWindows({ openingMs, endingMs }, { captions }, durationMs) {
  const end = durationMs - endingMs;
  if (end - openingMs < 100) throw new StudioError('Shorten the locks to leave room within the voice or captions.', 409);
  const lines = [];
  for (const cue of captions.cues) {
    const start = Math.max(openingMs, cue.start), stop = Math.min(end, cue.end);
    if (stop <= start) continue;
    const last = lines.at(-1);
    if (last && (start < last.stop || start - last.start < 300 || end - start < 200)) {
      last.text += ' ' + cue.text;
      last.stop = Math.max(last.stop, stop);
    } else lines.push({ start, stop, text: cue.text });
  }
  if (!lines.length) throw new StudioError('The protected sections cover every line. Shorten the locks to match shots to dialogue.', 409);
  // Keep a bounded number of matches in the model context. Combine short
  // neighboring phrases first, preserving their chronological order.
  while (lines.length > 24) {
    let index = 0;
    for (let i = 1; i < lines.length - 1; i++) {
      if (lines[i + 1].stop - lines[i].start < lines[index + 1].stop - lines[index].start) index = i;
    }
    const [a, b] = lines.splice(index, 2);
    lines.splice(index, 0, { start: a.start, stop: b.stop, text: a.text + ' ' + b.text });
  }
  let at = openingMs;
  return lines.map(({ start, stop, text }, i) => {
    const from = at;
    at = lines[i + 1] ? Math.floor((stop + lines[i + 1].start) / 2) : end;
    return { key: 'line' + (i + 1), from, to: at, start, stop, text: text.slice(0, 180) };
  });
}

export function matchOptions({ lines, shots, director }) {
  const numbers = shots.map(s => s.number);
  return Object.fromEntries(lines.map(({ key }, i) => {
    // Keep the final angle distinct even when the two leads agree on the rest.
    const alternate = director && i === lines.length - 1 && numbers.length > 1;
    return [key, { type: 'integer', enum: alternate ? numbers.filter(n => n !== director.matches[key]) : numbers }];
  }));
}

export function matchDialogue(context, matches) {
  const { shots, lines, openingMs, endingMs } = context;
  if (!matches || Array.isArray(matches) || Object.keys(matches).length !== lines.length ||
      Object.entries(matchOptions(context)).some(([key, spec]) => !spec.enum.includes(matches[key]))) {
    throw new Error('Choose an available shot for every dialogue line, with a different last angle for the Editor.');
  }
  const sequence = [];
  const selected = new Set(Object.values(matches));
  const used = new Set();
  const capacity = 32 - Number(Boolean(openingMs)) - Number(Boolean(endingMs));
  // A short matched shot can be surrounded by cutaways. Never stretch a take,
  // spill into a neighboring scene, or cut the voice short to make it fit.
  function insert(shot, duration, line) {
    if (sequence.length >= capacity || duration < 100) throw new Error('Choose longer shots or a shorter recording to fit the 32-clip timeline.');
    const start = shot.start_ms + Math.floor((length(shot) - duration) / 2);
    used.add(shot.number);
    sequence.push({ number: shot.number, clip: shot.clip, start_ms: start, end_ms: start + duration,
      part: line ? 'dialogue' : 'cutaway', ...(line && { line: line.key }) });
  }
  function cover(duration, next) {
    while (duration) {
      const prior = sequence.at(-1)?.number;
      const weight = s => (s.number === next ? 16 : 0) + (s.number === prior ? 8 : 0) +
        (length(s) < duration ? 4 : 0) + 2 * Number(selected.has(s.number)) + Number(used.has(s.number));
      const shot = [...shots].sort((a, b) => weight(a) - weight(b) || length(b) - length(a))[0];
      const span = fit(length(shot), duration);
      insert(shot, span);
      duration -= span;
    }
  }
  function fit(available, target) {
    const padding = Math.min(500, Math.floor(target / 2));
    return available >= target ? target : Math.min(available, target - padding);
  }
  const windows = lines.map(line => ({ ...line, shot: shots[matches[line.key] - 1] }));
  // Move cuts through silence before inserting extra footage. A long shot on
  // either side can absorb a pause without changing when a word is spoken.
  for (const [i, left] of windows.entries()) {
    const right = windows[i + 1];
    if (!right) break;
    const spareLeft = length(left.shot) - (left.to - left.from);
    const spareRight = length(right.shot) - (right.to - right.from);
    const extendLeft = Math.max(0, Math.min(spareLeft, -spareRight, right.start - left.to, right.to - right.from - 100));
    const extendRight = Math.max(0, Math.min(spareRight, -spareLeft, left.to - left.stop, left.to - left.from - 100));
    left.to += extendLeft - extendRight;
    right.from = left.to;
  }
  let gap = 0;
  for (const line of windows) {
    const shot = line.shot;
    const span = fit(length(shot), line.to - line.from);
    const spare = line.to - line.from - span;
    // Keep the chosen picture under the first word, even when the take is
    // shorter than the phrase. A jump to the line must land on that picture.
    const lead = line.start - line.from;
    let before = Math.min(lead, Math.round((line.start + line.stop - span) / 2) - line.from);
    before = Math.max(0, Math.min(spare, before));
    if (before < 500 && lead < span) before = 0;
    if (spare - before < 500 && spare <= lead) before = spare;
    if (spare > before && spare - before < 100) before = Math.max(0, spare - 100);
    if (before < 100) before = 0;
    cover(gap + before, shot.number);
    insert(shot, span, line);
    gap = spare - before;
  }
  cover(gap);
  return sequence;
}
