import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { captionText, parseCaptions, verifyCaptions } from './captions.mjs';
import { saveSnapshot } from './private-media.mjs';
import { StudioError } from './studio-fields.mjs';

const execute = promisify(execFile);
const script = fileURLToPath(new URL('./caption-speech.py', import.meta.url));

export function localSpeechModel({ python = process.env.GAMEBRAIN_WHISPER_PYTHON, model = process.env.GAMEBRAIN_WHISPER_MODEL } = {}) {
  if (!python || !model || !isAbsolute(python) || !isAbsolute(model)) return;
  async function call(args, timeout, input, signal) {
    try {
      const result = execute(python, ['-I', '-B', script, model, ...args],
        { windowsHide: true, maxBuffer: 1024 * 1024, timeout, signal });
      if (input && result.child.stdin) {
        // A missing local model can close the pipe before all samples arrive.
        result.child.stdin.on('error', () => {});
        result.child.stdin.end(input);
      }
      const { stdout } = await result;
      return JSON.parse(stdout);
    } catch {
      throw new Error('Check the local faster-whisper installation and the model folder. No captions were saved.');
    }
  }
  return {
    inspect: () => call([], 45_000),
    dictate: (pcm, signal) => call(['--dictate'], 120_000, pcm, signal),
    async recognize(audio, digest) {
      const result = await call([digest, audio], 20 * 60_000);
      if (result.changed) throw new Error('The speech model changed. Review it in a new transcription mission.');
      return result;
    }
  };
}

// Keep the model's spacing (including languages without spaces). A long pause or
// punctuation makes a better break than spreading one sentence over a silence.
export function speechTrack({ words, language }, duration) {
  if (!Array.isArray(words) || !words.length) throw new Error('No speech was detected. Check the mix or write captions by hand.');
  const cues = [];
  let lastStart = -1;
  for (const [start, stop, word] of words) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(stop) || start < 0 || start < lastStart || stop < start ||
        start >= duration || stop > duration + 250 || typeof word !== 'string' || !word.trim() || /[\r\n]/u.test(word)) {
      throw new Error('The speech model returned an invalid word or timestamp.');
    }
    const end = Math.min(duration, Math.max(start + 1, stop));
    const previous = cues.at(-1);
    if (!previous || (start > previous.start && (start - previous.end >= 550 || end - previous.start > 5000 ||
        previous.text.length + word.length > 72 || /[.!?。！？]["’”)]?$/u.test(previous.text)))) {
      if (previous) previous.end = Math.min(start, previous.end);
      cues.push({ start, end, text: word.trimStart() });
    } else {
      previous.end = Math.max(previous.end, end);
      previous.text += word;
    }
    lastStart = start;
  }
  for (const [i, cue] of cues.entries()) {
    cue.end = Math.min(cues[i + 1]?.start ?? duration, Math.max(cue.start + 750, cue.end + 100));
  }
  const track = parseCaptions({ language, label: 'Dialogue · ' + language, cues: captionText(cues) });
  verifyCaptions(track, duration);
  return track;
}

export async function transcribeRender(input, { scratchRoot, reviewMedia, speech, ffmpeg }) {
  if (!speech) throw new Error('Configure a local speech model to transcribe this render.');
  const { preview, durationMs, model } = input;
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'speech-'));
  try {
    const video = join(scratch, 'render.mp4'), audio = join(scratch, 'speech.pcm');
    const copy = await reviewMedia.withVerified(preview, (handle, info) => saveSnapshot(handle, info, video));
    if (copy.sha256 !== preview.sha256 || copy.size !== preview.size) throw new Error('The approved video has changed.');
    await ffmpeg(['-protocol_whitelist', 'file', '-format_whitelist', 'mov', '-threads', '2', '-i', video,
      '-map', '0:a:0', '-vn', '-t', (durationMs / 1000).toFixed(3), '-af', 'aresample=16000:first_pts=0',
      '-ar', '16000', '-ac', '1', '-f', 's16le', audio]);
    const track = speechTrack(await speech.recognize(audio, model.digest), durationMs);
    return { status: 'completed', answer: `Drafted ${track.cues.length} timed captions (${track.language}). Check the words and timing against the sound.`,
      data: { transcript: { track, sourceHash: preview.sha256, modelDigest: model.digest } } };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export function checkTranscript(input, report) {
  if (!report?.track || report.sourceHash !== input.preview.sha256 || report.modelDigest !== input.model.digest) {
    throw new StudioError('This transcript does not match the reviewed recording and model.', 409);
  }
  verifyCaptions(report.track, input.durationMs);
  return report.track;
}

export function reviewedSpeechTrack({ input, track }, fields) {
  if (fields.sourceHash !== input.preview.sha256 || fields.originalTrack !== track.sha256) {
    throw new StudioError('Reopen the original recording and transcript before reviewing changes.', 409);
  }
  const time = value => {
    if (!/^\d{1,4}(?:\.\d{1,3})?$/u.test(value ?? '')) throw new StudioError('Enter cue times in seconds with up to three decimal places.');
    return Math.round(Number(value) * 1000);
  };
  const cues = [];
  for (const key of Object.keys(fields)) {
    const index = /^line-(\d+)$/u.exec(key)?.[1];
    if (!index) continue;
    const text = fields[key].trim().replace(/\s+/gu, ' ');
    if (!text) continue;
    const start = time(fields['start-' + index]), end = time(fields['end-' + index]);
    if (start < (cues.at(-1)?.end ?? 0) || end <= start || end > input.durationMs) {
      throw new StudioError('Keep captions in order, without overlaps, inside the recording.');
    }
    cues.push({ start, end, text });
  }
  if (!cues.length) throw new StudioError('Keep at least one caption.');
  return parseCaptions({ language: fields.language, label: fields.label, cues: captionText(cues) });
}
